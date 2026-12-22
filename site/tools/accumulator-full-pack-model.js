/* The full pack shares the simulator's sizing, daily KO and share allocation. */
(function (root) {
  'use strict';

  const DAY = 86400000;
  const DEPOSIT = 4;
  const OPTION_STEPS = 800;
  const format = root.AccumulatorFormat ?? require('./accumulator-format.js');
  const cents = n => Math.round((n + Number.EPSILON * Math.abs(n)) * 100) / 100;
  const difference = (a, b) => Number((a - b).toFixed(6));
  const day = date => Date.parse(date + 'T12:00:00Z');
  const iso = ms => new Date(ms).toISOString().slice(0, 10);
  const elapsed = (from, to) => (day(to) - day(from)) / DAY;
  const product = quote => root.AccumulatorModel.isSI(quote) ? 'SI' : 'SN';
  const paths = [
    ['Fast rally', [125,148,153,157,162,167,171,176,181,183,185,185,185]],
    ['Mild decline', [125,124,122,121,120,119,118,117,116,114,113,112,111]],
    ['Continued decline', [125,122,119,115,111,107,104,100,96,93,89,85,83]],
    ['Swings around entry', [125,111,134,102,130,106,135,104,131,109,133,116,125]],
    ['Early rally and reversal', [125,141,106,134,102,130,109,133,104,131,111,128,125]],
    ['Deep fall and recovery', [125,102,79,65,69,74,79,83,74,69,74,79,83]]
  ];

  function anniversary(start, months) {
    const d = new Date(day(start));
    const date = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + months + 1, 0);
    d.setUTCDate(Math.min(date, d.getUTCDate()));
    return iso(+d);
  }

  function tradedTerms(input) {
    const {type, fundingMode = 'target', dailyShares, settledShares, refund, settlementDate,
      salePct = 5, rollover, capital} = input;
    if (!['booked', 'target'].includes(fundingMode)) throw Error('Select booked amount or target budget.');
    if (fundingMode === 'booked' && cents(capital) !== capital) {
      throw Error('Enter the booked amount in dollars and cents.');
    }
    if (dailyShares != null && (!Number.isSafeInteger(dailyShares) || dailyShares < 1 || fundingMode !== 'booked')) {
      throw Error('Enter a positive whole daily quantity in booked amount mode.');
    }
    if (!Number.isFinite(salePct) || salePct < .01 || salePct > 1000 || cents(salePct) !== salePct) {
      throw Error('Enter a sale premium from 0.01% to 1,000% with at most two decimal places.');
    }
    if (rollover != null && (!Number.isFinite(rollover) || rollover <= 0 || cents(rollover) !== rollover)) {
      throw Error('Enter a positive rollover price in dollars and cents.');
    }
    let settlement;
    if ([settledShares, refund, settlementDate].some(x => x != null)) {
      if (fundingMode !== 'booked' || !Number.isSafeInteger(settledShares) || settledShares < 0 ||
          !Number.isFinite(refund) || refund < 0 || refund > capital || cents(refund) !== refund ||
          !Number.isFinite(day(settlementDate)) || iso(day(settlementDate)) !== settlementDate) {
        throw Error('In booked mode enter all issuer terms: whole shares, principal refund within the booking and settlement date.');
      }
      settlement = {shares:settledShares, refund, date:settlementDate};
    }
    return {sizing:'daily', traded:true, includeSofr:input.includeSofr ?? (type === 'SI'),
      fundingMode, dailyShares, settlement, salePct, rollover};
  }

  function manualSelection(input, linked, path) {
    const {type, spot, capital, startDate, months, minimum, strike, strikeBasis, ko, koBasis, sizing} = input;
    const along = (value, basis) => basis === 'usd' ? value : spot * value / 100;
    if (![spot, capital, strike, ko].every(n => Number.isFinite(n) && n > 0) ||
        !Number.isInteger(months) || months < 1 || months > 24 ||
        !Number.isInteger(minimum) || minimum < 0 || minimum > months || !Number.isFinite(day(startDate))) {
      throw Error('Enter valid prices, funding, a start date and guarantee months within the tenor.');
    }
    if (input.traded && !root.NvdaSigmaChart.session(startDate)) {
      throw Error('Choose an NVDA trading day. Weekends and market holidays are excluded.');
    }
    const strikePrice = along(strike, strikeBasis);
    const koPrice = along(ko, koBasis);
    const observations = [];
    const knownMonthEnds = [];
    let date = startDate;
    for (let m = 1; m <= months; m++) {
      const end = anniversary(startDate, m);
      while (true) {
        const next = root.NvdaSigmaChart.nextSession(date);
        if (next > end) break;
        observations.push(next);
        date = next;
      }
      knownMonthEnds.push(observations.length);
    }
    const prior = linked?.quote;
    const useQuoteSchedule = prior && product(prior) === type && prior.months === months &&
      linked.startDate === startDate;
    const dailyShares = input.modelShares;
    if (dailyShares != null && (!Number.isSafeInteger(dailyShares) || dailyShares < 1 || sizing !== 'daily' || input.traded)) {
      throw Error('Enter a positive whole number of shares per day.');
    }
    const quote = {
      product: type, months, minimum, days: useQuoteSchedule ? linked.simulation.days : observations.length,
      knownMonthEnds: useQuoteSchedule ? linked.simulation.monthEnds : knownMonthEnds,
      strike: strikePrice / spot * 100, ko: koPrice / spot * 100,
      strikePrice, koPrice, precisePrices: true,
      ...(input.traded ? tradedTerms(input) : sizing === 'daily' && {sizing: 'daily', quantityWithinBudget: dailyShares == null, dailyShares})
    };
    const {terms, monthlyPath, simulateDaily} = root.AccumulatorModel;
    const contract = terms(quote, spot, capital);
    if (quote.rollover != null && quote.rollover >= contract.ko) {
      throw Error('Choose a rollover price below the original knock-out level.');
    }
    const dip = [100,90,75,90,94,96,98,95,97,99,100,101,100];
    const anchors = resample(dip, months, spot).slice(1);
    const daily = path?.daily ?? monthlyPath(quote, spot, anchors);
    const simulation = simulateDaily(quote, spot, capital, daily);
    simulation.daily = daily;
    simulation.observations = useQuoteSchedule ? linked.simulation.observations : observations;
    return {quote, spot, capital, startDate, simulation,
      ...(input.traded && {opening:input.opening, usedOpen:input.usedOpen}), path: path?.label || 'Dip, then recover', manual: true};
  }

  function resample(values, months, spot) {
    return Array.from({length: months + 1}, (_, m) => {
      const pos = m * (values.length - 1) / months;
      const i = Math.floor(pos);
      const next = values[Math.min(i + 1, values.length - 1)];
      return cents(spot * (values[i] + (next - values[i]) * (pos - i)) / values[0]);
    });
  }

  function funding({quote, simulation, capital}) {
    const funded = quote.quantityWithinBudget ? simulation.committed : simulation.payment;
    const basis = quote.quantityWithinBudget ? capital : simulation.payment;
    return {funded, basis, reserve:difference(basis, funded), aboveTarget:difference(funded, capital)};
  }

  // Percentages are in percentage points. Prices stay at contract precision
  // until the tradable cent is chosen; profits use that actual sale limit.
  function koPlan(selection, v) {
    const {startDate, quote, simulation:{strike, ko, payment:capital}, spot} = selection;
    const {shares, cost, principal, koPrice, mark} = v;
    const {settlement, salePct} = quote;
    const micro = price => BigInt(Math.round(price * 1e6));
    const priceGain = price => Number((micro(price) - micro(strike)) * BigInt(shares)) / 1e6;
    const shareReturn = price => shares ? 100 * difference(price, strike) / strike : null;
    // KO in millionths of a dollar x premium factor in basis points.
    // Divide by 10^8 to express the limit in cents, rounding up exactly once.
    const numerator = micro(ko) * BigInt(10000 + Math.round(salePct * 100));
    const sale = Number((numerator + 99999999n) / 100000000n) / 100;
    const near = ko >= 100 ? Math.round(ko * .99) : cents(ko * .99);
    const rollover = quote.rollover ?? (near < ko ? near : Number((ko * .99).toFixed(6)));
    const gain = priceGain(sale);
    const koGain = priceGain(koPrice);
    const rise = difference(sale, koPrice);
    const low = Math.min(strike, spot, rollover, mark);
    const high = Math.max(strike, sale, mark, koPrice, spot);
    // Give contractual levels priority where example prices coincide.
    const levels = new Map([
      [cents(low * .8), 'Downside'], [cents(low * .95), 'Downside'],
      [cents(high * 1.1), 'Upside'], [cents(high * 1.25), 'Upside'],
      [mark, 'Latest'], [spot, 'Fixing'], [rollover, 'Rollover'], [ko, 'KO level'],
      [strike, 'Strike'], [koPrice, 'KO close'], [sale, 'Sell target']
    ]);
    const rows = [...levels].sort(([a],[b]) => a - b).map(([price, label]) =>
      ({label, price, returnPct:shareReturn(price), gain:priceGain(price)}));
    return {confirmed:!!settlement, settlementDate:settlement?.date ?? null,
      koDays:elapsed(startDate, v.koDate), capital, shares, cost, refund:principal,
      koGain, koReturn:shareReturn(koPrice), koCapitalReturn:100 * koGain / capital, currentGain:v.pnl,
      salePct, sale, rise, risePct:100 * rise / koPrice, perShare:difference(sale, strike),
      saleReturn:shareReturn(sale), proceeds:cents(shares * sale), gain, capitalReturn:100 * gain / capital,
      rollover, rolloverDiscount:100 * difference(ko, rollover) / ko, rows};
  }

  // Stop at the first gap. Neither a later breach nor a simulated path can
  // establish what happened on an unobserved session.
  function review(selection, daily, rate = root.AccumulatorModel.SOFR) {
    const {quote, spot, capital, startDate, simulation} = selection;
    const {observations, dailyShares, monthEnds, ko, days, strike, payment} = simulation;
    const latest = daily.at(-1);
    if (!quote.traded || !latest || latest[0] < startDate || !Number.isFinite(latest[1]) || latest[1] <= 0) {
      throw Error('Choose a trade date on or before the latest available NVDA close.');
    }
    const [asOf, mark] = latest;
    const byDate = new Map(daily);
    const closes = [];
    let missing = null;
    for (const date of observations) {
      if (date > asOf) break;
      const price = byDate.get(date);
      if (!Number.isFinite(price) || price <= 0) { missing = date; break; }
      closes.push(price);
      if (cents(price) >= ko) break;
    }
    const checked = closes.length;
    const model = root.AccumulatorModel;
    const run = checked ? model.simulateDaily(quote, spot, capital, closes, undefined, checked) : null;
    const koDate = run?.koDay ? observations[run.koDay - 1] : null;
    const eligible = checked - (koDate ? 1 : 0);
    const extra = run?.exit.extra ?? 0;
    const {settlement} = quote;
    if (settlement && (!koDate || settlement.date < koDate)) {
      throw Error('Issuer settlement requires an observed knock-out on or before the settlement date.');
    }
    const shares = settlement?.shares ?? (eligible * dailyShares + extra);
    const cost = settlement ? Number((shares * strike).toFixed(6)) : run?.exit.spent ?? 0;
    if (settlement && (cost > payment || settlement.refund > cents(difference(payment, cost)))) {
      throw Error('Check the issuer shares and principal refund against the booking. Exclude interest from principal.');
    }
    const principal = settlement?.refund ?? difference(payment, cost);
    const interest = run ? model.applySofr(quote, run, {startDate, observations, rate}).sofr?.total : 0;
    const end = observations[checked - 1] ?? startDate;
    const release = settlement?.date ?? (koDate ? observations[Math.max(checked, simulation.guaranteeDay)-1] : null);
    const settledDays = monthEnds.filter(day => day <= eligible).at(-1) ?? 0;
    const delivered = release && release <= asOf ? shares : Math.min(shares, settledDays * dailyShares);
    const value = cents(shares * cents(mark));
    const koValue = koDate ? cents(shares * run.exit.price) : null;
    const status = missing ? 'Incomplete history' : koDate ? 'KO triggered' :
      !checked ? 'Awaiting first close' : checked === days ? 'Matured without KO' : 'No KO';
    const result = {asOf, mark:cents(mark), status, calendarDays:elapsed(startDate, asOf),
      sessions:daily.filter(([date]) => date > startDate && date <= asOf).length,
      checked, closes:closes.map(cents), eligible, missing, end, shares, extra, delivered, cost, principal, value,
      pnl:difference(value, cost), koDate, koPrice:koDate ? run.exit.price : null, koValue,
      release, interest:quote.includeSofr ? interest : null};
    if (koDate) result.plan = koPlan(selection, result);
    return result;
  }

  function build(selection, rate = root.AccumulatorModel.SOFR) {
    const {quote, simulation, spot, capital, startDate} = selection;
    const model = root.AccumulatorModel;
    const {strike, ko, days, monthEnds, observations} = simulation;
    const months = quote.months;
    const type = product(quote);
    const withSofr = quote.traded ? quote.includeSofr : type === 'SI';
    const {funded, basis, reserve, aboveTarget} = funding(selection);
    const lastObservation = observations.at(-1);
    const trigger = Math.ceil(ko * 100 - 1e-8) / 100;
    const quiet = Math.max(0, Math.min(spot, trigger - .01));

    function cashFlow(run) {
      const {exit, koDay, guaranteeDay} = run;
      const releaseDay = koDay ? Math.max(koDay, guaranteeDay) : days;
      const release = observations[releaseDay - 1];
      const unused = Math.max(0, difference(funded, exit.spent));
      const {sofr: interest} = model.applySofr(quote, run, {startDate, observations, rate, funded});
      const sofr = interest?.total ?? null;
      const refunded = unused + (sofr ?? 0);
      const fdDays = elapsed(release, lastObservation);
      return {
        shareCost: exit.spent, shares: exit.shares, unused, releaseDay, release,
        daysToRelease: elapsed(startDate, release),
        dayDollars: interest?.weightedCashDays ?? 0, interestDays: interest?.accruedDays ?? 0,
        sofr, refunded,
        fdDays, fd: refunded * DEPOSIT / 100 * fdDays / 365
      };
    }

    function run(daily, throughDay) {
      return model.simulateDaily(quote, spot, capital, daily, undefined, throughDay);
    }

    const checkpointDays = [1,3,6,9].map((month, i) => {
      const end = monthEnds[Math.min(month, months) - 1];
      return months >= 9 ? end : Math.min(end, Math.round(days * (i + 1) / 5));
    });
    const outcomes = [...checkpointDays, null].map(koDay => {
      const daily = Array(days).fill(quiet);
      if (koDay) daily[koDay - 1] = trigger;
      const result = run(daily);
      return {run: result, ...cashFlow(result), label: koDay ? 'KO day ' + result.koDay + ' / M' + result.koMonth : 'No KO'};
    });
    const flat = run(Array(days).fill(spot));
    const scenarioRows = paths.map(([name, values]) => {
      const anchors = resample(values, months, spot)
        .map((price, index) => index === 0 || price === spot ? spot : format.pdfScenarioPrice(price));
      const result = run(model.monthlyPath(quote, spot, anchors.slice(1)));
      const end = anchors.at(-1);
      const outright = root.AccumulatorBenchmark.buyAndHold(basis, spot, end);
      const sleeve = basis / months;
      const dca = anchors.slice(0, -1).reduce((sum, price) =>
        sum + (price > 0 ? Math.floor(sleeve / price) * (end - price) : 0), 0);
      return {name, anchors, result, end, accu: result.exit.shares * (end - strike), outright: outright.pnl, dca};
    });
    return {
      type, withSofr, rate, deposit: DEPOSIT, selection, strike, ko, spot, months, days,
      funded, basis, reserve, aboveTarget, trigger, quiet, lastObservation, outcomes, paths: scenarioRows, flat,
      flatFlow: cashFlow(flat), selectedFlow: cashFlow(simulation)
    };
  }

  function optionComparison(report, path) {
    const {basis, months, spot} = report;
    const {anchors, end} = path;
    const {tree} = root.OptionsMath;
    const fair = (type, s, k, tenor, month) => tree(s, k, tenor / 12, .04, 0, month ? .4 : .5, type, true, OPTION_STEPS);
    const sleeve = basis / months;
    let put = 0;
    let putPremium = 0;
    let putCount = 0;
    for (let m = 0; m < months; m++) {
      const s = anchors[m];
      const k = s * .9;
      if (!k || sleeve < k * 100) continue;
      const premium = fair('put', s, k, 1, m) * 100;
      putCount++;
      putPremium += premium;
      put += premium + (anchors[m + 1] < k ? (end - k) * 100 : 0);
    }
    const owned = Math.floor(basis / spot);
    const covered = Math.floor(owned / 100) * 100;
    let callPremium = 0;
    let called = null;
    for (let m = 0; covered && m < months && called === null; m += 4) {
      const s = anchors[m];
      if (s < spot) continue;
      const tenor = Math.min(4, months - m);
      const k = s * 1.15;
      callPremium += fair('call', s, k, tenor, m) * covered;
      if (anchors[m + tenor] > k) called = k;
    }
    const call = callPremium + (owned - covered) * (end - spot) + covered * ((called ?? end) - spot);
    return {put, putPremium, putCount, call, callPremium, covered};
  }

  const api = {get SOFR() { return root.AccumulatorModel.SOFR; }, OPTION_STEPS, day, iso, product,
    manualSelection, funding, review, build, optionComparison};
  root.AccumulatorFullPackModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);

