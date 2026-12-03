import {
  TOPICS, consecutive, formatCount, formatPeriod, formatValue, isEstimate, rangeForPreset,
  readObservations, searchSeries, unitLabel,
} from './sg-data.mjs';
import {DEFAULT_BASELINE, MEASURES, formatDeviation, formatScore, riskUnit, signalBand} from './sg-risk-model.mjs';

export const $ = id => document.getElementById(id);
const FREQUENCIES = ['Daily', 'Monthly', 'Quarterly', 'Annual', 'Fiscal year'];
const LIBRARY_PAGE = 12;
const RISK_PAGE = 16;

export function element(tag, value, className) {
  const child = document.createElement(tag);
  if (value !== undefined) child.textContent = value;
  if (className) child.className = className;
  return child;
}

export function addChoices(select, options) {
  for (const [value, label] of options) select.add(new Option(label, value));
}

export function addTopicChoices(id) {
  addChoices($(id), Object.entries(TOPICS));
}

function chartLink(series, seriesHref, point = null, years = DEFAULT_BASELINE) {
  const link = element('a', series.name);
  const range = point ? rangeForPreset(series, '5') : null;
  link.href = seriesHref(series.id, range, point ? years : null, point?.date);
  link.dataset.sgRoute = '';
  return link;
}

function drawPreview(canvas, series, records) {
  const history = readObservations(records);
  const values = history.filter(point => point.value !== null).map(point => point.value);
  if (!values.length) return false;

  const context = canvas.getContext('2d');
  if (!context) return false;
  const width = canvas.width, height = canvas.height;
  const low = Math.min(...values), high = Math.max(...values);
  const startTime = Date.parse(series.firstDate), endTime = Date.parse(series.lastDate);
  const x = point => endTime === startTime ? width / 2 :
    5 + (point.timestamp - startTime) * (width - 10) / (endTime - startTime);
  const y = point => high === low ? height / 2 : height - 8 - (point.value - low) * (height - 16) / (high - low);
  context.clearRect(0, 0, width, height);
  context.lineWidth = 2.3;
  context.lineJoin = 'round';
  const colors = {source: '#16605e', estimate: '#885328', grid: '#d5e4e2'};
  context.strokeStyle = colors.grid;
  context.beginPath();
  for (const line of [height / 4, height / 2, height * .75]) {
    context.moveTo(0, line);
    context.lineTo(width, line);
  }
  context.stroke();

  let previous = null;
  for (const point of history) {
    if (point.value !== null) {
      if (previous?.value != null && consecutive(previous, point, series.frequency)) {
        const estimate = isEstimate(previous.status) || isEstimate(point.status);
        context.strokeStyle = estimate ? colors.estimate : colors.source;
        context.setLineDash(estimate ? [5, 4] : []);
        context.beginPath();
        context.moveTo(x(previous), y(previous));
        context.lineTo(x(point), y(point));
        context.stroke();
      } else {
        context.fillStyle = isEstimate(point.status) ? colors.estimate : colors.source;
        context.beginPath();
        context.arc(x(point), y(point), 2, 0, 2 * Math.PI);
        context.fill();
      }
    }
    previous = point;
  }
  return true;
}

