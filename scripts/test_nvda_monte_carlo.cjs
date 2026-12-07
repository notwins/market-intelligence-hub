const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const tools = path.join(__dirname, '../site/tools');
const core = require(path.join(tools, 'nvda-monte-carlo-core.js'));
const messages = [];
const sandbox = vm.createContext({
  self: { postMessage: message => messages.push(structuredClone(message)) },
  importScripts(...urls) {
    for (const url of urls) loadScript(url.split('?')[0]);
  }
});

function loadScript(file) {
  vm.runInContext(fs.readFileSync(path.join(tools, file), 'utf8'), sandbox, { filename: file });
}

loadScript('nvda-monte-carlo-worker.js');
const { defaults, run, specs } = vm.runInContext('({ defaults, run, specs })', sandbox);
const configured = structuredClone(specs);
const parameters = { ...defaults(), cashRate: 0 };
const selectedIds = ['accPlain110', 'accPlain120', 'dca180', 'hold'];
const benchmarkId = 'dca180';
const flat = days => Array(days + 1).fill(150);
const earlyKo = flat(252);
earlyKo[1] = 165;
const scenarios = [
  { id: 'flat', label: 'Flat', prices: flat(252) },
  { id: 'early', label: 'First-day touch', prices: earlyKo }
];
const settings = { spot: 150, steps: 252, drift: 0, volatility: 0, seed: 42, paths: 4 };

function workerRun(overrides = {}) {
  messages.length = 0;
  sandbox.self.onmessage({ data: structuredClone({
    configured, parameters, selectedIds, benchmarkId, settings, scenarios: [], generate: true, sensitivity: false,
    ...overrides
  }) });
  const result = messages.at(-1);
  assert.equal(result?.type, 'result', result?.message);
  const progress = messages.slice(0, -1);
  assert.equal(progress[0].completed, 0);
  assert.equal(progress.at(-1).completed, progress.at(-1).total);
  progress.forEach((update, index) => {
    assert.equal(update.type, 'progress');
    assert.equal(update.total, progress[0].total);
    assert.ok(update.completed >= (progress[index - 1]?.completed ?? 0));
  });
  return result;
}

const strategy = id => configured.find(spec => spec.id === id);
const summary = (result, id) => result.summary.find(row => row.id === id);
const result = workerRun({ scenarios });
const [flatOutcome, earlyOutcome] = result.scenarios;
assert.equal(flatOutcome.outcomes.accPlain110.pnl, 33300);
assert.equal(flatOutcome.outcomes.accPlain110.terminalShares, 2220);
assert.equal(flatOutcome.outcomes.accPlain110.knockoutDay, null);
assert.equal(earlyOutcome.endingPrice, flatOutcome.endingPrice);
assert.equal(earlyOutcome.outcomes.accPlain110.pnl, 5550);
assert.equal(earlyOutcome.outcomes.accPlain110.knockoutDay, 1);
assert.equal(earlyOutcome.outcomes.accPlain120.pnl, 33300);
assert.equal(earlyOutcome.outcomes.accPlain120.knockoutDay, null);
for (const [index, scenario] of scenarios.entries()) {
  for (const id of selectedIds) {
    const detailed = run(strategy(id), scenario.prices, parameters, true);
    assert.equal(result.scenarios[index].outcomes[id].pnl, detailed.snapshot.pnl);
  }
}

assert.deepEqual(result.generated, workerRun().generated);
for (const id of selectedIds) {
  assert.equal(summary(result.generated, id).pathCount, settings.paths);
  assert.equal(summary(result.generated, id).pairedCount, settings.paths);
}
const flatAccumulator = summary(result.generated, 'accPlain110');
assert.equal(flatAccumulator.medianPnl, 33300);
assert.equal(flatAccumulator.medianBenchmarkDifference, 33300);
assert.equal(flatAccumulator.outperformanceRate, 1);
assert.equal(flatAccumulator.fundingShortfallRate, 0);
assert.deepEqual(flatAccumulator.calculation.median, {
  lower: 1, upper: 2, lowValue: 33300, highValue: 33300, weight: 0.5
});
assert.equal(flatAccumulator.calculation.benchmarkWins, settings.paths);
assert.equal(flatAccumulator.calculation.tail.tailWeight, 0.2);
assert.equal(flatAccumulator.calculation.tail.value, 33300);
assert.equal(summary(result.generated, 'hold').fundingShortfallRate, null);
assert.equal(result.generated.regimes.find(regime => regime.id === 'range').count, settings.paths);
assert.deepEqual(result.generated.examples[0].prices, flat(252));

