(() => {
  'use strict';
  const $ = name => document.getElementById('gld-beta-' + name);
  const model = GldQuoteComparisonModel;
  const navCompare = name => document.getElementById('gld-compare-' + name);
  const storageKey = 'mih:gld-accumulator-beta2:1:setups';
  const usd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
  const number = new Intl.NumberFormat('en-US');
  const money = value => usd.format(value);
  const pnl = value => (value > 0 ? '+' : '') + money(value);
  const percent = value => (value > 0 ? '+' : '') + value.toFixed(2) + '%';
  const quoteName = q => `${q.id} · ${q.months}M · ${q.strike}% strike · ${q.ko}% KO · ${q.guarantee}M guaranteed`;
  const {scenarios, paths: scenarioPaths} = GldBetaPriceModel;
  let history = [], historicalError = 'Loading Gold History…', latestStart, result, inspect;
  let setups = readSetups();

  function node(tag, text, cls) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  }

  function readTerms() {
    const terms = {months: Number($('tenor').value), strike: $('strike').valueAsNumber,
      ko: $('ko').valueAsNumber, guarantee: $('guarantee').valueAsNumber, days: $('days').valueAsNumber};
    if (!$('custom').reportValidity() || !model.validQuote(terms)) {
      throw Error('Enter a valid strike, knock-out, tenor, guarantee and observation count.');
    }
    return terms;
  }

  function setTenor() {
    const months = Number($('tenor').value);
    $('guarantee').max = $('days').min = months;
    $('days').value = AccumulatorModel.observationSchedule({months, minimum: 0}).days;
  }

  function renderHistory() {
    Metals.showHistory($('history'), history, 'close', 'GLD exchange closes from Gold History', 'USD/share', '#305b86');
  }

  function configureMode() {
    const historical = $('mode').value === 'history';
    $('date-label').hidden = !historical;
    for (const id of ['spot-label', 'preset-label', 'close-label']) $(id).hidden = historical;
    navCompare('reset').hidden = historical;
    $('path-help').textContent = historical
      ? 'Move the slider to the last observed close within each month. The share ledger uses every recorded daily fixing, including intra-month knock-outs.'
      : 'Drag a month on the price line or enter its close. Move the slider to value all selected quotes on that month.';
    if (!historical) {
      $('reference').textContent = history.length ? `Default starting price from Gold History · ${history.at(-1).date}` : historicalError;
      comparison.setReplay();
      return;
    }
    const replay = $('date').checkValidity() ? model.historicalWindow(history, $('date').value) : null;
    const message = latestStart ? `Choose a date from ${history[0].date} to ${latestStart.date} for a complete 12-month replay.` : historicalError;
    $('reference').textContent = replay
      ? `Trade ${replay.first.date} at ${money(replay.first.close)} · ${replay.observations.length} recorded fixings through ${replay.marks.at(-1).date}`
      : message;
    comparison.setReplay(replay, replay ? undefined : message);
  }

  function makeTable(target, caption, headings) {
    const table = node('table');
    table.createCaption().textContent = caption;
    const header = table.createTHead().insertRow();
    for (const label of headings) {
      const cell = node('th', label);
      cell.scope = 'col';
      header.append(cell);
    }
    target.replaceChildren(table);
    return table.createTBody();
  }

  function addRow(body, label, values, classes) {
    const row = body.insertRow();
    if (classes) row.className = classes;
    const heading = node('th', label);
    heading.scope = 'row';
    row.append(heading);
    for (const value of values) row.insertCell().textContent = value;
  }

  function renderLedger(run, sales, state) {
    const {outcome} = run;
    const body = makeTable($('ledger'), 'Monthly GLD share and cash ledger',
      ['Month / date', 'P&L (USD)', 'GLD close', 'Bought', 'Sold', 'Held', 'Purchase cost', 'Sale proceeds', 'Cash refunded', 'Event']);
    for (const [i, sale] of sales.entries()) {
      const m = i + 1, row = outcome.rows[i], date = state.replay?.marks[i].date;
      const classes = [m === state.month ? 'gld-beta-ledger-active' : '', m === outcome.koMonth ? 'gld-beta-ledger-ko' : ''].join(' ');
      addRow(body, `M${m}${date ? ' · ' + date : ''}`, [pnl(sale.pnl), money(state.closes[i]), number.format(sale.bought),
        number.format(sale.soldNow), number.format(sale.held), money(row?.cost ?? 0), money(sale.proceeds), money(row?.refund ?? 0),
        row?.status ?? (outcome.koDay ? 'After knock-out' : 'After maturity')], classes);
    }
  }

  function renderFixings({outcome, daily}, state) {
    const chart = $('fixings');
    const dated = state.replay;
    const observations = dated?.observations.slice(0, daily.length);
    const x = i => dated ? Date.parse(i ? observations[i - 1].date : dated.first.date) : i;
    const points = [state.spot, ...daily].map((price, i) => [x(i), price]);
    const ticks = dated ? [[x(0), dated.first.date], [x(daily.length), observations.at(-1).date]] :
      [[0, 'Trade'], [daily.length, 'Fixing ' + daily.length]];
    chart.querySelector('.history-plot').innerHTML = Metals.chart(points,
      'Daily GLD prices in USD per share with strike and knock-out', {ticks, color: '#305b86', guides: [
        {name: 'Strike', value: outcome.strike, color: '#24766b'}, {name: 'Knock-out', value: outcome.ko, color: '#7656a1'}
      ]});
    const exit = outcome.koDay ? ' · Knock-out ' + (dated ? observations[outcome.koDay - 1].date : 'at fixing ' + outcome.koDay) : '';
    chart.querySelector('figcaption').textContent = `${dated ? 'Recorded' : 'Interpolated'} fixings · Strike ${money(outcome.strike)} (teal) · Knock-out ${money(outcome.ko)} (purple)${exit}`;
  }

  function renderScenarios(quote, state) {
    const fragment = document.createDocumentFragment();
    const rows = [];
    const cases = scenarios.map(scenario => {
      const closes = GldQuoteComparison.scenarioPath(state.spot, scenario.id, scenarioPaths);
      const {outcome} = model.simulate(quote, state.spot, state.capital, closes);
      const outright = AccumulatorBenchmark.buyAndHold(outcome.payment, state.spot, outcome.exit.price);
      return {scenario, outcome, outright};
    });
    const best = Math.max(...cases.map(({outcome}) => outcome.exit.profit));
    const worst = Math.min(...cases.map(({outcome}) => outcome.exit.profit));
    for (const {scenario, outcome, outright} of cases) {
      const {exit, koDay} = outcome;
      const card = node('article', undefined, 'gld-beta-card');
      const title = node('h3', scenario.name);
      const rank = best === worst ? 'Tied across all three paths' : exit.profit === best ? 'Best of these three paths' :
        exit.profit === worst ? 'Worst of these three paths' : '';
      if (rank) title.append(node('small', rank, 'gld-beta-path-rank'));
      if (best !== worst && exit.profit === best) card.classList.add('gld-beta-best-path');
      if (best !== worst && exit.profit === worst) card.classList.add('gld-beta-worst-path');
      const button = node('button', 'Load scenario');
      button.type = 'button';
      button.setAttribute('aria-label', 'Load ' + scenario.name);
      button.addEventListener('click', () => loadScenario(scenario.id, true));
      card.append(title, node('strong', percent(exit.rate), exit.profit < 0 ? 'gld-beta-down' : 'gld-beta-up'),
        node('p', `${pnl(exit.profit)} P&L on ${money(outcome.payment)} paid`),
        node('p', `${koDay ? 'Knock-out on day ' + koDay : 'Maturity'} · M${exit.month} · ${money(exit.price)} per share`),
        node('p', `${number.format(exit.shares)} shares · ${money(exit.refunded)} refunded`),
        node('p', scenario.description), node('p', `Buy GLD outright ${pnl(outright.pnl)} P&L`, 'gld-beta-direct-case'), button);
      fragment.append(card);
      rows.push([scenario.name, money(exit.price), pnl(exit.profit), pnl(outright.pnl)]);
    }
    $('scenarios').replaceChildren(fragment);
    return rows;
  }

  function renderDetail() {
    $('detail').hidden = $('summary').hidden = !result;
    $('inspect').disabled = $('print').disabled = !result;
    if (!result) {
      $('scenarios').replaceChildren();
      $('client').replaceChildren(node('p', 'Choose a quote and price path to prepare the sheet.', 'hint'));
      return;
    }
    const available = result.ranked.map(row => row.quote);
    const select = $('inspect');
    if (!available.some(q => q.id === inspect)) inspect = available[0].id;
    const signature = available.map(q => q.id).sort().join('|');
    if (select.dataset.choices !== signature) {
      select.replaceChildren(...available.map(q => new Option(quoteName(q), q.id)));
      select.dataset.choices = signature;
    }
    select.value = inspect;
    const run = result.ranked.find(row => row.quote.id === inspect);
    const {quote, outcome} = run;
    const sell = $('sell').checkValidity() && $('sell').value ? $('sell').valueAsNumber : 0;
    const ledger = model.deliveryLedger(run, result.closes, sell);
    const mark = ledger[result.month - 1];
    const funding = money(outcome.payment);
    const holdings = run.series[result.month - 1];
    const refunded = (outcome.rows[result.month - 1] ?? outcome.end).refunded;
    const valuation = result.replay ? result.replay.marks[result.month - 1].date : 'Month ' + result.month;
    const tiles = [['Funding', funding], ['Shares per fixing', number.format(outcome.dailyShares)],
      ['Shares held', number.format(mark.held)], ['Cash refunded', money(refunded)], ['Sale proceeds', money(mark.saleCash)],
      ['P&L at valuation', pnl(mark.pnl)]];
    $('summary').innerHTML = Metals.metrics(tiles);
    $('summary').prepend(node('p', `${quote.id} · ${valuation} · ${holdings.knockedOut ? 'Knocked out' : holdings.matured ? 'Matured' : 'Accruing'}`, 'gld-beta-quote-line'));
    $('terms').textContent = `${quoteName(quote)} · ${outcome.days} fixings · ${outcome.guaranteeDay} guaranteed fixings · ${funding} funding`;
    renderFixings(run, result);
    renderLedger(run, ledger, result);
    const cases = renderScenarios(quote, result);
    $('client').innerHTML = Metals.metrics([
      ['Starting GLD price', money(result.spot)], ['Strike / KO', `${money(outcome.strike)} / ${money(outcome.ko)}`],
      ['Funding', funding], ['Shares held', number.format(mark.held)], ['Cash refunded', money(refunded)], ['P&L', pnl(mark.pnl)]
    ]);
    $('client').prepend(node('p', `${valuation} · ${result.replay ? 'Historical GLD replay' : 'Simulated GLD prices'} · ${sell}% sold on delivery`, 'hint'));
    $('client').prepend(node('p', quoteName(quote), 'gld-beta-client-name'));
    const table = node('div', undefined, 'table-wrap');
    $('client').append(table, node('p', 'Illustrative funded Normal model. Scenario rows value acquired shares at knock-out or maturity.', 'hint'));
    const body = makeTable(table, 'Scenario prices and P&L at exit', ['Scenario', 'GLD close', 'Accumulator', 'Buy GLD outright']);
    for (const [label, ...values] of cases) addRow(body, label, values);
  }

  function readSetups() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(saved) ? saved.filter(item => typeof item?.name === 'string' && Array.isArray(item?.setup?.terms)) : [];
    } catch { return []; }
  }

  function renderSetups() {
    $('saves').replaceChildren();
    for (const [i, item] of setups.entries()) {
      const li = node('li');
      const load = node('button', 'Load ' + item.name);
      const remove = node('button', 'Remove');
      load.type = remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove ' + item.name);
      load.addEventListener('click', () => {
        comparison.loadSetup(item.setup);
        $('mode').value = item.mode === 'history' ? 'history' : 'scenario';
        $('date').value = item.date || '';
        $('sell').value = item.sell ?? 0;
        $('save-name').value = item.name;
        inspect = item.inspect;
        configureMode();
        $('save-status').textContent = `Loaded ${item.name}.`;
      });
      remove.addEventListener('click', () => recordSetups(setups.filter((_, index) => index !== i), `Removed ${item.name}.`));
      li.append(load, remove);
      $('saves').append(li);
    }
  }

  function recordSetups(next, message) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setups = next;
      renderSetups();
      $('save-status').textContent = message;
    } catch { $('save-status').textContent = 'This browser could not save your setup.'; }
  }

  function loadScenario(preset, scroll = false) {
    if ($('mode').value === 'history') {
      if (result?.replay) navCompare('spot').value = result.spot;
      $('mode').value = 'scenario';
      configureMode();
    }
    comparison.setPreset(preset);
    if (scroll) location.hash = 'overview';
  }

  const presetButtons = [...document.querySelectorAll('[data-gld-case]')];
  const priceView = GldBetaPriceChart.mount({getHistory: () => history, getQuote: () => inspect, refresh: () => comparison.refresh()});
  const comparison = GldQuoteComparison.mount(readTerms, {priceView, scenarioPaths, onUpdate(next) {
    result = next;
    const preset = $('mode').value === 'scenario' ? navCompare('preset').value : null;
    for (const button of presetButtons) button.setAttribute('aria-pressed', String(button.dataset.gldCase === preset));
    renderDetail();
  }});
  for (const button of presetButtons) button.addEventListener('click', () => loadScenario(button.dataset.gldCase));
  $('mode').addEventListener('change', configureMode);
  $('date').addEventListener('change', configureMode);
  $('tenor').addEventListener('change', setTenor);
  $('custom').addEventListener('submit', event => { event.preventDefault(); navCompare('add').click(); });
  $('inspect').addEventListener('change', () => { inspect = $('inspect').value; comparison.refresh(); });
  $('sell').addEventListener('input', renderDetail);
  $('range').addEventListener('change', renderHistory);
  $('print').addEventListener('click', () => window.print());
  $('open-replay').addEventListener('click', () => { $('mode').value = 'history'; configureMode(); location.hash = 'setup'; });
  $('save').addEventListener('click', () => {
    const name = $('save-name').value.trim();
    if (!name || !result) {
      $('save-status').textContent = 'Enter a setup name and choose a valid path with at least one quote.';
      return;
    }
    const item = {name, setup: comparison.getSetup(), mode: $('mode').value, date: $('date').value, sell: $('sell').value, inspect};
    recordSetups([...setups, item], `Saved ${name}.`);
  });
  renderSetups();

  async function loadPricing() {
    try {
      const response = await fetch('../data/metals/gld-accumulator-pricing.json', {cache: 'no-cache'});
      if (!response.ok) throw Error('Pricing request failed.');
      const pricing = model.readPricing(await response.text());
      const priced = pricing.rows.filter(row => row.strike !== null).length;
      $('pricing-stamp').textContent = `${pricing.addedDate ?? pricing.requestDate} · ${pricing.issuer ?? 'Saved pricing'} · ${priced} quoted strikes · Normal · Monthly settlement`;
      comparison.setPricing(pricing);
    } catch {
      $('pricing-stamp').textContent = 'Saved pricing is unavailable. You can enter custom GLD terms below.';
      comparison.setPricing();
    }
  }

  async function loadHistory() {
    try {
      history = (await Metals.series('gld')).filter(row => Number.isFinite(row.close) && row.close > 0);
      if (!history.length) throw Error('Gold History is unavailable. Enter a starting price for a simulation.');
      const latest = history.at(-1);
      latestStart = history.findLast(row => model.anniversary(row.date, 12) <= latest.date);
      $('latest').textContent = money(latest.close);
      $('latest-date').textContent = latest.date;
      $('open-replay').disabled = !latestStart;
      $('date').min = history[0].date;
      $('date').max = latestStart?.date ?? '';
      if (!$('date').value) $('date').value = latestStart?.date ?? '';
      historicalError = 'Gold History does not yet cover a full 12-month replay.';
      comparison.setReference(latest.close);
    } catch {
      historicalError = 'Gold History is unavailable. Enter a starting GLD price for a simulation.';
      $('latest-date').textContent = 'Gold History unavailable';
    }
    renderHistory();
    configureMode();
  }

  loadPricing();
  loadHistory();
})();
