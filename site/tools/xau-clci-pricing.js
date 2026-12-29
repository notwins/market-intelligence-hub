(() => {
  'use strict';

  const element = id => document.getElementById(id);
  const controls = Object.fromEntries(
    ['pair', 'spot', 'mode', 'strike', 'tenor', 'fx', 'vol', 'level'].map(id => [id, element(id)])
  );
  const sourceRoot = new URL('https://notwins.github.io/market-intelligence-content/');
  const spotUrl = 'https://api.gold-api.com/price/XAU';
  const quotedTenors = [1, 2, 3, 6];
  const pairNames = {
    'xau-usd': 'XAU → USD', 'xau-sgd': 'XAU → SGD',
    'usd-xau': 'USD → XAU', 'sgd-xau': 'SGD → XAU'
  };
  const number = (value, places = 2) => Number.isFinite(value)
    ? value.toLocaleString('en-SG', { maximumFractionDigits: places }) : '—';
  const percent = value => Number.isFinite(value) ? number(value) + '%' : '—';
  const dateLabel = date => new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric'
  }).format(date);
  const timeLabel = date => new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).format(date);
  const isRate = value => typeof value === 'number' && Number.isFinite(value);
  const close = (a, b) => Math.abs(a - b) < 1e-8;
  const market = { sheet: JSON.parse(element('embedded-sheet').textContent), fetchedSpot: null, fxEdited: false };
  let renderedPair = '';
  let priorMode = controls.mode.value;

  function readNumber(input, maximum = Infinity) {
    const value = input.valueAsNumber;
    return input.validity.valid && value > 0 && value <= maximum ? value : NaN;
  }

  function parseCustom(text) {
    const cleaned = text.trim().replace(/%$/, '').trim();
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$|^\.\d+$/.test(cleaned)) return NaN;
    const value = Number(cleaned.replaceAll(',', ''));
    return value > 0 && value <= 1e9 ? value : NaN;
  }

  function scenario() {
    const pair = controls.pair.value;
    const currency = pair.includes('sgd') ? 'SGD' : 'USD';
    const usdSpot = readNumber(controls.spot);
    const fx = market.fxEdited ? readNumber(controls.fx) : market.sheet.refs.SGD / market.sheet.refs.USD;
    const spot = currency === 'USD' ? usdSpot : usdSpot * fx;
    const strikeInput = parseCustom(controls.strike.value);
    const fixed = controls.mode.value === 'price';
    return {
      pair, currency, usdSpot, spot, tenor: Number(controls.tenor.value),
      rows: market.sheet.quotes[pair],
      strike: fixed ? strikeInput : spot * strikeInput / 100,
      ratio: fixed ? strikeInput / spot * 100 : strikeInput,
      vol: controls.vol.validity.valid ? controls.vol.valueAsNumber / 100 : NaN,
      level: readNumber(controls.level)
    };
  }

  function strikeYield(rows, tenor, ratio) {
    const column = quotedTenors.indexOf(tenor) + 2;
    const exact = rows.find(row => close(row[0], ratio));
    if (exact) {
      const value = exact[column];
      const basis = isRate(value) ? 'Published strike ratio' :
        value === 'Pass' ? 'Pass on sheet' : value ? 'Flagged on sheet' : 'Missing on sheet';
      return { value: isRate(value) ? value : null, basis };
    }

    const bracket = [];
    for (const row of rows) {
      const entry = row[column];
      if (entry === null) continue;
      if (row[0] < ratio) bracket[0] = row;
      else {
        bracket[1] = row;
        break;
      }
    }
    const [low, high] = bracket;
    if (!low || !high) return { value: null, basis: 'Outside quoted range' };
    if (!isRate(low[column]) || !isRate(high[column])) {
      return { value: null, basis: 'Pass or flagged quote in bracket' };
    }
    const weight = (ratio - low[0]) / (high[0] - low[0]);
    return {
      value: low[column] + weight * (high[column] - low[column]),
      basis: 'Between ' + percent(low[0]) + ' and ' + percent(high[0])
    };
  }

  function estimate(rows, tenor, ratio) {
    if (!Number.isFinite(ratio)) return { value: null, basis: 'Enter a valid spot and strike' };
    if (quotedTenors.includes(tenor)) return strikeYield(rows, tenor, ratio);
    const start = strikeYield(rows, 3, ratio);
    const end = strikeYield(rows, 6, ratio);
    return isRate(start.value) && isRate(end.value)
      ? { value: start.value + (end.value - start.value) * (tenor - 3) / 3, basis: 'Between 3M and 6M' }
      : { value: null, basis: '3M and 6M required' };
  }

  function band(spot, vol, month, sigma) {
    return spot * Math.exp(sigma * vol * Math.sqrt(month / 12));
  }

  function updateFx() {
    if (!market.fxEdited) {
      controls.fx.value = (market.sheet.refs.SGD / market.sheet.refs.USD).toFixed(4);
    }
    element('fx-note').textContent = market.fxEdited
      ? 'XAU/SGD = scenario XAU/USD × your USD/SGD input.'
      : 'XAU/SGD = scenario XAU/USD × ' + number(Number(controls.fx.value), 4) + ', the FX rate implied by the dated sheet.';
  }

  function useStrike(ratio, setLevel = false) {
    if (setLevel) {
      controls.pair.value = 'xau-usd';
      controls.level.value = ratio;
    }
    controls.mode.value = 'percent';
    priorMode = 'percent';
    controls.strike.value = ratio;
    render();
  }

  function renderPresets(state) {
    if (renderedPair === state.pair) return;
    renderedPair = state.pair;
    const parent = element('presets');
    const ratios = state.pair.startsWith('xau') ? [103, 105, 107] : [90, 93, 95, 97];
    const buttons = ratios.map(ratio => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.textContent = percent(ratio);
      button.addEventListener('click', () => useStrike(ratio));
      return button;
    });
    const levelButton = document.createElement('button');
    levelButton.type = 'button';
    levelButton.className = 'chip';
    levelButton.textContent = 'Plot 110% scenario';
    levelButton.addEventListener('click', () => useStrike(110, true));
    parent.replaceChildren(...buttons, levelButton);
  }

  function render() {
    const state = scenario();
    const closeToQuote = state.rows.find(row => close(row[0], state.ratio));
    const rate = estimate(state.rows, state.tenor, state.ratio);
    const ready = Number.isFinite(state.strike) && Number.isFinite(state.spot);
    const fx = state.currency === 'SGD';
    const quote = market.fetchedSpot;
    const status = element('spot-status');
    const reportedSpot = quote?.price ?? state.usdSpot;
    element('spot-display').textContent = number(reportedSpot);
    if (quote) {
      const age = Date.now() - quote.time;
      const usingQuote = close(state.usdSpot, quote.price);
      status.textContent = 'Gold API · ' + timeLabel(quote.time) + ' SGT' +
        (age > 15 * 60000 ? ' · older provider quote' : ' · indicative spot') +
        (usingQuote ? ' · applied to scenario' : ' · scenario spot entered separately');
    } else {
      status.textContent = Number.isFinite(state.usdSpot)
        ? 'Manual scenario spot · USD ' + number(state.usdSpot) + '/oz' : 'Enter a valid scenario spot.';
    }
    element('fx-field').hidden = !fx;
    element('fx-note').hidden = !fx;
    element('strike-label').textContent = controls.mode.value === 'price'
      ? 'Strike (' + state.currency + '/oz)' : 'Strike (% of spot)';
    renderPresets(state);
    element('strike-value').textContent = ready ? state.currency + ' ' + number(state.strike) : '—';
    element('strike-distance').textContent = ready ? (state.ratio >= 100 ? '+' : '−') + percent(Math.abs(state.ratio - 100)) : '—';
    element('rate-label').textContent = 'All-in yield · ' + state.tenor + 'M';
    element('rate-value').textContent = percent(ready ? rate.value : null);
    element('range-value').textContent = Number.isFinite(state.spot * state.vol)
      ? number(band(state.spot, state.vol, state.tenor, -1), 1) + '–' +
        number(band(state.spot, state.vol, state.tenor, 1), 1) + ' ' + state.currency
      : '—';
    const result = element('scenario-status');
    result.classList.toggle('warn', !ready || !isRate(rate.value));
    result.textContent = !ready ? 'Enter a positive scenario spot, FX conversion if applicable, and a valid strike.'
      : isRate(rate.value) ? rate.basis + ' · indicative from ' + dateLabel(new Date(market.sheet.date)) + ' pricing.'
        : rate.basis + ' · yield unavailable for this selection.';
    renderTables(state, closeToQuote, ready);
    drawCharts(state);
  }

  function cell(tag, text, className = '') {
    const node = document.createElement(tag);
    if (tag === 'th') node.scope = 'row';
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function renderTables(state, closeToQuote, ready) {
    const yieldRows = [];
    for (let month = 1; month <= 6; month++) {
      const row = document.createElement('tr');
      const result = estimate(state.rows, month, ready ? state.ratio : NaN);
      if (month === state.tenor) row.className = 'active';
      const format = month === 4 || month === 5 ? 'estimate' : '';
      row.append(cell('th', month + 'M'), cell('td', percent(result.value), format),
        cell('td', percent(isRate(result.value) ? result.value * month / 12 : null), format), cell('td', result.basis));
      yieldRows.push(row);
    }
    element('tenor-rows').replaceChildren(...yieldRows);
    const quotes = state.rows.slice().reverse().map(datum => {
      const row = document.createElement('tr');
      if (datum === closeToQuote) row.className = 'active';
      const first = cell('th', '');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pick';
      button.textContent = percent(datum[0]);
      button.title = 'Use ' + percent(datum[0]) + ' as the scenario strike';
      button.addEventListener('click', () => {
        useStrike(datum[0]);
        controls.strike.focus();
      });
      first.append(button);
      row.append(first, cell('td', number(datum[1])));
      for (const value of datum.slice(2)) {
        row.append(cell('td', isRate(value) ? percent(value) : value ?? '—',
          value === null ? 'subdued' : isRate(value) ? '' : 'flagged'));
      }
      return row;
    });
    element('quote-strike-head').textContent = 'Sheet strike · ' + state.currency + '/oz';
    element('quote-rows').replaceChildren(...quotes);
    element('quote-note').textContent = 'Sheet XAU reference ' + state.currency + ' ' +
      number(market.sheet.refs[state.currency]) + '/oz. Select a strike ratio to use it in the scenario.' +
      (state.rows.some(row => row.slice(2).some(value => typeof value === 'string' && value.endsWith('*')))
        ? ' * Unconfirmed source entry. Excluded from estimates.' : '');
  }

  function svg(tag, attributes, text) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function sequence(count, map) {
    return Array.from({ length: count }, (_, i) => map(i / (count - 1)));
  }

  function chartFrame(node, xDomain, yDomain, options) {
    const width = Math.max(270, node.clientWidth || 500);
    const height = 270;
    const left = options.left;
    const right = width - 15;
    const top = 31;
    const bottom = height - 45;
    const x = n => left + (n - xDomain[0]) / (xDomain[1] - xDomain[0]) * (right - left);
    const y = n => bottom - (n - yDomain[0]) / (yDomain[1] - yDomain[0]) * (bottom - top);
    node.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    node.replaceChildren();
    const line = (x1, y1, x2, y2, cls) => svg('line', { x1, y1, x2, y2, class: cls });
    const label = (x, y, content, anchor = 'start', cls = '') =>
      svg('text', { x, y, 'text-anchor': anchor, class: cls }, content);
    node.append(label(left, 17, options.yTitle, 'start', 'axis-label'));
    const yTicks = options.yTicks ?? sequence(5, t => yDomain[0] + t * (yDomain[1] - yDomain[0]));
    for (const tick of yTicks) {
      node.append(line(left, y(tick), right, y(tick), 'gridline'),
        label(left - 7, y(tick) + 4, options.yLabel(tick), 'end'));
    }
    for (const tick of options.xTicks) {
      node.append(line(x(tick), top, x(tick), bottom, 'gridline'),
        label(x(tick), bottom + 17, options.xLabel(tick), 'middle'));
    }
    node.append(line(left, bottom, right, bottom, 'axis'),
      label((left + right) / 2, height - 4, options.xTitle, 'middle', 'axis-label'));
    return { x, y, left, right, top, bottom, line };
  }

  function drawCurve(state) {
    const node = element('curve');
    const ratios = state.rows.map(row => row[0]);
    const samples = new Set(ratios);
    for (const ratio of sequence(123, t => ratios[0] + t * (ratios.at(-1) - ratios[0]))) samples.add(ratio);
    const points = [...samples].sort((a, b) => a - b).map(ratio =>
      [ratio, estimate(state.rows, state.tenor, ratio).value]);
    const values = points.map(point => point[1]).filter(isRate);
    const minRate = Math.min(0, ...values);
    const maxRate = Math.max(1, ...values);
    const step = maxRate - minRate > 12 ? 5 : maxRate - minRate > 5 ? 2 : 1;
    const low = Math.floor(minRate / step) * step;
    const high = Math.ceil(maxRate / step) * step;
    const short = (node.clientWidth || 450) < 410;
    const xTicks = short && ratios.length > 4 ? ratios.filter((_, index) => index % 2 === 0) : ratios;
    const pad = 0.75;
    const minX = ratios[0] - pad;
    const maxX = ratios.at(-1) + pad;
    const frame = chartFrame(node, [minX, maxX], [low, high], {
      left: 45, xTicks, yTicks: sequence((high - low) / step + 1, t => low + t * (high - low)),
      yTitle: 'All-in yield (% p.a.)', xTitle: 'Strike as % of XAU spot',
      xLabel: percent, yLabel: value => number(value)
    });
    const { x, y, top, bottom, line } = frame;
    let trace = '';
    let drawing = false;
    for (const [ratio, value] of points) {
      if (!isRate(value)) {
        // Missing cells at an exact source row break the display at that row.
        drawing = false;
        continue;
      }
      trace += (drawing ? 'L' : 'M') + x(ratio) + ' ' + y(value);
      drawing = true;
    }
    node.append(svg('path', { d: trace, class: 'curve' + (quotedTenors.includes(state.tenor) ? '' : ' curve-dashed') }));
    if (quotedTenors.includes(state.tenor)) {
      for (const row of state.rows) {
        const value = row[quotedTenors.indexOf(state.tenor) + 2];
        if (!isRate(value)) continue;
        const dot = svg('circle', { cx: x(row[0]), cy: y(value), r: 4, class: 'base-dot' });
        dot.append(svg('title', {}, percent(row[0]) + ' strike · ' + percent(value) + ' p.a.'));
        node.append(dot);
      }
    }
    const selected = estimate(state.rows, state.tenor, state.ratio).value;
    if (Number.isFinite(state.spot) && state.ratio >= minX && state.ratio <= maxX) {
      node.append(line(x(state.ratio), top, x(state.ratio), bottom, 'target'));
      if (isRate(selected)) {
        const dot = svg('circle', { cx: x(state.ratio), cy: y(selected), r: 5.5, class: 'selected-dot' });
        dot.append(svg('title', {}, percent(selected) + ' p.a. at ' + percent(state.ratio)));
        node.append(dot);
      }
    }
    const bounds = values.length ? ' · ' + percent(Math.min(...values)) + '–' + percent(Math.max(...values)) + ' p.a.' : ' · no usable rates';
    const outside = Number.isFinite(state.ratio) && (state.ratio < minX || state.ratio > maxX)
      ? ' Selected ' + percent(state.ratio) + ' lies outside the chart.' : '';
    element('curve-caption').textContent = pairNames[state.pair] + ' · ' + state.tenor + 'M · ' +
      dateLabel(new Date(market.sheet.date)) + bounds + outside;
  }

  function drawRange(state) {
    const node = element('range');
    const caption = element('range-caption');
    if (!Number.isFinite(state.spot * state.vol) || !Number.isFinite(state.level)) {
      node.replaceChildren();
      caption.textContent = 'Enter a valid spot, volatility of 0–150%, and chart level above 0% up to 300%.';
      return;
    }
    const horizon = state.tenor;
    const target = state.spot * state.level / 100;
    const min = Math.min(target, band(state.spot, state.vol, horizon, -2));
    const max = Math.max(target, band(state.spot, state.vol, horizon, 2));
    const padding = Math.max((max - min) * .08, state.spot * .025);
    const yMin = Math.max(0, min - padding);
    const yMax = max + padding;
    const frame = chartFrame(node, [0, horizon], [yMin, yMax], {
      left: 68, xTicks: Array.from({ length: horizon + 1 }, (_, i) => i),
      yTitle: 'XAU (' + state.currency + '/oz)', xTitle: 'Months from scenario spot',
      xLabel: month => month + 'M', yLabel: value => value >= 100000
        ? number(value / 1000, 1) + 'K' : number(value, yMax - yMin < 20 ? 2 : 0)
    });
    const { x, y, left, right, line } = frame;
    const months = sequence(50, t => t * horizon);
    for (const sigma of [2, 1]) {
      const upper = months.map(m => x(m) + ',' + y(band(state.spot, state.vol, m, sigma)));
      const lower = months.map(m => x(m) + ',' + y(band(state.spot, state.vol, m, -sigma))).reverse();
      node.append(svg('polygon', {
        points: [...upper, ...lower].join(' '), class: sigma === 2 ? 'wide-band' : 'inner-band'
      }));
    }
    node.append(line(left, y(state.spot), right, y(state.spot), 'median'),
      line(left, y(target), right, y(target), 'target'));
    caption.textContent = percent(state.level) + ' hypothetical KO level · ' + state.currency + ' ' +
      number(target) + '/oz. The shaded bands widen with time.';
  }

  function drawCharts(state) {
    drawCurve(state);
    drawRange(state);
  }

  function readPublishedSheet(documentText, date, url) {
    const template = document.createElement('template');
    template.innerHTML = documentText;
    const refs = {};
    const quotes = {};
    for (const pair of Object.keys(pairNames)) {
      const section = template.content.querySelector('#' + pair);
      const currency = pair.includes('sgd') ? 'SGD' : 'USD';
      const headers = [...(section?.querySelectorAll('thead th') ?? [])];
      const reference = section?.querySelector('[id$="-instrument"]')?.textContent;
      const match = reference?.match(new RegExp(currency + ' ([0-9,.]+)'));
      if (!match || headers.slice(2).map(th => th.textContent.trim().toLowerCase()).join(',') !== '1m,2m,3m,6m') {
        throw new Error('Incompatible quote table');
      }
      const ref = parseCustom(match[1]);
      const shownDate = section.querySelector('[id$="-date"]')?.textContent.trim();
      if (!Number.isFinite(ref) || (refs[currency] && !close(refs[currency], ref)) ||
          shownDate !== dateLabel(new Date(date))) throw new Error('Inconsistent sheet reference');
      refs[currency] = ref;
      quotes[pair] = [...section.querySelectorAll('tbody tr')].map(row => {
        const values = [...row.cells].map(node => node.textContent.trim());
        if (values.length !== 6) throw new Error('Invalid quote row');
        const ratio = parseCustom(values[0]);
        const strike = parseCustom(values[1]);
        if (!Number.isFinite(ratio * strike) || Math.abs(strike - ref * ratio / 100) > .025) {
          throw new Error('Invalid strike');
        }
        return [ratio, strike, ...values.slice(2).map(value => {
          if (value === '—') return null;
          if (value === 'Pass' || /^-?\d+(?:\.\d+)?%\*$/.test(value)) return value;
          if (/^-?\d+(?:\.\d+)?%$/.test(value)) {
            const rate = Number(value.slice(0, -1));
            return Math.abs(rate) >= 100 ? value + '*' : rate;
          }
          throw new Error('Invalid quote');
        })];
      }).sort((a, b) => a[0] - b[0]);
      if (quotes[pair].length < 2 || quotes[pair].some((row, i, rows) => i && close(row[0], rows[i - 1][0]))) {
        throw new Error('Incomplete quote grid');
      }
    }
    return { date, url, refs, quotes };
  }

  async function get(url) {
    const response = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response;
  }

  function showSheet(message = '') {
    element('sheet-status').textContent = dateLabel(new Date(market.sheet.date)) +
      ' · published all-in yield (% p.a.)' + (message ? ' · ' + message : '');
    element('source-link').href = market.sheet.url;
  }

  async function refreshSheet() {
    const button = element('refresh-sheet');
    const pattern = /^standalone-xau-clci-pricing-(\d{4}-\d{2}-\d{2})(?:-r(\d+))?$/;
    button.disabled = true;
    showSheet('checking public archive…');
    try {
      const response = await get(new URL('data/research-feed.json', sourceRoot));
      const feed = await response.json();
      if (feed.schema_version !== 1 || !Array.isArray(feed.records)) throw new Error('Invalid feed');
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date());
      const editions = [];
      for (const record of feed.records) {
        const id = pattern.exec(record.id);
        if (!id || id[1] > today || record.kind !== 'complete-report' ||
            record.full_report_url !== 'research/' + record.id + '/index.html') continue;
        editions.push({ date: id[1], revision: Number(id[2] ?? 0), path: record.full_report_url });
      }
      editions.sort((a, b) => b.date.localeCompare(a.date) || b.revision - a.revision);
      const latest = editions[0];
      if (!latest || latest.date < market.sheet.date) {
        showSheet('archive could not confirm the loaded edition');
        return;
      }
      const url = new URL(latest.path, sourceRoot).href;
      if (market.sheet.url !== url) {
        market.sheet = readPublishedSheet(await (await get(url)).text(), latest.date, url);
        updateFx();
        renderedPair = '';
        render();
      }
      showSheet('latest compatible edition in the public archive');
    } catch {
      showSheet('refresh unavailable or newer sheet could not be read. Showing the last loaded sheet.');
    } finally {
      button.disabled = false;
    }
  }

  async function refreshSpot() {
    const button = element('refresh-spot');
    const status = element('spot-status');
    button.disabled = true;
    status.textContent = 'Retrieving XAU/USD…';
    try {
      const payload = await (await get(spotUrl)).json();
      const time = Date.parse(payload.updatedAt);
      const price = payload.price;
      if (payload.symbol !== 'XAU' || (payload.currency && payload.currency !== 'USD') ||
          !Number.isFinite(time) || time > Date.now() + 60000 ||
          !Number.isFinite(price) || price < .01 || price > 10000000 ||
          (market.fetchedSpot && time < market.fetchedSpot.time)) throw new Error('Invalid spot quote');
      market.fetchedSpot = { price, time };
      controls.spot.value = price;
      render();
    } catch {
      render();
      status.textContent += ' · Refresh failed. Existing inputs retained.';
    } finally {
      button.disabled = false;
    }
  }

  controls.mode.addEventListener('change', () => {
    const state = scenario();
    const value = parseCustom(controls.strike.value);
    if (Number.isFinite(value * state.spot)) {
      const converted = priorMode === 'percent' ? value * state.spot / 100 : value / state.spot * 100;
      controls.strike.value = Number(converted.toFixed(8));
    }
    priorMode = controls.mode.value;
    render();
  });

  controls.pair.addEventListener('change', () => {
    const state = scenario();
    const wantsGold = state.pair.startsWith('xau');
    useStrike(wantsGold ? 110 : 95);
  });
  for (const key of ['spot', 'strike', 'tenor', 'vol', 'level', 'fx']) {
    controls[key].addEventListener('input', () => {
      if (key === 'fx') {
        market.fxEdited = true;
        updateFx();
      }
      render();
    });
  }

  element('refresh-spot').addEventListener('click', refreshSpot);
  element('refresh-sheet').addEventListener('click', refreshSheet);
  updateFx();
  showSheet();
  render();
  const observer = new ResizeObserver(() => drawCharts(scenario()));
  for (const node of document.querySelectorAll('.chart-grid .panel')) observer.observe(node);
  refreshSheet();
})();
