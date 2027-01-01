(function(){'use strict';
const C=window.SIBetaCore,E=C.escape,$=id=>document.getElementById(id),form=$('si-form'),KEY='market-si-beta2-v1',LIMIT=30;
const urlParams=new URLSearchParams(window.location?.search||'');
const sweetSpotSeed=$('si-sweet-spot-seed')?.textContent;
const sweetSpotRows=sweetSpotSeed?JSON.parse(sweetSpotSeed):[];
const sweetSpotRefs=new Set(sweetSpotRows.map(row=>row.reference));
const latestSeed=$('si-latest-combo-seed')?.textContent;
const latestCombo=latestSeed?JSON.parse(latestSeed):null;
const latestVariants=(latestCombo?.variants||[]).map(({quotes,comparison,...terms})=>({
 ...terms,comparison,
 rows:quotes.map(quote=>({...terms,...quote,source_date:latestCombo.source_date,
  reference_date:latestCombo.reference_date,
  currency:latestCombo.currency,tenor_source_value:latestCombo.tenor_source_value,
  coupon_pct:quote.coupon_pct??terms.coupon_pct??latestCombo.coupon_pct,
  source_kind:'indicative_pricing',coupon_basis:'unconfirmed'}))
}));
const latestRows=latestVariants.flatMap(variant=>variant.rows);
const latestRefs=new Set(latestRows.map(row=>row.reference));
const photoPricing=window.SIBetaPhotoPricing;
const photoRows=photoPricing?.rows||[];
const photoHighlights=new Set(photoPricing?.highlights||[]);
const photoRefs=new Set(photoRows.map(row=>row.reference));
const datedRefs=new Set([...latestRefs,...photoRefs]);
const decemberRows=window.SIWorkspace?.decemberRows(sweetSpotRows)||sweetSpotRows;
const extraRefs=new Set(decemberRows.filter(row=>!sweetSpotRefs.has(row.reference)).map(row=>row.reference));
let labRows=[],labStatus='loading',workspace;
const pricingRows=[...latestRows,...photoRows.filter(row=>!latestRefs.has(row.reference)),...(window.SIBetaIndicativePricing?.rows||[]),...decemberRows];
const pricingById=new Map(pricingRows.map(row=>[row.reference,row]));
const excludedFromPDF=new Set();
const pricingView=urlParams.get('pricing');
let pages=[],watch=[],activeId='',dirty=false,list=pricingView==='28dec'?'photo':pricingView==='indicative'?'pricing':'all',assets={},loading=new Set(),revisions={},busy=false,removed=null,storageOK=true,pdfURL='';
const WATERMARK_KEY='market-si-beta2-logo-watermark',LOGO_BASE='assets/company-logos/';
let showWatermarks=true,logoIndexPromise,chart=C.chartOptions();
const CHART_KEY='market-si-beta2-chart',MOA_KEY='market-si-beta2-moa-v1';
const EQUITY_KEY='market-si-beta2-equity-pages',TERMS_KEY='market-si-beta2-terms-page';
let includeEquity=false,includeTerms=false;
try{
 includeEquity=localStorage.getItem(EQUITY_KEY)==='on';
 includeTerms=localStorage.getItem(TERMS_KEY)==='on';
}catch{/* Session-only options. */}
let moaLibrary=null;
const bosFiles=window.SIBosHistory;
let bosArchive=null,bosWorking=!!bosFiles;
try{const saved=localStorage.getItem(MOA_KEY);if(saved)moaLibrary=C.parseMoa(JSON.parse(saved));}catch{/* Allow a fresh private import. */}
try{chart=C.chartOptions(JSON.parse(localStorage.getItem(CHART_KEY)||'null'));}catch{/* Keep the defaults. */}
const logoImages=new Map();
try{showWatermarks=localStorage.getItem(WATERMARK_KEY)!=='off';}catch{/* The toggle can still work for this session. */}
const active=()=>pages.find(p=>p.id===activeId),id=()=>crypto.randomUUID(),notice=msg=>{$('app-status').textContent=msg;clearTimeout(notice.timer);notice.timer=setTimeout(()=>{$('app-status').textContent='';},9000);};
function bounded(promise,message,ms=20000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));}
function logoIndex(){
 if(!logoIndexPromise){
  logoIndexPromise=bounded(fetch(LOGO_BASE+'company-logos.json').then(async response=>{
   if(!response.ok)throw Error('Logo library unavailable.');
   const data=await response.json();
   if(data.schema_version!==1||!Array.isArray(data.companies))throw Error('Invalid logo library.');
   const index=new Map();
   for(const {ticker,file} of data.companies){
    if(typeof ticker==='string'&&typeof file==='string'&&/^[A-Za-z0-9][A-Za-z0-9.-]*\.webp$/.test(file))index.set(ticker,file);
   }
   for(const [alias,ticker] of Object.entries(data.aliases||{})){
    if(!index.has(alias)&&index.has(ticker))index.set(alias,index.get(ticker));
   }
   return index;
  }), 'Logo library timed out.', 5000).catch(()=>{logoIndexPromise=undefined;return new Map();});
 }
 return logoIndexPromise;
}
async function embedLogo(file){
 const response=await fetch(LOGO_BASE+file);
 if(!response.ok)throw Error('Company logo unavailable.');
 const url=URL.createObjectURL(await response.blob());
 try{
  const img=new Image();
  await bounded(new Promise((resolve,reject)=>{
   img.onload=resolve;
   img.onerror=reject;
   img.src=url;
  }), 'Company logo could not be read.', 5000);
  // SVG is rasterized as an image for PDF export. Embed a PNG so the SVG has no external image dependency.
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,320/Math.max(img.naturalWidth,img.naturalHeight));
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
  canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  return canvas.toDataURL('image/png');
 }finally{URL.revokeObjectURL(url);}
}
async function companyLogo(...tickers){
 if(typeof fetch!=='function')return '';
 const index=await logoIndex();
 const file=tickers.map(C.symbol).map(ticker=>index.get(ticker)).find(Boolean);
 if(!file)return '';
 if(!logoImages.has(file)){
  logoImages.set(file,bounded(embedLogo(file),'Company logo timed out.',7000).catch(()=>{
   logoImages.delete(file);
   return '';
  }));
 }
 return logoImages.get(file);
}
function renderPage(page,data,number,total,watermarks=showWatermarks,links,{chartsOnly=false,landscape=false,sourceOnly=false}={}){
 // Only the creator preview and its personal exports use browser-local records.
 const enriched=sourceOnly?data:Object.fromEntries(page.shares.map(s=>{
  const info=data[s.symbol]||{};
  return [s.symbol,{...info,
   ...(moaLibrary?{moaPct:C.matchMoa(moaLibrary,info.moaTicker,info.moaCurrency,info.isin),moaSource:moaLibrary.label}:{}),
   bosCalls:bosArchive?.listings.get(info.bosKey)
  }];
 }));
 return C.svg(page,enriched,number,total,{showWatermarks:watermarks,links,chart,chartsOnly,landscape,priceCover:!chartsOnly});
}
function invalidatePDF(){if(pdfURL)URL.revokeObjectURL(pdfURL);pdfURL='';$('pdf-ready').hidden=true;for(const name of ['download-pdf','open-pdf'])$(name).removeAttribute('href');}
function protectEdits(){if(busy)return true;if(!dirty)return false;workspace?.open('edit');notice('Apply or discard your changes in Review & export before continuing.');$('pending-edits').scrollIntoView({behavior:'smooth',block:'center'});return true;}
const payoffInput=(key,field)=>form.elements[`payoff_${key}_${field}`];
function fillPayoffTerms(value){
 const terms=C.payoffTerms(value);
 form.elements.payoff_source.value=terms.source;
 for(const [key] of C.payoffCases)for(const field of C.payoffFields)payoffInput(key,field).value=terms.cases[key][field];
}
function readPayoffTerms(){
 return C.payoffTerms({
  source:form.elements.payoff_source.value,
  cases:Object.fromEntries(C.payoffCases.map(([key])=>[key,
   Object.fromEntries(C.payoffFields.map(field=>[field,payoffInput(key,field).value]))]))
 });
}
function normalize(p){if(!p||typeof p!=='object'||!Array.isArray(p.shares)||p.shares.length>4)throw Error('Invalid collection page.');const b=C.blank();for(const k of ['ko','ki','strike','step','months','coupon'])b[k]=C.num(p[k]);for(const k of ['currency','tenorUnit','couponBasis','kiType','date','issuer','notes'])if(typeof p[k]==='string')b[k]=p[k].slice(0,k==='notes'?180:50);b.payoffTerms=C.payoffTerms(p.payoffTerms);b.tenorUnit='months';b.firstStep=p.firstStep===undefined?2:C.num(p.firstStep);b.id=typeof p.id==='string'?p.id.slice(0,80):id();b.shares=p.shares.map(s=>({symbol:C.symbol(s.symbol),fixing:C.num(s.fixing),moaPct:C.num(s.moaPct),name:String(s.name||'').slice(0,60),description:String(s.description||'').slice(0,280)}));if(p.source&&C.isReference(p.source.reference))b.source={reference:p.source.reference,date:/^\d{4}-\d{2}-\d{2}$/.test(p.source.date)?p.source.date:'',rounded:!C.isIndicativeReference(p.source.reference),review:!!p.source.review,couponAssumed:p.source.couponAssumed===true,bonusEnhanced:p.source.bonusEnhanced===true};return b;}
function persist(){try{localStorage.setItem(KEY,JSON.stringify({version:1,pages,watch,activeId}));storageOK=true;}catch{storageOK=false;notice('Browser storage is unavailable. Use Save collection to keep these pages.');}}
let savedCollectionPresent=false;
function restore(){try{const raw=localStorage.getItem(KEY);if(!raw)return;savedCollectionPresent=true;if(raw.length>500000)throw Error();const s=JSON.parse(raw);if(s.version!==1||!Array.isArray(s.pages)||s.pages.length>LIMIT)throw Error();pages=s.pages.map(normalize);if(new Set(pages.map(p=>p.id)).size!==pages.length)throw Error();watch=Array.isArray(s.watch)?s.watch.filter(C.isReference).slice(0,3000):[];activeId=pages.some(p=>p.id===s.activeId)?s.activeId:pages[0]?.id||'';}catch{savedCollectionPresent=true;pages=[];notice('Saved collection could not be read. It has not been overwritten; you can load a collection backup.');}}
$('share-inputs').innerHTML=Array.from({length:4},(_,i)=>`<div class="share-picker">
 <label class="share-number" for="si-share-${i}">Share ${i+1}${i?' · Optional':''}</label>
 <div class="share-picker-field">
  <input id="si-share-${i}" name="share${i}" role="combobox" aria-label="Share ${i+1}" aria-autocomplete="list" aria-expanded="false" aria-controls="si-share-options-${i}" autocomplete="off" maxlength="30" placeholder="${['NVDA','MSFT','939 HK','AMZN'][i]}">
  <button type="button" aria-label="Show share ${i+1} suggestions" aria-controls="si-share-options-${i}" tabindex="-1"><span aria-hidden="true"></span></button>
 </div>
 <div id="si-share-options-${i}" class="share-picker-list" role="listbox" aria-label="Share ${i+1} suggestions" hidden></div>
</div>`).join('');
const picker=window.SISharePicker?.mount($('share-inputs'),{escape:E,logoBase:LOGO_BASE});
let pickerLogos=new Map();
function updateSharePicker(){
 if(!picker)return;
 const prices=window.MarketPrices;
 const bos=window.BOSEquity;
 picker.update(window.SISharePicker.groups({
  instruments:prices.instruments()||[],profiles:window.ShareStaticData?.records()||[],
  watchlist:window.WatchlistMembership?.members||[],resolve:ticker=>prices.resolve(ticker),
  symbol:C.symbol,logos:pickerLogos,
  marketCap(item,profile){
   const match=item&&bos?.recordFor(item);
   const byId=profile&&bos?.valuationById(profile.bbTicker)?.row;
   return match?.marketCapUsdBillions??(byId?.currency===profile?.currency?byId?.marketCapUsdBillions:null);
  }
 }));
}
if(picker){
 updateSharePicker();
 logoIndex().then(index=>{pickerLogos=index;updateSharePicker();renderLibrary();renderPageLists();});
 for(const event of ['market-prices-updated','bos-equity-updated','share-static-updated'])
  document.addEventListener(event,updateSharePicker);
}
$('share-details').innerHTML=Array.from({length:4},(_,i)=>`<div class="share-detail"><strong>Share ${i+1} details</strong><label>Manual reference price<input name="fixing${i}" type="number" min="0.000001" step="any" placeholder="Use dated close"></label><label>MOA margin (%)<input name="moa${i}" type="number" min="0" max="100" step="any" placeholder="Use matched private rate"></label><label>Company name<input name="name${i}" maxlength="60" placeholder="From feed when available"></label><label>Company description<textarea name="description${i}" rows="2" maxlength="280" placeholder="Optional override; matched profile used when blank"></textarea></label></div>`).join('');
function fill(p=C.blank()){picker?.close();fillPayoffTerms(p.payoffTerms);for(const k of ['ko','ki','strike','step','months','coupon','currency','tenorUnit','couponBasis','kiType','firstStep','date','issuer','notes'])form.elements[k].value=p[k]??'';for(let i=0;i<4;i++){const s=p.shares[i]||{};form.elements['share'+i].value=s.symbol||'';form.elements['fixing'+i].value=s.fixing??'';form.elements['moa'+i].value=s.moaPct??'';form.elements['name'+i].value=s.name||'';form.elements['description'+i].value=s.description||'';}picker?.sync();dirty=false;$('form-errors').textContent='';$('apply-page').textContent=active()?'Update one-pager':'Create one-pager';$('editor-title').textContent=active()?`Edit one-pager ${pages.indexOf(active())+1}`:'Create a one-pager';$('editor-note').textContent=p.source?`Based on ${p.source.reference}. ${C.isIndicativeReference(p.source.reference)?'Indicative pricing transcribed from photos.':'Imported terms remain rounded and photo-unverified.'}${p.source.couponAssumed&&p.couponBasis==='per_annum'?' Coupon assumed p.a.':''}`:'Start with one to four shares. All entered terms stay on this device.';}
function read(){const p=active()?structuredClone(active()):C.blank();for(const k of ['ko','ki','strike','step','months','coupon'])p[k]=C.num(form.elements[k].value);for(const k of ['currency','tenorUnit','couponBasis','kiType','date','issuer','notes'])p[k]=form.elements[k].value.trim();p.firstStep=C.num(form.elements.firstStep.value);p.payoffTerms=readPayoffTerms();p.shares=[];for(let i=0;i<4;i++){const s=form.elements['share'+i].value.trim();if(s)p.shares.push({symbol:C.symbol(s),fixing:C.num(form.elements['fixing'+i].value),moaPct:C.num(form.elements['moa'+i].value),name:form.elements['name'+i].value.trim(),description:form.elements['description'+i].value.trim()});}return p;}
const pdfPlan=collection=>window.SIEquityPages?.plan(collection,includeEquity,includeTerms,true)||
 collection.map(page=>({kind:'si',page}));
