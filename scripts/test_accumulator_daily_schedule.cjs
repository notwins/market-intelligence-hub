'use strict';

const assert = require('node:assert/strict');
const schedule = require('../site/tools/accumulator-saved-pricing-schedule.js');
const clock = iso => schedule.clock(new Date(iso));
const trade = {
  tradeDate: '2026-11-24', tradingDays: 5, dailyShares: 8, belowShares: 16,
  purchases: [{date: '2026-11-25', shares: 7, price: 143.85}], status: 'active'
};
const closes = new Map([
  ['2026-11-24', 155], ['2026-11-25', 142], ['2026-11-26', 210],
  ['2026-11-27', 190.956], ['2026-11-30', 175]
]);
const now = clock('2026-12-02T02:00:00Z');
const build = (record, known = closes, at = now) => schedule.build(record, known, at, 143.8535, 190.956);
const {rows, firstCandidate, plannedToDate} = build(trade);
assert.deepEqual(rows.map(row => row.date), ['2026-11-25', '2026-11-27', '2026-11-30', '2026-12-01', '2026-12-02']);
assert.deepEqual(rows.map(row => row.result), ['below', 'candidate', 'below', 'missing', 'scheduled']);
assert.equal(firstCandidate.date, '2026-11-27');
assert.equal(plannedToDate, 16);
assert.equal(rows[0].planned, 16);
assert.equal(rows[0].purchase.shares, 7);
assert.equal(rows[1].purchase, undefined);
assert.equal(rows[1].planned, 8);
assert.equal(build(trade, closes, clock('2026-11-27T17:59:59Z')).rows[1].result, 'scheduled');
assert.equal(build(trade, closes, clock('2026-11-27T18:00:00Z')).rows[1].result, 'candidate');
assert.deepEqual(build({...trade, status: 'ko', eventDate: '2026-11-27'}).rows.map(row => row.result), ['below', 'confirmed']);
assert.equal(build({...trade, firstObservation: '2026-11-24'}).rows[0].date, '2026-11-24');
assert.equal(build({...trade, tradingDays: 1, lastObservation: '2026-11-27'}).rows.at(-1).date, '2026-11-27');
assert.equal(build({...trade, firstObservation: '2025-12-01', lastObservation: '2028-01-01'}).uncovered, true);
assert.equal(schedule.session('2027-06-18'), false);
assert.equal(schedule.session('2027-11-26'), true);
assert.deepEqual(schedule.projectObservations('2026-11-25', 3), ['2026-11-27', '2026-11-30', '2026-12-01']);
assert.deepEqual(schedule.projectObservations('2027-12-30', 2), ['2027-12-31', '2028-01-03']);
assert.equal(build(trade, new Map()).rows[0].result, 'missing');

const accumulator = require('../site/tools/accumulator-beta-model.js');
const fixed = {strike: 90, strikePrice: 143.85, ko: 120, minimum: 1, months: 3, days: 60};
const first = accumulator.terms(fixed, 159.13, 300000);
const second = accumulator.terms(fixed, 225.01, 300000);
assert.equal(first.strike, 143.85);
assert.equal(second.strike, first.strike);
assert.equal(second.payment, first.payment);
assert.equal(second.ko, 270.01);
const recorded = accumulator.terms({...fixed, koPrice: 190.956}, 225.01, 300000);
assert.equal(recorded.ko, 190.96);
assert.equal(accumulator.terms({...fixed, koPrice: 190.956}, 150, 300000).ko, recorded.ko);
assert.throws(() => accumulator.terms({...fixed, strikePrice: NaN}, 225.01, 300000), /at least one cent/);
console.log('PASS calendar cutoffs, missing closes, KO equality and reversal, issuer confirmation and recorded shares');

const de = require('../site/tools/decumulator-beta-model.js');
const sell = {months: 2, minimum: 1, days: 4, ko: '90', strike: '110'};
const flat = {spot: 100, holdings: 10, sharesPerDay: 2, prices: [100, 100]};
const mature = de.simulate(sell, flat);
assert.deepEqual([mature.koDay, mature.sold, mature.remaining, mature.proceeds, mature.marketDifference],
  [0, 8, 2, 880, 80]);
