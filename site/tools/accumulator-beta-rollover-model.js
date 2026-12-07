// Funded, Normal structured-note accumulator rollover scenarios. Dollar amounts in the ledger are integer cents.
(function (root) {
  'use strict';

  const model = root.AccumulatorModel ??
    (typeof module === 'object' && module.exports ? require('./accumulator-beta-model.js') : null);
  const minimumCapital = 300000;
  const decuMinimum = 16000000;
  const defaultQuoteIds = ['sn-12-105-2', 'sn-12-115-2', 'sn-12-120-3'];
  const cents = value => Math.round((value + Number.EPSILON * Math.abs(value)) * 100);
  const maximumMonths = 14;
  const defaultDecu = {strike: 190, ko: 95, minimum: 1, months: 9};

  function makePath(spot, rise, interval, dailyRise, options = {}) {
    if (![spot, rise].every(value => Number.isFinite(value) && value >= 1 && value <= 10000) ||
        !Number.isInteger(interval) || interval < 1 || interval > 63) {
      throw Error('Enter a starting spot and price rise between $1 and $10,000 and 1 to 63 trading days per move.');
    }
    const {months = 4, mode = 'rise', pullback = (cents(spot) + 2 * cents(rise)) / 100, checkpoints = []} = options;
    if (!Number.isInteger(months) || months < 1 || months > maximumMonths ||
        !['rise', 'pullback', 'sideways'].includes(mode) || !Array.isArray(checkpoints)) {
      throw Error('Choose a price path from 1 to 14 months.');
    }
    const opening = cents(spot);
    const increase = cents(rise);
    const third = opening + 3 * increase;
    if (mode === 'pullback' && (!Number.isFinite(pullback) || pullback < 0 || cents(pullback) >= third)) {
      throw Error('Enter a nonnegative pullback price below the Month 3 price.');
    }
    const marks = [opening];
    for (let month = 1; month <= months; month++) {
      const checkpoint = checkpoints[month - 5];
      if (checkpoint != null && (!Number.isFinite(checkpoint) || checkpoint < 0 || checkpoint > 1000000)) {
        throw Error('Enter valid prices for the later checkpoints.');
      }
      let mark = marks.at(-1);
      if (month <= 3 || mode === 'rise') mark += increase;
      if (month === 4 && mode === 'pullback') mark = cents(pullback);
      marks.push(checkpoint == null ? mark : cents(checkpoint));
    }
    return Array.from({length: months * interval + 1}, (_, day) => {
      const month = Math.floor(day / interval);
      const mark = marks[month];
      const fraction = (day % interval) / interval;
      return (mark + (dailyRise && fraction ? Math.round(fraction * (marks[month + 1] - mark)) : 0)) / 100;
    });
  }

  function evaluateDecumulator(path, entry, gate, settings) {
    const {strike, ko, minimum, months} = {...defaultDecu, ...settings};
    if (!Number.isFinite(strike) || strike < 0.01 || strike > 1000000 ||
        !Number.isFinite(ko) || ko <= 0 || ko >= 100 ||
        !Number.isInteger(months) || months < 1 || months > 36 ||
        !Number.isInteger(minimum) || minimum < 0 || minimum > months) {
      return {decuIssue: 'Check the Decu sell strike, downside KO, guarantee and tenor.'};
    }
    const entryDay = entry.entryDay;
    const spot = entry.spot;
    const strikeCents = cents(strike);
    const koCents = Math.round(cents(spot) * ko / 100);
    if (koCents === 0 || strikeCents <= koCents) {
      return {decuIssue: 'The Decu sell strike must exceed its positive downside KO price.'};
    }

    const {days, guaranteeDay} = model.observationSchedule({months, minimum,
      ...(![3, 6, 9, 12].includes(months) && {days: 21 * months})});
    const sharesPerDay = Math.floor(gate.shares / days);
    if (!sharesPerDay) return {decuIssue: 'Eligible shares cannot cover one share per trading day for this Decu tenor.'};
    const maxShares = sharesPerDay * days;
    const guaranteedShares = sharesPerDay * guaranteeDay;
    const horizon = Math.min(days, path.length - 1 - entryDay);
    const observations = path.slice(entryDay + 1, entryDay + 1 + horizon);
    const koOffset = observations.findIndex(close => cents(close) <= koCents) + 1;
    // Normal Decu accrues up to the day before a downside KO, or through the guarantee if longer.
    const saleDays = Math.min(horizon, koOffset ? Math.max(koOffset - 1, guaranteeDay) : days);
    const endOffset = Math.min(horizon, koOffset ? Math.max(koOffset, guaranteeDay) : days);
    const sold = saleDays * sharesPerDay;
    const proceeds = sold * strikeCents;
    const holdDifference = proceeds - sold * cents(path.at(-1));
    if (![proceeds, holdDifference].every(Number.isSafeInteger)) {
      return {decuIssue: 'Enter a smaller Decu size or strike.'};
    }
    let status = horizon === days ? 'Maturity' : 'Open';
    if (koOffset) status = horizon < guaranteeDay ? 'Guarantee' : 'KO';
    return {decu: {entryDay, spot, strike: strikeCents / 100, ko: koCents / 100, minimum, months,
      sharesPerDay, coveredShares: gate.shares, maxShares, guaranteeDay, guaranteedShares,
      koDay: koOffset ? entryDay + koOffset : 0, endDay: entryDay + endOffset, status, sold, proceeds, holdDifference}};
  }

  function evaluate(path, quotes, budget, pending = [], unavailableShares = 0, options = {}) {
    if (!Number.isFinite(budget) || budget < minimumCapital || budget > 100000000 ||
        !Number.isInteger(unavailableShares) || unavailableShares < 0) {
      throw Error('Enter USD 300,000 to 100,000,000 per note and a whole number of unavailable shares.');
    }
    let day = 0;
    let shares = 0;
    let settled = 0;
    let cost = 0;
    const {capitalLimit, stopDay = Infinity, cashBuyDays = []} = options;
    let cash = capitalLimit ?? 0;
    let injected = cash;
    let awaitingCash = 0;
    let reserved = 0;
    let kos = 0;
    let cashShares = 0;
    let cashShareCost = 0;
    let nextCashBuy = 0;
    let fundingFailure;
    function buyAvailableThrough(lastDay) {
      while (cashBuyDays[nextCashBuy] <= lastDay) {
        const price = cents(path[cashBuyDays[nextCashBuy++]]);
        if (price <= 0) continue;
        const units = Math.floor(cash / price);
        cash -= units * price;
        cashShares += units;
        cashShareCost += units * price;
      }
    }
    const legs = [];
    for (const [index, quote] of quotes.entries()) {
      if (!quote || day >= stopDay) break;
      const spot = path[day];
      const terms = model.terms(quote, spot, budget);
      const payment = cents(terms.payment);
      const funding = Math.max(cents(budget), payment);
      if (capitalLimit != null && funding > cash) {
        fundingFailure = {day, required: funding, available: cash, kind: index ? 'Rollover' : 'Opening note'};
        break;
      }
      const topUp = Math.max(0, funding - cash);
      const freeBefore = cash;
      cash += topUp - payment;
      injected += topUp;

      const observations = path.slice(day + 1, day + terms.days + 1);
      const result = observations.length
        ? model.simulateDaily(quote, spot, budget, observations, undefined, observations.length) : null;
      const exit = result?.exit;
      const status = result?.koDay ? 'KO' :
        observations.length === terms.days ? 'Maturity' : 'Open';
      const acquired = exit?.shares ?? 0;
      const spent = cents(exit?.spent ?? 0);
      const release = cents(exit?.refunded ?? 0);
      const inTransit = status === 'KO' && pending[index];
      const endDay = day + (result?.koDay || observations.length);
      buyAvailableThrough(endDay - 1);
      shares += acquired;
      cost += spent;
      reserved = status === 'Open' ? payment - spent : 0;
      if (status === 'KO') {
        kos++;
        day += result.koDay;
        if (inTransit) awaitingCash += release;
        else {
          settled += acquired;
          cash += release;
        }
      } else if (status === 'Maturity') {
        cash += release;
        settled += acquired;
      }
      buyAvailableThrough(endDay);
      legs.push({
        quote, spot, entryDay: status === 'KO' ? day - result.koDay : day,
        terms, payment, funding, freeBefore, topUp, status,
        endDay, mark: exit?.price ?? spot,
        acquired, spent, release, inTransit, shares, settled, cash, awaitingCash,
        eligibleShares: Math.max(0, settled - unavailableShares)
      });
      if (status !== 'KO') break;
    }

    buyAvailableThrough(path.length - 1);

    const third = legs[2];
    const fourth = legs[3];
    const gate = decumulatorGate(third?.status === 'KO' ? third : null);
    const {decu = null, decuIssue = ''} = options.decu && gate.eligible && fourth
      ? evaluateDecumulator(path, fourth, gate, options.decu) : {};
    const mark = path.at(-1);
    const value = shares * cents(mark);
    const sold = decu?.sold ?? 0;
    const remainingShares = shares - sold;
    const remainingValue = remainingShares * cents(mark);
    const saleProceeds = decu?.proceeds ?? 0;
    const holdDifference = decu?.holdDifference ?? 0;
    const netGain = remainingValue + saleProceeds - cost + cashShares * cents(mark) - cashShareCost;
    const open = legs.at(-1);
    const committed = open?.status === 'Open' ? (open.terms.dailyShares ? open.terms.dailyShares * open.terms.days :
      open.terms.maximum * open.quote.months) - open.acquired : 0;
    return {legs, shares, settled, kos, cost, cash, injected, awaitingCash, reserved, mark, value,
      gain: value - cost, decu, decuIssue, remainingShares, remainingSettled: settled - sold, remainingValue, saleProceeds,
      holdDifference, cashShares, cashShareCost, netGain, committed, fundingFailure,
      returnOnFunding: injected ? 100 * netGain / injected : null};
  }

  function decumulatorGate(lastKo) {
    if (!lastKo) return {eligible: false, shares: 0, needed: 0, value: 0, shortfall: decuMinimum};
    const {mark, eligibleShares: shares} = lastKo;
    const spotCents = cents(mark);
    const needed = Math.ceil(decuMinimum / spotCents);
    const value = shares * spotCents;
    return {eligible: shares >= needed, shares, needed, value, shortfall: Math.max(0, decuMinimum - value)};
  }

  const api = {makePath, evaluate, evaluateDecumulator, decumulatorGate, minimumCapital, defaultQuoteIds, defaultDecu, maximumMonths};
  root.AccumulatorRolloverModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
