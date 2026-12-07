'use strict';

const pairedPresets = [
 {id:'pair-buy-first',name:'Buy first, sell into a rally',sellAbove:180},
 {id:'pair-sell-first',name:'Sell first, reload lower',allocation:100,buyBelow:135},
 {id:'pair-range',name:'Matched range pair',pairRatio:1},
 {id:'pair-core',name:'Keep a core holding',coreShares:750,maxShares:2000,buyBelow:150,sellAbove:160},
 {id:'pair-overlay',name:'Short DECU over a long ACCU',sellAbove:160,overlayMinimum:null},
 {id:'pair-retrace',name:'Re-enter after a retracement',buyBelow:150,sellAbove:165,retracePct:10},
 {id:'pair-earnings',name:'Wait until after earnings',allocation:40,buyBandLow:145,buyBelow:155,sellAbove:165,sellBandHigh:180,earningsDay:42},
 {id:'pair-offset',name:'Accumulate with a partial sale offset',pairRatio:2},
 {id:'pair-volatility',name:'Switch by realised volatility',allocation:40,buyBelow:150,sellAbove:165,buyVol:40,sellVol:60},
 {id:'pair-quarter',name:'Alternate by quarter',tenor:3,buyBelow:150,sellAbove:165}
].map(preset=>({...preset,type:'pair'}));

const pairedControlKeys = [
 'allocation','pairRatio','coreShares','maxShares','buyBandLow','buyBelow','sellAbove','sellBandHigh',
 'overlayMinimum','retracePct','earningsDay','buyVol','sellVol'
];

function pairedBaseTerms(spec,p){
 const preset=pairedPresets.find(item=>item.id===(spec.template??spec.id));
 const pair=Boolean(preset.pairRatio);
 const values=Object.fromEntries(pairedControlKeys.filter(key=>Object.hasOwn(preset,key)).map(key=>[key,preset[key]]));
 if(Object.hasOwn(values,'overlayMinimum'))values.overlayMinimum=p.decOverlayMin;
 return {strike:p.accStrike,ko:p.accKO120,gm:p.accGM120,tenor:preset.tenor??p.accTerm,
  minimum:p.minTicket,decStrike:pair?115:110,decKO:90,decGM:1,decTenor:3,decMinimum:p.minTicket,...values};
}

function pairedRule(spec,t){
 const money=value=>optionQuoteMoney(value);
 switch(spec.template??spec.id){
  case 'pair-buy-first':return 'Open ACCU at entry. After its KO settlement, open one covered DECU on a later close at or above '+money(t.sellAbove)+'.';
  case 'pair-sell-first':return 'Start with '+t.allocation+'% of capital in shares and open covered DECU. After it settles, open one ACCU on a later close at or below '+money(t.buyBelow)+'.';
  case 'pair-range':
  case 'pair-offset':return 'Open both together at '+t.pairRatio+':1 ACCU to DECU shares per fixing, same tenor and independent KOs. Size to both minimums. Skip the pair if cash and shares cannot be funded.';
  case 'pair-core':return 'Start with up to '+t.coreShares+' core shares. Buy at or below '+money(t.buyBelow)+' up to '+t.maxShares+' shares including outstanding buys. Sell at or above '+money(t.sellAbove)+' only from settled shares above the core.';
  case 'pair-overlay':return 'Open ACCU at entry. Add one DECU on a month-end close at or above '+money(t.sellAbove)+' during ACCU life if settled holdings reach '+money(t.overlayMinimum)+' and settlement fits within M12.';
  case 'pair-retrace':return 'Open ACCU at entry. After settlement, sell at or above '+money(t.sellAbove)+'. After DECU settles, reopen ACCU once at or below '+money(t.buyBelow)+' and at least '+t.retracePct+'% below the peak since DECU entry.';
  case 'pair-earnings':return 'Start with '+t.allocation+'% in shares. Model earnings from day '+t.earningsDay+' every 63 sessions. Wait for two eligible closes in '+money(t.buyBandLow)+'–'+money(t.buyBelow)+' for ACCU or '+money(t.sellAbove)+'–'+money(t.sellBandHigh)+' for DECU.';
  case 'pair-volatility':return 'Start with '+t.allocation+'% in shares. Review weekly. ACCU at or below '+money(t.buyBelow)+' and realised vol ≤'+t.buyVol+'%. DECU at or above '+money(t.sellAbove)+' and vol ≥'+t.sellVol+'%.';
  case 'pair-quarter':return 'Review ACCU at entry and M6 close (opening M7) at or below '+money(t.buyBelow)+'. Review DECU at M3 and M9 closes (opening M4/M10) at or above '+money(t.sellAbove)+'. Each ticket must mature by the next review.';
 }
}

