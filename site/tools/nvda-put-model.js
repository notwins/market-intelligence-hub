/* American put valuation of the NVDA $140 option prices displayed on 3 Dec 2026. */
(function (root, factory) {
  const model = factory();
  if (typeof module === 'object' && module.exports) module.exports = model;
  if (root) root.NvdaPutModel = model;
})(typeof window === 'undefined' ? null : window, function () {
  'use strict';

  const QUOTE_DATE = '2026-12-03';
  const BASE_SPOT = 150;
  const STRIKE = 140;
  const RATE = 0.0471;
  const YIELD = 1 / BASE_SPOT;
  const DAY = 86400000;
  const quotes = Object.freeze([
    ['2026-12-07', 0.59, '3:59 PM'], ['2026-12-09', 1.22, '3:59 PM'],
    ['2026-12-11', 1.81, '3:59 PM'], ['2026-12-18', 3.15, '3:59 PM'],
    ['2026-12-24', 3.90, '3:59 PM'], ['2026-12-31', 4.50, '3:59 PM'],
    ['2027-01-08', 5.26, '3:59 PM'], ['2027-01-15', 6.00, '3:59 PM'],
    ['2027-02-19', 8.51, '3:59 PM'], ['2027-03-19', 10.40, '3:59 PM'],
    ['2027-04-16', 11.65, '3:54 PM'], ['2027-05-21', 13.45, '3:33 PM'],
    ['2027-06-17', 14.40, '3:54 PM'], ['2027-09-17', 17.20, '3:51 PM'],
    ['2027-11-19', 18.90, '3:17 PM'], ['2027-12-17', 19.60, '3:55 PM'],
    ['2028-01-21', 20.30, '3:59 PM'], ['2028-06-16', 23.43, '11:19 AM'],
    ['2028-09-15', 24.75, '2:14 PM'], ['2028-12-15', 26.26, '2:05 PM'],
    ['2029-01-19', 26.69, '3:56 PM']
  ].map(([expiry, premium, time]) => Object.freeze({ expiry, premium, time })));

  function utcDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new RangeError('Expected an ISO date');
    const date = new Date(iso + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso) {
      throw new RangeError('Invalid calendar date');
    }
    return date;
  }

  function daysBetween(from, to) {
    return (utcDate(to) - utcDate(from)) / DAY;
  }

  function addHorizon(iso, count, unit) {
    if (!Number.isInteger(count) || count < 0) throw new RangeError('Expected whole non-negative offsets');
    const date = utcDate(iso);
    if (unit === 'days') {
      date.setUTCDate(date.getUTCDate() + count);
    } else if (unit === 'months') {
      const day = date.getUTCDate();
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth() + count + 1, 0);
      date.setUTCDate(Math.min(day, date.getUTCDate()));
    } else {
      throw new RangeError('Expected days or months');
    }
    if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() > 9999) throw new RangeError('Date outside supported calendar');
    return date.toISOString().slice(0, 10);
  }

  function nearest(targetISO, rows = quotes) {
    const target = utcDate(targetISO).getTime();
    let best = null;
    let minDistance = Infinity;
    for (const row of rows) {
      const distance = Math.abs(utcDate(row.expiry).getTime() - target);
      if (distance < minDistance || (distance === minDistance && row.expiry < best.expiry)) {
        best = row;
        minDistance = distance;
      }
    }
    return best;
  }

  // Abramowitz & Stegun 26.2.17. Absolute CDF error is below 7.5e-8.
  function normalCdf(z) {
    const x = Math.abs(z);
    const t = 1 / (1 + 0.2316419 * x);
    const polynomial = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    const tail = Math.exp(-0.5 * x * x) * 0.3989422804014327 * polynomial;
    return z < 0 ? tail : 1 - tail;
  }

  // Smooth the last time step with its analytic European continuation value.
  // At each earlier node the holder may exercise or keep the option.
  function binomialPut(spot, strike, years, vol, rate, yieldRate, steps) {
    const dt = years / steps;
    const move = vol * Math.sqrt(dt);
    const drift = (rate - yieldRate) * dt;
    const growth = Math.exp(drift);
    const up = Math.exp(move);
    let down = 1 / up;
    let upProbability = (growth - down) / (up - down);
    if (!(upProbability >= 0 && upProbability <= 1)) {
      // A forward-matched equal-probability tree stays well defined near zero volatility.
      down *= growth / Math.cosh(move);
      upProbability = 0.5;
    }
    const ratio = Math.exp(2 * move);
    const discount = Math.exp(-rate * dt);
    const discountedUp = discount * upProbability;
    const discountedDown = discount * (1 - upProbability);
    const discountedStrike = strike * discount;
    const yieldDiscount = Math.exp(-yieldRate * dt);
    const halfVariance = 0.5 * move * move;
    const grid = new Float64Array(steps);
    let bottomSpot = spot * Math.pow(down, steps - 1);
    let nodeSpot = bottomSpot;
    for (let j = 0; j < steps; j++) {
      const d1 = (Math.log(nodeSpot / strike) + drift + halfVariance) / move;
      const d2 = d1 - move;
      const hold = discountedStrike * normalCdf(-d2) - nodeSpot * yieldDiscount * normalCdf(-d1);
      grid[j] = Math.max(0, strike - nodeSpot, hold);
      nodeSpot *= ratio;
    }
    for (let i = steps - 2; i >= 0; i--) {
      bottomSpot /= down;
      nodeSpot = bottomSpot;
      for (let j = 0; j <= i; j++) {
        const hold = discountedDown * grid[j] + discountedUp * grid[j + 1];
        grid[j] = Math.max(strike - nodeSpot, hold);
        nodeSpot *= ratio;
      }
    }
    return grid[0];
  }

  function americanPut(spot, strike, years, vol, rate = RATE, yieldRate = YIELD) {
    if (![spot, strike, years, vol, rate, yieldRate].every(Number.isFinite) || spot < 0 || strike <= 0 || years < 0 || vol < 0 || rate < 0 || yieldRate < 0) {
      throw new RangeError('Invalid American put inputs');
    }
    const intrinsic = Math.max(0, strike - spot);
    if (years === 0 || spot === 0) return intrinsic;
    if (vol === 0) {
      // The discounted deterministic payoff can also peak inside the interval when q > r.
      let best = Math.max(intrinsic, strike * Math.exp(-rate * years) - spot * Math.exp(-yieldRate * years));
      if (yieldRate > rate && rate > 0) {
        const peak = Math.log(yieldRate * spot / (rate * strike)) / (yieldRate - rate);
        if (peak > 0 && peak < years) best = Math.max(best, strike * Math.exp(-rate * peak) - spot * Math.exp(-yieldRate * peak));
      }
      return best;
    }
    const coarse = binomialPut(spot, strike, years, vol, rate, yieldRate, 96);
    const fine = binomialPut(spot, strike, years, vol, rate, yieldRate, 192);
    return Math.min(strike, Math.max(intrinsic, 2 * fine - coarse));
  }

  const ivCache = new Map();
  function impliedVol(row) {
    const key = row.expiry + '/' + row.premium;
    if (ivCache.has(key)) return ivCache.get(key);
    const years = daysBetween(QUOTE_DATE, row.expiry) / 365;
    if (years <= 0 || !Number.isFinite(row.premium) || row.premium <= 0 || row.premium >= STRIKE) {
      throw new RangeError('No usable expiry and premium for implied volatility');
    }
    let low = 0;
    let high = 1;
    while (americanPut(BASE_SPOT, STRIKE, years, high) < row.premium) {
      high *= 2;
      if (high > 16) throw new RangeError('Premium outside the calibration range');
    }
    for (let i = 0; i < 30; i++) {
      const middle = (low + high) / 2;
      if (americanPut(BASE_SPOT, STRIKE, years, middle) < row.premium) low = middle;
      else high = middle;
    }
    const vol = (low + high) / 2;
    ivCache.set(key, vol);
    return vol;
  }

  function value(row, spot, valuationISO) {
    const days = daysBetween(valuationISO, row.expiry);
    if (!Number.isFinite(spot) || spot < 0) throw new RangeError('Invalid share price');
    if (days < 0) return null;
    if (days === 0) return Math.max(STRIKE - spot, 0);
    return americanPut(spot, STRIKE, days / 365, impliedVol(row));
  }

  return Object.freeze({ QUOTE_DATE, BASE_SPOT, STRIKE, RATE, YIELD, quotes, daysBetween, addHorizon, nearest, americanPut, impliedVol, value });
});