const variable = { ...settings, steps: 21, volatility: 0.3, jumpDays: [8], jumpVolatility: 0.05 };
const seeded = workerRun({ settings: variable }).generated;
assert.deepEqual(seeded, workerRun({ settings: variable }).generated);
const example = seeded.examples[0];
assert.deepEqual(example.prices, core.generatePath(variable, example.pathIndex));
assert.notDeepEqual(example.prices, core.generatePath({ ...variable, seed: 43 }, example.pathIndex));
assert.equal(example.features.maxDrawdown,
  1 - example.prices[example.features.drawdownTroughDay] / example.prices[example.features.drawdownPeakDay]);

const funded = workerRun({ parameters: { ...parameters, capital: 100000 }, scenarios });
assert.equal(funded.scenarios[0].outcomes.accPlain110.fundingShortfall, true);
assert.equal(summary(funded.generated, 'accPlain110').fundingShortfallRate, 1);

const shorterScenario = { id: 'half-year', label: 'Six months', prices: flat(126) };
const shorter = workerRun({ generate: false, scenarios: [shorterScenario], sensitivity: true });
const shorterDirect = run(strategy('accPlain110'), shorterScenario.prices, parameters).snapshot;
assert.equal(shorter.generated, null);
assert.deepEqual(shorter.assumptions, []);
assert.ok(shorterDirect.rawMark < 0);
assert.ok(shorterDirect.entryAdjustment > 0);
assert.equal(shorterDirect.mark, shorterDirect.rawMark + shorterDirect.entryAdjustment);
const shorterOutcome = shorter.scenarios[0].outcomes.accPlain110;
assert.equal(shorterOutcome.pnl, shorterDirect.pnl);
assert.equal(shorterOutcome.valuation.nav, shorterDirect.nav);
assert.equal(shorterOutcome.valuation.mark, shorterDirect.mark);

const sensitivity = workerRun({ settings: variable, sensitivity: true });
assert.equal(sensitivity.assumptions.length, 9);
const center = sensitivity.assumptions.find(cell => cell.drift === variable.drift && cell.volatility === variable.volatility);
assert.equal(center.paths, settings.paths);
assert.deepEqual(center.summary.map(row => row.id), ['accPlain110', 'accPlain120', 'dca180']);
assert.equal(summary(center, 'accPlain110').medianPnl, summary(sensitivity.generated, 'accPlain110').medianPnl);
assert.equal(summary(center, 'accPlain120').outperformanceRate, summary(sensitivity.generated, 'accPlain120').outperformanceRate);

const newAccumulators = ['accPlain115', 'accComplex115', 'accRetrace115'];
const knockout115 = flat(252);
knockout115[1] = 172.5;
const with115 = workerRun({
  selectedIds: [...newAccumulators, benchmarkId],
  settings: { ...settings, barriers: [165, 172.5, 180] },
  scenarios: [{ id: 'ko115', label: 'First-day 115% touch', prices: knockout115 }]
});
assert.deepEqual(with115.generated.settings.barriers, [165, 172.5, 180]);
assert.equal(with115.scenarios[0].outcomes.accPlain115.terminalShares, 196);
assert.equal(with115.scenarios[0].outcomes.accPlain115.pnl, 4410);
for (const id of newAccumulators) {
  const outcome = with115.scenarios[0].outcomes[id];
  assert.equal(outcome.knockoutDay, 1);
  assert.equal(outcome.pnl, run(strategy(id), knockout115, parameters).snapshot.pnl);
  assert.equal(summary(with115.generated, id).pathCount, settings.paths);
}

console.log('NVDA Monte Carlo worker and dashboard payoff regression checks passed.');
