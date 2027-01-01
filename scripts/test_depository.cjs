/* Synthetic tests and published filing regressions. node scripts/test_depository.cjs */
const assert=require('node:assert/strict');
const D=require('../site/market-data.js');
const matrix=require('../site/equity-coverage-report.js');
const item={id:'sample-us',ticker:'SAMPLE',exchange:'US',currency:'USD',basis:'source_close_not_total_return'};
const other={...item,id:'sample-ca',currency:'CAD',exchange:'CA'};
const a='2025-01-02', b='2025-01-03', c='2025-01-06', d='2025-01-07';
assert.equal(D.listing([item,other],'SAMPLE'),null);
assert.equal(D.listing([item,other],{ticker:'SAMPLE',exchange:'US',currency:'USD'}),item);
assert.equal(D.listing([item],{id:item.id,currency:'EUR'}),null);
const doc={schema_version:1,as_of:d,anchors:{SAMPLE:[a,10]},sources:['https://www.sec.gov/'],
  series:{SAMPLE:[[a,'2024-12-31',2,1,'Estimated TTM',null,0,null,null,null],
                  [c,'2024-12-31',null,null,'Reset',null,0,null,null,null]]}};
const daily=[[a,10],[b,11],[c,12],[d,13]];
const events=D.events(doc,item,daily);
const quarter={end:'2024-12-31',lastEnd:'2024-12-31',last:2,date:a,quarterUrl:'https://www.sec.gov/'};
assert.equal(D.quarters([], [quarter,quarter]).length,1);
assert.equal(D.quarters([{end:quarter.end,eps:5}],[quarter])[0].eps,5);
assert.equal(D.quarters([], [{...quarter,lastEnd:'2024-09-30'}]).length,0);
assert.equal(D.valuation(events,d,a,10),null);
assert.equal(D.valuation(events,d,b,11).pe,5.5);
assert.equal(D.valuation(events,d,d,13).pe,null);
assert.equal(D.valuation(events,b,c,12),null);
assert.equal(D.valuation([{date:a,ttm:-1}],d,c,11).pe,null);
assert.deepEqual(D.events(doc,other,daily),[]);
assert.deepEqual(D.events(doc,item,[[a,5]]),[]);
assert.deepEqual(D.trailing(doc,{item,daily}).map(p=>p.slice(0,2)),[[b,5.5],[c,6]]);
// Rollover is individual. An older archive date must not cap a later, explicit review.
const after='2025-01-08',later='2025-01-09';
const reviewed={id:item.id,currency:item.currency,exchange:item.exchange,through:after,filed:c,end:'2024-12-31'};
const rolled={...doc,coverage:{SAMPLE:reviewed},series:{SAMPLE:[doc.series.SAMPLE[0],[c,'2024-12-31',3,1,'Updated',null,0,null,null,null]]}};
const extended=D.events(rolled,item,daily);
assert.equal(D.valuation(extended,d,c,12).ttm,2);
assert.equal(D.valuation(extended,d,after,12).pe,4);
assert.equal(D.valuation(extended,later,later,12),null);
assert.match(D.assessment(extended,d,later,12).reason,/Stale/);
const old=D.events({...rolled,series:{SAMPLE:[doc.series.SAMPLE[0]]}},item,daily);
assert.equal(D.valuation(old,d,c,12).pe,6);
assert.match(D.assessment(old,d,d,12).reason,/newer disclosure/);
assert.deepEqual(D.events(rolled,{...item,exchange:'Elsewhere'},daily),[]);
assert.deepEqual(D.events({...rolled,coverage:{}},item,daily),[]);
assert.equal(D.valuation(extended,d,b,11).review,undefined);
// Filing-derived arithmetic is distinct from a sum of four separately rounded quarters.
const filing=require('../site/data/fcn-research-eps-events.json');
// Synthetic future session, no future price or review is inserted in the archive.
const renewal=structuredClone(filing);
renewal.coverage.C.through='2027-01-04';
for(const ticker of ['C','GD']){
  const stock={...item,ticker,id:ticker.toLowerCase(),exchange:'NYSE'};
  const rows=D.events(renewal,stock,[renewal.anchors[ticker]]);
  const v=D.assessment(rows,'2026-12-31','2027-01-04',100);
  if(ticker==='C')assert.equal(v.value.pe,100/10.28);
  else assert.match(v.reason,/Stale/);
  assert.match(D.assessment(rows,'2027-02-01','2027-01-05',100).reason,/Stale/);
}
for(const [ticker,annual,ytd,comp,period,filed,next,prior] of [
  ['XOM',670,818,516,'2026-09-30','2026-11-02','2026-11-03',7.77],
  ['C',699,907,578,'2026-09-30','2026-11-05','2026-11-06',9.28],
  ['GD',1545,1283,1129,'2026-10-04','2026-10-30','2026-11-02',16.40],
  ['NEE',330,482,257,'2026-09-30','2026-10-21','2026-10-22',4.45]
]){
  const stock={...item,ticker,id:ticker.toLowerCase(),exchange:'NYSE'};
  const rows=D.events(filing,stock,[filing.anchors[ticker]]);
  const expected=(annual+ytd-comp)/100;
  assert.equal(D.valuation(rows,filing.as_of,filed,31).ttm,prior);
  const current=D.valuation(rows,filing.as_of,next,31);
  assert.deepEqual([current.end,current.date,current.ttm,current.pe],[period,filed,expected,31/expected]);
  assert.match(current.basis,/^Estimated/);
  assert.ok(current.ytdUrl.includes('sec.gov/')&&current.ytdUrl===current.priorUrl);
}
const ts={...item,id:'tsm',ticker:'TSM',exchange:'NYSE',history:{sha256:filing.coverage.TSM.history_sha256}};
const tr=D.events(filing,ts,daily);
const localTSM=require('../site/data/historical-statements/tsm.json').quarterly.income.slice(0,3)
 .map(q=>({end:q.end,filed:q.filed,eps:q.rows.find(r=>r[1]==='Diluted EPS')[2],url:q.url,
           unit:'TWD per ordinary share',currency:'TWD',id:'2330',exchange:'TWSE',shareBasis:'issuer diluted ordinary'}));
