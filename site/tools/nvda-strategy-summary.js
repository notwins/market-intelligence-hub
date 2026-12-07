'use strict';

const summaryPercent = number => precise.format(number)+'%';
const summaryMonths = number => number+'M';
const summaryPrice = number => '$'+amount.format(number);
const summaryDash = '—';
const summaryUnique = values => [...new Set(values)];
const summaryList = (rows,read) => summaryUnique(rows.map(read)).join(' · ');
const summaryFact = (label,value) => [label,value];
const summaryTerm = (label,key,format) => [label,(row,p)=>format(row.terms[key],p)];
const summaryVariant = row => row.spec.type==='pair'?row.terms.mode:({
 plain:'Plain',monthly:'Monthly rebuy',fast:'Fast rebuy',roll:'Rolling',overlay:'Decumulator overlay',retrace:'Retracement'
 })[row.terms.mode];

function summaryRate(rate,rule){
 return mathButton(summaryPercent(rate),'Annual cash rate',rule,['Configured annual rate = '+summaryPercent(rate)]);
}
function summaryAllocation(value,p){
 return mathButton(summaryPercent(value),'Starting capital invested','Share budget = starting capital × invested percentage',[
  figureMathMoney(p.capital)+' × '+summaryPercent(value)+' = '+figureMathMoney(p.capital*value/100),
  'Shares are rounded down to whole shares.'
 ]);
}
function summaryDcaBudget(value,p){
 const equal=value===null,budget=equal?p.capital/MONTHS:p.capital*value/100;
 const display=equal?'1/'+MONTHS:summaryPercent(value);
 return mathButton(display,'Monthly DCA budget',equal?'Starting capital ÷ number of monthly sleeves':'Starting capital × monthly sleeve percentage',[
  figureMathMoney(p.capital)+(equal?' ÷ '+MONTHS:' × '+display)+' = '+figureMathMoney(budget)+' per month'
 ]);
}
function summaryPriceGate(value,title,rule,display=summaryPrice(value)){
 return mathButton(display,title,rule,['Configured threshold = '+figureMathMoney(value)]);
}
function summaryMinimum(value,title='Minimum ticket',display=summaryPrice(value)){
 return summaryPriceGate(value,title,'Whole-share ticket notional = total contracted shares × strike. The notional must meet the minimum.',display);
}
function summaryTenor(value){
 return mathButton(summaryMonths(value),'Contract tenor','Model trading days = tenor in months × trading days per model month',[
  value+' × '+D+' = '+(value*D)+' model trading days'
 ]);
}
function summarySpotPercent(value,p,title='Entry strike',basis='entry spot'){
 const display=summaryPercent(value);
 const steps=[title+' percentage = '+display];
 if(p)steps.push(figureMathMoney(p.spot)+' × '+display+' = '+figureMathMoney(p.spot*value/100));
 return mathButton(display,title,title+' = '+basis+' × configured percentage',steps);
}
function summaryStrike(value,p){return summarySpotPercent(value,p);}
function summaryKO(value,p){return summarySpotPercent(value,p,'Knock-out barrier');}
function summaryGuarantee({gm,tenor},display=gm+' of '+tenor+'M'){
 return mathButton(display,'Guaranteed months and tenor','Guaranteed shares = monthly share quantity × guaranteed months',[
  'Guaranteed months = '+gm+' out of '+tenor,
  'KO deliveries use the greater of accrued or guaranteed shares, less deliveries already made.'
 ]);
}
function summaryOptionStrike(row,p){
 const quote=row.terms.optionQuote;
 return quote?mathButton(optionQuoteMoney(quote.strike),'Listed option strike','Read the strike from the selected listed contract',[
  'Strike = '+figureMathMoney(quote.strike),optionQuoteLabel(quote)
 ]):summaryStrike(row.terms.strike,p)+' of spot';
}
function summaryOptionSource(row){
 const quote=row.terms.optionQuote;
 if(!quote||quote.basis==='theoretical')return quote?optionQuoteLabel(quote):'Theoretical premium';
 return quote.basis.toUpperCase()+' '+mathButton(optionQuoteMoney(quote.premium),'Listed opening premium',
  'Gross opening premium = quoted premium per share × number of shares covered',[
   'Quoted '+quote.basis+' = '+optionQuoteMoney(quote.premium)+' per share',
   'A standard 100-share contract would have gross premium of '+figureMathMoney(quote.premium*100)
  ],quote.source)+'/share · Snapshot '+mathButton(quote.asOf,'Listed option snapshot date',
  'Use the observation date from the selected price snapshot',['Snapshot date = '+quote.asOf]);
}
function summaryPutEntry(row,p){
 const quote=row.terms.optionQuote,sleeves=quote?1:row.terms.sleeves;
 return mathButton(quote?'One at '+quote.months+'M':sleeves+' monthly expiries','Cash-secured put sleeves',
  'Cash per sleeve = starting capital ÷ number of expiries',[
   figureMathMoney(p.capital)+' ÷ '+sleeves+' = '+figureMathMoney(p.capital/sleeves)+' per sleeve',
   quote?'Selected contract expiry month = '+quote.months:'One expiry each month through M'+sleeves
  ]);
}
function summaryWait(days){
 return mathButton(days+' trading day'+(days===1?'':'s'),'Rollover waiting period',
  'Earliest eligible day = knock-out trading day + configured wait',['Wait = '+days+' model trading days']);
}
function summaryRetracement(value){
 return mathButton(summaryPercent(value),'Required pullback','Pullback level = running peak × (1 − retracement percentage)',[
  'Pullback level = running peak × '+summaryPercent(100-value)
 ]);
}

