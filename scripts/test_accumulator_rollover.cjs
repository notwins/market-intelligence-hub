const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const M = require('../site/tools/accumulator-beta-rollover-model.js');

const {window} = vm.runInNewContext(
  fs.readFileSync(require.resolve('../site/tools/accumulator-quotes.js'), 'utf8') + '\n;({window})',
  {window: {}}
);
const grid = window.AccumulatorQuotes.find(table => table.id === 'sn');
const rolloverIds = [...M.defaultQuoteIds, 'sn-12-110-2'];
for (const id of rolloverIds) {
  const [, months, ko, minimum] = id.split('-').map(Number);
  const quote = grid.rows.find(row => row.months === months && row.ko === ko);
  assert(Number.isFinite(quote?.strikes[grid.guarantees.indexOf(minimum)]), `Rollover quote ${id} is selectable`);
}

// Fix the inputs for the historical backtest assertions when the current sheet is refreshed.
const quotes = new Map([
  ['sn-12-105-2', {months: 12, days: 251, ko: 105, minimum: 2, strike: 98.27}],
  ['sn-12-115-2', {months: 12, days: 251, ko: 115, minimum: 2, strike: 90}],
  ['sn-12-120-3', {months: 12, days: 251, ko: 120, minimum: 3, strike: 91.36}],
  ['sn-12-110-2', {months: 12, days: 251, ko: 110, minimum: 2, strike: 91.91}]
]);
const [roll, single115, single120] = M.defaultQuoteIds.map(id => quotes.get(id));
const market = M.makePath(150, 10, 21, false);
const plan = Array(4).fill(roll);
const base = M.evaluate(market, plan, 300000);
assert.deepEqual(base.legs.map(leg => leg.mark), [160, 170, 180, 190]);
assert.deepEqual(base.legs.map(leg => leg.terms.ko), [157.5, 168, 178.5, 189]);
assert.equal(base.kos, 4);
assert.equal(base.shares, base.legs.reduce((sum, leg) => sum + leg.acquired, 0));
assert.equal(base.injected, base.cash + base.cost + base.awaitingCash + base.reserved);
assert.equal(base.gain, base.value - base.cost);
for (const leg of base.legs) {
  assert(leg.funding >= 30000000);
  assert(leg.funding >= leg.payment);
  assert.equal(leg.release, leg.payment - leg.spent);
  assert.equal(leg.topUp, Math.max(0, leg.funding - leg.freeBefore));
}
const beforeFourth = M.decumulatorGate(base.legs[2]);
assert.equal(beforeFourth.needed, 889);
assert.equal(beforeFourth.eligible, true);
assert.equal(beforeFourth.value, beforeFourth.shares * 18000);

const missing = M.evaluate(market, plan, 300000, [false, false, true]);
assert.equal(missing.legs[3].topUp, missing.legs[3].funding);
assert.equal(missing.legs[2].awaitingCash, missing.legs[2].release);
assert.equal(M.decumulatorGate(missing.legs[2]).eligible, false);
assert.equal(missing.injected, missing.cash + missing.cost + missing.awaitingCash + missing.reserved);
const pledged = M.evaluate(market, plan, 300000, [], 100);
assert.equal(M.decumulatorGate(pledged.legs[2]).eligible, false);
assert.equal(M.decumulatorGate({mark: 160, eligibleShares: 1000}).eligible, true);
assert.equal(M.decumulatorGate({mark: 160, eligibleShares: 999}).eligible, false);

const switched = M.evaluate(market, [roll, single120, roll, roll], 300000);
assert.equal(switched.legs.length, 2);
assert.equal(switched.legs[1].status, 'Open');
assert.equal(switched.legs[1].terms.ko, 192);
assert(switched.reserved > 0);
assert.equal(switched.injected, switched.cash + switched.cost + switched.reserved);
assert.equal(M.evaluate(market, [roll, null, roll], 300000).legs.length, 1);

const smooth = M.makePath(150, 10, 21, true);
const a = M.evaluate(smooth, [single115], 300000);
const b = M.evaluate(smooth, [single120], 300000);
assert(a.legs[0].endDay < b.legs[0].endDay);
assert.equal(a.mark, b.mark);
assert.equal(a.mark, 190);

