'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const sessions = require('../site/nvda-sigma-chart.js');
const model = require('../site/tools/accumulator-beta-model.js');
require('../site/tools/accumulator-full-pack-model.js');
const {catalog, scenario, manual} = require('../site/tools/accumulator-model-pricing.js');
const pricing = require('../site/tools/accumulator-3d-pricing.js');
const {flatten, amounts} = pricing;
const {build,render} = require('../site/tools/accumulator-3d-pdf.js');
const {jsPDF} = require('../site/vendor/jspdf-4.2.0.umd.min.js');

const sandbox = {window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../site/tools/accumulator-quotes.js'), 'utf8'), sandbox);
vm.runInNewContext(fs.readFileSync(require.resolve('../site/tools/accumulator-spread-quotes.js'), 'utf8'), sandbox);
const tables = sandbox.window.AccumulatorQuotes;
const snapshot = sandbox.window.AccumulatorSpreadQuotes;
{
  const strike = require('../site/tools/sn-strike-model.js');
  const base = {iv:56.9133, spread:300, ko:105, tenor:12, gm:1, rate:4, dividend:0};
  const quotes = strike.published(snapshot, base.iv);
  const anchor = quotes.find(q => q.spread===300 && q.ko===105 && q.tenor===12 && q.gm===1);
  const initial = strike.compare(base, anchor);
  assert.equal(initial.strike, anchor.strike);
  assert.equal(initial.change, 0);
  const after = strike.compare({...base, iv:49.4741}, anchor);
  assert.equal(after.strike.toFixed(2), '93.56');
  assert(Math.abs(after.pricing.strike - strike.price({...base, iv:49.4741}, 24).strike) < .006);
  assert(strike.compare({...base, spread:200}, anchor).strike < initial.strike);
  assert.notEqual(strike.compare({...base, ko:120}, anchor).strike, initial.strike);
  assert.notEqual(strike.compare({...base, gm:3}, anchor).strike, initial.strike);
  assert.notEqual(strike.compare({...base, tenor:6}, anchor).strike, initial.strike);

  const zero = {...base, iv:0, rate:0, ko:150};
  const noKo = strike.price(zero);
  assert.equal(noKo.knockOut, 0);
  assert.equal(noKo.expectedShares, 251);
  assert.equal(noKo.zeroSpreadStrike, 100);
  assert(Math.abs(noKo.strike - 100/.97) < 1e-10);
  const first = strike.price({...zero, ko:100, spread:0});
  assert.equal(first.knockOut, 1);
  assert.equal(first.expectedShares, 21, 'first-day KO allocates the guarantee and skips an ordinary purchase');
  assert.equal(first.strike, 100);
  const full = strike.price({...base, tenor:3, gm:3});
  assert(Math.abs(full.expectedShares - 60) < 1e-8, 'full guarantee fixes the quantity across knock-out outcomes');
  assert.throws(() => strike.price({...zero, ko:100, spread:1000}), /spread exceeds/);

  assert.deepEqual(strike.parseQuotes(strike.quoteCsv([anchor])), [anchor]);
  const compact = 'date,iv_pct,spread_bps,ko_pct,tenor_months,gm_months,strike_pct\n2026-12-22,49.4741,300,105,12,1,94.51';
  assert.equal(strike.parseQuotes(compact)[0].gmDays, 21);
  assert.throws(() => strike.parseQuotes(compact.replace('2026-12-22','2026-02-31')), /Row 2/);
  assert.throws(() => strike.parseQuotes(compact.replace(',105,12,',',,12,')), /Row 2/);
  console.log('PASS SN strike model, exact reference, daily knock-out, guarantee, spread convention and quote CSV');
}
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
const sources = pricing.pricingSources(tables, snapshot);
assert.deepEqual(sources.map(s => s.id), ['sn','si','sn-300','si-300','sn-200','si-200','sn-100','si-100']);
assert.deepEqual(sources.map(s => s.rows.filter(row => row.cents !== null).length), [44,18,51,24,49,32,53,36]);
const findQuote = (source, tenor, ko, g) => source.rows.find(row => row.tenor === tenor && row.ko === ko && row.g === g);
for (const source of sources.slice(2)) {
  if (source.id === 'sn-200') continue;
  assert.equal(source.asOf, '2026-12-17');
  assert.equal(source.rows.length, 54);
  for (const {months, days, guarantees} of snapshot.tenors) {
    snapshot.knockOuts.forEach((ko, index) => guarantees.forEach((g, i) => {
      const quote = findQuote(source, months, ko, g);
      const strike = snapshot.strikes[source.issuer][source.spreadBps][months][index][i];
      assert.equal(quote.cents, strike === null ? null : Math.round(strike * 100));
      assert.equal(quote.days, days);
      assert.equal(quote.spreadBps, source.spreadBps);
      assert.equal(quote.estimated, source.issuer === 'sn');
      if (source.issuer === 'si') assert.equal(quote.guaranteeDays, 20 * g);
    }));
  }
}
const live300 = sources.find(s => s.id === 'sn');
const live200 = sources.find(s => s.id === 'sn-200');
for (const [source, charge] of [[live300, 300], [live200, 200]]) {
  assert.equal(source.asOf, '2026-12-28');
  assert.equal(source.upfrontBps, charge);
  assert.equal(source.rows.length, 54);
  for (const [tenor, days] of [[12,251], [9,188], [6,124], [3,61]]) {
    assert(source.rows.filter(row => row.tenor === tenor).every(row => row.days === days));
  }
}
assert.equal(findQuote(live300, 12, 105, 1).cents, 9712);
assert.equal(findQuote(live200, 12, 105, 1).cents, 9227);
assert.equal(findQuote(live300, 12, 105, 3).cents, null);
assert.equal(findQuote(live200, 12, 105, 3).cents, 9816);
assert.equal(findQuote(live300, 3, 120, 1).cents, null);
assert.equal(findQuote(live200, 3, 120, 1).cents, 9931);
assert.equal(findQuote(live200, 9, 105, 3).cents, null);
// An absent desk grid leaves a separately dated spread, never an upfront quote.
{
  const archived = pricing.pricingSources(tables, {...snapshot, snDesk200: null})
    .find(source => source.id === 'sn-200');
  assert.equal(archived.upfrontBps, undefined);
  assert.equal(archived.spreadBps, 200);
  assert.equal(archived.asOf, snapshot.asOf);
  assert.notEqual(archived.asOf, live200.asOf);
  assert.equal(findQuote(archived, 3, 120, 1).days, 60);
  assert.equal(findQuote(live200, 3, 120, 1).days, 61);
}
assert.deepEqual(pricing.summarySourceOrder(sources.filter(s => s.issuer === 'sn')).map(s => s.id),
  ['sn', 'sn-200', 'sn-300', 'sn-100']);
const si300 = sources.find(s => s.id === 'si-300');
const referenceRow = findQuote(si300, 12, 120, 1);
assert.equal(findQuote(si300, 3, 115, 1).cents, null);
assert.equal(findQuote(sources.find(s => s.id === 'si-200'), 3, 115, 1).cents, 9879);
const sn100 = sources.find(s => s.id === 'sn-100');
assert.equal(findQuote(sn100, 6, 105, 2).cents, null);
assert.equal(flatten(sn).filter(row => row.cents !== null).length, priced('sn').length);
const sized = amounts(referenceRow, 125, 300000);
assert.equal(sized.strikePrice, 112.875);
assert.equal(sized.koPrice, 150);
assert.equal(sized.dailyShares, 11);
assert.equal(sized.nominal, 311647.875);
assert.equal(sized.guaranteeDays, 20);
assert.equal(sized.estimated, false);
assert.equal(sized.minShares, 220);
assert.equal(sized.fullShares, 2761);
assert.equal(sized.minCost, 24832.5);
assert.equal(sized.discount, 9.7);
assert.equal(amounts(referenceRow, 125, null).minShares, null);
assert.equal(amounts(referenceRow, null, 300000).fullShares, null);
const sampleTerms = {months:9, days:186, ko:120, strikes:[95.89,96.89,98.25]};
const sampleTable = {id:'si', guarantees:[1,2,3], rows:[sampleTerms], guaranteeDays:{9:[21,40,61]}};
const quoted = amounts(flatten(sampleTable)[1], 125, 300000);
assert.equal(quoted.estimated, false);
assert.equal(quoted.minShares, 40 * quoted.dailyShares);
const estimate = amounts(flatten({...sampleTable, guaranteeDays:undefined})[1], 125, 300000);
assert.equal(estimate.estimated, true);
assert.equal(estimate.minShares, 41 * estimate.dailyShares);
assert.equal(pricing.summaryStrike(8685), '86.85%');
assert.equal(pricing.summaryStrike(9001), '90.01%');
for (const [strike, band] of [[8499, 0], [8500, 2], [8999, 2], [9000, 3], [9500, 3], [9501, 4]]) {
  assert.equal(pricing.heatBand(strike), band);
}
{
  const strikeModel = require('../site/tools/sn-strike-model.js');
  const desk = sources.find(s => s.id === 'sn');
  const [desk200, desk100] = pricing.deskSpreadEstimates(desk, 49.4741, strikeModel);
  const anchor = findQuote(desk, 12, 105, 1);
  const terms = {tenor:12, ko:105, gm:1, days:anchor.days, gmDays:anchor.guaranteeDays, rate:4, dividend:0, iv:49.4741};
  const base = strikeModel.price({...terms, spread:300}).strike;
  for (const estimate of [desk200, desk100]) {
    const spread = estimate.spreadBps;
    const expected = anchor.cents + 100 * (strikeModel.price({...terms, spread}).strike - base);
    assert.equal(findQuote(estimate, 12, 105, 1).cents, expected);
    assert.equal(estimate.asOf, desk.asOf);
    assert.equal(estimate.theoretical, true);
    assert.equal(estimate.rows.filter(row => row.cents === null).length, desk.rows.filter(row => row.cents === null).length);
  }
  assert(findQuote(desk100, 12, 105, 1).cents < findQuote(desk200, 12, 105, 1).cents);
  assert(pricing.deskSpreadEstimates(desk).every(estimate => estimate.rows.every(row => row.cents === null)));
}
assert.equal(require('../site/tools/accumulator-3d-display.js').compactText('91.60% to 94.51%, +2.91 pp and $134.93'),
  '91.6% to 94.5%, +2.9 pp and $135');
const config = {pricing, jsPDF, sources, spot:125, target:300000, edition:'2026-12-28'};
const report = build(config);
assert.equal(Buffer.from(report.bytes.slice(0, 5)).toString(), '%PDF-');
assert.ok(report.bytes.length < 3000000);
assert.deepEqual(report.pages.slice(0, 2).map(page => page.title.trim().slice(0, 2)), ['SN','SI']);
assert.deepEqual(build({...config, summaryOnly:true, spot:null, target:null}).pages, report.pages.slice(0, 2));
assert.throws(() => build({...config, target:null}), /Invalid trade inputs/);
for (let i = 0; i < 2; i++) {
  const grids = pricing.summarySourceOrder(sources.filter(s => s.issuer === sources[i].issuer)).map(s => s.rows);
  const expectedCount = grids.flat().filter(r => r.cents !== null).length;
  const sections = pricing.summaryRows(grids);
  assert.equal(report.pages[i].values.length, expectedCount + sections.reduce((total, t) => total + t.rows.length, 0));
  const row = sections.find(s => s.tenor === 12).rows.find(r => r.ko === 120);
  assert.deepEqual(row.cells.slice(1, 4).map(c => c.cents), i === 0 ? [8756, 8340, 7990] : [9030, 8825, 8625]);
  assert.equal(row.cells.length, 12);
}
assert.equal(report.pages.slice(2).flatMap(page => page.values).length,
  sources.flatMap(s => s.rows).filter(r => r.cents !== null).length);
assert.deepEqual(report.pages.find(page => page.sourceId === 'si-300').values[0],
  ['120%', '$150.00', '1', '90.30%', '$112.88', '9.70%', '20', '11', '220', '2,761', '$24,800', '$311,600']);
console.log('PASS summary and complete PDF, minimum and full sizing, supplied and estimated observation days');
assert.equal(amounts(referenceRow, 100, 226653).dailyShares, 10, 'An exact whole lot needs no extra share');
assert.equal(amounts(referenceRow, 100, 226653.01).dailyShares, 11, 'A one-cent shortfall adds a share');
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
      assert.equal(themed.filename,'nvda 2026-12-28 pricing '+style+'.pdf');
      assert.deepEqual(themed.pages.slice(0,2),report.pages.slice(0,2));
      assert.deepEqual(themed.pages.slice(2).flatMap(page=>page.values),report.pages.slice(2).flatMap(page=>page.values));
      assert(themed.bytes.length<3_000_000);
      if (style==='mobile-ledger') assert(themed.pages.length>report.pages.length,'Ledger spacing may use extra pages');
    }
    console.log('PASS four NVDA pricing designs preserve SN and SI desk and spread grid coverage');
  } finally {
    global.fetch=originalFetch;
    delete global.document;
  }
}

