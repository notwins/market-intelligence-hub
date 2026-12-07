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
 {id:'pair-quarter',name:'Alternate by quarter',mode:'Quarterly review',buyBelow:150,sellAbove:165},
 ...[
  [170,180,45,null],
  [160,185,55,null],
  [175,175,55,null],
  [165,175,30,200]
 ].map(([buyBelow,sellAbove,sellGain,exitAbove])=>({
  id:'pair-ko-'+buyBelow+'-'+sellAbove,mode:'KO, range and full exit',accPreset:'accPlain115',decPreset:'dec105',
  buyBelow,sellAbove,decGain:10,sellGain,exitAbove,lookbackDays:10
 }))
].map(preset=>({...preset,type:'pair'}));

const pairedControlKeys = [
 'allocation','pairRatio','coreShares','maxShares','buyBandLow','buyBelow','sellAbove','sellBandHigh',
 'overlayMinimum','retracePct','earningsDay','buyVol','sellVol','decGain','sellGain','exitAbove','lookbackDays'
];

function pairedPreset(spec){
 return pairedPresets.find(item=>item.id===(spec.template??spec.id));
}

function pairedTerms(spec,p){
 const preset=pairedPreset(spec),edit=p.strategyEdits?.[spec.id]??{};
 const fixedLegs=Boolean(preset.lookbackDays);
 const accPreset=fixedLegs?preset.accPreset:pairedAccPresets.includes(edit.accPreset)?edit.accPreset:'acc120';
 const decChoices=preset.pairRatio?['dec110']:pairedDecPresets;
 const decPreset=!fixedLegs&&decChoices.includes(edit.decPreset)?edit.decPreset:preset.decPreset??decChoices[0];
 const acc=strategyTerms(builtInSpecs.find(item=>item.id===accPreset),p);
 const dec=strategyTerms(builtInSpecs.find(item=>item.id===decPreset),p);
 const controls=Object.fromEntries(pairedControlKeys.filter(key=>Object.hasOwn(preset,key))
  .map(key=>[key,key==='exitAbove'&&Object.hasOwn(edit,key)?edit[key]:edit[key]??preset[key]]));
 if(controls.overlayMinimum===null)controls.overlayMinimum=p.decOverlayMin;
 return {mode:preset.mode,accPreset,decPreset,strike:acc.strike,rollStrike:acc.strike,ko:acc.ko,gm:acc.gm,tenor:acc.tenor,
  minimum:acc.minimum,snQuote:acc.snQuote,decStrike:dec.strike,decKO:dec.ko,decGM:dec.gm,decTenor:dec.tenor,
  decMinimum:dec.minimum,...controls};
}

