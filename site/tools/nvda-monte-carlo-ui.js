'use strict';

(() => {
  const get = id => document.getElementById('mc-'+id);
  const form = get('form');
  const scope = get('scope');
  const mode = get('path-mode');
  const benchmark = get('benchmark');
  const status = get('status');
  const progress = get('progress');
  const dcaControl = {id:'mc-dca', type:'dca', n:null, name:'Monthly DCA · No price cap'};
  const accumulator = spec => spec.type === 'acc' || spec.type === 'pair';
  const isMoney = value => Number.isFinite(value);
  const money = value => isMoney(value) ? usd(value) : '—';
  const signed = value => isMoney(value) ? (value >= 0.5 ? '+' : '')+usd(value) : '—';
  const decimal = new Intl.NumberFormat('en-SG', {maximumFractionDigits:1});
  const percentage = value => isMoney(value) ? decimal.format(100*value)+'%' : '—';
  const displayPrice = value => 'US$'+new Intl.NumberFormat('en-SG', {maximumFractionDigits:2}).format(value);
  let worker = null;
  let directory = new Map();
  let listSignature = '';
  let completed = null;
  let submittedSignature = '';
  let outputSignature = '';

  function el(tag, content = '', className = '') {
    const node = document.createElement(tag);
    node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function mark(value) {
    return el('span', signed(value), value >= 0.5 ? 'mc-positive' : value < -0.5 ? 'mc-negative' : '');
  }

  function table(host, headings, rows, label) {
    const frame = el('div', '', 'mc-table-wrap');
    frame.tabIndex = 0;
    frame.setAttribute('role', 'region');
    frame.setAttribute('aria-label', label);
    const grid = el('table');
    const head = grid.createTHead().insertRow();
    for (const title of headings) {
      const cell = el('th');
      cell.scope = 'col';
      if (title instanceof Node) cell.append(title);
      else cell.textContent = title;
      head.append(cell);
    }
    const body = grid.createTBody();
    for (const row of rows) {
      const line = body.insertRow();
      if (row[0] instanceof Node && row[0].dataset.family) line.classList.add(row[0].dataset.family);
      row.forEach((value, index) => {
        const cell = el(index === 0 ? 'th' : 'td');
        if (index === 0) cell.scope = 'row';
        if (value instanceof Node) cell.append(value);
        else cell.textContent = value;
        line.append(cell);
      });
    }
    frame.append(grid);
    host.append(frame);
  }

  function strategyCell(id, context, suffix = '') {
    const label = el('span', context.name(id)+suffix);
    const code = context.code(id);
    if (code) label.append(' ', el('small', code, 'strategy-code'));
    const type = context.type(id);
    if (['acc','dec','pair'].includes(type)) label.dataset.family = family[type];
    return label;
  }

  function strategyIdentity(spec, p) {
    if (spec.id === dcaControl.id) return {name:spec.name, code:''};
    return {name:strategyName(spec, p), code:strategyCode(spec, p)};
  }

  function strategyLabel({name, code}) {
    return code ? name+' · '+code : name;
  }

  function refresh() {
    if (!state) return;
    const {p, months} = state;
    directory = new Map([[dcaControl.id, dcaControl], ...specs.map(spec => [spec.id, spec])]);
    const labels = [...directory].map(([id, spec]) => ({id, ...strategyIdentity(spec, p)}));
    const signature = JSON.stringify(labels);
    if (signature !== listSignature) {
      const previousBenchmark = benchmark.value || dcaControl.id;
      const previousCustom = new Map([...get('strategies').querySelectorAll('input')].map(input => [input.value, input.checked]));
      benchmark.replaceChildren(...labels.map(label => new Option(strategyLabel(label), label.id)));
      benchmark.value = directory.has(previousBenchmark) ? previousBenchmark : dcaControl.id;
      get('strategies').replaceChildren(...labels.map(({id, name, code}) => {
        const label = el('label');
        const input = el('input');
        input.type = 'checkbox';
        input.value = id;
        input.checked = previousCustom.get(id) ?? ['accPlain110','accPlain120','hold','c4'].includes(id);
        const title = el('span', name);
        if (code) title.append(' ', el('small', code, 'strategy-code'));
        label.append(input, title);
        return label;
      }));
      listSignature = signature;
    }
    const current = get('current-settings');
    const basis = p.tradeClose === null ? '' : ' · Trading-day close '+displayPrice(p.tradeClose);
    current.textContent = displayPrice(p.spot)+' entry reference'+basis+' · '+usd(p.capital)+' capital · '+months+'M / '+(months*D)+' trading days · '+p.iv+'% option IV · '+p.cashRate+'% cash carry';
    current.hidden = false;
    refreshMode();
    flagChanges();
  }

  function refreshMode() {
    get('custom').hidden = scope.value !== 'custom';
    const generated = get('generated');
    generated.hidden = generated.disabled = mode.value === 'scenarios';
  }

  function signatureOfSettings() {
    if (!state) return '';
    return JSON.stringify([
      state.p, state.months, [...directory.keys()],
      mode.value === 'generated' ? null : chartPaths,
      ...['path-mode','scope','benchmark','loss-budget','paths','seed','drift','volatility','jump-days','jump-volatility'].map(id => get(id).value),
      get('sensitivity').checked, [...get('strategies').querySelectorAll('input:checked')].map(input => input.value)
    ]);
  }

  function flagChanges() {
    if (worker || !completed) return;
    status.textContent = outputSignature === signatureOfSettings()
      ? completed.message
      : 'Results reflect the last run. Run again to apply the current settings.';
  }

  function activeIds() {
    if (scope.value === 'all') return [...directory.keys()];
    const chosen = scope.value === 'custom'
      ? [...get('strategies').querySelectorAll('input:checked')].map(input => input.value)
      : [...directory.values()].filter(spec => accumulator(spec) || ['hold','c4',dcaControl.id].includes(spec.id)).map(spec => spec.id);
    if (!chosen.length) throw new Error('Choose at least one strategy.');
    return [...new Set([...chosen, benchmark.value])];
  }

  function settingsForRun() {
    const {p, months} = state;
    const generate = mode.value !== 'scenarios';
    const selectedIds = activeIds();
    const steps = months*D;
    const text = get('jump-days').value.trim();
    const jumpDays = text && generate ? text.split(',').map(day => {
      const value = day.trim();
      if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > steps) {
        throw new Error('Enter comma-separated shock days from 1 to '+steps+'.');
      }
      return Number(value);
    }) : [];
    const jumpVolatility = get('jump-volatility').valueAsNumber/100;
    if (jumpDays.length && !(jumpVolatility > 0)) throw new Error('Set a positive one-day shock volatility for the selected days.');
    const {strike} = strategyTerms(directory.get('accPlain110'), p);
    const barriers = ['accPlain110','accPlain120'].map(id => p.spot*strategyTerms(directory.get(id), p).ko/100);
    return {
      parameters:p, configured:[...directory.values()], selectedIds, benchmarkId:benchmark.value, generate,
      sensitivity:generate && get('sensitivity').checked,
      settings:{
        spot:p.tradeClose ?? p.spot, steps, strike:p.spot*strike/100, barriers,
        paths:get('paths').valueAsNumber, seed:get('seed').valueAsNumber,
        drift:get('drift').valueAsNumber/100, volatility:get('volatility').valueAsNumber/100,
        jumpVolatility:jumpDays.length ? jumpVolatility : 0, jumpDays
      },
      scenarios:mode.value === 'generated' ? [] : pathKeys.map(id => ({id, label:pathShapes[id].label, prices:chartPaths[id]}))
    };
  }

  function running(on) {
    get('run').disabled = on;
    get('cancel').hidden = !on;
    progress.hidden = !on;
  }

  function stop() {
    worker?.terminate();
    worker = null;
    running(false);
  }

  function sortEdge(a, b) {
    return (b.medianBenchmarkDifference ?? -Infinity) - (a.medianBenchmarkDifference ?? -Infinity) ||
      (b.medianPnl ?? -Infinity) - (a.medianPnl ?? -Infinity);
  }

  function signal(row, budget) {
    const shortfall = row.fundingShortfallRate ?? 0;
    if (row.pathCount < 100) return 'Small sample';
    if (shortfall > 0) return 'Funding blocks';
    if (row.medianBenchmarkDifference <= 0 || row.outperformanceRate < 0.5) return 'Weak edge';
    if (budget === null) return 'Edge · set loss budget';
    if (row.expectedShortfallPnl < -budget) return 'Exceeds loss budget';
    return 'Passes screen';
  }

  function choose(rows, budget) {
    const ordered = [...rows].sort(sortEdge);
    const funded = ordered.filter(row => row.fundingShortfallRate === 0);
    return funded.find(row => signal(row, budget) === 'Passes screen') ??
      funded[0] ??
      ordered.sort((a,b) => a.fundingShortfallRate-b.fundingShortfallRate || sortEdge(a,b))[0];
  }

  function renderOverall(data, context) {
    const host = get('overall');
    host.append(el('h3', 'All generated paths'));
    host.append(el('p', 'Ranked by average P&L rank across paths. “Worst 5%” is average P&L in the lowest 5% of outcomes. A funding block means at least one attempted trade fell below its ticket minimum or available lot sizing.', 'sub'));
    const settings = data.settings;
    const assumptions = [
      settings.paths.toLocaleString('en-SG')+' paths', settings.steps+' trading days',
      percentage(settings.drift)+' expected annual price change', percentage(settings.volatility)+' annualised path volatility',
      'seed '+settings.seed, usd(context.capital)+' starting capital'
    ];
    if (settings.jumpDays.length) assumptions.push(percentage(settings.jumpVolatility)+' shock volatility on days '+settings.jumpDays.join(', '));
    host.append(el('p', assumptions.join(' · '), 'mc-current'));
    const rows = [...data.summary].sort((a,b) => a.meanRank-b.meanRank || sortEdge(a,b));
    table(host, ['Strategy','Avg rank','Median P&L','Median edge','Beats benchmark','Worst 5% P&L','Loss probability','Funding blocked','Primary KO'],
      rows.map(row => [
        strategyCell(row.id, context, row.id === data.benchmarkId ? ' (benchmark)' : ''), decimal.format(row.meanRank),
        mark(row.medianPnl), row.id === data.benchmarkId ? '—' : mark(row.medianBenchmarkDifference),
        row.id === data.benchmarkId ? '—' : percentage(row.outperformanceRate),
        mark(row.expectedShortfallPnl), percentage(row.lossRate), percentage(row.fundingShortfallRate), percentage(row.knockoutRate)
      ]), 'Ranking across generated paths');
  }

  function renderRegimes(data, context) {
    const host = get('regimes');
    const rows = data.summary.filter(row => context.isCandidate(row.id)).sort(sortEdge);
    if (!rows.length) return;
    host.append(el('h3', 'When does an accumulator work?'));
    const range = data.regimeRange;
    host.append(el('p', 'Paths share a '+displayPrice(range.lower)+' to '+displayPrice(range.upper)+' reference range (±10% from the starting close). These groups use the completed path. The actual KO and strike of each strategy drive its payout.', 'sub'));
    const picker = el('label', 'Accumulator to compare ');
    const selector = el('select');
    selector.setAttribute('aria-label', 'Accumulator to compare in each path group');
    selector.add(new Option('Best in each path group', 'best'));
    for (const row of rows) selector.add(new Option(context.label(row.id), row.id));
    picker.append(selector);
    const output = el('div');
    host.append(picker, output);
    function draw() {
      output.replaceChildren();
      const body = data.regimes.map(group => {
        const name = el('span', group.label);
        name.title = group.description;
        const groupRows = group.summary.filter(row => context.isCandidate(row.id));
        const row = selector.value === 'best' ? choose(groupRows, context.budget) : groupRows.find(item => item.id === selector.value);
        return [
          name, group.count.toLocaleString('en-SG')+' · '+percentage(group.count/data.settings.paths),
          row ? strategyCell(row.id, context) : '—', row ? mark(row.medianBenchmarkDifference) : '—',
          row ? percentage(row.outperformanceRate) : '—', row ? mark(row.expectedShortfallPnl) : '—',
          row ? percentage(row.fundingShortfallRate) : '—', row ? signal(row, context.budget) : 'No sampled paths'
        ];
      });
      table(output, ['Market path','Paths · share','Accumulator','Median edge','Beats benchmark','Worst 5% P&L','Funding blocked','Screen'], body, 'Accumulator results by completed market path');
    }
    selector.addEventListener('change', draw);
    draw();
    const definitions = el('details');
    definitions.append(el('summary', 'Market path definitions'));
    const list = el('ul');
    for (const group of data.regimes) list.append(el('li', group.label+' — '+group.description));
    definitions.append(list);
    host.append(definitions);
  }

  function renderVerdict(data, context) {
    const host = get('verdict');
    const all = data.summary.filter(row => context.isCandidate(row.id));
    if (!all.length) return;
    const row = choose(all, context.budget);
    const budgetText = context.budget === null ? 'Set a tail loss budget to run the full screen.' : 'Tail loss budget '+money(context.budget)+'.';
    host.append(el('h3', signal(row, context.budget)+' · '+context.label(row.id)));
    host.append(el('p', 'Against '+context.label(data.benchmarkId)+' across all generated paths, the median edge was '+signed(row.medianBenchmarkDifference)+', the win rate was '+percentage(row.outperformanceRate)+', and average worst-5% P&L was '+money(row.expectedShortfallPnl)+'. Funding blocks occurred on '+
      percentage(row.fundingShortfallRate)+' of paths. '+budgetText));
    host.append(el('p', 'The screen requires at least 100 paths, a positive median edge, at least 50% strict wins, zero modeled funding blocks, and a worst-5% average loss within the chosen budget.', 'sub'));
  }

  function renderSensitivity(cells, context) {
    if (!cells.length) return;
    const host = get('sensitivity-results');
    host.append(el('h3', 'Which starting assumptions favour an accumulator?'));
    host.append(el('p', 'Each cell tests '+cells[0].paths+' paths. Cells reuse the random draws so you can compare the effect of the inputs. These are hypothetical assumptions. Compare the edge and tail loss before relying on an apparent winner.', 'sub'));
    const returns = [...new Set(cells.map(cell => cell.drift))];
    const volatilities = [...new Set(cells.map(cell => cell.volatility))];
    const matrix = returns.map(drift => [
      percentage(drift),
      ...volatilities.map(volatility => {
        const cell = cells.find(item => item.drift === drift && item.volatility === volatility);
        const row = choose(cell.summary.filter(item => context.isCandidate(item.id)), context.budget);
        if (!row) return '—';
        const result = el('div', '', 'mc-grid-cell');
        const name = el('strong');
        name.append(strategyCell(row.id, context));
        result.append(
          name,
          mark(row.medianBenchmarkDifference),
          el('span', percentage(row.outperformanceRate)+' wins · tail '+money(row.expectedShortfallPnl)),
          el('span', signal(row, context.budget))
        );
        return result;
      })
    ]);
    table(host, ['Expected return ↓ / path volatility →', ...volatilities.map(percentage)], matrix, 'Expected return and path volatility sensitivity');
  }

  function renderScenarios(scenarios, context) {
    if (!scenarios.length) return;
    const host = get('scenarios');
    host.append(el('h3', 'Dashboard scenario replay'));
    host.append(el('p', 'These named paths use the current dashboard ending price, path seed and curve edits. The figures are terminal P&L in USD. Lower total rank is better. Named scenarios are excluded from generated probabilities.', 'sub'));
    const aggregate = context.ids.map(id => {
      let ranks = 0;
      let totalPnl = 0;
      for (const scenario of scenarios) {
        const {pnl} = scenario.outcomes[id];
        ranks += 1+Object.values(scenario.outcomes).filter(item => item.pnl-pnl > 0.005).length;
        totalPnl += pnl;
      }
      return {id, ranks, totalPnl};
    }).sort((a,b) => a.ranks-b.ranks || b.totalPnl-a.totalPnl);
    const headers = scenarios.map(scenario => {
      const name = el('span', scenario.label);
      name.append(el('span', displayPrice(scenario.endingPrice), 'mc-scenario-end'));
      return name;
    });
    table(host, ['Strategy', ...headers, 'Rank total'], aggregate.map(({id,ranks}) =>
      [strategyCell(id, context, id === context.benchmarkId ? ' (benchmark)' : ''), ...scenarios.map(scenario => mark(scenario.outcomes[id].pnl)), ranks]
    ), 'Named dashboard scenarios with ending prices');
  }

  function plot(canvas, example, settings) {
    const dimensions = canvas.getBoundingClientRect();
    const width = Math.max(250, dimensions.width);
    const height = Math.max(150, dimensions.height);
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(width*scale);
    canvas.height = Math.round(height*scale);
    const c = canvas.getContext('2d');
    c.scale(scale, scale);
    const left = 59, right = 15, top = 14, bottom = 27;
    const levels = [settings.strike, ...settings.barriers];
    const low = Math.min(...levels, ...example.prices);
    const high = Math.max(...levels, ...example.prices);
    const margin = Math.max(1, (high-low)*0.08);
    const x = index => left+index*(width-left-right)/(example.prices.length-1);
    const y = value => top+(high+margin-value)*(height-top-bottom)/(high-low+2*margin);
    c.font = '11px system-ui';
    c.fillStyle = '#475569';
    c.strokeStyle = '#64748b';
    c.setLineDash([4,4]);
    for (const value of new Set(levels)) {
      c.beginPath();
      c.moveTo(left, y(value));
      c.lineTo(width-right, y(value));
      c.stroke();
      c.fillText('$'+decimal.format(value), 3, y(value)+3);
    }
    c.setLineDash([]);
    c.strokeStyle = '#5b21b6';
    c.lineWidth = 2;
    c.beginPath();
    example.prices.forEach((price, index) => index ? c.lineTo(x(index), y(price)) : c.moveTo(x(0), y(price)));
    c.stroke();
    c.fillText('Day 0', left, height-8);
    const finalDay = 'Day '+(example.prices.length-1);
    c.fillText(finalDay, width-right-c.measureText(finalDay).width, height-8);
  }

  function renderExamples(data) {
    if (!data.examples.length) return;
    const host = get('examples');
    host.append(el('h3', 'Inspect a generated daily path'));
    const list = el('label', 'Example path ');
    const select = el('select');
    select.setAttribute('aria-label', 'Generated example path');
    for (const example of data.examples) {
      const name = data.regimes.find(group => group.id === example.regimeId).label;
      select.add(new Option(name+' · path '+example.id, String(example.id)));
    }
    list.append(select);
    const chart = el('canvas');
    chart.setAttribute('role','img');
    const caption = el('p', '', 'sub');
    host.append(list, chart, caption);
    let viewport;
    function draw() {
      const example = data.examples.find(path => path.id === Number(select.value));
      if (!example || !chart.isConnected || !chart.clientWidth) return;
      const features = example.features;
      const touches = features.barriers.map(barrier => displayPrice(barrier.barrier)+' touch '+(barrier.firstTouchDay === null ? '—' : 'day '+barrier.firstTouchDay));
      caption.textContent = 'Final '+displayPrice(features.terminalPrice)+' · Low '+displayPrice(features.minPrice)+
        ' · Drawdown '+percentage(features.maxDrawdown)+' · '+features.belowStrikeDays+' closes below '+displayPrice(data.settings.strike)+
        (touches.length ? ' · '+touches.join(' · ') : '')+'. Dashed lines show the reference strike and KOs for the two plain presets.';
      chart.setAttribute('aria-label', 'NVDA daily closes in simulated path '+example.id+'. '+caption.textContent);
      plot(chart, example, data.settings);
    }
    select.addEventListener('change', draw);
    if (typeof ResizeObserver !== 'undefined') {
      viewport = new ResizeObserver(() => {
        if (chart.isConnected) draw();
        else viewport.disconnect();
      });
      viewport.observe(chart);
    }
    requestAnimationFrame(draw);
  }

  function render(result, context) {
    for (const id of ['verdict','regimes','overall','sensitivity-results','scenarios','examples']) get(id).replaceChildren();
    get('results').hidden = false;
    if (result.generated) {
      renderVerdict(result.generated, context);
      renderRegimes(result.generated, context);
      renderOverall(result.generated, context);
      renderExamples(result.generated);
    }
    renderSensitivity(result.assumptions, context);
    renderScenarios(result.scenarios, context);
  }

  form.addEventListener('input', () => {
    refreshMode();
    flagChanges();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (worker) return;
    try {
      if (scheduled) update();
      refresh();
      const input = settingsForRun();
      const identities = new Map(input.configured.map(spec => [spec.id, strategyIdentity(spec, input.parameters)]));
      const identity = id => identities.get(id) ?? {name:id};
      const candidates = new Set(input.configured.filter(accumulator).map(spec => spec.id));
      const lossLimit = get('loss-budget').valueAsNumber;
      const context = {
        ids:input.selectedIds, benchmarkId:input.benchmarkId,
        capital:input.parameters.capital, type:id => directory.get(id)?.type,
        name:id => identity(id).name, code:id => identity(id).code,
        label:id => strategyLabel(identity(id)),
        isCandidate:id => id !== input.benchmarkId && candidates.has(id),
        budget:Number.isFinite(lossLimit) ? lossLimit*input.parameters.capital/100 : null
      };
      const job = new Worker('nvda-monte-carlo-worker.js?v=20261208');
      worker = job;
      submittedSignature = signatureOfSettings();
      progress.max = 1;
      progress.value = 0;
      running(true);
      status.textContent = 'Starting simulation…';
      job.onerror = () => {
        if (job !== worker) return;
        stop();
        status.textContent = 'The simulator could not start. Reload the dashboard and try again.';
      };
      job.onmessage = ({data}) => {
        if (job !== worker) return;
        if (data.type === 'progress') {
          progress.max = data.total;
          progress.value = data.completed;
          status.textContent = data.phase+' · '+data.completed.toLocaleString('en-SG')+' / '+data.total.toLocaleString('en-SG');
          return;
        }
        stop();
        if (data.type === 'error') {
          status.textContent = data.message;
          return;
        }
        const sets = [
          data.generated && data.generated.settings.paths.toLocaleString('en-SG')+' generated paths',
          data.scenarios.length && data.scenarios.length+' dashboard scenarios',
          data.assumptions.length && data.assumptions.length+' assumption cells'
        ].filter(Boolean);
        completed = {message:'Completed '+sets.join(' · ')+' · '+input.selectedIds.length+' strategies.'};
        outputSignature = submittedSignature;
        render(data, context);
        flagChanges();
      };
      job.postMessage(input);
    } catch (error) {
      stop();
      status.textContent = error.message;
    }
  });

  get('cancel').addEventListener('click', () => {
    stop();
    status.textContent = 'Simulation cancelled.';
    get('run').focus();
  });
  document.addEventListener('nvda:settings-updated', refresh);
  refresh();
})();
