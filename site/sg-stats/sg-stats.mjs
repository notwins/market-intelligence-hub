import {
  TOPICS, STATUS_LABELS, adjustmentLabel, formatCount, formatDate, formatPeriod,
  formatValue, isEstimate, observationCsv, observationsInRange, prepareSearch,
  rangeForPreset, readObservations, searchSeries, unitLabel, validRange,
} from './sg-data.mjs';
import {TimeSeriesChart} from './sg-chart.mjs';

const DATA = new URL('../data/sg-stats/', import.meta.url);
const RESULT_SIZE = 8;
const TABLE_SIZE = 24;
const $ = id => document.getElementById(id);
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
};

function text(id, value) {
  $(id).textContent = value;
}

function element(tag, value, className) {
  const child = document.createElement(tag);
  child.textContent = value;
  if (className) child.className = className;
  return child;
}

async function loadJson(file) {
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

function readURL() {
  const params = new URLSearchParams(location.search);
  const id = params.get('series');
  const start = params.get('from');
  const end = params.get('to');
  const range = validRange(start, end) ? {start, end} : null;
  return {id, range};
}

function updateURL(series, range) {
  const url = new URL(location.href);
  url.searchParams.set('series', series.id);
  if (range.start === series.recordStart && range.end === series.recordEnd) {
    url.searchParams.delete('from');
    url.searchParams.delete('to');
  } else {
    url.searchParams.set('from', range.start);
    url.searchParams.set('to', range.end);
  }
  if (url.href !== location.href) history.pushState(null, '', url);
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
  for (const button of $('topic-picker').querySelectorAll('[data-topic]')) {
    button.setAttribute('aria-pressed', String(button.dataset.topic === topic));
  }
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
  text('series-note', series.notes === dataset.notes ? '' : series.notes);
  const when = series.frequency === 'Fiscal year' ? 'Fiscal years are dated 1 April. ' : '';
  const unitNote = series.unit === 'Share of GDP (decimal)' ? ' The chart displays percentages. The CSV preserves the source’s decimal shares.' : '';
  text('period-note', when + 'The CSV includes observations within the selected dates. Blank values and source flags are preserved.' + unitNote);
  $('source-link').href = dataset.documentUrl || dataset.sourceUrl;
  text('source-link', dataset.documentUrl ? 'Open audited statement' : 'Open official source');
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
  $('chart-legend').hidden = !hasEstimates;
  $('chart-legend').firstElementChild.hidden = hasEstimates && readings.every(point => isEstimate(point.status));
  text('chart-unit', unitLabel(series.unit));
  $('history-chart').hidden = !latest;
  chart.render(series, page.visible, range);
  if (latest) showNotice('');
  else showNotice(page.visible.length ? 'The selected dates contain missing values.' : 'No observations fall within the selected dates.');

  const missing = page.visible.length - readings.length;
  const observations = formatCount(readings.length) + (readings.length === 1 ? ' observation' : ' observations');
  text('view-status', observations + ' in range' + (missing ? ' · ' + formatCount(missing) + ' blank' : ''));
  $('download').disabled = !page.visible.length;
  $('observations').hidden = !page.visible.length;
  text('table-count', formatCount(page.visible.length) + (page.visible.length === 1 ? ' record' : ' records'));
  if ($('observations').open && page.visible.length) renderTable();
  if (updateHistory) updateURL(series, range);
}

async function selectSeries(series, {range = null, updateHistory = false, focus = false} = {}) {
  const token = ++page.token;
  const nextRange = range || rangeForPreset(series, 'all');
  page.series = series;
  page.rows = [];
  page.visible = [];
  highlightSelection();

  const dataset = page.catalog.datasets[series.dataset];
  text('series-title', series.name);
  text('series-topic', TOPICS[series.topic]);
  text('series-subtitle', [dataset.measure, series.frequency, adjustmentLabel(series.adjustment)].filter(Boolean).join(' · '));
  $('latest').hidden = true;
  $('history-chart').hidden = true;
  $('chart-legend').hidden = true;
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
    showNotice('The observations could not be loaded.', () => selectSeries(series, {range: nextRange}));
  }
}

function chooseFromURL() {
  if (!page.catalog) return;
  const {id, range} = readURL();
  const match = page.byId.get(id);
  const series = match || page.byId.get(page.catalog.featured[0]);
  selectSeries(series, {range: match ? range : null});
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

$('topic-picker').addEventListener('click', event => {
  const button = event.target.closest('button[data-topic]');
  if (button) changeTopic(button.dataset.topic);
});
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
window.addEventListener('popstate', chooseFromURL);

async function start() {
  showNotice('Loading Singapore economic data…');
  try {
    const catalog = await loadJson('catalog.json');
    if (catalog.schemaVersion !== 1 || !catalog.series.length) throw new Error('Unknown catalog');
    page.catalog = catalog;
    page.entries = prepareSearch(catalog);
    page.byId = new Map(catalog.series.map(series => [series.id, series]));
    $('snapshot-date').dateTime = catalog.retrievedOn;
    text('snapshot-date', formatDate(catalog.retrievedOn));
    $('snapshot').hidden = false;
    $('series-search').disabled = false;
    for (const control of $('topic-picker').querySelectorAll('button')) control.disabled = false;
    renderResults();
    chooseFromURL();
  } catch {
    text('search-status', 'The series catalog could not be loaded.');
    showNotice('The series catalog could not be loaded.', start);
  }
}

start();
