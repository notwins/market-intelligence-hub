'use strict';
const assert = require('node:assert/strict');
require('../site/nvda-sigma-chart.js');
require('../site/tools/accumulator-beta-model.js');
require('../site/tools/accumulator-benchmark.js');
require('../site/tools/options-lab/calculator.js');
const pack = require('../site/tools/accumulator-full-pack-model.js');
const terms = {traded:true, type:'SN', startDate:'2026-11-24', capital:300000, spot:150,
  strike:130.0125, strikeBasis:'usd', ko:160, koBasis:'usd', minimum:0, months:12};
const selection = pack.manualSelection(terms);
const {dailyShares, days, committed, observations} = selection.simulation;
assert.equal(dailyShares, Math.ceil(300000/(days*130.0125)));
assert.equal(committed, dailyShares*days*1300125/10000);
assert.equal(pack.funding(selection).basis, committed);
assert.equal(pack.funding(selection).reserve,0);
assert.ok(committed >= terms.capital && committed-terms.capital < days*terms.strike);
assert.equal(pack.manualSelection({...terms, strike:100, capital:days*1000}).simulation.dailyShares,10);
assert.equal(pack.manualSelection({...terms, strike:100, capital:days*1000+.01}).simulation.dailyShares,11);
assert.throws(()=>pack.manualSelection({...terms,startDate:'2026-11-26'}),/trading day/);
assert.throws(()=>pack.manualSelection({...terms,startDate:'2026-11-28'}),/trading day/);
assert.deepEqual(observations.slice(0,3),['2026-11-25','2026-11-27','2026-11-30']);
const history = [[terms.startDate,170],['2026-11-25',148],['2026-11-27',159.99],
  ['2026-11-30',160],['2026-12-01',142]];
const live = pack.review(selection,history.slice(0,3));
assert.equal(live.status,'No KO');
assert.equal(live.shares,2*dailyShares);
assert.equal(live.calendarDays,3);
assert.equal(live.interest,null);
assert.equal(live.delivered,0);
const closed = pack.review(selection,history);
assert.equal(closed.koDate,'2026-11-30');
assert.equal(closed.checked,3);
assert.equal(closed.eligible,2);
assert.equal(closed.shares,2*dailyShares);
assert.equal(closed.delivered,closed.shares);
assert.equal(closed.koValue,160*closed.shares);
assert.equal(closed.value,142*closed.shares);
assert.ok(Math.abs(closed.principal+closed.cost-committed)<1e-8);
assert.equal(pack.review(selection,history.slice(0,1)).status,'Awaiting first close');
const gap = pack.review(selection, history.filter(([d])=>d!=='2026-11-27'));
assert.equal(gap.status,'Incomplete history');
assert.equal(gap.missing,'2026-11-27');
assert.equal(gap.koDate,null);
assert.equal(gap.shares,dailyShares);
const firstDay = pack.review(selection,[[observations[0],160]]);
assert.equal(firstDay.shares,0);
assert.equal(firstDay.principal,committed);
const guaranteed = pack.manualSelection({...terms,type:'SI',minimum:1});
const early = pack.review(guaranteed,history,4.25);
assert.equal(early.shares,guaranteed.simulation.guaranteeDay*dailyShares);
assert.equal(early.extra,early.shares-2*dailyShares);
assert.equal(early.delivered,0);
assert.equal(early.release,observations[guaranteed.simulation.guaranteeDay-1]);
assert.ok(Math.abs(early.interest-committed*6*.0425/360)<1e-8);
assert.equal(pack.review(pack.manualSelection({...terms,type:'SI',includeSofr:false}),history).interest,null);
assert.equal(pack.review(pack.manualSelection({...terms,includeSofr:true}),history).interest,early.interest);
const matured = pack.review(selection,[...observations.map(date=>[date,140]),['2027-11-26',200]]);
assert.equal(matured.status,'Matured without KO');
assert.equal(matured.shares,days*dailyShares);
assert.equal(matured.principal,0);
assert.equal(matured.delivered,matured.shares);

global.window = global;
global.jspdf = require('../site/vendor/jspdf-4.2.0.umd.min.js');
global.document = {currentScript:{src:'https://example.org/tools/accumulator-full-pack-market.js'}};
require('../site/tools/accumulator-full-pack-market.js');
global.CompanyResearchPdf = require('../site/company-research-pdf.js');
require('../site/tools/accumulator-company-pages.js');
require('../site/tools/accumulator-full-pack-pdf.js');
const researchPages = CompanyResearchPdf.pagesFor('NVDA');
const prices = {daily:history,iv:history.map(([d],i)=>[d,42+i]),label:'Daily',url:'https://example.org/'};
for (const [review,pages] of [[live,17],[closed,3],[gap,3]]) {
  const report = {...pack.build(selection),review};
  const pdf = AccumulatorFullPackPdf.create(report,{prices:{...prices,daily:history.filter(([d])=>d<=review.asOf)},financials:null},new Date());
  assert.equal(pdf.getNumberOfPages(),pages+researchPages.length);
  assert.equal(AccumulatorFullPackPdf.pageCount(report),pdf.getNumberOfPages());
  assert(pdf.internal.getPageInfo(3).pageContext.annotations.some(link=>link.options?.pageNumber===pages+1));
  assert.deepEqual(pdf.outline.root.children.slice(pages).map(item=>item.title),
    researchPages.map((item,i)=>(pages+i+1)+' | '+item.title));
  for (let i=pages+1;i<=pdf.getNumberOfPages();i++) {
    pdf.setPage(i);
    assert(pdf.internal.pageSize.getHeight()>pdf.internal.pageSize.getWidth(), 'Portrait research appendix');
  }
  assert.deepEqual(pdf.outline.root.children.slice(0,3).map(c=>c.title),
    ['1 | Trade review','2 | Historical IV','3 | Company profile']);
}
console.log('PASS traded sizing, calendars, no KO, barrier equality, reversal, missing sessions, guarantees, SOFR and review PDFs');
