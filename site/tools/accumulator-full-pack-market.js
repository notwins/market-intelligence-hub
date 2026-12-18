/* Report series use the same closing-price service and filings as Market Intel. */
(() => {
  'use strict';
  const {day, iso} = window.AccumulatorFullPackModel;
  const earningsModel = window.SIEarnings ?? (typeof require === 'function' ? require('../si-earnings.js') : null);
  const tradeUrl = new URL('accumulator-trade-market.json', document.currentScript.src).href;
  const openUrl = 'https://stockanalysis.com/stocks/nvda/history/';
  const ivUrl = 'https://www.alphaquery.com/stock/NVDA/volatility-option-statistics/30-day/iv-mean';
  const filingsUrl = new URL('../data/historical-statements/nvda.json', document.currentScript.src).href;
  const earningsUrl = new URL('../data/earnings-history.json', document.currentScript.src).href;
  const bosUrl = new URL('../data/stocks-beta2-monthly-history.json?v=20261121', document.currentScript.src).href;
  const bosHistoryUrl = new URL('../stocks-beta2.html', document.currentScript.src).href;
  const historyUrl = new URL('../nvda-history.html', document.currentScript.src).href;
  const priceUrl = 'https://finance.yahoo.com/quote/NVDA/history/';
  const secUrl = 'https://www.sec.gov/edgar/browse/?CIK=1045810';
  const lastShareFiling = 'https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/nvda-20261025.htm';

  // Values missing from the Hub's statement rows, from the corresponding NVIDIA
  // earnings releases and the SEC statements of shareholders' equity.
  // Common shares are in millions, split-adjusted for 7 Jun 2024.
  const epsQ4 = {'2024-01-28': .493, '2025-01-26': .89, '2026-01-25': 1.76};
  const periodEndShares = {
    '2024-04-28': 24598, '2024-07-28': 24562, '2024-10-27': 24508,
    '2025-01-26': 24477, '2025-04-27': 24388, '2025-07-27': 24347,
    '2025-10-26': 24305, '2026-01-25': 24304, '2026-04-26': 24221,
    '2026-07-26': 24147, '2026-10-25': 24063
  };
  const shareFiled = {'2026-10-25': '2026-12-09'};

  const finite = (row, pattern) => {
    const n = row?.rows.find(([, label]) => pattern.test(label))?.[2];
    return Number.isFinite(n) ? n : null;
  };
  const equity = row => finite(row, /^(?:total )?(?:shareholders|stockholders).? equity$/i);
  const byEnd = reports => new Map(reports.map(row => [row.end, row]));
  const earnings = row => epsQ4[row.end] ?? (row.end < '2024-06-07' ? .1 : 1) *
    (finite(row, /^earnings per share . diluted$/i) ?? NaN);
  const closeEnough = data => data?.daily?.length > 2 && data.daily.at(-1)?.[0];
  const afterClose = (date, session) => Boolean(date && date < session);
  const chartDates = new Intl.DateTimeFormat('en-GB', {
    day:'2-digit',month:'short',year:'2-digit',timeZone:'UTC'
  });
  const dateLabel = value => chartDates.formatToParts(new Date(day(value)))
    .filter(part=>part.type!=='literal').map(part=>part.value.slice(0,3)).join('-');

  function sixMonthExtrema(daily) {
    const [end] = daily.at(-1);
    const [year, month, date] = end.split('-').map(Number);
    const last = new Date(Date.UTC(year,month-6,0)).getUTCDate();
    const start = iso(Date.UTC(year,month-7,Math.min(date,last)));
    const points = daily.filter(([date])=>date>=start);
    return {
      high:points.reduce((a,b)=>a[1]>b[1]?a:b),
      low:points.reduce((a,b)=>a[1]<b[1]?a:b)
    };
  }

  function earningsRows(prices,bos,financial,events) {
    if (!earningsModel) return [];
    const symbol = 'NVDA US', currency = 'USD';
    const reports = events?.companies?.find(row=>row.ticker==='NVDA')?.history;
    const results = earningsModel.confirmedReleases(symbol,currency,financial,reports);
    const listing = bos?.securities?.find(row=>row.ticker===symbol && row.currency===currency);
    const pe = (bos?.metrics?.findIndex(([key])=>key==='forward_pe') ?? -1)+1;
    const price = (bos?.metrics?.findIndex(([key])=>key==='price') ?? -1)+1;
    const snapshots = pe && price && listing ? listing.observations.map(row=>{
      const [,date,priceDate] = bos.months[row[0]] || [];
      return {date,priceDate,price:row[price],pe:row[pe]};
    }) : [];
    return earningsModel.rows(results,prices.daily,snapshots)
      .filter(row=>row.date<=prices.daily.at(-1)[0]);
  }

  function comparisonCloses(daily) {
    const latest = daily.at(-1);
    const [year, month, dayOfMonth] = latest[0].split('-').map(Number);
    const compareYear = year - 2;
    const lastDay = new Date(Date.UTC(compareYear, month, 0)).getUTCDate();
    const anniversary = iso(Date.UTC(compareYear, month-1, Math.min(dayOfMonth,lastDay)));
    function atOrBefore(target) {
      const row = daily.findLast(([date]) => date <= target);
      return row && day(target)-day(row[0]) <= 7*86400000 ? row : null;
    }
    return {latest, july:atOrBefore('2024-07-22'), twoYearsAgo:atOrBefore(anniversary)};
  }

  function forwardEstimate(bos, date, price) {
    if (!Array.isArray(bos?.metrics) || !Array.isArray(bos.securities) || !Array.isArray(bos.months)) return null;
    const epsIndex = bos.metrics.findIndex(([key]) => key === 'implied_forward_eps')+1;
    const nvda = bos.securities.find(row => row.ticker === 'NVDA US' && row.currency === 'USD');
    const row = epsIndex && nvda?.observations.findLast(item =>
      bos.months[item[0]]?.[1] <= date && item[epsIndex] > 0);
    return row ? {forward:price/row[epsIndex], forecast:bos.months[row[0]][1]} : null;
  }

  function comparisonData(prices, financials, bos) {
    const closes = comparisonCloses(prices.daily);
    return Object.fromEntries(Object.entries(closes).map(([key,row]) =>
      [key,row && {date:row[0], price:row[1], ...financials?.snapshots[key],
        ...forwardEstimate(bos,row[0],row[1])}]));
  }

  function valuation(payload, closes, latest) {
    const quarterly = byEnd(payload.quarterly.income);
    const balance = byEnd(payload.quarterly.balance);
    const latestAnnual = payload.annual.income.find(row => row.filed <= latest);
    const output = [...quarterly.values()].filter(row => row.filed <= latest).sort((a,b) => a.end.localeCompare(b.end)).map(row => {
      const book = balance.get(row.end);
      const shares = finite(book, /^common shares outstanding$/i) ??
        (Object.hasOwn(periodEndShares, row.end) ? periodEndShares[row.end] * 1e6 : null);
      return {
        end: row.end, label: row.label.replace(/ (20)(\d{2})$/, ' FY$2'), published: row.filed,
        bookPublished: shareFiled[row.end] ?? book?.filed,
        revenue: finite(row, /^revenue$/i), profit: finite(row, /^net income(?: to parent)?$/i),
        gross: finite(row, /^gross profit$/i), operating: finite(row, /^operating (?:income|profit)$/i),
        equity: equity(book), assets: finite(book, /^total assets$/i),
        liabilities: finite(book, /^total liabilities$/i), eps: earnings(row), shares
      };
    });
    const cutoff = new Date(day(latest));
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 2);
    const daily = closes.filter(([date]) => date >= iso(+cutoff)).flatMap(([date, price]) => {
      const known = output.filter(row => afterClose(row.published, date)).slice(-4);
      const book = output.findLast(row => row.shares > 0 && row.equity > 0 && afterClose(row.bookPublished, date));
      if (known.length !== 4 || !known.every(row => Number.isFinite(row.eps)) || !book) return [];
      const eps = known.reduce((sum, row) => sum + row.eps, 0);
      const bvps = book.equity / book.shares;
      return [{date, price, eps, bvps, pe: eps > 0 ? price / eps : null, pb: price / bvps,
        bookPeriod: book.end, bookPublished: book.bookPublished}];
    });
    function ratio(key) {
      const rows = daily.filter(row => Number.isFinite(row[key]));
      if (rows.length < 2) return null;
      const first = rows[0][key];
      const last = rows.at(-1)[key];
      const mean = rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
      const sd = Math.sqrt(rows.reduce((sum, row) => sum + (row[key] - mean) ** 2, 0) / (rows.length - 1));
      const change = n => 100 * (n / first - 1);
      return {first, last, change: change(last), z: sd ? (last - mean) / sd : 0,
        bands: [-2,-1,0,1,2].map(k => change(mean + k * sd)),
        points: rows.map(row => [day(row.date), change(row[key])])};
    }
    function snapshot(close) {
      if (!close) return null;
      const [date, price] = close;
      const known = output.filter(row => afterClose(row.published,date)).slice(-4);
      const last = known.at(-1);
      if (!last) return null;
      const book = output.findLast(row => row.shares > 0 && afterClose(row.bookPublished,date));
      const trailing = key => known.length === 4 && known.every(row => Number.isFinite(row[key]))
        ? known.reduce((sum, row) => sum + row[key], 0) : null;
      return {quarter:last.end, revenue:last.revenue, net:last.profit, gross:last.gross,
        operating:last.operating, assets:last.assets, liabilities:last.liabilities,
        sales12:trailing('revenue'), net12:trailing('profit'), eps:trailing('eps'),
        marketCap:book ? price*book.shares : null};
    }
    const snapshots = Object.fromEntries(Object.entries(comparisonCloses(closes)).map(([key,row]) => [key,snapshot(row)]));
    return {quarters: output.slice(-8), daily, pe: ratio('pe'), pb: ratio('pb'), snapshots,
      annual: latestAnnual && {end: latestAnnual.end, label: latestAnnual.label,
        revenue: finite(latestAnnual, /^revenue$/i), profit: finite(latestAnnual, /^net income(?: to parent)?$/i)}};
  }

  async function prices(market) {
    try {
      const source = window.MarketPrices;
      if (source) {
        const {daily, item} = await Promise.race([
          source.series('NVDA'),
          new Promise((_, reject) => AbortSignal.timeout(10000).addEventListener('abort', () => reject(Error('Price feed timed out.'))))
        ]);
        const initial = market.getState();
        if (item.ticker === 'NVDA' && item.currency === 'USD' && closeEnough({daily}) && daily.at(-1)[0] >= initial.latest[0]) {
          return {daily, label: (item.provider || 'Yahoo Finance') + ' via Market Intelligence Hub',
            url: item.history_url || priceUrl, fallback: false};
        }
      }
    } catch { /* Keep the dated Hub series when its live reader is unavailable. */ }
    const current = market.getState();
    if (!closeEnough(current)) throw Error('NVDA daily closing prices are unavailable.');
    return {daily: current.daily, label: current.source === 'Hub feed' ? 'Yahoo Finance via Market Intelligence Hub' : 'Saved Hub close series',
      url: priceUrl, fallback: current.source !== 'Hub feed'};
  }

  // Keep the same immutable observation set for the form, preview and export.
  async function tradeData(market) {
    const [hub, snapshot] = await Promise.all([
      prices(market),
      fetch(tradeUrl, {cache:'no-cache', signal:AbortSignal.timeout(8000)})
        .then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    const valid = snapshot?.ticker === 'NVDA' && snapshot.currency === 'USD';
    const rows = valid && Array.isArray(snapshot.prices) ? snapshot.prices : [];
    const saved = rows.map(([date,,close]) => [date,close]);
    const useSaved = saved.at(-1)?.[0] > hub.daily.at(-1)[0];
    const priced = useSaved ? {daily:saved, label:'Stock Analysis / NVDA', url:openUrl, fallback:true} : hub;
    const closes = new Map(priced.daily);
    const opens = new Map();
    for (const [date,open,close] of rows) {
      if (Number.isFinite(open) && open > 0 && Math.abs(closes.get(date) - close) < .005) opens.set(date,open);
    }
    const iv = valid && Array.isArray(snapshot.iv30) ? snapshot.iv30.filter(([date,value]) =>
      date <= priced.daily.at(-1)[0] && Number.isFinite(value) && value > 0) : [];
    return {...priced, opens, iv};
  }

  async function load(market, fixedPrices) {
    const [priced, financial, bos, events] = await Promise.all([
      fixedPrices ?? prices(market),
      fetch(filingsUrl, {cache: 'no-cache', signal: AbortSignal.timeout(8000)})
        .then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(bosUrl, {signal:AbortSignal.timeout(6000)})
        .then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(earningsUrl, {signal:AbortSignal.timeout(6000)})
        .then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    return {prices: priced, financials: financial && valuation(financial, priced.daily, priced.daily.at(-1)[0]),
      bos, earnings:earningsRows(priced,bos,financial,events)};
  }

  window.AccumulatorFullPackMarket = {load, tradeData, openUrl, ivUrl, valuation, comparisonData, earningsRows, sixMonthExtrema, dateLabel, bosHistoryUrl,
    historyUrl, secUrl, lastShareFiling};
})();
