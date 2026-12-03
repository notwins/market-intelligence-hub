import {
  TOPICS, STATUS_LABELS, adjustmentLabel, formatCount, formatDate, formatPeriod,
  formatValue, isEstimate, observationCsv, observationsInRange, prepareSearch,
  rangeForPreset, readObservations, searchSeries, unitLabel, validRange,
} from './sg-data.mjs';
import {TimeSeriesChart} from './sg-chart.mjs';
import {BASELINES, DEFAULT_BASELINE, MEASURES, analyzeSeries, formatDeviation, formatScore, riskUnit} from './sg-risk-model.mjs';
import {$, addChoices, addTopicChoices, element, mountLibrary, mountRisk} from './sg-views.mjs';

const embeddedSnapshot = $('sg-stats-snapshot');
const DATA = embeddedSnapshot ? null : new URL('../data/sg-stats/', import.meta.url);
const ROUTE_KEY = embeddedSnapshot ? 'hash' : 'search';
const RESULT_SIZE = 8;
const TABLE_SIZE = 24;
const chart = new TimeSeriesChart($('history-chart'), $('chart-tooltip'), $('point-status'));
const page = {
  catalog: null,
  entries: [],
  byId: new Map(),
  bundles: new Map(),
  topic: '',
  resultPage: 0,
  tablePage: 0,
  token: 0,
  series: null,
  rows: [],
  visible: [],
  range: null,
  retry: null,
  view: 'charts',
  metric: 'source',
  years: DEFAULT_BASELINE,
  pointDate: null,
  analysis: null,
  renderLibrary: null,
  loadRisk: null,
};
let embeddedData;

function text(id, value) {
  $(id).textContent = value;
}

async function loadJson(file) {
  if (embeddedSnapshot) {
    embeddedData ??= JSON.parse(embeddedSnapshot.textContent);
    if (!Object.hasOwn(embeddedData, file)) throw new Error('Missing snapshot file');
    return embeddedData[file];
  }
  const response = await fetch(new URL(file, DATA), {cache: 'no-cache'});
  if (!response.ok) throw new Error('Data HTTP ' + response.status);
  return response.json();
}

async function getBundle(file) {
  if (!page.bundles.has(file)) {
    const request = loadJson(file).catch(error => {
      page.bundles.delete(file);
      throw error;
    });
    page.bundles.set(file, request);
  }
  return page.bundles.get(file);
}

function currentParams() {
  return new URLSearchParams(location[ROUTE_KEY].slice(1));
}

function readURL() {
  const params = currentParams();
  const id = params.get('series');
  const explicit = params.get('view');
  const view = ['charts', 'series', 'risk'].includes(explicit) ? explicit : id ? 'series' : 'charts';
  const start = params.get('from');
  const end = params.get('to');
  const range = validRange(start, end) ? {start, end} : null;
  const years = Number(params.get('baseline'));
  return {
    view, id, range, topic: params.get('topic') || '', hasBaseline: params.has('baseline'),
    years: BASELINES.includes(years) ? years : DEFAULT_BASELINE,
    metric: params.get('sd') === '1' ? 'sd' : 'source',
    pointDate: params.get('at'),
  };
}

function routeHref(params) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url[ROUTE_KEY] = params.toString();
  return url.href;
}

function sectionHref(view, topic = '') {
  const params = new URLSearchParams({view});
  if (topic) params.set('topic', topic);
  return routeHref(params);
}

function seriesHref(id, range = null, years = null, pointDate = null) {
  const params = new URLSearchParams({series: id});
  const series = page.byId.get(id);
  if (range && (range.start !== series.recordStart || range.end !== series.recordEnd)) {
    params.set('from', range.start);
    params.set('to', range.end);
  }
  if (years) {
    params.set('sd', '1');
    params.set('baseline', String(years));
  }
  if (pointDate) params.set('at', pointDate);
  return routeHref(params);
}

function updateURL(series, range) {
  const url = seriesHref(series.id, range, page.metric === 'sd' ? page.years : null,
    page.metric === 'sd' ? page.pointDate : null);
  if (url !== location.href) history.pushState(null, '', url);
}

function findMatches() {
  return searchSeries(page.entries, $('series-search').value, page.topic);
}

function highlightSelection() {
  for (const button of $('results').querySelectorAll('button[data-id]')) {
    button.setAttribute('aria-pressed', String(button.dataset.id === page.series?.id));
  }
}