const adrRows=D.quarters(localTSM,tr,ts);
assert.deepEqual(adrRows.map(r=>r.eps),[3.14,3.49,4.31,4.60]);
assert(adrRows.every(r=>r.unit==='USD per ADR'&&r.id==='tsm'&&r.exchange==='NYSE'));
assert.deepEqual(D.quarters(localTSM,tr),adrRows);
assert.deepEqual(D.quarters(localTSM,[],ts),[]);
assert.deepEqual(D.quarters(localTSM,tr,{...ts,exchange:'TWSE'}),[]);
assert.deepEqual(D.quarters([{...adrRows[3],eps:29.43}],tr,ts),adrRows);
const ordinary=D.ordinaryQuarters(filing,ts,localTSM);
assert.deepEqual(ordinary.map(r=>r.eps),[19.50,22.08,27.25,29.43]);
assert(ordinary.every(r=>r.unit==='TWD per ordinary share'&&r.id==='2330'&&r.exchange==='TWSE'));
assert.deepEqual(ordinary.map(r=>r.confirmation?.filed),[undefined,'2026-05-15','2026-08-14','2026-11-13']);
assert.equal(ordinary.at(-1).filed,'2026-10-15');
assert.deepEqual(D.ordinaryQuarters(filing,item,localTSM),[]);
assert.equal(D.quarters(localTSM,tr,ts).findLast(r=>r.filed<'2026-11-16').eps,4.60);
assert.equal(D.valuation(tr,filing.as_of,'2026-10-15',100).ttm,null);
const usd=D.valuation(tr,filing.as_of,'2026-10-16',100);
assert.equal(usd.ttm,15.54);assert.equal(usd.unit,'USD per ADR');assert.equal(usd.components.length,4);
assert.deepEqual(D.events(filing,{...ts,history:{}},daily),[]);
const mixed=structuredClone(filing);
mixed.series.TSM[2][3]=27.25;
assert.deepEqual(D.events(mixed,ts,daily),[]);
mixed.series.TSM.splice(2,1);
assert.deepEqual(D.events(mixed,ts,daily),[]);
require('../site/equity-fundamentals.js');
const endPoint=global.EquityFundamentals.trailingEndpoint;
const sampleSeries={ratioLabels:['Trailing P/E'],pe:[['2024-12-30',15]],filingPE:[[d,5,{filed:a,ttm:2}]]};
assert.deepEqual(endPoint(sampleSeries,[[d,10]]),[d,5]);
assert.equal(endPoint({...sampleSeries,pe:[[b,20]]},[[d,10]]),null);
assert.equal(endPoint({...sampleSeries,ratioLabels:['Forward P/E']},[[d,10]]),null);
assert.equal(endPoint(sampleSeries,[[d,12]]),null);
const sample=(n,days=30)=>({schema_version:1,series:[{ticker:item.ticker,currency:'USD',source:'AlphaQuery mean options IV',
  source_url:'https://www.alphaquery.com/stock/SAMPLE/volatility-option-statistics/'+days+'-day/iv-mean',days,rows:[days===60?[a,n]:[a,n,null,null]]}]});
