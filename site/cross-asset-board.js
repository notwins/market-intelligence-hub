/* Sortable Top 30 comparison. A search or tail filter preserves the selected peer group's ranks. */
(function (root) {
  'use strict';
  const E = root.CrossAssetEngine, G = root.CrossAssetGrid;
  const { esc, number, day, logo } = root.MarketComparisons;
  const $ = id => document.getElementById(id);
  const valid = Number.isFinite;
  const fields = {
    revenue: ['Revenue', 'USD Bil', 1], income: ['Net income', 'USD Bil', 1],
    margin: ['Net margin', '%', 1, 100], assets: ['Assets', 'USD Bil', 1],
    liabilities: ['Liabilities', 'USD Bil', 1], equity: ['Equity', 'USD Bil', 1],
    liabilitiesRatio: ['Liab. / assets', '%', 1, 100],
    cap: ['Market cap', 'USD Bil', 1], forwardPE: ['Forward P/E', '×', 1],
    trailingPE: ['Trailing P/E', '×', 1], book: ['Filed P/B', '×', 1],
    forwardPB: ['Forward P/B', '×', 1], salesMultiple: ['Price / sales', '×', 2],
    earningsYield: ['Earnings yield', '%', 2, 100], dividend: ['BOS div. yield', '%', 2],
    mtd: ['Price MTD', '%', 2, 100], ytd: ['Price YTD', '%', 2, 100],
    m3: ['3 months', '%', 2, 100], m6: ['6 months', '%', 2, 100],
    m12: ['12 months', '%', 2, 100], excess: ['YTD vs S&P 500', 'pp', 2, 100],
    vol: ['Volatility', '% p.a.', 2, 100], months: ['Vol. sample', 'months', 0],
  };
  const views = {
    overview: ['revenue', 'income', 'margin', 'assets', 'forwardPE', 'forwardPB', 'mtd', 'ytd'],
    valuation: ['forwardPE', 'trailingPE', 'book', 'forwardPB', 'cap', 'salesMultiple', 'earningsYield', 'dividend'],
    financial: ['revenue', 'income', 'margin', 'assets', 'liabilities', 'equity', 'liabilitiesRatio'],
    performance: ['mtd', 'ytd', 'excess', 'm3', 'm6', 'm12', 'vol', 'months'],
  };
  const label = k => fields[k][0] + ' · ' + fields[k][1];
  const format = (k, n) => valid(n) ? number(n * (fields[k][3] || 1), fields[k][2]) : '—';
  const named = r => esc(r.ticker);
  const source = (url, title) => /^https:\/\//.test(url)
    ? '<a target="_blank" rel="noopener noreferrer" href="' + esc(url) + '">' + esc(title) + ' ↗</a>' : esc(title);
  const option = (id, name) => '<option value="' + esc(id) + '">' + esc(name) + '</option>';
  const by = (key, sign) => (a, b) => Number(valid(b[key])) - Number(valid(a[key]))
    || (valid(a[key]) ? sign * (a[key] - b[key]) : 0) || a.ticker.localeCompare(b.ticker);

  function mount(onChart) {
    const group = $('caGroup'), metric = $('caMetric'), search = $('caSearch'), board = $('caBoard');
    const tails = $('caTails'), buttons = $('caViews'), leaders = $('caLeaders');
    let mode = 'overview', direction = -1, onlyTails = false, rows = [], selected = [], shown = [], periods;
    const narrow = root.matchMedia('(max-width: 950px)');
    narrow.addEventListener('change', () => render(false));
    function setMode(next) {
      mode = next;
      direction = -1;
      metric.innerHTML = views[mode].map(k => option(k, label(k))).join('');
      for (const button of buttons.children) button.setAttribute('aria-pressed', String(button.value === mode));
      board.scrollLeft = 0;
      render();
    }
    function peerGroup() {
      if (group.value === 'all') return rows;
      if (group.value === 'selected') return rows.filter(r => selected.includes(r.ticker));
      if (group.value.startsWith('sector:')) return rows.filter(r => r.sector === group.value.slice(7));
      return rows.filter(r => E.groups[2 + Number(group.value)].members.includes(r.ticker));
    }
    function extremes(list, key, rank) {
      const items = list.filter(r => valid(r[key])).sort(by(key, -1));
      if (!items.length) return '';
      const mid = Math.floor(items.length / 2);
      const median = (items[mid][key] + items[Math.floor((items.length - 1) / 2)][key]) / 2;
      const side = sign => {
        const high = sign > 0;
        const candidates = items.filter(r => rank(r, key)?.mark === sign);
        if (!high) candidates.reverse();
        return '<div class="ca-side ' + (high ? 'ca-high' : 'ca-low') + '"><b>'
          + (high ? '▲ Highest' : '▼ Lowest') + '</b><div>'
          + (candidates.slice(0, 3).map(r => '<button type="button" data-ticker="' + named(r) + '">'
            + logo(r.ticker) + '<span>' + named(r) + '</span><strong>' + format(key, r[key]) + '</strong></button>').join('') || '—')
          + (candidates.length > 3 ? '<small>+' + (candidates.length - 3) + ' tied</small>' : '') + '</div></div>';
      };
      return side(1) + '<div class="ca-median"><b>Median</b><strong>' + format(key, median) + '</strong></div>' + side(-1);
    }
    function render(reset = true) {
      if (!rows.length) return;
      const key = metric.value, peers = peerGroup();
      const cols = narrow.matches ? [key, ...views[mode].filter(k => k !== key)] : views[mode];
      const rank = G.heat(peers, cols);
      const term = search.value.trim().toLowerCase();
      const n = peers.filter(r => valid(r[key])).length;
      shown = peers.filter(r => (!onlyTails || rank(r, key)?.mark)
        && (!term || (r.ticker + ' ' + r.name).toLowerCase().includes(term))).sort(by(key, direction));
      tails.setAttribute('aria-pressed', String(onlyTails));
      $('caExport').disabled = !shown.length;
      const dates = mode === 'performance' ? 'USD to ' + day(periods.cut) + ' · Full months to ' + day(periods.full.at(-1))
        : mode === 'valuation' ? 'BOS and filings · Select a company for dates'
        : mode === 'financial' ? 'Trailing four quarters and latest balance sheet' : 'USD to ' + day(periods.cut);
      $('caSummary').textContent = n + '/' + peers.length + ' ranked' + (shown.length !== peers.length ? ' · ' + shown.length + ' shown' : '')
        + ' · ' + dates + (term ? ' · Find “' + search.value.trim() + '”' : '');
      leaders.innerHTML = extremes(peers, key, rank);
      const head = cols.map(k => '<th scope="col"' + (key === k ? ' aria-sort="' + (direction < 0 ? 'descending' : 'ascending') + '"' : '')
        + '><button type="button" value="' + k + '" aria-label="Sort by ' + esc(label(k)) + '">'
        + esc(fields[k][0]) + (k === key ? direction < 0 ? ' ↓' : ' ↑' : '') + '<small>' + esc(fields[k][1]) + '</small></button></th>').join('');
      const body = shown.map(r => '<tr><th scope="row"><button type="button" data-ticker="' + named(r)
        + '" title="' + esc(r.name) + '" aria-label="Figures and dates for ' + named(r) + '">' + logo(r.ticker)
        + '<b>' + named(r) + '</b><span>' + esc(r.name) + '</span></button></th>'
        + cols.map(k => '<td data-metric="' + k + '">' + G.paint(rank(r, k), format(k, r[k])) + '</td>').join('') + '</tr>').join('');
      const empty = !peers.length ? 'Choose companies on the performance chart or switch groups.'
        : onlyTails && !term ? 'No distinct extremes in this group. Show all rows or change the measure.' : 'No matches. Try another name or reset the filters.';
      board.style.setProperty('--ca-columns', cols.length);
      board.innerHTML = '<table><thead><tr><th scope="col">Company</th>' + head + '</tr></thead><tbody>' + body
        + '</tbody></table>' + (body ? '' : '<p class="empty">' + empty + '</p>');
      if (reset) board.scrollTop = 0;
      if (reset && narrow.matches) board.scrollLeft = 0;
    }
    function show(ticker) {
      const r = rows.find(item => item.ticker === ticker);
      if (!r) return;
      const { f, v, price } = r;
      const rank = G.heat(peerGroup(), Object.keys(fields));
      const values = (title, list) => '<h3>' + esc(title) + '</h3><dl>' + list.map(k => '<dt>' + esc(label(k))
        + '</dt><dd>' + G.paint(rank(r, k), format(k, r[k])) + '</dd>').join('') + '</dl>';
      const mark = v.mark;
      const benchmark = periods.baseRow;
      const overlap = dates => dates.length >= 2 && benchmark && !E.issue(price, dates, 'price') && !E.issue(benchmark, dates, 'price');
      let chartDates = overlap(periods.year) ? periods.year : [];
      for (let i = periods.dates.length; !chartDates.length && i > 1; i--) {
        const pair = periods.dates.slice(i - 2, i);
        if (overlap(pair)) chartDates = pair;
      }
      $('caDetails').innerHTML = '<h2 id="caTitle">' + logo(ticker) + ' ' + named(r) + '</h2><p>' + esc(r.name)
        + (r.sector ? ' · ' + esc(r.sector) : '') + '</p>'
        + (chartDates.length ? '<button type="button" id="caOnChart">Compare with S&amp;P 500</button><p>'
          + day(chartDates[0]) + ' – ' + day(chartDates.at(-1)) + '</p>' : '<p>No matching period with the S&amp;P 500.</p>')
        + values('USD price returns through ' + day(periods.cut), views.performance)
        + '<p>Completed months end ' + day(periods.full.at(-1)) + '. ' + source(price.url, 'Price history') + '</p>'
        + values(v.ratioDate ? 'Valuation · ' + day(v.ratioDate) : 'Valuation unavailable', views.valuation)
        + '<p>' + (mark ? source(mark.sourceUrl, number(mark.close) + ' ' + v.currency + ' · ' + day(mark.date)) : 'No verified close')
        + (v.coverage ? ' · ' + source(v.coverage.sourceUrl, 'BOS file ' + day(v.coverage.reportDate))
          + ' · Reference ' + day(v.coverage.row.priceAsOf) : '') + '</p>'
        + (v.filings ? '<p>' + source(v.filings.url, 'Parent figures · ' + day(v.filings.date)) + '</p>' : '')
        + values('Financials · ' + day(f.balanceDate), views.financial)
        + '<p>' + esc(f.period) + ' · ' + esc(f.fxNote) + '</p><p>' + (f.sources || []).map(s => source(s.url, s.label)).join(' · ') + '</p>';
      if (chartDates.length) $('caOnChart').onclick = () => { $('caDetail').close(); onChart(ticker, chartDates); };
      $('caDetail').showModal();
    }
    buttons.onclick = event => {
      const button = event.target.closest('button');
      if (button) setMode(button.value);
    };
    group.onchange = search.oninput = () => render();
    for (const id of ['caMore', 'showDates']) $(id).onclick = () => {
      const button = $(id);
      const open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      button.textContent = id === 'caMore' ? open ? 'Hide tools' : 'Find & export' : open ? 'Less' : 'Dates';
    };
    metric.onchange = () => { direction = -1; render(); };
    tails.onclick = () => { onlyTails = !onlyTails; render(); };
    $('caReset').onclick = () => { group.value = 'all'; search.value = ''; onlyTails = false; setMode('overview'); };
    leaders.onclick = board.onclick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.ticker) return show(button.dataset.ticker);
      direction = button.value === metric.value ? -direction : -1;
      metric.value = button.value;
      render();
      board.querySelector('th[aria-sort] button')?.focus({ preventScroll: true });
    };
    $('caExport').onclick = () => {
      const keys = Object.keys(fields);
      const rows = [['Ticker', 'Company', 'Sector', 'Statement end', 'Valuation date', 'BOS reference', 'USD price through',
        'Completed months through', ...keys.map(label)], ...shown.map(r => [r.ticker, r.name, r.sector, r.f.balanceDate,
        r.v.ratioDate, r.v.coverage?.row.priceAsOf, periods.cut, periods.full.at(-1),
        ...keys.map(k => valid(r[k]) ? r[k] * (fields[k][3] || 1) : null)])];
      const quote = x => '"' + (typeof x === 'string' && /^\s*[=+@-]/.test(x) ? "'" : '') + String(x ?? '').replaceAll('"', '""') + '"';
      const csv = rows.map(r => r.map(quote).join(',')).join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
      a.download = 'Top-30-comparisons-' + periods.cut + '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    setMode('overview');
    return {
      selection(wanted) {
        selected = wanted;
        if (group.value === 'selected') render(false);
      },
      update(list, financials, valuations, session) {
        periods = G.priceWindows(list, session);
        periods.baseRow = list.find(r => r.ticker === '^GSPC');
        rows = E.roster.map(ticker => {
          const price = list.find(x => x.ticker === ticker);
          const f = financials.find(x => x.ticker === ticker) || {};
          const v = valuations.find(x => x.ticker === ticker) || {};
          const sector = v.coverage?.row.sector || '';
          return { ...f, ...v, ...G.business(f, v), ...G.returns(price, periods), ticker, f, v, price, sector,
            name: price.name !== ticker ? price.name : f.name || v.name || ticker };
        });
        const prior = group.value;
        group.querySelector('optgroup')?.remove();
        const sectors = [...new Set(rows.map(r => r.sector).filter(Boolean))].sort();
        if (sectors.length) group.insertAdjacentHTML('beforeend', '<optgroup label="BOS sectors">'
          + sectors.map(s => option('sector:' + s, s)).join('') + '</optgroup>');
        if (Array.from(group.options).some(o => o.value === prior)) group.value = prior;
        render(false);
      },
    };
  }
  root.CrossAssetBoard = { mount };
})(window);
