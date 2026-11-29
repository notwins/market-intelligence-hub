const assert = require('node:assert/strict');
const test = require('node:test');
const comparison = require('../site/tools/gld-quote-comparison-model.js');
const chart = require('../site/tools/gld-beta-price-model.js');
const accumulator = require('../site/tools/accumulator-model.js');
const pricing = require('../site/data/metals/gld-accumulator-pricing.json');
const fs = require('node:fs');
const path = require('node:path');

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

test('uses Gold History trading closes and actual monthly session counts for replay', () => {
  const csv = fs.readFileSync(path.join(__dirname, '../site/data/metals/gld.csv'), 'utf8');
  const history = csv.trim().split(/\r?\n/).slice(1).map(line => {
    const [date, , , , close] = line.split(',');
    return {date, close: Number(close)};
  });
  const replay = comparison.historicalWindow(history, '2020-03-21');
  assert.equal(replay.first.date, '2020-03-23');
  assert.equal(replay.marks[0].date, '2020-04-23');
  assert.equal(replay.marks[1].date, '2020-05-22');
  assert.equal(replay.marks[11].date, '2021-03-23');
  assert.equal(comparison.historicalWindow(history, history.at(-1).date), null);
  assert.equal(comparison.anniversary('2020-01-31', 1), '2020-02-29');
  const closes = replay.marks.map(row => row.close);
  const withHistory = comparison.simulate(sixMonth, replay.first.close, capital, closes, replay);
  assert.equal(withHistory.outcome.days, replay.monthEnds[5]);
  assert.equal(withHistory.outcome.guaranteeDay, replay.monthEnds[1]);
  const expectedTrigger = replay.observations.slice(0, replay.monthEnds[5]).findIndex(row => row.close >= withHistory.outcome.ko) + 1;
  assert.equal(withHistory.outcome.koDay, expectedTrigger);
  assert.ok(expectedTrigger > 0);
  assert.equal(withHistory.outcome.exit.price, replay.observations[expectedTrigger - 1].close);
  assert.equal(withHistory.series.at(-1).shares, withHistory.outcome.exit.shares);
});

test('delivery sales use the knock-out close and carry proceeds beyond expiry', () => {
  const closes = [100, 112, 90, ...flat.slice(3)];
  const compared = run(sixMonth, closes);
  const held = comparison.deliveryLedger(compared, closes, 0);
  assert.deepEqual(held.map(row => row.pnl), compared.series.map(row => row.profit));
  const sold = comparison.deliveryLedger(compared, closes, 100);
  assert.equal(sold[1].held, 0);
  assert.equal(sold[1].proceeds, Math.round(sold[1].soldNow * compared.outcome.exit.price * 100) / 100);
  assert.equal(sold[1].pnl, sold.at(-1).pnl);
  assert.equal(sold[1].saleCash, sold.at(-1).saleCash);
});

test('matches the three NVDA scenario paths and uses the first daily knock-out as the exit', () => {
  const reference = fs.readFileSync(path.join(__dirname, '../site/tools/accumulator-beta.html'), 'utf8');
  for (const {id, name, prices} of chart.scenarios) {
    const expected = reference.match(new RegExp(`\\{id:'${id.slice(5)}', name:'([^']+)', prices:(\\[[^\\]]+\\])\\}`));
    assert.ok(expected, id);
    assert.equal(name, expected[1]);
    assert.deepEqual(prices, JSON.parse(expected[2]));
  }
  const {outcome, daily} = run(sixMonth, chart.paths['nvda-rally']);
  assert.equal(outcome.koDay, 10);
  assert.equal(outcome.exit.price, 105);
  const points = chart.dailyPoints(daily, outcome.monthEnds);
  assert.deepEqual(points[outcome.koDay - 1], [.5, 105]);
  assert.deepEqual(points[outcome.monthEnds[5] - 1], [6, 125]);
});

test('the cone uses the trailing 252 valid returns and expands around a flat median', () => {
  const daily = Array.from({length: 270}, (_, i) => ({
    date: new Date(Date.UTC(2025, 1, i + 1)).toISOString().slice(0, 10),
    close: i % 2 === 0 ? 100 : 102
  }));
  const stats = chart.volatility(daily);
  assert.equal(stats.sessions, 252);
  assert.equal(stats.date, daily.at(-1).date);
  assert.ok(Math.abs(stats.annualised - Math.sqrt(252 * 252 / 251) * Math.log(1.02)) < 1e-10);
  assert.equal(chart.volatility(daily.slice(0, 60)), null);
  assert.deepEqual(chart.cone(spot, stats.annualised, 0), [spot, spot]);
  const [midLow, midHigh] = chart.cone(spot, stats.annualised, 6);
  const [low, high] = chart.cone(spot, stats.annualised, 12);
  assert.ok(low < midLow && midHigh < high);
  assert.ok(Math.abs(low * high - spot ** 2) < 1e-8);
});