function summaryCallRebuy({terms:t}){
 if(t.mode==='plain')return summaryDash;
 const monthly=t.mode==='monthly';
 return (monthly?'At or below ':'Below ')+summaryPriceGate(t.ceiling,'Covered-call rebuy ceiling',
  monthly?'Eligible monthly close ≤ the configured ceiling':'Eligible close < the configured ceiling');
}
function summaryPutRoll({terms:t}){
 return t.mode==='plain'?'None':summaryTenor(t.rollTenor)+' at '+summarySpotPercent(t.rollStrike,null,'Rollover strike','rollover spot')+
  ' of spot. Spot below '+summaryPriceGate(t.ceiling,'Short put rollover ceiling','Eligible expiry close < the configured ceiling')+'.';
}
function summaryAccumulatorRoll(row,p){
 return [].concat(summaryAccumulatorRollLines(row,p)).join(' · ');
}
function summaryDecReopen({terms:t},p){
 return t.reopen==='on'?'Later daily close above '+summaryPriceGate(t.reopenAbove??p.spot,'Decumulator reopening trigger',
  'Later daily close > the configured threshold. A blank threshold uses the entry spot.'):'Off';
}
function summaryOverlay(row,rows){
 return [].concat(summaryDecLines(row,rows)).join(' · ');
}
function summaryAccumulatorRollLines(row,p){
 const {terms:t}=row;
 if(t.mode==='plain')return 'One ticket';
 if(!p.rollEnabled)return 'Rollover off';
 const gate=t.useCeiling==='on'||t.mode==='retrace'?' · Spot < '+summaryPriceGate(t.ceiling,'Accumulator rollover ceiling',
  'Eligible daily close < the configured ceiling'):'';
 const timing=t.mode==='retrace'?summaryRetracement(t.retracePct)+' below peak · Later close':
  p.lag===0?'Same close eligible':'Wait '+summaryWait(p.lag);
 const extra=t.mode==='retrace'&&p.lag>1?' · Wait '+summaryWait(p.lag):'';
 return ['After KO · '+summarySpotPercent(t.rollStrike,null,'Rollover strike','rollover spot')+' strike'+gate,timing+extra];
}
function summaryStructureTerms(t,p,guarantee='GM',strikeTitle='Sale strike'){
 return summarySpotPercent(t.strike,p,strikeTitle,'ticket entry spot')+' strike · '+
  summarySpotPercent(t.ko,p,'Knock-out barrier','ticket entry spot')+' KO · '+summaryGuarantee(t,t.gm+'/'+t.tenor+'M')+' '+guarantee;
}
function summaryDecLines(row,rows){
 const {terms:t}=row;
 if(row.spec.type==='pair'){
  return [summaryStructureTerms({strike:t.decStrike,ko:t.decKO,gm:t.decGM,tenor:t.decTenor}),
   'Ticket ≥ '+summaryMinimum(t.decMinimum)];
 }
 if(t.mode!=='overlay')return summaryDash;
 const leg=rows.find(item=>item.spec.id===t.overlayPreset)?.terms;
 if(!leg)return summaryDash;
 return [summaryStructureTerms(leg),'Spot > '+summaryPriceGate(t.overlayAbove,'Decumulator overlay spot trigger','Eligible daily close > the configured threshold'),
  'Holdings ≥ '+summaryPriceGate(t.overlayMinimum,'Minimum holdings for the overlay','Shares held × NVDA close ≥ the configured threshold')+
  ' · Ticket ≥ '+summaryMinimum(leg.minimum)];
}
function summarySettlement(p){
 const months=Number(p.settlement);
 const scheduled=months===1?'Monthly settlement':'Settlement every '+mathButton(months+' months','Settlement cadence',
  'Scheduled trading-day interval = settlement months × trading days per model month',[
   months+' × '+D+' = '+(months*D)+' model trading days','Knock-out and maturity can trigger a separate settlement.'
  ]);
 return (p.monitor==='daily'?'Daily KO from the trade-day close':'KO at month-end closes')+' · '+scheduled;
}