const pullback = M.makePath(150, 10, 21, false, {months: 14, mode: 'pullback'});
assert.deepEqual(pullback.filter((_, day) => day % 21 === 0), [150, 160, 170, 180, ...Array(11).fill(170)]);
assert.equal(Math.max(...pullback), 180);
const extendedPullback = M.makePath(150, 10, 21, true, {months: 7, mode: 'pullback', checkpoints: [160, 150, 170]});
assert.deepEqual(extendedPullback.filter((_, day) => day % 21 === 0), [150, 160, 170, 180, 170, 160, 150, 170]);
assert.equal(extendedPullback[64], 179.52);
assert.throws(() => M.makePath(150, 10, 21, false, {mode: 'pullback', pullback: 180}), /below the Month 3 price/);
assert.throws(() => M.makePath(150, 10, 21, false, {months: 15}), /1 to 14 months/);

const throughMonth4 = pullback.slice(0, 85);
const paired = M.evaluate(throughMonth4, plan, 300000, [], 0, {decu: {}});
assert.equal(paired.legs[3].status, 'Open');
assert.equal(paired.decu.status, 'KO');
assert.equal(paired.decu.entryDay, 63);
assert.equal(paired.decu.koDay, 84);
assert.equal(paired.decu.ko, 171);
assert.equal(paired.decu.strike, 190);
assert.equal(paired.decu.sold, paired.decu.guaranteedShares);
assert.equal(paired.decu.sold, paired.decu.sharesPerDay * 21);
assert(paired.decu.maxShares <= paired.decu.coveredShares);
assert.equal(paired.saleProceeds, paired.decu.sold * 19000);
assert.equal(paired.holdDifference, paired.decu.sold * (19000 - 17000));
assert.equal(paired.remainingShares, paired.shares - paired.decu.sold);
assert.equal(paired.netGain, paired.gain + paired.holdDifference);
assert.equal(paired.netGain, paired.saleProceeds + paired.remainingValue - paired.cost);
const withoutDecu = M.evaluate(throughMonth4, plan, 300000);
assert.equal(paired.injected, withoutDecu.injected);
assert.equal(paired.cash, withoutDecu.cash);
assert.equal(paired.reserved, withoutDecu.reserved);
assert.equal(withoutDecu.netGain, withoutDecu.gain);
assert.equal(M.evaluate(throughMonth4, plan, 300000, [false, false, true], 0, {decu: {}}).decu, null);
assert.match(M.evaluate(throughMonth4, plan, 300000, [], 0, {decu: {strike: 171}}).decuIssue, /exceed/);

const earlyDrop = pullback.slice(0, 68);
earlyDrop.fill(170, 64);
const duringGuarantee = M.evaluate(earlyDrop, plan, 300000, [], 0, {decu: {}}).decu;
assert.equal(duringGuarantee.status, 'Guarantee');
assert.equal(duringGuarantee.koDay, 64);
assert.equal(duringGuarantee.sold, 4 * duringGuarantee.sharesPerDay);
const noGuarantee = M.evaluate(throughMonth4, plan, 300000, [], 0, {decu: {minimum: 0}}).decu;
assert.equal(noGuarantee.sold, 20 * noGuarantee.sharesPerDay);
const narrowerBarrier = M.evaluate(throughMonth4, plan, 300000, [], 0, {decu: {ko: 90}}).decu;
assert.equal(narrowerBarrier.ko, 162);
assert.equal(narrowerBarrier.status, 'Open');
assert.equal(narrowerBarrier.koDay, 0);
const maturedDecu = M.evaluate(pullback, plan, 300000, [], 0, {decu: {ko: 90}}).decu;
assert.equal(maturedDecu.status, 'Maturity');
assert.equal(maturedDecu.sold, maturedDecu.maxShares);

for (const [quote, barrier] of [[single115, 207], [single120, 216]]) {
  const comparison = M.evaluate(throughMonth4, Array(14).fill(quote), 300000);
  assert.equal(comparison.legs.length, 2);
  assert.equal(comparison.legs[0].endDay, 63);
  assert.equal(comparison.legs[1].entryDay, 63);
  assert.equal(comparison.legs[1].spot, 180);
  assert.equal(comparison.legs[1].terms.ko, barrier);
  assert.equal(comparison.legs[1].status, 'Open');
}
const rally14 = M.makePath(150, 10, 21, false, {months: 14});
const closeBarrier = {...roll, ko: 100.01};
const extendedRolls = M.evaluate(rally14, [...Array(13).fill(closeBarrier), single120], 300000);
assert.equal(extendedRolls.legs.length, 14);
assert.equal(extendedRolls.legs[13].quote, single120);
assert.equal(extendedRolls.legs[13].entryDay, 273);

