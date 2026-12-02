/** Rebuild the SG-STATS dashboard indexes after importing observations. */
import {readFileSync, writeFileSync} from 'node:fs';
import sigma from '../site/fred/sigma.js';
import {readObservations} from '../site/sg-stats/sg-data.mjs';
import {analyzeSeries, BASELINES, recentCrossings, summarizeSeries} from '../site/sg-stats/sg-risk-model.mjs';

const directory = new URL('../site/data/sg-stats/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name, directory), 'utf8'));
const catalog = read('catalog.json');
const indexes = new Map(BASELINES.map(years => [years, {
  years, snapshot: catalog.retrievedOn, series: {}, crossings: [],
}]));
const files = new Map();

for (const series of catalog.series) {
  if (!files.has(series.file)) files.set(series.file, read(series.file));
  const observations = readObservations(files.get(series.file)[series.id]);
  for (const [years, index] of indexes) {
    const rows = analyzeSeries(series, observations, years, sigma);
    index.series[series.id] = summarizeSeries(series, rows, catalog.retrievedOn);
    index.crossings.push(...recentCrossings(series, rows, catalog.retrievedOn));
  }
}

for (const [years, index] of indexes) {
  index.crossings.sort((left, right) =>
    right.date.localeCompare(left.date) || Math.abs(right.z) - Math.abs(left.z) || left.id.localeCompare(right.id)
  );
  writeFileSync(new URL('risk-' + years + '.json', directory), JSON.stringify(index) + '\n');
  console.log(years + 'y: ' + Object.keys(index.series).length + ' series, ' + index.crossings.length + ' crossings');
}
