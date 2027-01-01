(function(root){
'use strict';
// The four nearest quoted conventional issues at 30 Nov 2026 are fixed here.
// A changing universe must not splice another security into the same series.
function observed(data, catalogue, asOf = Date.now()) {
  const url = 'https://www.wsj.com/market-data/bonds/treasuries';
  const targets = [
    [5], // The shortest quoted issue was 6.96 years. No comparable five-year issue.
    [10, 'US912810PT97', 4.75, '2037-02-15'],
    [15, 'US912810QW18', 3, '2042-05-15'],
    [20, 'US912810UV88', 5, '2046-05-15'],
    [25, 'US912810SZ21', 2, '2051-08-15']
  ];
  const validDay = s => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0,10) === s;
  const stamp = s => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().replace('.000Z','Z') === s;
  const eastern = new Intl.DateTimeFormat('en-US', {
    timeZone:'America/New_York', year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'
  });
  function afterSession(time, date) {
    const p = Object.fromEntries(eastern.formatToParts(time).map(v => [v.type,v.value]));
    const day = [p.year,p.month,p.day].join('-');
    return day > date || (day === date && +p.hour >= 17);
  }
  // WSJ quotes points plus 32nds and eighths of a 32nd per $100 face.
  function decode(s) {
    const m = /^(\d{1,3})\.(\d{2})([0-7])0?$/.exec(s);
    return m && +m[2] < 32 ? +m[1] + (+m[2])/32 + (+m[3])/256 : NaN;
  }
  function valid(q, issued, maturity) {
    if (!q || !validDay(q.date) || q.date !== q.observed_at || q.time_precision !== 'date_only' ||
        q.date < issued || q.date >= maturity || [0,6].includes(new Date(q.date).getUTCDay()) ||
        !stamp(q.retrieved_at) || Date.parse(q.retrieved_at) > asOf ||
        q.retrieved_at > data.checked_at || !afterSession(Date.parse(q.retrieved_at),q.date)) return false;
    return q.source === 'WSJ' && q.source_url === url && /^[0-9a-f]{64}$/.test(q.source_sha256) &&
      /^[0-9a-f]{24}$/.test(q.observation_id) && q.bid > 0 && q.ask >= q.bid && q.ask <= 250 &&
      q.bid === decode(q.bid_raw) && q.ask === decode(q.ask_raw);
  }
  // All four issues have regular semiannual coupons on the 15th. Use actual
  // calendar days within the coupon period at the valuation date (no T+1 shift).
  function accrual(date, maturity, halfCoupon) {
    const d = new Date(date);
    const month = d.getUTCFullYear()*12 + d.getUTCMonth() - (d.getUTCDate() < 15 ? 1 : 0);
    const last = month - (month - new Date(maturity).getUTCMonth() + 12) % 6;
    const year=Math.floor(last/12);
    const from=Date.UTC(year,last%12,15), to=Date.UTC(year,last%12+6,15);
    return {last, interest:halfCoupon * (d.getTime()-from)/(to-from)};
  }
  return targets.map(([years, isin, coupon, maturity]) => {
    const row = {ticker:'UST '+years+'Y', years, isin, maturity, coupon, source:'WSJ · bid/ask mid', url,
      name:isin?'US Treasury '+coupon+'% · '+maturity:'US Treasury · 5 years', priceSeries:[], series:[], reason:''};
    const gap = reason => ({...row, reason, priceSeries:[], series:[]});
    if (!isin) return gap('No matching five-year Treasury quote history');
    if (data?.schema_version !== 1 || catalogue?.schema_version !== 1 || !stamp(data.checked_at) ||
        !Array.isArray(data.instruments) || !Array.isArray(catalogue.instruments)) return gap('Treasury feed unavailable');
    const matches = catalogue.instruments.filter(c => Array.isArray(c) &&
      (c[0] === isin || (c[2] === coupon && c[4] === maturity)));
    const instruments = data.instruments.filter(i => i?.id === isin || i?.isin === isin);
    const c = matches[0], b = instruments[0];
    if (matches.length !== 1 || c[0] !== isin || c[1] !== 'Bond' || c[2] !== coupon ||
        !validDay(c[3]) || c[4] !== maturity || instruments.length !== 1 || b.id !== isin ||
        b.isin !== isin || b.currency !== 'USD' || b.coupon !== coupon || b.maturity !== maturity ||
        b.source !== 'WSJ' || b.source_url !== url) return gap('Issue identity or coupon not verified');
    const history = data.history?.[isin], tail = data.latest?.[isin];
    if (!Array.isArray(history) || !history.length) return gap('No dated quotes');
    const last = history.at(-1);
    if (!valid(tail,c[3],maturity) || tail.observation_id !== last?.observation_id ||
        tail.date !== last.date || tail.bid !== last.bid || tail.ask !== last.ask ||
        tail.source_sha256 !== last.source_sha256) return gap('Latest quote not verified');
    const quotes = new Map(), ids = new Set();
    let previous;
    for (const q of history) {
      if (!valid(q,c[3],maturity) || ids.has(q.observation_id) || (previous && q.date < previous.date) ||
          q.revision_of !== quotes.get(q.date)?.observation_id) return gap('Quote evidence or revision mismatch');
      quotes.set(q.date,q);
      ids.add(q.observation_id);
      previous=q;
    }
    // Dated indicative midpoint marks. Reinvest nominal coupon cash at the
    // first available dirty midpoint on/after its due date. No spread, fees
    // or cash interest. Never create quotes for missing days.
    let prior, level=100;
    for (const [date,q] of quotes) {
      const clean=(q.bid+q.ask)/2;
      const {last,interest}=accrual(date,maturity,coupon/2);
      const dirty=clean+interest;
      if (prior) level *= (dirty + (last-prior.last)/6 * (coupon/2)) / prior.dirty;
      row.priceSeries.push({date,value:clean});
      row.series.push({date,value:level});
      prior={last,dirty};
    }
    return row;
  });
}

// Fed GSW constant-tenor scenario. Price the aging security first, then rebalance.
// Each tenor uses continuous annual zero yields at N and N-1, in percent.
const source='https://www.federalreserve.gov/data/yield-curve-tables/feds200628.csv';
function modeled(curve) {
  const nodes=[4,5,9,10,14,15,19,20,24,25];
  if(curve?.source!==source||String(curve.nodes)!==String(nodes)||!Array.isArray(curve.levels)||
      !curve.levels.length||curve.unit!=='SVENY, percent per year, continuous compounding')return [];
  for(const [i,line] of curve.levels.entries()){
    if(line.length!==11||!/^\d{4}-\d\d-\d\d$/.test(line[0])||!Number.isFinite(Date.parse(line[0]))||
       (i&&line[0]<=curve.levels[i-1][0])||line.slice(1).some(x=>!Number.isFinite(x)||x<=-5||x>=40))return [];
  }
  return [5,10,15,20,25].map(years=>{
    let value=100,prior,series=[];
    const idx=nodes.indexOf(years)+1;
    for(const row of curve.levels) {
      const date=row[0];
      if(prior){
        const days=(Date.parse(date)-Date.parse(prior[0]))/86400000;
        if(days>4){series=[];value=100;}
        else {
          const elapsed=days/365.2425;
          const start=-prior[idx]*years/100;
          const aged=-(row[idx]*years*(1-elapsed)+row[idx-1]*(years-1)*elapsed)/100;
          value*=Math.exp(aged-start);
        }
      }
      series.push({date,value});prior=row;
    }
    return {ticker:'Zero '+years+'Y',name:'Modeled '+years+'-year zero coupon',years,series,url:source,source:'Fed GSW · SVENY'};
  });
}
async function load() {
  const read=async path=>{try{
    const response=await (globalThis.MarketData?.request||root.fetch)('data/'+path+'.json',{cache:'no-cache'});
    return response.ok?await response.json():null;
  }catch{return null;}};
  const [marks,cat,curve]=await Promise.all(['Bond Prices - Type JSON - 16-Nov-03.10','treasury-catalogue','cross-asset-zero-curve'].map(read));
  return {observed:observed(marks,cat),modeled:modeled(curve)};
}
const api={observed,modeled,load};
root.CrossAssetTreasuries=api;
if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