const earlyKO = de.simulate(sell, {...flat, override: {day: 1, price: 90}});
assert.deepEqual([earlyKO.koDay, earlyKO.exitDay, earlyKO.sold, earlyKO.guaranteedShares, earlyKO.proceeds],
  [1, 2, 4, 4, 440]);
assert.equal(de.simulate(sell, {...flat, inclusive: false, override: {day: 1, price: 90}}).koDay, 0);
const laterKO = de.simulate(sell, {...flat, override: {day: 4, price: 89}});
assert.deepEqual([laterKO.koDay, laterKO.sold, laterKO.remaining, laterKO.proceeds], [4, 6, 4, 660]);
const rally = de.simulate(sell, {...flat, holdings: 3, prices: [120, 140]});
assert.deepEqual([rally.koDay, rally.sold, rally.remaining, rally.marketDifference, rally.holdDifference],
  [0, 8, -5, -120, -240]);
assert.throws(() => de.simulate({...sell, strike: null}, flat), /quoted strike/);
assert.throws(() => de.simulate(sell, {...flat, sharesPerDay: 1.5}), /whole values/);
console.log('PASS normal decumulator downside KO, guaranteed sales, whole shares, proceeds and rally exposure');

const pricing = require('../site/tools/decumulator-beta-pricing.js');
const quoteSheet = {
  schema: 'nvda-decumulator-pricing-v1', underlying: 'NVDA', issuer: 'JPM', style: 'Normal', settlement: 'Monthly',
  date: '2099-01-01', offset: 7, ufBp: 300, koPlusOne: true,
  quotes: [{months: 6, minimum: 1, days: 124, ko: '95', strike: '108.0'}]
};
const original = pricing.readHistory(quoteSheet);
const revised = {...quoteSheet, quotes: [{...quoteSheet.quotes[0], strike: '106.20'}]};
const {editions: updated, sheet: latest} = pricing.addEdition(original, revised);
assert.deepEqual(original.map(s => s.quotes[0].strike), ['108.0']);
assert.deepEqual(pricing.readHistory(pricing.historyData(updated)).map(s => s.quotes[0].strike), ['108.0', '106.20']);
assert.equal(updated.at(-1), latest);
const duplicate = pricing.addEdition(updated, {...quoteSheet, quotes: [{...quoteSheet.quotes[0], strike: '108'}]});
assert.equal(duplicate.editions, updated);
assert.equal(duplicate.sheet, updated[0]);
assert.throws(() => pricing.addEdition(updated, {...quoteSheet, date: '2099-02-30'}), /valid NVDA JPM/);
assert.throws(() => pricing.readHistory(pricing.historyData([quoteSheet, quoteSheet])), /duplicate/);
console.log('PASS decumulator pricing moves older editions into history and preserves same-day revisions without duplicates');

const sigma = require('../site/nvda-sigma-chart.js');
require('../site/tools/accumulator-benchmark.js');
require('../site/tools/options-lab/calculator.js');
const full = require('../site/tools/accumulator-full-pack-model.js');
const sample = {
  type:'SI', spot:160, capital:205000, startDate:'2026-12-10', months:12, minimum:1,
  strike:131.2247, strikeBasis:'usd', ko:176.0001, koBasis:'usd', sizing:'daily'
};
const selection = full.manualSelection(sample);
const sim = selection.simulation;
assert.equal(sim.strike,131.2247);
assert.equal(sim.ko,176.0001);
assert.equal(sim.dailyShares,6);
assert.equal(sim.committed,197624.3982);
const touch = [176,176.01,...Array(sim.days-2).fill(sample.spot)];
assert.equal(accumulator.simulateDaily(selection.quote,sample.spot,sample.capital,touch).koDay,2);
assert.throws(() => full.manualSelection({...sample,minimum:13}), /guarantee months/);
// The manual PDF form must offer a fully funded whole-share amount without
// silently changing a small USD budget or losing sub-cent strike precision.
for (const sizing of ['monthly', 'daily']) {
  const input = {...sample, capital:170, sizing};
  const oneShareBudget = sizing === 'monthly' ? 1575 : Math.ceil(131.2247 * sim.days * 100) / 100;
  assert.throws(() => full.manualSelection(input), {oneShareBudget});
  assert.equal(input.capital, 170);
  const corrected = full.manualSelection({...input, capital:oneShareBudget});
  assert.equal(corrected.simulation.maximum, 1);
  assert.ok(full.funding(corrected).funded <= oneShareBudget);
  if (sizing === 'daily') {
    assert.throws(() => full.manualSelection({...input, capital:oneShareBudget - .01}), {oneShareBudget});
  }
}
const percentTerms = {...sample, capital:170, sizing:'monthly', strike:90, strikeBasis:'percent'};
assert.throws(() => full.manualSelection(percentTerms), {oneShareBudget:1728});
assert.equal(full.manualSelection({...percentTerms,capital:170000}).simulation.maximum,98);
const monthlySi = {product:'OCBC SI', months:12, minimum:3, days:24, strike:100, ko:120};
const startDate = '2026-01-01';
const observations = Array.from({length:24}, (_, i) =>
  new Date(Date.UTC(2026, 0, 1 + (i + 1) * 15)).toISOString().slice(0, 10));
