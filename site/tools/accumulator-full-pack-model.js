/* The full pack shares the simulator's sizing, daily KO and share allocation. */
(function (root) {
  'use strict';

  const DAY = 86400000;
  const SOFR = 4.25;
  const DEPOSIT = 4;
  const OPTION_STEPS = 800;
  const cents = n => Math.round((n + Number.EPSILON * Math.abs(n)) * 100) / 100;
  const difference = (a, b) => Number((a - b).toFixed(6));
  const day = date => Date.parse(date + 'T12:00:00Z');
  const iso = ms => new Date(ms).toISOString().slice(0, 10);
  const elapsed = (from, to) => (day(to) - day(from)) / DAY;
  const product = quote => /\bSI\b/.test(quote.product) ? 'SI' : 'SN';
  const paths = [
    ['Fast rally', [125,148,153,157,162,167,171,176,181,183,185,185,185]],
    ['Mild decline', [125,124,122,121,120,119,118,117,116,114,113,112,111]],
    ['Continued decline', [125,122,119,115,111,107,104,100,96,93,89,85,83]],
    ['Swings below reference KO', [125,111,134,102,130,106,135,104,131,109,133,116,125]],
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

  function manualSelection(input, linked) {
    const {type, spot, capital, startDate, months, minimum, strike, strikeBasis, ko, koBasis, sizing} = input;
    const along = (value, basis) => basis === 'usd' ? value : spot * value / 100;
    if (![spot, capital, strike, ko].every(n => Number.isFinite(n) && n > 0) ||
        !Number.isInteger(months) || months < 1 || months > 24 ||
        !Number.isInteger(minimum) || minimum < 0 || minimum > months || !Number.isFinite(day(startDate))) {
      throw Error('Enter valid prices, funding, a start date and guarantee months within the tenor.');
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
    const quote = {
      product: type, months, minimum, days: useQuoteSchedule ? linked.simulation.days : observations.length,
      knownMonthEnds: useQuoteSchedule ? linked.simulation.monthEnds : knownMonthEnds,
      strike: strikePrice / spot * 100, ko: koPrice / spot * 100,
      strikePrice, koPrice, precisePrices: true,
      ...(sizing === 'daily' && {sizing: 'daily', quantityWithinBudget: true})
    };
    const {terms, monthlyPath, simulateDaily} = root.AccumulatorModel;
    terms(quote, spot, capital);
    const dip = [100,90,75,90,94,96,98,95,97,99,100,101,100];
    const anchors = resample(dip, months, spot).slice(1);
    const daily = monthlyPath(quote, spot, anchors);
    const simulation = simulateDaily(quote, spot, capital, daily);
    simulation.daily = daily;
    simulation.observations = useQuoteSchedule ? linked.simulation.observations : observations;
    return {quote, spot, capital, startDate, simulation, path: 'Dip, then recover', manual: true};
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

  function build(selection, rate = SOFR) {
    const {quote, simulation, spot, capital, startDate} = selection;
    const model = root.AccumulatorModel;
    const {strike, ko, days, monthEnds, observations} = simulation;
    const months = quote.months;
    const type = product(quote);
    const withSofr = type === 'SI';
    if (withSofr && (!Number.isFinite(rate) || rate < 0 || rate > 100)) {
      throw Error('Enter an annual rate between 0% and 100%.');
    }
    const {funded, basis, reserve, aboveTarget} = funding(selection);
    const lastObservation = observations.at(-1);
    const trigger = Math.ceil(ko * 100 - 1e-8) / 100;
    const quiet = Math.max(0, Math.min(spot, trigger - .01));

    function cashFlow(run) {
      const {exit, koDay, guaranteeDay} = run;
      const releaseDay = koDay ? Math.max(koDay, guaranteeDay) : days;
      const release = observations[releaseDay - 1];
      const unused = Math.max(0, difference(funded, exit.spent));
      let dayDollars = 0;
      let balance = funded;
      let previous = startDate;
      if (withSofr) {
        for (let i = 0; i < releaseDay; i++) {
          const date = observations[i];
          dayDollars += balance * elapsed(previous, date);
          const acquired = Math.min(exit.shares, model.sharesThroughDay(run, i + 1));
          balance = Math.max(0, difference(funded, acquired * strike));
          previous = date;
        }
      }
      const fdDays = elapsed(release, lastObservation);
      return {
        shareCost: exit.spent, shares: exit.shares, unused, releaseDay, release,
        daysToRelease: elapsed(startDate, release), dayDollars,
        sofr: withSofr ? dayDollars * rate / 100 / 360 : null,
        fdDays, fd: unused * DEPOSIT / 100 * fdDays / 365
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
      const anchors = resample(values, months, spot);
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

  const api = {SOFR, OPTION_STEPS, day, iso, product, manualSelection, funding, build, optionComparison};
  root.AccumulatorFullPackModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
