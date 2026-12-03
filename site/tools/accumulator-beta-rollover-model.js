// Funded, Normal JPM accumulator rollover scenarios. Dollar amounts in the ledger are integer cents.
(function (root) {
  'use strict';

  const model = root.AccumulatorModel ??
    (typeof module === 'object' && module.exports ? require('./accumulator-beta-model.js') : null);
  const minimumCapital = 300000;
  const decuMinimum = 16000000;
  const defaultQuoteIds = ['sn-12-105-2', 'sn-12-115-2', 'sn-12-120-3'];
  const cents = value => Math.round(value * 100);

  function makePath(spot, rise, interval, dailyRise) {
    if (![spot, rise].every(value => Number.isFinite(value) && value >= 1 && value <= 10000) ||
        !Number.isInteger(interval) || interval < 1 || interval > 63) {
      throw Error('Enter a starting spot and price rise between $1 and $10,000 and 1 to 63 trading days per move.');
    }
    return Array.from({length: 4 * interval + 1}, (_, day) => {
      const steps = dailyRise ? day / interval : Math.floor(day / interval);
      return (cents(spot) + Math.round(steps * cents(rise))) / 100;
    });
  }

  function evaluate(path, quotes, budget, pending = [], unavailableShares = 0) {
    if (!Number.isFinite(budget) || budget < minimumCapital || budget > 100000000 ||
        !Number.isInteger(unavailableShares) || unavailableShares < 0) {
      throw Error('Enter USD 300,000 to 100,000,000 per note and a whole number of unavailable shares.');
    }
    let day = 0;
    let shares = 0;
    let settled = 0;
    let cost = 0;
    let cash = 0;
    let injected = 0;
    let awaitingCash = 0;
    let reserved = 0;
    let kos = 0;
    const legs = [];
    for (const [index, quote] of quotes.entries()) {
      if (!quote) break;
      const spot = path[day];
      const terms = model.terms(quote, spot, budget);
      const payment = cents(terms.payment);
      const funding = Math.max(cents(budget), payment);
      const topUp = Math.max(0, funding - cash);
      const freeBefore = cash;
      cash += topUp - payment;
      injected += topUp;

      const observations = path.slice(day + 1, day + terms.days + 1);
      const result = observations.length
        ? model.simulateDaily(quote, spot, budget, observations, undefined, observations.length) : null;
      const exit = result?.exit;
      const status = result?.koDay ? 'KO' :
        observations.length === terms.days ? 'Maturity' : 'Open';
      const acquired = exit?.shares ?? 0;
      const spent = cents(exit?.spent ?? 0);
      const release = cents(exit?.refunded ?? 0);
      const inTransit = status === 'KO' && pending[index];
      shares += acquired;
      cost += spent;
      reserved = status === 'Open' ? payment - spent : 0;
      if (status === 'KO') {
        kos++;
        day += result.koDay;
        if (inTransit) awaitingCash += release;
        else {
          settled += acquired;
          cash += release;
        }
      } else if (status === 'Maturity') {
        cash += release;
        settled += acquired;
      }
      legs.push({
        quote, spot, entryDay: status === 'KO' ? day - result.koDay : day,
        terms, payment, funding, freeBefore, topUp, status,
        endDay: status === 'KO' ? day : day + observations.length, mark: exit?.price ?? spot,
        acquired, spent, release, inTransit, shares, settled, cash, awaitingCash,
        eligibleShares: Math.max(0, settled - unavailableShares)
      });
      if (status !== 'KO') break;
    }

    const mark = path.at(-1);
    const value = shares * cents(mark);
    return {legs, shares, settled, kos, cost, cash, injected, awaitingCash, reserved, mark, value,
      gain: value - cost};
  }

  function decumulatorGate(lastKo) {
    if (!lastKo) return {eligible: false, shares: 0, needed: 0, value: 0, shortfall: decuMinimum};
    const {mark, eligibleShares: shares} = lastKo;
    const spotCents = cents(mark);
    const needed = Math.ceil(decuMinimum / spotCents);
    const value = shares * spotCents;
    return {eligible: shares >= needed, shares, needed, value, shortfall: Math.max(0, decuMinimum - value)};
  }

  const api = {makePath, evaluate, decumulatorGate, minimumCapital, defaultQuoteIds};
  root.AccumulatorRolloverModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