const pdfCount=collection=>pdfPlan(collection).length;
const combinedPages=()=>pages.filter(page=>!excludedFromPDF.has(page.id));
const termSummary=(page)=>[
 ['tenor',page.months==null?'Tenor —':`${page.months}m`],
 ['coupon',`Coupon ${displayPct(page.coupon)}`],
 ['strike',`Strike ${displayPct(page.strike)}`],
 ['ko',`KO ${displayPct(page.ko)}`],
 ['step',`Step-down ${page.step==null?'—':C.fmt(page.step,4)+' pp'}`],
 ['ki',`KI ${displayPct(page.ki)}`],
];
const displayPct=value=>value==null?'—':C.pct(value);
function pricingName(page,index){
 const tickers=page.shares.map(share=>share.symbol);
 return `<span class="si-pricing-name"><span class="si-pricing-identity"><span class="si-page-position">${index+1}</span>${libraryShares({shares:tickers})}<span class="si-page-reference">${E(page.currency)}${page.source?.reference?' · '+E(page.source.reference):''}</span></span><span class="si-pricing-terms">${termSummary(page).map(([term,label])=>`<span data-pricing-term="${term}">${E(label)}</span>`).join('')}</span></span>`;
}
function renderPDFChoices(){
 $('pdf-selection').hidden=!pages.length;
 $('pdf-page-choices').innerHTML=pages.map((page,index)=>`<label class="pdf-page-choice"><input type="checkbox" data-pdf-page="${E(page.id)}"${excludedFromPDF.has(page.id)?'':' checked'}>${pricingName(page,index)}</label>`).join('');
}
function updatePDFChoices(selection){
 for(const checkbox of $('pdf-page-choices').querySelectorAll?.('[data-pdf-page]')||[]){
  checkbox.checked=!excludedFromPDF.has(checkbox.dataset.pdfPage);
 }
 $('pdf-selection-fields').disabled=busy;
 $('pdf-select-all').disabled=selection.length===pages.length;
 $('pdf-clear-all').disabled=!selection.length;
 $('pdf-selection-summary').textContent=`${selection.length} of ${pages.length} selected · ${pdfCount(selection)} PDF pages`;
}
function togglePDFPage(event){
 const checkbox=event.target;
 if(busy||!checkbox.dataset.pdfPage)return;
 if(checkbox.checked)excludedFromPDF.delete(checkbox.dataset.pdfPage);
 else excludedFromPDF.add(checkbox.dataset.pdfPage);
 invalidatePDF();
 buttons();
}
function selectAllPDFPages(include){
 if(busy)return;
 excludedFromPDF.clear();
 if(!include)pages.forEach(page=>excludedFromPDF.add(page.id));
 invalidatePDF();
 buttons();
}

