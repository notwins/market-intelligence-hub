(() => {
  'use strict';

  const root = document.querySelector('[data-holdings-watch]');
  if (!root) return;

  const core = window.HoldingsWatch;
  const isDesk = root.dataset.holdingsWatch === 'desk';
  const ranges = ['1M', '3M', '6M', '1Y', 'ALL'];
  const coverageLabels = {
    covered: ['Covered', 'hw-covered'],
    stale: ['Stale', 'hw-unverified'],
    missing: ['No verified quote', 'hw-unverified'],
    pending: ['Identity pending', 'hw-unverified']
  };
  const assetTones = { Bond: 'hw-bond', Share: 'hw-share', FX: 'hw-fx' };
  const number = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 20 });
  const percentage = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const time = new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });

  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value !== undefined && value !== null) node.textContent = String(value);
    if (className) node.className = className;
    return node;
  }

  function link(text, href) {
    const node = element('a', text);
    node.href = href;
    return node;
  }

  function button(text, action) {
    const node = element('button', text);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }

  function sgt(value) {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime()) ? time.format(date) + ' SGT' : '';
  }

  function formatValue(value, unit) {
    return unit === '%' ? number.format(value) + '%' : [number.format(value), unit].filter(Boolean).join(' ');
  }

  function formatChange(unit, result) {
    if (!Number.isFinite(result.change)) return element('span', 'No comparable prior', 'hw-meta');
    const quotePrecision = value => {
      const [decimal, exponent = '0'] = value.toString().split('e');
      return Math.max(0, (decimal.split('.')[1] || '').length - Number(exponent));
    };
    const precision = Math.min(20, Math.max(quotePrecision(result.observation.value), quotePrecision(result.prior.value)));
    const display = new Intl.NumberFormat('en-SG', { maximumFractionDigits: precision, signDisplay: 'exceptZero' });
    const pct = result.changePercent;
    const changes = [[display.format(result.change), unit === '%' ? 'pp' : unit].filter(Boolean).join(' ')];
    if (Number.isFinite(pct)) changes.push(percentage.format(pct) + '%');
    return element('span', changes.join(' · '), result.change > 0 ? 'hw-good' : result.change < 0 ? 'hw-bad' : '');
  }

  function source(quote) {
    if (typeof quote.source_url === 'string') {
      try {
        const url = new URL(quote.source_url);
        if (url.protocol === 'https:' && !url.username && !url.password) {
          const node = link(quote.source || 'Source', url.href);
          node.rel = 'noreferrer noopener';
          node.target = '_blank';
          return node;
        }
      } catch {
        // The source name remains visible if no usable link was supplied.
      }
    }
    return element('span', quote.source || 'Source unavailable');
  }

  function slug(ordinal) {
    return '#h-' + ordinal;
  }

  const heading = element(isDesk ? 'h2' : 'h1', 'Holdings Watch');
  const headingBlock = element('div');
  headingBlock.append(heading, element('p', 'Holdings and quote history from your private file. Stored in this browser.'));
  const body = element('div');
  const actions = element('div', null, 'hw-actions');
  const top = element('div', null, 'hw-heading');
  const status = element('p', null, 'hw-status');
  status.setAttribute('role', 'status');
  top.append(headingBlock, actions);
  root.append(top, status, body);

  if (!core) {
    status.textContent = 'The browser reader could not load.';
    status.dataset.error = 'true';
    return;
  }

  const input = element('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.hidden = true;
  const importButton = button('Import private file', () => input.click());
  actions.append(input, importButton);
  if (isDesk) actions.append(link('Open full watch', 'holdings-watch.html'));

  let snapshot;
  let selectedRange = '3M';
  let assetClass = '';
  let searchTerm = '';
  let sortOrder = 'rank';
  let importMessage = '';

  function addStat(list, label, value) {
    const stat = element('div');
    stat.append(element('dt', label), element('dd', value));
    list.append(stat);
  }

  function table(labels, caption, list = false) {
    const scroll = element('div', null, list ? 'hw-scroll hw-list' : 'hw-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', caption);
    const node = element('table');
    const header = node.createTHead().insertRow();
    for (const label of labels) {
      const cell = element('th', label);
      cell.scope = 'col';
      header.append(cell);
    }
    const rows = node.createTBody();
    scroll.append(node);
    return { scroll, rows };
  }

  function svgNode(tag, attributes, value) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, attribute] of Object.entries(attributes)) node.setAttribute(key, attribute);
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function chart(title, points, unit) {
    const panel = element('figure', null, 'hw-chart');
    panel.append(element('h3', title));
    if (!points.length) {
      panel.append(element('p', 'No observations in this range.', 'hw-meta'));
      return panel;
    }
    const first = points[0];
    const last = points[points.length - 1];
    const dates = points.map(point => Date.parse(point.date));
    const minimum = points.reduce((value, point) => Math.min(value, point.value), first.value);
    const maximum = points.reduce((value, point) => Math.max(value, point.value), first.value);
    const span = dates[dates.length - 1] - dates[0];
    const x = date => span ? 15 + ((date - dates[0]) / span) * 590 : 310;
    const y = value => maximum === minimum ? 70 : 125 - ((value - minimum) / (maximum - minimum)) * 110;

    const description = title + ', ' + first.date + ' to ' + last.date + ', ' + points.length + ' observations';
    const svg = svgNode('svg', {
      viewBox: '0 0 620 140', preserveAspectRatio: 'none', role: 'img', 'aria-label': description
    });
    for (const row of [15, 70, 125]) {
      svg.append(svgNode('line', { x1: 15, x2: 605, y1: row, y2: row, class: 'hw-grid' }));
    }
    const path = [];
    const dots = [];
    points.forEach((point, index) => {
      const cx = x(dates[index]);
      const cy = y(point.value);
      path.push(index && point.comparable_prior === true ? 'L' : 'M', cx, cy);
      if (points.length === 1 || index === points.length - 1 || point.comparable_prior !== true || points[index + 1]?.comparable_prior !== true) {
        dots.push(svgNode('circle', { cx, cy, r: 4, class: 'hw-point' }));
      }
    });
    svg.append(svgNode('path', { d: path.join(' '), class: 'hw-series' }));
    for (const dot of dots) svg.append(dot);

    const scale = element('div', null, 'hw-chart-scale');
    scale.setAttribute('aria-hidden', 'true');
    if (minimum === maximum) {
      scale.classList.add('hw-flat-scale');
      scale.append(element('span', formatValue(minimum, unit)));
    } else {
      scale.append(element('span', formatValue(maximum, unit)), element('span', formatValue(minimum, unit)));
    }
    const plot = element('div', null, 'hw-chart-plot');
    plot.append(scale, svg);
    const labels = element('figcaption', null, 'hw-chart-axis');
    labels.append(element('span', first.date + (first.date === last.date ? '' : ' to ' + last.date)),
      element('span', 'Low ' + formatValue(minimum, unit) + ' · High ' + formatValue(maximum, unit)),
      element('strong', 'Last ' + formatValue(last.value, unit)));
    panel.append(plot, labels);
    return panel;
  }

  function weeklyKey(date) {
    const day = new Date(date + 'T00:00:00Z');
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return day.toISOString().slice(0, 10);
  }

  function recentPeriods(points, key, limit, horizon) {
    const grouped = new Map();
    for (const point of points) grouped.set(key(point.date), point);
    const reference = Date.parse((snapshot.cutoff_sgt || '').slice(0, 10));
    if (!Number.isFinite(reference)) return [];
    const week = horizon === 'week';
    const anchor = new Date(week ? weeklyKey(new Date(reference).toISOString().slice(0, 10)) :
      new Date(reference).toISOString().slice(0, 7) + '-01');
    const periods = [];
    for (let index = 0; index < limit; index += 1) {
      const end = new Date(anchor);
      end.setUTCDate(end.getUTCDate() - 1);
      if (week) anchor.setUTCDate(anchor.getUTCDate() - 7);
      else anchor.setUTCMonth(anchor.getUTCMonth() - 1);
      const point = grouped.get(key(anchor.toISOString().slice(0, 10)));
      periods.push({ end: end.toISOString().slice(0, 10), point });
    }
    return periods;
  }

  function historyTable(title, points, unit) {
    const block = element('section');
    block.append(element('h3', title));
    if (!points.length) {
      block.append(element('p', 'No observations.', 'hw-meta'));
      return block;
    }
    const { scroll, rows } = table(['Observation date', 'Value'], title);
    for (const point of points) {
      const row = rows.insertRow();
      row.insertCell().textContent = point.date;
      row.insertCell().textContent = formatValue(point.value, unit);
    }
    block.append(scroll);
    return block;
  }

  function periodTable(title, periods, unit) {
    const block = element('section');
    block.append(element('h3', title));
    const { scroll, rows } = table(['Period end', 'Observed on', 'Value'], title);
    for (const { end, point } of periods) {
      const row = rows.insertRow();
      row.insertCell().textContent = end;
      row.insertCell().textContent = point?.date ?? '';
      row.insertCell().textContent = point ? formatValue(point.value, unit) : '';
    }
    block.append(scroll);
    return block;
  }

  function priceSeries(instrument, range) {
    return core.ranges(instrument, range);
  }

  function rangePanel(instrument) {
    const panel = element('div', null, assetTones[instrument.asset_class]);
    const quote = instrument.quote;
    if (!quote) {
      panel.append(element('p', 'No verified quote in this file.', 'hw-empty'));
      return panel;
    }
    const controls = element('div', null, 'hw-ranges');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', 'Chart range');
    const plots = element('div');
    function updatePlots() {
      for (const control of controls.children) control.setAttribute('aria-pressed', String(control.textContent === selectedRange));
      plots.replaceChildren(chart('Quote history', priceSeries(instrument, selectedRange), quote.unit || instrument.currency));
      if (quote.yield_observations?.length) {
        const yieldInstrument = { ...instrument, quote: { ...quote, observations: quote.yield_observations } };
        plots.append(chart('Yield history', priceSeries(yieldInstrument, selectedRange), '%'));
      }
    }
    for (const range of ranges) {
      controls.append(button(range, () => {
        selectedRange = range;
        updatePlots();
      }));
    }
    panel.append(controls, plots);
    updatePlots();
    return panel;
  }

  function instrumentPanel(instrument) {
    const panel = element('section', null, 'hw-instrument');
    panel.append(link('Back to holdings list', 'holdings-watch.html'));
    const title = element('h2', instrument.name);
    title.tabIndex = -1;
    const identity = element('p', null, 'hw-meta');
    identity.append(element('strong', instrument.asset_class, assetTones[instrument.asset_class]),
      ' · ' + [instrument.isin, instrument.symbol, instrument.currency].filter(Boolean).join(' · '));
    panel.append(title, identity);
    const rank = Number.isInteger(instrument.provisional_rank) ? 'Provisional rank ' + instrument.provisional_rank : 'Unranked';
    const [coverage, tone] = coverageLabels[instrument.coverage] || coverageLabels.pending;
    panel.append(element('p', rank + ' · ' + coverage, tone));
    if (instrument.note) panel.append(element('p', instrument.note, 'hw-meta'));

    const quote = instrument.quote;
    const latest = core.latest(instrument);
    if (!quote || !latest?.observation) {
      panel.append(element('p', 'No verified quote in this file.', 'hw-empty'));
      return { panel, title };
    }

    const summary = element('dl', null, 'hw-summary');
    const unit = quote.unit || instrument.currency;
    addStat(summary, 'Latest observation', formatValue(latest.observation.value, unit));
    addStat(summary, 'Observation date', latest.observation.date);
    addStat(summary, 'Quote basis', quote.basis || 'Unavailable');
    const change = element('div');
    const changeValue = element('dd', null, 'hw-num');
    changeValue.append(formatChange(unit, latest));
    change.append(element('dt', latest.prior ? 'Change since ' + latest.prior.date : 'Change'), changeValue);
    summary.append(change);
    panel.append(summary);

    const meta = element('p', null, 'hw-meta');
    const quoteAvailable = sgt(latest.observation.available_at_sgt);
    meta.append(source(quote), [quoteAvailable && 'Available ' + quoteAvailable, quote.delay_note].filter(Boolean).map(value => ' · ' + value).join(''));
    panel.append(meta);

    panel.append(rangePanel(instrument));

    const periods = element('div', null, 'hw-periods');
    const points = priceSeries(instrument, 'ALL');
    const settings = snapshot.settings;
    periods.append(historyTable('Daily observations', points.slice(-settings.daily_sessions).reverse(), unit),
      periodTable('Completed weeks', recentPeriods(points, weeklyKey, settings.weekly_periods, 'week'), unit),
      periodTable('Completed months', recentPeriods(points, date => date.slice(0, 7), settings.monthly_periods, 'month'), unit));
    panel.append(periods);
    return { panel, title };
  }

  function holdingHref(item, ordinalById) {
    return (isDesk ? 'holdings-watch.html' : '') + slug(ordinalById.get(item.id));
  }

  function holdingsTable(caption) {
    return table(['Rank', 'Holding', 'Ticker / ISIN', 'Asset class', 'Latest quote',
      '1-session change', 'Observation date', 'Coverage'], caption, true);
  }

  function displayRows(rows, instruments, ordinalById) {
    rows.replaceChildren();
    for (const item of instruments) {
      const row = rows.insertRow();
      row.insertCell().textContent = item.provisional_rank ?? '—';
      row.insertCell().append(link(item.name, holdingHref(item, ordinalById)));
      row.insertCell().textContent = [item.symbol, item.isin].filter(Boolean).join(' · ') || '—';
      row.insertCell().append(element('strong', item.asset_class, assetTones[item.asset_class]));
      const result = core.latest(item);
      const unit = item.quote?.unit || item.currency;
      const quoteValue = row.insertCell();
      quoteValue.className = 'hw-num';
      quoteValue.textContent = result?.observation ? formatValue(result.observation.value, unit) : '— · ' + item.currency;
      const change = row.insertCell();
      change.className = 'hw-num';
      if (result?.observation) change.append(formatChange(unit, result));
      else change.textContent = '—';
      row.insertCell().textContent = result?.observation?.date ?? '—';
      const [label, tone] = coverageLabels[item.coverage] || coverageLabels.pending;
      row.insertCell().append(element('span', label, tone));
    }
  }

  function topTwenty(instruments, ordinalById) {
    const top = core.sortRank(instruments).filter(item => item.provisional_rank >= 1 && item.provisional_rank <= 20);
    const section = element('section', null, 'hw-top');
    section.append(element(isDesk ? 'h3' : 'h2', 'Top 20 holdings'));
    if (!top.length) {
      section.append(element('p', 'No provisional ranks in this file.', 'hw-empty'));
      return section;
    }
    const grid = holdingsTable('Top 20 holdings');
    displayRows(grid.rows, top, ordinalById);
    section.append(grid.scroll);
    const featured = element('div', null, 'hw-featured');
    const selection = element('select');
    top.forEach((item, index) => {
      const option = element('option', item.provisional_rank + ' · ' + item.name);
      option.value = index;
      selection.append(option);
    });
    selection.value = String(Math.max(0, top.findIndex(item => item.quote)));
    const label = element('label', 'Chart a Top 20 holding');
    label.append(selection);
    const details = element('div');
    function showChart() {
      const item = top[Number(selection.value)];
      const [label, tone] = coverageLabels[item.coverage] || coverageLabels.pending;
      const context = element('p', null, 'hw-meta');
      context.append(element('span', label, tone));
      if (item.quote) {
        context.append(' · ' + item.quote.basis + ' · ', source(item.quote));
      }
      details.replaceChildren(context, rangePanel(item), link('Open holding details', holdingHref(item, ordinalById)));
    }
    selection.addEventListener('change', showChart);
    showChart();
    featured.append(label, details);
    section.append(featured);
    return section;
  }

  function listView(instruments, ordinalById) {
    const search = element('input');
    search.type = 'search';
    search.autocomplete = 'off';
    search.spellcheck = false;
    search.setAttribute('autocapitalize', 'none');
    search.placeholder = 'Name, ticker or ISIN';
    search.value = searchTerm;
    const searchLabel = element('label', 'Find holdings');
    searchLabel.append(search);
    const types = element('select');
    const assetOptions = Array.from(new Set(instruments.map(item => item.asset_class))).sort();
    if (assetOptions.includes('Fund') || assetOptions.includes('ETF')) assetOptions.push('Fund / ETF');
    const assetLabels = { Bond: 'Bonds', Share: 'Shares', Fund: 'Funds', ETF: 'ETFs', 'Fund / ETF': 'Funds & ETFs' };
    for (const [value, label] of [['', 'All asset classes'], ...assetOptions.map(type => [type, assetLabels[type] || type])]) {
      const option = element('option', label);
      option.value = value;
      types.append(option);
    }
    types.value = assetClass;
    const typeLabel = element('label', 'Asset class');
    typeLabel.append(types);
    const sort = element('select');
    for (const [value, label] of [['rank', 'Provisional rank'], ['asset', 'Asset class'], ['change', '1-session change %']]) {
      const option = element('option', label);
      option.value = value;
      sort.append(option);
    }
    sort.value = sortOrder;
    const sortLabel = element('label', 'Sort by');
    sortLabel.append(sort);
    const filters = element('div', null, 'hw-filters');
    filters.append(searchLabel, typeLabel, sortLabel);
    const count = element('p', null, 'hw-meta');
    count.setAttribute('aria-live', 'polite');
    const { scroll, rows } = holdingsTable('Full holdings universe');
    const ordered = core.sortRank(instruments);

    function updateRows() {
      searchTerm = search.value;
      assetClass = types.value;
      sortOrder = sort.value;
      const term = searchTerm.trim().toLowerCase();
      const matches = ordered.filter(item => {
        const matchingClass = !assetClass || item.asset_class === assetClass ||
          (assetClass === 'Fund / ETF' && ['Fund', 'ETF'].includes(item.asset_class));
        return matchingClass && (!term || [item.name, item.symbol, item.isin].some(value => value?.toLowerCase().includes(term)));
      });
      if (sortOrder === 'asset') matches.sort((a, b) => a.asset_class.localeCompare(b.asset_class));
      if (sortOrder === 'change') {
        const change = item => core.latest(item).changePercent;
        matches.sort((a, b) => {
          const aChange = change(a);
          const bChange = change(b);
          if (aChange === null || bChange === null) return Number(aChange === null) - Number(bChange === null);
          return bChange - aChange;
        });
      }
      count.textContent = matches.length + ' of ' + instruments.length + ' holdings';
      scroll.hidden = !matches.length;
      displayRows(rows, matches, ordinalById);
    }

    search.addEventListener('input', updateRows);
    types.addEventListener('change', updateRows);
    sort.addEventListener('change', updateRows);
    updateRows();
    const full = element('details', null, 'hw-universe');
    full.open = !isDesk;
    full.append(element('summary', 'Full holdings universe'), filters, count, scroll);
    return full;
  }

  function render(focusDetail = false) {
    body.replaceChildren();
    importButton.textContent = snapshot ? 'Replace private file' : 'Import private file';
    if (!snapshot) {
      if (!importMessage) status.textContent = 'Choose a private Holdings Watch JSON file to view holdings and available prices.';
      return;
    }

    const { instruments, ranking } = snapshot;
    const cutoff = sgt(snapshot.cutoff_sgt);
    if (!importMessage) status.textContent = '';
    const receipt = element('p', null, 'hw-receipt hw-meta');
    receipt.append(
      (cutoff ? 'Snapshot cutoff ' + cutoff : 'Quote cutoff unavailable') + ' · Review date ' + snapshot.review_date + ' · Snapshot ID ',
      element('code', snapshot.snapshot_id || 'Not assigned')
    );
    body.append(receipt);
    const selected = !isDesk && /^#h-([1-9]\d{0,6})$/.exec(location.hash);
    const instrument = selected && instruments[Number(selected[1]) - 1];
    if (instrument) {
      const { panel, title } = instrumentPanel(instrument);
      body.append(panel);
      if (focusDetail) title.focus();
      return;
    }
    if (selected) body.append(element('p', 'This holding is unavailable in the current file.', 'hw-empty'));

    const summary = element('dl', null, 'hw-summary');
    addStat(summary, 'Instruments', instruments.length);
    addStat(summary, 'Covered', instruments.filter(item => item.coverage === 'covered').length);
    addStat(summary, 'Provisional ranking coverage', ranking.usable_positions + ' of ' + ranking.eligible_positions);
    body.append(summary);
    if (ranking.basis) body.append(element('p', ranking.basis, 'hw-meta'));
    if (snapshot.scope?.note) body.append(element('p', snapshot.scope.note, 'hw-meta'));
    const ordinals = new Map(instruments.map((item, index) => [item.id, index + 1]));
    body.append(topTwenty(instruments, ordinals), listView(instruments, ordinals));
  }

  function showError(message) {
    importMessage = message;
    status.dataset.error = 'true';
    status.textContent = message;
  }

  function readSnapshot() {
    try {
      snapshot = core.load();
    } catch {
      snapshot = null;
      showError('Could not read the file stored in this browser.');
    }
  }

  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    if (file.size > 8_000_000) {
      showError('This file exceeds the import size limit. The prior file was kept if one was already stored.');
      return;
    }
    importButton.disabled = true;
    try {
      const { snapshot: next } = core.parse(await file.text());
      core.save(next);
      snapshot = next;
      selectedRange = '3M';
      searchTerm = '';
      assetClass = '';
      sortOrder = 'rank';
      importMessage = '';
      delete status.dataset.error;
      if (!isDesk && location.hash) history.replaceState(null, '', location.pathname);
      render();
    } catch {
      showError('This file could not be imported. The prior file was kept if one was already stored.');
    } finally {
      importButton.disabled = false;
    }
  });

  if (!isDesk) window.addEventListener('hashchange', () => {
    selectedRange = '3M';
    render(true);
  });
  window.addEventListener('storage', () => {
    importMessage = '';
    delete status.dataset.error;
    readSnapshot();
    assetClass = '';
    render();
  });
  readSnapshot();
  render();
})();
