/* Shared, read-only data access for present and future FRED visualisations. */
(() => {
  'use strict';
  const base = new URL('../data/fred/', document.currentScript.src);
  let pending;
  async function json(url) {
    const response = await (globalThis.MarketData?.request||fetch)(url,{cache:'no-store'});
    if (!response.ok) throw Error('Archive HTTP ' + response.status);
    const data=await response.json();
    if(Array.isArray(data.columns)&&Array.isArray(data.values)&&!Array.isArray(data.rows))data.rows=data.values.map(values=>Object.fromEntries(data.columns.map((name,i)=>[name,values[i]])));
    return data;
  }
  function resolve(relative) {
    const url = new URL(relative, base);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) throw Error('Invalid archive path');
    return url.href;
  }
  async function catalog() {
    if (!pending) pending = json(new URL('catalog.json', base)).then(data => {
      if (data.schema_version !== 1 || !Array.isArray(data.datasets)) throw Error('Unsupported archive schema');
      return data;
    }).catch(error => { pending = null; throw error; });
    return pending;
  }
  async function metadata(id) {
    const data = await catalog(), entry = data.datasets.find(row => row.id === id);
    if (!entry) throw Error('Unknown FRED archive dataset: ' + id);
    return entry;
  }
  // The archive remains immutable. Only live analytical views take their
  // FX and Treasury chart points from the Hub's shared history.
  let markets;
  async function withMarkets(data) {
    if (!markets) markets = Promise.all(['fred-daily','fed-monthly'].map(name =>
      json(new URL('../'+name+'.json',base)).catch(()=>null)));
    const [daily,monthly] = await markets;
    if (daily?.contractVersion !== 'fred-daily/1.0.0' || daily.verified_provider_refresh!==true) return data;
    const byCode = new Map(daily.series.filter(s=>!s.derived).map(s=>[s.provider_series,s]));
    const average = monthly?.series?.find(s=>s.provider_series==='DGS10');
    if (monthly?.verified_provider_refresh===true && monthly.daily_dataset_id===daily.id && average?.points.length) byCode.set('GS10',average);
    for (const row of data.datasets || Object.values(data.series||{})) {
      const item = byCode.get(row.id);
      if (!item?.points.length) continue;
      const target = row.default_series || row;
      const points = item.points;
      const source = row.id==='GS10' ? monthly : daily;
      const last = points.at(-1)[0];
      const nativeEnd=target.points.findLast(p=>Number.isFinite(p[1]))?.[0];
      if(nativeEnd && nativeEnd>last) continue;
      if(row.id!=='GS10'){
        const available=new Map(points);
        if(target.points.some(([d,v])=>d>=points[0][0]&&Number.isFinite(v)&&!Number.isFinite(available.get(d))))continue;
      }
      // Keep any native pre-backfill history without mixing vintages inside
      // the shared window, including provider gaps.
      target.points = [...target.points.filter(p=>p[0]<points[0][0]), ...points];
      row.sharedHistory = {first:points[0][0],last,retrieved:source.retrieved_at,route:source.retrieval_route};
      row.retrieved = source.retrieved_at;
      row.updated = last;
      if (row.id==='GS10') row.adjustment='Mean of daily H.15 observations in each completed month';
      if (!data.marketThrough || data.marketThrough<last) data.marketThrough=last;
    }
    if (data.marketThrough && data.snapshot>data.marketThrough) data.marketThrough=data.snapshot;
    if (data.marketThrough && typeof document!=='undefined') {
      const note=document.getElementById('fred-refresh-status');
      if (note && !note.querySelector('[data-market-history]')) {
        const link=document.createElement('a');
        link.href=new URL('../../fred-feed.html',base).href;
        link.dataset.marketHistory='';
        link.textContent=' · Treasury and FX charts use the shared feed. View dates and downloads ↗';
        note.append(link);
      }
    }
    return data;
  }
  window.FredArchive = Object.freeze({catalog, resolve, metadata, withMarkets,
    load: async id => json(resolve((await metadata(id)).json_url)),
    csvURL: async id => resolve((await metadata(id)).csv_url)});
})();
