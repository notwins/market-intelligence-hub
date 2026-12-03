export const TOPICS = {
  inflation: 'Inflation',
  employment: 'Employment',
  unemployment: 'Unemployment',
  labour: 'Vacancies & retrenchment',
  revenue: 'Government revenue',
  budget: 'Budget',
  gdp: 'GDP & growth',
  activity: 'Retail & industry',
  trade: 'Trade',
  banking: 'Money & banking',
  rates: 'Interest rates & yields',
  fx: 'Exchange rates',
  reserves: 'Foreign reserves',
  institutions: 'Institutional returns',
};

export const STATUS_LABELS = {
  published: 'Published',
  actual: 'Actual',
  revised_estimate: 'Revised estimate',
  budget_estimate: 'Budget estimate',
  original_budget: 'Original Budget estimate',
  derived: 'Derived from published data',
};

const UNIT_LABELS = {
  'Per Cent': 'Percent',
  'Million Dollars': 'SGD millions',
  'Thousand': 'Thousands of persons',
  'Thousand Dollars': 'SGD thousands',
  'Million US Dollars': 'USD millions',
  'Share of GDP (decimal)': 'Share of GDP (%)',
};

const MONTH = new Intl.DateTimeFormat('en-SG', {month: 'short', year: 'numeric', timeZone: 'UTC'});
const DAY = new Intl.DateTimeFormat('en-SG', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});
const COUNT = new Intl.NumberFormat('en-SG');
const SEARCH_ALIASES = {
  'goods and services tax': 'gst',
  'migrant domestic workers': 'mdw',
  'net investment': 'nirc',
  'year over year': 'yoy',
  'corporate income tax': 'cit',
};

export const unitLabel = unit => UNIT_LABELS[unit] || unit;
export const formatCount = value => COUNT.format(value);
export const formatDate = iso => DAY.format(Date.parse(iso));
export const isEstimate = status => /estimate$/.test(status) || status === 'original_budget';

export function adjustmentLabel(adjustment) {
  return {SA: 'Seasonally adjusted', NSA: 'Not seasonally adjusted'}[adjustment] || '';
}

export function formatPeriod(period, frequency) {
  if (frequency === 'Daily') return formatDate(period);
  if (frequency === 'Monthly') return MONTH.format(Date.parse(period + '-01'));
  if (frequency === 'Quarterly') return period.replace(/^(\d{4})-(Q[1-4])$/, '$2 $1');
  return period;
}

export function formatValue(value, unit, style = 'reading') {
  if (value === null) return '—';
  const gdpShare = unit === 'Share of GDP (decimal)';
  const percentage = gdpShare || ['Percent', 'Percent per annum'].includes(unitLabel(unit));
  const number = gdpShare ? value * 100 : value;
  const compact = style === 'axis' ? Math.abs(number) >= 100000 : style !== 'table' && Math.abs(number) >= 1000000;
  const formatted = new Intl.NumberFormat('en-SG', {
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: style === 'table' ? 10 : style === 'axis' ? 2 : 3,
    minimumFractionDigits: percentage && style !== 'axis' ? 1 : 0,
  }).format(number);
  return percentage ? formatted + '%' : formatted;
}

function normalize(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function prepareSearch(catalog) {
  const featureOrder = new Map(catalog.featured.map((id, rank) => [id, rank]));
  const entries = catalog.series.map(series => {
    const dataset = catalog.datasets[series.dataset];
    const label = normalize(series.name + ' ' + series.aliases);
    const topic = TOPICS[series.topic];
    const tags = [
      series.id, dataset.title, dataset.publisher, dataset.measure, topic,
      series.frequency, series.unit, series.adjustment, adjustmentLabel(series.adjustment),
    ];
    const searchable = normalize(label + ' ' + tags.join(' '));
    const extra = Object.entries(SEARCH_ALIASES)
      .filter(([term]) => searchable.includes(term)).map(([, alias]) => alias);
    return {series, label, tokens: (searchable + ' ' + extra.join(' ')).split(/\s+/)};
  });
  return entries.sort((a, b) =>
    (featureOrder.get(a.series.id) ?? Infinity) - (featureOrder.get(b.series.id) ?? Infinity) ||
    a.series.name.localeCompare(b.series.name, 'en-SG') ||
    a.series.id.localeCompare(b.series.id, 'en-SG')
  );
}

export function searchSeries(entries, query, topic, frequency = '') {
  const id = query.trim().toUpperCase();
  const exact = entries.find(({series}) => series.id === id)?.series;
  const inScope = series => (!topic || series.topic === topic) && (!frequency || series.frequency === frequency);
  if (exact) return inScope(exact) ? [exact] : [];
  const needle = normalize(query);
  const words = needle ? needle.split(' ') : [];
  const matches = entries.filter(({series, tokens}) =>
    inScope(series) && words.every(word => tokens.some(token => token.startsWith(word)))
  );
  if (needle) {
    const rank = entry => entry.label.includes(needle) ? 0 : 1;
    matches.sort((a, b) => rank(a) - rank(b));
  }
  return matches.map(({series}) => series);
}

export function readObservations(records) {
  return records.map(([date, period, raw, status, flag]) => ({
    date, period, raw, status, flag, value: raw === '' ? null : Number(raw), timestamp: Date.parse(date),
  }));
}

function validDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso ?? '')) return false;
  const timestamp = Date.parse(iso);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === iso;
}

export function validRange(start, end) {
  return validDate(start) && validDate(end) && start <= end;
}

export function rangeForPreset(series, preset) {
  const end = series.recordEnd;
  if (preset === 'all') return {start: series.recordStart, end};
  const [year, month, day] = end.split('-').map(Number);
  const previousYear = year - Number(preset);
  const lastDay = new Date(Date.UTC(previousYear, month, 0)).getUTCDate();
  const start = new Date(Date.UTC(previousYear, month - 1, Math.min(day, lastDay))).toISOString().slice(0, 10);
  return {start: start < series.recordStart ? series.recordStart : start, end};
}

export function observationsInRange(rows, {start, end}) {
  return rows.filter(row => row.date >= start && row.date <= end);
}

export function monthIndex(iso) {
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
}

export function consecutive(previous, current, frequency) {
  if (frequency === 'Daily') {
    const days = (current.timestamp - previous.timestamp) / 86_400_000;
    return days >= 1 && days <= 4;
  }
  const expected = {'Monthly': 1, 'Quarterly': 3, 'Annual': 12, 'Fiscal year': 12}[frequency];
  return monthIndex(current.date) - monthIndex(previous.date) === expected;
}

function csvCell(value) {
  return /[",\r\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
}

export function observationCsv(seriesId, rows) {
  const headers = 'series_id,date,period,value,status,source_flag';
  const lines = rows.map(({date, period, raw, status, flag}) =>
    [seriesId, date, period, raw, status, flag].map(csvCell).join(',')
  );
  return [headers, ...lines].join('\r\n') + '\r\n';
}
