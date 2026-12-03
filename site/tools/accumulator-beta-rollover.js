(() => {
  'use strict';

  const planner = document.getElementById('nvda-rollover');
  if (!planner) return;
  const gamePlan = planner.closest('#nvda-game-plan');
  const M = window.AccumulatorRolloverModel;
  const get = part => planner.querySelector('[data-roll-' + part + ']');
  const field = part => planner.querySelector('[data-roll-input="' + part + '"]');
  const quotePicker = get('quote');
  const quotes = Accumulator.quotes.filter(q => q.id.startsWith('sn-') && Number.isFinite(q.strike))
    .sort((a, b) => b.months - a.months || a.ko - b.ko || a.minimum - b.minimum);
  const byId = new Map(quotes.map(quote => [quote.id, quote]));
  const [baseId, first115, first120] = M.defaultQuoteIds;
  const maxNotes = M.maximumMonths;
  const chosen = Array(maxNotes).fill(byId.has(baseId) ? baseId : '');
  const pending = Array(maxNotes - 1).fill(false);
  const stageName = index => index ? 'After KO ' + index : 'Open Accu 1';
  const fmt = window.AccumulatorFormat;
  const shares = value => fmt.shares(value);
  const usdCompact = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0});
  const usdCents = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 2,
    minimumFractionDigits: 0});
  const price = amount => usdCents.format(amount);
  const roundedDollars = value => {
    if (get('precision').checked || (value !== 0 && Math.abs(value) < 100)) return price(value / 100);
    return usdCompact.format(value / 100);
  };
  let selected = 0;
  let snapshotMonth = 4;
  let comparisons = [];
  let result;
  let path;
  let settings;

  function element(name, text) {
    const node = document.createElement(name);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function row(first, cells) {
    const tr = element('tr');
    const heading = element('th', first);
    heading.scope = 'row';
    tr.append(heading, ...cells.map(value => {
      const cell = element('td');
      cell.append(value);
      return cell;
    }));
    return tr;
  }

  function metric(label, value) {
    const item = element('div');
    const amount = element('dd');
    amount.append(value);
    item.append(element('dt', label), amount);
    return item;
  }

  function valueButton(label, value, kind, help, suffix = '') {
    const exact = kind === 'cash' ? price(value / 100) : kind === 'price' ? price(value) : shares(value);
    const shown = (kind === 'cash' ? roundedDollars(value) : exact) + suffix;
    const button = element('button', shown);
    button.type = 'button';
    button.className = 'gp-value';
    button.dataset.gpValueLabel = label;
    button.dataset.gpValueExact = exact + suffix;
    button.dataset.gpValueHelp = help;
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-label', label + ' · ' + shown + ' · Explain this value');
    return button;
  }

  function grossPnl(test) {
    return valueButton('Gross P&L', test.netGain, 'cash', 'Value of shares still held or due plus Decu proceeds minus the accrued Accu purchase cost. ' +
      price(test.remainingValue / 100) + ' + ' + price(test.saleProceeds / 100) + ' − ' + price(test.cost / 100) + '.');
  }

  function freshCash(test) {
    return valueButton('Fresh cash in', test.injected, 'cash', 'Initial cash plus every top-up through the selected month. Recycled Accu cash and Decu proceeds are excluded.');
  }

  function remainingShares(test) {
    return valueButton('Shares left', test.remainingShares, 'shares', 'Accu shares acquired or due minus shares sold by the Decu. ' +
      shares(test.shares) + ' − ' + shares(test.decu?.sold ?? 0) + ' shares.');
  }

  function button(text, value) {
    const node = element('button', text);
    node.type = 'button';
    node.dataset.rollStage = value;
    return node;
  }

  function outcome(leg) {
    if (!leg) return 'Hold cash and shares.';
    const {status, mark, endDay, acquired, terms, inTransit} = leg;
    if (status === 'KO') {
      return 'KO at ' + price(mark) + ' · day ' + endDay + '. ' + shares(acquired) +
        ' shares ' + (inTransit ? 'due, settlement pending.' : 'assumed received before the next decision.');
    }
    if (status === 'Maturity') return 'Matures on day ' + endDay + ' · ' + shares(acquired) + ' shares.';
    return 'Open at ' + price(mark) + ' · ' + shares(acquired) + ' shares acquired or due by day ' + endDay +
      '. KO requires an eligible close at or above ' + price(terms.ko) + '.';
  }

  function rankingBadge(test, best, worst) {
    const rank = best === worst ? 'Tie' : test.netGain === best ? 'Best' : test.netGain === worst ? 'Worst' : '';
    if (!rank) return '';
    const badge = element('small', rank);
    badge.className = 'gp-rank gp-' + rank.toLowerCase();
    return badge;
  }

  function applyPnlTone(node, value) {
    node.classList.toggle('gp-loss', value < 0);
    node.classList.toggle('gp-gain', value > 0);
  }

  function comparisonRow({name, id, test}, best, worst) {
    if (!test) {
      const missing = row(name, ['Quote unavailable']);
      missing.dataset.gpStrategy = id;
      missing.cells[1].colSpan = 12;
      return missing;
    }
    const first = test.legs.find(leg => leg.status === 'KO');
    const tr = row(name, [grossPnl(test), freshCash(test),
      valueButton('Notes opened', test.legs.length, 'shares', 'Count of Accu notes opened through this checkpoint, including any note that has just opened.'),
      valueButton('Knock-outs', test.kos, 'shares', 'Count of Accu notes that triggered a KO at an eligible closing price.'),
      first ? valueButton('First KO fixing', first.mark, 'price', 'Modeled NVDA close on the first eligible observation day that met a note’s KO barrier.', ' · day ' + first.endDay) : '—',
      valueButton('Shares bought or due', test.shares, 'shares', 'Shares bought or due across the Accu notes before any Decu sale.'),
      valueButton('Decu shares sold', test.decu?.sold ?? 0, 'shares', 'Whole shares per scheduled sale day multiplied by the sale days through this checkpoint.'),
      valueButton('Decu proceeds', test.saleProceeds, 'cash', 'Modeled Decu shares sold multiplied by the agreed sell strike.'),
      remainingShares(test),
      valueButton('Purchase cost', test.cost, 'cash', 'Accrued share purchases across all Accu notes, valued at each note’s buy strike.'),
      valueButton('Retained share value', test.remainingValue, 'cash', 'Shares left multiplied by the NVDA close at this checkpoint.'),
      valueButton('Cash in open Accu', test.reserved, 'cash', 'Amount reserved in the current Accu after accrued purchases through this checkpoint.')
    ]);
    tr.dataset.gpStrategy = id;
    applyPnlTone(tr.cells[1], test.netGain);
    tr.cells[1].append(rankingBadge(test, best, worst));
    return tr;
  }

  function checkpointRow(month, day, mark) {
    const tr = element('tr');
    tr.className = 'gp-month-break';
    tr.id = 'gp-compare-month-' + month;
    tr.dataset.gpComparisonMonth = month;
    const th = element('th');
    th.colSpan = 13;
    const label = element('span', 'Month ' + month + ' · ');
    label.append(valueButton('NVDA close', mark, 'price', 'The modeled NVDA closing price on trading day ' + day + '.'),
      ' · day ' + day);
    th.append(label);
    tr.append(th);
    return tr;
  }

  function compare() {
    const benchmarks = [
      {id: 'roll105', name: settings.decu ? '105% KO rolls + Decu' : '105% KO rolls', ids: Array(maxNotes).fill(baseId), decu: settings.decu},
      {id: 'roll115', name: '115% KO from entry', ids: Array(maxNotes).fill(first115)},
      {id: 'roll120', name: '120% KO from entry', ids: Array(maxNotes).fill(first120)}
    ];
    const baseline = chosen.every(id => id === baseId) && pending.every(value => !value);
    if (!baseline) benchmarks.unshift({id: 'custom', name: 'Your rollover choices', ids: chosen, pending, decu: settings.decu});
    const rows = [];
    comparisons = [];
    for (let month = 3; month <= settings.months; month++) {
      const day = month * settings.interval;
      const market = path.slice(0, day + 1);
      const entries = benchmarks.map(item => ({id: item.id, name: item.name, test: item.ids.some(id => id && !byId.has(id)) ? null :
        M.evaluate(market, item.ids.map(id => byId.get(id)), settings.budget, item.pending, settings.unavailable, {decu: item.decu})}));
      const pnl = entries.flatMap(item => item.test ? [item.test.netGain] : []);
      const mark = market.at(-1);
      const divider = checkpointRow(month, day, mark);
      const best = Math.max(...pnl);
      const worst = Math.min(...pnl);
      comparisons.push({month, day, mark, entries, best, worst});
      rows.push(divider, ...entries.map(item => {
        const line = comparisonRow(item, best, worst);
        line.dataset.gpComparisonMonth = month;
        line.setAttribute('aria-describedby', divider.id);
        return line;
      }));
    }
    get('compare').replaceChildren(...rows);
    snapshotMonth = Math.min(snapshotMonth, settings.months);
    renderMonthChips();
    renderSnapshot();
    const quoted = [baseId, first115, first120].map(id => byId.get(id)).filter(Boolean);
    const terms = quoted.map(q => q.ko + '% KO · ' + q.minimum + 'M GM / ' + q.months + 'M · ' + fmt.quote(q.strike) + ' strike');
    gamePlan.querySelector('[data-roll-compare-note]').textContent = (quoted.length ? 'JPM indications · ' + Accumulator.indicationDates(quoted) + '. ' : '') +
      terms.join(' | ') + '. The 115% and 120% routes start with one note each, then reopen the same terms at the new spot after each KO. The next note begins observing on the following trading day.';
  }

  function renderMonthChips() {
    const nav = get('month-links');
    if (nav.childElementCount === comparisons.length) return;
    const focused = nav.contains(document.activeElement);
    nav.replaceChildren(...comparisons.map(({month}) => {
      const chip = element('button', 'M' + month);
      chip.type = 'button';
      chip.dataset.rollMonth = month;
      chip.setAttribute('aria-label', 'Compare month ' + month);
      return chip;
    }));
    if (focused) nav.querySelector('[data-roll-month="' + snapshotMonth + '"]').focus({preventScroll: true});
  }

  function snapshotCard({id, name, test}, best, worst) {
    const card = element('article');
    card.className = 'gp-snapshot-card';
    card.dataset.gpStrategy = id;
    const title = element('header');
    title.append(element('h5', name));
    card.append(title);
    if (!test) {
      card.append(element('p', 'Quote unavailable'));
      return card;
    }
    title.append(rankingBadge(test, best, worst));
    const metrics = element('dl');
    metrics.className = 'gp-snapshot-metrics';
    const pnl = metric('Gross P&L', grossPnl(test));
    applyPnlTone(pnl, test.netGain);
    metrics.append(pnl, metric('Fresh cash in', freshCash(test)), metric('Shares left', remainingShares(test)));
    card.append(metrics);
    return card;
  }

  function renderSnapshot() {
    const checkpoint = comparisons.find(({month}) => month === snapshotMonth);
    if (!checkpoint) return;
    const {month, day, mark, entries, best, worst} = checkpoint;
    const monthLinks = get('month-links');
    for (const chip of monthLinks.children) {
      chip.setAttribute('aria-pressed', String(Number(chip.dataset.rollMonth) === month));
    }
    const activeChip = monthLinks.querySelector('[aria-pressed="true"]');
    const visible = monthLinks.getBoundingClientRect();
    const chip = activeChip.getBoundingClientRect();
    if (chip.left < visible.left) monthLinks.scrollLeft += chip.left - visible.left - 3;
    else if (chip.right > visible.right) monthLinks.scrollLeft += chip.right - visible.right + 3;
    const title = element('h4', 'Month ' + month);
    const close = element('p', 'NVDA ');
    close.append(valueButton('NVDA close', mark, 'price', 'The modeled NVDA closing price on trading day ' + day + '.'),
      ' · trading day ' + day);
    const heading = element('header');
    heading.className = 'gp-snapshot-heading';
    heading.append(title, close);
    const grid = element('div');
    grid.className = 'gp-snapshot-grid';
    grid.append(...entries.map(item => snapshotCard(item, best, worst)));
    const snapshot = get('snapshot');
    snapshot.dataset.rollActiveMonth = month;
    snapshot.replaceChildren(heading, grid);
    renderDecuImpact(entries.find(item => item.id === 'roll105')?.test, checkpoint);
  }

  function renderDecuImpact(roll, {month, day}) {
    const summary = get('decu-summary');
    const impact = get('decu-impact');
    const stats = get('decu-stats');
    if (summary) summary.hidden = !settings.decu;
    if (stats) stats.replaceChildren();
    if (!settings.decu) return;
    if (!roll?.decu) {
      impact.textContent = '105% route · Month ' + month + '. ' + (roll?.decuIssue ||
        'A covered Decu needs three Accu KOs and enough eligible shares to start.');
      if (stats) stats.hidden = true;
      return;
    }
    const {decu, holdDifference} = roll;
    const strikeReached = path.slice(decu.entryDay, day + 1).some(close => close >= decu.strike);
    impact.textContent = '105% route · Month ' + month + ' · Sell strike ' + price(decu.strike) + '.' +
      (strikeReached ? '' : ' NVDA stayed below the sell strike.') +
      (decu.koDay ? ' Downside KO at ' + price(decu.ko) + ' on day ' + decu.koDay + '.' : '');
    if (!stats) return;
    stats.hidden = false;
    stats.replaceChildren(
      metric('Shares sold', valueButton('Decu shares sold', decu.sold, 'shares',
        'Modeled whole shares sold at the Decu strike through this month, taking into account the guarantee and any downside KO.')),
      metric('Gross sale proceeds', valueButton('Gross Decu sale proceeds', roll.saleProceeds, 'cash',
        shares(decu.sold) + ' shares × ' + price(decu.strike) + ' sell strike.')),
      metric('Difference vs holding', valueButton('Difference vs holding', holdDifference, 'cash',
        'Gross Decu sale proceeds minus the value of those same shares at the checkpoint close of ' + price(roll.mark) + '.'))
    );
  }

  function navigate(index) {
    selected = index;
    renderDecision();
    get('heading').focus({preventScroll: true});
    if (window.matchMedia('(max-width: 700px)').matches) get('detail').scrollIntoView({block: 'nearest'});
  }

  function renderDecision() {
    const reachable = Math.min(result.kos, maxNotes - 1);
    selected = Math.min(selected, reachable);
    const prior = result.legs[selected - 1];
    const leg = result.legs[selected];
    const spot = prior?.mark ?? path[0];
    const stage = selected + 1;
    const inventoryInvalid = !get('unavailable').validity.valid;
    const gate = M.decumulatorGate(result.legs[2]?.status === 'KO' ? result.legs[2] : null);
    get('detail').dataset.rollStage = selected;
    const visibleStages = Math.min(maxNotes, Math.max(4, reachable + 2));
    get('nodes').replaceChildren(...Array.from({length: visibleStages}, (_, index) => {
      const li = element('li');
      const previous = result.legs[index - 1];
      const enabled = index <= reachable;
      const label = enabled ? price(previous?.mark ?? path[0]) : 'Awaiting KO ' + index;
      const node = button(stageName(index) + ' · ' + label, index);
      node.disabled = !enabled;
      node.setAttribute('aria-pressed', String(selected === index));
      if (enabled && index === 3 && result.decu) {
        node.append(element('small', 'Accu 4 + Decu'));
      } else if (enabled && result.legs[index]) {
        node.append(element('small', 'Accu ' + (index + 1) + ' · ' + result.legs[index].quote.ko + '% KO'));
      }
      node.addEventListener('click', () => navigate(index));
      li.append(node);
      return li;
    }));

    get('at').textContent = stageName(selected) + ' · day ' + (prior?.endDay ?? 0);
    get('heading').textContent = 'NVDA ' + price(spot) + (selected ? ' after KO ' + selected : ' at entry');
    const decisionMetrics = [];
    if (prior) {
      const availableLabel = selected > 3 ? 'Available shares before Decu sales' : 'Settled, available shares';
      decisionMetrics.push(
        metric('Shares from this KO', valueButton('Shares from this KO', prior.acquired, 'shares',
          'Shares the modeled note acquired or owes at this KO.', prior.inTransit ? ' due' : '')),
        metric('Shares across completed notes', valueButton('Shares across completed notes', prior.shares, 'shares',
          'Total shares acquired or due from all Accu notes completed through this KO.')),
        metric(availableLabel, valueButton(availableLabel, prior.eligibleShares, 'shares',
          'Settled shares less the shares marked unavailable, before allowing for any Decu sales.')),
        metric('Refund from this KO', valueButton('Refund from this KO', prior.release, 'cash',
          'Refund due from the note after its KO, including any refund still settling.', prior.inTransit ? ' pending' : '')),
        metric('Cash available to roll', valueButton('Cash available to roll', prior.cash, 'cash',
          'Uncommitted cash available at this decision. Only settled refunds enter this balance.'))
      );
      if (prior.awaitingCash) {
        decisionMetrics.push(metric('Total refunds pending', valueButton('Total refunds pending', prior.awaitingCash, 'cash',
          'Total refunds from earlier notes that are still settling.')));
      }
    }
    const topUpLabel = selected ? 'Top up for Accu ' + stage : 'Fresh cash for Accu 1';
    if (leg) {
      decisionMetrics.push(
        metric('Funding for Accu ' + stage, valueButton('Funding for Accu ' + stage, leg.funding, 'cash',
          'The higher of the funding target and the note payment after whole-share sizing.')),
        metric(topUpLabel, valueButton(topUpLabel, leg.topUp, 'cash',
          'Funding for the note minus usable cash carried forward, with a minimum of $0.'))
      );
    }
    get('metrics').replaceChildren(...decisionMetrics);
    get('settlement-row').hidden = !prior;
    get('settlement').checked = !pending[selected - 1];
    quotePicker.value = chosen[selected];
    get('shortcuts').replaceChildren(...M.defaultQuoteIds.flatMap((id, index) => {
      const quote = byId.get(id);
      if (!quote) return [];
      const quick = element('button', quote.ko + '% KO');
      quick.type = 'button';
      quick.dataset.rollQuoteId = id;
      quick.dataset.gpStrategy = ['roll105', 'roll115', 'roll120'][index];
      quick.setAttribute('aria-pressed', String(chosen[selected] === id));
      return [quick];
    }));
    const outcomeLine = get('outcome');
    outcomeLine.textContent = outcome(leg);
    if (leg) {
      outcomeLine.prepend('Buy strike ', valueButton('Buy strike', leg.terms.strike, 'price',
        fmt.quote(leg.quote.strike) + ' of the note’s NVDA entry spot, rounded to cents.'), ' · KO barrier ',
        valueButton('KO barrier', leg.terms.ko, 'price', fmt.quote(leg.quote.ko) + ' of the note’s NVDA entry spot, rounded to cents.'), '. ');
    }
    get('decu').hidden = selected !== 3;
    get('decu-status').textContent = shares(gate.shares) + ' eligible shares worth ' + roundedDollars(gate.value) +
      ' at ' + price(spot) + '. ' + (gate.eligible
        ? 'USD 160,000 share-value threshold met.'
        : 'Need ' + shares(gate.needed) + ' shares in total. Short by ' +
          shares(Math.max(0, gate.needed - gate.shares)) + ' shares (' + roundedDollars(gate.shortfall) + ' of market value).');
    if (inventoryInvalid) get('decu-status').textContent = 'Enter a whole number of unavailable shares.';
    if (result.decuIssue) get('decu-status').textContent += ' ' + result.decuIssue;
    if (result.decu) {
      const {sold, sharesPerDay, strike} = result.decu;
      get('decu-status').textContent += ' The simulation schedules ' + shares(sharesPerDay) + ' shares per day at ' +
        price(strike) + ' and models ' + shares(sold) + ' shares sold by month ' + settings.months + '.';
    }
    const decuLink = get('decu-link');
    decuLink.hidden = inventoryInvalid || !gate.eligible || !leg;
    if (!decuLink.hidden) {
      const params = new URLSearchParams({rollSpot: spot.toFixed(2), rollShares: String(gate.shares)});
      decuLink.href = 'decumulator-beta.html?' + params;
    } else {
      decuLink.removeAttribute('href');
    }
    const next = get('next');
    next.hidden = !leg || leg.status !== 'KO' || stage === maxNotes;
    if (!next.hidden) {
      next.textContent = 'Continue to KO ' + stage + ' · ' + price(leg.mark);
      next.dataset.rollStage = stage;
    }
  }

  function ledgerRow(leg, index) {
    const status = element('span', leg.status + ' · ');
    status.append(valueButton('Outcome spot', leg.mark, 'price',
      'Modeled NVDA close when the note knocked out or matured, or its latest modeled close if still open.',
      ' · day ' + leg.endDay));
    return row('Accu ' + (index + 1), [
      valueButton('Entry spot', leg.spot, 'price', 'NVDA reference price when this modeled note opened.', ' · day ' + leg.entryDay),
      valueButton('Buy strike', leg.terms.strike, 'price', fmt.quote(leg.quote.strike) + ' of this note’s entry spot, rounded to cents.'),
      valueButton('KO barrier', leg.terms.ko, 'price', 'The NVDA closing level needed for this note to knock out on an eligible day.',
        ' (' + fmt.quote(leg.quote.ko) + ')'),
      status,
      valueButton('Shares this note', leg.acquired, 'shares', 'Shares purchased or due under this note through the modeled horizon.',
        leg.inTransit ? ' due' : ''),
      valueButton('Cumulative shares', leg.shares, 'shares', 'Shares acquired or due through this Accu note, before Decu sales.'),
      valueButton('Purchase cost', leg.spent, 'cash', shares(leg.acquired) + ' shares × ' + price(leg.terms.strike) + ' buy strike.'),
      valueButton('Cash released', leg.release, 'cash', 'Refund from this note after an exit. Cash still settling is marked pending.',
        leg.inTransit ? ' pending' : ''),
      valueButton('Funding required', leg.funding, 'cash', 'The higher of your funding target and the payment required for this note after whole-share sizing.'),
      valueButton('Fresh cash', leg.topUp, 'cash', 'Required funding minus uncommitted cash carried forward, with a minimum of $0.')
    ]);
  }

  function render() {
    const error = get('error');
    try {
      const mode = field('mode').value;
      get('pullback-field').hidden = mode !== 'pullback';
      get('decu-fields').hidden = !get('pair').checked;
      const inputs = [...planner.querySelectorAll('[data-roll-input][type="number"]')];
      const invalid = inputs.find(input => !input.closest('[hidden]') && !input.validity.valid);
      if (invalid) throw Error('Check ' + invalid.closest('label').firstChild.textContent.toLowerCase() + '. ' + invalid.validationMessage);
      const decu = get('pair').checked ? {strike: field('decu-strike').valueAsNumber, ko: field('decu-ko').valueAsNumber,
        minimum: field('decu-minimum').valueAsNumber, months: field('decu-months').valueAsNumber} : undefined;
      const unavailable = get('unavailable').validity.valid ? get('unavailable').valueAsNumber : 0;
      settings = {interval: field('interval').valueAsNumber, budget: field('budget').valueAsNumber,
        months: field('months').valueAsNumber, decu, unavailable};
      path = M.makePath(field('spot').valueAsNumber, field('rise').valueAsNumber, settings.interval, field('path').value === 'daily',
        {mode, months: settings.months, pullback: mode === 'pullback' ? field('pullback').valueAsNumber : undefined});
      result = M.evaluate(path, chosen.map(id => byId.get(id)), settings.budget, pending, unavailable, {decu});
      const last = settings.months > 4 ? ' · Month ' + settings.months + ' close ' + price(path.at(-1)) : '';
      get('path').textContent = 'Price checkpoints · ' +
        [0, 1, 2, 3, 4].map(index => price(path[index * settings.interval])).join(' → ') + last + '.';
      get('ledger').replaceChildren(...result.legs.map(ledgerRow));
      renderDecision();
      compare();
      error.hidden = true;
      get('results').hidden = false;
    } catch (exception) {
      error.textContent = exception.message;
      error.hidden = false;
      get('results').hidden = true;
    }
  }

  quotePicker.append(element('option', 'Hold cash and shares'));
  quotePicker.options[0].value = '';
  for (const quote of quotes) {
    const option = element('option', quote.months + 'M · ' + quote.minimum + 'M GM · ' + quote.ko +
      '% KO · ' + fmt.quote(quote.strike) + ' strike');
    option.value = quote.id;
    quotePicker.append(option);
  }

  planner.addEventListener('change', event => {
    if (event.target === quotePicker) chosen[selected] = quotePicker.value;
    if (event.target === get('settlement')) pending[selected - 1] = !event.target.checked;
    render();
  });
  get('month-links').addEventListener('click', event => {
    const link = event.target.closest('[data-roll-month]');
    if (!link) return;
    snapshotMonth = Number(link.dataset.rollMonth);
    renderSnapshot();
  });
  get('next').addEventListener('click', () => navigate(selected + 1));
  get('shortcuts').addEventListener('click', event => {
    const pick = event.target.closest('[data-roll-quote-id]');
    if (!pick) return;
    chosen[selected] = pick.dataset.rollQuoteId;
    render();
    quotePicker.focus({preventScroll: true});
  });
  gamePlan.addEventListener('nvda-rollover-scenario', event => {
    const {mode, months, month = months} = event.detail;
    field('mode').value = mode;
    field('spot').value = 150;
    field('rise').value = 10;
    if (mode === 'pullback') field('pullback').value = 170;
    field('months').value = Math.max(field('months').valueAsNumber || 0, months);
    snapshotMonth = month;
    render();
  });
  gamePlan.addEventListener('click', event => {
    const link = event.target.closest('[data-plan-rollover]');
    if (!link || !result || get('results').hidden) return;
    const day = Number(link.dataset.rollMonth) * settings.interval;
    selected = result.legs.filter(leg => leg.status === 'KO' && leg.endDay <= day).length;
    renderDecision();
  });
  render();
})();