function summaryPairedRule({spec,terms:t},p){
 const thresholdRules={
  buyBelow:['Accumulator entry ceiling','Eligible close ≤ the configured upper bound'],
  sellAbove:['Decumulator entry floor','Eligible close ≥ the configured lower bound'],
  buyBandLow:['Accumulator band floor','Eligible close ≥ the configured lower bound'],
  sellBandHigh:['Decumulator band ceiling','Eligible close ≤ the configured upper bound'],
  overlayMinimum:['Minimum holdings for the overlay','Shares held × NVDA close ≥ the configured threshold']
 };
 return pairedRuleLines(spec,t,optionQuoteMoney,(display,key)=>{
  if(thresholdRules[key])return summaryPriceGate(t[key],...thresholdRules[key],display);
  switch(key){
   case 'allocation':return summaryAllocation(t[key],p);
   case 'retracePct':return summaryRetracement(t[key]);
   case 'pairRatio':return mathButton(display,'Share ratio per fixing','Accumulator shares per fixing = decumulator shares per fixing × the ratio',[
    t.pairRatio+' accumulator share'+(t.pairRatio===1?'':'s')+' per decumulator share'
   ]);
   case 'maxShares':return mathButton(display,'Maximum shares','Room for a new purchase commitment = position cap − shares already held',[
    'Position cap = '+amount.format(t.maxShares)+' shares','The strategy opens a new purchase commitment after the prior one ends.'
   ]);
   case 'coreShares':return mathButton(display,'Shares kept in the core','Shares available to cover a decumulator = settled shares held − core shares, with a minimum of zero',[
    'Retained core = '+amount.format(t.coreShares)+' shares'
   ]);
   case 'earningsDay':return mathButton(display,'First model earnings day','The first earnings date is a model trading-day input',[
    'Trading day from entry = '+t.earningsDay
   ]);
   case 'earningsCycle':return mathButton(display,'Model earnings interval','Later earnings dates = first earnings day + 63 model trading days per quarter');
   case 'buyVol':
   case 'sellVol':return mathButton(display,key==='buyVol'?'Accumulator volatility ceiling':'Decumulator volatility floor',
    'Annualised realised volatility = standard deviation of 20 daily log returns × √252 × 100',[
     (key==='buyVol'?'Accumulator requires volatility ≤ ':'Decumulator requires volatility ≥ ')+display
    ]);
   case 'accReview':return mathButton(display,'Accumulator review month','Review at entry and at the sixth month-end close');
   case 'decReview':return mathButton(display,'Decumulator review months','Review at the third and ninth month-end closes');
   default:return display;
  }
 });
}