function renderPDFPage(entry,data,number,total,watermarks,links=[],sourceOnly=false){
 const {kind,page,share}=entry;
 if(kind==='charts')return renderPage({...page,shares:entry.shares},data,number,total,watermarks,links,{chartsOnly:true,sourceOnly});
 if(kind==='si')return renderPage(page,data,number,total,watermarks,links,{sourceOnly});
 if(kind==='landscape')return renderPage({...page,shares:[share]},data,number,total,watermarks,links,{chartsOnly:true,landscape:true,sourceOnly});
 if(kind==='terms')return window.SIEquityPages.termsSvg(page,data,number,total);
 if(kind==='research')return window.CompanyResearchPdf.svg(entry.research,{number,total,links});
 return window.SIEquityPages.svg(share,data[share.symbol]||{},number,total,
  {showWatermarks:watermarks,links,source:page.source?.reference});
}
function buttons(){const p=active(),selection=combinedPages();
 updatePDFChoices(selection);
 $('logo-watermark').disabled=busy;
 $('load-moa').disabled=busy;
 $('clear-moa').disabled=busy;
 $('clear-moa').hidden=!moaLibrary;
 $('moa-status').textContent=moaLibrary?`${moaLibrary.rates.size} rates loaded · ${moaLibrary.label} · private to this browser.`:'Load your private MOA file once, or enter a margin on any share.';
 $('chart-display').disabled=busy;
 $('chart-years').value=String(chart.years);
 for(const key of C.overlayKeys)$('chart-'+key).checked=chart[key];
 $('chart-cone').checked=chart.cone;
 $('include-equity').checked=includeEquity;
 $('include-equity').disabled=busy;
 $('include-terms').checked=includeTerms;
 $('include-terms').disabled=busy;
 const plan=p?pdfPlan([p]):[];
 const research=plan.filter(entry=>entry.kind==='research');
 const symbols=[...new Set(research.map(entry=>entry.share.symbol))].join(', ');
 const extra=[p&&`${p.shares.length} landscape cone chart${p.shares.length===1?'':'s'}`,includeEquity&&'one extended profile per share',
  research.length&&`${research.length} ${symbols} research page${research.length===1?'':'s'}`,
  includeTerms&&'one SI schedule page'].filter(Boolean).join(' + ');
 $('equity-pages-note').textContent=p?`${plan.length} A4 pages · main page + ${extra}`:'Add appendices to the selected PDF.';
 $('logo-watermark').setAttribute('aria-pressed',String(showWatermarks));
 $('logo-watermark-state').textContent=showWatermarks?'On':'Off';
$('pdf-one').disabled=!p||dirty||busy||bosWorking||loading.has(p?.id);$('pdf-all').disabled=!selection.length||dirty||busy||bosWorking||selection.some(page=>loading.has(page.id));for(const k of ['duplicate-page','remove-page','refresh-page'])$(k).disabled=!p||dirty||busy||(k==='refresh-page'&&loading.has(p?.id));for(const k of ['apply-page','apply-pending','discard-pending','new-page','undo-remove','backup-pages','restore-pages'])$(k).disabled=busy;$('pending-edits').hidden=!dirty;$('apply-pending').textContent=p?'Apply changes':'Create one-pager';$('page-count').textContent=pages.length;$('pdf-all').textContent=`Combined PDF${pages.length?' ('+pdfCount(selection)+')':''}`;
 workspace?.state(busy||bosWorking,dirty,pages.length);
 $('pdf-zip').disabled=$('pdf-all').disabled;
 $('pdf-zip').textContent=`Separate PDFs (ZIP)${pages.length?' · '+selection.length:''}`;
}
function preflight(p){const messages=[];if(!p||loading.has(p.id)){$('data-check').hidden=true;return;}const data=assets[p.id]||{},missingPrice=[],missingHistory=[],missingDescription=[];for(const s of p.shares){const d=data[s.symbol]||{};if(C.reference(p,s,d).value===null)missingPrice.push(s.symbol);if(C.chartWindow(d,chart).prices.length<2)missingHistory.push(s.symbol);if(!(s.description||d.description))missingDescription.push(s.symbol);}if(missingPrice.length)messages.push('Reference price unavailable: '+missingPrice.join(', ')+'. Enter a manual reference price or choose a date with a saved close.');if(missingHistory.length)messages.push('Price history unavailable: '+missingHistory.join(', ')+'.');if(missingDescription.length)messages.push('Company description not supplied: '+missingDescription.join(', ')+'. Add it in share details.');$('data-check').hidden=!messages.length;$('data-check-text').textContent=messages.join(' ')+' The PDF will retain these gaps.';}
function renderEquityPreview(){const p=active(),holder=$('equity-preview');
 holder.hidden=!p;
 const plan=p&&holder.open?pdfPlan([p]):[];
 $('equity-preview-pages').innerHTML=plan.slice(1).map((entry,i)=>
  renderPDFPage(entry,assets[p.id]||{},i+2,plan.length,showWatermarks)).join('');
}
function renderPageLists(){
 const previousScroll=$('page-tabs').scrollTop||0;
 const previousActive=$('page-tabs').dataset.active;
 $('page-tabs').innerHTML=pages.map((page,index)=>`<button type="button" role="tab" id="tab-${E(page.id)}" aria-controls="preview" aria-selected="${page.id===activeId}" tabindex="${page.id===(activeId||pages[0]?.id)?0:-1}" data-page="${E(page.id)}">${pricingName(page,index)}</button>`).join('');
 $('page-tabs').dataset.active=activeId;
 const tab=$('page-tabs').querySelector?.('[aria-selected=true]');
 if(tab&&activeId!==previousActive)$('page-tabs').scrollTop=tab.offsetTop-$('page-tabs').offsetTop;
 else $('page-tabs').scrollTop=previousScroll;
 renderPDFChoices();
}
function render(){const p=active();
 renderPageLists();
 renderEquityPreview();
 renderConeChecks();
 if(p){$('preview').innerHTML=renderPage(p,assets[p.id]||{},1,pdfCount([p]));$('preview').setAttribute('aria-labelledby','tab-'+p.id);}else{$('preview').removeAttribute('aria-labelledby');$('preview').innerHTML='<div class="empty-preview"><span>▤</span><h3>Your first one-pager starts here</h3><p>Complete the terms above or choose “Add page” from the reference list below.</p></div>';}
 const savedHistory=p?.shares.flatMap(s=>{
  const day=assets[p.id]?.[s.symbol]?.historyAsOf;
  return day?[s.symbol+' through '+C.displayDate(day)]:[];
 });
 $('preview-status').classList.toggle('dirty',dirty);$('preview-status').textContent=dirty?'The preview shows the last applied terms. Apply changes below before exporting.':p?(loading.has(p.id)?'Loading dated share data…':`Page ${pages.indexOf(p)+1} of ${pages.length} · ${p.shares.map(s=>s.symbol).join(' + ')} · ${storageOK?'saved in this browser':'not saved; download a collection backup'}${savedHistory.length?' · Saved history '+savedHistory.join(', '):''}`):'No pages yet.';preflight(p);buttons();}
