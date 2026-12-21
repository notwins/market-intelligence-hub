/* Shared issue quotes, yield and nominal government spreads for the two dashboards. */
(function (root) {
  'use strict';

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const goodDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
  const day = value => goodDate(value) ? new Date(value + 'T12:00Z').toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }) : '—';
  const number = (value, places = 2) => Number.isFinite(value) ? value.toLocaleString('en-GB', {
    minimumFractionDigits: places, maximumFractionDigits: places,
  }) : '—';
  const option = (value, label = value) => '<option value="' + esc(value) + '">' + esc(label) + '</option>';
  const link = (url, label) => /^https:\/\/(?:productgroup\.bankofsingapore\.com|www\.wsj\.com|eservices\.mas\.gov\.sg)\//.test(url)
    ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + '</a>'
    : esc(label);
  const range = values => ({ low: Math.min(0, ...values), high: Math.max(0, ...values) });
  const logo = ticker => '<img class="mc-logo" src="assets/company-logos/' + encodeURIComponent(ticker)
    + '.webp" alt="" width="20" height="20" loading="lazy">';
  root.document?.addEventListener('error', event => {
    if (event.target.matches?.('.mc-logo')) event.target.hidden = true;
  }, true);
  function bar(value, { low, high }, colour, label, shade) {
    if (!Number.isFinite(value)) return '<span class="mc-missing">' + esc(label || '—') + '</span>';
    const x = n => 100 * (n - low) / (high - low || 1);
    return '<div class="mc-measure"><span class="mc-track" aria-hidden="true">'
      + '<i style="left:' + x(0) + '%"></i><b class="mc-' + colour + '" style="left:'
      + Math.min(x(0), x(value)) + '%;width:' + Math.abs(x(value) - x(0)) + '%"></b></span>'
      + '<strong>' + (shade ? root.CrossAssetGrid.paint(shade, esc(label)) : esc(label)) + '</strong></div>';
  }

  async function load() {
    const response = await root.fetch('data/credit-yields.json', { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('Bond quotes unavailable');
    const data = await response.json();
    if (!data.feeds?.USD?.rows || !data.feeds?.SGD?.rows || !data.names) throw Error('Bond feed unavailable');
    return data;
  }

  function quotes(data, roster, scope = 'top') {
    const allowed = new Set(roster);
    const ranked = scope === 'top';
    const fcy = data.companyBonds;
    const rows = new Map();
    function add(feed, currency) {
      for (const bond of feed.rows) {
        if ((ranked && !allowed.has(bond.ticker)) || !goodDate(bond.end) || bond.end <= feed.date ||
            !Number.isFinite(bond.rate) || !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(bond.isin)) continue;
        const code = currency || bond.currency;
        if (!/^[A-Z]{3}$/.test(code)) continue;
        const item = {
          ...bond, currency: code, issuer: bond.issuer || data.names[bond.ticker] || bond.ticker,
          fileDate: feed.date, priceDate: feed.priceDate,
          retained: Boolean(feed.retained),
        };
        const key = code + '|' + bond.isin;
        const old = rows.get(key);
        if (!old || item.fileDate >= old.fileDate) rows.set(key, item);
      }
    }
    if (!ranked || !fcy) for (const currency of ['USD', 'SGD']) add(data.feeds[currency], currency);
    if (fcy) add(fcy);
    return [...rows.values()];
  }

  function governmentCurve(feed) {
    if (!feed || !goodDate(feed.date)) return [];
    const maturities = new Map();
    for (const bond of feed.rows) {
      if (bond.perp || !goodDate(bond.end) || bond.end <= feed.date || !Number.isFinite(bond.rate)) continue;
      // Use a single mean at each date when several nominal issues mature together.
      const values = maturities.get(bond.end) || [];
      values.push(bond.rate);
      maturities.set(bond.end, values);
    }
    return [...maturities.entries()].sort(([a], [b]) => a.localeCompare(b))
      .map(([end, rates]) => [Date.parse(end), rates.reduce((sum, rate) => sum + rate, 0) / rates.length]);
  }

  function spreadAt(bond, benchmark, curve) {
    if (bond.perp || !goodDate(bond.priceDate) || benchmark?.date !== bond.priceDate) return null;
    const end = Date.parse(bond.end);
    const index = curve.findIndex(([date]) => date >= end);
    if (index < 0) return null;
    const [right, ask] = curve[index];
    if (right === end) return (bond.rate - ask) * 100;
    if (!index) return null;
    const [left, bid] = curve[index - 1];
    return (bond.rate - (bid + (ask - bid) * (end - left) / (right - left))) * 100;
  }

  function rankIssuers(rows, benchmark) {
    const curve = governmentCurve(benchmark);
    const issuers = new Map();
    for (const bond of rows) {
      const group = issuers.get(bond.ticker) || { ticker: bond.ticker, bonds: [], spreadCount: 0, rates: 0, spreads: 0 };
      group.bonds.push(bond);
      group.rates += bond.rate;
      const spread = spreadAt(bond, benchmark, curve);
      if (Number.isFinite(spread)) {
        group.spreads += spread;
        group.spreadCount++;
      }
      issuers.set(bond.ticker, group);
    }
    return [...issuers.values()].map(group => ({
      ...group, yield: group.rates / group.bonds.length,
      spread: group.spreadCount ? group.spreads / group.spreadCount : null,
    }));
  }

  function choices(select, values, allLabel) {
    const previous = select.value;
    select.innerHTML = (allLabel ? option('', allLabel) : '') + values.map(v => Array.isArray(v) ? option(...v) : option(v)).join('');
    if (Array.from(select.options).some(o => o.value === previous)) select.value = previous;
  }

  function noteMissing(target, roster, rows, name) {
    const covered = new Set(rows.map(row => row.ticker));
    const missing = roster.filter(ticker => !covered.has(ticker));
    target.hidden = !missing.length;
    target.querySelector('summary').textContent = missing.length + ' companies with no quote in this view';
    target.querySelector('p').textContent = missing.map(name).join(' · ');
  }

  function mountIssues(section, roster) {
    const issuer = section.querySelector('#bondIssuer'), currency = section.querySelector('#bondCurrency');
    const basis = section.querySelector('#bondBasis'), order = section.querySelector('#bondOrder');
    const status = section.querySelector('.mc-status'), list = section.querySelector('.mc-list');
    let rows = [], data, names = {}, warning = false;

    function draw() {
      if (!data) return;
      const shown = rows.filter(row => (!issuer.value || row.ticker === issuer.value)
        && (!currency.value || row.currency === currency.value)
        && (!basis.value || row.perp === (basis.value === 'call')));
      const sort = order.value === 'yield'
        ? (a, b) => b.rate - a.rate || a.end.localeCompare(b.end)
        : (a, b) => a.ticker.localeCompare(b.ticker) || a.end.localeCompare(b.end);
      shown.sort((a, b) => a.currency.localeCompare(b.currency) || sort(a, b) || a.isin.localeCompare(b.isin));
      const scale = range(shown.map(row => row.rate));
      const grid = root.CrossAssetGrid;
      const heat = grid?.heat(shown, ['rate', 'coupon'], row => row.currency + (row.perp ? '-call' : '-maturity'));
      const feed = data.companyBonds || data.feeds.USD;
      const count = new Set(shown.map(row => row.ticker)).size;
      status.innerHTML = '<strong>' + shown.length + ' bonds · ' + count + ' of ' + roster.length
        + ' companies</strong> · ' + link(feed.urls?.[0], (data.companyBonds ? 'BOS FCY' : 'BOS coverage') + ' file ' + day(feed.date))
        + (warning || feed.retained ? ' · Refresh unavailable, showing retained quotes' : '')
        + (!data.companyBonds ? ' · Limited to yields in the existing USD/SGD grid' : '');
      noteMissing(section.querySelector('.mc-missing-list'), roster, rows, t => names[t] || data.names[t] || t);
      let lastCurrency = '';
      list.innerHTML = shown.length ? '<table class="mc-issues"><thead><tr><th scope="col">Issuer / ISIN</th>'
        + '<th scope="col">Yield (%)</th><th scope="col">Maturity / next call</th><th scope="col">Coupon</th>'
        + '<th scope="col">BOS file date</th></tr></thead><tbody>'
        + shown.map(row => {
          const group = row.currency === lastCurrency ? '' : '<tr class="mc-band"><th colspan="5" scope="rowgroup">' + esc(row.currency) + '</th></tr>';
          lastCurrency = row.currency;
          return group + '<tr><th scope="row"><span class="mc-company">' + logo(row.ticker)
            + '<span>' + esc(row.issuer) + '<small>' + esc(row.ticker) + ' · ' + esc(row.isin) + '</small></span></span></th><td>'
            + bar(row.rate, scale, row.perp ? 'call' : 'yield', number(row.rate) + '% ' + (row.perp ? 'YTC' : 'YTM'), heat?.(row, 'rate'))
            + '</td><td>' + day(row.end) + '<small>' + (row.perp ? 'Next call' : 'Maturity')
            + '</small></td><td class="mc-num">' + (Number.isFinite(row.coupon)
              ? grid ? grid.paint(heat(row, 'coupon'), number(row.coupon) + '%') : number(row.coupon) + '%' : '—')
            + '</td><td>' + day(row.fileDate) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="mc-empty">No BOS bond quotes for these filters.</p>';
    }

    for (const control of [issuer, currency, basis, order]) control.addEventListener('change', draw);
    return {
      update(next, companyNames) {
        warning = !next || Boolean(data && next.checked < data.checked);
        names = companyNames;
        if (next && !warning) {
          const first = !data;
          data = next;
          rows = quotes(data, roster);
          choices(issuer, roster.slice().sort().map(t => [t, t + ' · ' + (names[t] || data.names[t] || t)]), 'All issuers');
          choices(currency, [...new Set(rows.map(row => row.currency))].sort(), 'All currencies');
          if (first) {
            const params = new URLSearchParams(root.location.search);
            for (const [key, control] of [['issuer', issuer], ['currency', currency]]) {
              const value = params.get(key);
              if ([...control.options].some(o => o.value === value)) control.value = value;
            }
          }
        }
        if (data) draw();
        else status.textContent = 'BOS bond quotes unavailable. Refresh to retry.';
      },
    };
  }

  function mountCredit(section, data, roster, tenors, nearest) {
    const scope = section.querySelector('#comparisonScope'), currency = section.querySelector('#comparisonCurrency');
    const tenor = section.querySelector('#comparisonTenor'), basis = section.querySelector('#comparisonBasis');
    const status = section.querySelector('.mc-status'), missing = section.querySelector('.mc-missing-list');
    const spreads = section.querySelector('#spreadBars'), yields = section.querySelector('#yieldBars');
    const spreadDate = section.querySelector('#spreadDate');
    const benchmarks = { USD: 'UST', SGD: 'SIGB' };
    let rows;
    tenor.innerHTML = option('', 'All maturities') + tenors.map(y => option(y, y + 'Y')).join('');
    tenor.value = '5';

    function chart(target, stats, key, code) {
      const selected = stats.filter(row => Number.isFinite(row[key])).sort((a, b) => b[key] - a[key] || a.ticker.localeCompare(b.ticker));
      if (!selected.length) {
        target.innerHTML = '<p class="mc-empty">' + (key === 'spread' && stats.length
          ? 'No same-date government benchmark at these maturities.' : 'No quotes for these filters.') + '</p>';
        return;
      }
      const scale = range(selected.map(row => row[key]));
      const unit = key === 'yield' ? '%' : ' bp';
      target.innerHTML = '<table><thead><tr><th scope="col">Issuer</th><th scope="col">' +
        (key === 'yield' ? 'Mean yield (%)' : 'Mean spread (bp)') + '</th><th scope="col" class="mc-num">Bonds</th></tr></thead><tbody>'
        + selected.map(row => {
          const value = row[key], count = key === 'yield' ? row.bonds.length : row.spreadCount;
          const name = data.names[row.ticker] || row.bonds[0].issuer;
          const query = new URLSearchParams({ issuer: row.ticker, currency: code });
          const ticker = roster.includes(row.ticker)
            ? '<a href="cross-asset-returns.html?' + esc(query) + '#company-bonds">' + esc(row.ticker) + '</a>' : esc(row.ticker);
          return '<tr><th scope="row"><span class="mc-company">'
            + (roster.includes(row.ticker) ? logo(row.ticker) : '') + '<span>' + ticker + '<small>' + esc(name)
            + '</small></span></span></th><td>'
            + bar(value, scale, key, (key === 'spread' && value > 0 ? '+' : '') + number(value, key === 'yield' ? 2 : 1) + unit)
            + '</td><td class="mc-num">' + count + '</td></tr>';
        }).join('') + '</tbody></table>';
    }

    function setTenors() {
      const code = currency.value, perp = basis.value === 'call';
      const filtered = rows.filter(row => row.currency === code && Boolean(row.perp) === perp);
      const available = new Set(filtered.map(row => String(nearest(row.end, row.priceDate || row.fileDate))));
      for (const opt of tenor.options) opt.disabled = opt.value !== '' && !available.has(opt.value);
      if (tenor.selectedOptions[0]?.disabled) tenor.value = '';
      return filtered;
    }

    function draw() {
      const code = currency.value, selected = +tenor.value, perp = basis.value === 'call';
      const population = setTenors();
      const visible = population.filter(row => !tenor.value || nearest(row.end, row.priceDate || row.fileDate) === selected);
      const benchmark = data.feeds[benchmarks[code]];
      const stats = rankIssuers(visible);
      const prior = benchmark && data.priorBonds
        ? quotes({ ...data.priorBonds, names: data.names }, roster, scope.value) : [];
      const matched = population.some(row => row.priceDate === benchmark?.date) ? visible
        : prior.filter(row => row.currency === code && !row.perp && row.priceDate === benchmark?.date
          && (!tenor.value || nearest(row.end, row.priceDate) === selected));
      const sameDate = perp || !benchmark ? [] : matched.filter(row => row.priceDate === benchmark.date);
      const spreadStats = rankIssuers(sameDate, benchmark);
      const dates = [...new Set(visible.map(row => row.fileDate))].sort().map(day);
      status.innerHTML = '<strong>' + stats.length + (scope.value === 'top' ? ' of ' + roster.length + ' companies' : ' issuers')
        + ' · ' + visible.length + ' bonds</strong> · ' + esc(code) + ' ' + (perp ? 'YTC' : 'YTM')
        + (dates.length ? ' · BOS file ' + dates.join(' / ') : '')
        + (visible.some(row => row.retained) ? ' · Retained BOS quotes' : '');
      let benchmarkNote = benchmarks[code] ? 'Awaiting matching government quotes.' : 'Government benchmark unavailable for ' + esc(code) + '.';
      if (perp) benchmarkNote = 'YTM spreads use dated bonds.';
      spreadDate.innerHTML = sameDate.length
        ? link(benchmark.urls?.[0], (code === 'USD' ? 'UST' : 'SGS') + ' · ' + day(benchmark.date))
          + ' · BOS file ' + day(sameDate[0].fileDate)
        : benchmarkNote;
      missing.hidden = scope.value !== 'top';
      if (scope.value === 'top') noteMissing(missing, roster, visible, t => data.names[t] || t);
      chart(yields, stats, 'yield', code);
      chart(spreads, spreadStats.length ? spreadStats : stats, 'spread', code);
      if (perp && visible.length) spreads.innerHTML = '<p class="mc-empty">Spread bars use yields to maturity. This view uses yields to next call.</p>';
    }

    function selectScope() {
      rows = quotes(data, roster, scope.value);
      const currencies = [...new Set(rows.map(row => row.currency))].sort();
      if (!currencies.length) currencies.push('USD');
      choices(currency, currencies);
      if (currencies.includes('USD') && !currencies.includes(currency.dataset.selection)) currency.value = 'USD';
      draw();
    }

    scope.addEventListener('change', selectScope);
    currency.addEventListener('change', () => { currency.dataset.selection = currency.value; draw(); });
    tenor.addEventListener('change', draw);
    basis.addEventListener('change', draw);
    selectScope();
  }

  const api = { load, quotes, spreadAt, governmentCurve, rankIssuers, mountIssues, mountCredit, esc, day, number, range, bar, logo };
  root.MarketComparisons = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
