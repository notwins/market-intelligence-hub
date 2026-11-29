(function (root) {
  'use strict';

  const model = typeof module === 'object' && module.exports
    ? require('./accumulator-model.js') : root.AccumulatorModel;
  const cents = value => Math.round(value * 100);

  function simulate(quote, spot, capital, closes) {
    const terms = {...quote, minimum: quote.guarantee, sizing: 'daily'};
    const outcome = model.simulate(terms, spot, capital, closes.slice(0, quote.months));
    const series = closes.map((price, i) => {
      const month = i + 1;
      const row = outcome.rows[i] ?? outcome.end;
      // Refunded and unspent cash both offset the funding, leaving the spread on acquired shares.
      const profitCents = (cents(price) - cents(outcome.strike)) * row.shares;
      if (!Number.isSafeInteger(profitCents)) throw Error('Reduce target capital or the closing price.');
      const knockedOut = outcome.koDay > 0 && month >= outcome.koMonth;
      return {
        shares: row.shares,
        profit: profitCents / 100,
        rate: profitCents / outcome.payment,
        knockedOut,
        matured: !knockedOut && month >= quote.months
      };
    });
    return {quote, outcome, series};
  }

  function rank(runs, month, metric) {
    return runs.map(run => {
      const mark = run.series[month - 1];
      const displayed = metric === 'rate' ? Number(mark.rate.toFixed(2)) : mark.profit;
      return {...run, mark, score: cents(displayed)};
    }).sort((a, b) => b.score - a.score);
  }

  function alternatives(spot, close) {
    return [...new Set([-0.1, -0.05, 0, 0.05, 0.1].map(change =>
      Math.max(0, Math.min(100000000, cents(close + spot * change))) / 100))];
  }

  const api = {simulate, rank, alternatives};
  root.GldQuoteComparisonModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
