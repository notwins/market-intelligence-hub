(function (root) {
  'use strict';

  const model = typeof module === 'object' && module.exports
    ? require('./accumulator-model.js') : root.AccumulatorModel;
  const cents = value => Math.round(value * 100);

  function anniversary(date, months) {
    const day = new Date(`${date}T00:00:00Z`);
    const end = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + months + 1, 0));
    end.setUTCDate(Math.min(day.getUTCDate(), end.getUTCDate()));
    return end.toISOString().slice(0, 10);
  }

  function historicalWindow(history, start) {
    const first = start && history.find(row => row.date >= start);
    if (!first || anniversary(first.date, 12) > history.at(-1).date) return null;
    const boundaries = Array.from({length: 12}, (_, month) => anniversary(first.date, month + 1));
    const observations = history.filter(row => row.date > first.date && row.date <= boundaries.at(-1));
    const monthEnds = boundaries.map(date => observations.findLastIndex(row => row.date <= date) + 1);
    if (monthEnds.some((end, i) => end <= (monthEnds[i - 1] ?? 0))) return null;
    return {first, observations, monthEnds, marks: monthEnds.map(end => observations[end - 1])};
  }

  function readPricing(text) {
    const pricing = JSON.parse(text.replace(/^\uFEFF/, ''));
    const date = pricing?.addedDate ?? pricing?.requestDate;
    if (pricing?.kind !== 'gld-accumulator-pricing' || pricing.version !== 1 ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
        (pricing.issuer !== undefined && (typeof pricing.issuer !== 'string' || !pricing.issuer.trim())) ||
        pricing.settlementFrequency !== 'monthly' || typeof pricing.koPlusOne !== 'boolean' ||
        !Number.isFinite(pricing.offset) || !Array.isArray(pricing.rows) || !pricing.rows.length) {
      throw Error('Invalid GLD pricing header.');
    }
    const keys = new Set();
    for (const row of pricing.rows) {
      const {months, ko, days, guarantee, strike} = row ?? {};
      const key = [months, ko, guarantee].join('/');
      if (!validQuote(row, true) || keys.has(key)) throw Error('Invalid GLD pricing row.');
      keys.add(key);
    }
    return pricing;
  }

  function validQuote(row, allowUnquoted = false) {
    const {months, ko, days, guarantee, strike} = row ?? {};
    return [3, 6, 9, 12].includes(months) && Number.isFinite(ko) && ko > 100 && ko <= 1000 &&
      Number.isInteger(days) && days >= months && days <= 1000 &&
      Number.isInteger(guarantee) && guarantee >= 0 && guarantee <= months &&
      (allowUnquoted && strike === null || Number.isFinite(strike) && strike > 0 && strike <= 100);
  }

  function simulate(quote, spot, capital, closes, replay) {
    const terms = {...quote, minimum: quote.guarantee, sizing: 'daily'};
    if (replay) {
      terms.knownMonthEnds = replay.monthEnds.slice(0, quote.months);
      terms.days = terms.knownMonthEnds.at(-1);
    }
    const daily = replay ? replay.observations.slice(0, terms.days).map(row => row.close) :
      model.monthlyPath(terms, spot, closes.slice(0, quote.months));
    const outcome = model.simulateDaily(terms, spot, capital, daily);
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
    return {quote, outcome, series, daily};
  }

  function deliveryLedger(run, closes, percent) {
    let sold = 0, saleCash = 0;
    const {outcome, series} = run;
    return series.map((mark, i) => {
      const purchase = outcome.rows[i];
      const bought = purchase?.bought ?? 0;
      const soldNow = Math.floor(bought * percent / 100);
      const salePrice = outcome.koMonth === i + 1 ? outcome.exit.price : closes[i];
      sold += soldNow;
      const proceeds = soldNow * cents(salePrice);
      saleCash += proceeds;
      const held = mark.shares - sold;
      const pnl = saleCash + held * cents(closes[i]) - cents((purchase ?? outcome.end).spent);
      return {bought, soldNow, held, proceeds: proceeds / 100, saleCash: saleCash / 100, pnl: pnl / 100};
    });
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

  const api = {simulate, rank, alternatives, anniversary, historicalWindow, readPricing, validQuote, deliveryLedger};
  root.GldQuoteComparisonModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
