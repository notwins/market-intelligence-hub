/* Keep one observation per issuer, statement type and reporting end date.
   Flow rows in the Hub archive are standalone quarters or full fiscal years. */
(function(root){
  'use strict';
  const E=root.CrossAssetEngine, valid=Number.isFinite;
  const aliases={GOOG:'googl','005930.KS':'005930','000660.KS':'skhy'};
  const names={'2222.SR':'Saudi Aramco','601939.SS':'China Construction Bank','688825.SS':'CXMT',TCEHY:'Tencent'};
  const currency={TSM:'TWD','005930.KS':'KRW','000660.KS':'KRW',ASML:'EUR','2222.SR':'SAR','601939.SS':'CNY','688825.SS':'CNY',TCEHY:'CNY'};
  // Opening dates from the linked 10-K / 10-Q for the first statement in
  // each short archive. A 52/53-week year need not begin on January 1.
  const firstStarts={
    AAPL:{'FY 2017':'2016-09-25','Q1 2017':'2016-09-25'},NVDA:{'FY 2017':'2016-02-01'},
    MSFT:{'FY 2017':'2016-07-01','Q2 2017':'2016-10-01'},MU:{'FY 2017':'2016-09-02','Q1 2017':'2016-09-02'},
    GOOG:{'FY 2016':'2016-01-01'},AMZN:{'FY 2016':'2016-01-01'},META:{'FY 2016':'2016-01-01'},
    AVGO:{'FY 2016':'2015-11-02'},AMD:{'FY 2016':'2015-12-27'}
  };
  const approved=source=>{
    try{const u=new URL(source.url);return u.protocol==='https:'&&!u.username&&!u.password&&
      /(^|\.)(sec\.gov|nvidia\.com|tsmc\.com|samsung\.com|skhynix\.com|sse\.com\.cn|fss\.or\.kr|micron\.com|aramco\.com|ccb\.com|cninfo\.com\.cn|hkexnews\.hk|tencent\.com|costco\.com|walmart\.com|visa\.com|tesla\.com|berkshirehathaway\.com|lilly\.com|jpmorganchase\.com|jnj\.com|mastercard\.com|chevron\.com|abbvie\.com|exxonmobil\.com|spacex\.com|broadcom\.com)$/.test(u.hostname);
    }catch{return false;}
  };
  const number=(s,cc,...patterns)=>{
    for(const re of patterns){
      const rows=(s?.rows||[]).filter(r=>r[3]===cc&&re.test(r[1].trim())&&valid(r[2]));
      if(rows.length===1)return rows[0][2];
    }
    return null;
  };
  function archived(t,doc) {
    if(!doc)return [];
    const cc=currency[t]||'USD',out=[];
    const annualBalances=new Map(doc.annual?.balance?.map(b=>[b.end,b]));
    for(const [kind,set] of [['quarter',doc.quarterly],['year',doc.annual]]){
      if(!Array.isArray(set?.income)||!Array.isArray(set.balance))continue;
      const income=new Map(set.income.map(v=>[v.end,v]));
      const balance=new Map(set.balance.map(v=>[v.end,v]));
      for(const end of new Set([...income.keys(),...balance.keys()])){
        const s=income.get(end), b=annualBalances.get(end)||balance.get(end);
        const note=[];
        const revenue=number(s,cc,/^(?:total )?(?:net )?revenues?$/i,/^(?:net )?sales$/i,
          /^sales to customers(?: \(note \d+\))?$/i,/^sales and other operating revenues$/i);
        const consolidated=number(s,cc,/^consolidated net income$/i,/^net income \(loss\) including noncontrolling interests$/i);
        const parent=number(s,cc,/^net income to parent$/i);
        const profit=consolidated??number(s,cc,/^net (?:income(?: \(loss\))?|loss|earnings)(?: (?:\(\d\))+)?$/i)??parent;
        if(consolidated===null&&valid(parent)&&parent===profit)note.push('Income attributable to the parent.');
        const assets=number(b,cc,/^total assets(?: \(a\))?$/i);
        let liabilities=number(b,cc,/^total liabilities(?: \(a\)| \*)?$/i);
        const equity=number(b,cc,/^total (?:equity|deficit)$/i,/^(?:total )?(?:share|stock)holders\s*['’] equity(?: \(deficit\))?$/i);
        if(E.good(assets)&&liabilities===null&&valid(equity)){
          const redeemable=number(b,cc,/^redeemable noncontrolling interest$/i);
          liabilities=assets-equity-(redeemable??0);
          note.push('Liabilities derived from reported assets and equity.'+(redeemable?' Net assets include redeemable interests.':''));
        }
        const prior=[...set.income,...(kind==='quarter'?[...annualBalances.values()]:[])].find(i=>i.end<end&&
          i.end>=E.shift(end,kind==='quarter'?-110:-380)&&i.end<=E.shift(end,kind==='quarter'?-72:-350));
        const start=prior?E.shift(prior.end,1):kind==='year'&&cc!=='USD'&&end.endsWith('-12-31')?
          end.slice(0,4)+'-01-01':firstStarts[t]?.[s?.label]??null;
        const sources=[s,b].filter(Boolean).map(o=>({url:o.url,label:(o.form||'Filing')+' · '+o.label}));
        out.push({kind,label:(s||balance.get(end)).label,start,end,currency:cc,revenue,income:profit,assets,liabilities,sources,note:note.join(' ')});
      }
    }
    return out;
  }
  function supplements(t,latest,peers){
    const list=[];
    if(t==='AVGO')for(const f of peers?.filings||[]){
      if(f.ticker!==t||f.end!=='2026-11-01')continue;
      const annual=f.periods.includes('Latest annual');
      list.push({kind:annual?'year':'quarter',label:annual?'FY 2026':'Q4 2026',start:f.start,end:f.end,currency:'USD',
        revenue:f.income.Revenue*1e6,income:f.income['Net income to parent']*1e6,assets:f.balance['Total assets']*1e6,
        liabilities:f.balance['Total liabilities']*1e6,sources:[{url:f.source,label:f.form}],note:'Income attributable to the parent.'});
    }
    const row=latest?.[t];
    if(!row)return list;
    // Only standalone figures from the linked reports. Never use trailing sums as a quarter.
    const extra={MU:['Q1 2027','2026-12-03',63613,47211],COST:['Q1 2027','2026-11-22',75767,2514],
      WMT:['Q3 2027','2026-10-31',null,null],V:['Q4 2026','2026-09-30',null,null]}[t];
    const label=extra?.[0]||'Q3 2026';
    if(row.balanceDate!==(extra?.[1]||(t==='JNJ'?'2026-09-27':'2026-09-30')))return list;
    const common={label,end:row.balanceDate,start:({COST:'2026-08-31',MU:'2026-09-04'})[t],currency:'USD',
      assets:valid(row.assets)?row.assets*1e6:null,liabilities:valid(row.liabilities)?row.liabilities*1e6:null,
      sources:row.sources,note:'Quarter-end balance from the linked statement.'};
    list.push({...common,kind:'quarter',revenue:valid(extra?.[2])?extra[2]*1e6:null,income:valid(extra?.[3])?extra[3]*1e6:null});
    if(t==='V')list.push({...common,kind:'year',label:'FY 2026',start:'2025-10-01',revenue:45903e6,income:23504e6});
    return list;
  }
  // A 52/53-week year can end in early January. Honour the issuer's
  // fiscal label, otherwise two JNJ annual reports can occupy the same slot.
  function bucket(end,kind,ticker,label=''){
    if(kind==='year')return +(label.match(/^FY\s+(\d{4})$/)?.[1]||end.slice(0,4));
    const y=+end.slice(0,4),m=+end.slice(5,7),q=Math.floor((m-1)/3);
    // Costco's February and May reports can both be nearest to March.
    // Align the 12/12/12/16-week fiscal sequence to the August/September year end.
    if(ticker==='COST'&&[2,5].includes(m))return 4*y+q;
    const previous=Date.UTC(y,q*3,0),next=Date.UTC(y,q*3+3,0);
    return 4*y+q-(Date.parse(end)-previous<next-Date.parse(end)?1:0);
  }
  function fxTable(weekly){
    const table={};
    for(const [cc,id] of Object.entries({TWD:'DEXTAUS',KRW:'DEXKOUS',CNY:'DEXCHUS',EUR:'DEXUSEU'})){
      const direct=cc==='EUR',unit=direct?'USD per EUR':cc+' per USD';
      const idx=weekly?.columns?.findIndex(c=>c.provider_series===id&&c.unit===unit)??-1;
      const points=idx<0?[]:weekly.observations.filter(p=>E.dateOK(p.date)&&E.good(p.values[idx]))
        .map(p=>({date:p.date,rate:direct?p.values[idx]:1/p.values[idx]}));
      table[cc]={points,id};
    }
    return table;
  }
  function convert(r,fx){
    const cc=r.currency;
    let flow=1,stock=1,fxNote='Reported in USD';
    const sources=[...r.sources];
    if(cc==='SAR'){flow=stock=1/3.75;fxNote='Issuer convention · 3.75 SAR per USD';}
    else if(cc!=='USD'){
      const series=fx[cc],p=(series?.points||[]).filter(x=>x.date<=r.end);
      const last=p.at(-1);
      stock=last&&last.date>=E.shift(r.end,-7)?last.rate:null;
      const period=p.filter(x=>r.start&&x.date>=r.start);
      const count=period.length;
      flow=stock&&count>=(r.kind==='year'?48:10)&&period[0].date<=E.shift(r.start,7)?
        period.reduce((s,x)=>s+x.rate,0)/count:null;
      fxNote=(flow?'Flow · '+count+' weekly fixes averaging '+flow.toPrecision(6):'Flow FX unavailable')+
        (stock?' · Balance · '+stock.toPrecision(6)+' on '+last.date:' · Balance FX unavailable')+' · USD per '+cc;
      if(series)sources.push({url:'https://fred.stlouisfed.org/series/'+series.id,label:'H.10 · '+series.id});
    }
    const usd=(n,rate)=>valid(n)&&E.good(rate)?n*rate/1e9:null;
    const revenue=usd(r.revenue,flow),income=usd(r.income,flow);
    const assets=usd(r.assets,stock),liabilities=usd(r.liabilities,stock);
    return {...r,sources,fxNote,revenue,income,assets,liabilities,
      equity:valid(assets)&&valid(liabilities)?assets-liabilities:usd(r.equity,stock),
      remainder:valid(revenue)&&valid(income)?revenue-income:null,slot:bucket(r.end,r.kind,r.ticker,r.label)};
  }
  function combine(t,rows,fx){
    const map=new Map();
    for(const r of rows){
      if(!E.dateOK(r.end)||!['quarter','year'].includes(r.kind)||r.currency!==(currency[t]||'USD')||
         !r.sources?.length||!r.sources.every(approved))continue;
      const key=r.kind+r.end;
      const target=map.get(key)||{ticker:t,kind:r.kind,label:r.label,end:r.end,currency:r.currency,sources:[],note:'',start:null};
      if(E.dateOK(r.start)){
        const length=(Date.parse(r.end)-Date.parse(r.start))/86400000+1;
        const maxQuarter=t==='COST'&&r.label.startsWith('Q4 ')?119:115;
        if(r.kind==='year'?length<350||length>380:length<70||length>maxQuarter)continue;
        target.start=r.start;
      }
      if(valid(r.revenue)&&valid(r.income)){target.revenue=r.revenue;target.income=r.income;}
      if(E.good(r.assets))target.assets=r.assets;
      if(valid(r.liabilities)&&r.liabilities>=0)target.liabilities=r.liabilities;
      if(valid(r.equity))target.equity=r.equity;
      if(r.note&&!target.note.includes(r.note))target.note+=(target.note?' ':'')+r.note;
      for(const s of r.sources)if(!target.sources.some(a=>a.url===s.url))target.sources.push({url:s.url,label:s.label||r.label});
      map.set(key,target);
    }
    return [...map.values()].map(r=>convert(r,fx)).filter(r=>valid(r.remainder)||valid(r.equity)).sort((a,b)=>a.end.localeCompare(b.end));
  }
  async function load(read){
    const get=path=>read(path).catch(()=>null);
    const [weekly,peers,latest,...books]=await Promise.all(['fred-weekly-fx','nvda-peer-latest','cross-asset-filings',
      'cross-asset-sec-periods','cross-asset-issuer-periods','cross-asset-decade-us','cross-asset-decade-tencent',
      'cross-asset-decade-bank-oil','cross-asset-decade-core','cross-asset-decade-ipo'].map(get));
    const fx=fxTable(weekly);
    return Promise.all(E.roster.map(async ticker=>{
      const doc=names[ticker]?null:await get('historical-statements/'+(aliases[ticker]||ticker.toLowerCase()));
      // Matched statement extracts take priority over shorter comparative
      // rows, which sometimes use a different definition of revenue.
      const reviewedByEnd=new Map();
      for(const row of books.flatMap(book=>book?.[ticker]||[])){
        const key=row.kind+row.end;
        // Replace a partial comparison only when the new extract preserves its figures.
        const prior=reviewedByEnd.get(key);
        if(row.sources?.length&&row.sources.every(approved)&&(!prior||
          ['revenue','income','assets','liabilities','equity'].every(k=>!valid(prior[k])||valid(row[k]))))
          reviewedByEnd.set(key,row);
      }
      const reviewed=[...reviewedByEnd.values()];
      const complete=new Set(reviewed.filter(r=>[r.revenue,r.income,r.assets,r.liabilities].every(valid)&&
        r.sources?.length&&r.sources.every(approved)).map(r=>r.kind+r.end));
      const fallback=[...archived(ticker,doc),...supplements(ticker,latest,peers)];
      const rows=[...fallback.filter(r=>!complete.has(r.kind+r.end)),...reviewed];
      return {ticker,name:doc?.name||names[ticker]||ticker,rows:combine(ticker,rows,fx)};
    }));
  }
  const api={load,archived,combine,convert,fxTable,bucket};
  root.FinancialHistory=api;
  if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