function pairedVolatility(path,d){
 const changes=Array.from({length:20},(_,i)=>Math.log(path[d-i]/path[d-i-1]));
 const average=changes.reduce((sum,value)=>sum+value,0)/20;
 return 100*Math.sqrt(252*changes.reduce((sum,value)=>sum+(value-average)**2,0)/19);
}

function pairedSignal(spec,t,path,d,s){
 const close=path[d],last=Math.max(s.lastAccEnd,s.lastDecEnd);
 const idle=!s.acc&&!s.dec&&d>last;
 switch(spec.template??spec.id){
  case 'pair-buy-first':
   if(d===0)return 'acc';
   if(idle&&s.accKO!==null&&!s.decOpened&&close>=t.sellAbove)return 'dec';
   break;
  case 'pair-sell-first':
   if(d===0)return 'dec';
   if(idle&&s.decOpened&&!s.accOpened&&close<=t.buyBelow)return 'acc';
   break;
  case 'pair-range':
  case 'pair-offset':
   if(d===0)return 'both';
   break;
  case 'pair-core':
   if(!s.acc&&d>s.lastAccEnd&&close<=t.buyBelow)return 'acc';
   if(!s.dec&&d>s.lastDecEnd&&close>=t.sellAbove)return 'dec';
   break;
  case 'pair-overlay':
   if(d===0)return 'acc';
   if(s.acc&&!s.decOpened&&d%D===0&&d+t.decTenor*D<=Y&&
      close>=t.sellAbove&&s.shares*close>=t.overlayMinimum)return 'dec';
   break;
  case 'pair-retrace':
   if(d===0)return 'acc';
   if(idle&&!s.decOpened&&s.accOpened&&close>=t.sellAbove)return 'dec';
   if(idle&&s.decOpened&&s.accOpened===1&&close<=t.buyBelow&&close<=s.peak*(1-t.retracePct/100)+EPS)return 'acc';
   break;
  case 'pair-earnings':{
   const since=d-t.earningsDay,withinCycle=since%63;
   if(!idle||since<3||withinCycle<3||withinCycle>=58)break;
   // The prior close must also be outside the blackout and after this earnings event.
   const previous=path[d-1];
   if([previous,close].every(value=>value>=t.buyBandLow&&value<=t.buyBelow))return 'acc';
   if([previous,close].every(value=>value>=t.sellAbove&&value<=t.sellBandHigh))return 'dec';
   break;
  }
  case 'pair-volatility':{
   if(!idle||d<20||d%5!==0)break;
   const vol=pairedVolatility(path,d);
   if(close<=t.buyBelow&&vol<=t.buyVol)return 'acc';
   if(close>=t.sellAbove&&vol>=t.sellVol)return 'dec';
   break;
  }
  case 'pair-quarter':{
   const quarter=3*D;
   if(s.acc||s.dec||d%quarter!==0)break;
   if(d%(2*quarter)===0&&close<=t.buyBelow&&t.tenor<=3)return 'acc';
   if(d%(2*quarter)===quarter&&close>=t.sellAbove&&t.decTenor<=3)return 'dec';
   break;
  }
 }
 return null;
}
