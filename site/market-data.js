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
  function treasuryPrice(doc,isin,currency,date){
    const rows=doc?.schema_version===1&&day(date)&&currency==='USD'&&/^US[A-Z0-9]{10}$/.test(isin)?
      doc.observations.filter(o=>o.date===date).flatMap(o=>o.prices.filter(p=>p[0]===isin)):[];
    const price=rows.length===1&&positive(rows[0][1])?rows[0][1]:null;
    return record('treasury',isin,'treasury_eod',date,price,'USD per 100','TreasuryDirect FedInvest EOD',
      'No unique FedInvest observation for ISIN, USD and session',{currency,checked:doc?.checked_at});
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
    const fallback=obs.lineage?null:feed.snapshot?.();
    const revision=obs.lineage?obs.lineage.byDate[date]||obs.item.history.sha256:
      fallback?.revisions?.[date.slice(0,7)]||obs.item.history.sha256;
    return record('prices',item.id,'close',date,point?.[1],item.unit,item.basis,null,
      {ticker:item.ticker,exchange:item.exchange,currency:item.currency,provider:item.history_url,retained:!!obs.saved,status:obs.quote?.status,generation:obs.lineage?.generation??fallback?.generation,revision:point?revision:null});
  }
  // Filing dates without an acceptance time become usable on the next session.
  // The anchor certifies the exact listing, unit and price adjustment basis reviewed by the producer.
  function events(doc,item,points){
    const code=item?.ticker,anchor=doc?.anchors?.[code],rows=doc?.series?.[code],review=doc?.coverage?.[code];
    if(doc?.schema_version!==1||!day(doc.as_of)||!Array.isArray(rows)||
       item.currency!=='USD'||item.basis!=='source_close_not_total_return')return [];
    if(!review&&['C','GD','NEE','TSM'].includes(code))return []; // Older snapshots lack the reconciled review.
    if(doc.coverage&&(!review||!day(review.through)||!day(review.filed)||!day(review.end)||
       review.end>review.filed||review.id!==item.id||review.exchange!==item.exchange||review.currency!==item.currency))return [];
    const adr=code==='TSM';
    if(adr){
      // The register verifies this immutable US history. A replacement needs another basis review.
      if(review?.unit!=='USD per ADR'||item.exchange!=='NYSE'||!review.history_sha256||
          review.history_sha256!==item.history?.sha256)return [];
    }else{
      const match=Array.isArray(anchor)&&points.find(p=>p[0]===anchor[0]);
      if(!match||!positive(match[1])||!positive(anchor[1])||Math.abs(match[1]/anchor[1]-1)>.001)return [];
    }
    const link=i=>Number.isInteger(i)&&/^https:\/\/[a-z0-9.-]+\//i.test(doc.sources?.[i])?doc.sources[i]:'';
    const sorted=rows.filter(r=>Array.isArray(r)&&r.length===10&&day(r[0])&&day(r[1])&&r[1]<=r[0]).map(r=>({
      date:r[0],end:r[1],ttm:Number.isFinite(r[2])?r[2]:null,last:Number.isFinite(r[3])?r[3]:null,
      review,unit:review?.unit,
      basis:r[4],lastEnd:r[5],quarterUrl:link(r[6]),annualUrl:link(r[7]),ytdUrl:link(r[8]),priorUrl:link(r[9])
    })).sort((a,b)=>a.date.localeCompare(b.date));
    if(adr)for(const [index,row] of sorted.entries()){
      const q=sorted.slice(Math.max(0,index-3),index+1);
      if(row.lastEnd!==row.end||!Number.isFinite(row.last)||!row.quarterUrl.startsWith('https://pr.tsmc.com/')||
         !row.basis?.includes('USD per ADR'))return [];
      if(row.ttm==null)continue;
      if(q.length!==4||q.some((v,i)=>i&&(v.date<=q[i-1].date||
          v.end!==new Date(Date.UTC(+q[i-1].end.slice(0,4),+q[i-1].end.slice(5,7)+3,0)).toISOString().slice(0,10)))||
          Math.abs(q.reduce((n,r)=>n+r.last,0)-row.ttm)>1e-8)return [];
      row.components=q.map(x=>x.quarterUrl);
    }
    return sorted;
  }
  const adrBasis=Object.freeze({id:'tsm',exchange:'NYSE',currency:'USD',unit:'USD per ADR',shareBasis:'issuer diluted ADR'});
  const ordinaryBasis=Object.freeze({id:'2330',exchange:'TWSE',currency:'TWD',unit:'TWD per ordinary share',shareBasis:'issuer diluted ordinary'});
  function quarters(reported,reviewed,item){
    // A statement for an ordinary share can never suppress or replace an ADR release.
    const adr=item?.ticker==='TSM'||item?.id==='tsm'||reviewed.some(e=>e.review?.id==='tsm');
    const matches=(row,asset)=>['id','exchange','currency','unit','shareBasis'].every(k=>row[k]===asset[k]);
    const key=r=>JSON.stringify([r.end,r.id,r.exchange,r.currency,r.unit,r.shareBasis]);
    if(adr&&item&&['id','exchange','currency'].some(k=>item[k]!==adrBasis[k]))return [];
    const result=reported.filter(r=>!adr||matches(r,adrBasis)&&day(r.filed)&&r.end<=r.filed&&
      Number.isFinite(r.eps)&&reviewed.some(e=>e.end===r.end&&e.last===r.eps&&e.quarterUrl===r.url&&e.date===r.filed));
    const keys=new Set(result.map(key));
    for(const e of reviewed){
      if(e.lastEnd!==e.end||!day(e.lastEnd)||!day(e.date)||e.lastEnd>e.date||!Number.isFinite(e.last)||!e.quarterUrl)continue;
      if(adr&&(!e.review||e.unit!==adrBasis.unit||!matches({...e.review,shareBasis:'issuer diluted ADR'},adrBasis)||
         !e.quarterUrl.startsWith('https://pr.tsmc.com/english/news/')))continue;
      if(item&&e.review&&['id','currency','exchange'].some(k=>e.review[k]!==item[k]))continue;
      const row={end:e.lastEnd,filed:e.date,eps:e.last,unit:e.unit||'USD per share, split-normalised',
        basis:e.unit?'Issuer diluted EPS · '+e.unit:'Diluted EPS · USD/share · split-normalised',url:e.quarterUrl,
        ...(adr?adrBasis:{id:e.review?.id,exchange:e.review?.exchange,currency:e.review?.currency,shareBasis:'split-normalised'})};
      if(keys.has(key(row)))continue;
      // Untagged legacy rows have no listing contract. Preserve their historical primary line.
      if(!adr&&reported.some(r=>r.end===row.end&&!r.id&&!r.currency&&!r.shareBasis&&(!r.unit||r.unit==='per share')))continue;
      result.push(row);keys.add(key(row));
    }
    return result.sort((a,b)=>(a.filed||'').localeCompare(b.filed||'')||a.end.localeCompare(b.end));
  }
  function ordinaryQuarters(doc,item,statements=[]){
    const series=doc?.ordinary?.TSM;
    if(item?.ticker!=='TSM'||item.id!=='tsm'||item.exchange!=='NYSE'||item.currency!=='USD'||
       doc?.schema_version!==1||!day(doc.as_of)||!Array.isArray(series?.rows)||
       Object.keys(ordinaryBasis).some(k=>series[k]!==ordinaryBasis[k]))return [];
    const result=[];
    for(const [end,filed,eps,ref] of series.rows){
      const url=doc.sources?.[ref];
      if(!day(end)||!day(filed)||end>filed||filed>doc.as_of||!Number.isFinite(eps)||
         !/^https:\/\/pr\.tsmc\.com\/english\/news\/\d+$/.test(url)||
         !doc.series?.TSM?.some(r=>r[0]===filed&&r[1]===end&&r[6]===ref))continue;
      const confirmation=statements.find(r=>r.end===end&&r.eps===eps&&r.currency==='TWD'&&
        r.unit===ordinaryBasis.unit&&day(r.filed)&&r.filed>=filed);
      result.push({...ordinaryBasis,end,filed,eps,url,basis:'Issuer diluted EPS',confirmation});
    }
    return result.sort((a,b)=>a.filed.localeCompare(b.filed));
  }
  function assessment(rows,cutoff,date,price){
    const review=rows.at(-1)?.review;
    const through=review?.through??cutoff;
    const absent=reason=>({value:null,reason,through});
    if(!day(date)||!day(through))return absent('Invalid session or review date');
    if(!rows.length)return absent('No verified listing, EPS unit or split match');
    if(date>through)return absent('Stale · listing reviewed through '+through);
    const e=rows.findLast(x=>x.date<date);
    if(!e)return absent('No earlier disclosure');
    if(review&&review.filed<date&&(e.date<review.filed||e.end<review.end))
      return absent('Stale · newer disclosure on '+review.filed+' requires reconciliation');
    const reason=e.ttm==null?'Missing comparable TTM EPS':!positive(e.ttm)?'P/E needs positive TTM EPS':
      !positive(price)?'Missing closing price':null;
    const {review:coverage,...disclosure}=e;
    return {through,reason,value:{...disclosure,pe:reason?null:price/e.ttm}};
  }
  function valuation(rows,cutoff,date,price){
    return assessment(rows,cutoff,date,price).value;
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
  async function observe(q){
    const {metric,date}=q;
    if(metric==='close')return close(q,date);
    if(metric==='rate')return rate(await read('daily'),q.id,date);
    if(metric==='treasury_eod')return treasuryPrice(await read('treasury'),q.isin,q.currency,date);
    if(['bid','ask','yield_pct'].includes(metric))return bond(await read('bonds'),q.isin,q.currency,date,metric);
    if(!['iv','ttm_eps','trailing_pe'].includes(metric))throw Error('Unknown metric');
    const P=root.MarketPrices;
    await P.refresh();
    const item=listing(P.instruments(),q);
    const observed=metric==='iv',source=observed?(q.days===60?'iv60':'iv'):'eps';
    const unit=observed?'%':metric==='ttm_eps'?'USD / share':'x';
    const missing=reason=>record(source,item?.id||null,metric,date,null,unit,null,reason);
    if(!item||!day(date)||!item.exchange||!item.currency)return missing('Unmatched listing or date');
    const context={ticker:item.ticker,exchange:item.exchange,currency:item.currency};
    if(observed){
      if(![30,60,90,180].includes(q.days))return missing('Unsupported option tenor');
      const keys=q.days===60?['iv60','seed60']:['iv',...(item.ticker==='NVDA'?['reviewed','open']:[])];
      for(const key of keys){
        const doc=await read(key).catch(()=>null);
        const index=options(item.ticker,item.currency,[key==='open'?ivSeed(doc):doc]);
        const value=index.byDate.get(date)?.[q.days];
        if(positive(value))return record(key,item.id,metric,date,value,unit,'Observed mean options IV',null,
          {...context,days:q.days,provider:index.sources.get(date+'|'+q.days),checked:doc.checked_at});
      }
      return missing('No verified option observation for this tenor and date');
    }
    const [doc,obs]=await Promise.all([read('eps'),P.series(item.id,{allowSaved:true})]);
    const price=obs.daily.find(r=>r[0]===date)?.[1];
    if(!positive(price))return missing('No matching closing session');
    if(!listing([obs.item],{id:item.id,...context,basis:item.basis}))return missing('Listing changed during refresh');
    const {value:e,through,reason}=assessment(events(doc,obs.item,obs.daily),doc.as_of,date,price);
    if(!e)return {...missing(reason),...context,cutoff:through};
    return record('eps',item.id,metric,date,metric==='ttm_eps'?e.ttm:e.pe,metric==='ttm_eps'&&e.unit||unit,e.basis,
      reason,{...context,period:e.end,filed:e.date,cutoff:through,links:e.components||[...new Set([e.quarterUrl,e.annualUrl,e.ytdUrl,e.priorUrl].filter(Boolean))],
        estimated:e.basis?.startsWith('Estimated')||false,priceSource:url('prices'),retained:!!obs.saved});
  }
  const api=Object.freeze({schema:1,observe,quarters,ordinaryQuarters,paths,url,request,read,listing,record,rate,bond,treasuryPrice,close,events,assessment,valuation,trailing,options,ivOrder,ivSeed});
  if(typeof module!=='undefined')module.exports=api;
  else root.MarketData=api;
})(typeof window==='undefined'?globalThis:window);
