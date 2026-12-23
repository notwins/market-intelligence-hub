/* Discounted Normal accumulator purchases under daily-discretely monitored GBM. */
(function (root) {
  'use strict';

  const observationSchedule = typeof module !== 'undefined' ? require('./accumulator-model.js').observationSchedule :
    root.AccumulatorModel.observationSchedule;
  const tenorDays = {3: 60, 6: 124, 9: 187, 12: 251};
  const sessionsPerYear = 252;
  const cache = new Map();
  const fields = ['date', 'iv', 'spread', 'ko', 'tenor', 'gm', 'strike', 'days', 'gmDays'];
  const headings = ['date', 'iv_pct', 'spread_bps', 'ko_pct', 'tenor_months', 'gm_months', 'strike_pct', 'days', 'gm_days'];
  const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

  // Normal tail approximation, evaluated on the negative side to retain small probabilities.
  function cdf(x) {
    const z = Math.abs(x);
    const t = 1 / (1 + .2316419 * z);
    const tail = Math.exp(-z * z / 2) * .3989422804014327 * t *
      (.31938153 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x >= 0 ? 1 - tail : tail;
  }

  function terms(input) {
    const {tenor, gm, iv, ko, spread} = input;
    const days = input.days ?? tenorDays[tenor];
    if (!Object.hasOwn(tenorDays, tenor) || !Number.isInteger(tenor) ||
        !Number.isInteger(gm) || !inRange(gm, 1, 3) || !Number.isInteger(days) || !inRange(days, tenor, 300) ||
        !inRange(iv, 0, 200) || (iv > 0 && iv < .01) ||
        !inRange(ko, 100, 300) || !inRange(spread, 0, 1000)) {
      throw new Error('Use a supported tenor, 1–3 guaranteed months, IV 0–200%, KO 100–300% and spread 0–1,000 bp.');
    }
    const schedule = observationSchedule({months: tenor, minimum: gm, days});
    const gmDays = input.gmDays ?? schedule.guaranteeDay;
    if (!Number.isInteger(gmDays) || !inRange(gmDays, gm, days - (tenor - gm)) ||
        (tenor === gm && gmDays !== days)) {
      throw new Error('Check the guaranteed and scheduled observation counts.');
    }
    return {tenor, gm, iv, ko, spread, days, gmDays};
  }

  function dailyMoments(iv, ko, rate, dividend, days, resolution) {
    const volatility = iv / 100;
    const carry = (rate - dividend) / (100 * sessionsPerYear);
    const sd = volatility / Math.sqrt(sessionsPerYear);
    const variance = sd ** 2;
    const drift = carry - variance / 2;
    const barrier = Math.log(ko / 100);
    const totalSd = sd * Math.sqrt(days);

    if (!sd) {
      let active = true;
      return Array.from({length: days}, (_, index) => {
        const logPrice = (index + 1) * carry;
        const stock = Math.exp(logPrice);
        const hit = active && logPrice >= barrier;
        active = active && !hit;
        return {survival: +active, stock: active ? stock : 0, hit: +hit, hitStock: hit ? stock : 0};
      });
    }
    if (barrier > Math.max(0, days * (drift + variance)) + 8 * totalSd) {
      // The upper tail is negligible even under the stock-weighted measure.
      return Array.from({length: days}, (_, index) => ({
        survival: 1, stock: Math.exp(carry * (index + 1)), hit: 0, hitStock: 0
      }));
    }

    // Daily grids share cell edges aligned to the barrier. Keep the portion in
    // the unconditional distribution's tails, including its stock-weighted tail.
    const width = sd / resolution;
    const edge = index => barrier + index * width;
    const band = day => {
      const reach = 8 * sd * Math.sqrt(day);
      const start = Math.floor((day * drift - reach - barrier) / width);
      const end = Math.min(0, Math.ceil((day * (drift + variance) + reach - barrier) / width));
      return {start, probabilities: new Float64Array(Math.max(0, end - start))};
    };
    const hitFrom = x => cdf((x + drift - barrier) / sd);
    const hitStockFrom = x => Math.exp(x + carry) * cdf((x + drift + variance - barrier) / sd);
    let alive = band(1);
    for (let index = 0; index < alive.probabilities.length; index++) {
      const low = edge(alive.start + index);
      alive.probabilities[index] = cdf((low + width - drift) / sd) - cdf((low - drift) / sd);
    }

    const offset = Math.floor(drift / width) - 8 * resolution;
    const weights = Float64Array.from({length: 16 * resolution + 3}, (_, index) => {
      const mid = (offset + index) * width - drift;
      return cdf((mid + width / 2) / sd) - cdf((mid - width / 2) / sd);
    });
    const results = [];
    let hit = hitFrom(0), hitStock = hitStockFrom(0);
    for (let day = 1; day <= days; day++) {
      let survival = 0, stock = 0;
      let nextHit = 0, nextHitStock = 0;
      const next = day < days ? band(day + 1) : null;
      for (let index = 0; index < alive.probabilities.length; index++) {
        const mass = alive.probabilities[index];
        if (!mass) continue;
        const cell = alive.start + index;
        const x = edge(cell + .5);
        survival += mass;
        stock += mass * Math.exp(x);
        if (!next) continue;
        nextHit += mass * hitFrom(x);
        nextHitStock += mass * hitStockFrom(x);
        const start = cell + offset - next.start;
        const end = Math.min(weights.length, next.probabilities.length - start);
        for (let w = Math.max(0, -start); w < end; w++) next.probabilities[start + w] += mass * weights[w];
      }
      results.push({survival, stock, hit, hitStock});
      alive = next;
      hit = nextHit;
      hitStock = nextHitStock;
    }
    return results;
  }

  function price(input, resolution = 12) {
    const contract = terms(input);
    const {iv, ko, spread, days, gmDays} = contract;
    const {rate, dividend} = input;
    if (!inRange(rate, -10, 30) || !inRange(dividend, 0, 30)) {
      throw new Error('Check the annual USD rate and dividend yield.');
    }
    const key = [iv, ko, rate, dividend, days, resolution].join('|');
    if (!cache.has(key)) {
      cache.set(key, dailyMoments(iv, ko, rate, dividend, days, resolution));
      if (cache.size > 12) cache.delete(cache.keys().next().value);
    }
    let asset = 0, units = 0, expectedShares = 0, knockOut = 0;
    for (const [i, day] of cache.get(key).entries()) {
      const catchUp = Math.max(0, gmDays - i);
      const quantity = day.survival + catchUp * day.hit;
      const discount = Math.exp(-rate / 100 * (i + 1) / sessionsPerYear);
      asset += discount * (day.stock + catchUp * day.hitStock);
      units += discount * quantity;
      expectedShares += quantity;
      knockOut += day.hit;
    }
    const spreadUnits = days * spread / 10000;
    const denominator = units - spreadUnits;
    if (denominator <= 0) throw new Error('The spread exceeds the discounted purchase exposure for these terms.');
    return {strike: 100 * asset / denominator, zeroSpreadStrike: 100 * asset / units,
      asset, units, spreadUnits, expectedShares, knockOut: Math.min(1, knockOut), ...contract};
  }

  function observed(input) {
    const contract = terms(input);
    const {date, strike} = input;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date || !inRange(strike, .01, 1000)) {
      throw new Error('Use an ISO quote date and a positive quoted strike percentage.');
    }
    return {date, strike, ...contract};
  }

  function published(snapshot, iv) {
    if (!snapshot) return [];
    const output = [];
    for (const [spread, grid] of Object.entries(snapshot.strikes.sn)) {
      for (const {months, days, guarantees} of snapshot.tenors) {
        for (const [i, ko] of snapshot.knockOuts.entries()) {
          for (const [j, gm] of guarantees.entries()) {
            const strike = grid[months]?.[i]?.[j];
            if (strike == null) continue;
            output.push(observed({date: snapshot.asOf, iv, spread: +spread, ko, tenor: months, gm, days, strike}));
          }
        }
      }
    }
    return output;
  }

  function parseQuotes(text) {
    const lines = text.replace(/^\ufeff/, '').trim().split(/\r?\n/);
    const cells = line => line.split(',').map(value => value.trim().replace(/^"([^"]*)"$/, '$1'));
    const header = cells(lines.shift());
    if (header.length < 7 || header.length > headings.length ||
        header.some((name, index) => name !== headings[index])) {
      throw new Error('Use the columns in the quote CSV template, in order.');
    }
    if (!lines.length) throw new Error('The CSV needs at least one quote.');
    return lines.map((line, index) => {
      const values = cells(line);
      if (values.length !== header.length) throw new Error('Check the number of columns on row ' + (index + 2) + '.');
      const input = Object.fromEntries(values.map((value, i) =>
        [fields[i], i === 0 ? value : value === '' ? undefined : Number(value)]));
      try {
        return observed(input);
      } catch (error) {
        throw new Error('Row ' + (index + 2) + ' · ' + error.message);
      }
    });
  }

  function quoteCsv(quotes) {
    return [headings.join(','), ...quotes.map(quote => fields.map(key => quote[key]).join(','))].join('\r\n') + '\r\n';
  }

  function compare(input, reference) {
    const pricing = price(input);
    const benchmark = price({...reference, rate: input.rate, dividend: input.dividend});
    const correction = reference.strike - benchmark.strike;
    return {pricing, benchmark, correction, strike: pricing.strike + correction, change: pricing.strike - benchmark.strike};
  }

  const api = {price, compare, terms, observed, published, parseQuotes, quoteCsv};
  root.SNStrikeModel = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
