/* A read-only research view over the public SI/market data contracts.
   Never exposes private draft data or treats historical returns as options IV. */
(function(root){
'use strict';
const H=[30,60,90,120,150,180,210,240,270,300,330,360,365];
const sessionCount=d=>Math.min(252,Math.round(d/30*21));
const ISO=/^\d{4}-\d{2}-\d{2}$/;
const validDate=d=>typeof d==='string'&&ISO.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const number=x=>typeof x==='number'&&Number.isFinite(x);
const URLROOT=root.MarketData?.url('prices').replace(/manifest\.json$/,'')||'https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/';
const UST='https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve';
const dateGap=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
const median=(a)=>{const x=[...a].sort((u,v)=>u-v);return x.length?x[Math.floor(x.length/2)]:null;};
const safeUrl=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return ''}};
function rvHistory(points){
 const windows=H.map(days=>sessionCount(days)),out=[],returns=[];
 for(let i=0;i<points.length;i++){
  const [date,close]=points[i];
  if(i){const [pdate,pclose]=points[i-1];returns.push(dateGap(pdate,date)>10?null:Math.log(close/pclose));}
  const rv=windows.map(n=>{
   if(i<n)return null;
   const a=returns.slice(i-n,i); if(a.some(x=>x===null||!number(x)))return null;
   const mean=a.reduce((s,v)=>s+v,0)/n; return 100*Math.sqrt(252*a.reduce((s,v)=>s+(v-mean)**2,0)/(n-1));
  });out.push({date,close,rv});
 }
 return out;
}
function csvCell(x){if(x===undefined||x===null)return '';if(typeof x==='number')return number(x)?String(x):'';let s=String(x);if(/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
function csv(rows){return rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n'}
function pickIv(ticker,ccy,payloads){
 if(root.MarketData)return root.MarketData.options(ticker,ccy,payloads);
 const found=new Map(),sources=new Map();
 for(const payload of payloads){
  if(payload?.schema_version!==1||!Array.isArray(payload.series))continue;
  for(const e of payload.series){
   if(e.ticker!==ticker||e.currency!==ccy||!Array.isArray(e.rows)||!safeUrl(e.source_url)||typeof e.source!=='string')continue;
   const tenors=e.days===60?[60]:[30,90,180];
   for(const row of e.rows){
    if(!Array.isArray(row)||row.length!==tenors.length+1||!validDate(row[0]))continue;
    for(let i=0;i<tenors.length;i++){const v=row[i+1],d=tenors[i];if(!positive(v))continue;
     const a=found.get(row[0])||{};
     // Sources are ordered most current first. Earlier archives fill only missing observations.
     if(a[d]===undefined){a[d]=v;found.set(row[0],a);sources.set(row[0]+'|'+d,safeUrl(e.source_url));}
    }
   }
  }
 }
 return {byDate:found,sources};
}
function deriveRateRow(date,known){
 const values=[],basis=[];
 const m=Object.keys(known).map(Number).filter(k=>k>=1&&k<=12&&number(known[k])).sort((a,b)=>a-b);
 for(let i=1;i<=12;i++){
  if(number(known[i])){values.push(known[i]);basis.push('Observed');continue;}
  const lo=m.filter(k=>k<i).at(-1),hi=m.find(k=>k>i);
  if(lo===undefined||hi===undefined){values.push(null);basis.push('Unavailable');}
  else{values.push(known[lo]+(known[hi]-known[lo])*(i-lo)/(hi-lo));basis.push('Interpolated '+lo+'M–'+hi+'M');}
 }return {date,values,basis};
}
function publicReferences(hist,watch,html){
 let rows=[];
 for(const x of hist?.rows||[]){if(!Array.isArray(x.shares)||!x.shares.length)continue;rows.push({shares:x.shares,date:validDate(x.source_date)?x.source_date:'',currency:x.currency,tenor:x.tenor_source_value,tenorBasis:x.tenor_unit||hist.tenor_unit,coupon:x.coupon_pct,couponBasis:x.coupon_basis||hist.coupon_basis,strike:x.strike_pct,ko:x.ko_pct,ki:x.ki_pct,step:hist.ko_step_down_pp?.[x.reference],memory:null,kiType:null,settlement:null,source:'Rounded historical reference',review:x.additional_review?'Review':'',url:'data/si-pricing-reference.json'});}
 if(watch?.publicationApproved===true&&validDate(watch.quoteDate))for(const x of watch.rows||[]){if(!Array.isArray(x.basket)||!x.basket.length)continue;rows.push({shares:x.basket,date:watch.quoteDate,currency:x.currency,tenor:x.months,tenorBasis:'months',coupon:x.coupon,couponBasis:'unconfirmed',strike:x.strike,ko:x.ko,ki:x.ki,step:x.step,memory:x.memory,kiType:x.kiType,settlement:x.settleDays,source:'Public watchlist snapshot',review:'',url:'si-beta2.html#watchlist-2'});}
 if(html&&typeof DOMParser!=='undefined'){const doc=new DOMParser().parseFromString(html,'text/html'),section=doc.querySelector('#si-pricing-29-dec');if(section){
  // Date and common terms are the labelled 29 Dec public shortlist, not private creator records.
  const insert=(shares,a,comparison=false)=>{if(!shares.length||a.length<5||!number(a[0])||!number(a[1])||!number(a[2])||!number(a[3]))return;const row={shares,date:'2026-12-29',currency:'USD',tenor:11,tenorBasis:'months',coupon:a[0],couponBasis:'unconfirmed',strike:a[1],ko:a[2],ki:a[3],step:3,memory:true,kiType:'European',settlement:a[4],source:comparison?'Public comparison table':'Public 29 Dec shortlist',review:'',url:'si-beta2.html#si-pricing-29-dec'};if(!comparison||!rows.some(r=>r.date===row.date&&JSON.stringify(r.shares)===JSON.stringify(shares)&&['coupon','strike','ko','ki','settlement'].every(k=>r[k]===row[k])))rows.push(row);};
  for(const t of section.querySelectorAll('details.fcn29-detail')){const shares=[...t.querySelectorAll('summary abbr')].map(x=>x.textContent.trim());for(const row of t.querySelectorAll('tbody tr'))insert(shares,[...row.querySelectorAll('td')].slice(0,5).map(x=>parseFloat(x.textContent)));}
  const comp=section.querySelector('#si29-two-stock table');
  for(const row of comp?.querySelectorAll('tbody tr')||[]){const a=[...row.querySelectorAll('td')].map(x=>x.textContent.trim());if(a.length!==5)continue;const settle=parseInt((a[4].split('·')[1]||'').trim());for(let i=2;i<4;i++)insert(i===2?['NVDA','TSM']:['NVDA','TSM','BABA'],[parseFloat(a[0]),parseFloat(a[i]),parseFloat(a[1]),100,settle],true);}
 }}return rows;
}
if(typeof module!=='undefined'){module.exports={H,sessionCount,rvHistory,pickIv,deriveRateRow,publicReferences,csv};return;}
const d=root.document,$=id=>d.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,dp=1)=>number(x)?x.toLocaleString('en-SG',{maximumFractionDigits:dp}):'—';
const price=x=>fmt(x,number(x)?x>=20?1:x>=1?2:4:2);
const pct=x=>number(x)?fmt(x,1)+'%':'—';
const set=(id,x)=>{$(id).textContent=x;};
const status=(x,isError=false)=>{set('status',x);$('status').classList.toggle('error',isError);};
const json=async url=>{const r=await (globalThis.MarketData?.request||fetch)(url,{cache:'no-cache',signal:root.AbortSignal?.timeout?.(20000)});if(!r.ok)throw Error('Unavailable: '+url);return r.json();};
const txt=async url=>{const r=await (globalThis.MarketData?.request||fetch)(url,{cache:'no-cache',signal:root.AbortSignal?.timeout?.(20000)});if(!r.ok)throw Error('Unavailable: '+url);return r.text();};
const dl=(filename,data)=>{const a=d.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);};
let quotes=[],universe=[],ivPayloads=[],openSeed=null,rateRows=[],curr=null,revision=0,busy=false;
let statementsIndex=null,epsArchive=null,datasets=new Map();
let sourceRequest=0,priceKey=null;
const historyKey=()=>root.MarketPrices.historyVersion?.()??root.MarketPrices.version?.();
function checkExport(key){
 if(key!==historyKey())throw Error('Price history changed. Export again using the updated rows.');
}
const dateparts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
const end=['year','month','day'].map(t=>dateparts.find(p=>p.type===t).value).join('-'),start=String(Number(end.slice(0,4))-5)+end.slice(4);
$('date-from').value=start;$('date-to').value=end;
const range=()=>[$('date-from').value||start,$('date-to').value||end];
function inRange(date){const [from,to]=range();return date>=from&&date<=to}
const settle=async p=>Promise.allSettled(p).then(a=>a.map(r=>r.status==='fulfilled'?r.value:null));
async function loadSources(force=false){
 const request=++sourceRequest;
 revision++;priceKey=null;
 $('ticker').disabled=true;$('download-joined').disabled=true;
 status('Checking shared market archives…');datasets.clear();curr=null;$('download-equity').disabled=true;$('download-all').disabled=true;
 const [hist,watch,html,liveIv,live60,seed60,reviewed,seed,idx,events]=await settle([
 json('data/si-pricing-reference.json'),json('data/si-beta2-watchlist2.json'),txt('si-beta2.html'),
 json(URLROOT+'updates/equity-iv.json'),json(URLROOT+'updates/equity-iv-60.json'),json('data/equity-iv-60.json'),json('data/nvda-reviewed-iv.json'),json('tools/accumulator-trade-market.json'),json('data/historical-statements/index.json'),json('data/fcn-research-eps-events.json'),root.MarketPrices.refresh(force)
 ]);
 if(request!==sourceRequest)return;
 priceKey=historyKey();datasets.clear();
 quotes=publicReferences(hist,watch,html);statementsIndex=idx;epsArchive=events?.schema_version===1?events:null;
 openSeed=seed?.ticker==='NVDA'&&seed?.currency==='USD'?seed:null;
 ivPayloads=root.MarketData?[...root.MarketData.ivOrder(liveIv,reviewed,null),live60,seed60]:[liveIv,live60,seed60,reviewed];
 if(root.MarketData)ivPayloads.push(root.MarketData.ivSeed(openSeed));
 else if(openSeed&&Array.isArray(openSeed.iv30))ivPayloads.push({schema_version:1,series:[{ticker:'NVDA',currency:'USD',source:'AlphaQuery mean options IV',source_url:'https://www.alphaquery.com/stock/NVDA/volatility-option-statistics/30-day/iv-mean',rows:openSeed.iv30.map(([date,v])=>[date,v,null,null])}]});
 const count=new Map(); for(const q of quotes)for(const s of q.shares)count.set(s,(count.get(s)||0)+1);
 universe=[...count].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const prior=$('ticker').value;$('ticker').replaceChildren();
 for(const [code,n] of universe){const item=root.MarketPrices.resolve(code),o=d.createElement('option');o.value=code;o.textContent=code+' · '+(item?.name||'price mapping unavailable')+' · '+n+' quotes';$('ticker').append(o);}
 $('ticker').value=universe.some(([s])=>s===prior)?prior:universe.some(([s])=>s==='NVDA')?'NVDA':universe[0]?.[0]||'';
 $('ticker').disabled=!universe.length;$('download-all').disabled=!universe.some(([s])=>root.MarketPrices.resolve(s));
 $('download-quotes').disabled=!quotes.length;$('download-joined').disabled=!quotes.length;
 set('universe-count',universe.length||'—');const mapped=universe.filter(([s])=>root.MarketPrices.resolve(s)).length;set('mapped-count',mapped+' mapped in shared closes; '+(universe.length-mapped)+' unmapped');
 set('feed-label',quotes.length+' pricing references · '+root.MarketPrices.instruments().length+' price-register instruments');
 renderQuotes(); await Promise.all([loadSelected(),loadRates()]);
}
async function getEps(item){
 // Preserve issuer-level filing metadata, never assume per-share currency equals quote currency.
 const id=statementsIndex?.listings?.[item.ticker];if(!id||!/^[a-zA-Z0-9-]+$/.test(id))return [];
 const s=await json('data/historical-statements/'+id+'.json').catch(()=>null),map=new Map();
 for(const period of s?.quarterly?.income||[]){
  if(!validDate(period.end)||!validDate(period.filed)||period.filed<period.end||!safeUrl(period.url))continue;
  const r=period.rows?.filter(v=>Array.isArray(v)&&typeof v[1]==='string'&&/diluted/i.test(v[1])&&/(per.share|\beps\b)/i.test(v[1])&&number(v[2]));
  if(r?.length!==1)continue;
  const x={end:period.end,filed:period.filed,eps:r[0][2],unit:r[0][3]||'per share',basis:period.basis||'Reported filing line',url:safeUrl(period.url)};
  if(item.ticker==='TSM'){
   if(id!=='tsm'||r[0][3]!=='per share'||!period.rows.some(v=>v[1]==='Revenue'&&v[3]==='TWD')||
      !x.url.startsWith('https://investor.tsmc.com/'))continue;
   Object.assign(x,{id:'2330',exchange:'TWSE',currency:'TWD',unit:'TWD per ordinary share',shareBasis:'issuer diluted ordinary'});
  }
  // SEC primary source review: Q3 2026 ASML 383.5 is diluted weighted-average shares in millions, not EPS.
  if(id==='asml'&&period.end==='2026-09-27'){x.eps=12.93;x.unit='EUR per ordinary share';x.basis='Reported diluted EPS: EUR per ordinary share (SEC filing verified)';x.url='https://www.sec.gov/Archives/edgar/data/937966/000162828026065813/financial_statementsxusx.htm';}
  const k=x.end+'|'+x.filed;if(!map.has(k))map.set(k,x);
 }
 return [...map.values()].sort((a,b)=>a.filed.localeCompare(b.filed)||a.end.localeCompare(b.end));
}
function openPoints(item,points){const map=new Map();if(item.ticker==='NVDA'&&item.currency==='USD'&&openSeed)for(const r of openSeed.prices||[]){if(!validDate(r[0])||!positive(r[1])||!positive(r[2]))continue;map.set(r[0],r);}
 return map;
}
function reviewedEvents(code,item,points){
 return item.ticker===code&&root.MarketData?root.MarketData.events(epsArchive,item,points):[];
}
function earningsAt(data,date,close){
 if(!root.MarketData||!data||!epsArchive)return {value:null,reason:'EPS review unavailable'};
 return root.MarketData.assessment(data.reviewed,epsArchive.as_of,date,close);
}
function valuation(data,date,close){return earningsAt(data,date,close).value;}
async function makeDataset(code){
 if(datasets.has(code))return datasets.get(code);
 const p=(async()=>{const obs=await root.MarketPrices.series(code,{allowSaved:true}),item=obs.item;
  const points=obs.daily.filter(r=>validDate(r[0])&&positive(r[1]));
  if(!points.length)throw Error('No daily close observations for '+code);
  const iv=pickIv(item.ticker,item.currency,ivPayloads),open=openPoints(item,points),eps=await getEps(item);
  const reviewed=reviewedEvents(code,item,points);
  const rows=rvHistory(points).map(r=>{const o=open.get(r.date);const match=o&&Math.abs(o[2]-r.close)<=Math.max(.01,Math.abs(r.close)*.0005);return {...r,open:match?o[1]:null,iv:iv.byDate.get(r.date)||{}};});
  const adr=item.ticker==='TSM';
  const ordinary=adr?root.MarketData?.ordinaryQuarters?.(epsArchive,item,eps)||[]:[];
  const primary=root.MarketData?.quarters(adr?[]:eps,reviewed,item)??(adr?[]:eps);
  return {code,item,rows,iv,eps:primary,ordinary,reviewed,saved:obs.saved,quote:obs.quote};
 })();datasets.set(code,p);try{return await p;}catch(e){if(datasets.get(code)===p)datasets.delete(code);throw e;}
}
async function loadSelected(){
 const code=$('ticker').value,mine=++revision;curr=null;$('download-equity').disabled=true;
 $('company-logo').hidden=true;for(const k of ['latest-close','latest-iv','latest-rv','latest-close-date','latest-iv-date','latest-rv-date'])set(k,'—');
 if(!code){status('No public SI records could be loaded.',true);clearCharts();renderDaily();renderEps();return;}
 const item=root.MarketPrices.resolve(code);
 if(!item){status('No verified price-register mapping for '+code+'. This underlying remains in the universe, but its market fields are missing.',true);set('company-title',code+' · unmapped');set('company-basis','No automatic guess across exchanges.');clearCharts();renderDaily();renderEps();return;}
 status('Loading '+code+' · '+item.name+'…');
 try{const data=await makeDataset(code);if(mine!==revision)return;curr=data;$('download-equity').disabled=false;set('company-title',item.name+' · '+item.ticker);set('company-basis',item.exchange+' · '+item.currency+' · daily Close');
 const logo=$('company-logo');if(/^[\w.-]+$/.test(item.ticker)){logo.src='assets/company-logos/'+encodeURIComponent(item.ticker)+'.webp';logo.onload=()=>logo.hidden=false;logo.onerror=()=>logo.hidden=true;}
 renderSelected();
 const a=data.rows[0].date,b=data.rows.at(-1).date;status(code+': '+data.rows.length.toLocaleString('en-SG')+' source sessions · '+a+' to '+b+(data.saved?' · retained history; source refresh incomplete.':'')+(data.quote?.status&&data.quote.status!=='ok'&&data.quote.status!=='provider_checked'?' · '+String(data.quote.status).replaceAll('_',' '):''));
 }catch(e){if(mine!==revision)return;status(e.message,true);clearCharts();renderDaily();renderEps();}
}
function clearCharts(){plot($('price-chart'),[]);plot($('vol-chart'),[]);}
function renderSelected(){
 if(!curr){clearCharts();renderDaily();renderEps();return;}
 const rows=curr.rows.filter(r=>inRange(r.date)),h=Number($('horizon').value),i=H.indexOf(h);
 set('vol-title',h+'-day volatility');
 const last=rows.at(-1),iv=[...rows].reverse().find(r=>positive(r.iv[h])),rv=[...rows].reverse().find(r=>number(r.rv[i]));
 set('latest-close',last?curr.item.currency+' '+price(last.close):'—');set('latest-close-date',last?.date||'No dates in window');
 set('latest-iv',pct(iv?.iv[h]));set('latest-iv-date',iv?iv.date:'No observed IV at this tenor');
 set('latest-rv',pct(rv?.rv[i]));set('latest-rv-date',rv?rv.date:'Not enough consistent observations');
 plot($('price-chart'),[{values:rows.map(r=>[r.date,r.close]),color:'#173549',width:3}],{price:true});
 plot($('vol-chart'),[{values:rows.map(r=>[r.date,r.iv[h]]),color:'#315d84',width:2},{values:rows.map(r=>[r.date,r.rv[i]]),color:'#60866e',width:2.2}],{pct:true});
 renderDaily();renderEps();
}
function td(x,cl=''){return '<td class="'+cl+'">'+esc(x)+'</td>'}
function heat(v){return number(v)?v>=60?'heat-3':v>=35?'heat-2':'heat-1':'missing'}
function renderDaily(){
 const h=Number($('horizon').value),i=H.indexOf(h),rows=(curr?.rows||[]).filter(r=>inRange(r.date)).slice(-30).reverse();
 $('daily-table').tHead.innerHTML='<tr>'+['Date','Open','Close',curr?.item.ticker==='TSM'?'TTM EPS · USD/ADR':'TTM EPS','P/E','Period end','Filed','IV '+h+'D','RV '+h+'D',...H.filter(x=>x!==h).map(x=>'RV '+x+'D')].map(t=>'<th>'+esc(t)+'</th>').join('')+'</tr>';
 $('daily-table').tBodies[0].innerHTML=rows.map(r=>{const v=valuation(curr,r.date,r.close);return '<tr>'+td(r.date)+td(price(r.open))+td(price(r.close))+td((number(v?.ttm)&&v.basis?.startsWith('Estimated')?'~':'')+fmt(v?.ttm,2))+td((number(v?.pe)&&v.basis?.startsWith('Estimated')?'~':'')+fmt(v?.pe,1))+td(v?.end||'—')+td(v?.date||'—')+td(pct(r.iv[h]),heat(r.iv[h]))+td(pct(r.rv[i]),heat(r.rv[i]))+H.map((x,j)=>j===i?'':td(pct(r.rv[j]),heat(r.rv[j]))).join('')+'</tr>';}).join('')||'<tr><td colspan="21">No matched data in this window.</td></tr>';
}
function renderEps(){
 const session=curr?.rows.findLast(r=>inRange(r.date));
 const evaluation=session?earningsAt(curr,session.date,session.close):null;
 const v=evaluation?.value, notice=evaluation?.reason;
 const notes=session?[session.date,v?'Disclosure '+v.date+' · period ended '+v.end:null,
   curr.reviewed.length?'Listing reviewed through '+evaluation.through:null,notice,
   v?.basis?.startsWith('Estimated')?'~ '+v.basis:null]:['No closing session in this window'];
 set('earnings-basis',notes.filter(Boolean).join(' · '));
 const adr=curr?.item.ticker==='TSM';
 $('eps-listing').hidden=$('ordinary-panel').hidden=!adr;
 const link=(url,title)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(title)+'</a>';
 const epsNumber=r=>adr?r.eps.toFixed(2):fmt(r.eps,2);
 const local=(curr?.ordinary||[]).filter(r=>inRange(r.filed)).slice().reverse();
 $('ordinary-table').tBodies[0].innerHTML=local.map(r=>{
  const f=r.confirmation;
  return '<tr>'+td(r.end)+td(r.filed)+td(epsNumber(r))+td(r.unit)+'<td>'+link(r.url,'Release')+'</td><td>'+
   (f&&inRange(f.filed)?link(f.url,f.filed):'—')+'</td></tr>';
 }).join('')||'<tr><td colspan="6">No matched ordinary-share release in this window.</td></tr>';
 const rows=(curr?.eps||[]).filter(r=>inRange(r.filed)).slice(-40).reverse();
 $('eps-table').tBodies[0].innerHTML=rows.map(r=>'<tr>'+td(r.end)+td(r.filed)+td(epsNumber(r))+td(r.unit)+td(adr?'Issuer diluted EPS':r.basis)+'<td><a target="_blank" rel="noopener noreferrer" href="'+esc(r.url)+'">Disclosure</a></td></tr>').join('')||'<tr><td colspan="6">No reviewed diluted EPS filing line available in this window.</td></tr>';
}
function renderQuotes(){
 const code=$('ticker').value,currency=$('quote-currency').value;
 const matches=quotes.filter(r=>(!code||r.shares.includes(code))&&(!currency||r.currency===currency)&&(!r.date||inRange(r.date))).sort((a,b)=>b.date.localeCompare(a.date));
 set('quote-status',matches.length+' matching public records · latest 100 rows shown. Undated records cannot be matched to market observations.');
 $('quote-table').tBodies[0].innerHTML=matches.slice(0,100).map(r=>'<tr>'+td(r.date||'Undated')+td(r.shares.join(' / '))+td(r.currency)+td(fmt(r.tenor,0)+(r.tenorBasis==='months'?'M':r.tenorBasis==='unconfirmed'?' ?':''))+td(pct(r.coupon),'heat-1')+td(pct(r.strike))+td(pct(r.ko))+td(pct(r.ki))+td(number(r.step)?fmt(r.step,2)+' pp':'—')+'<td><a href="'+esc(r.url)+'">'+esc(r.source)+'</a></td></tr>').join('')||'<tr><td colspan="10">No records in this filter.</td></tr>';
}
async function loadRates(){
 const [archive,latest]=await settle([txt('data/fcn-research-ust.csv'),json('data/treasury-curve-latest.json')]);const map=new Map();
 if(archive){for(const line of archive.trim().split(/\r?\n/).slice(1)){const a=line.split(',');if(a.length!==25||!validDate(a[0]))continue;map.set(a[0],{date:a[0],values:H.slice(0,12).map((_,i)=>a[1+i*2]===''?null:Number(a[1+i*2])),basis:H.slice(0,12).map((_,i)=>a[2+i*2])});}}
 // Existing daily curve supplies only observed tenors in its own source array. Keep official archive rows, then append newer dates.
 if(latest?.schema_version===1&&Array.isArray(latest.tenors))for(const r of latest.observations||[]){if(!validDate(r.date)||map.has(r.date))continue;const k={};for(let i=0;i<latest.tenors.length;i++){const m=Math.round(12*latest.tenors[i]);if(m>=1&&m<=12&&number(r.values[i]))k[m]=r.values[i];}map.set(r.date,deriveRateRow(r.date,k));}
 rateRows=[...map.values()].sort((a,b)=>a.date.localeCompare(b.date));$('download-rates').disabled=!rateRows.length;renderRates();
}
function renderRates(){
 const rows=rateRows.filter(r=>inRange(r.date)),last=rows.at(-1);
 set('rates-status',rows.length?rows.length+' source dates · '+rows[0].date+' to '+last.date:'No Treasury source values in this window');
 $('rates-table').tHead.innerHTML='<tr><th>Date</th>'+Array.from({length:12},(_,i)=>'<th>'+(i+1)+'M</th>').join('')+'</tr>';
 $('rates-table').tBodies[0].innerHTML=rows.slice(-30).reverse().map(r=>'<tr>'+td(r.date)+r.values.map((v,i)=>td(number(v)?fmt(v,2)+' '+(r.basis[i]==='Observed'?'O':'I'):'—',r.basis[i]==='Observed'?'':'missing')).join('')+'</tr>').join('')||'<tr><td colspan="13">No source dates.</td></tr>';
 plot($('rates-chart'),last?[{values:last.values.map((v,i)=>[String(i+1)+'M',v]),color:'#315d84',width:2.5}]:[],{pct:true,categorical:true});
}
function plot(canvas,series,opt={}){
 const rect=canvas.getBoundingClientRect(),W=Math.round(rect.width||600),Hh=Math.round(rect.height||220),dpr=root.devicePixelRatio||1;
 canvas.width=Math.max(W,1)*dpr;canvas.height=Math.max(Hh,1)*dpr;let ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);ctx.clearRect(0,0,W,Hh);
 const labels=[...new Set(series.flatMap(s=>s.values.map(v=>v[0])))];
 if(!opt.categorical)labels.sort();
 let vals=series.flatMap(s=>s.values.map(v=>v[1])).filter(number);
 ctx.font='12px HubPoppins, system-ui';ctx.fillStyle='#45535a';
 if(!vals.length||labels.length<1){ctx.fillText('No data in this window',14,28);return;}
 const r=16,t=14,b=30,ph=Math.max(20,Hh-t-b);
 let lo=Math.min(...vals),hi=Math.max(...vals);if(hi===lo){const p=Math.max(Math.abs(lo)*.05,1);lo-=p;hi+=p;}
 const unit=(hi-lo)/4,scale=10**Math.floor(Math.log10(unit)),step=[1,2,2.5,5,10].map(x=>x*scale).find(v=>v>=unit)||10*scale;
 lo=Math.floor(lo/step)*step;hi=Math.ceil(hi/step)*step;if(hi<=lo)hi=lo+step;
 const decimals=Math.min(8,Math.max(opt.price?0:1,Math.ceil(-Math.log10(step))+(step===2.5*scale?1:0)));
 const tickText=v=>fmt(Math.abs(v)<step*1e-6?0:v,decimals)+(opt.pct?'%':'');
 const l=Math.ceil(Math.max(38,...[lo,hi,lo+step,hi-step].map(v=>ctx.measureText(tickText(v)).width+11)));
 const pw=Math.max(10,W-l-r);
 const xp=x=>l+(labels.length<2?.5:labels.indexOf(x)/(labels.length-1))*pw,yp=y=>t+(hi-y)/(hi-lo)*ph;
 let ticks=0;for(let v=lo;v<=hi+step/10&&ticks++<12;v+=step){const y=yp(v);ctx.strokeStyle='#e2e1d7';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(l,y);ctx.lineTo(W-r,y);ctx.stroke();ctx.textAlign='right';ctx.fillText(tickText(v),l-7,y+4);}
 // Keep exact ISO keys for data and exports. Use measured, non-overlapping screen ticks.
 const axisDate=label=>label.replace(/^(\d{4})-(\d{2})-(\d{2})$/,(_,year,month,day)=>
  day+'-'+('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(month)-1])+'-'+year.slice(-2));
 const axis=opt.categorical?labels:labels.map(axisDate);
 let ticksX=[];
 for(let n=Math.min(labels.length,opt.categorical?12:6);n>0;n--){
  ticksX=Array.from({length:n},(_,i)=>{
   const j=n===1?labels.length-1:Math.round(i*(labels.length-1)/(n-1));
   const half=ctx.measureText(axis[j]).width/2;
   const x=Math.max(l+half,Math.min(W-r-half,xp(labels[j])));
   return {label:axis[j],x,left:x-half,right:x+half};
  });
  if(ticksX.every((tick,i)=>!i||tick.left>=ticksX[i-1].right+9))break;
 }
 ctx.textAlign='center';
 for(const tick of ticksX)ctx.fillText(tick.label,tick.x,Hh-8);
 for(const s of series){ctx.beginPath();ctx.lineWidth=s.width||2;ctx.strokeStyle=s.color;ctx.lineJoin='round';ctx.lineCap='round';let open=false,prior=null;for(const [x,y] of s.values){if(!number(y)){open=false;prior=null;continue;}if(prior&&!opt.categorical&&dateGap(prior,x)>10)open=false;const xx=xp(x),yy=yp(y);if(open)ctx.lineTo(xx,yy);else{ctx.moveTo(xx,yy);ctx.lineTo(xx+.1,yy);}open=true;prior=x;}ctx.stroke();}
}
const unitHeaders=['ttm_eps_unit','ordinary_listing','ordinary_eps','ordinary_eps_unit','ordinary_period_end','ordinary_released','ordinary_source_url','ordinary_statement_filed','ordinary_statement_url'];
function unitFields(data,date,valuation){
 const r=data?.ordinary?.findLast(x=>x.filed<date);
 const f=r?.confirmation?.filed<date?r.confirmation:null;
 return [number(valuation?.ttm)?valuation.unit||'USD per share, split-normalised':null,
  r&&r.exchange+' '+r.id,r?.eps,r?.unit,r?.end,r?.filed,r?.url,f?.filed,f?.url];
}
const equityHeader=['date','si_underlying','registered_ticker','company','exchange','currency','open','close','close_source_url','open_source_url',...H.flatMap(h=>['iv'+h+'_pct','iv'+h+'_source_url','rv'+h+'_pct']),'latest_reported_qtr_eps','latest_eps_period_end','latest_eps_filed','eps_unit_as_reported','eps_source_url','ttm_eps_usd_current_split_basis','pe_trailing','ttm_period_end','ttm_available_from','ttm_basis','ttm_quarter_url','ttm_annual_url','ttm_current_ytd_url','ttm_prior_ytd_url','valuation_note','listing_review_through','ttm_component_urls',...unitHeaders];
function eqRows(data){
 const rows=data.rows.filter(r=>inRange(r.date));
 return rows.map(r=>{
  // A filing date with unknown intraday timestamp is available only on a later session in strict alignment.
  const available=data.eps.filter(x=>x.filed<r.date).sort((a,b)=>b.end.localeCompare(a.end)||b.filed.localeCompare(a.filed))[0],check=earningsAt(data,r.date,r.close),v=check.value;
  return [r.date,data.code,data.item.ticker,data.item.name,data.item.exchange,data.item.currency,r.open,r.close,safeUrl(data.item.history_url),number(r.open)?'tools/accumulator-trade-market.json':'',...H.flatMap((h,i)=>[r.iv[h],data.iv.sources.get(r.date+'|'+h),r.rv[i]]),available?.eps,available?.end,available?.filed,available?.unit,available?.url,v?.ttm,v?.pe,v?.end,v?.date,v?.basis,v?.quarterUrl,v?.annualUrl,v?.ytdUrl,v?.priorUrl,check.reason,check.through,v?.components?.join(' | '),...unitFields(data,r.date,v)];
 });
}
$('download-equity').addEventListener('click',()=>{if(curr)dl('SI-FCN-'+curr.code+'-daily.csv',csv([equityHeader,...eqRows(curr)]));});
$('download-all').addEventListener('click',async()=>{
 const key=historyKey();
 if(busy)return;busy=true;$('download-all').disabled=true;$('download-joined').disabled=true;$('refresh').disabled=true;$('ticker').disabled=true;
 const data=[equityHeader],miss=[];let ok=0;
 try{for(let i=0;i<universe.length;i+=4){
  const batch=universe.slice(i,i+4);
  await Promise.all(batch.map(async ([code])=>{try{const x=await makeDataset(code);data.push(...eqRows(x));ok++;}catch{miss.push(code);}}));
  status('All-share export: '+Math.min(i+4,universe.length)+' / '+universe.length+' underlyings checked.');
 }const ordered=[data[0],...data.slice(1).sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1]))];
 // Separate missing map is embedded in CSV as blank-date entries, not fabricated observations.
 for(const code of miss.sort())ordered.push(['',code]);
 checkExport(key);dl('SI-FCN-all-available-daily.csv',csv(ordered));status('Exported '+ok+' mapped underlyings. '+miss.length+' are unmapped/unavailable and listed without fabricated dates.');
 }catch(e){status('Export did not finish: '+e.message,true);}finally{busy=false;$('download-all').disabled=false;$('download-joined').disabled=!quotes.length;$('refresh').disabled=false;$('ticker').disabled=false;}
});
$('download-rates').addEventListener('click',()=>dl('UST-1-12-months.csv',csv([['date',...Array.from({length:12},(_,i)=>[(i+1)+'m_pct',(i+1)+'m_basis']).flat(),'source_url'],...rateRows.filter(r=>inRange(r.date)).map(r=>[r.date,...r.values.flatMap((v,i)=>[v,r.basis[i]]),UST])])));
$('download-quotes').addEventListener('click',()=>{
 const c=$('quote-currency').value;
 const h=['quote_date','basket','currency','tenor_source','tenor_unit','coupon_pct','coupon_basis','strike_pct','ko_pct','ki_pct','step_down_pp','ko_memory','ki_type','settlement_days','source_kind','review_flag','source_url'];
 const a=quotes.filter(r=>(!c||r.currency===c)&&(!r.date||inRange(r.date))).map(r=>[r.date,r.shares.join(' / '),r.currency,r.tenor,r.tenorBasis,r.coupon,r.couponBasis,r.strike,r.ko,r.ki,r.step,r.memory,r.kiType,r.settlement,r.source,r.review,r.url]);dl('SI-FCN-public-pricing.csv',csv([h,...a]));
});

