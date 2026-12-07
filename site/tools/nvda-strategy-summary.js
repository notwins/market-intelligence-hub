'use strict';

const summaryPercent = number => precise.format(number)+'%';
const summaryMonths = number => number+'M';
const summaryPrice = number => '$'+amount.format(number);
const summaryDash = '—';
const summaryUnique = values => [...new Set(values)];
const summaryList = (rows,read) => summaryUnique(rows.map(read)).join(' · ');
const summaryFact = (label,value) => [label,value];
const summaryTerm = (label,key,format) => [label,row=>format(row.terms[key])];
const summaryGuarantee = row => row.terms.gm+' of '+row.terms.tenor+'M';
const summaryOptionStrike = row => row.terms.optionQuote?
 optionQuoteMoney(row.terms.optionQuote.strike):summaryPercent(row.terms.strike)+' of spot';
const summaryOptionSource = row => row.terms.optionQuote?optionQuoteLabel(row.terms.optionQuote):'Theoretical premium';
const summaryPutEntry = row => row.terms.optionQuote?
 'One at '+row.terms.optionQuote.months+'M':row.terms.sleeves+' monthly expiries';
const summaryVariant = row => ({
 plain:'Plain',monthly:'Monthly rebuy',fast:'Fast rebuy',roll:'Rolling',overlay:'Decumulator overlay',retrace:'Retracement'
 })[row.terms.mode];

function summaryCallRebuy({terms:t}){
 if(t.mode==='plain')return summaryDash;
 return (t.mode==='monthly'?'At or below ':'Below ')+summaryPrice(t.ceiling);
}
function summaryPutRoll({terms:t}){
 return t.mode==='plain'?'None':summaryMonths(t.rollTenor)+' at '+summaryPercent(t.rollStrike)+' of spot. Spot below '+summaryPrice(t.ceiling)+'.';
}
function summaryAccumulatorRoll({terms:t},p){
 if(t.mode==='plain')return 'One ticket';
 if(!p.rollEnabled)return 'Rollover off';
 const cap=t.useCeiling==='on'||t.mode==='retrace'?' when spot is below '+summaryPrice(t.ceiling):'';
 const retrace=t.mode==='retrace'?' and '+summaryPercent(t.retracePct)+' below the peak':'';
 const wait=p.lag>0?'. Wait '+p.lag+' trading day'+(p.lag===1?'':'s'):t.mode==='retrace'?'. Check later closes':'';
 return 'After KO, strike at '+summaryPercent(t.rollStrike)+' of spot'+cap+retrace+wait+'.';
}
function summaryDecReopen({terms:t},p){
 return t.reopen==='on'?'Later daily close above '+summaryPrice(t.reopenAbove??p.spot):'Off';
}
function summaryOverlay(row,rows){
 const {terms:t}=row;
 if(t.mode!=='overlay')return summaryDash;
 const overlay=rows.find(item=>item.spec.id===t.overlayPreset)?.terms;
 const deal=overlay?summaryPercent(overlay.strike)+' strike / '+summaryPercent(overlay.ko)+' KO, '+overlay.gm+'/'+overlay.tenor+'M. ':'';
 return deal+'Spot above '+summaryPrice(t.overlayAbove)+'. Holdings ≥ '+summaryPrice(t.overlayMinimum)+
  (overlay?' · Decu ticket ≥ '+summaryPrice(overlay.minimum):'')+'.';
}
function summarySettlement(p){
 const scheduled=p.settlement==='1'?'Monthly settlement':'Settlement every '+p.settlement+' months';
 return (p.monitor==='daily'?'Daily KO from the trade-day close':'KO at month-end closes')+' · '+scheduled;
}

