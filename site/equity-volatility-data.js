/* Historical options observations and price-based volatility share dates, not provenance. */
(function (root) {
  'use strict';

  const horizons = [
    {days: 30, sessions: 21},
    {days: 90, sessions: 63},
    {days: 180, sessions: 126}
  ];
  const annualize = 100 * Math.sqrt(252);
  const key = (ticker, currency) => ticker + '|' + currency;
  const validDate = value => typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  const validNumber = value => Number.isFinite(value) && value > 0;

  function safeSource(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
    } catch {
      return '';
    }
  }

  function optionsIndex(payload, listings) {
    if (payload?.schema_version !== 1 || !Array.isArray(payload.series)) {
      throw new Error('Unsupported options IV file.');
    }
    const history = new Map();
    const today = new Date().toISOString().slice(0, 10);
    for (const entry of payload.series) {
      if (!entry || typeof entry !== 'object') throw new Error('Invalid options IV series.');
      const {ticker, currency, source, source_url: href, rows} = entry;
      const url = safeSource(href);
      if (!listings.has(ticker) || listings.get(ticker) !== currency || !url ||
          typeof source !== 'string' || !source.trim() || !Array.isArray(rows) || !rows.length) {
        throw new Error('Options IV needs an exact Top 30 ticker, currency and source.');
      }
      const identity = key(ticker, currency);
      if (!history.has(identity)) history.set(identity, new Map());
      const matched = history.get(identity);
      const dates = new Set();
      for (const row of rows) {
        if (!Array.isArray(row) || row.length !== 4 || !validDate(row[0]) ||
            row[0] > today || dates.has(row[0]) ||
            row.slice(1).every(value => value === null) ||
            row.slice(1).some(value => value !== null && !validNumber(value))) {
          throw new Error('Invalid options IV observation for ' + ticker + '.');
        }
        const [date, ...values] = row;
        dates.add(date);
        const day = matched.get(date) || [null, null, null];
        for (const [index, value] of values.entries()) {
          if (value === null) continue;
          if (day[index]) throw new Error('Multiple IV sources for ' + ticker + ' on ' + date + '.');
          day[index] = {value, source, url};
        }
        matched.set(date, day);
      }
    }
    return history;
  }

  function realized(returns, end, sessions) {
    if (end < sessions) return null;
    const window = returns.slice(end - sessions, end);
    const mean = window.reduce((sum, value) => sum + value, 0) / sessions;
    const squared = window.reduce((sum, value) => sum + (value - mean) ** 2, 0);
    return annualize * Math.sqrt(squared / (sessions - 1));
  }

  function history(points, ...options) {
    const rows = new Map();
    const returns = [];
    for (const [index, [date, close]] of points.entries()) {
      if (index) returns.push(Math.log(close / points[index - 1][1]));
      rows.set(date, {
        date, close, rv: horizons.map(({sessions}) => realized(returns, index, sessions)),
        iv: [null, null, null]
      });
    }
    for (const observations of options) {
      for (const [date, values] of observations || []) {
        const row = rows.get(date) || {date, close: null, rv: [null, null, null], iv: [null, null, null]};
        // Earlier sources take precedence for an overlapping listing, date and tenor.
        row.iv = row.iv.map((value, index) => value ?? values[index]);
        rows.set(date, row);
      }
    }
    return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  const headers = [
    'ticker', 'currency', 'session_date', 'close', 'close_source_url',
    ...horizons.flatMap(({days}) => [
      'iv' + days + '_pct', 'iv' + days + '_source', 'iv' + days + '_source_url', 'rv' + days + '_pct'
    ])
  ];
  function csvCell(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') return String(value);
    const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }

  function csv(datasets) {
    const lines = [headers.join(',')];
    for (const {ticker, currency, closeUrl, rows} of datasets) {
      for (const row of rows) {
        const fields = [ticker, currency, row.date, row.close, row.close === null ? '' : closeUrl];
        for (const [index, point] of row.iv.entries()) {
          fields.push(point?.value, point?.source, point?.url, row.rv[index]);
        }
        lines.push(fields.map(csvCell).join(','));
      }
    }
    return lines.join('\r\n') + '\r\n';
  }

  const api = {horizons, key, validDate, safeSource, optionsIndex, history, csv};
  root.EquityVolatilityData = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
