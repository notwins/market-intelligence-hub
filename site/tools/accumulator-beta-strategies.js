(() => {
  'use strict';

  const panel = document.getElementById('nvda-strategies');
  if (!panel) return;
  const model = window.AccumulatorStrategyModel;
  const settingsPanel = document.getElementById('gp-roll-settings');
  const get = part => panel.querySelector('[data-strategy-' + part + ']');
  const fields = [...panel.querySelectorAll('[data-strategy-code]')];
  const ui = [
    {label: '105% Accu + Decu', tone: 'decu'},
    {label: '105% Accu + call', tone: 'call'},
    {label: '105% Accu + hold', tone: 'hold'},
    {label: '115% Accu', tone: '115'},
    {label: '120% Accu', tone: '120'},
    {label: 'Outright shares', tone: 'stock'},
    {label: 'Monthly DCA', tone: 'dca'},
    {label: 'Put · 105% route', tone: 'put105'},
    {label: 'Put · 110% route', tone: 'put110'},
    {label: 'Put · 120% route', tone: 'put120'}
  ];
  const quotes = new Map(Accumulator.quotes.map(quote => [quote.id, quote]));
  const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0});
  const exact = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', minimumFractionDigits: 2});
  const whole = new Intl.NumberFormat('en-US');
  const money = value => (get('cents').checked || (value && Math.abs(value) < 100) ? exact : dollars).format(value / 100);
  const sharePrice = value => exact.format(value / 100);
  const percentage = value => (value > 0 ? '+' : '') + value.toFixed(2) + '%';
  let active = 0;
  let chain;
  let comparison;
  let checkpoint;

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
    return {
      spot: number(field('spot')), rise: number(field('rise')), interval: number(field('interval')),
      months: number(field('months')), budget: number(field('budget')), daily: field('path').value === 'daily',
      decu: {strike: number(field('decu-strike')), ko: number(field('decu-ko')), minimum: min, months: tenor},
      unavailable: number(settingsPanel.querySelector('[data-roll-unavailable]')),
      haircut: number(get('haircut')) / 100, iv: (chain ? get('iv').valueAsNumber : number(get('iv'))) / 100,
      putBasis: get('basis').value, chain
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
    const values = [...new Set(results.map(result => result.pnl))].sort((a, b) => b - a);
    const top = values.slice(0, Math.min(2, Math.ceil(values.length / 2)));
    const bottom = values.length === 1 ? [] : values.slice(-Math.min(2, Math.floor(values.length / 2))).reverse();
    return results.map(({pnl}) => {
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
      const cells = [sharePrice(put.buyStrike), sharePrice(put.ko), sharePrice(put.strike),
        (put.volatility * 100).toFixed(1) + '%', sharePrice(put.gross), sharePrice(put.credit),
        money(put.credit * 100), whole.format(put.contracts), money(put.credit * 100 * put.contracts),
        money(put.strike * 100 * put.contracts), sharePrice(put.strike - put.credit)];
      if (chain) cells.push(put.bidProxy == null ? '—' : exact.format(put.bidProxy));
      appendRow(body, put.name, cells);
    }
    get('premiums').replaceChildren(wrap);
  }

  function position(item) {
    if (item.assigned) {
      return whole.format(item.assigned) + ' assigned in M' + item.firstAssignment +
        (item.called ? ' · ' + whole.format(item.called) + ' called away' : ' · ' + money(item.callPremium) + ' in calls');
    }
    if ('putPremium' in item) return 'No assignment · ' + money(item.putPremium) + ' in puts';
    if (item.decu) return whole.format(item.decu.sold) + ' sold via Decu · ' + item.decu.status;
    if (item.decuIssue) return item.decuIssue;
    if (item.call?.covered) return whole.format(item.call.sold) + ' called away · ' + money(item.call.premium) + ' in calls';
    if ('notes' in item) return item.notes + (item.notes === 1 ? ' note opened' : ' notes opened');
    return '—';
  }

  function renderCheckpoint() {
    const selected = comparison.scenarios[active].months[checkpoint];
    const ranks = ranked(selected.results);
    const {wrap, body} = makeTable('Strategy balances for month ' + (checkpoint + 1),
      ['Strategy', 'Gross P&L', 'Return', 'Shares held or due', 'Free cash and proceeds', 'Accu cash reserved', 'Open call liability', 'Activity through checkpoint']);
    selected.results.forEach((item, index) => {
      const row = appendRow(body, ui[index].label, [
        money(item.pnl), percentage(item.pnl / comparison.capital * 100), whole.format(item.shares),
        money(item.cash), item.reserved == null ? '—' : money(item.reserved),
        item.call?.liability ? money(item.call.liability) : '—', position(item)
      ]);
      row.cells[0].dataset.strategyTone = ui[index].tone;
      row.cells[1].append(label(ranks[index]));
    });
    get('checkpoint').replaceChildren(wrap);
  }

  function renderTimeline() {
    const scenario = comparison.scenarios[active];
    const {wrap, body} = makeTable(model.presets[active].name + ' monthly strategy comparison in USD', ['Month · NVDA', ...ui]);
    const last = scenario.months.length - 1;
    scenario.months.forEach(({mark, move, results}, month) => {
      const cells = results.map(result => {
        const cell = element('div', money(result.pnl), result.pnl < 0 ? 'gp-loss' : 'gp-gain');
        cell.append(element('small', percentage(result.pnl / comparison.capital * 100)));
        return cell;
      });
      const row = appendRow(body, 'M' + (month + 1) + ' · ' + move, cells);
      row.cells[0].append(element('small', money(mark)));
      const ranks = month === last ? ranked(results) : [];
      results.forEach((_, index) => {
        const cell = row.cells[index + 1];
        cell.dataset.strategyTone = ui[index].tone;
        cell.append(label(ranks[index]));
      });
    });
    get('timeline').replaceChildren(wrap);
    const month = get('month');
    month.replaceChildren(...scenario.months.map(({mark}, index) => {
      const choice = element('option', 'Month ' + (index + 1) + ' · ' + money(mark));
      choice.value = index;
      return choice;
    }));
    checkpoint = Math.min(checkpoint ?? last, last);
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
    const resultLabel = (item, index) => ui[index].label + ' ' + percentage(item.pnl / capital * 100) + ' (' + money(item.pnl) + ')';
    const cards = scenarios.map((scenario, index) => {
      const {mark, results} = scenario.months.at(-1);
      const ranks = ranked(results);
      const ordered = rank => {
        const indices = results.map((_, i) => i).filter(i => ranks[i]?.label.startsWith(rank))
          .sort((a, b) => ranks[a].label.localeCompare(ranks[b].label));
        return indices.length ? [1, 2].map(n => indices.filter(i => ranks[i].label === rank + ' ' + n)
          .map(i => resultLabel(results[i], i)).join(' / ')).filter(Boolean).join(' · ') : 'All plays tie.';
      };
      const overlay = [0, 1, 2].sort((a, b) => results[b].pnl - results[a].pnl);
      const assigns = results.slice(7).flatMap((item, i) => item.assigned
        ? [ui[i + 7].label + ' took ' + whole.format(item.assigned) + ' shares in M' + item.firstAssignment] : []);
      let risk = {drawdown: 0};
      results.forEach((_, strategy) => {
        let peak = capital;
        scenario.months.forEach(({results: positions}, month) => {
          const equity = capital + positions[strategy].pnl;
          const drawdown = (peak - equity) / peak * 100;
          if (drawdown > risk.drawdown) risk = {drawdown, strategy, month};
          peak = Math.max(peak, equity);
        });
      });
      const list = element('ul');
      list.append(
        analysisItem('Best two.', ordered('Best')),
        analysisItem('Worst two.', ordered('Worst')),
        analysisItem('Decu, covered call and holding.', overlay.map(i => resultLabel(results[i], i)).join(' · ') +
          (results[0].decu ? '. Decu sold ' + whole.format(results[0].decu.sold) + ' shares at ' + exact.format(results[0].decu.strike) + '.' : '. The Decu did not start.')),
        analysisItem('Short puts.', assigns.length ? assigns.join(' · ') + '.' : 'No put assignment on this path. These routes earned premiums while waiting in cash.'),
        analysisItem('Drawdown.', risk.drawdown > 0
          ? ui[risk.strategy].label + ' had the largest monthly peak-to-trough equity drop, ' + risk.drawdown.toFixed(2) + '% by M' + (risk.month + 1) + '.'
          : 'No strategy had a modeled month-end drawdown. Intramonth losses can be larger.')
      );
      const card = element('article', null, 'gp-strategy-analysis-card');
      card.append(element('h5', model.presets[index].name + ' · M' + scenario.months.length + ' at ' + money(mark)), list);
      return card;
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
      get('capital').textContent = money(comparison.capital) + ' starting cash per play · NVDA starts at ' +
        money(Math.round(settings.spot * 100)) + ' · ' + settings.months + ' months. The cash amount covers the largest tested rollover funding requirement.';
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
    }
  }

  get('tabs').append(...model.presets.map(({name}, index) => {
    const button = element('button', name);
    button.type = 'button';
    button.addEventListener('click', () => {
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
  });
  panel.addEventListener('change', event => {
    if (![get('month'), get('file')].includes(event.target)) render();
  });
  settingsPanel.addEventListener('change', render);
  settingsPanel.closest('#nvda-game-plan').addEventListener('nvda-rollover-scenario', render);
  render();
})();
