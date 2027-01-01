/* Reuse Market Intel's dated valuation snapshots and statement reconciliation.
   A chart has one basis throughout. Never reconstruct old multiples using today's EPS. */
(function (root) {
  'use strict';
  const E = root.CrossAssetEngine;
  const H = root.FinancialHistory;
  const cache = new Map();
  const archive = (root.MARKET_PRICE_BASE ||
    'https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/') +
    'nvda-history/2026-11-27/monthly.json';
  // Exact quote symbols and currencies from the companion 2026-11-27-r2 financials.
  // ASML.AS (EUR) and GOOGL Class A must not stand in for ASML US and GOOG Class C.
  const peers = new Map('NVDA AMD AVGO AMZN MSFT META AAPL TSM MU GOOGL'.split(' ').map(t => [t, [t, 'USD']]));
  peers.set('000660.KS', ['SKHY', 'KRW']);
  peers.set('005930.KS', ['005930', 'KRW']);
  const aliases = { GOOG: 'googl', '000660.KS': 'skhy', '005930.KS': '005930' };
  const bosSymbols = {
    '2222.SR': '2222 AB', 'BRK-B': 'BRK/B US', '601939.SS': '601939 CH', '688825.SS': '688825 CH'
  };
  const finite = Number.isFinite;
  const dates = m => [...m].sort(([a], [b]) => a.localeCompare(b));
  const day = () => new Date().toISOString().slice(0, 10);
  function read(url) {
    if (!cache.has(url)) {
      cache.set(url, (globalThis.MarketData?.request||root.fetch)(url, {signal: root.AbortSignal?.timeout?.(8500)}).then(response => {
        if (!response.ok) throw Error('Unavailable archive');
        return response.json();
      }).catch(() => { cache.delete(url); return null; }));
    }
    return cache.get(url);
  }
  const json = path => read('data/' + path + '.json');

  function historical(ticker, currency, doc) {
    const listing = peers.get(ticker);
    if (!listing || listing[1] !== currency || doc?.schemaVersion !== 1 ||
        doc.asOf !== '2026-11-27' || !Array.isArray(doc.tickers)) return null;
    const i = doc.tickers.indexOf(listing[0]);
    if (i < 0 || doc.tickers.lastIndexOf(listing[0]) !== i) return null;
    const pe = new Map(), pb = new Map();
    for (const [month, row] of Object.entries(doc.months || {})) {
      const cell = key => row[key]?.[i];
      const date = cell('Close Date');
      if (!E.dateOK(date) || !date.startsWith(month + '-') || date > doc.asOf ||
          date > day() || !E.good(cell('Close As Traded'))) continue;
      function add(series, key, end, disclosure) {
        if (E.good(cell(key)) && E.dateOK(cell(end)) && E.dateOK(cell(disclosure)) &&
            cell(end) <= cell(disclosure) && cell(disclosure) <= date) series.set(date, cell(key));
      }
      add(pe, 'P/E TTM x', 'TTM Net Income Period End', 'Earnings Disclosure Date');
      add(pb, 'P/B Latest Filed x', 'Book Equity Period End', 'Book Equity Disclosure Date');
    }
    if (!pe.size && !pb.size) return null;
    return { pe: dates(pe), pb: dates(pb), ratioLabels: ['Trailing P/E', 'P/B'],
      source: 'NVIDIA Historical', sourceUrl: archive, basis: 'Monthly · TTM earnings and filed book value',
      method: 'Monthly valuation archive, using only disclosures available by each close.' };
  }

  function forward(ticker, currency, doc, editions) {
    const id = bosSymbols[ticker] || (currency === 'USD' ? ticker + ' US' : null);
    const pe = new Map(), pb = new Map();
    const add = (date, earnings, book) => {
      if (!E.dateOK(date) || date > day()) return;
      if (E.good(earnings)) pe.set(date, earnings);
      if (E.good(book)) pb.set(date, book);
    };
    if (id && doc?.version === 1 && Array.isArray(doc.metrics) && Array.isArray(doc.securities)) {
      const securities = doc.securities.filter(r => r.ticker === id && r.currency === currency);
      const col = name => doc.metrics.findIndex(m => m[0] === name) + 1;
      const a = col('forward_pe'), b = col('forward_pb');
      if (securities.length === 1 && a && b) {
        const security = securities[0];
        for (const row of security.observations) {
          const prev = security.previous?.[row[doc.metrics.length + 1]];
          if (prev && prev[1] !== 'prior_ticker') continue;
          const [, report, quote] = doc.months[row[0]] || [];
          if (E.dateOK(quote) && quote <= report) add(report, row[a], row[b]);
        }
      }
    }
    for (const {row, reportDate} of editions || []) {
      if (id && row?.instrumentId === id && row.currency === currency &&
          E.dateOK(row.priceAsOf) && row.priceAsOf <= reportDate) add(reportDate, row.pe, row.pb);
    }
    if (!pe.size && !pb.size) return {pe: [], pb: [], ratioLabels: ['P/E', 'P/B'],
      source: 'Bank of Singapore', sourceUrl: 'stocks-beta2.html', basis: 'No matching valuation history',
      method: 'No dated valuation series was available for this listing and currency.'};
    return { pe: dates(pe), pb: dates(pb), ratioLabels: ['Forward P/E', 'Forward P/B'],
      source: 'Bank of Singapore', sourceUrl: 'stocks-beta2.html', basis: 'Forward estimates · BOS report dates',
      method: 'Forward P/E and P/B as published for this listing in BOS coverage.' };
  }

  async function recent(ticker, currency) {
    const bos = root.BOSEquity;
    if (!bos?.valuationHistoryFor) return [];
    let timer;
    try {
      const load = async () => {
        await bos.refresh();
        const item = bos.itemFor(ticker);
        return item?.ticker === ticker && item.currency === currency ? bos.valuationHistoryFor(item) : [];
      };
      return await Promise.race([load(), new Promise(resolve => {
        timer = root.setTimeout(() => resolve([]), 2400);
      })]);
    } catch { return []; }
    finally { root.clearTimeout(timer); }
  }

  async function ratios(ticker, currency) {
    const prior = peers.has(ticker) && historical(ticker, currency, await read(archive));
    if (prior) return prior;
    const [monthly, editions] = await Promise.all([json('stocks-beta2-monthly-history'), recent(ticker, currency)]);
    return forward(ticker, currency, monthly, editions);
  }

  function cashFlow(record, currency) {
    const rows = (record?.rows || []).filter(r => r[3] === currency && finite(r[2]));
    const unique = pattern => {
      const found = rows.filter(r => pattern.test(r[1].trim()));
      return found.length === 1 ? found[0][2] : null;
    };
    const operating = unique(/^(?:operating cash flow|net cash from operations|cash generated by operating activities|net cash (?:provided by(?: \(used in\))?|used in) operating activities)$/i);
    const purchases = unique(/^(?:(?:purchases (?:of|related to)|expenditures for|payments for acquisition of|additions to) property(?:, plant,?)? and equipment(?: and intangible assets|, net)?)$/i);
    // Normalised capex is a positive spend. Direct statement cash outflows are negative.
    const capex = unique(/^capital expenditures$/i) ?? (finite(purchases) && purchases <= 0 ? -purchases : null);
    return { operating, capex };
  }

  function statement(row, doc, extra, fx) {
    const annual = row.kind === 'year', kind = annual ? 'annual' : 'quarterly';
    const report = doc?.[kind]?.cash?.find(r => r.end === row.end &&
      E.dateOK(r.filed) && r.filed >= r.end && r.filed <= day() &&
      row.sources.some(s => s.url === r.url));
    const peer = extra?.filings?.find(r => r.ticker === row.ticker && r.end === row.end &&
      r.periods?.includes('Latest ' + kind) && row.sources.some(s => s.url === r.source));
    const cash = peer?.cash ? {operating: peer.cash['Operating cash flow'] * 1e6,
      capex: peer.cash['Capital expenditures'] * 1e6} : cashFlow(report, row.currency);
    const full = x => finite(x) ? x * 1e9 : null;
    const free = finite(cash.operating) && finite(cash.capex) && cash.capex >= 0 ? cash.operating - cash.capex : null;
    // Apply the same period-average FX rule to all flows, including negative quarters.
    const flows = row.currency === 'USD' ? {operatingCashFlow: cash.operating, freeCashFlow: free} : (() => {
      const period = fx[row.currency]?.points?.filter(p => p.date >= row.start && p.date <= row.end) || [];
      const average = row.start && period.length >= (annual ? 48 : 10) && period[0].date <= E.shift(row.start, 7)
        && period.at(-1).date >= E.shift(row.end, -7) ? period.reduce((sum, p) => sum + p.rate, 0) / period.length : null;
      const usd = n => finite(n) && E.good(average) ? n * average : null;
      return {operatingCashFlow: usd(cash.operating), freeCashFlow: usd(free)};
    })();
    return {date: row.end, label: row.label, currency: 'USD', revenue: full(row.revenue),
      netIncome: full(row.income), assets: full(row.assets), liabilities: full(row.liabilities),
      equity: full(row.equity), ...flows, eps: null, sources: row.sources, fxNote: row.fxNote};
  }

  async function filings(ticker) {
    if (!H) return {statements: [], annual: []};
    const file = 'historical-statements/' + (aliases[ticker] || ticker.toLowerCase());
    const foreign = ['TSM', 'ASML', '005930.KS', '000660.KS', 'TCEHY', '688825.SS', '601939.SS'].includes(ticker);
    // Restrict the shared 30-company loader to the active listing. Keep its source
    // validation, reconciliation, issuer fiscal periods and non-USD conversion intact.
    const inputs = {};
    const result = await H.load(async path => {
      if ((path.startsWith('historical-statements/') && path !== file) ||
          (path === 'fred-weekly-fx' && !foreign) || (path === 'nvda-peer-latest' && ticker !== 'AVGO')) return null;
      const data = inputs[path] = await json(path);
      return path.startsWith('cross-asset-') ? {[ticker]: data?.[ticker]} : data;
    });
    const rows = result.find(d => d.ticker === ticker)?.rows || [];
    const fx = H.fxTable(inputs['fred-weekly-fx']);
    const mapped = kind => rows.filter(r => r.kind === kind && r.end <= day())
      .map(r => statement(r, inputs[file], inputs['nvda-peer-latest'], fx));
    return {statements: mapped('quarter'), annual: mapped('year'), statementSource: 'Company filings · USD'};
  }

  async function load(ticker, currency) {
    if ((!E.roster.includes(ticker) && ticker !== 'GOOGL') || E.currencyFor(ticker) !== currency) throw Error('Unknown listing');
    // Alphabet's issuer accounts are shared. Its Class A and Class C shares have distinct valuations.
    const issuer = ticker === 'GOOGL' ? 'GOOG' : ticker;
    const [values, reports, supplement] = await Promise.allSettled([
      ratios(ticker, currency), filings(issuer), filingSeries(ticker,currency)
    ]);
    return {pe: [], pb: [], statements: [], annual: [], ratioLabels: ['P/E', 'P/B'],
      filingPE:supplement.value||[],
      ...values.value, ...reports.value, partial: values.status === 'rejected' || reports.status === 'rejected'};
  }
  async function filingSeries(ticker,currency){
    const D=root.MarketData;
    if(!D||currency!=='USD'||!root.MarketPrices)return [];
    const [doc,obs]=await Promise.all([read(D.url('eps')),root.MarketPrices.series(ticker,{allowSaved:true})]);
    if(!doc||!D.listing([obs.item],{ticker,currency,basis:'source_close_not_total_return'})||!obs.item.exchange)return [];
    return D.trailing(doc,obs);
  }
  // Leave the monthly archive untouched. Only a later, missing month can have
  // a separately labelled endpoint, using the exact close in the visible range.
  function trailingEndpoint(f,points){
    if(f.ratioLabels?.[0]!=='Trailing P/E'||!points.length||!f.pe.length)return null;
    const [date,price]=points.at(-1);
    const last=f.pe.findLast(row=>row[0]<=date);
    if(!last||last[0].slice(0,7)>=date.slice(0,7))return null;
    const row=f.filingPE?.find(r=>r[0]===date);
    return row&&row[2]?.filed<date&&row[2].ttm>0&&price/row[2].ttm===row[1]?row.slice(0,2):null;
  }
  // Matrix rows require separate trailing and forward histories, never a fallback
  // that displays one basis under the other basis's label.
  async function matrixRatios(ticker, currency) {
    if ((!E.roster.includes(ticker) && ticker !== 'GOOGL') || E.currencyFor(ticker) !== currency) throw Error('Unknown listing');
    const [prior, monthly, editions] = await Promise.all([
      peers.has(ticker) ? read(archive).then(doc => historical(ticker, currency, doc)) : null,
      json('stocks-beta2-monthly-history'), recent(ticker, currency)
    ]);
    const projected = forward(ticker, currency, monthly, editions);
    // Keep reported and derived series separate. Let the matrix give every dated archive cell first refusal.
    const filingPE=await filingSeries(ticker,currency).catch(()=>[]);
    return { trailing: prior?.pe || [], filingPE, forward: projected.pe || [] };
  }
  root.EquityFundamentals = {load, matrixRatios, trailingEndpoint};
})(typeof window === 'undefined' ? globalThis : window);
