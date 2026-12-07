'use strict';

const strategyGroupLabels={control:'Controls',core:'Core Strategies',combination:'Combinations'};
const namedStrategyFamilies=new Set(['acc','dec','call','put','stock','sell','buy']);

function strategyGroup(spec){
 const control=spec.type==='cash'||spec.type==='dca'||spec.type==='stock';
 return spec.custom?(control?'control':'combination'):spec.group??(control?'control':'combination');
}

function strategyActionHTML(label,type){
 const family=namedStrategyFamilies.has(type)?type:'stock';
 return '<strong class="strategy-action strategy-action-'+family+'">'+escapeHtml(label)+'</strong>';
}

function strategyNameHTML(spec,p,label=strategyName(spec,p)){
 return strategyGroup(spec)==='combination'||!namedStrategyFamilies.has(spec.type)?escapeHtml(label):
  strategyActionHTML(label,spec.stockAction==='sell'?'sell':spec.type);
}

function strategyRowClass(spec){
 return family[spec.type]+(strategyGroup(spec)==='control'?' strategy-control':'');
}

function strategyClause(conditions,action){
 return '(IF) '+conditions.join(' (&) ')+' (THEN) '+action;
}

const summaryPercent = number => precise.format(number)+'%';
const summaryMonths = number => number+'M';
const summaryPrice = number => '$'+amount.format(number);
const summaryDash = '—';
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
function summaryPutEntry({spec,terms:t},p){
 const tenor=t.optionQuote?.months??(spec.putTenor?t.tenor:null);
 const sleeves=tenor===null?t.sleeves:1;
 return mathButton(tenor===null?sleeves+' monthly expiries':'One at '+tenor+'M','Cash-secured put sleeves',
  'Cash per sleeve = starting capital ÷ number of expiries',[
   figureMathMoney(p.capital)+' ÷ '+sleeves+' = '+figureMathMoney(p.capital/sleeves)+' per sleeve',
   tenor===null?'One expiry each month through M'+sleeves:'Opening contract expiry month = '+tenor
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
function summaryPutRoll({spec,terms:t}){
 const tenor=t.optionQuote?.months??(spec.putTenor?t.tenor:null);
 if(spec.rollPut==='sleeve'||tenor!==null&&t.mode==='plain'){
  const maxTenor=spec.rollPut==='sleeve'?t.rollTenor:tenor;
  const strike=spec.rollPut==='sleeve'?t.rollStrike:t.strike;
  return 'Up to '+summaryTenor(maxTenor)+' at '+summarySpotPercent(strike,null,'Rollover strike','rollover spot')+
   ' of spot, capped by time remaining.';
 }
 if(t.mode==='plain')return 'Stops after each original expiry.';
 return 'Up to '+summaryTenor(t.rollTenor)+' at '+summarySpotPercent(t.rollStrike,null,'Rollover strike','rollover spot')+
  ' of spot. Spot below '+summaryPriceGate(t.ceiling,'Short put rollover ceiling','Eligible expiry close < the configured ceiling')+'.';
}
function summaryDecReopen({terms:t},p){
 return t.reopen==='on'?'Later daily close above '+summaryPriceGate(t.reopenAbove??p.spot,'Decumulator reopening trigger',
  'Later daily close > the configured threshold. A blank threshold uses the entry spot.'):'Off';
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
  buyBelow:['Accumulator entry ceiling',t.lookbackDays?'Eligible close < the configured upper bound':'Eligible close ≤ the configured upper bound'],
  sellAbove:['Decumulator entry floor',t.lookbackDays?'Eligible close > the configured lower bound':'Eligible close ≥ the configured lower bound'],
  buyBandLow:['Accumulator band floor','Eligible close ≥ the configured lower bound'],
  sellBandHigh:['Decumulator band ceiling','Eligible close ≤ the configured upper bound'],
  overlayMinimum:['Minimum holdings for the overlay','Shares held × NVDA close ≥ the configured threshold'],
  exitAbove:['Full-exit price gate','Eligible daily close > the configured exit price']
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
   case 'decGain':
   case 'sellGain':return mathButton(display,key==='decGain'?'Decumulator gain threshold':'Full-exit gain threshold',
    'Threshold close = weighted average cost of settled shares × (1 + required gain)',[
     'Required gain = '+summaryPercent(t[key])
    ]);
   case 'lookbackDays':return mathButton(display,'Two-week price range',
    'Compare the current close with the preceding '+(t.lookbackDays-1)+' simulated closes',[
     'Observation window = '+t.lookbackDays+' trading closes, including the current close'
    ]);
   default:return display;
  }
 },strategyActionHTML);
}

