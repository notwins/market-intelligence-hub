/* GLD inputs and market overlays for the NVDA accumulator layout. */
(() => {
  'use strict';

  const profile = Object.freeze({
    symbol: 'GLD', name: 'SPDR Gold Shares', edition: 'Beta 3',
    storage: 'mih:gld-accumulator-beta3:1:', mark: 'gld-accumulator-beta3-icon.svg',
    history: 'gold-charts.html', historyFile: '../data/metals/gld.csv',
    initial: ['sn-9-120-1', 'sn-9-120-2', 'sn-9-105-1', 'sn-6-120-1', 'sn-12-110-1']
  });
  window.AccumulatorBetaProfile = profile;
  const averageColors = {sma50: '#8a5730', sma200: '#396789'};
  const nodes = name => document.getElementById(name);

  async function load() {
    const files = ['../data/metals/gld-accumulator-pricing.json', profile.historyFile];
    const [pricingText, historyText] = await Promise.all(files.map(async url => {
      const response = await fetch(url, {cache: 'no-cache', signal: AbortSignal.timeout(15000)});
      if (!response.ok) throw Error('GLD pricing or history is unavailable. Reload to try again.');
      return response.text();
    }));
    const pricing = GldQuoteComparisonModel.readPricing(pricingText);
    const label = pricing.issuer ?? 'Saved GLD pricing';
    if (!/^[A-Za-z0-9 &.()/+-]{1,65}$/.test(label)) throw Error('Invalid issuer name in the GLD quote sheet.');
    const layout = new Map();
    const guarantees = [...new Set(pricing.rows.map(row => row.guarantee))].sort((a, b) => a - b);
    for (const row of pricing.rows) {
      const key = `${row.months}/${row.ko}/${row.days}`;
      if (!layout.has(key)) layout.set(key, {months: row.months, ko: row.ko, days: row.days, strikes: guarantees.map(() => null)});
      layout.get(key).strikes[guarantees.indexOf(row.guarantee)] = row.strike;
    }
    if (!pricing.rows.some(row => row.strike !== null)) throw Error('The GLD quote sheet has no numerical strikes.');
    const table = {id: 'sn', label, asOf: pricing.addedDate ?? pricing.requestDate, guarantees, rows: [...layout.values()]};
    const daily = readHistory(historyText);
    if (!daily.length) throw Error('GLD daily closes are unavailable. Reload to try again.');
    return {pricing, daily, table};
  }

  function readHistory(csv) {
    const [head, ...lines] = csv.trim().split(/\r?\n/);
    const column = head.split(',').indexOf('close');
    if (column < 1) return [];
    const rows = new Map();
    for (const line of lines) {
      const fields = line.split(',');
      const date = fields[0], price = Number(fields[column]);
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && Number.isFinite(price) && price > 0) rows.set(date, price);
    }
    return [...rows].sort(([a], [b]) => a.localeCompare(b));
  }

  function rolling(daily, sessions) {
    const points = [];
    let sum = 0;
    for (const [i, [date, value]] of daily.entries()) {
      sum += value - (daily[i - sessions]?.[1] ?? 0);
      if (i >= sessions - 1) points.push([date, sum / sessions]);
    }
    return points;
  }

  function mount(daily, redraw) {
    const controls = [...document.querySelectorAll('[data-nvda-overlay]')];
    const enabled = {prices: true, sma50: false, sma200: false, earnings: false, calls: false};
    const series = {sma50: rolling(daily, 50), sma200: rolling(daily, 200)};
    for (const control of controls) {
      control.addEventListener('change', () => {
        const key = control.dataset.nvdaOverlay;
        enabled[key] = control.checked;
        for (const peer of controls.filter(item => item.dataset.nvdaOverlay === key)) peer.checked = control.checked;
        redraw();
      });
    }
    function overlays(compact, first, last, pricesVisible) {
      const area = nodes(compact ? 'overviewPlot' : 'plot').closest('section');
      area.querySelector('.legend .hist').hidden = !first || !pricesVisible;
      const averages = [];
      for (const [key, values] of Object.entries(series)) {
        const shown = first && enabled[key] ? values.filter(([date]) => date >= first && date <= last) : [];
        area.querySelector(`[data-nvda-legend="${key}"]`).hidden = !shown.length;
        if (shown.length) averages.push({points: shown, color: averageColors[key]});
      }
      return {earnings: [], house: [], fairValue: null, averages};
    }
    return {enabled, overlays};
  }

  window.GldBeta3Market = {load, mount};
})();
