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
assert.equal(grid.fixed(2.005, 2), '2.01');
assert.equal(grid.fixed(99.65, 1), '99.7');
assert.equal(grid.fixed(-0.5, 0), '-1');
assert.equal(grid.fixed(-0.01, 0), '0');
assert.equal(grid.displayYield(2.245, 'SGD').tint, grid.displayYield(2.25, 'SGD').tint);
assert.notEqual(grid.displayYield(2.24, 'SGD').tint, grid.displayYield(2.25, 'SGD').tint);
assert.equal(grid.displayYield(81.502, 'USD', true).text, '+82');
// Missing and expired quotes, different maturity bases and issue counts must
// not change the equal weight of each available issuer at a given tenor.
const sample = {
  groups: { USD: [['Large companies', ['a', 'b', 'c']], ['Other companies', ['d']], ['Banks', ['e']]] },
  feeds: {
    UST: { date: '2026-12-18', rows: [
      { ticker: 'UST', rate: 4, end: '2028-12-18' }, { ticker: 'UST', rate: 5, end: '2030-12-18' },
    ] },
    USD: { date: '2026-12-22', priceDate: '2026-12-21', rows: [
      { ticker: 'a', rate: 3, end: '2028-12-18' }, { ticker: 'a', rate: 5, end: '2028-12-18' },
      { ticker: 'b', rate: 7, end: '2028-12-18' }, { ticker: 'a', rate: 20, end: '2028-12-18', perp: true },
      { ticker: 'c', rate: 15, end: '2026-12-22' },
    ] },
  },
  priorBonds: { feeds: { USD: { date: '2026-12-21', priceDate: '2026-12-18', rows: [
    { ticker: 'a', rate: 5.05, end: '2028-12-18' },
  ] } } },
};
const observed = grid.creditModel(sample, 'USD', '2026-12-22');
assert.equal(observed.curves.length, 4);
assert.deepEqual([...observed.curves[1].rates], [[2, 5.5]]);
assert.equal(observed.curves[1].members.length, 3);
assert(!observed.sovereign.rates.has(3));
assert.deepEqual(observed.references.get(3), { rate: 4.5, estimated: true });
assert(!observed.references.has(1) && !observed.references.has(5));
assert.equal(observed.matched, sample.priorBonds.feeds.USD);
assert.equal(observed.sections[0].spreadMembers[0].rates.get(2), 5.05);
sample.priorBonds.feeds.USD.priceDate = '2026-12-17';
assert.equal(grid.creditModel(sample, 'USD', '2026-12-22').matched, null);
sample.feeds.USD.priceDate = '2026-12-18';
assert.equal(grid.creditModel(sample, 'USD', '2026-12-22').matched, sample.feeds.USD);
const bos = 'https://productgroup.bankofsingapore.com/fixed_income_research/Daily_Price/Bond_List-22_Dec_2026.pdf';
const universe = { feeds: {}, groups: { USD: [['Banks', ['A']]], SGD: [] }, names: { A: 'A' } };
const quote = { ticker: 'B', isin: 'US0000000001', issuer: 'B Bank', currency: 'USD', coupon: 0,
  rate: 3, price: 98, end: '2027-12-22' };
for (const c of ['USD', 'SGD']) universe.feeds[c] = {
  date: '2026-12-22', priceDate: '2026-12-21', urls: [bos], rows: [],
};
universe.companyBonds = { ...universe.feeds.USD, rows: [
  quote, quote, { ...quote, ticker: 'A', isin: 'US0000000002' },
  { ...quote, end: '2026-12-22', isin: 'US0000000003' }, { ...quote, currency: 'EUR', isin: 'US0000000004' },
] };
const extended = grid.includeAdditional(universe, '2026-12-22');
assert.equal(extended.feeds.USD.rows.length, 1);
assert.equal(extended.feeds.USD.rows[0].coupon, 0);
assert.deepEqual(extended.groups.USD, [['Banks', ['A']], ['Additional issuers', ['B']]]);
assert.equal(extended.feeds.SGD.rows.length, 0);
assert.equal(universe.feeds.USD.rows.length, 0);
universe.companyBonds.priceDate = '2026-12-18';
assert.equal(grid.includeAdditional(universe, '2026-12-22').feeds.USD.rows.length, 0);
const expanded = grid.includeAdditional(require('../site/data/credit-yields.json'), checked.slice(0, 10));
for (const currency of ['USD', 'SGD']) {
  const output = grid.creditModel({ feeds, groups }, currency, checked.slice(0, 10));
  const extendedView = grid.creditModel(expanded, currency, checked.slice(0, 10));
  // Each member retains a pointer to the full feed for the issue dialog.
  // Compare the actual constituents, issues and rates, excluding that shared pointer.
  const plotted = model => model.curves.map(({ label, basis, rates, members = [] }) => ({
    label, basis, rates, members: members.map(({ ticker, perp, issues, rates }) => ({ ticker, perp, issues, rates })),
  }));
  assert.deepEqual(plotted(extendedView), plotted(output));
  const ids = expanded.feeds[currency].rows.map(b => b.isin);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(output.curves.length, 4);
  assert.deepEqual(output.curves.slice(1).map(g => g.label), groups[currency].slice(0, 3).map(g => g[0]));
  for (const group of output.curves.slice(1)) {
    assert.deepEqual(group.members.map(m => m.ticker), groups[currency].find(g => g[0] === group.label)[1]);
    assert(group.members.every(m => m.perp === (group.basis === 'YTC')));
    assert(group.rates.size > 0);
  }
}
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
