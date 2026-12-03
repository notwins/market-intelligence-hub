(function () {
  'use strict';

  const D = window.UsdSgdHistoryData;
  const byId = id => document.getElementById(id);
  const range = byId('fx-range');
  const year = byId('fx-year');
  const figure = byId('fx-figure');
  const plot = byId('fx-plot');
  const scrub = byId('fx-scrub');
  const tableWrap = byId('fx-table-wrap');
  const eventToggle = byId('fx-events-toggle');
  const buttons = [...document.querySelectorAll('[data-mode]')];
  const dateFormat = new Intl.DateTimeFormat('en-GB', {year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'});
  const monthFormat = new Intl.DateTimeFormat('en-GB', {year: 'numeric', month: 'short', timeZone: 'UTC'});
  const fmtDate = date => dateFormat.format(new Date(date));
  const fiscalLabel = value => 'FY ' + (value - 1) + '/' + String(value).slice(2);
  const fmt = (value, digits = 2) => value.toFixed(digits).replace('-', '−');
  const signed = (value, digits = 2) => (value > 0 ? '+' : '') + fmt(value, digits);
  const pct = (value, digits = 2) => Number.isFinite(value) ? signed(value, digits) + '%' : '—';
  const money = value => Number.isFinite(value) ? (value < 0 ? '−' : value > 0 ? '+' : '') +
    'S$' + Math.abs(value).toFixed(1) + 'bn' : '—';
  const escape = value => String(value).replace(/[&<>"']/g, char =>
    ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[char]);
  const safeLink = (url, label) => /^https:\/\//i.test(url || '')
    ? '<a href="' + escape(url) + '">' + escape(label) + ' ↗</a>' : '';
  const direction = value => value < 0 ? ' is-negative' : value > 0 ? ' is-positive' : '';
  let mode = 'timeline';
  let data;
  let drawing;
  let loading = false;

  function showMode(next, selected) {
    mode = next;
    const options = data.reports.filter(report => mode !== 'losses' || report.mas?.pnl < 0);
    year.replaceChildren(...options.map(report => new Option(fiscalLabel(report.year), report.year)));
    if (options.some(report => report.year === selected)) year.value = selected;
    year.disabled = !options.length;
    byId('fx-range-label').hidden = mode !== 'timeline';
    byId('fx-year-label').hidden = mode === 'timeline';
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
      button.disabled = button.dataset.mode === 'fiscal' && !data.reports.length ||
        button.dataset.mode === 'losses' && !data.reports.some(report => report.mas?.pnl < 0);
    }
    render();
  }

  function windowFor(report) {
    if (report && mode !== 'timeline') return D.fy(report.year);
    if (!data.fx.length) return null;
    const end = data.fx.at(-1)[0];
    const start = range.value === 'all' ? data.fx[0][0] : (Number(end.slice(0, 4)) - Number(range.value) + 1) + '-01-01';
    return {start: start < data.fx[0][0] ? data.fx[0][0] : start, end};
  }

  function stat(label, value, detail, extra = '') {
    return '<div class="fx-stat' + extra + '"><dt>' + escape(label) + '</dt><dd>' +
      '<strong>' + escape(value) + '</strong><small>' + escape(detail) + '</small></dd></div>';
  }

  function draw(window, points, events, fiscalChange, showFiscal) {
    const width = plot.clientWidth;
    const height = plot.clientHeight;
    if (width < 100 || height < 100 || points.length < 2) return;
    const left = width < 350 ? 44 : 53, top = 14, right = width - 14, bottom = height - 28;
    const start = Date.parse(window.start), end = Date.parse(window.end);
    const values = points.map(([, value]) => value);
    const min = Math.min(...values), max = Math.max(...values);
    const step = [0.0025, 0.005, 0.01, 0.02, 0.05, 0.10, 0.20, 0.50, 1].find(value => value >= (max - min) / 4) || 1;
    const low = Math.floor((min - step * 0.1) / step) * step;
    const high = Math.ceil((max + step * 0.1) / step) * step;
    const x = date => left + (Date.parse(date) - start) / (end - start) * (right - left);
    const y = value => bottom - (value - low) / (high - low) * (bottom - top);
    let grid = '';
    for (let value = low; value <= high + step / 100; value += step) {
      grid += '<path class="fx-gridline" d="M' + left + ' ' + y(value) + ' H' + right + '"/>' +
        '<text x="' + (left - 9) + '" y="' + (y(value) + 4) + '" text-anchor="end">' + fmt(value, step < .01 ? 3 : 2) + '</text>';
    }
    const firstYear = Number(window.start.slice(0, 4)), lastYear = Number(window.end.slice(0, 4));
    const yearStride = Math.ceil((lastYear - firstYear + 1) / Math.max(1, Math.floor((right - left) / 60)));
    let previousLabel = -Infinity;
    for (let yr = firstYear; yr <= lastYear; yr++) {
      const january = yr + '-01-01';
      const position = Math.max(left, x(january));
      grid += '<path class="fx-yearline" d="M' + position + ' ' + top + ' V' + bottom + '"/>';
      if (showFiscal && january > window.start && position - left > 60 && right - position > 52) {
        grid += '<text x="' + position + '" y="' + (bottom + 20) + '" text-anchor="middle">Jan ' + yr + '</text>';
      } else if (!showFiscal && position - previousLabel >= 48 && (yr - firstYear) % yearStride === 0) {
        grid += '<text x="' + Math.min(position + 4, right - 29) + '" y="' + (bottom + 20) + '">' + yr + '</text>';
        previousLabel = position;
      }
    }
    if (showFiscal) {
      grid += '<text x="' + left + '" y="' + (bottom + 20) + '">' + monthFormat.format(start) + '</text>' +
        '<text x="' + right + '" y="' + (bottom + 20) + '" text-anchor="end">' + monthFormat.format(end) + '</text>';
    }
    const line = points.map(([date, value], index) => {
      const gap = index && Date.parse(date) - Date.parse(points[index - 1][0]) > 7 * D.day;
      return (index && !gap ? 'L' : 'M') + x(date).toFixed(2) + ' ' + y(value).toFixed(2);
    }).join(' ');
    const eventMarkers = events.map(event =>
      '<path class="fx-event-line" d="M' + x(event.date) + ' ' + top + ' V' + bottom + '"><title>' +
      escape(event.date + ' · ' + event.label) + '</title></path>').join('');
    const shade = showFiscal ? '<rect class="fx-window" x="' + left + '" y="' + top + '" width="' +
      (right - left) + '" height="' + (bottom - top) + '"/>' : '';
    const markers = fiscalChange ? [fiscalChange.first, fiscalChange.last].map(([date, value]) =>
      '<circle class="fx-endpoint" cx="' + Math.max(left, x(date)) + '" cy="' + y(value) + '" r="4"/>').join('') : '';
    plot.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' +
      escape('USD/SGD from ' + fmtDate(window.start) + ' to ' + fmtDate(window.end) + '. January lines mark calendar years.') +
      '">' + shade + grid + eventMarkers + '<path class="fx-series-line" d="' + line + '"/>' + markers +
      '<path class="fx-cursor-line"/><circle class="fx-cursor-dot" r="4"/></svg>';
    drawing = {x, y, points, width, left, right, top, bottom, start, end};
    scrub.max = points.length - 1;
    scrub.value = points.length - 1;
    cursor(Number(scrub.value));
  }

  function cursor(index) {
    if (!drawing) return;
    const [date, rate] = drawing.points[index];
    const x = drawing.x(date);
    plot.querySelector('.fx-cursor-line').setAttribute('d', 'M' + x + ' ' + drawing.top + ' V' + drawing.bottom);
    plot.querySelector('.fx-cursor-dot').setAttribute('cx', x);
    plot.querySelector('.fx-cursor-dot').setAttribute('cy', drawing.y(rate));
    const text = fmtDate(date) + ' · ' + rate.toFixed(4) + ' SGD per USD';
    byId('fx-cursor').textContent = text;
    scrub.setAttribute('aria-valuetext', text);
  }

  function renderChart(window, report) {
    const showFiscal = !!report && mode !== 'timeline';
    const points = window ? data.fx.filter(([date]) => date >= window.start && date <= window.end) : [];
    const comparison = showFiscal ? D.change(data.fx, window) : null;
    const last = points.at(-1);
    const first = points[0];
    const display = points.length > 1;
    figure.hidden = !display;
    drawing = null;
    byId('fx-status').textContent = display ? '' : 'Daily USD/SGD observations are unavailable for this window.';
    byId('fx-chart-period').textContent = window ? fmtDate(window.start) + ' – ' + fmtDate(window.end) + ' · SGD per USD' : 'SGD per US dollar';
    const move = showFiscal ? comparison?.percent : display ? (last[1] / first[1] - 1) * 100 : null;
    const moveLabel = move < 0 ? 'USD weakened' : move > 0 ? 'USD strengthened' : 'SGD per USD';
    const fxStat = stat(showFiscal ? 'USD/SGD change' : 'USD/SGD · range change', pct(move), moveLabel, ' fx-stat-fx' + direction(move));
    const pnl = report?.mas?.pnl;
    const fiscalStats = showFiscal ?
      stat('MAS net P&L', money(pnl), pnl < 0 ? 'Net loss' : pnl > 0 ? 'Net profit' : fiscalLabel(report.year), ' fx-stat-mas' + direction(pnl)) +
      stat('GIC USD return', pct(report.gic?.usd20, 1), 'Nominal · 20-year annualised', ' fx-stat-return') +
      stat('Temasek USD TSR', pct(report.temasek?.usd1), '1-year return', ' fx-stat-return' + direction(report.temasek?.usd1)) : '';
    const boundaryStats = display && !showFiscal ?
      stat('Start rate', first[1].toFixed(4), fmtDate(first[0])) + stat('Latest rate', last[1].toFixed(4), fmtDate(last[0])) : '';
    byId('fx-key-values').innerHTML = display || showFiscal ? '<dl' + (showFiscal ? ' class="fx-fiscal-stats"' : '') + '>' +
      fxStat + (showFiscal ? fiscalStats : boundaryStats) + '</dl>' : '';
    const boundaries = byId('fx-boundaries');
    boundaries.hidden = !comparison;
    if (comparison) {
      const {first: open, last: close} = comparison;
      boundaries.innerHTML = '<span>Start <strong>' + open[1].toFixed(4) + '</strong> · ' + fmtDate(open[0]) +
        '</span><span>End <strong>' + close[1].toFixed(4) + '</strong> · ' + fmtDate(close[0]) + '</span>';
    }
    const marketEvents = (window && eventToggle.checked ? data.events.filter(event =>
      event.date >= window.start && event.date <= window.end
    ) : []).sort((a, b) => a.date.localeCompare(b.date));
    const eventList = byId('fx-events');
    eventList.hidden = !eventToggle.checked;
    eventList.innerHTML = marketEvents.length ? '<ul>' + marketEvents.map(event =>
      '<li><time datetime="' + escape(event.date) + '">' + escape(fmtDate(event.date)) + '</time> ' +
      (safeLink(event.url, event.label) || escape(event.label)) + '</li>').join('') + '</ul>'
      : 'No saved Hub events in this window.';
    if (display) draw(window, points, marketEvents, comparison, showFiscal);
    byId('fx-explanation').textContent = showFiscal
      ? 'A weaker USD lowers the SGD value of USD holdings. MAS’s reported result also reflects other currencies, investment gains or losses, and operating costs.'
      : 'When USD/SGD falls, one US dollar buys fewer Singapore dollars.';
  }

  function metricRow(label, point, suffix = '%') {
    return '<div class="fx-metric"><dt>' + escape(label) + '</dt><dd>' +
      (point ? '<strong>' + escape(fmt(point[1]) + suffix) + '</strong><small>' + escape(fmtDate(point[0])) + '</small>' : '<span aria-label="Unavailable">—</span>') +
      '</dd></div>';
  }

  function macroPanel(heading, rows, links, note = '', yieldCard = false) {
    return '<article class="fx-panel fx-macro-card' + (yieldCard ? ' fx-yield-card' : '') + '"><h3>' + heading + '</h3><dl>' + rows.join('') +
      '</dl>' + (note ? '<p class="fx-note">' + note + '</p>' : '') + '<p class="fx-links">' + links + '</p></article>';
  }

  function renderMacro(report) {
    const fiscal = report && mode !== 'timeline';
    const end = fiscal ? D.fy(report.year).end : D.iso(Date.now());
    const start = fiscal ? D.fy(report.year).start : '';
    const last = series => D.latest(series, end, start);
    const spxEnd = last(data.spx)?.[0];
    const spx = spxEnd && D.change(data.spx, fiscal ? D.fy(report.year) : {
      start: Number(spxEnd.slice(0, 4)) - 1 + '-12-31', end: spxEnd
    });
    byId('fx-macro-period').textContent = fiscal ? 'Latest readings within the fiscal year ended ' + fmtDate(end) + '.'
      : 'Latest available observation in each shared Market Intel feed.';
    byId('fx-macro').innerHTML =
      macroPanel('Singapore economy', data.singapore.map(metric => metricRow(metric.label, last(metric.series), metric.suffix)),
        data.singapore.filter(metric => metric.series.length).map(metric =>
          '<a href="sg-stats/?series=' + encodeURIComponent(metric.id) + '">' + escape(metric.label) + ' data ↗</a>'
        ).join(''),
        data.singapore.some(metric => !metric.series.length) ? 'Some Singapore indicators are pending in the SG-STATS catalogue.' : '') +
      macroPanel('US economy · FRED', data.macro.map(metric => metricRow(metric.label, last(metric.series), metric.suffix)),
        '<a href="fred/data.html">FRED archive ↗</a>') +
      macroPanel('S&P 500', [
        metricRow(fiscal ? 'Fiscal-year USD price return' : 'Calendar YTD USD price return', spx && [spx.last[0], spx.percent]),
        metricRow('Index close', last(data.spx), '')
      ], '<a href="v4.html#history/spx">SPX history ↗</a><a href="data/spx/history.csv">Daily closes</a>') +
      macroPanel('Singapore government yields', data.sgs.map(tenor => {
        const daily = last(tenor.daily);
        const monthly = last(tenor.monthly);
        const useDaily = daily && daily[0] >= (monthly?.[0] || '');
        return metricRow(tenor.label + (useDaily ? ' · daily' : monthly ? ' · month-end' : ''), useDaily ? daily : monthly);
      }), '<a href="data/sgs-daily-snapshot.json">MAS daily</a><a href="data/cross-market-sgs-month-end.json">SingStat month end</a>', '', true) +
      macroPanel('US Treasury yields', data.treasury.map(tenor => metricRow(tenor.label, last(tenor.series))),
        '<a href="data/fred-daily.json">Federal Reserve H.15 via FRED ↗</a>', '', true);
  }

  function renderReports(report) {
    const table = byId('fx-reports');
    if (!report) {
      byId('fx-institutions').replaceChildren();
      table.innerHTML = '<tr><td colspan="7">Annual report figures are currently unavailable.</td></tr>';
      return;
    }
    const {mas = {}, gic = {}, temasek = {}} = report;
    const translation = institution => Number.isFinite(institution?.translation)
      ? money(institution.translation) : institution?.translationNote || '—';
    const cards = [
      ['MAS', 'mas', money(mas.pnl), 'Net profit or loss · SGD', direction(mas.pnl),
        'Currency translation · ' + translation(mas), safeLink(mas.report, 'MAS report source') + ' ' + safeLink(mas.evidence, 'P&L breakdown')],
      ['GIC', 'gic', pct(gic.usd20, 1), 'USD nominal · 20-year annualised', '',
        '20-year real return · ' + pct(gic.real20, 1), safeLink(gic.report, 'GIC report')],
      ['Temasek', 'temasek', pct(temasek.usd1), 'USD shareholder return · 1 year', '',
        'SGD shareholder return · ' + pct(temasek.sgd1) + (temasek.basis ? ' · ' + temasek.basis : ''),
        safeLink(temasek.report, 'Temasek Review figures')]
    ];
    byId('fx-institutions').innerHTML = cards.map(([name, key, value, label, tone, detail, links]) =>
      '<article class="fx-panel fx-report-card" data-institution="' + key + '"><h3>' + name + ' <span>' +
      fiscalLabel(report.year) + '</span></h3><strong class="fx-report-value' + tone + '">' + escape(value) + '</strong>' +
      '<p>' + escape(label) + '</p><p class="fx-report-detail">' + escape(detail) + '</p><p class="fx-links">' + links + '</p></article>'
    ).join('');
    table.innerHTML = data.reports.map(row => {
      const movement = D.change(data.fx, D.fy(row.year));
      const selected = report.year === row.year;
      return '<tr' + (selected ? ' class="is-selected"' : '') + '><th scope="row"><button type="button" data-report-year="' +
        row.year + '" aria-pressed="' + (selected && mode !== 'timeline') + '">' + fiscalLabel(row.year) +
        '</button></th><td class="' + direction(movement?.percent) + '">' +
        pct(movement?.percent) + '</td><td class="' + direction(row.mas?.pnl) + '">' +
        (Number.isFinite(row.mas?.pnl) ? signed(row.mas.pnl, 1) : '—') + '</td><td class="' +
        direction(row.mas?.translation) + '">' + (Number.isFinite(row.mas?.translation) ? signed(row.mas.translation, 1) :
          escape(row.mas?.translationNote || '—')) + '</td><td class="fx-usd">' + pct(row.gic?.usd20, 1) + '</td><td>' +
        pct(row.temasek?.sgd1) + '</td><td class="fx-usd">' + pct(row.temasek?.usd1) + '</td></tr>';
    }).join('');
  }

  function render() {
    const report = data.reports.find(row => row.year === Number(year.value)) || data.reports[0];
    renderChart(windowFor(report), report);
    renderMacro(report);
    renderReports(report);
  }

  async function refresh() {
    if (loading) return;
    loading = true;
    try {
      data = await D.load();
      showMode(mode, Number(year.value));
    } catch {
      byId('fx-status').textContent = 'The shared Market Intel data could not be loaded. Refresh to retry.';
    } finally {
      loading = false;
    }
  }

  for (const button of buttons) button.addEventListener('click', () => {
    if (data) showMode(button.dataset.mode, Number(year.value));
  });
  for (const control of [year, range, eventToggle]) control.addEventListener('change', () => {
    if (data) render();
  });
  byId('fx-reports').addEventListener('click', event => {
    const button = event.target.closest('[data-report-year]');
    if (!button) return;
    showMode('fiscal', Number(button.dataset.reportYear));
    byId('fx-year').focus({preventScroll: true});
    byId('fx-chart-title').scrollIntoView({block: 'center'});
  });
  scrub.addEventListener('input', () => cursor(Number(scrub.value)));
  plot.addEventListener('pointermove', event => {
    if (!drawing || event.pointerType === 'touch') return;
    const {points, left, right, start, end} = drawing;
    const position = (event.clientX - plot.getBoundingClientRect().left - left) / (right - left);
    const date = D.iso(start + (end - start) * Math.max(0, Math.min(1, position)));
    const point = D.latest(points, date) || points[0];
    scrub.value = points.indexOf(point);
    cursor(Number(scrub.value));
  });
  new ResizeObserver(() => {
    if (data && (plot.clientWidth !== drawing?.width) && !figure.hidden) {
      const report = data.reports.find(row => row.year === Number(year.value));
      renderChart(windowFor(report), report);
    }
  }).observe(plot);
  new ResizeObserver(() => {
    byId('fx-table-hint').hidden = tableWrap.scrollWidth <= tableWrap.clientWidth;
  }).observe(tableWrap);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  setInterval(() => {
    if (!document.hidden) refresh();
  }, 5 * 60 * 1000);
  refresh();
})();
