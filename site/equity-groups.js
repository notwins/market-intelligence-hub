/* Shared selections for Market Intel multi-company reports. */
(function(root){
  'use strict';
  const priority=Object.freeze(['NVDA','AVGO','TSM','ASML','GOOGL','AAPL','AMZN','MSFT','META']);
  const symbols={'BRK-B':'BRK/B US','2222.SR':'2222 AB','601939.SS':'601939 CH','688825.SS':'688825 CH','005930.KS':'005930 KS','000660.KS':'000660 KS'};
  const local={'2222.SR':'SAR','005930.KS':'KRW','000660.KS':'KRW','601939.SS':'CNY','688825.SS':'CNY'};
  const read=(source,key)=>typeof source==='function'?source(key):source instanceof Map?source.get(key):source?.[key];
  function groups(roster,caps={},currencies={}){
    const available=[...new Set(roster)];
    const group1=priority.map(t=>t==='GOOGL'&&!available.includes(t)?'GOOG':t).filter(t=>available.includes(t));
    const rest=available.filter(t=>!group1.includes(t)&&!(t==='GOOG'&&group1.includes('GOOGL')));
    const cap=t=>{const v=read(caps,t);return Number.isFinite(v)&&v>0?v:null;};
    const sorted=rest.slice().sort((a,b)=>{
      const x=cap(a),y=cap(b);
      return x!==null&&y!==null?y-x:x!==null?-1:y!==null?1:available.indexOf(a)-available.indexOf(b);
    });
    const currency=t=>read(currencies,t)||local[t]||'USD';
    const usd=sorted.filter(t=>currency(t)==='USD'), other=sorted.filter(t=>currency(t)!=='USD');
    const split=Math.ceil(usd.length/2);
    return [
      {id:1,label:'Priority shares',tickers:group1},
      {id:2,label:'Larger USD shares',tickers:usd.slice(0,split)},
      {id:3,label:'Other USD shares',tickers:usd.slice(split)},
      {id:4,label:'Non-USD listings',tickers:other}
    ];
  }
  let rankingPromise;
  function ranking(roster,currencies){
    return rankingPromise??= (async()=>{
      try{
        const r=await root.fetch('data/stocks-beta2-monthly-history.json',{cache:'no-cache',signal:root.AbortSignal?.timeout?.(8000)});
        if(!r.ok)throw Error('Market caps unavailable');
        const d=await r.json();
        if(d.version!==1)throw Error('Invalid market cap archive');
        const i=d.metrics.findIndex(m=>m[0]==='market_cap_usd_bn')+1, caps={},dates={};
        if(!i)return {caps,dates};
        for(const ticker of roster){
          const c=read(currencies,ticker)||local[ticker]||'USD',id=symbols[ticker]||(c==='USD'?ticker+' US':'');
          const s=d.securities.filter(s=>s.ticker===id&&s.currency===c);
          if(s.length!==1)continue;
          for(const row of s[0].observations){
            const prev=s[0].previous?.[row[d.metrics.length+1]],date=d.months[row[0]]?.[2];
            if(prev&&prev[1]!=='prior_ticker')continue;
            if(typeof date==='string'&&date>(dates[ticker]||'')&&Number.isFinite(row[i])&&row[i]>0){
              caps[ticker]=row[i];dates[ticker]=date;
            }
          }
        }
        // The latest validated BOS record supersedes an older archived cap.
        const bos=root.BOSEquity;
        if(bos?.refresh&&bos?.recordFor){
          let timer;
          try{
            await Promise.race([bos.refresh(),new Promise(resolve=>{timer=setTimeout(resolve,2400)})]);
            for(const ticker of roster){
              const currency=read(currencies,ticker)||local[ticker]||'USD';
              const row=bos.recordFor({ticker,currency});
              if(row?.currency===currency&&Number.isFinite(row.marketCapUsdBillions)&&row.marketCapUsdBillions>0&&row.priceAsOf>=(dates[ticker]||'')){
                caps[ticker]=row.marketCapUsdBillions;dates[ticker]=row.priceAsOf;
              }
            }
          }catch{}finally{clearTimeout(timer);}
        }
        return {caps,dates};
      }catch{return {caps:{},dates:{}};}
    })();
  }
  root.MarketIntelEquityGroups={priority,groups,ranking};
  if(typeof module!=='undefined')module.exports=root.MarketIntelEquityGroups;
})(typeof window==='undefined'?globalThis:window);
