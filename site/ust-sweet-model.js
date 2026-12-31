/* Treasury selection calculator. Public Market Intel inputs only. All yields are in percent.
   Prices are decimal points per 100. Regular semiannual USD fixed-rate Treasury bonds only. */
(function(root){
'use strict';
const day=86400000, year=365.2425*day, date=t=>new Date(t).toISOString().slice(0,10);
const time=d=>Date.parse(d+'T00:00:00Z');
function shift(d,n){
  const [y,m,a]=d.split('-').map(Number);
  return date(Math.min(Date.UTC(y,m-1+n,a),Date.UTC(y,m+n,0)));
}
function nextDay(d){
  let t=time(d);
  do {t+=day;} while([0,6].includes(new Date(t).getUTCDay()) || /-(01-01|07-04|12-25)$/.test(date(t)));
  return date(t);
}
function terms(b,s){
  const n=Math.ceil(((+b.maturity.slice(0,4)- +s.slice(0,4))*12 + +b.maturity.slice(5,7)- +s.slice(5,7)+(+b.maturity.slice(8)- +s.slice(8))/31)/6);
  if(!(n>0 && n<=65))throw Error('Check settlement and maturity.');
  const prev=time(shift(b.maturity,-6*n)),next=time(shift(b.maturity,6-6*n));
  const a=(time(s)-prev)/(next-prev),c=b.coupon/2;
  const price=y=>{
    const k=y/200, pv=(1+k)**(-n);
    return (100*pv+c*(Math.abs(k)<1e-10?n:(1-pv)/k))*(1+k)**a-c*a;
  };
  return {ai:c*a,price};
}
function sim(b,s,p,bp=50){
  if(!Number.isFinite(p)||p<=0||!Number.isFinite(bp))throw Error('Check the price and rate shock.');
  const {ai,price}=terms(b,s);
  let l=-50,h=1000;
  if(p>price(l)||p<price(h))throw Error('Price outside calculation range.');
  for(let i=0;i<62;i++){const mid=(l+h)/2;if(price(mid)>p)l=mid;else h=mid;}
  const y=(l+h)/2,dirty=p+ai,newPrice=price(y+bp/100),dv01=(price(y-.01)-price(y+.01))/2;
  return {ai,dirty,dv01,yield:y,dur:dv01*10000/dirty,shock:100*(newPrice-p)/dirty,newPrice};
}
function arOf(b,anchors){
  const direct=anchors.find(a=>a.isin===b.isin);
  if(direct)return {ar:direct.moa,derived:false,peers:[]};
  const ranked=anchors.map(a=>({...a,d:Math.hypot((time(a.maturity)-time(b.maturity))/year,a.coupon-b.coupon)}))
     .sort((a,b)=>a.d-b.d||a.isin.localeCompare(b.isin));
  const [a,c]=ranked;
  if(!c || !(a.d+c.d>0))return {ar:null,derived:false,peers:[]};
  return {ar:Math.round((a.moa*c.d+c.moa*a.d)/(a.d+c.d)),derived:true,peers:[a.isin,c.isin]};
}
const X=[1/12,.25,.5,1,2,3,5,7,10,20,30];
function model(b,r){
  const pre=r.date<b.issue, tenor=pre?b.term:Math.min(30,(time(b.maturity)-time(r.date))/year);
  const i=X.findIndex(x=>x>=tenor),lo=r.values[i-1],hi=r.values[i];
  if(i<1||!Number.isFinite(lo)||!Number.isFinite(hi))return null;
  const y=lo+(hi-lo)*(tenor-X[i-1])/(X[i]-X[i-1]);
  const v=1/(1+y/200),n=2*b.term;
  const proxy=100*v**n+b.coupon/2*(y===0?n:(1-v**n)/(y/200));
  return {price:pre?proxy:terms(b,r.date).price(y),yield:y,date:r.date,source:pre?'P':'M',pre};
}
function build({catalogue,master,feed,daily,latest,archives,weekly,eod,refs}){
  const cat=root.BondsBetaData.treasuryCatalogue(catalogue);
  const valid=r=>r && r.values.length===11 && r.values.slice(8).every(Number.isFinite);
  const recent=latest.observations.filter(valid).sort((a,b)=>a.date.localeCompare(b.date));
  const asof=recent.at(-1).date,settle=nextDay(asof);
  const list=weekly.trim().split(/\r?\n/).slice(1).map(line=>line.split(','))
    .map(v=>({date:v[1],values:v.slice(2,13).map(x=>x===''?null:+x)})).filter(r=>valid(r)&&r.date<asof);
  const all=new Map([...list,...archives.flatMap(a=>a.observations),...recent].filter(valid).map(r=>[r.date,r]));
  const days=Array.from(all.keys()).sort().reverse();
  const curves=[0,-1,-3,-6,-9,-12].map(n=>{
    const target=shift(asof,n),d=days.find(v=>v<=target);
    if(!d||time(target)-time(d)>8*day)throw Error('Treasury curve history incomplete.');
    return all.get(d);
  });
  const rates=new Map((master?.records||[]).filter(x=>Number.isFinite(x.ar)&&x.ar>=0&&x.ar<=100).map(x=>[x.isin,x.ar]));
  const anchors=[...cat.values()].filter(x=>x.type==='Bond'&&x.coupon>4&&x.maturity>=shift(settle,120)&&x.maturity<=shift(settle,240)&&rates.has(x.isin)).map(x=>({...x,moa:rates.get(x.isin)}));
  const publicQuotes=root.BondsBetaData.publicHistory(feed);
  const closes=(eod?.observations||[]).map(x=>({date:x.date,prices:new Map(x.prices)})).sort((a,b)=>b.date.localeCompare(a.date));
  const rows=[];
  for(const x of cat.values()){
    const {isin,coupon,maturity,issueDate:issue}=x;
    if(x.type!=='Bond'||coupon<=4||issue>asof||maturity<shift(settle,120)||maturity>shift(settle,240))continue;
    const b={isin,coupon,maturity,issue,term:x.termMonths<=240?20:30,years:(time(maturity)-time(settle))/year};
    const rec=publicQuotes.get(isin+'|USD');
    const asks=rec?.maturity===maturity && rec.coupon===coupon ? (feed.history[rec.id]||[]).filter(z=>z.source==='WSJ'&&z.yield_basis==='Asked yield'&&Number.isFinite(z.yield_pct)&&z.ask>=z.bid&&z.bid>0).sort((a,b)=>b.date.localeCompare(a.date)):[];
    function mark(r,current){
      const past=refs.eod?.[r.date]?.[isin];
      if(!current && past>0)return {date:r.date,price:past,bid:null,yield:sim(b,nextDay(r.date),past).yield,source:'E'};
      const q=asks.find(z=>z.date===r.date);
      if(q)return {date:q.date,price:q.ask,bid:q.bid,yield:q.yield_pct,source:'W'};
      const v=daily?.sweet_spot?.date===r.date && daily.sweet_spot.quotes?.[isin];
      if(Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&v[1]>=v[0]&&v[0]>0&&Math.abs(sim(b,nextDay(r.date),v[1]).yield-v[2])<.08)
        return {date:r.date,price:v[1],bid:v[0],yield:v[2],source:'W'};
      const e=closes.find(z=>z.date<=r.date&&time(r.date)-time(z.date)<=4*day&&z.prices.get(isin)>0);
      if(e){const p=e.prices.get(isin);return {date:e.date,price:p,bid:null,yield:sim(b,nextDay(e.date),p).yield,source:'E'};}
      return {...model(b,r),bid:null};
    }
    const now=mark(curves[0],true), metrics=sim(b,settle,now.price);
    const start=shift(asof,-12*Math.min(20,Math.max(10,Math.round(b.years))));
    const chart=list.filter(r=>r.date>=start).concat(curves[0]).map(r=>model(b,r)).filter(Boolean);
    rows.push({...b,...metrics,...now,calcYield:metrics.yield,...arOf(b,anchors),history:curves.slice(1).map(r=>mark(r,false)),chart});
  }
  return {asof,settle,curves,rows:rows.sort((a,b)=>a.maturity.localeCompare(b.maturity)),arDate:null};
}
async function load(){
  const get=async file=>{
    const r=await fetch('data/'+file,{cache:'no-cache',signal:AbortSignal.timeout(25000)});
    if(!r.ok)throw Error('Feed unavailable: '+file);
    return file.endsWith('.csv')?r.text():r.json();
  };
  const [catalogue,master,feed,daily,latest,weekly,eod,refs]=await Promise.all([
    get('treasury-catalogue.json'),get('master-v3.json').catch(()=>null),get('Bond%20Prices%20-%20Type%20JSON%20-%2016-Nov-03.10.json'),
    get('wsj-treasury-dashboard.json').catch(()=>null),get('treasury-curve-latest.json'),get('fred-weekly-yields.csv'),get('fedinvest-eod.json').catch(()=>null),get('ust-sweet-references.json').catch(()=>({}))]);
  const y=+latest.observations.at(-1).date.slice(0,4);
  const archives=await Promise.all([y-1,y].map(n=>get('ust-curves-history/'+n+'.json').catch(()=>({observations:[]}))));
  return build({catalogue,master,feed,daily,latest,archives,weekly,eod,refs});
}
root.USTScreen={load,build,sim,model,arOf};
if(typeof module!=='undefined')module.exports=root.USTScreen;
})(globalThis);
