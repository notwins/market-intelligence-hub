(() => {
  'use strict';

  const planner = document.getElementById('nvda-rollover');
  if (!planner) return;
  const M = window.AccumulatorRolloverModel;
  const get = part => planner.querySelector('[data-roll-' + part + ']');
  const field = part => planner.querySelector('[data-roll-input="' + part + '"]');
  const quotePicker = get('quote');
  const quotes = Accumulator.quotes.filter(q => q.id.startsWith('sn-') && Number.isFinite(q.strike))
    .sort((a, b) => b.months - a.months || a.ko - b.ko || a.minimum - b.minimum);
  const byId = new Map(quotes.map(quote => [quote.id, quote]));
  const [baseId, first115, first120] = M.defaultQuoteIds;
  const chosen = Array(4).fill(byId.has(baseId) ? baseId : '');
  const pending = Array(3).fill(false);
  const pathNames = ['Open Accu 1', 'After KO 1', 'After KO 2', 'After KO 3'];
  const fmt = window.AccumulatorFormat;
  const usd = amount => fmt.price(amount);
  const dollars = amount => usd(amount / 100);
  const shares = value => fmt.shares(value);
  let selected = 0;
  let pair = true;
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
    tr.append(heading, ...cells.map(value => element('td', value)));
    return tr;
  }

  function metric(label, value) {
    const item = element('div');
    item.append(element('dt', label), element('dd', value));
    return item;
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
      return 'KO at ' + usd(mark) + ' · day ' + endDay + '. ' + shares(acquired) +
        ' shares ' + (inTransit ? 'due, settlement pending.' : 'assumed received before the next decision.');
    }
    if (status === 'Maturity') return 'Matures on day ' + endDay + ' · ' + shares(acquired) + ' shares.';
    return 'Open at ' + usd(mark) + ' · ' + shares(acquired) + ' shares acquired or due by day ' + endDay +
      '. KO requires an eligible close at or above ' + usd(terms.ko) + '.';
  }

  function compare() {
    const throughThree = result.legs[2]?.status === 'KO' ? result.legs[2].endDay : settings.interval * 3;
    const markLabel = result.legs[2]?.status === 'KO' ? 'At KO 3 on your path' : 'At price checkpoint 3';
    const benchmarks = [
      {name: '105% KO rolls', ids: Array(4).fill(baseId), pending: []},
      {name: 'Single 115% KO', ids: [first115], pending: []},
      {name: 'Single 120% KO', ids: [first120], pending: []}
    ];
    const baseline = chosen.every(id => id === baseId) && pending.every(value => !value);
    if (!baseline) benchmarks.unshift({name: 'Your decisions', ids: chosen, pending});
    const horizons = [
      {label: markLabel, day: throughThree, count: 3},
      {label: 'Final checkpoint', day: path.length - 1, count: 4}
    ];
    const all = [];
    let final = [];
    for (const {label, day, count} of horizons) {
      const market = path.slice(0, day + 1);
      const checkpoint = label + ' · ' + usd(market.at(-1)) + ' (day ' + day + ')';
      final = benchmarks.map(item => {
        const ids = item.ids.slice(0, count);
        const label = item.name === '105% KO rolls'
          ? (count === 3 ? '105% KO × 3' : '105% KO × 3 + Accu 4') : item.name;
        if (ids.some(id => id && !byId.has(id))) {
          all.push(row(checkpoint, [label, 'Quote unavailable', '', '', '', '', '', '', '']));
          return null;
        }
        const test = M.evaluate(market, ids.map(id => byId.get(id)), settings.budget, item.pending);
        const first = test.legs[0];
        const firstKo = first?.status === 'KO' ? usd(first.mark) + ' · day ' + first.endDay : '—';
        all.push(row(checkpoint, [label, test.kos, firstKo, shares(test.shares), dollars(test.cost), dollars(test.value),
          dollars(test.gain), dollars(test.injected), dollars(test.reserved)]));
        return {label, ...test};
      }).filter(Boolean);
    }
    get('compare').replaceChildren(...all);
    const quoted = [baseId, first115, first120].map(id => byId.get(id)).filter(Boolean);
    const terms = quoted.map(q => q.ko + '% KO · ' + q.minimum + 'M GM / ' + q.months + 'M · ' + q.strike.toFixed(2) + '% strike');
    get('compare-note').textContent = (quoted.length ? 'JPM indications · ' + Accumulator.indicationDates(quoted) + '. ' : '') +
      terms.join(' | ') + '. The 115% and 120% cases each open one note at the original spot. The KO 3 comparison stops before Accu 4 opens.';
    const roll = final.find(x => x.label === (baseline ? '105% KO × 3 + Accu 4' : 'Your decisions'));
    const single120 = final.find(x => x.label === 'Single 120% KO');
    let verdict = '';
    if (roll && single120) {
      const gap = roll.gain - single120.gain;
      const leader = gap > 0 ? roll.label : single120.label;
      verdict = (gap === 0 ? 'Same gross gain at ' + usd(roll.mark) + '.' :
        leader + ' leads gross gain by ' + dollars(Math.abs(gap)) + ' at ' + usd(roll.mark) + '.') +
        ' Fresh cash paid in was ' + dollars(roll.injected) + ' for ' + roll.label +
        ' versus ' + dollars(single120.injected) + ' for the single 120% KO.';
    }
    get('compare-verdict').textContent = verdict;
  }

  function navigate(index) {
    selected = index;
    renderDecision();
    get('heading').focus({preventScroll: true});
    if (window.matchMedia('(max-width: 700px)').matches) get('detail').scrollIntoView({block: 'nearest'});
  }

  function renderDecision() {
    const reachable = Math.min(result.kos, 3);
    selected = Math.min(selected, reachable);
    const prior = result.legs[selected - 1];
    const leg = result.legs[selected];
    const spot = prior?.mark ?? path[0];
    const stage = selected + 1;
    const inventoryInvalid = !get('unavailable').validity.valid;
    const gate = M.decumulatorGate(result.legs[2]?.status === 'KO' ? result.legs[2] : null);
    get('detail').dataset.rollStage = selected;
    get('nodes').replaceChildren(...pathNames.map((name, index) => {
      const li = element('li');
      const previous = result.legs[index - 1];
      const enabled = index <= reachable;
      const label = enabled ? usd(previous?.mark ?? path[0]) : 'Awaiting KO ' + index;
      const node = button(name + ' · ' + label, index);
      node.disabled = !enabled;
      node.setAttribute('aria-pressed', String(selected === index));
      if (enabled && index === 3 && result.legs[3] && gate.eligible && !inventoryInvalid && pair) {
        node.append(element('small', 'Accu 4 + Decu'));
      } else if (enabled && result.legs[index]) {
        node.append(element('small', 'Accu ' + (index + 1) + ' · ' + result.legs[index].quote.ko + '% KO'));
      }
      node.addEventListener('click', () => navigate(index));
      li.append(node);
      return li;
    }));

    get('at').textContent = pathNames[selected] + ' · day ' + (prior?.endDay ?? 0);
    get('heading').textContent = 'NVDA ' + usd(spot) + (selected ? ' after KO ' + selected : ' at entry');
    get('metrics').replaceChildren(
      metric('Shares from this KO', shares(prior?.acquired ?? 0) + (prior?.inTransit ? ' due' : '')),
      metric('Shares across completed notes', shares(prior?.shares ?? 0)),
      metric('Settled, available shares', shares(prior?.eligibleShares ?? 0)),
      metric('Refund from this KO', prior?.inTransit ? dollars(prior.release) + ' pending' : dollars(prior?.release ?? 0)),
      metric('Cash available to roll', dollars(prior?.cash ?? 0)),
      ...(prior?.awaitingCash ? [metric('Total refunds pending', dollars(prior.awaitingCash))] : []),
      metric('Funding for Accu ' + stage, leg ? dollars(leg.funding) : '—'),
      metric(selected ? 'Top up for Accu ' + stage : 'Fresh cash for Accu 1', leg ? dollars(leg.topUp) : '—')
    );
    get('settlement-row').hidden = !prior;
    get('settlement').checked = !pending[selected - 1];
    quotePicker.value = chosen[selected];
    get('shortcuts').replaceChildren(...M.defaultQuoteIds.flatMap(id => {
      const quote = byId.get(id);
      if (!quote) return [];
      const quick = element('button', quote.ko + '% KO');
      quick.type = 'button';
      quick.dataset.rollQuoteId = id;
      quick.setAttribute('aria-pressed', String(chosen[selected] === id));
      return [quick];
    }));
    get('outcome').textContent = leg
      ? 'Buy strike ' + usd(leg.terms.strike) + ' · KO barrier ' + usd(leg.terms.ko) + '. ' + outcome(leg)
      : outcome(leg);
    get('decu').hidden = selected !== 3;
    get('decu-status').textContent = shares(gate.shares) + ' eligible shares worth ' + dollars(gate.value) +
      ' at ' + usd(spot) + '. ' + (gate.eligible
        ? 'USD 160,000 share-value threshold met.'
        : 'Need ' + shares(gate.needed) + ' shares in total. Short by ' +
          shares(Math.max(0, gate.needed - gate.shares)) + ' shares (' + dollars(gate.shortfall) + ' of market value).');
    if (inventoryInvalid) get('decu-status').textContent = 'Enter a whole number of unavailable shares.';
    get('pair').disabled = inventoryInvalid || !gate.eligible || !leg;
    get('pair').checked = pair && !get('pair').disabled;
    const decuLink = get('decu-link');
    decuLink.hidden = !get('pair').checked;
    if (!decuLink.hidden) {
      const params = new URLSearchParams({rollSpot: spot.toFixed(2), rollShares: String(gate.shares)});
      decuLink.href = 'decumulator-beta.html?' + params;
    } else {
      decuLink.removeAttribute('href');
    }
    const next = get('next');
    next.hidden = !leg || leg.status !== 'KO' || selected === 3;
    if (!next.hidden) {
      next.textContent = 'Continue to KO ' + stage + ' · ' + usd(leg.mark);
      next.dataset.rollStage = stage;
    }
  }

  function render() {
    const error = get('error');
    try {
      const inputs = [...planner.querySelectorAll('[data-roll-input][type="number"]')];
      const invalid = inputs.find(input => !input.validity.valid);
      if (invalid) throw Error('Check ' + invalid.closest('label').firstChild.textContent.toLowerCase() + '. ' + invalid.validationMessage);
      settings = {interval: field('interval').valueAsNumber, budget: field('budget').valueAsNumber};
      path = M.makePath(field('spot').valueAsNumber, field('rise').valueAsNumber, settings.interval, field('path').value === 'daily');
      result = M.evaluate(path, chosen.map(id => byId.get(id)), settings.budget, pending,
        get('unavailable').validity.valid ? get('unavailable').valueAsNumber : 0);
      get('path').textContent = 'Price checkpoints · ' +
        [0, 1, 2, 3, 4].map(index => usd(path[index * settings.interval])).join(' → ') +
        '. A new note starts observing on the next model trading day.';
      get('ledger').replaceChildren(...result.legs.map((leg, index) => row('Accu ' + (index + 1), [
        usd(leg.spot) + ' · day ' + leg.entryDay, usd(leg.terms.strike),
        usd(leg.terms.ko) + ' (' + leg.quote.ko + '%)', leg.status + ' · ' + usd(leg.mark) + ' · day ' + leg.endDay,
        shares(leg.acquired) + (leg.inTransit ? ' due' : ''), shares(leg.shares),
        dollars(leg.spent), dollars(leg.release) + (leg.inTransit ? ' pending' : ''), dollars(leg.funding), dollars(leg.topUp)
      ])));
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
      '% KO · ' + quote.strike.toFixed(2) + '% strike');
    option.value = quote.id;
    quotePicker.append(option);
  }

  planner.addEventListener('change', event => {
    if (event.target === quotePicker) chosen[selected] = quotePicker.value;
    if (event.target === get('settlement')) pending[selected - 1] = !event.target.checked;
    if (event.target === get('pair')) pair = event.target.checked;
    render();
  });
  get('next').addEventListener('click', () => navigate(selected + 1));
  get('shortcuts').addEventListener('click', event => {
    const pick = event.target.closest('[data-roll-quote-id]');
    if (!pick) return;
    chosen[selected] = pick.dataset.rollQuoteId;
    render();
    quotePicker.focus({preventScroll: true});
  });
  document.getElementById('nvda-game-plan').addEventListener('click', event => {
    if (!event.target.closest('[data-plan-rollover]')) return;
    const code = location.hash.split('/')[1] || '';
    const rally = /^A{1,5}$/.test(code) ? Math.min(code.length, 3) : 0;
    if (result && !get('results').hidden) {
      selected = rally;
      renderDecision();
    }
  });
  render();
})();