console.log('PASS rollover cash reconciliation, quote changes, 14 decisions, pullback path, repeated higher KOs and covered Decu');

const Strategies = require('../site/tools/accumulator-beta-strategies-model.js');
const settings = {spot: 150, rise: 10, interval: 21, months: 14, budget: 300000,
  haircut: 0.25, iv: 0.55, decu: {...M.defaultDecu}, decuStrikeMode: 'entry', unavailable: 0};
const codes = Strategies.presets.map(preset => preset.code.toLowerCase());
const strategyRun = Strategies.compare(codes, settings, quotes);
assert.deepEqual(strategyRun.scenarios.map(item => item.prices.at(-1)), [29000, 23000, 20000, 15000]);
assert.deepEqual(strategyRun.scenarios[2].prices.slice(4, 12), [19000, 19000, 18000, 19000, 20000, 21000, 21000, 20000]);
assert(strategyRun.capital > 30000000);
const pricesAndReturns = strategyRun.scenarios.flatMap(scenario => scenario.months);
for (const {mark, results} of pricesAndReturns) {
  for (const item of results) {
    assert(item.cash >= 0 && item.shares >= 0);
    assert.equal(item.pnl,
      item.cash + item.shares * mark + (item.reserved ?? 0) - (item.call?.liability ?? 0) - strategyRun.capital);
  }
  assert(results.slice(7, 10).every(item => item.assigned === 0));
}
assert.equal(strategyRun.scenarios[0].months.at(-1).results[0].decu.sold, 930);
assert.equal(strategyRun.scenarios[0].months.at(-1).results[1].call.sold, 900);
const stressed = Strategies.compare(['ccaaaaaaaadd', ...codes.slice(1)], settings, quotes);
assert.deepEqual(stressed.scenarios[0].months[1].results.slice(7, 10).map(put => put.firstAssignment), [1, 2, 2]);
assert(stressed.scenarios[0].months.at(-1).results.slice(7, 10).every((put, i) =>
  put.putPremium === stressed.scenarios[0].months[1].results[i + 7].putPremium && put.callPremium > 0));
const actions = Strategies.compare(['AADEAAAAAA', ...codes.slice(1)], settings, quotes);
const [d, e] = actions.scenarios[0].months.slice(2, 4);
assert.equal(d.mark, e.mark);
assert.equal(d.results[2].notes, e.results[2].notes);
assert(e.results[2].shares > d.results[2].shares);
assert.equal(e.results[7].putPremium, d.results[7].putPremium);
assert(e.results[7].shares > d.results[7].shares);

const roundTrip = strategyRun.scenarios[3];
assert.deepEqual(roundTrip.prices.slice(0, 7), [15000, 16000, 17000, 18000, 17000, 16000, 15000]);
const roundTripPositions = roundTrip.months[5].results;
assert.deepEqual([2, 10, 3, 4].map(i => roundTripPositions[i].firstKo),
  [{day: 21, mark: 160}, {day: 42, mark: 170}, {day: 63, mark: 180}, {day: 63, mark: 180}]);
assert.equal(roundTripPositions[2].kos, 3);
assert.equal(roundTripPositions[5].pnl, 0);
assert(roundTripPositions[6].pnl < 0 && roundTripPositions[7].pnl > 0);
assert.equal(roundTripPositions[0].decu.sold, 105);
assert.equal(roundTripPositions[0].decu.holdDifference, 420000);
for (const i of [11, 12, 13]) {
  assert.equal(roundTripPositions[i].decu, undefined);
  assert(roundTripPositions[i].decuGate.shortfall > 0);
}
const settled = Strategies.compare(['B', 'BD'], settings, quotes);
for (const i of [0, 11, 12, 13]) {
  const eligible = settled.scenarios[0].months.at(-1).results[i];
  assert.equal(eligible.decu.entryDay, 251, 'Maturity can deliver the settled inventory for any Decu');
  assert.equal(eligible.decu.strike, 158.33);
  assert(eligible.decu.sold > 0);
  const stopped = settled.scenarios[1].months.at(-1).results[i];
  assert(!stopped.decu && stopped.decuStopped);
}
for (const i of [11, 12, 13]) {
  const later = strategyRun.scenarios[0].months.at(-1).results[i].decu;
  assert(later && later.spot > 180 && later.strike > later.spot, 'A later eligible KO can start a rebased Decu');
}

