/* Reuses the option calculator's imported and browser-saved NVDA quotes. */
(() => {
 'use strict';
 const chainKey='market-intel.nvda-pricing.latest-chain.v1';
 const savedKey='market-intel.nvda-pricing.saved-options.v1';
 const archiveKey='market-intel.nvda-pricing.table-archive.v1';
 const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:4});
 const shortDate=new Intl.DateTimeFormat('en-SG',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 const USDate=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/New_York'});
 const sideForType={call:'C',put:'P'};
 const basisNames={bid:'Bid',mid:'Midpoint',ask:'Ask',last:'Last trade'};
 const quotedFields=Object.keys(basisNames);
 const isoDay=ts=>new Date(ts).toISOString().slice(0,10);
 const validDay=date=>{
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const ts=Date.parse(date+'T00:00:00Z');
  return Number.isFinite(ts)&&isoDay(ts)===date;
 };
 const positive=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;
 const premiumValue=(value,limit)=>positive(value)&&value<=limit?value:null;
 const labelDate=value=>shortDate.format(Date.parse(value+'T00:00:00Z'));
 const moneyText=value=>positive(value)||value===0?money.format(value):'—';

 function readStorage(key){
  try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}
 }

 function nearestMonth(asOf,expiry){
  const when=Date.parse(expiry+'T00:00:00Z');
  const first=new Date(asOf+'T00:00:00Z');
  const date=first.getUTCDate();
  first.setUTCDate(1);
  let best=0,delta=Infinity;
  for(let m=0;m<=13;m++){
   const month=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+m,1));
   const lastDay=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate();
   month.setUTCDate(Math.min(date,lastDay));
   const difference=Math.abs(month.getTime()-when);
   if(difference<delta){best=m;delta=difference;}
  }
  return best>=1&&best<=12?best:null;
 }

 function standardizedRow(raw,asOf,spot){
  if(!raw||!validDay(raw.expiry)||raw.expiry<=asOf||!['C','P'].includes(raw.side)||
     !positive(raw.strike)||raw.strike>20000)return null;
  const months=nearestMonth(asOf,raw.expiry);
  if(!months)return null;
  const limit=raw.side==='C'?spot:raw.strike;
  const bid=premiumValue(raw.bid,limit),ask=premiumValue(raw.ask,limit),last=premiumValue(raw.last,limit);
  const mid=bid!==null&&ask!==null&&ask>=bid?(bid+ask)/2:premiumValue(raw.mid,limit);
  if(bid===null&&ask===null&&mid===null&&last===null)return null;
  return {side:raw.side,strike:raw.strike,expiry:raw.expiry,months,bid,ask,mid,last};
 }

 function normalizeChain(raw){
  if(raw?.mode!=='imported_cboe_csv'||!validDay(raw.asOf)||!positive(raw.spot)||
     raw.spot>10000||!Array.isArray(raw.rows))return null;
  const rows=raw.rows.map(row=>standardizedRow(row,raw.asOf,raw.spot)).filter(Boolean);
  if(!rows.length)return null;
  return {mode:raw.mode,asOf:raw.asOf,spot:raw.spot,rows};
 }

 function cacheSnapshot(snapshot){
  const clean=normalizeChain(snapshot);
  if(!clean)return false;
  try{
   localStorage.setItem(chainKey,JSON.stringify(clean));
   return true;
  }catch{return false;}
 }

 function savedSnapshots(){
  const results=new Map();
  function add(item,premium,spot,asOf){
   if(item?.valueMode!=='quote'||typeof item.basis!=='string'||!/\bCboe\b/i.test(item.basis)||
      !validDay(asOf)||!positive(spot)||spot>10000)return;
   const row=standardizedRow({...item,mid:premium},asOf,spot);
   if(!row)return;
   const key=asOf+':'+spot;
   if(!results.has(key))results.set(key,{asOf,spot,source:'Cboe saved quote',rows:new Map()});
   const contractKey=row.side+':'+row.strike+':'+row.expiry;
   if(!results.get(key).rows.has(contractKey))results.get(key).rows.set(contractKey,row);
  }
  const saved=readStorage(savedKey);
  if(Array.isArray(saved)){
   for(const item of saved.slice(0,500))if(item)add(item,item.market,item.spot,item.quoteDate);
  }
  const archive=readStorage(archiveKey);
  if(archive?.version===1){
   if(Array.isArray(archive.draft)){
    for(const item of archive.draft)if(item)add(item,item.price,item.spot,item.quoteDate);
   }
   if(Array.isArray(archive.snapshots)){
    for(const table of archive.snapshots){
     if(!Array.isArray(table?.picks))continue;
     for(const item of table.picks)if(item)add(item,item.price,item.spot??table.referenceSpot,item.quoteDate||table.quoteDate);
    }
   }
  }
  return [...results.values()].map(set=>({...set,rows:[...set.rows.values()]}));
 }

 function getSnapshots(frame){
  const snapshots=[];
  // The calculator and the dashboard are served from the same origin.
  try{
   const active=normalizeChain(frame?.contentWindow?.NvdaPricingSource?.read());
   if(active)snapshots.push({...active,source:'Cboe imported chain'});
  }catch{}
  const cached=normalizeChain(readStorage(chainKey));
  if(cached&&!snapshots.some(item=>item.asOf===cached.asOf&&item.spot===cached.spot)){
   snapshots.push({...cached,source:'Cboe browser snapshot'});
  }
  snapshots.push(...savedSnapshots());
  return snapshots.sort((a,b)=>b.asOf.localeCompare(a.asOf));
 }

 function formatValues(row){
  return quotedFields.filter(key=>row[key]!==null).map(key=>basisNames[key]+' '+moneyText(row[key])).join(' · ');
 }

 function renderDialog(){
  const dialog=document.createElement('dialog');
  dialog.id='strategy-quote-dialog';
  dialog.setAttribute('aria-labelledby','strategy-quote-title');
  dialog.innerHTML=`
   <header class="parameters-header">
    <div><h2 id="strategy-quote-title"></h2><p class="sub">Opening premium per share in US dollars</p></div>
    <button type="button" class="outline" data-quote="close">Close</button>
   </header>
   <form class="strategy-quote-body" method="dialog">
    <div class="report-actions strategy-quote-modes" role="group" aria-label="Premium source">
     <button type="button" class="outline" data-quote-mode="theoretical">Theoretical</button>
     <button type="button" class="outline" data-quote-mode="quote">Uploaded or saved quotes</button>
    </div>
    <div class="inputs strategy-quote-controls">
     <label>Simulated expiry<select data-quote="tenor"></select></label>
     <div class="report-actions strategy-quote-shortcuts" aria-label="Expiry shortcuts">
      <button type="button" class="outline" data-quote-months="3">3M</button>
      <button type="button" class="outline" data-quote-months="6">6M</button>
     </div>
    </div>
    <section data-quote="theoretical">
     <div class="inputs strategy-quote-controls">
      <label>Strike (US$)<input type="number" data-quote="strike" min=".001" max="20000" step=".001" inputmode="decimal"></label>
     </div>
     <p data-quote="model-price" class="strategy-quote-value" role="status"></p>
     <p data-quote="model-inputs" class="sub"></p>
    </section>
    <section data-quote="market" hidden>
     <p class="sub">Use a dated Cboe quote for this entry. Future entries and marks use the simulator model.</p>
     <div class="inputs strategy-quote-controls" data-quote="market-controls">
      <label>Quote source<select data-quote="source"></select></label>
      <label>Listed contract<select data-quote="contract"></select></label>
      <label>Premium basis<select data-quote="basis"></select></label>
     </div>
     <p data-quote="market-price" class="strategy-quote-value" role="status"></p>
     <p data-quote="market-note" class="sub"></p>
     <div class="report-actions strategy-quote-links">
      <a class="outline" href="nvda-options-pricing.html" target="_blank" rel="noopener">Open pricing table</a>
      <button type="button" class="outline" data-quote="refresh">Refresh quotes</button>
     </div>
    </section>
    <footer class="strategy-quote-actions report-actions">
     <button type="button" class="outline" data-quote="cancel">Cancel</button>
     <button type="submit" class="outline primary-action" data-quote="apply">Use contract</button>
    </footer>
   </form>`;
  return dialog;
 }

 function addStyles(){
  if(document.getElementById('strategy-quote-styles'))return;
  const style=document.createElement('style');
  style.id='strategy-quote-styles';
  style.textContent=`
   #strategy-quote-dialog{width:min(690px,calc(100vw - 24px));max-width:none;max-height:calc(100dvh - 24px);padding:0;border:1px solid #d8cbed;border-radius:16px;background:#fff;color:var(--ink,#17243a);box-shadow:0 18px 65px #17243a45}
   #strategy-quote-dialog::backdrop{background:#17243a72}
   #strategy-quote-dialog .strategy-quote-body{display:grid;gap:12px;padding:16px 22px}
   #strategy-quote-dialog .strategy-quote-modes,#strategy-quote-dialog .strategy-quote-links{flex-wrap:wrap}
   #strategy-quote-dialog .strategy-quote-modes [aria-pressed=true]{background:#ece6f8;border-color:#a08ac9}
   #strategy-quote-dialog .strategy-quote-controls{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));align-items:end;margin-block:0 8px}
   #strategy-quote-dialog .strategy-quote-shortcuts{align-items:center}
   #strategy-quote-dialog .strategy-quote-value{font-weight:700;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;margin-block:8px}
   #strategy-quote-dialog .strategy-quote-links{margin-block-start:10px}
   #strategy-quote-dialog .strategy-quote-actions{justify-content:flex-end;border-top:1px solid #e6e8ee;padding:12px 0 0}
   #strategy-quote-dialog [hidden]{display:none}
  `;
  document.head.append(style);
 }

 function openStrategyQuotePicker(context,onPick){
  if(!Object.hasOwn(sideForType,context?.type)||typeof onPick!=='function')return false;
  const existing=document.getElementById('strategy-quote-dialog');
  if(existing?.open)return false;
  existing?.remove();
  addStyles();

  const dialog=renderDialog();
  const get=key=>dialog.querySelector('[data-quote="'+key+'"]');
  const modes=[...dialog.querySelectorAll('[data-quote-mode]')];
  const tenor=get('tenor'),strike=get('strike'),source=get('source'),contract=get('contract'),basis=get('basis');
  const theoretical=get('theoretical'),market=get('market'),apply=get('apply'),marketControls=get('market-controls');
  const side=sideForType[context.type],kind=side==='C'?'call':'put';
  const today=Object.fromEntries(USDate.formatToParts(new Date()).map(({type,value})=>[type,value]));
  const asOf=validDay(context.asOf)?context.asOf:[today.year,today.month,today.day].join('-');
  let mode='theoretical',snapshots=[],contracts=[],selection=null;
  const parentFocus=document.activeElement;
  dialog.querySelector('#strategy-quote-title').textContent='Choose NVDA '+kind+' pricing';
  for(let month=1;month<=12;month++)tenor.add(new Option(month+' months',month));
  tenor.value=Number.isInteger(context.tenor)&&context.tenor>=1&&context.tenor<=12?context.tenor:3;
  strike.value=positive(context.strike)?Number(context.strike.toFixed(3)):context.spot;

  function refreshSnapshots(){
   snapshots=getSnapshots(document.getElementById('option-pricing-frame'));
   snapshots=snapshots.filter(item=>item.asOf<=asOf&&item.rows.some(row=>row.side===side&&row.expiry>asOf));
   source.replaceChildren(...snapshots.map((item,i)=>new Option(item.source+' · '+labelDate(item.asOf)+' · spot '+moneyText(item.spot),i)));
  }

  function updateContracts(){
   const snapshot=source.value===''?null:snapshots[Number(source.value)];
   const check=positive(strike.valueAsNumber)?strike.valueAsNumber:context.strike;
   contracts=snapshot?snapshot.rows.filter(row=>row.side===side&&row.months===Number(tenor.value)&&row.expiry>asOf):[];
   contracts.sort((a,b)=>Math.abs(a.strike-check)-Math.abs(b.strike-check)||a.expiry.localeCompare(b.expiry)||a.strike-b.strike);
   contract.replaceChildren(...contracts.map((row,i)=>new Option(moneyText(row.strike)+' strike · '+labelDate(row.expiry)+' · '+formatValues(row),i)));
   updateBasis();
  }

  function updateBasis(){
   const row=contract.value===''?null:contracts[Number(contract.value)];
   const previous=basis.value;
   const available=row?quotedFields.filter(key=>row[key]!==null):[];
   basis.replaceChildren(...available.map(key=>new Option(basisNames[key]+' · '+moneyText(row[key]),key)));
   if(available.includes(previous))basis.value=previous;
   updatePrice();
  }

  function updatePrice(){
   selection=null;
   const months=Number(tenor.value),k=strike.valueAsNumber;
   if(mode==='theoretical'){
    const model=positive(k)&&k<=20000&&typeof window.option==='function'&&positive(context.spot)&&
     Number.isFinite(context.iv)&&Number.isFinite(context.rate)
     ? window.option(context.type,context.spot,k,months/12,context.iv/100,context.rate/100):null;
    if(positive(k)&&strike.validity.valid)selection={type:context.type,strike:k,months,basis:'theoretical',premium:null,
     asOf:null,expiry:null,source:'Theoretical'};
    const modelOutput=get('model-price');
    if(Number.isFinite(model)){
     modelOutput.innerHTML='Model premium '+mathButton(moneyText(model),'Theoretical option premium',
      context.type==='put'?'American binomial put value at the chosen strike and expiry.':'Black–Scholes call value at the chosen strike and expiry.',
      ['Spot '+moneyText(context.spot)+' · Strike '+moneyText(k)+' · Tenor '+months+' months',
       'Implied volatility '+context.iv+'% · Pricing rate '+context.rate+'%',
       'Model result '+figureMathMoney(model,4)+' per share.'])+' per share';
    }else modelOutput.textContent='The premium will be calculated when you apply the strategy.';
    const iv=Number.isFinite(context.iv)?context.iv+'% IV':'dashboard IV';
    const rate=Number.isFinite(context.rate)?context.rate+'% pricing rate':'dashboard pricing rate';
    get('model-inputs').textContent='Scenario spot '+moneyText(context.spot)+' · '+iv+' · '+rate+'. The model reprices when these inputs change.';
   }else{
    const snapshot=source.value===''?null:snapshots[Number(source.value)];
    const row=contract.value===''?null:contracts[Number(contract.value)];
    const key=basis.value;
    if(snapshot&&row&&quotedFields.includes(key)&&positive(row[key])){
     selection={type:context.type,strike:row.strike,months,basis:key,premium:row[key],asOf:snapshot.asOf,
      expiry:row.expiry,source:snapshot.source,referenceSpot:snapshot.spot};
    }
    marketControls.hidden=!snapshots.length;
    contract.disabled=!contracts.length;
    basis.disabled=!row;
    const marketOutput=get('market-price');
    if(selection){
     marketOutput.innerHTML=basisNames[key]+' '+mathButton(moneyText(selection.premium),'Selected market premium',
      'Use the '+basisNames[key].toLowerCase()+' premium per share from the selected quote.',
      ['Quote date '+labelDate(snapshot.asOf)+' · Listed expiry '+labelDate(row.expiry),
       'Quote spot '+moneyText(snapshot.spot)+' · Strike '+moneyText(row.strike),
       'Selected premium '+figureMathMoney(selection.premium,4)+' per share.'])+
      ' per share · '+labelDate(selection.expiry)+' listed expiry';
    }else marketOutput.textContent=snapshots.length?'No '+months+'M '+kind+' quotes in this source.':
     'No eligible uploaded or saved '+kind+' quotes for '+labelDate(asOf)+'.';
    const notes=selection?[
     'US quote date '+labelDate(snapshot.asOf)+' · source spot '+moneyText(snapshot.spot)+' · '+months+'M simulation bucket.',
     snapshot.asOf!==asOf?'Simulated entry '+labelDate(asOf)+'. The premium and month bucket come from the quote date.':'',
     Math.abs(snapshot.spot-context.spot)>.01?'Scenario spot '+moneyText(context.spot)+' differs from the quote’s stock price.':'',
     key!=='bid'?'Only the bid is the quoted selling side.':''
    ].filter(Boolean):snapshots.length?['Choose another simulated expiry or quote source.']:
     ['Import the Cboe CSV or save a quoted contract in the pricing table, then refresh here.'];
    get('market-note').textContent=notes.join(' ');
   }
   apply.disabled=!selection;
  }

  function setMode(next){
   mode=next;
   theoretical.hidden=next!=='theoretical';
   market.hidden=next!=='quote';
   for(const button of modes)button.setAttribute('aria-pressed',String(button.dataset.quoteMode===mode));
   if(next==='quote'){refreshSnapshots();updateContracts();}
   else updatePrice();
  }

  function updateTenor(){
   if(mode==='quote')updateContracts();
   else updatePrice();
  }

  modes.forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.quoteMode)));
  dialog.querySelectorAll('[data-quote-months]').forEach(button=>button.addEventListener('click',()=>{
   tenor.value=button.dataset.quoteMonths;updateTenor();
  }));
  tenor.addEventListener('change',updateTenor);
  strike.addEventListener('input',updatePrice);
  source.addEventListener('change',updateContracts);
  contract.addEventListener('change',updateBasis);
  basis.addEventListener('change',updatePrice);
  get('refresh').addEventListener('click',()=>{refreshSnapshots();updateContracts();});
  get('close').addEventListener('click',()=>dialog.close());
  get('cancel').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{dialog.remove();if(parentFocus?.isConnected)parentFocus.focus();});
  dialog.querySelector('form').addEventListener('submit',event=>{
   event.preventDefault();
   if(!selection)return;
   const result={...selection};
   dialog.close();
   onPick(result);
  });

  document.body.append(dialog);
  setMode('theoretical');
  dialog.showModal();
  return true;
 }

 window.NvdaStrategyQuotes={cacheSnapshot};
 window.openStrategyQuotePicker=openStrategyQuotePicker;
})();
