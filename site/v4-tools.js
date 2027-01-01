window.MarketV3=(()=>{
'use strict';
const C=MarketCore,E=USTDecisionEngine,I=USTDecisionImport,$=s=>document.querySelector(s),e=C.esc;
const colors=['#177e93','#955a9b','#c07832','#638ba8'];
let lang='en',host=null,db=null,dbFailed=false,staged=null,loaders={},errors={},historySets={},historyMode='workbook',historyStatus=null;const historyPivots=new Map();
const X={master:null,history:null,ust:null,masterTab:'explore',historyTab:'yield',q:'',categories:[],currencies:[],quote:'',ar:'',sort:'cap',precision:'source',page:1,selection:[],watchlists:[],screens:[],notes:{},activeList:null,historyA:'UST 10Y',historyB:'UST 5Y',historyA2:'UST 2Y',historyB2:'UST 30Y',historySecond:false,historyExpanded:false,historyExpanded2:true,historyPeriod:'custom',scenario2:0,horizon2:12,fxA:'USD/SGD',fxB:'CHF/SGD',start:'2006-10-01',end:'2026-08-01',curveFamily:'ust',curveA:'2026-08-01',curveB:'2021-08-01',fxMode:'index',events:true,recessions:true,eventSelection:null,scenario:0,horizon:12,ustQ:'',ustMin:'',ustMax:'',ustCoupon:'',ustYield:'',ustSort:'maturity',ustMode:'cards',ustPage:1,ustGroup:'none',ustConvention:'',ustPositive:false,ustCompare:[],asof:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),feedType:'master'};
try{lang=localStorage.getItem('market-hub-language')||'en';const saved=JSON.parse(localStorage.getItem('market-hub-v3-workspace')||'{}');for(const k of ['selection','watchlists','screens','notes','ustCompare'])if(saved[k]&&typeof saved[k]==typeof X[k])X[k]=saved[k];}catch{}
try{const view=localStorage.getItem('market-hub-v4-ust-view');if(['cards','table'].includes(view))X.ustMode=view;}catch{}
if(!['en','zh-Hans','zh-Hant'].includes(lang))lang='en';
function t(en,sc,tc){if(lang==='en')return en;const v=sc?[sc,tc||sc]:MarketI18n[en];return v?v[lang==='zh-Hant'?1:0]:en;}
function loc(){return lang==='en'?'en-SG':lang==='zh-Hant'?'zh-TW':'zh-CN';}
function d(day){return C.validDate(day)?new Date(day+'T12:00:00+08:00').toLocaleDateString(loc(),{year:'numeric',month:'short',day:'numeric',timeZone:'Asia/Singapore'}):t('Unknown quote time');}
function n(v,dp=2){return C.finite(v)?v.toLocaleString(loc(),{minimumFractionDigits:dp,maximumFractionDigits:dp}):'—';}
function button(label,attrs='',cl='button'){return`<button class="${cl}" ${attrs}>${e(t(label))}</button>`;}
function option(v,label,selected){return`<option value="${e(v)}" ${v===selected?'selected':''}>${e(t(label))}</option>`;}
function label(name,control,wide=false){return`<label class="${wide?'wide':''}"><span>${e(t(name))}</span>${control}</label>`;}
function select(id,items,value){return`<select id="${id}">${items.map(([v,k])=>option(v,k,value)).join('')}</select>`;}
function input(id,value,type='text',extra=''){return`<input id="${id}" type="${type}" value="${e(value)}" ${extra}>`;}
function head(k,title,text){return`<div class="page-head"><div class="eyebrow">${e(t(k))}</div><h1>${e(t(title))}</h1><p>${e(text)}</p></div>`;}
function notice(text,good=false){return`<div class="source-notice ${good?'good':''}">${text}</div>`;}
function stats(items){return`<div class="stats-strip">${items.map(([a,b])=>`<div class="card"><strong>${e(a)}</strong><span>${e(t(b))}</span></div>`).join('')}</div>`;}
function link(url,text){let safe='#';try{const u=new URL(url,location.href);if(['https:','http:'].includes(u.protocol))safe=u.href;}catch{}return`<a href="${e(safe)}" target="_blank" rel="noopener noreferrer">${e(t(text))} ↗</a>`;}
function persist(){try{localStorage.setItem('market-hub-v3-workspace',JSON.stringify({selection:X.selection,watchlists:X.watchlists,screens:X.screens,notes:X.notes,ustCompare:X.ustCompare}));}catch{toast(t('Browser storage is unavailable; keep a workspace backup.','浏览器存储不可用，请下载工作区备份。','瀏覽器儲存不可用，請下載工作區備份。'));}}
function toast(text){const el=$('#toast');el.textContent=text;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),4000);}
function openDB(){if(db)return Promise.resolve(db);return new Promise((resolve,reject)=>{const req=indexedDB.open('market-intelligence-v3',1);req.onupgradeneeded=()=>req.result.createObjectStore('snapshots');req.onsuccess=()=>{db=req.result;resolve(db);};req.onerror=()=>reject(req.error);});}
async function stored(key){try{const b=await openDB();return await new Promise((ok,no)=>{const r=b.transaction('snapshots').objectStore('snapshots').get(key);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}catch{dbFailed=true;return null;}}
async function storeSnapshot(key,value){const b=await openDB();return new Promise((ok,no)=>{const tx=b.transaction('snapshots','readwrite');tx.objectStore('snapshots').put(value,key);tx.oncomplete=()=>ok();tx.onerror=()=>no(tx.error);});}
function validate(type,data){return type==='master'?C.validateMaster(data):type==='history'?C.validateHistory(data):C.validateUST(data);}
async function load(type){if(X[type]||loaders[type])return;loaders[type]=true;try{if(type==='history'){await loadHistory();return;}const bundled=window.MARKET_OFFLINE?.[type];if(bundled){X[type]=validate(type,bundled);return;}const local=await stored(type);if(local)X[type]=validate(type,local);else{const r=await (globalThis.MarketData?.request||fetch)('data/'+type+'-v3.json');if(!r.ok)throw Error('HTTP '+r.status);X[type]=validate(type,await r.json());}}catch(err){errors[type]=String(err.message);}finally{loaders[type]=false;host?.render();}}
async function loadHistory(){
 if(window.MARKET_OFFLINE?.history){historySets.workbook=C.validateHistory(window.MARKET_OFFLINE.history);chooseHistory('workbook');return;}
 const get=async name=>{try{const r=await (globalThis.MarketData?.request||fetch)('data/'+name+'.json',{cache:'no-store'});if(!r.ok)return null;return await r.json();}catch{return null;}};
 const weekly=window.FredWeekly && Promise.all(['yields','fx'].map(async family=>{
  try{return (await window.FredWeekly.load(family)).series;}catch{return [];}
 }));
 const [local,workbook,archive,status,weeklyParts,monthly,health]=await Promise.all([
  stored('history'),get('history-v3'),get('history-fed'),get('history-fed-status'),weekly,get('fed-monthly'),get('fred-daily-status')
 ]);
 const published=monthly?.daily_dataset_id?{...monthly,series:monthly.series.filter(s=>s.family!=='tips'),
  recession_context:archive?.recession_context, revision_count_this_refresh:health?.revision_count}:archive;
 historyStatus=monthly?.daily_dataset_id?health:status;
 for(const [key,value] of Object.entries({local,workbook,published})){if(value)try{historySets[key]=C.validateHistory(value);}catch{}}
 if(historySets.published&&historySets.workbook){const sgs=historySets.workbook.series.filter(s=>s.family==='sgs');if(sgs.length)historySets.combined={...historySets.published,id:'history-combined',status:'mixed_source_snapshot',verified_provider_refresh:false,series:[...historySets.published.series,...sgs.map(s=>({...s,source_file:historySets.workbook.source_file,source_kind:'supplied_sgs',latest_observation:s.points.at(-1)?.[0]}))]};}
 if(weeklyParts?.every(part=>part.length))historySets.weekly=C.validateHistory({schemaVersion:1,
  source_file:'Federal Reserve · Friday-ending weekly history',series:weeklyParts.flat().filter(s=>s.family!=='tips')});
 const selected=historySets.weekly?'weekly':historySets.combined?'combined':historySets.published?'published':historySets.local?'local':'workbook';
 if(!historySets[selected])throw Error('No validated history snapshot available.');
 chooseHistory(selected);
}
function chooseHistory(mode){
 if(!historySets[mode])return;historyMode=mode;X.history=historySets[mode];X.scenario=0;
 const series=X.history.series,ids=new Set(series.map(s=>s.id));
 for(const [key,family] of [['historyA','ust'],['historyB','ust'],['historyA2','ust'],['historyB2','ust'],['fxA','fx'],['fxB','fx']])if(!ids.has(X[key])&&!(X[key]===''&&['historyB','historyB2','fxB'].includes(key)))X[key]=series.find(s=>s.family===family)?.id||'';
 X.historyPeriod='custom';X.scenario2=0;
 const latest=series.flatMap(s=>s.points.map(p=>p[0])).sort().at(-1);if(latest){X.end=latest;X.curveA=latest;}
 if(mode==='weekly')X.start=series.map(s=>s.points[0]?.[0]).filter(Boolean).sort()[0]||X.start;
 if(!series.some(s=>s.family==='sgs'))X.curveFamily='ust';
 curveSelection();
}
function curveSelection(){
 const families=X.curveFamily==='both'?['ust','sgs']:[X.curveFamily];
 const dates=[...new Set(X.history.series.filter(s=>families.includes(s.family)).flatMap(s=>s.points.map(p=>p[0])))].sort().reverse();
 if(!dates.includes(X.curveA))X.curveA=dates[0]||'';
 if(!dates.includes(X.curveB))X.curveB=dates.find(day=>day!==X.curveA)||X.curveA;
 return{families,dates};
}
function historyDate(value){return historyMode==='weekly'?value:value?.slice(0,7);}
function historySourceControl(){
 const labels={weekly:'FRED weekly · U.S. Treasury and FX',combined:'Monthly Fed history + Singapore SGS workbook',published:'Monthly Federal Reserve history',workbook:'Original workbook (includes SGS)',local:'Your local imported snapshot'};
 return label('History source',select('history-source',['weekly','combined','published','workbook','local'].filter(k=>historySets[k]).map(k=>[k,labels[k]]),historyMode));
}
function historyControls({includeSelector=true}={}){
 let html=includeSelector?'<div class="tool-controls">'+historySourceControl()+'</div>':'';
 if(historyMode==='weekly')return html+notice('The last available observation in each Friday-ending week. Charts show actual observation dates. The daily check is scheduled for 08:00 Singapore time. USD/SGD and its crosses start in 1981 or later.'+
   (historyStatus?.retrieval_route&&historyStatus?.last_success?' Last verified '+e(historyStatus.last_success.slice(0,10))+' UTC via '+e(historyStatus.retrieval_route)+'.':''))+
  (historyStatus?.status==='failed'?notice('Latest refresh failed. The last verified observations remain available.'):'')+
  '<p class="source-line"><a href="fred-feed.html">Source, checks and coverage</a> · <a href="data/fred-weekly-yields.csv" download>Download weekly Treasury yields</a> · <a href="data/fred-weekly-fx.csv" download>Download weekly FX</a></p>';
 if(historyMode==='combined')html+=notice('Federal Reserve monthly history plus <strong>Singapore SGS</strong> from the supplied MAS-labelled workbook. SGS is a preserved snapshot, not a live MAS feed. Latest SGS month: <time class="history-date">'+e(historySets.workbook.series.filter(s=>s.family==='sgs').flatMap(s=>s.points.map(p=>p[0])).sort().at(-1)?.slice(0,7))+'</time>.');
 else if(historyMode==='published')html+=notice('SGS monthly yields remain in the original workbook.');
 else html+=notice(e('Supplied monthly observations. Aggregation is unverified. This selected snapshot is separate from the published Fed feed.'));
 if(historyMode==='combined'||historyMode==='published'){
  html+=notice(historySets.published?.daily_dataset_id
   ? 'Monthly averages use daily Federal Reserve observations. We calculate each SGD cross on matching dates before averaging.'
   : 'Showing the original FRED monthly archive. It calculates SGD crosses from monthly averages.');
 }
 if(historyStatus?.status==='failed')html+=notice(e('Latest Fed refresh failed at '+historyStatus.last_attempt+'. Previous published observations are retained.'));
 else if(historyStatus?.last_success)html+='<p class="source-line">Last successful Fed retrieval: <time class="history-date">'+e(historyStatus.last_success)+'</time></p>';
 else html+=notice(e('Fed refresh has not yet been verified in this browser.'));
 if(historyStatus?.last_success&&Date.now()-Date.parse(historyStatus.last_success)>10*86400000)html+=notice(e('Fed refresh is overdue. Observation dates below remain the data dates.'));
 return html+'<p class="source-line"><a class="button ghost" href="fred-feed.html">Daily FRED FX &amp; US yield feed · exact history and CSV ↗</a></p>';
}
function loading(type){if(errors[type])return notice(e(t('This snapshot could not load.','此快照无法加载。','此快照無法載入。'))+' '+e(errors[type]))+button('Retry',`data-tool="retry" data-type="${type}"`);return`<div class="card" role="status">${e(t('Loading supplied snapshot…','正在加载用户提供快照…','正在載入使用者提供快照…'))}</div>`;}
function workspaceNote(){return dbFailed?notice(e(t('Browser snapshot storage is unavailable. Imports work for this session; download a backup.','本浏览器无法保存快照，导入只在本次会话有效，请下载备份。','本瀏覽器無法儲存快照，匯入只在本次工作階段有效，請下載備份。'))):'';}
function subnav(items,current,key){return`<div class="subnav ${key==='historyTab'?'history-tabs':''}" role="group" aria-label="${e(t(key==='historyTab'?'Historical charts':'Security master'))}">${items.map(([id,name])=>button(name,`data-tool="tab" data-key="${key}" data-tab="${id}" aria-pressed="${id===current}"`,' '+(id===current?'active':''))).join('')}</div>`;}
function welcome(){return`<section class="welcome-tools" aria-label="Research tools">${[['master','Security master','8,466 source records','8,466 条来源记录','8,466 筆來源記錄'],['history','Historical yields & FX','Compare dates & curves','比较历史日期与曲线','比較歷史日期與曲線'],['ust','UST selection desk','Daily file & bond comparison','每日文件与债券比较','每日檔案與債券比較']].map(([v,title,en,sc,tc])=>`<button data-view="${v}"><b>${e(t(title))}</b><small>${e(t(en,sc,tc))} ↗</small></button>`).join('')}</section>`;}
function facets(key,title,values){const active=X[key];return`<details class="facet-box"><summary>${e(t(title))}${active.length?' · '+active.length:''}</summary><div class="facet-checks">${values.map(v=>`<label><input type="checkbox" data-facet="${key}" value="${e(v)}" ${active.includes(v)?'checked':''}>${e(t(v||'Category missing'))}</label>`).join('')}</div></details>`;}
function bondWatchPanel(context){return window.BondWatchlist?.view(context)||'';}
function masterFilter(){return{q:X.q,categories:X.categories,currencies:X.currencies,quote:X.quote,ar:X.ar,ids:X.activeList===window.BondWatchlist?.defaultListId?window.BondWatchlist.masterIds(X.master.records):X.activeList?X.watchlists.find(w=>w.id===X.activeList)?.ids:undefined};}
function masterRows(){const f=C.filterMaster(X.master.records,masterFilter());f.sort((a,b)=>{const pin=(window.BondWatchlist?.priority(a.isin)??0)-(window.BondWatchlist?.priority(b.isin)??0);if(pin)return pin;if(X.sort==='ar')return(b.ar??-Infinity)-(a.ar??-Infinity)||a.name.localeCompare(b.name);if(X.sort==='price')return(b.lastPrice??-Infinity)-(a.lastPrice??-Infinity)||a.name.localeCompare(b.name);return a.name.localeCompare(b.name);});if(X.sort==='cap'&&window.ShareEnrichment){const shares=ShareEnrichment.sortShares(f.filter(r=>r.category==='Shares'));let i=0;return f.map(r=>r.category==='Shares'?shares[i++]:r);}return f;}
function rawNum(r,key){const v=r.raw[key];if(v===null||v===undefined||v==='')return'<span class="num-missing">—</span>';const num=C.numeric(v);return e(X.precision==='source'||num===null?v:n(num,Number(X.precision)));}
function rowHTML(r){const chosen=X.selection.includes(r.id),starred=X.watchlists.some(w=>w.ids.includes(r.id));return`<article class="security-row"><label class="row-select"><input type="checkbox" data-pick="${e(r.id)}" aria-label="${e(t('Select')+' '+r.name)}" ${chosen?'checked':''}></label><div class="sec-name"><button class="security-title" data-detail="${e(r.id)}">${e(r.name)}</button><div class="security-id">${e(r.isin||r.securityNo||r.id)}</div>${window.BondWatchlist?.isPinned(r.isin)?'<span class="bond-pinned-badge">Pinned bond watchlist</span>':''}<div class="quote-chip ${r.quoteStatus==='Crossed quote'?'bad':''}">${e(t(r.quoteStatus))}</div></div><div class="ccy">${e(r.currency||'—')} · ${e(t(r.category||'Category missing'))}</div><div class="last cell-number"><span class="label">${e(t('Last price'))}</span>${rawNum(r,'Last Price')}</div><div class="quotes cell-number"><span class="label">${e(t('Raw bid / ask'))}</span><span>${rawNum(r,'BID')} / ${rawNum(r,'ASK')}</span></div><div class="ar cell-number"><span class="label">${e(t('Source AR'))}</span><span>${rawNum(r,'Fixed AR(%)')}${r.raw['Fixed AR(%)']!==null?'%':''}</span></div><button class="star" data-tool="watch-one" data-id="${e(r.id)}" aria-label="${e(t('Add to watchlist')+' '+r.name)}">${starred?'★':'☆'}</button></article>`;}
function resultArea(){const rows=masterRows(),pages=Math.max(1,Math.ceil(rows.length/24));X.page=Math.min(X.page,pages);const page=rows.slice((X.page-1)*24,X.page*24),visible=new Set(rows.map(r=>r.id)),hidden=X.selection.filter(id=>!visible.has(id)).length;return`<div class="tools-row"><span class="count-line" id="master-count">${rows.length.toLocaleString(loc())} ${e(t('matching source rows','条符合的来源记录','筆符合的來源記錄'))} · ${X.page}/${pages}</span><div class="links">${button('Select visible page','data-tool="page-pick"','button ghost')}${button('Clear filters','data-tool="clear-filters"','button ghost')}</div></div><div class="sec-table-head"><span></span><span>${e(t('Name'))}</span><span>${e(t('Currency'))}</span><span>${e(t('Last price'))}</span><span>BID / ASK</span><span>${e(t('Source AR'))}</span><span>☆</span></div><div id="master-rows">${page.map(rowHTML).join('')||`<div class="empty">${e(t('No matches'))}</div>`}</div><div class="pager">${button('Previous',`data-tool="page" data-step="-1" ${X.page===1?'disabled':''}`)}<span>${X.page} / ${pages}</span>${button('Next',`data-tool="page" data-step="1" ${X.page===pages?'disabled':''}`)}</div><div class="selection-bar${X.selection.length?'': ' selection-empty'}"><p><b>${X.selection.length} ${e(t('Selected'))}</b>${hidden?' · '+hidden+' '+e(t('hidden by filters','条被筛选隐藏','筆被篩選隱藏')):''}</p><div class="links">${button('Add to watchlist',`data-tool="watch" ${!X.selection.length?'disabled':''}`)}${button('Clear selection','data-tool="clear-selection"')}</div></div>`;}
function masterView(){const intro=head('Security master','Find securities. Keep the source.',t('A shared research universe for stocks, funds and bonds. Saved lists stay on this device.','股票、基金与债券共用一个研究主档。自选清单保存在当前设备。','股票、基金與債券共用一個研究主檔。自選清單儲存在目前裝置。'));if(!X.master)return intro+loading('master');const r=X.master.records;return intro+notice(e(t('Supplied ACE snapshot. Filename date','用户提供的 ACE 快照。文件名日期','使用者提供的 ACE 快照。檔名日期'))+': '+e(X.master.snapshot.filenameDate||'—')+' · '+e(t('Unknown quote time'))+'. '+e(t('Source AR is not confirmed borrowing capacity.','来源 AR 不是已确认的可借额度。','來源 AR 並非已確認的可借額度。')))+workspaceNote()+subnav([['explore','Explore'],['watchlists','Watchlists'],['screens','Saved screens'],['pivot','Master Pivot'],['review','Data review']],X.masterTab,'masterTab')+(X.masterTab==='explore'?masterExplore():X.masterTab==='pivot'?masterPivot():X.masterTab==='review'?masterReview():masterSaved());}
function masterExplore(){const cats=[...new Set(X.master.records.map(r=>r.category||'Category missing'))].sort(),ccy=[...new Set(X.master.records.map(r=>r.currency))].sort();return `<div class="tp-master-entry"><a class="button" href="#master/pivot">Explore all ${X.master.records.length.toLocaleString('en')} records →</a><span>Group, compare and drill into the Security Master</span></div>`+(window.BOSEquity?.panel('master')||'')+bondWatchPanel('master')+`<p class="bw-master-note">Default bond watchlist identities are pinned first. Share rows default to market cap, largest first, with unavailable caps last. Filters still apply; values below remain the unchanged master snapshot.</p><div class="master-toolbar"><label class="sr-only" for="master-search">${e(t('Search name, ISIN or security number'))}</label><input id="master-search" class="search" value="${e(X.q)}" placeholder="${e(t('Search name, ISIN or security number'))}">${facets('categories','Category',cats)}${facets('currencies','Currency',ccy)}</div><details class="advanced-filters"><summary>${e(t('More filters & display'))}</summary><div class="tool-controls">${label('Quote status',select('master-quote',[['','Any'],...['Two-sided','Crossed quote','One-sided','Vendor error','No quote'].map(x=>[x,x])],X.quote))}${label('Source AR',select('master-ar',[['','Any AR'],['zero','Zero AR'],['missing','Missing AR'],['50','≥ 50%'],['70','≥ 70%'],['80','≥ 80%'],['90','≥ 90%']],X.ar))}${label('Sort by',select('master-sort',[['cap','Shares: market cap largest first'],['name','Name'],['price','Last price'],['ar','Source AR']],X.sort))}${label('Display precision',select('master-precision',[['source','Source precision'],['2','2 decimals'],['4','4 decimals']],X.precision))}</div></details>${X.activeList?notice(e(t('Viewing watchlist','正在查看自选清单','正在檢視自選清單'))+': '+e((X.activeList===window.BondWatchlist?.defaultListId?'Default bond watchlist':X.watchlists.find(w=>w.id===X.activeList)?.name)||'')+' '+button('Open full master','data-tool="full-master"','button ghost'),true):''}<div class="tools-row"><div class="segmented">${[...X.categories,...X.currencies].map(x=>`<span class="chip">${e(t(x))}</span>`).join('')}</div><div class="links">${button('Stocks & bond factsheets','data-view="directory"','button ghost')}${button('Save screen','data-tool="screen-save"','button ghost')}${button('Upload a refreshed snapshot','data-view="feeds"','button ghost')}</div></div><div id="master-grouping-pivot"></div><div id="master-result-area">${resultArea()}</div>`;}
function masterPivot(){return stats([[X.master.records.length,'Source rows'],[new Set(X.master.records.map(r=>r.currency)).size,'Currencies'],[new Set(X.master.records.map(r=>r.category)).size,'Category'],[X.master.records.filter(r=>!r.category).length,'Category missing']])+`<div id="master-grouping-pivot"></div>`;}
function mountGroupingPivots(){
 if(!window.GroupingPivot)return;
 if(X.master&&$('#master-grouping-pivot'))window.GroupingPivot.mount('master-grouping-pivot',{
  key:'security-master',label:'Security Master',columnCount:20,version:X.master.snapshot.sourceSha256,sourceRows:X.master.records,rows:X.masterTab==='pivot'?X.master.records:masterRows(),rowId:r=>r.id,open:true,defaultY:'category',defaultX:'currency',
  note:'The complete source snapshot is used before pagination. Current page filters constrain this scope. CPN and duration retain their source labels; no sector, country, market-cap or P/E fields are inferred.',
  fields:[{key:'category',label:'Category'},{key:'currency',label:'Currency',segments:v=>window.MarketSI?.currencySegments(v)||[{text:v}]},{key:'vendorType',label:'Vendor type'},{key:'ar',label:'Source AR',type:'number',unit:'%'},{key:'coupon',label:'Source CPN rate',type:'number'},{key:'duration',label:'Source duration',type:'number'},{key:'quoteStatus',label:'Quote status'}],
  detailFields:[{key:'name',label:'Security name'},{key:'currency',label:'Currency',segments:v=>window.MarketSI?.currencySegments(v)||[{text:v}]},{key:'category',label:'Category'},{key:'ar',label:'Source AR (%)'},{key:'coupon',label:'Source CPN rate'},{key:'duration',label:'Source duration'},{key:'sourceRow',label:'Source row'}]
 });
 if(X.ust&&$('#ust-grouping-pivot'))window.GroupingPivot.mount('ust-grouping-pivot',{
  key:'ust-full-list',label:'Full UST observations',columnCount:6,version:X.ust.source_sha256+'|'+X.asof,sourceRows:X.ust.rows,rows:ustRows(),rowId:r=>r.id,defaultY:'maturityYear',defaultX:'couponPct',
  note:'Counts include all matching source observations before the 36-row page limit. Security identity, observation time and price convention remain unverified. Raw bid/ask strings are not treated as decimal prices.',
  fields:[{key:'maturityYear',label:'Maturity',type:'year',value:r=>r.maturity},{key:'couponPct',label:'Coupon',type:'number',unit:'%',verifiedCoupon:true},{key:'reportedYieldPct',label:'Reported yield',type:'number',unit:'%'},{key:'years',label:'Years remaining',type:'number',value:r=>C.yearsTo(r.maturity,X.asof)},{key:'instrumentType',label:'Instrument type'},{key:'currency',label:'Currency',segments:v=>window.MarketSI?.currencySegments(v)||[{text:v}]}],
  detailFields:[{key:'maturity',label:'Maturity'},{key:'couponPct',label:'Coupon (%)'},{key:'reportedYieldPct',label:'Reported yield (%)'},{key:'rawBid',label:'Raw bid'},{key:'rawAsk',label:'Raw ask'},{key:'sourceRow',label:'Source row'}]
 });
 for(const [id,config]of historyPivots)if(document.getElementById(id))window.GroupingPivot.mount(id,config);
 window.MarketSI?.mountPivot?.();
}
function masterReview(){const rows=X.master.records,cross=rows.filter(r=>r.quoteStatus==='Crossed quote').length,missing=rows.filter(r=>r.ar===null).length,zero=rows.filter(r=>r.ar===0).length;return stats([[n(rows.length,0),'Source rows'],[cross,'Crossed quotes'],[missing,'Missing AR'],[zero,'Zero AR']])+`<div class="card"><h3>${e(t('Review the original observations','核对原始观测值','核對原始觀測值'))}</h3><p>${e(t('Last Price, BID and ASK are independent supplied fields. Crossed pairs remain unchanged. Missing values, zero and vendor errors remain distinct.','最新来源价、买价和卖价为独立字段。交叉报价保持原样，缺值、零值和来源错误分别保留。','最新來源價、買價和賣價為獨立欄位。交叉報價保持原樣，缺值、零值和來源錯誤分別保留。'))}</p><div class="links">${button('Crossed quotes','data-tool="review-cross"')}${button('Missing AR','data-tool="review-missing"')}${button('Zero AR','data-tool="review-zero"')}</div><div class="divider"></div><p>${e(t('CPN Rate is a source label with an unconfirmed metric mapping. Call dates are not maturity dates. Positive AR does not establish current eligibility.','CPN Rate 的指标含义未完成映射。赎回日不能视为到期日，正数 AR 也不能证明当前合资格。','CPN Rate 的指標含義尚未完成對應。贖回日不能視為到期日，正數 AR 也不能證明目前合資格。'))}</p><p class="snapshot-row">${e(X.master.snapshot.sourceFile)} · ${e(X.master.snapshot.sheet)} · ${e(X.master.snapshot.id)}</p><div class="links">${button('Download backup','data-tool="backup"')}${button('Data & uploads','data-view="feeds"')}</div></div>`;}
function masterSaved(){const watch=X.masterTab==='watchlists',items=watch?X.watchlists:X.screens;return (watch?bondWatchPanel('saved')+'<button class="button" data-tool="default-bonds">Open default bond list in master</button>':'')+`<div class="tool-intro">${e(watch?t('A watchlist stores chosen identities and notes. A saved screen stores filter rules.','自选清单保存选定证券与备注；已存筛选保存筛选规则。','自選清單儲存選定證券與備註；已存篩選儲存篩選規則。'):t('Saved screens rerun their rules against the current snapshot.','已存筛选会在当前快照上重新执行规则。','已存篩選會在目前快照上重新執行規則。'))}</div>${items.map(w=>`<article class="list-card"><h3>${e(w.name)}</h3><p>${watch?w.ids.length+' '+e(t('saved identities','个已存身份','個已存身分'))+' · '+w.ids.filter(id=>!X.master.records.some(r=>r.id===id)).length+' '+e(t('absent from current snapshot','个不在当前快照中','個不在目前快照中')):e(JSON.stringify(w.filters))}</p><p>${e(w.note||'')}</p><div class="links">${button('Open',`data-tool="saved-open" data-id="${e(w.id)}" data-kind="${watch?'watch':'screen'}"`)}${button('Remove',`data-tool="saved-remove" data-id="${e(w.id)}" data-kind="${watch?'watch':'screen'}"`,'button ghost')}</div></article>`).join('')||`<div class="empty">${e(t('No saved items yet. Select records in Explore to create a list.','尚未保存。请先在主档浏览页选择证券。','尚未儲存。請先在主檔瀏覽頁選擇證券。'))}</div>`}<div class="links">${button('Explore','data-tool="explore"')}${button('Download backup','data-tool="backup"')}${button('Restore backup','data-tool="restore"')}</div>`;}
function masterDetail(id){const r=X.master.records.find(x=>x.id===id);if(!r)return;const dir=host.getDirectory();const facts=[...(dir?.stocks||[]),...(dir?.bonds||[])].filter(x=>(x.isin||x.id)&& (x.isin||x.id)===r.isin);showDialog(r.name,`<div class="tags"><span class="tag">${e(r.currency||'—')}</span><span class="tag">${e(t(r.category||'Category missing'))}</span><span class="tag">${e(r.isin||r.securityNo||r.id)}</span></div>${notice(e(t('Quote timestamp and policy effective date are not supplied. Source values have not been reconciled into a valuation price.','未提供报价时间和政策生效日，来源价格尚未核对为估值价格。','未提供報價時間和政策生效日，來源價格尚未核對為估值價格。')))}${r.quoteStatus==='Crossed quote'?notice(e(t('BID exceeds ASK. The source has been preserved; review the quotation basis.','买价高于卖价，原始数据保持不变，请核对报价基准。','買價高於賣價，原始數據保持不變，請核對報價基準。'))):''}<h3>${e(t('Original raw fields'))}</h3><dl class="raw-grid">${C.fields.map(f=>`<div><dt>${e(f)}</dt><dd>${r.raw[f]===null||r.raw[f]===undefined?e(t('Missing')):e(r.raw[f])}</dd></div>`).join('')}</dl><h3>${e(t('Reference links'))}</h3><div class="links">${facts.map(x=>link(x.url,'Exact ISIN match')).join('')}${r.isin?link('https://www.google.com/search?q='+encodeURIComponent('"'+r.isin+'" Morningstar Bondsupermart'),'Search exact ISIN') :''}</div><p class="v3-caption">${e(t('Search links are discovery tools, not verified security mappings.','搜索链接仅供查找，不代表证券身份已核实。','搜尋連結僅供查找，不代表證券身分已核實。'))}</p><div class="divider"></div><label class="field">${e(t('Notes'))}<textarea id="security-note" maxlength="3000" data-id="${e(r.id)}">${e(X.notes[r.id]||'')}</textarea></label><div class="links">${button('Save','data-tool="note-save"')}${button('Add to watchlist',`data-tool="watch-one" data-id="${e(r.id)}"`)}</div><p class="snapshot-row">${e(X.master.snapshot.sourceFile)} · ${e(X.master.snapshot.sheet)}!${r.sourceRow} · ${e(X.master.snapshot.id)}</p>`);}
const events=[{"date":"2008-11-25","label":"Fed agency/MBS purchases announced","url":"https://www.federalreserve.gov/newsevents/pressreleases/monetary20081125b.htm","id":"event-2008-11-25","group":"fed-qe","shortName":"QE1"},{"date":"2008-12-16","label":"Fed target range cut to 0–0.25%","url":"https://www.federalreserve.gov/newsevents/pressreleases/monetary20081216b.htm","id":"event-2008-12-16","group":"fed-rates","shortName":"Zero rates"},{"date":"2010-11-03","label":"Fed Treasury purchases announced (QE2)","url":"https://www.federalreserve.gov/newsevents/pressreleases/monetary20101103a.htm","id":"event-2010-11-03","group":"fed-qe","shortName":"QE2"},{"date":"2012-09-13","label":"Fed MBS purchases expanded (QE3)","url":"https://www.federalreserve.gov/newsevents/pressreleases/monetary20120913a.htm","id":"event-2012-09-13","group":"fed-qe","shortName":"QE3"},{"date":"2013-12-18","label":"Fed asset-purchase taper announced","url":"https://www.federalreserve.gov/newsevents/pressreleases/monetary20131218a.htm","id":"event-2013-12-18","group":"fed-qe","shortName":"Taper"},{"id":"snb-2015","group":"snb","date":"2015-01-15","label":"SNB ends EUR/CHF minimum exchange rate","url":"https://www.snb.ch/en/publications/communication/press-releases/2015/pre_20150115","shortName":"SNB unpeg"},{"date":"2015-12-16","label":"Fed raises target range","url":"https://www.federalreserve.gov/newsevents/pressreleases/monetary20151216a.htm","id":"event-2015-12-16","group":"fed-rates","shortName":"Liftoff"},{"date":"2017-09-20","label":"Fed balance-sheet runoff announced","url":"https://www.federalreserve.gov/newsevents/pressreleases/monetary20170920a.htm","id":"event-2017-09-20","group":"fed-qe","shortName":"QT"},{"id":"tariffs-2018","group":"trade","date":"2018-07-06","label":"Initial U.S. Section 301 China tariffs take effect","url":"https://ustr.gov/about-us/policy-offices/press-office/press-releases/2018/june/ustr-issues-tariffs-chinese-products","shortName":"Tariffs"},{"date":"2020-03-15","label":"Fed pandemic rate cut and purchases","url":"https://www.federalreserve.gov/newsevents/pressreleases/monetary20200315a.htm","id":"event-2020-03-15","group":"fed-rates","shortName":"COVID"},{"date":"2022-03-16","label":"Fed raises target range","url":"https://www.federalreserve.gov/newsevents/pressreleases/monetary20220316a.htm","id":"event-2022-03-16","group":"fed-rates","shortName":"Rate hikes"},{"date":"2024-09-18","label":"Fed cuts target range by 0.50 pp","url":"https://www.federalreserve.gov/newsevents/pressreleases/monetary20240918a.htm","id":"event-2024-09-18","group":"fed-rates","shortName":"Rate cut"}];
const eventGroups=[{"label":"Monetary and currency policy","children":[{"id":"fed-qe","label":"Fed asset purchases and balance sheet"},{"id":"fed-rates","label":"Fed policy rates"},{"id":"snb","label":"Swiss National Bank"}]},{"label":"Trade policy","children":[{"id":"trade","label":"U.S.–China tariffs"}]}];
function chosenEvents(){return events.filter(ev=>!X.eventSelection||X.eventSelection.includes(ev.id));}
function toggleEventGroup(group,on){const ids=events.filter(ev=>ev.group===group).map(ev=>ev.id),chosen=new Set(chosenEvents().map(ev=>ev.id));for(const id of ids)on?chosen.add(id):chosen.delete(id);X.eventSelection=[...chosen];}
function contextControls(){const selected=new Set(chosenEvents().map(ev=>ev.id));return '<details class="card section history-context-controls"><summary>Historical events and recessions</summary><p>Choose groups or individual events. Numbered, named markers link to official sources. Events provide context, not proof of causation.</p>'+eventGroups.map(parent=>'<details class="section"><summary>'+e(parent.label)+'</summary>'+parent.children.map(group=>{const list=events.filter(ev=>ev.group===group.id),count=list.filter(ev=>selected.has(ev.id)).length;return '<details class="section"><summary>'+e(group.label)+' ('+count+'/'+list.length+')</summary><label class="field inline"><input type="checkbox" data-history-event-group="'+e(group.id)+'" '+(count===list.length?'checked':'')+'>Show this group</label><ul>'+list.map(ev=>'<li><label><input type="checkbox" data-history-event="'+e(ev.id)+'" '+(selected.has(ev.id)?'checked':'')+'> '+e(ev.date)+' / '+e(ev.label)+'</label> '+link(ev.url,'Official source')+'</li>').join('')+'</ul></details>';}).join('')+'</details>').join('')+'<details class="section"><summary>Economy</summary><details class="section"><summary>U.S. recessions</summary><label class="field inline"><input id="history-recessions" type="checkbox" '+(X.recessions?'checked':'')+'>Show recession shading</label><p>Monthly NBER chronology using FRED USREC: month following the peak through the trough. Turning points are monthly, not exact days.</p>'+link('https://fred.stlouisfed.org/series/USREC','Indicator and shading convention')+' '+link('https://www.nber.org/research/data/us-business-cycle-expansions-and-contractions','NBER chronology')+'</details></details></details>';}
function redrawContext(){const key=d=>d.querySelector('summary')?.textContent.replace(/\(\d+\/\d+\)/g,'').trim(),panels=()=>[...document.querySelectorAll('.history-context-controls,.history-context-controls details')],opened=panels().filter(d=>d.open).map(key);host.render();for(const d of panels())if(opened.includes(key(d)))d.open=true;}
function recessionContext(){return historySets.published?.recession_context||X.history?.recession_context;}
function addMonths(day,m){const d0=new Date(day+'T12:00:00Z');d0.setUTCMonth(d0.getUTCMonth()+m);return d0.toISOString().slice(0,10);}
function lineChart(lines,{title='',unit='%',curve=false,scenario=null,fullWidth=false,period=null,historyLayout=false}={}){
 const palette=curve?['#235d91','#235d91','#985023','#985023']:['yield','fx'].includes(X.historyTab)?['#235d91','#8b4e70','#ac6a35','#4a809f']:colors;
 const mobile=matchMedia('(max-width:760px)').matches,scale=Number(document.documentElement.style.getPropertyValue('--chart-text-scale'))||1,large=document.documentElement.dataset.displayCharts==='large',W=(historyLayout?window.MarketLayout?.historyChartWidth?.({fullWidth}):window.MarketLayout?.chartWidth({fullWidth}))||(mobile?400:900),L=Math.ceil(64*scale),R=Math.ceil(20*scale),B=Math.ceil(40*scale);
 const all=lines.flatMap(s=>s.points).filter(p=>C.finite(p[1]));if(!all.length)return`<div class="empty">${e(t('No observations for these dates.','所选日期没有观测值。','所選日期沒有觀測值。'))}</div>`;
 const xval=v=>curve?Number(v):Date.parse(v+'T00:00:00Z');let xmin=Math.min(...all.map(p=>xval(p[0]))),xmax=Math.max(...all.map(p=>xval(p[0]))),min=Math.min(...all.map(p=>p[1])),max=Math.max(...all.map(p=>p[1]));
 if(!curve&&period){xmin=xval(period[0]);xmax=xval(period[1]);}
 if(scenario){xmax=Math.max(xmax,xval(scenario.end[0]));min=Math.min(min,scenario.end[1]);max=Math.max(max,scenario.end[1]);}
 if(xmin===xmax)xmax=xmin+1;const rounded=window.USTCurves?.niceScale(min,max,5);if(rounded){min=rounded.min;max=rounded.max;}else{if(min===max){min-=.1;max+=.1;}const span=max-min;min-=span*.15;max+=span*.15;}
 const visibleEvents=!curve&&X.events?chosenEvents().filter(ev=>xval(ev.date)>=xmin&&xval(ev.date)<=xmax):[],lanes=[],markers=visibleEvents.map(ev=>{const caption=String(events.indexOf(ev)+1)+(mobile?'':' '+ev.shortName),width=Math.min((mobile?44:Math.max(50,caption.length*7+16))*scale,W-L-R),x=L+(xval(ev.date)-xmin)/(xmax-xmin)*(W-L-R),left=Math.max(L,Math.min(W-R-width,x-width/2)),labelLines=[''];for(const word of caption.split(' ')){const last=labelLines.length-1,next=(labelLines[last]+' '+word).trim();if(labelLines[last]&&next.length*7*scale>width-12*scale)labelLines.push(word);else labelLines[last]=next;}let lane=lanes.findIndex(end=>end+6*scale<=left);if(lane<0)lane=lanes.length;lanes[lane]=left+width;return{ev,x,left,width,lane,labelLines};}),markerHeight=Math.max(40,...markers.map(m=>m.labelLines.length*16+12))*scale,rowHeight=markerHeight+6*scale,T=Math.ceil(markers.length?20*scale+lanes.length*rowHeight:58*scale),H=Math.max(large?(mobile?390:480):(mobile?285:340),T+B+190*scale);
 const xx=x=>L+(xval(x)-xmin)/(xmax-xmin)*(W-L-R),yy=y=>H-B-(y-min)/(max-min)*(H-T-B);
 let svg=`<svg class="v3-chart" viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${e(title)}"><title>${e(title+' · '+unit)}</title><desc>${e(t('Exact observations and dates are available in the data table below.','下方数据表提供精确观测值及日期。','下方數據表提供精確觀測值及日期。'))}</desc>`;
 if(!curve&&X.recessions){for(const period of recessionContext()?.periods||[]){const from=Math.max(xmin,xval(period.start)),to=Math.min(xmax,xval(period.end_exclusive));if(to>from)svg+=`<rect class="recession-band" x="${L+(from-xmin)/(xmax-xmin)*(W-L-R)}" y="${T}" width="${(to-from)/(xmax-xmin)*(W-L-R)}" height="${H-T-B}" fill="var(--muted,#667788)" opacity=".14"><title>U.S. recession months: ${e(period.start.slice(0,7))} through ${e(addMonths(period.end_exclusive,-1).slice(0,7))}. FRED USREC / NBER chronology.</title></rect>`;}}
 for(const v of rounded?.ticks||Array.from({length:5},(_,i)=>min+(max-min)*i/4)){const y=yy(v);svg+=`<line class="axis-line" x1="${L}" x2="${W-R}" y1="${y}" y2="${y}"/><text x="${L-8}" y="${y+4}" text-anchor="end">${e(rounded?window.USTCurves.tickLabel(v,rounded.step):n(v,unit==='%'?2:unit==='100'?0:3))}${unit==='%'?'%':''}</text>`;}
 if(curve){const ticks=(xmax>35?[0,10,20,30,40,50]:[0,5,10,15,20,25,30]).filter(v=>v>=xmin&&v<=xmax);for(const v of ticks)svg+=`<text x="${xx(v)}" y="${H-12}" text-anchor="${v===ticks[0]?'start':v===ticks.at(-1)?'end':'middle'}">${v}Y</text>`;}
 else{const ticks=W<500?2:W<720||scale>1.5?4:7;for(let i=0;i<ticks;i++){const v=xmin+(xmax-xmin)*i/(ticks-1),day=historyDate(new Date(v).toISOString().slice(0,10));svg+=`<text class="history-date" x="${L+(W-L-R)*i/(ticks-1)}" y="${H-12}" text-anchor="${i===0?'start':i===ticks-1?'end':'middle'}">${day}</text>`;}
 for(const {ev,x,left,width,lane,labelLines} of markers){const y=12*scale+lane*rowHeight;svg+=`<line class="event-line" x1="${x}" x2="${x}" y1="${y+markerHeight}" y2="${H-B}"/><a class="event-marker-link" href="${e(ev.url)}" target="_blank" rel="noopener noreferrer" aria-label="${e((events.indexOf(ev)+1)+'. '+ev.shortName+' · '+ev.label+' · '+ev.date+' · official source, opens new tab')}"><title>${e(ev.label+' · '+ev.date)}</title><rect x="${left}" y="${y}" width="${width}" height="${markerHeight}" rx="5" fill="var(--panel,white)"/><text class="event-marker-label" x="${left+width/2}" y="${y+22*scale}" text-anchor="middle">${labelLines.map((label,i)=>`<tspan x="${left+width/2}" dy="${i?16*scale:0}">${e(label)}</tspan>`).join('')}</text></a>`;}}

 lines.forEach((s,i)=>{let seg=[],segments=[],prev=null;for(const p of s.points){if(!C.finite(p[1])){if(seg.length)segments.push(seg);seg=[];prev=null;continue;}if(!curve&&prev&&(historyMode==='weekly'?Date.parse(p[0])-Date.parse(prev)>10*86400000:p[0].slice(0,7)!==addMonths(prev,1).slice(0,7))){if(seg.length)segments.push(seg);seg=[];}seg.push([xx(p[0]),yy(p[1])]);prev=p[0];}if(seg.length)segments.push(seg);svg+=segments.map(a=>`<polyline points="${a.map(p=>p.join(',')).join(' ')}" fill="none" stroke="${palette[i]}" stroke-width="2.7" stroke-linejoin="round"${curve&&i%2?' stroke-dasharray="7 5"':''}/>`).join('');if(curve)svg+=s.points.filter(p=>C.finite(p[1])).map(p=>`<circle cx="${xx(p[0])}" cy="${yy(p[1])}" r="3.5" fill="${palette[i]}"><title>${e(s.name)} · ${p[0]}Y · ${n(p[1])}%</title></circle>`).join('');else{const p=s.points.filter(p=>C.finite(p[1])).at(-1);if(p)svg+=`<circle cx="${xx(p[0])}" cy="${yy(p[1])}" r="4" fill="${palette[i]}"/>`;}});
 if(scenario){const endx=xx(scenario.end[0]),startx=xx(scenario.start[0]);svg+=`<rect x="${startx}" y="${T}" width="${endx-startx}" height="${H-T-B}" fill="#d6e8f4" opacity=".32"/><line x1="${startx}" x2="${endx}" y1="${yy(scenario.start[1])}" y2="${yy(scenario.end[1])}" stroke="#a74478" stroke-width="3" stroke-dasharray="7 5"/><text x="${W-R}" y="${T-13}" text-anchor="end" fill="#9a3c73">${e(t('Hypothetical path'))}</text>`;}
 const eventList=visibleEvents.map(ev=>`<span>${mobile?`<a href="${e(ev.url)}" target="_blank" rel="noopener noreferrer">`:''}<b>${events.indexOf(ev)+1} ${e(ev.shortName)}</b> · ${e(ev.label)} · <time class="history-date">${e(ev.date)}</time>${mobile?'</a>':''}</span>`).join('');
 return svg+'</svg>'+(!curve&&X.recessions&&recessionContext()?'<p class="caption">Shaded: U.S. recession months (FRED USREC / NBER chronology).</p>':'')+`<div class="legend">${lines.map((s,i)=>`<span><i${curve?' class="curve-legend-line'+(i%2?' is-dashed':'')+'" aria-hidden="true"':''} style="${curve?'border-color':'background'}:${palette[i]}"></i>${e(s.name)}</span>`).join('')}${scenario?`<span><i style="background:#a74478"></i>${e(t('Hypothetical path'))}</span>`:''}</div>`+(eventList?(mobile?`<details class="section history-event-details"><summary>${e(t('Events in this chart','本图事件','本圖事件'))} (${visibleEvents.length})</summary><div class="legend v4-event-legend">${eventList}</div></details>`:`<div class="legend v4-event-legend">${eventList}</div>`):'');
}
function timeData(second=false){const fx=X.historyTab==='fx',a=X.history.series.find(s=>s.id===(fx?X.fxA:second?X.historyA2:X.historyA));let b=X.history.series.find(s=>s.id===(fx?X.fxB:second?X.historyB2:X.historyB));if(!a)return{a:null,lines:[]};if(b?.family!==a.family&&!(b?.family!=='fx'&&a.family!=='fx'))b=null;
 const cut=s=>[...s.points,...(s.missing_periods||[]).map(day=>[day,null])].filter(p=>p[0]>=X.start&&p[0]<=X.end).sort((a,b)=>a[0].localeCompare(b[0]));let sets=[a,...(b&&b.id!==a.id?[b]:[])].map(s=>({name:s.id,points:cut(s)}));
 if(fx&&X.fxMode==='index'){const other=sets[1]&&new Map(sets[1].points);
  const common=sets[0].points.find(([day,value])=>C.finite(value)&&(!other||C.finite(other.get(day))))?.[0];
  sets=sets.map(s=>{
   const base=s.points.find(p=>p[0]===common)?.[1];
   return {...s,points:base?s.points.filter(p=>p[0]>=common).map(p=>[p[0],C.finite(p[1])?p[1]/base*100:null]):[]};
  });
 }
 return{a,b,lines:sets};
}
function historyChapterJump(id,label){
 return button(label,'data-tool="yield-chapter" data-yield-chapter="'+id+'"','button ghost');
}
function yieldHistoryView(tabs,edition){
 const jump=historyChapterJump;
 return `<div class="history-page yield-history-page" data-history-topic="yield">
  <header class="yield-masthead">
   <div><p class="yield-kicker">${e(t('Historical charts'))}</p><h1>${e(t('Yield'))} <em>${e(t('history'))}</em></h1>
   <p>${e(t('Compare U.S. Treasury and Singapore government yields across maturities and market cycles.'))}</p>
   ${jump('history-analysis','Explore yield charts ↓')}</div>
   <figure><img src="assets/desk/bonds-analytical.webp" width="600" height="800" alt="" fetchpriority="high"></figure>
  </header>
  ${tabs}
  <nav class="yield-jump" aria-label="Yield history sections">${jump('history-analysis','Yield charts')}${jump('yield-singapore','Singapore SGS')}${jump('yield-watch','Bond watchlist')}${jump('yield-sources','Sources & events')}</nav>
  <section class="yield-chapter yield-chart-chapter">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Historical comparisons</p><h2>Yield trends</h2></div><p>Compare two maturities on one chart, or add a second chart on the same date range.</p></header>
   <section id="history-analysis" tabindex="-1" aria-label="Yield charts"><sgs-ust-comparison></sgs-ust-comparison>${X.history?'<div class="yield-chart-tools">'+historyControls()+contextControls()+'</div>'+timeView():loading('history')}</section>
  </section>
  <section id="yield-singapore" class="yield-chapter" tabindex="-1">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Daily closing levels</p><h2>Singapore SGS</h2></div><p>See the latest MAS curve and the published history for each tenor.</p></header>
   <section class="sgs-daily section card" data-sgs-daily="history"></section>
  </section>
  <section id="yield-watch" class="yield-chapter" tabindex="-1">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Issue-level observations</p><h2>Bond watchlist</h2></div></header>
   ${X.history?bondWatchPanel('history'):''}
  </section>
  <section id="yield-sources" class="yield-chapter" tabindex="-1">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Data & context</p><h2>Sources and events</h2></div></header>
   <div data-yield-feed-status></div>
   ${edition}
   ${X.history?(window.HistoryContext?.render({events,published:historySets.published,workbook:historySets.workbook})||''):'<p>Loading historical context…</p>'}
   <p class="yield-related"><a class="button ghost" href="#history/shares" data-view="history/shares">Share prices &amp; historical charts ↗</a></p>
  </section>
 </div>`;
}
function curveHistoryView(tabs,edition){
 const jump=historyChapterJump;
 return `<div class="history-page yield-history-page curve-history-page" data-history-topic="curves">
  <header class="yield-masthead">
   <div><p class="yield-kicker">${e(t('Historical charts'))}</p><h1>${e(t('Historical'))} <em>${e(t('curves'))}</em></h1>
   <p>${e(t('Compare U.S. Treasury and Singapore government yield curves across maturities on two dates.'))}</p>
   ${jump('history-analysis','Compare curves ↓')}</div>
   <figure><img src="assets/desk/bonds-analytical.webp" width="600" height="800" alt="" fetchpriority="high"></figure>
  </header>
  ${tabs}
  <nav class="yield-jump" aria-label="Historical curves sections">${jump('history-analysis','Curve comparison')}${jump('curve-tenors','Tenor data')}${jump('curve-watch','Bond watchlist')}${jump('curve-sources','Sources & events')}</nav>
  <section class="yield-chapter yield-chart-chapter">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Two-date comparison</p><h2>Yield curves</h2></div><p>Compare one market or overlay both. The tenor table shows the change in basis points between Date A and Date B.</p></header>
   <section id="history-analysis" tabindex="-1" aria-label="Historical curve comparison">${X.history?curveView():loading('history')}</section>
  </section>
  <section id="curve-watch" class="yield-chapter" tabindex="-1">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Issue-level observations</p><h2>Bond watchlist</h2></div></header>
   ${X.history?bondWatchPanel('history'):''}
  </section>
  <section id="curve-sources" class="yield-chapter" tabindex="-1">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Data & context</p><h2>Sources and events</h2></div></header>
   <div data-yield-feed-status></div>
   ${X.history?historyControls({includeSelector:false})+contextControls()+(window.HistoryContext?.render({events,published:historySets.published,workbook:historySets.workbook})||''):''}
   ${edition}
  </section>
 </div>`;
}
function fxHistoryView(tabs,edition){
 const jump=historyChapterJump;
 return `<div class="history-page yield-history-page fx-history-page" data-history-topic="fx">
  <header class="yield-masthead">
   <div><p class="yield-kicker">${e(t('Historical charts'))}</p><h1>FX <em>${e(t('history'))}</em></h1>
   <p>${e(t('Compare currency pairs across market cycles using exchange rates or a common starting value of 100.'))}</p>
   ${jump('history-analysis','Compare currencies ↓')}</div>
   <figure><img src="assets/desk/report-economy.webp" width="460" height="460" alt="" fetchpriority="high"></figure>
  </header>
  ${tabs}
  <nav class="yield-jump" aria-label="FX history sections">${jump('history-analysis','Currency comparison')}${jump('fx-data','Data & scenario')}${jump('fx-sources','Sources & events')}</nav>
  <section class="yield-chapter yield-chart-chapter">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Exchange rates</p><h2>Currency comparison</h2></div><p>Choose up to two pairs and a shared date range. Rebase both to 100 to compare their percentage moves.</p></header>
   <section id="history-analysis" tabindex="-1" aria-label="Currency comparison">${X.history?timeView():loading('history')}</section>
  </section>
  <section id="fx-sources" class="yield-chapter" tabindex="-1">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Data & context</p><h2>Sources and events</h2></div></header>
   <div data-yield-feed-status></div>
   ${X.history?historyControls({includeSelector:false})+contextControls()+eventsSource()+(window.HistoryContext?.render({events,published:historySets.published,workbook:historySets.workbook})||''):''}
   ${edition}
  </section>
 </div>`;
}
function spxHistoryView(tabs){
 const jump=historyChapterJump;
 return `<div class="history-page yield-history-page spx-history-page" data-history-topic="spx">
  <header class="yield-masthead">
   <div><p class="yield-kicker">Historical charts</p><h1>SPX <em>history</em></h1>
   <p>Explore the S&amp;P 500 price index across market cycles. Choose a date range and review the closing levels behind the chart.</p>
   ${jump('history-analysis','Explore SPX chart ↓')}</div>
   <figure><img src="assets/desk/shares-analytical.webp" width="600" height="800" alt="" fetchpriority="high"></figure>
  </header>
  ${tabs}
  <nav class="yield-jump" aria-label="SPX history sections">${jump('history-analysis','Index chart')}${jump('spx-sources','Sources & methodology')}</nav>
  <section class="yield-chapter yield-chart-chapter">
   <header class="yield-chapter-head"><div><p class="yield-kicker">U.S. equity benchmark</p><h2>S&amp;P 500 price history</h2></div><p>Closing levels are in index points. The change shown is for the selected period.</p></header>
   <section id="history-analysis" tabindex="-1" aria-label="S&amp;P 500 chart">${window.HistoryContext?.spxView()||'SPX source unavailable'}</section>
  </section>
  <section id="spx-sources" class="yield-chapter" tabindex="-1">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Data & methodology</p><h2>Sources and coverage</h2></div></header>
   <div data-yield-feed-status></div>
   <p>The chart tracks the S&amp;P 500 price index. Period returns use closing index levels and exclude dividends. The observation table shows the dates and levels plotted for the window.</p>
   <a class="button ghost" href="https://www.spglobal.com/spdji/en/indices/equity/sp-500/" target="_blank" rel="noopener noreferrer">S&amp;P 500 index methodology ↗</a>
  </section>
 </div>`;
}
function sharePriceHistoryView(tabs){
 const jump=historyChapterJump;
 return `<div class="history-page yield-history-page share-history-page" data-history-topic="shares">
  <header class="yield-masthead">
   <div><p class="yield-kicker">Historical charts</p><h1>Share price <em>history</em></h1>
   <p>Explore closing prices for listed shares, ETFs and indices. Compare performance over the same dates.</p>
   ${jump('history-analysis','Explore share prices ↓')}</div>
   <figure><img src="assets/desk/shares-exchange.webp" width="600" height="800" alt="" fetchpriority="high"></figure>
  </header>
  ${tabs}
  <nav class="yield-jump" aria-label="Share price history sections">${jump('history-analysis','Price charts')}${jump('share-valuation-history','Valuation history')}${jump('share-history-sources','Sources & methodology')}</nav>
  <section class="yield-chapter yield-chart-chapter">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Historical closing prices</p><h2>Compare share prices</h2></div><p>Choose a ticker, add up to five comparisons, and select a date range.</p></header>
   <section id="history-analysis" tabindex="-1" aria-label="Share price charts">${window.MarketPrices?.historyPanel()||'<p>Share history unavailable.</p>'}</section>
  </section>
  <section id="share-valuation-history" class="yield-chapter" tabindex="-1">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Dated research observations</p><h2>Valuation history</h2></div></header>
   ${window.BOSEquity?.panel('history')||''}
  </section>
  <section id="share-history-sources" class="yield-chapter" tabindex="-1">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Data & methodology</p><h2>Sources and coverage</h2></div></header>
   <div data-yield-feed-status></div>
   <p>Comparisons use the first and last observations shared by all selected listings. Exchange rates are not applied. The price-basis section below each chart lists its sources and explains how older observations are dated.</p>
  </section>
 </div>`;
}
function eventStudiesView(tabs){
 const jump=historyChapterJump;
 return `<div class="history-page yield-history-page event-studies-page" data-history-topic="beta2-shares">
  <header class="yield-masthead">
   <div><p class="yield-kicker">Historical charts</p><h1>Event <em>studies</em></h1>
   <p>Compare how share prices and valuations changed around five market events, from the 2017 Fed balance-sheet announcement to the 2024 rate cut.</p>
   ${jump('history-analysis','Explore the events ↓')}</div>
   <figure><img src="assets/desk/shares-archive.webp" width="600" height="800" alt="" fetchpriority="high"></figure>
  </header>
  ${tabs}
  <nav class="yield-jump" aria-label="Event studies sections">${jump('history-analysis','Event selector')}${jump('event-studies-sources','Sources & methodology')}</nav>
  <section class="yield-chapter yield-chart-chapter">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Event windows</p><h2>Compare market reactions</h2></div><p>Choose an event, then compare price changes, P/E or P/B across listing markets.</p></header>
   <section id="history-analysis" tabindex="-1" aria-label="Event selector and comparison charts">${window.Beta2Shares?.view()||'<p>Event study unavailable.</p>'}</section>
  </section>
  <section id="event-studies-sources" class="yield-chapter" tabindex="-1">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Data & methodology</p><h2>Sources and coverage</h2></div></header>
   <p>The study uses dated monthly Bank of Singapore equity snapshots. Each event links to its original announcement and selection report. The full study includes selection rules, chart conventions and data gaps.</p>
  </section>
 </div>`;
}
function historyPivotView(tabs){
 const jump=historyChapterJump;
 return `<div class="history-page yield-history-page pivot-history-page" data-history-topic="beta4-shares">
  <header class="yield-masthead">
   <div><p class="yield-kicker">Historical charts</p><h1>History <em>pivot</em></h1>
   <p>Filter listings, compare dated prices and valuations, and chart the history of up to six shares.</p>
   ${jump('history-analysis','Explore the pivot ↓')}</div>
   <figure><img src="assets/desk/sheets.png" width="1280" height="640" alt="" fetchpriority="high"></figure>
  </header>
  ${tabs}
  <nav class="yield-jump" aria-label="History pivot sections">${jump('history-analysis','Pivot workspace')}${jump('history-pivot-sources','Sources & methodology')}</nav>
  <section class="yield-chapter yield-chart-chapter">
   <header class="yield-chapter-head"><div><p class="yield-kicker">Dated share observations</p><h2>Compare listing histories</h2></div><p>Choose a metric and browse dates in the time matrix. Select listings to chart them in Trends.</p></header>
   <section id="history-analysis" tabindex="-1" aria-label="History pivot filters and comparisons"><div id="beta4-shares"></div></section>
  </section>
 </div>`;
}
function historyView(){
 const topics=[['yield','Yield history'],['shares','Share prices'],['beta2-shares','▤ Event studies'],['beta4-shares','History pivot'],['fx','FX history'],['curves','Historical curves'],['spx','SPX index'],['si','▧ SI Pricing']];
 const tab=X.historyTab, title=topics.find(item=>item[0]===tab)?.[1].replace(/^[▤▧] /,'')||'Historical charts';
 const hasRatesEdition=['yield','fx','curves'].includes(tab);
 const edition=hasRatesEdition&&window.HubFullReportEditions?'<article class="card section">'+window.HubFullReportEditions.panel('weekly-fx')+'</article>':'';
 const tabs=subnav(topics,tab,'historyTab');
 if(tab==='yield')return yieldHistoryView(tabs,edition);
 if(tab==='curves')return curveHistoryView(tabs,edition);
 if(tab==='fx')return fxHistoryView(tabs,edition);
 if(tab==='spx')return spxHistoryView(tabs);
 if(tab==='shares')return sharePriceHistoryView(tabs);
 if(tab==='beta2-shares')return eventStudiesView(tabs);
 if(tab==='beta4-shares')return historyPivotView(tabs);
 const descriptions={si:'Browse historical structured investment pricing and reference terms.'};
 const intro='<header class="history-opener"><div>'+head('Historical charts',title,t(descriptions[tab]||''))+'</div><div class="history-engraving" aria-hidden="true"></div></header>';
 let content;
 if(X.historyTab==='si')content=window.MarketSI?.view()||'<p>SI reference unavailable.</p>';
 else content=loading('history');
 return '<div class="history-page" data-history-topic="'+e(tab)+'">'+intro+tabs+edition+content+'</div>';
}
function historyPeriodControls(includeSource=false){return `<div class="tool-controls history-period-controls" role="group" aria-label="${e(t('Shared period'))}">${includeSource?historySourceControl():''}${label('Period',select('history-period',[['all','All history'],['5','5 years'],['10','10 years'],['20','20 years'],['custom','Custom dates']],X.historyPeriod))}${label('From',input('history-start',X.start,'date'))}${label('To',input('history-end',X.end,'date'))}</div>`;}
function addHistoryComparison(){if(X.historySecond)return;const pool=X.history.series.filter(s=>s.family!=='fx').map(s=>s.id),unused=pool.filter(id=>![X.historyA,X.historyB].includes(id)),preferred=['UST 2Y','UST 30Y',...unused].filter((id,i,a)=>unused.includes(id)&&a.indexOf(id)===i);X.historyA2=preferred[0]||pool.find(id=>id!==X.historyA)||pool[0]||'';X.historyB2=preferred[1]||'';X.historySecond=true;}
function historyChartPeriod(){const pool=X.history.series.filter(s=>X.historyTab==='fx'?s.family==='fx':s.family!=='fx'),dates=pool.flatMap(s=>s.points.filter(p=>p[0]>=X.start&&p[0]<=X.end).map(p=>p[0])).sort();return dates.length?[dates[0],dates.at(-1)]:null;}
function timeView(){const fx=X.historyTab==='fx';return historyPeriodControls(fx)+(!fx?`<div class="tools-row history-comparison-toolbar"><p class="caption">${e(t('One period for both charts. Choose each chart’s yields independently.','两张图共用日期区间；每张图可独立选择收益率。','兩張圖共用日期區間；每張圖可獨立選擇收益率。'))}</p>${!X.historySecond?button(t('Add one more','再加一张','再加一張'),'data-tool="history-add" id="history-add" aria-controls="history-comparison-2"'):''}</div>`:'')+timePanel(false)+(!fx&&X.historySecond?timePanel(true):'')+(fx?'':eventsSource());}
function fxCaption(lines,primary){return X.fxMode==='index'?t('Common first observation = 100.','共同起始观测值 = 100。','共同起始觀測值 = 100。')+' '+t('Summary above shows '+primary.id+' levels.','上方摘要显示 '+primary.id+' 的原始汇率。','上方摘要顯示 '+primary.id+' 的原始匯率。'):lines.map(s=>s.name+' = '+s.name.split('/')[1]+' per '+s.name.split('/')[0]).join('; ');}
function registerHistoryPivot(second,a,b){
 const frequency=historyMode==='weekly'?'weekly':'monthly';
 const series=[a,b].filter(Boolean),key=frequency+'-'+X.historyTab+'-'+(second?'2':'1'),id='history-table-pivot-'+(second?'2':'1');
 const values=series.map(s=>new Map(s.points));
 const dates=[...new Set(values.flatMap(map=>[...map.keys()]))].sort();
 const source=dates.map(date=>({date,year:date.slice(0,4),month:date.slice(5,7),
  ...Object.fromEntries(values.map((map,i)=>['series'+i,map.get(date)??null]))}));
 historyPivots.set(id,{key,label:(X.historyTab==='fx'?'FX':'Yield')+' '+frequency+' source observations',version:historyMode+'|'+series.map(s=>s.id).join('|')+'|'+JSON.stringify(source),sourceRows:source,rows:source.filter(r=>r.date>=X.start&&r.date<=X.end),rowId:r=>r.date,defaultY:'year',defaultX:'__all__',grain:frequency+' observations',fields:[{key:'year',label:'Calendar year',sourceFieldId:'date'},{key:'month',label:'Calendar month',sourceFieldId:'date'},...series.map((s,i)=>({key:'series'+i,label:s.id+' · source level',type:'number'}))],detailFields:[{key:'date',label:frequency==='weekly'?'Observation date':'Observation month'},...series.map((s,i)=>({key:'series'+i,label:s.id+' · source level'}))],note:'Original source levels before rebasing; gaps stay missing. The selected dates lock this scope. Count of observations only; exchange rates and yields are not summed. Source dates and qualifications remain in the original table.'});return '<div id="'+id+'"></div>';
}

// Avoid creating thousands of hidden table cells on every chart redraw.
// The chart and grouping pivot always retain the full set of points.
const historyTables=new Map();
function historyTable(lines,fx,weekly){
 const values=lines.map(line=>new Map(line.points));
 const days=[...new Set(values.flatMap(map=>[...map.keys()]))].sort().reverse();
 const digits=fx?4:2;
 const formatter=new Intl.NumberFormat(loc(),{minimumFractionDigits:digits,maximumFractionDigits:digits});
 const cell=value=>C.finite(value)?formatter.format(value):'—';
 return '<table class="data-table"><thead><tr><th>'+e(t('Date'))+'</th>'+
  lines.map(line=>'<th>'+e(line.name)+'</th>').join('')+'</tr></thead><tbody>'+
  days.map(day=>'<tr><td>'+e(weekly?day:day.slice(0,7))+'</td>'+
   values.map(map=>'<td>'+cell(map.get(day))+'</td>').join('')+'</tr>').join('')+
  '</tbody></table>';
}
function historyDetails(second,expanded,lines,fx){
 const key=second?'2':'1',weekly=historyMode==='weekly';
 historyTables.set(key,()=>historyTable(lines,fx,weekly));
 return '<details class="'+(expanded?'':'card ')+'section" data-history-values="'+key+'">'+
  '<summary>'+e(t('Read the data'))+'</summary><div class="table-scroll" data-no-ticker-links></div></details>';
}
function showHistoryTable(details){
 const build=historyTables.get(details?.dataset?.historyValues);
 if(!build||!details.isConnected)return;
 const holder=details.querySelector('.table-scroll');
 if(holder&&!holder.firstElementChild)holder.innerHTML=build();
}
function timePanel(second=false){const fx=X.historyTab==='fx',suffix=second?'-2':'',pool=X.history.series.filter(s=>fx?s.family==='fx':s.family!=='fx'),{a,b,lines}=timeData(second);if(!a)return loading('history');const points=lines[0].points,rawPoints=a.points.filter(p=>p[0]>=X.start&&p[0]<=X.end),raw=C.seriesStats(rawPoints),expanded=!fx&&X[second?'historyExpanded2':'historyExpanded'],scenario=X[second?'scenario2':'scenario'],horizon=X[second?'horizon2':'horizon'];let sc=null;
 if(scenario!==0&&points.some(p=>C.finite(p[1]))&&X.end>=a.points.at(-1)[0]){const last=points.filter(p=>C.finite(p[1])).at(-1);sc={start:last,end:[addMonths(last[0],horizon),fx?last[1]*(1+scenario/100):last[1]+scenario/100]};}
 const statsData=raw?[[n(raw.last[1],fx?4:2)+(fx?'':'%'),'Latest observation'],[raw.count,'Observations'],[n(raw.min,fx?4:2)+' – '+n(raw.max,fx?4:2),'Range'],[fx?n(C.fxChange(raw.first[1],raw.last[1]))+'%':n(raw.change*100,0)+'bp','Change']]:[];
 const scenarioContent=`<p class="v3-caption">${e(t('Anchored to the last supplied observation, not today. A straight assumed path is not a forecast or forward curve. Shown only when the selected range includes the latest observation.','假设路径从最后一个来源观测值开始，不是从今天开始；直线假设不是预测或远期曲线。只有所选区间包含最新观测值时才显示。','假設路徑從最後一個來源觀測值開始，並非從今天開始；直線假設不是預測或遠期曲線。只有所選區間包含最新觀測值時才顯示。'))}</p><div class="tool-controls">${label(fx?'Scenario FX change (%)':'Scenario yield change (bp)',input('history-scenario'+suffix,scenario,'number',fx?'min="-80" max="200" step="1"':'min="-500" max="500" step="25"'))}${label('Scenario horizon (months)',select('history-horizon'+suffix,[[6,'6'],[12,'12'],[24,'24'],[36,'36']].map(([v,k])=>[String(v),k]),String(horizon)))}</div>`,dataContent=registerHistoryPivot(second,a,b)+historyDetails(second,expanded,lines,fx);
 return `<section id="history-comparison-${second?2:1}" class="history-comparison${fx?'':' history-yield-comparison'}${expanded?' is-expanded':''}" aria-labelledby="history-title${suffix}"><div class="v4-history-grid${expanded?' v4-history-expanded':''}"><div class="chart-panel"><div class="history-chart-heading"><div><div class="eyebrow">${e(t(historyMode==='weekly'?'Weekly observations':'Monthly observations'))} · <span class="history-date">${raw?e(historyDate(raw.first[0])+' – '+historyDate(raw.last[0])):'—'}</span></div><h3 id="history-title${suffix}">${e(a.family==='sgs'?a.id.replace('SGD ','SGS ')+' · SGD':a.id)} · ${e(t(fx?'FX history':'Yield history'))}${second?' · 2':''}</h3></div>${!fx?`<div class="links">${button(t(expanded?'Use split view':'Expand chart',expanded?'恢复分栏':'展开图表',expanded?'恢復分欄':'展開圖表'),`data-tool="history-expand" data-second="${second}" aria-pressed="${expanded}" aria-controls="history-comparison-${second?2:1}"`,'button ghost')}${second?button(t('Remove chart','移除图表','移除圖表'),'data-tool="history-remove"','button ghost'):''}</div>`:''}</div>${!fx?'<div class="history-yield-data">':''}<div class="tool-controls history-series-controls">${label('Series',select('history-series'+suffix,pool.map(s=>[s.id,s.family==='sgs'?s.id.replace('SGD ','SGS ')+' · SGD':s.id]),a.id))}${label('Compare series',select('history-compare'+suffix,[['','None'],...pool.map(s=>[s.id,s.family==='sgs'?s.id.replace('SGD ','SGS ')+' · SGD':s.id])],fx?X.fxB:second?X.historyB2:X.historyB))}${fx?label('Display',select('fx-mode',[['level','Level'],['index','Rebased to 100']],X.fxMode)):''}</div>${fx&&lines.length>1&&X.fxMode==='level'?notice(e(t('The pairs may use different base currencies. Their absolute levels are not directly comparable; rebasing compares percentage moves.','不同货币对的基础货币可能不同，绝对汇率不可直接比较；可改用起点 100 比较百分比变化。','不同貨幣對的基礎貨幣可能不同，絕對匯率不可直接比較；可改用起點 100 比較百分比變化。'))):''}${stats(statsData)}<p class="caption">${e(fx?fxCaption(lines,a):t('Annual yield in percentage points.','年化收益率，单位为百分点。','年化收益率，單位為百分點。'))}</p>${!fx?'</div><div class="history-yield-plot">':''}<label class="field inline"><input id="history-events${suffix}" type="checkbox" ${X.events?'checked':''}>${e(t('Show event markers'))}</label>${lineChart(lines,{title:a.id+' '+t('Historical yields & FX'),unit:fx?(X.fxMode==='index'?'100':'FX'):'%',scenario:sc,fullWidth:fx||expanded,period:historyChartPeriod(),historyLayout:!fx})}<p class="chart-description">${e(t('Gaps are not filled. Event markers provide context, not proof of causation.','缺失值不填补；事件标记提供背景，不代表因果证明。','缺失值不填補；事件標記提供背景，不代表因果證明。'))}</p>${!fx?'</div>':''}${expanded?`<details class="section"><summary>${e(t('Hypothetical path'))}</summary>${scenarioContent}</details>${dataContent}`:''}</div>${expanded?'':`<div class="v4-history-side"${fx?' id="fx-data" tabindex="-1" role="region" aria-label="FX data and scenario"':''}><div class="card"><h3>${e(t('Hypothetical path'))}</h3>${scenarioContent}</div>${dataContent}</div>`}</div>${fx?`<details class="card fx-series-sources"><summary>${e(t('Series sources'))}</summary>${historySource(a,b||null)}</details>`:historySource(a,b||null)}${a.derived?notice(e(t('Derived cross','推导交叉汇率','推導交叉匯率')+': '+a.id+' · '+(a.formula||'USD/SGD divided by USD/CHF')+'. '+t('Not a direct Fed quote.','并非美联储直接报价。','並非聯準會直接報價。'))):''}</section>`;
}

function historySource(s,comparison){
 const sources=[s,...(X.historyTab==='curves'?X.history.series.filter(v=>(X.curveFamily==='both'?['ust','sgs']:[X.curveFamily]).includes(v.family)):[comparison===undefined?timeData().b:comparison])].filter((v,i,a)=>v&&a.findIndex(w=>w?.id===v.id)===i);
 if(historyMode==='weekly')return '<div class="source-line">'+sources.map(v=>'<p><strong>'+e(v.id)+'</strong> · '+e(v.unit)+' · Last observation <time class="history-date">'+
  e(v.latest_observation)+'</time>. '+(v.source_url?link(v.source_url,'FRED series'):(v.source_urls||[]).map(u=>link(u,'Component source')).join(' '))+
  (v.formula?' · '+e(v.formula):'')+(v.note?' '+e(v.note):'')+'</p>').join('')+'</div>';
 const provider=historyMode==='published'||historyMode==='combined';
 const rows=sources.map(v=>{if(!provider||v.family==='sgs')return '<p><strong>'+e(v.family==='sgs'?v.id.replace('SGD ','SGS ')+' · SGD':v.id)+'</strong> / '+e(v.source_file||X.history.source_file)+' / '+e(v.source_sheet||'')+' / Supplied snapshot; monthly aggregation unverified. Latest observation month: <time class="history-date">'+e(v.points.at(-1)?.[0].slice(0,7))+'</time>. '+(v.family==='sgs'?link('https://eservices.mas.gov.sg/statistics/fdanet/BenchmarkPricesAndYields.aspx','MAS benchmark source reference')+' '+link('https://www.mas.gov.sg/terms-of-use','MAS dataset licence')+' Original retrieval date not recorded. This link identifies the provider; this workbook has not been revalidated against a current MAS download.':'')+'</p>';return '<p><strong>'+e(v.id)+'</strong> / '+e(v.source)+' / '+e(v.provider_series||v.formula)+' / '+e(v.unit)+' / '+e(v.aggregation)+'. Latest observation month: <time class="history-date">'+e(v.latest_observation?.slice(0,7))+'</time>. Missing periods: '+e((v.missing_periods||[]).length)+'. '+(v.source_url?link(v.source_url,'Provider series'):(v.source_urls||[]).map(u=>link(u,'Component source')).join(' '))+'</p>';});
 return '<div class="source-line">'+rows.join('')+'<p>Dates identify observation months, not current daily quotes. Missing data remain gaps; no zero or forward fill.'+(provider?' Revisions this Fed refresh: '+e(historySets.published?.revision_count_this_refresh||0)+'. '+link('data/'+historySets.published.archive_path,'Download monthly observations')+' '+link('data/fred-daily-status.json','Daily source checks and revisions'):'')+'</p></div>';
}

function eventsSource(){const rc=recessionContext();return '<details class="section"><summary>Event and recession sources</summary><ol>'+events.map(ev=>'<li>'+e(ev.date)+' / '+link(ev.url,ev.label)+'</li>').join('')+'</ol><p>Events provide context, not proof of causation. They identify announcement dates, not exact monthly market turning points.</p>'+(rc?'<p>'+e(rc.source)+'. '+e(rc.convention)+' Latest indicator month: '+e(rc.latest_observation.slice(0,7))+'. '+link(rc.source_url,'USREC source and method')+' '+link(rc.chronology_url,'NBER chronology')+'. Copyright: Federal Reserve Bank of St. Louis, citation required.</p><ul>'+rc.periods.map(p=>'<li>'+e(p.start.slice(0,7))+' through '+e(addMonths(p.end_exclusive,-1).slice(0,7))+'</li>').join('')+'</ul>':'<p>Recession indicator data are unavailable; no recession shading is inferred.</p>')+'</details>';}
function curveView(){
 const {families,dates}=curveSelection();
 const marketOptions=[['ust','U.S. Treasury']];
 if(X.history.series.some(s=>s.family==='sgs'))marketOptions.push(['sgs','Singapore SGS'],['both','USD UST + SGD SGS']);
 const dateOptions=dates.map(day=>[day,historyDate(day)]);
 const controls=`<div class="tool-controls curve-history-controls">${historySourceControl()}${label('Curve family',select('curve-family',marketOptions,X.curveFamily))}${label('Date A',select('curve-a',dateOptions,X.curveA))}${label('Date B',select('curve-b',dateOptions,X.curveB))}</div>`;
 if(!dates.length)return controls+notice(e(t('No dated curve observations are available for this family. Choose another history source.')));
 const curves=families.flatMap(f=>[X.curveA,X.curveB].map((day,index)=>({
  name:(index===0?'A':'B')+' · '+(f==='ust'?'USD UST':'SGD SGS')+' · '+historyDate(day),
  curve:C.curve(X.history,f,day)
 })));
 const lines=curves.map(c=>({name:c.name,points:c.curve.map(p=>[p.years,p.value])}));
 const tenorLabels=[...new Set(curves.flatMap(c=>c.curve.map(p=>p.label)))].sort((a,b)=>C.tenor(a)-C.tenor(b));
 const delta=C.curveDelta(curves[0].curve,curves[1].curve);
 const missing=curves.reduce((count,c)=>count+c.curve.filter(p=>p.value===null).length,0);
 const deltaTitle=t('A − B (bp)')+(X.curveFamily==='both'?' · USD':'');
 const keyMoves=delta.filter(p=>['2Y','5Y','10Y','30Y'].includes(p.label));
 return `${controls}
  <div class="chart-panel curve-history-chart">
   <h3>${e(t('Two dates. The full maturity structure.','两个日期，完整期限结构。','兩個日期，完整期限結構。'))}</h3>
   <p class="caption">${e(t('X: years to maturity · Y: annual yield (%)','横轴：期限（年）· 纵轴：年化收益率（%）','橫軸：期限（年）· 縱軸：年化收益率（%）'))}</p>
   ${lineChart(lines,{title:t('Compare historical curves'),unit:'%',curve:true,fullWidth:true})}
   <p class="chart-description">${e(t('Observed benchmark tenors are connected for readability. This is not a bootstrapped zero curve or an executable security-yield curve.','为便于阅读，图中连接已观测的基准期限；这不是引导计算的零息曲线或可成交证券收益率曲线。','為便於閱讀，圖中連接已觀測的基準期限；這不是引導計算的零息曲線或可成交證券收益率曲線。'))}</p>
   ${X.curveFamily==='both'?notice(e(t('USD and SGD curves carry different currency and policy exposures. Their yield difference is not an FX-hedged return.','美元与新元曲线具有不同的货币及政策风险，收益率差并非汇率对冲后的回报。','美元與新元曲線具有不同的貨幣及政策風險，收益率差並非匯率對沖後的回報。'))):''}
   ${missing?notice(missing+' '+e(t('Periods missing'))+' · '+e(t('Not interpolated'))):''}
  </div>
  <section id="curve-tenors" class="card curve-tenors" tabindex="-1" aria-labelledby="curve-tenor-title">
   <h3 id="curve-tenor-title">${e(t('Tenor data'))}</h3>
   ${keyMoves.length?`<div class="comparison-delta">${keyMoves.map(p=>`<div>${e(p.label)} · ${e(deltaTitle)}<b>${p.bp===null?'—':(p.bp>0?'+':'')+n(p.bp,0)+' bp'}</b></div>`).join('')}</div>`:''}
   <p class="curve-table-hint caption" id="curve-table-hint">Swipe or scroll the table to see all columns.</p>
   <div class="table-scroll" tabindex="0" role="region" aria-labelledby="curve-tenor-title" aria-describedby="curve-table-hint"><table class="data-table">
    <thead><tr><th scope="col">${e(t('Tenor'))}</th>${curves.map(c=>`<th scope="col">${e(c.name)}</th>`).join('')}<th scope="col">${e(deltaTitle)}</th></tr></thead>
    <tbody>${tenorLabels.map(tenor=>`<tr><th scope="row">${e(tenor)}</th>${curves.map(c=>{const value=c.curve.find(p=>p.label===tenor)?.value;return `<td>${C.finite(value)?n(value)+'%':'—'}</td>`;}).join('')}<td>${n(delta.find(p=>p.label===tenor)?.bp,0)}</td></tr>`).join('')}</tbody>
   </table></div>
   <details class="curve-series-sources"><summary>${e(t('Series sources'))}</summary>${historySource(X.history.series.find(s=>s.family===families[0]))}</details>
  </section>`;
}

function ustHeatRange(){const values=(X.ust?.rows||[]).map(r=>r.reportedYieldPct).filter(v=>C.finite(v)&&v>=0);return values.length?{min:Math.min(...values),max:Math.max(...values)}:null;}
function ustHeat(value,range=ustHeatRange()){
 if(!C.finite(value))return{level:'missing',label:t('Yield unavailable')};
 if(value<0)return{level:'negative',label:t('Negative source yield · verify')};
 if(!range)return{level:'missing',label:t('Heat scale unavailable')};
 const level=range.max===range.min?2:Math.max(0,Math.min(4,Math.floor((value-range.min)/(range.max-range.min)*5)));
 return{level:String(level),label:range.max===range.min?t('All nonnegative source yields equal'):`${t('Yield band')} ${level+1}/5 · ${t('lower to higher, not better or worse')}`};
}
function ustYield(r){const heat=ustHeat(r.reportedYieldPct);return`<span class="ust-yield ust-heat-${heat.level}" title="${e(heat.label)}"><strong>${n(r.reportedYieldPct,3)}${C.finite(r.reportedYieldPct)?'%':''}</strong><span class="sr-only"> · ${e(heat.label)}</span>${heat.level==='negative'?`<small>${e(t('Verify negative yield'))}</small>`:''}</span>`;}
function ustHeatLegend(){const range=ustHeatRange();if(!range)return`<p class="v3-caption">${e(t('Heat scale unavailable: no nonnegative numeric source yields.'))}</p>`;return`<details class="ust-heat-key"><summary>${e(t('Yield heat scale'))} · ${n(range.min,3)}% → ${n(range.max,3)}%</summary><div class="ust-heat-bands" aria-label="${e(t('Five equal-width yield bands'))}">${Array.from({length:5},(_,i)=>{const lo=range.min+(range.max-range.min)*i/5,hi=range.min+(range.max-range.min)*(i+1)/5;return`<span class="ust-yield ust-heat-${i}">${i+1}/5 · ${n(lo,4)}% ${i===4?'to':'to <'} ${n(hi,4)}%</span>`;}).join('')}</div><p class="v3-caption">${e(t('Lower to higher supplied yield, not an investment rating. The scale uses all nonnegative yields in the loaded source and stays fixed when you filter or change pages. Negative yields are separately flagged in amber; missing values are grey. Colors do not verify prices, identity or yield convention.'))}</p></details>`;}
function ustGroupValue(r){return X.ustGroup==='coupon'?r.couponPct:X.ustGroup==='year'?Number(r.maturity.slice(0,4)):0;}
function ustRows(){return C.ustFilter(X.ust.rows,{q:X.ustQ,min:X.ustMin,max:X.ustMax,coupon:X.ustCoupon,yield:X.ustYield,nonnegative:X.ustPositive},X.asof).sort((a,b)=>{
 const group=ustGroupValue(a)-ustGroupValue(b);if(group)return group;
 let primary=X.ustSort==='yield'?b.reportedYieldPct-a.reportedYieldPct:X.ustSort==='yield-asc'?a.reportedYieldPct-b.reportedYieldPct:X.ustSort==='coupon'?b.couponPct-a.couponPct:X.ustSort==='coupon-asc'?a.couponPct-b.couponPct:X.ustSort==='maturity-desc'?b.maturity.localeCompare(a.maturity):a.maturity.localeCompare(b.maturity);
 return primary||a.maturity.localeCompare(b.maturity)||a.couponPct-b.couponPct||String(a.id).localeCompare(String(b.id));
 });}
function ustPage(rows){const pages=Math.max(1,Math.ceil(rows.length/36));X.ustPage=Math.max(1,Math.min(pages,Number.isInteger(X.ustPage)?X.ustPage:1));const start=(X.ustPage-1)*36;return{rows:rows.slice(start,start+36),pages,start:rows.length?start+1:0,end:Math.min(start+36,rows.length)};}
function ustGroupTitle(r){return X.ustGroup==='coupon'?`${t('Coupon')} ${n(r.couponPct,3)}%`:X.ustGroup==='year'?`${t('Maturity year')} ${e(r.maturity.slice(0,4))}`:'';}
function ustTable(rows){let last=null;return`<p class="v3-caption" id="ust-table-hint">${e(t('Swipe horizontally to see all columns. Select a maturity for exact source details.'))}</p><div class="ust-table-scroll" role="region" aria-label="${e(t('Full UST table'))}" aria-describedby="ust-table-hint" tabindex="0"><table class="ust-data-table"><caption>${e(t('Supplied UST observations · quote time and identity unverified'))}</caption><thead><tr><th scope="col">${e(t('Maturity / source row'))}</th><th scope="col">${e(t('Coupon'))} %</th><th scope="col">${e(t('Reported yield'))} %</th><th scope="col">${e(t('Years remaining'))}</th><th scope="col">${e(t(X.ustConvention?'Interpreted bid / ask':'Raw bid / ask'))}</th><th scope="col">${e(t('Compare'))}</th></tr></thead><tbody>${rows.map(r=>{const group=ustGroupTitle(r),header=group&&group!==last?(last===null?'':'</tbody><tbody>')+`<tr class="ust-group-row"><th colspan="6" scope="rowgroup">${e(group)}</th></tr>`:'';last=group;const chosen=X.ustCompare.includes(r.id),a=quote(r,'bid'),b=quote(r,'ask'),bad=a&&b&&(!a.ok||!b.ok||a.value>b.value);return header+`<tr data-ust-row="${e(r.id)}"><th scope="row"><button class="details-link" data-tool="ust-detail" data-id="${e(r.id)}">${e(d(r.maturity))}</button><small>${e(t('Source row'))} ${e(r.sourceRow)} · ${e(t('unverified identity'))}</small></th><td>${n(r.couponPct,3)}</td><td>${ustYield(r)}</td><td>${n(C.yearsTo(r.maturity,X.asof),2)}</td><td><span class="cell-number">${quoteText(r)}</span>${bad?`<small class="invalid">${e(t('Quote interpretation needs review.'))}</small>`:''}</td><td>${button(chosen?'Remove':'Add',`data-tool="compare" data-id="${e(r.id)}" aria-pressed="${chosen}" aria-label="${e((chosen?t('Remove from compare'):t('Add to compare'))+' · '+r.maturity+' · '+n(r.couponPct,3)+'%') }"`,'button ghost')}</td></tr>`;}).join('')||`<tr><td colspan="6">${e(t('No matches'))}</td></tr>`}</tbody></table></div>`;}
function ustCards(rows){let last=null;return`<div class="ust-card-grid">${rows.map(r=>{const group=ustGroupTitle(r),header=group&&group!==last?`<h3 class="ust-group-heading">${e(group)}</h3>`:'';last=group;return header+ustCard(r);}).join('')||`<div class="empty">${e(t('No matches'))}</div>`}</div>`;}
function ustListing(rows){const page=ustPage(rows);return`<section class="ust-listing" aria-label="${e(t('Full UST observations'))}"><div class="ust-list-heading"><h3>${e(t('Full UST list'))}</h3><div class="ust-view-toggle" role="group" aria-label="${e(t('UST display style'))}">${['cards','table'].map(v=>button(v==='cards'?'Cards':'Table',`data-tool="ust-mode" data-mode="${v}" aria-pressed="${X.ustMode===v}" aria-controls="ust-list-body"`,'button ghost')).join('')}</div></div><div class="ust-list-filters">${label('Group by',select('ust-group',[['none','No grouping'],['coupon','Coupon'],['year','Maturity year']],X.ustGroup))}<span class="v3-caption">${e(t('Sorting applies within each group.'))}</span></div><div id="ust-grouping-pivot"></div>${ustHeatLegend()}<p class="v3-caption">${e(t('AR / MOA: not verified for these source rows. No collateral values are inferred from candidate identities.'))}</p><div class="tools-row"><span id="ust-page-status" class="count-line" role="status" tabindex="-1">${rows.length} ${e(t('matching candidates'))} · ${e(t('showing'))} ${page.start}–${page.end}</span>${button('Clear filters','data-tool="ust-clear"','button ghost')}</div><div id="ust-list-body">${X.ustMode==='table'?ustTable(page.rows):ustCards(page.rows)}</div><nav class="ust-pager" aria-label="${e(t('UST result pages'))}">${button('Previous',`data-tool="ust-page" data-page="${X.ustPage-1}" ${X.ustPage===1?'disabled':''}`,'button ghost')}<span>${e(t('Page'))} ${X.ustPage} / ${page.pages}</span>${button('Next',`data-tool="ust-page" data-page="${X.ustPage+1}" ${X.ustPage>=page.pages?'disabled':''}`,'button ghost')}</nav></section>`;}
function quote(r,side){if(!X.ustConvention)return null;return E.parseQuote(r[side==='bid'?'rawBid':'rawAsk'],X.ustConvention);}
function quoteText(r){const a=quote(r,'bid'),b=quote(r,'ask');if(!a||!b)return e(r.rawBid??'—')+' / '+e(r.rawAsk??'—');return(a.ok?n(a.value,5):'⚠')+' / '+(b.ok?n(b.value,5):'⚠');}
function scatter(rows){const scale=Number(document.documentElement.style.getPropertyValue('--chart-text-scale'))||1,mobile=matchMedia('(max-width:760px)').matches,W=(!mobile&&window.MarketLayout?.ustChartWidth({deck:false}))||window.MarketLayout?.chartWidth({fullWidth:true})||(mobile?400:900),H=document.documentElement.dataset.displayCharts==='large'?390:280,L=Math.ceil(64*scale),R=18,T=Math.ceil(28*scale),B=Math.ceil(40*scale),points=rows.map(r=>({r,x:C.yearsTo(r.maturity,X.asof),y:r.reportedYieldPct})).filter(p=>C.finite(p.y));if(!points.length)return'<div class="empty">'+e(t('No matches'))+'</div>';let xmax=Math.max(...points.map(p=>p.x)),ymin=Math.min(...points.map(p=>p.y)),ymax=Math.max(...points.map(p=>p.y));if(ymin===ymax)ymax+=.1;const yAxis=window.USTCurves?.niceScale(ymin,ymax,5);if(yAxis){ymin=yAxis.min;ymax=yAxis.max;}else{const span=ymax-ymin;ymin-=span*.15;ymax+=span*.15;}const xAxis=window.USTCurves?.niceScale(0,Math.max(1,xmax),W<500?3:5,0);xmax=xAxis?.max||Math.max(1,xmax);const xx=x=>L+x/xmax*(W-L-R),yy=y=>H-B-(y-ymin)/(ymax-ymin)*(H-T-B);let svg=`<svg class="v3-chart" role="img" viewBox="0 0 ${W} ${H}" aria-label="${e(t('Reported-yield scatter'))}"><title>${e(t('Reported-yield scatter'))} · ${rows.length} observations</title><desc>${e(t('Use the security cards below for source terms and comparison.','请通过下方证券卡查看来源条款及比较。','請透過下方證券卡檢視來源條款及比較。'))}</desc>`;for(const y of yAxis?.ticks||Array.from({length:5},(_,i)=>ymin+(ymax-ymin)*i/4)){svg+=`<line class="axis-line" x1="${L}" x2="${W-R}" y1="${yy(y)}" y2="${yy(y)}"/><text x="${L-6}" y="${yy(y)+4}" text-anchor="end">${yAxis?window.USTCurves.tickLabel(y,yAxis.step):n(y)}%</text>`;}const xTicks=xAxis?.ticks||[0,xmax];for(let i=0;i<xTicks.length;i++){const v=xTicks[i];svg+=`<text x="${xx(v)}" y="${H-14}" text-anchor="${i===0?'start':i===xTicks.length-1?'end':'middle'}">${window.USTCurves?window.USTCurves.termLabel(v):n(v,1)+'Y'}</text>`;}svg+=points.map(p=>`<circle cx="${xx(p.x)}" cy="${yy(p.y)}" r="${X.ustCompare.includes(p.r.id)?5:3}" fill="${X.ustCompare.includes(p.r.id)?'#a14b80':p.y<0?'#c37536':'#177e93'}" opacity=".7"><title>${e(p.r.maturity)} · coupon ${p.r.couponPct}% · reported ${p.r.reportedYieldPct}%</title></circle>`).join('');return svg+'</svg>';}
function ustCard(r){const chosen=X.ustCompare.includes(r.id),a=quote(r,'bid'),b=quote(r,'ask'),bad=a&&b&&(!a.ok||!b.ok||(a.value>b.value));return`<article class="ust-card"><div class="eyebrow">${e(d(r.maturity))}</div><div class="coupon">${n(r.couponPct,3)}%</div><h3>${e(t('U.S. Treasury'))}</h3><div class="metric-grid"><div><span>${e(t('Reported yield'))}</span>${ustYield(r)}</div><div><span>${e(t('Years remaining'))}</span><strong>${n(C.yearsTo(r.maturity,X.asof),2)}</strong></div></div><div class="v3-caption">${e(t(X.ustConvention?'Interpreted bid / ask':'Raw bid / ask'))}</div><div class="cell-number">${quoteText(r)}</div>${bad?`<div class="invalid v3-caption">${e(t('Quote interpretation needs review.','报价换算需核对。','報價換算需核對。'))}</div>`:''}<p class="v3-subtle">${e(t('Identity requires review'))} · row ${r.sourceRow}</p>${button(chosen?'Remove from compare':'Add to compare',`data-tool="compare" data-id="${e(r.id)}" aria-pressed="${chosen}"`)}<button class="details-link" data-tool="ust-detail" data-id="${e(r.id)}">${e(t('View source details'))} ↗</button></article>`;}
function ustComparison(){if(!X.ustCompare.length)return'';const selected=X.ustCompare.map(id=>X.ust.rows.find(r=>r.id===id)).filter(Boolean);return`<section class="section"><div class="section-title"><h2>${e(t('Compare selected USTs'))}</h2>${button('Clear selection','data-tool="compare-clear"','button ghost')}</div><div class="ust-comparison">${selected.map(r=>`<article><h3>${e(r.maturity)}</h3><div class="metric-grid"><div><span>${e(t('Coupon'))}</span><strong>${n(r.couponPct,3)}%</strong></div><div><span>${e(t('Reported yield'))}</span>${ustYield(r)}</div><div><span>${e(t('Raw bid / ask'))}</span><strong style="font-size:calc(14px * var(--text-scale,1))">${e(r.rawBid)} / ${e(r.rawAsk)}</strong></div><div><span>${e(t('Years remaining'))}</span><strong>${n(C.yearsTo(r.maturity,X.asof))}</strong></div></div>${button('Remove',`data-tool="compare" data-id="${e(r.id)}"`,'button ghost')}</article>`).join('')}</div><p class="v3-caption">${e(t('Each column is a separate candidate, not an allocation or combined portfolio. Reported yield alone does not determine the best fit.','每列代表单独候选债券，不是资产配置或合并投资组合。来源收益率不能单独决定哪只最合适。','每欄代表單獨候選債券，並非資產配置或合併投資組合。來源收益率不能單獨決定哪一檔最合適。'))}</p></section>`;}
function ustChartDeck(){return '<div class="ust-chart-deck">'+bondWatchPanel('ust')+'<div id="ust-curves"></div></div>'; }
function ustView(){const intro=head('UST bond selection','Daily pricing & observed curve',t('Compare individual Treasury observations by maturity, coupon, source price and reported yield.','按到期日、票息、来源价格及来源收益率比较美国国债。','按到期日、票息、來源價格及來源收益率比較美國國債。'));if(!X.ust)return intro+ustChartDeck()+loading('ust');const rows=ustRows();return intro+ustChartDeck()+notice(e(t('All supplied observations require review. Market quote time, security identity and price convention are unconfirmed. The workbook date is not a quote timestamp.','所有来源观测值均待核对，市场报价时间、证券身份及价格格式尚未确认。工作簿日期不等于报价时间。','所有來源觀測值均待核對，市場報價時間、證券身分及價格格式尚未確認。活頁簿日期不等於報價時間。')))+`<div id="ust-stats">${stats([[X.ust.rows.length,'Source rows'],[rows.length,'Matching candidates'],[X.ust.quote_date?d(X.ust.quote_date):'—','Quote date'],[X.ustCompare.length+'/4','Selected']])}</div>`+`<div class="tools-row">${button('Upload a refreshed snapshot','data-tool="ust-upload"')}${button('Compare historical curves','data-tool="ust-history"','button ghost')}</div><div class="tool-controls">${label('Research reference date',input('ust-asof',X.asof,'date'))}${label('Price convention',select('ust-convention',[['','Unconfirmed / raw only'],['treasury32','Treasury points & 32nds'],['decimal','Decimal per 100']],X.ustConvention))}${label('Sort by',select('ust-sort',[['maturity','Maturity · earliest first'],['maturity-desc','Maturity · latest first'],['yield','Reported yield · highest first'],['yield-asc','Reported yield · lowest first'],['coupon','Coupon · highest first'],['coupon-asc','Coupon · lowest first']],X.ustSort))}</div><div class="tool-intro">${e(t('Changing a price convention previews an interpretation only. It does not verify the quote or recalculate the supplied yield.','选择价格格式仅用于预览换算，不代表报价已核实，也不会重新计算来源收益率。','選擇價格格式僅用於預覽換算，不代表報價已核實，也不會重新計算來源收益率。'))}</div><label class="sr-only" for="ust-search">${e(t('Search maturity, coupon or source identifier'))}</label><input class="search" id="ust-search" value="${e(X.ustQ)}" placeholder="${e(t('Search maturity, coupon or source identifier'))}"><details class="advanced-filters"><summary>${e(t('More filters'))}</summary><div class="tool-controls">${label('Minimum years',input('ust-min',X.ustMin,'number','min="0" max="100" step="0.5"'))}${label('Maximum years',input('ust-max',X.ustMax,'number','min="0" max="100" step="0.5"'))}${label('Minimum coupon (%)',input('ust-coupon',X.ustCoupon,'number','min="0" max="100" step="0.125"'))}${label('Minimum reported yield (%)',input('ust-yield',X.ustYield,'number','min="-25" max="100" step="0.1"'))}</div><label class="field inline"><input id="ust-positive" type="checkbox" ${X.ustPositive?'checked':''}>${e(t('Exclude negative reported yields'))}</label></details><div id="ust-results">${ustResults(rows)}</div><section class="card section"><h3>${e(t('How to use this desk','如何使用此研究台','如何使用此研究台'))}</h3><div class="glossary"><div><b>${e(t('Coupon'))}</b><p>${e(t('Annual stated coupon divided by face value. It is different from yield and cash return on purchase cost.','年度约定票息除以面值；它不同于收益率或按购买成本计算的现金回报。','年度約定票息除以面值；它不同於收益率或按購買成本計算的現金回報。'))}</p></div><div><b>${e(t('Reported yield'))}</b><p>${e(t('As supplied in the WSJ file. Yield convention and quotation time still require confirmation.','按 WSJ 文件原样显示，收益率口径及报价时间仍需确认。','按 WSJ 檔案原樣顯示，收益率口徑及報價時間仍需確認。'))}</p></div><div><b>${e(t('Price / maturity map'))}</b><p>${e(t('A security-yield scatter describes individual bonds. It is distinct from a constant-maturity benchmark curve.','证券收益率散点图描述各只债券，与固定期限基准收益率曲线不同。','證券收益率散點圖描述各檔債券，與固定期限基準收益率曲線不同。'))}</p></div><div><b>${e(t('Source AR'))}</b><p>${e(t('No source AR has been attached to these unverified WSJ identities. The master remains a separate source.','不会将来源 AR 附加到未经核实的 WSJ 证券身份，证券主档保持独立来源。','不會將來源 AR 附加到未經核實的 WSJ 證券身分，證券主檔保持獨立來源。'))}</p></div></div></section><p class="source-line">${e(X.ust.source_file)} · WSJ!A:F · ${e(t('Unknown quote time'))}. ${e(t('No modeled STRIPS or spreadsheet-derived yields are treated as observed quotes.','不将模型 STRIPS 或工作表推导收益率视为观测报价。','不將模型 STRIPS 或工作表推導收益率視為觀測報價。'))}</p>`;}
function ustResults(rows){return`${ustComparison()}<div class="chart-panel"><h3>${e(t('Reported-yield scatter'))}</h3><p class="caption">${e(t('X: years remaining at research date · Y: supplied reported yield (%)','横轴：研究参考日剩余年期 · 纵轴：来源收益率（%）','橫軸：研究參考日剩餘年期 · 縱軸：來源收益率（%）'))}</p>${scatter(rows)}<p class="chart-description">${e(t('Observed points are not fitted into a par, zero or forward curve. Orange flags a negative source yield.','观测点没有拟合为平价、零息或远期曲线；橙色表示来源负收益率。','觀測點並未擬合為平價、零息或遠期曲線；橙色表示來源負收益率。'))}</p></div>${ustListing(rows)}`;}
function ustDetail(id){const r=X.ust.rows.find(r=>r.id===id);if(!r)return;showDialog('UST · '+r.maturity,notice(e(t('Identity requires review'))+' · '+e(t('Unknown quote time')))+`<dl class="raw-grid">${[['Maturity',r.maturity],['Coupon',r.couponPct+'%'],['Raw bid / ask',(r.rawBid??'—')+' / '+(r.rawAsk??'—')],['Reported yield',r.reportedYieldPct+'%'],['Source row',r.sourceRow],['Pasted source ISIN · unverified',r.ignoredRawIsin||'—']].map(([k,v])=>`<div><dt>${e(t(k))}</dt><dd>${e(v)}</dd></div>`).join('')}</dl><h3>${e(t('Exact source numeric text','精确来源数值文本','精確來源數值文字'))}</h3><pre style="white-space:pre-wrap;font-size:calc(12px * var(--text-scale,1))">${e(JSON.stringify(r.sourceNumericText||{},null,2))}</pre><p>${e(t('Pasted ISINs have not been adopted as verified identities. Mismatched source identifiers must be reconciled before prices or policy fields are joined.','粘贴的 ISIN 未被采纳为已核实身份，须先核对不匹配编号，再连接价格及政策字段。','貼上的 ISIN 並未採納為已核實身分，須先核對不符編號，再連接價格及政策欄位。'))}</p>${button(X.ustCompare.includes(id)?'Remove from compare':'Add to compare',`data-tool="compare" data-id="${e(id)}"`)}`);}
function scheduleList(){
 const rows=[
  ['MAS SGS',t('Daily at 19:00','每日 19:00','每日 19:00'),t('The yield curve adds each new closing date for nine tenors. The monthly workbook stays separate.','收益率曲线按公布日加入九个期限的收盘收益率。月度工作簿保持独立。','收益率曲線按公布日加入九個期限的收盤收益率。月度活頁簿保持獨立。'),'desk.html#yield-curves','sgs'],
  [t('US Treasury yields','美国国债收益率','美國國債收益率'),t('Daily at 08:00','每日 08:00','每日 08:00'),t('H.15 benchmark yields are separate from WSJ quotes for individual securities.','H.15 基准收益率和 WSJ 单只债券报价分别保存。','H.15 基準收益率和 WSJ 個別債券報價分別保存。'),'fred-feed.html?series=UST%2010Y&frequency=daily','yields'],
  [t('Federal Reserve FX','美联储外汇汇率','聯準會外匯匯率'),t('Daily at 08:00','每日 08:00','每日 08:00'),t('H.10 publishes daily rates in weekly batches. Each SGD cross uses USD/SGD and a second rate from the same date.','H.10 每周公布每日汇率。新元交叉汇率使用同日 USD/SGD 和另一货币汇率计算。','H.10 每週公布每日匯率。新元交叉匯率使用同日 USD/SGD 和另一貨幣匯率計算。'),'fred-feed.html?series=USD%2FSGD&frequency=daily','fx'],
  [t('Swiss government yields','瑞士政府债券收益率','瑞士政府債券收益率'),t('Monthly','每月','每月'),t('After month-end, Market Intel checks for the Swiss release each day until it is available.','月末后每日检查，直到取得瑞士最新月度数据。','月末後每日檢查，直到取得瑞士最新月度資料。'),'carry-trade.html#swiss-data','swiss'],
  ['WSJ',t('Separate quotes','独立报价','獨立報價'),t('Watchlist prices and asked yields refer to individual bonds. Local uploads stay in this browser.','观察名单的价格和卖出收益率针对单只债券。本地上传仅保存在此浏览器。','觀察名單的價格和賣出收益率針對個別債券。本機上傳僅保存在此瀏覽器。'),'desk.html#yield-curves']
 ];
 return rows.map(([name,cadence,description,url,kind],i)=>`<div class="feed-step"><span>${i+1}</span><div>
  <h4><a href="${e(url)}">${e(name)}</a></h4><p>${e(description)}</p>
  <span class="feed-state">${e(cadence)}</span>
  ${kind?`<p data-schedule="${kind}">${e(t('Checking saved dates…','正在读取日期…','正在讀取日期…'))}</p>`:''}
 </div></div>`).join('');
}
function scheduleNote(kind,receipt){
 const unavailable=t('Saved dates unavailable','没有可用日期','沒有可用日期');
 if(!receipt)return unavailable;
 const {status,last_attempt:attempt}=receipt;
 const observed=kind==='sgs'?receipt.latest_observation_date:kind==='swiss'?receipt.through:
   receipt.series_latest?.[kind==='yields'?'UST 10Y':'USD/SGD'];
 const notes=[];
 if(status==='failed'||status==='error')notes.push(t('Check failed','检查失败','檢查失敗'));
 if(status==='awaiting_release')notes.push(t('Awaiting release','等待公布','等待公布'));
 const label=kind==='yields'?'UST 10Y':kind==='fx'?'USD/SGD':t('Through','截至','截至');
 const month=kind==='swiss'&&/^\d{4}-\d{2}$/.test(observed);
 if(month||C.validDate(observed))notes.push(label+' '+(month?observed:d(observed)));
 if(Number.isFinite(Date.parse(attempt))){
  const checked=new Date(attempt).toLocaleString(loc(),{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Singapore'});
  notes.push(t('Checked','检查时间','檢查時間')+' '+checked);
 }
 if(receipt.retrieval_route)notes.push(receipt.retrieval_route);
 return notes.join(' · ')||unavailable;
}
const scheduleCache=new Map();
function showScheduleDates(){
 const files={sgs:'sgs-daily-status',swiss:'swiss-government-yields-status',fx:'fred-daily-status',yields:'fred-daily-status'};
 document.querySelectorAll('.market-schedule [data-schedule]').forEach(async item=>{
  const kind=item.dataset.schedule,key=files[kind];
  if(!key)return;
  let cached=scheduleCache.get(key);
  if(!cached||Date.now()-cached.time>300000){
   const promise=(globalThis.MarketData?.request||fetch)('data/'+key+'.json',{cache:'no-store',signal:AbortSignal.timeout(15000)})
    .then(response=>response.ok?response.json():null).catch(()=>null);
   cached={time:Date.now(),promise};
   scheduleCache.set(key,cached);
  }
  const data=await cached.promise;
  if(!data&&scheduleCache.get(key)===cached)scheduleCache.delete(key);
  if(item.isConnected)item.textContent=scheduleNote(kind,data);
 });
}
function feedsView(){return head('Data & refresh','Upload a refreshed snapshot',t('Review changes before applying. Your uploads are read locally and are not sent to a server.','先检查变更再应用。上传文件只在浏览器本地读取，不发送到服务器。','先檢查變更再套用。上傳檔案僅在瀏覽器本機讀取，不會傳送到伺服器。'))+workspaceNote()+`<div class="grid"><article class="card"><h3>${e(t('Choose data type'))}</h3><label class="field">${e(t('Choose data type'))}${select('feed-type',[['master','Master list'],['history','Historical yields / FX'],['ust','UST daily file']],X.feedType)}</label><div class="file-drop"><b>${e(t('Preview import'))}</b><p class="v3-caption">${e(t('Master: XLSX, Security Library HTML, JSON or CSV. History: supplied-layout XLSX or normalized JSON. UST: WSJ XLSX, CSV or normalized JSON. Maximum 20 MiB.','主档支持 XLSX、Security Library HTML、JSON 或 CSV；历史支持指定格式 XLSX 或标准 JSON；国债支持 WSJ XLSX、CSV 或标准 JSON，最大 20 MiB。','主檔支援 XLSX、Security Library HTML、JSON 或 CSV；歷史支援指定格式 XLSX 或標準 JSON；國債支援 WSJ XLSX、CSV 或標準 JSON，最大 20 MiB。'))}</p><label for="data-file">${e(t('Choose a local file','选择本地文件','選擇本機檔案'))}</label><input id="data-file" type="file" accept=".xlsx,.html,.json,.csv,.tsv"></div><div id="import-message" class="status-msg" role="status"></div><div id="import-preview"></div><div class="links">${button('Rollback previous snapshot','data-tool="rollback"','button ghost')}${button('Download backup','data-tool="backup"','button ghost')}</div><p class="v3-caption">${e(t('Local snapshots apply to this browser. Publishing a shared refresh is a separate owner action. The original supplied files remain unchanged.','本地快照仅应用于当前浏览器；发布共享刷新是另外的所有者操作，原始文件保持不变。','本機快照僅套用於目前瀏覽器；發布共享重新整理屬於另一項擁有者操作，原始檔案保持不變。'))}</p></article><article class="card market-schedule"><h3>${e(t('Market data checks · Singapore time','市场数据检查 · 新加坡时间','市場資料檢查 · 新加坡時間'))}</h3>${scheduleList()}</article></div><article class="card section"><h3>${e(t('Automatic website feed'))}</h3><p>${e(t('Scheduled checks can start late. Treasury and FX charts use FRED or the same H.15 and H.10 releases from the Federal Reserve Board. Check the source and observation dates before using a rate.','计划检查可能会延迟。美国国债和外汇图表使用 FRED 或美联储直接发布的同一 H.15 和 H.10 数据。使用前请核对来源和观测日期。','排程檢查可能會延遲。美國國債和外匯圖表使用 FRED 或聯準會直接發布的同一 H.15 和 H.10 資料。使用前請核對來源和觀測日期。'))}</p><div class="links">${button('Historical yields & FX','data-view="history"')}${button('UST selection desk','data-view="ust"')}${link('v2.html','Version 2 fallback')}</div></article>`;}

async function fileHash(bytes){const a=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(a)).map(b=>b.toString(16).padStart(2,'0')).join('');}
function decodeXml(s){return String(s).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');}
function attr(s,k){return new RegExp('(?:^|\\s)'+k.replace(':','\\:')+'=["\']([^"\']*)["\']').exec(s)?.[1]||'';}
function workbookSheets(bytes){const z=I._test.unzip(new Uint8Array(bytes)),wb=z.read('xl/workbook.xml');if(!wb)throw Error('Workbook metadata is missing.');const rels=z.read('xl/_rels/workbook.xml.rels')||'',rel=new Map([...rels.matchAll(/<Relationship\b([^>]+)\/?\s*>/g)].map(m=>[attr(m[1],'Id'),attr(m[1],'Target')])),sharedXml=z.read('xl/sharedStrings.xml')||'',shared=[...sharedXml.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g)].map(m=>[...m[1].matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(x=>decodeXml(x[1])).join(''));
 const out={};for(const m of wb.matchAll(/<(?:\w+:)?sheet\b([^>]+)\/?\s*>/g)){const name=decodeXml(attr(m[1],'name'));if(!['ACE','ACE snapshot','Master','Yields_FX_API','4 MAS SGS Static'].includes(name))continue;let path=rel.get(attr(m[1],'r:id'))||'';path=path.replace(/^\//,'');if(!path.startsWith('xl/'))path='xl/'+path;const xml=z.read(path);if(!xml)continue;const rows=[];for(const rr of xml.matchAll(/<(?:\w+:)?row\b(?![^>]*\/>)([^>]*)>([\s\S]*?)<\/(?:\w+:)?row>/g)){const values=[];for(const cc of rr[2].matchAll(/<(?:\w+:)?c\b(?![^>]*\/>)([^>]*)>([\s\S]*?)<\/(?:\w+:)?c>/g)){const address=attr(cc[1],'r'),letters=/^([A-Z]+)/.exec(address)?.[1];if(!letters)continue;let col=0;for(const c of letters)col=col*26+c.charCodeAt(0)-64;if(col>100)throw Error('Worksheet column limit exceeded.');let v=/<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(cc[2])?.[1]??null;const typ=attr(cc[1],'t');if(typ==='s')v=shared[Number(v)]??null;else if(typ==='inlineStr')v=[...cc[2].matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(x=>decodeXml(x[1])).join('');else if(v!==null)v=decodeXml(v);values[col-1]=v;}rows.push({row:Number(attr(rr[1],'r')),values});if(rows.length>15020)throw Error('Worksheet row limit exceeded.');}out[name]=rows;}
 return{ sheets:out,date1904:/date1904=["'](?:1|true)["']/.test(wb)};
}
function fromMasterTable(rows,name,hash,sheet='Imported'){const headerIndex=rows.findIndex(r=>r.values.includes('ISIN')&&r.values.includes('Security Name'));if(headerIndex<0)throw Error('The ISIN / Security Name header row is missing.');const headers=rows[headerIndex].values,map=Object.fromEntries(C.fields.map(f=>[f,headers.indexOf(f)]));if(['ISIN','Security Name','Security Currency','Last Price','Short Description'].some(k=>map[k]<0))throw Error('Required master columns are missing.');const snapshotId='upload-'+hash.slice(0,20),records=rows.slice(headerIndex+1).filter(r=>r.values.some(v=>v!==null&&v!==undefined&&v!=='')).map(r=>{const raw=Object.fromEntries(C.fields.map(f=>[f,map[f]<0||r.values[map[f]]===undefined?null:r.values[map[f]]]));return C.record(raw,r.row,snapshotId);});return C.validateMaster({schemaVersion:'1.0.0',snapshot:{id:snapshotId,sourceFile:name,sheet,recordCount:records.length,filenameDate:null,observationTime:null,policyEffectiveTime:null,sourceSha256:hash},rawFields:C.fields,records});}
function excelDay(v,date1904){if(C.validDate(v))return v;const num=C.numeric(v);if(num===null||num<1||num>100000)return null;return new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:30)+Math.floor(num)*86400000).toISOString().slice(0,10);}
function fromHistoryWorkbook(wb,name,hash){const series=[];for(const [sheet,rows] of Object.entries(wb.sheets)){if(!['Yields_FX_API','4 MAS SGS Static'].includes(sheet))continue;const headers=rows[0]?.values||[];headers.forEach((h,col)=>{if(col===0||typeof h!=='string'||!(/^(UST |SGD |[A-Z]{3}\/[A-Z]{3}$)/.test(h)))return;if(sheet==='Yields_FX_API'&&h.startsWith('SGD '))return;const family=h.includes('/')?'fx':h.startsWith('SGD ')?'sgs':'ust',points=[];for(const row of rows.slice(1)){const day=excelDay(row.values[0],wb.date1904),v=C.numeric(row.values[col]);if(day&&v!==null)points.push([day,v]);}if(points.length)series.push({id:h,family,unit:family==='fx'?'quote per base':'% p.a.',source_sheet:sheet,frequency:'monthly',derived:h==='CHF/SGD',points:points.sort((a,b)=>a[0].localeCompare(b[0]))});});}return C.validateHistory({schemaVersion:1,id:'history-upload-'+hash.slice(0,16),source_file:name,sha256:hash,status:'supplied_snapshot',verified_provider_refresh:false,frequency:'monthly',series});}
function normalizeUST(result,name,hash){if(!result.ok)throw Error(result.errors?.join(' ')||'UST import failed.');const s=result.snapshot,keys=['id','name','currency','instrumentType','maturity','couponPct','frequency','rawBid','rawAsk','reportedYieldPct','sourceRow','sourceNumericText','ignoredRawIsin'];return C.validateUST({schemaVersion:1,id:s.id||'ust-upload-'+hash.slice(0,16),source_file:name,source_sha256:hash,imported_at:new Date().toISOString(),quote_date:s.quoteDate||null,status:'review_required',rows:s.rows.map(r=>Object.fromEntries(keys.map(k=>[k,r[k]??null])))});}
async function parseImport(file,type){if(!file||file.size>20*1024*1024)throw Error('Choose a file no larger than 20 MiB.');const bytes=await file.arrayBuffer(),hash=await fileHash(bytes),name=file.name.toLowerCase();
 if(name.endsWith('.json')){const json=JSON.parse(new TextDecoder().decode(bytes));return validate(type,json);}
 if(type==='ust')return normalizeUST(await I.parseFile(file),file.name,hash);
 if(name.endsWith('.xlsx')){const wb=workbookSheets(bytes);if(type==='history')return fromHistoryWorkbook(wb,file.name,hash);const sheet=['ACE','ACE snapshot','Master'].find(k=>wb.sheets[k]);if(!sheet)throw Error('Use a workbook with ACE, ACE snapshot or Master sheet.');return fromMasterTable(wb.sheets[sheet],file.name,hash,sheet);}
 const text=new TextDecoder().decode(bytes);if(type==='master'&&name.endsWith('.html')){const doc=new DOMParser().parseFromString(text,'text/html'),source=doc.getElementById('security-library-data');if(!source)throw Error('Security Library data block is missing.');return C.validateMaster(JSON.parse(source.textContent));}
 if(type==='master'&&/\.(csv|tsv)$/.test(name)){const rows=I._test.parseDelimited(text,name.endsWith('.tsv')?'tsv':'csv');return fromMasterTable(rows.map((values,i)=>({row:i+1,values})),file.name,hash);}
 throw Error('Use the supported XLSX layout or normalized JSON for this data type.');
}
async function prepareImport(file){const msg=$('#import-message');if(msg)msg.textContent=t('Reading locally and validating…','正在本地读取并检查…','正在本機讀取並檢查…');$('#import-preview').innerHTML='';staged=null;try{await load(X.feedType);if(!X[X.feedType])throw Error('Load the current snapshot before reviewing a refresh.');const type=X.feedType,data=await parseImport(file,type);staged={type,data};let details='';if(type==='master'){const diff=C.refreshDiff(X.master,data);details=stats([[diff.added,'Added'],[diff.changed,'Changed'],[diff.removed,'Removed from new snapshot'],[diff.retained,'Retained identities']]);}else if(type==='history')details=stats([[data.series.length,'Series'],[data.series.reduce((a,s)=>a+s.points.length,0),'Observations']]);else details=stats([[data.rows.length,'Source rows'],[data.quote_date?d(data.quote_date):'—','Quote date']]);$('#import-message').textContent=t('Preview ready. Nothing has been replaced.','预览已就绪，尚未替换任何数据。','預覽已就緒，尚未取代任何數據。');$('#import-preview').innerHTML=`<div class="review-box"><h3>${e(t('Import preview'))}</h3><p>${e(file.name)}</p>${details}<p class="v3-caption">${e(type==='master'?t('Saved identities remain saved. Missing identities stay flagged; snapshot-row fallback IDs do not migrate automatically.','已存身份保持不变，缺失身份保留提示；依赖快照行号的身份不会自动迁移。','已存身分保持不變，缺失身分保留提示；依賴快照列號的身分不會自動遷移。'):type==='ust'?t('The UST comparison tray will clear because source row IDs are not verified instrument identities.','国债比较栏将清空，因为来源行编号不是已核实证券身份。','國債比較列將清空，因為來源列編號並非已核實證券身分。'):t('The prior local snapshot is retained for rollback.','保留前一个本地快照以便恢复。','保留前一個本機快照以供還原。'))}</p><div class="links">${button('Apply reviewed snapshot','data-tool="apply-import"')}${button('Cancel','data-tool="cancel-import"','button ghost')}</div></div>`;}catch(err){if($('#import-message'))$('#import-message').textContent=t('Import rejected: ','导入被拒绝：','匯入遭拒：')+err.message;staged=null;}}
async function applyImport(){if(!staged)return;const {type,data}=staged,previous=X[type];try{await storeSnapshot('previous-'+type,previous);await storeSnapshot(type,data);}catch{dbFailed=true;toast(t('Storage failed. Snapshot applies only to this session.','存储失败，快照仅在当前会话有效。','儲存失敗，快照僅在目前工作階段有效。'));}X[type]=data;if(type==='ust'){X.ustCompare=[];persist();}if(type==='master')X.page=1;if(type==='history'){historySets.local=data;historyMode='local';const ids=new Set(data.series.map(s=>s.id));if(!ids.has(X.historyA))X.historyA=data.series.find(s=>s.family==='ust')?.id||data.series[0].id;const end=data.series.flatMap(s=>s.points.map(p=>p[0])).sort().at(-1);if(end){X.end=end;X.curveA=end;}}staged=null;host.render();toast(t('Reviewed snapshot applied.','已应用检查后的快照。','已套用檢查後的快照。'));}
function showDialog(title,content){let dialog=$('#tool-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='tool-dialog';dialog.setAttribute('aria-label','Research detail');document.body.append(dialog);}if(dialog.open)dialog.close();dialog.innerHTML=`<div class="dialog-head"><h2 id="tool-title">${e(t(title))}</h2><button class="close" data-close="tool-dialog" aria-label="${e(t('Close'))}">×</button></div><div class="v3-detail">${content}</div>`;dialog.showModal();dialog.scrollTop=0;}
function watchDialog(ids){if(!ids.length)return;showDialog('Add to watchlist',`<form id="watch-form"><label class="field">${e(t('Existing list'))}<select id="watch-existing">${option('','Create new list','')}${X.watchlists.map(w=>option(w.id,w.name,'')).join('')}</select></label><label class="field section">${e(t('List name'))}<input id="watch-name" maxlength="100" placeholder="${e(t('List name'))}"></label><label class="field section">${e(t('Notes'))}<textarea id="watch-note" maxlength="2000"></textarea></label><input type="hidden" id="watch-ids" value="${e(JSON.stringify(ids))}"><div class="links"><button type="submit" class="button">${e(t('Save'))}</button></div></form>`);}
function screenDialog(){showDialog('Save screen',`<form id="screen-form"><label class="field">${e(t('Screen name'))}<input id="screen-name" maxlength="100" required></label><p class="v3-caption">${e(t('Stores current filter rules. The result count changes when a new snapshot is applied.','保存当前筛选规则，应用新快照后结果数量可能变化。','儲存目前篩選規則，套用新快照後結果數量可能改變。'))}</p><button class="button" type="submit">${e(t('Save'))}</button></form>`);}
function download(name,obj){const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function backup(){download('Market-Hub-Workspace-'+X.asof+'.json',{kind:'market-hub-workspace',schemaVersion:1,exportedAt:new Date().toISOString(),snapshotId:X.master?.snapshot.id||null,workspace:{selection:X.selection,watchlists:X.watchlists,screens:X.screens,notes:X.notes,ustCompare:X.ustCompare}});}
function validWorkspace(v){if(v?.kind!=='market-hub-workspace'||v.schemaVersion!==1||!v.workspace||!Array.isArray(v.workspace.selection)||!Array.isArray(v.workspace.watchlists)||!Array.isArray(v.workspace.screens)||!v.workspace.notes||typeof v.workspace.notes!=='object')throw Error('Expected a version 1 Market Hub workspace backup.');const w=v.workspace;if(w.selection.length>15000||w.watchlists.length>300||w.screens.length>300||w.selection.some(x=>typeof x!=='string'))throw Error('Invalid workspace counts or selection.');for(const a of w.watchlists)if(typeof a.id!=='string'||typeof a.name!=='string'||a.name.length>100||!Array.isArray(a.ids)||a.ids.length>15000||a.ids.some(x=>typeof x!=='string')||(a.note&&typeof a.note!=='string'))throw Error('Invalid watchlist.');for(const s of w.screens)if(typeof s.id!=='string'||typeof s.name!=='string'||!s.filters||typeof s.filters!=='object'||!Array.isArray(s.filters.categories)||!Array.isArray(s.filters.currencies)||s.filters.categories.some(x=>typeof x!=='string')||s.filters.currencies.some(x=>typeof x!=='string'))throw Error('Invalid saved screen.');for(const [k,x] of Object.entries(w.notes))if(k.length>1000||typeof x!=='string'||x.length>3000)throw Error('Invalid workspace notes.');return w;}
function restoreDialog(){showDialog('Restore backup',`<p>${e(t('Restore replaces saved lists, notes, filters and selections after you review. Market data is not included in workspace backups.','恢复操作将在检查后替换清单、备注、筛选与选择；工作区备份不包含市场数据。','還原操作將在檢查後取代清單、備註、篩選與選擇；工作區備份不包含市場數據。'))}</p><label class="field">${e(t('Restore backup'))}<input id="workspace-file" type="file" accept=".json"></label><div id="workspace-review" class="section" role="status"></div>`);}
let pendingWorkspace=null;
async function previewWorkspace(file){pendingWorkspace=null;try{if(!file||file.size>12*1024*1024)throw Error('Use a JSON backup below 12 MiB.');const v=JSON.parse(await file.text()),w=validWorkspace(v);pendingWorkspace=w;$('#workspace-review').innerHTML=notice(e(t('Replace current local workspace?','是否替换当前本地工作区？','是否取代目前本機工作區？')))+'<p>'+w.watchlists.length+' '+e(t('Watchlists'))+' · '+w.screens.length+' '+e(t('Saved screens'))+'</p>'+button('Apply reviewed workspace','data-tool="apply-workspace"');}catch(err){$('#workspace-review').textContent=err.message;}}

function rerenderResults(){if($('#master-result-area'))$('#master-result-area').innerHTML=resultArea();mountGroupingPivots();translateDOM();}
function rerenderUST(){if($('#ust-stats'))$('#ust-stats').innerHTML=stats([[X.ust.rows.length,'Source rows'],[ustRows().length,'Matching candidates'],[X.ust.quote_date?d(X.ust.quote_date):'—','Quote date'],[X.ustCompare.length+'/4','Selected']]);if($('#ust-results'))$('#ust-results').innerHTML=ustResults(ustRows());mountGroupingPivots();translateDOM();}
function resetMaster(){X.q='';X.categories=[];X.currencies=[];X.quote='';X.ar='';X.activeList=null;X.page=1;}
function setFilterFrom(saved){const f=saved||{};X.q=typeof f.q==='string'?f.q:'';X.categories=Array.isArray(f.categories)?f.categories.filter(x=>typeof x==='string'):[];X.currencies=Array.isArray(f.currencies)?f.currencies.filter(x=>typeof x==='string'):[];X.quote=typeof f.quote==='string'?f.quote:'';X.ar=typeof f.ar==='string'?f.ar:'';X.page=1;X.activeList=null;}
document.addEventListener('click',async ev=>{
 const bond=ev.target.closest('[data-bw-master]');if(bond){ev.preventDefault();resetMaster();X.q=bond.dataset.bwMaster;X.masterTab='explore';host.navigate('master/explore');return;}
 const det=ev.target.closest('[data-detail]');if(det){masterDetail(det.dataset.detail);return;}
 const b=ev.target.closest('[data-tool]');if(!b)return;const a=b.dataset.tool;ev.preventDefault();
 if(a==='tab'){X[b.dataset.key]=b.dataset.tab;if(b.dataset.key==='historyTab')X.scenario=0;host.navigate(host.getView()+'/'+b.dataset.tab);if(b.dataset.key==='historyTab')document.querySelector('.history-tabs [data-tab="'+b.dataset.tab+'"]')?.focus({preventScroll:true});}
 else if(a==='yield-chapter'){const chapter=document.getElementById(b.dataset.yieldChapter);chapter?.focus({preventScroll:true});chapter?.scrollIntoView({block:'start'});}
 else if(a==='history-add'){addHistoryComparison();host.render();$('#history-series-2')?.focus();}
 else if(a==='history-remove'){X.historySecond=false;host.render();$('#history-add')?.focus();}
 else if(a==='history-expand'){const key=b.dataset.second==='true'?'historyExpanded2':'historyExpanded';X[key]=!X[key];host.render();$('[data-tool="history-expand"][data-second="'+b.dataset.second+'"]')?.focus();}
 else if(a==='retry'){delete errors[b.dataset.type];load(b.dataset.type);}
 else if(a==='page'){X.page=Math.max(1,X.page+Number(b.dataset.step));rerenderResults();$('#master-count')?.scrollIntoView({block:'start',behavior:'instant'});}
 else if(a==='page-pick'){const ids=masterRows().slice((X.page-1)*24,X.page*24).map(r=>r.id);X.selection=[...new Set([...X.selection,...ids])];persist();rerenderResults();}
 else if(a==='clear-selection'){X.selection=[];persist();rerenderResults();}
 else if(a==='clear-filters'){resetMaster();host.render();}
 else if(a==='default-bonds'){resetMaster();X.activeList=window.BondWatchlist?.defaultListId;X.masterTab='explore';host.navigate('master/explore');}
 else if(a==='full-master'){X.activeList=null;X.page=1;host.render();}
 else if(a==='drill'){resetMaster();X.categories=[b.dataset.cat];X.currencies=[b.dataset.ccy];X.masterTab='explore';host.render();}
 else if(a==='review-cross'||a==='review-missing'||a==='review-zero'){resetMaster();if(a==='review-cross')X.quote='Crossed quote';else X.ar=a==='review-zero'?'zero':'missing';X.masterTab='explore';host.render();}
 else if(a==='explore'){X.masterTab='explore';host.render();}
 else if(a==='watch'){watchDialog([...X.selection]);}
 else if(a==='watch-one'){watchDialog([b.dataset.id]);}
 else if(a==='screen-save'){screenDialog();}
 else if(a==='saved-open'){const w=(b.dataset.kind==='watch'?X.watchlists:X.screens).find(x=>x.id===b.dataset.id);if(!w)return;resetMaster();if(b.dataset.kind==='watch')X.activeList=w.id;else setFilterFrom(w.filters);X.masterTab='explore';host.render();}
 else if(a==='saved-remove'){if(b.dataset.kind==='watch')X.watchlists=X.watchlists.filter(w=>w.id!==b.dataset.id);else X.screens=X.screens.filter(w=>w.id!==b.dataset.id);persist();host.render();}
 else if(a==='note-save'){const el=$('#security-note');if(el){X.notes[el.dataset.id]=el.value;persist();toast(t('Saved on this device.','已保存在此设备。','已儲存在此裝置。'));}}
 else if(a==='compare'){if(X.ustCompare.includes(b.dataset.id))X.ustCompare=X.ustCompare.filter(id=>id!==b.dataset.id);else{if(X.ustCompare.length>=4){toast(t('Compare up to four bonds.','最多比较四只债券。','最多比較四檔債券。'));return;}X.ustCompare.push(b.dataset.id);}persist();if($('#tool-dialog')?.open)$('#tool-dialog').close();rerenderUST();const next=Array.from(document.querySelectorAll('[data-tool="compare"]')).find(el=>el.dataset.id===b.dataset.id);(next||$('#ust-page-status'))?.focus();}
 else if(a==='compare-clear'){X.ustCompare=[];persist();rerenderUST();}
 else if(a==='ust-detail'){ustDetail(b.dataset.id);}
 else if(a==='ust-mode'){if(['cards','table'].includes(b.dataset.mode)){X.ustMode=b.dataset.mode;try{localStorage.setItem('market-hub-v4-ust-view',X.ustMode);}catch{}rerenderUST();document.querySelector('[data-tool="ust-mode"][data-mode="'+X.ustMode+'"]')?.focus();}}
 else if(a==='ust-page'){X.ustPage=Math.max(1,Number(b.dataset.page)||1);rerenderUST();$('#ust-page-status')?.focus();$('#ust-page-status')?.scrollIntoView({block:'nearest'});}
 else if(a==='ust-clear'){X.ustPage=1;X.ustQ='';X.ustMin='';X.ustMax='';X.ustCoupon='';X.ustYield='';X.ustPositive=false;host.render();}
 else if(a==='ust-upload'){X.feedType='ust';host.navigate('feeds');}
 else if(a==='ust-history'){X.historyTab='curves';host.navigate('history');}
 else if(a==='apply-import'){await applyImport();}
 else if(a==='cancel-import'){staged=null;$('#import-preview').innerHTML='';$('#import-message').textContent=t('Cancelled. The previous snapshot is unchanged.','已取消，原快照保持不变。','已取消，原快照保持不變。');}
 else if(a==='rollback'){const type=X.feedType,previous=await stored('previous-'+type);if(!previous){toast(t('No previous local snapshot is available.','没有可恢复的上一份本地快照。','沒有可還原的上一份本機快照。'));return;}staged={type,data:validate(type,previous)};$('#import-preview').innerHTML=`<div class="review-box"><h3>${e(t('Rollback previous snapshot'))}</h3><p>${e(t('Review before replacing the current local snapshot.','替换当前本地快照前请先检查。','取代目前本機快照前請先檢查。'))}</p>${button('Apply reviewed snapshot','data-tool="apply-import"')}${button('Cancel','data-tool="cancel-import"','button ghost')}</div>`;}
 else if(a==='backup'){backup();}
 else if(a==='restore'){restoreDialog();}
 else if(a==='apply-workspace'&&pendingWorkspace){const w=pendingWorkspace;X.selection=[...new Set(w.selection)];X.watchlists=w.watchlists;X.screens=w.screens;X.notes=w.notes;X.ustCompare=Array.isArray(w.ustCompare)?w.ustCompare.filter(x=>typeof x==='string').slice(0,4):[];pendingWorkspace=null;persist();$('#tool-dialog').close();host.render();toast(t('Workspace restored.','工作区已恢复。','工作區已還原。'));}
});
document.addEventListener('submit',ev=>{if(ev.target.id==='watch-form'){ev.preventDefault();const ids=JSON.parse($('#watch-ids').value),existing=$('#watch-existing').value,name=$('#watch-name').value.trim(),note=$('#watch-note').value;if(existing){const w=X.watchlists.find(w=>w.id===existing);if(!w)return;w.ids=[...new Set([...w.ids,...ids])];if(note)w.note=note;}else{if(!name){$('#watch-name').focus();return;}X.watchlists.push({id:crypto.randomUUID(),name,ids:[...new Set(ids)],note,createdAt:new Date().toISOString()});}persist();$('#tool-dialog').close();host.render();toast(t('Watchlist saved.','自选清单已保存。','自選清單已儲存。'));}if(ev.target.id==='screen-form'){ev.preventDefault();const name=$('#screen-name').value.trim();if(!name)return;const f=masterFilter();delete f.ids;X.screens.push({id:crypto.randomUUID(),name,filters:f,createdAt:new Date().toISOString()});persist();$('#tool-dialog').close();toast(t('Screen saved.','筛选已保存。','篩選已儲存。'));}});
document.addEventListener('input',ev=>{const el=ev.target;if(el.id==='master-search'){X.q=el.value;X.page=1;rerenderResults();}if(el.id==='ust-search'){X.ustQ=el.value;X.ustPage=1;rerenderUST();}});
document.addEventListener('change',async ev=>{const el=ev.target,id=el.id;
 if(el.dataset.historyEventGroup){toggleEventGroup(el.dataset.historyEventGroup,el.checked);redrawContext();return;}
 if(el.dataset.historyEvent){const selected=new Set(chosenEvents().map(ev=>ev.id));el.checked?selected.add(el.dataset.historyEvent):selected.delete(el.dataset.historyEvent);X.eventSelection=[...selected];redrawContext();return;}

 if(id==='language'){lang=el.value;try{localStorage.setItem('market-hub-language',lang);}catch{}host.render();translateDOM();return;}
 if(el.dataset.facet){const key=el.dataset.facet;X[key]=el.checked?[...new Set([...X[key],el.value])]:X[key].filter(x=>x!==el.value);X.page=1;rerenderResults();return;}
 if(el.dataset.pick){const id=el.dataset.pick;X.selection=el.checked?[...new Set([...X.selection,id])]:X.selection.filter(x=>x!==id);persist();rerenderResults();return;}
 const masterKeys={'master-quote':'quote','master-ar':'ar','master-sort':'sort','master-precision':'precision'};if(masterKeys[id]){X[masterKeys[id]]=el.value;X.page=1;rerenderResults();return;}
 if(id==='history-source'){chooseHistory(el.value);host.render();}
 else if(id==='history-series'){X[X.historyTab==='fx'?'fxA':'historyA']=el.value;host.render();}
 else if(id==='history-series-2'){X.historyA2=el.value;host.render();}
 else if(id==='history-compare-2'){X.historyB2=el.value;host.render();}
 else if(id==='history-compare'){X[X.historyTab==='fx'?'fxB':'historyB']=el.value;host.render();}
 else if(id==='history-start'||id==='history-end'){const next=el.value;if(!C.validDate(next)||(id==='history-start'?next>X.end:next<X.start)){toast(t('Choose a valid ordered date range.','请选择有效且顺序正确的日期区间。','請選擇有效且順序正確的日期區間。'));host.render();return;}X[id==='history-start'?'start':'end']=next;X.historyPeriod='custom';host.render();}
 else if(id==='history-period'){const max=X.history.series.flatMap(s=>s.points.map(p=>p[0])).sort().at(-1);X.historyPeriod=el.value;if(el.value==='custom')return;X.end=max;X.start=el.value==='all'?'1900-01-01':String(Number(max.slice(0,4))-Number(el.value))+max.slice(4);host.render();}
 else if(id==='fx-mode'){X.fxMode=el.value;host.render();}
 else if(id==='history-recessions'){X.recessions=el.checked;host.render();}
 else if(id==='history-events'||id==='history-events-2'){X.events=el.checked;host.render();}
 else if(id==='history-scenario'||id==='history-scenario-2'){const v=Number(el.value),fx=X.historyTab==='fx';if(!Number.isFinite(v)||v<(fx?-80:-500)||v>(fx?200:500)){toast(t('Scenario input is outside the displayed bounds.','情景输入超出显示范围。','情境輸入超出顯示範圍。'));host.render();return;}X[id==='history-scenario-2'?'scenario2':'scenario']=v;host.render();}
 else if(id==='history-horizon'||id==='history-horizon-2'){X[id==='history-horizon-2'?'horizon2':'horizon']=Number(el.value);host.render();}
 else if(id==='curve-family'){X.curveFamily=el.value;host.render();}
 else if(id==='curve-a'||id==='curve-b'){X[id==='curve-a'?'curveA':'curveB']=el.value;host.render();}
 else if(id==='ust-asof'){if(C.validDate(el.value)){X.asof=el.value;X.ustPage=1;}else toast(t('Choose a valid date.','请选择有效日期。','請選擇有效日期。'));host.render();}
 else if(id==='ust-convention'){X.ustConvention=el.value;rerenderUST();}
 else if(id==='ust-sort'){X.ustSort=el.value;X.ustPage=1;rerenderUST();}
 else if(id==='ust-group'){X.ustGroup=['none','coupon','year'].includes(el.value)?el.value:'none';X.ustPage=1;rerenderUST();$('#ust-group')?.focus();}
 else if(['ust-min','ust-max','ust-coupon','ust-yield'].includes(id)){const keys={'ust-min':'ustMin','ust-max':'ustMax','ust-coupon':'ustCoupon','ust-yield':'ustYield'};if(el.value!==''&&!Number.isFinite(Number(el.value)))return;X[keys[id]]=el.value;X.ustPage=1;rerenderUST();}
 else if(id==='ust-positive'){X.ustPositive=el.checked;X.ustPage=1;rerenderUST();}
 else if(id==='feed-type'){X.feedType=el.value;staged=null;$('#import-preview').innerHTML='';$('#import-message').textContent='';$('#data-file').value='';}
 else if(id==='data-file'&&el.files[0])await prepareImport(el.files[0]);
 else if(id==='workspace-file'&&el.files[0])await previewWorkspace(el.files[0]);
});
const originalNodes=new WeakMap(),originalAttributes=new WeakMap();let translating=false,queued=false;
function translateString(s){const lead=s.match(/^\s*/)[0],trail=s.match(/\s*$/)[0],trim=s.trim();if(!trim)return s;let value=MarketI18n[trim];if(value)return lead+value[lang==='zh-Hant'?1:0]+trail;const clean=trim.replace(/^[◫◈▤▣⌁⌕◇▦◒↻•]+\s*/,''),suffix=/\s*↗$/.test(clean)?' ↗':'',bare=clean.replace(/\s*↗$/,'');value=MarketI18n[bare];if(value)return lead+(trim.slice(0,trim.indexOf(clean)))+value[lang==='zh-Hant'?1:0]+suffix+trail;return s;}
let previousLanguage='en';
function translateDOM(){if(translating)return;translating=true;try{document.documentElement.lang=lang;const l=$('#language');if(l)l.value=lang;
 // English is the authored DOM. Only a return from another language
 // needs to restore original text and attributes.
 const restore=previousLanguage!=='en';
 previousLanguage=lang;
 if(lang==='en'&&!restore)return;
 const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){const parent=node.parentElement;if(!parent||parent.closest('script,style,textarea,input,select,#display-settings,[data-display-open],#reader-content,.raw-grid dd,.cell-number,.security-id,pre'))continue;const raw=originalNodes.get(node)||node.nodeValue;if(!originalNodes.has(node))originalNodes.set(node,raw);const next=lang==='en'?raw:translateString(raw);if(node.nodeValue!==next)node.nodeValue=next;}for(const el of document.querySelectorAll('[aria-label],[placeholder]')){if(el.closest('script,select,#display-settings,[data-display-open]'))continue;let attrs=originalAttributes.get(el);if(!attrs){attrs={};for(const a of ['aria-label','placeholder'])if(el.hasAttribute(a))attrs[a]=el.getAttribute(a);originalAttributes.set(el,attrs);}for(const [a,raw] of Object.entries(attrs)){const value=lang==='en'?raw:translateString(raw);if(el.getAttribute(a)!==value)el.setAttribute(a,value);}}}finally{translating=false;}}
function translationNote(){if(lang==='en')return'';return`<div class="translate-note">${e(t('Chinese navigation, controls and authored research summaries. Provider headlines, instrument names and original source reports retain their original language.','导航、控件和已编写的研究摘要提供中文；供应商标题、证券名称及原始来源报告保留原文。','導覽、控制項與已編寫的研究摘要提供中文；供應商標題、證券名稱及原始來源報告保留原文。'))}</div>`;}
let lastMasterRequest=null;
function openRequestedSecurity(){
 if(!X.master)return;
 const id=new URL(location.href).searchParams.get('security');
 if(!id){lastMasterRequest=null;return;}
 if(id===lastMasterRequest)return;lastMasterRequest=id;
 if(X.master.records.some(record=>record.id===id))masterDetail(id);
 else showDialog('Security not found',notice(e('This security is not in the selected master snapshot. Search the master to find an updated record.')));
}
let shareLabHost=null,shareLabCleanup=null;
function mountShareLab(){const next=$('#beta4-shares');if(next===shareLabHost)return;shareLabCleanup?.();shareLabCleanup=null;shareLabHost=next;if(next&&window.ShareLab)shareLabCleanup=ShareLab.mount(next,{view:'beta4'});}
function afterRender(view){mountShareLab();window.Beta2Shares?.mount();mountGroupingPivots();if(view==='ust')window.USTCurves?.mount(document.getElementById('ust-curves'));if(['master','history','ust'].includes(view)&&!X[view]&&!(view==='history'&&['beta2-shares','beta4-shares'].includes(X.historyTab)))load(view);if(view==='feeds'){if(!X[X.feedType])load(X.feedType);showScheduleDates();}if(!$('#language-note')&&lang!=='en'){const div=document.createElement('div');div.id='language-note';div.innerHTML=translationNote();$('#view').prepend(div);}if(view==='master')openRequestedSecurity();translateDOM();}
function reportChinese(){if(lang==='en')return;const reader=$('#reader-content');if(!reader||reader.querySelector('.translate-note'))return;const title=$('#reader-title')?.textContent||'',credit=/Bond|Credit|债券|債券/.test(title),summary=credit?t('The report distinguishes interest-rate risk, financing structures, liquidity and credit deterioration. Compare issuance terms with their dates and keep payment arrears separate from PIK and default.','本报告区分利率风险、融资结构、流动性与信用恶化。比较发行条款时须注意日期，并区分拖欠付款、PIK 与违约。','本報告區分利率風險、融資結構、流動性與信用惡化。比較發行條款時須留意日期，並區分拖欠付款、PIK 與違約。'):t('The earnings edition distinguishes reported results, guidance, cash flow periods and market reactions. Amazon’s trailing-twelve-month cash flow is not comparable to another company’s single quarter.','本财报简报区分已公布业绩、指引、现金流期间与市场反应。亚马逊过去十二个月现金流不可直接与其他公司的单季数字比较。','本財報簡報區分已公布業績、指引、現金流期間與市場反應。亞馬遜過去十二個月現金流不可直接與其他公司的單季數字比較。');const div=document.createElement('div');div.className='translate-note';div.innerHTML='<b>'+e(t('Chinese research summary'))+'</b><p>'+e(summary)+'</p><span>'+e(t('Original English'))+' ↓</span>';reader.prepend(div);}
function connect(api){host=api;
 document.addEventListener('click',event=>{
  const details=event.target.closest?.('details[data-history-values] > summary')?.parentElement;
  if(details&&!details.open)showHistoryTable(details);
 });
 document.addEventListener('toggle',event=>{
  if(event.target.open&&event.target.matches?.('details[data-history-values]'))showHistoryTable(event.target);
 },true);
 document.addEventListener('share-enrichment-updated',()=>{if(X.master&&X.sort==='cap')rerenderResults();});window.ShareEnrichment?.load?.().catch(()=>{});const observer=new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;translateDOM();if($('#reader')?.open)reportChinese();});});observer.observe(document.body,{childList:true,subtree:true});}
function routeSuffix(view){return view==='history'?'/'+X.historyTab:view==='master'?'/'+X.masterTab:'';}
function applyRoute(view,tab){const k=view==='history'?'historyTab':view==='master'?'masterTab':null;const valid=view==='history'?['yield','shares','beta2-shares','beta4-shares','fx','curves','spx','si']:['explore','watchlists','screens','pivot','review'];if(k&&valid.includes(tab))X[k]=tab;}
return{routeSuffix,applyRoute,connect,afterRender,masterView,historyView,ustView,feedsView,welcome};
})();

/* full-report-destinations:start */
/* Completeness is an explicit reviewed-source declaration, never a date/length
   heuristic. The publisher tests bind each declared public document to its hash.
   Extracts and chart-data refreshes are independent of this registry. */
window.HubFullReportEditions=(()=>{
 const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const lanes={credit:'Bond & credit',earnings:'US earnings','weekly-fx':'Weekly FX & yield history'};
 const fields=['channel','kind','completeness_verified','cutoff','document','sha256','verification'];
 const references={
  credit:{date:'2026-11-06',title:'Three risks. One bond portfolio.',href:'market-understanding/bond-research-review-2026-11-06/'},
  earnings:{date:'2026-11-06',title:'US earnings: the cash-flow test',href:'market-understanding/us-earnings-cash-flow-2026-11-06/'},
  'weekly-fx':{date:'2026-11-05',title:'Historical market events: mechanisms and consequences',href:'research/historical-market-events-2026-11-05/'}
 };
 let entries=[];
 const day=value=>new Date(value+'T12:00:00+08:00').toLocaleDateString('en-SG',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Singapore'});
 function valid(row,channel){
  const f=row?.full_edition,root=row?.href;
  return !!(f&&typeof f==='object'&&!Array.isArray(f)&&Object.keys(f).length===fields.length&&fields.every(k=>Object.hasOwn(f,k))&&
   row.state==='published'&&/^\d{4}-\d{2}-\d{2}$/.test(row.date||'')&&lanes[channel]&&f.channel===channel&&
   f.kind==='complete-source-edition'&&f.completeness_verified===true&&f.verification==='original-document-completeness-reviewed'&&
   !/\b(?:abstract|extract|abridged|summary|compilation|reference|atlas|snapshot)\b/i.test(row.edition||'')&&
   typeof f.cutoff==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(f.cutoff)&&Number.isFinite(Date.parse(f.cutoff))&&
   typeof root==='string'&&/^(?:https:\/\/notwins\.github\.io\/market-intelligence-content\/)?(?:research|market-understanding)\/[a-z0-9][a-z0-9-]*\/$/.test(root)&&
   typeof f.document==='string'&&f.document.startsWith(root)&&!f.document.includes('..')&&
   /^(?:https:\/\/notwins\.github\.io\/market-intelligence-content\/)?(?:research|market-understanding)\/[a-z0-9][a-z0-9-]*\/[A-Za-z0-9_.-]+\.(?:html|pdf)$/.test(f.document)&&
   (f.document===root+'index.html'||Array.isArray(row.assets)&&row.assets.includes(f.document))&&/^[a-f0-9]{64}$/.test(f.sha256||''));
 }
 function setRegistry(data){entries=Array.isArray(data?.entries)?data.entries:[];}
 function select(channel){return entries.filter(r=>valid(r,channel)).slice().sort((a,b)=>Date.parse(b.full_edition.cutoff)-Date.parse(a.full_edition.cutoff)||String(a.id).localeCompare(String(b.id)));}
 function fullLink(row,label){return `<a class="button" href="${escape(row.full_edition.document)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a><p class="body-note"><time datetime="${escape(row.date)}">${escape(day(row.date))}</time> · Research cutoff: <time datetime="${escape(row.full_edition.cutoff)}">${escape(row.full_edition.cutoff)}</time></p>`;}
 function panel(channel,reports=[]){
  if(!lanes[channel])return '';
  const full=select(channel),reference=references[channel],latest=reports.filter(r=>r.channel===channel&&r.status!=='Source unavailable').slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(a.id).localeCompare(String(b.id)))[0];
  return `<section class="full-edition-panel" data-full-edition-lane="${escape(channel)}" aria-label="${escape(lanes[channel])} full editions" style="flex:1 1 100%;min-width:0;overflow-wrap:anywhere"><p class="eyebrow">${escape(lanes[channel])} · verified full editions</p>${full.length?`<h3 style="color:inherit">${escape(full[0].title)}</h3>${fullLink(full[0],'Read verified full edition')}${full.length>1?`<details><summary>Previous verified full editions</summary>${full.slice(1,5).map(r=>fullLink(r,r.title)).join('')}</details>`:''}`:'<h3 style="color:inherit">No verified full edition available</h3><p class="body-note">A saved extract or a newer update does not establish a complete source edition.</p>'}<p class="body-note">Historical research reference · <time datetime="${reference.date}">${escape(day(reference.date))}</time>: <a href="${reference.href}" style="text-decoration:underline">${escape(reference.title)}</a> · This reference is separate from the dated scheduled editions.</p>${channel==='weekly-fx'?'<p class="body-note">Chart-data refreshes are observations, not weekly narrative editions. The 5 November atlas is a historical reference.</p>':''}${latest?`<details><summary>Latest saved extract · ${escape(day(latest.date))}</summary><p>${escape(latest.title)}</p><p class="body-note">${escape(latest.cutoff)} · ${escape(latest.status)}. Not a verified full source edition.</p><button class="button ghost" data-report="${escape(latest.id)}">Read dated extract</button></details>`:''}</section>`;
 }
 function library(reports){return '<section class="section"><h2>Full editions and dated extracts</h2><p>Only explicitly verified complete source documents receive a full-edition link. Historical references and saved extracts retain their own dates and coverage.</p><div class="grid three">'+Object.keys(lanes).map(ch=>'<article class="card">'+panel(ch,reports)+'</article>').join('')+'</div></section>';}
 function readerNotice(r){return ['credit','earnings'].includes(r?.channel)?'<p class="notice" role="note">Saved dated extract or imported text · completeness is not verified as an original full edition. The original reader, reporting cutoff and coverage notes are retained.</p>':'';}
 return Object.freeze({setRegistry,select,valid,panel,library,readerNotice});
})();
/* full-report-destinations:end */