function strategyRuleLines(spec,p,t,render=false){
 if(spec.type==='pair')return render?summaryPairedRule({spec,terms:t},p):pairedRuleLines(spec,t);
 const run=render?strategyActionHTML:label=>label;
 const price=(value,title)=>render?summaryPriceGate(value,title,'Configured price threshold'):optionQuoteMoney(value);
 const pullback=value=>render?summaryRetracement(value):value+'%';
 const tenor=value=>render?summaryTenor(value):value+'M';
 const action=(label,type)=>'Run '+run(label,type);
 const clip='time remains in the simulation';
 if(spec.type==='call'){
  const strategy='CC '+(t.optionQuote?optionQuoteMoney(t.optionQuote.strike):t.strike)+' ('+t.tenor+'m)';
  const write=action(strategy,'call');
  const opening=[strategyClause(['At entry'],action('Buy Shares','buy')+' and '+write)];
  if(t.mode==='plain')return [...opening,strategyClause(['Expires unassigned',clip],write+' for up to '+tenor(t.tenor))];
  const rewrite=t.rewriteAboveCost==='on'?['spot above average share cost']:[];
  const buyGate=t.mode==='fast'?'spot below ':'month-end spot at or below ';
  return [...opening,
   strategyClause(['Previous call expired unassigned','eligible monthly close',...rewrite],write),
   strategyClause(['Shares were assigned',buyGate+price(t.ceiling,'Covered-call rebuy ceiling'),clip],
    action('Buy Shares','buy')+' and '+write)];
 }
 if(spec.type==='put'){
  const strike=t.optionQuote?.strike!==undefined?optionQuoteMoney(t.optionQuote.strike):t.strike;
  const single=t.optionQuote?.months??(spec.putTenor?t.tenor:null);
  const entry=action('SP '+strike+(single===null?' Ladder':' ('+single+'m)'),'put');
  const opening=[strategyClause(['At entry'],entry)];
  if(t.mode==='plain'&&single===null)return [...opening,strategyClause(['Sleeve expires unassigned'],'Keep cash')];
  const renewTenor=t.mode==='plain'?single:t.rollTenor;
  const renewStrike=t.mode==='plain'?t.strike:t.rollStrike;
  const gate=t.mode==='plain'||spec.rollPut==='sleeve'?[]:['spot below '+price(t.ceiling,'Short put rollover ceiling')];
  return [...opening,strategyClause(['Expires unassigned',...gate,clip],
   action('SP '+renewStrike,'put')+' for up to '+tenor(renewTenor)),
   strategyClause(['Assigned'],'Hold the shares')];
 }
 if(spec.type==='acc'){
  const acc=action('ACCU '+t.ko+'ko '+t.strike+'s','acc');
  const rules=[strategyClause(['At entry'],acc)];
  if(t.mode!=='plain'&&p.rollEnabled){
   const gate=t.useCeiling==='on'||t.mode==='retrace'?['spot below '+price(t.ceiling,'Accumulator rollover ceiling')]:[];
   const timing=t.mode==='retrace'?['later close at least '+pullback(t.retracePct)+' below the running peak']:
    p.lag?['at least '+(render?summaryWait(p.lag):p.lag+' trading days')+' after KO']:[];
   rules.push(strategyClause(['ACCU knocked out',...gate,...timing,'ticket is funded',clip],
    action('ACCU '+t.ko+'ko '+t.rollStrike+'s','acc')));
  }
  const dec=specs.find(item=>item.id===t.overlayPreset);
  if(t.mode==='overlay'&&dec){
   const leg=strategyTerms(dec,p);
   const label=leg.strike===105&&leg.gm===3&&leg.tenor===9?'DECU 105':'DECU '+leg.strike+' '+leg.gm+'/'+leg.tenor;
   rules.push(strategyClause(['Spot above '+price(t.overlayAbove,'Decumulator overlay price trigger'),
    'holdings value at least '+price(t.overlayMinimum,'Minimum overlay holdings'),
    'eligible shares cover the DECU ticket',clip],action(label,'dec')));
  }
  return rules;
 }
 if(spec.type==='dec'){
  const label=t.strike===105&&t.gm===3&&t.tenor===9?'DECU 105':'DECU '+t.strike+' '+t.gm+'/'+t.tenor;
  const dec=action(label,'dec');
  return [strategyClause(['At entry'],action('Buy Shares','buy')+' and '+dec),
   ...(t.reopen==='on'?[strategyClause(['DECU knocked out','later close above '+price(t.reopenAbove??p.spot,'Decumulator reopening trigger'),
    'eligible shares cover the DECU ticket',clip],dec)]:[])];
 }
 return [];
}

