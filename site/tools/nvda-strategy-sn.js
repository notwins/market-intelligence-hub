'use strict';

function nvdaSnQuoteData(editions){
 if(!Array.isArray(editions))return null;
 const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value));
 const quote=editions.filter(item=>item?.id==='sn'&&validDate(item.asOf)&&Array.isArray(item.rows))
  .sort((a,b)=>b.asOf.localeCompare(a.asOf))[0];
 if(!quote)return null;
 const rows=[];
 const guarantees=new Set();
 for(const row of quote.rows){
  const tenor=row?.months,ko=row?.ko;
  if(!Number.isInteger(tenor)||tenor<1||tenor>12||!Number.isFinite(ko)||ko<=0||ko>300||!Array.isArray(row.strikes))continue;
  const terms=row.guarantees??quote.guarantees;
  if(!Array.isArray(terms))continue;
  const tradingDays=Number.isInteger(row.days)&&row.days>0?row.days:null;
  const strikes=new Map();
  for(const [i,gm] of terms.entries()){
   if(!Number.isInteger(gm)||gm<1||gm>tenor||strikes.has(gm))continue;
   const strike=row.strikes[i];
   strikes.set(gm,Number.isFinite(strike)&&strike>0&&strike<=300?strike:null);
   guarantees.add(gm);
  }
  rows.push({tenor,ko,tradingDays,strikes});
 }
 if(!rows.length||!guarantees.size)return null;
 return {asOf:quote.asOf,rows,guarantees:[...guarantees].sort((a,b)=>a-b)};
}