const summaryTables = [
 ['cash','Cash benchmarks',[['Rate (% p.a.)',(row,p)=>summaryPercent(row.terms.rate??p.cashRate)],
  ['Interest rule',row=>row.terms.rate===null?'Global carry · compounded':'Simple · prorated']]],
 ['stock','Buy & hold',[summaryTerm('Starting capital invested','allocation',summaryPercent),
  ['Trading rule',()=> 'Buy whole shares at entry and hold']]],
 ['dca','Monthly DCA',[['Monthly budget',row=>row.terms.sleevePct===null?'1/12 of starting capital':summaryPercent(row.terms.sleevePct)+' of starting capital'],
  ['Skip above',row=>row.terms.buyAbove===null?'No cap':summaryPrice(row.terms.buyAbove)],
  ['Trading rule',()=> 'Buy whole shares at eligible monthly closes']]],
 ['call','Covered calls',[['Trading rule',summaryVariant],['Entry strike',summaryOptionStrike],
  summaryTerm('Tenor','tenor',summaryMonths),['Rebuy after assignment',summaryCallRebuy],
  ['Rewrite gate',row=>row.terms.mode==='plain'?summaryDash:row.terms.rewriteAboveCost==='on'?'Spot above share cost':'Any positive spot'],
  ['Entry pricing',summaryOptionSource]]],
 ['put','Short puts',[['Entry strike',summaryOptionStrike],['Expiry schedule',summaryPutEntry],
  ['Roll after unassigned expiry',summaryPutRoll],['After assignment',()=> 'Hold the shares'],['Entry pricing',summaryOptionSource]]],
 ['acc','Accumulators',[['Trading rule',summaryVariant],summaryTerm('Entry strike','strike',summaryPercent),
  summaryTerm('KO','ko',summaryPercent),['Guarantee / tenor',summaryGuarantee],summaryTerm('Ticket minimum','minimum',summaryPrice),
  ['Rollover',summaryAccumulatorRoll],['Decumulator overlay',(row,p,rows)=>summaryOverlay(row,rows)],
  ['SN pricing date',row=>row.terms.snQuote?.asOf??summaryDash]]],
 ['pair','ACCU + DECU',[
  ['ACCU terms',row=>pairedSummaryTerms(row.terms,true)],['DECU terms',row=>pairedSummaryTerms(row.terms,false)],
  ['Entry and exit rules',row=>pairedRule(row.spec,row.terms)]]],
 ['dec','Decumulators',[summaryTerm('Sale strike','strike',summaryPercent),summaryTerm('KO','ko',summaryPercent),
  ['Guarantee / tenor',summaryGuarantee],summaryTerm('Ticket minimum','minimum',summaryPrice),['Reopen after KO',summaryDecReopen]]]
];

function pairedSummaryTerms(t,acc){
 const term=acc||t.pairRatio?t.tenor:t.decTenor;
 return summaryPercent(acc?t.strike:t.decStrike)+' strike · '+summaryPercent(acc?t.ko:t.decKO)+' KO · '+
  (acc?t.gm:t.decGM)+'/'+summaryMonths(term)+' guaranteed · '+summaryPrice(acc?t.minimum:t.decMinimum)+' minimum';
}