const summaryTables = [
 ['cash','Cash benchmarks',[['Rate (% p.a.)',(row,p)=>summaryRate(row.terms.rate??p.cashRate,row.terms.rate===null?
  'Cash earns the global annual carry rate, compounded':'Simple interest = starting cash × annual rate × elapsed years')],
  ['Interest rule',row=>row.terms.rate===null?'Global carry · compounded':'Simple · prorated']]],
 ['stock','Buy & hold',[summaryTerm('Starting capital invested','allocation',summaryAllocation),
  ['Trading rule',()=> 'Buy whole shares at entry and hold']]],
 ['dca','Monthly DCA',[['Monthly budget',(row,p)=>summaryDcaBudget(row.terms.sleevePct,p)+' of starting capital'],
  ['Skip above',row=>summaryDcaGate(row.terms.buyAbove)],
  ['Trading rule',()=> 'Buy whole shares at eligible monthly closes']]],
 ['call','Covered calls',[['Trading rule',summaryVariant],['Entry strike',summaryOptionStrike],
  summaryTerm('Tenor','tenor',summaryTenor),['Rebuy after assignment',summaryCallRebuy],
  ['Rewrite gate',row=>row.terms.mode==='plain'?summaryDash:row.terms.rewriteAboveCost==='on'?'Spot above share cost':'Any positive spot'],
  ['Entry pricing',summaryOptionSource]]],
 ['put','Short puts',[['Entry strike',summaryOptionStrike],['Expiry schedule',summaryPutEntry],
  ['Roll after unassigned expiry',summaryPutRoll],['After assignment',()=> 'Hold the shares'],['Entry pricing',summaryOptionSource]]],
 ['acc','Accumulators',[['Trading rule',summaryVariant,'compact'],
  [...summaryTerm('Entry strike','strike',summaryStrike),'compact'],
  [...summaryTerm('KO','ko',summaryKO),'compact'],['Guarantee / tenor',row=>summaryGuarantee(row.terms),'compact'],
  ['Ticket minimum',row=>summaryMinimum(row.terms.minimum),'compact'],
  ['Rollover / sequence',(row,p)=>row.spec.type==='pair'?summaryPairedRule(row,p):summaryAccumulatorRollLines(row,p),'rule'],
  ['DECU / overlay',(row,p,rows)=>summaryDecLines(row,rows),'rule'],
  ['SN pricing date',row=>summarySnDate(row.terms.snQuote?.asOf),'compact']]],
 ['dec','Decumulators',[['Sale strike',(row,p)=>summarySpotPercent(row.terms.strike,p,'Sale strike'),'compact'],
  [...summaryTerm('KO','ko',summaryKO),'compact'],['Guarantee / tenor',row=>summaryGuarantee(row.terms),'compact'],
  ['Ticket minimum',row=>summaryMinimum(row.terms.minimum),'compact'],['Reopen after KO',summaryDecReopen,'compact']]]
];

function summaryDcaGate(value){
 return value===null?'No cap':summaryPriceGate(value,'Monthly DCA price cap','Skip the monthly purchase when the close exceeds the cap');
}
function summarySnDate(asOf){
 return asOf?mathButton(asOf,'Structured note pricing date','Date recorded on the source quote',['Quote date = '+asOf]):summaryDash;
}
function pairedSummaryTerms(t,acc){
 const terms=acc?t:{strike:t.decStrike,ko:t.decKO,gm:t.decGM,tenor:t.decTenor,minimum:t.decMinimum};
 return summaryStructureTerms(terms,null,'guaranteed',acc?'Purchase strike':'Sale strike')+' · '+summaryMinimum(terms.minimum)+' minimum';
}

