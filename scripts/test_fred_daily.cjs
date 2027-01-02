'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>JSON.parse(fs.readFileSync(path.join(__dirname,'../site/data',f),'utf8'));
const F=require('../site/fred-feed.js'),M=require('../site/market-snapshot.js');
const daily=F.validate(read('fred-daily.json')),latest=read('fred-latest.json');
assert.equal(daily.series.length,63);
for(const frequency of ['weekly','daily','monthly']){
 for(const series of daily.series){
  const link=new URL(F.seriesHref(series.id,frequency),'https://example.com/market/');
  assert.equal(link.pathname,'/market/fred-feed.html');
  assert.equal(link.searchParams.get('series'),series.id);
  assert.equal(link.searchParams.get('frequency')||'weekly',frequency);
 }
}
for(const s of daily.series){
 const last=s.points.at(-1),v=latest.series.find(r=>r.id===s.id);
 assert.equal(v.date,last[0]);assert.equal(v.value,last[1]);assert.equal(v.unit,s.unit);
 assert.match(s.source_url||s.source_urls[0],/^https:\/\/fred\.stlouisfed\.org\/series\/[A-Z0-9]+$/);
 if(!s.derived)continue;
 const [a,b]=s.provider_series.map(code=>daily.series.find(r=>r.provider_series===code)),ap=new Map(a.points),bp=new Map(b.points);
 for(const [d,v]of s.points)assert.equal(v,s.formula.includes(' multiplied by ')?ap.get(d)*bp.get(d):ap.get(d)/bp.get(d));
 for(const d of s.missing_periods)assert.ok(!ap.has(d)||!bp.has(d));
}
const data={fed:read('history-fed.json'),uploaded:read('history-v3.json'),fredDaily:daily,ust:{tenors:[{label:'10Y'}]},ustRows:[{date:'2020-01-02',values:[1]}]},rows=M.buildRows(data);
const monthlyRows=M.buildRows({...data,fredDaily:null});
for(const id of ['SGD/JPY','AUD/SGD','SGD/MYR']){
 assert.equal(monthlyRows.filter(r=>r.id===id).length,1);
 assert.equal(monthlyRows.find(r=>r.id===id).frequency,'monthly');
}
assert.match(monthlyRows.find(r=>r.id==='AUD/SGD').basis,/Product of monthly averages/);
for(const id of ['USD/SGD','CHF/SGD','USD/CHF','USD/JPY','SGD/JPY','AUD/SGD','SGD/MYR']){
 const r=rows.find(r=>r.id===id);assert.equal(rows.filter(r=>r.id===id).length,1);assert.equal(r.frequency,'daily');
 // A saved FRED gap is part of the calendar. It must never become a zero
 // or a comparison with an earlier quote, even on a monthly anniversary.
 const provider=daily.series.find(s=>s.id===id);
 const prices=new Map(provider.points),missing=new Set(provider.missing_periods);
 const calendar=[...new Set([...prices.keys(),...missing])].sort();
 const [end,value]=provider.points.at(-1);
 assert.equal(r.date,end);
 assert.equal(r.value,value);
 const week=new Date(Date.parse(end)-7*86400000).toISOString().slice(0,10);
 const targets={days:calendar[calendar.indexOf(end)-1],weeks:week,months:M.shiftMonths(end,1),years:M.shiftMonths(end,12)};
 for(const [group,target] of Object.entries(targets)){
  const date=calendar.findLast(d=>d<=target),result=M.comparison(r,group,1),label=id+' '+group+' '+date;
  assert.ok(date,label);
  if(missing.has(date)){
   assert.ok(!prices.has(date),label);
   assert.deepEqual(result,{reason:'Dated baseline unavailable in saved history'},label);
  }else{
   const base=prices.get(date);
   assert.ok(Number.isFinite(base)&&base>0,label);
   assert.equal(result.baseDate,date,label);
   assert.equal(result.baseValue,base,label);
   assert.equal(result.absolute,value-base,label);
   assert.equal(result.percent,(value/base-1)*100,label);
  }
 }
}
// Exercise both outcomes even when the latest feed has no gaps.
const monthCheck={kind:'fx',frequency:'daily',date:'2026-12-11',value:1.3,
 calendar:['2026-11-10','2026-11-11','2026-12-11'],points:[['2026-11-10',1.2],['2026-12-11',1.3]]};