const cashTerms = {startDate, observations};
const path = Array(24).fill(100);
const rawMaturity = accumulator.simulateDaily(monthlySi,100,300000,path);
const maturity = accumulator.applySofr(monthlySi,rawMaturity,cashTerms);
assert.equal(maturity.rows[0].cashInterest.openingCash,300000);
assert.equal(maturity.rows[0].cashInterest.interest,1062.5);
assert.equal(maturity.rows[0].refunded,0);
assert.equal(maturity.rows[0].profit,1062.5);
assert.equal(maturity.rows[1].cashInterest.openingCash,275000);
assert.equal(maturity.rows.at(-1).cashInterest.openingCash,25000);
assert.equal(maturity.exit.principalRefund,0);
assert.equal(maturity.exit.refunded,6906.25);
assert.equal(maturity.exit.profit,6906.25);
assert.equal(maturity.exit.cashInterest.unpaid,0);
assert.equal(accumulator.applySofr(monthlySi,maturity,cashTerms).exit.value,maturity.exit.value);

const koPath = path.slice();
koPath[0] = 120;
const early = accumulator.applySofr(monthlySi,accumulator.simulateDaily(monthlySi,100,300000,koPath),cashTerms);
assert.equal(early.exit.cashInterest.days,15);
assert.equal(early.exit.principalRefund,225000);
assert.equal(early.exit.refunded,225531.25);
assert.equal(early.rows[1].cashInterest.interest,0);
assert.equal(early.rows.at(-1).refunded,early.exit.refunded);
const midMonthPath = path.slice();
midMonthPath[2] = 120;
const midMonthKO = accumulator.applySofr(monthlySi,
  accumulator.simulateDaily(monthlySi,100,300000,midMonthPath),cashTerms);
assert.equal(midMonthKO.exit.cashInterest.openingCash,275000);
assert.equal(midMonthKO.exit.cashInterest.days,15);
assert.ok(Math.abs(midMonthKO.exit.refunded - (225000 + 1062.5 + 275000 * .0425 * 15 / 360)) < 1e-8);
const snQuote = {...monthlySi, product:'SN'};
const rawSn = accumulator.simulateDaily(snQuote,100,300000,path);
assert.equal(accumulator.applySofr(snQuote,rawSn,cashTerms),rawSn);

const si = full.build(selection);
assert.equal(si.outcomes[0].shares,sim.guaranteeDay*6);
assert.equal(si.outcomes.at(-1).shares,sim.days*6);
assert.equal(si.outcomes.at(-1).fd,0);
assert.ok(Math.abs(si.reserve+si.funded-sample.capital) < 1e-8);
assert.ok(Math.abs(si.outcomes[0].sofr-si.outcomes[0].dayDollars*.0425/360) < 1e-8);
assert.ok(si.outcomes.every(o=>o.sofr>0));
for (const outcome of si.outcomes) {
  const expected = outcome.refunded * si.deposit / 100 * outcome.fdDays / 365;
  assert.ok(Math.abs(outcome.fd-expected)<1e-9,'FD uses the full cash refund including SOFR');
}
assert(si.outcomes[0].fd>si.outcomes[0].unused * si.deposit / 100 * si.outcomes[0].fdDays / 365);
assert.ok(full.build(selection,0).outcomes.every(o=>o.sofr===0));
assert.equal(si.outcomes.at(-1).refunded,si.outcomes.at(-1).sofr);
assert.equal(si.selectedFlow.sofr,accumulator.applySofr(selection.quote,sim,{
  startDate:selection.startDate, observations:sim.observations, funded:si.funded
}).sofr.total);

