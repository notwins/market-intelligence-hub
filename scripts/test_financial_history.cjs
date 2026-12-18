'use strict';
const assert=require('node:assert/strict');
const E=require('../site/cross-asset-engine.js');
const H=require('../site/financial-history.js');
const get=async name=>require('../site/data/'+name+'.json');
const close=(a,b,epsilon=1e-9)=>assert(Math.abs(a-b)<=epsilon,a+' != '+b);
const filing={url:'https://www.sec.gov/Archives/example.htm',label:'Test'};
const sample={kind:'quarter',start:'2026-01-01',end:'2026-03-31',label:'Q1 2026',currency:'USD',
  sources:[filing],income:-1e9,revenue:2e9,assets:3e9,liabilities:4e9};
(async()=>{
  const dataset=await H.load(get);
  assert.deepEqual(dataset.map(d=>d.ticker),E.roster);
  const rows=t=>dataset.find(d=>d.ticker===t).rows;
  const find=(ticker,kind,end)=>rows(ticker).find(r=>r.kind===kind&&r.end===end);
  const ok=Number.isFinite;
  let quarters=0,years=0,matched=0,checked=0;
  for(const {ticker,rows:list} of dataset){
    const slots=new Set();
    assert(list.filter(r=>r.kind==='quarter').length>=7,ticker);
    assert(list.filter(r=>r.kind==='year').length>=3,ticker);
    for(const r of list){
      const k=r.kind+r.slot;
      assert(!slots.has(k),ticker+' duplicate '+k);
      slots.add(k);
      if(r.kind==='quarter')quarters++;else years++;
      assert(E.dateOK(r.end)&&r.label&&r.sources.length&&r.sources.every(s=>s.url.startsWith('https://')&&s.label));
      assert(r.fxNote);
      if(ok(r.remainder))close(r.income+r.remainder,r.revenue);
      if(ok(r.equity))close(r.liabilities+r.equity,r.assets);
      if(ok(r.remainder)&&ok(r.equity))matched++;
      assert(ok(r.remainder)||ok(r.equity));
      if(r.kind!=='year'||!r.start||r.currency!=='USD')continue;
      const qs=list.filter(q=>q.kind==='quarter'&&q.end>=r.start&&q.end<=r.end&&ok(q.income));
      if(qs.length===4){
        // Some filing tables are rounded to USD millions.
        for(const key of ['revenue','income'])close(qs.reduce((v,q)=>v+q[key],0),r[key],.00201);
        checked++;
      }
    }
  }
  const q=find('AAPL','quarter','2026-09-26'),y=find('AAPL','year','2026-09-26');
  assert(q.revenue<y.revenue);close(q.assets,y.assets);
  assert.equal(find('NVDA','quarter','2026-10-25').label,'Q3 2027');
  assert.equal(find('NVDA','quarter','2026-10-25').slot,q.slot);
  assert.equal(H.bucket('2026-01-03','quarter'),2025*4+3);
  assert.equal(H.bucket('2026-01-03','year'),2026);
  assert.equal(H.bucket('2026-05-10','quarter','COST'),H.bucket('2026-02-15','quarter','COST')+1);
  assert.equal(find('SPCX','quarter','2025-06-30').assets,null);
  assert(find('SPCX','quarter','2025-06-30').income<0);
  assert(find('000660.KS','quarter','2026-06-30').remainder<0);
  assert.equal(find('XOM','quarter','2026-09-30').revenue,110.503);
  assert(!find('XOM','quarter','2026-09-30').note.includes('Revenue includes other income'));
  const fx=H.fxTable(await get('fred-weekly-fx'));
  const loss=H.combine('AAPL',[sample],fx)[0];
  assert.equal(loss.remainder,3);assert.equal(loss.equity,-1);
  assert.equal(H.combine('AAPL',[{...sample,kind:'year'}],fx).length,0);
  assert.equal(H.combine('AAPL',[{...sample,currency:'EUR'}],fx).length,0);
  assert.equal(H.combine('AAPL',[{...sample,sources:[{url:'https://sec.gov.example.com'}]}],fx).length,0);
  assert.equal(H.combine('AAPL',[{...sample,income:null}],fx)[0].remainder,null);
  assert.equal(H.combine('TSM',[{...sample,currency:'TWD'}],{}).length,0);
  const converted=H.combine('TSM',[{...sample,currency:'TWD'}],fx)[0];
  const pts=fx.TWD.points.filter(p=>p.date>=sample.start&&p.date<=sample.end);
  close(converted.assets,3*pts.at(-1).rate);
  close(converted.revenue,2*pts.reduce((v,p)=>v+p.rate,0)/pts.length);
  assert.equal(H.combine('TSM',[{...sample,currency:'TWD'}],{TWD:{points:pts.slice(0,-3)}}).length,0);
  const zero=H.combine('AAPL',[{...sample,income:0,liabilities:0}],fx)[0];
  assert.equal(zero.income,0);assert.equal(zero.equity,3);
  assert(checked>40);
  console.log('Financial history passed',{quarters,years,matched,checked});
})().catch(e=>{console.error(e);process.exitCode=1;});
