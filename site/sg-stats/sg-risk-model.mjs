import {consecutive, formatValue, isEstimate} from './sg-data.mjs';

export const BASELINES = [5, 10, 15, 20];
export const DEFAULT_BASELINE = 15;
export const MIN_OBSERVATIONS = 12;
const DAY_MS = 86_400_000;

export const MEASURES = {
  level: 'Source value',
  yoy: 'Year-over-year growth',
  year_change: 'Change from a year earlier',
};

const PERIODS = {
  Daily: {months: 0, lag: 14},
  Monthly: {months: 1, lag: 75},
  Quarterly: {months: 3, lag: 180},
  Annual: {months: 12, lag: 550},
  'Fiscal year': {months: 12, lag: 550},
};

export function riskUnit(series) {
  return series.riskMode === 'yoy' ? 'Percent' : series.unit;
}

export function formatDeviation(value, unit) {
  return formatValue(value, unit).replace(/%$/, ' pp');
}

export function analyzeSeries(series, observations, years, sigma = globalThis.FredSigma) {
  const excludeDates = observations
    .filter(point => isEstimate(point.status) || point.date < (series.riskStart || ''))
    .map(point => point.date);
  const results = sigma.analyze(observations.map(point => [point.date, point.value]), {
    years,
    minN: MIN_OBSERVATIONS,
    frequency: series.frequency === 'Fiscal year' ? 'Annual' : series.frequency,
    transform: series.riskMode,
    excludeDates,
  });
  return results.map((result, index) => {
    const point = observations[index];
    let reason = result.reason;
    if (isEstimate(point.status)) reason = 'Fiscal estimate excluded from SD';
    else if (point.date < (series.riskStart || '')) reason = 'Before the comparable reporting period';
    else if (reason.startsWith('Source quality flag in year-ago')) reason = 'Comparable prior-year value unavailable';
    return {...result, period: point.period, timestamp: point.timestamp, status: point.status, reason};
  });
}

export function signalBand(z) {
  if (!Number.isFinite(z) || Math.abs(z) < 1) return 0;
  const distance = Math.abs(z);
  return (distance >= 2 ? 2 : 1) * Math.sign(z);
}

export function formatScore(z) {
  if (z == null) return '—';
  // Keep the formatted reading consistent with its threshold bucket.
  const rounded = Math.abs(z) < 2 && Math.abs(z) >= 1.995 ? 1.99 :
    Math.abs(z) < 1 && Math.abs(z) >= .995 ? .99 : Math.abs(z);
  return (z < 0 ? '−' : z > 0 ? '+' : '') + rounded.toFixed(2) + 'σ';
}

function packScore(row) {
  return {
    date: row.date, period: row.period, value: row.value, z: row.z, mean: row.mean,
    sd: row.sd, n: row.n, reason: row.reason, baselineStart: row.baselineStart,
  };
}

function isLate(series, date, snapshot) {
  const {months, lag} = PERIODS[series.frequency];
  let end = Date.parse(date);
  if (months) {
    const [year, month] = date.split('-').map(Number);
    end = Date.UTC(year, month - 1 + months, 0);
  }
  return Date.parse(snapshot) - end > lag * DAY_MS;
}

export function summarizeSeries(series, rows, snapshot) {
  const latestIndex = rows.findLastIndex(row => row.date <= snapshot && row.raw !== null && !isEstimate(row.status));
  if (latestIndex < 0) return {state: 'unavailable', reason: 'No published observations in the snapshot.'};
  const latest = rows[latestIndex];
  const latestScore = packScore(latest);
  if (series.riskExclusion) {
    return {
      state: 'unavailable', reason: series.riskExclusion,
      latest: {...latestScore, z: null, reason: series.riskExclusion},
    };
  }
  let activeSince = latest.date;
  let activePeriod = latest.period;
  const band = signalBand(latest.z);
  if (band) {
    for (let i = latestIndex - 1; i >= 0; i--) {
      const earlier = rows[i];
      const earlierBand = signalBand(earlier.z);
      if (!consecutive(earlier, rows[i + 1], series.frequency) ||
          Math.sign(earlierBand) !== Math.sign(band) || Math.abs(earlierBand) < Math.abs(band)) break;
      activeSince = earlier.date;
      activePeriod = earlier.period;
    }
  }
  if (isLate(series, latest.date, snapshot)) return {state: 'older', latest: latestScore};
  if (latest.z === null) return {state: 'unavailable', latest: latestScore, reason: latest.reason};
  return {
    state: 'current', latest: latestScore,
    ...(band ? {activeSince, activePeriod} : {}),
  };
}

export function recentCrossings(series, rows, snapshot) {
  if (series.riskExclusion) return [];
  const firstDate = new Date(Date.parse(snapshot) - 548 * DAY_MS).toISOString().slice(0, 10);
  const changes = [];
  for (let i = rows.length - 1; i > 0 && rows[i].date >= firstDate; i--) {
    const current = rows[i];
    const previous = rows[i - 1];
    if (current.date > snapshot || previous.z === null || current.z === null ||
        !consecutive(previous, current, series.frequency)) continue;
    const band = signalBand(current.z);
    const previousBand = signalBand(previous.z);
    if (band && (Math.sign(band) !== Math.sign(previousBand) || Math.abs(band) > Math.abs(previousBand))) {
      changes.push({id: series.id, ...packScore(current), previousZ: previous.z});
    }
  }
  return changes;
}
