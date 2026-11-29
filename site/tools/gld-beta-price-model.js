(function (root) {
  'use strict';

  const scenarios = [
    {id: 'nvda-recover', name: 'Dip, then recover', description: 'Purchases continue through the dip. The recovery affects the value of the shares you bought.',
      prices: [90, 75, 90, 94, 96, 98, 95, 97, 99, 100, 101, 100]},
    {id: 'nvda-rally', name: 'Rally & knock-out', description: 'If the price reaches the knock-out level, purchases stop and unused funding is refunded.',
      prices: [110, 135, 130, 128, 127, 125, 130, 135, 137, 138, 139, 140]},
    {id: 'nvda-fall', name: 'Sustained decline', description: 'You keep buying at the strike even when the shares trade below it.',
      prices: [95, 88, 82, 78, 74, 72, 70, 68, 65, 62, 60, 55]}
  ];
  const paths = Object.fromEntries(scenarios.map(({id, prices}) => [id, prices]));

  function volatility(history) {
    const recent = history.slice(-253);
    const returns = [];
    for (let i = 1; i < recent.length; i++) {
      const [before, after] = [recent[i - 1], recent[i]];
      const gap = Date.parse(after.date) - Date.parse(before.date);
      if (gap > 0 && gap <= 7 * 86400000 && before.close > 0 && after.close > 0) {
        returns.push(Math.log(after.close / before.close));
      }
    }
    if (returns.length < 60) return null;
    const mean = returns.reduce((total, change) => total + change, 0) / returns.length;
    const variance = returns.reduce((total, change) => total + (change - mean) ** 2, 0) / (returns.length - 1);
    return {annualised: Math.sqrt(252 * variance), sessions: returns.length, date: recent.at(-1).date};
  }

  function cone(spot, annualised, month) {
    const step = 1.2815515655446004 * annualised * Math.sqrt(month / 12);
    return [spot * Math.exp(-step), spot * Math.exp(step)];
  }

  function dailyPoints(closes, monthEnds) {
    const points = [];
    let start = 0;
    for (const [month, end] of monthEnds.entries()) {
      for (let day = start + 1; day <= end; day++) {
        points.push([month + (day - start) / (end - start), closes[day - 1]]);
      }
      start = end;
    }
    return points;
  }

  const api = {scenarios, paths, volatility, cone, dailyPoints};
  root.GldBetaPriceModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