export function mountLibrary({catalog, entries, getBundle, seriesHref, sectionHref}) {
  const query = $('chart-search');
  const topic = $('chart-topic');
  const frequency = $('chart-frequency');
  addTopicChoices('chart-topic');
  addChoices(frequency, FREQUENCIES.map(label => [label, label]));
  for (const control of [query, topic, frequency]) control.disabled = false;
  const seriesByPreview = new WeakMap();
  let pageNumber = 0;

  const observer = new IntersectionObserver(items => {
    for (const {target, isIntersecting} of items) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      const series = seriesByPreview.get(target);
      getBundle(series.file).then(bundle => {
        if (!target.isConnected) return;
        if (!drawPreview(target, series, bundle[series.id])) throw new Error('Preview unavailable');
      }).catch(() => {
        if (target.isConnected) target.replaceWith(element('span', 'Preview unavailable', 'chart-preview-fallback'));
      });
    }
  }, {rootMargin: '180px'});

  function card(series) {
    const link = chartLink(series, seriesHref);
    link.className = 'chart-card';
    const dataset = catalog.datasets[series.dataset];
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 78;
    canvas.className = 'chart-preview';
    canvas.setAttribute('aria-hidden', 'true');
    seriesByPreview.set(canvas, series);
    observer.observe(canvas);
    const start = formatPeriod(series.firstPeriod, series.frequency);
    const end = formatPeriod(series.lastPeriod, series.frequency);
    const coverage = start === end ? end : start + ' – ' + end;
    const title = element('h4', series.name);
    link.textContent = '';
    link.append(
      title,
      element('span', [series.frequency, unitLabel(series.unit)].join(' · '), 'chart-card-unit'),
      element('span', dataset.measure || dataset.title, 'chart-card-context'),
      canvas,
      element('span', coverage, 'chart-card-coverage'),
    );
    return link;
  }

  function render() {
    observer.disconnect();
    const overview = !query.value.trim() && !topic.value && !frequency.value;
    const available = searchSeries(entries, query.value, topic.value, frequency.value);
    const begin = pageNumber * LIBRARY_PAGE;
    const visible = overview ? available : available.slice(begin, begin + LIBRARY_PAGE);
    const sections = [], jumps = [];
    for (const [name, title] of Object.entries(TOPICS)) {
      const group = visible.filter(series => series.topic === name);
      if (!group.length) continue;
      const block = element('section', undefined, 'chart-group');
      const heading = element('h3', title);
      heading.id = 'chart-group-' + name;
      heading.tabIndex = -1;
      block.setAttribute('aria-labelledby', heading.id);
      const row = element('div', undefined, 'chart-group-head');
      row.append(heading);
      if (overview) {
        const jump = element('a', title);
        jump.href = '#' + heading.id;
        jumps.push(jump);
        if (group.length > 3) {
          const drilldown = element('a', 'Browse all ' + formatCount(group.length) + ' charts');
          drilldown.href = sectionHref('charts', name);
          drilldown.dataset.sgRoute = '';
          drilldown.setAttribute('aria-label', drilldown.textContent + ' in ' + title);
          row.append(drilldown);
        }
      }
      const grid = element('div', undefined, 'chart-grid');
      grid.append(...(overview ? group.slice(0, 3) : group).map(card));
      block.append(row, grid);
      sections.push(block);
    }
    $('chart-topics').hidden = !overview;
    $('chart-topics').replaceChildren(...jumps);
    $('chart-groups').replaceChildren(...sections);
    if (available.length) {
      const count = formatCount(available.length);
      $('library-status').textContent = overview ? count + ' series across ' + sections.length + ' topics' :
        formatCount(begin + 1) + '–' + formatCount(begin + visible.length) + ' of ' + count + ' matching charts';
    } else {
      $('library-status').textContent = 'No matching charts. Try another search or filter.';
    }
    $('chart-pages').hidden = overview || available.length <= LIBRARY_PAGE;
    $('chart-previous').disabled = begin === 0;
    $('chart-next').disabled = begin + visible.length >= available.length;
  }

  function newFilter() {
    pageNumber = 0;
    render();
  }

  function move(amount) {
    pageNumber += amount;
    render();
    $('charts-title').scrollIntoView({block: 'start'});
    $('charts-title').focus({preventScroll: true});
  }

  query.addEventListener('input', newFilter);
  topic.addEventListener('change', newFilter);
  frequency.addEventListener('change', newFilter);
  $('chart-previous').addEventListener('click', () => move(-1));
  $('chart-next').addEventListener('click', () => move(1));
  return (initialTopic = '') => {
    if (initialTopic !== topic.value) {
      query.value = '';
      topic.value = Object.hasOwn(TOPICS, initialTopic) ? initialTopic : '';
      frequency.value = '';
      pageNumber = 0;
    }
    render();
  };
}

function absoluteSort(left, right) {
  return Math.abs(right.score.z) - Math.abs(left.score.z) ||
    right.score.date.localeCompare(left.score.date) || left.series.id.localeCompare(right.series.id);
}

function scoreClass(z) {
  const band = signalBand(z);
  return band ? 'score-' + (band > 0 ? 'above' : 'below') : 'score-neutral';
}

