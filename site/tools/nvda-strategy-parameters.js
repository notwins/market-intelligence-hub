'use strict';

const parameterTypes = {cash:'Cash',stock:'Buy & hold',dca:'DCA',call:'Covered calls',put:'Cash-secured puts',acc:'Accumulators',dec:'Decumulators',pair:'Accu + Decu'};
const parameterNumber = (label,min,max,step=1,optional=false) => ({label,min,max,step,optional});
const parameterChoice = (label,choices) => ({label,choices});
const parameterPrice = label => parameterNumber(label,1,20000,1,true);
const parameterOnOff = label => parameterChoice(label,{on:'On',off:'Off'});
const parameterMoney = label => parameterNumber(label,0,1000000000,1,true);
const parameterPercent = label => parameterNumber(label,1,300,.1);
const parameterMonth = label => parameterNumber(label,1,12);
const parameterFields = {
 rate:parameterNumber('Cash rate (% p.a.)',0,100,.1,true),
 allocation:parameterNumber('Starting capital to invest (%)',0,100,.1),
 buyAbove:parameterPrice('Skip buying above (US$)'),
 sleevePct:parameterNumber('Monthly cash sleeve (%)',0,100,.01,true),
 strike:parameterNumber('Entry strike (% of spot)',1,300,.01),
 tenor:parameterMonth('Tenor (months)'),
 mode:parameterChoice('Trading rule',{
  plain:'Plain',monthly:'Monthly rebuy',fast:'Fast rebuy',roll:'Roll on eligibility',overlay:'Decumulator overlay',retrace:'Retracement roll'
 }),
 ceiling:parameterPrice('Rebuy / rollover price (US$)'),
 rewriteAboveCost:parameterOnOff('Rewrite only above share cost'),
 sleeves:parameterMonth('Monthly expiries'),
 rollTenor:parameterMonth('Rollover tenor (months)'),
 rollStrike:parameterPercent('Rollover strike (% of spot)'),
 ko:parameterPercent('Knock-out (% of entry spot)'),
 gm:parameterNumber('Guaranteed months',0,12),
 minimum:parameterMoney('Minimum ticket (US$)'),
 useCeiling:parameterChoice('Rollover ceiling',{on:'Apply',off:'Off'}),
 retracePct:parameterNumber('Retracement from peak (%)',1,99,.1),
 overlayAbove:parameterNumber('Overlay spot above (US$)',1,20000,1),
 overlayMinimum:parameterMoney('Overlay holdings minimum (US$)'),
 overlayPreset:parameterChoice('Overlay strategy',{
  dec110:'Decu 110% / 90% · 3/12M',dec105:'Decu 105% / 90% · 3/9M',dec110short:'Decu 110% / 90% · 1/9M'
 }),
 reopen:parameterOnOff('Reopen after KO'),
 reopenAbove:parameterPrice('Reopen above (US$)'),
 accPreset:parameterChoice('ACCU preset',{acc120:'Accumulator · 120% KO',acc110:'Accumulator · 110% KO'}),
 decPreset:parameterChoice('DECU preset',{
  dec110short:'Decumulator · 110%/90% · 1/9',
  dec105:'Decumulator · 105%/90% · 3/9',
  dec110:'Decumulator · 110%/90% · 3/12'
 }),
 pairRatio:parameterNumber('ACCU shares per DECU share',1,10),
 coreShares:parameterNumber('Core shares to keep',0,10000000),
 maxShares:parameterNumber('Maximum NVDA shares',1,10000000),
 buyBandLow:parameterNumber('ACCU entry range floor (US$)',1,20000,.01),
 buyBelow:parameterNumber('ACCU price threshold (US$)',1,20000,.01),
 sellAbove:parameterNumber('DECU price threshold (US$)',1,20000,.01),
 sellBandHigh:parameterNumber('DECU entry range ceiling (US$)',1,20000,.01),
 earningsDay:parameterNumber('First modeled earnings day',1,252),
 buyVol:parameterNumber('Maximum ACCU realised vol (%)',0,300,.1),
 sellVol:parameterNumber('Minimum DECU realised vol (%)',0,300,.1),
 lookbackDays:parameterNumber('High/low lookback (trading closes)',2,252),
 decGain:parameterNumber('DECU premium to share cost (%)',0,1000,.1),
 sellGain:parameterNumber('Sell-all gain above share cost (%)',0,1000,.1),
 exitAbove:parameterNumber('Sell-all minimum price (US$)',1,20000,.01,true)
};
const parameterColumns = {
 cash:['rate'],stock:['allocation'],dca:['buyAbove','sleevePct'],
 call:['mode','strike','tenor','ceiling','rewriteAboveCost'],
 put:['mode','strike','sleeves','tenor','rollTenor','rollStrike','ceiling'],
 acc:['mode','strike','ko','gm','tenor','minimum','rollStrike','ceiling','useCeiling','retracePct','overlayAbove','overlayMinimum','overlayPreset'],
 dec:['strike','ko','gm','tenor','minimum','reopen','reopenAbove'],
 pair:['accPreset','decPreset',...pairedControlKeys]
};
// Preserve validation for older saves. Paired legs take their terms from the selected rows.
const legacyPairFields = {
 strike:'strike',ko:'ko',gm:'gm',tenor:'tenor',minimum:'minimum',
 decStrike:'strike',decKO:'ko',decGM:'gm',decTenor:'tenor',decMinimum:'minimum'
};
const parameterFamily=type=>type==='pair'?'acc':type;
const modesForType = {call:['plain','monthly','fast'],put:['plain','roll'],acc:['plain','roll','overlay','retrace']};

