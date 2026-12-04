/* NVDA $140 American puts, screenshot quoted on 3 Dec 2026. Values are USD per share. */
(function () {
  'use strict';

  const baseDate = '2026-12-03';
  const baseSpot = 150;
  const strike = 140;
  const dividendYield = (4 * 0.25) / baseSpot;
  const dayMs = 86400000;
  const steps = 280;

  // 3 Dec 2026 Treasury bill coupon-equivalent yields, in percent.
  // Model each maturity's rate as a constant over the quote and scenario valuations.
  const bills = [
    [28, 4.18], [42, 4.18], [56, 4.25], [91, 4.32],
    [119, 4.43], [182, 4.53], [364, 4.71]
  ];
  const curve = bills.map(([days, percent]) => {
    const yieldRate = percent / 100;
    const years = days / 365;
    // Short coupon-equivalent bill yields are annual simple rates. For the
    // 52-week point, semiannual compounding approximates a one-year bill.
    const rate = days <= 182 ? Math.log1p(yieldRate * years) / years
                             : 2 * Math.log1p(yieldRate / 2);
    return { days, rate };
  });
  const quotes = [
    ['2026-12-07', 0.59], ['2026-12-09', 1.22], ['2026-12-11', 1.81],
    ['2026-12-18', 3.15], ['2026-12-24', 3.90], ['2026-12-31', 4.50],
    ['2027-01-08', 5.26], ['2027-01-15', 6.00], ['2027-02-19', 8.51],
    ['2027-03-19', 10.40], ['2027-04-16', 11.65], ['2027-05-21', 13.45],
    ['2027-06-17', 14.40], ['2027-09-17', 17.20], ['2027-11-19', 18.90],
    ['2027-12-17', 19.60], ['2028-01-21', 20.30], ['2028-06-16', 23.43],
    ['2028-09-15', 24.75], ['2028-12-15', 26.26], ['2029-01-19', 26.69]
  ];

  function utcTime(isoDate) {
    if (typeof isoDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
      throw new RangeError('Use a date in YYYY-MM-DD format.');
    }
    const time = Date.parse(isoDate + 'T00:00:00.000Z');
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== isoDate) {
      throw new RangeError('Use a valid calendar date.');
    }
    return time;
  }

  function dateAfter(amount, unit) {
    if (!Number.isSafeInteger(amount) || amount < 0 ||
        (unit !== 'days' && unit !== 'months')) {
      throw new RangeError('Use a non-negative whole number of days or months.');
    }
    const date = new Date(baseDate + 'T00:00:00.000Z');
    if (unit === 'days') date.setUTCDate(date.getUTCDate() + amount);
    else date.setUTCMonth(date.getUTCMonth() + amount);
    if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() > 9999) {
      throw new RangeError('Scenario date is out of range.');
    }
    return date.toISOString().slice(0, 10);
  }

  function rateAt(days) {
    if (days <= curve[0].days) return curve[0].rate;
    for (let i = 1; i < curve.length; i++) {
      const upper = curve[i];
      if (days <= upper.days) {
        const lower = curve[i - 1];
        const weight = (days - lower.days) / (upper.days - lower.days);
        return lower.rate + weight * (upper.rate - lower.rate);
      }
    }
    return curve[curve.length - 1].rate;
  }

  // Cox–Ross–Rubinstein backwards induction, comparing exercise and continuation
  // at every node. The even/odd average reduces strike-grid oscillation.
  function tree(spot, years, volatility, rate, count) {
    const dt = years / count;
    const logUp = volatility * Math.sqrt(dt);
    const up = Math.exp(logUp);
    const stockStep = Math.exp(2 * logUp);
    const probability = Math.expm1((rate - dividendYield) * dt + logUp) /
                        Math.expm1(2 * logUp);
    if (!(probability >= 0 && probability <= 1)) {
      throw new RangeError('Volatility is outside the range of the pricing tree.');
    }
    const discount = Math.exp(-rate * dt);
    const upWeight = discount * probability;
    const downWeight = discount * (1 - probability);
    const values = new Float64Array(count + 1);
    let lowestStock = spot * Math.exp(-count * logUp);
    let stock = lowestStock;
    for (let j = 0; j <= count; j++) {
      values[j] = Math.max(0, strike - stock);
      stock *= stockStep;
    }
    for (let level = count - 1; level >= 0; level--) {
      lowestStock *= up;
      stock = lowestStock;
      for (let j = 0; j <= level; j++) {
        const hold = downWeight * values[j] + upWeight * values[j + 1];
        values[j] = Math.max(strike - stock, hold);
        stock *= stockStep;
      }
    }
    return values[0];
  }

  function americanPut(spot, days, volatility, rate) {
    if (spot === 0 || days === 0) return Math.max(strike - spot, 0);
    const years = days / 365;
    const even = tree(spot, years, volatility, rate, steps);
    const odd = tree(spot, years, volatility, rate, steps + 1);
    return Math.max(strike - spot, Math.min(strike, (even + odd) / 2));
  }

  function calibrate(days, quote, rate) {
    let low = 0.005;
    let high = 1;
    while (americanPut(baseSpot, days, high, rate) < quote) high *= 2;
    for (let i = 0; i < 32; i++) {
      const mid = (low + high) / 2;
      if (americanPut(baseSpot, days, mid, rate) < quote) low = mid;
      else high = mid;
    }
    return (low + high) / 2;
  }

  function buildSnapshot() {
    const baseTime = utcTime(baseDate);
    const available = quotes.map(([expiry, quote]) => ({ expiry, quote, time: utcTime(expiry) }));
    const contracts = new Map();
    return Object.freeze(Array.from({ length: 12 }, (_, index) => {
      const tenor = index + 1;
      const target = utcTime(dateAfter(tenor, 'months'));
      // On equal distance prefer the later expiry so the put covers the target date.
      const nearest = available.reduce((best, row) =>
        Math.abs(row.time - target) <= Math.abs(best.time - target) ? row : best);
      if (!contracts.has(nearest.expiry)) {
        const days = (nearest.time - baseTime) / dayMs;
        const rate = rateAt(days);
        contracts.set(nearest.expiry, {
          expiry: nearest.expiry, quote: nearest.quote, days, rate,
          iv: calibrate(days, nearest.quote, rate)
        });
      }
      return Object.freeze({ tenor, ...contracts.get(nearest.expiry) });
    }));
  }

  function priceAt(row, sharePrice, dateISO) {
    if (!Number.isFinite(sharePrice) || sharePrice < 0) {
      throw new RangeError('Enter a finite share price of zero or more.');
    }
    const time = utcTime(dateISO);
    if (time < utcTime(baseDate)) throw new RangeError('Use the quote date or a later date.');
    const daysLeft = (utcTime(row.expiry) - time) / dayMs;
    if (daysLeft < 0) return null;
    return americanPut(sharePrice, daysLeft, row.iv, row.rate);
  }

  const model = Object.freeze({
    baseDate, baseSpot, strike, dividendYield, snapshot: buildSnapshot(), dateAfter, priceAt
  });
  if (typeof window !== 'undefined') window.NvdaPutModel = model;
  if (typeof module !== 'undefined' && module.exports) module.exports = model;
})();