export function mountRisk({catalog, entries, byId, getBundle, seriesHref}) {
  const filters = {
    search: $('risk-search'), topic: $('risk-topic'), frequency: $('risk-frequency'),
    threshold: $('risk-threshold'), direction: $('risk-direction'), baseline: $('risk-baseline'),
  };
  addTopicChoices('risk-topic');
  addChoices(filters.frequency, FREQUENCIES.map(label => [label, label]));
  let token = 0, pageNumber = 0, index = null, mode = 'current';

  function renderTotals(scoped) {
    const counts = [0, 0, 0, 0];
    for (const series of scoped) {
      const summary = index.series[series.id];
      if (summary.state !== 'current') counts[3]++;
      else counts[2 - Math.abs(signalBand(summary.latest.z))]++;
    }
    const labels = ['At least 2σ', '1σ to under 2σ', 'Within 1σ', 'Older or unscored'];
    const classes = ['severe', 'watch', 'neutral', 'coverage'];
    const tiles = labels.map((label, i) => {
      const tile = element('div', undefined, 'risk-total ' + classes[i]);
      tile.append(element('span', label), element('strong', formatCount(counts[i])));
      return tile;
    });
    $('risk-totals').replaceChildren(...tiles);
  }

  function recordRow(entry) {
    const {series, summary, score} = entry;
    const row = document.createElement('tr');
    const name = element('th', undefined, 'risk-name');
    name.scope = 'row';
    name.setAttribute('role', 'rowheader');
    const canInspect = score && !series.riskExclusion;
    const dataset = catalog.datasets[series.dataset];
    name.append(
      chartLink(series, seriesHref, canInspect ? score : null, index.years),
      element('span', dataset.title, 'risk-dataset'),
      element('span', TOPICS[series.topic] + ' · ' + series.id, 'risk-record-meta'),
    );
    const period = element('td', score ? formatPeriod(score.period, series.frequency) : '—');
    period.append(element('span', series.frequency, 'risk-record-meta'));
    const unit = riskUnit(series);
    const reading = element('td', score?.value != null ? formatValue(score.value, unit) : '—');
    reading.append(element('span', MEASURES[series.riskMode] + ' · ' + unitLabel(unit), 'risk-record-meta'));
    const availability = element('td');
    if (mode === 'coverage') {
      const label = summary.state === 'older' ? 'Older release' : 'Unscored';
      availability.append(element('strong', label));
      if (summary.reason || score?.reason) {
        availability.append(element('span', summary.reason || score.reason, 'risk-record-meta'));
      }
    } else {
      availability.append(element('strong', formatScore(score.z), 'risk-score ' + scoreClass(score.z)));
      if (mode === 'crossings') {
        availability.append(element('span', 'From ' + formatScore(score.previousZ), 'risk-record-meta'));
      } else if (summary.activePeriod && summary.activePeriod !== score.period) {
        availability.append(element('span', 'Since ' + formatPeriod(summary.activePeriod, series.frequency), 'risk-record-meta'));
      }
    }
    const baseline = element('td', score?.z != null ? formatValue(score.mean, unit) : '—');
    if (score?.z != null) {
      baseline.append(element('span', 'SD ' + formatDeviation(score.sd, unit) + ' · n=' + score.n, 'risk-record-meta'));
    }
    for (const [cell, label] of [
      [period, 'Period'], [reading, 'Measure'], [availability, mode === 'coverage' ? 'Availability' : 'Distance'],
      [baseline, 'Prior mean / SD'],
    ]) {
      cell.dataset.label = label;
      cell.setAttribute('role', 'cell');
    }
    row.setAttribute('role', 'row');
    row.append(name, period, reading, availability, baseline);
    return row;
  }

  function render() {
    if (!index) return;
    const scoped = searchSeries(entries, filters.search.value, filters.topic.value, filters.frequency.value);
    renderTotals(scoped);
    const threshold = Number(filters.threshold.value);
    const meetsThreshold = score => Math.abs(score.z) >= threshold &&
      (!filters.direction.value || (filters.direction.value === 'above' ? score.z > 0 : score.z < 0));
    let records;
    if (mode === 'crossings') {
      const ids = new Set(scoped.map(series => series.id));
      records = index.crossings.filter(score => ids.has(score.id) && meetsThreshold(score))
        .map(score => ({series: byId.get(score.id), score}));
    } else {
      records = scoped.map(series => {
        const summary = index.series[series.id];
        return {series, summary, score: summary.latest};
      }).filter(({summary, score}) => mode === 'coverage'
        ? summary.state !== 'current' : summary.state === 'current' && meetsThreshold(score));
      if (mode === 'current') records.sort(absoluteSort);
    }
    const start = pageNumber * RISK_PAGE;
    const sample = records.slice(start, start + RISK_PAGE);
    const labels = {current: 'scores', crossings: 'crossings', coverage: 'older or unscored series'};
    $('risk-status').textContent = records.length
      ? formatCount(start + 1) + '–' + formatCount(start + sample.length) + ' of ' + formatCount(records.length) + ' ' + labels[mode]
      : 'No ' + labels[mode] + ' match these filters.';
    $('risk-pages').hidden = records.length <= RISK_PAGE;
    $('risk-previous').disabled = start === 0;
    $('risk-next').disabled = start + sample.length >= records.length;
    if (!sample.length) {
      $('risk-records').replaceChildren();
      return;
    }
    const body = element('tbody');
    body.setAttribute('role', 'rowgroup');
    body.append(...sample.map(recordRow));
    const headings = element('tr');
    for (const text of ['Indicator', 'Period', 'Measure', mode === 'coverage' ? 'Availability' : 'Distance',
      'Prior mean / SD']) {
      const heading = element('th', text);
      heading.scope = 'col';
      headings.append(heading);
    }
    const head = element('thead');
    head.append(headings);
    const table = element('table', undefined, 'risk-table');
    table.setAttribute('role', 'table');
    table.append(head, body);
    const wrapper = element('div', undefined, 'table-scroll');
    wrapper.tabIndex = 0;
    wrapper.setAttribute('role', 'region');
    wrapper.setAttribute('aria-label', 'Risk indicator observations');
    wrapper.append(table);
    $('risk-records').replaceChildren(wrapper);
  }

  function newFilter() {
    pageNumber = 0;
    render();
  }

  function move(amount) {
    pageNumber += amount;
    render();
    const table = $('risk-records').firstElementChild;
    table?.scrollIntoView({block: 'start'});
    table?.focus({preventScroll: true});
  }

  async function load(years = Number(filters.baseline.value)) {
    if (index?.years === years) return;
    filters.baseline.value = String(years);
    const request = ++token;
    $('risk-status').textContent = 'Loading risk signals…';
    $('risk-retry').hidden = true;
    $('risk-pages').hidden = true;
    $('risk-records').replaceChildren();
    $('risk-totals').replaceChildren();
    index = null;
    pageNumber = 0;
    try {
      const data = await getBundle('risk-' + years + '.json');
      if (request !== token) return;
      if (data.snapshot !== catalog.retrievedOn || data.years !== years) throw new Error('Risk index is out of date');
      index = data;
      render();
    } catch {
      if (request !== token) return;
      $('risk-status').textContent = 'The selected risk baseline could not be loaded.';
      $('risk-retry').hidden = false;
    }
  }

  $('risk-modes').addEventListener('click', event => {
    const button = event.target.closest('[data-mode]');
    if (!button) return;
    mode = button.dataset.mode;
    for (const candidate of $('risk-modes').querySelectorAll('button')) {
      candidate.setAttribute('aria-pressed', String(candidate === button));
    }
    $('threshold-field').hidden = mode === 'coverage';
    $('direction-field').hidden = mode === 'coverage';
    $('risk-threshold').querySelector('[value="0"]').hidden = mode === 'crossings';
    if (mode === 'crossings' && filters.threshold.value === '0') filters.threshold.value = '1';
    newFilter();
  });
  for (const control of [filters.topic, filters.frequency, filters.threshold, filters.direction]) {
    control.addEventListener('change', newFilter);
  }
  filters.search.addEventListener('input', newFilter);
  filters.baseline.addEventListener('change', () => load());
  $('risk-retry').addEventListener('click', () => load());
  $('risk-previous').addEventListener('click', () => move(-1));
  $('risk-next').addEventListener('click', () => move(1));
  return load;
}
