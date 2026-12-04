(() => {
  'use strict';

  const panel = document.getElementById('nvda-strategies');
  if (!panel) return;
  const model = window.AccumulatorStrategyModel;
  const settingsPanel = document.getElementById('gp-roll-settings');
  const get = part => panel.querySelector('[data-strategy-' + part + ']');
  const fields = [...panel.querySelectorAll('[data-strategy-code]')];
  const decuOptions = [...panel.querySelectorAll('[data-strategy-decu]')];
  const ui = [
    {label: '105% Accu + Decu', tone: 'decu', group: 'accu', decu: '105'},
    {label: '105% Accu + call', tone: 'call', group: 'accu'},
    {label: '105% Accu + hold', tone: 'hold', group: 'accu'},
    {label: '115% Accu', tone: '115', group: 'accu'},
    {label: '120% Accu', tone: '120', group: 'accu'},
    {label: 'Outright shares', tone: 'stock', group: 'shares'},
    {label: 'Monthly DCA', tone: 'dca', group: 'shares'},
    {label: 'Put · 105% route', tone: 'put105', group: 'put'},
    {label: 'Put · 110% route', tone: 'put110', group: 'put'},
    {label: 'Put · 120% route', tone: 'put120', group: 'put'},
    {label: '110% Accu', tone: '110', group: 'accu'},
    {label: '110% Accu + Decu', tone: '110-decu', group: 'accu', decu: '110'},
    {label: '115% Accu + Decu', tone: '115-decu', group: 'accu', decu: '115'},
    {label: '120% Accu + Decu', tone: '120-decu', group: 'accu', decu: '120'}
  ];
  const noteIndices = [2, 10, 3, 4];
  const putIndices = [7, 8, 9];
  const displayOrder = [2, 0, 1, 10, 11, 3, 12, 4, 13, 5, 6, ...putIndices];
  const enabled = () => displayOrder.filter(i => !ui[i].decu || decuOptions.some(input => input.checked && input.dataset.strategyDecu === ui[i].decu));
  const visible = () => enabled().filter(i => get('view').value === 'all' || get('view').value === ui[i].group);
  const quotes = new Map(Accumulator.quotes.map(quote => [quote.id, quote]));
  const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0});
  const exact = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', minimumFractionDigits: 2});
  const whole = new Intl.NumberFormat('en-US');
  const money = value => (get('cents').checked || (value && Math.abs(value) < 100) ? exact : dollars).format(value / 100);
  const sharePrice = value => exact.format(value / 100);
  const percentage = value => (value > 0 ? '+' : '') + value.toFixed(2) + '%';
  let active = model.presets.findIndex(preset => preset.milestone);
  let chain;
  let comparison;
  let checkpoint;
  let currentSettings;
  const investor = window.AccumulatorInvestor.create(panel, {model, quotes, ui, enabled, element, makeTable, appendRow,
    money, sharePrice, whole, percentage, ranked, noteIndices, putIndices});

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function number(input) {
    if (!input.validity.valid) throw Error('Check ' + input.labels[0].firstChild.textContent.trim().toLowerCase() + '.');
    return input.valueAsNumber;
  }

  function field(name) {
    return settingsPanel.querySelector('[data-roll-input="' + name + '"]');
  }

  function readSettings() {
    const min = number(field('decu-minimum')), tenor = number(field('decu-months'));
    if (min > tenor) throw Error('The Decu guarantee cannot exceed its tenor.');
    const cash = get('cap-limit'), contracts = get('put-contracts');
    return {
      spot: number(field('spot')), rise: number(field('rise')), interval: number(field('interval')),
      months: number(field('months')), budget: number(field('budget')), daily: field('path').value === 'daily',
      decu: {strike: number(field('decu-strike')), ko: number(field('decu-ko')), minimum: min, months: tenor},
      decuStrikeMode: get('decu-basis').value,
      unavailable: number(settingsPanel.querySelector('[data-roll-unavailable]')),
      haircut: number(get('haircut')) / 100, iv: (chain ? get('iv').valueAsNumber : number(get('iv'))) / 100,
      putBasis: get('basis').value, chain,
      capitalLimit: cash.value === '' && !cash.validity.badInput ? undefined : Math.round(number(cash) * 100),
      putContracts: contracts.value === '' && !contracts.validity.badInput ? undefined : number(contracts)
    };
  }

  function makeTable(label, headings) {
    const wrap = element('div', null, 'gp-table-wrap gp-strategy-table');
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', label);
    const table = element('table');
    table.setAttribute('aria-label', label);
    const header = table.createTHead().insertRow();
    headings.forEach((heading, index) => {
      const cell = element('th', heading.label ?? heading);
      cell.scope = 'col';
      if (heading.tone) cell.dataset.strategyTone = heading.tone;
      if (index === 0) cell.classList.add('gp-strategy-sticky');
      header.append(cell);
    });
    const body = table.createTBody();
    wrap.append(table);
    return {wrap, body};
  }

  function appendRow(body, label, cells) {
    const row = body.insertRow();
    const head = element('th', label, 'gp-strategy-sticky');
    head.scope = 'row';
    row.append(head);
    for (const contents of cells) row.insertCell().append(contents);
    return row;
  }

  function ranked(results) {
    const tradable = result => result.fundingFailure?.day !== 0;
    const values = [...new Set(results.filter(tradable).map(result => result.pnl))].sort((a, b) => b - a);
    const top = values.slice(0, Math.min(2, Math.ceil(values.length / 2)));
    const bottom = values.length === 1 ? [] : values.slice(-Math.min(2, Math.floor(values.length / 2))).reverse();
    return results.map(result => {
      if (!tradable(result)) return {label: 'Unfunded', className: 'gp-tie'};
      const {pnl} = result;
      const best = top.indexOf(pnl), worst = bottom.indexOf(pnl);
      if (values.length === 1) return {label: 'Tie', className: 'gp-tie'};
      if (best >= 0) return {label: best === 0 ? 'Best 1' : 'Best 2', className: 'gp-best'};
      if (worst >= 0) return {label: worst === 0 ? 'Worst 1' : 'Worst 2', className: 'gp-worst'};
      return null;
    });
  }

  function label(rank) {
    return rank ? element('small', rank.label, 'gp-rank ' + rank.className) : '';
  }

  function renderPremiums() {
    const {puts} = comparison;
    const headings = ['JPM route', 'Buy strike', 'KO barrier', 'Put strike', 'Model IV', 'Before haircut / share',
      'After haircut / share', 'Per contract', 'Contracts', 'Upfront credit', 'Cash secured', 'Break-even'];
    if (chain) headings.push('Snapshot bid / share');
    const {wrap, body} = makeTable('First modeled short put premium and collateral in USD', headings);
    for (const put of puts) {
      const collateral = put.strike * 100 * put.contracts;
      const upfront = collateral > comparison.capital ? 'Blocked by cash limit' : money(put.credit * 100 * put.contracts);
      const cells = [sharePrice(put.buyStrike), sharePrice(put.ko), sharePrice(put.strike),
        (put.volatility * 100).toFixed(1) + '%', sharePrice(put.gross), sharePrice(put.credit),
        money(put.credit * 100), whole.format(put.contracts), upfront,
        money(collateral), sharePrice(put.strike - put.credit)];
      if (chain) cells.push(put.bidProxy == null ? '—' : exact.format(put.bidProxy));
      appendRow(body, put.name, cells);
    }
    get('premiums').replaceChildren(wrap);
  }

  function koStatus(item) {
    if (item.openingKo == null) return 'No note opened';
    const threshold = exact.format(item.openingKo);
    if (!item.firstKo) return 'No KO · opening barrier ' + threshold;
    const {day, mark} = item.firstKo;
    const month = Math.ceil(day / field('interval').valueAsNumber);
    return 'First KO in M' + month + ' at ' + exact.format(mark) + ' · barrier ' + threshold;
  }

  function decuStatus(item) {
    if (item.decu?.sold) return whole.format(item.decu.sold) + ' sold at ' + exact.format(item.decu.strike) + ' · ' + item.decu.status;
    if (item.decu) return 'Decu opened · no shares sold yet';
    if (item.decuIssue) return item.decuIssue;
    if (item.decuStopped) return 'New contracts stopped by D';
    if (item.decuGate) return 'Waiting for coverage · ' + money(item.decuGate.value) + ' settled vs $160,000 needed';
    return 'Waiting for eligible settled shares';
  }

  function position(item, index) {
    if (item.fundingFailure) {
      const {day, kind, required, available} = item.fundingFailure;
      return kind + ' blocked in M' + Math.ceil(day / field('interval').valueAsNumber) + ' · ' + money(required - available) + ' short';
    }
    if (item.assigned) {
      return whole.format(item.assigned) + ' assigned in M' + item.firstAssignment +
        (item.called ? ' · ' + whole.format(item.called) + ' called away' : ' · ' + money(item.callPremium) + ' in calls');
    }
    if ('putPremium' in item) return 'No assignment · ' + money(item.putPremium) + ' in puts';
    if (ui[index].decu) return decuStatus(item);
    if (item.call?.covered) return whole.format(item.call.sold) + ' called away · ' + money(item.call.premium) + ' in calls';
    if ('notes' in item) return koStatus(item);
    return '—';
  }

  function renderCheckpoint() {
    const selected = comparison.scenarios[active].months[checkpoint];
    const included = enabled();
    const ranks = ranked(included.map(index => selected.results[index]));
    const {wrap, body} = makeTable('Strategy balances for month ' + (checkpoint + 1),
      ['Strategy', 'Gross P&L', 'Return', 'Shares held or due', 'Free cash and proceeds', 'Accu cash reserved', 'Open call liability', 'Activity through checkpoint']);
    for (const index of visible()) {
      const item = selected.results[index];
      const row = appendRow(body, ui[index].label, [
        money(item.pnl), percentage(item.pnl / comparison.capital * 100), whole.format(item.shares),
        money(item.cash), item.reserved == null ? '—' : money(item.reserved),
        item.call?.liability ? money(item.call.liability) : '—', position(item, index)
      ]);
      row.cells[0].dataset.strategyTone = ui[index].tone;
      row.cells[1].append(label(ranks[included.indexOf(index)]));
    }
    get('checkpoint').replaceChildren(wrap);
  }

  function renderTimeline() {
    const scenario = comparison.scenarios[active];
    const columns = visible(), included = enabled();
    const {wrap, body} = makeTable(model.presets[active].name + ' monthly strategy comparison in USD',
      ['Month · NVDA', ...columns.map(index => ui[index])]);
    const last = scenario.months.length - 1;
    const milestone = (model.presets[active].milestone ?? scenario.months.length) - 1;
    scenario.months.forEach(({mark, move, results}, month) => {
      const cells = columns.map(index => {
        const result = results[index];
        const cell = element('div', money(result.pnl), result.pnl < 0 ? 'gp-loss' : result.pnl > 0 ? 'gp-gain' : '');
        cell.append(element('small', percentage(result.pnl / comparison.capital * 100)));
        return cell;
      });
      const row = appendRow(body, 'M' + (month + 1) + ' · ' + move, cells);
      row.cells[0].append(element('small', money(mark)));
      const rankedMonth = month === last || month === milestone;
      row.classList.toggle('gp-strategy-ranked-month', rankedMonth);
      const ranks = rankedMonth ? ranked(included.map(index => results[index])) : [];
      columns.forEach((index, column) => {
        const cell = row.cells[column + 1];
        cell.dataset.strategyTone = ui[index].tone;
        cell.append(label(ranks[included.indexOf(index)]));
      });
    });
    get('timeline').replaceChildren(wrap);
    const month = get('month');
    month.replaceChildren(...scenario.months.map(({mark}, index) => {
      const choice = element('option', 'Month ' + (index + 1) + ' · ' + money(mark));
      choice.value = index;
      return choice;
    }));
    checkpoint = Math.min(checkpoint ?? milestone, last);
    month.value = checkpoint;
    renderCheckpoint();
  }

  function analysisItem(title, text) {
    const li = element('li');
    li.append(element('strong', title + ' '), text);
    return li;
  }

  function renderAnalysis() {
    const {capital, scenarios} = comparison;
    const included = enabled();
    const resultLabel = (item, index) => ui[index].label + ' ' + percentage(item.pnl / capital * 100) + ' (' + money(item.pnl) + ')';
    function analysisCard(scenario, index, through) {
      const {mark, results} = scenario.months[through - 1];
      const ranks = ranked(included.map(i => results[i]));
      const ordered = rank => {
        const groups = [1, 2].map(n => included.filter((_, i) => ranks[i]?.label === rank + ' ' + n)
          .map(i => resultLabel(results[i], i)).join(' / ')).filter(Boolean);
        return groups.length ? groups.join(' · ') : 'All plays tie.';
      };
      const overlay = [0, 1, 2].filter(i => included.includes(i)).sort((a, b) => results[b].pnl - results[a].pnl);
      const fundedAccus = noteIndices.filter(i => results[i].fundingFailure?.day !== 0);
      const bestAccu = fundedAccus.reduce((best, i) => results[i].pnl > results[best].pnl ? i : best, fundedAccus[0]);
      const shortPuts = putIndices.map(i => resultLabel(results[i], i) + ' · ' + position(results[i], i));
      let risk = {drawdown: 0};
      for (const strategy of included) {
        let peak = capital;
        scenario.months.slice(0, through).forEach(({results: positions}, month) => {
          const equity = capital + positions[strategy].pnl;
          const drawdown = (peak - equity) / peak * 100;
          if (drawdown > risk.drawdown) risk = {drawdown, strategy, month};
          peak = Math.max(peak, equity);
        });
      }
      const list = element('ul');
      list.append(
        analysisItem('Best two.', ordered('Best')),
        analysisItem('Worst two.', ordered('Worst')),
        analysisItem('Best standalone Accu.', bestAccu == null ? 'Opening notes exceed the cash limit.' : resultLabel(results[bestAccu], bestAccu) + '.'),
        analysisItem('Opening Accu KOs.', noteIndices.map(i => ui[i].label + ' · ' + koStatus(results[i])).join(' / ') + '.'),
        analysisItem('105% Accu exits.', overlay.map(i => resultLabel(results[i], i)).join(' · ') + '.'),
        analysisItem('Short puts.', shortPuts.join(' / ') + '.'),
        analysisItem('Drawdown.', risk.drawdown > 0
          ? ui[risk.strategy].label + ' had the largest monthly peak-to-trough equity drop, ' + risk.drawdown.toFixed(2) + '% by M' + (risk.month + 1) + '.'
          : 'No strategy had a modeled month-end drawdown. Intramonth losses can be larger.')
      );
      const decus = included.filter(i => ui[i].decu);
      if (decus.length) list.append(analysisItem('Decu activity.', decus.map(i =>
        ui[i].decu + '% · ' + decuStatus(results[i])).join(' / ') + '.'));
      const card = element('article', null, 'gp-strategy-analysis-card');
      card.append(element('h4', model.presets[index].name + ' · M' + through + ' at ' + money(mark)), list);
      return card;
    }
    const cards = scenarios.flatMap((scenario, index) => {
      const months = scenario.months.length, milestone = model.presets[index].milestone;
      return (milestone && milestone < months ? [milestone, months] : [months])
        .map(through => analysisCard(scenario, index, through));
    });
    const risks = element('ul');
    risks.append(
      analysisItem('Downside.', 'Shares and DCA remain exposed to NVDA losses. Assigned puts can lose nearly the strike less premium per share. An open Accu can keep buying at its strike as NVDA falls and adds issuer and unwind risk.'),
      analysisItem('Upside and reinvestment.', 'Short puts can miss a rally. Covered calls can cap a large block at once, while scheduled Decu sales reduce shares over time and can end on a downside KO. Rolling adds concentration and requires funding at the next fixing.')
    );
    get('analysis').replaceChildren(...cards, risks);
  }

  function showScenario() {
    [...get('tabs').children].forEach((button, index) => button.setAttribute('aria-pressed', String(index === active)));
    renderTimeline();
    investor.render(currentSettings, comparison, active, checkpoint);
  }

  function updateDecuSelection() {
    const all = decuOptions.every(input => input.checked);
    get('all-decu').setAttribute('aria-pressed', String(all));
    if (get('results').hidden) return;
    showScenario();
    renderAnalysis();
  }

  function render() {
    try {
      const settings = readSettings();
      get('legend').replaceChildren(
        'A up ' + money(Math.round(settings.rise * 100)) + ' · B flat · C down ' + money(Math.round(settings.rise * 100)) +
        ' · D flat and stop new note and option rolls · E flat and buy whole shares with available cash after that checkpoint’s settlements. Later months without letters stay flat. ',
        Object.assign(element('a', 'Shared price, funding and Decu settings'), {href: '#gp-roll-settings'})
      );
      for (const [index, input] of fields.entries()) {
        if (!/^[A-E]{1,14}$/i.test(input.value.trim())) {
          throw Error(model.presets[index].name + ' needs 1 to 14 letters from A to E.');
        }
      }
      comparison = model.compare(fields.map(input => input.value), settings, quotes);
      currentSettings = settings;
      get('capital').textContent = money(comparison.capital) + ' starting cash per play · NVDA starts at ' +
        money(Math.round(settings.spot * 100)) + ' · ' + settings.months + ' months. ' +
        (settings.capitalLimit == null ? 'Illustrative capital covers the largest tested rollover requirement.' : 'This is your hard cash limit.');
      get('source').textContent = chain
        ? 'Pasted calls and puts loaded for ' + chain.expiry + '. This page keeps the chain in memory for the session.'
        : 'Using the flat IV setting. Paste your chain to price by relative strike and see the snapshot bids.';
      get('iv').disabled = Boolean(chain);
      get('results').hidden = false;
      get('error').hidden = true;
      renderPremiums();
      showScenario();
      renderAnalysis();
    } catch (error) {
      get('error').textContent = error.message;
      get('error').hidden = false;
      get('results').hidden = true;
      investor.clear();
    }
  }

  get('tabs').append(...model.presets.map(({name}, index) => {
    const button = element('button', name);
    button.type = 'button';
    button.addEventListener('click', () => {
      if (active !== index) checkpoint = undefined;
      active = index;
      showScenario();
    });
    return button;
  }));
  function useChain(text) {
    try {
      chain = model.parseChain(text);
    } catch (error) {
      get('source').textContent = error.message + (chain ? ' The previous chain is still in use.' : ' The flat IV remains in use.');
      return;
    }
    get('chain').value = '';
    render();
  }
  get('load').addEventListener('click', () => useChain(get('chain').value));
  get('file').addEventListener('change', async event => {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (input.files[0] === file) useChain(text);
    } catch {
      get('source').textContent = 'The selected text file could not be read.';
    }
    if (input.files[0] === file) input.value = '';
  });
  get('clear').addEventListener('click', () => {
    chain = undefined;
    get('chain').value = '';
    get('file').value = '';
    render();
  });
  get('month').addEventListener('change', () => {
    checkpoint = Number(get('month').value);
    renderCheckpoint();
    investor.render(currentSettings, comparison, active, checkpoint);
  });
  get('all-decu').addEventListener('click', () => {
    const checked = decuOptions.some(input => !input.checked);
    for (const input of decuOptions) input.checked = checked;
    updateDecuSelection();
  });
  get('view').addEventListener('change', renderTimeline);
  const fundingInputs = [get('cap-limit'), get('put-contracts')];
  let fundingTimer;
  for (const input of fundingInputs) input.addEventListener('input', () => {
    clearTimeout(fundingTimer);
    fundingTimer = setTimeout(render, 120);
  });
  panel.addEventListener('change', event => {
    if (event.target.closest('[data-investor-manual]') || [...event.target.attributes].some(a => a.name.startsWith('data-investor-'))) return;
    if (decuOptions.includes(event.target)) updateDecuSelection();
    else if (![get('month'), get('file'), get('view'), ...fundingInputs].includes(event.target)) render();
  });
  settingsPanel.addEventListener('change', render);
  settingsPanel.closest('#nvda-game-plan').addEventListener('nvda-rollover-scenario', render);
  render();
})();
