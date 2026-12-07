'use strict';

(() => {
  const get = id => document.getElementById('mc-'+id);
  const form = get('form');
  const scope = get('scope');
  const mode = get('path-mode');
  const benchmark = get('benchmark');
  const status = get('status');
  const progress = get('progress');
  const dcaControl = {id:'mc-dca', type:'dca', n:null, name:'DCA | No price cap'};
  const accumulator = spec => spec.type === 'acc' || spec.type === 'pair';
  const isMoney = value => Number.isFinite(value);
  const money = value => isMoney(value) ? usd(value) : '—';
  const signed = value => isMoney(value) ? (value >= 0.5 ? '+' : '')+usd(value) : '—';
  const decimal = new Intl.NumberFormat('en-SG', {maximumFractionDigits:1});
  const percentage = value => isMoney(value) ? decimal.format(100*value)+'%' : '—';
  const displayPrice = value => 'US$'+new Intl.NumberFormat('en-SG', {maximumFractionDigits:2}).format(value);
  const detailNumber = new Intl.NumberFormat('en-SG', {maximumFractionDigits:6});
  const detailMoney = value => (value < 0 ? '−' : '')+'US$'+detailNumber.format(Math.abs(value));
  const count = value => value.toLocaleString('en-SG');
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

  function figure(html, className = '') {
    const node = el('span', '', className);
    node.innerHTML = html;
    return node;
  }

  function calculation(display, title, formula, steps, note, className) {
    return figure(mathButton(display, title, formula, steps, note), className);
  }

  function moneyCalculation(value, title, formula, steps, note, display = signed(value)) {
    if (!isMoney(value)) return '—';
    return calculation(display, title, formula, [...steps, 'Result '+detailMoney(value)], note,
      value >= 0.5 ? 'mc-positive' : value < -0.5 ? 'mc-negative' : '');
  }

  function rateCalculation(title, numerator, denominator, criterion) {
    if (!denominator) return '—';
    return calculation(percentage(numerator/denominator), title, 'Qualifying paths ÷ eligible paths × 100',
      [count(numerator)+' ÷ '+count(denominator)+' × 100 = '+detailNumber.format(numerator/denominator*100)+'%'],
      criterion);
  }

  function medianCalculation(value, title, samples, inputs, note) {
    if (!inputs) return '—';
    const {lower, upper, lowValue, highValue, weight} = inputs;
    const positions = lower === upper ? 'Middle observation '+count(lower+1) : 'Middle observations '+count(lower+1)+' and '+count(upper+1);
    return moneyCalculation(value, title, 'Median of observations sorted from lowest to highest',
      [count(samples)+' observations', positions,
        detailMoney(lowValue)+' + ('+detailMoney(highValue)+' − '+detailMoney(lowValue)+') × '+weight], note);
  }

  function metric(row, key) {
    const audit = row.calculation;
    switch (key) {
      case 'rank':
        if (!row.validCount) return '—';
        return calculation(decimal.format(row.meanRank), 'Average P&L rank', 'Sum of path ranks ÷ eligible paths',
          [count(audit.totalRank)+' ÷ '+count(row.validCount)+' = '+detailNumber.format(row.meanRank)],
          'Each rank is one plus the number of strategies with P&L more than US$0.005 higher on that path.');
      case 'median':
        return medianCalculation(row.medianPnl, 'Median terminal P&L', row.validCount, audit.median,
          'Terminal P&L is ending portfolio value less starting capital on each generated path.');
      case 'edge':
        return medianCalculation(row.medianBenchmarkDifference, 'Median edge over the benchmark', row.pairedCount, audit.edge,
          'Each observation is strategy terminal P&L minus benchmark terminal P&L on the same path.');
      case 'wins':
        return rateCalculation('Beats benchmark', audit.benchmarkWins, row.pairedCount,
          'A strict win requires strategy P&L to exceed the benchmark by more than US$0.005 on the same path.');
      case 'tail': {
        const tail = audit.tail;
        if (!tail) return '—';
        return moneyCalculation(row.expectedShortfallPnl, 'Average P&L in the worst 5%', 'Weighted P&L of lowest outcomes ÷ (eligible paths × 5%)',
          [count(row.validCount)+' × 5% = '+detailNumber.format(tail.tailWeight)+' weighted paths',
            count(tail.fullObservations)+' full paths + '+detailNumber.format(tail.partialWeight)+' of the next-lowest path',
            detailMoney(tail.total)+' ÷ '+detailNumber.format(tail.tailWeight)],
          'Lowest terminal P&Ls enter the average first. If the 5% cutoff falls between observations, the next outcome carries its fractional weight.');
      }
      case 'loss':
        return rateCalculation('Loss probability', row.validCount-row.nonnegativeCount, row.validCount,
          'A path qualifies when its ending portfolio value is below starting capital.');
      case 'funding':
        return rateCalculation('Funding blocked', audit.fundingShortfalls, row.fundingObservedCount,
          'A path qualifies when at least one attempted trade is blocked by the ticket minimum or available lot size.');
      case 'ko':
        return rateCalculation('Primary knock-out', audit.knockouts, row.knockoutObservedCount,
          'A path qualifies when the strategy records a first knock-out for its primary structure.');
    }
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
    current.replaceChildren(calculation(displayPrice(p.spot), 'Entry reference', 'Dashboard entry-price input',
      ['Reference for opening strikes and knock-outs '+detailMoney(p.spot)]), ' entry reference');
    if (p.tradeClose !== null) current.append(' · Trading-day close ',
      calculation(displayPrice(p.tradeClose), 'Trading-day close', 'Dashboard entry-close input',
        ['First simulated path close '+detailMoney(p.tradeClose)]));
    current.append(' · ', calculation(usd(p.capital), 'Starting capital', 'Dashboard starting-capital input',
      ['Capital used for each strategy '+detailMoney(p.capital)]), ' capital · ',
    calculation(months+'M / '+(months*D), 'Simulation horizon', 'Months × model trading days per month',
      [months+' × '+D+' = '+(months*D)+' trading days']), ' trading days · ',
    calculation(p.iv+'%', 'Option implied volatility', 'Dashboard entry implied-volatility input',
      ['Annualised pricing volatility '+p.iv+'%']), ' option IV · ',
    calculation(p.cashRate+'%', 'Cash carry', 'Annual available-cash carry input',
      ['Annual rate '+p.cashRate+'%', 'Daily rate (1 + annual rate)^(1 ÷ 252) − 1']), ' cash carry');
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
    const plainAccumulators = ['accPlain110','accPlain105','accPlain115','accPlain120'].map(id => strategyTerms(directory.get(id), p));
    const referenceStrikes = [...new Set(plainAccumulators.map(terms => p.spot*terms.strike/100))].sort((a,b) => a-b);
    const barriers = plainAccumulators.map(terms => p.spot*terms.ko/100);
    const input = {
      parameters:p, configured:[...directory.values()], selectedIds, benchmarkId:benchmark.value, generate,
      sensitivity:generate && get('sensitivity').checked,
      settings:{
        spot:p.tradeClose ?? p.spot, steps, strike:p.spot*plainAccumulators[0].strike/100, barriers,
        paths:get('paths').valueAsNumber, seed:get('seed').valueAsNumber,
        drift:get('drift').valueAsNumber/100, volatility:get('volatility').valueAsNumber/100,
        jumpVolatility:jumpDays.length ? jumpVolatility : 0, jumpDays
      },
      scenarios:mode.value === 'generated' ? [] : pathKeys.map(id => ({id, label:pathShapes[id].label, prices:chartPaths[id]}))
    };
    return {input, referenceStrikes};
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
    const assumptions = el('p', '', 'mc-current');
    assumptions.append(
      calculation(count(settings.paths), 'Simulated paths', 'Number of daily paths generated in this run', [count(settings.paths)+' paths']), ' paths · ',
      calculation(count(settings.steps), 'Trading days', 'Months × model trading days per month', [(settings.steps/D)+' × '+D]), ' trading days · ',
      calculation(percentage(settings.drift), 'Expected annual price change', 'Path-generation return assumption', ['Annual simple return '+percentage(settings.drift)]),
      ' expected annual price change · ',
      calculation(percentage(settings.volatility), 'Annualised path volatility', 'Daily path volatility = annual volatility ÷ √trading days per year',
        [percentage(settings.volatility)+' ÷ √'+settings.tradingDaysPerYear+' = '+detailNumber.format(settings.volatility/Math.sqrt(settings.tradingDaysPerYear)*100)+'%']),
      ' annualised path volatility · seed ',
      calculation(String(settings.seed), 'Simulation seed', 'Input used to reproduce the same random draws', ['Seed '+settings.seed]), ' · ',
      calculation(usd(context.capital), 'Starting capital', 'Dashboard starting-capital input', [detailMoney(context.capital)]), ' starting capital');
    if (settings.jumpDays.length) assumptions.append(' · ',
      calculation(percentage(settings.jumpVolatility), 'Shock volatility', 'One-day volatility applied on the selected trading days',
        ['Jump volatility '+percentage(settings.jumpVolatility), 'Trading days '+settings.jumpDays.join(', ')]),
      ' shock volatility on days '+settings.jumpDays.join(', '));
    host.append(assumptions);
    const rows = [...data.summary].sort((a,b) => a.meanRank-b.meanRank || sortEdge(a,b));
    table(host, ['Strategy','Avg rank','Median P&L','Median edge','Beats benchmark','Worst 5% P&L','Loss probability','Funding blocked','Primary KO'],
      rows.map(row => [
        strategyCell(row.id, context, row.id === data.benchmarkId ? ' (benchmark)' : ''), metric(row, 'rank'),
        metric(row, 'median'), row.id === data.benchmarkId ? '—' : metric(row, 'edge'),
        row.id === data.benchmarkId ? '—' : metric(row, 'wins'),
        metric(row, 'tail'), metric(row, 'loss'), metric(row, 'funding'), metric(row, 'ko')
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
          name, calculation(count(group.count)+' · '+percentage(group.count/data.settings.paths), group.label+' path share',
            'Paths in this group ÷ all generated paths × 100', [count(group.count)+' ÷ '+count(data.settings.paths)+' × 100'], group.description),
          row ? strategyCell(row.id, context) : '—', row ? metric(row, 'edge') : '—',
          row ? metric(row, 'wins') : '—', row ? metric(row, 'tail') : '—',
          row ? metric(row, 'funding') : '—', row ? signal(row, context.budget) : 'No sampled paths'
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
    host.append(el('h3', signal(row, context.budget)+' · '+context.label(row.id)));
    const summary = el('p');
    summary.append('Against '+context.label(data.benchmarkId)+' across all generated paths, the median edge was ', metric(row, 'edge'),
      ', the win rate was ', metric(row, 'wins'), ', and average worst-5% P&L was ', metric(row, 'tail'),
      '. Funding blocks occurred on ', metric(row, 'funding'), ' of paths. ');
    if (context.budget === null) summary.append('Set a tail loss budget to run the full screen.');
    else summary.append('Tail loss budget ', calculation(money(context.budget), 'Tail loss budget', 'Starting capital × loss-budget percentage',
      [detailMoney(context.capital)+' × '+detailNumber.format(context.budgetPercent)+'% = '+detailMoney(context.budget)]), '.');
    host.append(summary);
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
      calculation(percentage(drift), 'Expected annual price change', 'Sensitivity grid tests the input and shifts of ±15 percentage points',
        ['Annual price change for this row '+percentage(drift)], 'Values are capped to the allowed input range.'),
      ...volatilities.map(volatility => {
        const cell = cells.find(item => item.drift === drift && item.volatility === volatility);
        const row = choose(cell.summary.filter(item => context.isCandidate(item.id)), context.budget);
        if (!row) return '—';
        const result = el('div', '', 'mc-grid-cell');
        const name = el('strong');
        name.append(strategyCell(row.id, context));
        const outcomes = el('span');
        outcomes.append(metric(row, 'wins'), ' wins · tail ', metric(row, 'tail'));
        result.append(name, metric(row, 'edge'), outcomes, el('span', signal(row, context.budget)));
        return result;
      })
    ]);
    const volatilityHeaders = volatilities.map(value => calculation(percentage(value), 'Annualised path volatility',
      'Sensitivity grid tests the input and shifts of ±15 percentage points', ['Path volatility for this column '+percentage(value)],
      'Values are capped to the allowed input range.'));
    table(host, ['Expected return ↓ / path volatility →', ...volatilityHeaders], matrix, 'Expected return and path volatility sensitivity');
  }

  function renderScenarios(scenarios, context) {
    if (!scenarios.length) return;
    const host = get('scenarios');
    host.append(el('h3', 'Dashboard scenario replay'));
    host.append(el('p', 'These named paths use the current dashboard ending price, path seed and curve edits. The figures are terminal P&L in USD. Lower total rank is better. Named scenarios are excluded from generated probabilities.', 'sub'));
    const aggregate = context.ids.map(id => {
      let totalPnl = 0;
      const pathRanks = scenarios.map(scenario => {
        const {pnl} = scenario.outcomes[id];
        totalPnl += pnl;
        return 1+Object.values(scenario.outcomes).filter(item => item.pnl-pnl > 0.005).length;
      });
      return {id, pathRanks, ranks:pathRanks.reduce((sum, rank) => sum+rank, 0), totalPnl};
    }).sort((a,b) => a.ranks-b.ranks || b.totalPnl-a.totalPnl);
    const headers = scenarios.map(scenario => {
      const name = el('span', scenario.label);
      name.append(calculation(displayPrice(scenario.endingPrice), scenario.label+' ending price', 'Terminal monthly close of the named dashboard path',
        ['Ending close '+detailMoney(scenario.endingPrice)], '', 'mc-scenario-end'));
      return name;
    });
    table(host, ['Strategy', ...headers, 'Rank total'], aggregate.map(({id, ranks, pathRanks}) => [
      strategyCell(id, context, id === context.benchmarkId ? ' (benchmark)' : ''),
      ...scenarios.map(scenario => {
        const {pnl, valuation} = scenario.outcomes[id];
        return figure(pnlMathButton(signed(pnl), valuation, context.capital),
          pnl >= 0.5 ? 'mc-positive' : pnl < -0.5 ? 'mc-negative' : '');
      }),
      calculation(String(ranks), 'Named path rank total', 'Sum of the ranks on each named path',
        [...scenarios.map((scenario, index) => scenario.label+' · rank '+pathRanks[index]), pathRanks.join(' + ')+' = '+ranks],
        'Each rank is one plus the number of strategies with a P&L more than US$0.005 higher on the same path.')
    ]), 'Named dashboard scenarios with ending prices');
  }

  function plot(canvas, example, levels) {
    const dimensions = canvas.getBoundingClientRect();
    const width = Math.max(250, dimensions.width);
    const height = Math.max(150, dimensions.height);
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(width*scale);
    canvas.height = Math.round(height*scale);
    const c = canvas.getContext('2d');
    c.scale(scale, scale);
    const left = 59, right = 15, top = 14, bottom = 27;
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

  function renderExamples(data, referenceStrikes) {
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
      const endDay = example.prices.length-1;
      const lowDay = example.prices.indexOf(features.minPrice);
      const {drawdownPeakDay, drawdownTroughDay} = features;
      const peak = example.prices[drawdownPeakDay], trough = example.prices[drawdownTroughDay];
      caption.replaceChildren('Final ',
        calculation(displayPrice(features.terminalPrice), 'Final path close', 'Price at the last model trading close',
          ['Day '+endDay, 'Closing price '+detailMoney(features.terminalPrice)]), ' · Low ',
        calculation(displayPrice(features.minPrice), 'Lowest path close', 'Minimum close from day 0 to the final trading day',
          ['First low on day '+lowDay, 'Closing price '+detailMoney(features.minPrice)]), ' · Drawdown ',
        calculation(percentage(features.maxDrawdown), 'Maximum share-price drawdown', 'Maximum of 1 − (close ÷ preceding running peak)',
          ['Peak · day '+drawdownPeakDay+' · '+detailMoney(peak),
            'Trough · day '+drawdownTroughDay+' · '+detailMoney(trough),
            '(1 − '+detailMoney(trough)+' ÷ '+detailMoney(peak)+') × 100 = '+detailNumber.format(features.maxDrawdown*100)+'%'],
          'The calculation checks every daily close on this example path.'));
      for (const strike of referenceStrikes) {
        const belowStrikeDays = example.prices.slice(1).filter(price => price < strike).length;
        caption.append(' · ', calculation(count(belowStrikeDays), 'Trading closes below strike',
          'Count of daily closes strictly below the reference strike',
          ['Trading days 1–'+endDay, 'Reference strike '+detailMoney(strike), count(belowStrikeDays)+' qualifying closes']),
          ' closes below ', calculation(displayPrice(strike), 'Reference strike', 'Entry reference × configured plain accumulator strike percentage',
          ['Reference strike '+detailMoney(strike)]));
      }
      for (const {barrier, firstTouchDay} of features.barriers) {
        const didTouch = firstTouchDay !== null;
        caption.append(' · ', calculation(displayPrice(barrier)+' touch '+(didTouch ? 'day '+firstTouchDay : '—'), 'First reference knock-out touch',
          'Earliest trading day with closing price at or above the reference barrier',
          ['Barrier '+detailMoney(barrier), didTouch ? 'Day '+firstTouchDay+' closed at '+detailMoney(example.prices[firstTouchDay]) : 'No qualifying close on this path.']));
      }
      caption.append('. Dashed lines show the entry strikes and knock-out levels of the plain accumulator presets.');
      chart.setAttribute('aria-label', 'NVDA daily closes in simulated path '+example.id+'. '+caption.textContent);
      plot(chart, example, [...referenceStrikes, ...data.settings.barriers]);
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
      renderExamples(result.generated, context.referenceStrikes);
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
      const {input, referenceStrikes} = settingsForRun();
      const identities = new Map(input.configured.map(spec => [spec.id, strategyIdentity(spec, input.parameters)]));
      const identity = id => identities.get(id) ?? {name:id};
      const candidates = new Set(input.configured.filter(accumulator).map(spec => spec.id));
      const lossLimit = get('loss-budget').valueAsNumber;
      const context = {
        ids:input.selectedIds, benchmarkId:input.benchmarkId, referenceStrikes,
        capital:input.parameters.capital, type:id => directory.get(id)?.type,
        name:id => identity(id).name, code:id => identity(id).code,
        label:id => strategyLabel(identity(id)),
        isCandidate:id => id !== input.benchmarkId && candidates.has(id),
        budget:Number.isFinite(lossLimit) ? lossLimit*input.parameters.capital/100 : null,
        budgetPercent:lossLimit
      };
      const job = new Worker('nvda-monte-carlo-worker.js?v=20261208-core');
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