function summaryCards(rows,p){
 const items=[];
 function add(type,title,select,facts){
  const group=rows.filter(row=>row.spec.type===type&&select(row));
  if(group.length)items.push({type,title,facts:facts(group),custom:group.filter(row=>row.spec.custom).map(row=>row.name)});
 }
 const all=()=>true;
 const plain=row=>row.terms.mode==='plain';
 const strikes=group=>summaryList(group,row=>summaryPercent(row.terms.strike));
 const optionStrikes=group=>summaryList(group,summaryOptionStrike);
 const tenors=group=>summaryList(group,row=>summaryMonths(row.terms.tenor));
 const koTerms=group=>summaryUnique(group.map(row=>summaryPercent(row.terms.ko)+' KO · '+row.terms.gm+'/'+row.terms.tenor+'M guaranteed'));
 add('cash','Cash benchmarks',all,group=>[
  summaryFact('Rates',summaryList(group,row=>summaryPercent(row.terms.rate??p.cashRate))+' p.a.'),
  summaryFact('Global cash carry',p.cashRate?summaryPercent(p.cashRate)+' p.a. compounded':'Off'),
  summaryFact('', 'Individual cash-rate rows accrue simple interest.')
 ]);
 add('stock','Buy & hold',all,group=>[
  summaryFact('Invest at entry',summaryList(group,row=>summaryPercent(row.terms.allocation))+' of starting capital'),
  summaryFact('','Buy whole shares and hold through the scenario.')
 ]);
 add('dca','Monthly DCA',all,group=>[
  summaryFact('Monthly sleeve',summaryList(group,row=>row.terms.sleevePct===null?'1/12':summaryPercent(row.terms.sleevePct))+' of starting capital'),
  summaryFact('Skip above',summaryList(group,row=>row.terms.buyAbove===null?'No cap':summaryPrice(row.terms.buyAbove))),
  summaryFact('','Buy whole shares at eligible monthly closes.')
 ]);
 add('call','Covered calls · Plain',plain,group=>[
  summaryFact('Strikes',optionStrikes(group)),summaryFact('Tenor',tenors(group)),
  summaryFact('','Write once at entry. Keep shares if unassigned or sale cash if assigned.')
 ]);
 add('call','Covered calls · Rebuy',row=>!plain(row),group=>[
  summaryFact('Strikes',optionStrikes(group)),summaryFact('Tenor',tenors(group)),
  ...summaryUnique(group.map(row=>row.terms.mode==='monthly'?
   'Next monthly close at or below '+summaryPrice(row.terms.ceiling)+'.':
   'Can rebuy on assignment below '+summaryPrice(row.terms.ceiling)+'.')).map(rule=>summaryFact('',rule)),
  summaryFact('Rewrite gate',summaryList(group,row=>row.terms.rewriteAboveCost==='on'?'Spot above share cost':'Any positive spot'))
 ]);
 add('put','Short puts · Plain',plain,group=>[
  summaryFact('Strikes',optionStrikes(group)),
  summaryFact('Cash sleeves',summaryList(group,summaryPutEntry)),
  summaryFact('','Keep cash after an unassigned expiry. Hold any assigned shares.')
 ]);
 add('put','Short puts · Rollover',row=>!plain(row),group=>[
  summaryFact('Entry strikes',optionStrikes(group)),
  ...summaryUnique(group.map(summaryPutRoll)).map(rule=>summaryFact('Roll if unassigned',rule)),
  summaryFact('','The last expiry is M12.')
 ]);
 add('acc','Accumulators',row=>['plain','roll'].includes(row.terms.mode),group=>[
  summaryFact('Entry strikes',strikes(group)+' of spot'),
  ...koTerms(group).map(term=>summaryFact('',term)),
  ...(group.some(plain)?[summaryFact('Plain','One ticket.')]:[]),
  ...summaryUnique(group.filter(row=>!plain(row)).map(row=>summaryAccumulatorRoll(row,p))).map(rule=>summaryFact('Rolling',rule))
 ]);
 add('acc','Accumulator · Decumulator overlay',row=>row.terms.mode==='overlay',group=>[
  ...koTerms(group).map(term=>summaryFact('',term)),
  ...summaryUnique(group.map(row=>summaryOverlay(row,rows))).map(rule=>summaryFact('Overlay trigger',rule))
 ]);
 add('acc','Accumulator · Retracement',row=>row.terms.mode==='retrace',group=>[
  ...koTerms(group).map(term=>summaryFact('',term)),
  ...summaryUnique(group.map(row=>summaryAccumulatorRoll(row,p))).map(rule=>summaryFact('Rollover',rule))
 ]);
 add('dec','Decumulators',all,group=>[
  ...summaryUnique(group.map(row=>summaryPercent(row.terms.strike)+' strike · '+summaryPercent(row.terms.ko)+' KO · '+row.terms.gm+'/'+row.terms.tenor+'M guaranteed')).map(rule=>summaryFact('',rule)),
  summaryFact('Reopen',summaryList(group,row=>summaryDecReopen(row,p)))
 ]);
 for(const row of rows.filter(item=>item.spec.type==='pair')){
  items.push({type:'pair',title:row.name,custom:[],facts:[
   summaryFact('',pairedRule(row.spec,row.terms)),summaryFact('ACCU',pairedSummaryTerms(row.terms,true)),
   summaryFact('DECU',pairedSummaryTerms(row.terms,false))
  ]});
 }
 return items;
}

