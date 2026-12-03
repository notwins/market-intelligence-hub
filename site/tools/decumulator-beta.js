(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const {simulate, validatePricing, validateQuote} = DecumulatorModel;
  const {price, shares} = AccumulatorFormat;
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
  const fullTerms = q => q.minimum + 'M guarantee · ' + q.months + 'M tenor · ' + rate(q.ko) + ' KO · ' + rate(q.strike) + ' strike';
  const styleText = (label, value, negative = false) =>
    `<article><span>${label}</span><strong${negative ? ' class="negative"' : ''}>${value}</strong></article>`;
  const sign = value => value < 0 ? ' class="negative"' : '';
  let selected = examples;
  let source = 'Illustrative terms';
  let pricing = null;
  let privatePricing = false;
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
    DecumulatorChart.mount($('overview-chart'), 'NVDA price overview. Scroll to see history and edit the monthly dots.', true, editPrice),
    DecumulatorChart.mount($('detail-chart'), 'NVDA price history and simulated prices. Scroll to see the timeline.', false, editPrice)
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
    $('override-status').textContent = override ? 'Day ' + override.day + ' close set to ' + price(override.price) + '.' : '';
    $('clear-override').disabled = !override;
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
      return `<section class="quote-issuer sn"><h3>${months}M tenor</h3><p class="pricing-note">${days} observation days</p>
        <div class="tableScroll"><table class="priceMatrix"><thead><tr><th scope="col">KO</th>
        ${guarantees.map(g => `<th scope="col">${g}M<small>guarantee</small></th>`).join('')}</tr></thead>
        <tbody>${levels.map(level => `<tr><th scope="row">${level}%</th>${guarantees.map(g => {
          const entry = entries.find(({q}) => +q.ko === level && q.minimum === g);
          if (!entry) return '<td>—</td>';
          if (entry.q.strike === null) return '<td><span class="unquoted">Unquoted</span></td>';
          const used = mode === 'select' ? entry.q === selected : compare.has(entry.index);
          const aria = mode === 'select' ? 'aria-current' : 'aria-pressed';
          return `<td><button type="button" class="strike-button" data-${mode}="${entry.index}" ${aria}="${used}"
            aria-label="${rate(entry.q.strike)} strike, ${months}M tenor, ${g}M guarantee, ${level}% KO">${rate(entry.q.strike)}</button></td>`;
        }).join('')}</tr>`).join('')}</tbody></table></div></section>`;
    }).join('')}</div>`;
  }

  function updatePricing() {
    $('quote-picker-value').textContent = fullTerms(selected);
    $('quote-picker-grids').innerHTML = matrix('select');
    $('pricing-grid').innerHTML = matrix('compare');
    $('pricing-grid').hidden = $('compare-actions').hidden = !pricing;
    $('clear-pricing').hidden = !privatePricing;
    $('pricing-status').textContent = pricing ? [
      pricing.issuer + ' indicative · ' + date(pricing.date), 'Normal · Monthly settlement',
      'KO+1 settlement ' + (pricing.koPlusOne ? 'Yes' : 'No'), 'Offset ' + pricing.offset, 'UF ' + pricing.ufBp + ' bp'
    ].join(' · ') : 'Load a pricing file to see the indicative strikes.';
  }

  function useQuote(index) {
    const quote = pricing?.quotes[index];
    if (!quote || quote.strike === null) return;
    select(quote, pricing.issuer + ' indicative · ' + date(pricing.date));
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

  function outcomeCells(s) {
    return `<td>${s.koDay || 'No KO'}</td><td>${shares(s.sold)}</td>
      <td${sign(s.remaining)}>${shares(s.remaining)}</td><td>${price(s.proceeds)}</td>
      <td${sign(s.marketDifference)}>${price(s.marketDifference)}</td>
      <td${sign(s.holdDifference)}>${price(s.holdDifference)}</td>`;
  }

  function drawComparison(values) {
    const items = comparedScenarios(values);
    $('compare-table').hidden = !items.length;
    $('compare-note').textContent = items.length
      ? items.length + ' selected · Same spot, shares per day and monthly path. Longer tenors extend the final monthly price.'
      : 'Choose strikes above or compare all available quotes for the active tenor.';
    $('compare-rows').innerHTML = items.map(({index, quote: q, scenario: s}) =>
      `<tr${q === selected ? ' class="ko-row"' : ''}><th scope="row">${q.months}M / ${q.minimum}M GM</th>
        <td>${rate(q.strike)}</td><td>${rate(q.ko)}</td>
        ${s ? outcomeCells(s) : '<td colspan="6">Unavailable for these inputs</td>'}
        <td><button type="button" data-select="${index}"${q === selected ? ' disabled' : ''}>${q === selected ? 'Active' : 'Use quote'}</button></td></tr>`
    ).join('');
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
      return;
    }
    const s = result;
    const summary = [fullTerms(selected), 'Sell ' + shares(values.sharesPerDay) + '/day', price(s.strike) + ' sell price', price(s.ko) + ' KO'];
    $('overviewTerms').textContent = $('chartTerms').textContent = summary.join(' · ');
    $('active-terms').innerHTML = [...summary, shares(s.guaranteedShares) + ' minimum shares', shares(s.maximumShares) + ' maximum shares']
      .map(term => '<span>' + term + '</span>').join('');
    if (s.maximumShares > values.holdings) {
      $('coverage-warning').hidden = false;
      $('coverage-warning').textContent = 'Full-tenor sales exceed your holdings by ' + shares(s.maximumShares - values.holdings) +
        ' shares. Check delivery requirements before committing.';
    }

    const flat = scenarios.find(item => item.id === 'flat').scenario;
    const fall = scenarios.find(item => item.id === 'fall').scenario;
    $('quote-case').innerHTML = [
      ['Strike vs starting price', price(fixed(s.strike - values.spot)), 'Per NVDA share.'],
      ['If NVDA stays flat', price(flat.marketDifference), 'Gross benefit vs selling at the same market closes.'],
      ['Shares left on a sell-off', shares(fall.remaining), fall.koDay ? 'Modelled knock-out on day ' + fall.koDay + '.' : 'The example path reaches maturity.']
    ].map(([label, v, note]) => `<article><h3>${label}</h3><strong>${v}</strong><p>${note}</p></article>`).join('');

    const inventoryLabel = s.remaining < 0 ? 'Share shortfall' : 'Shares still held';
    $('held-label').textContent = inventoryLabel;
    $('sold-overview').textContent = shares(s.sold);
    $('held-overview').textContent = shares(Math.abs(s.remaining));
    const used = s.sold / Math.max(s.sold, values.holdings, 1);
    $('sold-bar').style.width = used * 100 + '%';
    $('held-bar').style.width = (1 - used) * 100 + '%';
    $('sale-tranches').innerHTML = s.rows.map(row => `<div class="cash-tranche">
      <span class="cash-tranche-month">M${row.month} · ${shares(row.sold)} sold</span><strong>${price(row.proceeds)}</strong></div>`).join('');
    const ko = s.koDay ? 'KO on day ' + s.koDay + ' at ' + price(s.closes[s.koDay - 1]) +
      ' · Model exit day ' + s.exitDay + (s.exitDay > s.koDay ? ' after guaranteed sales' : '') : 'No KO over ' + selected.days + ' observations';
    $('overviewKoSummary').textContent = ko;
    $('chartAfterKo').hidden = !s.koDay || s.exitDay === s.closes.length;
    $('chartNote').textContent = (context.length ? 'Hub closes ' + date(context[0][0]) + ' to ' + date(context.at(-1)[0]) + '. ' : '') +
      ko + '. Drag a dot or use up and down arrows. Shading shows the hypothetical path after exit.';

    const holdingValue = fixed(s.remaining * s.exitPrice);
    const portfolio = fixed(s.proceeds + holdingValue);
    const hold = fixed(values.holdings * s.exitPrice);
    $('summary').innerHTML = [
      ['Total shares sold', shares(s.sold)], [inventoryLabel, shares(Math.abs(s.remaining)), s.remaining < 0],
      ['Gross sale proceeds', price(s.proceeds)], ['NVDA exit close', price(s.exitPrice)],
      ['vs daily market sales', price(s.marketDifference), s.marketDifference < 0],
      ['vs holding to exit', price(s.holdDifference), s.holdDifference < 0]
    ].map(values => styleText(...values)).join('');
    $('exit-summary-rows').innerHTML = [
      ['Strike proceeds', s.proceeds],
      [s.remaining < 0 ? 'Cost to cover shortfall' : 'Value of unsold shares', holdingValue],
      ['Cash + share value at exit', portfolio], ['If all original shares held', hold],
      ['Difference vs holding', s.holdDifference]
    ].map(([label, v]) => '<tr><th scope="row">' + label + '</th><td' + sign(v) + '>' + price(v) + '</td></tr>').join('');

    $('sensitivity-inventory').textContent = s.remaining < 0 ? 'Cost to cover shortfall' : 'Value of unsold shares';
    $('saleRange').innerHTML = [...new Set([.8, .9, 1, 1.1, 1.2].map(factor => fixed(s.exitPrice * factor)))].map(mark => {
      const unsold = fixed(s.remaining * mark);
      const held = fixed(values.holdings * mark);
      const total = fixed(s.proceeds + unsold);
      return `<tr${mark === s.exitPrice ? ' class="ko-row"' : ''}><th scope="row">${price(mark)}${mark === s.exitPrice ? ' · Model exit' : ''}</th>
        <td>${price(s.proceeds)}</td><td${sign(unsold)}>${price(unsold)}</td><td>${price(total)}</td>
        <td>${price(held)}</td><td${sign(total - held)}>${price(fixed(total - held))}</td></tr>`;
    }).join('');

    const status = row => row.ko ? 'KO day ' + s.koDay : row.day === s.exitDay ? (s.koDay ? 'Guarantee ends' : 'Maturity') : 'Monthly accrual';
    $('overviewRows').innerHTML = s.rows.map(row => `<tr${row.ko ? ' class="ko-row"' : ''}>
      <th scope="row">M${row.month}${row.ko ? ' · KO' : ''}</th><td>${price(row.price)}</td><td>${shares(row.sold)}</td>
      <td>${shares(values.holdings - row.remaining)}</td><td>${price(row.proceeds)}</td>
      <td${sign(row.remaining)}>${shares(row.remaining)}</td><td${sign(row.marketDifference)}>${price(row.marketDifference)}</td></tr>`).join('');
    $('ledger-rows').innerHTML = s.rows.map(row => `<tr${row.ko ? ' class="ko-row"' : ''}>
      <th scope="row">M${row.month}</th><td>${row.day}</td><td>${price(row.price)}</td><td>${status(row)}</td>
      <td>${shares(row.sold)}</td><td>${price(row.proceeds)}</td><td${sign(row.marketDifference)}>${price(row.marketDifference)}</td>
      <td${sign(row.remaining)}>${shares(row.remaining)}</td></tr>`).join('');
    $('scenarios').innerHTML = scenarios.map(({id, name, scenario: trial}) => `<article class="scenario"><h3>${name}</h3>
      <strong class="return${trial.holdDifference < 0 ? ' negative' : ''}">${price(trial.holdDifference)}</strong><small>vs holding to exit</small>
      <p>${trial.koDay ? 'KO day ' + trial.koDay : 'No KO'} · ${shares(trial.sold)} shares sold · ${price(trial.proceeds)} gross proceeds</p>
      <button type="button" data-path="${id}" aria-pressed="${id === path}">Apply ${name.toLowerCase()} path</button></article>`).join('');

    $('path-comparison-terms').textContent = fullTerms(selected);
    const paths = path === 'custom' || override ? [...scenarios, {name:'Current edited path', scenario:s}] : scenarios;
    $('path-comparison-rows').innerHTML = paths.map(({name, scenario}) =>
      '<tr><th scope="row">' + name + '</th>' + outcomeCells(scenario) + '</tr>'
    ).join('');

    const row = s.rows[month];
    $('monthResult').textContent = row ? 'M' + (month + 1) + ' · ' + shares(row.sold) + ' shares sold · ' +
      price(row.proceeds) + ' proceeds · ' + status(row) : 'M' + (month + 1) + ' is after the modelled contract exit.';
  }

  async function jsonFile(input) {
    const file = input.files[0];
    if (!file) return null;
    if (file.size > 65536) throw Error('Choose a JSON file under 64 KB.');
    try { return JSON.parse(await file.text()); }
    catch { throw Error('Choose a valid JSON file.'); }
  }

  function applyPricing(data, {local = true} = {}) {
    const next = validatePricing(data);
    if (local) {
      try {
        sessionStorage.setItem(pricingStorageKey, JSON.stringify({...next,
          schema:'nvda-decumulator-pricing-v1', underlying:'NVDA', style:'Normal', settlement:'Monthly'}));
      } catch { /* The import remains usable when tab storage is unavailable. */ }
    }
    privatePricing = local;
    pricing = next;
    compareMode = 'tenor';
    const index = next.quotes.findIndex(q => q.strike !== null);
    if (index >= 0) useQuote(index);
    else {
      compareActiveTenor();
      updatePricing();
      render();
    }
    showError('pricing-error');
  }

  function loadPublishedPricing() {
    try {
      applyPricing(JSON.parse($('published-pricing').textContent), {local: false});
    } catch {
      showError('pricing-error', 'Published pricing could not be loaded. You can still enter custom terms or load a pricing file.');
    }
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
    pricing = null;
    privatePricing = false;
    compare.clear();
    select(examples, 'Illustrative terms');
    loadPublishedPricing();
  };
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

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!picker.hidden && !event.target.closest('#quote-field')) setPicker(false);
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
    if (event.key === 'Escape' && !picker.hidden) setPicker(false, true);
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
    const saved = sessionStorage.getItem(pricingStorageKey);
    if (saved) applyPricing(JSON.parse(saved));
  } catch { /* Invalid or unavailable stored pricing falls back to the published quotes. */ }
  if (!pricing) loadPublishedPricing();
  loadPricingLink();
  window.addEventListener('hashchange', loadPricingLink);

  (async () => {
    await MarketPrices.refresh().catch(() => {});
    const item = MarketPrices.resolve('NVDA');
    const quote = item && MarketPrices.rawQuote(item);
    if (item?.ticker === 'NVDA' && item.currency === 'USD' && quote?.date && quote.close > 0) {
      close = [quote.date, quote.close];
      $('market-status').textContent = 'Hub close · ' + date(close[0]) + ' · ' + price(close[1]);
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
