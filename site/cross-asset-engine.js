/* Shared date, currency and return rules. All levels stay unrounded until display. */
(function (root) {
  'use strict';
  // Pinned Earnings Quality group. A change to the feed's order cannot change membership.
  const roster = 'AAPL NVDA MSFT GOOG AMZN TSM 2222.SR SPCX META AVGO TSLA BRK-B LLY WMT 005930.KS JPM V MU XOM AMD JNJ 000660.KS MA ASML ABBV TCEHY COST 601939.SS 688825.SS CVX'.split(' ');
  const indices = ['^GSPC','^NDX','^STI','^SP500TR','^XNDX'];
  const currencyFor = ticker => ({'2222.SR':'SAR','005930.KS':'KRW','000660.KS':'KRW',
    '601939.SS':'CNY','688825.SS':'CNY','^STI':'SGD'})[ticker] || 'USD';
  const day = 86400000, iso = d => new Date(d).toISOString().slice(0,10);
  const shift = (d,n) => iso(Date.parse(d)+n*day);
  const weekday = d => new Date(d).getUTCDay();
  const month = (d,n=0) => iso(Date.UTC(+d.slice(0,4),+d.slice(5,7)-1+n,1)).slice(0,7);
  const good = n => Number.isFinite(n) && n>0;
  const dateOK = d => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && iso(d)===d;
  const closures = new Map();
  function holidays(y) {
    if (closures.has(y)) return closures.get(y);
    const nth = (m,w,n) => {
      const d=iso(Date.UTC(y,m-1,1));
      return shift(d,(w-weekday(d)+7)%7+7*(n-1));
    };
    const observed = d => shift(d,weekday(d)===6?-1:weekday(d)===0?1:0);
    // Gregorian Easter and the NYSE Good Friday closure.
    const a=y%19,b=Math.floor(y/100),c=y%100;
    const h=(19*a+b-Math.floor(b/4)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30;
    const l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7;
    const p=h+l-7*Math.floor((a+11*h+22*l)/451)+114;
    const mayEnd=y+'-05-31';
    const dates = new Set([observed(y+'-01-01'),nth(1,1,3),nth(2,1,3),
      iso(Date.UTC(y,Math.floor(p/31)-1,p%31-1)),shift(mayEnd,-((weekday(mayEnd)+6)%7)),
      observed(y+'-07-04'),nth(9,1,1),nth(11,4,4),observed(y+'-12-25')]);
    if(y>=2022) dates.add(observed(y+'-06-19'));
    if(y===2025) dates.add('2025-01-09');
    closures.set(y,dates);
    return dates;
  }
  function session(d) { return weekday(d)>0 && weekday(d)<6 && !holidays(+d.slice(0,4)).has(d); }
  function prior(d) { while(!session(d)) d=shift(d,-1); return d; }
  function completed(now=new Date()) {
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
    const d=[parts.year,parts.month,parts.day].join('-');
    return prior(+parts.hour>=17?d:shift(d,-1));
  }
  function end(m,weekly=false) {
    const d=shift(month(m,1)+'-01',-1);
    return prior(weekly?shift(d,-((weekday(d)+2)%7)):d);
  }
  function boundaries(cut,weekly=false,count=49) {
    if(!dateOK(cut))return [];
    const m=month(cut), dates=[];
    for(let i=count-1;i>=0;i--) dates.push(end(month(m,-i),weekly));
    if(dates.at(-1)>cut) {
      if(weekly) dates[dates.length-1]=prior(shift(cut,-((weekday(cut)+2)%7)));
      else dates[dates.length-1]=cut;
    }
    return [...new Set(dates)];
  }
  function rates(daily,weekly) {
    const fx={};
    for(const [code,id] of [['CNY','DEXCHUS'],['SGD','DEXSIUS'],['KRW','DEXKOUS']]) {
      const valid=x=>x?.id==='USD/'+code && x.provider_series===id && x.unit===code+' per USD';
      const i=weekly?.columns?.findIndex(valid)??-1;
      const points=daily?.series?.find(x=>valid(x)&&x.frequency==='daily')?.points ||
        (i<0?[]:weekly.observations.map(x=>[x.date,x.values[i]]));
      const values=new Map(points.filter(([d,v])=>dateOK(d)&&good(v)));
      fx[code]={values,latest:[...values.keys()].sort().at(-1),url:'https://fred.stlouisfed.org/series/'+id,id};
    }
    return fx;
  }
  function usd(points,currency,fx) {
    const result=new Map();
    for(const [date,price] of points) {
      const localPerUSD=currency==='USD'?1:fx[currency]?.values.get(date);
      if(good(price)&&good(localPerUSD)&&dateOK(date)) result.set(date,price/localPerUSD);
    }
    return result;
  }
  function listing(ticker,raw,fx,cut,options={}) {
    const kind=ticker.startsWith('^')?'index':'equity';
    const total=['^SP500TR','^XNDX'].includes(ticker);
    const basis=total?'total':'price';
    const empty={ticker,name:ticker,kind,basis,values:new Map(),reason:'No verified history'};
    if(!raw)return empty;
    const {item,quote,daily}=raw;
    const currency=options.currency || currencyFor(ticker);
    if(item.ticker!==ticker||item.currency!==currency||item.basis!==(total?'published_total_return_index':'source_close_not_total_return')||
       !dateOK(quote?.date)||!good(quote.close)||daily.at(-1)?.[0]!==quote.date||daily.at(-1)[1]!==quote.close)
      return {...empty,reason:'Listing, close or basis mismatch'};
    const clean=daily.filter(([d])=>d<=cut);
    const latest=clean.at(-1)?.[0],status=quote.status;
    const values=options.local ? new Map(clean) : usd(clean,currency,fx);
    // These histories already carry the source's split basis. Never reapply a split
    // or add dividends. Quarantine an apparent unadjusted factor pending review.
    const breaks=[];
    clean.forEach(([date,v],i)=>{
      if(!i)return;
      const r=clean[i-1][1]/v;
      if([2,3,4,5,6,7,8,10,15,20,25,50,100].some(n=>Math.min(Math.abs(r/n-1),Math.abs(1/r/n-1))<.08))breaks.push(date);
    });
    return {ticker,name:item.name,kind,basis,latest,status,currency,exchange:item.exchange||'Nasdaq index',
      source:item.provider,url:item.history_url,fx:fx[currency],values,breaks,
      review:status==='basis_review'?month(quote.date)+'-01':null,
      reason:!options.local&&currency!=='USD'&&!fx[currency]?.latest?'No matched '+currency+' exchange rates':''};
  }
  function issue(row,dates,basis) {
    if(row.basis!==basis)return 'Different return basis';
    if(row.reason)return row.reason;
    if(dates.length<2)return 'Choose two closes';
    if(row.review&&dates.at(-1)>=row.review)return 'Basis under review';
    if(row.breaks?.some(d=>d>dates[0]&&d<=dates.at(-1)))return 'Possible split or price break';
    for(let i=0;i<dates.length;i++) {
      const date=dates[i];
      if(i && (date<=dates[i-1] || month(date)!==month(dates[i-1],1)))return 'Missing monthly boundary';
      if(!good(row.values.get(date))) {
        if(date>row.latest)return 'Last close '+row.latest;
        if(row.fx&&!row.fx.values.has(date))return 'No FX on '+date;
        return 'No close on '+date;
      }
    }
    return '';
  }
  function change(row,dates,basis) {
    if(issue(row,dates,basis))return null;
    let growth=1;
    for(let i=1;i<dates.length;i++)growth*=row.values.get(dates[i])/row.values.get(dates[i-1]);
    return growth-1;
  }
  function volatility(row,dates,basis,weekly) {
    const full=dates.filter(d=>d===end(month(d),weekly)).slice(-13),returns=[];
    for(let i=full.length-1;i>0;i--) {
      const r=change(row,full.slice(i-1,i+1),basis);
      if(r===null)break;
      returns.push(r);
    }
    const n=returns.length;
    if(n<6)return {n,value:null};
    const mean=returns.reduce((s,x)=>s+x,0)/n;
    return {n,value:Math.sqrt(12*returns.reduce((s,x)=>s+(x-mean)**2,0)/(n-1))};
  }
  function rank(rows,all,dates,basis,weekly=false) {
    const window=all.filter(d=>d<=dates.at(-1));
    return rows.map(row=>({row,ret:change(row,dates,basis),risk:volatility(row,window,basis,weekly),why:issue(row,dates,basis)}))
      .sort((a,b)=>(b.ret??-Infinity)-(a.ret??-Infinity)||a.row.ticker.localeCompare(b.row.ticker));
  }
  function decompose(f) {
    const parts=(total,a,b)=>Number.isFinite(total)&&Number.isFinite(a)&&Number.isFinite(b)?
      {total,a,b,lo:Math.min(0,a)+Math.min(0,b),hi:Math.max(0,a)+Math.max(0,b)}:null;
    return [parts(f.revenue,f.income,f.revenue-f.income),parts(f.assets,f.liabilities,f.equity)];
  }
  // Keep membership independent of price rankings and which rows currently qualify.
  const groups=[
    {title:'UST',members:[5,10,15,20,25].map(n=>'UST '+n+'Y')},
    {title:'Indices',members:['^GSPC','^NDX','^STI']},
    ...[0,10,20].map(i=>({title:'Companies '+(i+1)+'–'+(i+10),members:roster.slice(i,i+10)}))
  ];
  function key(row) {
    if(row.kind==='bond')return row.ticker.replace(/^Zero /,'UST ');
    return ({'^SP500TR':'^GSPC','^XNDX':'^NDX'})[row.ticker]||row.ticker;
  }
  function toggleGroup(selected,members) {
    const keep=new Set(selected);
    const remove=members.every(t=>keep.has(t));
    for(const t of members)if(remove)keep.delete(t);else keep.add(t);
    return [...keep];
  }
  // A provider refresh cannot resolve depositary cash, FX or withholding.
  // Release only after reconciling the ADR notices and adjustment basis.
  const holds=Object.freeze({TSM:'ADR dividend basis under review · price only'});
  function adjusted(row,snapshot,cut) {
    if(row.kind!=='equity')return row;
    if(holds[row.ticker])return {...row,basis:'total',values:new Map(),reason:holds[row.ticker],
      source:'Citi · ADR notices',url:'https://depositaryreceipts.citi.com/adr/guides/pgm_dispaDivd.aspx?cusip=874039100&pageId=15&subpageID=113',
      status:'Adjusted return withheld',latest:null};
    const s=snapshot?.series?.[row.ticker];
    const unavailable={...row,basis:'total',values:new Map(),latest:null,reason:'No verified adjustment'};
    if(!s||!row.latest||row.basis!=='price'||s.currency!==row.currency||s.exchange!==row.exchange||
      !dateOK(snapshot.start)||!dateOK(snapshot.end)||!Array.isArray(s.factors)||
      !/^[a-f0-9]{64}$/.test(s.sha256)||!s.url?.startsWith('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(row.ticker)+'?'))
      return unavailable;
    const values=new Map();
    let prev,latest;
    for(const point of s.factors){
      if(!Array.isArray(point)||point.length!==2)return unavailable;
      const [d,f]=point;
      if(!dateOK(d)||!good(f)||d<snapshot.start||d>snapshot.end||(prev&&prev>=d))return unavailable;
      prev=d;
      if(d>cut||d>row.latest)continue;
      latest=d;
      if(row.values.has(d))values.set(d,row.values.get(d)*f);
    }
    return {...row,values,latest,basis:'total',source:'Yahoo · adjusted',url:s.url,reason:row.reason||(!latest?'No adjustment on date':'')};
  }
  const api={roster,indices,currencyFor,completed,session,shift,month,end,boundaries,rates,usd,listing,issue,change,rank,volatility,decompose,dateOK,good,groups,key,toggleGroup,adjusted,holds};
  root.CrossAssetEngine=api;
  if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
