/* Public earnings dates for the SI chart. SEC submissions, Item 2.02 (8-K),
 * us-gaap:EarningsPerShareDiluted in Company Facts and Q4 Exhibit 99.1.
 * Old comparative quarters use the post-split per-share basis. Each tuple
 * contains release date, quarterly GAAP diluted EPS and EDGAR accession.
 * https://data.sec.gov/submissions/CIK0001045810.json
 * https://data.sec.gov/submissions/CIK0001730168.json */
(function(root){
 'use strict';
 const releases={
  'NVDA US':[
   ['2024-05-22',.60,'0001045810-24-000113'],['2024-08-28',.67,'0001045810-24-000262'],
   ['2024-11-20',.78,'0001045810-24-000315'],['2025-02-26',.89,'0001045810-25-000021'],
   ['2025-05-28',.76,'0001045810-25-000115'],['2025-08-27',1.08,'0001045810-25-000207'],
   ['2025-11-19',1.30,'0001045810-25-000228'],['2026-02-25',1.76,'0001045810-26-000019'],
   ['2026-05-20',2.39,'0001045810-26-000051'],['2026-08-26',2.46,'0001045810-26-000073'],
   ['2026-11-17',2.70,'0001045810-26-000088']
  ],
  'AVGO US':[
   ['2024-06-12',.44,'0001730168-24-000077'],['2024-09-05',-.40,'0001730168-24-000095'],
   ['2024-12-12',.90,'0001730168-24-000125'],['2025-03-06',1.14,'0001730168-25-000009'],
   ['2025-06-05',1.03,'0001730168-25-000061'],['2025-09-04',.85,'0001730168-25-000094'],
   ['2025-12-11',1.74,'0001730168-25-000116'],['2026-03-04',1.50,'0001730168-26-000011'],
   ['2026-06-03',1.91,'0001730168-26-000051'],['2026-09-02',2.68,'0001730168-26-000076'],
   ['2026-12-09',3.22,'0001730168-26-000089']
  ]
 };
 const requests=new Map();
 function read(path){
  if(!requests.has(path))requests.set(path,root.fetch('data/'+path+'.json',{signal:AbortSignal.timeout(9000)})
   .then(r=>r.ok?r.json():Promise.reject()).catch(()=>{requests.delete(path);return null;}));
  return requests.get(path);
 }
 async function load(id,currency){
  const known=currency==='USD'?releases[id]||[]:[];
  const [index,history]=await Promise.all([read('historical-statements/index'),read('earnings-history')]);
  const slug=index?.listings?.[id];
  if(!slug||!/^[a-z0-9.-]+$/i.test(slug))return known;
  const file=await read('historical-statements/'+slug);
  const reports=history?.companies?.find(c=>c.ticker===slug.toUpperCase())?.history||[];
  const result=[...known];
  for(const item of file?.quarterly?.income||[]){
   // Submission dates can be days after the announcement. Require a release.
   const date=reports.find(r=>r.period_end===item.end)?.report_date||
     (/earnings release/i.test(item.form)?item.filed:null);
   if(!date||date<=(known.at(-1)?.[0]||'')||!item.rows.some(r=>r[3]===currency))continue;
   const eps=item.rows.find(r=>/^(earnings per share.*diluted|diluted eps)$/i.test(r[1]))?.[2];
   if(Number.isFinite(eps))result.push([date,eps,item.url]);
  }
  return result;
 }
 function rows(events,daily,forward){
  const closes=new Map(daily),estimates=new Map((forward||[]).map(o=>[o.date,o.value]));
  const ordered=[...new Map(events.map(row=>[row[0],row])).values()].sort((a,b)=>a[0].localeCompare(b[0]));
  return ordered.map(([date,eps,source],i)=>{
   const four=ordered.slice(Math.max(0,i-3),i+1);
   const consecutive=four.length===4&&four.every(([day],j)=>{
    const days=j?(Date.parse(day)-Date.parse(four[j-1][0]))/86400000:90;
    return days>=60&&days<=125;
   });
   const trailing=consecutive?four.reduce((sum,row)=>sum+row[1],0):null;
   const close=closes.get(date);
   return {date,eps,source,close,pe:close>0&&trailing>0?close/trailing:null,forward:estimates.get(date)};
  });
 }
 // Match only known US fiscal labels to the public quarterly statement columns.
 function fillDiluted(report,id){
  const start={'NVDA US':2025*4,'AVGO US':2024*4+1}[id];
  if(!start||report?.currency!=='USD')return report;
  const actual=report.rows.find(r=>/^(diluted EPS|diluted earnings per share|earnings per share.*diluted.*)$/i.test(r[1]));
  const values=report.periods.map((label,i)=>{
   const match=/^Q([1-4]) (\d{4})$/.exec(label);
   const row=match&&releases[id][4*Number(match[2])+Number(match[1])-1-start];
   return actual?.[2][i]??row?.[1]??null;
  });
  return {...report,rows:[[0,'Diluted EPS',values],...report.rows.filter(row=>row!==actual)]};
 }
 const api={load,rows,releases,fillDiluted};root.SIEarnings=api;
 if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
