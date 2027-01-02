/* One read-only closing-price service and chart renderer for every V4 surface. */
(function(root){'use strict';
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BASE=root.MarketData?.url('prices').replace(/manifest\.json$/,'')||'https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/';
const sourceUrl=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
const totalReturn=item=>['^SP500TR','^XNDX'].includes(item.ticker);
const priceBasis=item=>totalReturn(item)?'Published total-return index level; retains the provider index methodology.':'Source Close fields; price movement excludes dividend reinvestment.';
const displayUnit=item=>/index|metal/.test(item.asset_type||'')?item.unit:(item.currency||item.unit);
const periods={ '1M':31,'3M':93,'6M':184,'1Y':366,'5Y':1830,'20Y':7320 };
const money=(n,maximumFractionDigits=4)=>Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits}):'Unavailable';
const pct=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(2)+'%':'Unavailable';
const day=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')?new Date(s+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'Unavailable';
const iso=d=>d.toISOString().slice(0,10), daysAgo=(date,days)=>iso(new Date(Date.parse(date+'T12:00:00Z')-days*86400000));
let dashboardPeriod='1M';
let monthKey='',priceEpoch=0;
let manifest=null,register=[],quotes={},loadPromise=null,error='',lastCheck=0,selected='AAPL',comparison='',siRef='',siDate='',siFixings={},siRevision=0;
const cache=new Map(),histories=new Map(),preferences=new Map();
function validatePoints(points){return Array.isArray(points)&&points.every((p,i)=>Array.isArray(p)&&p.length===2&&/^\d{4}-\d{2}-\d{2}$/.test(p[0])&&Number.isFinite(p[1])&&p[1]>0&&(!i||points[i-1][0]<p[0]));}
function resolve(symbol){if(root.MarketData)return root.MarketData.listing(register,symbol)||undefined;return register.find(x=>x.ticker===symbol||x.id===symbol||x.aliases?.includes(symbol));}
function rawQuote(symbol){const item=typeof symbol==='string'?resolve(symbol):symbol,q=quotes[item?.id];return q?{...q,sourceId:item.provider==='Yahoo Finance'?'yahoo':'existing-feed',sourceLabel:item.provider||'Historical price feed',sourceUrl:sourceUrl(item.history_url)}:null;}
function currentQuote(symbol){const item=typeof symbol==='string'?(resolve(symbol)||root.BOSEquity?.itemFor(symbol)):symbol,fallback=rawQuote(item);return root.BOSEquity?.selectionFor(item,fallback)||fallback||{close:null,date:null,sourceId:'unavailable',sourceLabel:'Unavailable',sourceUrl:'',current:false,reason:'No validated quote available.'};}
function currentDetails(symbol, includeIssuerDetails = true){const item=typeof symbol==='string'?(resolve(symbol)||root.BOSEquity?.itemFor(symbol)):symbol,q=currentQuote(item);return `<div class="mp-current-details"><p class="mp-muted"><b>${E(q.sourceLabel)}</b> · ${E(day(q.date))}${q.current===false?' · Dated observation':''}. ${E(q.reason||'Existing closing-price feed.')}${sourceUrl(q.sourceUrl)?` <a href="${E(sourceUrl(q.sourceUrl))}" target="_blank" rel="noopener noreferrer">Selected price source ↗</a>`:''}</p>${includeIssuerDetails&&item?.asset_type==='equity'?(root.BOSEquity?.valuationHtml(item)||''):''}${includeIssuerDetails?(root.ShareStaticData?.html(item)||'')+(root.CompanyFundamentals?.button(item)||''):''}</div>`;}
function currentHeader(item, includeIssuerDetails){const q=currentQuote(item);return `<div class="mp-quote"><div><strong>${E(item.ticker)}</strong> <span>${E(item.name)}</span></div><b>${money(q.close)} <small>${E(displayUnit(item))}</small></b></div>${currentDetails(item,includeIssuerDetails)}`;}
function movement(points,start,latest,ko,fixing){const point=points.find(p=>p[0]===start),base=fixing>0?fixing:point?.[1];if(!base||!latest)return null;const level=latest/base*100;return {base,level,change:level-100,koDistance:Number.isFinite(ko)?level-ko:null,fixing:fixing>0};}
function mergeDaily(history,chunks,id){const result=new Map(history.daily);for(const chunk of chunks)for(const point of chunk.series[id]||[])result.set(...point);return [...result].sort((a,b)=>a[0].localeCompare(b[0]));}
function selectPoints(history,daily,from,to){const firstDaily=daily[0]?.[0]||'9999',weekly=history.weekly.filter(p=>p[0]<firstDaily),firstWeekly=weekly[0]?.[0]||firstDaily;return [...history.monthly.filter(p=>p[0]<firstWeekly),...weekly,...daily].filter(p=>p[0]>=from&&p[0]<=to);}
// Legacy daily_close files have no session tags. Never treat an explicit
// test or nonregular observation as a close, even when its checksum matches.
function requireDaily(record){
 if(['test','isTest','is_test','testData','isTestData'].some(k=>record[k])||
    ['session','sessionType','session_type'].some(k=>k in record&&!/^(regular|regular_close|daily_close)$/i.test(record[k]))||
    /(^|[ _-])(test|overnight|extended|pre.?market|post.?market|after.?hours|intraday|provisional)([ _-]|$)/i.test(record.status))
  throw Error('Unverified daily session');
}
function validateRef(ref){if(!ref||!/^[-a-zA-Z0-9_/.]+$/.test(ref.path)||ref.path.includes('..')||ref.path.startsWith('/')||!/^[a-f0-9]{64}$/.test(ref.sha256))throw Error('Invalid price file reference');}
async function read(ref,monthly=false){validateRef(ref);
 if(!cache.has(ref.sha256))cache.set(ref.sha256,(async()=>{const r=await root.fetch((root.MARKET_PRICE_BASE||BASE)+ref.path,{cache:monthly?'no-cache':'force-cache',signal:root.AbortSignal?.timeout(8000)});if(!r.ok)throw Error('Price file unavailable');const bytes=await r.arrayBuffer();const actual=[...new Uint8Array(await root.crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');if(actual!==ref.sha256)throw Error('Price integrity check failed');return JSON.parse(new TextDecoder().decode(bytes));})().catch(e=>{cache.delete(ref.sha256);throw e;}));return cache.get(ref.sha256);}
async function refresh(force=false){if(loadPromise)return loadPromise;root.BOSEquity?.refresh(force);if(!force&&manifest&&Date.now()-lastCheck<300000)return;loadPromise=(async()=>{try{const r=await root.fetch((root.MARKET_PRICE_BASE||BASE)+'manifest.json',{cache:'no-cache',signal:root.AbortSignal?.timeout(8000)});if(!r.ok)throw Error('Closing-price feed unavailable');const next=await r.json();if(!['localhost','127.0.0.1','::1'].includes(root.location?.hostname)&&(next.public_display_approved!==true||!next.public_display_basis))throw Error('Public price feed awaits an approved source');if(next.schema_version!==1||next.mode!=='daily_close'||!next.months)throw Error('Unsupported price feed');
 requireDaily(next);
 const [reg,snapshot]=await Promise.all([read(next.register),read(next.latest)]);
 requireDaily(snapshot);
 Object.values(snapshot.quotes||{}).forEach(requireDaily);
 if(!Array.isArray(reg.instruments)||reg.instruments.length!==next.count||new Set(reg.instruments.map(x=>x.id)).size!==next.count||Object.keys(snapshot.quotes||{}).length!==next.count||reg.instruments.some(x=>!snapshot.quotes[x.id]||!validatePoints([[snapshot.quotes[x.id].date,snapshot.quotes[x.id].close]])))throw Error('Price feed failed validation');
 if(manifest&&Date.parse(next.generated_at)<Date.parse(manifest.generated_at))throw Error('Older feed generation');
 if(register.some(item=>snapshot.quotes[item.id]?.date<quotes[item.id]?.date))throw Error('Older closing date');
 const nextKey=monthlyRevision(next.months);
 const pricesChanged=monthKey!==nextKey||manifest?.latest.sha256!==next.latest.sha256||manifest?.register.sha256!==next.register.sha256;
 const changed=pricesChanged||manifest?.events?.sha256!==next.events?.sha256;
 manifest=next;monthKey=nextKey;register=reg.instruments;quotes=snapshot.quotes;error='';lastCheck=Date.now();
 if(pricesChanged){priceEpoch++;histories.clear();}
 if(changed&&root.document&&root.CustomEvent)root.document.dispatchEvent(new root.CustomEvent('market-prices-updated'));
 }catch(e){error=e.message;}finally{loadPromise=null;paintStatus();if(manifest)mount();else{hydrate();root.MarketShareCharts?.mount();}}})();return loadPromise;}
async function history(item,from="0000-01-01",allowSaved=false){
 const key=[item.id,historyVersion(),item.history.sha256,from,allowSaved].join('|');
 if(histories.has(key))return histories.get(key);
 const generation=manifest.latest.sha256;
 const request=(async()=>{
  const months=Object.entries(manifest.months).filter(([month])=>month>=from.slice(0,7));
  const base=await read(item.history);
  requireDaily(base);
  if(base.id!==item.id||base.basis!==item.basis||!['daily','weekly','monthly'].every(k=>validatePoints(base[k])))throw Error('Historical series failed checks');
  const updates=months.map(async([month,ref])=>{
   const chunk=await read(ref,true);
   requireDaily(chunk);
   if(chunk.month!==month||!chunk.series||Object.values(chunk.series).some(p=>!validatePoints(p)||p.some(([date])=>!date.startsWith(month+'-'))))throw Error('Price updates failed checks');
   return {chunk,sha256:ref.sha256};
  });
  const available=allowSaved?(await Promise.allSettled(updates)).flatMap(r=>r.status==='fulfilled'?[r.value]:[]):await Promise.all(updates);
  const chunks=available.map(r=>r.chunk);
  const result={base,daily:mergeDaily(base,chunks,item.id)};
  if(allowSaved){
   // Attribute only exact observations contributed by a verified overlay.
   const byDate={};
   for(const {chunk,sha256} of available)for(const [date] of chunk.series[item.id]||[])byDate[date]=sha256;
   result.lineage={generation,byDate};
   if(available.length!==months.length)result.saved=true;
  }
  return result;
 })();
 histories.set(key,request);
 const evict=()=>{if(histories.get(key)===request)histories.delete(key);};
 try{const data=await request;if(data.saved)evict();return data;}
 catch(e){evict();throw e;}
}
// If a feed commits while a read is pending, re-read once under its new identity.
// After another change, fail explicitly instead of combining generations.
async function stableRead(load){
 for(let attempt=0;attempt<2;attempt++){
  const epoch=priceEpoch;
  try{const data=await load();if(epoch===priceEpoch)return data;}
  catch(e){if(epoch===priceEpoch)throw e;}
 }
 throw Error('Price history changed during the read. Please retry.');
}
function recentCloses(){return stableRead(readRecentCloses);}
async function readRecentCloses(){
 const result = new Map();
 if (!manifest) return result;
 // All listings share these immutable monthly files. A watchlist selection never becomes a request parameter.
 const months = Object.entries(manifest.months).sort(([a], [b]) => a.localeCompare(b)).slice(-12);
 const chunks = await Promise.all(months.map(async ([month, ref]) => {
  const chunk = await read(ref,true);
  requireDaily(chunk);
  if (chunk.month !== month || !chunk.series ||
      Object.values(chunk.series).some(points => !validatePoints(points) || points.some(([day]) => !day.startsWith(month+'-'))))
   throw Error('Monthly closing prices failed validation');
  return chunk.series;
 }));
 for (const chunk of chunks) {
  for (const [id, points] of Object.entries(chunk)) {
   if (!result.has(id)) result.set(id, []);
   result.get(id).push(...points);
  }
 }
 return result;
}
function card(symbol,opts={}){return `<section class="mp-card ${opts.compact?'mp-compact':''}" data-price-symbol="${E(symbol)}" data-price-key="${E(opts.key||symbol)}" ${opts.earnings?'data-price-earnings="true"':''} data-price-default-period="${E(opts.period||'1M')}" ${opts.indexHistory?'data-price-index-history':''} ${opts.roundPriceTable?'data-price-rounded-table':''} ${opts.showWorkspaceActions===false?'data-price-hide-workspace-actions':''} ${opts.showIssuerDetails===false?'data-price-hide-issuer-details':''} ${opts.start?`data-price-start="${E(opts.start)}"`:''} ${Number.isFinite(opts.ko)?`data-price-ko="${opts.ko}"`:''} ${Number.isFinite(opts.ki)?`data-price-ki="${opts.ki}"`:''} ${Number.isFinite(opts.strike)?`data-price-strike="${opts.strike}"`:''} ${opts.fixing>0?`data-price-fixing="${opts.fixing}"`:''} ${opts.compare?`data-price-compare="${E(opts.compare)}"`:''} aria-label="${E(symbol)} closing-price chart"><p class="mp-muted" role="status">${E(symbol)} · Loading closing prices…</p></section>${opts.earnings||opts.references?root.SIReferenceTable?.section(symbol)||'':''}`;}
function svg(lines,levels=[],events=[],opts={}){
 const points=lines.flatMap(x=>x.points);if(points.length<2)return '<p class="mp-muted">Not enough observations to draw this period.</p>';
 const dates=points.map(p=>Date.parse(p[0]+'T12:00:00Z')),vals=points.map(p=>p[1]).concat(levels.map(x=>x.value));if(opts.percent)vals.push(0);
 let min=Math.min(...vals),max=Math.max(...vals);const pad=(max-min||Math.abs(max)*.02||1)*.12;min-=pad;max+=pad;
 const width=Math.max(280,Math.min(opts.maxWidth||680,Number(opts.width)||680));
 const left=width<480?52:68,right=width-30,top=30,bottom=opts.expanded?290:178,height=bottom+36,t0=Math.min(...dates),t1=Math.max(...dates);
 const x=d=>left+(Date.parse(d+'T12:00:00Z')-t0)/(t1-t0||1)*(right-left),y=v=>bottom-(v-min)/(max-min)*(bottom-top);
 const colors=opts.colors||['#2865a8','#b35d19','#12816d','#8755ae','#bd3653','#467584'];
 const markers=events.filter(e=>Date.parse(e.date+'T12:00:00Z')>=t0&&Date.parse(e.date+'T12:00:00Z')<=t1);
 const format=v=>opts.percent?pct(v):money(v);
 return `<svg class="mp-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${E(lines.map(l=>l.name).join(' and '))} historical ${E(opts.percent?'percentage change':opts.seriesLabel||'closing prices')}"><title>${E(lines.map(l=>l.name).join(' and '))}: ${E(iso(new Date(t0)))} to ${E(iso(new Date(t1)))}. ${markers.length} earnings markers. Source series; see price-basis details.</title>${[0,.5,1].map(t=>{const value=min+(max-min)*t;return `<line class="mp-grid" x1="${left}" x2="${right}" y1="${y(value)}" y2="${y(value)}"/><text x="${left-8}" y="${y(value)+4}" text-anchor="end">${value.toLocaleString('en-US',{maximumFractionDigits:1})}${opts.percent?'%':''}</text>`;}).join('')}${opts.percent?`<line class="mp-zero" x1="${left}" x2="${right}" y1="${y(0)}" y2="${y(0)}"/>`:''}${levels.map(l=>`<line class="mp-barrier" x1="${left}" x2="${right}" y1="${y(l.value)}" y2="${y(l.value)}"/><text x="${right-4}" y="${y(l.value)-5}" text-anchor="end">${E(l.label)} ${l.value}%</text>`).join('')}${markers.map((e,i)=>`<g class="mp-earnings-marker" data-earnings-date="${E(e.date)}"><title>${E(e.ticker)} earnings · ${E(day(e.date))} · ${E(e.label)} (date only)</title><line x1="${x(e.date).toFixed(2)}" x2="${x(e.date).toFixed(2)}" y1="${top}" y2="${bottom}" stroke-dasharray="2 5"/><text x="${x(e.date).toFixed(2)}" y="${i%2?27:13}" text-anchor="middle">E</text></g>`).join('')}${opts.area?`<polygon class="mp-area" fill="${colors[0]}" points="${x(lines[0].points[0][0])},${bottom} ${lines[0].points.map(p=>x(p[0])+','+y(p[1])).join(' ')} ${x(lines[0].points.at(-1)[0])},${bottom}"/>`:''}${lines.map((line,i)=>`<polyline class="mp-line mp-line-${i}" style="stroke:${colors[i%colors.length]}" points="${line.points.map(p=>x(p[0]).toFixed(2)+','+y(p[1]).toFixed(2)).join(' ')}"/>${line.points.map(p=>`<circle aria-hidden="true" class="mp-point mp-line-${i}" cx="${x(p[0]).toFixed(2)}" cy="${y(p[1]).toFixed(2)}" r="4"><title>${E(line.name)} · ${E(day(p[0]))}: ${E(format(p[1]))}</title></circle>`).join('')}`).join('')}<text class="mp-chart-date" x="${left}" y="${height-9}">${E(day(iso(new Date(t0))))}</text><text class="mp-chart-date" x="${right}" y="${height-9}" text-anchor="end">${E(day(iso(new Date(t1))))}</text></svg>`;
}
async function series(symbol,{allowSaved=false}={}){
 await refresh();
 return stableRead(async()=>{
  const item=resolve(symbol);
  if(!item)throw Error('This exact listing is not available in the shared price feed.');
  const quote=quotes[item.id];
  const prices=await history(item,'0000-01-01',allowSaved);
  return {item,quote,...prices,...(allowSaved&&error?{saved:true}:{})};
 });
}
async function earnings(){if(!manifest?.events)return [];const data=await read(manifest.events);if(data.schema_version!==1||!Array.isArray(data.events)||data.events.some(e=>!resolve(e.ticker)||!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||!sourceUrl(e.source_url)||e.timing!=='date_only'))throw Error('Earnings dates failed validation');return data.events;}
function status(q){
 if(q.status==='source_unverified')return 'Source identity could not be verified; retained close.';
 if(q.status==='basis_review')return 'History needs reconciliation; retained close.';
 if(q.status==='fetch_failed')return 'Refresh failed; retained close.';
 if(q.status==='provider_lag')return 'Provider returned an older window; retained close.';
 const age=Math.floor((Date.now()-Date.parse(q.date+'T23:59:59Z'))/86400000);
 if(age>7)return `Last observation is ${age} days old.`;
 return q.status==='manual_source'?'Source awaits a new verified upload.':'Daily closing price';
}
async function paint(el){const symbol=el.dataset.priceSymbol,item=resolve(symbol)||root.BOSEquity?.itemFor(symbol),version=feedVersion()+'|'+siRevision;const key=el.dataset.priceKey,period=preferences.get(key)||el.dataset.priceDefaultPeriod||'1M';if(el.dataset.priceVersion===version+'|'+period)return;el.dataset.priceVersion=version+'|'+period;
 if(!item){el.innerHTML=`<p class="mp-muted"><b>${E(symbol)}</b> · ${manifest?'This exact listing is not in the price feed. No substitute listing is used.':E(error||'Loading closing prices…')}</p>`;return;}
 const showIssuerDetails=!el.hasAttribute('data-price-hide-issuer-details');
 const indexHistory=el.hasAttribute('data-price-index-history');
 const q=quotes[item.id];if(!q){el.innerHTML=currentHeader(item,showIssuerDetails)+'<p class="mp-warning">Historical feed unavailable. No historical values or returns have been inferred.</p>';return;}try{const {base,daily}=await history(item,el.dataset.priceStart||daysAgo(q.date,periods[period]));if(!el.isConnected)return;const start=el.dataset.priceStart||'',fixing=Number(el.dataset.priceFixing)||0,ko=el.hasAttribute('data-price-ko')?Number(el.dataset.priceKo):null;const movementData=start&&start<=q.date?movement(daily,start,q.close,ko,fixing):null;const from=start||daysAgo(q.date,periods[period]);let points=start?daily.filter(p=>p[0]>=start&&p[0]<=q.date):selectPoints(base,daily,from,q.date);const baseline=movementData?.base;
 let lines=[{name:item.ticker,points:baseline?points.map(p=>[p[0],p[1]/baseline*100]):points}],note=baseline?'Reference = 100 · indicative share level':item.unit;
 const compare=resolve(el.dataset.priceCompare);if(compare){const other=await history(compare,from),otherQuote=quotes[compare.id],otherPoints=selectPoints(other.base,other.daily,from,otherQuote.date),common=points.find(p=>otherPoints.some(v=>v[0]===p[0]));if(common){const otherBase=otherPoints.find(p=>p[0]===common[0])[1];lines=[{name:item.ticker,points:points.filter(p=>p[0]>=common[0]).map(p=>[p[0],100*p[1]/common[1]])},{name:compare.ticker,points:otherPoints.filter(p=>p[0]>=common[0]).map(p=>[p[0],100*p[1]/otherBase])}];note=`${item.ticker} / ${compare.ticker} · common start = 100 · local-currency price change, no FX conversion`;}else note+=' · Comparison unavailable: no common observation date';}
 const showClose=el.hasAttribute('data-price-rounded-table')&&root.FinancialDisplay?root.FinancialDisplay.quote:money;
 const shown=lines[0].points;const change=start?movementData?.change:shown.length>1?(shown.at(-1)[1]/shown[0][1]-1)*100:null;
 const levels=baseline?['ko','strike','ki'].filter(k=>el.hasAttribute('data-price-'+k)).map(k=>({label:k.toUpperCase()+' reference',value:Number(el.dataset['price'+k[0].toUpperCase()+k.slice(1)])})):[];
 let chartEvents=[],eventError='';if(el.dataset.priceEarnings){try{chartEvents=(await earnings()).filter(e=>resolve(e.ticker)?.id===item.id&&e.date>=from&&e.date<=q.date);}catch{eventError='Earnings markers unavailable; prices remain available.';}}
 if(!el.isConnected||el.dataset.priceVersion!==version+'|'+period)return;
 const openValues=indexHistory&&el.querySelector('.mp-values')?.open;
 const restorePeriodFocus=indexHistory&&el.contains(root.document.activeElement)&&root.document.activeElement.matches('[data-price-period]');
 const plotOptions=indexHistory?{area:true,colors:['#235d91'],expanded:true,width:el.clientWidth,maxWidth:1150,seriesLabel:item.unit}:{area:el.classList.contains('mp-compact'),colors:el.classList.contains('mp-compact')?[change<0?'#a63d46':'#16704c']:undefined};
 const heading=indexHistory?`<div class="mp-quote"><div><strong>Latest close</strong><br><span>${E(day(q.date))} · ${E(item.provider)}</span></div><b>${money(q.close,2)} <small>${E(item.unit)}</small></b></div>`:currentHeader(item,showIssuerDetails);
 el.innerHTML=`${heading}<div class="mp-caption">${indexHistory?'':`<span>Historical close · ${money(q.close)} · ${E(day(q.date))}</span>`}<span class="${change<0?'mp-down':'mp-up'}">${pct(change)} ${start?'since reference date':(el.classList.contains('mp-compact')?'over '+period:'in shown period')}</span></div><p class="mp-status">${E(status(q))}${error?' · Feed unavailable; showing previously loaded prices.':''}</p>${start?`<p class="mp-muted">Reference date: ${E(day(start))}${movementData?' · '+(movementData.fixing?'Your initial fixing: ':'Reference-date close: ')+money(movementData.base):' · Exact daily reference close unavailable.'}</p>${movementData&&ko!==null?`<p class="mp-distance"><b>${movementData.level.toFixed(2)}% of reference</b> · ${Math.abs(movementData.koDistance).toFixed(2)} percentage points ${movementData.koDistance<0?'below':'above'} rounded KO (${ko}%).</p>`:''}`:`<div class="mp-periods" role="group" aria-label="${E(item.ticker)} chart period">${Object.keys(periods).map(p=>`<button type="button" data-price-period="${p}" aria-pressed="${p===period}">${p}</button>`).join('')}</div>`}${indexHistory?'':`<p class="mp-muted">${E(note)} · Chart and performance use the unchanged historical feed.</p>`}${lines.length>1?`<div class="mp-legend">${lines.map((line,i)=>`<span class="mp-legend-${i}">${E(line.name)}</span>`).join('')}</div>`:''}${svg(lines,levels,chartEvents,plotOptions)}${el.dataset.priceEarnings?(eventError?`<p class="mp-warning">${E(eventError)}</p>`:root.MarketShareCharts?.eventDetails(chartEvents)||''):''}${start&&!movementData?'<p class="mp-warning">KO distance unavailable without an exact reference close or your verified fixing.</p>':''}<div class="mp-foot">${el.hasAttribute('data-price-hide-workspace-actions')?'':`<button type="button" data-price-expand="${E(item.ticker)}">Expand chart</button><button type="button" data-price-open="${E(item.ticker)}">Open shared history</button>`}${sourceUrl(item.history_url)?`<a href="${E(sourceUrl(item.history_url))}" target="_blank" rel="noopener noreferrer">Price source ↗</a>`:''}</div>${el.dataset.priceEarnings?'':`<details class="mp-values"${openValues?' open':''}><summary>Dates, values &amp; price basis</summary><p>${E(priceBasis(item))} ${E(base.period_note)} ${start?'Source-date close is a proxy for the unavailable issuer initial fixing. Rounded levels do not establish a knockout, knock-in or payoff.':''}</p><div class="mp-table-scroll" tabindex="0"${indexHistory?' role="region" aria-label="S&amp;P 500 closing values"':''}><table><caption>${E(item.ticker)} · ${E(item.unit)}</caption><thead><tr><th scope="col">Date</th><th scope="col">Close</th></tr></thead><tbody>${points.map(p=>`<tr><td>${E(p[0])}</td><td title="${E(p[1])}" data-tc-value="${E(p[1])}">${showClose(p[1])}</td></tr>`).join('')}</tbody></table></div></details>`}`;
 if(restorePeriodFocus)el.querySelector('[data-price-period][aria-pressed=true]')?.focus({preventScroll:true});
 if(el.closest('.mp-dashboard')){el.dataset.performance=Number.isFinite(change)?String(change):'';el.style.setProperty('--mp-performance',change<0?'#a63d46':'#16704c');el.style.setProperty('--mp-performance-bg',`hsl(${change<0?5:145} 38% ${97-Math.min(Math.abs(change||0),30)/30*13}%)`);rankDashboard();}
 }catch(e){if(!el.isConnected||el.dataset.priceVersion!==version+'|'+period)return;el.innerHTML=`${currentHeader(item,showIssuerDetails)}<p class="mp-warning">${E(item.ticker)} · ${E(e.message)}. No chart values have been inferred.</p>`;delete el.dataset.priceVersion;}}
async function comparisonRows(symbols){
 await refresh();return stableRead(async()=>{
  const rows={};
  await Promise.all(symbols.map(async symbol=>{
   const item=resolve(symbol)||root.BOSEquity?.itemFor(symbol);if(!item)return;
   const q=quotes[item.id];let values={value:null,date:q?.date||null,points:[],dailyPoints:[],reason:'Historical data unavailable; selected price is separate.'};
   if(q)try{const value=await history(item);values={value:q.close,date:q.date,points:selectPoints(value.base,value.daily,'0000-01-01',q.date),dailyPoints:value.daily,reason:null};}catch{}
   rows[symbol]={...values,unit:item.currency,currency:item.currency,source:sourceUrl(item.history_url),sharedClose:true,preferredQuote:currentQuote(item),basis:priceBasis(item)+(q?' '+status(q):''),returns:[],adjusted:null};
  }));return rows;
 });
}
function rankDashboard(){const cards=[...root.document.querySelectorAll('.mp-dashboard [data-price-symbol]')],ranked=cards.filter(c=>c.dataset.performance!==''&&Number.isFinite(Number(c.dataset.performance))).sort((a,b)=>Number(b.dataset.performance)-Number(a.dataset.performance));cards.forEach(c=>c.querySelector('.mp-performance-rank')?.remove());ranked.forEach((c,i)=>{const badge=root.document.createElement('span');badge.className='mp-performance-rank';badge.textContent=(i===0?'▲ Best · ':i===ranked.length-1?'▼ Worst · ':'')+'Rank '+(i+1)+' / '+ranked.length+' · '+dashboardPeriod;c.querySelector('.mp-caption')?.after(badge);});}
function dashboard(){return `<section class="card section mp-dashboard"><div class="section-title"><div><h2>Market watchlist</h2><p data-price-status>Daily closes · shared with history, earnings and SI</p><p class="mp-muted">Green = gain · red = loss · stronger shading = larger price move. Ranking uses the same selected period; dates remain on every chart.</p></div><a class="button ghost" href="#history/shares" data-view="history/shares">All shares &amp; history</a></div><div class="mp-dashboard-controls" role="group" aria-label="Period for every overview share chart">${['1M','3M','6M','1Y','5Y'].map(p=>`<button data-price-dashboard-period="${p}" aria-pressed="${p===dashboardPeriod}">${p}</button>`).join('')}</div><div class="mp-dashboard-grid">${['AAPL','MSFT','NVDA','GOOGL','TSM','D05.SI'].map(t=>card(t,{compact:true,key:'overview-'+t,period:dashboardPeriod})).join('')}</div></section>`;}
function options(current,blank=false){return(blank?'<option value="">No comparison</option>':'')+register.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(x=>`<option value="${E(x.ticker)}" ${x.ticker===current?'selected':''}>${E(x.name)} [${E(x.ticker)}] · ${E(x.currency)}</option>`).join('');}
function historyPanel(){if(root.MarketShareCharts)return root.MarketShareCharts.panel();return `<section class="card section mp-history" id="mp-history"><div class="section-title"><div><h2>Share prices &amp; historical charts</h2><p data-price-status>Daily closes · one shared price history</p></div><button class="button ghost" data-price-refresh>Check for price update</button></div><div class="mp-selectors"><label>Share, ETF or index<select data-price-select>${options(selected)}</select></label><label>Compare price movement<select data-price-compare-select>${options(comparison,true)}</select></label></div><div id="mp-history-chart">${card(selected,{key:'history',compare:comparison})}</div><p class="mp-muted">All prices retain their listing currency and actual available date. Older baseline observations use weekly/monthly period labels. New daily observations are retained.</p></section>`;}
function siPanel(){return '<section class="card section mp-si" id="mp-si"><h3>Track SI underlying shares</h3><p>Choose a source record or use its “Track shares” button. See share performance and distance to rounded reference levels.</p><div id="mp-si-controls"></div><p id="mp-si-summary" class="mp-distance" role="status"></p><div id="mp-si-charts"></div></section>';}
async function siSummary(record){const target=root.document.getElementById('mp-si-summary'),revision=siRevision,feedVersion=priceEpoch;if(!target)return;target.textContent='';if(!record||!siDate||!manifest)return;const values=await Promise.all(record.shares.map(async symbol=>{const item=resolve(symbol);if(!item)return null;try{const q=quotes[item.id];if(siDate>q.date)return null;const data=await history(item,siDate),result=movement(data.daily,siDate,q.close,record.ko_pct,siFixings[symbol]);return result?{symbol,date:q.date,...result}:null;}catch{return null;}}));if(revision!==siRevision||feedVersion!==priceEpoch||!target.isConnected)return;const available=values.filter(Boolean);if(available.length!==record.shares.length){target.textContent=available.length+' of '+record.shares.length+' legs available. A complete basket comparison is unavailable.';return;}const worst=available.reduce((a,b)=>a.level<b.level?a:b);target.textContent='Lowest underlying level: '+worst.symbol+' at '+worst.level.toFixed(2)+'% of reference ('+pct(worst.change)+'), close '+day(worst.date)+'. All '+available.length+' legs have reference data.'+(new Set(available.map(x=>x.date)).size>1?' Latest closes have different session dates; compare their dates before interpreting the basket.':'')+' This is share performance, not the SI product return.';}
function renderSI(){const target=root.document?.getElementById('mp-si-controls');if(!target)return;const records=root.MarketSI?.records?.()||[],record=records.find(x=>x.reference===siRef);target.innerHTML=`<div class="mp-selectors"><label>Historical source record<select data-price-si-record><option value="">Choose a record</option>${records.map(x=>`<option value="${x.reference}" ${x.reference===siRef?'selected':''}>${x.reference} · ${E(x.shares.join(' / '))} · ${E(x.source_date||"Date not shown")}</option>`).join('')}</select></label><label>Reference date<input type="date" data-price-si-date value="${E(siDate)}" ${record?'':'disabled'}></label></div>${record?`<p class="mp-warning">Indicative share tracking only. The source terms are rounded and unverified. Reference-date closing prices are not issuer initial fixings. Actual observation schedules and product outcomes are unavailable.</p><details><summary>Use your verified initial fixings (optional)</summary><p>Leave blank to use the exact reference-date close. Enter each fixing in that listing’s currency and on a basis compatible with the displayed price history. Inputs stay in this open page; they are not uploaded or automatically saved.</p><div class="mp-selectors">${record.shares.map(t=>`<label>${E(t)} initial fixing<input type="number" min="0" step="any" data-price-fixing-for="${E(t)}" value="${siFixings[t]||''}" placeholder="Reference close"></label>`).join('')}</div><button type="button" class="button ghost" data-price-apply-fixings>Apply initial fixings</button></details>`:''}`;
 paintSICharts(record);}
function paintSICharts(record=root.MarketSI?.records?.().find(x=>x.reference===siRef)){const charts=root.document.getElementById('mp-si-charts');charts.innerHTML=record&&/^\d{4}-\d{2}-\d{2}$/.test(siDate)?`<div class="mp-si-grid">${record.shares.map(t=>card(t,{key:'si-'+t,start:siDate,ko:record.ko_pct,ki:record.ki_pct,strike:record.strike_pct,fixing:siFixings[t]})).join('')}</div>`:(record?'<p class="mp-warning">Choose a valid reference date.</p>':'');hydrate();siSummary(record);}
function paintStatus(){for(const node of root.document?.querySelectorAll('[data-price-status]')||[])node.textContent=error?(manifest?'Feed check failed · retaining loaded closes':'Closing-price feed unavailable'):manifest?`${manifest.count} instruments · daily closes · feed checked ${new Date(manifest.generated_at).toLocaleString('en-GB',{timeZone:'Asia/Singapore',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})} SGT`:'Loading shared closing prices…';}
function hydrate(){if(!root.document)return;for(const node of root.document.querySelectorAll('[data-price-symbol]'))paint(node);}
function mount(){paintStatus();if(!manifest){refresh();return;}const selector=root.document.querySelector('[data-price-select]');if(selector&&selector.dataset.registerVersion!==manifest.register.sha256){selector.dataset.registerVersion=manifest.register.sha256;selector.innerHTML=options(selected);const compare=root.document.querySelector('[data-price-compare-select]');if(compare)compare.innerHTML=options(comparison,true);}if(root.document.getElementById('mp-si-controls')&&!root.document.querySelector('[data-price-si-record]'))renderSI();else if(root.document.getElementById('mp-si-controls'))siSummary(root.MarketSI?.records?.().find(x=>x.reference===siRef));hydrate();root.MarketShareCharts?.mount();}
if(root.document&&!root.document.currentScript?.hasAttribute('data-price-render-only')){root.document.addEventListener('share-static-updated',()=>{mount();if(root.CustomEvent)root.document.dispatchEvent(new root.CustomEvent('market-prices-updated'));});root.document.addEventListener('click',e=>{const b=e.target.closest('[data-price-dashboard-period]');if(!b)return;dashboardPeriod=b.dataset.priceDashboardPeriod;root.document.querySelectorAll('[data-price-dashboard-period]').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));root.document.querySelectorAll('.mp-dashboard [data-price-symbol]').forEach(c=>{preferences.set(c.dataset.priceKey,dashboardPeriod);delete c.dataset.priceVersion;delete c.dataset.performance;paint(c);});});root.document.addEventListener('bos-equity-updated',()=>{mount();if(root.CustomEvent)root.document.dispatchEvent(new root.CustomEvent('market-prices-updated'));});root.document.addEventListener('click',e=>{const period=e.target.closest('[data-price-period]');if(period){const el=period.closest('[data-price-symbol]');preferences.set(el.dataset.priceKey,period.dataset.pricePeriod);paint(el);}const open=e.target.closest('[data-price-open]');if(open){selected=open.dataset.priceOpen;comparison='';root.MarketShareCharts?.select(selected);if(root.location.hash==='#history/shares'){const el=root.document.getElementById('mp-history');if(el)el.outerHTML=historyPanel();mount();}else root.location.hash='history/shares';}if(e.target.closest('[data-price-apply-fixings]')){for(const input of root.document.querySelectorAll('[data-price-fixing-for]')){const v=Number(input.value);siFixings[input.dataset.priceFixingFor]=Number.isFinite(v)&&v>0?v:0;}siRevision++;paintSICharts();}if(e.target.closest('[data-price-refresh]'))refresh(true);const track=e.target.closest('[data-si-track]');if(track){const record=root.MarketSI?.records().find(x=>x.reference===track.dataset.siTrack);if(record){siRef=record.reference;siDate=record.source_date;siFixings={};siRevision++;renderSI();root.document.getElementById('mp-si')?.scrollIntoView({behavior:'smooth',block:'start'});}}});
 root.document.addEventListener('change',e=>{if(e.target.matches('[data-price-select],[data-price-compare-select]')){if(e.target.matches('[data-price-select]'))selected=e.target.value;else comparison=e.target.value;root.document.getElementById('mp-history-chart').innerHTML=card(selected,{key:'history',compare:comparison});hydrate();}if(e.target.matches('[data-price-si-record]')){siRef=e.target.value;siDate=root.MarketSI?.records().find(x=>x.reference===siRef)?.source_date||'';siFixings={};siRevision++;renderSI();}if(e.target.matches('[data-price-si-date]')){siDate=e.target.value;siRevision++;renderSI();}if(e.target.matches('[data-price-fixing-for]')){const v=Number(e.target.value);siFixings[e.target.dataset.priceFixingFor]=Number.isFinite(v)&&v>0?v:0;siRevision++;paintSICharts();}});
 root.document.addEventListener('visibilitychange',()=>{if(!root.document.hidden)refresh();});root.setInterval(()=>{if(!root.document.hidden)refresh();},300000);
 // Earnings filtering renders independently; the observer hydrates new slots only.
 let queued=false;const observe=()=>{const view=root.document.getElementById('view');if(view&&root.MutationObserver)new root.MutationObserver(records=>{if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('[data-price-symbol]')||n.querySelector?.('[data-price-symbol]'))))&&!queued){queued=true;queueMicrotask(()=>{queued=false;hydrate();});}}).observe(view,{childList:true,subtree:true});};if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',observe);else observe();}
function monthlyRevision(months){
 if(!months||typeof months!=='object'||Array.isArray(months))throw Error('Invalid monthly price register');
 return Object.keys(months).sort().map(month=>{
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Invalid price month');
  validateRef(months[month]);
  return month+':'+months[month].sha256;
 }).join(',');
}
function historyVersion(){return [manifest?.latest.sha256,manifest?.register.sha256,monthKey].join('|');}
// Cross-Asset and Saved Pricing read slot 3 for errors. Append new fields.
function feedVersion(){
 return [manifest?.latest.sha256,manifest?.register.sha256,manifest?.events?.sha256,error,
  root.BOSEquity?.version()||'',root.ShareStaticData?.version()||'',monthKey].join('|');
}
function snapshot(){
 return {schema:1,generation:manifest?.latest.sha256||null,register:manifest?.register.sha256||null,
   generated:manifest?.generated_at||null,count:register.length,error:error||null,
   revisions:Object.fromEntries(Object.entries(manifest?.months||{}).map(([m,r])=>[m,r.sha256]))};
}
const api={snapshot,series,earnings,rawQuote,currentQuote,currentDetails,instruments:()=>register.slice(),historyVersion,version:feedVersion,quoteStatus:status,displayUnit,comparisonRows,card,dashboard,historyPanel,siPanel,mount,refresh,resolve,sourceUrl,priceBasis,validatePoints,movement,mergeDaily,selectPoints,svg,recentCloses};root.MarketPrices=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
