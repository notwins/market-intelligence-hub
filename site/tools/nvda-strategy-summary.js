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
const summaryVariant = row => row.spec.type==='pair'?row.terms.mode:({
 plain:'Plain',monthly:'Monthly rebuy',fast:'Fast rebuy',roll:'Rolling',overlay:'Decumulator overlay',retrace:'Retracement'
 })[row.terms.mode];

function summaryCallRebuy({terms:t}){
 if(t.mode==='plain')return summaryDash;
 return (t.mode==='monthly'?'At or below ':'Below ')+summaryPrice(t.ceiling);
}
function summaryPutRoll({terms:t}){
 return t.mode==='plain'?'None':summaryMonths(t.rollTenor)+' at '+summaryPercent(t.rollStrike)+' of spot. Spot below '+summaryPrice(t.ceiling)+'.';
}
function summaryAccumulatorRoll(row,p){
 return [].concat(summaryAccumulatorRollLines(row,p)).join(' · ');
}
function summaryDecReopen({terms:t},p){
 return t.reopen==='on'?'Later daily close above '+summaryPrice(t.reopenAbove??p.spot):'Off';
}
function summaryOverlay(row,rows){
 return [].concat(summaryDecLines(row,rows)).join(' · ');
}
function summaryAccumulatorRollLines(row,p){
 const {terms:t}=row;
 if(t.mode==='plain')return 'One ticket';
 if(!p.rollEnabled)return 'Rollover off';
 const gate=t.useCeiling==='on'||t.mode==='retrace'?' · Spot < '+summaryPrice(t.ceiling):'';
 const timing=t.mode==='retrace'?summaryPercent(t.retracePct)+' below peak · Later close':
  p.lag===0?'Same close eligible':'Wait '+p.lag+' trading day'+(p.lag===1?'':'s');
 const extra=t.mode==='retrace'&&p.lag>1?' · Wait '+p.lag+' trading days':'';
 return ['After KO · '+summaryPercent(t.rollStrike)+' strike'+gate,timing+extra];
}
function summaryDecTerms(t){
 return summaryPercent(t.strike)+' strike · '+summaryPercent(t.ko)+' KO · '+t.gm+'/'+t.tenor+'M GM';
}
function summaryDecLines(row,rows){
 const {terms:t}=row;
 if(row.spec.type==='pair'){
  return [summaryDecTerms({strike:t.decStrike,ko:t.decKO,gm:t.decGM,tenor:t.decTenor}),
   'Ticket ≥ '+summaryPrice(t.decMinimum)];
 }
 if(t.mode!=='overlay')return summaryDash;
 const leg=rows.find(item=>item.spec.id===t.overlayPreset)?.terms;
 if(!leg)return summaryDash;
 return [summaryDecTerms(leg),'Spot > '+summaryPrice(t.overlayAbove),
  'Holdings ≥ '+summaryPrice(t.overlayMinimum)+' · Ticket ≥ '+summaryPrice(leg.minimum)];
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
 ['acc','Accumulators',[['Trading rule',summaryVariant,'compact'],
  [...summaryTerm('Entry strike','strike',summaryPercent),'compact'],
  [...summaryTerm('KO','ko',summaryPercent),'compact'],['Guarantee / tenor',summaryGuarantee,'compact'],
  [...summaryTerm('Ticket minimum','minimum',summaryPrice),'compact'],
  ['Rollover / sequence',(row,p)=>row.spec.type==='pair'?pairedRuleLines(row.spec,row.terms):summaryAccumulatorRollLines(row,p),'rule'],
  ['DECU / overlay',(row,p,rows)=>summaryDecLines(row,rows),'rule'],
  ['SN pricing date',row=>row.terms.snQuote?.asOf??summaryDash,'compact']]],
 ['dec','Decumulators',[[...summaryTerm('Sale strike','strike',summaryPercent),'compact'],
  [...summaryTerm('KO','ko',summaryPercent),'compact'],['Guarantee / tenor',summaryGuarantee,'compact'],
  [...summaryTerm('Ticket minimum','minimum',summaryPrice),'compact'],['Reopen after KO',summaryDecReopen,'compact']]]
];