function summaryCards(rows,p){
 const items=[];
 function add(type,title,select,facts){
  const group=rows.filter(row=>row.spec.type===type&&select(row));
  if(group.length)items.push({type,title,facts:facts(group),custom:group.filter(row=>row.spec.custom)});
 }
 const all=()=>true;
 const plain=row=>row.terms.mode==='plain';
 const strikes=group=>summaryList(group,row=>summaryStrike(row.terms.strike,p));
 const optionStrikes=group=>summaryList(group,row=>summaryOptionStrike(row,p));
 const tenors=group=>summaryList(group,row=>summaryTenor(row.terms.tenor));
 const koTerms=group=>summaryUnique(group.map(({terms:t})=>summaryKO(t.ko,p)+' KO · '+summaryGuarantee(t,t.gm+'/'+t.tenor+'M')+' guaranteed'));
 add('cash','Cash benchmarks',all,group=>[
  summaryFact('Rates',summaryList(group,row=>summaryRate(row.terms.rate??p.cashRate,'Use the annual cash rate and apply the interest rule for that benchmark.'))+' p.a.'),
  summaryFact('Global cash carry',p.cashRate?summaryRate(p.cashRate,'Available cash compounds at the global annual rate.')+' p.a. compounded':'Off'),
  summaryFact('', 'Individual cash-rate rows accrue simple interest.')
 ]);
 add('stock','Buy & hold',all,group=>[
  summaryFact('Invest at entry',summaryList(group,row=>summaryAllocation(row.terms.allocation,p))+' of starting capital'),
  summaryFact('','Buy whole shares and hold through the scenario.')
 ]);
 add('dca','Monthly DCA',all,group=>[
  summaryFact('Monthly sleeve',summaryList(group,row=>summaryDcaBudget(row.terms.sleevePct,p))+' of starting capital'),
  summaryFact('Skip above',summaryList(group,row=>summaryDcaGate(row.terms.buyAbove))),
  summaryFact('','Buy whole shares at eligible monthly closes.')
 ]);
 add('call','Covered calls · Plain',plain,group=>[
  summaryFact('Strikes',optionStrikes(group)),summaryFact('Tenor',tenors(group)),
  summaryFact('','Write once at entry. Keep shares if unassigned or sale cash if assigned.')
 ]);
 add('call','Covered calls · Rebuy',row=>!plain(row),group=>[
  summaryFact('Strikes',optionStrikes(group)),summaryFact('Tenor',tenors(group)),
  ...summaryUnique(group.map(row=>row.terms.mode==='monthly'?
   'Next monthly close at or below '+summaryPriceGate(row.terms.ceiling,'Covered-call rebuy ceiling','Eligible monthly close ≤ the configured ceiling')+'.':
   'Can rebuy on assignment below '+summaryPriceGate(row.terms.ceiling,'Covered-call rebuy ceiling','Eligible close < the configured ceiling')+'.')).map(rule=>summaryFact('',rule)),
  summaryFact('Rewrite gate',summaryList(group,row=>row.terms.rewriteAboveCost==='on'?'Spot above share cost':'Any positive spot'))
 ]);
 add('put','Short puts · Plain',plain,group=>[
  summaryFact('Strikes',optionStrikes(group)),
  summaryFact('Cash sleeves',summaryList(group,row=>summaryPutEntry(row,p))),
  summaryFact('','Keep cash after an unassigned expiry. Hold any assigned shares.')
 ]);
 add('put','Short puts · Rollover',row=>!plain(row),group=>[
  summaryFact('Entry strikes',optionStrikes(group)),
  ...summaryUnique(group.map(summaryPutRoll)).map(rule=>summaryFact('Roll if unassigned',rule)),
  summaryFact('','The last possible expiry is '+mathButton('M'+MONTHS,'Last possible short put expiry',
   'A rollover tenor is capped at the model horizon of '+MONTHS+' months.')+'.')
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
   summaryFact('',summaryPairedRule(row,p).join(' ')),summaryFact('ACCU',pairedSummaryTerms(row.terms,true)),
   summaryFact('DECU',pairedSummaryTerms(row.terms,false))
  ]});
 }
 add('dec','Decumulators',all,group=>[
  ...summaryUnique(group.map(row=>summaryStructureTerms(row.terms,p,'guaranteed'))).map(rule=>summaryFact('',rule)),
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
   line.insertAdjacentHTML('beforeend',value);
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
    if(Array.isArray(value)){
     for(const line of value){
      const detail=summaryElement('span','','summary-rule-line');
      detail.innerHTML=line;
      cell.append(detail);
     }
    }else cell.innerHTML=value??'';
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
 const signature=JSON.stringify([summaryView,rows,p.cashRate,p.spot,p.capital,p.rollEnabled,p.lag,p.monitor,p.settlement]);
 if(signature===summarySignature)return;
 summarySignature=signature;
 $('summary-cards').setAttribute('aria-pressed',String(summaryView==='cards'));
 $('summary-tables').setAttribute('aria-pressed',String(summaryView==='tables'));
 $('strategy-summary-schedule').innerHTML=summarySettlement(p);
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