function reviewedListing(item){
 if(!item)return null;
 const keys=[item.ticker,...(item.aliases||[])];
 const mappings=(window.BOSEquity?.reviewedListings||[]).filter(m=>m.verified===true&&m.currency===item.currency&&
  (!m.listingId||m.listingId===item.id)&&keys.includes(m.ticker));
 const matches=[...new Set(mappings.map(m=>m.instrumentId))];
 return matches.length===1?{instrumentId:matches[0],currency:item.currency}:null;
}
function renderConeChecks(){
 const p=active(),holder=$('cone-checks');holder.hidden=!p||!chart.cone;
 if(!p||!chart.cone){$('cone-check-rows').innerHTML='';return;}
 $('cone-check-rows').innerHTML=p.shares.map(share=>{
  const d=assets[p.id]?.[share.symbol]||{},check=C.coneAnalysis(d),model=check.primary;
  if(!model?.points)return `<section><h4>${E(share.symbol)}</h4><p>${E(loading.has(p.id)?'Loading source checks…':model?.reason||'History unavailable.')}</p></section>`;
  const anchor=`${d.currency||''} ${C.fmt(model.anchor.close,4)} · ${d.quoteSource||'Saved close'} · ${model.anchor.date}`;
  const rows=check.models.map(m=>`<dl class="cone-source-row" data-cone-source="${E(m.id)}">
   <div><dt>Source</dt><dd>${E(m.label)}${m.id==='bos'?` · ${m.splits} documented split${m.splits===1?'':'s'}`:''}</dd></div>
   <div><dt>Sample</dt><dd>${m.count} monthly returns<small>${E(m.from)} to ${E(m.to)}</small></dd></div>
   <div><dt>Full-sample annual volatility</dt><dd>${E(C.fmt(m.sigma*Math.sqrt(12)*100,1)+"%")}</dd></div>
   <div><dt>12-month ±2 SD range</dt><dd>${E(C.fmt(m.points[12].values[0],2))} – ${E(C.fmt(m.points[12].values[4],2))}</dd></div>
   <div><dt>Shared-date annual volatility</dt><dd>${Number.isFinite(m.matchedSigma)?E(C.fmt(m.matchedSigma*Math.sqrt(12)*100,1)+"%"):"Not comparable"}<small>${m.matchedCount} shared returns</small></dd></div>
   <div><dt>Shared-date check</dt><dd>${m.id===model.id?'Primary volatility source':m.review?'Review differences':`Volatility difference ${Number.isFinite(m.volGap)?(m.volGap<.001?'under 0.1%':C.fmt(m.volGap*100,1)+'%'):'unavailable'}`}</dd></div>
   <div class="cone-source-basis"><dt>Price basis</dt><dd>${E(m.basis||'Source basis unconfirmed')}${!m.splitAdjusted?' · diagnostic only':''}</dd></div>
  </dl>`).join('');
  return `<section><h4>${E(share.symbol)} · ${check.review?'Review source differences':check.matched?'Shared dates checked':check.models.length>1?'Source dates not comparable':'Single-source estimate'}</h4><p>Starts from ${E(anchor)}</p>${rows}${check.excluded?.length?`<p>${E(check.excluded.join('; '))}.</p>`:''}</section>`;
 }).join('');
}
async function chartHistory(item,valuation){
 const listing=valuation?.row||reviewedListing(item);
 if(!listing||listing.currency!==item?.currency)return null;
 const [history,editions]=await Promise.all([
  window.ShareLabData?.historyFor({id:`bb:${listing.instrumentId}|${listing.currency}`,currency:listing.currency}).catch(()=>null),
  window.BOSEquity?.valuationHistoryFor?.(item)?.catch(()=>[]),
 ]);
 const snapshots=[...(editions||[]),...(valuation?[valuation]:[])];
 return {overlays:C.valuationPoints(listing,history,snapshots),forward:window.SIEarnings?.forwardEstimates(listing,history,snapshots)};
}
async function collectData(p,cache=new Map()){
 await window.ShareStaticData?.load();
 const result={};
 const pricingCutoff=datedRefs.has(p.source?.reference)?p.date:'';
 const throughPricingDate=point=>point[0]<=pricingCutoff;
 await Promise.all(p.shares.map(async share=>{
  const cacheKey=JSON.stringify([share.symbol,pricingCutoff]);
  if(!cache.has(cacheKey))cache.set(cacheKey,(async()=>{
  const ticker=C.symbol(share.symbol);
  const hongKong=/^(\d{1,4})(?:\.HK| HK)?$/.exec(ticker);
  const publicTicker=hongKong?hongKong[1].padStart(4,'0')+'.HK':libraryAliases[ticker]||ticker;
  const archiveTicker=hongKong?Number(hongKong[1])+' HK':ticker;
  const priceListing=window.MarketPrices.resolve(publicTicker)||window.MarketPrices.resolve(archiveTicker);
  const item=priceListing||window.BOSEquity?.itemFor(publicTicker)||window.BOSEquity?.itemFor(archiveTicker);
  const profile=window.ShareStaticData?.find(item||archiveTicker)||(!item&&window.ShareStaticData?.find(publicTicker));
  const facts=profile?{name:profile.name,description:window.ShareStaticData.summary(profile),staticProfile:profile,profileImportedOn:window.ShareStaticData.metadata().importedOn}:{};
  const logo=companyLogo(item?.ticker,profile?.publicTicker,ticker);
  let market,valuation=window.BOSEquity?.valuationFor(item);
  const valuationHistory=bounded(chartHistory(item,valuation),'Valuation history timed out.',15000).catch(()=>null);
  try{
   const data=await bounded(window.MarketPrices.series(priceListing?.id||publicTicker,{allowSaved:true}),'Share data timed out.');
   const selected=window.MarketPrices.currentQuote?.(data.item);
   const quote=Number.isFinite(selected?.close)&&selected.close>0&&selected.date?selected:data.quote;
   const through=data.saved?data.quote.date:quote.date;
   const from=C.yearsBefore(through,8);
   const points=window.MarketPrices.selectPoints(data.base,data.daily,from,through);
   if(points.length<2)throw Error('Exact listing history unavailable.');
   valuation=window.BOSEquity?.valuationFor(data.item)||valuation;
   market={
    name:data.item.name||facts.name,currency:data.item.currency,provider:data.item.provider||'Shared historical price feed',
    quote:{close:quote.close,date:quote.date},quoteSource:quote.sourceLabel||data.item.provider||'Saved close',daily:data.daily,
    points,comparisonPrices:[...data.base.monthly,...data.base.weekly,...data.daily].filter(p=>p[0]>=from),
    sourceUrl:window.MarketPrices.sourceUrl(data.item.history_url),basis:data.item.basis||''
   };
   if(data.saved)market.historyAsOf=points.at(-1)[0];
   else window.SIConeSources?.rememberHistory?.(publicTicker,data.item,market);
  }catch{
   const quote=window.MarketPrices.currentQuote?.(item);
   market={error:'Exact listing history unavailable.',
    ...(Number.isFinite(quote?.close)&&quote.close>0&&quote.date?{
     quote:{close:quote.close,date:quote.date},quoteSource:quote.sourceLabel||'Saved quote',currency:item?.currency,
    }:{})};
  }
  if(!market.points||market.historyAsOf){
   const saved=await bounded(Promise.resolve(window.SIConeSources?.savedHistory?.(publicTicker,item)),'Saved history timed out.',2000).catch(()=>null);
   if(saved&&(!market.points||saved.historyAsOf>=market.historyAsOf))market=saved;
  }
  const listing=valuation?.row||reviewedListing(item);
  const moaTicker=listing?.instrumentId||profile?.bbTicker||item?.bbTicker;
  const moaCurrency=item?.currency||listing?.currency||profile?.currency||(hongKong?'HKD':undefined);
  const identity={...(item||{}),ticker:moaTicker||archiveTicker,currency:moaCurrency};
  const coneSources=bounded(Promise.resolve(window.SIConeSources?.histories(identity,market)),'Cone source comparison timed out.',15000).catch(()=>[]);
  const fundamentals=await bounded(Promise.resolve(window.CompanyFundamentals?.snapshot(identity)),'Company statements timed out.',12000).catch(()=>null);
  const events=window.SIEarnings?.load(fundamentals?.id||moaTicker||ticker,market.currency||moaCurrency)
   .catch(()=>[]);
  const statementFx=window.SIStatementCurrency?.forListing(fundamentals,market.currency||moaCurrency).catch(()=>({}));
  const bbg=window.ShareEnrichment?.find(identity);
  const creditReports=await bounded(Promise.resolve(window.CompanyCreditData?.load()),'Credit research timed out.',12000).then(rows=>window.CompanyCreditData?.forListing(rows,moaTicker||ticker)||[]).catch(()=>[]);
  let coneHistories=await coneSources;
  if(!market.points||market.historyAsOf){
   const fallback=window.SIConeSources?.archiveHistory?.(coneHistories,moaCurrency,market.quote);
   if(fallback&&(!market.points||fallback.historyAsOf>market.historyAsOf)){
    market={...fallback,quoteSource:market.quoteSource||fallback.provider};
   }
  }
  if(pricingCutoff){
   const daily=market.daily?.filter(throughPricingDate),points=market.points?.filter(throughPricingDate);
   const close=daily?.find(point=>point[0]===pricingCutoff);
   market={...market,daily,points,quote:close?{date:close[0],close:close[1]}:null,
    historyAsOf:market.historyAsOf?points?.at(-1)?.[0]:undefined};
   coneHistories=coneHistories.map(source=>({...source,points:source.points.filter(throughPricingDate),
    daily:source.daily?.filter(throughPricingDate)}));
  }
  const history=await valuationHistory;
  const earnings=window.SIEarnings?.rows(await events,market.daily,history?.forward);
  const shareFinancials=await window.SIShareFinancials?.load(ticker,fundamentals?.id||moaTicker||ticker,market,pricingCutoff).catch(()=>null);
  return {...facts,...market,logo:await logo,overlays:history?.overlays,earnings,shareFinancials,moaTicker,moaCurrency,isin:item?.isin,
   fundamentals,statementFx:await statementFx,coneHistories,creditRatings:window.SIEquityPages?.ratings(bbg)||[],creditOutlook:bbg?.creditOutlook?.value||'',creditReports,
   bosKey:bosFiles?.listingKey(listing?.instrumentId||profile?.bbTicker,listing?.currency||profile?.currency),
   metrics:valuation?.row||null,metricsDate:valuation?.reportDate||'',metricsBasis:valuation?.basis||''
  };
  })());
  result[share.symbol]=await cache.get(cacheKey);
 }));
 return result;
}
async function enrich(p,cache=new Map()){
 if(!p)return;
 const revision=(revisions[p.id]||0)+1;
 revisions[p.id]=revision;
 loading.add(p.id);
 buttons();
 let result;
 try{result=await collectData(p,cache);}
 catch{result={};notice('Some company data could not load. Review the missing fields or refresh the data.');}
 if(revisions[p.id]!==revision)return;
 loading.delete(p.id);
 if(pages.some(x=>x.id===p.id)){assets[p.id]=result;if(!busy)invalidatePDF();}
 if(activeId===p.id)render();else buttons();
}
function enrichBatch(batch){
 const cache=new Map();
 batch.forEach(p=>enrich(p,cache));
}

