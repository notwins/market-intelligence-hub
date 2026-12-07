"use strict";
const D=21, MONTHS=12, Y=D*MONTHS, EPS=1e-9;
const ROLLOVER_IV=40;
const DECUMULATOR_MIN_HOLDINGS=160000;
const MIN_STRUCTURE_NOTIONAL=160000;
const CORE_LADDER_ROLL_MONTHS=4;
const accumulator115Terms={strike:85,ko:115,gm:1,tenor:12,rollStrike:85};
const accumulator105Terms={...accumulator115Terms,ko:105};
const decumulatorTerms=[
 {id:'dec110',strike:110,ko:90,gm:3,term:12},
 {id:'dec105',strike:105,ko:90,gm:3,term:9},
 {id:'dec110short',strike:110,ko:90,gm:1,term:9}
];
const specs=[
 {id:'c2',type:'cash',group:'control',name:'Cash · 2% p.a.',rate:.02},
 {id:'c4',type:'cash',group:'control',name:'Cash · 4% SOFR assumption'},
 {id:'c5',type:'cash',group:'control',name:'Cash · 5% p.a.',rate:.05},
 {id:'hold',type:'stock',group:'control',name:'Buy Shares'},
 {id:'sellShares',type:'stock',group:'control',stockAction:'sell',name:'Sell Shares'},
 ...[180,200].map(n=>({id:'dca'+n,type:'dca',group:'control',n,name:'DCA | Skip above $'+n})),
 ...[110,115,120].map(n=>({id:'callPlain'+n,type:'call',group:'core',n,plain:true,name:'Plain covered call · '+n+'%'})),
 ...[110,115,120].map(n=>({id:'callCore3'+n,type:'call',group:'core',n,plain:true,callTenor:3})),
 ...[110,115,120].map(n=>({id:'call'+n,type:'call',n,name:'Covered call '+n+'% · Rebuy ≤$150'})),
 ...[110,115,120].map(n=>({id:'callFast'+n,type:'call',n,fastRebuy:true,name:'Covered call '+n+'% · Rebuy below $180'})),
 ...[90,85].map(n=>({id:'put'+n,type:'put',group:'core',n})),
 ...[90,85].map(n=>({id:'putRollLadder'+n,type:'put',group:'core',n,rollPut:'sleeve'})),
 {id:'putSingle85',type:'put',group:'core',n:85,putTenor:4},
 {id:'put95',type:'put',n:95,name:'Plain puts · 95%'},
 {id:'putComplex1',type:'put',n:90,rollPut:'fixed',name:'Complex put 1 · Fixed roll'},
 {id:'putComplex2',type:'put',n:90,rollPut:'editable',name:'Complex put 2 · Custom roll'},
 ...[120,110].map(n=>({id:'acc'+n,type:'acc',n,name:'Accumulator · '+n+'% KO'})),
 ...[120,110].map(n=>({id:'accPlain'+n,type:'acc',group:'core',n,plain:true,name:'Plain accumulator · '+n+'% KO'})),
 {id:'accPlain105',type:'acc',group:'core',plain:true,accTerms:accumulator105Terms},
 {id:'accPlain115',type:'acc',plain:true,accTerms:accumulator115Terms},
 ...[120,110].map(n=>({id:'accComplex'+n,type:'acc',n,decOverlay:true,name:'Accumulator Complex 1 · '+n+'% KO'})),
 {id:'accComplex115',type:'acc',decOverlay:true,accTerms:accumulator115Terms},
 ...[120,110].map(n=>({id:'accRetrace'+n,type:'acc',n,retrace:true,name:'Accumulator Complex 2 · '+n+'% KO retracement'})),
 {id:'accRetrace115',type:'acc',retrace:true,accTerms:accumulator115Terms},
 ...decumulatorTerms.map(terms=>({...terms,type:'dec',group:'core',name:'Decumulator · '+terms.strike+'%/'+terms.ko+'% · '+terms.gm+'/'+terms.term})),
 ...pairedPresets
];
const builtInSpecs=specs.slice();
// Public S-numbers follow the report's preset order, independent of display order.
const strategyNumbers=new Map([
 ['c2',1],['c4',2],['c5',3],['hold',4],['dca180',5],['dca200',6],
 ['callPlain110',7],['callPlain115',8],['callPlain120',9],
 ['call110',10],['call115',11],['call120',12],
 ['callFast110',13],['callFast115',14],['callFast120',15],
 ['put90',16],['put95',17],['putComplex1',18],['putComplex2',19],
 ['acc120',20],['acc110',21],['accPlain120',22],['accPlain110',23],
 ['accComplex120',24],['accComplex110',25],['accRetrace120',26],['accRetrace110',27],
 ['dec110',28],['dec105',29],['dec110short',30],
 ['pair-buy-first',31],['pair-sell-first',32],['pair-range',33],['pair-core',34],['pair-overlay',35],
 ['pair-retrace',36],['pair-earnings',37],['pair-offset',38],['pair-volatility',39],['pair-quarter',40],
 ['accPlain115',41],['accComplex115',42],['accRetrace115',43],
 ['accPlain105',44],['callCore3110',45],['callCore3115',46],['callCore3120',47],
 ['put85',48],['putRollLadder90',49],['putRollLadder85',50],['putSingle85',51],['sellShares',52],
 ['pair-ko-170-180',53],['pair-ko-160-185',54],['pair-ko-175-175',55],['pair-ko-165-175',56]
]);
const pairCodeSuffixes=new Map([
 ['pair-buy-first',['Accu-ThenDecu','AD-Rally']],
 ['pair-sell-first',['Decu-ThenAccu','DA-Reload']],
 ['pair-core',['AccuDecu-CoreShares','AD-Core']],
 ['pair-overlay',['AccuDecu-Overlay','AD-Ovl']],
 ['pair-retrace',['AccuDecu-BuyDip','ADA-Dip']],
 ['pair-earnings',['AccuDecu-PostEarn','AD-Earn']],
 ['pair-volatility',['AccuDecu-ByVol','AD-RV']],
 ['pair-quarter',['AccuDecu-Quarterly','AD-Qtr']]
]);
const accumulatorCodeModes={plain:'',roll:'-Roll',overlay:'-Ovl',retrace:'-Dip'};