function renderResults() {
  const matches = findMatches();
  const start = page.resultPage * RESULT_SIZE;
  const shown = matches.slice(start, start + RESULT_SIZE);
  const topic = TOPICS[page.topic];
  if (matches.length) {
    const interval = formatCount(start + 1) + '–' + formatCount(start + shown.length);
    text('search-status', interval + ' of ' + formatCount(matches.length) + ' series');
  } else {
    text('search-status', 'No matching series' + (topic ? ' in ' + topic : ''));
  }
  const items = shown.map(series => {
    const dataset = page.catalog.datasets[series.dataset];
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.id = series.id;
    button.append(
      element('span', series.name, 'result-title'),
      element('span', [series.frequency, dataset.measure || unitLabel(series.unit)].join(' · '), 'result-meta'),
    );
    item.append(button);
    return item;
  });
  if (!items.length) items.push(element('li', 'Try another search or choose All series.', 'empty-result'));
  $('results').replaceChildren(...items);
  $('results').scrollTop = 0;
  $('result-pages').hidden = matches.length <= RESULT_SIZE;
  $('results-previous').disabled = start === 0;
  $('results-next').disabled = start + shown.length >= matches.length;
  highlightSelection();
}

function changeTopic(topic) {
  page.topic = topic;
  page.resultPage = 0;
  renderResults();
  const match = findMatches()[0];
  if (topic && match && page.series?.topic !== topic) selectSeries(match, {updateHistory: true});
}

function showNotice(message, retry = null) {
  page.retry = retry;
  $('chart-notice').hidden = !message;
  $('retry').hidden = !retry;
  text('chart-message', message);
}

function attribution(dataset) {
  const external = (label, href) => {
    const link = element('a', label);
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  };
  return [
    'Contains information from ', external(dataset.title, dataset.sourceUrl),
    ', accessed ' + formatDate(dataset.accessedOn) + ' from ' + dataset.publisher + ', under the ',
    external(dataset.licenseUrl.includes('mas.gov.sg') ? 'MAS Terms of Use of Datasets' : 'Singapore Open Data Licence', dataset.licenseUrl), '.',
  ];
}

function renderSource(series) {
  const dataset = page.catalog.datasets[series.dataset];
  const adjustment = adjustmentLabel(series.adjustment);
  const fields = [
    ['Publisher', dataset.publisher],
    ['Publication', dataset.title],
    ['Coverage', [series.firstPeriod, series.lastPeriod].map(period => formatPeriod(period, series.frequency)).join(' – ')],
    ['Series ID', series.id],
    ['Frequency', series.frequency],
    ['Units', unitLabel(series.unit)],
    ['Observations', formatCount(series.observations) + (series.gaps ? ' · ' + formatCount(series.gaps) + ' gaps' : '')],
  ];
  if (adjustment) fields.push(['Adjustment', adjustment]);
  if (dataset.updatedOn) fields.push(['Source updated', formatDate(dataset.updatedOn)]);
  const items = fields.map(([label, value]) => {
    const pair = document.createElement('div');
    pair.append(element('dt', label), element('dd', value));
    return pair;
  });
  $('source-metadata').replaceChildren(...items);
  text('dataset-note', dataset.notes);
  text('series-note', [
    series.notes === dataset.notes ? '' : series.notes,
    series.riskStart ? 'The SD baseline uses data from ' + formatDate(series.riskStart) + ' onward.' : '',
    series.riskExclusion ? 'Risk dashboard coverage note. ' + series.riskExclusion : '',
  ].filter(Boolean).join(' '));
  const when = series.frequency === 'Fiscal year' ? 'Fiscal years are dated 1 April. ' : '';
  const unitNote = series.unit === 'Share of GDP (decimal)' ? ' The chart displays percentages. The CSV preserves the source’s decimal shares.' : '';
  text('period-note', when + 'The CSV includes observations within the selected dates. Blank values and source flags are preserved.' + unitNote);
  $('source-link').href = dataset.documentUrl || dataset.sourceUrl;
  text('source-link', dataset.documentUrl ? 'Open audited statement' : 'Open official source');
  const credit = $('source-attribution');
  credit.hidden = !dataset.licenseUrl;
  if (dataset.licenseUrl) credit.replaceChildren(...attribution(dataset));
  $('source-details').hidden = false;
}

