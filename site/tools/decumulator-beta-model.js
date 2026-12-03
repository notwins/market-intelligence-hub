(function (root) {
  'use strict';

  const {observationSchedule, monthlyPath} = root.AccumulatorModel ??
    (typeof module === 'object' && module.exports ? require('./accumulator-beta-model.js') : {});
  const cents = value => Math.round((value + Number.EPSILON * Math.abs(value)) * 100);
  const validPrice = value => Number.isFinite(value) && value >= 0 && value <= 1000000;
  const decimal = /^\d{1,3}(\.\d{1,4})?$/;

  function validateQuote(quote) {
    if (!quote || !Number.isInteger(quote.months) || quote.months < 1 || quote.months > 36 ||
        !Number.isInteger(quote.minimum) || quote.minimum < 0 || quote.minimum > quote.months ||
        !Number.isInteger(quote.days) || quote.days < quote.months || quote.days > 1000 ||
        typeof quote.ko !== 'string' || !decimal.test(quote.ko) || +quote.ko <= 0 || +quote.ko >= 100 ||
        (quote.strike !== null && (typeof quote.strike !== 'string' || !decimal.test(quote.strike) ||
          +quote.strike <= +quote.ko))) {
      throw Error('Check the tenor, guarantee, observation days, strike and downside KO.');
    }
    const {months, minimum, days, ko, strike} = quote;
    return {months, minimum, days, ko, strike};
  }

  function validatePricing(input) {
    const date = new Date(input?.date + 'T00:00:00Z');
    if (input?.schema !== 'nvda-decumulator-pricing-v1' || input.underlying !== 'NVDA' ||
        input.issuer !== 'JPM' || input.style !== 'Normal' || input.settlement !== 'Monthly' ||
        typeof input.koPlusOne !== 'boolean' || !Number.isInteger(input.offset) ||
        input.offset < 0 || input.offset > 60 || !Number.isInteger(input.ufBp) ||
        input.ufBp < 0 || input.ufBp > 10000 ||
        !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== input.date ||
        !Array.isArray(input.quotes) || !input.quotes.length || input.quotes.length > 100) {
      throw Error('Choose a valid NVDA JPM Decumulator pricing JSON file.');
    }
    const quotes = input.quotes.map(validateQuote);
    const keys = quotes.map(({months, minimum, ko}) => [months, minimum, +ko].join('/'));
    if (new Set(keys).size !== keys.length) throw Error('The file contains duplicate tenor, guarantee and KO combinations.');
    return {date: input.date, issuer: input.issuer, offset: input.offset, ufBp: input.ufBp,
      koPlusOne: input.koPlusOne, quotes};
  }

  function simulate(quote, {spot, holdings, sharesPerDay, prices, override, inclusive = true}) {
    const {monthEnds, guaranteeDay, days} = observationSchedule(quote);
    if (!validPrice(spot) || spot < 0.01 || quote.strike === null) throw Error('Enter a starting price and choose a quoted strike.');
    if (!Number.isSafeInteger(holdings) || holdings < 0 || holdings > 10000000 ||
        !Number.isSafeInteger(sharesPerDay) || sharesPerDay < 1 || sharesPerDay > 10000000) {
      throw Error('Enter whole values for shares held and shares sold per day.');
    }

    const strikeCents = Math.round(cents(spot) * +quote.strike / 100);
    const koCents = Math.round(cents(spot) * +quote.ko / 100);
    const maximumShares = days * sharesPerDay;
    if (maximumShares * Math.max(strikeCents, koCents, 100000000) > Number.MAX_SAFE_INTEGER ||
        holdings * 100000000 > Number.MAX_SAFE_INTEGER) {
      throw Error('Enter a smaller share quantity.');
    }
    if (koCents === 0 || strikeCents <= koCents) throw Error('At this starting price the model needs distinct strike and KO prices in cents.');
    const closes = monthlyPath(quote, spot, prices);
    if (override) {
      if (!Number.isInteger(override.day) || override.day < 1 || override.day > days || !validPrice(override.price)) {
        throw Error('The daily override must use a trading day within the tenor and a valid price.');
      }
      closes[override.day - 1] = cents(override.price) / 100;
    }

    const koDay = closes.findIndex(price => inclusive ? cents(price) <= koCents : cents(price) < koCents) + 1;
    // KO day itself earns a sale only when it is within the guaranteed period.
    const lastSaleDay = koDay ? Math.max(koDay - 1, guaranteeDay) : days;
    const exitDay = koDay ? Math.max(koDay, guaranteeDay) : days;
    let previous = 0;
    let sold = 0;
    let vsMarketCents = 0;
    const rows = [];
    for (const [index, monthEnd] of monthEnds.entries()) {
      const end = Math.min(monthEnd, exitDay);
      const saleEnd = Math.min(end, lastSaleDay);
      const monthSold = Math.max(0, saleEnd - previous) * sharesPerDay;
      const marketCents = closes.slice(previous, saleEnd).reduce((sum, close) => sum + cents(close) * sharesPerDay, 0);
      const proceedsCents = monthSold * strikeCents;
      sold += monthSold;
      vsMarketCents += proceedsCents - marketCents;
      rows.push({month: index + 1, day: end, price: closes[end - 1], sold: monthSold,
        proceeds: proceedsCents / 100, marketDifference: (proceedsCents - marketCents) / 100,
        remaining: holdings - sold, ko: koDay > previous && koDay <= end});
      if (end === exitDay) break;
      previous = end;
    }

    const exitPriceCents = cents(closes[exitDay - 1]);
    const proceedsCents = sold * strikeCents;
    return {rows, closes, monthEnds, guaranteeDay, strike: strikeCents / 100, ko: koCents / 100, koDay,
      exitDay, exitPrice: exitPriceCents / 100, sold, remaining: holdings - sold, maximumShares,
      guaranteedShares: guaranteeDay * sharesPerDay, proceeds: proceedsCents / 100,
      marketDifference: vsMarketCents / 100, holdDifference: (proceedsCents - sold * exitPriceCents) / 100};
  }

  const api = {validateQuote, validatePricing, simulate};
  root.DecumulatorModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