function mountNvdaSnPricing({onSelect,getSpot}={}){
 const host=document.getElementById('nvda-sn-pricing');
 if(!host)return;
 const data=nvdaSnQuoteData(window.AccumulatorQuotes);
 const percentage=new Intl.NumberFormat('en-SG',{maximumFractionDigits:2});
 const date=new Intl.DateTimeFormat('en-SG',{dateStyle:'long',timeZone:'UTC'});
 const make=(tag,text,className)=>{
  const element=document.createElement(tag);
  if(text)element.textContent=text;
  if(className)element.className=className;
  return element;
 };
 const header=make('div',null,'section-head');
 const titleBlock=make('div');
 const title=make('h2','NVDA SN accumulator pricing');
 title.id='nvda-sn-pricing-title';
 titleBlock.append(title);
 if(data){
  const caption=make('p',null,'sub');
  const stamp=make('time',date.format(new Date(data.asOf+'T12:00:00Z')));
  stamp.dateTime=data.asOf;
  caption.append('Indicative pricing dated ',stamp,' SGT · Normal SN · Monthly settlement');
  titleBlock.append(caption);
 }
 const links=make('div',null,'report-actions');
 for(const [label,anchor] of [['Open original pricing','library'],['Pricing archive','pricing-archive']]){
  const link=make('a',label,'outline');
  link.href='accumulator-beta.html#'+anchor;
  link.target='_blank';
  link.rel='noopener';
  links.append(link);
 }
 header.append(titleBlock,links);
 host.replaceChildren(header);
 if(!data){
  const empty=make('p','The published SN grid could not be loaded here. Open the original pricing page to check available quotes.','sub');
  empty.setAttribute('role','status');
  host.append(empty);
  return;
 }

 const help=make('p',typeof onSelect==='function'?
  'Select a quoted strike to add an accumulator strategy. Strike and knock-out levels are percentages of the initial fixing.':
  'Strike and knock-out levels are percentages of the initial fixing.','nvda-sn-help');
 const filters=make('div',null,'nvda-sn-filters');
 filters.setAttribute('role','group');
 filters.setAttribute('aria-label','SN pricing tenor');
 const wrapper=make('div',null,'nvda-sn-table-scroll');
 wrapper.tabIndex=0;
 wrapper.setAttribute('role','region');
 wrapper.setAttribute('aria-label','NVDA SN strike pricing');
 const table=make('table',null,'nvda-sn-table');
 table.id='nvda-sn-quote-table';
 const head=table.createTHead().insertRow();
 for(const label of ['Tenor','Trading days','Knock-out',...data.guarantees.map(gm=>gm+'M guarantee')]){
  const cell=make('th',label);
  cell.scope='col';
  head.append(cell);
 }
 const body=table.createTBody();
 const tenors=[...new Set(data.rows.map(row=>row.tenor))].sort((a,b)=>a-b);
 const buttons=new Map();
 const source='Indicative issuer quote dated '+date.format(new Date(data.asOf+'T12:00:00Z'))+' SGT.';
 function quoteLevel(label,percent){
  const spot=getSpot?.();
  return Number.isFinite(spot)?[source,
   'Dashboard entry spot '+figureMathMoney(spot)+' × '+percentage.format(percent)+'% = '+figureMathMoney(spot*percent/100)+' '+label+'.']:
   [source,percentage.format(percent)+'% of the initial fixing.'];
 }
 function showTenor(tenor){
  for(const [value,button] of buttons)button.setAttribute('aria-pressed',String(value===tenor));
  body.replaceChildren();
  for(const row of data.rows){
   if(tenor!==0&&tenor!==row.tenor)continue;
   const item=body.insertRow();
   const term=make('th',row.tenor+'M');
   term.scope='row';
   item.append(term);
   const daysCell=item.insertCell();
   if(row.tradingDays===null)daysCell.textContent='—';
   else daysCell.innerHTML=mathButton(String(row.tradingDays),'Quoted trading days','Trading-day count supplied in the issuer quote.',
    [source,row.tenor+'-month tenor. Quoted trading days '+row.tradingDays+'.']);
   const koCell=item.insertCell();
   const ko=make('button',percentage.format(row.ko)+'%','figure-math-trigger');
   ko.type='button';
   ko.setAttribute('aria-haspopup','dialog');
   ko.addEventListener('click',()=>showFigureMath('Quoted knock-out','Dollar knock-out = initial fixing × quoted knock-out percentage.',
    quoteLevel('knock-out',row.ko),'The accumulator may stop at the applicable knock-out observation.',null,ko));
   koCell.append(ko);
   for(const gm of data.guarantees){
    const cell=item.insertCell();
    const strike=row.strikes.get(gm);
    if(strike==null){
     cell.textContent='—';
     cell.setAttribute('aria-label',row.strikes.has(gm)?'No quoted strike':'Guarantee unavailable for this tenor');
     continue;
    }
    const label=percentage.format(strike)+'%';
    const select=make('button',label,'nvda-sn-strike');
    select.type='button';
    select.setAttribute('aria-haspopup','dialog');
    select.setAttribute('aria-label','View '+row.tenor+'M SN, '+percentage.format(row.ko)+'% knock-out, '+gm+
     'M guarantee and '+label+' strike');
    const action=onSelect?{label:'Use quoted terms',run:()=>onSelect({
     asOf:data.asOf,strike,ko:row.ko,gm,tenor:row.tenor,tradingDays:row.tradingDays
    })}:null;
    select.addEventListener('click',()=>showFigureMath('Quoted accumulator strike','Dollar strike = initial fixing × quoted strike percentage.',
     [...quoteLevel('strike',strike),row.tenor+'-month tenor, '+gm+' guaranteed months and '+percentage.format(row.ko)+'% knock-out.'],
     'The percentage comes from the indicative quote.',action,select));
    cell.append(select);
   }
  }
 }
 for(const tenor of [0,...tenors]){
  const button=make('button',tenor?tenor+'M':'All tenors','outline');
  button.type='button';
  button.setAttribute('aria-controls',table.id);
  button.addEventListener('click',()=>showTenor(tenor));
  buttons.set(tenor,button);
  filters.append(button);
 }
 wrapper.append(table);
 const note=make('p','A dash indicates an unavailable quote. Quoted trading days are reference data. The strategy uses the dashboard’s observation and settlement settings.','sub');
 host.append(help,filters,wrapper,note);
 showTenor(0);
}
