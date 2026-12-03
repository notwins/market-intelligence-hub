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
  const maxNotes = M.maximumMonths;
  const chosen = Array(maxNotes).fill(byId.has(baseId) ? baseId : '');
  const pending = Array(maxNotes - 1).fill(false);
  const stageName = index => index ? 'After KO ' + index : 'Open Accu 1';
  const fmt = window.AccumulatorFormat;
  const usd = amount => fmt.price(amount);
  const dollars = amount => usd(amount / 100);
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

  function comparisonRow(item, best, worst) {
    const {name, test} = item;
    if (!test) return row(name, ['Quote unavailable']);
    const first = test.legs.find(leg => leg.status === 'KO');
    const values = [test.netGain, test.injected, test.legs.length, test.kos,
      first ? price(first.mark) + ' · d' + first.endDay : '—', test.shares,
      test.decu?.sold ?? 0, test.saleProceeds, test.remainingShares, test.cost, test.remainingValue, test.reserved];
    const tr = row(name, values.map((value, index) => {
      if ([0, 1, 7, 9, 10, 11].includes(index)) return roundedDollars(value);
      return typeof value === 'number' ? shares(value) : value;
    }));
    for (const index of [0, 1, 7, 9, 10, 11]) tr.cells[index + 1].title = price(values[index] / 100);
    const pnl = tr.cells[1];
    pnl.classList.toggle('gp-loss', test.netGain < 0);
    pnl.classList.toggle('gp-gain', test.netGain > 0);
    const rank = best === worst ? 'Tie' : test.netGain === best ? 'Best' : test.netGain === worst ? 'Worst' : '';
    if (rank) {
      const badge = element('small', rank);
      badge.className = 'gp-rank gp-' + rank.toLowerCase();
      pnl.append(badge);
    }
    return tr;
  }

  function checkpointRow(month, day, mark) {
    const tr = element('tr');
    tr.className = 'gp-month-break';
    tr.id = 'gp-compare-month-' + month;
    const th = element('th');
    th.colSpan = 13;
    th.append(element('span', 'Month ' + month + ' · ' + price(mark) + ' · day ' + day));
    tr.append(th);
    return tr;
  }

  function compare() {
    const benchmarks = [
      {name: settings.decu ? '105% KO rolls + Decu' : '105% KO rolls', ids: Array(maxNotes).fill(baseId), decu: settings.decu},
      {name: '115% KO from entry', ids: Array(maxNotes).fill(first115)},
      {name: '120% KO from entry', ids: Array(maxNotes).fill(first120)}
    ];
    const baseline = chosen.every(id => id === baseId) && pending.every(value => !value);
    if (!baseline) benchmarks.unshift({name: 'Your rollover choices', ids: chosen, pending, decu: settings.decu});
    const rows = [];
    const links = [];
    const monthFour = [];
    let final;
    for (let month = 3; month <= settings.months; month++) {
      const day = month * settings.interval;
      const market = path.slice(0, day + 1);
      final = benchmarks.map(item => ({name: item.name, test: item.ids.some(id => id && !byId.has(id)) ? null :
        M.evaluate(market, item.ids.map(id => byId.get(id)), settings.budget, item.pending, settings.unavailable, {decu: item.decu})}));
      const pnl = final.flatMap(item => item.test ? [item.test.netGain] : []);
      const divider = checkpointRow(month, day, market.at(-1));
      const best = Math.max(...pnl);
      const worst = Math.min(...pnl);
      rows.push(divider, ...final.map(item => {
        const line = comparisonRow(item, best, worst);
        line.setAttribute('aria-describedby', divider.id);
        return line;
      }));
      const link = element('button', 'M' + month);
      link.type = 'button';
      link.dataset.rollMonth = month;
      link.setAttribute('aria-label', 'Jump to month ' + month);
      links.push(link);
      if (month === 4) monthFour.push(...final);
    }
    get('compare').replaceChildren(...rows);
    get('month-links').replaceChildren(...links);
    const quoted = [baseId, first115, first120].map(id => byId.get(id)).filter(Boolean);
    const terms = quoted.map(q => q.ko + '% KO · ' + q.minimum + 'M GM / ' + q.months + 'M · ' +
      q.strike.toLocaleString('en-US', {maximumFractionDigits: 2}) + '% strike');
    get('compare-note').textContent = (quoted.length ? 'JPM indications · ' + Accumulator.indicationDates(quoted) + '. ' : '') +
      terms.join(' | ') + '. The 115% and 120% routes start with one note each, then reopen the same terms at the new spot after each KO. The next note begins observing on the following trading day.';

    const monthFourRanking = monthFour.filter(item => item.test).sort((a, b) => b.test.netGain - a.test.netGain);
    const endRanking = final.filter(item => item.test).sort((a, b) => b.test.netGain - a.test.netGain);
    const summary = [rankSummary(4, monthFourRanking)];
    if (settings.months > 4) summary.push(rankSummary(settings.months, endRanking));
    get('summary').replaceChildren(...summary.filter(Boolean));

    const roll = monthFour[baseline ? 0 : 1]?.test;
    get('decu-impact').textContent = decuImpact(roll);
  }

  function rankSummary(month, ranking) {
    if (!ranking.length) return null;
    const card = element('article');
    const best = ranking[0].test.netGain;
    const worst = ranking.at(-1).test.netGain;
    const rankingLine = (label, value) => label + ' · ' + roundedDollars(value) + ' · ' +
      ranking.filter(item => item.test.netGain === value).map(item => item.name).join(', ');
    card.append(element('strong', 'Month ' + month + ' · NVDA ' + price(ranking[0].test.mark)),
      element('p', rankingLine(best === worst ? 'Tie' : 'Best', best)));
    if (best !== worst) card.append(element('p', rankingLine('Worst', worst)));
    return card;
  }

  function decuImpact(roll) {
    if (!settings.decu) return '';
    if (!roll?.decu) return '105% route at month 4 · ' + (roll?.decuIssue ||
      'A covered Decu can start alongside Accu 4 once three KOs have occurred and eligible settled shares cover the USD 160,000 gate and a whole-share sale schedule.');
    const {decu, holdDifference} = roll;
    const direction = holdDifference > 0 ? ' more than' : holdDifference < 0 ? ' less than' : ' difference versus';
    const hit = decu.koDay && decu.koDay <= settings.interval * 4;
    const strikeReached = path.slice(decu.entryDay, settings.interval * 4 + 1).some(close => close >= decu.strike);
    return '105% route at month 4 · Modeled Decu sales: ' + shares(decu.sold) + ' shares at ' + price(decu.strike) +
      ' for ' + roundedDollars(roll.saleProceeds) + ' in gross proceeds. That is ' + roundedDollars(Math.abs(holdDifference)) + direction +
      ' holding those shares at ' + price(roll.mark) + '. ' + shares(roll.remainingShares) + ' shares remain or are due.' +
      (strikeReached ? '' : ' The modeled spot stayed below the sell strike through month 4.') +
      (hit ? ' Downside KO at ' + price(decu.ko) + ' triggered on day ' + decu.koDay + '.' : '');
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
      const label = enabled ? usd(previous?.mark ?? path[0]) : 'Awaiting KO ' + index;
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
    get('heading').textContent = 'NVDA ' + usd(spot) + (selected ? ' after KO ' + selected : ' at entry');
    get('metrics').replaceChildren(
      metric('Shares from this KO', shares(prior?.acquired ?? 0) + (prior?.inTransit ? ' due' : '')),
      metric('Shares across completed notes', shares(prior?.shares ?? 0)),
      metric(selected > 3 ? 'Available shares before Decu sales' : 'Settled, available shares', shares(prior?.eligibleShares ?? 0)),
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
      next.textContent = 'Continue to KO ' + stage + ' · ' + usd(leg.mark);
      next.dataset.rollStage = stage;
    }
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
    render();
  });
  get('month-links').addEventListener('click', event => {
    const link = event.target.closest('[data-roll-month]');
    if (link) document.getElementById('gp-compare-month-' + link.dataset.rollMonth).scrollIntoView({block: 'start', inline: 'nearest'});
  });
  get('next').addEventListener('click', () => navigate(selected + 1));
  get('shortcuts').addEventListener('click', event => {
    const pick = event.target.closest('[data-roll-quote-id]');
    if (!pick) return;
    chosen[selected] = pick.dataset.rollQuoteId;
    render();
    quotePicker.focus({preventScroll: true});
  });
  const gamePlan = document.getElementById('nvda-game-plan');
  gamePlan.addEventListener('nvda-rollover-scenario', event => {
    const {mode, months} = event.detail;
    field('mode').value = mode;
    field('spot').value = 150;
    field('rise').value = 10;
    if (mode === 'pullback') field('pullback').value = 170;
    field('months').value = Math.max(field('months').valueAsNumber || 0, months);
    render();
  });
  gamePlan.addEventListener('click', event => {
    if (!event.target.closest('[data-plan-rollover]')) return;
    const code = location.hash.split('/')[1] || '';
    const rally = /^A+$/.test(code) ? Math.min(code.length, maxNotes - 1) : /^AAAAB/.test(code) ? 3 : 0;
    if (result && !get('results').hidden) {
      selected = rally;
      renderDecision();
    }
  });
  render();
})();