$('download-joined').addEventListener('click',async()=>{
 const key=historyKey();
 if(busy)return;busy=true;$('download-joined').disabled=true;$('download-all').disabled=true;$('refresh').disabled=true;
 const c=$('quote-currency').value,targetQuotes=quotes.filter(r=>(!c||r.currency===c)&&r.date&&inRange(r.date));
 const codes=[...new Set(targetQuotes.flatMap(r=>r.shares))],map=new Map();
 try{
 for(let i=0;i<codes.length;i+=4){
  await Promise.all(codes.slice(i,i+4).map(async code=>{try{map.set(code,await makeDataset(code));}catch{}}));
  status('Quote × market export: '+Math.min(codes.length,i+4)+' / '+codes.length+' distinct underlyings checked.');
 }
 const header=['quote_date','basket','currency','tenor_source','tenor_unit','coupon_pct','coupon_basis','strike_pct','ko_pct','ki_pct','step_down_pp','ko_memory','ki_type','settlement_days','source_kind','quote_review','quote_source_url','si_underlying','registered_ticker','market_date_strictly_prior','days_before_quote','market_ccy','close','close_source_url',...H.flatMap(h=>['iv'+h+'_pct','iv'+h+'_source_url','rv'+h+'_pct']),'latest_reported_qtr_eps','latest_eps_period_end','latest_eps_filed','eps_unit_as_reported','eps_source_url','ttm_eps_usd_current_split_basis','ttm_period_end','ttm_available_from','ttm_basis','ttm_quarter_url','ttm_annual_url','ttm_current_ytd_url','ttm_prior_ytd_url','ust_date_strictly_prior',...Array.from({length:12},(_,i)=>[(i+1)+'m_pct',(i+1)+'m_basis']).flat(),'ust_source_url','valuation_note','listing_review_through','ttm_component_urls',...unitHeaders];
 const out=[header];let matched=0,legs=0;
 for(const q of targetQuotes){
  const rate=[...rateRows].reverse().find(x=>x.date<q.date&&dateGap(x.date,q.date)<=7);
  for(const code of q.shares){legs++;const data=map.get(code),r=data?[...data.rows].reverse().find(x=>x.date<q.date&&dateGap(x.date,q.date)<=7):undefined;
   const e=data&&r?data.eps.filter(x=>x.filed<q.date).sort((a,b)=>b.end.localeCompare(a.end)||b.filed.localeCompare(a.filed))[0]:undefined;
   if(r)matched++;const check=earningsAt(data,q.date,r?.close),v=check.value;
   out.push([q.date,q.shares.join(' / '),q.currency,q.tenor,q.tenorBasis,q.coupon,q.couponBasis,q.strike,q.ko,q.ki,q.step,q.memory,q.kiType,q.settlement,q.source,q.review,q.url,code,data?.item.ticker,r?.date,r?dateGap(r.date,q.date):null,data?.item.currency,r?.close,r?safeUrl(data.item.history_url):null,...H.flatMap((h,i)=>[r?.iv[h],r?data.iv.sources.get(r.date+'|'+h):null,r?.rv[i]]),e?.eps,e?.end,e?.filed,e?.unit,e?.url,v?.ttm,v?.end,v?.date,v?.basis,v?.quarterUrl,v?.annualUrl,v?.ytdUrl,v?.priorUrl,rate?.date,...Array.from({length:12},(_,i)=>[rate?.values[i],rate?.basis[i]]).flat(),rate?UST:null,check.reason,check.through,v?.components?.join(' | '),...unitFields(r?data:null,q.date,v)]);
  }
 }
 checkExport(key);dl('SI-FCN-quote-date-market-legs.csv',csv(out));status('Joined '+targetQuotes.length+' dated quotes · '+matched+' / '+legs+' legs have a prior close within 7 calendar days. Blank legs remain non-matches.');
 }catch(e){status('Join export failed: '+e.message,true);}finally{busy=false;$('download-joined').disabled=!quotes.length;$('download-all').disabled=!universe.some(([s])=>root.MarketPrices.resolve(s));$('refresh').disabled=false;}
});
// A month-only correction also invalidates previously selected ticker CSVs.
d.addEventListener('market-prices-updated',()=>{
 const next=historyKey();
 if(priceKey===null||next===priceKey)return;
 priceKey=next;datasets.clear();loadSelected();
});
$('ticker').addEventListener('change',()=>{renderQuotes();loadSelected();});
$('quote-currency').addEventListener('change',renderQuotes);
$('horizon').addEventListener('change',renderSelected);
for(const k of ['date-from','date-to'])$(k).addEventListener('change',()=>{const [a,b]=range();if(a>b){status('Start must not be after end.',true);return;}renderSelected();renderRates();renderQuotes();});
$('refresh').addEventListener('click',()=>loadSources(true).catch(e=>status(e.message,true)));
let resizeTimer;root.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{renderSelected();renderRates();},120);});
loadSources().catch(e=>status(e.message,true));
})(typeof window==='undefined'?globalThis:window);
