// Shared-capital NVDA scenarios. Portfolio balances and premiums are in USD cents.
(function (root) {
  'use strict';

  const rollover = root.AccumulatorRolloverModel ??
    (typeof module === 'object' && module.exports ? require('./accumulator-beta-rollover-model.js') : null);
  const cents = dollars => Math.round(dollars * 100);
  const contract = 100;
  const rate = 0.04;
  const putIds = [rollover.defaultQuoteIds[0], 'sn-12-110-2', rollover.defaultQuoteIds[2]];
  const presets = [
    {name: 'Steady rally', code: 'AAAAAAAAAAAAAA'},
    {name: 'Rally with pauses', code: 'AAAAABAAAB'},
    {name: 'Rally with pullbacks', code: 'AAAABCAAABC'},
    {name: 'Three rises, three falls', code: 'AAACCC', milestone: 6}
  ];

  function makeScenario(code, {spot, rise, interval, months, daily}) {
    const moves = code.trim().toUpperCase();
    if (!/^[A-E]{1,14}$/.test(moves)) throw Error('Use 1 to 14 letters from A to E.');
    const prices = [cents(spot)];
    const cashBuyDays = [];
    let stopDay = Infinity;
    for (let month = 1; month <= months; month++) {
      const move = moves[month - 1] ?? 'B';
      const change = move === 'A' ? cents(rise) : move === 'C' ? -cents(rise) : 0;
      prices.push(Math.max(0, prices.at(-1) + change));
      if (move === 'D') stopDay = Math.min(stopDay, month * interval);
      if (move === 'E') cashBuyDays.push(month * interval);
    }
    const path = Array.from({length: months * interval + 1}, (_, day) => {
      const month = Math.floor(day / interval);
      const elapsed = day % interval;
      const offset = daily && elapsed ? Math.round((prices[month + 1] - prices[month]) * elapsed / interval) : 0;
      return (prices[month] + offset) / 100;
    });
    return {code: moves.padEnd(months, 'B').slice(0, months), path, prices, stopDay, cashBuyDays};
  }

  function normal(x) {
    const t = 1 / (1 + 0.2316419 * Math.abs(x));
    const tail = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * t *
      (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x < 0 ? tail : 1 - tail;
  }

  function intrinsic(type, spot, strike) {
    return type === 'P' ? Math.max(0, strike - spot) : Math.max(0, spot - strike);
  }

  function optionValue(type, spot, strike, years, iv) {
    const floor = intrinsic(type, spot, strike);
    if (spot <= 0 || years <= 0) return floor;
    const v = iv * Math.sqrt(years);
    const d1 = (Math.log(spot / strike) + (rate + iv * iv / 2) * years) / v;
    const d2 = d1 - v;
    const discounted = strike * Math.exp(-rate * years);
    const theoretical = type === 'P'
      ? discounted * normal(-d2) - spot * normal(-d1)
      : spot * normal(d1) - discounted * normal(d2);
    return Math.max(floor, theoretical);
  }

  function parseChain(input) {
    const expiries = new Map();
    for (const line of input.split(/\r?\n/)) {
      const [symbol, date, strikeRaw, , bidRaw, askRaw, , , , , ivRaw] = line.trim().split('\t');
      const match = /^NVDA(\d{6})([CP])\d{8}$/.exec(symbol);
      if (!match || !ivRaw) continue;
      const strike = Number(strikeRaw.replaceAll(',', ''));
      const bid = Number(bidRaw);
      const ask = Number(askRaw);
      const iv = parseFloat(ivRaw) / 100;
      const stamp = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(date);
      if (!stamp || !(strike > 0 && bid >= 0 && ask > 0 && ask >= bid && iv > 0 && iv <= 5)) continue;
      const [, expiry, side] = match;
      if (!expiries.has(expiry)) expiries.set(expiry, {P: new Map(), C: new Map(), quoteDay: 0});
      const series = expiries.get(expiry);
      series[side].set(strike, {strike, bid, ask, iv});
      series.quoteDay = Math.max(series.quoteDay, Date.UTC(+stamp[3], +stamp[2] - 1, +stamp[1]));
    }
    const selected = [...expiries].filter(([, sides]) => sides.P.size >= 2 && sides.C.size >= 2)
      .sort((a, b) => (b[1].P.size + b[1].C.size) - (a[1].P.size + a[1].C.size) || a[0].localeCompare(b[0]))[0];
    if (!selected) throw Error('Paste NVDA call and put rows with tab-separated strike, bid, ask and IV.');
    const [expiry, {P, C, quoteDay}] = selected;
    const expiryDay = Date.UTC(2000 + +expiry.slice(0, 2), +expiry.slice(2, 4) - 1, +expiry.slice(4));
    if (expiryDay <= quoteDay) throw Error('The chain expiry must follow its latest trade date.');
    const years = (expiryDay - quoteDay) / (365 * 86400000);
    const pairs = [...C.values()].filter(call => P.has(call.strike)).map(call => {
      const put = P.get(call.strike);
      return {strike: call.strike, difference: (call.bid + call.ask - put.bid - put.ask) / 2};
    }).sort((a, b) => Math.abs(a.difference) - Math.abs(b.difference));
    if (!pairs.length) throw Error('The chain needs at least one strike quoted on both sides.');
    const anchor = pairs[0].strike * Math.exp(-rate * years) + pairs[0].difference;
    if (anchor <= 0) throw Error('The chain did not imply a positive reference spot.');
    const sorted = side => [...side.values()].sort((a, b) => a.strike - b.strike);
    return {P: sorted(P), C: sorted(C), anchor, expiry: new Date(expiryDay).toISOString().slice(0, 10)};
  }

  function interpolate(rows, strike, field, clamp) {
    const next = rows.findIndex(row => row.strike >= strike);
    if (next === 0) return clamp || rows[0].strike === strike ? rows[0][field] : null;
    if (next < 0) return clamp ? rows.at(-1)[field] : null;
    const lower = rows[next - 1], upper = rows[next];
    return lower[field] + (upper[field] - lower[field]) * (strike - lower.strike) / (upper.strike - lower.strike);
  }

  function option(type, spot, strike, days, settings) {
    const {chain, iv, haircut} = settings;
    const volatility = chain && spot > 0 ? interpolate(chain[type], strike * chain.anchor / spot, 'iv', true) : iv;
    const floor = intrinsic(type, spot, strike);
    const gross = optionValue(type, spot, strike, days / 252, volatility);
    const credit = floor + (gross - floor) * (1 - haircut);
    return {gross: cents(gross), credit: cents(credit), volatility, intrinsic: cents(floor)};
  }

  function stock(scenario, settings, capital, dca) {
    let cash = capital, shares = 0;
    const installment = Math.floor(capital / settings.months);
    const buy = (budget, price) => {
      const units = price > 0 ? Math.floor(budget / price) : 0;
      cash -= units * price;
      shares += units;
    };
    if (!dca) buy(cash, scenario.prices[0]);
    let carried = 0;
    return scenario.prices.slice(1).map((price, index) => {
      if (scenario.code[index] === 'E') buy(cash, price);
      if (dca) {
        carried += installment;
        const before = cash;
        buy(index + 1 === settings.months ? cash : Math.min(cash, carried), price);
        carried -= before - cash;
      }
      return {pnl: cash + shares * price - capital, cash, shares};
    });
  }

  function shortPut(scenario, settings, capital, putStrike, callStrike) {
    const {interval} = settings;
    const assignmentPerContract = putStrike * contract;
    const fixedContracts = settings.putContracts ?? Math.floor(capital / assignmentPerContract);
    const assignmentCash = fixedContracts * assignmentPerContract;
    let cash = capital, shares = 0, assigned = 0, called = 0, putPremium = 0, callPremium = 0, firstAssignment = 0;
    let fundingFailure;
    return scenario.prices.slice(1).map((price, index) => {
      const type = assigned ? 'C' : 'P';
      let committedDuring = 0;
      if (index * interval < scenario.stopDay) {
        const strike = type === 'P' ? putStrike : callStrike;
        const canFundPut = fixedContracts > 0 && cash >= assignmentCash;
        if (type === 'P' && !canFundPut && !fundingFailure) {
          fundingFailure = {day: index * interval, required: assignmentCash || assignmentPerContract,
            available: cash, kind: 'Put collateral'};
        }
        const contracts = type === 'P' ? (canFundPut ? fixedContracts : 0) : Math.floor((assigned - called) / contract);
        const units = contracts * contract;
        if (type === 'P') committedDuring = units;
        const credit = option(type, scenario.prices[index] / 100, strike / 100, interval, settings).credit * units;
        cash += credit;
        if (type === 'P') {
          putPremium += credit;
          if (price < strike && units) {
            shares += units;
            cash -= units * strike;
            assigned = units;
            firstAssignment = index + 1;
          }
        } else {
          callPremium += credit;
          if (price > strike && units) {
            shares -= units;
            cash += units * strike;
            called += units;
          }
        }
      }
      if (scenario.code[index] === 'E' && price > 0) {
        const units = Math.floor(cash / price);
        shares += units;
        cash -= units * price;
      }
      const nextReserved = !assigned && index + 2 < scenario.prices.length && (index + 1) * interval < scenario.stopDay && cash >= assignmentCash ?
        assignmentCash : 0;
      return {pnl: cash + shares * price - capital, cash, shares, assigned, called,
        firstAssignment, putPremium, callPremium, fundingFailure, committedDuring,
        committed: nextReserved ? fixedContracts * contract : 0, unencumbered: cash - nextReserved};
    });
  }

  function overlayEntry(test, stopDay) {
    let gate;
    for (const leg of test.legs) {
      if (leg.status === 'Open' || leg.endDay >= stopDay) break;
      gate = rollover.decumulatorGate(leg);
      if (gate.eligible) return {entry: {entryDay: leg.endDay, spot: leg.mark}, gate};
    }
    return {gate};
  }

  function coveredCall(coverage, scenario, horizon, settings) {
    const {entry, gate} = coverage;
    if (!entry) return {pnl: 0, sold: 0, premium: 0, liability: 0, proceeds: 0, covered: 0};
    const strike = cents(settings.decu.strike);
    const units = Math.floor(gate.shares / contract) * contract;
    let premium = 0;
    for (let day = entry.entryDay; day < horizon && day < scenario.stopDay && units; day += settings.interval) {
      const expiry = day + settings.interval;
      premium += units * option('C', scenario.path[day], strike / 100, settings.interval, settings).credit;
      if (expiry > horizon) {
        const liability = units * option('C', scenario.path[horizon], strike / 100, expiry - horizon, settings).gross;
        return {pnl: premium - liability, sold: 0, premium, liability, proceeds: 0, covered: units};
      }
      const fixing = cents(scenario.path[expiry]);
      if (fixing > strike) {
        const proceeds = units * strike;
        return {pnl: premium + proceeds - units * cents(scenario.path[horizon]), sold: units, premium, liability: 0, proceeds, covered: units};
      }
    }
    return {pnl: premium, sold: 0, premium, liability: 0, proceeds: 0, covered: units};
  }

  function compare(codes, settings, quotes) {
    const [base, mid, high] = rollover.defaultQuoteIds.map(id => quotes.get(id));
    const lower = quotes.get(putIds[1]);
    if (![base, lower, mid, high].every(Boolean)) {
      throw Error('The current structured-note grid is missing a benchmark quote.');
    }
    const scenarios = codes.map(code => makeScenario(code, settings));
    const plans = [base, lower, mid, high].map(quote => Array(settings.months + 1).fill(quote));
    const capital = settings.capitalLimit ?? Math.max(...scenarios.flatMap(scenario => plans.map(plan =>
      rollover.evaluate(scenario.path, plan, settings.budget, [], 0, {stopDay: scenario.stopDay}).injected)));
    const decu = settings.decu;
    const opening = settings.spot;
    const puts = putIds.map(id => {
      const quote = quotes.get(id);
      const buyStrike = Math.round(cents(opening) * cents(quote.strike) / 10000);
      const ko = Math.round(cents(opening) * cents(quote.ko) / 10000);
      const strike = settings.putBasis === 'ko' ? ko : buyStrike;
      const {gross, credit, volatility, intrinsic: floor} = option('P', opening, strike / 100, settings.interval, settings);
      return {name: quote.ko + '% KO', buyStrike, ko, strike, gross, credit, volatility, floor,
        contracts: settings.putContracts ?? Math.floor(capital / (strike * contract)),
        bidProxy: settings.chain ? interpolate(settings.chain.P, strike / 100, 'bid', false) : null};
    });
    function replay(scenario) {
      const outright = stock(scenario, settings, capital, false);
      const dca = stock(scenario, settings, capital, true);
      const putPaths = puts.map(put => shortPut(scenario, settings, capital, put.strike, put.ko));
      function positions(day) {
        const path = scenario.path.slice(0, day + 1);
        const limits = {capitalLimit: capital, stopDay: scenario.stopDay, cashBuyDays: scenario.cashBuyDays};
        const notes = plans.map(plan => rollover.evaluate(path, plan, settings.budget, [], settings.unavailable, limits));
        const coverages = notes.map(test => overlayEntry(test, scenario.stopDay));
        const reference = settings.decuReference ?? settings.spot + 3 * settings.rise;
        const decuTerms = coverages.map(({entry}) => entry && settings.decuStrikeMode === 'entry'
          ? {...decu, strike: cents(decu.strike * entry.spot / reference) / 100} : decu);
        const holdings = notes.map(test => {
          const first = test.legs.find(leg => leg.status === 'KO');
          return {pnl: test.netGain, shares: test.shares + test.cashShares,
            cash: test.cash, reserved: test.reserved, notes: test.legs.length, kos: test.kos,
            committed: test.committed, fundingFailure: test.fundingFailure,
            openingKo: test.legs[0]?.terms.ko,
            firstKo: first && {day: first.endDay, mark: first.mark}};
        });
        const paired = holdings.map((hold, index) => {
          const {entry, gate} = coverages[index];
          const overlay = entry ? rollover.evaluateDecumulator(path, entry, gate, decuTerms[index]) : {};
          return {...hold, decu: overlay.decu, decuIssue: overlay.decuIssue, decuGate: gate,
            decuStopped: day >= scenario.stopDay, pnl: hold.pnl + (overlay.decu?.holdDifference ?? 0),
            shares: hold.shares - (overlay.decu?.sold ?? 0), cash: hold.cash + (overlay.decu?.proceeds ?? 0)};
        });
        const call = coveredCall(coverages[0], scenario, day, {...settings, decu: decuTerms[0]});
        const [uneventful, hold110, hold115, hold120] = holdings;
        const covered = {...uneventful, pnl: uneventful.pnl + call.pnl, call,
          shares: uneventful.shares - call.sold, cash: uneventful.cash + call.premium + call.proceeds};
        return {accus: notes, accuResults: [paired[0], covered, uneventful, hold115, hold120], hold110, paired};
      }
      const openingNotes = positions(0);
      const months = scenario.prices.slice(1).map((mark, index) => {
        const {accus, accuResults, hold110, paired} = positions((index + 1) * settings.interval);
        return {mark, move: scenario.code[index], accus, results: [...accuResults,
          outright[index], dca[index], ...putPaths.map(put => put[index]), hold110, ...paired.slice(1)]};
      });
      return {...scenario, months, openingAccus: openingNotes.accus};
    }
    return {capital, puts, decu, scenarios: scenarios.map(replay)};
  }

  function exits(scenario, settings, day, shares, horizon, strike) {
    const spot = scenario.path[day];
    const terminal = cents(scenario.path[horizon]);
    const gate = rollover.decumulatorGate({mark: spot, eligibleShares: shares});
    const entry = {entryDay: day, spot};
    const terms = {...settings.decu, strike};
    const holdValue = shares * terminal;
    const call = coveredCall({entry, gate}, scenario, horizon, {...settings, decu: terms});
    const overlay = gate.eligible && day < scenario.stopDay ?
      rollover.evaluateDecumulator(scenario.path.slice(0, horizon + 1), entry, gate, terms) : {};
    const choices = [
      {name:'Hold', shares, premium:0, proceeds:0, liability:0, comment:'Shares stay invested.'},
      {name:'Covered call', shares:shares - call.sold, premium:call.premium, proceeds:call.proceeds,
        liability:call.liability, comment:call.covered ? call.covered + ' shares covered in whole contracts.' : 'No contract written.'},
      {name:'Decu', shares:shares - (overlay.decu?.sold ?? 0), premium:0, proceeds:overlay.decu?.proceeds ?? 0,
        liability:0, comment:overlay.decu ? overlay.decu.status : overlay.decuIssue ||
          (day >= scenario.stopDay ? 'New contracts stopped by D.' : 'Eligible shares are below the $160,000 minimum.')}
    ];
    return choices.map(choice => {
      const wealth = choice.shares * terminal + choice.premium + choice.proceeds - choice.liability;
      return {...choice, wealth, delta:wealth - holdValue};
    });
  }

  const api = {compare, parseChain, makeScenario, option, exits, presets};
  root.AccumulatorStrategyModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