function renderTable() {
  const {series, visible, tablePage} = page;
  const offset = tablePage * TABLE_SIZE;
  const end = visible.length - offset;
  const items = visible.slice(Math.max(0, end - TABLE_SIZE), end).reverse();
  const rows = items.map(point => {
    const row = document.createElement('tr');
    row.append(
      element('th', formatPeriod(point.period, series.frequency)),
      element('td', formatValue(point.value, series.unit, 'table'), 'numeric'),
      element('td', STATUS_LABELS[point.status]),
      element('td', point.flag || '—'),
    );
    row.firstChild.scope = 'row';
    return row;
  });
  $('observation-rows').replaceChildren(...rows);
  $('table-pages').hidden = visible.length <= TABLE_SIZE;
  $('table-previous').disabled = offset === 0;
  $('table-next').disabled = offset + items.length >= visible.length;
  text('table-page-status', (offset + 1) + '–' + (offset + items.length) + ' of ' + formatCount(visible.length));
}

function setRange(range, updateHistory) {
  const {series, rows} = page;
  page.range = range;
  page.visible = observationsInRange(rows, range);
  if (page.pointDate && (page.pointDate < range.start || page.pointDate > range.end)) page.pointDate = null;
  page.tablePage = 0;
  $('range-start').value = range.start;
  $('range-end').value = range.end;
  $('range-error').hidden = true;
  $('range-form').hidden = false;
  const presets = Array.from($('presets').querySelectorAll('[data-range]'));
  const sameRange = button => {
    const candidate = rangeForPreset(series, button.dataset.range);
    return candidate.start === range.start && candidate.end === range.end;
  };
  const active = presets.slice().reverse().find(sameRange);
  for (const button of presets) button.setAttribute('aria-pressed', String(button === active));

  const readings = page.visible.filter(row => row.value !== null);
  const latest = readings.at(-1);
  const hasEstimates = readings.some(point => isEstimate(point.status));
  $('latest').hidden = !latest;
  if (latest) {
    text('latest-value', formatValue(latest.value, series.unit));
    text('latest-period', formatPeriod(latest.period, series.frequency));
    $('latest-status').hidden = latest.status === 'published';
    $('latest-status').classList.toggle('estimate-label', isEstimate(latest.status));
    text('latest-status', STATUS_LABELS[latest.status]);
  }
  text('latest-label', page.metric === 'sd' ? 'Latest source value · ' + unitLabel(series.unit) : 'Latest in range');
  $('chart-legend').hidden = page.metric === 'sd' || !hasEstimates;
  $('chart-legend').firstElementChild.hidden = hasEstimates && readings.every(point => isEstimate(point.status));
  renderChart(series, range, Boolean(latest));

  const missing = page.visible.length - readings.length;
  const observations = formatCount(readings.length) + (readings.length === 1 ? ' observation' : ' observations');
  text('view-status', observations + ' in range' + (missing ? ' · ' + formatCount(missing) + ' blank' : '') +
    (page.metric === 'sd' ? ' · CSV and table show source values' : ''));
  $('download').disabled = !page.visible.length;
  $('observations').hidden = !page.visible.length;
  text('table-count', formatCount(page.visible.length) + (page.visible.length === 1 ? ' record' : ' records'));
  if ($('observations').open && page.visible.length) renderTable();
  if (updateHistory) updateURL(series, range);
  if (page.pointDate) {
    const token = page.token, pointDate = page.pointDate;
    requestAnimationFrame(() => {
      if (token === page.token && page.view === 'series' && page.pointDate === pointDate) chart.inspectDate(pointDate);
    });
  }
}