const optionCases = Strategies.compare(codes, {...settings, putBasis: 'ko', haircut: 1}, quotes);
for (const put of optionCases.puts) {
  assert.equal(put.strike, put.ko);
  assert.equal(put.credit, put.strike - 15000, 'The haircut never removes intrinsic value');
}
const chain = Strategies.parseChain(
  ['C', 'P'].flatMap(side => [145, 150, 155].map(strike => [
    'NVDA270108' + side + String(strike * 1000).padStart(8, '0'), '03/12/2026 3:59 pm', strike, 10, 9, 11,
    0, '0%', 1, 2, '50%'
  ].join('\t'))).join('\n'));
assert.equal(chain.expiry, '2027-01-08');
assert.equal(Strategies.option('C', 150, 150, 21, {...settings, chain}).volatility, 0.5);
assert.throws(() => Strategies.parseChain('malformed'), /NVDA call and put rows/);
const capStress = Strategies.compare(['CC'], {...settings, rise:30, capitalLimit:30000000, putContracts:21}, quotes);
const stressedMonth = capStress.scenarios[0].months[0];
assert.equal(capStress.capital, 30000000);
assert.equal(stressedMonth.mark, 12000);
assert.equal(stressedMonth.results[2].fundingFailure.kind, 'Opening note');
assert.equal(stressedMonth.results[2].fundingFailure.day, 0);
assert.equal(stressedMonth.results[7].fundingFailure.kind, 'Put collateral');
assert.equal(stressedMonth.results[7].assigned, 0);
assert.equal(stressedMonth.results[8].assigned, 2100);
assert(stressedMonth.results[8].cash >= 0);
const capRally = Strategies.compare(['AAACCC'], {...settings, capitalLimit:34000000}, quotes);
assert.equal(capRally.scenarios[0].months[0].results[2].fundingFailure.kind, 'Rollover');
assert.equal(capRally.scenarios[0].months[0].results[2].fundingFailure.day, 21);

const same = Strategies.compare(['AAACCC', 'CCCAAA', 'ACACAC'], {...settings, capitalLimit:strategyRun.capital}, quotes);
assert.deepEqual(same.scenarios.map(scenario => scenario.months[5].mark), [15000, 15000, 15000]);
assert.deepEqual(same.scenarios.map(scenario => scenario.months[5].results[5].pnl), [0, 0, 0]);
assert.deepEqual(same.scenarios.slice(0, 2).map(scenario => scenario.months[5].results[6].pnl), [-3015000, 4009000]);
const [holdLot, calledLot, decuLot] = Strategies.exits(roundTrip, settings, 63, 958, 84, 190);
assert.equal(holdLot.wealth, 958 * 17000);
assert.equal(decuLot.proceeds, 1995000);
assert.equal(decuLot.delta, 210000);
assert.equal(calledLot.wealth, calledLot.shares * 17000 + calledLot.premium + calledLot.proceeds - calledLot.liability);
const putStress = Strategies.compare(['CC'], {...settings, rise:30, capitalLimit:strategyRun.capital}, quotes);
const assignedLot = putStress.scenarios[0].months[0].results[7];
assert(assignedLot.assigned > 0);
assert.equal(Strategies.exits(putStress.scenarios[0], settings, 21, assignedLot.assigned, 126, 157.5)[0].shares, assignedLot.assigned);
const stripped = Strategies.compare(['AAACCC'], {...settings, haircut:1, iv:.35, capitalLimit:strategyRun.capital}, quotes);
assert.equal(stripped.scenarios[0].months[5].results[7].pnl, 0, 'An unassigned OTM put earns zero at a 100% haircut');
console.log('PASS shared funding, A–E paths, holdings, option haircut, collateral and assignment, Decu and call reconciliation');