const sn = full.build(full.manualSelection({...sample,type:'SN'}),NaN);
assert.equal(sn.withSofr,false);
assert.ok(sn.outcomes.every(o=>o.sofr===null));
assert.deepEqual(sn.outcomes.map(o=>o.shares),si.outcomes.map(o=>o.shares));

const pdfFormat = require('../site/tools/accumulator-format.js');
const monthlyIdentity = pdfFormat.pdfIdentity([{
  quote:{product:'OCBC SI',minimum:1,months:6,strike:94.5,ko:115},
  simulation:{days:125,maximum:71,payment:40257},spot:100,capital:40000
}],new Date('2026-06-30T16:03:00Z'));
assert.equal(monthlyIdentity.filename,'nvda-si 2026-07-01 ko115 strike95.pdf');
assert.deepEqual(monthlyIdentity.fields.map(([,v])=>v),['$100','$115','$95','$250','$40,300','3.41','71','426 / 125']);
assert.equal(new Set(monthlyIdentity.fields.map(([,,colour])=>colour)).size,8);
assert.equal(pdfFormat.aboveKo(120),130);
assert.equal(pdfFormat.aboveKo(120.99),130);
assert.equal(pdfFormat.aboveKo(199.99),200);
assert.equal(pdfFormat.aboveKo(200),210);
const levels = pdfFormat.priceLevels({spot:100,strike:95.2,ko:120.7},[100,121,250,251]);
assert.deepEqual(levels.map(l=>l.price),[95,100,120,121,130,250]);
assert.equal(levels[0].label,'Strike');
assert.deepEqual([124.27,148.29,173.5].map(pdfFormat.pdfScenarioPrice),[125,150,175]);
assert.equal(pdfFormat.pdfStrikePrice(132.577336),'$132.6');
assert.equal(pdfFormat.pdfKoPrice(148.281),'$149');
assert.deepEqual(levels.filter(l=>l.highlight).map(l=>l.price),[130]);
assert.equal(levels[4].label,'Next > KO');
assert.equal(levels[5].label,'BOS target');
assert.deepEqual([9965,10049,10050,-263652].map(pdfFormat.pdfAmount),['$9,965','$10,000','$10,100','-$263,700']);
assert.deepEqual([0,1,1.543,-8.23,9.95,10,15.48,-15.58].map(pdfFormat.pdfReturn),
  ['0.0%','+1.0%','+1.5%','-8.2%','+10%','+10%','+15%','-16%']);

const {jsPDF} = require('../site/vendor/jspdf-4.2.0.umd.min.js');
global.window = global;
global.document = {currentScript:{src:'https://example.org/tools/accumulator-full-pack-market.js'}};
global.jspdf = {jsPDF:function(options) { return new jsPDF({...options,compress:false}); }};
require('../site/tools/accumulator-full-pack-market.js');
global.CompanyResearchPdf = require('../site/company-research-pdf.js');
require('../site/tools/accumulator-company-pages.js');
require('../site/tools/accumulator-full-pack-pdf.js');
const bos = require('../site/data/stocks-beta2-monthly-history.json');
const dated = {daily:[['2024-07-22',123.54],['2024-12-17',130.39],['2024-12-18',128.91],
  ['2026-12-17',137.77],['2026-12-18',142]]};
const filings = require('../site/data/historical-statements/nvda.json');
const fresh = AccumulatorFullPackMarket.comparisonData(dated,
  AccumulatorFullPackMarket.valuation(filings, dated.daily, '2026-12-18'), bos);
