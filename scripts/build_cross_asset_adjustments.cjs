/* Run from the Hub checkout with Node 22+:
   node scripts/build_cross_asset_adjustments.cjs [public-URL-cache] [start] [end]
   The optional cache contains only Hub market-prices files named by SHA-256
   of their full URL. The ordinary Hub reader verifies each history file.
   This is a manual snapshot. No provider payload or raw price is published. */
'use strict';
const fs=require('node:fs');
const crypto=require('node:crypto');
const path=require('node:path');
const P=require('../site/share-prices.js');
const E=require('../site/cross-asset-engine.js');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const base='https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/';
const zones={NasdaqGS:'America/New_York',NYSE:'America/New_York','OTC Markets OTCPK':'America/New_York',
  Shanghai:'Asia/Shanghai', Saudi:'Asia/Riyadh', KSE:'Asia/Seoul', Amsterdam:'Europe/Amsterdam', HKSE:'Asia/Hong_Kong'};
const get=global.fetch;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function retrieve(url) {
  let error;
  for(let attempt=0;attempt<3;attempt++) {
    try {
      const response=await get(url,{headers:{'User-Agent':'Mozilla/5.0 (MarketIntel closing-price importer)'},
        redirect:'error',signal:AbortSignal.timeout(18000)});
      if(!response.ok)throw Error('HTTP '+response.status);
      return Buffer.from(await response.arrayBuffer());
    } catch(e) {
      error=e;
      if(e.cause?.code==='EACCES'||e.message==='HTTP 429')break;
      await wait(1000*(attempt+1));
    }
  }
  throw error;
}
function factors({item,daily},body,url,start,end) {
  const {chart}=JSON.parse(body);
  if(chart?.error || chart?.result?.length!==1)throw Error('Provider result unavailable');
  const {meta,indicators,timestamp}=chart.result[0];
  const {ticker,exchange,currency}=item;
  if(!zones[exchange] || meta.instrumentType!=='EQUITY' || meta.symbol!==ticker ||
     meta.fullExchangeName!==exchange || meta.currency!==currency || meta.exchangeTimezoneName!==zones[exchange] ||
     (item.identity_name && !(meta.longName||meta.shortName||'').toLowerCase().includes(item.identity_name.toLowerCase())))
    throw Error('Unexpected listing: '+[meta.symbol,meta.currency,meta.fullExchangeName,meta.exchangeTimezoneName,meta.instrumentType].join(' / '));
  const raw=indicators.quote?.[0]?.close, adjusted=indicators.adjclose?.[0]?.adjclose;
  if(!timestamp?.length || raw?.length!==timestamp.length || adjusted?.length!==timestamp.length)
    throw Error('No aligned adjusted-close field');
  const local=new Intl.DateTimeFormat('sv-SE',{timeZone:meta.exchangeTimezoneName,year:'numeric',month:'2-digit',day:'2-digit'});
  const now=Date.now(), today=local.format(now), close=meta.currentTradingPeriod?.regular?.end;
  const hub=new Map(daily.filter(([d])=>start<=d && d<=end)), result=[], seen=new Set();
  const omitted={};
  const omit=(reason,date)=>(omitted[reason]??=[]).push(date);
  for(let i=0;i<timestamp.length;i++) {
    const date=local.format(timestamp[i]*1000);
    if(!E.dateOK(date)||!Number.isSafeInteger(timestamp[i]))throw Error('Invalid provider timestamp');
    if(date<start || date>end)continue;
    if(seen.has(date))throw Error('Duplicate exchange date '+date);
    seen.add(date);
    if(date>today || (date===today && !(close && now>=(close+3600)*1000)))omit('incomplete',date);
    else if(!hub.has(date))omit('noHubClose',date);
    else if(!E.good(raw[i]) || !E.good(adjusted[i]))omit('missingPrice',date);
    else if(raw[i]!==hub.get(date))omit('differentClose',date);
    else result.push([date,adjusted[i]/raw[i]]);
  }
  for(const d of hub.keys())if(!seen.has(d))omit('noYahooDate',d);
  result.sort(([a],[b])=>a.localeCompare(b));
  if(!result.length)throw Error('No matching closes '+JSON.stringify(omitted));
  console.log(ticker,result.length,result[0][0],result.at(-1)[0],JSON.stringify(omitted));
  return {exchange,currency,url,sha256:hash(body),factors:result};
}
async function run(cache,start='2025-12-31',end='2026-12-17') {
  if(!E.dateOK(start)||!E.dateOK(end)||start>=end||end>E.completed())throw Error('Choose completed session dates');
  const period1=Date.parse(E.shift(start,-1))/1000,period2=Date.parse(E.shift(end,1))/1000;
  global.document={querySelectorAll:()=>[],querySelector:()=>null,getElementById:()=>null};
  global.fetch=async url=>{
    if(!String(url).startsWith(base))throw Error('Unexpected Hub source');
    return cache && cache!=='-' ? new Response(fs.readFileSync(path.join(cache,hash(url)))) : get(url);
  };
  await P.refresh(true);
  const series={},failed=[];
  for(const ticker of E.roster) {
    if(E.holds[ticker]){console.log(ticker,E.holds[ticker]);continue;}
    const listing=await P.series(ticker), item=listing.item;
    if(item.ticker!==ticker||item.asset_type!=='equity'||item.provider!=='Yahoo Finance'||item.basis!=='source_close_not_total_return')
      throw Error('Unexpected Hub listing for '+ticker);
    const url='https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(ticker)+
      '?period1='+period1+'&period2='+period2+'&interval=1d&events=splits';
    const body=await retrieve(url);
    try {series[ticker]=factors(listing,body,url,start,end);}
    catch(error){failed.push([ticker,error.message]);console.warn(ticker,error.message);}
    await wait(300);
  }
  if(!Object.keys(series).length)throw Error('No verified series');
  const output={start,end,series};
  fs.writeFileSync(path.join(__dirname,'../site/data/cross-asset-adjustments.json'),JSON.stringify(output)+'\n');
  console.log('Validated',Object.keys(series).length,'of',E.roster.length,'omitted',failed.map(([t])=>t));
}
if(require.main===module)run(...process.argv.slice(2)).catch(e=>{console.error(e.message,e.cause?.code||'');process.exitCode=1;});
module.exports={factors};
