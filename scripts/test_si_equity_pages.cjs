/* Export semantics, source scopes and projection math; no real client data. */
const assert=require('node:assert/strict'),fs=require('node:fs');
const C=require('../site/si-beta2-core.js'),A=require('../site/si-equity-pages.js');
const shares=['ONE','TWO','THREE'].map(symbol=>({symbol})),pages=[{id:'a',shares},{id:'b',shares:[{symbol:'FOUR'}]}];
assert.deepEqual(A.plan(pages,false).map(p=>p.kind),['si','charts','si','charts']);
assert.deepEqual(A.plan(pages,true).map(p=>p.share?.symbol||p.page.id),['a','a','ONE','TWO','THREE','b','b','FOUR']);
assert.equal(A.plan(pages.slice(0,1),true).length,5);
assert.deepEqual(A.plan(pages.slice(0,1),true,true).map(p=>p.kind),['si','charts','equity','equity','equity','terms']);
assert.deepEqual(A.plan(pages.slice(0,1),false,true).map(p=>p.kind),['si','charts','terms']);
{
 const research=require('../site/company-research-pdf.js').pagesFor('NVDA');
 const mixed={id:'mixed',shares:['NVDA.MX','NVDA US','NVDL','AMD'].map(symbol=>({symbol}))};
 assert(research.length>0);
 const selected=A.plan([mixed],true,true);
 assert.deepEqual(selected.map(entry=>entry.research?.id||entry.share?.symbol||entry.kind),
  ['si','charts','charts','NVDA.MX','NVDA US',...research.map(page=>page.id),'NVDL','AMD','terms']);
 assert.deepEqual(A.plan([mixed],false,true).map(entry=>entry.kind),['si','charts','charts','terms']);
 const combined=A.plan([mixed,...pages,mixed],true,true);
 assert.equal(combined.filter(entry=>entry.kind==='research').length,2*research.length);
}
const report={currency:'TWD',fiscalEnd:'December',periods:['Q4 2026','Q3 2026','Q2 2026','Q1 2026','Q4 2025','Q4 2023','2025','TTM'],rows:[
 [0,'Total Revenue',[null,4e6,3e6,2e6,1e6,90e6,92e6,99e6]],
 [0,'Net Income',[null,2e6,null,-1e6,0,80e6,92e6,99e6]],
 [0,'Diluted EPS',[null,4,3,2,1,90,92,99]],
 [1,'Extra detail',[null,99,99,99,99,99,99,99]],
]};
const before=JSON.stringify(report),hi=A.highlights(report,'income');
assert.equal(hi.periods.length,12);assert.equal(hi.periods[0],'Q4 2023');assert.equal(hi.periods.at(-1),'Q3 2026');
assert.equal(hi.currency,'TWD');
assert.deepEqual(hi.rows.find(r=>r.label==='Net income').values,
 [80e6,null,null,null,null,null,null,null,0,-1e6,null,2e6]);
