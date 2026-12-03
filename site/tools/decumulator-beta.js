(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const {simulate, validateQuote} = DecumulatorModel;
  const {readHistory, addEdition, identity, historyData} = DecumulatorPricing;
  const {price, shares} = AccumulatorFormat;
  const figures = DecumulatorFigures;
  const {amount, units, percent, label, button: figure, cells} = figures;
  const tone = value => value < 0 ? 'negative' : value > 0 ? 'positive' : 'money';
  const examples = {months: 6, minimum: 1, days: 125, ko: '94', strike: '106'};
  const presets = {fall: ['Sell-off', -.24], flat: ['Flat', 0], rise: ['Rally', .30]};
  const styleNames = ['harbour', 'sage', 'plum'];
  const dayInput = $('override-day');
  const picker = $('quote-picker');
  const toggle = $('quote-picker-toggle');
  const compare = new Set();
  const pricingStorageKey = 'mih.nvda-decumulator.pricing.v1';
  let compareMode = 'tenor';
  const num = id => $(id).valueAsNumber;
  const fixed = value => Math.round((value + Number.EPSILON * Math.abs(value)) * 100) / 100;
  const rate = value => value + '%';
  const dateLabel = new Intl.DateTimeFormat('en-SG', {dateStyle: 'medium', timeZone: 'UTC'});
  const date = iso => dateLabel.format(new Date(iso + 'T00:00:00Z'));
  const fullTerms = q => q.minimum + 'M guarantee · ' + q.months + 'M tenor · ' + rate(+q.ko) + ' KO · ' + rate(+q.strike) + ' strike';
  let selected = examples;
  let source = 'Illustrative terms';
  let pricing = null;
  let publishedEditions = [];
  let privateEditions = [];
  let path = 'flat';
  let ratios = [];
  let month = 0;
  let override = null;
  let result = null;
  let market = [];
  let close = null;
  let spotSource = 'Illustrative starting price';
  let preferDated = true;
  let pricingRequest = 0;
  let setupRequest = 0;

  const charts = [
    DecumulatorChart.mount($('overview-chart'), 'NVDA price overview. Scroll to see history and edit the monthly dots.', true, editPrice, inspectChart),
    DecumulatorChart.mount($('detail-chart'), 'NVDA price history and simulated prices. Scroll to see the timeline.', false, editPrice, inspectChart)
  ];

  function showError(id, message = '') {
    const alert = $(id);
    alert.hidden = !message;
    alert.textContent = message;
  }

  function presetRatios(name, months) {
    return Array.from({length: months}, (_, i) => 1 + presets[name][1] * (i + 1) / months);
  }

  function setPreset(name) {
    path = name;
    ratios = presetRatios(name, selected.months);
    override = null;
  }

  function setPicker(open, returnFocus = false) {
    picker.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (returnFocus) toggle.focus();
  }

  function compareActiveTenor() {
    compare.clear();
    pricing?.quotes.forEach((q, index) => {
      if (q.months === selected.months && q.strike !== null) compare.add(index);
    });
  }

  function select(quote, label) {
    const changed = selected !== quote;
    const tenorChanged = selected.months !== quote.months;
    selected = quote;
    source = label;
    if (tenorChanged) setPreset(path === 'custom' ? 'flat' : path);
    if (changed) override = null;
    month = Math.min(month, quote.months - 1);
    dayInput.max = quote.days;
    dayInput.value = Math.min(+dayInput.value || 1, quote.days);
    $('endJump').textContent = 'Month ' + quote.months;
    if (compareMode === 'tenor') compareActiveTenor();
    updatePricing();
    render(tenorChanged);
  }

  function editPrice(index, value) {
    const spot = num('spot');
    if (!Number.isFinite(value) || value < 0 || value > 1000000 || !(spot > 0)) return;
    month = index;
    ratios[index] = fixed(value) / spot;
    path = 'custom';
    if (override && result?.monthEnds[index] === override.day) override = null;
    render();
  }

  function updateEditor() {
    const selector = $('month');
    if (selector.options.length !== selected.months) {
      selector.innerHTML = ratios.map((_, i) => `<option value="${i}">Month ${i + 1}</option>`).join('');
    }
    selector.value = month;
    const spot = num('spot');
    $('month-price').value = Number.isFinite(spot) ? fixed(spot * ratios[month]) : '';
    $('pathName').textContent = presets[path]?.[0] ?? 'Custom';
    document.querySelectorAll('[data-path]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.path === path));
    });
    $('override-status').innerHTML = override ? 'Day ' +
      figure(units('Override observation day', override.day, 'trading days', 'This is the observation with a manually entered closing price.')) +
      ' close set to ' + figure(amount('Override NVDA close', override.price, 'This price replaces the interpolated value for the selected trading day.')) + '.' : '';
    $('clear-override').disabled = !override;
  }

  function quoteTenor(q) {
    return label('Tenor', q.months + 'M', 'Scheduled months before maturity, subject to knock-out.');
  }

  function quoteMinimum(q) {
    return label('Guaranteed period', q.minimum + 'M', 'Minimum scheduled sale period in the model, even after an earlier knock-out.');
  }

  function barrierCalculation(level) {
    const spot = num('spot');
    if (!Number.isFinite(spot) || spot <= 0) return '';
    const cents = Math.round(fixed(spot) * 100);
    return price(cents / 100) + ' × ' + rate(level) + ' = ' + price(Math.round(cents * +level / 100) / 100);
  }

  function quoteStrike(q) {
    return percent('Sell strike', q.strike, 'Indicative fixed sale price as a percentage of the starting price.',
      () => barrierCalculation(q.strike));
  }

  function quoteKO(level) {
    return percent('Downside knock-out level', level, 'The model tests each daily close against this percentage of the starting price.',
      () => barrierCalculation(level), 'ko');
  }

  function matrix(mode) {
    if (!pricing) return '';
    const groups = new Map();
    pricing.quotes.forEach((q, index) => {
      const key = q.months + '|' + q.days;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({q, index});
    });
    return `<div class="quote-grids">${[...groups.values()].map(entries => {
      const {months, days} = entries[0].q;
      const guarantees = [...new Set(entries.map(({q}) => q.minimum))].sort((a,b) => a - b);
      const levels = [...new Set(entries.map(({q}) => +q.ko))].sort((a,b) => b - a);
      return `<section class="quote-issuer sn"><h3>${figure(quoteTenor({months}))} tenor</h3>
        <p class="pricing-note">${figure(units('Observation days', days, 'days', 'Number of quoted trading-day observations for this tenor.'))} observation days</p>
        <div class="tableScroll"><table class="priceMatrix"><thead><tr><th scope="col">KO</th>
        ${guarantees.map(g => `<th scope="col">${figure(quoteMinimum({minimum:g}))}<small>guarantee</small></th>`).join('')}</tr></thead>
        <tbody>${levels.map(level => `<tr><th scope="row">${figure(quoteKO(level))}</th>${guarantees.map(g => {
          const entry = entries.find(({q}) => +q.ko === level && q.minimum === g);
          if (!entry) return '<td>—</td>';
          if (entry.q.strike === null) return '<td><span class="unquoted">Unquoted</span></td>';
          const used = mode === 'select' ? entry.q === selected : compare.has(entry.index);
          const action = mode === 'select' ? 'Use' : used ? 'Remove' : 'Add';
          const aria = mode === 'select' ? 'aria-current' : 'aria-pressed';
          return `<td><div class="decu-quote-cell">${figure(quoteStrike(entry.q))}
            <button type="button" class="strike-button" data-${mode}="${entry.index}" ${aria}="${used}"
              aria-label="${action} ${rate(entry.q.strike)} strike, ${months}M tenor, ${g}M guarantee, ${level}% KO">${used ? '✓' : action}</button></div></td>`;
        }).join('')}</tr>`).join('')}</tbody></table></div></section>`;
    }).join('')}</div>`;
  }

  function updatePricing() {
    $('quote-picker-value').textContent = fullTerms(selected);
    $('quote-picker-grids').innerHTML = matrix('select');
    $('pricing-grid').innerHTML = matrix('compare');
    $('pricing-grid').hidden = $('compare-actions').hidden = !pricing;
    $('clear-pricing').hidden = !privateEditions.length;
    $('pricing-status').innerHTML = pricing
      ? '<span class="decu-issuer">' + pricing.issuer + '</span> indicative · ' + editionDate(pricing) +
        (pricing === latestEdition() ? '' : ' · <a href="#pricing-archive">Archived edition</a>')
      : 'Load a pricing file to see the indicative strikes.';
    const settlement = $('settlement-terms');
    settlement.hidden = !pricing;
    if (pricing) settlement.innerHTML = [
      'Normal · Monthly settlement',
      pricing.koPlusOne ? figure(label('KO+1 settlement', 'KO+1', 'The pricing sheet quotes a KO+1 settlement schedule. The issuer term sheet controls actual dates.')) + ' settlement' : 'KO+1 settlement unavailable',
      'Offset ' + figure(units('Quoted offset', pricing.offset, 'days', 'The offset as quoted on the pricing sheet. The final term sheet defines its application.')),
      'UF ' + figure(label('Quoted UF', shares(pricing.ufBp) + ' bp', 'Upfront fee quoted in basis points on the pricing sheet. The scenario shows gross economics.',
        pricing.ufBp + ' basis points ÷ 100 = ' + pricing.ufBp / 100 + '%'))
    ].join(' · ');
    renderArchive();
  }

  function useQuote(index) {
    const quote = pricing?.quotes[index];
    if (!quote || quote.strike === null) return;
    const qualifier = pricing === latestEdition() ? '' : 'Archived ';
    select(quote, qualifier + pricing.issuer + ' indicative · ' + editionDate(pricing));
  }

  function inputs() {
    const spot = num('spot');
    return {spot, holdings: num('holdings'), sharesPerDay: num('shares-per-day'),
      prices: ratios.map(ratio => fixed(spot * ratio)), override, inclusive: $('ko-test').value === 'inclusive'};
  }

  function comparedScenarios(values) {
    if (!pricing || !values) return [];
    return [...compare].sort((a,b) => a - b).map(index => {
      const quote = pricing.quotes[index];
      const prices = Array.from({length: quote.months}, (_, i) => values.prices[Math.min(i, values.prices.length - 1)]);
      try {
        const scenario = simulate(quote, {...values, prices, override: values.override?.day <= quote.days ? values.override : null});
        return {index, quote, scenario};
      } catch {
        return {index, quote, scenario: null};
      }
    });
  }

  function saleFigures(s, values) {
    const marketProceeds = fixed(s.proceeds - s.marketDifference);
    const heldValue = fixed(s.sold * s.exitPrice);
    return {
      trigger: s.koDay ? units('Knock-out observation', s.koDay, 'trading days',
        'First model observation that meets the downside knock-out test.',
        price(s.closes[s.koDay - 1]) + (values.inclusive ? ' ≤ ' : ' < ') + price(s.ko), 'ko') : 'No KO',
      sold: units('Shares sold', s.sold, 'shares', 'Shares scheduled for sale through the model exit, including guaranteed sales.',
        shares(s.sold / values.sharesPerDay) + ' sale days × ' + shares(values.sharesPerDay) + ' shares/day = ' + shares(s.sold) + ' shares'),
      remaining: units('Shares remaining', s.remaining, 'shares',
        'Shares still held after scheduled sales. A negative quantity is a delivery shortfall.',
        shares(values.holdings) + ' − ' + shares(s.sold) + ' = ' + shares(s.remaining) + ' shares', s.remaining < 0 ? 'negative' : 'quantity'),
      proceeds: amount('Gross sale proceeds', s.proceeds, 'Cash from shares sold at the fixed sell strike, before costs.',
        shares(s.sold) + ' × ' + price(s.strike) + ' = ' + price(s.proceeds)),
      market: amount('Difference vs daily market sales', s.marketDifference,
        'Actual model strike proceeds less the proceeds from selling the same shares at their modelled daily closes.',
        price(s.proceeds) + ' − ' + price(marketProceeds) + ' = ' + price(s.marketDifference), tone(s.marketDifference)),
      hold: amount('Difference vs holding to exit', s.holdDifference,
        'Strike proceeds less the model exit value of the same shares sold.',
        price(s.proceeds) + ' − (' + shares(s.sold) + ' × ' + price(s.exitPrice) + ') = ' +
          price(s.proceeds) + ' − ' + price(heldValue) + ' = ' + price(s.holdDifference), tone(s.holdDifference))
    };
  }

  function drawComparison(values) {
    const items = comparedScenarios(values);
    $('compare-table').hidden = !items.length;
    $('compare-note').innerHTML = items.length
      ? figure(units('Selected quotes', items.length, 'quotes', 'Number of indicative structures currently in the comparison.')) +
        ' selected · Same spot, shares per day and monthly path. Longer tenors extend the final monthly price.'
      : 'Choose strikes above or compare all available quotes for the active tenor.';
    let previous = [];
    $('compare-rows').innerHTML = items.map(({index, quote: q, scenario: s}) => {
      const data = s ? [quoteStrike(q), quoteKO(q.ko), ...Object.values(saleFigures(s, values))] : [quoteStrike(q), quoteKO(q.ko)];
      const row = cells(data, previous);
      previous = s ? data : [];
      return `<tr${q === selected ? ' class="ko-row"' : ''}><th scope="row">${figure(quoteTenor(q))} / ${figure(quoteMinimum(q))} GM</th>
        ${row}${s ? '' : '<td colspan="6">Unavailable for these inputs</td>'}
        <td><button type="button" data-select="${index}"${q === selected ? ' disabled' : ''}>${q === selected ? 'Active' : 'Use quote'}</button></td></tr>`;
    }).join('');
  }

  function scenarioValues(values) {
    return Object.entries(presets).map(([id, [name]]) => {
      const scenario = simulate(selected, {...values, override: null,
        prices: presetRatios(id, selected.months).map(ratio => Math.min(1000000, fixed(values.spot * ratio)))});
      return {id, name, scenario};
    });
  }

  function availableWindow() {
    if (!market.length) return [];
    const cutoff = new Date(market.at(-1)[0] + 'T00:00:00Z');
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - Number($('years').value));
    const iso = cutoff.toISOString().slice(0,10);
    return market.filter(p => p[0] >= iso);
  }

  function termsLine(s, expanded = false) {
    const q = selected;
    const values = inputs();
    const line = [
      figure(quoteMinimum(q)) + ' guarantee', figure(quoteTenor(q)) + ' tenor',
      figure(quoteKO(q.ko)) + ' KO', figure(quoteStrike(q)) + ' strike',
      'Sell ' + figure(units('Daily sale quantity', values.sharesPerDay, 'shares per day',
        'Fixed whole-share quantity scheduled on each eligible observation day.')) + '/day',
      figure(amount('Sell strike in USD', s.strike, 'Fixed selling price for each share sold under the note.',
        () => barrierCalculation(q.strike), 'strike')) + ' sell price',
      figure(amount('Knock-out in USD', s.ko, 'Daily downside knock-out barrier in US dollars.',
        () => barrierCalculation(q.ko), 'ko')) + ' KO'
    ];
    if (expanded) line.push(
      figure(units('Minimum sale quantity', s.guaranteedShares, 'shares', 'Shares scheduled through the modelled guaranteed period.',
        shares(s.guaranteeDay) + ' days × ' + shares(values.sharesPerDay) + ' shares/day')) + ' minimum shares',
      figure(units('Maximum sale quantity', s.maximumShares, 'shares', 'Shares scheduled if the model runs to maturity.',
        shares(q.days) + ' days × ' + shares(values.sharesPerDay) + ' shares/day')) + ' maximum shares'
    );
    return '<span>' + line.join('</span><span class="decu-terms-divider" aria-hidden="true">·</span><span>') + '</span>';
  }

  function monthFigure(row) {
    return label('Settlement period', 'M' + row.month, 'The accrual ends on observation day ' + row.day + '. Actual dates follow the issuer term sheet.');
  }

  function periodFigures(row, s, values) {
    const total = values.holdings - row.remaining;
    return {
      day: units('Last observation in this period', row.day, 'trading days', 'Cumulative trading days at the end of this row.'),
      close: amount('NVDA close at period end', row.price, 'Modelled closing price on observation day ' + row.day + '.'),
      sold: units('Shares sold this period', row.sold, 'shares', 'Scheduled sale days in this period × shares per day.',
        shares(row.sold / values.sharesPerDay) + ' × ' + shares(values.sharesPerDay) + ' = ' + shares(row.sold)),
      total: units('Cumulative shares sold', total, 'shares', 'All scheduled shares sold through this settlement row.',
        shares(values.holdings) + ' − (' + shares(row.remaining) + ') = ' + shares(total)),
      proceeds: amount('Gross sale proceeds this period', row.proceeds, 'Shares sold this period at the fixed strike.',
        shares(row.sold) + ' × ' + price(s.strike) + ' = ' + price(row.proceeds)),
      remaining: units('Shares still held', row.remaining, 'shares', 'Starting holdings less all shares sold through this period.',
        shares(values.holdings) + ' − ' + shares(total) + ' = ' + shares(row.remaining), row.remaining < 0 ? 'negative' : 'quantity'),
      difference: amount('Difference vs daily market sales this period', row.marketDifference,
        'Strike proceeds for the period less the value of the same shares at their modelled daily closes.',
        price(row.proceeds) + ' − ' + price(fixed(row.proceeds - row.marketDifference)) + ' = ' + price(row.marketDifference), tone(row.marketDifference))
    };
  }

  function exitFigures(s, values, mark) {
    const remaining = fixed(s.remaining * mark);
    const total = fixed(s.proceeds + remaining);
    const hold = fixed(values.holdings * mark);
    const difference = fixed(total - hold);
    return {
      left: amount(s.remaining < 0 ? 'Cost to cover shortfall' : 'Value of unsold shares', remaining,
        'Model exit price times the unsold shares. A negative amount values the delivery shortfall.',
        shares(s.remaining) + ' × ' + price(mark) + ' = ' + price(remaining), tone(remaining)),
      total: amount('Cash plus share value at exit', total, 'Gross proceeds received plus the value of remaining shares.',
        price(s.proceeds) + ' + (' + price(remaining) + ') = ' + price(total)),
      hold: amount('Value if all original shares were held', hold, 'Starting shares × the selected exit price.',
        shares(values.holdings) + ' × ' + price(mark) + ' = ' + price(hold)),
      difference: amount('Difference vs holding', difference, 'Cash and share value under the note less the value of holding all original shares.',
        price(total) + ' − ' + price(hold) + ' = ' + price(difference), tone(difference))
    };
  }

  function inspectChart(point, opener) {
    const title = point.date ? 'NVDA historical close' : point.month ? 'NVDA month ' + point.month + ' price' : point.day ?
      'NVDA observation ' + point.day + ' price' : 'Starting price';
    const note = point.date ? 'Market Intel historical closing series · ' + date(point.date) + '.' : point.month ?
      'Scenario checkpoint used to interpolate the surrounding daily closes. Use the arrows or drag this point to edit it.' :
      point.day ? 'Simulated daily close used to test strike and knock-out levels.' : 'Starting spot for the simulated price path.';
    figures.show(amount(title, point.price, note), opener);
  }

  function render(toStart = false) {
    const values = inputs();
    updateEditor();
    $('active-quote').textContent = source + ' · ' + spotSource;
    $('sheet-status').textContent = '';
    let scenarios = [];
    result = null;
    try {
      result = simulate(selected, values);
      scenarios = scenarioValues(values);
      showError('simulation-error');
    } catch (error) {
      result = null;
      showError('simulation-error', error.message);
    }
    $('overview-scenario').hidden = !result;
    $('quote-case').hidden = !result;
    $('active-terms').hidden = !result;
    $('ledger-rows').hidden = !result;
    $('scenarios').hidden = $('path-comparison').hidden = !result;
    $('coverage-warning').hidden = true;
    for (const id of ['beta-quick-open', 'save-setup']) $(id).disabled = !result;
    document.querySelectorAll('[data-pdf]').forEach(button => button.disabled = !result);
    drawComparison(result ? values : null);
    const context = availableWindow();
    const graph = result ? {market: context, spot: values.spot, values: values.prices, result} : null;
    for (const chart of charts) chart.update(graph, toStart);
    if (!result) {
      $('chartNote').textContent = 'Enter valid pricing and share inputs to view your scenario.';
      $('chartTerms').textContent = $('overviewTerms').textContent = $('monthResult').textContent = '';
      $('chartAfterKo').hidden = true;
      figures.collect();
      return;
    }
    const s = result;
    const economics = saleFigures(s, values);
    $('overviewTerms').innerHTML = termsLine(s);
    $('chartTerms').innerHTML = termsLine(s);
    $('active-terms').innerHTML = termsLine(s, true);
    if (s.maximumShares > values.holdings) {
      $('coverage-warning').hidden = false;
      const shortfall = s.maximumShares - values.holdings;
      $('coverage-warning').innerHTML = 'Full-tenor shortfall · ' + figure(units('Full-tenor delivery shortfall', shortfall, 'shares',
        'Additional shares required to cover the full-tenor sale quantity.',
        shares(s.maximumShares) + ' − ' + shares(values.holdings) + ' = ' + shares(shortfall), 'negative')) +
        ' shares · <a href="#notes">See delivery terms</a>';
    }

    const flat = scenarios.find(item => item.id === 'flat').scenario;
    const fall = scenarios.find(item => item.id === 'fall').scenario;
    const premium = fixed(s.strike - values.spot);
    $('quote-case').innerHTML = [
      ['Strike vs starting price', amount('Strike vs starting price', premium, 'Premium or discount per share at the starting price.',
        price(s.strike) + ' − ' + price(values.spot) + ' = ' + price(premium), tone(premium)), 'Per NVDA share.'],
      ['If NVDA stays flat', saleFigures(flat, values).market, 'vs selling at the same market closes.'],
      ['Shares left on a sell-off', saleFigures(fall, values).remaining, fall.koDay
        ? 'After modelled knock-out on day ' + figure(saleFigures(fall, values).trigger) + '.' : 'The example path reaches maturity.']
    ].map(([label, v, note]) => `<article><h3>${label}</h3><strong>${figure(v)}</strong><p>${note}</p></article>`).join('');

    const inventoryLabel = s.remaining < 0 ? 'Share shortfall' : 'Shares still held';
    const inventory = s.remaining < 0 ? units('Shares to cover', -s.remaining, 'shares', 'Absolute size of the delivery shortfall.',
      shares(s.sold) + ' − ' + shares(values.holdings) + ' = ' + shares(-s.remaining), 'negative') : economics.remaining;
    $('held-label').textContent = inventoryLabel;
    $('sold-overview').innerHTML = figure(economics.sold);
    $('held-overview').innerHTML = figure(inventory);
    const used = s.sold / Math.max(s.sold, values.holdings, 1);
    $('sold-bar').style.width = used * 100 + '%';
    $('held-bar').style.width = (1 - used) * 100 + '%';
    const periods = s.rows.map(row => periodFigures(row, s, values));
    $('sale-tranches').innerHTML = s.rows.map((row, index) => `<div class="cash-tranche">
      <span class="cash-tranche-month">${figure(monthFigure(row))} · ${figure(periods[index].sold)} sold</span>
      <strong>${figure(periods[index].proceeds)}</strong></div>`).join('');

    $('overviewKoSummary').innerHTML = s.koDay
      ? 'KO on day ' + figure(economics.trigger) + ' at ' +
        figure(amount('NVDA price at knock-out', s.closes[s.koDay - 1], 'Simulated close on the first date that meets the KO condition.',
          economics.trigger.calculation, 'ko')) + ' · Model exit day ' +
        figure(units('Model exit day', s.exitDay, 'trading days',
          s.exitDay > s.koDay ? 'The model completes the guaranteed sales after knock-out.' : 'Modelled knock-out date ends the contract.', '', 'ko'))
      : 'No KO over ' + figure(units('Observation count', selected.days, 'trading days', 'The simulated path stays above the applicable KO test through maturity.')) + ' observations';
    $('chartAfterKo').hidden = !s.koDay || s.exitDay === s.closes.length;
    $('chartNote').textContent = (context.length ? 'Hub closes ' + date(context[0][0]) + ' to ' + date(context.at(-1)[0]) + '. ' : '') +
      'Tap a chart value to inspect it. Drag a monthly dot or use up and down arrows. Shading shows the hypothetical path after exit.';

    $('summary').innerHTML = [
      ['Total shares sold', economics.sold], [inventoryLabel, inventory],
      ['Gross sale proceeds', economics.proceeds],
      ['NVDA exit close', amount('NVDA exit closing price', s.exitPrice, 'Modelled close on the last observation of the contract.')],
      ['vs daily market sales', economics.market], ['vs holding to exit', economics.hold]
    ].map(([label, value]) => `<article><span>${label}</span><strong>${figure(value)}</strong></article>`).join('');

    const atExit = exitFigures(s, values, s.exitPrice);
    $('exit-summary-rows').innerHTML = [
      ['Strike proceeds', economics.proceeds], [atExit.left.title, atExit.left],
      ['Cash + share value at exit', atExit.total], ['If all original shares held', atExit.hold],
      ['Difference vs holding', atExit.difference]
    ].map(([label, value]) => '<tr><th scope="row">' + label + '</th><td>' + figure(value) + '</td></tr>').join('');

    $('sensitivity-inventory').textContent = atExit.left.title;
    let previous = [];
    $('saleRange').innerHTML = [...new Set([.8, .9, 1, 1.1, 1.2].map(factor => fixed(s.exitPrice * factor)))].map(mark => {
      const data = [economics.proceeds, ...Object.values(exitFigures(s, values, mark))];
      const row = cells(data, previous);
      previous = data;
      return `<tr${mark === s.exitPrice ? ' class="ko-row"' : ''}><th scope="row">
        ${figure(amount('Alternative NVDA exit price', mark, 'Revalues the remaining inventory at this price while keeping the shares sold fixed.'))}
        ${mark === s.exitPrice ? ' · Model exit' : ''}</th>${row}</tr>`;
    }).join('');

    const status = row => row.ko ? 'KO day ' + figure(economics.trigger) : row.day === s.exitDay ? (s.koDay ? 'Guarantee ends' : 'Maturity') : 'Monthly accrual';
    previous = [];
    $('overviewRows').innerHTML = s.rows.map((row, index) => {
      const p = periods[index];
      const data = [p.close, p.sold, p.total, p.proceeds, p.remaining, p.difference];
      const rendered = cells(data, previous);
      previous = data;
      return `<tr${row.ko ? ' class="ko-row"' : ''}><th scope="row">${figure(monthFigure(row))}${row.ko ? ' · KO' : ''}</th>${rendered}</tr>`;
    }).join('');
    previous = [];
    $('ledger-rows').innerHTML = s.rows.map((row, index) => {
      const p = periods[index];
      const data = [p.day, p.close, status(row), p.sold, p.proceeds, p.difference, p.remaining];
      const rendered = cells(data, previous);
      previous = data;
      return `<tr${row.ko ? ' class="ko-row"' : ''}><th scope="row">${figure(monthFigure(row))}</th>${rendered}</tr>`;
    }).join('');
    $('scenarios').innerHTML = scenarios.map(({id, name, scenario: trial}) => {
      const e = saleFigures(trial, values);
      return `<article class="scenario"><h3>${name}</h3>
        <strong class="return">${figure(e.hold)}</strong><small>vs holding to exit</small>
        <p>${trial.koDay ? 'KO day ' + figure(e.trigger) : 'No KO'} · ${figure(e.sold)} shares sold · ${figure(e.proceeds)} gross proceeds</p>
        <button type="button" data-path="${id}" aria-pressed="${id === path}">Apply ${name.toLowerCase()} path</button></article>`;
    }).join('');

    $('path-comparison-terms').innerHTML = termsLine(s);
    $('path-presets-note').innerHTML = 'Sell-off ends ' +
      figure(percent('Sell-off endpoint', '24', 'The preset ends 24% below starting spot.')) + ' below spot. Rally ends ' +
      figure(percent('Rally endpoint', '30', 'The preset ends 30% above starting spot.')) + ' above spot.';
    const paths = path === 'custom' || override ? [...scenarios, {name:'Current edited path', scenario:s}] : scenarios;
    previous = [];
    $('path-comparison-rows').innerHTML = paths.map(({name, scenario}) => {
      const data = Object.values(saleFigures(scenario, values));
      const rendered = cells(data, previous);
      previous = data;
      return '<tr><th scope="row">' + name + '</th>' + rendered + '</tr>';
    }).join('');

    const row = s.rows[month];
    const p = periods[month];
    $('monthResult').innerHTML = row ? figure(monthFigure(row)) + ' · ' + figure(p.sold) + ' shares sold · ' +
      figure(p.proceeds) + ' proceeds · ' + status(row) : figure(label('Month after exit', 'M' + (month + 1),
        'The modelled contract has already ended by this month.')) + ' is after the modelled contract exit.';
    figures.collect();
  }

  async function jsonFile(input) {
    const file = input.files[0];
    if (!file) return null;
    if (file.size > 65536) throw Error('Choose a JSON file under 64 KB.');
    try { return JSON.parse(await file.text()); }
    catch { throw Error('Choose a valid JSON file.'); }
  }

  function latestEdition() {
    return privateEditions.at(-1) ?? publishedEditions.at(-1);
  }

  function archiveEditions() {
    return [...publishedEditions, ...privateEditions].filter(sheet => sheet !== latestEdition()).reverse();
  }

  function editionDate(sheet) {
    const sameDate = [...publishedEditions, ...privateEditions].filter(entry => entry.date === sheet.date);
    return date(sheet.date) + (sameDate.length > 1 ? ' · Sheet ' + (sameDate.indexOf(sheet) + 1) : '');
  }

  function renderArchive() {
    const latest = latestEdition();
    const archive = archiveEditions();
    $('latest-pricing').hidden = !latest || pricing === latest;
    $('pricing-archive-status').textContent = archive.length
      ? 'Open a past sheet to view its strikes or load a quote into the simulator.'
      : 'Previous pricing sheets will appear here when a new sheet is uploaded.';
    $('pricing-archive-editions').hidden = !archive.length;
    $('pricing-archive-editions').innerHTML = archive.map((sheet, index) =>
      `<li><span><strong>${editionDate(sheet)}</strong> · ${sheet.issuer} indicative${privateEditions.includes(sheet) ? ' · This tab' : ''}</span>
        <button type="button" data-archive-edition="${index}" aria-pressed="${sheet === pricing}">${sheet === pricing ? 'Viewing quotes' : 'View quotes'}</button></li>`
    ).join('');
  }

  function useEdition(sheet) {
    if (!sheet) return;
    pricing = sheet;
    compareMode = 'tenor';
    const index = sheet.quotes.findIndex(quote => quote.strike !== null);
    if (index >= 0) useQuote(index);
    else select(examples, 'Illustrative terms');
    showError('pricing-error');
  }

  function applyPricing(data) {
    const {editions, sheet} = addEdition(privateEditions, data);
    const publicMatch = publishedEditions.find(entry => identity(entry) === identity(sheet));
    if (publicMatch) {
      useEdition(publicMatch);
      return;
    }
    if (editions !== privateEditions) {
      privateEditions = editions;
      try {
        sessionStorage.setItem(pricingStorageKey, JSON.stringify(historyData(privateEditions)));
      } catch { /* Private pricing remains usable in the open page. */ }
    }
    useEdition(sheet);
  }

  function loadPricingLink() {
    const fragment = location.hash;
    if (!fragment.startsWith('#pricing=')) return;
    history.replaceState(history.state, '', '#library');
    pricingRequest++;
    $('pricing-file').value = '';
    try {
      const encoded = fragment.slice('#pricing='.length);
      if (!encoded || encoded.length > 88000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw Error('Invalid pricing link.');
      const decoded = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
      const bytes = Uint8Array.from(decoded, character => character.charCodeAt(0));
      applyPricing(JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes)));
    } catch {
      showError('pricing-error', 'The pricing link could not be loaded. Open the full link again or load a pricing file.');
    }
    $('library').scrollIntoView();
  }

  async function importPricing(event) {
    const request = ++pricingRequest;
    const input = event.currentTarget;
    try {
      const data = await jsonFile(input);
      if (!data || request !== pricingRequest) return;
      applyPricing(data);
    } catch (error) {
      if (request === pricingRequest) showError('pricing-error', error.message);
    } finally {
      if (request === pricingRequest) input.value = '';
    }
  }

  function saveSetup() {
    if (!result) return;
    const {spot, holdings, sharesPerDay, prices, inclusive} = inputs();
    const payload = {schema: 'nvda-decumulator-setup-v1', quote: selected, spot, holdings, sharesPerDay, prices,
      override, inclusive, style: document.body.dataset.betaStyle};
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'}));
    const link = document.createElement('a');
    link.download = 'NVDA-Decumulator-Setup.json';
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('setup-status').textContent = 'Setup downloaded.';
  }

  async function loadSetup(event) {
    const input = event.currentTarget;
    const request = ++setupRequest;
    try {
      const data = await jsonFile(input);
      if (!data || request !== setupRequest) return;
      if (data.schema !== 'nvda-decumulator-setup-v1' || typeof data.inclusive !== 'boolean' ||
          !Array.isArray(data.prices) || !styleNames.includes(data.style)) throw Error('Choose a Decumulator setup JSON file.');
      const quote = validateQuote(data.quote);
      simulate(quote, data);
      $('spot').value = data.spot;
      $('holdings').value = data.holdings;
      $('shares-per-day').value = data.sharesPerDay;
      $('ko-test').value = data.inclusive ? 'inclusive' : 'strict';
      spotSource = 'Saved starting price';
      preferDated = false;
      select(quote, 'Saved setup terms');
      path = 'custom';
      ratios = data.prices.map(v => v / data.spot);
      override = data.override || null;
      setStyle(data.style);
      $('setup-status').textContent = 'Setup loaded.';
    } catch (error) {
      if (request === setupRequest) $('setup-status').textContent = error.message;
    } finally {
      if (request === setupRequest) input.value = '';
    }
  }

  function setStyle(style) {
    document.body.dataset.betaStyle = style;
    document.querySelectorAll('button[data-beta-style]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.betaStyle === style)));
    render();
  }

  function exportPdf(pages) {
    if (!result) return;
    const status = $('decu-pdf-dialog').open ? $('pdf-status') : $('sheet-status');
    const values = inputs();
    try {
      DecumulatorPdf.download({pages, quote: selected, edition: pricing?.quotes.includes(selected) ? pricing.date : null,
        result, source, spotSource, values, market: availableWindow(), trials: scenarioValues(values),
        comparisons: comparedScenarios(values), theme: document.body.dataset.betaStyle});
      status.textContent = 'PDF downloaded.';
    } catch (error) { status.textContent = error.message; }
  }

  $('pricing-file').addEventListener('change', importPricing);
  $('setup-file').addEventListener('change', loadSetup);
  $('clear-pricing').onclick = () => {
    pricingRequest++;
    $('pricing-file').value = '';
    try { sessionStorage.removeItem(pricingStorageKey); } catch { /* Storage may be unavailable. */ }
    privateEditions = [];
    if (latestEdition()) useEdition(latestEdition());
    else {
      pricing = null;
      compare.clear();
      select(examples, 'Illustrative terms');
    }
  };
  $('latest-pricing').onclick = () => {
    useEdition(latestEdition());
    $('pricingTitle').focus();
  };
  $('pricing-archive-editions').addEventListener('click', event => {
    const button = event.target.closest('[data-archive-edition]');
    if (!button) return;
    useEdition(archiveEditions()[+button.dataset.archiveEdition]);
    $('pricingTitle').focus();
  });
  toggle.onclick = () => setPicker(picker.hidden);
  $('example-quote').onclick = () => { select(examples, 'Illustrative terms'); setPicker(false, true); };
  $('quote-import-link').onclick = () => setPicker(false);
  $('quote-custom-link').onclick = () => { setPicker(false); $('custom-pricing').open = true; };
  $('custom-form').onsubmit = event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      select(validateQuote({strike: fields.get('strike'), ko: fields.get('ko'), months: +fields.get('months'),
        minimum: +fields.get('minimum'), days: +fields.get('days')}), 'Custom terms');
      showError('pricing-error');
    } catch (error) { showError('pricing-error', error.message); }
  };
  $('size-position').onclick = () => {
    const size = Math.floor(num('holdings') / selected.days);
    if (size < 1 || !Number.isInteger(size)) {
      showError('simulation-error', 'At least ' + shares(selected.days) + ' shares are needed to size one share per day.');
      return;
    }
    $('shares-per-day').value = size;
    render();
  };
  $('restore-example').onclick = () => {
    $('spot').value = 100; $('holdings').value = 1000; $('shares-per-day').value = 5; $('ko-test').value = 'inclusive';
    spotSource = 'Illustrative starting price';
    preferDated = false;
    selected = examples;
    setPreset('flat');
    select(examples, 'Illustrative terms');
  };
  $('dated-close').onclick = () => {
    if (!close) return;
    $('spot').value = fixed(close[1]);
    spotSource = 'Hub close on ' + date(close[0]);
    render();
  };
  $('spot').oninput = () => { preferDated = false; };
  $('spot').onchange = () => { spotSource = 'Entered starting price'; render(); };
  for (const id of ['holdings', 'shares-per-day', 'ko-test']) $(id).onchange = () => render();
  $('years').onchange = () => render(true);
  $('month').onchange = () => { month = +$('month').value; render(); };
  $('month-form').onsubmit = event => { event.preventDefault(); editPrice(month, num('month-price')); };
  $('day-form').onsubmit = event => { event.preventDefault(); override = {day: num('override-day'), price: num('override-price')}; render(); };
  $('clear-override').onclick = () => { override = null; render(); };
  $('beta-quick-open').onclick = () => $('decu-pdf-dialog').showModal();
  $('setup-open').onclick = () => $('decu-setup-dialog').showModal();
  $('save-setup').onclick = saveSetup;
  $('compare-clear').onclick = () => { compareMode = 'manual'; compare.clear(); updatePricing(); render(); };
  $('compare-tenor').onclick = () => { compareMode = 'tenor'; compareActiveTenor(); updatePricing(); render(); };

  const inputDetails = {
    spot: ['Starting NVDA price', 'Starting spot sets the USD strike and KO prices.'],
    holdings: ['NVDA shares held', 'Starting inventory used to calculate remaining shares or a delivery shortfall.', 'shares'],
    'shares-per-day': ['Daily sale quantity', 'Fixed share quantity per eligible sale day. Size from holdings divides inventory by the tenor day count and rounds down.', 'shares per day'],
    'month-price': ['Selected month closing price', 'Sets a monthly checkpoint for the interpolated daily price path.'],
    'override-day': ['Override observation day', 'Select which daily close to replace between monthly checkpoints.', 'trading days'],
    'override-price': ['Override NVDA close', 'Closing price used for the selected trading day instead of the interpolated value.'],
    'custom-strike': ['Custom strike', 'Set the fixed selling price as a percentage of starting spot.', '%'],
    'custom-ko': ['Custom knock-out', 'Set the downside knock-out level as a percentage of starting spot.', '%'],
    'custom-months': ['Custom tenor', 'Scheduled maturity measured in months.', 'months'],
    'custom-minimum': ['Custom guarantee', 'Minimum scheduled sale period if the note knocks out early.', 'months'],
    'custom-days': ['Custom observation count', 'Number of trading-day observations in the custom structure.', 'trading days']
  };

  document.querySelectorAll('[data-input-figure]').forEach(button => button.addEventListener('click', () => {
    const id = button.dataset.inputFigure;
    const [title, note, unit] = inputDetails[id];
    const value = num(id);
    const valueDetails = !Number.isFinite(value) ? label(title, 'Enter a value', note) :
      unit === '%' ? percent(title, $(id).value, note) : unit ? units(title, value, unit, note) : amount(title, value, note);
    figures.show(valueDetails, button);
  }));

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!picker.hidden && !event.target.closest('#quote-field, #decu-figure-dialog')) setPicker(false);
    if (!button) return;
    const {path: next, month: dot, jump, level, select: pick, compare: include, betaStyle, pdf} = button.dataset;
    if (next && presets[next]) {
      setPreset(next);
      render();
      if (button.closest('#scenarios')) $('scenarios').querySelector('[data-path="' + next + '"]')?.focus({preventScroll: true});
    }
    if (jump) charts[button.closest('#overview') ? 0 : 1].jump(jump);
    if (level && result) editPrice(month, {above: result.strike * 1.1, strike: result.strike, ko: result.ko}[level]);
    if (pick !== undefined) {
      const inPicker = picker.contains(button);
      useQuote(+pick);
      if (inPicker) setPicker(false, true);
      else $('quote-picker-toggle').focus({preventScroll: true});
    }
    if (include !== undefined && pricing) {
      compareMode = 'manual';
      const index = +include;
      if (compare.has(index)) compare.delete(index);
      else compare.add(index);
      updatePricing();
      render();
      $('pricing-grid').querySelector('[data-compare="' + index + '"]')?.focus({preventScroll: true});
    }
    if (dot !== undefined && button.closest('.ec-chart')) {
      month = +dot;
      updateEditor();
    }
    if (betaStyle) setStyle(betaStyle);
    if (pdf) exportPdf(+pdf);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !picker.hidden && !$('decu-figure-dialog').open) setPicker(false, true);
  });

  const rollover = new URLSearchParams(window.location.search);
  const rolloverSpot = rollover.get('rollSpot') || '';
  const rolloverShares = rollover.get('rollShares') || '';
  if (/^\d{1,7}(\.\d{1,2})?$/.test(rolloverSpot) && +rolloverSpot >= 0.01 && +rolloverSpot <= 1000000 &&
      /^\d{1,8}$/.test(rolloverShares) && +rolloverShares >= 1 && +rolloverShares <= 10000000) {
    preferDated = false;
    spotSource = 'Illustrative rollover checkpoint';
    $('spot').value = rolloverSpot;
    $('holdings').value = rolloverShares;
    $('shares-per-day').value = Math.max(1, Math.min(num('shares-per-day'), Math.floor(+rolloverShares / examples.days)));
  }
  setPreset('flat');
  select(examples, source);
  try {
    publishedEditions = readHistory(JSON.parse($('published-pricing').textContent));
  } catch {
    showError('pricing-error', 'Published pricing could not be loaded. You can still enter custom terms or load a pricing file.');
  }
  try {
    const saved = sessionStorage.getItem(pricingStorageKey);
    const known = new Set(publishedEditions.map(identity));
    if (saved) privateEditions = readHistory(JSON.parse(saved)).filter(sheet => !known.has(identity(sheet)));
  } catch { /* Invalid or unavailable stored pricing falls back to the published quotes. */ }
  useEdition(latestEdition());
  loadPricingLink();
  window.addEventListener('hashchange', loadPricingLink);

  (async () => {
    await MarketPrices.refresh().catch(() => {});
    const item = MarketPrices.resolve('NVDA');
    const quote = item && MarketPrices.rawQuote(item);
    if (item?.ticker === 'NVDA' && item.currency === 'USD' && quote?.date && quote.close > 0) {
      close = [quote.date, quote.close];
      $('market-status').innerHTML = '<span class="decu-nvda">NVDA</span> close · ' + date(close[0]) + ' · ' +
        figure(amount('Dated NVDA close', close[1], 'Latest dated closing price in the Market Intel feed.'));
      $('dated-close').disabled = false;
      if (preferDated) {
        $('spot').value = fixed(close[1]);
        spotSource = 'Hub close on ' + date(close[0]);
        render();
      }
    } else {
      $('market-status').textContent = 'Hub close unavailable. Enter the starting price manually.';
    }
    try {
      const {base, daily, item: listing} = await MarketPrices.series('NVDA');
      if (listing.ticker !== 'NVDA' || listing.currency !== 'USD') throw Error('Listing unavailable');
      market = [...new Map([...base.monthly, ...daily]).entries()].sort((a,b) => a[0].localeCompare(b[0]));
      if (!market.length) throw Error('Price history unavailable');
      $('historyStamp').textContent = 'Hub closing history through ' + date(market.at(-1)[0]);
      render(true);
    } catch {
      $('historyStamp').textContent = 'Historical series unavailable. The simulated path is still available.';
    }
  })();
})();
