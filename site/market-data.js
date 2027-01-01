/* Data Depository v1. A read-only adapter over existing producers. No storage, polling or remote writes. */
(function(root){
  'use strict';
  const base = new URL('.', root.document?.currentScript?.src || root.location?.href || 'https://notwins.github.io/market-intelligence-hub/');
  const prices = root.MARKET_PRICE_BASE || 'https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/';
  const content = 'https://notwins.github.io/market-intelligence-content/';
  const paths = Object.freeze({
    prices:prices+'manifest.json', iv:prices+'updates/equity-iv.json', iv60:prices+'updates/equity-iv-60.json',
    bos:prices+'bos/manifest.json', reviewed:'data/nvda-reviewed-iv.json', seed60:'data/equity-iv-60.json',
    open:'tools/accumulator-trade-market.json', eps:'data/fcn-research-eps-events.json',
    statements:'data/historical-statements/index.json', filings:'data/company-filings.json',
    earnings:'data/earnings-history.json', valuations:'data/equity-valuation-history.json',
    peer:prices+'nvda-history/2026-11-27/monthly.json', forward:'data/stocks-beta2-monthly-history.json',
    spx:'data/spx/history.json', daily:'data/fred-daily.json', latest:'data/fred-latest.json',
    weeklyFx:'data/fred-weekly-fx.json', weeklyRates:'data/fred-weekly-yields.json', monthly:'data/fed-monthly.json',
    fred:'data/fred/catalog.json', macro:'data/global-macro.json', sgStats:'data/sg-stats/catalog.json',
    sgs:'data/sgs-daily-snapshot.json', swiss:'data/swiss-government-yields.json', curve:'data/treasury-curve-latest.json',
    treasury:'data/fedinvest-eod.json', bonds:'data/Bond Prices - Type JSON - 16-Nov-03.10.json',
    credit:'data/credit-yields.json', terms:'data/treasury-catalogue.json', master:'data/master-v3.json',
    si:'data/si-pricing-reference.json', siBeta:'data/si-beta2-watchlist2.json',
    desk:content+'data/daily-desk.json', research:content+'data/research-feed.json', news:content+'data/hourly-news.json',
    catalogue:'data-depository.v1.json'
  });
  const url = key => {
    if (!Object.hasOwn(paths,key)) throw Error('Unknown dataset');
    return new URL(paths[key],base).href;
  };
  const known = new Map(Object.keys(paths).map(key=>[url(key),key]));
  const pending = new Map();
  // Only public GETs with the same read policy can share an in-flight response.
  // HTTP freshness, validators, old response shape and explicit reloads stay with the caller.
  function request(input,opts={}){
    const native=()=>root.fetch(input,opts);
    if((opts.method||'GET')!=='GET'||opts.headers||opts.body||opts.cache==='reload'||opts.cache==='no-store')return native();
    const u=new URL(input,root.document?.baseURI||base);
    const address=u.href.split(/[?#]/)[0];
    if(!known.has(address)&&!address.startsWith(new URL('data/',base).href))return native();
    if(opts.signal?.aborted)return Promise.reject(opts.signal.reason);
    const key=JSON.stringify([u.href,opts.cache,opts.credentials,opts.referrerPolicy,opts.mode,opts.integrity]);
    let job=pending.get(key);
    if(!job){
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),60000);
      job=root.fetch(u.href,{...opts,signal:controller.signal}).then(async r=>{
        if(!r.ok)return ()=>r.clone();
        const bytes=await r.arrayBuffer();
        return ()=>new Response(bytes,{status:r.status,statusText:r.statusText,headers:r.headers});
      }).finally(()=>{clearTimeout(timer);pending.delete(key);});
      pending.set(key,job);
    }
    if(!opts.signal)return job.then(make=>make());
    return new Promise((resolve,reject)=>{
      const stop=()=>reject(opts.signal.reason);
      opts.signal.addEventListener('abort',stop,{once:true});
      job.then(make=>resolve(make()),reject).finally(()=>opts.signal.removeEventListener('abort',stop));
    });
  }
  async function read(key){
    const r=await request(url(key),{cache:'no-cache',signal:root.AbortSignal?.timeout?.(18000)});
    if(!r.ok)throw Error(key+' unavailable ('+r.status+')');
    const doc=await r.json();
    if(!doc||typeof doc!=='object')throw Error('Invalid '+key);
    return doc;
  }
  const day=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  const positive=n=>Number.isFinite(n)&&n>0;
  function listing(items,query){
    if(typeof query==='string') query={symbol:query};
    if(!query||!(query.id||query.ticker||query.symbol))return null;
    const hits=items.filter(i=>(!query.symbol||i.id===query.symbol||i.ticker===query.symbol||i.aliases?.includes(query.symbol))&&
      ['id','ticker','currency','exchange','basis'].every(k=>query[k]===undefined||query[k]===i[k]));
    return hits.length===1?hits[0]:null;
  }
  function record(source,id,metric,date,value,unit,basis,reason,details={}){
    const present=Number.isFinite(value);
    return {schema:1,source,path:url(source),id,metric,date,value:present?value:null,unit,basis,
      reason:present?null:reason||'No observation on this date',...details};
  }
  function rate(doc,id,date){
    const matches=doc?.series?.filter(s=>s.id===id)||[], s=matches.length===1?matches[0]:null;
    const valid=day(date)&&doc?.contractVersion==='fred-daily/1.0.0'&&doc.verified_provider_refresh===true&&s;
    const p=valid?s.points.filter(x=>x[0]===date):[];
    return record('daily',id,s?.family||'rate',date,p.length===1?p[0][1]:null,s?.unit,s?.basis,
      !valid?'Unverified series or date':null,{generation:doc?.id,provider:s?.provider_series,checked:doc?.retrieved_at});
  }
  function bond(doc,isin,currency,date,metric){
    if(!['bid','ask','yield_pct'].includes(metric))throw Error('Unknown quote side');
    const found=doc?.instruments?.filter(x=>x.isin===isin&&x.currency===currency)||[];
    const item=found.length===1&&isin&&currency&&day(date)&&doc.schema_version===1?found[0]:null;
    const quote=item&&doc.history?.[item.id]?.findLast(x=>x.date===date);
    return record('bonds',isin,metric,date,quote?.[metric],metric==='yield_pct'?'%':currency+' per 100',
      metric==='yield_pct'?quote?.yield_basis:'Indicative '+metric,item?null:'Unmatched ISIN, currency or date',
      {currency,observed:quote?.observed_at,checked:quote?.retrieved_at,provider:quote?.source_url});
  }
  async function close(query,date){
    const feed=root.MarketPrices;
    await feed.refresh();
    const item=listing(feed.instruments(),query);
    const missing=msg=>record('prices',item?.id||null,'close',date,null,item?.unit,item?.basis,msg);
    if(!day(date)||!item)return missing('Unmatched listing or date');
    const obs=await feed.series(item.id,{allowSaved:true});
    if(!listing([obs.item],{id:item.id,ticker:item.ticker,exchange:item.exchange,currency:item.currency,basis:item.basis}))return missing('Listing changed during refresh');
    const point=obs.daily.find(p=>p[0]===date);
    return record('prices',item.id,'close',date,point?.[1],item.unit,item.basis,null,
      {ticker:item.ticker,exchange:item.exchange,currency:item.currency,provider:item.history_url,retained:!!obs.saved,status:obs.quote?.status,generation:feed.snapshot?.().generation});
  }
  // Filing dates without an acceptance time become usable on the next session.
  // The anchor certifies the exact listing, unit and price adjustment basis reviewed by the producer.
  function events(doc,item,points){
    const code=item?.ticker,anchor=doc?.anchors?.[code],rows=doc?.series?.[code];
    if(doc?.schema_version!==1||!day(doc.as_of)||!Array.isArray(rows)||!Array.isArray(anchor)||
       item.currency!=='USD'||item.basis!=='source_close_not_total_return')return [];
    const match=points.find(p=>p[0]===anchor[0]);
    if(!match||!positive(match[1])||!positive(anchor[1])||Math.abs(match[1]/anchor[1]-1)>.001)return [];
    const link=i=>Number.isInteger(i)&&/^https:\/\/[a-z0-9.-]+\//i.test(doc.sources?.[i])?doc.sources[i]:'';
    return rows.filter(r=>Array.isArray(r)&&r.length===10&&day(r[0])&&day(r[1])&&r[1]<=r[0]).map(r=>({
      date:r[0],end:r[1],ttm:Number.isFinite(r[2])?r[2]:null,last:Number.isFinite(r[3])?r[3]:null,
      basis:r[4],lastEnd:r[5],quarterUrl:link(r[6]),annualUrl:link(r[7]),ytdUrl:link(r[8]),priorUrl:link(r[9])
    })).sort((a,b)=>a.date.localeCompare(b.date));
  }
  function valuation(rows,cutoff,date,price){
    if(!day(date)||!day(cutoff)||date>cutoff)return null;
    const e=rows.findLast(x=>x.date<date);
    return e?{...e,pe:positive(price)&&positive(e.ttm)?price/e.ttm:null}:null;
  }
  function trailing(doc,obs){
    const reviewed=events(doc,obs.item,obs.daily);
    return obs.daily.flatMap(([date,price])=>{
      const e=valuation(reviewed,doc.as_of,date,price);
      return e?.pe&&(e.annualUrl||e.quarterUrl||e.ytdUrl)?[[date,e.pe,{filed:e.date,end:e.end,ttm:e.ttm,basis:e.basis}]]:[];
    });
  }
  // The first valid observation wins within a ticker, currency, option tenor and session.
  // A reviewed archive or a seed may supply a missing observation only.
  const ivOrder=(live,reviewed,seed)=>[live,reviewed,seed];
  function options(ticker,currency,docs){
    const byDate=new Map(),sources=new Map();
    const today=new Date().toISOString().slice(0,10);
    for(const doc of docs){
      if(doc?.schema_version!==1||!Array.isArray(doc.series))continue;
      for(const s of doc.series){
        if(s?.ticker!==ticker||s.currency!==currency||!Array.isArray(s.rows)||s.source!=='AlphaQuery mean options IV')continue;
        const tenors=s.days===60?[60]:[30,90,180];
        for(const row of s.rows){
          if(!Array.isArray(row)||row.length!==tenors.length+1||!day(row[0])||row[0]>today)continue;
          tenors.forEach((d,i)=>{
            const v=row[i+1],date=row[0],a=byDate.get(date)||{};
            const link='https://www.alphaquery.com/stock/'+(ticker==='BRK-B'?'BRK.B':ticker)+'/volatility-option-statistics/'+d+'-day/iv-mean';
            if(a[d]!==undefined||!positive(v)||s.source_url!==link)return;
            a[d]=v;byDate.set(date,a);sources.set(date+'|'+d,link);
          });
        }
      }
    }
    return {byDate,sources};
  }
  function ivSeed(report){
    if(report?.ticker!=='NVDA'||report.currency!=='USD'||!Array.isArray(report.iv30))return null;
    return {schema_version:1,series:[{ticker:'NVDA',currency:'USD',source:'AlphaQuery mean options IV',
      source_url:'https://www.alphaquery.com/stock/NVDA/volatility-option-statistics/30-day/iv-mean',
      rows:report.iv30.map(([d,v])=>[d,v,null,null])}]};
  }
  const api=Object.freeze({schema:1,paths,url,request,read,listing,record,rate,bond,close,events,valuation,trailing,options,ivOrder,ivSeed});
  if(typeof module!=='undefined')module.exports=api;
  else root.MarketData=api;
})(typeof window==='undefined'?globalThis:window);

