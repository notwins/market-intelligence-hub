import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sigma from '../site/fred/sigma.js';
import {isEstimate, readObservations} from '../site/sg-stats/sg-data.mjs';
import {
  analyzeSeries, BASELINES, formatScore, recentCrossings, signalBand, summarizeSeries,
} from '../site/sg-stats/sg-risk-model.mjs';

const root = new URL('../site/data/sg-stats/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name, root), 'utf8'));
const catalog = read('catalog.json');
const indexes = BASELINES.map(years => read('risk-' + years + '.json'));
const bundleCache = new Map();
const pointsByDate = new Map();
const close = (actual, expected) => assert.ok(
  Math.abs(actual - expected) < Math.max(1, Math.abs(expected)) * 1e-9,
  actual + ' differs from ' + expected,
);

for (const series of catalog.series) {
  if (!bundleCache.has(series.file)) bundleCache.set(series.file, read(series.file));
  const observations = readObservations(bundleCache.get(series.file)[series.id]);
  const points = new Map(observations.map(point => [point.date, point]));
  pointsByDate.set(series.id, points);

  for (const index of indexes) {
    const summary = index.series[series.id];
    assert.ok(summary, 'Missing dashboard metadata for ' + series.id);
    assert.equal(index.snapshot, catalog.retrievedOn);
    const latestNative = observations.findLast(point =>
      point.date <= catalog.retrievedOn && point.value !== null && !isEstimate(point.status)
    );
    if (!latestNative) {
      assert.equal(summary.state, 'unavailable');
      assert.equal(summary.latest, undefined);
      continue;
    }
    assert.equal(summary.latest.date, latestNative.date);
    if (series.riskExclusion) {
      assert.equal(summary.state, 'unavailable');
      assert.equal(summary.latest.z, null);
    }
    if (summary.state === 'current') {
      assert.ok(Number.isFinite(summary.latest.z));
      assert.ok(summary.latest.n >= 12);
      assert.ok(summary.latest.sd > 0);
    }
  }
}

for (const index of indexes) {
  assert.equal(Object.keys(index.series).length, catalog.series.length);
  for (const crossing of index.crossings) {
    assert.ok(signalBand(crossing.z), 'Crossings must be at or beyond 1σ');
    assert.ok(pointsByDate.get(crossing.id).has(crossing.date));
    assert.ok(!isEstimate(pointsByDate.get(crossing.id).get(crossing.date).status));
    assert.ok(crossing.date <= index.snapshot);
  }
}

const samples = [
  'M213781-1', 'M130501-1', 'MOF-FISCAL-OVERALL-FISCAL-POSITION',
  'M130621-1', 'M015661-1', 'MAS-SORA-D-SORA', 'M451301-1',
];
for (const id of samples) {
  const series = catalog.series.find(row => row.id === id);
  const observations = [...pointsByDate.get(id).values()];
  const index = indexes.find(row => row.years === 15);
  const analytical = analyzeSeries(series, observations, index.years, sigma);
  assert.deepEqual(index.series[id], summarizeSeries(series, analytical, catalog.retrievedOn));
  assert.deepEqual(index.crossings.filter(event => event.id === id),
    recentCrossings(series, analytical, catalog.retrievedOn));
  const latest = index.series[id].latest;
  assert.ok(latest.z !== null);
  const prior = analytical.filter(row => row.date >= latest.baselineStart &&
    row.date < latest.date && row.value !== null).map(row => row.value);
  assert.equal(latest.n, prior.length);
  const mean = prior.reduce((sum, value) => sum + value, 0) / prior.length;
  const sd = Math.sqrt(prior.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (prior.length - 1));
  close(latest.mean, mean);
  close(latest.sd, sd);
  close(latest.z, (latest.value - mean) / sd);
}

const fiscal = catalog.series.find(series => series.id === 'MOF-FISCAL-OVERALL-FISCAL-POSITION');
const fiscalRows = analyzeSeries(fiscal, [...pointsByDate.get(fiscal.id).values()], 15, sigma);
assert.ok(fiscalRows.some(row => row.z !== null));
for (const row of fiscalRows.filter(row => isEstimate(row.status))) {
  assert.equal(row.value, null);
  assert.equal(row.z, null);
  assert.equal(row.reason, 'Fiscal estimate excluded from SD');
}
const cutover = catalog.series.find(series => series.id === 'M130621-1');
const financeRows = analyzeSeries(cutover, [...pointsByDate.get(cutover.id).values()], 20, sigma);
assert.ok(financeRows.every(row => row.date >= cutover.riskStart || row.value === null));
assert.equal(financeRows.find(row => row.date === cutover.riskStart).value, null);
const fiscalTest = readObservations([
  ['2010-04-01', 'FY2010', '2', 'actual', ''],
  ['2011-04-01', 'FY2011', '80', 'revised_estimate', ''],
  ['2012-04-01', 'FY2012', '12', 'actual', ''],
]);
assert.equal(analyzeSeries(fiscal, fiscalTest, 15, sigma).at(-1).value, null);
assert.equal(formatScore(-2), '−2.00σ');
assert.equal(formatScore(1.999), '+1.99σ');
assert.deepEqual([-2.1, -2, -1, -.99, 0, .99, 1, 2, 2.1].map(signalBand), [-2, -2, -1, 0, 0, 0, 1, 2, 2]);
console.log('SG-STATS risk snapshots, numerical baselines, comparable periods and fiscal exclusions verified.');
