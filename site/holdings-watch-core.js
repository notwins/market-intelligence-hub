'use strict';

(() => {
  const key = 'market-intel.holdings-watch.v1';
  const classes = new Set(['Bond', 'Share', 'FX', 'Fund', 'ETF']);
  const coverage = new Set(['covered', 'stale', 'missing', 'pending']);

  function requireValue(condition, message) {
    if (!condition) throw new Error(message);
  }

  function date(value) {
    const time = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T00:00:00Z`) : null;
    return time && Number.isFinite(+time) && time.toISOString().slice(0, 10) === value;
  }

  function timestamp(value) {
    return typeof value === 'string' && date(value.slice(0, 10)) &&
      /T\d{2}:\d{2}:\d{2}(?:\.\d+)?\+08:00$/.test(value) && Number.isFinite(Date.parse(value));
  }

  function label(value, size = 300) {
    requireValue(typeof value === 'string' && value.length <= size, 'Invalid text field in the import.');
    return value;
  }

  function observations(data, cutoff, allowZero) {
    requireValue(Array.isArray(data), 'Quote observations must be an array.');
    let previous = '';
    return data.map(point => {
      requireValue(point && date(point.date) && point.date > previous && point.date <= cutoff.slice(0, 10),
        'Quote dates must be distinct, ordered and within the snapshot cutoff.');
      requireValue(typeof point.value === 'number' && Number.isFinite(point.value) && (allowZero || point.value > 0),
        'Invalid observed value in the quote series.');
      requireValue(point.available_at_sgt == null || (timestamp(point.available_at_sgt) &&
        Date.parse(point.available_at_sgt) <= Date.parse(cutoff)), 'A quote became available after the snapshot cutoff.');
      previous = point.date;
      const entry = { date: point.date, value: point.value };
      if (point.available_at_sgt != null) entry.available_at_sgt = point.available_at_sgt;
      if (point.comparable_prior != null) entry.comparable_prior = point.comparable_prior === true;
      return entry;
    });
  }

  function publicSource(value) {
    const url = new URL(label(value, 2048));
    requireValue(url.protocol === 'https:' && !url.username && !url.password, 'Invalid source link.');
    return value;
  }

  function parse(text) {
    requireValue(typeof text === 'string' && text.length <= 8_000_000, 'The file exceeds the local import size limit.');
    const raw = JSON.parse(text);
    requireValue(raw?.schema_version === 1 && date(raw.review_date) && Array.isArray(raw.instruments) &&
      raw.instruments.length > 0 && raw.instruments.length <= 4000, 'Invalid Holdings Watch import.');
    const cutoff = raw.cutoff_sgt ?? null;
    const snapshotID = raw.snapshot_id ?? null;
    requireValue((cutoff === null && snapshotID === null) || (timestamp(cutoff) &&
      /^sha256:[a-f0-9]{64}$/.test(snapshotID ?? '')), 'A quote snapshot needs a Singapore cutoff and snapshot ID.');
    const ranking = raw.ranking;
    const count = value => Number.isSafeInteger(value) && value >= 0;
    requireValue(ranking && count(ranking.usable_positions) && count(ranking.eligible_positions) &&
      ranking.usable_positions <= ranking.eligible_positions, 'Invalid rank coverage counts.');
    const settings = raw.settings ?? {};
    const limit = (value, fallback, max) => {
      const number = value ?? fallback;
      requireValue(Number.isInteger(number) && number >= 1 && number <= max, 'Reporting periods are out of range.');
      return number;
    };
    const seen = new Set();
    const ranks = new Set();
    const instruments = raw.instruments.map(row => {
      requireValue(row && classes.has(row.asset_class), 'Unknown asset class in the import.');
      const id = label(row.id, 48);
      const isin = label(row.isin, 12);
      const symbol = label(row.symbol, 48);
      const note = label(row.note ?? '', 400);
      const rank = row.provisional_rank ?? null;
      requireValue(id && !seen.has(id) && (isin ? /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin) && id === isin :
        row.asset_class === 'FX' ? /^[A-Z]{3}\/SGD$/.test(symbol) && symbol === id : /^PENDING-[A-Z0-9-]+$/.test(id)),
      'An instrument has an invalid or repeated identifier.');
      seen.add(id);
      requireValue(rank === null || (row.asset_class !== 'FX' && Number.isInteger(rank) && rank > 0 && !ranks.has(rank)),
        'The import has an invalid or repeated acquisition-cost rank.');
      if (rank !== null) ranks.add(rank);
      requireValue(typeof row.currency === 'string' && /^[A-Z]{3}$/.test(row.currency) &&
        (row.asset_class !== 'FX' || row.currency === 'SGD'), 'Invalid quote currency in the import.');
      requireValue(typeof row.name === 'string' && row.name.trim(), 'An instrument name is missing.');
      const state = row.coverage ?? 'missing';
      requireValue(coverage.has(state), 'Unknown quote coverage status.');
      const pending = (!isin && row.asset_class !== 'FX') || /^verify/i.test(note);
      requireValue(!pending || (state === 'pending' && !row.quote), 'An unresolved instrument cannot have a quote.');
      const quote = row.quote;
      let verified = null;
      if (quote) {
        requireValue(cutoff && (state === 'covered' || state === 'stale'), 'A quote must belong to a dated snapshot.');
        verified = {
          source: label(quote.source), source_url: publicSource(quote.source_url),
          basis: label(quote.basis), unit: label(quote.unit, 100), delay_note: label(quote.delay_note ?? '', 750),
          observations: observations(quote.observations, cutoff, false),
        };
        requireValue(verified.observations.length > 0, 'A quote must have at least one verified observation.');
        if (quote.yield_observations) verified.yield_observations = observations(quote.yield_observations, cutoff, true);
      } else {
        requireValue(state === 'missing' || state === 'pending', 'A quote coverage status needs an observation.');
      }
      return {
        id, name: label(row.name), isin, symbol, currency: row.currency, asset_class: row.asset_class,
        provisional_rank: rank, note, coverage: state, quote: verified,
      };
    });
    return {
      hasQuotes: instruments.some(row => row.quote),
      snapshot: {
        schema_version: 1, snapshot_id: snapshotID, cutoff_sgt: cutoff, review_date: raw.review_date,
        ranking: { usable_positions: ranking.usable_positions, eligible_positions: ranking.eligible_positions,
          provisional: ranking.provisional !== false, basis: label(ranking.basis) },
        scope: raw.scope?.note ? { note: label(raw.scope.note, 600) } : null,
        settings: { daily_sessions: limit(settings.daily_sessions, 10, 10),
          weekly_periods: limit(settings.weekly_periods, 8, 52), monthly_periods: limit(settings.monthly_periods, 12, 36) },
        instruments,
      },
    };
  }

  function load() {
    try {
      const text = localStorage.getItem(key);
      return text ? parse(text).snapshot : null;
    } catch {
      return null;
    }
  }

  function save(snapshot) {
    parse(JSON.stringify(snapshot));
    localStorage.setItem(key, JSON.stringify(snapshot));
  }

  function latest(instrument) {
    const series = instrument.quote?.observations ?? [];
    const observation = series.at(-1) ?? null;
    const prior = observation?.comparable_prior === true ? series.at(-2) ?? null : null;
    const change = prior ? observation.value - prior.value : null;
    return { observation, prior, change, changePercent: prior ? 100 * change / prior.value : null };
  }

  function sortRank(instruments) {
    return instruments.slice().sort((a, b) => (a.provisional_rank ?? Infinity) - (b.provisional_rank ?? Infinity) ||
      a.name.localeCompare(b.name, 'en-SG') || a.id.localeCompare(b.id));
  }

  function ranges(instrument, range) {
    const series = instrument.quote?.observations ?? [];
    const months = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 }[range];
    if (!series.length || !months) return series;
    const end = new Date(`${series.at(-1).date}T00:00:00Z`);
    const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - months, 1));
    const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
    start.setUTCDate(Math.min(end.getUTCDate(), lastDay));
    return series.filter(point => point.date >= start.toISOString().slice(0, 10));
  }

  window.HoldingsWatch = { parse, load, save, clear: () => localStorage.removeItem(key), sortRank, latest, ranges };
})();