function strategyRuleText(spec,p,t=strategyTerms(spec,p)){
 return strategyRuleLines(spec,p,t).join(' ');
}

const summaryTables = [
 ['cash','Cash benchmarks',[['Rate (% p.a.)',(row,p)=>summaryRate(row.terms.rate??p.cashRate,row.terms.rate===null?
  'Cash earns the global annual carry rate, compounded':'Simple interest = starting cash × annual rate × elapsed years')],
  ['Interest rule',row=>row.terms.rate===null?'Global carry · compounded':'Simple · prorated']]],
 ['stock','Shares',[['Starting capital invested',(row,p)=>row.spec.stockAction==='sell'?summaryDash:summaryAllocation(row.terms.allocation,p)],
  ['Trading rule',row=>row.spec.stockAction==='sell'?'Sell the starting shares at the entry close and hold cash.':'Buy whole shares at entry and hold.']]],
 ['dca','DCA',[['Monthly budget',(row,p)=>summaryDcaBudget(row.terms.sleevePct,p)+' of starting capital'],
  ['Skip above',row=>summaryDcaGate(row.terms.buyAbove)],
  ['Trading rule',()=> 'Buy whole shares at eligible monthly closes']]],
 ['call','Covered calls',[['Entry strike',summaryOptionStrike],summaryTerm('Tenor','tenor',summaryTenor),
  ['Roll after unassigned expiry',row=>row.terms.mode==='plain'?'Up to '+summaryTenor(row.terms.tenor)+' based on time remaining.':
   row.terms.rewriteAboveCost==='on'?'Eligible month-end spot above share cost.':'Eligible positive month-end close.'],
  ['After assignment',row=>row.terms.mode==='plain'?'Hold cash.':summaryCallRebuy(row)],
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
function summaryElement(tag,text='',className=''){
 const element=document.createElement(tag);
 if(text)element.textContent=text;
 if(className)element.className=className;
 return element;
}
function strategyRulesList(lines){
 const list=summaryElement('ul','','strategy-rule-list');
 for(const text of lines){
  const line=summaryElement('li');
  line.innerHTML=text;
  list.append(line);
 }
 return list;
}
function summaryFields(rows,group){
 if(group==='combination')return [['',rows,[['Conditions and actions',
  (row,p)=>strategyRuleLines(row.spec,p,row.terms,true),'rule']]]];
 return summaryTables.flatMap(([type,title,fields])=>{
  const matching=rows.filter(row=>row.spec.type===type);
  if(!matching.length)return [];
  const columns=type==='acc'&&!matching.some(row=>row.terms.snQuote)?
   fields.filter(([label])=>label!=='SN pricing date'):fields;
  return [[title,matching,columns]];
 });
}
function appendSummaryIdentity(cell,row,p,group){
 if(group==='combination'&&!row.spec.custom){
  cell.append(summaryElement('span',row.code,'strategy-combination-code'));
 }else{
  cell.insertAdjacentHTML('beforeend',strategyNameHTML(row.spec,p,row.name));
  cell.append(' ',summaryElement('small',row.code,'strategy-code'));
 }
 if(row.spec.custom)cell.append(summaryElement('small','Custom'));
}
function buildSummaryCards(rows,p,group,allRows){
 return summaryFields(rows,group).flatMap(([title,members,fields])=>{
  if(group==='combination')return members.map(row=>{
   const item=summaryElement('article','','rule strategy-combination-card '+family[row.spec.type]);
   const heading=summaryElement('h4');
   appendSummaryIdentity(heading,row,p,group);
   item.append(heading,strategyRulesList(strategyRuleLines(row.spec,p,row.terms,true)));
   return item;
  });
  const item=summaryElement('article','','rule strategy-family-card '+family[members[0].spec.type]);
  item.append(summaryElement('h4',title));
  for(const row of members){
   const entry=summaryElement('div','','strategy-card-entry');
   const heading=summaryElement('h5');
   appendSummaryIdentity(heading,row,p,group);
   entry.append(heading);
   const facts=summaryElement('dl');
   for(const [label,read] of fields){
    const value=read(row,p,allRows);
    if(value==null||value===summaryDash)continue;
    const fact=summaryElement('div');
    const detail=summaryElement('dd');
    detail.innerHTML=Array.isArray(value)?value.join(' · '):value;
    fact.append(summaryElement('dt',label),detail);
    facts.append(fact);
   }
   entry.append(facts);
   item.append(entry);
  }
  return [item];
 });
}
function buildSummaryTables(rows,p,group,allRows){
 return summaryFields(rows,group).map(([title,members,columns])=>{
  const type=members[0].spec.type;
  const section=summaryElement('section','','summary-family '+(group==='combination'?'pair-strategy':family[type]));
  if(title)section.append(summaryElement('h4',title));
  const scroll=summaryElement('div','','summary-table-scroll');
  scroll.tabIndex=0;
  scroll.setAttribute('role','region');
  scroll.setAttribute('aria-label',(title||strategyGroupLabels[group])+' strategy table');
  const table=summaryElement('table','','summary-table '+(group==='combination'?'strategy-combination-table':'summary-table-'+type));
  const head=table.createTHead().insertRow(),body=table.createTBody();
  for(const [label,,style] of [[group==='combination'?'Strategy code':'Strategy name'],...columns]){
   const cell=summaryElement('th',label,style?'summary-cell-'+style:'');cell.scope='col';head.append(cell);
  }
  for(const item of members){
   const row=body.insertRow();
   row.dataset.strategy=item.spec.id;
   const name=summaryElement('th');name.scope='row';
   appendSummaryIdentity(name,item,p,group);
   row.append(name);
   for(const [,read,style] of columns){
    const cell=row.insertCell(),value=read(item,p,allRows);
    if(style)cell.className='summary-cell-'+style;
    if(Array.isArray(value))cell.append(strategyRulesList(value));
    else cell.innerHTML=value??'';
   }
  }
  scroll.append(table);
  section.append(scroll);
  return section;
 });
}

function strategySummaryGroups(rows,p){
 return Object.entries(strategyGroupLabels).flatMap(([group,title])=>{
  const members=rows.filter(row=>strategyGroup(row.spec)===group);
  if(!members.length)return [];
  if(group==='combination')members.sort((a,b)=>Number(Boolean(b.terms.lookbackDays))-Number(Boolean(a.terms.lookbackDays)));
  const section=summaryElement('section','','strategy-group strategy-group--'+group);
  section.id='strategy-summary-'+group;
  const heading=summaryElement('h3',title,'strategy-group-heading');
  heading.id=section.id+'-title';
  section.setAttribute('aria-labelledby',heading.id);
  const content=summaryElement('div','',summaryView==='cards'?'legend-grid summary-cards':'summary-tables');
  content.append(...(summaryView==='cards'?buildSummaryCards(members,p,group,rows):buildSummaryTables(members,p,group,rows)));
  section.append(heading,content);
  return [section];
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
 $('strategy-summary-content').replaceChildren(...strategySummaryGroups(rows,p));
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
