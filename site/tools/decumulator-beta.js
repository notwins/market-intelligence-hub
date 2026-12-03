(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const {simulate, validatePricing, validateQuote} = DecumulatorModel;
  const {price, shares, pdfTimestamp, pdfTerms} = AccumulatorFormat;
  const start = {months: 6, minimum: 1, days: 125, ko: '94', strike: '106'};
  const paths = {
    fall: {label: 'Sell-off', change: -0.24},
    flat: {label: 'Flat', change: 0},
    rise: {label: 'Rally', change: 0.30}
  };
  const pricingStorageKey = 'mih.nvda-decumulator.pricing.v1';
  const closeButton = $('dated-close');
  const canvas = $('price-chart');
  const dayInput = $('override-day');
  let selected = start;
  let source = 'Illustrative terms';
  let pricing = null;
  let path = 'flat';
  let ratios = [];
  let override = null;
  let close = null;
  let result = null;
  let spotLabel = 'Illustrative starting price';
  let pricingRequest = 0;
  const num = id => $(id).valueAsNumber;
  const change = (id, fn) => $(id).addEventListener('change', fn);
  const click = (id, fn) => $(id).addEventListener('click', fn);
  const rate = value => value + '%';
  const fixed = value => Number((Math.round(value * 100) / 100).toFixed(2));

  function dateLabel(value) {
    return new Intl.DateTimeFormat('en-SG', {dateStyle: 'medium', timeZone: 'UTC'})
      .format(new Date(value + 'T00:00:00Z'));
  }

  function setError(id, message = '') {
    const alert = $(id);
    alert.hidden = !message;
    alert.textContent = message;
  }

  function presetRatios(name) {
    return Array.from({length: selected.months}, (_, i) => 1 + paths[name].change * (i + 1) / selected.months);
  }

  function setPreset(name) {
    path = name;
    override = null;
    ratios = presetRatios(name);
    document.querySelectorAll('[data-path]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.path === name));
    });
  }

  function select(quote, label) {
    const tenorChanged = selected.months !== quote.months;
    selected = quote;
    if (tenorChanged) setPreset(path === 'custom' ? 'flat' : path);
    if (override?.day > quote.days) override = null;
    source = label;
    dayInput.max = quote.days;
    dayInput.value = Math.min(Number(dayInput.value) || 1, quote.days);
    renderPricing();
    updateMonthInputs();
    render();
  }

  function updateMonthInputs() {
    const spot = num('spot');
    $('month-prices').innerHTML = ratios.map((ratio, index) => `
      <label>M${index + 1} close<input type="number" min="0" max="1000000" step="0.01"
        data-month="${index}" value="${Number.isFinite(spot) ? fixed(spot * ratio) : ''}" required></label>`).join('');
  }

  function renderPricing() {
    const grid = $('pricing-grid');
    const status = $('pricing-status');
    grid.hidden = $('clear-pricing').hidden = !pricing;
    if (!pricing) {
      status.textContent = 'Load an indicative pricing file or enter a custom structure.';
      $('pricing-rows').replaceChildren();
      return;
    }
    status.textContent = [
      pricing.issuer + ' · ' + dateLabel(pricing.date),
      'Indicative · Normal · Monthly settlement',
      'KO+1 settlement cycle ' + (pricing.koPlusOne ? 'Yes' : 'No'),
      'Quoted offset ' + pricing.offset,
      'UF ' + pricing.ufBp + ' bp'
    ].join(' | ');

    const groups = new Map();
    const other = pricing.quotes.some(q => ![1, 3].includes(q.minimum));
    $('other-guarantee').hidden = !other;
    for (const quote of pricing.quotes) {
      const key = [quote.months, +quote.ko, quote.days].join('/');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(quote);
    }
    const cell = (quote, label = '') => {
      if (!quote) return '—';
      const position = pricing.quotes.indexOf(quote);
      if (quote.strike === null) return label + 'Unquoted';
      return `${label}<button type="button" data-quote="${position}" aria-pressed="${quote === selected}"
        aria-label="${rate(quote.strike)} strike, ${quote.months} months, ${quote.minimum} months guaranteed, ${rate(quote.ko)} KO">${rate(quote.strike)}</button>`;
    };
    $('pricing-rows').innerHTML = [...groups.values()].map(group => {
      const {months, days, ko} = group[0];
      const one = group.find(q => q.minimum === 1);
      const three = group.find(q => q.minimum === 3);
      const remaining = group.filter(q => q !== one && q !== three);
      return `<tr><th scope="row">${months}M</th><td>${days}</td><td>${rate(ko)}</td>
        <td>${cell(one)}</td><td>${cell(three)}</td>
        ${other ? '<td>' + (remaining.map(q => cell(q, q.minimum + 'M · ')).join(' ') || '—') + '</td>' : ''}</tr>`;
    }).join('');
  }

  function loadPricing(data) {
    const next = validatePricing(data);
    const first = next.quotes.find(q => q.strike !== null);
    try {
      sessionStorage.setItem(pricingStorageKey, JSON.stringify({...next, schema: 'nvda-decumulator-pricing-v1',
        underlying: 'NVDA', style: 'Normal', settlement: 'Monthly'}));
    } catch {
      // Pricing still works for the current page when browser storage is unavailable.
    }
    pricing = next;
    if (first) select(first, next.issuer + ' indicative · ' + dateLabel(next.date));
    else renderPricing();
  }

  function loadPricingLink() {
    const fragment = location.hash;
    if (!fragment.startsWith('#pricing=')) return;
    history.replaceState(history.state, '', '#library');
    pricingRequest++;
    $('pricing-file').value = '';
    setError('pricing-error');
    try {
      const encoded = fragment.slice('#pricing='.length);
      if (!encoded || encoded.length > 88000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw Error('Invalid pricing link');
      const decoded = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
      const bytes = Uint8Array.from(decoded, character => character.charCodeAt(0));
      loadPricing(JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)));
    } catch {
      setError('pricing-error', 'The pricing link could not be loaded. Open the full link again or load a pricing file.');
    }
    $('library').scrollIntoView();
  }

  function outcomeCells(value) {
    const moneyCell = amount => `<td class="${amount < 0 ? 'negative' : ''}">${price(amount)}</td>`;
    return `<td>${value.koDay || 'No KO'}</td><td>${shares(value.sold)}</td>
      <td class="${value.remaining < 0 ? 'negative' : ''}">${shares(value.remaining)}</td><td>${price(value.proceeds)}</td>
      ${moneyCell(value.marketDifference)}${moneyCell(value.holdDifference)}`;
  }

  function renderComparison(inputs) {
    const quotes = pricing?.quotes.filter(q => q.months === selected.months && q.strike !== null) ?? [];
    $('compare-table').hidden = !inputs || !quotes.length;
    $('compare-note').textContent = quotes.length
      ? 'Same tenor, starting price, daily share quantity and monthly prices. Amounts are in USD.'
      : 'Load indicative pricing and select a tenor to compare available strikes.';
    $('compare-rows').innerHTML = !inputs ? '' : quotes.map(quote => {
      const chosen = quote === selected;
      const lead = `<tr class="${chosen ? 'ko-row' : ''}"><th scope="row">${quote.minimum}M${chosen ? ' · Selected' : ''}</th>
        <td>${rate(quote.strike)}</td><td>${rate(quote.ko)}</td>`;
      try {
        const alternative = simulate(quote, {...inputs, override: inputs.override?.day <= quote.days ? inputs.override : null});
        return lead + outcomeCells(alternative) + '</tr>';
      } catch {
        return lead + '<td colspan="6">Unavailable for these scenario inputs</td></tr>';
      }
    }).join('');
  }

  function renderPathComparison(inputs) {
    $('path-comparison').hidden = !inputs;
    if (!inputs) {
      $('path-comparison-rows').replaceChildren();
      return;
    }
    $('path-comparison-terms').textContent = [
      selected.months + 'M tenor',
      selected.minimum + 'M guarantee',
      rate(selected.strike) + ' strike',
      rate(selected.ko) + ' downside KO'
    ].join(' · ');
    const cases = Object.entries(paths).map(([name, {label}]) => [
      label, {...inputs, prices: presetRatios(name).map(ratio => fixed(inputs.spot * ratio)), override: null}
    ]);
    if (path === 'custom' || inputs.override) cases.push(['Current edited path', inputs]);
    $('path-comparison-rows').innerHTML = cases.map(([label, scenario]) => {
      const lead = `<tr><th scope="row">${label}</th>`;
      try {
        return lead + outcomeCells(simulate(selected, scenario)) + '</tr>';
      } catch {
        return lead + '<td colspan="6">Unavailable for these scenario inputs</td></tr>';
      }
    }).join('');
  }

  function render() {
    const spot = num('spot');
    const holdings = num('holdings');
    const sharesPerDay = num('shares-per-day');
    const inputs = {spot, holdings, sharesPerDay, prices: ratios.map(ratio => fixed(spot * ratio)), override,
      inclusive: $('ko-test').value === 'inclusive'};
    $('active-quote').textContent = source + ' · ' + spotLabel;
    $('override-status').textContent = override ? 'Day ' + override.day + ' close overridden to ' + price(override.price) + '.' : '';
    $('active-terms').replaceChildren();
    $('ledger-rows').replaceChildren();
    $('summary').replaceChildren();
    $('coverage-warning').hidden = true;
    setError('simulation-error');
    result = null;

    try {
      const value = simulate(selected, inputs);
      renderComparison(inputs);
      renderPathComparison(inputs);
      result = value;
    } catch (error) {
      setError('simulation-error', error.message);
      renderComparison(null);
      renderPathComparison(null);
    }

    $('decu-pdf').disabled = !result;
    if (!result) {
      $('chart-note').textContent = 'Enter valid pricing and share inputs to view your scenario.';
      drawChart();
      return;
    }

    const {strike, ko, guaranteeDay, guaranteedShares, maximumShares, koDay, closes, rows} = result;
    const terms = [
      selected.months + 'M tenor', selected.minimum + 'M guarantee · model day ' + guaranteeDay,
      'Strike ' + rate(selected.strike) + ' · ' + price(strike), 'KO ' + rate(selected.ko) + ' · ' + price(ko),
      shares(guaranteedShares) + ' minimum shares', shares(maximumShares) + ' maximum shares'
    ];
    $('active-terms').innerHTML = terms.map(term => '<span>' + term + '</span>').join('');
    if (maximumShares > holdings) {
      $('coverage-warning').hidden = false;
      $('coverage-warning').textContent = 'Full-tenor sales exceed holdings by ' + shares(maximumShares - holdings) +
        ' shares. Check delivery requirements before committing.';
    }

    const metrics = [
      ['Shares sold', shares(result.sold)],
      [result.remaining < 0 ? 'Share shortfall' : 'Shares remaining', shares(Math.abs(result.remaining)), result.remaining < 0],
      ['Gross sale proceeds', price(result.proceeds)],
      ['KO trigger', koDay ? 'Day ' + koDay + ' · ' + price(closes[koDay - 1]) : 'No KO'],
      ['Strike vs starting price', price(strike - spot), strike < spot],
      ['vs daily market sales', price(result.marketDifference), result.marketDifference < 0],
      ['vs holding to exit', price(result.holdDifference), result.holdDifference < 0],
      ['Model exit close', price(result.exitPrice)]
    ];
    $('summary').innerHTML = metrics.map(([label, value, negative]) =>
      `<article><span>${label}</span><strong${negative ? ' class="negative"' : ''}>${value}</strong></article>`).join('');
    $('ledger-rows').innerHTML = rows.map(row =>
      `<tr class="${row.ko ? 'ko-row' : ''}"><th scope="row">M${row.month}${row.ko ? ' · KO' : ''}</th>
      <td>${row.day}</td><td>${price(row.price)}</td><td>${shares(row.sold)}</td><td>${price(row.proceeds)}</td>
      <td class="${row.marketDifference < 0 ? 'negative' : ''}">${price(row.marketDifference)}</td><td>${shares(row.remaining)}</td></tr>`).join('');
    $('chart-note').textContent = koDay
      ? 'Daily model · KO on day ' + koDay + ' at ' + price(closes[koDay - 1]) +
        '. Sales end on or before model exit day ' + result.exitDay + '. The shaded area shows hypothetical prices after exit.'
      : 'Daily model · no knock-out over ' + selected.days + ' observations. Source: scenario inputs above.';
    drawChart();
  }

  function drawChart() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const pixelRatio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    const ctx = canvas.getContext('2d');
    ctx.scale(pixelRatio, pixelRatio);
    if (!result) return;

    const {closes, monthEnds, strike, ko, koDay, exitDay} = result;
    const values = [num('spot'), ...closes];
    const bottom = height - 30;
    const left = width < 420 ? 50 : 72;
    const right = width - 15;
    const rawMin = Math.min(...values, ko, strike);
    const rawMax = Math.max(...values, ko, strike);
    const pad = Math.max(.01, (rawMax - rawMin) * .12);
    const low = Math.max(0, rawMin - pad);
    const high = rawMax + pad;
    const x = day => left + (right - left) * day / closes.length;
    const y = value => bottom - (bottom - 18) * (value - low) / (high - low);
    const styles = getComputedStyle(document.body);
    const colour = name => styles.getPropertyValue(name).trim();
    const drawLine = (points, ink, dash = [], lineWidth = 1) => {
      ctx.beginPath();
      ctx.setLineDash(dash);
      ctx.strokeStyle = ink;
      ctx.lineWidth = lineWidth;
      points.forEach(([px, py], index) => index ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
      ctx.stroke();
      ctx.setLineDash([]);
    };

    if (exitDay < closes.length) {
      ctx.fillStyle = colour('--beta-ko');
      ctx.fillRect(x(exitDay), 10, right - x(exitDay), bottom - 10);
    }
    ctx.font = '12px system-ui';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colour('--muted');
    for (let i = 0; i <= 4; i++) {
      const level = low + (high - low) * i / 4;
      const py = y(level);
      drawLine([[left, py], [right, py]], colour('--line'));
      ctx.fillText(level.toLocaleString('en-US', {maximumFractionDigits: 2}), left - 6, py);
    }
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText('USD', 3, 2);
    drawLine([[left, y(strike)], [right, y(strike)]], colour('--beta-tertiary'), [6, 4], 2);
    drawLine([[left, y(ko)], [right, y(ko)]], colour('--lav'), [2, 4], 2);
    drawLine(values.map((value, day) => [x(day), y(value)]), colour('--beta-secondary'), [], 2);
    ctx.textAlign = 'center';
    ctx.fillText('Start', left, bottom + 11);
    const labelSlots = Math.max(1, Math.floor((right - left) / 42));
    const step = Math.ceil(monthEnds.length / labelSlots);
    monthEnds.forEach((end, index) => {
      ctx.fillStyle = colour('--beta-secondary');
      ctx.beginPath();
      ctx.arc(x(end), y(values[end]), 3, 0, 2 * Math.PI);
      ctx.fill();
      if ((index + 1) % step === 0 || index === monthEnds.length - 1) {
        ctx.fillStyle = colour('--muted');
        ctx.fillText('M' + (index + 1), Math.min(x(end), width - 16), bottom + 11);
      }
    });
    if (koDay) {
      ctx.fillStyle = colour('--lav');
      ctx.beginPath();
      ctx.arc(x(koDay), y(values[koDay]), 5, 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  function exportPDF() {
    if (!result) return;
    const {jsPDF} = window.jspdf;
    const {strike, ko, sold, remaining, proceeds, marketDifference, holdDifference, koDay, closes, rows} = result;
    const spot = num('spot');
    const stamp = new Date();
    const pdf = new jsPDF();
    pdf.setTextColor(24, 48, 74);
    pdf.setFontSize(20).text('NVDA Decumulator Beta 2', 14, 20);
    pdf.setFontSize(10).text(pdfTimestamp(stamp) + ' SGT', 14, 28);
    pdf.setFontSize(11).text([
      source + ' | USD | Normal',
      'Spot ' + price(spot) + ' | Strike ' + rate(selected.strike) + ' / ' + price(strike) +
        ' | KO ' + rate(selected.ko) + ' / ' + price(ko),
      selected.months + 'M tenor | ' + selected.minimum + 'M guarantee | ' +
        selected.days + ' observation days | ' + shares(num('shares-per-day')) + ' shares/day',
      'Shares sold ' + shares(sold) + ' | Remaining ' + shares(remaining) + ' | Gross proceeds ' + price(proceeds),
      'vs daily market sales ' + price(marketDifference) + ' | vs holding to exit ' + price(holdDifference),
      koDay ? 'Modelled KO: day ' + koDay + ' at ' + price(closes[koDay - 1]) : 'No modelled KO through maturity.'
    ].map(line => line.replace(/·/g, '|')), 14, 39);

    pdf.setFontSize(9);
    let y = 75;
    pdf.text('Month', 14, y);
    pdf.text('Observation day', 36, y);
    pdf.text('Shares sold', 80, y);
    pdf.text('Gross proceeds', 115, y);
    pdf.text('Shares remaining', 164, y);
    y += 6;
    const displayRows = rows.length <= 24 ? rows : [...rows.slice(0, 23), rows.at(-1)];
    displayRows.forEach(row => {
      pdf.text(String(row.month), 14, y);
      pdf.text(String(row.day), 36, y);
      pdf.text(shares(row.sold), 80, y);
      pdf.text(price(row.proceeds), 115, y);
      pdf.text(shares(row.remaining), 164, y);
      y += 5;
    });
    if (rows.length > displayRows.length) {
      pdf.text('Earlier and final months shown. See the page for the full ledger.', 14, y);
      y += 6;
    }
    if (canvas.width) pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 14, y + 2, 180, 42);
    pdf.text(pdf.splitTextToSize('Illustrative daily path and minimum delivery. Proceeds and comparisons exclude fees, dividends, funding, FX and taxes. Actual observation, guaranteed delivery and settlement terms follow the final term sheet.', 178), 14, y + 51);
    pdf.save(MarketIntelPdfNames.filename({section: 'Tools', subsection: 'Decumulators', type: 'Simulator',
      title: 'NVDA Decumulator Beta 2', detail: pdfTerms({quote: selected, spot}), edition: pricing?.quotes.includes(selected) ? pricing.date : undefined}, stamp));
  }

  change('pricing-file', async () => {
    const file = $('pricing-file').files[0];
    if (!file) return;
    const request = ++pricingRequest;
    setError('pricing-error');
    try {
      if (file.size > 65536) throw Error('Choose a pricing file smaller than 64 KB.');
      const data = JSON.parse(await file.text());
      if (request === pricingRequest) loadPricing(data);
    } catch (error) {
      if (request === pricingRequest) setError('pricing-error', error instanceof SyntaxError ? 'The pricing file must contain valid JSON.' : error.message);
    } finally {
      if (request === pricingRequest) $('pricing-file').value = '';
    }
  });
  click('clear-pricing', () => {
    pricingRequest++;
    pricing = null;
    $('pricing-file').value = '';
    try {
      sessionStorage.removeItem(pricingStorageKey);
    } catch {
      // If browser storage is unavailable, there is no saved pricing to clear.
    }
    setError('pricing-error');
    select(start, 'Illustrative terms');
  });
  $('pricing-rows').addEventListener('click', event => {
    const button = event.target.closest('[data-quote]');
    if (!button) return;
    select(pricing.quotes[+button.dataset.quote], pricing.issuer + ' indicative · ' + dateLabel(pricing.date));
    $('pricing-rows').querySelector('[data-quote="' + button.dataset.quote + '"]').focus({preventScroll: true});
  });
  $('custom-form').addEventListener('submit', event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      select(validateQuote({strike: fields.get('strike'), ko: fields.get('ko'), months: +fields.get('months'),
        minimum: +fields.get('minimum'), days: +fields.get('days')}), 'Custom terms');
      setError('pricing-error');
    } catch (error) {
      setError('pricing-error', error.message);
    }
  });
  change('spot', () => {
    spotLabel = 'Entered starting price';
    updateMonthInputs();
    render();
  });
  ['holdings', 'shares-per-day', 'ko-test'].forEach(id => change(id, render));
  click('size-position', () => {
    const size = Math.floor(num('holdings') / selected.days);
    if (!Number.isInteger(size) || size < 1) {
      setError('simulation-error', 'Enter at least ' + shares(selected.days) + ' shares held to size one share per day.');
      return;
    }
    $('shares-per-day').value = size;
    render();
  });
  click('restore-example', () => {
    $('spot').value = 100;
    $('holdings').value = 1000;
    $('shares-per-day').value = 5;
    $('ko-test').value = 'inclusive';
    spotLabel = 'Illustrative starting price';
    selected = start;
    setPreset('flat');
    select(start, 'Illustrative terms');
  });
  $('month-prices').addEventListener('change', event => {
    const input = event.target.closest('[data-month]');
    const spot = num('spot');
    if (!input || !input.validity.valid || !spot) return;
    ratios[+input.dataset.month] = input.valueAsNumber / spot;
    path = 'custom';
    document.querySelectorAll('[data-path]').forEach(button => button.setAttribute('aria-pressed', 'false'));
    render();
  });
  $('day-form').addEventListener('submit', event => {
    event.preventDefault();
    override = {day: num('override-day'), price: num('override-price')};
    render();
  });
  click('clear-override', () => { override = null; render(); });
  click('dated-close', () => {
    $('spot').value = fixed(close[1]);
    spotLabel = 'Hub close on ' + dateLabel(close[0]);
    updateMonthInputs();
    render();
  });
  click('decu-pdf', exportPDF);

  document.querySelectorAll('[data-path]').forEach(button => button.addEventListener('click', () => {
    setPreset(button.dataset.path);
    updateMonthInputs();
    render();
  }));
  document.querySelectorAll('button[data-beta-style]').forEach(button => button.addEventListener('click', () => {
    document.body.dataset.betaStyle = button.dataset.betaStyle;
    document.querySelectorAll('button[data-beta-style]').forEach(style => style.setAttribute('aria-pressed', String(style === button)));
    drawChart();
  }));
  new ResizeObserver(drawChart).observe(canvas);
  setPreset('flat');
  select(start, source);
  try {
    const saved = sessionStorage.getItem(pricingStorageKey);
    if (saved) loadPricing(JSON.parse(saved));
  } catch {
    // Leave the default scenario available if stored pricing cannot be restored.
  }
  loadPricingLink();
  window.addEventListener('hashchange', loadPricingLink);

  (async () => {
    try {
      await MarketPrices.refresh();
      const item = MarketPrices.resolve('NVDA');
      const quote = MarketPrices.rawQuote(item);
      if (item?.ticker !== 'NVDA' || item.currency !== 'USD' || !quote?.date || !(quote.close > 0)) {
        throw Error('NVDA close unavailable');
      }
      close = [quote.date, quote.close];
      $('market-status').textContent = 'Hub close · ' + dateLabel(close[0]) + ' · ' + price(close[1]);
      closeButton.disabled = false;
    } catch {
      $('market-status').textContent = 'Hub price feed unavailable. Enter a starting price manually.';
    }
  })();
})();
