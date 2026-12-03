'use strict';
const assert = require('node:assert/strict');
const model = require('../site/tools/accumulator-beta-model.js');
const rally = require('../site/tools/accumulator-beta-rally.js');

// Freeze the 2 December indication so future quote refreshes do not change the checks.
const normal = {months: 12, days: 251, multiple: 1};
const quotes = [
  {...normal, ko: 120, minimum: 3, strike: 91.10},
  {...normal, ko: 105, minimum: 2, strike: 97.72}
];
const levels = [150, 160, 170, 180];
const compare = timing => rally.compare(quotes, levels, 50000, timing).map(horizon => horizon.results);
const [fast, slow] = compare('ko');
const summary = results => results.map(r => [r.kos, r.shares, r.costCents, r.profitCents]);
assert.deepEqual(summary(fast), [[1, 90, 1229850, 390150], [3, 162, 2494646, 421354]]);
assert.deepEqual(summary(slow), [[1, 178, 2432370, 771630], [3, 162, 2494646, 421354]]);
assert.deepEqual(fast[1].legs.map(leg => [leg.entryDay, leg.koDay, leg.entry, leg.barrier]),
  [[0, 16, 150, 157.5], [16, 33, 157.62, 165.5], [33, 51, 165.71, 174]]);
assert.deepEqual(slow[1].legs.map(leg => leg.koDay), [32, 66, 101]);
assert.equal(fast[0].legs[0].koDay, 63);
assert.equal(slow[0].legs[0].koDay, 126);
const [waitFast, waitSlow] = compare('checkpoints');
for (const result of [waitFast[1], waitSlow[1]]) {
  assert.deepEqual(result.legs.map(leg => leg.entry), [150, 160, 170]);
  assert.deepEqual([result.shares, result.costCents, result.profitCents], [160, 2495738, 384262]);
}

// A mark inside an open leg cannot borrow the next KO, a full month's shares or a maturity refund.
const prices = [...Array(10).fill(150), 180];
const partial = model.simulateDaily(quotes[0], 150, 50000, prices, undefined, 10);
assert.equal(partial.koDay, 0);
assert.deepEqual([partial.end.day, partial.end.shares, partial.end.refunded, partial.end.status],
  [10, 14, 0, 'Open at horizon']);
assert.throws(() => model.simulateDaily(quotes[0], 150, 50000, prices));
const open = rally.compare(quotes, [150, 151, 152, 153], 50000, 'ko')[0].results[0];
assert.deepEqual([open.kos, open.legs.length, open.shares, open.profitCents], [0, 1, 90, 147150]);
console.log('PASS Path AAAA rally, guarantee, roll timing, terminal valuation and observation cutoff');
