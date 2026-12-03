// Replay the Game Plan's two Normal notes against the same eligible daily closes.
(function (root) {
  'use strict';
  const model = root.AccumulatorModel;

  function pricePath(quote, checkpoints, months) {
    const monthsPerStep = months / (checkpoints.length - 1);
    const monthlyCloses = [];
    for (let step = 1; step < checkpoints.length; step++) {
      const from = checkpoints[step - 1];
      const to = checkpoints[step];
      for (let month = 1; month <= monthsPerStep; month++) {
        monthlyCloses.push(from + (to - from) * month / monthsPerStep);
      }
    }
    const {monthEnds} = model.observationSchedule(quote);
    const lastDay = monthEnds[months - 1];
    const tenorCloses = monthlyCloses.concat(Array(quote.months - months).fill(checkpoints.at(-1)));
    return {
      start: checkpoints[0],
      closes: model.monthlyPath(quote, checkpoints[0], tenorCloses).slice(0, lastDay),
      rollDays: checkpoints.slice(1, -1).map((_, i) => monthEnds[(i + 1) * monthsPerStep - 1])
    };
  }

  function replay(quote, path, target, timing) {
    const legs = [];
    let entryDay = 0;
    while (entryDay < path.closes.length && legs.length < path.rollDays.length + 1) {
      const entry = entryDay ? path.closes[entryDay - 1] : path.start;
      // A roll can be priced at this close. Its first observation is the following session.
      const fixings = path.closes.slice(entryDay);
      const sim = model.simulateDaily(quote, entry, target, fixings, undefined, fixings.length);
      const koDay = sim.koDay ? entryDay + sim.koDay : null;
      legs.push({
        entryDay, entry, strike: sim.strike, barrier: sim.ko, koDay,
        fixing: koDay ? sim.exit.price : null, payment: sim.payment,
        shares: sim.end.shares, costCents: Math.round(sim.end.spent * 100)
      });
      if (koDay === null) break;
      entryDay = timing === 'ko' ? koDay :
        (path.rollDays.find(day => day >= koDay) ?? path.closes.length);
    }
    const shares = legs.reduce((sum, leg) => sum + leg.shares, 0);
    const costCents = legs.reduce((sum, leg) => sum + leg.costCents, 0);
    const markCents = Math.round(path.closes.at(-1) * 100);
    return {legs, shares, costCents, profitCents: shares * markCents - costCents,
      kos: legs.filter(leg => leg.koDay !== null).length};
  }

  function compare(quotes, checkpoints, target, timing) {
    return [3, 6].map(months => {
      const path = pricePath(quotes[0], checkpoints, months);
      return {months, results: quotes.map(quote => replay(quote, path, target, timing))};
    });
  }

  root.AccumulatorRally = {compare};
  if (typeof module === 'object' && module.exports) module.exports = root.AccumulatorRally;
})(globalThis);