assert.equal(hi.rows.find(r=>r.label.startsWith('Diluted EPS')).scale,1);
assert(!hi.rows.some(r=>r.label==='Extra detail'));assert.equal(JSON.stringify(report),before);
assert.equal(A.highlights({...report,periods:['TTM']},'income'),null);
const balance={...report,periods:['Q4 2023','Q1 2024','Q4 2026'],rows:[[0,'Total Assets',[10e6,0,100e6]]]};
const quarters=A.fiscalQuarters({income:report,balance,cash:null});
assert.equal(quarters[0],'Q1 2024');assert.equal(quarters.at(-1),'Q4 2026');
assert.equal(A.highlights(balance,'balance',quarters).rows.find(r=>r.label==='Total assets').values[0],0);
assert.equal(A.highlights(report,'income',quarters).rows.find(r=>r.label==='Revenue').values.at(-1),null);
const growth={currency:'USD',fiscalEnd:'December',periods:['Q3 2023','Q4 2023','Q1 2024','Q2 2024','Q3 2024','Q1 2025','Q3 2026','TTM'],rows:[
 [0,'Total Revenue',[100000001,100000002,150e6,120e6,120e6,60e6,30e6,1e9]],
 [0,'Net Income',[-1e5,-5e4,25e3,-5e4,0,7e4,5e4,1e8]],
 [0,'Gross Profit',[1e6,2e6,3e6,4e6,5e6,6e6,7e6,8e6]],
]};
const growthTable=A.highlights(growth,'income'),[revenue,gross,,income]=growthTable.rows;
assert.equal(growthTable.periods[0],'Q4 2023');
assert.equal(revenue.scale,1e6);assert.equal(income.scale,1e3);
assert(revenue.changes[0]>0&&revenue.changes[0]<0.05,'Use the unrounded prior quarter just before the displayed range');
assert.deepEqual(revenue.changes.slice(2,7),[-20,0,null,null,null]);
assert.deepEqual(income.changes.slice(0,7),[50,150,-300,100,null,null,null]);
assert.equal(gross.changes,null);
const zeroBase=A.highlights({...growth,rows:[[0,'Net Income',[25e3,0,5e4,null,null,null,5e4,null]]]},'income').rows[3];
assert.equal(zeroBase.changes[1],null,'Growth from a zero base is undefined');
const growthSvg=A.svg({symbol:'ONE'},{fundamentals:{company:{quarterly:{income:growth}}}});
assert.equal((growthSvg.match(/>Revenue</g)||[]).length,1);
assert.equal((growthSvg.match(/>Net income</g)||[]).length,1);
assert.equal((growthSvg.match(/>QoQ change</g)||[]).length,3);
assert.equal((growthSvg.match(/data-period="Q3 2026"/g)||[]).length,1);
assert.equal((growthSvg.match(/>2026<\/text>/g)||[]).length,1);
assert(growthSvg.indexOf('data-period="Q3 2026"')<growthSvg.indexOf('data-period="Q2 2026"'));
assert.equal((growthSvg.match(/si-fiscal-year-divider/g)||[]).length,3);
assert(growthSvg.includes('>&#39;000<'));assert(growthSvg.includes('>M<'));
assert(growthSvg.includes('>≈0%<'));assert(growthSvg.includes('>+150%<'));assert(growthSvg.includes('>−300%<'));
const FX=require('../site/si-statement-currency.js');
const weekly=JSON.parse(fs.readFileSync('site/data/fred-weekly-fx.json','utf8'));
const fx=FX.translation(weekly,'TWD','USD','2026-11-22');
assert(fx&&fx.rate>.025&&fx.rate<.04&&fx.date<='2026-11-22');
assert.equal(FX.translation(weekly,'TWD','XYZ','2026-11-22'),null);
assert.equal(FX.translation(weekly,'TWD','USD','2099-11-22'),null);
const fxTable=A.highlights({...report,currency:'USD'},'income',undefined,{listingId:'TSM US',target:'USD',fx});
assert.equal(fxTable.sourceCurrency,'TWD');assert.equal(fxTable.currency,'USD');
assert.equal(fxTable.rows[0].values.at(-1),4e6*fx.rate);
assert.deepEqual(fxTable.rows.find(r=>r.kind==='perShare').changes.slice(-4),[null,100,50,(1/3)*100]);
assert.equal(fxTable.rows.find(r=>r.label==='Net profit margin').values.at(-1),50);
const noRate=A.highlights({...report,currency:'USD'},'income',undefined,{listingId:'TSM US',target:'USD'});
assert.equal(noRate.currency,'TWD');assert.equal(noRate.fxMissing,true);
const cashReport={...report,periods:['Q2 2026','Q3 2026'],rows:[
 [0,'Cash Flow from Operating Activities, Indirect',[12e6,15e6]],
 [0,'Capital Expenditure, Reported',[-3e6,-5e6]],
 [0,'Purchase/Sale and Disposal of Property, Plant and Equipment, Net',[-1e6,-2e6]]
]};
const fcf=A.highlights(cashReport,'cash').rows.find(r=>r.label==='Free cash flow');
assert.deepEqual(fcf.values.slice(-2),[9e6,10e6]);
assert.equal(fcf.changes.at(-1),(1e6/9e6)*100);
const halfYear={currency:'SGD',fiscalEnd:'Dec 31',periods:['Q1 2025','Q2 2025','Q3 2025','Q4 2025','Q1 2026'],
 rows:[[0,'Total Revenue',[5905e6,5732e6,5932e6,11263e6,5948e6]]]};
