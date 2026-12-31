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
// All UI panels and the PDF consume the same date-consistent daily publication.
function screen(d){
  if(!d.picks||!d.pdfSHA256||d.curves.length!==6)throw Error('Incomplete daily sheet.');
  const asof=d.date, curves=d.curves.map(c=>({date:c.date,values:[1,2,3,5,7,10,20,30].map(t=>c[t])}));
  const rows=d.bonds.map(b=>{
    const refs=curves.map((c,i)=>Number.isFinite(b.vals[i])?
      {price:b.vals[i],yield:b.yy[i],source:'F',date:c.date}:null);
    const years=Math.min(20,Math.max(10,Math.round(b.yrs)));
    const chart=d.histDates.map((date,i)=>({date,price:b.hist[i][0],aging:b.hist[i][1]})).slice(-years*12-1);
    return {...b,maturity:b.mat,years:b.yrs,source:'W',date:asof,price:b.ask,yield:b.y,shock:b.up,
      peers:b.arPeers||[],derived:b.est,currentRef:refs[0],history:refs.slice(1),chart};
  });
  return {...d,asof,curves,rows};
}
async function load(){
  const r=await fetch('data/ust-sweet-spot.json',{cache:'no-store',signal:AbortSignal.timeout(25000)});
  if(!r.ok)throw Error('Daily screen unavailable.');
  return screen(await r.json());
}
root.USTScreen={load,screen,sim};
if(typeof module!=='undefined')module.exports=root.USTScreen;
})(globalThis);
