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
 const base=root.document?.currentScript?.src;
 const requests=new Map();
 function read(path){
  if(!requests.has(path))requests.set(path,(globalThis.MarketData?.request||root.fetch)(base?new URL('data/'+path+'.json',base):'data/'+path+'.json',{signal:AbortSignal.timeout(9000)})
   .then(r=>r.ok?r.json():Promise.reject()).catch(()=>{requests.delete(path);return null;}));
  return requests.get(path);
 }
 async function load(id,currency){
  const [index,history]=await Promise.all([read('historical-statements/index'),read('earnings-history')]);
  const slug=index?.listings?.[id];
  if(!slug||!/^[a-z0-9.-]+$/i.test(slug))return confirmedReleases(id,currency);
  const file=await read('historical-statements/'+slug);
  const reports=history?.companies?.find(c=>c.ticker===slug.toUpperCase())?.history||[];
  return confirmedReleases(id,currency,file,reports);
 }
 async function loadReported(ticker,currency){
  const archive=await read('earnings-history');
  const reports=archive?.companies?.find(row=>row.ticker===ticker)?.history||[];
  return new Map(reports.filter(report=>report.report_date&&archive.sources?.[report.source]?.url)
   .map(report=>[report.period_end,{date:report.report_date,eps:currency==='USD'?report.eps:null,
    source:archive.sources[report.source].url,revenue:report.revenue_usd_bn,income:report.net_income_usd_bn}]));
 }
 function bosObservations(bos,id,currency){
  const listing=bos?.securities?.find(row=>row.ticker===id&&row.currency===currency);
  const pe=(bos?.metrics?.findIndex(([key])=>key==='forward_pe')??-1)+1;
  const price=(bos?.metrics?.findIndex(([key])=>key==='price')??-1)+1;
  if(!listing||!pe||!price)return [];
  return listing.observations.map(row=>{
   const [,date,priceDate]=bos.months[row[0]]||[];
   return {date,priceDate,price:row[price],pe:row[pe]};
  });
 }
 async function loadForward(id,currency){
  return bosObservations(await read('stocks-beta2-monthly-history'),id,currency);
 }
 function confirmedReleases(id,currency,file,reports=[]){
  const known=currency==='USD'?releases[id]||[]:[];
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
 const positive=value=>Number.isFinite(value)&&value>0;
 function forwardEstimates(listing,history,editions){
  const points=new Map(),record=history?.record;
  if(record?.bbTicker===listing.instrumentId&&record.currency===listing.currency&&record.compareEligible!==false&&record.currentEligible!==false){
   const isBOS=point=>point.currency===listing.currency&&point.sourceId?.startsWith('bos:');
   const key=point=>[point.sourceId,point.reportDate,point.date].join('|');
   const prices=new Map((history.metrics?.sourcePrice||[]).filter(isBOS).map(point=>[key(point),point.value]));
   for(const point of (history.metrics?.pe||[]).filter(isBOS)){
    const price=prices.get(key(point));
    if(positive(price)&&positive(point.value))points.set(point.reportDate,{date:point.reportDate,priceDate:point.date,price,pe:point.value});
   }
  }
  for(const {row,reportDate} of editions){
   if(row?.instrumentId===listing.instrumentId&&row.currency===listing.currency&&positive(row.price)&&positive(row.pe)){
    points.set(reportDate,{date:reportDate,priceDate:row.priceAsOf,price:row.price,pe:row.pe});
   }
  }
  return [...points.values()];
 }
 const dayMs=86400000,maxEstimateDays=35;
 const validDay=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
 function forwardValue(date,close,closes,estimates){
  const unavailable=reason=>({forward:null,forwardEps:null,forwardAsOf:null,forwardReason:reason});
  if(!positive(close))return unavailable('Results-day close unavailable.');
  const estimate=estimates.find(point=>point.date<=date);
  if(!estimate)return unavailable('No BOS forward estimate available as of results day.');
  const snapshotAge=(Date.parse(date)-Date.parse(estimate.priceDate))/dayMs;
  if(snapshotAge>maxEstimateDays)return unavailable('Last BOS estimate is outside the 35-day reference window.');
  // Some archive price dates were published on a market holiday.
  const priceClose=closes.get(estimate.priceDate)??Array.from({length:4},(_,i)=>{
   return closes.get(new Date(Date.parse(estimate.priceDate)-(i+1)*dayMs).toISOString().slice(0,10));
  }).find(positive);
  if(!positive(priceClose)||Math.abs(priceClose/estimate.price-1)>.01){
   return unavailable('The BOS reference price could not be matched to the close on the same share basis.');
  }
  const forwardEps=estimate.price/estimate.pe,forward=close/forwardEps;
  if(!positive(forwardEps)||!positive(forward))return unavailable('BOS forward EPS unavailable.');
  return {forward,forwardEps,forwardAsOf:estimate.date,forwardReason:''};
 }
 function rows(events,daily,forward){
  const closes=new Map(daily);
  const estimates=(forward||[]).filter(point=>validDay(point.date)&&validDay(point.priceDate)&&
   point.priceDate<=point.date&&positive(point.price)&&positive(point.pe))
   .sort((a,b)=>b.date.localeCompare(a.date));
  const ordered=[...new Map(events.map(row=>[row[0],row])).values()].sort((a,b)=>a[0].localeCompare(b[0]));
  return ordered.map(([date,eps,source],i)=>{
   const four=ordered.slice(Math.max(0,i-3),i+1);
   const consecutive=four.length===4&&four.every(([day],j)=>{
    const days=j?(Date.parse(day)-Date.parse(four[j-1][0]))/dayMs:90;
    return days>=60&&days<=125;
   });
   const trailing=consecutive?four.reduce((sum,row)=>sum+row[1],0):null;
   const close=closes.get(date);
   return {date,eps,source,close,pe:positive(close)&&trailing>0?close/trailing:null,...forwardValue(date,close,closes,estimates)};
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
 const api={load,loadReported,loadForward,bosObservations,confirmedReleases,rows,releases,fillDiluted,forwardEstimates};root.SIEarnings=api;
 if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