function pairedSummaryTerms(t,acc){
 const term=acc?t.tenor:t.decTenor;
 return summaryPercent(acc?t.strike:t.decStrike)+' strike · '+summaryPercent(acc?t.ko:t.decKO)+' KO · '+
  (acc?t.gm:t.decGM)+'/'+summaryMonths(term)+' guaranteed · '+summaryPrice(acc?t.minimum:t.decMinimum)+' minimum';
}

function summaryCards(rows,p){
 const items=[];
 function add(type,title,select,facts){
  const group=rows.filter(row=>row.spec.type===type&&select(row));
  if(group.length)items.push({type,title,facts:facts(group),custom:group.filter(row=>row.spec.custom)});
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
 for(const row of rows.filter(item=>item.spec.type==='pair')){
  items.push({type:'acc',title:row.name,code:row.code,custom:[],facts:[
   summaryFact('',pairedRule(row.spec,row.terms)),summaryFact('ACCU',pairedSummaryTerms(row.terms,true)),
   summaryFact('DECU',pairedSummaryTerms(row.terms,false))
  ]});
 }
 add('dec','Decumulators',all,group=>[
  ...summaryUnique(group.map(row=>summaryPercent(row.terms.strike)+' strike · '+summaryPercent(row.terms.ko)+' KO · '+row.terms.gm+'/'+row.terms.tenor+'M guaranteed')).map(rule=>summaryFact('',rule)),
  summaryFact('Reopen',summaryList(group,row=>summaryDecReopen(row,p)))
 ]);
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
   line.append(summaryElement('strong','Custom · '));
   card.custom.forEach(({name,code},index)=>{
    if(index)line.append(' · ');
    line.append(name,' ',summaryElement('small',code,'strategy-code'));
   });
   list.append(line);
  }
  item.append(summaryElement('h3',card.title));
  if(card.code)item.append(summaryElement('small',card.code,'strategy-code'));
  item.append(list);
  return item;
 });
}
function buildSummaryTables(rows,p){
 return summaryTables.map(([type,title,fields])=>{
  const group=rows.filter(row=>parameterFamily(row.spec.type)===type);
  const columns=type==='acc'&&!group.some(row=>row.terms.snQuote)?
   fields.filter(([label])=>label!=='SN pricing date'):fields;
  const section=summaryElement('section','','summary-family '+family[type]);
  const heading=summaryElement('h3',title);
  heading.id='summary-family-'+type;
  section.setAttribute('aria-labelledby',heading.id);
  const scroll=summaryElement('div','','summary-table-scroll');
  scroll.tabIndex=0;
  scroll.setAttribute('role','region');
  scroll.setAttribute('aria-label',title+' strategy table');
  const table=summaryElement('table','','summary-table summary-table-'+type);
  const head=table.createTHead().insertRow(),body=table.createTBody();
  for(const [label,,style] of [['Strategy name'],...columns]){
   const cell=summaryElement('th',label,style?'summary-cell-'+style:'');cell.scope='col';head.append(cell);
  }
  for(const item of group){
   const row=body.insertRow();
   row.dataset.strategy=item.spec.id;
   const name=summaryElement('th',item.name);name.scope='row';
   name.append(' ',summaryElement('small',item.code,'strategy-code'));
   if(item.spec.custom)name.append(summaryElement('small','Custom'));
   row.append(name);
   for(const [,read,style] of columns){
    const cell=row.insertCell(),value=read(item,p,rows);
    if(style)cell.className='summary-cell-'+style;
    if(Array.isArray(value))cell.append(...value.map(line=>summaryElement('span',line,'summary-rule-line')));
    else cell.textContent=value;
   }
  }
  scroll.append(table);
  section.append(heading,scroll);
  return section;
 });
}

const summaryViewKey='nvda-strategy-summary-view';
let summaryView='cards',summarySignature='';
function renderStrategySummary(p){
 const rows=specs.map(spec=>{
  const terms=strategyTerms(spec,p);
  return {spec,name:strategyName(spec,p),code:strategyCode(spec,p,terms),terms};
 });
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
