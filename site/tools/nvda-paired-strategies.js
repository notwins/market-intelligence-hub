'use strict';

const pairedAccPresets = ['acc120','acc110'];
const pairedDecPresets = ['dec110short','dec105','dec110'];
const pairedPresets = [
 {id:'pair-buy-first',name:'Buy first, sell into a rally',mode:'ACCU → DECU',sellAbove:180},
 {id:'pair-sell-first',name:'Sell first, reload lower',mode:'DECU → ACCU',decPreset:'dec105',allocation:100,buyBelow:135},
 {id:'pair-range',name:'Matched range pair',mode:'Parallel',pairRatio:1},
 {id:'pair-core',name:'Keep a core holding',mode:'Core holdings',coreShares:750,maxShares:2000,buyBelow:150,sellAbove:160},
 {id:'pair-overlay',name:'DECU over an active ACCU',mode:'DECU overlay',sellAbove:160,overlayMinimum:null},
 {id:'pair-retrace',name:'Re-enter after a retracement',mode:'Retracement',decPreset:'dec105',buyBelow:150,sellAbove:165,retracePct:10},
 {id:'pair-earnings',name:'Wait until after earnings',mode:'Earnings filter',allocation:40,buyBandLow:145,buyBelow:155,sellAbove:165,sellBandHigh:180,earningsDay:42},
 {id:'pair-offset',name:'Accumulate with a partial sale offset',mode:'Parallel',pairRatio:2},
 {id:'pair-volatility',name:'Switch by realised volatility',mode:'Volatility filter',allocation:40,buyBelow:150,sellAbove:165,buyVol:40,sellVol:60},
 {id:'pair-quarter',name:'Alternate by quarter',mode:'Quarterly review',buyBelow:150,sellAbove:165}
].map(preset=>({...preset,type:'pair'}));

const pairedControlKeys = [
 'allocation','pairRatio','coreShares','maxShares','buyBandLow','buyBelow','sellAbove','sellBandHigh',
 'overlayMinimum','retracePct','earningsDay','buyVol','sellVol'
];

function pairedPreset(spec){
 return pairedPresets.find(item=>item.id===(spec.template??spec.id));
}

function pairedTerms(spec,p){
 const preset=pairedPreset(spec),edit=p.strategyEdits?.[spec.id]??{};
 const accPreset=pairedAccPresets.includes(edit.accPreset)?edit.accPreset:'acc120';
 const decChoices=preset.pairRatio?['dec110']:pairedDecPresets;
 const decPreset=decChoices.includes(edit.decPreset)?edit.decPreset:preset.decPreset??decChoices[0];
 const acc=strategyTerms(builtInSpecs.find(item=>item.id===accPreset),p);
 const dec=strategyTerms(builtInSpecs.find(item=>item.id===decPreset),p);
 const controls=Object.fromEntries(pairedControlKeys.filter(key=>Object.hasOwn(preset,key))
  .map(key=>[key,edit[key]??preset[key]]));
 if(controls.overlayMinimum===null)controls.overlayMinimum=p.decOverlayMin;
 return {mode:preset.mode,accPreset,decPreset,strike:acc.strike,ko:acc.ko,gm:acc.gm,tenor:acc.tenor,
  minimum:acc.minimum,snQuote:acc.snQuote,decStrike:dec.strike,decKO:dec.ko,decGM:dec.gm,decTenor:dec.tenor,
  decMinimum:dec.minimum,...controls};
}

