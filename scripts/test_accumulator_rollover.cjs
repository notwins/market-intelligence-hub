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

console.log('PASS rollover cash reconciliation, quote changes, early KO, open commitments and Decu threshold');
