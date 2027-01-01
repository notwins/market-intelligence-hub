/* Source-separated cone inputs. Never merge price levels from different providers. */
(function(root){'use strict';
let archiveRequest;
const savedPrices=new Map();
const cacheName='mih-si-price-history-v1';
const cacheKey=symbol=>new URL('data/si-last-prices/'+encodeURIComponent(symbol),root.location.href).href;
const lastDate=market=>market?.points?.at(-1)?.[0]||'';

async function savedHistory(symbol,item){
 let saved=savedPrices.get(symbol);
 if(!saved&&root.caches){
  try{
   const cache=await root.caches.open(cacheName);
   saved=await (await cache.match(cacheKey(symbol)))?.json();
  }catch{}
 }
 const market=saved?.market;
 if(!market||!market.currency||(item?.currency&&item.currency!==market.currency)||
    (item?.history&&(item.id!==saved.id||item.basis!==market.basis))||
    !root.MarketPrices?.validatePoints(market.points)||market.points.length<2||
    !root.MarketPrices.validatePoints(market.daily)||!root.MarketPrices.validatePoints([[market.quote?.date,market.quote?.close]]))return null;
 return {...market,historyAsOf:lastDate(market)};
}

async function rememberHistory(symbol,item,market){
 if(!item?.id||market.points.length<2)return;
 const saved={id:item.id,market};
 const previous=savedPrices.get(symbol);
 if(previous?.id===item.id&&lastDate(previous.market)>lastDate(market))return;
 savedPrices.set(symbol,saved);
 if(root.caches){
  try{
   const cache=await root.caches.open(cacheName);
   const stored=await (await cache.match(cacheKey(symbol)))?.json();
   if(stored?.id===item.id&&lastDate(stored.market)>lastDate(market))return;
   if(savedPrices.get(symbol)===saved)await cache.put(cacheKey(symbol),new Response(JSON.stringify(saved)));
  }catch{}
 }
}

function archiveHistory(sources=[],currency,quote){
 if(!currency)return null;
 const pointsFor=points=>[...new Map((points||[]).filter(([day,value])=>
  typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&Number.isFinite(value)&&value>0))]
  .sort((a,b)=>a[0].localeCompare(b[0]));
 const candidates=sources.filter(source=>(source.id==='bos'&&source.splitAdjusted===true)||source.id==='saved'||source.id==='bos-observed')
  .map(source=>({source,points:pointsFor(source.points)})).filter(entry=>entry.points.length>=2)
  .sort((a,b)=>lastDate(b).localeCompare(lastDate(a)));
 const candidate=candidates[0];
 if(!candidate)return null;
 const {source,points}=candidate,daily=pointsFor(source.daily);
 const latest=(source.id==='saved'?daily:points).at(-1);
 const provider=source.id==='saved'?'Saved Global Close':'Bank of Singapore archive';
 return {currency,provider,basis:source.basis,points,daily,comparisonPrices:points,historyAsOf:lastDate(candidate),
  quote:quote?.close>0&&quote.date?quote:latest?{date:latest[0],close:latest[1]}:undefined};
}
async function archive(){
 return archiveRequest??=Promise.all(['data/stocks-beta2-monthly-history.json','data/stocks-beta2-history-adjustments.json'].map(async url=>{
  const response=await (globalThis.MarketData?.request||root.fetch)(url,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Cone comparison archive unavailable.');return response.json();
 })).then(([data,adjustments])=>{
  if(data.version!==1||!Array.isArray(data.months)||!Array.isArray(data.securities)||adjustments.version!==1)throw Error('Invalid cone comparison archive.');
  return {data,adjustments};
 }).catch(error=>{archiveRequest=null;throw error;});
}
function bosHistory(data,adjustments,ticker,currency){
 const rows=data.securities.filter(row=>row.ticker===ticker&&row.currency===currency);
 if(rows.length!==1||!root.StocksBeta2Charts?.chartHistory)return null;
 const original=rows[0],history=root.StocksBeta2Charts.chartHistory(data,original,adjustments),column=data.metrics.findIndex(([key])=>key==='price')+1;
 if(!column)return null;
 const points=history.company.observations.filter(point=>!original.previous?.[point[data.metrics.length+1]])
  .map(point=>[history.data.months[point[0]]?.[2],point[column]]);
 return {id:'bos',label:'BOS',basis:'BOS prices adjusted for documented splits; corrected quotation dates',
  splitAdjusted:true,splits:history.splits.length,points};
}
async function histories(item,market){
 const sources=[];
 if(market.provider==='Yahoo Finance')sources.push({id:'yahoo',label:'Yahoo',splitAdjusted:true,
  basis:'Yahoo Close: provider split-adjusted prices, not dividend-reinvested returns; older dates may be period labels',daily:market.daily,points:market.comparisonPrices||market.points||[]});
 const [saved,compact]=await Promise.all([
  archive().catch(()=>null),
  root.ShareLabData?.historyFor({id:`bb:${item.ticker}|${item.currency}`,currency:item.currency}).catch(()=>null),
 ]);
 if(saved){const bos=bosHistory(saved.data,saved.adjustments,item.ticker,item.currency);if(bos)sources.push(bos);}
 if(compact?.record?.bbTicker===item.ticker&&compact.record.currency===item.currency&&compact.record.currentEligible!==false&&compact.record.compareEligible!==false){
  const points=(compact.metrics.globalPrice||[]).filter(p=>p.currency===item.currency&&p.sourceId==='global-top100-close-2026-11-05').map(p=>[p.date,p.value]);
  if(!market.points?.length&&!sources.some(source=>source.id==='bos'&&source.points.length>=2)){
   const prices=new Map(),conflicts=new Set();
   for(const p of compact.metrics.sourcePrice||[]){
    if(p.currency!==item.currency||!p.sourceId.startsWith('bos:')||p.priceAsOf!==p.date||p.cutoffInferred)continue;
    if(prices.has(p.date)&&prices.get(p.date)!==p.value)conflicts.add(p.date);
    prices.set(p.date,p.value);
   }
   for(const day of conflicts)prices.delete(day);
   if(prices.size>=2)sources.push({id:'bos-observed',label:'BOS archive',splitAdjusted:false,
    basis:'Dated Bank of Singapore observations; corporate actions unverified',points:[...prices]});
  }
  if(points.length)sources.push({id:'saved',label:'Saved Close',splitAdjusted:false,
   basis:'Supplied Global Top 100 Close; adjustment convention unconfirmed; older dates may be period labels',daily:(compact.metrics.globalPrice||[]).filter(p=>p.currency===item.currency&&p.sourceId==='global-top100-close-2026-11-05'&&p.grain==='daily').map(p=>[p.date,p.value]),points});
 }
 return sources;
}
const api={histories,bosHistory,savedHistory,rememberHistory,archiveHistory};root.SIConeSources=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
