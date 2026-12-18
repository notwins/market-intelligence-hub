/* Offline projection of public SEC Companyfacts (USD, GAAP). Supply a directory
   containing TICKER-facts.json. The original EDGAR accession stays with each row.
   The public bulk archive was read from the SEC Companyfacts Parquet mirror at
   https://huggingface.co/datasets/syncster-data/economic-data/tree/10990903244941e14a354db9882057f32968a2a7/sec
   No access keys or live data required at page load. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=process.argv[2];
const ids={TSLA:1318605,'BRK-B':1067983,LLY:59478,WMT:104169,JPM:19617,V:1403161,XOM:34088,
 JNJ:200406,MA:1141391,ABBV:1551152,COST:909832,CVX:93410,AAPL:320193,MSFT:789019,MU:723125,
 NVDA:1045810,GOOG:1652044,AMD:2488,META:1326801,AMZN:1018724};
const current=require('../site/data/cross-asset-sec-periods.json');
const rev='RevenueFromContractWithCustomerExcludingAssessedTax';
const eq='StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest';
const redeem='RedeemableNoncontrollingInterestEquityCarryingAmount';
const day=86400000,days=(a,b)=>(Date.parse(a)-Date.parse(b))/day;
const next=d=>new Date(Date.parse(d)+day).toISOString().slice(0,10);
const valid=Number.isFinite;
// Additional issuer-specific Sales and other operating revenue tags in
// the SEC Financial Statement Data Sets, USD millions, tied to each 10-Q/K.
// The US-GAAP "Revenues" tag changes meaning over this series.
const xom={
 '2016-09-30':{nine:160232},'2016-12-31':{year:218608},
 '2017-12-31':{year:237162},
 '2018-03-31':{quarter:65436},'2018-06-30':{quarter:71456},
 '2018-09-30':{quarter:74187,nine:211079},'2018-12-31':{year:279332},
 '2019-03-31':{quarter:61646},'2019-06-30':{quarter:67491},
 '2022-12-31':{year:398675},'2023-09-30':{quarter:88570,nine:253009},
 '2023-12-31':{year:334697},'2024-03-31':{quarter:80411},
 '2024-06-30':{quarter:89986},'2024-09-30':{quarter:87792,nine:258189},
};
function filings(t,cik) {
 const source=JSON.parse(fs.readFileSync(path.join(dir,(t==='XOM'?'XOMold':t)+'-facts.json'),'utf8'));
 assert.equal(Number(source.cik),cik);
 const all=source.facts['us-gaap'],docs=new Map();
 const sales=({MA:['Revenues','SalesRevenueNet'],CVX:[rev,'OilAndGasRevenue'],JPM:['RevenuesNetOfInterestExpense'],
  XOM:[rev],JNJ:[rev,'SalesRevenueGoodsNet'],AMD:['SalesRevenueNet','SalesRevenueGoodsNet'],MSFT:['SalesRevenueNet',rev]})[t]||['Revenues','SalesRevenueNet',rev];
 const earnings=['ProfitLoss','NetIncomeLoss'];
 const balance=['Assets','Liabilities','LiabilitiesCurrent','LiabilitiesNoncurrent',eq,'StockholdersEquity',redeem];
 for(const tag of [...sales,...earnings,...balance])for(const f of all[tag]?.units?.USD||[]){
  if(!['10-Q','10-K'].includes(f.form)||!Number.isSafeInteger(f.val)||f.end<'2015-01-01'||f.end>='2025-01-01'||
     days(f.filed,f.end)<0||days(f.filed,f.end)>110||!/^\d{10}-\d\d-\d{6}$/.test(f.accn))continue;
  const length=days(f.end,f.start)+1;
  const category=!f.start&&balance.includes(tag)?'balance':f.form==='10-K'&&length>=350&&length<=375?'year':
    length>=75&&length<=122?'quarter':f.form==='10-Q'&&length>=245&&length<=285?'nine':null;
  if(!category)continue;
  const key=f.accn+'/'+f.end;
  if(!docs.has(key))docs.set(key,{...f,year:{},quarter:{},nine:{},balance:{}});
  const bucket=docs.get(key)[category];
  if(bucket[tag]&&bucket[tag].val!==f.val)throw Error('Conflicting '+tag+' '+key);
  bucket[tag]=f;
 }
 // FY 2017 changed the presentation of sales taxes. Use the revised
 // 2017 quarter comparatives in the 2018 filings for the same basis.
 const recast={};
 if(t==='XOM')for(const f of docs.values()){
  if(!f.balance.Assets||!f.end.startsWith('2017-')||f.form!=='10-Q'||!f.quarter.ProfitLoss)continue;
  for(const bucket of ['quarter','nine']){
   const p=f[bucket].ProfitLoss;
   if(!p)continue;
   const candidates=all.Revenues.units.USD.filter(r=>r.end===f.end&&r.start===p.start&&r.fy==='2018'&&r.form==='10-Q');
   assert.equal(candidates.length,1);
   f[bucket][rev]=recast[f.end]=candidates[0];
  }
 }
 const arr=[...docs.values()].filter(f=>f.balance.Assets&&(Object.keys(f.year).length||Object.keys(f.quarter).length)).sort((a,b)=>a.end.localeCompare(b.end));
 const link=f=>({url:'https://www.sec.gov/Archives/edgar/data/'+cik+'/'+f.accn.replaceAll('-','')+'/'+f.accn+'-index.htm',label:'SEC '+f.form+' · '+f.filed});
 function pair(f,which,parent=false){
  const b=f[which],k=sales.find(tag=>b[tag]);
  const income=b[parent?'NetIncomeLoss':earnings.find(tag=>b[tag])];
  const revenue=t==='XOM'&&xom[f.end]?.[which]?{start:income?.start,val:xom[f.end][which]*1e6}:b[k];
  if(!income||!revenue||income.start!==revenue.start)return;
  return {start:income.start,revenue:revenue.val,income:income.val,parent:income===b.NetIncomeLoss};
 }
 function record(f,kind,p,extra=null){
  const b=f.balance,assets=b.Assets.val;
  let liabilities=b.Liabilities?.val;
  const note=[];
  if(t==='JPM')note.push('Revenue net of interest expense.');
  if(['XOM','CVX'].includes(t))note.push('Sales and other operating revenue, excluding affiliate and other income.');
  if(t==='XOM'&&f.end<'2017')note.push('Includes sales-based taxes under the then-current presentation.');
  const comparable=recast[(extra||f).end];
  if(comparable)note.push('Sales on the revised 2017 basis in the 2018 comparative.');
  if(p?.parent)note.push('Net income attributable to parent.');
  if(!valid(liabilities)&&b.LiabilitiesCurrent&&b.LiabilitiesNoncurrent){
    liabilities=b.LiabilitiesCurrent.val+b.LiabilitiesNoncurrent.val;note.push('Current plus noncurrent liabilities.');
  }
  if(!valid(liabilities)&&['WMT','BRK-B','ABBV','AMD','AMZN'].includes(t)){
   const equity=b[eq]||b.StockholdersEquity;
   if(equity){
    liabilities=assets-equity.val-(b[redeem]?.val??0);
    note.push('Liabilities by difference after equity'+(b[redeem]?' and redeemable interests.':'.'));
   }
  }
  if(extra)note.push('Fourth quarter equals full year less the first nine months.');
  const label=(kind==='year'?'FY':f.form==='10-K'?'Q4':f.fp)+' '+f.fy;
  return {kind,label,end:f.end,currency:'USD',start:p?.start,revenue:p?.revenue,income:p?.income,assets,liabilities,
    sources:[link(f),...(extra?[link(extra)]:[]),...(comparable?[link(comparable)]:[])],note:note.join(' ')};
 }
 let out=[];
 for(const f of arr){
  if(f.form==='10-Q'){out.push(record(f,'quarter',pair(f,'quarter')));continue;}
  const annual=pair(f,'year');out.push(record(f,'year',annual));
  const third=arr.find(a=>a.fp==='Q3'&&a.form==='10-Q'&&a.fy===f.fy&&days(f.end,a.end)>=75&&days(f.end,a.end)<=122);
  const direct=pair(f,'quarter');
  if(direct&&third&&direct.parent===annual?.parent&&direct.start===next(third.end))out.push(record(f,'quarter',direct));
  else if(third){
   let y=annual,n=pair(third,'nine');
   if(y?.parent!==n?.parent){y=pair(f,'year',true);n=pair(third,'nine',true);}
   const p=y&&n&&y.start===n.start?{start:next(third.end),income:y.income-n.income,revenue:y.revenue-n.revenue,parent:y.parent}:undefined;
   out.push(record(f,'quarter',p,third));
  }
 }
 // The more recent comparative basis is needed to match these annual
 // statements. Keep the closing balance from the original filing.
 for(const r of out.filter(x=>x.kind==='quarter')){
  const adjust=(field,tag,accn,reason)=>{
   const a=all[tag].units.USD.filter(f=>f.accn===accn&&f.start===r.start&&f.end===r.end);
   assert.equal(a.length,1,r.label+' comparative');
   r[field]=a[0].val;
   r.note+=' '+reason;
   r.sources.push(link(a[0]));
  };
  if(t==='TSLA'&&/^Q[123] 2024$/.test(r.label)){
   const accession=['0001628280-25-018911','0001628280-25-035806','0001628280-25-045968'][+r.label[1]-1];
   adjust('income','ProfitLoss',accession,'Quarterly profit as revised in the following year’s comparative.');
  }
  if(t==='JNJ'&&/^Q[12] 2023$/.test(r.label)){
   adjust('revenue',rev,'0000200406-24-000013','Revenue on the annual continuing-operations basis following the Kenvue separation.');
  }
  if(t==='JPM'&&r.label==='Q1 2020'){
   const h=all.RevenuesNetOfInterestExpense.units.USD.filter(f=>f.accn==='0000019617-20-000372'&&f.end==='2020-06-30');
   assert.equal(h.length,2);
   r.revenue=h.find(f=>f.start===r.start).val-h.find(f=>f.start===next(r.end)).val;
   r.sources.push(link(h[0]));
   r.note+=' Revenue on the half-year basis, first half less Q2.';
  }
 }
 return out;
}
const output={};
for(const [t,cik] of Object.entries(ids)){
 const take=r=>{
  if(current[t])return !(current[t].some(a=>r.kind===a.kind&&r.end===a.end))&&
    (r.kind==='year'?Number(r.label.slice(-4))>=2016:r.end>='2016-11-15');
  return r.kind==='year'?['AAPL','NVDA','MSFT','MU'].includes(t)&&r.label==='FY 2016':
    ['NVDA','GOOG','AMD','META','AMZN'].includes(t)&&r.end===(t==='NVDA'?'2017-01-29':'2016-12-31');
 };
 const rows=filings(t,cik).filter(take);
 output[t]=rows;
 const gaps=rows.filter(r=>![r.revenue,r.income,r.assets,r.liabilities].every(valid));
 assert(!gaps.length,t+' missing data '+gaps.map(r=>r.label));
 assert.equal(rows.length,new Set(rows.map(r=>r.kind+r.end)).size,t+' duplicate period');
 console.log(t,rows.length);
}
fs.writeFileSync(path.join(__dirname,'../site/data/cross-asset-decade-us.json'),JSON.stringify(output)+'\n');
