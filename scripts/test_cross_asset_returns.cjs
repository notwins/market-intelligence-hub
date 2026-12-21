'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const E=require('../site/cross-asset-engine.js');
const site=path.join(__dirname,'../site');
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-12,a+' != '+b);
const logos=require('../site/assets/company-logos/company-logos.json').companies;
assert.equal(E.roster.length,30);
assert.equal(new Set(E.roster).size,30);
assert.deepEqual(E.roster,logos.slice(0,30).map(r=>r.ticker));
E.roster.forEach(t=>assert.ok(fs.existsSync(path.join(site,'assets/company-logos/'+t+'.webp'))));
const page=fs.readFileSync(path.join(site,'cross-asset-returns.html'),'utf8');
assert.match(page,/2026-12-05_1901.html#section-5/);
assert.match(page,/data-price-render-only/);
assert.doesNotMatch(page,/<(?:img|script|link) [^>]*(?:href|src)="https?:/i);
assert.deepEqual(E.indices,['^GSPC','^NDX','^STI','^SP500TR','^XNDX']);
const dates=['2026-09-30','2026-10-30','2026-11-30','2026-12-17'];
assert.deepEqual(E.boundaries('2026-12-17',false,4),dates);
assert.deepEqual(E.boundaries('2026-12-11',true,3),['2026-10-30','2026-11-27','2026-12-11']);
assert.equal(E.completed(new Date('2026-12-18T15:00Z')),'2026-12-17');
assert.equal(E.completed(new Date('2026-12-18T21:59Z')),'2026-12-17');
assert.equal(E.completed(new Date('2026-12-18T22:00Z')),'2026-12-18');
assert.equal(E.completed(new Date('2026-12-27T22:00Z')),'2026-12-24');
assert.equal(E.completed(new Date('2026-07-03T22:00Z')),'2026-07-02');
assert.equal(E.session('2026-04-03'),false);
assert.equal(E.session('2025-01-09'),false);
const make=(ticker,prices,status='provider_checked',currency='USD',basis='source_close_not_total_return',ds=dates)=>({
  item:{ticker,currency,basis},daily:prices.map((v,i)=>[ds[i],v]),quote:{date:ds[prices.length-1],close:prices.at(-1),status}
});
const read=(prices,status)=>E.listing('NVDA',make('NVDA',prices,status),{},dates.at(-1));
const v=read([100,110,99,108.9]);
close(E.change(v,dates,'price'),.089);
close(E.change(v,dates.slice(-2),'price'),.1);
close(E.change(v,dates.slice(1,3),'price'),-.1);
close(E.change(v,dates.slice(0,3),'price'),-.01);
assert.equal(E.change(v,dates,'total'),null);
assert.equal(E.change(v,[dates[0],dates[2]],'price'),null);
assert.equal(E.change({...v,values:new Map([[dates[0],100],[dates.at(-1),108.9]])},dates,'price'),null);
assert.equal(E.change(read([100,50,51,52]),dates,'price'),null,'unadjusted split quarantined');
close(E.change(read([50,50,51,52]),dates,'price'),.04); // history already on one share basis
const dist=make('NVDA',[100,98,98,98]);dist.dividends=[[dates[1],2]];
close(E.change(E.listing('NVDA',dist,{},dates.at(-1)),dates,'price'),-.02);
const index=make('^SP500TR',[100,100,100,100],'manual_source','USD','published_total_return_index');
index.dividends=dist.dividends;
const tr=E.listing('^SP500TR',index,{},dates.at(-1));
assert.equal(E.change(tr,dates,'total'),0,'no second dividend');
assert.equal(E.rank([tr,v],dates,dates,'total').filter(x=>x.ret!==null).length,1);
assert.equal(E.change(read([100,110,99]),dates,'price'),null,'no stale fill');
assert.equal(E.change(read([100,110,99,105],'basis_review'),dates,'price'),null);
assert.equal(E.change(read([100,110,99,105],'provider_lag'),dates,'price')!==null,true);
assert.equal(E.listing('AAPL',make('GOOG',[100,101]),{},dates.at(-1)).values.size,0);
assert.equal(E.listing('AAPL',make('AAPL',[100,101],'ok','SGD'),{},dates.at(-1)).values.size,0);
assert.equal(E.listing('AAPL',make('AAPL',[100,101,105,108]),{},dates[2]).latest,dates[2]);
const fx=E.rates({series:[{id:'USD/CNY',frequency:'daily',unit:'CNY per USD',provider_series:'DEXCHUS',points:[[dates[0],7],[dates[1],7.5],[dates[2],null]]}]},
  {columns:[{id:'USD/KRW',unit:'KRW per USD',provider_series:'DEXKOUS'}],observations:[{date:dates[0],week_ending:'2026-10-02',values:[1400]}]});
const cn=E.listing('601939.SS',make('601939.SS',[70,75,70,71],'ok','CNY'),fx,dates.at(-1));
close(E.change(cn,dates.slice(0,2),'price'),0);
assert.equal(cn.values.size,2);
assert.equal(E.usd([[dates[0],14000]],'KRW',fx).get(dates[0]),10);
assert.equal(E.usd([['2026-10-02',14000]],'KRW',fx).size,0);
assert.equal(E.usd([[dates[0],375]],'SAR',fx).size,0);
const seq=E.boundaries('2026-12-17',false,8);
const alternating=[100,110,99,108.9,98.01,107.811,97.0299,120];
const risk={values:new Map(seq.map((d,i)=>[d,alternating[i]])),basis:'price'};
const vol=E.volatility(risk,seq,'price',false);
assert.equal(vol.n,6);close(vol.value,Math.sqrt(12*.06/5));
assert.equal(E.volatility(risk,seq.slice(1),'price',false).value,null);
risk.values.delete(seq[4]);assert.equal(E.volatility(risk,seq,'price',false).n,1);
const [loss,negative]=E.decompose({revenue:80,income:-25,assets:100,liabilities:125,equity:-25});
assert.deepEqual(loss,{total:80,a:-25,b:105,lo:-25,hi:105});
assert.deepEqual(negative,{total:100,a:125,b:-25,lo:-25,hi:125});
assert.deepEqual(E.decompose({revenue:100,income:130})[0],{total:100,a:130,b:-30,lo:-30,hi:130});
assert.deepEqual(E.decompose({revenue:100,income:null,assets:null,liabilities:10,equity:12}),[null,null]);
assert.deepEqual(E.groups.map(g=>g.members.length),[5,3,10,10,10]);
assert.deepEqual(E.groups.slice(2).flatMap(g=>g.members),E.roster);
assert.equal(new Set(E.groups.flatMap(g=>g.members)).size,38);
assert.equal(E.key({ticker:'^XNDX'}),'^NDX');
assert.equal(E.key({ticker:'^SP500TR'}),'^GSPC');
let picks=['NVDA'];
for(const g of E.groups)picks=E.toggleGroup(picks,g.members);
assert.equal(picks.length,38);
for(const g of E.groups)picks=E.toggleGroup(picks,g.members);
assert.deepEqual(picks,[]);
const data=require('../site/data/cross-asset-adjustments.json');
const allowed=E.roster.filter(t=>!E.holds[t]);
assert.deepEqual(Object.keys(data.series).sort(),[...allowed].sort());
for(const t of allowed){
  const item=data.series[t],values=new Map(item.factors.map(([d])=>[d,100]));
  const raw={kind:'equity',basis:'price',ticker:t,exchange:item.exchange,currency:item.currency,values,latest:data.end};
  const q=E.adjusted(raw,data,data.end);
  assert.equal(q.values.size,item.factors.length,t);
  assert.equal(E.adjusted({...raw,currency:'invalid'},data,data.end).values.size,0);
}
const px={kind:'equity',basis:'price',ticker:'AAPL',exchange:'NasdaqGS',currency:'USD',values:new Map([[dates[0],100],[dates[1],98],[dates[2],99]]),latest:dates[2]};
const factors={...data,series:{AAPL:{...data.series.AAPL,factors:[[dates[0],.98],[dates[1],1]]}}};
const reinvested=E.adjusted(px,factors,dates[2]);
const tsm={...px,ticker:'TSM',exchange:'NYSE'};
const stale={...data,series:{TSM:{...factors.series.AAPL,exchange:'NYSE',url:factors.series.AAPL.url.replace('/AAPL?','/TSM?')}}};
for(const snapshot of [data,stale]){
  const rejected=E.adjusted(tsm,snapshot,dates[2]);
  assert.equal(rejected.values.size,0);
  assert.match(E.issue(rejected,dates.slice(0,2),'total'),/ADR dividend basis/);
  assert.equal(E.rank([rejected],dates,dates,'total')[0].ret,null);
  assert.equal(E.volatility(rejected,dates,'total').value,null);
  close(E.change(tsm,dates.slice(0,2),'price'),-.02);
}
close(E.change(reinvested,dates.slice(0,2),'total'),0);
assert.equal(E.change(reinvested,dates.slice(1,3),'total'),null);
assert.equal(E.change(reinvested,dates.slice(0,2),'price'),null);
console.log('PASS groups, adjusted listings, closes, FX, splits, distributions, missing dates, compounding, volatility, signed components');

const peers=require('../site/nvda-peer-returns-data.js');
assert.equal(peers.rangeStart('2026-12-18',24),'2024-12-19');
assert.equal(peers.rangeStart('2028-02-29',12),'2027-03-01');
assert.equal(peers.bucket('2026-04-05','weekly',true),'2026-04-03');
assert.equal(peers.bucket('2026-04-05','weekly',false),'2026-04-10');
assert.equal(peers.separator('2026-06-01','monthly'),'2026-01');
assert.equal(peers.separator('2026-07-01','monthly'),'2026-07');
const weeks={
  base:{weekly:[['2026-03-29',10],['2026-04-05',12],['2026-04-12',90]]},
  daily:[['2026-04-09',15],['2026-04-10',18],['2026-04-24',21]]
};
const w=peers.tableSeries(weeks,'weekly','2026-04-24');
assert.equal(w.observations.get('2026-04-03').archive,true);
assert.equal(w.observations.get('2026-04-10').value,18);
assert.equal(w.observations.get('2026-04-10').day,'2026-04-10');
close(w.returns.get('2026-04-10').value,.5);
assert.equal(w.returns.has('2026-04-24'),false,'a missing week stays blank');
assert.equal(peers.columns('monthly','2022-01-01','2026-12-18',[]).length,60);
assert.equal(peers.compare(weeks,'2026-04-02','2026-04-24').points.length,3);
assert.match(peers.compare(weeks,'2026-03-12','2026-04-24').reason,/starting week/);
assert.equal(peers.compare({...weeks,breaks:['2026-04-24']},'2026-04-02','2026-04-24').points.length,2);
const marketRows=peers.benchmarkAssets([{symbol:'ASML.AS',currency:'EUR'}]);
assert.equal(marketRows.length,38);
assert.equal(marketRows.filter(row=>row.kind==='bond').length,5);
assert(marketRows.some(row=>row.symbol==='ASML'));
assert(!marketRows.some(row=>row.symbol==='ASML.AS'));
const peerFactors=require('../site/data/nvda-peer-adjustments.json');
for(const ticker of ['NVDA','GOOG','GOOGL','ASML','ASML.AS','6082.HK','005930.KS']) {
  const points=peerFactors.series[ticker].factors;
  assert(points.length>100,ticker);
  assert(points.every(([d,n])=>E.dateOK(d)&&E.good(n)),ticker);
}
assert.equal(peerFactors.series.TSM,undefined,'keep the depositary dividend hold');
console.log('PASS peer chart windows, calendar dividers, historical fallback, period gaps and adjustment evidence');