function summaryElement(tag,text='',className=''){
 const element=document.createElement(tag);
 if(text)element.textContent=text;
 if(className)element.className=className;
 return element;
}
function buildSummaryCards(rows,p){
 return summaryCards(rows,p).map(card=>{
  const item=summaryElement('article','','rule '+family[card.type]);
  const list=summaryElement('ul');
  for(const [label,value] of card.facts){
   const line=summaryElement('li');
   if(label)line.append(summaryElement('strong',label+' · '));
   line.append(value);
   list.append(line);
  }
  if(card.custom.length){
   const line=summaryElement('li');
   line.append(summaryElement('strong','Custom · '),card.custom.join(' · '));
   list.append(line);
  }
  item.append(summaryElement('h3',card.title),list);
  return item;
 });
}
function buildSummaryTables(rows,p){
 return summaryTables.map(([type,title,columns])=>{
  const section=summaryElement('section','','summary-family '+family[type]);
  const heading=summaryElement('h3',title);
  heading.id='summary-family-'+type;
  section.setAttribute('aria-labelledby',heading.id);
  const scroll=summaryElement('div','','summary-table-scroll');
  scroll.tabIndex=0;
  scroll.setAttribute('role','region');
  scroll.setAttribute('aria-label',title+' strategy table');
  const table=summaryElement('table','','summary-table');
  const head=table.createTHead().insertRow(),body=table.createTBody();
  for(const label of ['Strategy name',...columns.map(([label])=>label)]){
   const cell=summaryElement('th',label);cell.scope='col';head.append(cell);
  }
  for(const item of rows.filter(row=>row.spec.type===type)){
   const row=body.insertRow();
   const name=summaryElement('th',item.name);name.scope='row';
   if(item.spec.custom)name.append(summaryElement('small','Custom'));
   row.append(name);
   for(const [,read] of columns)row.insertCell().textContent=read(item,p,rows);
  }
  scroll.append(table);
  section.append(heading,scroll);
  return section;
 });
}

const summaryViewKey='nvda-strategy-summary-view';
let summaryView='cards',summarySignature='';
function renderStrategySummary(p){
 const rows=specs.map(spec=>({spec,name:strategyName(spec,p),terms:strategyTerms(spec,p)}));
 const signature=JSON.stringify([summaryView,rows,p.cashRate,p.spot,p.rollEnabled,p.lag,p.monitor,p.settlement]);
 if(signature===summarySignature)return;
 summarySignature=signature;
 $('summary-cards').setAttribute('aria-pressed',String(summaryView==='cards'));
 $('summary-tables').setAttribute('aria-pressed',String(summaryView==='tables'));
 $('strategy-summary-schedule').textContent=summarySettlement(p);
 const container=$('strategy-summary-content');
 container.className=summaryView==='cards'?'legend-grid summary-cards':'summary-tables';
 container.replaceChildren(...(summaryView==='cards'?buildSummaryCards(rows,p):buildSummaryTables(rows,p)));
}
function mountStrategySummary(){
 try{
  if(localStorage.getItem(summaryViewKey)==='tables')summaryView='tables';
 }catch{}
 for(const view of ['cards','tables']){
  $('summary-'+view).addEventListener('click',()=>{
   summaryView=view;
   try{localStorage.setItem(summaryViewKey,view);}catch{}
   renderStrategySummary(state.p);
  });
 }
 renderStrategySummary(state.p);
}
