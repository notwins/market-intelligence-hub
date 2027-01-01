/* Synthetic fixtures only. node scripts/test_depository.cjs */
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
