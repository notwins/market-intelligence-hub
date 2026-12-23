(function () {
  'use strict';

  const D = window.EquityVolatilityData;
  const E = window.CrossAssetEngine;
  const prices = window.MarketPrices;
  const base = new URL('.', document.currentScript.src);
  const manifestUrl = 'https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/manifest.json';
  const nvdaIvUrl = 'https://www.alphaquery.com/stock/NVDA/volatility-option-statistics/30-day/iv-mean';
  const listings = new Map(E.roster.map(ticker => [ticker, E.currencyFor(ticker)]));
  const el = id => document.getElementById('vol-' + id);
  const stock = el('stock'), date = el('date'), tenor = el('tenor'), period = el('period');
  const status = el('status'), plot = el('chart'), coverage = el('coverage');
  const download = el('download'), downloadAll = el('download-all');
  const exportStatus = el('export-status'), importStatus = el('import-status');
  const day = 86400000;
  const dateText = new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeZone: 'UTC'});
  const percent = value => value === null ? '—' :
    value.toLocaleString('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
  let selected = null, requestId = 0, imported = new Map(), exportInProgress = false;

  async function getJson(path) {
    const response = await fetch(new URL(path, base), {cache: 'no-cache'});
    if (!response.ok) throw new Error('Data unavailable.');
    return response.json();
  }

  const sources = Promise.allSettled([
    getJson('tools/accumulator-trade-market.json').then(report => {
      if (report.ticker !== 'NVDA' || report.currency !== 'USD' || !Array.isArray(report.iv30)) {
        throw new Error('Unexpected NVDA IV data.');
      }
      return D.optionsIndex({
        schema_version: 1,
        series: [{
          ticker: report.ticker,
          currency: report.currency,
          source: 'AlphaQuery mean options IV',
          source_url: nvdaIvUrl,
          rows: report.iv30.map(([session, value]) => [session, value, null, null])
        }]
      }, listings);
    }),
    getJson('data/nvda-reviewed-iv.json').then(data => D.optionsIndex(data, listings))
  ]);

  async function loadHistory(ticker, extra) {
    const currency = listings.get(ticker);
    const identity = D.key(ticker, currency);
    const [observations, sourceResults] = await Promise.all([
      prices.series(ticker).catch(() => null),
      sources
    ]);
    const verified = observations?.item?.ticker === ticker && observations.item.currency === currency;
    const points = verified ? observations.daily : [];
    const options = sourceResults.filter(result => result.status === 'fulfilled')
      .map(result => result.value.get(identity));
    const rows = D.history(points, ...options, extra.get(identity));
    return {
      ticker, currency, rows,
      name: verified ? observations.item.name : ticker,
      closeUrl: verified ? D.safeSource(observations.item.history_url) || manifestUrl : '',
      closeQuote: verified ? observations.quote : null,
      hasCloses: points.length > 0,
      optionsSourceUnavailable: ticker === 'NVDA' && sourceResults.some(result => result.status === 'rejected')
    };
  }

  function cell(tag, content, className) {
    const node = document.createElement(tag);
    if (tag === 'th') node.scope = 'row';
    if (className) node.className = className;
    node.append(content);
    return node;
  }

  function levels(row) {
    const rows = D.horizons.map(({days}, index) => {
      const tr = document.createElement('tr');
      const observation = row.iv[index];
      let market = '—';
      if (observation) {
        market = document.createElement('a');
        market.href = observation.url;
        market.title = observation.source;
        market.textContent = percent(observation.value);
      }
      tr.append(cell('th', days + ' days'), cell('td', market, 'options'),
        cell('td', percent(row.rv[index]), 'estimate'));
      return tr;
    });
    el('levels').replaceChildren(...rows);
  }

  function render() {
    const rows = selected?.rows || [];
    const asOf = D.validDate(date.value) ? date.value : rows.at(-1)?.date;
    const viewed = rows.findLast(row => row.date <= asOf);
    coverage.textContent = '';
    plot.replaceChildren();
    el('readings').hidden = !viewed;
    if (!viewed) {
      status.textContent = rows.length ?
        'First saved session · ' + dateText.format(new Date(rows[0].date)) :
        'No validated volatility or closing history is available for ' + stock.value + '.';
      return;
    }

    const listing = selected.name === selected.ticker ? selected.ticker : selected.name + ' (' + selected.ticker + ')';
    const information = [listing + ' · ' + selected.currency, dateText.format(new Date(viewed.date))];
    if (viewed.date < asOf) information.push('latest saved session on or before the selected date');
    if (viewed.close !== null) {
      information.push('close ' + viewed.close.toLocaleString('en-SG', {maximumFractionDigits: 4}));
      const quote = selected.closeQuote;
      if (quote?.date === viewed.date && ['basis_review', 'source_unverified', 'fetch_failed'].includes(quote.status)) {
        information.push(prices.quoteStatus(quote).replace('; ', ' · '));
      }
    } else if (!selected.hasCloses) information.push('share closes unavailable');
    if (viewed.iv.every(value => !value)) information.push('options IV unavailable for this session');
    if (selected.optionsSourceUnavailable) information.push('part of the NVDA options archive is temporarily unavailable');
    status.textContent = information.join(' · ');
    levels(viewed);

    const minTime = Number(period.value) ? Date.parse(viewed.date) - Number(period.value) * day : -Infinity;
    const index = Number(tenor.value);
    const inView = rows.filter(row => row.date <= viewed.date && Date.parse(row.date) >= minTime);
    const market = inView.filter(row => row.iv[index]).map(row => [row.date, row.iv[index].value]);
    const estimates = inView.filter(row => row.rv[index] !== null).map(row => [row.date, row.rv[index]]);
    plot.innerHTML = prices.svg([
      {name: 'Options IV', points: market},
      {name: 'Price-based estimate', points: estimates}
    ], [], [], {width: 920, maxWidth: 920, expanded: true,
      seriesLabel: 'annualized volatility (%)', colors: ['#1d6199', '#8e571a']});
    coverage.textContent = market.length.toLocaleString('en-SG') + ' options observations · ' +
      estimates.length.toLocaleString('en-SG') + ' price-based estimates in view';
  }

  async function showStock() {
    const request = ++requestId;
    const ticker = stock.value;
    selected = null;
    download.disabled = true;
    el('readings').hidden = true;
    coverage.textContent = '';
    plot.replaceChildren();
    status.textContent = 'Loading ' + ticker + '…';
    const history = await loadHistory(ticker, imported);
    if (request !== requestId) return;
    selected = history;
    if (!date.value && selected.rows.length) date.value = selected.rows.at(-1).date;
    download.disabled = !selected.rows.length;
    downloadAll.disabled = exportInProgress;
    render();
  }

  function save(datasets, fileName) {
    const blob = new Blob(['\ufeff', D.csv(datasets)], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  for (const ticker of E.roster) stock.add(new Option(ticker, ticker));
  const preferred = new URL(location.href).searchParams.get('ticker');
  stock.value = listings.has(preferred) ? preferred : 'NVDA';
  stock.addEventListener('change', showStock);
  for (const control of [date, tenor, period]) control.addEventListener('change', render);
  el('latest').addEventListener('click', () => {
    date.value = '';
    showStock();
  });
  download.addEventListener('click', () => {
    if (selected?.rows.length) save([selected], selected.ticker + '-volatility-history.csv');
  });
  downloadAll.addEventListener('click', async () => {
    exportInProgress = true;
    downloadAll.disabled = true;
    exportStatus.textContent = 'Collecting the 30 listing histories…';
    try {
      const datasets = await Promise.all(E.roster.map(ticker => loadHistory(ticker, imported)));
      const available = datasets.filter(value => value.rows.length);
      const missing = datasets.filter(value => !value.hasCloses).map(value => value.ticker);
      if (available.length) save(available, 'market-intel-top-30-volatility-history.csv');
      exportStatus.textContent = available.length ?
        'Exported ' + available.length + ' of ' + E.roster.length + ' listings.' +
        (missing.length ? ' No close history for ' + missing.join(', ') + '.' : '') :
        'Volatility history is unavailable.';
    } catch {
      exportStatus.textContent = 'Could not prepare the Top 30 CSV. Try again.';
    } finally {
      exportInProgress = false;
      downloadAll.disabled = false;
    }
  });
  el('import').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      imported = D.optionsIndex(JSON.parse(await file.text()), listings);
      importStatus.textContent = 'Loaded options IV for ' + imported.size + ' listings in this tab.';
      await showStock();
    } catch (error) {
      importStatus.textContent = error.message;
    } finally {
      event.target.value = '';
    }
  });
  showStock();
})();