const parameterGlobalFields = {
 spot:{...parameterNumber('Entry spot (US$)',1,10000),id:'spot'},
 tradeClose:parameterNumber('Trade-day close (US$)',1,20000,.01,true),
 capital:{...parameterNumber('Starting capital (US$)',100,1000000000,.01),id:'capital'},
 globalRollBelow:{...parameterNumber('Global rollover price (US$)',1,20000),id:'global-roll-below'},
 cashCarryRate:{...parameterNumber('Cash interest (% p.a.)',0,100,.1),id:'cash-carry-rate'},
 cashCarryEnabled:{...parameterOnOff('Cash interest'),id:'cash-carry-enabled',toggle:true},
 iv:{...parameterNumber('Entry and mark IV (%)',5,200,.5),id:'vol'},
 renewalIV:{...parameterNumber('Rollover IV (%)',5,200,.5),id:'renewal-vol'},
 rollEnabled:{...parameterOnOff('Accumulator rollovers'),id:'roll',toggle:true},
 rate:parameterNumber('Pricing rate (%)',0,30,.1),
 collRate:parameterNumber('Reserved put cash interest (%)',0,100,.1),
 minTicket:parameterNumber('Structure ticket minimum (US$)',0,1000000000),
 decOverlayMin:parameterNumber('Overlay holdings minimum (US$)',0,1000000000),
 monitor:parameterChoice('KO observation',{daily:'Daily close',monthly:'Month-end close'}),
 settlement:parameterChoice('Scheduled settlement',{1:'Monthly',2:'Every 2 months',3:'Every 3 months'}),
 lag:parameterNumber('Accumulator wait after KO (trading days)',0,252)
};
const parameterGlobalGroups = [
 ['Entry and sizing',['spot','capital']],
 ['Cash interest',['cashCarryRate','cashCarryEnabled']],
 ['Rebuy and rollover',['globalRollBelow','rollEnabled']],
 ['Structure minimums',['minTicket','decOverlayMin']],
 ['Simulation only',['tradeClose','iv','renewalIV','rate','collRate','monitor','settlement','lag']]
];
const parameterColumnGroups = [
 ['Trade setup',['mode','strike','tenor']],
 ['Cash and sizing',['rate','allocation','buyAbove','sleevePct','sleeves']],
 ['Structure terms',['ko','gm','minimum']],
 ['Rebuy and rollover',['ceiling','rewriteAboveCost','rollTenor','rollStrike','useCeiling','retracePct','reopen','reopenAbove']],
 ['Decumulator overlay',['overlayAbove','overlayMinimum','overlayPreset']],
 ['Paired presets',['accPreset','decPreset']],
 ['Paired entry rules',pairedControlKeys.filter(key=>!['allocation','overlayMinimum','retracePct'].includes(key))]
];
const usesAccumulatorCeiling=(spec,terms)=>spec.retrace||terms.useCeiling==='on';
const parameterImpacts = {
 spot:{
  columns:['strike','ko','reopenAbove','accPreset','decPreset'],
  note:'Sets the dollar value of percentage-based strikes and KO barriers. A selected option contract has a fixed entry strike. A blank decumulator reopen price uses entry spot when reopening is On.',
  applies:(key,spec,t)=>{
   if(key==='strike')return !t.optionQuote;
   if(key==='reopenAbove')return t.reopen==='on'&&t.reopenAbove===null;
   return true;
  }
 },
 capital:{
  columns:['allocation','sleevePct','sleeves'],
  note:'Changes the entry budget, monthly DCA budget and cash per put expiry. The percentages and expiry counts stay fixed.'
 },
 cashCarryRate:{
  columns:['rate'],
  note:'Only cash rows with a blank rate inherit this setting. The rate applies while Cash interest is On.',
  applies:(key,spec,t,p)=>t.rate===null&&p.cashCarryEnabled
 },
 cashCarryEnabled:{
  columns:['rate'],
  note:'Switches the rate on or off for cash rows with a blank rate. Explicit row rates are independent.',
  applies:(key,spec,t)=>t.rate===null
 },
 globalRollBelow:{
  columns:['ceiling'],
  note:'Changes inherited prices where the strategy uses a ceiling and supplies no price of its own. Monthly covered calls have a separate US$150 default.',
  applies:(key,spec,t,p)=>p.strategyEdits[spec.id]?.ceiling==null&&p[rolloverGroup(spec)]==null&&
   (spec.type!=='acc'||p.rollEnabled&&usesAccumulatorCeiling(spec,t))
 },
 rollEnabled:{
  columns:['mode','ceiling','rollStrike','useCeiling','retracePct','buyBelow'],
  note:'Controls accumulator re-entry after knock-out, including combinations with a high/low lookback.',
  applies:(key,spec,t)=>spec.type==='acc'&&!spec.plain&&(key!=='ceiling'||usesAccumulatorCeiling(spec,t))||
   spec.type==='pair'&&t.lookbackDays!==undefined&&key==='buyBelow'
 },
 minTicket:{
  columns:['minimum','accPreset','decPreset'],
  note:'Sets the minimum ticket for accumulator and decumulator rows with a blank minimum. An overlay uses the minimum from its selected decumulator row.',
  applies:(key,spec,t,p)=>p.strategyEdits[spec.type==='pair'?t[key]:spec.id]?.minimum==null
 },
 decOverlayMin:{
  columns:['overlayMinimum'],
  note:'Sets the minimum market value of shares needed to open a decumulator overlay where the overlay row leaves this field blank.',
  applies:(key,spec,t,p)=>p.strategyEdits[spec.id]?.overlayMinimum==null
 }
};
const modelParameterKeys=Object.keys(parameterGlobalFields).filter(key=>!parameterGlobalFields[key].id);
const maxCustomStrategies=12;

const optionQuoteMoney=number=>'$'+Number(number).toLocaleString('en-US',{maximumFractionDigits:4});
const optionQuoteContract=q=>optionQuoteMoney(q.strike)+' strike · '+q.months+'M modelled'+(q.expiry?' · Listed expiry '+q.expiry:'');
function optionQuoteLabel(q){
 if(q.basis==='theoretical')return 'Theoretical premium · Model IV';
 return q.basis.toUpperCase()+' '+optionQuoteMoney(q.premium)+'/share · Snapshot '+q.asOf;
}
function confirmedDate(date){
 return typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&
  Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
}
function validListedEntry(q,type){
 if(!['call','put'].includes(type)||!parameterRecord(q)||q.type!==type||
    !Number.isFinite(q.strike)||q.strike<=0||q.strike>20000||!Number.isInteger(q.months)||q.months<1||q.months>12||
    typeof q.source!=='string'||q.source.length>100||!q.source.trim()||/[\u0000-\u001f\u007f]/.test(q.source)||
    (q.referenceSpot!=null&&(!Number.isFinite(q.referenceSpot)||q.referenceSpot<=0||q.referenceSpot>20000)))return false;
 if(q.basis==='theoretical')return q.premium===null&&(q.asOf==null||confirmedDate(q.asOf))&&(q.expiry==null||confirmedDate(q.expiry));
 return ['bid','mid','ask','last'].includes(q.basis)&&Number.isFinite(q.premium)&&q.premium>=0&&q.premium<=20000&&
  confirmedDate(q.asOf)&&confirmedDate(q.expiry)&&q.expiry>q.asOf;
}
function validSnReference(q,type){
 return type==='acc'&&parameterRecord(q)&&confirmedDate(q.asOf)&&
  (q.tradingDays===null||Number.isInteger(q.tradingDays)&&q.tradingDays>0&&q.tradingDays<=400);
}