function strategyCode(spec,p,t=strategyTerms(spec,p)){
 const number=strategyNumbers.get(spec.id);
 if(number===undefined&&!spec.custom)return '';
 const customId=spec.custom?spec.id.slice('custom-'.length):'';
 const uuid=/^([a-f0-9]{8})(?:-[a-f0-9]{4}){3}-[a-f0-9]{8}([a-f0-9]{4})$/.exec(customId);
 const prefix=number===undefined?'U'+(uuid?uuid[1]+uuid[2]:customId).toUpperCase():'S'+String(number).padStart(2,'0');
 const strike=t.optionQuote?'$'+t.optionQuote.strike:t.strike;
 let suffix;
 switch(spec.type){
  case 'cash':suffix='Cash-'+(t.rate??p.cashRate);break;
  case 'stock':suffix=spec.stockAction==='sell'?'Sell-Shares':'BH';break;
  case 'dca':suffix='DCA'+(t.buyAbove===null?'':'-'+t.buyAbove);break;
  case 'call':suffix='CC-'+strike+(spec.callTenor?'-'+t.tenor+'M':'')+(t.mode==='plain'?'':t.mode==='fast'?'-Fast':'-Roll');break;
  case 'put':suffix='SP-'+strike+(spec.putTenor?'-'+(t.optionQuote?.months??t.tenor)+'M':
   spec.rollPut==='sleeve'?'-Ladder-R'+t.rollTenor:t.mode==='plain'?'':'-R'+t.rollTenor);break;
  case 'acc':suffix='Accu-'+t.ko+accumulatorCodeModes[t.mode];break;
  case 'dec':suffix='DC-'+t.strike+'-'+t.tenor+'M';break;
  case 'pair':suffix=t.lookbackDays?'Accu'+t.ko+'-Decu'+t.decStrike:pairCodeSuffixes.get(spec.template??spec.id)?.[0]??'AccuDecu-'+t.pairRatio+'x1';break;
 }
 return prefix+'-'+suffix;
}

function strategyCodeAliases(spec,p){
 const code=strategyCode(spec,p);
 if(!code)return [];
 const prefix=code.slice(0,code.indexOf('-'));
 const codes=new Set([prefix,code]);
 if(!spec.custom)codes.add(strategyCode(spec,defaults()));
 if(spec.type==='pair'){
  const previous=pairCodeSuffixes.get(spec.template??spec.id)?.[1];
  if(previous)codes.add(prefix+'-'+previous);
  else if(pairedPreset(spec).pairRatio){
   codes.add(prefix+'-AD-'+strategyTerms(spec,p).pairRatio+'x1');
   codes.add(prefix+'-AD-'+pairedPreset(spec).pairRatio+'x1');
  }
 }
 return [...codes];
}

