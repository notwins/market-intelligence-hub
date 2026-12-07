(function (root) {
  'use strict';

  const REGIMES = [
    { id: 'range', label: 'Mostly in range', description: 'At least 80% of closes and the final close are inside the common range, including its boundaries, after the reversal and directional rules are applied.' },
    { id: 'rally', label: 'Rally', description: 'The final close is above the common range after the reversal rules are applied.' },
    { id: 'rally-reversal', label: 'Rally then reversal', description: 'A close touched the upper range boundary, the final close is below that boundary, and either it finished at or below entry or it touched the lower boundary after its first upper touch.' },
    { id: 'dip-recovery', label: 'Sell-off then recovery', description: 'A close touched the lower range boundary, and the final close recovered to at least the entry price, after the rally-then-reversal rule is applied.' },
    { id: 'selloff', label: 'Sell-off', description: 'The final close is below the common range after the reversal rules are applied.' },
    { id: 'mixed', label: 'Mixed path', description: 'The path meets none of the other regime definitions.' }
  ];

  function boundedNumber(value, fallback, minimum, maximum, name, integer = false) {
    const number = value ?? fallback;
    if (!Number.isFinite(number) || number < minimum || number > maximum || (integer && !Number.isInteger(number))) {
      throw new RangeError(`${name} must be ${integer ? 'an integer' : 'a number'} between ${minimum} and ${maximum}.`);
    }
    return number;
  }

  function normalizeSettings(input = {}) {
    const spot = boundedNumber(input.spot, 150, Number.EPSILON, 1e9, 'Starting spot');
    const steps = boundedNumber(input.steps, 252, 1, 2520, 'Observation days', true);
    const strike = boundedNumber(input.strike, scaledSpot(spot, 0.9), Number.EPSILON, 1e9, 'Strike');
    const barriers = input.barriers ?? [scaledSpot(spot, 1.1), scaledSpot(spot, 1.2)];
    if (!Array.isArray(barriers) || barriers.some(barrier => !Number.isFinite(barrier) || barrier <= 0)) {
      throw new RangeError('Every knock-out barrier must be positive.');
    }
    const jumpDays = input.jumpDays ?? [];
    if (!Array.isArray(jumpDays) || jumpDays.some(day => !Number.isInteger(day) || day < 1 || day > steps)) {
      throw new RangeError('Jump days must be integers within the simulation horizon.');
    }
    return {
      spot,
      steps,
      strike,
      barriers: [...new Set(barriers)].sort((a, b) => a - b),
      jumpDays: [...new Set(jumpDays)].sort((a, b) => a - b),
      jumpVolatility: boundedNumber(input.jumpVolatility, 0, 0, 1, 'Jump volatility'),
      paths: boundedNumber(input.paths, 1000, 1, 100000, 'Simulation paths', true),
      tradingDaysPerYear: boundedNumber(input.tradingDaysPerYear, 252, 1, 366, 'Trading days per year', true),
      drift: boundedNumber(input.drift, 0, -1 + Number.EPSILON, 3, 'Annual expected price return'),
      volatility: boundedNumber(input.volatility, 0.5, 0, 3, 'Annual volatility'),
      seed: boundedNumber(input.seed, 42, 0, 4294967295, 'Seed', true),
      rangeMove: boundedNumber(input.rangeMove, 0.1, Number.EPSILON, 0.99, 'Regime range threshold')
    };
  }

  function scaledSpot(spot, multiplier) {
    // Suppress binary floating-point noise when deriving a price threshold.
    return Number((spot * multiplier).toPrecision(15));
  }

  function referenceRange(settings) {
    return {
      lower: scaledSpot(settings.spot, 1 - settings.rangeMove),
      upper: scaledSpot(settings.spot, 1 + settings.rangeMove),
      minimumCloseShare: 0.8
    };
  }

  function normalGenerator(seed) {
    let state = seed >>> 0;
    let spare;

    function uniform() {
      state = (state + 0x6D2B79F5) | 0;
      let value = Math.imul(state ^ (state >>> 15), state | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    }

    return () => {
      if (spare !== undefined) {
        const value = spare;
        spare = undefined;
        return value;
      }
      const radius = Math.sqrt(-2 * Math.log(1 - uniform()));
      const angle = 2 * Math.PI * uniform();
      spare = radius * Math.sin(angle);
      return radius * Math.cos(angle);
    };
  }

  function makePathGenerator(settings) {
    const { spot, seed, steps, tradingDaysPerYear, drift, volatility, jumpDays, jumpVolatility } = settings;
    const dailyDrift = (Math.log1p(drift) - 0.5 * volatility ** 2) / tradingDaysPerYear;
    const dailyVolatility = volatility / Math.sqrt(tradingDaysPerYear);
    const jumpCorrection = -0.5 * jumpVolatility ** 2;
    const jumps = new Set(jumpDays);
    return pathIndex => {
      // Use a separate stream for each path so it can be replayed independently.
      const streamSeed = seed ^ Math.imul(pathIndex + 1, 0x9E3779B9);
      const normal = normalGenerator(streamSeed);
      const jumpNormal = normalGenerator(streamSeed ^ 0xA511E9B3);
      const prices = new Array(steps + 1);
      let accumulatedShock = 0;
      prices[0] = spot;
      for (let day = 1; day <= steps; day += 1) {
        accumulatedShock += dailyVolatility * normal();
        if (jumpVolatility > 0 && jumps.has(day)) {
          accumulatedShock += jumpCorrection + jumpVolatility * jumpNormal();
        }
        prices[day] = spot * Math.exp(day * dailyDrift + accumulatedShock);
        if (!Number.isFinite(prices[day]) || prices[day] <= 0) {
          throw new RangeError('The model produced a price outside its numerical range. Reduce the horizon or volatility.');
        }
      }
      return prices;
    };
  }

  function generatePath(input, pathIndex = 0) {
    boundedNumber(pathIndex, 0, 0, 99999, 'Path index', true);
    return makePathGenerator(normalizeSettings(input))(pathIndex);
  }

  function classifyRegime(terminalPrice, spot, range, rangeCloseShare, firstLowerDay, firstUpperDay) {
    const { lower, upper, minimumCloseShare } = range;
    if (firstUpperDay !== null && terminalPrice < upper && (terminalPrice <= spot || (firstLowerDay !== null && firstUpperDay < firstLowerDay))) {
      return 'rally-reversal';
    }
    if (firstLowerDay !== null && terminalPrice >= spot) return 'dip-recovery';
    if (terminalPrice < lower) return 'selloff';
    if (terminalPrice > upper) return 'rally';
    if (rangeCloseShare >= minimumCloseShare) return 'range';
    return 'mixed';
  }

  function makePathInspector(settings) {
    const { spot, strike, barriers } = settings;
    const range = referenceRange(settings);
    const { lower, upper } = range;
    return prices => {
      let minimumPrice = spot;
      let maximumPrice = spot;
      let peakDay = 0;
      let maxDrawdown = 0;
      let drawdownPeakDay = 0;
      let drawdownTroughDay = 0;
      let firstLowerDay = null;
      let firstUpperDay = null;
      let belowStrikeDays = 0;
      let rangeCloseDays = 0;
      const barrierStats = barriers.map(barrier => ({ barrier, firstTouchDay: null, inBandDays: barrier > strike ? 0 : null }));
      for (let day = 1; day < prices.length; day += 1) {
        const price = prices[day];
        minimumPrice = Math.min(minimumPrice, price);
        if (price > maximumPrice) {
          maximumPrice = price;
          peakDay = day;
        }
        const drawdown = 1 - price / maximumPrice;
        if (drawdown > maxDrawdown) {
          maxDrawdown = drawdown;
          drawdownPeakDay = peakDay;
          drawdownTroughDay = day;
        }
        if (firstLowerDay === null && price <= lower) firstLowerDay = day;
        if (firstUpperDay === null && price >= upper) firstUpperDay = day;
        if (price >= lower && price <= upper) rangeCloseDays += 1;
        if (price < strike) belowStrikeDays += 1;
        for (const item of barrierStats) {
          if (price >= item.barrier && item.firstTouchDay === null) item.firstTouchDay = day;
          if (item.inBandDays !== null && price >= strike && price < item.barrier) item.inBandDays += 1;
        }
      }
      const terminalPrice = prices[prices.length - 1];
      const rangeCloseShare = rangeCloseDays / (prices.length - 1);
      return {
        regimeId: classifyRegime(terminalPrice, spot, range, rangeCloseShare, firstLowerDay, firstUpperDay),
        minPrice: minimumPrice,
        maxPrice: maximumPrice,
        terminalPrice,
        terminalReturn: terminalPrice / spot - 1,
        maxDrawdown,
        drawdownPeakDay,
        drawdownTroughDay,
        firstLowerDay,
        firstUpperDay,
        rangeCloseDays,
        rangeCloseShare,
        belowStrikeDays,
        barriers: barrierStats
      };
    };
  }

  function describePath(prices, input = {}) {
    if (!Array.isArray(prices) || prices.length < 2 || !(prices[0] > 0) || prices.some(price => !Number.isFinite(price) || price < 0)) {
      throw new RangeError('A path must start at a positive price and contain at least one subsequent nonnegative price.');
    }
    const { strike, barriers, rangeMove } = input;
    return makePathInspector(normalizeSettings({ strike, barriers, rangeMove, spot: prices[0], steps: prices.length - 1 }))(prices);
  }

  function normalizeOutcome(raw, strategyId) {
    if (raw === null) return null;
    const result = typeof raw === 'number' ? { pnl: raw } : raw;
    if (!result || !Number.isFinite(result.pnl)) {
      throw new TypeError(`Strategy ${strategyId} must return finite P&L or an explicit null outcome.`);
    }
    const fundingShortfall = result.fundingShortfall;
    if (fundingShortfall !== undefined && typeof fundingShortfall !== 'boolean' && (!Number.isFinite(fundingShortfall) || fundingShortfall < 0)) {
      throw new TypeError(`Strategy ${strategyId} must return a nonnegative funding shortfall or a boolean.`);
    }
    const knockoutDay = result.knockoutDay;
    if (knockoutDay !== undefined && knockoutDay !== null && (!Number.isFinite(knockoutDay) || knockoutDay < 0)) {
      throw new TypeError(`Strategy ${strategyId} must return a nonnegative knock-out day or null.`);
    }
    return {
      pnl: result.pnl,
      fundingShortfall,
      knockoutDay,
      terminalShares: Number.isFinite(result.terminalShares) ? result.terminalShares : undefined
    };
  }

  function newStatistics(name) {
    return {
      id: name,
      pnls: [],
      benchmarkDiffs: [],
      pnlTotal: 0,
      wins: 0,
      nonnegative: 0,
      benchmarkWins: 0,
      benchmarkTies: 0,
      totalRank: 0,
      outrightBest: 0,
      tiedBest: 0,
      fundingObserved: 0,
      fundingShortfalls: 0,
      maxFundingShortfall: null,
      knockoutObserved: 0,
      knockouts: 0,
      knockoutTotalDay: 0,
      sharesObserved: 0,
      terminalShares: 0
    };
  }

  function addStatistics(stats, outcome, bestCount, rank, benchmarkPnl, tolerance) {
    const { pnl, fundingShortfall, knockoutDay, terminalShares } = outcome;
    stats.pnls.push(pnl);
    stats.pnlTotal += pnl;
    if (pnl > 0) stats.wins += 1;
    if (pnl >= 0) stats.nonnegative += 1;
    stats.totalRank += rank;
    if (rank === 1) {
      if (bestCount === 1) stats.outrightBest += 1;
      else stats.tiedBest += 1;
    }
    if (benchmarkPnl !== null) {
      const difference = pnl - benchmarkPnl;
      stats.benchmarkDiffs.push(difference);
      if (difference > tolerance) stats.benchmarkWins += 1;
      if (Math.abs(difference) <= tolerance) stats.benchmarkTies += 1;
    }
    if (fundingShortfall !== undefined) {
      stats.fundingObserved += 1;
      if (fundingShortfall) stats.fundingShortfalls += 1;
      if (typeof fundingShortfall === 'number') {
        stats.maxFundingShortfall = Math.max(stats.maxFundingShortfall ?? 0, fundingShortfall);
      }
    }
    if (knockoutDay !== undefined) {
      stats.knockoutObserved += 1;
      if (knockoutDay !== null) {
        stats.knockouts += 1;
        stats.knockoutTotalDay += knockoutDay;
      }
    }
    if (terminalShares !== undefined) {
      stats.sharesObserved += 1;
      stats.terminalShares += terminalShares;
    }
  }

  function proportional(count, total) {
    return total ? count / total : null;
  }

  function quantileInputs(sorted, fraction) {
    if (!sorted.length) return null;
    const index = (sorted.length - 1) * fraction;
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    return {lower, upper, lowValue:sorted[lower], highValue:sorted[upper], weight:index-lower};
  }

  function quantileValue(inputs) {
    return inputs && inputs.lowValue + (inputs.highValue-inputs.lowValue)*inputs.weight;
  }

  function averageWorstTail(sorted, fraction) {
    if (!sorted.length) return null;
    const tailWeight = sorted.length * fraction;
    const fullObservations = Math.floor(tailWeight);
    let total = 0;
    for (let i = 0; i < fullObservations; i += 1) total += sorted[i];
    total += sorted[fullObservations] * (tailWeight - fullObservations);
    return {value:total/tailWeight, total, tailWeight, fullObservations, partialWeight:tailWeight-fullObservations};
  }

  function summarize(stats, pathCount) {
    const pnls = stats.pnls.sort((a, b) => a - b);
    const benchmarkDiffs = stats.benchmarkDiffs.sort((a, b) => a - b);
    const validCount = pnls.length;
    const pairedCount = benchmarkDiffs.length;
    const median = quantileInputs(pnls, 0.5);
    const edge = quantileInputs(benchmarkDiffs, 0.5);
    const tail = averageWorstTail(pnls, 0.05);
    return {
      id: stats.id,
      pathCount,
      validCount,
      nonnegativeCount: stats.nonnegative,
      meanPnl: proportional(stats.pnlTotal, validCount),
      medianPnl: quantileValue(median),
      p05Pnl: quantileValue(quantileInputs(pnls, 0.05)),
      p95Pnl: quantileValue(quantileInputs(pnls, 0.95)),
      expectedShortfallPnl: tail?.value ?? null,
      winRate: proportional(stats.wins, validCount),
      nonnegativeRate: proportional(stats.nonnegative, validCount),
      lossRate: proportional(validCount - stats.nonnegative, validCount),
      pairedCount,
      medianBenchmarkDifference: quantileValue(edge),
      outperformanceRate: proportional(stats.benchmarkWins, pairedCount),
      benchmarkTieRate: proportional(stats.benchmarkTies, pairedCount),
      meanRank: proportional(stats.totalRank, validCount),
      bestCount: stats.outrightBest + stats.tiedBest,
      outrightBestRate: proportional(stats.outrightBest, validCount),
      tiedBestRate: proportional(stats.tiedBest, validCount),
      bestRate: proportional(stats.outrightBest + stats.tiedBest, validCount),
      fundingObservedCount: stats.fundingObserved,
      fundingShortfallRate: proportional(stats.fundingShortfalls, stats.fundingObserved),
      maxFundingShortfall: stats.maxFundingShortfall,
      knockoutObservedCount: stats.knockoutObserved,
      knockoutRate: proportional(stats.knockouts, stats.knockoutObserved),
      meanKnockoutDay: proportional(stats.knockoutTotalDay, stats.knockouts),
      meanTerminalShares: proportional(stats.terminalShares, stats.sharesObserved),
      calculation: {
        median, edge, tail, totalRank:stats.totalRank, benchmarkWins:stats.benchmarkWins,
        fundingShortfalls:stats.fundingShortfalls, knockouts:stats.knockouts
      }
    };
  }

  function createRun(input, simulate, options = {}) {
    if (typeof simulate !== 'function') throw new TypeError('A strategy simulator callback is required.');
    const settings = normalizeSettings(input);
    const nextPath = makePathGenerator(settings);
    const inspect = makePathInspector(settings);
    const benchmarkId = options.benchmarkId ?? null;
    const tolerance = boundedNumber(options.comparisonTolerance, 1e-7, 0, 1, 'Comparison tolerance');
    const maxExamples = boundedNumber(options.maxExamples, REGIMES.length, 0, REGIMES.length, 'Retained examples', true);
    const regimes = new Map(REGIMES.map(regime => [regime.id, { ...regime, count: 0, statistics: null }]));
    const examples = new Map();
    let strategyIds = options.strategyIds ? [...options.strategyIds] : null;
    let overall;
    let processed = 0;
    let report;

    function recordPath(pathIndex) {
      const prices = nextPath(pathIndex);
      const features = inspect(prices);
      const context = { pathIndex, features, settings };
      const data = simulate(prices, context);
      if (!data || typeof data !== 'object') throw new TypeError('The simulator must return outcomes by strategy ID.');
      if (!overall) {
        strategyIds ??= Object.keys(data);
        if (!strategyIds.length || new Set(strategyIds).size !== strategyIds.length) {
          throw new TypeError('Provide one or more distinct strategy IDs.');
        }
        if (benchmarkId !== null && !strategyIds.includes(benchmarkId)) {
          throw new TypeError('The benchmark must be included in the strategy IDs.');
        }
        overall = strategyIds.map(newStatistics);
      }

      const outcomes = strategyIds.map(id => normalizeOutcome(data[id], id));
      const eligiblePnls = outcomes.filter(outcome => outcome !== null).map(outcome => outcome.pnl);
      const bestPnl = eligiblePnls.reduce((best, pnl) => Math.max(best, pnl), -Infinity);
      const bestCount = eligiblePnls.filter(pnl => bestPnl - pnl <= tolerance).length;
      const benchmarkIndex = strategyIds.indexOf(benchmarkId);
      const benchmarkPnl = outcomes[benchmarkIndex]?.pnl ?? null;
      const regime = regimes.get(features.regimeId);
      regime.count += 1;
      regime.statistics ??= strategyIds.map(newStatistics);
      outcomes.forEach((outcome, index) => {
        if (outcome === null) return;
        const rank = 1 + eligiblePnls.reduce((count, pnl) => count + Number(pnl - outcome.pnl > tolerance), 0);
        addStatistics(overall[index], outcome, bestCount, rank, benchmarkPnl, tolerance);
        addStatistics(regime.statistics[index], outcome, bestCount, rank, benchmarkPnl, tolerance);
      });

      if (examples.size < maxExamples && !examples.has(regime.id)) {
        examples.set(regime.id, {
          id: pathIndex + 1,
          pathIndex,
          regimeId: regime.id,
          prices,
          features,
          outcomes: Object.fromEntries(strategyIds.map((id, index) => [id, outcomes[index]]))
        });
      }
    }

    return {
      step(batchSize = 1) {
        boundedNumber(batchSize, 1, 1, 100000, 'Batch size', true);
        const cutoff = Math.min(settings.paths, processed + batchSize);
        while (processed < cutoff) {
          recordPath(processed);
          processed += 1;
        }
        const progress = { processed, total: settings.paths, done: processed === settings.paths };
        options.onProgress?.(progress);
        return progress;
      },
      result() {
        if (processed !== settings.paths) throw new Error('Finish processing the paths before requesting results.');
        report ??= {
          settings,
          benchmarkId,
          regimeRange: referenceRange(settings),
          summary: overall.map(stats => summarize(stats, processed)),
          regimes: [...regimes.values()].map(({ id, label, description, count, statistics }) => ({
            id, label, description, count, summary: statistics?.map(stats => summarize(stats, count)) ?? []
          })),
          examples: [...examples.values()]
        };
        return report;
      }
    };
  }

  function run(input, simulate, options = {}) {
    const runner = createRun(input, simulate, options);
    const batchSize = options.onProgress ? 50 : 100000;
    let progress;
    do {
      progress = runner.step(batchSize);
    } while (!progress.done);
    return runner.result();
  }

  const api = { run, createRun, generatePath, describePath, normalizeSettings };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NvdaMonteCarlo = api;
})(typeof globalThis === 'object' ? globalThis : this);