const halfYearTable=A.highlights(halfYear,'income',undefined,{annual:{
 ...halfYear,periods:['2025'],rows:[[0,'Total Revenue',[22895e6]]]
}});
assert.equal(halfYearTable.displayedPeriods.get('Q4 2025'),'H2 2025');
assert.deepEqual(halfYearTable.rows[0].changes.slice(-2),[null,null]);
const mixed=A.highlights(growth,'income',undefined,{listingId:'857 HK',target:'HKD'});
assert(mixed.rows[0].changes.every(change=>change===null),'Suppress flow QoQ when the archive mixes durations');
const bbg=JSON.parse(fs.readFileSync('site/data/beta-shares.json','utf8'));
const mu=A.ratings(bbg.records.find(r=>r.bbTicker==='MU US'));
assert(mu.some(r=>r.agency==="Moody's"&&r.scope==='Issuer'&&r.status==='withdrawn'));
assert(mu.some(r=>r.agency==="Moody's"&&r.scope==='Senior unsecured debt'&&r.raw==='Baa1'));
assert(mu.every(r=>r.date===null));assert.equal(A.summary(mu).length,3);
assert.equal(A.ratings(bbg.records.find(r=>r.bbTicker==='ANET US')).length,0);
const svg=A.svg({symbol:'ONE',name:'A & B'}, {currency:'USD',creditRatings:mu,
 fundamentals:{company:{quarterlyCapturedAt:'2026-11-22',quarterly:{income:report,balance,cash:null}}}},2,4);