const selected=D.options('SAMPLE','USD',[...D.ivOrder(sample(11.113),sample(11.11),null),sample(12,60)]);
assert.deepEqual(selected.byDate.get(a),{30:11.113,60:12});
assert.equal(D.options('SAMPLE','EUR',[sample(20)]).byDate.size,0);
const rates={contractVersion:'fred-daily/1.0.0',verified_provider_refresh:true,series:[{id:'AAA/BBB',family:'fx',points:[[a,1.01234],[b,null]]}]};
assert.equal(D.rate(rates,'AAA/BBB',a).value,1.01234);
assert.equal(D.rate(rates,'BBB/AAA',a).value,null);
assert.ok(D.rate(rates,'AAA/BBB',b).reason);
const bonds={schema_version:1,instruments:[{isin:'TEST',currency:'USD',id:'one'}],history:{one:[{date:a,ask:98,bid:null}]}};
assert.equal(D.bond(bonds,'TEST','USD',a,'ask').value,98);
assert.equal(D.bond(bonds,'TEST','USD',a,'bid').value,null);
assert.equal(D.bond(bonds,'TEST','SGD',a,'ask').value,null);
const testId='US912810TC27';
const endDay={schema_version:1,observations:[{date:a,prices:[[testId,65.59375]]}]};
assert.equal(D.treasuryPrice(endDay,testId,'USD',a).value,65.59375);
assert.equal(D.treasuryPrice(endDay,testId,'SGD',a).value,null);
assert.equal(D.treasuryPrice(endDay,testId,'USD',b).value,null);
assert.equal(D.bond(bonds,testId,'USD',a,'bid').value,null);
endDay.observations.push(endDay.observations[0]);
assert.equal(D.treasuryPrice(endDay,testId,'USD',a).value,null);
const m=matrix.prepare([{ticker:'NVDA',history:{rows:daily.map(([date,close])=>({date,close}))},trailing:[[b,8]],filingPE:[[b,5.5],[c,6]]}],{asOf:d});
const pe=m.reports[0].metrics.find(x=>x.key==='pe');
assert.deepEqual(pe.cells.slice(0,4),[{value:null},{value:8},{value:6,derived:true},{value:null}]);
(async()=>{
  const original=global.fetch;let requests=0;
  global.fetch=async()=>{requests++;return new Response('{"schema":1}');};
  try {
    const [one,two]=await Promise.all([D.read('catalogue'),D.read('catalogue')]);
    assert.deepEqual(one,two);assert.notEqual(one,two);assert.equal(requests,1);
    await D.read('catalogue');assert.equal(requests,2);
    assert.throws(()=>D.url('../private'));
    console.log('PASS exact listings, dates, split anchor, EPS resets, IV precedence, FX direction, bond sides, matrix priority and read sharing');
  } finally {global.fetch=original;}
})().catch(e=>{console.error(e);process.exitCode=1;});

// Minimal synthetic USD fixture, with no provider values.
{
  const {selectedFiling}=require('../site/shares-quarterly-core.js');
  const source='https://www.sec.gov/Archives/edgar/data/123/000000012326000001/test.htm';
  const table={form:'10-Q',label:'Q1 2026',url:source,end:'2026-03-31',filed:'2026-05-08'};
  const quarter={cash:[table],balance:[table]};
  const fact={kind:'10-Q',period:table.label,source,end:table.end,filed:table.filed,
    span:'quarter',currency:'USD',values:{revenue:0,dilutedEps:1.25,netIncome:99,pretaxIncome:7},
    refs:{revenue_quarter:source+'#f-11',diluted_eps_quarter:source+'#f-12',net_income_prior_quarter:source+'#f-13',
      pretax_income_quarter:'https://example.invalid/#f-14'}};
  const select=(facts=[fact],tables=quarter,day='2026-05-11')=>selectedFiling({
    asOf:'2026-05-10',listings:{'TEST US':{issuer:'TEST-US',currency:'USD',observations:facts}}},
    'TEST US',tables,'income',day);
  assert.deepEqual(select().items.map(r=>[r.value,r.unit]),[[0,'USD million'],[1.25,'USD/share']]);
  for(const edit of [{currency:'EUR'},{span:'year'},{kind:'10-K'},{period:'Q4 2025'},
      {end:'2026-03-30'},{filed:'2026-05-09'},{source:source+'x'},{kind:'Morningstar'}]){
    assert.equal(select([{...fact,...edit}]),null);
  }
  assert.equal(select([fact],quarter,'2026-05-07'),null);
  assert.equal(select([fact,fact]),null);
  assert.equal(select([fact],{...quarter,income:[table]}),null);
  assert.equal(select([fact],{...quarter,cash:[]}),null);
  assert.equal(select([{...fact,reconciledFields:['revenue']}]).items.length,1);
}