assert.equal(fresh.latest.price,142);
assert.equal(fresh.july.date,'2024-07-22');
assert.equal(fresh.twoYearsAgo.date,'2024-12-18');
assert.equal(fresh.twoYearsAgo.price,128.91);
assert.equal(fresh.latest.marketCap,142*24_063_000_000);
assert.equal(fresh.latest.forecast,'2026-11-02');
assert(fresh.latest.forward > 9 && fresh.latest.forward < 10);
const publishedPrices = {daily:require('../site/tools/accumulator-trade-market.json').prices.map(([date,,close])=>[date,close])};
const {high,low} = AccumulatorFullPackMarket.sixMonthExtrema(publishedPrices.daily);
assert.deepEqual(high,['2026-10-06',239.24]);
assert.deepEqual(low,['2026-12-15',119.22]);
const tableRows = AccumulatorFullPackMarket.earningsRows(publishedPrices,bos,filings).slice(-8);
assert(tableRows.every(row=>row.forward>0 && row.forwardAsOf<=row.date));
const chartOverlay = require('../site/nvda-chart-overlay.js');
const modelWithResults = sigma.analyse(publishedPrices.daily);
const plotted = sigma.chart(modelWithResults, {overlay:{
  label:'Results',keys:['eps','close','pe','forward'],rows:tableRows
}}).svg;
assert.match(plotted,/<g data-nvs-overlay /);
assert.equal((plotted.match(/data-nvs-marker=/g) || []).length,8);
assert.match(plotted,/17-Nov-26/);
assert.match(plotted,/16\.7×/);
assert.match(plotted,/10\.9×/);
assert.doesNotMatch(plotted,/02-Nov-26/);
assert.notEqual(chartOverlay.peHeat(15.04),chartOverlay.peHeat(223.20));
assert.notEqual(chartOverlay.priceHeat(95,94,239),chartOverlay.priceHeat(238,94,239));
const result = tableRows.at(-1);
assert.equal(result.date,'2026-11-17');
assert.equal(result.eps,2.70);
assert.equal(result.forwardAsOf,'2026-11-02');
assert(Math.abs(result.forward-result.close/(204.64/14.3))<1e-12);
assert(Math.abs(result.pe-result.close/(1.76+2.39+2.46+2.70))<1e-12);
const changed = {...publishedPrices,daily:publishedPrices.daily.map(([date,close])=>[date,date===result.date?close*1.1:close])};
const recalculated = AccumulatorFullPackMarket.earningsRows(changed,bos,filings).at(-1);
assert(Math.abs(recalculated.forward/result.forward-1.1)<1e-12);
assert(Math.abs(recalculated.pe/result.pe-1.1)<1e-12);
const researchPages = CompanyResearchPdf.pagesFor('NVDA',{comparison:true}).filter(({id})=>!['earnings-book','volatility'].includes(id));
assert(researchPages.length >= 3);
const fullPageCount = 18 + researchPages.length;
assert.equal(AccumulatorFullPackPdf.pageCount(),fullPageCount);
const daily = sigma.projectedSessions('2026-12-02',5).map((date,i)=>[date,120+i*(i%2?1:-1)]);
for(const report of [si,sn]){
  const pdf=AccumulatorFullPackPdf.create(report,{prices:{daily,label:'Hub closes',url:'https://example.org/'},financials:null},
    new Date('2026-12-11T08:00:00Z'));
  assert.equal(pdf.getNumberOfPages(),fullPageCount);
  assert(pdf.internal.getPageInfo(2).pageContext.annotations.some(link=>link.options?.pageNumber===18));
  assert.deepEqual(pdf.outline.root.children.slice(17).map(item=>item.title),
    [...researchPages.map((item,i)=>(18+i)+' | '+item.title),fullPageCount+' | Appendix']);
  assert.equal(/\bSOFR\b/.test(pdf.output()),report.withSofr);
}
// Capture the strings at the point of drawing. Embedded Lato and built-in
// Helvetica have different encodings, wrapping and PDF stream bytes.
async function testPdfStyles() {
  const {readFile} = require('node:fs/promises');
  const {join, basename} = require('node:path');
  const themes = require('../site/tools/accumulator-full-pack-themes.js');
  const originalFetch = global.fetch;
  const fonts = [];
  global.fetch = async url => {
    const font = basename(url.pathname);
    fonts.push(font);
    return new Response(await readFile(join(__dirname, '../site/assets/nvda-report', font)));
  };
  global.jspdf.jsPDF = function(options) {
    const pdf = new jsPDF(options);
    const draw = pdf.text;
    pdf.labels = [];
    pdf.text = function(text, ...rest) {
      const page = pdf.getNumberOfPages();
      const {width, height} = pdf.internal.pageSize;
      // Compare effective sizes at phone width, including any per-cell shrink.
      const phoneSize = pdf.getFontSize() * 390 / (width * pdf.internal.scaleFactor);
      if (page <= 17) {
        assert(height > width, 'Portrait page ' + page);
        if (Array.isArray(text)) {
          const bottom = rest[1] + (text.length-1)*pdf.getFontSize()*1.24/pdf.internal.scaleFactor;
          assert(bottom < height-14, 'Paragraph reached footer on page ' + page);
        }
      }
      pdf.labels.push([page, text, phoneSize, rest[1] >= height-18]);
      return draw.call(pdf, text, ...rest);
    };
    return pdf;
  };
  try {
    assert.equal(themes.get('unknown').id, 'classic-ivory');
    for (const report of [si,sn]) {
      const snapshot = AccumulatorFullPackPdf.prepare(report, {prices:{daily:dated.daily,label:'Hub closes',
        url:'https://example.org/'},financials:null, earnings:tableRows, fairValue:{value:250,provider:'Morningstar',date:'2026-11-12'}},
        new Date('2026-12-11T08:00:00Z'));
      const ids = ['swiss-grid','private-bank','decision-brief','mobile-ledger'];
      const results = await Promise.all(ids.map(async id=>
        ({id,pdf:await AccumulatorFullPackPdf.render(snapshot, themes.get(id))})));
      for (const {id,pdf} of results) {
        assert.equal(pdf.getNumberOfPages(),fullPageCount);
        assert.equal(pdf.accumulatorFilename,'nvda-'+report.type.toLowerCase()+' 2026-12-11 ko176 strike131 '+id+'.pdf');
        for (let n=1; n<=fullPageCount; n++) {
          const footer = pdf.labels.filter(([page,,,bottom]) => page===n && bottom).map(([,value])=>value);
          for (const label of ['2026-12-11','Spot','$160.00','KO',pdfFormat.pdfKoPrice(report.ko),'Strike',pdfFormat.pdfStrikePrice(report.strike),'BOS Price Target','$250','Total shares / days',n+' / '+fullPageCount])
            assert(footer.includes(label),label+' missing from page '+n);
          assert(footer.includes('Shares/day') && footer.includes('6'));
          assert.doesNotMatch(footer.join(' '), /market intel|coupon|\bki\b|\.pdf/i);
        }
        // Inspect the body independently of the repeated footer levels.
        const labels = n => pdf.labels.filter(([page,,,bottom]) => page === n && !bottom);
        for (let n=5; n<=9; n++) {
          const lines = labels(n).map(([,v])=>v);
          for (const anchor of ['A  Sell','B  Hold','Spot','KO','Next > KO','BOS target','$160','$176','$180','$250','FD interest','Return on capital'])
            assert(lines.some(v=>typeof v==='string'&&v.includes(anchor)),anchor+' on outcome '+n);
          assert.equal(lines.includes('SOFR'),report.withSofr);
          assert.doesNotMatch(lines.join(' '),/\$[\d,]+\.\d{3,}/);
          assert(lines.includes(pdfFormat.money(report.basis)), 'Capital displayed to the nearest dollar');
          const item=report.outcomes[n-5];
          const raw=item.shares*(180-report.strike);
          const sell=raw+(item.sofr??0), hold=sell+item.fd;
          const pos=lines.indexOf('$180',lines.indexOf('Sale price')+1);
          const interest=id==='mobile-ledger'?'SOFR '+pdfFormat.money(item.sofr):pdfFormat.money(item.sofr);
          const gains=[pdfFormat.signedMoney(raw),...(report.withSofr?[interest]:[]),
            pdfFormat.signedMoney(sell),pdfFormat.pdfReturn(100*sell/report.basis),
            pdfFormat.signedMoney(hold),pdfFormat.pdfReturn(100*hold/report.basis)];
          assert.deepEqual(lines.slice(pos+1,pos+2+gains.length)
            .filter(v=>typeof v==='string'&&/^(SOFR |[+-]?\$|[+-]?[\d.]+%)/.test(v)).slice(0,gains.length),gains);
          const values = labels(n).filter(([,v]) => typeof v === 'string' && /^[+-]\$/.test(v));
          const small = values.filter(([, ,size])=>size<9.5);
          assert(values.length >= 12 && !small.length, 'Readable P&L in '+id+' on page '+n+' '+JSON.stringify(small));
          assert(labels(n).some(([,v,size]) => /^\$/.test(v) && size >= 12), 'Readable cash summary on page '+n);
          assert.equal(lines[lines.indexOf('Cash refund')+2],'Placed into time deposit');
          assert(!lines.includes('Terms and calculation notes'));
        }
        const prices = labels(16).filter(([,v]) => /^\$[\d,]+$/.test(v));
        assert.equal(prices.length, (report.months+1)*report.paths.length);
        assert(prices.every(([, ,size]) => size >= 9), 'Readable monthly price grid');
        const first = labels(1).map(([,value]) => value).flat();
        assert(first.includes(pdfFormat.pdfStrikePrice(report.strike)) && first.includes(pdfFormat.pdfKoPrice(report.ko)) && first.includes('$250') && first.includes('6-MONTH CLOSING HIGH') && first.includes('6-MONTH CLOSING LOW') && first.includes('BOS $250') && first.includes('MARKET CAP'));
        assert(first.includes('Strike '+pdfFormat.pdfStrikePrice(report.strike)) && first.includes('KO '+pdfFormat.pdfKoPrice(report.ko)));
        assert(!first.includes('BOS as of') && !first.includes('02-Nov-26'));
        assert(first.includes('17-Nov-26') && first.includes('$2.70') && first.includes(pdfFormat.price(result.close).replace(/\.00$/,'')) && first.includes('11x'));
        const july = labels(19).flatMap(([,value])=>value).join(' ');
        const twoYears = labels(20).flatMap(([,value])=>value).join(' ');
        assert(july.includes('22-Jul-24 vs 18-Dec-26') && july.includes('$124 vs $142'));
        assert(twoYears.includes('18-Dec-24 vs 18-Dec-26') && twoYears.includes('$129 vs $142'));
        const rest = pdf.labels.filter(([page,,,bottom]) => page > 1 && page < fullPageCount && !bottom).flatMap(([,value]) => value).join(' ');
        assert.doesNotMatch(rest, /\$[\d,]+\.\d{3,}/, 'Dollar values have at most two decimal places');
        [...first.join(' ').matchAll(/\d+(?:\.\d+)?[%x×]/g), ...rest.matchAll(/(?<![+-.])\b\d+(?:\.\d+)?[%x×]/g)]
          .forEach(([value]) => assert.match(value, /^(?:\d+)(?:\.\d)?[%x×]$/));
        const appendix = labels(fullPageCount).map(([,text])=>text).flat().join(' ');
        assert.match(appendix,/Terms and calculation notes/);
        assert.match(appendix,/full refund x 4% p.a./);
        const font = id==='mobile-ledger'?/\/FontName \/Lato/:id==='private-bank'?/\/FontName \/STIX/:/\/FontName \/DM#20Sans/;
        assert(font.test(pdf.output()),'Embedded font for '+id);
      }
    }
    const combined = full.build(full.manualSelection({...sample,ko:249.99}));
    const sameRow = AccumulatorFullPackPdf.create(combined,
      {prices:{daily,label:'Closing prices',url:'https://example.org/'},financials:null},
      new Date('2026-12-11T08:00:00Z'));
    for (let n=5;n<=9;n++) {
      const body = sameRow.labels.filter(([page,,,bottom])=>page===n && !bottom);
      const start = body.findIndex(([,text])=>text==='Sale price');
      const end = body.findIndex(([,text])=>text==='First scenario above KO')-1;
      const ladder = body.slice(start,end);
      for (const tag of ['KO','Next > KO','BOS target','$250']) {
        const drawn = ladder.filter(([,text])=>text===tag);
        assert.equal(drawn.length,1,'Shared price and tag drawn once per outcome');
        assert(drawn[0][2]>=5,'Readable stacked label '+tag);
      }
    }
    assert.equal(new Set(fonts).size,fonts.length,'Shared fonts fetched once');
    console.log('PASS four styles, NVDA research, full-refund deposit interest, shared SI and SN figures and notes');
  } finally {
    global.fetch = originalFetch;
    delete global.window;
    delete global.document;
    delete global.jspdf;
  }
}
testPdfStyles().catch(error => { console.error(error); process.exitCode = 1; });
