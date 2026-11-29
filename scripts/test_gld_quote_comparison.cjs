const assert = require('node:assert/strict');
const test = require('node:test');
const comparison = require('../site/tools/gld-quote-comparison-model.js');
const accumulator = require('../site/tools/accumulator-model.js');
const pricing = require('../site/data/metals/gld-accumulator-pricing.json');

const spot = 100;
const capital = 100000;
const sixMonth = {months: 6, guarantee: 2, strike: 95, ko: 105, days: 120};
const flat = Array(12).fill(spot);
const run = (quote, closes) => comparison.simulate(quote, spot, capital, closes);

test('agrees with the funded accumulator at each quoted maturity and carries settled shares forward', () => {
  const closes = [100, 95, 90, 94, 98, 103, 98, 103, 106, 112, 116, 119];
  for (const quote of pricing.rows.filter(row => row.strike !== null)) {
    const compared = run(quote, closes);
    const original = accumulator.simulate({...quote, minimum: quote.guarantee, sizing: 'daily'},
      spot, capital, closes.slice(0, quote.months));
    assert.equal(compared.series[quote.months - 1].profit, original.profit);
    assert.equal(compared.series[quote.months - 1].rate, original.rate);
    assert.equal(compared.series[11].shares, original.end.shares);
    const expected = Math.round((original.profit + (closes[11] - original.end.price) * original.end.shares) * 100) / 100;
    assert.equal(compared.series[11].profit, expected);
  }
});

test('a new scenario price can trigger a KO inside the guarantee without changing earlier marks', () => {
  const baseline = run(sixMonth, flat);
  const changed = run(sixMonth, [100, 110, ...flat.slice(2)]);
  assert.deepEqual(changed.series[0], baseline.series[0]);
  assert.equal(changed.series[1].knockedOut, true);
  assert.equal(changed.series[1].shares, 40 * changed.outcome.dailyShares);
  assert.equal(changed.series[11].shares, changed.series[1].shares);
  assert.equal(changed.series[11].matured, false);
  assert.equal(baseline.series[5].matured, true);
});

test('rankings follow the selected metric and use the displayed precision for ties', () => {
  const a = {quote: {id: 'A'}, series: [{profit: 200, rate: 1.002}]};
  const b = {quote: {id: 'B'}, series: [{profit: 150, rate: 1.01}]};
  const c = {quote: {id: 'C'}, series: [{profit: 100, rate: 1.004}]};
  assert.deepEqual(comparison.rank([a, b, c], 1, 'profit').map(r => r.quote.id), ['A', 'B', 'C']);
  assert.deepEqual(comparison.rank([a, b, c], 1, 'rate').map(r => [r.quote.id, r.score]), [['B', 101], ['A', 100], ['C', 100]]);
  assert.equal(comparison.rank([{series: [{rate: -1.125}]}], 1, 'rate')[0].score, -113);
  assert.deepEqual(comparison.alternatives(100, 100), [90, 95, 100, 105, 110]);
  assert.deepEqual(comparison.alternatives(100, 0), [0, 5, 10]);
});