function pairedStrategyName(spec,t,price){
 if(t.lookbackDays)return 'Roll KO ACCU below '+price(t.buyBelow)+' | DECU above '+price(t.sellAbove)+
  ' | Sell at +'+t.sellGain+'%'+(t.exitAbove===null?'':' and above '+price(t.exitAbove));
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

function combinationRuleClauses(spec,t,format=display=>display){
 if(spec.type!=='pair'||!t.lookbackDays)return null;
 const lookback=t.lookbackDays===10?'2-Week':t.lookbackDays+'-Close';
 const value=(key,suffix='')=>format(t[key]+suffix,key);
 const price=key=>format(optionQuoteMoney(t[key]),key);
 const accAction='Run ACCU '+t.ko+'ko '+t.strike+'s';
 const decAction='Run DECU '+t.decStrike+
  (t.decStrike===105&&t.decGM===3&&t.decTenor===9?'':' '+t.decGM+'/'+t.decTenor);
 return [
  {conditions:['At Entry'],action:accAction,type:'acc'},
  {conditions:['ACCU Knocked Out','Later Eligible Close','Price Below '+price('buyBelow'),format(lookback+' Low','lookbackDays')],action:accAction,type:'acc'},
  {conditions:['Price Above '+price('sellAbove'),format(lookback+' High','lookbackDays'),
   'Spot at Least '+value('decGain','%')+' Above Cost','No Active DECU','Shares Cover the Ticket'],action:decAction,type:'dec'},
  {conditions:['Shares Held',...(t.exitAbove===null?[]:['Price Above '+price('exitAbove')]),
   'Spot at Least '+value('sellGain','%')+' Above Cost'],action:'Sell All Shares',type:'sell'}
 ];
}

function pairedRuleLines(spec,t,total=optionQuoteMoney,format=display=>display,run=display=>display){
 const combination=combinationRuleClauses(spec,t,format);
 if(combination)return combination.map(({conditions,action,type})=>
  '(IF) '+conditions.join(' (&) ')+' (THEN) '+(type==='sell'?run(action,type):'Run '+run(action.slice(4),type)));
 const value=(key,suffix='')=>format(t[key]+suffix,key);
 const money=key=>format(optionQuoteMoney(t[key]),key);
 const clause=(conditions,action)=>'(IF) '+conditions.join(' (&) ')+' (THEN) '+action;
 const acc='Run '+run('ACCU '+t.ko+'ko '+t.strike+'s','acc');
 const dec='Run '+run('DECU '+t.decStrike+
  (t.decStrike===105&&t.decGM===3&&t.decTenor===9?'':' '+t.decGM+'/'+t.decTenor),'dec');
 const buy='Run '+run('Buy Shares','buy');
 const funded='ticket is funded';
 switch(spec.template??spec.id){
  case 'pair-buy-first':return [clause(['At entry',funded],acc),
   clause(['ACCU knocked out and settled','later close ≥ '+money('sellAbove'),'no DECU opened yet','shares cover the ticket'],dec)];
  case 'pair-sell-first':return [clause(['At entry'],buy+' with '+value('allocation','%')+' of capital, then '+dec),
   clause(['DECU settled','later close ≤ '+money('buyBelow'),'no ACCU opened yet',funded],acc)];
  case 'pair-range':
  case 'pair-offset':return [clause(['At entry','matching tenors','fund both ticket minimums'],buy+' to cover the DECU, then '+acc+' and '+dec+
   ' at '+value('pairRatio',':1')+' shares per fixing. Each leg has its own KO.')];
  case 'pair-core':return [clause(['At entry'],buy+' for '+value('coreShares')+' core shares, subject to capital'),
   clause(['No ACCU open','close ≤ '+money('buyBelow'),'room under the '+value('maxShares')+'-share cap',funded],acc),
   clause(['No DECU open','close ≥ '+money('sellAbove'),'eligible shares held above the '+value('coreShares')+'-share core'],dec)];
  case 'pair-overlay':return [clause(['At entry',funded],acc),
   clause(['ACCU is active','month-end close ≥ '+money('sellAbove'),'holdings value ≥ '+format(total(t.overlayMinimum),'overlayMinimum'),
    'no earlier DECU opened'],dec)];
  case 'pair-retrace':return [clause(['At entry',funded],acc),
   clause(['ACCU settled','later close ≥ '+money('sellAbove'),'no earlier DECU opened','shares cover the ticket'],dec),
   clause(['DECU settled','later close ≤ '+money('buyBelow'),'at least '+value('retracePct','%')+' below the peak since DECU entry',
    'only the opening ACCU has been booked',funded],acc)];
  case 'pair-earnings':{
   const timing='Two eligible closes after earnings, first on day '+value('earningsDay')+' and every '+format('63','earningsCycle')+' trading days';
   return [clause(['At entry'],buy+' with '+value('allocation','%')+' of capital'),
    clause([timing,'no active ticket','both closes within '+money('buyBandLow')+'–'+money('buyBelow'),funded],acc),
    clause([timing,'no active ticket','both closes within '+money('sellAbove')+'–'+money('sellBandHigh'),'shares cover the ticket'],dec)];
  }
  case 'pair-volatility':return [clause(['At entry'],buy+' with '+value('allocation','%')+' of capital'),
   clause(['Weekly review with 20 daily returns','no active ticket','close ≤ '+money('buyBelow'),'realised vol ≤ '+value('buyVol','%'),funded],acc),
   clause(['Weekly review with 20 daily returns','no active ticket','close ≥ '+money('sellAbove'),'realised vol ≥ '+value('sellVol','%'),
    'shares cover the ticket'],dec)];
  case 'pair-quarter':return [clause(['At entry','close ≤ '+money('buyBelow'),funded],acc),
   clause([format('M6','accReview'),'no active ticket','close ≤ '+money('buyBelow'),funded],acc),
   ...['M3','M9'].map(month=>clause([format(month,'decReview'),'no active ticket','close ≥ '+money('sellAbove'),'shares cover the ticket'],dec))];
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
 if(t.lookbackDays){
  if(d===0)return 'acc';
  const cost=s.shares>0?s.basis/s.shares:null;
  if(cost!==null&&close+EPS>=cost*(1+t.sellGain/100)&&(t.exitAbove===null||close>t.exitAbove))return 'sell';
  if(d>=Y||d+1<t.lookbackDays)return null;
  const previous=path.slice(d-t.lookbackDays+1,d);
  if(!s.acc&&s.rollEnabled&&s.accKO!==null&&s.accKO===s.lastAccEnd&&d>s.accKO&&d>=s.accKO+s.rollLag&&
     close<t.buyBelow&&previous.every(price=>close<=price))return 'acc';
  if(!s.dec&&d>s.lastDecEnd&&cost!==null&&close>t.sellAbove&&close+EPS>=cost*(1+t.decGain/100)&&
     previous.every(price=>close>=price))return 'dec';
  return null;
 }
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