// A comparison must resolve a single pair from the dated public grids.
// Different charges, calendars, estimates or editions are never interchangeable.
{
  const {pair,terms}=require('../site/tools/accumulator-desk.js');
  const select=(grid,charge)=> {
    const r=grid.rows.find(row=>row.months===12 && row.ko===105);
    return {id:charge===200?'sn200-12-105-1':'sn-12-105-1', product:grid.label,
      upfrontBps:grid.upfrontBps, asOf:grid.asOf, multiple:1, months:r.months,
      minimum:(r.guarantees||grid.guarantees)[0],ko:r.ko,days:r.days,strike:r.strikes[0]};
  };
  const low=select(snapshot.snDesk200,200),high=select(tables.find(t=>t.id==='sn'),300);
  const now=new Date('2026-12-31T10:00:00Z');
  assert.deepEqual(pair([low,high],now).map(q=>q.strike),[92.27,97.12]);
  for(const edit of [{asOf:'2026-12-29'},{upfrontBps:250},{strike:null},{days:250},
      {months:9},{ko:110},{minimum:2},{product:'SI'},{template:true},{traded:true},{multiple:2}]){
    assert.deepEqual(pair([{...low,...edit},high],now),[]);
  }
  assert.deepEqual(pair([low,high,low],now),[]);
  assert.deepEqual(pair([low,high],new Date('2026-12-27')),[]);
  assert.match(terms(low),/28-Dec-26.*200 bp.*92.27%/);
  assert.doesNotMatch(terms({...low,manualStrike:true}),/bp|Indicative/);
  const row={tenor:12,ko:105,g:1,cents:9000};
  assert.equal(pricing.summaryRows([[row,{...row,cents:8900}]])[0].rows[0].cells[0].cents,null);
}

// The PDF test temporarily provides a font-only document stub. Run it after the desk checks.
testPricingDesigns().catch(error=>{console.error(error);process.exitCode=1;});
