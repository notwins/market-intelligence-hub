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
  const fx=H.fxTable(await get('fred-weekly-fx'));
  // Reconcile the local statements before conversion. A whole-year FX
  // average usually differs from the four quarterly FX averages.
  const original=(r,k)=>{
    if(r.currency==='USD')return r[k];
    if(r.currency==='SAR')return r[k]*3.75;
    const points=fx[r.currency].points.filter(p=>p.date>=r.start&&p.date<=r.end);
    return r[k]*points.length/points.reduce((sum,p)=>sum+p.rate,0);
  };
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
      assert(E.dateOK(r.start)&&E.dateOK(r.end)&&r.label&&r.sources.length&&r.sources.every(s=>s.url.startsWith('https://')&&s.label));
      assert(r.fxNote);
      if(ok(r.remainder))close(r.income+r.remainder,r.revenue);
      if(ok(r.assets)&&ok(r.liabilities))close(r.liabilities+r.equity,r.assets);
      if([r.remainder,r.liabilities,r.assets,r.equity].every(ok))matched++;
      assert(ok(r.remainder)||ok(r.equity));
      if(r.kind!=='year'||!ok(r.income))continue;
      const qs=list.filter(q=>q.kind==='quarter'&&q.end>=r.start&&q.end<=r.end&&ok(q.income));
      if(qs.length===4){
        for(const key of ['revenue','income']){
          const total=original(r,key);
          close(qs.reduce((v,q)=>v+original(q,key),0),total,Math.max(.00201,Math.abs(total)*.00001));
        }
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
  const covered=r=>r&&[r.remainder,r.assets,r.liabilities,r.equity].every(ok);
  for(const [kind,first,count,minimum] of [['quarter',8067,40,1122],['year',2016,10,286]]){
    let total=0;
    for(const t of E.roster){
      const window=rows(t).filter(r=>r.kind===kind&&r.slot>=first&&r.slot<first+count);
      const full=window.filter(covered).length;
      total+=full;
      if(!['SPCX','688825.SS'].includes(t)&&(kind==='year'||t!=='2222.SR'))assert.equal(full,count,t+' '+kind);
    }
    assert(total>=minimum,kind+' coverage '+total);
  }
  assert.equal(find('JNJ','year','2017-01-01').slot,2016);
  assert.equal(find('COST','quarter','2023-09-03').start,'2023-05-08');
  assert(covered(find('000660.KS','quarter','2016-12-31')));
  assert(covered(find('AVGO','quarter','2016-10-30')));
  assert(covered(find('TSM','quarter','2019-03-31')));
  close(original(find('TSM','year','2020-12-31'),'income'),518.158082);
  for(const d of ['2025-06-30','2025-09-30']){
    const r=find('688825.SS','quarter',d);
    assert(covered(r)&&r.sources.some(s=>s.url.startsWith('https://static.sse.com.cn/')));
    assert(!r.note.includes('unavailable'));
  }
  assert.equal(find('688825.SS','quarter','2025-03-31').assets,null);
  assert.equal(find('SPCX','year','2023-12-31').equity,11.943);
  assert.equal(find('SPCX','quarter','2025-06-30').equity,30.303);
  assert.equal(find('SPCX','quarter','2024-12-31').income,null);
  assert.equal(find('SPCX','quarter','2024-12-31').assets,57.062);
  assert.equal(find('2222.SR','quarter','2018-03-31').liabilities,null);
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
  assert(checked>=258);
  console.log('Financial history passed',{quarters,years,matched,checked});
})().catch(e=>{console.error(e);process.exitCode=1;});