function configuredStrategy(spec,p){
 const mode=p.strategyEdits?.[spec.id]?.mode;
 if(!mode)return spec;
 if(spec.type==='call')return {...spec,plain:mode==='plain',fastRebuy:mode==='fast'};
 if(spec.type==='put')return {...spec,rollPut:mode==='roll'?(spec.rollPut||'editable'):null};
 return {...spec,plain:mode==='plain',decOverlay:mode==='overlay',retrace:mode==='retrace'};
}
function strategyMode(spec){
 if(spec.type==='call')return spec.plain?'plain':spec.fastRebuy?'fast':'monthly';
 if(spec.type==='put')return spec.rollPut?'roll':'plain';
 if(spec.type==='acc')return spec.plain?'plain':spec.decOverlay?'overlay':spec.retrace?'retrace':'roll';
 return null;
}
function baseStrategyTerms(spec,p){
 const n=spec.n;
 const priceGroup=rolloverGroup(spec);
 const ceiling=p.rollOverrides?.[spec.id]??p[priceGroup]??p.globalRollBelow;
 if(spec.type==='cash')return {rate:spec.rate===undefined?null:100*spec.rate};
 if(spec.type==='stock')return {allocation:100};
 if(spec.type==='dca')return {buyAbove:n,sleevePct:null};
 if(spec.type==='call')return {mode:strategyMode(spec),strike:p['call'+n],tenor:spec.callTenor??p.callTerm,ceiling,
  rewriteAboveCost:'on'};
 if(spec.type==='put'){
  const ladderRoll=spec.rollPut==='sleeve';
  return {mode:strategyMode(spec),strike:p['put'+n],sleeves:spec.putTenor?1:MONTHS,tenor:spec.putTenor,ceiling,
   rollTenor:ladderRoll?CORE_LADDER_ROLL_MONTHS:spec.rollPut==='fixed'?1:p.putRollTerm,
   rollStrike:ladderRoll?p['put'+n]:spec.rollPut==='fixed'?90:p.putRollStrike};
 }
 if(spec.type==='dec')return {strike:spec.strike,ko:spec.ko,gm:spec.gm,tenor:spec.term,
  minimum:p.minTicket,reopen:'on',reopenAbove:null};
 return {mode:strategyMode(spec),strike:p.accStrike,ko:p['accKO'+n],gm:p['accGM'+n],
  tenor:p.accTerm,minimum:p.minTicket,rollStrike:p.accRollStrike,ceiling,
  useCeiling:p.accUseRollCap?'on':'off',retracePct:p.accRetracePct,overlayAbove:p.decOverlayAbove,
  overlayMinimum:p.decOverlayMin,overlayPreset:p.decOverlayPreset,...spec.accTerms};
}
function strategyTerms(spec,p){
 if(spec.type==='pair')return pairedTerms(spec,p);
 const base=baseStrategyTerms(spec,p),edit=p.strategyEdits?.[spec.id];
 const terms={...base,...edit};
 if(terms.ceiling===null)terms.ceiling=base.ceiling;
 if(terms.minimum===null)terms.minimum=base.minimum;
 if(terms.overlayMinimum===null)terms.overlayMinimum=base.overlayMinimum;
 if(terms.gm!==undefined)terms.gm=Math.min(terms.gm,terms.tenor);
 if(spec.rollPut==='sleeve')terms.rollTenor=Math.min(CORE_LADDER_ROLL_MONTHS,terms.rollTenor);
 if(terms.optionQuote&&spec.type==='call'){
  terms.tenor=terms.optionQuote.months;
 }
 return terms;
}
function availableParameter(spec,key){
 if(!parameterColumns[spec.type].includes(key))return false;
 if(spec.type==='pair'&&pairedControlKeys.includes(key))return Object.hasOwn(pairedPreset(spec),key);
 if(spec.type==='call'&&['ceiling','rewriteAboveCost'].includes(key))return !spec.plain;
 if(spec.type==='put'){
  if(key==='tenor')return Boolean(spec.putTenor);
  if(key==='sleeves')return !spec.putTenor;
  if(key==='ceiling')return Boolean(spec.rollPut)&&spec.rollPut!=='sleeve';
  if(key==='rollStrike'||key==='rollTenor')return Boolean(spec.rollPut);
 }
 if(spec.type!=='acc')return true;
 if(key.startsWith('overlay'))return Boolean(spec.decOverlay);
 if(key==='retracePct')return Boolean(spec.retrace);
 if(key==='useCeiling')return !spec.plain&&!spec.retrace;
 if(['rollStrike','ceiling'].includes(key))return !spec.plain;
 return true;
}
function strategyParameterDescription(spec,p,total){
 const t=strategyTerms(spec,p);
 const gate=t.ceiling===undefined?'':'$'+t.ceiling.toLocaleString('en-US');
 const ticket=t.strike+'% strike, '+t.ko+'% KO, '+t.gm+'/'+t.tenor+'M GM';
 if(spec.type==='cash')return t.rate===null?'Global cash rate, '+p.cashRate+'% p.a., compounded.':t.rate+'% p.a. simple.';
 if(spec.type==='pair')return pairedRule(spec,t,total);
 const money=total??(value=>'$'+value.toLocaleString('en-US'));
 if(spec.type==='stock')return spec.stockAction==='sell'?
  'Start with whole shares sized at '+t.allocation+'% of capital. Sell at the trade-day close and retain cash.':
  'Buy whole shares with '+t.allocation+'% of starting capital. Hold through the scenario.';
 if(spec.type==='dca')return 'Buy whole shares monthly'+(t.buyAbove===null?' without a price cap':' at or below $'+t.buyAbove)+
  '. Sleeve '+(t.sleevePct===null?'1/12 of starting capital':t.sleevePct+'% of starting capital')+'.';
 const entry=t.optionQuote?optionQuoteContract(t.optionQuote)+'. '+optionQuoteLabel(t.optionQuote)+'. ':null;
 if(spec.type==='call')return (entry??t.strike+'% strike, '+t.tenor+'M. ')+(spec.plain?
  'At unassigned expiry, sell the next call at '+t.strike+'% of spot for up to '+t.tenor+'M, capped to months left. Stop on assignment.':
  'Rebuy '+(spec.fastRebuy?'below ':'at or below ')+gate+'. '+(entry?'Later strikes '+t.strike+'% of spot. ':'')+
  (t.rewriteAboveCost==='on'?'Rewrite above cost.':'Rewrite at any positive spot.'));
 if(spec.type==='put'){
  const single=t.optionQuote?.months??(spec.putTenor?t.tenor:null);
  const opening=entry??t.strike+'% strike, '+(single?single+'M single expiry':t.sleeves+' monthly expiries')+'. ';
  if(spec.rollPut==='sleeve')return opening+'Roll each unassigned expiry at '+t.rollStrike+'% of spot for up to '+t.rollTenor+'M, capped to months left.';
  if(spec.rollPut)return opening+'Roll unassigned below '+gate+' for '+t.rollTenor+'M at '+t.rollStrike+'%.';
  if(single)return opening+'Roll unassigned at '+t.strike+'% of spot for up to '+single+'M, capped to months left. Stop on assignment.';
  return opening+'Leave each unassigned expiry in cash.';
 }
 if(spec.type==='dec')return ticket+'. Minimum '+money(t.minimum)+
  (t.reopen==='on'?'. Reopen above $'+(t.reopenAbove??p.spot).toLocaleString('en-US')+'.':'. One ticket.');
 const condition=spec.retrace?' and '+t.retracePct+'% below peak':'';
 const roll=spec.plain||!p.rollEnabled?'One ticket.':
  'Roll at '+t.rollStrike+'%'+(t.useCeiling==='on'||spec.retrace?' below '+gate:'')+condition+'.';
 const overlay=spec.decOverlay?specs.find(item=>item.id===t.overlayPreset):null;
 const overlayTerms=overlay?strategyTerms(overlay,p):null;
 const sn=t.snQuote?'SN '+t.snQuote.asOf+(t.snQuote.tradingDays?' / '+t.snQuote.tradingDays+' quoted trading days':'')+'. ':'';
 return ticket+'. '+sn+'Min '+money(t.minimum)+'. '+roll+(overlayTerms?
  ' Overlay '+overlayTerms.strike+'/'+overlayTerms.ko+'% '+overlayTerms.gm+'/'+overlayTerms.tenor+'M above $'+
  t.overlayAbove+', holdings '+money(t.overlayMinimum)+'.':'');
}

