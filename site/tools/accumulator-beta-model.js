// Funded Normal accumulator. Use integer cents for Hub quotes and retain
// sub-cent contract prices when a manual report explicitly supplies them.
(function (root) {
  'use strict';

  const sampleTradingDays = {3: 61, 6: 124, 9: 186, 12: 251};
  const SOFR = 4.25;
  const defaultScenario = {
    id:'recover', name:'Dip, then recover', prices:[90,75,90,94,96,98,95,97,99,100,101,100]
  };
  const calendarDays = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000;
  const isSI = quote => /\bSI\b/.test(quote.product);

  const priceScale = quote => quote.precisePrices ? 1000000 : 100;
  const numberInUnits = (amount, scale) => Math.round((amount + Number.EPSILON * Math.abs(amount)) * scale);
  const numberInCents = amount => numberInUnits(amount, 100);

  function percentagePriceCents(spot, level) {
    return Math.round(numberInCents(spot) * numberInCents(level) / 10000);
  }

  function observationSchedule(quote) {
    const {months, minimum} = quote;
    const days = quote.days ?? sampleTradingDays[months];
    if (!Number.isInteger(months) || months < 1 ||
        !Number.isInteger(minimum) || minimum < 0 || minimum > months ||
        !Number.isInteger(days) || days < months) {
      throw Error('Check the tenor, number of trading days and guaranteed period.');
    }

    const monthEnds = Array.from({length: months}, (_, i) => Math.round(days * (i + 1) / months));
    const quotedEnds = quote.knownMonthEnds ?? (quote.product === 'OCBC SI' && months === 9 && days === 186 ? [21, 41, 61] : []);
    // Retain known observation dates. Estimate only dates omitted from the quote.
    quotedEnds.forEach((end, index) => { monthEnds[index] = end; });
    return {days, monthEnds, guaranteeDay: minimum ? monthEnds[minimum - 1] : 0};
  }

  function terms(quote, spot, target) {
    if (quote.multiple !== undefined && quote.multiple !== 1) {
      throw Error('Select a Normal accumulator.');
    }
    if (![spot, target, quote.strike, quote.ko].every(x => Number.isFinite(x) && x > 0)) {
      throw Error('Enter a positive target capital, trade-day price, strike and knock-out.');
    }
    const schedule = observationSchedule(quote);
    // Use the source quote precision even when the percentage label is rounded.
    const scale = priceScale(quote);
    const level = (usd, pct) => quote.precisePrices
      ? numberInUnits(usd ?? spot * pct / 100, scale)
      : usd === undefined ? percentagePriceCents(spot, pct) : numberInCents(usd);
    const strikeUnits = level(quote.strikePrice, quote.strike);
    const koUnits = level(quote.koPrice, quote.ko);
    if (![strikeUnits, koUnits].every(x => Number.isSafeInteger(x) && x >= scale / 100)) {
      throw Error('Strike and knock-out prices must be at least one cent.');
    }
    const daily = quote.sizing === 'daily';
    const lot = strikeUnits * (daily ? schedule.days : quote.months);
    const targetUnits = numberInUnits(target, scale);
    const lots = targetUnits / lot;
    const booked = daily && quote.traded && quote.fundingMode === 'booked';
    const nearest = Math.round(lots);
    let shares = nearest;
    if (daily) {
      // A target rounds up to reach the requested exposure. A booked note
      // already has fixed principal and cannot be resized by a rounding gap.
      if (booked) shares = quote.dailyShares ?? Math.floor(lots);
      else if (quote.traded) shares = Math.ceil(lots);
      else shares = quote.dailyShares ?? (quote.quantityWithinBudget ? Math.floor(lots) : Math.max(1, nearest));
    }
    if (!Number.isSafeInteger(shares) || shares < 1) {
      if (booked) throw Error('Check the booked amount and strike. The booking must cover at least one whole share per trading day.');
      const error = Error(daily ? 'Enter at least one whole share per trading day.' :
        'Increase target capital to size at least one whole share per month.');
      if (shares === 0 && (!daily || quote.quantityWithinBudget)) {
        // Monthly payments round up to whole dollars. Daily budgets must
        // cover the exact commitment, rounded up to the next input cent.
        error.oneShareBudget = daily ? Math.ceil(lot / (scale / 100)) / 100 : Math.ceil(lot / scale);
      }
      throw error;
    }
    const committedUnits = shares * lot;
    if (!Number.isSafeInteger(committedUnits) || committedUnits > Number.MAX_SAFE_INTEGER - scale) {
      throw Error('Enter a smaller target capital.');
    }
    if (booked && (!Number.isSafeInteger(targetUnits) || committedUnits > targetUnits)) {
      throw Error('Daily shares x trading days x strike cannot exceed the booked amount.');
    }
    // Any residual cash in a fully funded booking remains in the note.
    const paymentUnits = booked ? targetUnits : quote.traded ? committedUnits : Math.ceil(committedUnits / scale) * scale;
    return {
      ...schedule, strike: strikeUnits / scale, ko: koUnits / scale,
      base: shares, maximum: shares, committed: committedUnits / scale,
      ...(daily && {dailyShares: shares}),
      payment: paymentUnits / scale, roundingCash: (paymentUnits - committedUnits) / scale
    };
  }

  function validPrice(price) { return Number.isFinite(price) && price >= 0; }

  function sharesThroughDay(t, day, monthIndex = t.monthEnds.findIndex(end => end >= day)) {
    if (day === 0) return 0;
    if (t.dailyShares) return t.dailyShares * day;
    const priorDay = t.monthEnds[monthIndex - 1] ?? 0;
    const length = t.monthEnds[monthIndex] - priorDay;
    return t.maximum * monthIndex + Math.floor(t.maximum * (day - priorDay) / length);
  }

  function monthlyPath(quote, spot, prices) {
    const {monthEnds} = observationSchedule(quote);
    if (!validPrice(spot) || spot === 0 || !Array.isArray(prices) ||
        prices.length !== quote.months || !prices.every(validPrice)) {
      throw Error('Enter a valid closing price for each of the ' + quote.months + ' months.');
    }
    const daily = [];
    let startDay = 0;
    let startPrice = spot;
    prices.forEach((close, monthIndex) => {
      const endDay = monthEnds[monthIndex];
      for (let day = startDay + 1; day <= endDay; day++) {
        const fraction = (day - startDay) / (endDay - startDay);
        const price = day === endDay ? close : startPrice + (close - startPrice) * fraction;
        daily.push(numberInCents(price) / 100);
      }
      startDay = endDay;
      startPrice = close;
    });
    return daily;
  }

  function simulateDaily(quote, spot, target, dailyPrices, completeMonthAtKO, throughDay) {
    const t = terms(quote, spot, target);
    const lastDay = throughDay ?? t.days;
    if (!Number.isInteger(lastDay) || lastDay < 1 || lastDay > t.days ||
        !Array.isArray(dailyPrices) || dailyPrices.length < lastDay ||
        !dailyPrices.slice(0, lastDay).every(validPrice)) {
      throw Error('Enter a valid price for every modelled daily observation.');
    }
    const scale = priceScale(quote);
    const closeUnits = dailyPrices.slice(0, lastDay).map(p => numberInCents(p) * (scale / 100));
    const strikeUnits = numberInUnits(t.strike, scale);
    const koUnits = numberInUnits(t.ko, scale);
    const paymentUnits = numberInUnits(t.payment, scale);
    let shares = 0;
    let released = 0;
    let koDay = 0;
    let koMonth = 0;
    let koAfterMonthEnd = false;
    let exit;
    const rows = [];

    function snapshot(day, month, priceUnits, bought, extra, refund, status) {
      const spent = shares * strikeUnits;
      const remaining = paymentUnits - spent - released;
      const shareValue = shares * priceUnits;
      const value = shareValue + released + remaining;
      return {
        day, month, price: priceUnits / scale, bought, extra, cost: bought * strikeUnits / scale,
        refund: refund / scale, remaining: remaining / scale, shares,
        spent: spent / scale, refunded: released / scale,
        shareValue: shareValue / scale, value: value / scale,
        profit: (value - paymentUnits) / scale,
        rate: 100 * (value - paymentUnits) / paymentUnits, status
      };
    }

    t.monthEnds.forEach((endDay, monthIndex) => {
      const month = monthIndex + 1;
      const priorDay = monthIndex ? t.monthEnds[monthIndex - 1] : 0;
      if (priorDay >= lastDay) return;
      // A reporting horizon can cut through a month. Keep the full month's sizing denominator.
      const observedEnd = Math.min(endDay, lastDay);
      const openingShares = shares;
      const openingRefund = released;
      let extra = 0;
      let status = koDay ? 'After knock-out' : 'Full share allocation';

      for (let day = priorDay + 1; day <= observedEnd && !koDay; day++) {
        const priceUnits = closeUnits[day - 1];
        if (priceUnits >= koUnits) {
          koDay = day;
          koMonth = month;
          // Only the fixed comparison checkpoints assume the month finishes before the KO.
          koAfterMonthEnd = month === completeMonthAtKO && day === endDay;
          if (koAfterMonthEnd) shares = sharesThroughDay(t, day, monthIndex);
          const guaranteedMonths = quote.minimum;
          const guaranteedShares = t.dailyShares
            ? t.dailyShares * (t.monthEnds[guaranteedMonths - 1] ?? 0)
            : t.maximum * guaranteedMonths;
          extra = Math.max(0, guaranteedShares - shares);
          shares += extra;
          released = paymentUnits - shares * strikeUnits;
          status = day <= t.guaranteeDay ? 'KO within guarantee' : 'Knock-out';
          exit = snapshot(day, month, priceUnits, shares - openingShares, extra, released - openingRefund, status);
        } else {
          // Distribute each whole monthly lot cumulatively across observation days.
          // A completed month always earns exactly the quoted monthly quantity.
          shares = sharesThroughDay(t, day, monthIndex);
        }
      }

      if (!koDay && observedEnd === t.days) {
        released = paymentUnits - shares * strikeUnits;
        status = 'Maturity';
      } else if (!koDay && observedEnd === lastDay) {
        status = 'Open at horizon';
      }
      rows.push(snapshot(observedEnd, month, closeUnits[observedEnd - 1], shares - openingShares, extra, released - openingRefund, status));
    });
    const end = rows[rows.length - 1];
    return {...t, rows, end, exit: exit || end, koDay, koMonth, koAfterMonthEnd, profit: end.profit, rate: end.rate};
  }

  function simulate(quote, spot, target, prices) {
    return simulateDaily(quote, spot, target, monthlyPath(quote, spot, prices));
  }

  function applySofr(quote, simulation, {startDate, observations, rate = SOFR, funded = simulation.payment}) {
    if (!(quote.traded ? quote.includeSofr : isSI(quote))) return simulation;
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      throw Error('Enter an annual rate between 0% and 100%.');
    }
    const {payment, rows, exit, koDay, days: termDays} = simulation;
    let openingCash = funded;
    let previousDate = startDate;
    let weightedCashDays = 0;
    let total = 0;
    let paid = 0;
    let accruedDays = 0;
    let pricedExit;

    function includeInterest(row, cashInterest, paidNow) {
      const principalRefund = row.principalRefund ?? row.refund;
      const principalRefunded = row.principalRefunded ?? row.refunded;
      const value = row.shareValue + row.remaining + principalRefunded + cashInterest.total;
      const profit = value - payment;
      return {
        ...row, cashInterest, principalRefund, principalRefunded,
        refund: principalRefund + paidNow, refunded: principalRefunded + paid,
        value, profit, rate: 100 * profit / payment
      };
    }

    const datedRows = rows.map(row => {
      const afterExit = row.month > exit.month;
      const atExit = row.month === exit.month && (koDay || exit.day === termDays);
      const accrualDate = observations[(atExit ? exit.day : row.day) - 1];
      const days = afterExit ? 0 : calendarDays(previousDate, accrualDate);
      if (!Number.isInteger(days) || days < 0) throw Error('Check the trading dates used for SI cash interest.');
      const periodCashDays = openingCash * days;
      weightedCashDays += periodCashDays;
      accruedDays += days;
      const interest = periodCashDays * rate / 36000;
      total = weightedCashDays * rate / 36000;
      const cashInterest = {openingCash, days, interest, total, unpaid: atExit ? 0 : total - paid};
      const paidNow = atExit ? total : 0;
      paid += paidNow;
      if (atExit) pricedExit = includeInterest(exit, cashInterest, paidNow);
      // Shares are booked daily, but only completed monthly settlements reduce the interest base.
      openingCash = atExit || afterExit ? 0 : Math.max(0, funded - row.spent);
      previousDate = accrualDate;
      return includeInterest(row, cashInterest, paidNow);
    });
    const end = datedRows.at(-1);
    return {
      ...simulation, rows: datedRows, end, exit: pricedExit ?? end,
      profit: end.profit, rate: end.rate, sofr: {rate, accruedDays, weightedCashDays, total}
    };
  }

  const api = {terms, observationSchedule, monthlyPath, simulateDaily, simulate, percentagePriceCents,
    sharesThroughDay, applySofr, isSI, SOFR, defaultScenario};
  root.AccumulatorModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
