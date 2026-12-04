(() => {
  'use strict';

  const panel = document.querySelector('#nvda-option-chain');
  if (!panel) return;
  const get = id => panel.querySelector('#npc-' + id);
  const model = window.NvdaPutModel;
  const status = get('status');
  if (!model) {
    status.textContent = 'The pricing model could not load. Reload the page to try again.';
    return;
  }

  const baseDate = '2026-12-04';
  const tenors = Array.from({length: 12}, (_, index) => {
    const months = index + 1;
    const target = model.addHorizon(baseDate, months, 'months');
    return {months, target, quote: model.nearest(target)};
  });
  const quantities = [...panel.querySelectorAll('[data-npc-horizon]')];
  const units = [...panel.querySelectorAll('[data-npc-unit]')];
  const head = get('table-head');
  const body = get('table-body');
  const foot = get('table-foot');
  const detail = get('detail');
  const moneyFormat = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
  const spotFormat = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2
  });
  const dateFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric'
  });
  const dateLabel = iso => dateFormat.format(new Date(iso + 'T00:00:00Z'));
  const priceLabel = price => price > 0 && price < 0.005 ? '<$0.01' : moneyFormat.format(price);
  let currentCells = [];
  let timer;

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function header(label, subtitle) {
    const th = element('th', label);
    th.scope = 'col';
    if (subtitle) {
      th.append(document.createElement('br'), element('small', subtitle));
    }
    return th;
  }

  function quotedOrModelledCell(value, info) {
    const td = document.createElement('td');
    if (value === null) {
      td.textContent = 'Expired';
      td.className = 'npc-expired';
      td.title = 'This contract had already expired on ' + dateLabel(info.quote.expiry) + '.';
      return td;
    }
    const button = element('button', info.iv ? (100 * value).toFixed(2) + '%' : priceLabel(value));
    button.type = 'button';
    button.className = 'npc-price';
    button.dataset.cell = String(currentCells.length);
    const context = info.source || info.iv ? 'source snapshot' : dateLabel(info.date);
    button.setAttribute('aria-label', info.label + ', ' + dateLabel(info.quote.expiry) +
      ' put, ' + context + ', ' + button.textContent + '. Show workings');
    currentCells.push({...info, value});
    td.append(button);
    return td;
  }

  function showCell(info) {
    const {quote, value} = info;
    const title = element('strong', dateLabel(quote.expiry) + ' · $140 put');
    let description;
    if (info.source || info.iv) {
      description = 'The 3 Dec 2026 snapshot shows ' + moneyFormat.format(quote.premium) +
        ' per share at ' + quote.time + '. Using the supplied $150 reference price, the model fits an annualised implied volatility of ' +
        (model.impliedVol(quote) * 100).toFixed(2) + '% to this contract.';
    } else {
      const intrinsic = Math.max(model.STRIKE - info.spot, 0);
      const days = model.daysBetween(info.date, quote.expiry);
      description = dateLabel(info.date) + ' at ' + spotFormat.format(info.spot) + ' per share. ' +
        (days === 0 ? 'Expiry payoff' : 'Theoretical premium') + ' ' + priceLabel(value) +
        ' per share, including ' + moneyFormat.format(intrinsic) + ' of intrinsic value and ' +
        priceLabel(Math.max(0, value - intrinsic)) + ' of time value. ' +
        days + (days === 1 ? ' calendar day' : ' calendar days') + ' to expiry. Fitted IV ' +
        (100 * model.impliedVol(quote)).toFixed(2) + '%.';
    }
    detail.replaceChildren(title, element('p', description));
    detail.hidden = false;
    detail.focus({preventScroll: true});
    detail.scrollIntoView({block: 'nearest'});
  }

  function clearResults(message) {
    currentCells = [];
    head.replaceChildren();
    body.replaceChildren();
    foot.replaceChildren();
    for (const id of ['source-avg', 'now-avg', 'change']) get(id).textContent = '—';
    detail.hidden = true;
    status.textContent = message;
  }

  function getScenarios(date) {
    return [{label: 'Now', date}].concat(quantities.map((input, i) => {
      const n = input.valueAsNumber;
      const unit = units[i].value;
      if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Enter whole, non-negative time horizons.');
      const end = model.addHorizon(date, n, unit);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) throw new RangeError('Choose a horizon ending by the year 9999.');
      return {label: '+' + n + ' ' + (n === 1 ? unit.slice(0, -1) : unit), date: end};
    }));
  }

  function render() {
    const date = get('date').value;
    const spotInput = get('spot');
    const spot = spotInput.valueAsNumber;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < model.QUOTE_DATE) {
      clearResults('Choose a valuation date on or after 3 Dec 2026.');
      return;
    }
    if (!spotInput.validity.valid || !Number.isFinite(spot) || spot <= 0) {
      clearResults('Enter a positive NVDA share price in dollars and cents.');
      return;
    }
    let scenarios;
    try {
      scenarios = getScenarios(date);
    } catch {
      clearResults('Enter whole, non-negative horizons ending by the year 9999.');
      return;
    }

    const heading = document.createElement('tr');
    heading.append(header('Target'), header('Nearest expiry'), header('Fitted IV'), header('Quoted', 'At $150'));
    scenarios.forEach(s => heading.append(header(s.label, dateLabel(s.date))));
    head.replaceChildren(heading);

    currentCells = [];
    detail.hidden = true;
    const totals = Array(scenarios.length + 1).fill(0);
    const open = Array(scenarios.length).fill(0);
    const priceCache = new Map();
    const rows = document.createDocumentFragment();
    for (const {months, target, quote} of tenors) {
      const tr = document.createElement('tr');
      const th = element('th', months + 'M');
      th.scope = 'row';
      th.title = 'Target ' + dateLabel(target);
      const expiryCell = element('td', dateLabel(quote.expiry));
      expiryCell.title = 'Nearest quoted expiry to ' + dateLabel(target);
      tr.append(th, expiryCell,
        quotedOrModelledCell(model.impliedVol(quote), {quote, iv: true, label: 'Fitted implied volatility'}),
        quotedOrModelledCell(quote.premium, {quote, source: true, label: 'Quoted premium'}));
      totals[0] += quote.premium;
      for (const [i, s] of scenarios.entries()) {
        const key = quote.expiry + '/' + s.date;
        if (!priceCache.has(key)) priceCache.set(key, model.value(quote, spot, s.date));
        const value = priceCache.get(key);
        if (value !== null) {
          open[i]++;
          totals[i + 1] += value;
        }
        tr.append(quotedOrModelledCell(value, {quote, spot, date: s.date, label: s.label + ' premium'}));
      }
      rows.append(tr);
    }
    body.replaceChildren(rows);

    const summary = document.createDocumentFragment();
    for (const [label, divisor] of [['Sum of premiums', 1], ['Average · sum ÷ 12', tenors.length]]) {
      const tr = document.createElement('tr');
      const th = element('th', label);
      th.scope = 'row';
      th.colSpan = 3;
      tr.append(th);
      totals.forEach((v, i) => {
        const td = element('td', priceLabel(v / divisor));
        if (divisor !== 1 && i && open[i - 1] < tenors.length) {
          td.append(document.createElement('br'), element('small', open[i - 1] + '/12 live'));
        }
        tr.append(td);
      });
      summary.append(tr);
    }
    foot.replaceChildren(summary);
    const count = tenors.length;
    const change = (totals[1] - totals[0]) / count;
    get('source-avg').textContent = moneyFormat.format(totals[0] / count);
    get('now-avg').textContent = priceLabel(totals[1] / count);
    get('change').textContent = (change < 0 ? '−' : change > 0 ? '+' : '') + moneyFormat.format(Math.abs(change));
    status.textContent = 'Scenario at ' + spotFormat.format(spot) + ' on each date. The right to sell at $140 has ' +
      moneyFormat.format(Math.max(0, model.STRIKE - spot)) + ' of intrinsic value per share. Select a premium for its workings.';
  }

  function scheduleRender() {
    clearTimeout(timer);
    timer = setTimeout(render, 75);
  }
  panel.addEventListener('input', scheduleRender);
  panel.addEventListener('change', scheduleRender);
  body.addEventListener('click', event => {
    const button = event.target.closest('button[data-cell]');
    if (button && currentCells[button.dataset.cell]) showCell(currentCells[button.dataset.cell]);
  });
  get('reset').addEventListener('click', () => {
    clearTimeout(timer);
    get('spot').value = get('spot').defaultValue;
    get('date').value = get('date').defaultValue;
    quantities.forEach(input => { input.value = input.defaultValue; });
    units.forEach(select => { select.selectedIndex = [...select.options].findIndex(option => option.defaultSelected); });
    render();
  });
  render();
})();