assert(svg.includes('A &amp; B'));assert(svg.includes('>TWD<'));assert(!svg.includes('TTM'));
assert(svg.includes('Q1 2024 to Q4 2026'));assert(!svg.includes('Q4 2023'));assert(svg.includes('captured 2026-11-22'));
assert(svg.includes('>—<'));assert.equal((svg.match(/Quarterly statement unavailable/g)||[]).length,1);
assert(svg.includes('withdrawn'));assert(svg.includes('rating observation dates unavailable'));
assert(!svg.includes('Extra detail'));assert(!svg.includes('NaN'));assert(!svg.includes('undefined'));
const missing=A.svg({symbol:'MISSING'},{fundamentals:{company:{statements:{income:report}}}});
assert.equal((missing.match(/Quarterly statement unavailable/g)||[]).length,3);
assert(missing.includes('No agency rating supplied'));assert(!missing.includes('>0<'));
{
 const url='https://notwins.github.io/market-intelligence-hub/stocks-beta2.html?ticker=AAPL%20US&research=1';
 const links=[];
 A.svg({symbol:'AAPL'},{fundamentals:{statementsUrl:url}},2,2,{links});
 assert(links.some(link=>link.url===url),'The company appendix links to that listing’s public statements');
}
const monthly=Array.from({length:38},(_,i)=>[C.monthsAfter('2023-08-31',i),100*Math.exp(.012*i+.035*Math.sin(i))]);
const data={quote:{date:'2026-11-19',close:160},comparisonPrices:[...monthly,['2028-01-01',1e9]],points:monthly};
const cone=C.probabilityCone(data);assert.equal(cone.end,'2027-11-19');assert(cone.count>=12&&cone.count<=36);
const sampled=monthly.filter(p=>p[0]>='2023-10-19'&&p[0]<'2026-11-01');
const returns=sampled.slice(1).map((p,i)=>Math.log(p[1]/sampled[i][1]));
const mean=returns.reduce((a,b)=>a+b,0)/returns.length;
const sd=Math.sqrt(returns.reduce((s,r)=>s+(r-mean)**2,0)/(returns.length-1));
assert(Math.abs(cone.sigma-sd)<1e-12);
assert.equal(cone.points[0].values[0],160);assert.equal(cone.points.at(-1).values[2],160);
assert(Math.abs(cone.points.at(-1).values[4]-160*Math.exp(2*sd*Math.sqrt(12)))<1e-8);
assert.equal(C.monthsAfter('2024-02-29',12),'2025-02-28');
assert(!C.probabilityCone({...data,comparisonPrices:monthly.slice(-5)}).points);
assert(!C.probabilityCone({...data,comparisonPrices:monthly.map((p,i)=>[p[0],i>20?p[1]/10:p[1]])}).points,'Unexplained split-like discontinuities must not inflate the cone');
const p={...C.blank(),shares:[{symbol:'ONE'}],ko:100,ki:70,strike:90,step:1,months:11,coupon:8};
const cases=A.payoffExamples(p).examples;
assert.match(cases[0].coupon.text,/SGD 200 through month 3/);
assert.match(cases[1].coupon.text,/SGD 733.33 over the term/);
assert.match(cases[1].principal.text,/SGD 10,000/);
assert.match(cases[2].principal.text,/SGD 6,666.67/);
assert(cases.every(row=>!row.coupon.confirmed&&!row.principal.confirmed));
assert(!A.payoffExamples({...p,months:1}).examples[0].coupon.text.includes('SGD'));
assert(!A.payoffExamples({...p,couponBasis:'total'}).examples[0].coupon.text.includes('SGD'));
assert(!A.payoffExamples({...p,source:{bonusEnhanced:true}}).examples[2].principal.text.includes('6,666'));
const issuerTerms={source:'Example issuer, note 123',cases:{earlyKO:{coupon:'Confirmed 8% of principal.',principal:'Par returned in cash.'}}};
const issuer=A.payoffExamples({...p,payoffTerms:issuerTerms});
assert.equal(issuer.examples[0].coupon.text,'Confirmed 8% of principal.');
assert.equal(issuer.examples[0].principal.confirmed,true);
assert.equal(issuer.examples[1].principal.confirmed,false);
assert(C.validate({...p,payoffTerms:{...issuerTerms,source:''}}).some(msg=>msg.includes('issuer term sheet reference')));
assert(A.termsSvg({...p,payoffTerms:issuerTerms},{},2,2).includes('Example issuer, note 123'));
const schedule=A.termsSvg({...p,shares:[{symbol:'ONE',fixing:100}]},{ONE:{currency:'USD'}},2,2);
assert(schedule.includes('90%')&&schedule.includes('>90<'),'Month 11 must use the final step-down');
assert(schedule.includes('ONE · USD'));
assert(A.termsSvg({...p,months:20}, {},2,2).includes('First and final months shown.'));
const on=C.svg(p,{ONE:{...data,currency:'USD'}},1,1,{chart:{cone:true}});
assert(on.includes('class="si-probability-cone"'));assert(on.includes('data-end="2027-11-19"'));
assert(!C.svg(p,{ONE:data}).includes('class="si-probability-cone"'));
assert(on.includes('not a forecast or barrier-hit probability'));
const metrics=C.svg({...p,shares:[{symbol:'ONE'},{symbol:'TWO'},{symbol:'THREE'}]});
assert.equal((metrics.match(/class="si-company-metric"/g)||[]).length,27,'Each metric occupies one row');
console.log('PASS SI company pages: A4 ordering, aligned fiscal quarters, rounded units, QoQ growth, scoped ratings and dated 12-month model ranges');

(async()=>{
 const reportFor=period=>({currency:'USD',fiscalEnd:'Dec 31',periods:[period],rows:[[0,'Total Revenue',[1e6]]]});
 const statements={balance:reportFor('2025'),cash:reportFor('2025'),income:reportFor('2025')};
 const quarterly={balance:reportFor('Q4 2025'),cash:reportFor('Q4 2025'),income:reportFor('Q4 2025')};
 const company={capturedAt:'2026-11-21T07:00:00+08:00',quarterlyCapturedAt:'2026-11-22',statements,quarterly};
 let feedReads=0;
 const context={
  module:{exports:{}},AbortSignal,FinancialDisplay:require('../site/financial-display.js'),
  indexedDB:{open(){throw new Error('The public lookup must not consult local key storage');}},
  fetch:async url=>{
   if(url.includes('company-fundamentals-listings'))return {ok:true,json:async()=>[['AAPL US','XNAS','AAPL','USD']]};
   if(url.includes('research-briefs'))return {ok:true,json:async()=>({version:1,briefs:{}})};
   assert.match(url,/\/statements-public\.json$/);
   feedReads++;
   return {ok:true,json:async()=>({version:2,source:'Morningstar',companies:{'AAPL US':company}})};
  }
 };
 require('node:vm').runInNewContext(fs.readFileSync('site/company-fundamentals.js','utf8'),context);
 const fundamentals=context.module.exports;
 const results=await Promise.all([fundamentals.snapshot('AAPL US'),fundamentals.snapshot('AAPL US')]);
 assert.equal(feedReads,1,'Coalesce public lookups across company cards');
 for(const snapshot of results)assert.equal(snapshot.company.quarterly.cash.periods[0],'Q4 2025');
 assert.equal(await fundamentals.snapshot('AAPL LN'),null,'Reject a different listing');
 await fundamentals.refreshPublic();
 assert.equal(feedReads,2,'Refresh checks the public feed again');
 console.log('PASS public statement snapshots share one anonymous feed and refresh on request');
})().catch(error=>{console.error(error);process.exitCode=1;});

