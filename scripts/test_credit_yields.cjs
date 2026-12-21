'use strict';
const assert = require('node:assert/strict');
const grid = require('../site/credit-yields.js');
const comparison = require('../site/market-comparisons.js');
const model = require('../site/bond-cashflow/model.js');
const { feeds, groups, checked } = require('../site/data/credit-yields.json');
const benchmark = { date: '2026-12-18', rows: [
  { end: '2028-01-01', rate: 3 }, { end: '2028-01-11', rate: 4 },
] };
const curve = comparison.governmentCurve(benchmark);
const issue = { end: '2028-01-06', rate: 4.5, priceDate: '2026-12-18' };
assert.equal(comparison.spreadAt(issue, benchmark, curve), 100);
assert.equal(comparison.spreadAt({ ...issue, priceDate: '2026-12-21' }, benchmark, curve), null);
assert.equal(comparison.spreadAt({ ...issue, perp: true }, benchmark, curve), null);
assert.equal(comparison.spreadAt({ ...issue, end: '2028-01-12' }, benchmark, curve), null);
assert.equal(comparison.spreadAt({ ...issue, rate: 3.25 }, benchmark, curve), -25);
assert.deepEqual(grid.tenors, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 20, 25, 30, 40, 50]);
assert.equal(grid.nearest('2045-01-01', '2026-01-01'), 20);
assert.equal(grid.nearest('2115-01-01', '2026-01-01'), 50);
assert.equal(grid.average([{ rate: 4.63 }, { rate: 4.61 }]), 4.62);
const edges = [3, 4, 5, 5.5, 6, 7];
assert.equal(new Set([0, ...edges].map((n) => grid.displayYield(n).colour)).size, 7);
for (const edge of edges) {
  assert.notEqual(grid.displayYield(edge - 0.01).colour, grid.displayYield(edge).colour);
  assert.deepEqual(grid.displayYield(edge - 0.004), grid.displayYield(edge));
}
assert.equal(grid.displayYield(8.49).colour, grid.displayYield(7).colour);
assert.deepEqual(
  groups.USD.map((g) => g[1].length),
  [10, 10, 5, 5],
);
assert.deepEqual(
  groups.SGD.map((g) => g[1].length),
  [5, 7, 8],
);
let n = 0;
for (const [key, feed] of Object.entries(feeds)) {
  assert(feed.date <= checked.slice(0, 10));
  assert.equal(new Set(feed.rows.map((b) => b.isin)).size, feed.rows.length);
  const currency = { UST: 'USD', SIGB: 'SGD' }[key] || key;
  const nominal = currency === 'USD' ? 200000 : 250000;
  for (const b of feed.rows) {
    if (b.end <= checked.slice(0, 10)) continue;
    assert.equal(b.perp ? b.call : b.end, b.end);
    assert(/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(b.isin));
    const x = {
      bond: {
        isin: b.isin,
        currency,
        name: b.ticker,
        coupon: b.coupon,
        frequency: b.freq,
        maturity: b.end,
        dayCount: 'ACT/ACT',
        structure: b.call && !b.perp ? 'callable-proxy' : 'fixed',
      },
      nominal,
      fx: 1,
      fees: 0,
      cleanPrice: b.price,
      settlement: checked.slice(0, 10),
      lotMode: 'fractional',
      path: 'gradual',
      yieldStep: 0.5,
      fxStep: 0,
      up: { yieldBps: -100, fxPct: 0 },
      down: { yieldBps: 100, fxPct: 0 },
    };
    try {
      const { prepared: p } = model.run(x);
      assert.equal(p.nominal, nominal);
      assert.equal(model.matrix(p, 1).cells[0].length, 7);
      n++;
    } catch (e) {
      console.error(b.isin, e.message);
      process.exitCode = 1;
    }
  }
}
console.log('Calculated cashflows and seven yield scenarios for', n, 'issues');
