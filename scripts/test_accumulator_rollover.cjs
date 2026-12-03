const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const M = require('../site/tools/accumulator-beta-rollover-model.js');

const {window} = vm.runInNewContext(
  fs.readFileSync('site/tools/accumulator-quotes.js', 'utf8') + '\n;({window})',
  {window: {}}
);
const grid = window.AccumulatorQuotes.find(table => table.id === 'sn');
const quoteFor = id => {
  const [, months, ko, minimum] = id.split('-').map(Number);
  const quote = grid.rows.find(row => row.months === months && row.ko === ko);
  return {months, days: quote.days, ko, minimum, strike: quote.strikes[grid.guarantees.indexOf(minimum)]};
};
const [roll, single115, single120] = M.defaultQuoteIds.map(quoteFor);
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
