(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./v3-core.js'), require('./bonds-beta-data.js'),
      require('./Bond Prices - Type JS - 16-Nov-03.10.js'));
  } else root.WatchlistHistoryData = factory(root.MarketCore, root.BondsBetaData, root.DailyBondPrices);
})(typeof window !== 'undefined' ? window : globalThis, (core, beta, bondPrices) => {
  'use strict';

  const tenors = new Map([['DGS1MO', 1/12], ['DGS3MO', .25], ['DGS6MO', .5], ['DGS1', 1],
    ['DGS2', 2], ['DGS3', 3], ['DGS5', 5], ['DGS7', 7], ['DGS10', 10], ['DGS20', 20], ['DGS30', 30]]);
  const quoteId = item => item.isin ? item.isin + '|' + item.currency : null;
  const goodPrice = value => Number.isFinite(value) && value > 0;
  const text = (value, length) => typeof value === 'string' && Boolean(value.trim()) && value.length <= length;

  function validPricePoints(points) {
    let prior = '';
    return Array.isArray(points) && points.length <= 4000 && points.every(point => {
      if (!Array.isArray(point) || point.length !== 2 || !core.validDate(point[0]) ||
          point[0] <= prior || !goodPrice(point[1])) return false;
      prior = point[0];
      return true;
    });
  }

  function validate(history, list) {
    if (history === undefined) return;
    if (!history || !core.validDate(history.start) || !Array.isArray(history.observed) ||
        history.observed.length > list.bonds.length + list.shares.length) throw Error('Invalid price history.');
    const keys = new Set([...list.bonds, ...list.shares].map(quoteId).filter(Boolean));
    for (const entry of history.observed) {
      if (!entry || !keys.delete(entry.key) || !text(entry.source, 100) || !text(entry.basis, 120) ||
          (entry.ticker !== null && !/^[A-Z0-9][A-Z0-9.\-^=]{0,24}$/.test(entry.ticker)) ||
          !validPricePoints(entry.points) || !entry.points.length || entry.points[0][0] < history.start)
        throw Error('Invalid price series.');
    }
    const bonds = new Set(list.bonds.map(quoteId).filter(Boolean));
    const strips = history.strips ?? [];
    if (!Array.isArray(strips) || strips.some(terms => !terms || !bonds.delete(terms.key) ||
        !/^US912[A-Z0-9]{6}\d\|USD$/.test(terms.key) ||
        !core.validDate(terms.modelFrom) || !core.validDate(terms.maturity) || terms.modelFrom >= terms.maturity))
      throw Error('Invalid Treasury STRIPS terms.');
  }

  function fromFred(feed, start) {
    if (feed?.schemaVersion !== 1 || feed?.contractVersion !== 'fred-daily/1.0.0' ||
        feed.verified_provider_refresh !== true || !Array.isArray(feed.series)) return null;
    const byDate = new Map(), fx = [], known = new Set();
    for (const series of feed.series) {
      const tenor = series.family === 'ust' ? tenors.get(series.provider_series) : null;
      if ((!tenor && series.family !== 'fx') || !Array.isArray(series.points) || known.has(series.id)) continue;
      known.add(series.id);
      let previous = '';
      const points = series.points.filter(point => {
        if (!Array.isArray(point) || !core.validDate(point[0]) || point[0] <= previous ||
            !Number.isFinite(point[1])) return false;
        previous = point[0];
        return point[0] >= start;
      });
      if (tenor) {
        for (const [date, rate] of points) {
          if (rate < 0 || rate > 30) continue;
          if (!byDate.has(date)) byDate.set(date, []);
          byDate.get(date).push([tenor, rate]);
        }
      } else if (/^[A-Z]{3}\/[A-Z]{3}$/.test(series.id)) {
        fx.push({ key: series.id, basis: series.derived ? 'Same-date cross rate' : 'New York noon rate',
          points: points.filter(([, value]) => goodPrice(value)) });
      }
    }
    const curves = [...byDate].filter(([, rates]) => rates.length >= 2)
      .sort(([a], [b]) => a.localeCompare(b)).map(([date, rates]) => [date, rates.sort(([a], [b]) => a - b)]);
    return { curves, fx };
  }

  function treasuryPrices(terms, daily, start) {
    if (!terms || !core.validDate(terms.issueDate) || !core.validDate(terms.maturity) ||
        !Array.isArray(daily)) return [];
    const curves = daily.filter(([day]) => day >= start && day >= terms.issueDate && day < terms.maturity)
      .map(([date, rates]) => ({ date, rates, settlement: new Date(date+'T00:00:00Z') }));
    const result = beta.reconstructedPrices({ ...terms, isTreasury:true, currency:'USD', rows:new Map() },
      curves, bondPrices);
    return [...(result?.points ?? [])].map(([date, observation]) => [date, observation.price]);
  }

  function fromTreasury(feed) {
    const expected = [...tenors.values()];
    if (feed?.schema_version !== 1 || !Array.isArray(feed.tenors) || feed.tenors.length !== expected.length ||
        !feed.tenors.every((year, i) => year === expected[i]) || !Array.isArray(feed.observations)) return [];
    const curves = [];
    let previous = '';
    for (const { date, values } of feed.observations) {
      if (!core.validDate(date) || date <= previous || !Array.isArray(values) || values.length !== expected.length) return [];
      const rates = expected.flatMap((year, i) => Number.isFinite(values[i]) && values[i] >= 0 && values[i] <= 30
        ? [[year, values[i]]] : []);
      if (rates.length >= 2) curves.push([date, rates]);
      previous = date;
    }
    return curves;
  }

  function fromFedInvest(feed, today = new Date().toISOString().slice(0, 10)) {
    if (feed?.schema_version !== 1 || !Array.isArray(feed.observations) ||
        !feed.observations.length || feed.observations.length > 181) return null;
    const series = new Map();
    let previous = '';
    for (const row of feed.observations) {
      const { date, prices } = row ?? {};
      if (!core.validDate(date) || date <= previous || date > today ||
          !Array.isArray(prices) || !prices.length) return null;
      const seen = new Set();
      for (const pair of prices) {
        if (!Array.isArray(pair) || pair.length !== 2) return null;
        const [isin, price] = pair;
        if (!/^US912[A-Z0-9]{6}\d$/.test(isin) || !goodPrice(price) || seen.has(isin)) return null;
        seen.add(isin);
        const key = isin + '|USD';
        if (!series.has(key)) series.set(key, []);
        series.get(key).push([date, price]);
      }
      previous = date;
    }
    return { date:previous, series };
  }

  function stripPrices(terms, daily, start) {
    const daysInYear = 365.2425 * 86400000;
    const end = Date.parse(terms.maturity + 'T00:00:00Z');
    const points = [];
    for (const [date, rates] of daily) {
      if (date < start || date < terms.modelFrom || date >= terms.maturity) continue;
      const periods = 2 * (end - Date.parse(date + 'T00:00:00Z')) / daysInYear;
      const steps = Math.ceil(periods);
      if (steps > 60 || rates.at(-1)[0] < steps / 2) continue;
      // Turn interpolated semiannual par yields into discount factors for a single principal payment.
      const discounts = [1];
      let cumulative = 0;
      for (let k = 1; k <= steps; k++) {
        const term = k / 2;
        const [low, a] = rates.findLast(([year]) => year <= term) ?? rates[0];
        const [high, b] = rates.find(([year]) => year >= term);
        const coupon = (low === high ? a : a + (b-a) * (term-low) / (high-low)) / 200;
        const discount = (1 - coupon*cumulative) / (1 + coupon);
        if (!goodPrice(discount)) break;
        discounts.push(discount);
        cumulative += discount;
      }
      if (discounts.length !== steps + 1) continue;
      const floor = Math.floor(periods);
      const ratio = periods - floor;
      const price = 100 * discounts[floor] * (ratio ? (discounts[steps]/discounts[floor]) ** ratio : 1);
      if (goodPrice(price)) points.push([date, price]);
    }
    return points;
  }

  function mergePoints(saved, fresh) {
    const combined = new Map(saved);
    for (const [date, value] of fresh) combined.set(date, value);
    return [...combined].sort(([a], [b]) => a.localeCompare(b));
  }

  return { quoteId, validate, fromFred, fromTreasury, fromFedInvest, treasuryPrices, stripPrices, mergePoints, validPricePoints };
});
