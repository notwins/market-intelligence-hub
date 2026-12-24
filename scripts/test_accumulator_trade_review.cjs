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

// Fully funded, rounded booking. A fractional dollar of residual cash cannot
// increase the commitment by another whole share on every observation.
const booked = {...terms, minimum:1, fundingMode:'booked', capital:Math.ceil(5*days*terms.strike)};
const booking = pack.manualSelection(booked);
const sim = booking.simulation;
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' vs '+b);
assert.equal(sim.dailyShares,5);
assert.equal(sim.payment,booked.capital);
close(sim.committed + sim.roundingCash, booked.capital);
assert.equal(pack.manualSelection({...booked,fundingMode:'target'}).simulation.dailyShares,6);
assert.deepEqual(pack.funding(booking),{funded:booked.capital,basis:booked.capital,reserve:0,aboveTarget:0});
const {plan} = pack.review(booking, history);
assert.equal(plan.confirmed,false);
assert.equal(plan.koDays,6);
assert.equal(plan.shares,sim.guaranteeDay*5);
close(plan.cost,plan.shares*terms.strike);
close(plan.cost+plan.refund,booked.capital);
close(plan.koGain,plan.shares*(160-terms.strike));
close(plan.koReturn,100*plan.koGain/plan.cost);
close(plan.koCapitalReturn,100*plan.koGain/booked.capital);
close(plan.currentGain,plan.shares*(142-terms.strike));
assert.equal(plan.sale,168);
assert.equal(plan.rise,8);
assert.equal(plan.risePct,5);
assert.equal(plan.proceeds,168*plan.shares);
close(plan.gain,plan.proceeds-plan.cost);
close(plan.saleReturn,100*plan.gain/plan.cost);
close(plan.capitalReturn,100*plan.gain/booked.capital);
assert.ok(plan.rollover<terms.ko);
assert.ok(plan.rows[0].gain<0 && plan.rows.at(-1).gain>0);
assert.deepEqual(plan.rows.map(r=>r.price), [...new Set(plan.rows.map(r=>r.price))].sort((a,b)=>a-b));
for (const row of plan.rows) {
  close(row.gain,(row.price-terms.strike)*plan.shares);
  close(row.returnPct,100*row.gain/plan.cost);
}
assert.equal(firstDay.plan.koReturn,null);
assert.equal(firstDay.plan.saleReturn,null);
assert.equal(firstDay.plan.gain,0);
for (const v of [live,gap,matured]) assert.equal(v.plan,undefined);
const bookedSI = pack.review(pack.manualSelection({...booked,type:'SI'}),history,4.25);
close(bookedSI.interest,booked.capital*6*.0425/360);
assert.equal(bookedSI.plan.refund,plan.refund);

// The premium applies to the contractual KO, not its observed close.
const custom = {...booked,ko:160.0025,salePct:4.1,rollover:151.25,dailyShares:4};
const reversal = [...history.slice(0,3),['2026-11-30',161.06],history.at(-1)];
const alternate = pack.review(pack.manualSelection(custom),reversal);
assert.equal(alternate.shares,4*sim.guaranteeDay);
assert.equal(alternate.plan.sale,166.57);
assert.equal(alternate.plan.rise,5.51);
assert.equal(alternate.plan.rollover,151.25);
close(alternate.plan.rolloverDiscount,100*(1-151.25/custom.ko));
const proof = {...booked,settledShares:80,refund:booked.capital-80*terms.strike,settlementDate:'2026-12-01'};
const settled = pack.review(pack.manualSelection(proof),history);
assert.equal(settled.plan.confirmed,true);
assert.equal(settled.release,proof.settlementDate);
assert.equal(settled.delivered,80);
assert.equal(settled.shares,80);
assert.equal(settled.principal,proof.refund);
close(settled.plan.gain,80*(168-terms.strike));
for (const bad of [{dailyShares:6},{dailyShares:1.5},{dailyShares:0},{rollover:160},
  {salePct:-1},{salePct:2.555},{settledShares:80},{fundingMode:'bad'}]) {
  assert.throws(()=>pack.manualSelection({...booked,...bad}));
}
for (const bad of [{settlementDate:'2026-11-29'},{refund:proof.refund+1},{settlementDate:'2026-11-31'}]) {
  assert.throws(()=>pack.review(pack.manualSelection({...proof,...bad}),history));
}
assert.throws(()=>pack.review(pack.manualSelection(proof),history.slice(0,3)),/knock-out/);
console.log('PASS booked funding, target sizing, partial cents, KO sale and rollover plan, independent interest, issuer settlement');