// The summary and wide PDF panels share one price window and exact release dates.
{
 const E=require('../site/si-earnings.js');
 const terms={...C.blank(),shares:[...shares,{symbol:'FOUR'}]};
 const plan=A.plan([terms],true,true);
 assert.deepEqual(plan.map(e=>e.kind),['si','charts','charts','equity','equity','equity','equity','terms']);
 assert.deepEqual(plan.filter(e=>e.kind==='charts').map(e=>e.shares.length),[2,2]);
 assert.deepEqual(A.plan([pages[0]],false)[1].shares,shares);
 assert.equal(C.extremaLabel(19.01),'19.0');
 assert.equal(C.extremaLabel(20.01),'20');
 const closes=[['2025-02-24',125],['2025-02-26',147],['2025-05-27',180],['2025-08-27',200]];
 const prior={date:'2025-02-25',priceDate:'2025-02-24',price:125,pe:25};
 const later={date:'2025-02-27',priceDate:'2025-02-26',price:147,pe:49};
 const rows=E.rows(E.releases['NVDA US'],closes,[prior,later]);
 assert(Math.abs(rows[3].pe-50)<1e-8);
 assert.equal(rows[3].forwardEps,5);
 assert.equal(rows[3].forward,29.4,'Only estimates published by the earnings date can be used');
 assert.equal(rows[3].forwardAsOf,prior.date);
 assert.equal(rows[4].close,undefined);
 assert.equal(rows[4].pe,null);
 assert.equal(rows[4].forward,null);
 assert.equal(rows[5].forward,null,'Stale estimates cannot fill a later quarter');
 assert.equal(E.rows(E.releases['NVDA US'],closes,[{...prior,price:1250}])[3].forward,null,
  'A split mismatch cannot supply forward EPS');
 const marks={...data,currency:'USD',metrics:{currency:'USD',fairValueOrTargetPrice:250,researchProvider:'Morningstar'},
  earnings:rows,points:[['2025-01-02',33],['2025-03-10',30],['2025-07-01',40],['2026-11-19',160]]};
 const render=chartsOnly=>C.svg({...terms,shares:[{symbol:'ONE'},{symbol:'TWO'}]},{ONE:marks,TWO:marks},1,2,{chartsOnly});
 for(const only of [false,true]){
  const svg=render(only);
  assert.equal((svg.match(/class="si-bos-level"/g)||[]).length,2);
  assert(svg.includes('BOS · fair value $250'));
  assert(svg.includes('si-year')&&svg.includes('si-price-extrema')&&svg.includes('si-quarter-earnings'));
  assert.match(svg,/>26-Feb-25<\/text>/);
  assert.match(svg,/>1\.30<\/text>/);
  assert.match(svg,/fill="#8f2334"[^>]*>147\.0<\/text>/);
  assert.match(svg,/fill="#136149"[^>]*>200\.0<\/text>/);
  assert.match(svg,/>29\.4×<\/text>/);
  assert.match(svg,/BOS implied forward EPS 5 · Report 25-Feb-25/);
  assert.equal(svg.includes('si-probability-cone'),only);
  assert.equal(svg.includes('si-company-metric'),!only);
 }
 assert.equal(C.bosLevel({...marks,currency:'EUR'}),null);
 assert.equal(E.fillDiluted({currency:'USD',periods:['Q3 2026','Q4 2026'],rows:[]},'AVGO US').rows[0][2][1],3.22);
}

