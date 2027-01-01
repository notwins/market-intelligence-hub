(function (root) {
  'use strict';

  const day = 86400000;
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const iso = date => new Date(date).toISOString().slice(0, 10);
  const monthEnd = ([date, value]) => [
    iso(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)), value
  ];
  const fy = year => ({start: (year - 1) + '-03-31', end: year + '-03-31'});
  const tenorLabels = ['6M', '1Y', '2Y', '5Y', '10Y', '15Y', '20Y', '30Y', '50Y'];
  const usTenors = ['1M', '3M', '6M', '1Y', '2Y', '3Y', '5Y', '7Y', '10Y', '20Y', '30Y'];

  function points(raw = []) {
    return [...new Map(raw.filter(([date, value]) =>
      typeof date === 'string' && datePattern.test(date) && Number.isFinite(value)
    ))].sort(([a], [b]) => a.localeCompare(b));
  }

  function latest(series, date, minimum = '') {
    let lo = 0;
    let hi = series.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (series[mid][0] <= date) lo = mid + 1;
      else hi = mid;
    }
    const found = series[lo - 1];
    return found?.[0] >= minimum ? found : null;
  }

  function change(series, {start, end}) {
    const near = date => latest(series, date, iso(Date.parse(date) - 7 * day));
    const first = near(start);
    const last = near(end);
    return first?.[1] > 0 && last?.[0] > first[0]
      ? {first, last, percent: (last[1] / first[1] - 1) * 100}
      : null;
  }

  function yoy(raw) {
    const valid = points(raw);
    const months = new Map(valid.map(([date, value]) => [date.slice(0, 7), value]));
    return valid.flatMap(([date, value]) => {
      const previous = months.get((Number(date.slice(0, 4)) - 1) + date.slice(4, 7));
      return previous > 0 ? [monthEnd([date, (value / previous - 1) * 100])] : [];
    });
  }

  const cache = new Map();

  async function read(path, format = 'json') {
    try {
      const response = await (globalThis.MarketData?.request||root.fetch)(path, {cache: 'no-cache'});
      if (!response.ok) throw new Error(response.status);
      const data = await response[format]();
      cache.set(path, data);
      return data;
    } catch {
      return cache.get(path) ?? null;
    }
  }

  async function loadSingapore() {
    const directory = 'data/sg-stats/';
    const catalog = await read(directory + 'catalog.json');
    const definitions = [
      ['MOM-EMP-CHG-Q-TOTAL', 'Employment change · quarterly', 'k people', 'Quarterly'],
      ['MOM-UNEMP-M-OVERALL-UNEMPLOYMENT-RATE', 'Unemployment · seasonally adjusted', '%', 'Monthly'],
      ['M213781-1', 'Headline inflation', '% YoY', 'Monthly']
    ];
    const entries = catalog?.schemaVersion === 1 && Array.isArray(catalog.series) ? catalog.series : [];
    return Promise.all(definitions.map(async ([id, label, suffix, frequency]) => {
      const entry = entries.find(series => series.id === id && series.frequency === frequency);
      const bundle = entry && /^[\w.-]+\.json$/.test(entry.file) ? await read(directory + entry.file) : null;
      const rows = bundle?.[id];
      const observations = Array.isArray(rows) ? rows.filter(([, , raw, status]) =>
        status === 'published' && typeof raw === 'string' && raw.trim() !== ''
      ).map(([date, , raw]) => [date, Number(raw)]) : [];
      const series = points(observations).map(point => {
        if (frequency === 'Monthly') return monthEnd(point);
        const [date, value] = point;
        // SG-STATS dates these periods at their start. Fiscal-year cutoffs use period ends.
        return [iso(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) + 2, 0)), value];
      });
      return {id, label, suffix, series};
    }));
  }

  async function load() {
    const catalogue = read('data/fred/catalog.json').then(catalog =>
      catalog?.monitor_url ? read('data/fred/' + catalog.monitor_url) : null);
    const [daily, spx, sgsDaily, sgsMonthly, monitor, reportData, marketEvents, singapore] = await Promise.all([
      read('data/fred-daily.json'),

      read('data/spx/history.json'),
      read('data/sgs-daily-snapshot.json'),
      read('data/cross-market-sgs-month-end.json'),
      catalogue,
      read('data/singapore-reserves-annual.json'),
      read('data/historical-fred-events.json'),
      loadSingapore()
    ]);
    const dailySeries = new Map((daily?.series || []).map(series => [series.id, series.points]));
    const fxCsv = dailySeries.get('USD/SGD')?.length ? '' : await read('data/metals/dexsius.csv', 'text');
    const csv = (fxCsv || '').trim().split(/\r?\n/).slice(1).flatMap(line => {
      const [date, value] = line.split(',');
      const price = Number(value);
      return price > 0 ? [[date, price]] : [];
    });
    // The older metals CSV is an offline fallback only. Do not mix vintages.
    const fx = points(dailySeries.get('USD/SGD')?.length ? dailySeries.get('USD/SGD') : csv).filter(([, rate]) => rate > 0);
    const sgs = tenorLabels.map(tenor => {
      const index = sgsDaily?.tenors?.findIndex(row => row.label === tenor) ?? -1;
      return {
        label: tenor,
        daily: index < 0 ? [] : points(sgsDaily.observations?.map(row => [row.date, row.values?.[index]])),
        monthly: points(sgsMonthly?.series?.[tenor]).map(monthEnd)
      };
    });
    const fred = monitor?.series || {};
    const macro = [
      {label: 'Unemployment', series: points(fred.UNRATE?.points).map(monthEnd)},
      {label: 'Nonfarm payrolls', series: yoy(fred.PAYEMS?.points), suffix: '% YoY'},
      {label: 'Headline CPI', series: yoy(fred.CPIAUCSL?.points), suffix: '% YoY'},
      {label: 'Effective fed funds', series: points(fred.EFFR?.points)},
      {label: 'SOFR', series: points(fred.SOFR?.points)}
    ];
    return {
      fx, macro, singapore, sgs,
      spx: points(spx?.points).filter(([, close]) => close > 0),
      treasury: usTenors.map(label => ({label, series: points(dailySeries.get('UST ' + label))})),
      reports: reportData?.schema_version === 1 ? [...reportData.reports].sort((a, b) => b.year - a.year) : [],
      events: marketEvents?.events || []
    };
  }

  root.UsdSgdHistoryData = {load, latest, change, fy, iso, day};
})(typeof window === 'undefined' ? globalThis : window);