const defaults=()=>({
 capital:300000,spot:150,tradeClose:null,iv:50,markIV:50,renewalIV:ROLLOVER_IV,rate:4,cashRate:4,cashCarryRate:4,collRate:0,callTerm:4,lots:'listed',
 lag:0,minTicket:MIN_STRUCTURE_NOTIONAL,decOverlayMin:DECUMULATOR_MIN_HOLDINGS,rollEnabled:true,monitor:'daily',settlement:'1',pathVol:50,pathSeed:42,
 globalRollBelow:180,rollOverrides:{},accRetracePct:10,accRetraceBelow:null,
 accStrike:90,accRollStrike:90,accGM110:2,accGM120:3,accTerm:12,accKO120:120,accKO110:110,accRollBelow:null,accUseRollCap:true,
 callRebuyAt:150,callFastBelow:null,decOverlayAbove:160,decOverlayPreset:'dec110',
 putRollTerm:2,putRollStrike:90,putRollBelow:null,putFixedBelow:null,
 call110:110,call115:115,call120:120,put85:85,put90:90,put95:95,bids:{}
});
function rolloverGroup(spec){
 if(spec.plain)return null;
 if(spec.type==='call')return spec.fastRebuy?'callFastBelow':'callRebuyAt';
 if(spec.type==='acc')return spec.retrace?'accRetraceBelow':'accRollBelow';
 if(spec.rollPut&&spec.rollPut!=='sleeve')return spec.rollPut==='fixed'?'putFixedBelow':'putRollBelow';
 return null;
}
function effectiveRolloverLevel(spec,p){
 const group=rolloverGroup(spec);
 return group?p.strategyEdits?.[spec.id]?.ceiling??p.rollOverrides?.[spec.id]??p[group]??p.globalRollBelow:null;
}
function callReentryPrice(spec,p){return effectiveRolloverLevel(spec,p);}
function strategyName(spec,p){
 if(spec.custom)return spec.name;
 const t=strategyTerms(spec,p);
 const price=value=>'$'+value.toLocaleString('en-US');
 if(spec.type==='cash'){
  if(t.rate!==null)return 'Cash · '+t.rate+'% p.a.';
  return p.cashRate?'Cash · '+p.cashRate+'% SOFR assumption':'Cash · interest off';
 }
 if(spec.type==='dca')return 'DCA | '+(t.buyAbove===null?'No price cap':'Skip above '+price(t.buyAbove));
 if(spec.type==='pair')return pairedStrategyName(spec,t,price);
 if(spec.group==='core'){
  if(spec.type==='acc'&&t.mode==='plain')return 'ACCU '+t.ko+'ko '+t.strike+'s';
  if(spec.type==='dec')return 'DECU '+t.strike+(t.strike===105&&t.gm===3&&t.tenor===9?'':' '+t.gm+'/'+t.tenor);
  const strike=t.optionQuote?price(t.optionQuote.strike):t.strike;
  if(spec.type==='call'&&t.mode==='plain')return 'CC '+strike+' ('+t.tenor+'m)';
  if(spec.type==='put'){
   const single=t.optionQuote?.months??(spec.putTenor?t.tenor:null);
   if(single)return 'SP '+strike+' ('+single+'m)';
   if(spec.rollPut==='sleeve')return 'SP '+strike+' Ladder - Roll SP '+t.rollStrike+' (up to '+t.rollTenor+'m)';
   if(!spec.rollPut)return 'SP '+strike+' Ladder';
  }
 }
 if(spec.type==='dec')return 'Decu '+t.tenor+'M '+t.strike+'% / '+t.ko+'% KO | '+
  (t.reopen==='on'?'Reopen above '+price(t.reopenAbove??p.spot):'No reopening');
 if(spec.type==='acc'){
  const cap=t.useCeiling==='on'||t.mode==='retrace'?' below '+price(t.ceiling):'';
  const rollover=p.rollEnabled&&t.mode!=='plain'
   ?'Roll after KO'+cap+(t.mode==='retrace'?' and '+t.retracePct+'% dip':'')
   :'No rollovers';
  const entry=spec.accTerms?' · '+t.strike+'% strike · '+t.gm+'/'+t.tenor+'M GM':'';
  return 'Accu '+t.ko+'% KO'+entry+' | '+rollover+(t.mode==='overlay'?' | Add Decu above '+price(t.overlayAbove):'');
 }
 if(!['call','put'].includes(spec.type))return spec.name;
 const strike=t.optionQuote?price(t.optionQuote.strike):t.strike+'%';
 if(spec.type==='put'){
  const entry=t.optionQuote?t.optionQuote.months+'M '+strike:strike;
  return 'Short put '+entry+' | '+
   (t.mode==='plain'?(t.optionQuote?'Roll unassigned at expiry':'No rollovers'):'Roll '+t.rollTenor+'M below '+price(t.ceiling));
 }
 const follow=t.mode==='plain'?'Roll unassigned at expiry':t.mode==='fast'?
  'Rebuy below '+price(t.ceiling):'Month-end rebuy ≤'+price(t.ceiling);
 return 'CC '+t.tenor+'M '+strike+' | '+follow;
}
const pathShapes={
 steady:{label:'Steady move',turns:[]},
 rally:{label:'Early rally',turns:[{fraction:.25,factor:1.35}]},
 selloff:{label:'Early sell-off',turns:[{fraction:.25,factor:.65}]},
 gap:{label:'Day-one gap down',turns:[{day:1,factor:.76}]},
 doubleBottom:{label:'Double bottom',turns:[{fraction:.20,factor:.80},{fraction:.40,factor:1.04},{fraction:.62,factor:.77}]},
 whipsaw:{label:'Two-sided whipsaw',turns:[{fraction:.22,factor:1.23},{fraction:.47,factor:.83},{fraction:.72,factor:1.16},{fraction:.86,factor:.94}]},
 lateMove:{label:'Range, then late move',turns:[{fraction:.22,factor:1.025},{fraction:.45,factor:.97},{fraction:.78,factor:1.02}]},
 lateDrop:{label:'Rally, then late sell-off',turns:[{fraction:.32,factor:1.20},{fraction:.63,factor:1.13},{fraction:.83,factor:.72}]}
};
function pathAnchors(start,end,months,shape){
 const days=months*D;
 const turns=pathShapes[shape].turns.map(({day,fraction,factor})=>[day??Math.floor(days*fraction),start*factor]);
 return [[0,start],...turns,[days,end]];
}
function sliderPath(start,end,months,shape){
 const anchors=pathAnchors(start,end,months,shape);
 const path=[start];
 for(let segment=1;segment<anchors.length;segment++){
  const [first,from]=anchors[segment-1];
  const [last,to]=anchors[segment];
  for(let day=first+1;day<=last;day++){
   path.push(day===last?to:from+(to-from)*(day-first)/(last-first));
  }
 }
 return path;
}
function normalGenerator(seed,shape){
 // A separate reproducible stream for each path shape.
 let state=seed>>>0;
 for(const c of shape)state=Math.imul(state^c.charCodeAt(0),16777619)>>>0;
 function uniform(){
  state=(state+0x6D2B79F5)>>>0;
  let t=Math.imul(state^(state>>>15),state|1);
  t^=t+Math.imul(t^(t>>>7),t|61);
  return ((t^(t>>>14))>>>0)/4294967296;
 }
 return ()=>Math.sqrt(-2*Math.log(1-uniform()))*Math.cos(2*Math.PI*uniform());
}
function bridgeDailyPrices(path,anchors,volatility,seed,shape){
 const normal=normalGenerator(seed,shape),walk=[0];
 const scale=volatility/(100*Math.sqrt(Y));
 for(let day=1;day<path.length;day++)walk.push(walk[day-1]+normal());
 // Detrend the Gaussian walk between fixed observation points, then add its
 // log shocks to the deterministic shape. Every supplied close stays exact.
 for(let i=1;i<anchors.length;i++){
  const first=anchors[i-1],last=anchors[i];
  const span=last-first,change=walk[last]-walk[first];
  for(let d=first+1;d<last;d++){
   const bridge=walk[d]-walk[first]-change*(d-first)/span;
   path[d]*=Math.exp(scale*bridge);
  }
 }
 return path;
}
function monthlyPath(start,end,months,shape,edits={},volatility=0,seed=42){
 const baseline=sliderPath(start,end,months,shape);
 const closes=Array.from({length:months+1},(_,month)=>{
  if(month===0)return start;
  if(month===months)return end;
  return edits[month]??Math.round(baseline[month*D]);
 });
 const path=[start];
 for(let month=1;month<=months;month++){
  const first=(month-1)*D,last=month*D;
  const startDelta=closes[month-1]-baseline[first],endDelta=closes[month]-baseline[last];
  for(let day=1;day<D;day++){
   const fraction=day/D;
   path.push(Math.max(0,baseline[first+day]+startDelta*(1-fraction)+endDelta*fraction));
  }
  path.push(closes[month]);
 }
 if(!Number.isFinite(volatility)||volatility<=0)return path;
 const anchors=new Set(pathAnchors(start,end,months,shape).map(([d])=>d));
 for(let month=1;month<months;month++)anchors.add(month*D);
 return bridgeDailyPrices(path,[...anchors].sort((a,b)=>a-b),volatility,seed,shape);
}
function scenarioPath(p,finish,months,shape,edits){
 return monthlyPath(p.tradeClose??p.spot,finish,months,shape,edits,p.pathVol,p.pathSeed);
}
function dailyMove(path,day){
 if(day<=0||day>=path.length)return {change:null,percent:null};
 const prior=path[day-1],current=path[day];
 return {change:current-prior,percent:prior>0?(current/prior-1)*100:null};
}
function dailyMoveStats(path){
 let up=null,down=null,count=0,mean=0,sumSquares=0;
 for(let day=1;day<path.length;day++){
  const {percent}=dailyMove(path,day);
  if(percent===null)continue;
  up=up===null?percent:Math.max(up,percent);
  down=down===null?percent:Math.min(down,percent);
  if(path[day]===0)continue; // A log return requires two positive prices.
  const logReturn=Math.log(path[day]/path[day-1]);
  const delta=logReturn-mean;
  count++;
  mean+=delta/count;
  sumSquares+=delta*(logReturn-mean);
 }
 const realizedVol=count>1?100*Math.sqrt(Math.max(0,sumSquares)*Y/(count-1)):null;
 return {realizedVol,up,down,low:path.length?Math.min(...path):null,high:path.length?Math.max(...path):null,count};
}
function cdf(x){
 const t=1/(1+.2316419*Math.abs(x)),pdf=.3989422804014327*Math.exp(-x*x/2);
 const tail=pdf*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
 return x>=0?1-tail:tail;
}
const putCache=new Map();
function americanPut(s,k,T,vol,r){
 const key=[s,k,T,vol,r].join('|');
 if(putCache.has(key))return putCache.get(key);
 function tree(steps){
  const dt=T/steps,u=Math.exp(vol*Math.sqrt(dt)),dn=1/u,ratio=u*u;
  const prob=(Math.exp(r*dt)-dn)/(u-dn),df=Math.exp(-r*dt);
  if(prob<0||prob>1)return Math.max(0,k-s,k*Math.exp(-r*T)-s);
  const val=new Float64Array(steps+1);let left=s*Math.pow(dn,steps),spot=left;
  for(let i=0;i<=steps;i++,spot*=ratio)val[i]=Math.max(k-spot,0);
  for(let j=steps-1;j>=0;j--){
   left*=u;spot=left;
   for(let i=0;i<=j;i++,spot*=ratio)val[i]=Math.max(k-spot,df*((1-prob)*val[i]+prob*val[i+1]));
  }
  return val[0];
 }
 const answer=(tree(160)+tree(161))/2;
 if(putCache.size>6000)putCache.clear();
 putCache.set(key,answer);return answer;
}
function option(type,s,k,T,vol,r){
 if(T<=0)return Math.max(0,type==='put'?k-s:s-k);
 if(type==='put'&&vol>0)return americanPut(s,k,T,vol,r);
 const v=vol*Math.sqrt(T),df=Math.exp(-r*T);
 if(v<1e-10)return Math.max(0,type==='put'?k*df-s:s-k*df);
 const d1=(Math.log(s/k)+(r+vol*vol/2)*T)/v,d2=d1-v;
 return Math.max(0,type==='put'?k*df*cdf(-d2)-s*cdf(-d1):s*cdf(d1)-k*df*cdf(d2));
}
function barrier(t,s){return t.acc?s>=t.bar*(1-1e-12):s<=t.bar*(1+1e-12);}
function observation(day,p,start){return p.monitor==='daily'||day>start&&day%D===0;}
function entitled(t,age,hit){
 if(!hit)return Math.floor(age/D)*t.q;
 return Math.min(t.q*t.term,Math.max(t.paid??0,t.gm*t.q,accruedShares(t,age)));
}
function accruedShares(t,age){return Math.floor(Math.max(0,age-(t.excludeKOday?1:0))*t.q/D+EPS);}
function dueSettlement(t,age){
 return age===t.term*D||age%((t.settlement??1)*D)===0;
}
function settlementLabel(t,age){
 if(t.settlement===1)return 'Monthly settlement';
 return age===t.term*D?'Maturity settlement':'Scheduled settlement';
}
// One live contract only. Forward risk-neutral probabilities stop at first daily barrier touch.
// The funded note pays shares and, on KO, refunds unused principal. A covered sale overlay is a net forward.
function structureMark(t,s,day,p){
 if(!t)return 0;
 const age=day-t.start, steps=t.term*D-age;
 if(steps<=0||t.q===0)return 0;
 const dt=1/Y,r=p.rate/100,sigma=(t.markIV??p.markIV)/100;
 const u=Math.exp(sigma*Math.sqrt(dt)),dn=1/u,up=(Math.exp(r*dt)-dn)/(u-dn);
 const reserve=t.acc?(t.q*t.term-t.paid)*t.k:0;
 let alive=new Float64Array(steps+1),next=new Float64Array(steps+1);
 alive[0]=1;let pv=0,df=1;const discount=Math.exp(-r*dt);
 for(let j=1;j<=steps;j++){
  next.fill(0,0,j+1);
  for(let i=0;i<j;i++){next[i]+=alive[i]*(1-up);next[i+1]+=alive[i]*up;}
  const a=age+j,settle=t.settlement??1;
  const prev=Math.max(t.paid,Math.floor((a-1)/(D*settle))*settle*t.q),scheduled=dueSettlement(t,a);
  df*=discount;let price=s*Math.pow(dn,j);
  for(let i=0;i<=j;i++,price*=u*u){
   const mass=next[i];if(mass===0)continue;
   const hit=observation(day+j,p,t.start)&&barrier(t,price);
   if(hit||scheduled){
    const target=entitled(t,a,hit),units=target-prev;
    let payoff=t.acc?units*price:units*(t.k-price);
    if(hit&&t.acc)payoff+=(t.term*t.q-target)*t.k;
    pv+=df*mass*payoff;
   }
   if(hit)next[i]=0;
  }
  [alive,next]=[next,alive];
 }
 return pv-reserve;
}
const openingStructureMarks=new Map();
function structureOpeningMark(t,p){
 const key=[t.acc,t.q,t.term,t.gm,t.k,t.bar,t.entrySpot,t.settlement,t.excludeKOday,t.start%D,t.markIV,p.rate,p.monitor].join('|');
 if(openingStructureMarks.has(key))return openingStructureMarks.get(key);
 const mark=structureMark({...t,paid:0},t.entrySpot,t.start,p);
 if(openingStructureMarks.size>=1024)openingStructureMarks.delete(openingStructureMarks.keys().next().value);
 openingStructureMarks.set(key,mark);
 return mark;
}
function positionValuation(ticket,options,spot,day,p,overlay=null){
 let rawMark=0,entryAdjustment=0,optionMark=0;
 const structureMarks=[];
 for(const t of [ticket,overlay]){
  if(!t)continue;
  const originalShares=t.q*t.term,remainingShares=originalShares-t.paid;
  if(day>=t.start+t.term*D||remainingShares<=0)continue;
  const openingMark=structureOpeningMark(t,p);
  const currentMark=day===t.start&&spot===t.entrySpot&&t.paid===0?openingMark:structureMark(t,spot,day,p);
  // Release the opening valuation adjustment with contractual share settlements.
  const adjustment=-openingMark*(remainingShares/originalShares);
  rawMark+=currentMark;
  entryAdjustment+=adjustment;
  structureMarks.push({product:t.acc?'ACCU':'DECU',rawMark:currentMark,openingMark,entryAdjustment:adjustment,
   remainingShares,originalShares,reserve:t.acc?remainingShares*t.k:0,strike:t.k,barrier:t.bar,markIV:t.markIV});
 }
 for(const o of options)optionMark-=o.q*option(o.typ,spot,o.k,(o.exp-day)/Y,o.markIV/100,p.rate/100);
 rawMark+=optionMark;
 return {rawMark,entryAdjustment,mark:rawMark+entryAdjustment,structureMarks,optionMark};
}
function eventValuation(event,p){
 const {ticket,overlay,options,s,d,shares,basis,free,reserve}=event;
 const equity=shares*s,valuation=positionValuation(ticket,options,s,d,p,overlay);
 const nav=free+reserve+equity+valuation.mark;
 return {...valuation,equity,nav,averageCost:shares?basis/shares:null,pnl:nav-p.capital};
}
function run(spec,path,p,includeMonthly=false,compact=false){
 const end=path.length-1;
 const C=p.capital, S0=p.spot,kind=spec.type, n=spec.n;
 const terms=strategyTerms(spec,p),entryQuote=terms.optionQuote,paired=kind==='pair';
 const rollIV=p.renewalIV??ROLLOVER_IV;
 const singlePutTerm=kind==='put'?(entryQuote?.months??(spec.putTenor?terms.tenor:null)):null;
 const sleeve=C/(singlePutTerm?1:(terms.sleeves??MONTHS));
 const dcaSleeve=terms.sleevePct==null?C/MONTHS:C*terms.sleevePct/100;
 const overlaySpec=spec.decOverlay?specs.find(item=>item.id===terms.overlayPreset):null;
 const decTerms=kind==='dec'?terms:paired?{strike:terms.decStrike,ko:terms.decKO,
  tenor:terms.decTenor,gm:terms.decGM,minimum:terms.decMinimum}:
  overlaySpec?strategyTerms(overlaySpec,p):null;
 const rolloverLevel=terms.ceiling;
 const accRollCeiling=terms.useCeiling==='on'||spec.retrace?rolloverLevel:null;
 const cappedPutRoll=spec.rollPut==='sleeve'||Boolean(singlePutTerm&&!spec.rollPut);
 const putRoll=spec.rollPut?{term:terms.rollTenor,strike:terms.rollStrike,below:spec.rollPut==='sleeve'?null:rolloverLevel}:
  singlePutTerm?{term:singlePutTerm,strike:terms.strike,below:null}:null;
 const optionMonthsRemaining=d=>Math.floor((Math.min(end,Y)-d)/D);
 const minAcc=terms.minimum;
 const decReopen=decTerms?.reopenAbove??S0;
 let free=C,shares=0,basis=0,reserve=0,real=0,interest=0,received=0,usedPremium=0;
 let fundingBlocked=false;
 let ticket=null,pending=null,oc=[],assignments=0,rolls=0,purchased=0,delivered=0,stockProceeds=0,firstKO=null;
 let decTicket=null,decOpened=0,decWait=false,callWait=null,callWrites=0,callRebuys=0;
 const blocked={acc:null,dec:null};
 const pairState={accOpened:0,lastAccEnd:-1,lastDecEnd:-1,accKO:null,peak:null,shortfall:null,tenorMismatch:false,marketSold:0,closeoutCash:0};
 const freeDaily=Math.expm1(Math.log1p(p.cashRate/100)/Y);
 const reservedDaily=kind==='put'?Math.expm1(Math.log1p(p.collRate/100)/Y):0;
 const events=[],snapshots=[],legs=[];
 function say(d,x,product=kind){
  if(compact)return;
  const shareChange=shares-(events.at(-1)?.shares??0);
  const primary=kind==='dec'?decTicket:ticket;
  events.push({d,s:path[d],x,product,shareChange,shares,basis,free,reserve,interest,premium:received,realOpt:usedPremium,
   marketSold:pairState.marketSold,closeoutCash:pairState.closeoutCash,ticket:primary?{...primary}:null,
   overlay:(spec.decOverlay||paired)&&decTicket?{...decTicket}:null,options:oc.slice()});
 }
 const amt=compact?()=>'' :x=>'$'+x.toLocaleString('en-US',{maximumFractionDigits:0});
 const quote=compact?()=>'' :optionQuoteMoney;
 const units=compact?()=>'' :x=>x.toLocaleString('en-US',{maximumFractionDigits:3});
 function buy(q,k){shares+=q;basis+=q*k;purchased+=q;}
 function sell(q,k,delivery=true){
  const cost=shares?basis*q/shares:0;real+=q*k-cost;basis-=cost;shares-=q;free+=q*k;
  if(delivery)delivered+=q;
  stockProceeds+=q*k;
  if(Math.abs(shares)<1e-8){shares=0;basis=0;}
 }
 function belowMinimum(d,product,notional,minimum){
  if(notional+EPS>=minimum){
   blocked[product]=null;
   return false;
  }
  if(!blocked[product]){
   const holding=product==='acc'?'Cash held. ':'Shares held. ';
   say(d,holding+'The whole-share ticket amount of '+amt(notional)+' is below the '+amt(minimum)+' minimum.',product);
  }
  fundingBlocked=true;
  blocked[product]={product,notional,minimum};
  return true;
 }
 function startAcc(d,budget,again,maxShares=Infinity){
  const ref=d===0&&!again?S0:path[d];
  const {tenor:term,gm}=terms,k=ref*(again?terms.rollStrike:terms.strike)/100;
  if(k<=0)return false;
  const q=Math.max(0,Math.min(Math.floor(maxShares/term),Math.floor((budget+EPS)/(term*k))));
  const locked=q*term*k;
  if(belowMinimum(d,'acc',locked,minAcc)||q<=0)return false;
  free-=locked;reserve=locked;
  ticket={acc:true,q,term,k,gm,bar:ref*terms.ko/100,start:d,entrySpot:ref,excludeKOday:paired&&!terms.lookbackDays,paid:0,settlement:Number(p.settlement),notional:locked,peak:path[d],markIV:again?rollIV:p.markIV};
  if(paired)pairState.accOpened++;
  if(again)rolls++;
  const openingSpot=amt(ref)+(again&&accRollCeiling!==null&&Math.round(path[d])===accRollCeiling?' (unrounded close below '+amt(accRollCeiling)+')':'');
  say(d,(again?'Roll':'Open')+' '+amt(budget)+' budget at '+openingSpot+'. Buy '+units(q)+' shares/month at '+quote(k)+'; KO '+quote(ticket.bar)+'. Guaranteed months: '+gm+'. Funded '+amt(locked)+(again?' · '+rollIV+'% mark IV':'')+'.','acc');
  return true;
 }
 function startDec(d,maxShares=shares){
  const {tenor:term,gm,strike,ko}=decTerms,s=d===0?S0:path[d],q=Math.max(0,Math.floor(Math.min(shares,maxShares)/term));
  const k=s*strike/100,notional=q*term*k;
  if(belowMinimum(d,'dec',notional,decTerms.minimum)||q<=0||k<=0)return false;
  const again=d>0;
  if(again&&kind==='dec')rolls++;
  decOpened++;
  if(paired)pairState.peak=path[d];
  decTicket={acc:false,q,term,gm:Math.min(gm,term),k,bar:s*ko/100,start:d,entrySpot:s,excludeKOday:paired&&!terms.lookbackDays,paid:0,settlement:Number(p.settlement),notional,markIV:again?rollIV:p.markIV};
  const context=compact?'':spec.decOverlay?'Open decumulator overlay. Holdings '+amt(shares*s)+'. ':again?'Reopen decumulator. ':'';
  say(d,context+'Cover '+units(q*term)+' shares for '+term+' months, '+units(q)+' shares/month at '+quote(k)+'; KO '+quote(decTicket.bar)+'. Guaranteed months: '+gm+'. Trade amount '+amt(notional)+(again?' · '+rollIV+'% mark IV':'')+'.','dec');
  return true;
 }
 function settleDec(d){
  if(!decTicket)return false;
  const t=decTicket,age=d-t.start,hit=observation(d,p,t.start)&&barrier(t,path[d]);
  if(!hit&&(age===0||!dueSettlement(t,age)))return false;
  const total=entitled(t,age,hit),q=total-t.paid;
  sell(q,t.k);t.paid=total;
  const closed=hit||age===t.term*D;
  if(closed){decTicket=null;pairState.lastDecEnd=d;}
  if(hit){
   if((kind==='dec'||paired)&&firstKO===null)firstKO=d;
   decWait=kind==='dec'&&terms.reopen==='on'&&d<Y&&shares>=t.term;
   say(d,'KO · Sell '+units(q)+' shares at '+quote(t.k)+' and receive '+amt(q*t.k)+'. Daily accrued '+units(accruedShares(t,age))+
    ', guaranteed '+units(t.gm*t.q)+', already delivered '+units(total-q)+'.'+
    (decWait?' Reopen on a later daily close above '+amt(decReopen)+'.':''),'dec');
  }else say(d,settlementLabel(t,age)+' · Sell '+units(q)+' shares at '+quote(t.k)+' and receive '+amt(q*t.k)+'. Cumulative on this ticket '+units(total)+'.','dec');
  return closed;
 }
 function settleAcc(d){
  if(!ticket)return;
  const t=ticket,age=d-t.start,hit=observation(d,p,t.start)&&barrier(t,path[d]);
  if(spec.retrace)t.peak=Math.max(t.peak,path[d]);
  if(hit||age>0&&dueSettlement(t,age)){
   const total=entitled(t,age,hit),q=total-t.paid;
   reserve-=q*t.k;buy(q,t.k);
   t.paid=total;
   const closed=hit||age===t.term*D;
   if(closed){ticket=null;pairState.lastAccEnd=d;}
   if(hit&&paired)pairState.accKO=d;
   if(hit&&firstKO===null)firstKO=d;
   const detail=hit?' Daily accrued '+units(accruedShares(t,age))+', guaranteed '+units(t.gm*t.q)+
    ', already delivered '+units(total-q)+'.':'';
   const action=hit?'KO · Buy ':settlementLabel(t,age)+' · Receive ';
   if(q||hit)say(d,action+units(q)+' shares at '+quote(t.k)+'. Cumulative on this ticket '+units(total)+'.'+detail,'acc');
   if(closed){
     const refund=Math.max(0,reserve);free+=refund;reserve=0;
     if(hit&&!paired&&!spec.plain&&p.rollEnabled&&d<Y&&free>EPS){
      const retracePct=spec.retrace?terms.retracePct:null;
      const peak=spec.retrace?t.peak:null;
      pending={d:d+(spec.retrace?Math.max(1,p.lag):p.lag),koDay:d,below:accRollCeiling,
       peak,retracePct,retraceAt:spec.retrace?peak*(1-retracePct/100):null,
       shortOfFunding:false,notional:null,minimum:minAcc};
      let when='Check rollover at the next eligible close.';
      if(spec.retrace)when='Wait for a later daily close below '+amt(accRollCeiling)+' and at least '+retracePct+'% below the running high.';
      else if(eligibleAccSpot(path[d])&&p.lag===0)when='Check same-day rollover using this close.';
      else if(accRollCeiling!==null)when='Hold free cash and check daily for a close below '+amt(accRollCeiling)+'.';
      say(d,'Funded principal released '+amt(refund)+'. Available cash '+amt(free)+'. '+when+' Prior shares retained.','acc');
     }else if(refund>EPS)say(d,'Funded principal released '+amt(refund)+'. Cash remains in the sleeve.','acc');
   }
  }
 }
 function reviewAccRollover(d){
  if(pending?.retraceAt!=null){
   pending.peak=Math.max(pending.peak,path[d]);
   pending.retraceAt=pending.peak*(1-pending.retracePct/100);
  }
  // One rollover attempt per close. The new ticket observes that close too.
  if(pending&&d<Y&&d>=pending.d&&eligibleAccSpot(path[d])){
   if(startAcc(d,free,true)){pending=null;settleAcc(d);}
   else{
    fundingBlocked=true;
    pending.shortOfFunding=true;
    pending.notional=blocked.acc?.notional??0;
   }
  }
 }
 function seedShares(quantity){
  if(quantity<=0)return;
  shares+=quantity;basis+=quantity*S0;free-=quantity*S0;
  say(0,'Start with '+units(quantity)+' shares valued at '+amt(S0)+' each.','stock');
 }
 function openPair(d){
  const accStrike=S0*terms.strike/100,decStrike=S0*decTerms.strike/100;
  const term=terms.tenor,ratio=terms.pairRatio;
  if(term!==decTerms.tenor){
   pairState.tenorMismatch=true;
   say(d,'Pair skipped · ACCU and DECU presets must have the same tenor.','combined');
   return;
  }
  const sellUnits=term*Math.max(1,Math.ceil((minAcc-EPS)/(term*ratio*accStrike)),
   Math.ceil((decTerms.minimum-EPS)/(term*decStrike)));
  const cashNeeded=sellUnits*ratio*accStrike,required=cashNeeded+sellUnits*S0;
  if(required>free+EPS){
   fundingBlocked=true;
   pairState.shortfall=required-free;
   say(d,'Pair skipped · Needs '+amt(required)+' in cash and shares, '+amt(pairState.shortfall)+' above starting cash.','combined');
   return;
  }
  seedShares(sellUnits);
  startAcc(d,cashNeeded,false,sellUnits*ratio);
  startDec(d,sellUnits);
 }
 function sellPairedShares(d){
  const spot=path[d],quantity=shares,proceeds=quantity*spot;
  const closeout=decTicket?structureMark(decTicket,spot,d,p):0;
  if(free+proceeds+closeout<-EPS){
   fundingBlocked=true;
   say(d,'Sell Shares skipped · Available cash and sale proceeds cannot fund the modeled DECU closeout.','stock');
   return;
  }
  const note=decTicket?'Synthetic DECU closeout at raw model value · '+(closeout<0?'paid ':'received ')+quote(Math.abs(closeout))+
   '. Settled with the share sale. Net cash '+quote(proceeds+closeout)+'. ':'';
  if(decTicket){
   free+=closeout;pairState.closeoutCash+=closeout;
   decTicket=null;pairState.lastDecEnd=d;
  }
  sell(quantity,spot,false);pairState.marketSold+=quantity;
  say(d,note+'Sell Shares · '+units(quantity)+' shares at '+quote(spot)+'. Gross proceeds '+quote(proceeds)+'.','stock');
 }
 function reviewPair(d){
  if(d>=Y&&!terms.lookbackDays)return;
  if(pairState.peak!==null)pairState.peak=Math.max(pairState.peak,path[d]);
  const order=pairedSignal(spec,terms,path,d,{...pairState,acc:ticket,dec:decTicket,decOpened,shares,basis,
   rollEnabled:p.rollEnabled,rollLag:p.lag});
  if(order==='both'){openPair(d);settleAcc(d);settleDec(d);}
  if(order==='acc'&&startAcc(d,free,Boolean(terms.lookbackDays&&d),terms.maxShares===undefined?Infinity:terms.maxShares-shares))settleAcc(d);
  if(order==='dec'&&startDec(d,shares-(terms.coreShares??0)))settleDec(d);
  if(order==='sell')sellPairedShares(d);
 }
 function dcaBuy(d){
  const m=d/D,spot=path[d];
  if((terms.buyAbove!==null&&spot>terms.buyAbove)||spot<=0){
   say(d,'M'+m+' skipped. '+(spot<=0?'The modeled spot is zero.':'Spot exceeds '+amt(terms.buyAbove)+'.')+' This month’s budget stays in cash.');
   return;
  }
  const q=Math.floor(Math.min(dcaSleeve,free)/spot+EPS);
  if(!q){say(d,'M'+m+' skipped. This month’s budget buys less than one share.');return;}
  buy(q,spot);free-=q*spot;
  say(d,'M'+m+' DCA · Buy '+units(q)+' shares at '+amt(spot)+' from the '+amt(dcaSleeve)+' monthly budget.');
 }
 function eligibleAccSpot(s){
  return s>0&&(accRollCeiling===null||s<accRollCeiling-EPS)&&(pending.retraceAt===null||s<=pending.retraceAt*(1+1e-12));
 }
 function openOption(d,typ,k,T,q,key,sleeve=null,entry=null){
  if(q<=0)return;
  const quote=entry?entry.premium:p.bids[key],has=quote!==undefined&&quote!==null&&d===0;
  const iv=d===0?p.iv:rollIV,markIV=d===0?p.markIV:rollIV;
  const v=has?quote:option(typ,path[d],k,T/12,iv/100,p.rate/100);
  const leg={typ,k,q,exp:d+T*D,v,opened:d,iv,markIV,sleeve};
  if(entry)leg.entryQuote=entry;
  oc.push(leg);received+=v*q;free+=v*q;
  if(typ==='put'){free-=q*k;reserve+=q*k;}
  if(!compact&&d===0)legs.push({...leg,custom:has,tenor:T});
  if(compact)return;
  const label=typ==='put'?((d?'Roll':'Open')+' put sleeve '+sleeve+'. Sell put'):'Sell call';
  const basis=entry&&entry.basis!=='theoretical'?' · '+optionQuoteLabel(entry):' · '+iv+'% IV';
  say(d,label+' on '+units(q)+' shares at '+(entry?optionQuoteMoney(k):amt(k))+', '+T+'M to M'+leg.exp/D+
   '; premium '+amt(q*v)+basis+'.');
 }
 function putSize(k,budget){
  if(k<=0)return 0;
  return p.lots==='listed'?Math.floor(budget/k/100+EPS)*100:budget/k;
 }
 function renewPut(d,old){
  if(!putRoll||d>=Y)return;
  const s=path[d],m=d/D;
  if(putRoll.below!==null&&s>=putRoll.below){
   say(d,'Put sleeve '+old.sleeve+' keeps cash. M'+m+' spot must be below '+amt(putRoll.below)+' to roll.');
   return;
  }
  const term=Math.min(putRoll.term,cappedPutRoll?optionMonthsRemaining(d):MONTHS-m),k=s*putRoll.strike/100;
  if(term<=0)return;
  const q=Math.min(old.q,putSize(k,Math.min(sleeve,Math.max(0,free))));
  if(q<=0){
   fundingBlocked=true;
   say(d,'Put sleeve '+old.sleeve+' keeps cash. One contract exceeds its available sleeve cash.');
   return;
  }
  rolls++;
  openOption(d,'put',k,term,q,'',old.sleeve);
 }
 function callWrite(d,term=terms.tenor){
  const q=p.lots==='listed'?Math.floor((shares+EPS)/100)*100:shares;
  const entry=d===0?entryQuote:null;
  openOption(d,'call',entry?.strike??path[d]*terms.strike/100,entry?.months??term,q,'call'+n,null,entry);
  callWait=null;callWrites++;
 }
 function buyCovered(d,reentry){
  const s=path[d],lot=p.lots==='listed'?100:1;
  const q=s>0?Math.floor((free+EPS)/(s*lot))*lot:0;
  if(!q){
   if(s>0)fundingBlocked=true;
   say(d,s<=0?'Keep cash. The modeled close must be positive to buy shares.':'Keep cash. Insufficient funds for one '+lot+'-share lot.');
   return false;
  }
  buy(q,s);free-=q*s;
  say(d,(reentry?'Rebuy ':'Buy ')+units(q)+' shares at '+amt(s)+'. Share cost reset to '+amt(s)+'.');
  if(reentry)callRebuys++;
  callWrite(d);
  return true;
 }
 function observeCovered(d,assignedToday){
  if(shares>0){
   const cost=basis/shares;
   if(path[d]>0&&(terms.rewriteAboveCost==='off'||path[d]>cost*(1+1e-12)))callWrite(d);
   else{
    callWait='cost';
    say(d,'Pause call writing. Spot must be above share cost '+amt(cost)+'. Check next monthly close.');
   }
  }else if(callWait==='rebuy'){
   const allowed=spec.fastRebuy?path[d]<rolloverLevel:path[d]<=rolloverLevel;
   if((!assignedToday||spec.fastRebuy)&&allowed&&buyCovered(d,true))return;
   say(d,'Hold cash. Check the next monthly close for spot '+(spec.fastRebuy?'below ':'at or below ')+amt(rolloverLevel)+'.');
  }
 }
 if(['stock','dec'].includes(kind)){
  const q=Math.floor((C*(terms.allocation??100)/100)/S0+EPS);
  if(spec.stockAction==='sell'){
   seedShares(q);
   if(shares>0){
    sell(shares,path[0],false);
    say(0,'Sell all '+units(q)+' shares at the trade-day close of '+quote(path[0])+'.');
   }
  }else{
   buy(q,S0);free-=q*S0;
   say(0,'Buy '+units(q)+' shares at '+amt(S0)+'.');
  }
 }
 if(kind==='call'&&!buyCovered(0,false))callWait='size';
 if(kind==='put'){
  const k=entryQuote?.strike??S0*terms.strike/100,q=putSize(k,sleeve);
  if(entryQuote)openOption(0,'put',k,entryQuote.months,q,'',1,entryQuote);
  else if(singlePutTerm)openOption(0,'put',k,singlePutTerm,q,'put'+n+'_'+singlePutTerm,1);
  else for(let m=1;m<=terms.sleeves;m++)openOption(0,'put',k,m,q,'put'+n+'_'+m,m);
  if(!q){
   fundingBlocked=true;
   say(0,(singlePutTerm?'Starting capital is':'Each sleeve is')+' smaller than one standard contract. All cash held.');
  }
 }
 if(kind==='acc'){startAcc(0,C,false);settleAcc(0);reviewAccRollover(0);}
 if(kind==='dec'){startDec(0);settleDec(0);}
 if(paired){
  const startingShares=terms.coreShares??Math.floor(C*(terms.allocation??0)/(100*S0)+EPS);
  seedShares(Math.min(startingShares,Math.floor(C/S0+EPS)));
  reviewPair(0);
 }
 function record(d){
  const s=path[d],m=d/D;
  if(kind==='cash'){
   const income=terms.rate===null?C*Math.expm1(Math.log1p(p.cashRate/100)*m/12):C*(terms.rate/100)*m/12;
   snapshots.push({nav:C+income,pnl:income,free:C+income,shares:0,equity:0,basis:0,reserve:0,mark:0,rawMark:0,entryAdjustment:0,
    core:C+income,real:0,unreal:0,interest:income,premium:0,realOpt:0,open:0,nextOption:null,committedShares:0,
    rolls:0,assigned:0,purchased:0,delivered:0,stockProceeds:0,firstKO:null,pending:null,active:null,
    shareCost:0,callWait:null,callWrites:0,callRebuys:0});return;
  }
  const primary=kind==='dec'?decTicket:ticket;
  const overlay=spec.decOverlay||paired?decTicket:null;
  const valuation=positionValuation(primary,oc,s,d,p,overlay);
  const core=free+reserve+shares*s,nav=core+valuation.mark;
  const nextOption=oc.reduce((next,o)=>next===null||o.exp<next.exp?o:next,null);
  snapshots.push({nav,pnl:nav-C,free,shares,equity:shares*s,basis,reserve,...valuation,core,real,unreal:shares*s-basis,
   interest,premium:received,realOpt:usedPremium,open:oc.length,nextOption:nextOption?{...nextOption}:null,decWait,
   committedShares:primary?primary.q*primary.term-primary.paid:0,rolls,assigned:assignments,
   decOpened,overlay:overlay?{...overlay}:null,
   purchased,delivered,stockProceeds,firstKO,shareCost:shares?basis/shares:0,callWait,callWrites,callRebuys,
   pending:pending?{...pending}:null,active:primary?{...primary}:null,
   structureBlock:kind==='dec'?blocked.dec:blocked.acc,overlayBlock:spec.decOverlay||paired?blocked.dec:null,
   decCommittedShares:overlay?overlay.q*overlay.term-overlay.paid:0,
   pairShortfall:pairState.shortfall,pairTenorMismatch:pairState.tenorMismatch,accOpened:pairState.accOpened,
   marketSold:pairState.marketSold,closeoutCash:pairState.closeoutCash,fundingBlocked});
 }
 if(kind==='cash'){
  if(includeMonthly)for(let d=0;d<end;d+=D)record(d);
  record(end);
  return {snapshot:snapshots.at(-1),snapshots,events,legs,pending};
 }
 if(includeMonthly&&end>0)record(0);
 for(let d=1;d<=end;d++){
  const inc=Math.max(0,free)*freeDaily+reserve*reservedDaily;free+=inc;interest+=inc;
  if(d===Y)decWait=false;
  if(decWait&&d<Y&&path[d]>decReopen*(1+1e-12)&&startDec(d))decWait=false;
  settleAcc(d);
  const decClosed=settleDec(d);
  reviewAccRollover(d);
  if(spec.decOverlay&&!decTicket&&!decClosed&&d<Y&&path[d]>terms.overlayAbove&&
     shares*path[d]>=terms.overlayMinimum&&shares>=decTerms.tenor&&startDec(d))settleDec(d);
  if(paired)reviewPair(d);
  if(kind==='dca'&&d%D===0)dcaBuy(d);
  const expired=oc.filter(o=>o.exp===d);
  let assignedToday=false,callExpiredUnassigned=false;
  const unassignedPuts=[];
  for(const o of expired){
   oc.splice(oc.indexOf(o),1);
   const exercised=o.typ==='put'?path[d]<o.k*(1-1e-12):path[d]>o.k*(1+1e-12);
   usedPremium+=o.v*o.q;
   if(o.typ==='put'){
    reserve-=o.q*o.k;
    if(exercised){buy(o.q,o.k);assignments++;}
    else{free+=o.q*o.k;unassignedPuts.push(o);}
   }
   else if(exercised){sell(o.q,o.k);assignments++;assignedToday=true;callWait=spec.plain?null:'rebuy';}
   else callExpiredUnassigned=true;
   say(d,(o.typ==='put'?'put sleeve '+o.sleeve:o.typ)+' expiry · '+(exercised?'assigned '+units(o.q)+' shares at '+amt(o.k):'expired without assignment')+'.');
  }
  for(const old of unassignedPuts)renewPut(d,old);
  if(Math.abs(reserve)<EPS)reserve=0;
  if(kind==='call'&&spec.plain&&callExpiredUnassigned&&shares>0&&path[d]>0){
   const term=Math.min(terms.tenor,optionMonthsRemaining(d));
   if(term>0){rolls++;callWrite(d,term);}
  }
  if(kind==='call'&&!spec.plain&&d%D===0&&d<Y&&!oc.length)observeCovered(d,assignedToday);
  if(includeMonthly&&d%D===0&&d<end)record(d);
 }
 record(end);
 return {snapshot:snapshots.at(-1),snapshots,events,legs,pending};
}