assert.deepEqual(M.comparison(monthCheck,'months',1),{reason:'Dated baseline unavailable in saved history'});
const filled=M.comparison({...monthCheck,points:[...monthCheck.points,['2026-11-11',1.25]]},'months',1);
assert.equal(filled.baseDate,'2026-11-11');
assert.equal(filled.absolute,1.3-1.25);
assert.equal(rows.find(r=>r.id==='UST 10Y').source,'https://fred.stlouisfed.org/series/DGS10');
const sample={id:'CHF/SGD',family:'fx',points:[['2026-01-01',1.2],['2026-01-03',1.4]],missing_periods:['2026-01-02']};
assert.equal((F.chart(sample,'2026-01-01','2026-01-03').match(/<polyline/g)||[]).length,2,'area chart must break across provider missing dates');
assert.match(F.rangeSummary(sample,sample.points),/CHF\/SGD rose 16.67%, from 1.2000 to 1.4000.*one CHF buys more SGD/);
const nominal={id:'UST 10Y',family:'ust'};
for(const s of daily.series){
 const values=s.points.map(p=>p[1]);
 for(const part of [values,values.slice(-90),values.slice(-1)]){
  const lo=Math.min(...part),hi=Math.max(...part);
  const scale=F.chartScale(s,lo,hi);
  assert.ok(scale.min<=lo&&scale.max>=hi&&scale.step>0,s.id);
  if(lo>0&&s.family==='fx')assert.ok(scale.min>=0,s.id);
  assert.ok(scale.ticks.length>=2&&scale.ticks.every(Number.isFinite));
 }
}
assert.equal(F.chartScale(nominal,.55,15.68).min,0);
assert.match(F.rangeSummary(nominal,[['start',6.84],['end',4.99]]),/fell 185 basis points/);
assert.match(F.rangeSummary(nominal,[['start',0],['end',0.01]]),/rose 1 basis point,/);
assert.match(F.rangeSummary(nominal,[['start',4],['end',4]]),/started and ended at 4.00%/);
assert.equal(F.rangeSummary(nominal,[['start',4]]),'');
assert.match(F.rangeSummary({...sample,id:'VES/SGD'},sample.points),/denominations changed/);
const csv=F.csv(sample,'2026-01-02','2026-01-03','2026-01-04T00:00:00Z');assert.ok(csv.includes('2026-01-03'));assert.ok(!csv.includes('2026-01-01'));
// Verify the full weekly files independently, even if both arrived on one day.
const W=require('../site/fred-weekly.js');
for(const [family,id] of [['fx','USD/SGD'],['yields','UST 10Y']]){
 const source=read('fred-weekly-'+family+'.json');
 const series=W.series(source,family).find(s=>s.id===id);
 const start=series.points[0][0],end=series.latest_observation;
 const rows=F.csv(series,start,end,'2099-01-01T00:00:00Z').trimEnd().split('\r\n').slice(1);
 assert.equal(rows.length,series.points.length);
 assert(rows.every(r=>r.endsWith(',"'+source.retrieved_at+'"')));
 const missing=F.csv({...series,retrieved_at:null},end,end,'2099-01-01T00:00:00Z');
 assert(missing.trimEnd().endsWith(',""'));
}
assert(csv.trimEnd().endsWith(',"2026-01-04T00:00:00Z"'));
assert.throws(()=>F.validate({...daily,series:[daily.series[0],daily.series[0]]}));
assert.throws(()=>F.validate({...daily,series:[{...daily.series[0],points:[['2026-01-01',0]]}]}));
console.log('Verified daily FRED contract, every same-date cross, latest readback, daily/weekly/yearly market baselines, area gaps and CSV export.');