{
 require('../site/si-statement-currency.js');
 require('../site/si-share-financials.js');
 const S=global.SIShareFinancials;
 assert.deepEqual(A.plan([pages[0]],false,false,true).map(entry=>[entry.kind,entry.share?.symbol]),
  [['si',undefined],['landscape','ONE'],['landscape','TWO'],['landscape','THREE']]);
 const periods=['2025-12-31','2026-03-31','2026-06-30','2026-09-30'];
 const dates=['2026-02-01','2026-04-30','2026-07-30','2026-10-30'];
 const filing=rows=>periods.map((end,i)=>({end,filed:dates[i],rows}));
 const file={quarterly:{
  income:filing([[0,'Revenue',2000,'USD'],[0,'Net income',100,'USD'],[0,'Diluted EPS',2,'per share']]),
  cash:filing([[0,'Operating cash flow',50,'USD'],[0,'Capital expenditures',-30,'USD']]),
  balance:filing([[0,'Common shares outstanding',40,'shares']])
 }};
 const market={currency:'USD',daily:dates.map(date=>[date,80]),quote:{date:dates.at(-1),close:80}};
 const result=S.build('TEST',market,file,null,null,dates.at(-1));
 assert.equal(result.quarters.at(-1).fcf,20);
 assert.equal(result.snapshot.pe,10);
 assert.equal(result.snapshot.pfcf,40);
 const split=S.build('NVDA',market,{quarterly:{income:[{end:'2024-04-28',filed:'2024-05-29',rows:[[0,'Earnings per share – Diluted',5.98,'per share']]}]}},null,null,dates.at(-1));
 assert.equal(split.quarters[0].eps,.60);
 const withoutCash=structuredClone(file);
 withoutCash.quarterly.cash[0].rows=[];
 assert.equal(S.build('TEST',market,withoutCash,null,null,dates.at(-1)).snapshot.pfcf,null);
 const points=Array.from({length:25},(_,i)=>[C.monthsAfter('2024-10-30',i),80+Math.sin(i)]);
 const data={...market,points,provider:'Yahoo Finance',shareFinancials:result};
 const terms={...C.blank(),ko:105,strike:90,ki:65,months:11,step:3};
 const svg=S.landscapeSvg({symbol:'TEST'},data,2,5,{terms,chart:{cone:false}});
 const local={...data,currency:'USD',shareFinancials:{...result,currency:'TWD',units:5,
   quarters:result.quarters.map(q=>({...q,eps:null,pe:null}))},
   earnings:result.quarters.map(q=>({date:q.date,eps:481.23,pe:429.67}))};
 const ordinary=S.landscapeSvg({symbol:'TSM'},local,2,5,{terms,chart:{cone:false}});
 assert.match(ordinary,/Diluted EPS · TWD/);
 assert(!ordinary.includes('481.23')&&!ordinary.includes('429.67'));
 assert.match(svg,/viewBox="0 0 1132 800"/);
 assert.match(svg,/Diluted EPS · USD/);
 assert.match(svg,/Price \/ FCF \(TTM\)/);
 assert.match(svg,/Final KO/);
 assert.match(svg,/data-end="2027-10-30"/);
 assert.equal((svg.match(/class="si-price-line"/g)||[]).length,1);
 assert.equal((svg.match(/class="si-probability-cone"/g)||[]).length,1);
 assert.equal((svg.match(/<polygon /g)||[]).length,2);
 assert.doesNotMatch(svg,/Quarterly free cash flow|Trailing valuation|Data unavailable/);
 const noStatements=S.landscapeSvg({symbol:'TEST'},{...data,shareFinancials:null});
 assert.match(noStatements,/si-probability-cone/);
 assert.match(noStatements,/USD 80/);
 const short=S.landscapeSvg({symbol:'TEST'},{...data,points:points.slice(-4)});
 assert.match(short,/Need 12 monthly return pairs/);
 assert.doesNotMatch(short,/si-probability-cone/);
 const cover=C.svg({...C.blank(),shares:[{symbol:'TEST'}]},
  {TEST:{metrics:{pe:34},earnings:[{date:dates.at(-1),pe:10}]}},1,2,{priceCover:true,chart:{pe:true}});
 assert.doesNotMatch(cover,/Forward P\/E|si-quarter-earnings/);
 console.log('PASS SI landscape appendices, mixed orientation, four-quarter ratios, gaps and price-only cover');
}
