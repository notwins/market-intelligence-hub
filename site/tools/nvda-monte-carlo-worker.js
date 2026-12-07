'use strict';

importScripts(
  'nvda-paired-strategies.js?v=20261207-accu-list',
  'nvda-strategy-model.js?v=20261208-entry-math',
  'nvda-strategy-parameters.js?v=20261207-accu-list',
  'nvda-monte-carlo-core.js?v=20261208-entry-math'
);

const isAccumulator = spec => spec.type === 'acc' || spec.type === 'pair';
const hasKnockout = spec => isAccumulator(spec) || spec.type === 'dec';
const hasTicketFunding = spec => hasKnockout(spec) || spec.type === 'put' || spec.type === 'call';
const comparisonTolerance = 0.005;

function evaluatePath(prices, selected, parameters, showCalculation = false) {
  return Object.fromEntries(selected.map(spec => {
    const end = run(spec, prices, parameters, false, true).snapshot;
    return [spec.id, {
      pnl: end.pnl,
      terminalShares: end.shares,
      fundingShortfall: hasTicketFunding(spec) ? end.fundingBlocked : undefined,
      knockoutDay: hasKnockout(spec) ? end.firstKO : undefined,
      ...(showCalculation && {valuation:end})
    }];
  }));
}

function sensitivityGrid(settings, selected, benchmarkId) {
  const accumulators = selected.filter(spec => isAccumulator(spec) || spec.id === benchmarkId);
  if (!accumulators.some(spec => spec.id !== benchmarkId && isAccumulator(spec))) return [];
  const boundedValues = (center, min, max) => {
    const bound = value => Math.max(min, Math.min(max, value));
    const rounded = value => Number(value.toFixed(10));
    return [...new Set([-0.15, 0, 0.15].map(delta => rounded(bound(center + delta))))];
  };
  const drifts = boundedValues(settings.drift, -0.99, 3);
  const volatilities = boundedValues(settings.volatility, 0, 2);
  return drifts.flatMap(drift => volatilities.map(volatility => ({
    selected: accumulators,
    settings: {...settings, drift, volatility, paths: Math.min(settings.paths, 200)}
  })));
}

self.onmessage = ({data}) => {
  try {
    const {parameters, configured, selectedIds, benchmarkId, settings, scenarios, generate, sensitivity} = data;
    specs.splice(0, specs.length, ...configured);
    const selected = selectedIds.map(id => {
      const spec = specs.find(item => item.id === id);
      if (!spec) throw new Error('A selected strategy is no longer available.');
      return spec;
    });
    const runs = sensitivity && generate ? sensitivityGrid(settings, selected, benchmarkId) : [];
    const total = scenarios.length + (generate ? settings.paths : 0) + runs.reduce((sum, cell) => sum + cell.settings.paths, 0);
    let completed = 0;
    const progress = phase => self.postMessage({type:'progress', completed, total, phase});
    const monteCarlo = (input, rows, maxExamples, phase) => {
      const runner = NvdaMonteCarlo.createRun(input, path => evaluatePath(path, rows, parameters), {
        strategyIds: rows.map(row => row.id), benchmarkId, maxExamples, comparisonTolerance
      });
      let status;
      let previous = 0;
      do {
        status = runner.step(10);
        completed += status.processed - previous;
        previous = status.processed;
        progress(phase);
      } while (!status.done);
      return runner.result();
    };
    progress('Preparing paths');
    const scenarioResults = scenarios.map(({id, label, prices}) => {
      const outcomes = evaluatePath(prices, selected, parameters, true);
      completed++;
      progress('Testing dashboard scenarios');
      return {id, label, endingPrice:prices.at(-1), outcomes};
    });
    const generated = generate ? monteCarlo(settings, selected, 6, 'Simulating daily paths') : null;
    const assumptions = runs.map((cell, index) => {
      const result = monteCarlo(cell.settings, cell.selected, 0, 'Testing assumption cell '+(index+1)+' of '+runs.length);
      return {drift:cell.settings.drift, volatility:cell.settings.volatility, paths:cell.settings.paths, summary:result.summary};
    });
    self.postMessage({type:'result', generated, assumptions, scenarios:scenarioResults});
  } catch (error) {
    self.postMessage({type:'error', message:error.message});
  }
};
