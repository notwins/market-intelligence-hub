'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const sessions = require('../site/nvda-sigma-chart.js');
const model = require('../site/tools/accumulator-beta-model.js');
require('../site/tools/accumulator-full-pack-model.js');
const {si: reference, catalog, scenario, manual} = require('../site/tools/accumulator-model-pricing.js');
const {flatten, modelRows, amounts} = require('../site/tools/accumulator-3d-pricing.js');
const pricing = require('../site/tools/accumulator-3d-pricing.js');
const {build,render} = require('../site/tools/accumulator-3d-pdf.js');
const {jsPDF} = require('../site/vendor/jspdf-4.2.0.umd.min.js');

const sandbox = {window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../site/tools/accumulator-quotes.js'), 'utf8'), sandbox);
const tables = sandbox.window.AccumulatorQuotes;
const original = JSON.stringify(tables);
const sn = tables.find(t => t.id === 'sn');
const {entries, snDate} = catalog(tables);
const priced = type => [...entries.values()].filter(r => r.type === type && Number.isFinite(r.strike));
assert.equal(snDate, sn.asOf);
assert.equal(priced('si').length, 29);
assert.equal(priced('model').length, 29);
assert.equal(priced('sn').length, sn.rows.flatMap(r => r.strikes).filter(Number.isFinite).length);
if (snDate === '2026-12-07') {
  assert.equal(priced('sn').length, 50);
  assert.equal(entries.get('sn-12-110-1').strike, 87.24);
}
for (const row of sn.rows) {
  (row.guarantees || sn.guarantees).forEach((gm, i) => {
    const item = entries.get(['sn', row.months, row.ko, gm].join('-'));
    assert.equal(item.strike, row.strikes[i]);
    assert.equal(item.days, row.days);
  });
}

// Check every legible SI cell by tenor, KO and guarantee, including the partial 9M row.
const expected = {
  12: {120:[86.85,88.54,90.35], 115:[85.99,88.41,90.66], 110:[86.33,89.71,92.31], 105:[90.11,93.88,96.16]},
  9: {120:[89.51,91.37,93.33], 115:[88.59,91.24,null]},
  6: {120:[92.83,95.06], 115:[91.97,94.94], 110:[92.06,95.8], 105:[94.95,98.27]},
  3: {120:[97.79], 115:[97.11], 110:[97.11], 105:[98.76]}
};
for (const row of entries.values()) {
  if (row.type !== 'si') continue;
  const {months, ko, minimum, strike} = row;
  const mirror = entries.get(['model', months, ko, minimum].join('-'));
  assert.equal(strike, expected[months][ko]?.[minimum-1] ?? null, row.key);
  assert.equal(mirror.strike, strike);
  if (strike == null) {
    assert.throws(() => scenario(row));
    assert.throws(() => scenario(mirror));
    continue;
  }
  const si = scenario(row), example = scenario(mirror);
  assert.equal(si.days, {12:251, 9:187, 6:124, 3:60}[months]);
  assert.equal(si.guaranteedDays, [19,41,60][minimum-1]);
  assert.equal(si.product, 'SI');
  assert.equal(example.product, 'SN');
  assert.equal(example.template, true);
  assert.notEqual(example.id, si.id);
  assert.notEqual(example.id, ['sn', months, ko, minimum].join('-'));
  assert.deepEqual(model.observationSchedule(example), model.observationSchedule(si));
}

const spot = 125, capital = 175000, startDate = '2026-12-14';
const base = {product:'SI',months:12,minimum:1,strike:86.33,ko:110};
const custom = changes => manual({...base, ...changes}, {spot, capital, startDate});
const si = custom({}), note = custom({product:'SN'});
const terms = model.terms(si, spot, capital);
assert.equal(terms.strike, 107.9125);
assert.equal(terms.ko, 137.5);
assert.equal(terms.maximum, 135);
assert.equal(terms.committed, 174818.25);
assert.equal(model.terms(si, 150, capital).strike, 129.495);
assert.deepEqual(terms, model.terms(note, spot, capital));
assert.notEqual(si.id, note.id);
assert.equal(si.template, true);
const flat = Array(si.days).fill(spot);
const simulate = (q, path, checkpoint) => model.simulateDaily(q, spot, capital, path, checkpoint);
const interest = {startDate, observations:sessions.projectedSessions(startDate,si.days)};
const siResult = model.applySofr(si, simulate(si,flat), interest);
const snResult = model.applySofr(note, simulate(note,flat), interest);
assert.equal(snResult.sofr, undefined);
assert.ok(siResult.sofr.total > 0);
assert.ok(Math.abs(siResult.exit.profit - snResult.exit.profit - siResult.sofr.total) < 1e-8);
const reversal = flat.slice();
reversal[0] = terms.ko - 0.01;
reversal[1] = terms.ko;
const hit = simulate(si, reversal);
assert.equal(hit.koDay, 2);
assert.equal(hit.exit.shares, terms.maximum);
assert.equal(snResult.koDay, 0);
assert.equal(snResult.exit.shares, terms.maximum * 12);

// Manual terms are independent of grid availability. A later guarantee survives a month-3 checkpoint.
assert.equal(entries.get('si-12-125-1').strike, null);
assert.equal(custom({ko:125, strike:83.75}).strike, 83.75);
for (const product of ['SI','SN']) {
  for (let months=1; months<=12; months++) {
    for (let minimum=0; minimum<=months; minimum++) {
      const q = custom({product,months,minimum});
      const firstDay = simulate(q, Array(q.days).fill(terms.ko));
      assert.equal(firstDay.exit.shares, minimum * firstDay.maximum, 'Day-one KO fills exactly the guarantee');
    }
  }
  const seven = custom({product,months:7,minimum:4,strike:89.44,ko:112});
  assert.equal(seven.knownMonthEnds.length, 7);
  assert.equal(seven.knownMonthEnds[6], seven.days);
  const rally = Array(seven.days).fill(spot);
  rally[seven.knownMonthEnds[2]-1] = 140;
  const exit = simulate(seven, rally, 3);
  assert.equal(exit.koMonth, 3);
  assert.equal(exit.exit.shares, 4 * exit.maximum, 'Retain all four guaranteed months');
}
for (const invalid of [{minimum:-1}, {minimum:1.5}, {months:3,minimum:4}, {months:0}, {months:13},
  {months:2.5}, {strike:null}, {strike:0}, {ko:NaN}, {ko:-1}, {product:'other'}]) {
  assert.throws(() => custom(invalid));
}
const referenceInput = JSON.stringify(reference);
const baseSpread = modelRows(reference, 100);
const referenceRow = baseSpread.find(row => row.tenor === 12 && row.ko === 120 && row.g === 1);
assert.equal(referenceRow.cents, 8685);
assert.equal(baseSpread.filter(row => row.cents !== null).length, 29);
for (const bps of [200, 300]) {
  const repriced = modelRows(reference, bps);
  assert.deepEqual(repriced, baseSpread.map(row => ({
    ...row, cents: row.cents === null ? null : row.cents + bps - 100
  })));
}
assert.equal(JSON.stringify(reference), referenceInput, 'Spread scenarios leave the reference sheet intact');
assert.equal(flatten(sn).filter(row => row.cents !== null).length, priced('sn').length);
const sized = amounts(referenceRow, 125, 300000);
assert.equal(sized.strikePrice, 108.5625);
assert.equal(sized.koPrice, 150);
assert.equal(sized.dailyShares, 12);
assert.equal(sized.nominal, 326990.25);
assert.equal(sized.guaranteeDays, 19);
assert.equal(sized.estimated, false);
assert.equal(sized.minShares, 228);
assert.equal(sized.fullShares, 3012);
assert.equal(sized.minCost, 24752.25);
assert.equal(sized.discount, 13.15);
assert.equal(amounts(referenceRow, 125, null).minShares, null);
assert.equal(amounts(referenceRow, null, 300000).fullShares, null);
const sources = pricing.pricingSources(tables, reference);
assert.deepEqual(sources.map(s => s.id), ['sn','si','100','200','300']);
const sampleTerms = {months:9, days:186, ko:120, strikes:[95.89,96.89,98.25]};
const sampleTable = {id:'si', guarantees:[1,2,3], rows:[sampleTerms], guaranteeDays:{9:[21,40,61]}};
const quoted = amounts(flatten(sampleTable)[1], 125, 300000);
assert.equal(quoted.estimated, false);
assert.equal(quoted.minShares, 40 * quoted.dailyShares);
const estimate = amounts(flatten({...sampleTable, guaranteeDays:undefined})[1], 125, 300000);
assert.equal(estimate.estimated, true);
assert.equal(estimate.minShares, 41 * estimate.dailyShares);
assert.equal(pricing.summaryStrike(8685), '86.9%');
assert.equal(pricing.summaryStrike(9001), '90.0%');
assert.equal(pricing.heatBand(8849), 0);
assert.equal(pricing.heatBand(8850), 1);
const config = {pricing, jsPDF, sources, spot:125, target:300000, edition:'2026-12-22'};
const report = build(config);
assert.equal(Buffer.from(report.bytes.slice(0, 5)).toString(), '%PDF-');
assert.ok(report.bytes.length < 3000000);
assert.deepEqual(report.pages.slice(0, 2).map(page => page.title.trim().slice(0, 2)), ['SN','SI']);
assert.deepEqual(build({...config, summaryOnly:true, spot:null, target:null}).pages, report.pages.slice(0, 2));
assert.throws(() => build({...config, target:null}), /Invalid trade inputs/);
for (let i = 0; i < 2; i++) {
  const grids = [sources[i], ...sources.slice(2)].map(s => s.rows);
  const expectedCount = grids.flat().filter(r => r.cents !== null).length;
  const sections = pricing.summaryRows(grids);
  assert.equal(report.pages[i].values.length, expectedCount + sections.reduce((total, t) => total + t.rows.length, 0));
  const row = sections.find(s => s.tenor === 12).rows.find(r => r.ko === 120);
  assert.deepEqual(row.cells.slice(1, 4).map(c => c.cents), [8685, 8785, 8885]);
  assert.equal(row.cells.length, 12);
}
assert.equal(report.pages.slice(2).flatMap(page => page.values).length,
  sources.flatMap(s => s.rows).filter(r => r.cents !== null).length);
assert.deepEqual(report.pages.find(page => page.title.endsWith('100 bps')).values[0],
  ['120%', '$150', '1', '86.85%', '$109', '13.15%', '19', '12', '228', '3,012', '$24,800', '$327,000']);
console.log('PASS summary and complete PDF, minimum and full sizing, supplied and estimated observation days');
assert.equal(amounts(referenceRow, 100, 217993.50).dailyShares, 10, 'An exact whole lot needs no extra share');
assert.equal(amounts(referenceRow, 100, 217993.51).dailyShares, 11, 'A one-cent shortfall adds a share');
assert.equal(amounts(referenceRow, 125, null).dailyShares, null);
assert.equal(amounts(referenceRow, null, 300000).strikePrice, null);
assert.equal(amounts({...referenceRow, days: undefined}, 125, 300000).nominal, null);
assert.equal(amounts({...referenceRow, cents: null}, 125, 300000).dailyShares, null);
assert.equal(JSON.stringify(tables), original, 'The issuer grids and historical SI sheet must remain unchanged');
console.log('PASS SI/SN reference pricing, editable terms, spread scenarios, daily sizing, KO and SI interest');

async function testPricingDesigns() {
  const {basename,join} = require('node:path');
  global.document = {currentScript:{src:'https://example.org/tools/accumulator-full-pack-themes.js'}};
  const originalFetch = global.fetch;
  global.fetch = async url => new Response(fs.readFileSync(join(__dirname,'../site/assets/nvda-report',basename(url.pathname))));
  try {
    for (const style of ['swiss-grid','private-bank','decision-brief','mobile-ledger']) {
      const themed = await render(config,style);
      assert.equal(themed.filename,'nvda 2026-12-22 pricing '+style+'.pdf');
      assert.deepEqual(themed.pages.slice(0,2),report.pages.slice(0,2));
      assert.deepEqual(themed.pages.slice(2).flatMap(page=>page.values),report.pages.slice(2).flatMap(page=>page.values));
      assert(themed.bytes.length<3_000_000);
      if (style==='mobile-ledger') assert(themed.pages.length>report.pages.length,'Ledger spacing may use extra pages');
    }
    console.log('PASS four NVDA pricing designs preserve SN, SI and model grid coverage');
  } finally {
    global.fetch=originalFetch;
    delete global.document;
  }
}
testPricingDesigns().catch(error=>{console.error(error);process.exitCode=1;});
