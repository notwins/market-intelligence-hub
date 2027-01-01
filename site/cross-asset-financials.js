/* Financial amounts are in reporting units in the Hub statement archive, millions
   in the SEC supplement, and USD billions only at the chart boundary. */
(function (root) {
  'use strict';
  const E = root.CrossAssetEngine;
  const aliases = {GOOG:'googl','005930.KS':'005930','000660.KS':'skhy'};
  // Issuers outside the historical-statements archive. Source columns are FY25,
  // 9M25, 9M26, then 30 Sep 2026 assets / liabilities / total equity.
  const external = {
    '2222.SR':{
      name:'Saudi Aramco', currency:'SAR', unit:1e6,
      sales:[1559342,1170642,1348203], profit:[350210,283580,380551],
      balances:[2769253,911314,1857939],
      fy:'https://www.aramco.com/-/media/publications/corporate-reports/reports-and-presentations/2025/fy/saudi-aramco-fy-2025-full-financials-english.pdf#page=14',
      q3:'https://www.aramco.com/-/media/publications/corporate-reports/reports-and-presentations/2026/q3/saudi-aramco-q3-2026-interim-report-english.pdf#page=27'
    },
    TCEHY:{
      name:'Tencent',currency:'CNY',unit:1e6,
      sales:[751766,557395,608579],profit:[229801,170712,182508],
      balances:[2346717,1048773,1297944],
      fy:'https://www1.hkexnews.hk/listedco/listconews/sehk/2026/0318/2026031800388.pdf#page=2',
      q3:'https://www1.hkexnews.hk/listedco/listconews/sehk/2026/1118/2026111800448.pdf#page=18'
    },
    '601939.SS':{
      name:'China Construction Bank',currency:'CNY',unit:1e6,
      sales:[740871,560281,623558],profit:[339790,258446,275623],
      balances:[48725437,44756028,3969409],
      fy:'https://www1.hkexnews.hk/listedco/listconews/sehk/2026/0327/2026032701092.pdf#page=24',
      q3:'https://ebank1.ccb.com/eng/attachDir/2026/10/2026103017360842922.pdf#page=12'
    },
    '688825.SS':{
      name:'CXMT',currency:'CNY',unit:1,
      sales:[61799321546.81,32083668103.24,269024106510.18],profit:[7144237147.99,-5980261959.41,196532288837.68],
      balances:[672535210198.62,244385126458.98,428150083739.64],
      fy:'https://static.cninfo.com.cn/finalpage/2026-07-22/1225435990.PDF#page=209',
      q3:'https://static.cninfo.com.cn/finalpage/2026-10-31/1225649723.PDF#page=7'
    }
  };
  function issuer(ticker,weekly) {
    const {name,currency,unit,sales,profit,balances,fy,q3}=external[ticker];
    const trailing=([year,prior,current])=>(year-prior+current)*unit;
    const [assets,liabilities,equity]=balances.map(n=>n*unit);
    return scale({ticker,name,currency,assets,liabilities,equity,revenue:trailing(sales),income:trailing(profit),
      start:'2025-10-01',balanceDate:'2026-09-30',period:'2025-10-01 – 2026-09-30',
      sources:[{url:fy,label:'FY 2025'},{url:q3,label:'Q3 2026'}],
      reason:'FY 2025 less 9M 2025 plus 9M 2026. Consolidated profit.'+
        (ticker==='601939.SS'?' Bank revenue is operating income before expenses and impairment.':'')},weekly);
  }
  const columns = ['revenue','income','assets','liabilities','equity'];
  const parentIncome = /^(?:net income to parent|net income applicable to common stockholders|net income attributable to common stockholders|consolidated net income attributable to walmart|net income \(loss\) attributable to (?:exxonmobil|chevron corporation)|net earnings attributable to (?:abbvie inc\.|berkshire shareholders)|net income \(loss\) attributable to shareholders - basic and diluted)$/i;
  const parentEquity = /^(?:(?:total )?(?:parent |walmart |chevron corporation )?(?:shareholders|stockholders)['’] equity|mastercard incorporated stockholders' equity)$/i;
  const minority = /noncontrolling|minority interest/i;
  const sources = /^(www\.sec\.gov|nvidianews\.nvidia\.com|investor\.tsmc\.com|images\.samsung\.com|dart\.fss\.or\.kr|investors\.micron\.com|investor\.costco\.com)$/;
  const eligible = url => {
    try { const u=new URL(url); return u.protocol==='https:' && sources.test(u.hostname); }
    catch {return false;}
  };
  const field = (statement,currency,re) => {
    const match=statement?.rows?.filter(r=>r[3]===currency && re.test(r[1]));
    return match?.length===1 && Number.isFinite(match[0][2]) ? match[0][2] : null;
  };
  function scale(statement, weekly) {
    const {currency,balanceDate,start}=statement;
    let flow=1, stock=1;
    if(currency==='SAR') {
      flow=stock=1/3.75;
      statement.fxNote='Aramco’s reporting convention · 3.75 SAR per USD for both measures.';
    } else if(currency!=='USD') {
      const id={TWD:'DEXTAUS',KRW:'DEXKOUS',EUR:'DEXUSEU',CNY:'DEXCHUS'}[currency];
      const direct=currency==='EUR';
      const unit=direct?'USD per EUR':currency+' per USD';
      const index=weekly?.columns?.findIndex(c=>id && c.provider_series===id && c.unit===unit)??-1;
      const obs=index<0?[]:weekly.observations.filter(r=>E.dateOK(r.date)&&r.date>=start&&r.date<=balanceDate&&E.good(r.values[index]));
      const usd=r=>direct?r.values[index]:1/r.values[index];
      const last=obs.at(-1);
      stock=last && last.date>=E.shift(balanceDate,-7) ? usd(last) : null;
      flow=stock && obs.length>=48 && obs[0].date<=E.shift(start,7) ? obs.reduce((sum,r)=>sum+usd(r),0)/obs.length : null;
      if(stock) statement.sources.push({url:'https://fred.stlouisfed.org/series/'+id,label:'H.10 · '+id});
      statement.fxNote=(flow?'Flows at '+flow.toPrecision(6)+' USD per '+currency+' (mean of '+obs.length+' weekly observations)':'Flow FX unavailable')+
        (stock?' · Balance at '+last.values[index]+' '+unit+' on '+last.date:' · Balance FX unavailable');
    } else statement.fxNote='Reported in USD';
    for(const k of columns) {
      const factor=(k==='revenue'||k==='income')?flow:stock;
      statement[k]=factor && Number.isFinite(statement[k]) ? statement[k]*factor/1e9 : null;
    }
    if(statement.valuation) {
      const basis=statement.valuation;
      statement.valuation={...basis, income:flow && Number.isFinite(basis.income) ? flow*basis.income/1e9 : null,
        equity:stock && Number.isFinite(basis.equity) ? stock*basis.equity/1e9 : null};
    }
    return statement;
  }
  function archive(ticker,doc,weekly) {
    const q=doc.quarterly, bs=q.balance[0], four=q.income.slice(0,4);
    if(!E.dateOK(bs.end)||!eligible(bs.url))throw Error('Balance sheet unavailable');
    const currency=bs.rows.find(r=>/^total assets\b/i.test(r[1]))?.[3];
    const read=re=>field(bs,currency,re);
    const assets=read(/^total assets(?: \(a\))?$/i);
    let liabilities=read(/^total liabilities(?: \(a\)| \*)?$/i);
    let equity=read(/^total (?:equity|deficit)$/i)??read(/^(?:total )?(?:share|stock)holders\s*['’] equity$/i);
    const notes=[];
    if(Number.isFinite(assets)&&Number.isFinite(liabilities)&&assets-liabilities!==equity) {
      equity=assets-liabilities;
      notes.push('Net assets = assets less liabilities, including any outside interests.');
    } else if(Number.isFinite(assets)&&Number.isFinite(equity)&&liabilities===null) {
      const redeemable=read(/^redeemable noncontrolling interest$/i);
      liabilities=assets-equity-(redeemable??0);
      equity=assets-liabilities;
      notes.push(redeemable?'Net assets include redeemable interests. Liabilities by difference.':'Liabilities = assets less total equity.');
    }
    if(!Number.isFinite(liabilities)) notes.push('No verified liability and equity split.');
    const ordinal=o=>{const m=/^Q([1-4]) (\d{4})$/.exec(o.label);return m?4*Number(m[2])+Number(m[1]):NaN;};
    const complete=four.length===4 && four[0].end===bs.end && four.every((o,i)=>
      eligible(o.url) && E.dateOK(o.end) && ordinal(o)===ordinal(four[0])-i &&
      (!i || (o.end>=E.shift(four[i-1].end,-110) && o.end<=E.shift(four[i-1].end,-74))));
    const sum=(re, alternate=null)=>{
      if(!complete)return null;
      const parts=four.map(o=>field(o,currency,re)??alternate?.(o));
      return parts.every(Number.isFinite)?parts.reduce((s,n)=>s+n,0):null;
    };
    const revenue=sum(/^(?:total )?(?:net )?revenues?$/i);
    const consolidated=sum(/^consolidated net income$/i);
    const income=consolidated??sum(/^net income(?: to parent)?$/i);
    if(revenue===null||income===null)notes.push('Four consecutive verified quarterly flows unavailable.');
    if(consolidated!==null)notes.push('Consolidated profit.');
    else if(complete&&four.some(o=>o.rows.some(r=>r[1]==='Net income to parent')))notes.push('Income attributable to the parent where separately reported.');
    const links=(complete?four:[bs]).map(o=>({url:o.url,label:o.label||o.end}));
    const start=complete && E.dateOK(q.income[4]?.end)?E.shift(q.income[4].end,1):null;
    const attributable=sum(parentIncome,o=>o.rows.some(r=>minority.test(r[1]))?null:field(o,currency,/^net (?:income|earnings)$/i));
    const parent=read(parentEquity)??(bs.rows.some(r=>minority.test(r[1]))?null:read(/^total equity$/i));
    const valuation={date:bs.end,url:bs.url,income:attributable,equity:parent};
    return scale({ticker,name:doc.name,currency,start,period:complete?(start||four[3].label)+' – '+bs.end:null,
      balanceDate:bs.end,revenue,income,assets,liabilities,equity,valuation,sources:links,reason:notes.join(' ')},weekly);
  }
  function supplement(ticker,name,row) {
    if(!E.dateOK(row.balanceDate)||!row.sources?.length||!row.sources.every(s=>eligible(s.url))) throw Error('Filing evidence unavailable');
    if(row.currency && row.currency!=='USD')throw Error('Unexpected reporting currency');
    const scaled={...row,ticker,name:row.name||name,currency:'USD',fxNote:'Reported in USD',
      reason:row.reason||[row.basis,row.arithmetic].filter(Boolean).join(' ')};
    for(const k of columns) scaled[k]=Number.isFinite(row[k])?row[k]/1000:null;
    if([scaled.assets,scaled.equity,scaled.liabilities].every(Number.isFinite) &&
        Math.abs(scaled.assets-scaled.liabilities-scaled.equity)>1e-8) {
      scaled.equity=scaled.liabilities=null;
      scaled.reason+=' The supplied balance split does not reconcile.';
    }
    return scaled;
  }
  function broadcom(feed) {
    const annual=feed?.filings?.find(f=>f.ticker==='AVGO'&&f.periods.includes('Latest annual'));
    if(!annual)return null;
    return {revenue:annual.income.Revenue,income:annual.income['Net income to parent'],assets:annual.balance['Total assets'],
      equity:annual.balance['Total equity'],liabilities:annual.balance['Total liabilities'],balanceDate:annual.end,
      period:annual.start+' – '+annual.end,sources:[{url:annual.source,label:annual.form}],reason:'Four quarters from the fiscal-year release.'};
  }
  async function load(get=async path=>{
    const r=await (globalThis.MarketData?.request||root.fetch)('data/'+path+'.json',{cache:'no-cache',signal:AbortSignal.timeout(20000)});
    if(!r.ok)throw Error('Financial source unavailable');
    return r.json();
  }) {
    const [weekly,peers,extra]=await Promise.all(['fred-weekly-fx','nvda-peer-latest','cross-asset-filings'].map(path=>get(path).catch(()=>null)));
    return Promise.all(E.roster.map(async ticker=>{
      const {name,currency}=external[ticker]||{name:ticker,currency:'USD'};
      try{
        if(external[ticker])return issuer(ticker,weekly);
        const doc=await get('historical-statements/'+(aliases[ticker]||ticker.toLowerCase())).catch(()=>null);
        const row=extra?.[ticker]||(ticker==='AVGO'?broadcom(peers):null);
        if(row && (!doc || row.balanceDate>=doc.quarterly.balance[0].end)) {
          const result=supplement(ticker,doc?.name||name,row);
          // Some consolidated figures include noncontrolling interests.
          // Reuse the separately identified parent amounts where audited.
          try { if(doc)result.valuation=archive(ticker,doc,weekly).valuation; } catch { /* Ratios stay unavailable. */ }
          return result;
        }
        if(doc) {
          const result=archive(ticker,doc,weekly);
          const filed=peers?.filings?.find(f=>ticker==='NVDA'&&f.ticker===ticker&&f.end===result.balanceDate&&f.form==='10-Q');
          if(eligible(filed?.source))result.sources.unshift({url:filed.source,label:filed.form});
          return result;
        }
      }catch{ /* An invalid filing cannot suppress the remaining companies. */ }
      return {ticker,name,currency,period:null,balanceDate:null,revenue:null,income:null,assets:null,liabilities:null,equity:null,
        sources:[],fxNote:'',reason:'Verified financial statements unavailable.'};
    }));
  }
  root.CrossAssetFinancials={load};
  if(typeof module!=='undefined')module.exports={load,archive,scale,supplement};
})(typeof window==='undefined'?globalThis:window);