function renderChart(series, range, hasSource) {
  const analytical = page.metric === 'sd';
  $('analysis-controls').hidden = false;
  $('chart-baseline-field').hidden = !analytical;
  $('chart-baseline').value = String(page.years);
  $('sd-summary').hidden = !analytical;
  $('sd-legend').hidden = !analytical;
  for (const button of $('metric-picker').querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.metric === page.metric));
  }
  if (!analytical) {
    text('chart-unit', unitLabel(series.unit));
    $('history-chart').hidden = !hasSource;
    chart.render(series, page.visible, range);
    showNotice(hasSource ? '' : page.visible.length ? 'The selected dates contain missing values.' :
      'No observations fall within the selected dates.');
    return;
  }
  if (page.analysis?.years !== page.years) {
    page.analysis = {years: page.years, rows: analyzeSeries(series, page.rows, page.years)};
  }
  const rows = observationsInRange(page.analysis.rows, range);
  const unit = riskUnit(series);
  const last = rows.findLast(row => row.value !== null);
  const focal = rows.find(row => row.date === page.pointDate) || last || rows.findLast(row => row.raw !== null);
  const score = focal?.z ?? null;
  text('sd-score', score === null ? 'SD unavailable' : formatScore(score));
  text('sd-period', focal ? formatPeriod(focal.period, series.frequency) : '');
  text('sd-baseline-summary', score === null ? focal?.reason || 'No eligible observations in this date range.' :
    'Prior mean ' + formatValue(focal.mean, unit) + ' · sample SD ' + formatDeviation(focal.sd, unit) +
    ' · ' + formatCount(focal.n) + ' prior readings');
  $('sd-legend').hidden = !rows.some(row => row.z !== null);
  text('chart-unit', MEASURES[series.riskMode] + ' · ' + unitLabel(unit));
  $('history-chart').hidden = !last;
  chart.render({...series, unit}, rows, range, true);
  showNotice(last ? '' : 'No comparable values for this measure in the selected date range.');
}

async function selectSeries(series, {range = null, updateHistory = false, focus = false, pointDate = null} = {}) {
  const token = ++page.token;
  const nextRange = range || rangeForPreset(series, 'all');
  page.series = series;
  page.pointDate = validRange(pointDate, pointDate) ? pointDate : null;
  page.analysis = null;
  page.rows = [];
  page.visible = [];
  highlightSelection();

  const dataset = page.catalog.datasets[series.dataset];
  text('series-title', series.name);
  text('series-topic', TOPICS[series.topic]);
  text('series-subtitle', [dataset.measure || dataset.title, series.frequency, adjustmentLabel(series.adjustment)]
    .filter(Boolean).join(' · '));
  $('latest').hidden = true;
  $('history-chart').hidden = true;
  $('chart-legend').hidden = true;
  $('analysis-controls').hidden = true;
  $('sd-legend').hidden = true;
  $('sd-summary').hidden = true;
  $('range-form').hidden = true;
  $('range-error').hidden = true;
  $('observations').hidden = true;
  $('download').disabled = true;
  text('view-status', '');
  text('chart-unit', '');
  showNotice('Loading observations…');
  chart.clear();
  renderSource(series);
  if (updateHistory) updateURL(series, nextRange);
  if (focus) {
    $('series-panel').scrollIntoView({block: 'start'});
    $('series-title').focus({preventScroll: true});
  }

  try {
    const bundle = await getBundle(series.file);
    if (token !== page.token) return;
    if (!Array.isArray(bundle[series.id])) throw new Error('Series is absent from observation file');
    page.rows = readObservations(bundle[series.id]);
    setRange(nextRange, false);
  } catch {
    if (token !== page.token) return;
    page.bundles.delete(series.file);
    showNotice('The observations could not be loaded.', () => selectSeries(series, {range: nextRange, pointDate}));
  }
}

function chooseFromURL(focus = false) {
  if (!page.catalog) return;
  const {id, range, view, years, metric, topic, pointDate, hasBaseline} = readURL();
  page.view = view;
  for (const name of ['charts', 'series', 'risk']) $(name + '-view').hidden = view !== name;
  for (const link of $('section-nav').querySelectorAll('a')) {
    link.href = sectionHref(link.dataset.view);
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (view === 'charts') page.renderLibrary(topic);
  if (view === 'risk') page.loadRisk(hasBaseline ? years : undefined);
  if (view !== 'series') {
    if (focus) {
      const heading = $(view + '-title');
      heading.scrollIntoView({block: 'start'});
      heading.focus({preventScroll: true});
    }
    return;
  }
  page.metric = metric;
  page.years = years;
  const match = page.byId.get(id);
  const series = match || page.byId.get(page.catalog.featured[0]);
  selectSeries(series, {range: match ? range : null, focus, pointDate});
}

function downloadRange() {
  if (!page.visible.length) return;
  const {start, end} = page.range;
  const csv = observationCsv(page.series.id, page.visible);
  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'SG-STATS_' + page.series.id + '_' + start + '_' + end + '.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function moveResults(amount) {
  page.resultPage += amount;
  renderResults();
  const wasDisabled = document.activeElement?.disabled;
  if (wasDisabled) $('results').querySelector('button')?.focus();
}

$('series-topic-filter').addEventListener('change', event => changeTopic(event.target.value));
$('series-search').addEventListener('input', () => {
  page.resultPage = 0;
  renderResults();
});
$('search-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!page.catalog) return;
  const series = findMatches()[page.resultPage * RESULT_SIZE];
  if (series) selectSeries(series, {updateHistory: true, focus: true});
});
$('results').addEventListener('click', event => {
  const button = event.target.closest('button[data-id]');
  if (!button) return;
  selectSeries(page.byId.get(button.dataset.id), {
    updateHistory: true,
    focus: matchMedia('(max-width: 47rem)').matches,
  });
});
$('results-previous').addEventListener('click', () => moveResults(-1));
$('results-next').addEventListener('click', () => moveResults(1));