function pairedStrategyName(spec,t,price){
 switch(spec.template??spec.id){
  case 'pair-buy-first':return 'Accu at entry | Decu ≥'+price(t.sellAbove)+' after KO settlement';
  case 'pair-sell-first':return 'Decu at entry | Accu ≤'+price(t.buyBelow)+' after settlement';
  case 'pair-range':
  case 'pair-offset':return 'Accu + Decu at entry | '+t.pairRatio+':1 shares';
  case 'pair-core':return 'Accu ≤'+price(t.buyBelow)+' | Decu ≥'+price(t.sellAbove)+', keep '+t.coreShares.toLocaleString('en-US')+' shares';
  case 'pair-overlay':return 'Accu at entry | Add Decu at month-end ≥'+price(t.sellAbove);
  case 'pair-retrace':return 'Accu at entry → Decu ≥'+price(t.sellAbove)+' → Accu on '+t.retracePct+'% dip ≤'+price(t.buyBelow);
  case 'pair-earnings':return 'After earnings | Accu '+price(t.buyBandLow)+'–'+price(t.buyBelow)+' / Decu '+price(t.sellAbove)+'–'+price(t.sellBandHigh);
  case 'pair-volatility':return 'Weekly | Accu ≤'+price(t.buyBelow)+' + vol ≤'+t.buyVol+'% / Decu ≥'+price(t.sellAbove)+' + vol ≥'+t.sellVol+'%';
  case 'pair-quarter':return 'Accu M0/M6 ≤'+price(t.buyBelow)+' | Decu M3/M9 ≥'+price(t.sellAbove);
 }
}

function pairedRuleLines(spec,t,total=optionQuoteMoney,format=display=>display){
 const value=(key,suffix='')=>format(t[key]+suffix,key);
 const money=key=>format(optionQuoteMoney(t[key]),key);
 switch(spec.template??spec.id){
  case 'pair-buy-first':return ['ACCU at entry. After KO settlement,', 'DECU on a later close ≥ '+money('sellAbove')+'.'];
  case 'pair-sell-first':return ['DECU at entry · '+value('allocation','%')+' in shares.',
   'After settlement, ACCU on a later close ≤ '+money('buyBelow')+'.'];
  case 'pair-range':
  case 'pair-offset':return ['Open both · '+value('pairRatio',':1')+' ACCU to DECU per fixing.',
   'Match tenors · fund both minimums · independent KOs.'];
  case 'pair-core':return ['ACCU ≤ '+money('buyBelow')+' · cap '+value('maxShares')+' shares incl. buys.',
   'DECU ≥ '+money('sellAbove')+' · use settled shares above '+value('coreShares')+'.'];
  case 'pair-overlay':return ['ACCU at entry · one DECU during ACCU life.',
   'Check at month-end · spot ≥ '+money('sellAbove')+' · holdings ≥ '+format(total(t.overlayMinimum),'overlayMinimum')+'.'];
  case 'pair-retrace':return ['ACCU at entry. After settlement, DECU ≥ '+money('sellAbove')+'.',
   'After DECU settles, ACCU ≤ '+money('buyBelow')+'.',
   'Require a '+value('retracePct','%')+' pullback from the peak since DECU entry.'];
  case 'pair-earnings':return ['Start '+value('allocation','%')+' in shares · earnings day '+value('earningsDay')+' then every '+format('63','earningsCycle')+'.',
   'Two eligible closes after earnings in the relevant range.',
   'ACCU '+money('buyBandLow')+'–'+money('buyBelow')+' · DECU '+money('sellAbove')+'–'+money('sellBandHigh')+'.'];
  case 'pair-volatility':return ['Start '+value('allocation','%')+' in shares · review weekly.',
   'ACCU ≤ '+money('buyBelow')+' and realised vol ≤ '+value('buyVol','%')+'.',
   'DECU ≥ '+money('sellAbove')+' and realised vol ≥ '+value('sellVol','%')+'.'];
  case 'pair-quarter':return ['ACCU entry / '+format('M6','accReview')+' close ≤ '+money('buyBelow')+'.',
   'DECU '+format('M3 / M9','decReview')+' close ≥ '+money('sellAbove')+'.',
   'Skip while either leg is open.'];
 }
}

function pairedRule(spec,t,total){
 return pairedRuleLines(spec,t,total).join(' ');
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
   if(s.acc&&!s.decOpened&&d%D===0&&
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
   if(d%(2*quarter)===0&&close<=t.buyBelow)return 'acc';
   if(d%(2*quarter)===quarter&&close>=t.sellAbove)return 'dec';
   break;
  }
 }
 return null;
}