function select(pageId){if(protectEdits())return;activeId=pageId;fill(active());persist();render();}
function add(p){if(pages.length>=LIMIT){notice(`A collection can contain up to ${LIMIT} pages. Save it before starting another collection.`);return;}invalidatePDF();p.id=id();pages.push(p);activeId=p.id;loading.add(p.id);fill(p);persist();render();enrich(p);if(!workspace)$('preview-title').scrollIntoView({behavior:'smooth',block:'start'});}
function changed(event){
 const field=event?.target;
 if(field?.id==='load-moa')return;
 const slot=field?.name?.match(/^share([0-3])$/)?.[1],prior=active()?.shares[slot];
 if(prior&&C.symbol(field.value)!==prior.symbol)form.elements['moa'+slot].value='';
 dirty=true;invalidatePDF();$('editor-note').textContent=active()?'Edited terms will apply when you choose Update one-pager.':'Complete the terms, then create your one-pager.';buttons();$('preview-status').textContent='The preview shows the last applied terms. Apply changes below before exporting.';$('preview-status').classList.add('dirty');
}
form.addEventListener('input',changed);
form.addEventListener('change',changed);
form.addEventListener('submit',e=>{e.preventDefault();if(busy)return;const p=read(),errors=C.validate(p);if(errors.length){$('form-errors').textContent=errors.join(' ');$('form-errors').scrollIntoView({behavior:'smooth',block:'center'});return;}invalidatePDF();if(active()){const index=pages.findIndex(x=>x.id===activeId);p.id=activeId;pages[index]=p;loading.add(p.id);fill(p);persist();render();enrich(p);}else add(p);});
$('apply-pending').addEventListener('click',()=>{workspace?.open('edit');form.requestSubmit();});
$('discard-pending').addEventListener('click',()=>{fill(active());render();});
$('edit-details').addEventListener('click',()=>{workspace?.open('edit');document.querySelector('.more-terms').open=true;$('share-details').scrollIntoView({behavior:'smooth',block:'start'});});
$('zoom-preview').addEventListener('click',()=>{const zoom=$('preview').classList.toggle('actual-size');$('zoom-preview').setAttribute('aria-pressed',String(zoom));$('zoom-preview').textContent=zoom?'Fit page':'Enlarge preview';});
$('load-moa').addEventListener('change',async event=>{
 const input=event.target,file=input.files?.[0];
 if(!file||busy)return;
 try{
  if(file.size>1000000)throw Error('Choose a private MOA file under 1 MB.');
  const raw=await file.text(),next=C.parseMoa(JSON.parse(raw));
  if(busy)return;
  localStorage.setItem(MOA_KEY,raw);
  moaLibrary=next;invalidatePDF();render();
 }catch(e){notice(e.message||'The private MOA file could not be loaded.');}
 finally{input.value='';}
});
$('clear-moa').addEventListener('click',()=>{
 if(busy)return;
 try{localStorage.removeItem(MOA_KEY);}catch{notice('The private MOA file could not be cleared.');return;}
 moaLibrary=null;invalidatePDF();render();
});
bosFiles?.read().then(raw=>{
 if(raw){bosArchive=bosFiles.parse(raw);invalidatePDF();}
}).catch(()=>{}).finally(()=>{bosWorking=false;render();});
$('chart-display').addEventListener('change',()=>{
 if(busy)return;
 chart=C.chartOptions({years:Number($('chart-years').value),cone:$('chart-cone').checked,...Object.fromEntries(C.overlayKeys.map(key=>[key,$('chart-'+key).checked]))});
 try{localStorage.setItem(CHART_KEY,JSON.stringify(chart));}catch{/* Use the current session setting. */}
 invalidatePDF();

 render();
});
$('include-equity').addEventListener('change',()=>{
 if(busy)return;
 includeEquity=$('include-equity').checked;
 try{localStorage.setItem(EQUITY_KEY,includeEquity?'on':'off');}catch{/* Session-only option. */}
 invalidatePDF();render();
});
$('include-terms').addEventListener('change',()=>{
 if(busy)return;
 includeTerms=$('include-terms').checked;
 try{localStorage.setItem(TERMS_KEY,includeTerms?'on':'off');}catch{/* Session-only option. */}
 invalidatePDF();render();
});
$('equity-preview').addEventListener('toggle',renderEquityPreview);
document.addEventListener('fundamentals-updated',()=>{if(!busy)enrichBatch(pages);});
$('logo-watermark').addEventListener('click',()=>{
 if(busy)return;
 showWatermarks=!showWatermarks;
 try{localStorage.setItem(WATERMARK_KEY,showWatermarks?'on':'off');}catch{/* Use the current session setting. */}
 invalidatePDF();
 render();
});
$('new-page').addEventListener('click',()=>{if(protectEdits())return;activeId='';fill();render();$('editor-title').scrollIntoView({behavior:'smooth'});});
$('page-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b)select(b.dataset.page);});
$('page-tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;e.preventDefault();if(dirty||!pages.length)return;let index=pages.findIndex(p=>p.id===activeId);index=e.key==='Home'?0:e.key==='End'?pages.length-1:(index+(['ArrowRight','ArrowDown'].includes(e.key)?1:-1)+pages.length)%pages.length;select(pages[index].id);document.getElementById('tab-'+activeId)?.focus();});
$('duplicate-page').addEventListener('click',()=>{if(active())add(structuredClone(active()));});
$('remove-page').addEventListener('click',()=>{if(!active()||protectEdits())return;invalidatePDF();removed={page:active(),index:pages.indexOf(active()),excluded:excludedFromPDF.delete(activeId)};loading.delete(activeId);revisions[activeId]=(revisions[activeId]||0)+1;pages=pages.filter(p=>p.id!==activeId);activeId=pages[Math.min(removed.index,pages.length-1)]?.id||'';$('undo-remove').hidden=false;fill(active());persist();render();notice('Page removed. Undo is available.');});
$('undo-remove').addEventListener('click',()=>{if(!removed||protectEdits())return;if(pages.length>=LIMIT){notice('Remove a page before undoing: the collection already has 30 pages.');return;}invalidatePDF();pages.splice(removed.index,0,removed.page);activeId=removed.page.id;if(removed.excluded)excludedFromPDF.add(activeId);removed=null;$('undo-remove').hidden=true;loading.add(activeId);fill(active());persist();render();enrich(active());});
$('refresh-page').addEventListener('click',async()=>{
 const p=active();
 if(!p||protectEdits())return;
 invalidatePDF();
 pages.forEach(page=>loading.add(page.id));
 render();
 try{
  await bounded(Promise.all([
   window.MarketPrices.refresh(true),window.BOSEquity?.refresh(true),window.CompanyFundamentals?.refreshPublic?.(),
   C.overlayKeys.some(key=>chart[key])?window.ShareLabData?.load(true):null
  ]),'Data refresh timed out.');
 }catch{notice('Some data could not refresh. Available saved data will be used.');}
 if(!pages.includes(p))loading.delete(p.id);
 enrichBatch(pages);
 if(!pages.length)render();
});
const referenceTable=window.SIReferenceTable;
let refs=[],referenceSteps={},referenceLoading=false,referenceError=false,libraryCurrency='All',libraryCompany=referenceTable?.codeFor(urlParams.get('company'))||'';
const libraryAliases={DBSM:'D05.SI',UOBH:'U11.SI',SGXL:'S68.SI',STEL:'Z74.SI',STEG:'S63.SI',SIAL:'C6L.SI',SKHY:'000660.KS'};
const libraryQuick=window.SIQuickFilters?.create({
 rows:()=>[...refs,...pricingRows],stepDown,namespace:'si-b2-q',simple:true,
 couponLabel:'Coupon rate',matchQuotedCoupon:row=>pricingById.has(row.reference),
 getIdentity(code){const ticker=libraryAliases[code]||code,item=window.MarketPrices?.resolve(ticker);return {name:item?.name||code,file:pickerLogos.get(ticker)||pickerLogos.get(code)};}
});
function stepDown(reference){return pricingById.get(reference)?.step_down_pp??referenceSteps[reference]??null;}
function mountLibraryQuick(){
 if(!libraryQuick||!(refs.length||pricingRows.length))return;
 const holder=$('library-quick-filter');
 if(!holder.dataset.ready){holder.innerHTML=libraryQuick.render({currency:libraryCurrency,query:'',reviewOnly:false});holder.dataset.ready='true';}
 const select=$(libraryQuick.id('si-currency'));
 const currencies=['All',...new Set([...refs,...pricingRows].map(row=>row.currency))].sort();
 if(select&&select.options.length!==currencies.length){
  select.innerHTML=currencies.map(currency=>`<option value="${E(currency)}">${currency==='All'?'All currencies':E(currency)}</option>`).join('');
  select.value=libraryCurrency;
 }
}
function libraryShares(row){return `<span class="ticker si-library-shares" aria-label="${E(row.shares.join(' / '))}">${row.shares.map(code=>{const ticker=libraryAliases[code]||code,file=pickerLogos.get(ticker)||pickerLogos.get(code),name=window.MarketPrices?.resolve(ticker)?.name||code;return `<span class="si-library-share" title="${E(name)} (${E(code)})">${file?`<img src="${E(LOGO_BASE+file)}" width="14" height="14" alt="" loading="lazy">`:'<span class="si-library-logo-fallback" aria-hidden="true"></span>'}<span>${E(code)}</span></span>`;}).join('')}</span>`;}
function renderLibrary(){
 const scope=$('library-company-scope');
 if(scope){scope.hidden=!libraryCompany;$('library-company-code').textContent=libraryCompany;}
 const photo=list==='photo',pricing=['photo','pricing','dec22','lab'].includes(list),saved=list==='saved';
 const available=photo?photoRows:list==='dec22'?decemberRows:list==='lab'?labRows:pricing?pricingRows:saved?[...pricingRows,...refs].filter(row=>watch.includes(row.reference)):refs;
 const photoStep=photo?Number($('library-photo-step').value):0;
 const photoDays=photo?Number($('library-photo-days').value):0;
 const q=$('library-search').value.trim().toLowerCase();
 const ccy=libraryQuick?libraryCurrency:($('library-currency')?.value||'');
 const filtered=available.filter(row=>
  (!libraryCompany||row.shares.includes(libraryCompany))&&(!ccy||ccy==='All'||row.currency===ccy)&&
  (!photoStep||row.step_down_pp===photoStep)&&(!photoDays||row.settlement_days===photoDays)&&
  (!libraryQuick||libraryQuick.matches(row))&&
  [row.reference,...row.shares,row.source_date,row.settlement_date,C.displayDate(row.source_date),C.displayDate(row.settlement_date),
   ...row.shares.map(code=>window.MarketPrices?.resolve(code)?.name)].join(' ').toLowerCase().includes(q)
 );
 if(photo)filtered.sort((a,b)=>Number(photoHighlights.has(b.reference))-Number(photoHighlights.has(a.reference)));
 $('si-library').classList.toggle('photo-pricing-view',photo);
 $('si-library').classList.toggle('indicative-view',pricing);
 $('library-photo-filters').hidden=!photo;
 $('library-history-note').hidden=pricing||saved&&!available.some(row=>!pricingById.has(row.reference));
 $('library-pricing-note').hidden=!pricing&&!(saved&&available.some(row=>pricingById.has(row.reference)));
 $('watch-count').textContent=watch.length;
 $('library-save-shown').hidden=!pricing;
 $('library-save-shown').disabled=busy||!filtered.some(row=>!watch.includes(row.reference));
 $('library-count').textContent=list==='lab'&&labStatus!=='ready'?
  (labStatus==='loading'?'Loading 9 Dec quotes…':'9 Dec quotes unavailable. Open Pricing Lab or reload to retry.'):
  pricing||saved||refs.length?`${filtered.length} of ${available.length} ${pricing?'indicative quotes':saved?'saved references':'historical records'}`:
  referenceLoading?'Loading historical references…':'Historical references unavailable. You can still use indicative pricing or create pages manually.';
 $('library-retry').hidden=!referenceError||pricing;
 mountLibraryQuick();
 $('library-rows').innerHTML=filtered.map(r=>{
  const step=stepDown(r.reference),highlight=photo&&photoHighlights.has(r.reference);
  return `<tr${highlight?' class="si-sweet-spot"':''} data-reference="${E(r.reference)}" data-currency="${E(r.currency)}" data-tc-company-codes="${E(r.shares.join(' '))}"><td><button class="star" data-star="${E(r.reference)}" aria-pressed="${watch.includes(r.reference)}" aria-label="${watch.includes(r.reference)?'Remove':'Save'} ${E(r.reference)} ${watch.includes(r.reference)?'from':'to'} SI watchlist">${watch.includes(r.reference)?'★':'☆'}</button></td>${referenceTable.cells(r,step,libraryShares(r),C.displayDate,{compact:photo,sweetSpot:highlight})}<td><div class="fcn-row-actions">
    <label title="Include in combined PDF"><input type="checkbox" data-pick="${E(r.reference)}" aria-label="Include ${E(r.reference)} in combined PDF"${workspace?.selection(r.reference)?' checked':''}></label>
    <button type="button" data-source-pdf="${E(r.reference)}" aria-label="Download PDF for ${E(r.reference)}" title="Download source terms as a PDF"${busy||dirty||bosWorking?' disabled':''}>PDF</button>
    <button type="button" data-add="${E(r.reference)}" aria-label="Edit ${E(r.reference)} in creator" title="Open an editable draft">Edit</button></div></td></tr>`;
 }).join('')||'<tr><td colspan="11">'+(list==='saved'&&!watch.length?'Save a quote with ☆ to build your watchlist. <button type="button" data-open-desk="pricing">Browse pricing</button>':'No matches. Try resetting the filters.')+'</td></tr>';
 workspace?.refresh(list,watch.length);
 openRequestedReference();
 if(libraryQuick)libraryQuick.sync(filtered.length,available.length);
 else {const select=$('library-currency'),currencies=[...new Set(refs.map(r=>r.currency))].sort();if(select&&select.options.length!==currencies.length+1){select.innerHTML='<option value="">All currencies</option>'+currencies.map(c=>`<option>${E(c)}</option>`).join('');select.value=ccy;}}}
let requestedReference=urlParams.get('reference');
if(C.isIndicativeReference(requestedReference))list=photoRefs.has(requestedReference)?'photo':'pricing';
function setLibraryView(view){
 list=view;
 document.querySelectorAll('[data-list]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.list===list)));
 renderLibrary();
}
const findReference=reference=>pricingById.get(reference)||refs.find(row=>row.reference===reference);
function referencePage(row){
 const quote=pricingById.get(row.reference);
 const page=C.fromReference(row,stepDown(row.reference));
 if(datedRefs.has(row.reference)){
  page.source.rounded=false;
  page.date=row.reference_date;
  page.kiType='European at maturity';
  page.firstStep=null;
  page.notes=`${C.displayDate(row.source_date)} quote. Settle ${C.displayDate(row.settlement_date)} (${row.settlement_days} days); expire ${C.displayDate(row.expiry_date)}; mature ${C.displayDate(row.maturity_date)}. Monthly KO with memory. Confirm charges with issuer.`;
  return page;
 }
 if(sweetSpotRefs.has(row.reference)){
  page.source.rounded=false;
  page.date='2026-12-21';
  page.kiType='European at maturity';
  page.firstStep=2;
  page.notes='Monthly KO with memory. First step (M2) assumed. Settle 29 Dec 2026; expire 29 Nov 2027; mature 6 Dec 2027. Coupon basis unconfirmed.';
  return page;
 }
 if(extraRefs.has(row.reference)){
  page.source.rounded=false;
  page.kiType='European at maturity';
  page.firstStep=null;
  page.notes=row.terms_note;
  return page;
 }
 if(quote){
  page.source.rounded=false;
  page.kiType='European (screen)';
  page.firstStep=null;
  page.issuer=quote.issuer;
  page.notes=quote.terms_note;
  return page;
 }
 if(page.couponBasis==='unconfirmed'&&!C.isBonusEnhanced(row)){
  page.couponBasis='per_annum';
  page.source.couponAssumed=true;
 }
 return page;
}
function enableSweetSpotAppendices(){
 includeEquity=true;
 includeTerms=true;
 try{
  localStorage.setItem(EQUITY_KEY,'on');
  localStorage.setItem(TERMS_KEY,'on');
 }catch{/* Keep the session options. */}
}
function addReference(row,edit=true){
 if(sweetSpotRefs.has(row.reference))enableSweetSpotAppendices();
 const existing=pages.find(p=>p.source?.reference===row.reference);
 if(!existing&&pages.length>=LIMIT){notice('Your 30 drafts are full. Use PDF to export the source directly or remove a draft.');return;}
 if(edit)workspace?.open('edit');
 if(existing)select(existing.id);
 else add(referencePage(row));
}
function appendPricingBatch(rows){
 const existing=new Set(pages.map(page=>page.source?.reference));
 const missing=rows.filter(row=>!existing.has(row.reference));
 if(pages.length+missing.length>LIMIT){
  notice(`Free up collection slots before loading these ${rows.length} one-pagers.`);
  return null;
 }
 const added=missing.map(row=>({...referencePage(row),id:id()}));
 pages.push(...added);
 watch=[...new Set([...watch,...rows.map(row=>row.reference)])];
 activeId=pages.find(page=>page.source?.reference===rows[0].reference)?.id||activeId;
 if(rows===sweetSpotRows)enableSweetSpotAppendices();
 persist();
 return added;
}
function loadPricingBatch(rows){
 if(!rows.length||protectEdits())return;
 const added=appendPricingBatch(rows);
 if(!added)return;
 invalidatePDF();
 added.forEach(page=>loading.add(page.id));
 fill(active());
 setLibraryView('saved');
 workspace?.open('creator');
 render();
 enrichBatch(added);
 $('preview-title').scrollIntoView({behavior:'smooth',block:'start'});
}
$('load-sweet-spot-watchlist')?.addEventListener('click',()=>loadPricingBatch(sweetSpotRows));
$('export-latest-cones')?.addEventListener('click',()=>sourcePDF(latestRows.map(row=>row.reference)));
$('load-latest-si-combo')?.addEventListener('click',()=>loadPricingBatch(latestRows));
function openBatchReference(event){
 const reference=event.target.closest('[data-sweet-spot-reference]')?.dataset.sweetSpotReference;
 if(!reference||(!sweetSpotRefs.has(reference)&&!datedRefs.has(reference))||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 event.preventDefault();
 if(protectEdits())return;
 requestedReference=reference;
 openRequestedReference();
}
$('sweet-spot-one-pagers')?.addEventListener('click',openBatchReference);
$('latest-si-combo')?.addEventListener('click',openBatchReference);
if(latestSeed){
 $('latest-si-variations').innerHTML=latestVariants.map(variant=>`<article class="combo-variation">
  <h3>${E(variant.shares.join(' + '))}</h3>
  <p class="help"><b>${variant.settlement_days} days · ${E(C.displayDate(variant.settlement_date))}</b>${variant.comparison?` · ${E(variant.comparison)}`:''}</p>
  <div class="combo-picks">${variant.rows.map(row=>`<a href="?reference=${E(row.reference)}#preview-title" data-sweet-spot-reference="${E(row.reference)}">
   <span>KI ${row.ki_pct}% · KO ${row.ko_pct}%</span><b>${row.strike_pct.toFixed(2)}% strike</b>
   <small>${row.coupon_pct}% coupon · ${row.step_down_pp} pp step-down</small><small>RFQ ${E(row.reference.slice(4))} ↗</small></a>`).join('')}</div>
 </article>`).join('');
}
if(photoPricing){
 const strikeLink=row=>`<a href="?reference=${E(row.reference)}#preview-title" data-sweet-spot-reference="${E(row.reference)}" title="${E(row.reference)}">${row.strike_pct.toFixed(2)}%</a>`;
 $('photo-pricing-comparisons').innerHTML=photoPricing.comparisons.map(group=>`<details class="photo-pricing-comparison">
  <summary>${E(group.title)}</summary><p class="help">${E(group.note)}</p>
  <div class="table-scroll" tabindex="0" role="region" aria-label="${E(group.title)}">
   <table><thead><tr><th scope="col">Basket / comparison</th><th scope="col">KI</th><th scope="col">Initial KO</th>
    <th scope="col">${E(group.first)}</th><th scope="col">${E(group.second)}</th><th scope="col">Second − first</th></tr></thead>
   <tbody>${group.pairs.map(([a,b])=>`<tr><th scope="row">${E(a.shares.join(' + ')===b.shares.join(' + ')?a.shares.join(' + '):'ASML / BABA')}</th>
    <td>${a.ki_pct}%</td><td>${a.ko_pct}%</td><td>${strikeLink(a)}</td><td>${strikeLink(b)}</td>
    <td>${(b.strike_pct-a.strike_pct).toFixed(2)} pp</td></tr>`).join('')}</tbody></table></div></details>`).join('');
}
function openRequestedReference(){
 if(!requestedReference||(!C.isIndicativeReference(requestedReference)&&!refs.length))return;
 if(C.isIndicativeReference(requestedReference)&&!pricingById.has(requestedReference)&&labStatus==='loading'&&workspace)return;
 const reference=requestedReference;
 requestedReference=null;
 const row=findReference(reference);
 if(!row){notice('SI reference unavailable. Check the reference library.');return;}
 const existing=pages.find(page=>page.source?.reference===reference);
 if(existing){
  if(activeId!==existing.id&&sweetSpotRefs.has(reference)){
   enableSweetSpotAppendices();
   invalidatePDF();
  }
  workspace?.open('creator',false);
  // An RFQ deep link can reopen the active draft after a layout switch.
  if(activeId!==existing.id)select(existing.id);
  if(!workspace)$('preview-title').scrollIntoView({block:'start'});
 }else {addReference(row,false);workspace?.open('creator',false);}
}
async function loadReferenceLibrary(force=false){
 if(referenceLoading)return;
 referenceLoading=true;referenceError=false;
 renderLibrary();
 try{
  const data=await C.loadReferences(force);
  refs=data.rows;referenceSteps=data.ko_step_down_pp||{};
 }catch{referenceError=true;}
 finally{referenceLoading=false;renderLibrary();}
}
function clearLibraryCompany(){
 libraryCompany='';
 if(!urlParams.has('company'))return;
 urlParams.delete('company');
 const query=urlParams.toString();
 window.history.replaceState(window.history.state,'',window.location.pathname+(query?'?'+query:'')+window.location.hash);
}
$('library-clear-company')?.addEventListener('click',()=>{clearLibraryCompany();renderLibrary();$('library-search').focus();});
$('library-photo-step')?.addEventListener('change',renderLibrary);
$('library-photo-days')?.addEventListener('change',renderLibrary);
function resetLibrary(){
 window.MarketTableControls?.clearSiFilters($('library-rows').closest('table'));
 libraryQuick?.reset();libraryCurrency='All';clearLibraryCompany();$('library-search').value='';
 $('library-photo-step').value='';$('library-photo-days').value='';
 const currency=$(libraryQuick?.id('si-currency')||'library-currency');
 if(currency)currency.value='All';
 renderLibrary();
}
const quickHolder=$('library-quick-filter');
quickHolder?.addEventListener('input',event=>{if(libraryQuick?.handle(event.target))renderLibrary();});
quickHolder?.addEventListener('change',event=>{
 if(!libraryQuick)return;
 if(event.target.id===libraryQuick.id('si-currency')){libraryCurrency=event.target.value;renderLibrary();}
 else if(libraryQuick.handle(event.target))renderLibrary();
});
quickHolder?.addEventListener('click',event=>{
 if(!libraryQuick||!event.target.closest('[data-si-b2-q-reset]'))return;
 resetLibrary();
});
for(const event of ['market-prices-updated','bos-equity-updated','share-static-updated'])document.addEventListener(event,()=>{if(refs.length)renderLibrary();});
$('library-rows').addEventListener('click',event=>{
 const star=event.target.closest('[data-star]'),button=event.target.closest('[data-add]');
 const refLink=event.target.closest('.si-reference-meta a');
 if(refLink&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
  event.preventDefault();
  if(!protectEdits()){
   const row=findReference(refLink.closest('tr').dataset.reference);
   if(row)addReference(row);
  }
  return;
 }
 if(star){
  const ref=star.dataset.star;
  watch=watch.includes(ref)?watch.filter(value=>value!==ref):[...watch,ref];
  persist();
  renderLibrary();
  const next=$('library-rows').querySelector(`[data-star="${ref}"]`)||document.querySelector('[data-list="saved"]');
  next?.focus({preventScroll:true});
 }
 if(button&&!protectEdits()){
  const row=findReference(button.dataset.add);
  if(row)addReference(row);
 }
});
$('library-view-tools').addEventListener('click',event=>{
 const toggle=event.target.closest('[data-library-column]'),sort=event.target.closest('[data-strike-sort]');
 if(toggle){
  const shown=toggle.getAttribute('aria-pressed')==='true';
  toggle.setAttribute('aria-pressed',String(!shown));
  $('si-library').classList.toggle('hide-si-'+toggle.dataset.libraryColumn,shown);
 }
 if(sort)window.MarketTableControls?.sortByField($('library-rows').closest('table'),'strike',sort.dataset.strikeSort);
});
$('library-save-shown').addEventListener('click',()=>{
 if(busy||!['pricing','photo','dec22','lab'].includes(list))return;
 const shown=[...$('library-rows').querySelectorAll('tr:not(.tc-filtered) [data-star]')].map(button=>button.dataset.star);
 const added=shown.filter(ref=>!watch.includes(ref));
 if(!added.length)return;
 watch=[...watch,...added];
 persist();
 renderLibrary();
 notice(`Saved ${added.length} pricing ${added.length===1?'quote':'quotes'} to your SI watchlist.`);
});
document.querySelectorAll('[data-list]').forEach(button=>button.addEventListener('click',()=>workspace?workspace.open(button.dataset.list):setLibraryView(button.dataset.list)));$('library-search').addEventListener('input',renderLibrary);$('library-currency')?.addEventListener('change',renderLibrary);$('library-retry').addEventListener('click',()=>loadReferenceLibrary(true));
function download(bytes,type,name){const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
let pdfLibrary;
async function getPDFLib(){if(window.PDFLib)return window.PDFLib;if(!pdfLibrary){const s=document.createElement('script');pdfLibrary=bounded(new Promise((resolve,reject)=>{s.src='vendor/pdf-lib-1.17.1.min.js';s.onload=()=>window.PDFLib?resolve(window.PDFLib):reject(Error('PDF exporter is unavailable.'));s.onerror=()=>reject(Error('PDF exporter could not load. Try again.'));document.head.append(s);}), 'PDF exporter timed out. Try again.').catch(e=>{pdfLibrary=null;s.remove();throw e;});}return pdfLibrary;}
async function imageBytes(svg,landscape=false){const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'}),url=URL.createObjectURL(blob);try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(Error('Preview could not be converted to a PDF page.'));img.src=url;});const canvas=document.createElement('canvas');canvas.width=(landscape?C.H:C.W)*2;canvas.height=(landscape?C.W:C.H)*2;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const png=await new Promise(ok=>canvas.toBlob(ok,'image/png'));if(!png)throw Error('PDF image creation failed.');return new Uint8Array(await png.arrayBuffer());}finally{URL.revokeObjectURL(url);}}
function pdfName(first,all,generatedAt){
 const tickers=first.shares.map(s=>s.symbol).join('-').replace(/[^A-Z0-9.-]/g,'-');
 const quoteName=C.isIndicativeReference(first.source?.reference)?
  `SI-${tickers}-${first.source.reference}-${first.months}m-Coupon${first.coupon}-Strike${first.strike}-KO${first.ko}-Step${first.step??'NA'}-KI${first.ki}`:
  'SI-'+tickers;
 return window.MarketIntelPdfNames?.filename({
  section:'Tools',subsection:'Structured Investments',type:'One-Pager',title:all?'SI Collection':quoteName
 },generatedAt)??(all?'SI-one-pagers.pdf':quoteName+'.pdf');
}
function zipEntryName(page){
 const tickers=page.shares.map(share=>share.symbol).join('-');
 return ['SI',page.currency,tickers,page.source?.reference||page.months+'m-'+page.coupon+'pct'].filter(Boolean).join('-')+'.pdf';
}
async function buildPDF(plan,data,watermarks,lib,prefix,sourceOnly){
 const linksByPage=plan.map(()=>[]);
 const landscape=plan.map(entry=>entry.kind==='landscape');
 function render(i){
  const entry=plan[i];
  $('export-progress').textContent=`${prefix}Page ${i+1} of ${plan.length}…`;
  return renderPDFPage(entry,data[entry.page.id]||{},i+1,plan.length,watermarks,linksByPage[i],sourceOnly);
 }
 if(window.SIExport?.vectorRenderer){
  try{
   const portraitDraw=window.SIExport.vectorRenderer(lib,C.W,C.H);
   const landscapeDraw=window.SIExport.vectorRenderer(lib,C.H,C.W);
   const painters=plan.map((entry,i)=>async(doc,page)=>{
    if(i%3===0)await new Promise(resolve=>setTimeout(resolve,0));
    await (landscape[i]?landscapeDraw:portraitDraw)(doc,page,render(i));
   });
   return await C.pdfFromImages(painters,lib,linksByPage,landscape);
  }catch(error){
   // Preserve the full layout if a future page adds unsupported SVG features.
   console.warn('SI vector export unavailable. Using the original layout renderer.',error);
   linksByPage.forEach(links=>links.length=0);
  }
 }
 const images=[];
 for(let i=0;i<plan.length;i++){
  images.push(await bounded(imageBytes(render(i),landscape[i]),'This page could not render. Please try again.'));
 }
 return C.pdfFromImages(images,lib,linksByPage,landscape);
}
async function sourcePDF(refs){
 const rows=refs.map(findReference);
 if(!rows.length||rows.length>LIMIT||rows.some(r=>!r)||protectEdits())return;
 // Use temporary drafts, even if an edited copy of this RFQ already exists.
 const source=rows.map(r=>({...referencePage(r),id:id()}));
 return exportPDF(rows.length>1,false,source);
}
async function exportPDF(all,separate=false,source=null){
 if(busy||dirty||bosWorking)return;
 const selected=source||(all?combinedPages():[active()]);
 if(!selected[0]||selected.some(p=>loading.has(p.id)))return;
 const errors=selected.flatMap((p,i)=>C.validate(p).map(v=>`Page ${i+1}: ${v}`));
 if(errors.length){notice(errors.join(' '));return;}
 const generatedAt=new Date(),snapshot=structuredClone(selected),data=source?{}:structuredClone(assets),watermarks=showWatermarks;
 const plans=separate?snapshot.map(page=>pdfPlan([page])):[pdfPlan(snapshot)];
 invalidatePDF();busy=true;buttons();
 const progress=$('export-progress');
 progress.hidden=false;
 if(workspace&&$('fcn-download').getBoundingClientRect().top<0)$('fcn-download').scrollIntoView({block:'start'});
 progress.textContent=separate?'Preparing separate PDFs…':'Preparing PDF…';
 try{
  if(source){
   progress.textContent=`Preparing ${snapshot.length} SI${snapshot.length===1?'':'s'} from source terms…`;
   await initialData;
   const cache=new Map();
   await bounded(Promise.all(snapshot.map(async p=>{data[p.id]=await collectData(p,cache);})),
    'Share data timed out. Retry the PDF or open a draft to review missing data.',60000);
  }
  if(separate&&!window.SIExport?.zip)throw Error('ZIP export could not load. Refresh the page and try again.');
  const lib=await getPDFLib(),files=[];
  for(const [i,plan] of plans.entries()){
   const prefix=separate?`PDF ${i+1} of ${plans.length} · `:'';
   const bytes=await buildPDF(plan,data,watermarks,lib,prefix,Boolean(source));
   files.push({name:zipEntryName(snapshot[i]),bytes});
   if(dirty){progress.textContent='Terms changed during export. Apply your changes and export again.';return;}
  }
  const blob=separate?window.SIExport.zip(files):new Blob([files[0].bytes],{type:'application/pdf'});
  const name=pdfName(snapshot[0],all,generatedAt).replace(/\.pdf$/i,separate?'.zip':'.pdf');
  const size=blob.size<1000000?Math.ceil(blob.size/1000)+' KB':(blob.size/1000000).toFixed(2)+' MB';
  const message=separate?`ZIP ready · ${files.length} separate PDF${files.length===1?'':'s'}`:`${plans[0].length}-page PDF ready`;
  // Explicit links keep the file accessible when a browser blocks automatic downloads.
  pdfURL=URL.createObjectURL(blob);
  const download=$('download-pdf'),open=$('open-pdf');
  download.href=pdfURL;download.download=name;download.textContent=separate?'Download ZIP':'Download PDF';
  open.hidden=separate;
  if(!separate)open.href=pdfURL;
  const hint=$('pdf-ready').querySelector?.('small');
  if(hint)hint.textContent=separate?'On your phone, open the ZIP in Files to extract the PDFs.':'On a phone, open the PDF and use Share → Save to Files if needed.';
  $('pdf-ready-text').textContent=`${message} · ${size} · ${name}`;
  $('pdf-ready').hidden=false;progress.hidden=true;download.click();
  notice(separate?'ZIP ready. Use Download ZIP below if it did not save.':'PDF ready. Use Download PDF or Open PDF below if it did not save.');
 }catch(e){
  progress.textContent=e.message||'Export failed. Your pages are retained. Please try again.';
  notice(progress.textContent);
 }finally{busy=false;buttons();}
}
$('pdf-one').addEventListener('click',()=>exportPDF(false));
$('pdf-all').addEventListener('click',()=>exportPDF(true));
$('pdf-zip').addEventListener('click',()=>exportPDF(true,true));
$('pdf-page-choices').addEventListener('change',togglePDFPage);
$('pdf-select-all').addEventListener('click',()=>selectAllPDFPages(true));
$('pdf-clear-all').addEventListener('click',()=>selectAllPDFPages(false));
$('backup-pages').addEventListener('click',()=>{if(protectEdits())return;download(JSON.stringify({version:1,pages,watch},null,2),'application/json','SI-beta2-collection.json');});
$('restore-pages').addEventListener('click',e=>{if(protectEdits())e.preventDefault();});
$('restore-pages').addEventListener('change',async e=>{try{if(protectEdits())return;const file=e.target.files?.[0];if(!file)return;if(file.size>500000)throw Error('Collection file is too large.');const input=JSON.parse(await file.text());if(protectEdits())return;if(input.version!==1||!Array.isArray(input.pages)||pages.length+input.pages.length>LIMIT)throw Error('Invalid collection or too many pages.');const added=input.pages.map(normalize);if(added.some(p=>C.validate(p).length))throw Error('Collection includes invalid terms. No pages were imported.');invalidatePDF();for(const p of added){p.id=id();pages.push(p);loading.add(p.id);}watch=[...new Set([...watch,...(Array.isArray(input.watch)?input.watch.filter(C.isReference):[])])];activeId=added[0]?.id||activeId;fill(active());persist();render();renderLibrary();enrichBatch(added);notice(`Added ${added.length} pages. Your existing collection was preserved.`);}catch(error){notice(error.message||'Collection could not be loaded.');}finally{e.target.value='';}});
restore();
const locationHash=window.location?.hash||'';
if(!savedCollectionPresent&&!urlParams.size){
 const batch=locationHash==='#sweet-spot-one-pagers'?sweetSpotRows:
  !locationHash||locationHash==='#latest-si-combo'||locationHash==='#watchlist'?latestRows:[];
 if(batch.length&&appendPricingBatch(batch))list='saved';
}
workspace=window.SIWorkspace?.install({
 latestCount:latestRows.length,setView:setLibraryView,pdf:sourcePDF,reset:resetLibrary,
 addLab(rows){
  labStatus=rows?'ready':'error';
  labRows=rows||[];
  for(const r of labRows){
   if(pricingById.has(r.reference))continue;
   pricingRows.push(r);pricingById.set(r.reference,r);extraRefs.add(r.reference);
  }
  renderLibrary();
 }
});
pages.forEach(p=>loading.add(p.id));fill(active());render();
if(workspace)workspace.start();
else setLibraryView(list);
loadReferenceLibrary();
const initialData=bounded(Promise.all([window.MarketPrices.refresh(),window.BOSEquity?.refresh(),window.ShareStaticData?.load(),window.ShareEnrichment?.load()]),'Initial data load timed out.').catch(()=>notice('Some share data is unavailable. You can use manual prices and retry Refresh data.')).finally(()=>{updateSharePicker();renderLibrary();enrichBatch(pages);});
window.addEventListener('storage',event=>{
 if(event.key!==KEY||!event.newValue)return;
 try{
  const value=JSON.parse(event.newValue);
  if(value.version!==1||!Array.isArray(value.watch))return;
  watch=value.watch.filter(C.isReference).slice(0,3000);
  renderLibrary();
 }catch{/* Ignore unrelated or unreadable storage events. */}
});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
})();