function validParameterValue(value,field,allowed=null){
 if(field.optional&&value===null)return true;
 if(field.choices)return typeof value==='string'&&Object.hasOwn(field.choices,value)&&(!allowed||allowed.includes(value));
 return typeof value==='number'&&Number.isFinite(value)&&value>=field.min&&value<=field.max&&
  (field.step!==1||Number.isInteger(value));
}
function validCustomStrategies(list){
 return Array.isArray(list)&&list.length<=maxCustomStrategies&&new Set(list.map(item=>item?.id)).size===list.length&&
  list.every(item=>item&&typeof item.id==='string'&&/^custom-[a-z0-9-]{1,64}$/.test(item.id)&&
   typeof item.name==='string'&&item.name.trim()===item.name&&item.name.length>=1&&item.name.length<=64&&
   !/[\u0000-\u001f\u007f]/.test(item.name)&&builtInSpecs.some(spec=>spec.id===item.template));
}
function parameterRecord(value){
 return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
function validParameterSettings(globals,edits,custom){
 if(!parameterRecord(globals)||!parameterRecord(edits)||!validCustomStrategies(custom))return false;
 const types=new Map(builtInSpecs.map(spec=>[spec.id,spec.type]));
 for(const item of custom)types.set(item.id,builtInSpecs.find(spec=>spec.id===item.template).type);
 return Object.entries(globals).every(([key,value])=>modelParameterKeys.includes(key)&&validParameterValue(value,parameterGlobalFields[key]))&&
  Object.entries(edits).every(([id,values])=>types.has(id)&&parameterRecord(values)&&Object.entries(values).every(([key,value])=>
   key==='optionQuote'?validListedEntry(value,types.get(id)):key==='snQuote'?validSnReference(value,types.get(id)):
   validStrategyParameter(types.get(id),key,value)));
}
function validStrategyParameter(type,key,value){
 const legacy=type==='pair'&&Object.hasOwn(legacyPairFields,key);
 const field=parameterFields[legacy?legacyPairFields[key]:key];
 return (legacy||parameterColumns[type].includes(key))&&validParameterValue(value,field,
  key==='mode'?modesForType[type]:null);
}
function replaceStrategyList(p){
 const custom=customStrategies.map(item=>({
  ...builtInSpecs.find(spec=>spec.id===item.template),id:item.id,name:item.name,template:item.template,custom:true
 }));
 specs.splice(0,specs.length,...[...builtInSpecs,...custom].map(spec=>configuredStrategy(spec,p)));
}

function mountParameterEditor(){
 const dialog=$('parameters-dialog'),form=$('parameters-form'),table=$('parameter-table');
 const globals=$('parameter-global'),filters=$('parameter-filters'),customForm=$('custom-strategy-form');
 const status=$('parameter-status'),addToggle=$('toggle-add-strategy');
 const impactBanner=$('parameter-impact'),impactTitle=$('parameter-impact-title');
 const impactNote=$('parameter-impact-note'),impactColumns=$('parameter-impact-columns');
 const tableScroll=table.parentElement;
 const showHelp=parameterHelpModal();
 let draft=null,view='all',base=null,impactKey=null;

 function control(field,value,label,choices=null){
  let input;
  if(field.choices){
   input=document.createElement('select');
   for(const [key,name] of Object.entries(field.choices)){
    if(!choices||choices.includes(key))input.add(new Option(name,key));
   }
   input.value=field.toggle?(value?'on':'off'):value;
  }else{
   input=document.createElement('input');
   input.type='number';
   input.min=field.min;input.max=field.max;input.step=field.step;
   input.required=!field.optional;
   input.value=value??'';
  }
  input.setAttribute('aria-label',label);
  return input;
 }
 function valueOf(input,field){
  if(field.toggle)return input.value==='on';
  if(field.choices)return input.value;
  return input.value===''?null:input.valueAsNumber;
 }
 function draftTerms(){
  const p={...base,...draft.model,...draft.bound,strategyEdits:draft.edits};
  p.cashRate=p.cashCarryEnabled?p.cashCarryRate:0;
  return p;
 }
 function draftRows(p=draftTerms()){
  const added=draft.custom.map(item=>({
   ...builtInSpecs.find(spec=>spec.id===item.template),id:item.id,name:item.name,template:item.template,custom:true
  }));
  return [...builtInSpecs,...added].map(spec=>configuredStrategy(spec,p));
 }
 function makeButton(label,action){
  const button=document.createElement('button');
  button.type='button';
  button.className='outline';
  button.textContent=label;
  button.addEventListener('click',action);
  return button;
 }
 function helpButton(key,label,text,getContext=()=>({}),name=''){
  const accessibleLabel='Explain '+(name?label+' for '+name:text);
  return parameterHelpButton(accessibleLabel,text,button=>showHelp(button,key,label,getContext()));
 }
 function withHelp(input,help){
  const field=document.createElement('span');
  field.className='parameter-control-help';
  field.append(input,help);
  return field;
 }
 function settingText(input,field,fallback=''){
  if(field.choices)return input.selectedOptions[0]?.textContent??'';
  if(input.value==='')return fallback;
  const value=precise.format(input.valueAsNumber);
  if(field.label.includes('(US$)'))return 'US$'+value;
  if(field.label.includes('%'))return value+'%'+(field.label.includes('p.a.')?' p.a.':'');
  return value;
 }
 function rowSetting(input,key,field,spec){
  if(!input.validity.valid)return 'Enter a valid value to see the effective setting.';
  const p=draftTerms(),t=strategyTerms(spec,p);
  let value=settingText(input,field,input.placeholder);
  if(input.value===''){
   if(key==='rate')value='Global rate · '+precise.format(p.cashRate)+'% p.a.';
   if(key==='reopenAbove')value='Entry spot · US$'+precise.format(p.spot);
   if(['ceiling','minimum','overlayMinimum'].includes(key))value='Inherited · US$'+precise.format(t[key]);
  }
  if(key==='overlayPreset')value=strategyName(builtInSpecs.find(item=>item.id===t.overlayPreset),p);
  if(key==='strike'&&t.optionQuote)value+=' rollover strike · Entry strike fixed at '+optionQuoteMoney(t.optionQuote.strike);
  else if(key==='strike'||key==='ko')value+=' · US$'+precise.format(p.spot*t[key]/100)+' at entry';
  if(key==='accPreset'||key==='decPreset'){
   const leg=strategyTerms(builtInSpecs.find(item=>item.id===t[key]),p);
   value+=' · '+leg.strike+'% strike · '+leg.ko+'% KO · '+leg.gm+'/'+leg.tenor+'M · Min '+optionQuoteMoney(leg.minimum);
  }
  if(key==='allocation')value+=' · US$'+precise.format(p.capital*t.allocation/100)+' entry budget';
  if(key==='sleevePct'){
   const budget=t.sleevePct===null?p.capital/MONTHS:p.capital*t.sleevePct/100;
   value+=' · US$'+precise.format(budget)+' monthly budget';
  }
  if(key==='sleeves')value+=' · US$'+precise.format(p.capital/t.sleeves)+' per expiry';
  return 'Current setting · '+value;
 }
 function inactiveExplanation(spec,key){
  if(!parameterColumns[spec.type].includes(key))return 'There is no row setting for this field in '+parameterTypes[spec.type]+'.';
  if(spec.type==='pair')return 'This paired strategy has no trigger for this field.';
  if(key.startsWith('overlay'))return 'Available with the Decumulator overlay trading rule.';
  if(key==='retracePct')return 'Available with the Retracement roll trading rule.';
  if(key==='useCeiling'&&spec.retrace)return 'Retracement rolls always use the rollover ceiling.';
  return 'This field applies when this strategy uses a rebuy or rollover rule.';
 }
 function selectFamily(type){
  if(!form.reportValidity())return;
  view=type;
  renderRows();
 }
 function jumpToColumn(header){
  const pinnedWidth=table.tHead.rows[0].cells[0].offsetWidth;
  tableScroll.scrollLeft+=header.getBoundingClientRect().left-tableScroll.getBoundingClientRect().left-pinnedWidth-1;
 }
 function renderImpact(p=draftTerms(),rows=draftRows(p)){
  const impact=parameterImpacts[impactKey],applied=new Set(),headers=[];
  for(const button of globals.querySelectorAll('[data-global-impact]')){
   button.setAttribute('aria-pressed',String(button.dataset.globalImpact===impactKey));
  }
  for(const cell of table.querySelectorAll('.is-parameter-impact'))cell.classList.remove('is-parameter-impact');
  impactBanner.hidden=!impact;
  if(!impact)return headers;
  const byID=new Map(rows.map(spec=>[spec.id,spec]));
  for(const row of table.tBodies[0].rows){
   const spec=byID.get(row.dataset.strategy),terms=strategyTerms(spec,p);
   for(const cell of row.cells){
    const key=cell.dataset.column;
    if(!impact.columns.includes(key)||!availableParameter(spec,key)||impact.applies?.(key,spec,terms,p)===false)continue;
    cell.classList.add('is-parameter-impact');
    applied.add(key);
   }
  }
  for(const header of table.tHead.querySelectorAll('[data-column]')){
   if(!applied.has(header.dataset.column))continue;
   header.classList.add('is-parameter-impact');
   headers.push(header);
  }
  impactTitle.textContent=parameterGlobalFields[impactKey].label;
  impactNote.textContent=applied.size?impact.note:'No matching cells in this view. '+impact.note;
  impactColumns.replaceChildren(...headers.map(header=>makeButton(
   parameterFields[header.dataset.column].label,()=>jumpToColumn(header))));
  return headers;
 }
 function showImpact(key){
  impactKey=key;
  const [first]=renderImpact();
  if(first){
   jumpToColumn(first);
   tableScroll.scrollTop=0;
  }
  impactBanner.scrollIntoView({block:'start'});
  impactBanner.focus({preventScroll:true});
 }
 $('clear-parameter-impact').addEventListener('click',()=>{
  const previous=globals.querySelector('[data-global-impact][aria-pressed="true"]');
  impactKey=null;
  renderImpact();
  previous?.focus();
 });
 function renderGlobals(){
  const p=draftTerms();
  globals.replaceChildren();
  for(const [title,keys] of parameterGlobalGroups){
   const group=document.createElement('fieldset'),legend=document.createElement('legend');
   const controls=document.createElement('div');
   group.className='parameter-global-group';
   legend.textContent=title;
   controls.className='parameter-global-grid';
   group.append(legend);
   if(!parameterImpacts[keys[0]]){
    group.classList.add('parameter-global-simulation');
    const note=document.createElement('p');
    note.className='sub';
    note.textContent='These settings affect pricing, cash flows or timing. They change no strategy columns.';
    group.append(note);
   }
   for(const key of keys)controls.append(globalField(key,p));
   group.append(controls);
   globals.append(group);
  }
 }
 function globalField(key,p){
   const field=parameterGlobalFields[key],linked=Boolean(parameterImpacts[key]);
   const wrapper=document.createElement('div');
   wrapper.className='parameter-global-field';
   const input=control(field,p[key],field.label);
   input.dataset.global=key;
   if(key==='tradeClose')input.placeholder='Same as entry spot';
   input.addEventListener('change',()=>{
    if(!input.checkValidity())return;
    const value=valueOf(input,field);
    if(field.id)draft.bound[key]=value;
    else if(value===defaults()[key])delete draft.model[key];
    else draft.model[key]=value;
    if(['globalRollBelow','spot','minTicket','decOverlayMin','cashCarryRate','cashCarryEnabled'].includes(key))renderRows();
    else if(impactKey)renderImpact();
   });
   const help=parameterHelpButton('Explain '+field.label,linked?'?':field.label,button=>{
    if(!linked&&impactKey){
     impactKey=null;
     renderImpact();
    }
    showHelp(button,key==='rate'?'global:rate':key,field.label,{
     name:linked?'Global settings':'Simulation only',
     setting:input.validity.valid?'Current setting · '+settingText(input,field):
      'Enter a valid value to see the effective setting.'
    });
   });
   if(linked){
    const label=makeButton(field.label,()=>showImpact(key));
    label.className='parameter-impact-label';
    label.dataset.globalImpact=key;
    label.setAttribute('aria-pressed','false');
    label.setAttribute('aria-controls','parameter-impact parameter-table');
    const header=document.createElement('div');
    header.className='parameter-global-label';
    header.append(label,help);
    wrapper.append(header);
   }else wrapper.append(help);
   wrapper.append(input);
   return wrapper;
 }
 function renderRows(){
  const p=draftTerms(),rows=draftRows(p);
  filters.replaceChildren();
  const options=[['all','All '+rows.length],...Object.entries(parameterTypes).filter(([type])=>type!=='pair')];
  for(const [key,name] of options){
   const button=makeButton(name,()=>selectFamily(key));
   button.setAttribute('aria-pressed',String(view===key));
   filters.append(button);
  }
  const shown=view==='all'?rows:rows.filter(spec=>parameterFamily(spec.type)===view);
  const visible=new Set(shown.flatMap(spec=>parameterColumns[spec.type]));
  const groups=parameterColumnGroups.map(([label,keys])=>[label,keys.filter(key=>visible.has(key))])
   .filter(([,keys])=>keys.length);
  const columns=groups.flatMap(([,keys])=>keys);
  const thead=document.createElement('thead'),groupHead=thead.insertRow(),head=thead.insertRow();
  const strategyHead=document.createElement('th');
  strategyHead.scope='col';
  strategyHead.rowSpan=2;
  strategyHead.className='parameter-strategy-head';
  strategyHead.append(helpButton('name','Strategy name','Strategy name'));
  groupHead.append(strategyHead);
  const colgroups=[document.createElement('colgroup')];
  for(const [label,keys] of groups){
   const group=document.createElement('colgroup'),cell=document.createElement('th');
   group.span=keys.length;
   colgroups.push(group);
   cell.scope='colgroup';
   cell.colSpan=keys.length;
   cell.textContent=label;
   groupHead.append(cell);
  }
  for(const key of columns){
   const label=parameterFields[key].label;
   const cell=document.createElement('th');
   cell.scope='col';
   cell.dataset.column=key;
   cell.append(helpButton(key,label,label));
   head.append(cell);
  }
  const body=document.createElement('tbody');
  for(const spec of shown){
   const terms=strategyTerms(spec,p),edit=draft.edits[spec.id]??{},name=strategyName(spec,p);
   const row=body.insertRow();
   row.className=family[spec.type];
   row.dataset.strategy=spec.id;
   const nameCell=document.createElement('th');
   nameCell.scope='row';
   const nameContext=()=>({name:spec.custom?draft.custom.find(item=>item.id===spec.id).name:name,
    type:spec.type,setting:strategyParameterDescription(spec,draftTerms())});
   const kind=document.createElement('small');
   kind.textContent=parameterTypes[spec.type]+(spec.custom?' · Custom':'');
   const code=document.createElement('small');
   code.className='strategy-code';
   code.textContent=strategyCode(spec,p,terms);
   if(spec.custom){
    const nameControl=document.createElement('input');
    nameControl.type='text';nameControl.maxLength=64;nameControl.required=true;nameControl.value=name;
    nameControl.setAttribute('aria-label','Name for '+name);
    nameControl.addEventListener('change',()=>{
     const next=nameControl.value.trim();
     nameControl.value=next;
     if(next)draft.custom.find(item=>item.id===spec.id).name=next;
    });
    nameCell.append(withHelp(nameControl,helpButton('row:'+spec.type,'How this strategy works','?',nameContext,name)));
   }else{
    nameCell.append(helpButton('row:'+spec.type,'How this strategy works',name,nameContext));
   }
   nameCell.append(code,kind);
   if(spec.type==='pair'&&Object.keys(edit).some(key=>Object.hasOwn(legacyPairFields,key))){
    const note=document.createElement('small');
    note.textContent='Saved triggers kept. Leg terms use the selected presets.';
    nameCell.append(note);
   }
   const actions=document.createElement('span');
   actions.className='parameter-row-actions';
   if(terms.optionQuote||terms.snQuote){
    const pricing=document.createElement('small');
    pricing.className='parameter-quote-details';
    pricing.textContent=terms.optionQuote?
     optionQuoteContract(terms.optionQuote)+' · '+optionQuoteLabel(terms.optionQuote):
     'SN '+terms.snQuote.asOf+(terms.snQuote.tradingDays?' · '+terms.snQuote.tradingDays+' quoted days':'');
    nameCell.append(pricing);
   }
   if(['call','put'].includes(spec.type)){
    const pick=makeButton(terms.optionQuote?'Change entry pricing':'Choose entry pricing',()=>pickForRow(spec));
    pick.setAttribute('aria-label',pick.textContent+' for '+name);
    actions.append(pick);
    if(terms.optionQuote)actions.append(makeButton('Clear entry selection',()=>{
     delete draft.edits[spec.id].optionQuote;
     if(!Object.keys(draft.edits[spec.id]).length)delete draft.edits[spec.id];
     renderRows();
     table.querySelector('[data-strategy="'+spec.id+'"] [data-entry-pricing]')?.focus();
    }));
    pick.dataset.entryPricing='';
   }
   if(Object.hasOwn(draft.edits,spec.id)){
    const reset=makeButton('Reset',()=>{
     delete draft.edits[spec.id];
     renderRows();
     table.querySelector('[data-strategy="'+spec.id+'"] input, [data-strategy="'+spec.id+'"] select')?.focus();
    });
    reset.setAttribute('aria-label','Reset parameters for '+name);
    actions.append(reset);
   }
   if(spec.custom){
    const remove=makeButton('Remove',()=>{
     draft.custom=draft.custom.filter(item=>item.id!==spec.id);
     delete draft.edits[spec.id];
     renderRows();
     addToggle.focus();
    });
    remove.setAttribute('aria-label','Remove '+name);
    actions.append(remove);
   }
   nameCell.append(actions);
   row.append(nameCell);
   for(const key of columns){
    const cell=row.insertCell();
    cell.dataset.column=key;
    const field=key==='gm'?{...parameterFields.gm,max:terms.tenor}:
     key==='rollTenor'&&spec.rollPut==='sleeve'?{...parameterFields.rollTenor,max:CORE_LADDER_ROLL_MONTHS}:parameterFields[key];
    if(!availableParameter(spec,key)){
     const dash=helpButton(key,field.label,'–',()=>({name,type:spec.type,unavailable:inactiveExplanation(spec,key)}));
     dash.setAttribute('aria-label','Explain '+field.label+' for '+name+' (inactive)');
     dash.classList.add('parameter-help-dash');
     cell.append(dash);
     continue;
    }
    if(spec.type==='pair'&&terms.lookbackDays!==undefined&&['accPreset','decPreset'].includes(key)){
     const leg=builtInSpecs.find(item=>item.id===terms[key]);
     const selected=document.createElement('span');
     selected.className='parameter-fixed-term';
     selected.textContent=strategyCode(leg,p);
     const fixedHelp=helpButton(key,field.label,'?',()=>({
      name,type:spec.type,setting:'Combination action · '+strategyParameterDescription(leg,draftTerms())
     }),name);
     cell.append(withHelp(selected,fixedHelp));
     continue;
    }
    if(terms.optionQuote&&(key==='tenor'||(spec.type==='put'&&['strike','sleeves'].includes(key)))){
     const selected=document.createElement('span');
     selected.className='parameter-fixed-term';
     selected.textContent=key==='strike'?optionQuoteMoney(terms.optionQuote.strike):
      key==='sleeves'?'One at '+terms.optionQuote.months+'M':terms.optionQuote.months+'M';
     const help=helpButton(key,field.label,'?',()=>{
      const budget=key==='sleeves'?' · US$'+precise.format(draftTerms().capital)+' per expiry':'';
      return {name,type:spec.type,setting:'Selected contract · '+selected.textContent+budget};
     },name);
     cell.append(withHelp(selected,help));
     continue;
    }
    const inherits=['ceiling','minimum','overlayMinimum'].includes(key);
    const explicit=key==='gm'||key==='accPreset'||key==='decPreset'?terms[key]:Object.hasOwn(edit,key)?edit[key]:inherits?null:terms[key];
    const rolloverStrike=terms.optionQuote&&spec.type==='call'&&key==='strike';
    const choices=key==='mode'?modesForType[spec.type]:key==='decPreset'&&terms.pairRatio?['dec110']:null;
    const input=control(field,explicit,name+' · '+(rolloverStrike?'Rollover strike (% of spot)':field.label),choices);
    if(rolloverStrike){
     const fixed=document.createElement('small');
     fixed.textContent='Entry '+optionQuoteMoney(terms.optionQuote.strike)+' · Edit rollover % below';
     cell.append(fixed);
    }
    if(field.optional){
     if(inherits)input.placeholder='Inherit '+amount.format(terms[key]);
     else if(key==='buyAbove')input.placeholder='No cap';
     else if(key==='sleevePct')input.placeholder='1/12 of capital';
     else if(key==='rate')input.placeholder='Global';
     else if(key==='reopenAbove')input.placeholder='Entry spot';
     else if(key==='exitAbove')input.placeholder='Gain target only';
    }
    input.dataset.parameter=key;
    input.addEventListener('change',()=>{
     if(!input.checkValidity())return;
     const value=valueOf(input,field);
     const changes=draft.edits[spec.id]??={};
     if(inherits&&value===null)delete changes[key];
     else changes[key]=value;
     const snEdited=Boolean(changes.snQuote&&['strike','ko','gm','tenor'].includes(key));
     if(snEdited)delete changes.snQuote;
     if(!Object.keys(changes).length)delete draft.edits[spec.id];
     if(!actions.querySelector('[aria-label^="Reset"]')){
      const reset=makeButton('Reset',()=>{delete draft.edits[spec.id];renderRows();});
      reset.setAttribute('aria-label','Reset parameters for '+name);
      actions.prepend(reset);
     }
     if(['mode','tenor','accPreset','decPreset'].includes(key)||snEdited){
      renderRows();
      table.querySelector('[data-strategy="'+spec.id+'"] [data-parameter="'+key+'"]')?.focus();
     }else{
      code.textContent=strategyCode(spec,draftTerms());
      if(impactKey)renderImpact();
     }
    });
    const help=helpButton(key,field.label,'?',()=>({
     name,type:spec.type,setting:rowSetting(input,key,field,spec)
    }),name);
    cell.append(withHelp(input,help));
   }
  }
  table.replaceChildren(...colgroups,thead,body);
  renderImpact(p,rows);
 }
 for(const [id,key,label] of [['custom-name-help','name','Strategy name'],['custom-template-help','template','Start from']]){
  $(id).prepend(helpButton(key,label,label,()=>({name:'Add custom strategy'})));
 }
 function openParameters(){
  if(dialog.open)return;
  if(scheduled)update();
  base={...state.p,rollOverrides:{}};
  const edits=structuredClone(strategyEdits);
  for(const [id,ceiling] of Object.entries(rollOverrides)){
   if(edits[id]?.ceiling==null)(edits[id]??={}).ceiling=ceiling;
  }
  draft={model:structuredClone(modelParameters),bound:{},edits,custom:structuredClone(customStrategies)};
  view='all';
  impactKey=null;
  status.textContent='';
  customForm.hidden=true;
  addToggle.setAttribute('aria-expanded','false');
  $('custom-strategy-name').value='';
  const template=$('custom-strategy-template');
  template.replaceChildren(...builtInSpecs.map(spec=>{
   const preset=configuredStrategy(spec,base);
   return new Option(strategyName(preset,base)+' · '+strategyCode(preset,base),spec.id);
  }));
  template.value='accPlain120';
  renderGlobals();
  renderRows();
  dialog.showModal();
  $('close-parameters').focus();
 }
 $('open-parameters').addEventListener('click',openParameters);
 function focusStagedRow(id){
  const row=table.querySelector('[data-strategy="'+id+'"]');
  row.scrollIntoView({block:'nearest'});
  row.querySelector('input,select,button')?.focus({preventScroll:true});
 }
 function addConfiguredStrategy(name,template,edits){
  if(draft.custom.length>=maxCustomStrategies){
   status.textContent='Remove a custom strategy before adding more than '+maxCustomStrategies+'.';
   return false;
  }
  const id='custom-'+crypto.randomUUID(),item={id,name,template};
  if(!validCustomStrategies([...draft.custom,item])){
   status.textContent='Use a strategy name of 1–64 characters.';
   return false;
  }
  draft.custom.push(item);
  if(edits)draft.edits[id]={...edits};
  view=parameterFamily(builtInSpecs.find(spec=>spec.id===template).type);
  renderRows();
  status.textContent=name+' added. Review its terms, then apply.';
  focusStagedRow(id);
  return true;
 }
 function quoteContext(type,p,terms){
  const current=terms.optionQuote;
  return {type,spot:p.spot,tenor:current?.months??terms.tenor??3,
   strike:current?.strike??p.spot*terms.strike/100,asOf:ledgerStart,iv:p.iv,rate:p.rate};
 }
 function quotedCallStrike(quote,p,old){
  const strike=Math.round(10000*quote.strike/p.spot)/100;
  return strike>=1&&strike<=300?strike:old;
 }
 function pickForRow(spec){
  if(!form.reportValidity())return;
  const p=draftTerms(),terms=strategyTerms(spec,p);
  window.openStrategyQuotePicker(quoteContext(spec.type,p,terms),quote=>{
   if(!draft||!validListedEntry(quote,spec.type))return;
   const edit=draft.edits[spec.id]??={};
   edit.optionQuote=quote;
   if(spec.type==='call')edit.strike=quotedCallStrike(quote,p,terms.strike);
   renderRows();
   status.textContent='Entry pricing selected for '+strategyName(spec,draftTerms())+'. Apply parameters to run it.';
   focusStagedRow(spec.id);
  });
 }
 function buildPricedOption(type){
  if(scheduled)update();
  const p=state.p,template=type==='call'?'callPlain110':'put90';
  const original=builtInSpecs.find(spec=>spec.id===template);
  const start=quoteContext(type,p,baseStrategyTerms(original,p));
  start.tenor=3;
  window.openStrategyQuotePicker(start,quote=>{
   if(!validListedEntry(quote,type))return;
   openParameters();
   const name=(type==='call'?'Covered call':'Cash-secured put')+' '+optionQuoteMoney(quote.strike)+' · '+quote.months+'M';
   const edits={mode:'plain',optionQuote:quote};
   if(type==='call')edits.strike=quotedCallStrike(quote,p,original.n);
   addConfiguredStrategy(name,template,edits);
  });
 }
 $('build-priced-call').addEventListener('click',()=>buildPricedOption('call'));
 $('build-priced-put').addEventListener('click',()=>buildPricedOption('put'));
 mountNvdaSnPricing({getSpot:()=>state?.p.spot,onSelect:({strike,ko,gm,tenor,asOf,tradingDays})=>{
  const snQuote={asOf,tradingDays};
  if(!validSnReference(snQuote,'acc'))return;
  openParameters();
  const name='SN '+tenor+'M · '+ko+'% KO · '+gm+'M GM · '+strike+'% strike';
  addConfiguredStrategy(name,'accPlain120',{mode:'plain',strike,ko,gm,tenor,snQuote});
 }});
 function close(){
  dialog.close();
 }
 $('close-parameters').addEventListener('click',close);
 $('cancel-parameters').addEventListener('click',close);
 dialog.addEventListener('close',()=>{
  draft=null;
  $('open-parameters').focus();
 });
 addToggle.addEventListener('click',()=>{
  customForm.hidden=!customForm.hidden;
  addToggle.setAttribute('aria-expanded',String(!customForm.hidden));
  if(!customForm.hidden)$('custom-strategy-name').focus();
 });
 $('add-strategy').addEventListener('click',()=>{
  if(!form.reportValidity())return;
  const nameInput=$('custom-strategy-name'),name=nameInput.value.trim();
  if(!name){status.textContent='Enter a name for the custom strategy.';nameInput.focus();return;}
  const template=$('custom-strategy-template').value;
  if(addConfiguredStrategy(name,template,draft.edits[template]))nameInput.value='';
 });
 form.addEventListener('submit',event=>{
  event.preventDefault();
  document.activeElement?.blur();
  if(!form.reportValidity())return;
  if(!validParameterSettings(draft.model,draft.edits,draft.custom)){
   status.textContent='Check the entries and custom strategy names before applying.';
   return;
  }
  for(const [key,value] of Object.entries(draft.bound)){
   const field=parameterGlobalFields[key],input=$(field.id);
   if(field.toggle)input.checked=value;
   else input.value=value;
  }
  rollOverrides=Object.create(null);
  modelParameters=draft.model;
  strategyEdits=draft.edits;
  customStrategies=draft.custom;
  replaceStrategyList({strategyEdits});
  syncStrategyColumns();
  update();
  close();
 });
}