global.window = global;
global.jspdf = require('../site/vendor/jspdf-4.2.0.umd.min.js');
global.document = {currentScript:{src:'https://example.org/tools/accumulator-full-pack-market.js'}};
require('../site/tools/accumulator-full-pack-market.js');
global.CompanyResearchPdf = require('../site/company-research-pdf.js');
require('../site/tools/accumulator-company-pages.js');
require('../site/tools/accumulator-ko-pages.js');
require('../site/tools/accumulator-full-pack-pdf.js');
const researchPages = CompanyResearchPdf.pagesFor('NVDA',{comparison:true}).filter(({id})=>id!=='earnings-book');
const prices = {daily:history,iv:history.map(([d],i)=>[d,42+i]),label:'Daily',url:'https://example.org/'};
for (const [review,pages,input=selection] of [[live,17],[closed,5],[gap,3],[firstDay,5],
  [bookedSI,5,pack.manualSelection({...booked,type:'SI'})],[settled,5,pack.manualSelection(proof)]]) {
  const report = {...pack.build(input),review};
  const pdf = AccumulatorFullPackPdf.create(report,{prices:{...prices,daily:history.filter(([d])=>d<=review.asOf)},financials:null},new Date());
  assert.equal(pdf.getNumberOfPages(),pages+researchPages.length+1);
  assert.equal(AccumulatorFullPackPdf.pageCount(report),pdf.getNumberOfPages());
  const companyPage = review.koDate ? 5 : 3;
  assert(pdf.internal.getPageInfo(companyPage).pageContext.annotations.some(link=>link.options?.pageNumber===pages+1));
  assert.deepEqual(pdf.outline.root.children.slice(pages).map(item=>item.title),
    [...researchPages.map((item,i)=>(pages+i+1)+' | '+item.title),pdf.getNumberOfPages()+' | Appendix']);
  for (let i=pages+1;i<=pdf.getNumberOfPages();i++) {
    pdf.setPage(i);
    assert(pdf.internal.pageSize.getHeight()>pdf.internal.pageSize.getWidth(), 'Portrait research appendix');
  }
  const titles = review.koDate
    ? ['Trade review','Returns and rollover','Price history','Historical IV','Company profile']
    : ['Trade review','Historical IV','Company profile'];
  assert.deepEqual(pdf.outline.root.children.slice(0,companyPage).map(c=>c.title),
    titles.map((title,i)=>(i+1)+' | '+title));
}
console.log('PASS traded sizing, calendars, no KO, barrier equality, reversal, missing sessions, guarantees, SOFR and review PDFs');
// Regression: execute the same client-sheet function from both production pages.
{
  const fs = require('node:fs');
  const vm = require('node:vm');
  const path = require('node:path');
  const site = path.join(__dirname, '../site/tools');
  for (const page of ['accumulator.html', 'accumulator-beta.html']) {
    const source = fs.readFileSync(path.join(site, page), 'utf8');
    const method = source.slice(source.indexOf('function updateClientSheet(){'), source.indexOf('window.AccumulatorMarket.getClientSelection='));
    const items = new Map();
    const el = id => { if (!items.has(id)) items.set(id, {hasAttribute:()=>false}); return items.get(id); };
    const ctx = {el, simulation: null, activeQuote: null, startDate: '2026-12-23', spot: 134.93,
      sheetDate: {format:v=>v}, nvdaChart: {day:v=>v}, exact:String,
      averageShares:new Intl.NumberFormat('en-US',{maximumFractionDigits:2}), count:new Intl.NumberFormat('en-US')};
    vm.createContext(ctx); vm.runInContext(method, ctx);
    for (const [maximum, days, months, daily, expected] of [
      [44,19,1,true,['44','836','836']], [10,41,2,true,['10','205','410']],
      [7,42,2,true,['7','147','294']], [100,40,2,false,['5','100','200']],
      [9,41,2,true,['9','184.5','369']]
    ]) {
      ctx.simulation = {maximum,days,strike:121.437,ko:161.916,observations:['2027-01-22'],...(daily?{dailyShares:maximum}:{})};
      ctx.activeQuote = {months,minimum:1}; vm.runInContext('updateClientSheet()',ctx);
      assert.deepEqual(['daily','monthly','total'].map(k=>el('sheet-'+k+'-shares').textContent),expected,page);
    }
  }
  // Current spot is the latest dated market observation, never the previous linked form value.
  const src = fs.readFileSync(path.join(site,'accumulator-full-pack-ui.js'),'utf8');
  const method = src.slice(src.indexOf('  function usesHubSpot('),src.indexOf('  function validSchedule('));
  const c = {URLSearchParams, location:{hash:''}, waitingForPrices:false, hubRefreshPending:false, pendingHubHash:'', describeLinkedHubSpot(){},
    market:{getState:()=>({latest:c.latest}), getClientSelection:()=>({spot:120})}, latest:['2026-12-22',134.93],
    closePreview(){}, openSharedPdf:false, sharedPath:null, restoreCompactTerms:(f,v)=>{c.actual=v;}, loadCurrent(){}, status:{}};
  vm.createContext(c); vm.runInContext(method,c);
  for (const [hash,latest,expected] of [['#v=2&s=120',['2026-12-22',134.93],undefined],
    ['#v=2',['2026-12-22',134.92999267578125],134.93],['#v=2&spot=hub&s=120',['2026-12-23',140.81],140.81],
    ['#v=2',null,undefined],['#v=2',['bad',134.93],undefined],['#v=2',['2026-12-23',0],undefined]]) {
    c.location.hash=hash; c.latest=latest; c.actual='not called'; vm.runInContext('restoreSharedLink()',c);
    assert.equal(c.actual,expected,hash);
  }
  c.waitingForPrices=true; c.actual='not called'; vm.runInContext('restoreSharedLink()',c); assert.equal(c.actual,'not called');
  c.waitingForPrices=false; c.hubRefreshPending=true; c.location.hash='#v=2&spot=hub'; c.actual='not called';
  vm.runInContext('restoreSharedLink()',c); assert.equal(c.actual,'not called'); assert.equal(c.pendingHubHash,c.location.hash);
  c.hubRefreshPending=false; c.latest=['2026-12-23',140.81]; vm.runInContext('restoreSharedLink()',c); assert.equal(c.actual,140.81);
  assert.match(src,/const spot = usesHubSpot\(fragment\) \? hubSpot : Number\(read\('s'\)\);/);
}
console.log('PASS main/Beta client-share quantities, monthly average, compact fixed-to-Hub price, missing close and loading gate');
