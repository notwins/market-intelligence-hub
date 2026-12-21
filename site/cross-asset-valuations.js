/* Valuation multiples at the latest validated listing price. */
(function (root) {
  'use strict';
  const E = root.CrossAssetEngine;
  const M = root.MarketComparisons;
  const G = root.CrossAssetGrid;
  const metrics = {
    forwardPE: 'Forward P/E',
    trailingPE: 'Trailing P/E',
    book: 'Latest filed P/B',
    forwardPB: 'Forward P/B',
  };
  const adjustedBasis = new Set(['basis_review', 'fetch_failed', 'source_unverified', 'manual_source']);
  const ratio = (n, d) => E.good(n) && E.good(d) ? n / d : null;
  const scale = (n, f) => E.good(n) && E.good(f) ? n * f : null;

  function readPrice(ticker, market, bos, today) {
    const item = market.resolve(ticker);
    const exact = item?.ticker === ticker && item.currency === E.currencyFor(ticker)
      && item.basis === 'source_close_not_total_return';
    const fallback = bos.itemFor(ticker);
    const listing = exact ? item : fallback?.currency === E.currencyFor(ticker) ? fallback : null;
    const coverage = listing ? bos.valuationFor(listing) : null;
    const raw = exact ? market.rawQuote(item) : null;
    const close = E.good(raw?.close) && E.dateOK(raw?.date) && raw.date <= today ? raw : null;
    const ref = coverage?.row;
    const price = E.good(ref?.price) && E.dateOK(ref.priceAsOf) && ref.priceAsOf <= today
      && (!close || coverage.current && (ref.priceAsOf > close.date || ref.priceAsOf === close.date && adjustedBasis.has(close.status)));
    const mark = price ? {
      close: ref.price, date: ref.priceAsOf, sourceLabel: 'BOS reference', sourceUrl: coverage.sourceUrl,
      retained: !coverage.current,
    } : close && { ...close, retained: adjustedBasis.has(close.status) || close.status === 'provider_lag' };
    return { ticker, name: listing?.name || ticker, currency: listing?.currency || E.currencyFor(ticker), coverage, mark };
  }

  function valuation(spot, filings, breaks = []) {
    const { coverage, mark, anchorClose } = spot;
    const anchor = coverage?.row;
    const anchorDate = anchor?.priceAsOf;
    const move = ratio(mark?.close, anchor?.price);
    // Both prices must still represent the same share basis. The close can lag
    // its reference during a vendor outage, so only move a ratio forward.
    const match = ratio(anchorClose, anchor?.price);
    const sameBasis = mark?.date >= anchorDate && (mark.sourceLabel === 'BOS reference' || Math.abs(match - 1) <= .05)
      && !adjustedBasis.has(mark.status) && !breaks.some(date => date > anchorDate && date <= mark.date);
    const reprice = sameBasis && coverage?.current && !mark.retained;
    const ratioDate = reprice ? mark.date : anchorDate;
    const factor = reprice ? move : 1;
    const cap = scale(anchor?.marketCapUsdBillions, factor);
    const usable = E.dateOK(ratioDate) && E.dateOK(filings?.date) && filings.date <= ratioDate;
    return {
      forwardPE: scale(anchor?.pe, factor), forwardPB: scale(anchor?.pb, factor), ratioDate, reprice, cap,
      dividend: E.dateOK(anchorDate) && Number.isFinite(anchor?.dividendYieldPct) ? anchor.dividendYieldPct : null,
      trailingPE: usable ? ratio(cap, filings.income) : null,
      book: usable ? ratio(cap, filings.equity) : null,
      filings: usable ? filings : null,
    };
  }

  function unavailable(row, metric) {
    if (metric === 'forwardPE' || metric === 'forwardPB') return 'No positive BOS estimate';
    if (!E.good(row.coverage?.row.marketCapUsdBillions)) return 'No matched market cap';
    const value = metric === 'trailingPE' ? row.filings?.income : row.filings?.equity;
    const label = metric === 'trailingPE' ? 'TTM earnings' : 'parent equity';
    return Number.isFinite(value) ? 'Non-positive ' + label : 'No verified ' + label;
  }

  function mount(section) {
    const metric = section.querySelector('#multiple');
    const status = section.querySelector('.mc-status'), list = section.querySelector('.mc-list');
    let rows;
    const source = (href, text) => /^https:\/\//.test(href)
      ? '<a href="' + M.esc(href) + '" target="_blank" rel="noopener noreferrer">' + M.esc(text) + '</a>'
      : M.esc(text);
    const multiple = value => Number.isFinite(value) ? M.number(value, 1) + '×' : '—';
    function draw() {
      if (!rows) return;
      const key = metric.value;
      const sorted = rows.slice().sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1) || a.ticker.localeCompare(b.ticker));
      const available = sorted.filter(r => Number.isFinite(r[key]));
      const scale = M.range(available.map(row => row[key]));
      const dates = sorted.map(row => row.mark?.date).filter(Boolean).sort();
      status.innerHTML = '<strong>' + available.length + ' of ' + rows.length + ' companies with '
        + M.esc(metrics[key]) + '</strong>' + (dates.length ? ' · Latest available price ' + M.day(dates.at(-1)) : '');
      const others = Object.entries(metrics).filter(([id]) => id !== key);
      const heat = G.heat(sorted, [...Object.keys(metrics), 'close'], (r, k) => k === 'close' ? r.currency : '');
      const head = ['Company', metrics[key] + ' comparison', 'Latest share price', ...others.map(([, label]) => label), 'Valuation inputs'];
      list.innerHTML = '<table class="mc-valuations"><thead><tr>' +
        head.map((h, i) => '<th scope="col"' + (i >= 3 && i < head.length - 1 ? ' class="mc-num"' : '') + '>' + M.esc(h) + '</th>').join('')
        + '</tr></thead><tbody>' + sorted.map(row => {
          const price = row.mark;
          const quote = price ? G.paint(heat(row, 'close'), M.number(price.close) + ' ' + M.esc(row.currency))
            + '<small>' + M.day(price.date) + ' · ' + source(price.sourceUrl, price.sourceLabel)
            + (price.retained ? ' · Dated' : '') + '</small>' : '—';
          const bos = row.coverage;
          return '<tr><th scope="row"><span class="mc-company">' + M.logo(row.ticker) + '<span>' + M.esc(row.ticker)
            + '<small>' + M.esc(row.name) + '</small></span></span></th><td>'
            + (Number.isFinite(row[key]) ? M.bar(row[key], scale, 'value', multiple(row[key]), heat(row, key)) : M.esc(unavailable(row, key)))
            + '</td><td>' + quote + '</td>'
            + others.map(([k]) => '<td class="mc-num"' + (Number.isFinite(row[k]) ? '' : ' title="' + M.esc(unavailable(row, k)) + '"')
              + '>' + G.paint(heat(row, k), multiple(row[k])) + '</td>').join('')
            + '<td>' + (bos ? source(bos.sourceUrl, 'BOS ' + M.day(bos.reportDate))
              + '<small>' + (row.reprice ? 'Priced ' : 'BOS price ') + M.day(row.ratioDate) + '</small>' : '—')
            + (row.filings ? '<small>' + source(row.filings.url, 'Filed period ' + M.day(row.filings.date)) + '</small>' : '') + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    metric.addEventListener('change', draw);
    return {
      update(prices, financial, series) {
        const statements = new Map(financial.map(row => [row.ticker, row.valuation]));
        const splits = new Map(series.map(row => [row.ticker, row.breaks]));
        rows = prices.map(price => ({ ...price, close: price.mark?.close,
          ...valuation(price, statements.get(price.ticker), splits.get(price.ticker)) }));
        draw();
        return rows;
      },
    };
  }

  const api = { readPrice, valuation, mount };
  root.CrossAssetValuations = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