$('presets').addEventListener('click', event => {
  const button = event.target.closest('button[data-range]');
  if (button) setRange(rangeForPreset(page.series, button.dataset.range), true);
});
$('metric-picker').addEventListener('click', event => {
  const button = event.target.closest('[data-metric]');
  if (!page.range || !button || button.dataset.metric === page.metric) return;
  page.metric = button.dataset.metric;
  setRange(page.range, true);
});
$('chart-baseline').addEventListener('change', event => {
  page.years = Number(event.target.value);
  if (page.range) setRange(page.range, true);
});
$('range-form').addEventListener('input', () => {
  $('range-error').hidden = true;
});
$('range-form').addEventListener('submit', event => {
  event.preventDefault();
  const start = $('range-start').value;
  const end = $('range-end').value;
  if (!validRange(start, end)) {
    text('range-error', 'Use a valid start date on or before the end date.');
    $('range-error').hidden = false;
    return;
  }
  setRange({start, end}, true);
});

$('observations').addEventListener('toggle', () => {
  if ($('observations').open && page.visible.length) renderTable();
});
$('table-previous').addEventListener('click', () => {
  page.tablePage--;
  renderTable();
});
$('table-next').addEventListener('click', () => {
  page.tablePage++;
  renderTable();
});
$('retry').addEventListener('click', () => page.retry?.());
$('download').addEventListener('click', downloadRange);
$('catalog-retry').addEventListener('click', start);
document.addEventListener('click', event => {
  const link = event.target.closest('#section-nav a, a[data-sg-route]');
  if (!link || !page.catalog || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.altKey || event.shiftKey) return;
  event.preventDefault();
  if (link.href !== location.href) history.pushState(null, '', link.href);
  chooseFromURL(true);
});
window.addEventListener('popstate', () => {
  if (page.view === 'charts' && location.hash.startsWith('#chart-group-')) return;
  chooseFromURL();
});

async function start() {
  showNotice('Loading Singapore economic data…');
  $('catalog-retry').hidden = true;
  text('library-status', 'Loading the series catalog…');
  try {
    const catalog = await loadJson('catalog.json');
    if (catalog.schemaVersion !== 1 || !catalog.series.length) throw new Error('Unknown catalog');
    page.catalog = catalog;
    $('licence-sources').replaceChildren(...Object.values(catalog.datasets)
      .filter(dataset => dataset.licenseUrl).map(dataset => {
        const row = element('li');
        row.append(...attribution(dataset));
        return row;
      }));

    page.entries = prepareSearch(catalog);
    page.byId = new Map(catalog.series.map(series => [series.id, series]));
    $('snapshot-date').dateTime = catalog.retrievedOn;
    text('snapshot-date', formatDate(catalog.retrievedOn));
    $('snapshot').hidden = false;
    $('series-search').disabled = false;
    $('series-topic-filter').disabled = false;
    addTopicChoices('series-topic-filter');
    for (const id of ['chart-baseline', 'risk-baseline']) {
      addChoices($(id), BASELINES.map(years => [years, years + ' years']));
      $(id).value = String(DEFAULT_BASELINE);
    }
    const services = {catalog, entries: page.entries, byId: page.byId, getBundle, seriesHref, sectionHref};
    page.renderLibrary = mountLibrary(services);
    page.loadRisk = mountRisk(services);
    renderResults();
    chooseFromURL();
  } catch {
    text('search-status', 'The series catalog could not be loaded.');
    text('library-status', 'The series catalog could not be loaded.');
    $('catalog-retry').hidden = false;
    showNotice('The series catalog could not be loaded.');
  }
}

start();
