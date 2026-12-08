(() => {
  'use strict';

  const storageKey = 'market-intel.nvda-pricing.saved-options.v1';
  const dayMs = 86400000;
  const spotColumns = 11;
  const presetIVs = [30, 45, 60, 85, 100];
  const maxRecords = 500;
  const dateFormatter = new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const shortDate = new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const heatColors = ['#fcfaff', '#f4ecfe', '#e9d8ff', '#d9bdf9', '#c8a3f1'];

  let root;
  let api;
  let records = [];
  let loaded = null;
  let chosen = null;
  let selectedKey = '';
  let adjustableGroup;
  let presetGroup;
  let storageFailed = false;

  const get = id => root.querySelector('#' + id);
  const numberOrNull = value => Number.isFinite(value) ? value : null;
  const dayNumber = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? Date.parse(iso + 'T00:00:00Z') / dayMs : NaN;
  const isoDay = day => new Date(day * dayMs).toISOString().slice(0, 10);
  const dateText = (day, formatter = dateFormatter) => formatter.format(day * dayMs);
  const sideName = side => side === 'C' ? 'Call' : 'Put';
  const premiumOf = cell => cell.valueMode === 'quote' ? cell.market : cell.model;
  const cellDays = cell => dayNumber(cell.expiry) - dayNumber(cell.quoteDate) - cell.days;
  const formatPrice = value => value === null || value === undefined ? '—' : api.formatPrice(value);
  const formatStrike = value => api.formatStrike(value);
  const formatPercent = value => api.formatPercent(value);
  const signedPremium = value => value < 0 ? '−' + formatPrice(-value) : value > 0 ? '+' + formatPrice(value) : formatPrice(0);
  const normalizeText = (value, maxLength) => typeof value === 'string'
    ? value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLength) : '';

  function element(tag, text, attributes = {}) {
    const node = document.createElement(tag);
    if (text !== null && text !== undefined) node.textContent = text;
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    return node;
  }

  function normalizeCell(raw, forReplay = false) {
    if (!raw || typeof raw !== 'object') return null;
    const expiry = raw.expiry || raw.date;
    const quoteDate = raw.quoteDate;
    const expiryDay = dayNumber(expiry);
    const quoteDay = dayNumber(quoteDate);
    if (!['C', 'P'].includes(raw.side) || !Number.isFinite(expiryDay) || !Number.isFinite(quoteDay)
      || isoDay(expiryDay) !== expiry || isoDay(quoteDay) !== quoteDate
      || !(raw.strike > 0 && raw.strike <= 100000) || !Number.isFinite(raw.strike)
      || !(raw.spot > 0 && raw.spot <= 100000) || !Number.isFinite(raw.spot)) return null;

    const model = numberOrNull(raw.model);
    const market = numberOrNull(raw.market);
    const valueMode = raw.valueMode === 'quote' && market !== null ? 'quote' : 'model';
    const days = valueMode === 'quote' ? 0 : Number.isInteger(raw.days) && raw.days >= 0 ? raw.days : 0;
    const iv = numberOrNull(raw.effectiveIV);
    const rate = numberOrNull(raw.rate);
    const dividend = numberOrNull(raw.dividend);
    const entry = {
      uid: normalizeText(raw.uid, 100), side: raw.side, strike: raw.strike, expiry, quoteDate,
      spot: raw.spot, days, effectiveIV: iv, rate, dividend, valueMode,
      market, model, baseline: numberOrNull(raw.baseline), delta: numberOrNull(raw.delta),
      bid: numberOrNull(raw.bid), ask: numberOrNull(raw.ask),
      basis: normalizeText(raw.basis, 100), ivBasis: normalizeText(raw.ivBasis, 100),
      atFittedMidpoint: raw.atFittedMidpoint === true, month: Number.isInteger(raw.month) ? raw.month : null,
      remarks: normalizeText(raw.remarks, 120)
    };
    const dte = cellDays(entry);
    if (dte < 0 || dte > 4000 || (iv !== null && (iv < 0 || iv > 10))) return null;
    if (!forReplay && (premiumOf(entry) === null || premiumOf(entry) < 0)) return null;
    return entry;
  }

  function titleFor(entry) {
    const elapsedDays = cellDays(entry);
    const months = elapsedDays > 0 ? '~' + Number((elapsedDays / 30.4375).toFixed(1)) + 'M' : 'Expiry';
    const remarks = entry.remarks || (entry.valueMode === 'quote' ? 'Market midpoint' : 'Theoretical');
    return sideName(entry.side) + ' · Spot ' + formatStrike(entry.spot) + ' · Strike ' + formatStrike(entry.strike)
      + ' (' + formatPercent(100 * entry.strike / entry.spot) + ') · ' + months + ' · ' + remarks;
  }

  function storedRecord(raw) {
    const entry = normalizeCell(raw);
    if (!entry) return null;
    return {
      ...entry,
      id: normalizeText(raw.id, 100) || identifier(),
      savedAt: normalizeText(raw.savedAt, 35) || new Date().toISOString()
    };
  }

  function identifier() {
    return globalThis.crypto?.randomUUID?.() || String(Date.now()) + '-' + Math.random().toString(36).slice(2);
  }

  function readRecords() {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(data) ? data.slice(0, maxRecords).map(storedRecord).filter(Boolean) : [];
    } catch {
      return null;
    }
  }

  function syncRecords() {
    if (!storageFailed) records = readRecords() ?? records;
  }

  function writeRecords(message) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(records));
      get('nvda-saved-status').textContent = message;
    } catch {
      storageFailed = true;
      get('nvda-saved-status').textContent = message + ' Browser storage is unavailable. Download a backup before closing this tab.';
    }
  }

  function save(raw) {
    if (!root) return null;
    const record = storedRecord(raw);
    if (!record) {
      get('nvda-saved-status').textContent = 'Choose an option with a quoted or model premium.';
      return null;
    }
    syncRecords();
    if (records.length >= maxRecords) {
      get('nvda-saved-status').textContent = 'Saved options are full. Export a backup and remove an entry to save another.';
      return null;
    }
    record.id = identifier();
    record.savedAt = new Date().toISOString();
    records.unshift(record);
    writeRecords('Saved ' + titleFor(record) + '.');
    renderReport();
    return record;
  }

  function tableCell(tr, label, attrs) {
    const cell = element('td', label, attrs);
    tr.append(cell);
    return cell;
  }

  function renderReport() {
    const tbody = get('nvda-saved-rows');
    const rows = document.createDocumentFragment();
    get('nvda-saved-count').innerHTML = mathButton(records.length + (records.length === 1 ? ' saved option' : ' saved options'),
      'Saved options', 'Count the saved entries', ['Entries = ' + records.length]);
    get('nvda-saved-empty').hidden = records.length > 0;
    get('nvda-saved-table-wrap').hidden = records.length === 0;
    get('nvda-saved-export').disabled = records.length === 0;
    for (const entry of records) {
      const tr = element('tr');
      const label = tableCell(tr, titleFor(entry), { class: 'nvda-saved-name' });
      const days = cellDays(entry);
      const scenarioDate = isoDay(dayNumber(entry.quoteDate) + entry.days);
      tableCell(tr, dateText(dayNumber(entry.expiry)));
      tableCell(tr, dateText(dayNumber(entry.quoteDate) + entry.days));
      tableCell(tr).innerHTML = mathButton(days + 'd', 'Calendar days to expiry', 'Days = US expiry date − scenario date',
        [entry.expiry + ' − ' + scenarioDate + ' = ' + days + ' days']);
      tableCell(tr).innerHTML = entry.effectiveIV === null ? '—' :
        mathButton(formatPercent(entry.effectiveIV * 100), 'Recorded IV', 'Use the effective IV from the saved option',
          ['IV = ' + api.mathNumber(entry.effectiveIV * 100) + '%'], entry.ivBasis);
      tableCell(tr).innerHTML = mathButton(formatPrice(premiumOf(entry)),
        ...api.priceDetails({ ...entry, daysToExpiry:days },entry.valueMode === 'quote'));
      tableCell(tr).innerHTML = entry.delta === null ? '—' :
        mathButton(signedPremium(entry.delta), 'Saved premium change', 'Change = recorded model premium − baseline model premium',
          [api.mathUSD(entry.model) + ' − ' + api.mathUSD(entry.baseline) + ' = ' + api.mathUSD(entry.delta) + ' per share']);
      tableCell(tr, entry.valueMode === 'quote' ? 'Market mid' : 'Model', {title: entry.basis});
      const remarks = element('input', null, {
        type: 'text', maxlength: '120', value: entry.remarks, placeholder: 'Add remarks',
        'aria-label': 'Remarks for ' + sideName(entry.side) + ' ' + formatStrike(entry.strike) + ', ' + dateText(dayNumber(entry.expiry))
      });
      remarks.addEventListener('change', () => {
        syncRecords();
        const latest = records.find(option => option.id === entry.id);
        if (!latest) {
          renderReport();
          return;
        }
        latest.remarks = normalizeText(remarks.value, 120);
        remarks.value = latest.remarks;
        label.textContent = titleFor(latest);
        writeRecords('Remarks updated.');
        if (loaded?.id === latest.id) {
          loaded = latest;
          get('nvda-heatmap-contract').textContent = titleFor(latest);
        }
      });
      tableCell(tr).append(remarks);
      const actions = tableCell(tr, null, { class: 'nvda-saved-actions' });
      const load = element('button', 'Load heatmap', { type: 'button' });
      load.addEventListener('click', () => {
        loaded = entry;
        resetSelection(entry);
        render();
        get('nvda-heatmap-title').scrollIntoView({ block: 'start' });
      });
      const remove = element('button', 'Remove', { type: 'button', 'aria-label': 'Remove ' + titleFor(entry) });
      remove.addEventListener('click', () => {
        syncRecords();
        records = records.filter(option => option.id !== entry.id);
        if (loaded?.id === entry.id) {
          loaded = null;
          selectedKey = '';
          render();
        }
        writeRecords('Removed saved option.');
        renderReport();
      });
      actions.append(load, remove);
      rows.append(tr);
    }
    tbody.replaceChildren(rows);
  }

  function resetSelection(entry) {
    chosen = null;
    const center = Math.round(entry.spot);
    const span = Math.max(5, Math.round(entry.spot * .25));
    get('nvda-heatmap-min').value = Math.max(1, center - span);
    get('nvda-heatmap-max').value = Math.max(2, center + span);
    const iv = entry.effectiveIV === null ? .5 : entry.effectiveIV;
    const slider = get('nvda-heatmap-iv');
    slider.max = Math.max(200, Math.ceil(iv * 10) * 10);
    slider.value = Math.max(.1, iv * 100);
    get('nvda-heatmap-remarks').value = '';
  }

  function monthDate(start, months) {
    const date = new Date(start * dayMs);
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + months);
    const next = new Date(date.getTime());
    next.setUTCMonth(next.getUTCMonth() + 1);
    next.setUTCDate(0);
    date.setUTCDate(Math.min(day, next.getUTCDate()));
    return date.getTime() / dayMs;
  }

  function scenarioTimes(entry, units) {
    const start = dayNumber(entry.quoteDate) + entry.days;
    const expiry = dayNumber(entry.expiry);
    const times = [start];
    for (let step = 1; times.at(-1) < expiry; step += 1) {
      const next = units === 'month' ? monthDate(start, step) : start + step * (units === 'week' ? 7 : 1);
      times.push(Math.min(next, expiry));
    }
    return times;
  }

  function spotRange(min, max, center) {
    const low = Math.round(min);
    const high = Math.round(max);
    const spots = Array.from({ length: spotColumns }, (_, i) =>
      Math.round(low + (high - low) * i / (spotColumns - 1)));
    if (center > low && center < high) spots.push(center);
    return Array.from(new Set(spots)).sort((a, b) => a - b);
  }

  function optionPrice(entry, spot, date, iv) {
    return api.price({
      spot, strike: entry.strike, days: Math.max(0, dayNumber(entry.expiry) - date),
      iv, rate: entry.rate ?? .04, dividend: entry.dividend ?? .0072, side: entry.side
    });
  }

  function renderSelected() {
    const panel = get('nvda-heatmap-selected');
    if (!chosen) {
      panel.hidden = true;
      return;
    }
    const { entry, spot, date, value, iv } = chosen;
    const savedReference = premiumOf(entry);
    const delta = savedReference === null ? null : value - savedReference;
    const move = delta === null ? '' : ' · Change ' + mathButton(signedPremium(delta), 'Change vs saved premium',
      'Change per share = model premium − saved premium',
      [api.mathUSD(value) + ' − ' + api.mathUSD(savedReference) + ' = ' + api.mathUSD(delta)]) + ' vs recorded premium';
    panel.hidden = false;
    get('nvda-heatmap-move').innerHTML = dateText(date) + ' · Spot ' + formatStrike(spot) + ' · IV ' +
      formatPercent(iv * 100) + ' · Premium ' + mathButton(formatPrice(value), ...heatmapPriceDetails(chosen)) + move;
  }

  function heatmapPriceDetails({ entry, spot, date, value, iv }) {
    return api.priceDetails({
      ...entry, spot, model:value, effectiveIV:iv, atFittedMidpoint:false, ivBasis:'Selected heatmap IV',
      rate:entry.rate ?? .04, dividend:entry.dividend ?? .0072, daysToExpiry:dayNumber(entry.expiry) - date
    });
  }

  function chooseHeatCell(button, cell) {
    root.querySelector('.nvda-heatmap-cell[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    chosen = cell;
    get('nvda-heatmap-save-status').textContent = '';
    renderSelected();
    showFigureMath(...heatmapPriceDetails(cell), { label:'Save calculation', run:saveChosen }, button);
  }

  function heatmapGroup(prefix, tablePrefixes) {
    return {
      status: get(prefix + '-grid-status'), low: get(prefix + '-low'), high: get(prefix + '-high'),
      tables: tablePrefixes.map(id => ({ head: get(id + '-head'), body: get(id + '-body') })),
      drawing: null
    };
  }

  function renderGrids(group, key, entry, ivs, low, high, units) {
    if (group.drawing?.key === key) return;
    const drawing = { key };
    group.drawing = drawing;
    const start = dayNumber(entry.quoteDate) + entry.days;
    const expiry = dayNumber(entry.expiry);
    const center = Math.round(entry.spot);
    const times = scenarioTimes(entry, units);
    const positions = spotRange(low, high, center);
    const header = document.createDocumentFragment();
    header.append(element('th', 'Elapsed time ↓ / NVDA spot →', { scope: 'col' }));
    for (const spot of positions) {
      const th = element('th', formatStrike(spot), { scope: 'col' });
      if (spot === center) th.classList.add('nvda-heatmap-reference');
      header.append(th);
    }
    for (const table of group.tables) {
      table.head.replaceChildren(header.cloneNode(true));
      table.body.replaceChildren();
    }

    // Vanilla calls increase with spot, puts decrease with spot, and both increase with IV.
    const strongestSpot = entry.side === 'C' ? positions.at(-1) : positions[0];
    const highestIV = Math.max(...ivs);
    const max = times.reduce((peak, date) => Math.max(peak, optionPrice(entry, strongestSpot, date, highestIV)), 0);
    group.low.textContent = 'Lower premium ' + formatPrice(0);
    group.high.textContent = 'Higher premium ' + formatPrice(max);
    group.status.textContent = 'Pricing ' + times.length + ' date' + (times.length === 1 ? '' : 's') + '…';

    let row = 0;
    function batch() {
      if (group.drawing !== drawing) return;
      const fragments = group.tables.map(() => document.createDocumentFragment());
      const deadline = performance.now() + 12;
      do {
        const date = times[row++];
        const rowLabel = '+' + (date - start) + 'd · ' + dateText(date, shortDate) + (date === expiry ? ' · Expiry' : '');
        const dateLabel = dateText(date);
        group.tables.forEach((table, index) => {
          const iv = ivs[index];
          const tr = element('tr');
          tr.append(element('th', rowLabel, { scope: 'row' }));
          for (const spot of positions) {
            const value = optionPrice(entry, spot, date, iv);
            const price = formatPrice(numberOrNull(value));
            const td = tableCell(tr);
            const button = element('button', price, {
              type: 'button', class: 'nvda-heatmap-cell', 'aria-pressed': 'false',
              'aria-label': dateLabel + ', spot ' + formatStrike(spot) + ', IV ' + formatPercent(iv * 100) + ', premium ' + price
            });
            const band = max > 0 ? Math.min(heatColors.length - 1, Math.floor(value / max * heatColors.length)) : 0;
            button.style.backgroundColor = heatColors[band] || heatColors[0];
            if (spot === center) td.classList.add('nvda-heatmap-reference');
            button.addEventListener('click', () => chooseHeatCell(button, { entry, spot, date, value, iv }));
            td.append(button);
          }
          fragments[index].append(tr);
        });
      } while (row < times.length && performance.now() < deadline);
      group.tables.forEach((table, index) => table.body.append(fragments[index]));
      if (row < times.length) setTimeout(batch, 0);
      else group.status.textContent = times.length + ' dates · ' + positions.length + ' spot prices · US dollars per share.';
    }
    batch();
  }

  function render() {
    if (!root) return;
    const current = api.initialSelection();
    const live = normalizeCell(current);
    const liveMarket = current && normalizeCell({ ...(current.quoteCell || current), valueMode: 'quote' });
    get('nvda-save-current-model').disabled = !live || live.model === null;
    get('nvda-save-current-market').disabled = !liveMarket || liveMarket.market === null;
    const entry = loaded || normalizeCell(current, true);
    if (!entry) {
      get('nvda-heatmap-contract').textContent = 'Pick a contract with an expiry in the current scenario, or load one from your saved report.';
      get('nvda-heatmap-controls').hidden = true;
      get('nvda-heatmap-table-wrap').hidden = true;
      get('nvda-heatmap-legend').hidden = true;
      get('nvda-heatmap-selected').hidden = true;
      get('nvda-iv-presets').hidden = true;
      get('nvda-heatmap-grid-status').textContent = '';
      get('nvda-heatmap-reference-caption').textContent = '';
      adjustableGroup.drawing = presetGroup.drawing = null;
      chosen = null;
      selectedKey = '';
      return;
    }
    const key = JSON.stringify([entry.id, entry.expiry, entry.quoteDate, entry.side, entry.strike, entry.spot,
      entry.days, entry.effectiveIV, entry.rate, entry.dividend, entry.market, entry.model]);
    if (selectedKey !== key) {
      selectedKey = key;
      resetSelection(entry);
    }

    const ivValue = Number(get('nvda-heatmap-iv').value);
    const iv = ivValue / 100;
    const low = get('nvda-heatmap-min').valueAsNumber;
    const high = get('nvda-heatmap-max').valueAsNumber;
    const units = get('nvda-heatmap-frequency').value;
    get('nvda-heatmap-contract').textContent = titleFor(entry);
    const inputBasis = entry.effectiveIV === null ? '50% assumed starting IV.' : 'Starting IV ' + formatPercent(entry.effectiveIV * 100) + '.';
    get('nvda-heatmap-reference-caption').textContent = 'Valuation starts ' + dateText(dayNumber(entry.quoteDate) + entry.days)
      + ' · Expiry ' + dateText(dayNumber(entry.expiry)) + ' · ' + inputBasis;
    get('nvda-heatmap-iv-label').textContent = formatPercent(ivValue);
    get('nvda-heatmap-controls').hidden = false;
    get('nvda-heatmap-current').hidden = !loaded;
    const validRange = Number.isInteger(low) && Number.isInteger(high) && low >= 1 && high > low && high <= 100000;
    get('nvda-heatmap-legend').hidden = !validRange;
    get('nvda-heatmap-table-wrap').hidden = !validRange;
    get('nvda-iv-presets').hidden = !validRange;
    if (!validRange) {
      adjustableGroup.drawing = presetGroup.drawing = null;
      chosen = null;
      renderSelected();
      adjustableGroup.status.textContent = 'Enter whole-dollar prices with a higher maximum up to $100,000.';
      return;
    }

    const axesKey = JSON.stringify([key, low, high, units]);
    const sliderKey = JSON.stringify([axesKey, iv]);
    if (presetGroup.drawing?.key !== axesKey || (adjustableGroup.drawing?.key !== sliderKey &&
        adjustableGroup.tables[0].body.querySelector('[aria-pressed="true"]'))) {
      chosen = null;
      renderSelected();
    }
    renderGrids(adjustableGroup, sliderKey, entry, [iv], low, high, units);
    renderGrids(presetGroup, axesKey, entry, presetIVs.map(percent => percent / 100), low, high, units);
  }

  function saveCurrent(mode) {
    const current = api.initialSelection();
    if (!current) return;
    if (mode === 'quote') {
      const market = current.quoteCell || {
        ...current, spot: current.baselineSpot ?? current.quoteSpot ?? current.spot,
        days: 0, model: current.baseline, effectiveIV: current.baselineIV ?? current.effectiveIV
      };
      save({ ...market, valueMode: 'quote', remarks: 'Current market midpoint' });
    } else {
      save({ ...current, valueMode: 'model', remarks: 'Current model scenario' });
    }
  }

  function saveChosen() {
    if (!chosen) return;
    const { entry, value, spot, date, iv } = chosen;
    const reference = premiumOf(entry);
    const remarks = normalizeText(get('nvda-heatmap-remarks').value, 120) || 'Heatmap scenario';
    const saved = save({
      ...entry, model: value, market: null, baseline: reference, delta: reference === null ? null : value - reference,
      spot, days: date - dayNumber(entry.quoteDate), effectiveIV: iv,
      ivBasis: 'Selected heatmap IV', atFittedMidpoint: false,
      valueMode: 'model', remarks, basis: 'Theoretical heatmap scenario'
    });
    if (saved) {
      get('nvda-heatmap-remarks').value = '';
      get('nvda-heatmap-save-status').textContent = 'Saved to the report below.';
    }
  }

  function exportRecords() {
    const blob = new Blob([JSON.stringify({ schema: 1, entries: records }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = element('a', null, { href: url, download: 'nvda-saved-option-views.json' });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importRecords(input) {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    try {
      if (file.size > 2000000) throw Error('too large');
      const json = JSON.parse(await file.text());
      if (json.schema !== 1 || !Array.isArray(json.entries)) throw Error('invalid schema');
      syncRecords();
      const known = new Set(records.map(entry => entry.id));
      let count = 0;
      for (const raw of json.entries.slice(0, maxRecords)) {
        const entry = storedRecord(raw);
        if (!entry || known.has(entry.id) || records.length >= maxRecords) continue;
        known.add(entry.id);
        records.push(entry);
        count++;
      }
      records.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
      writeRecords('Imported ' + count + ' saved ' + (count === 1 ? 'entry.' : 'entries.'));
      renderReport();
    } catch {
      get('nvda-saved-status').textContent = 'Select a valid NVDA saved-option JSON backup under 2 MB.';
    }
  }

  function mount(container, adapter) {
    root = container;
    root.classList.add('nvda-saved-heatmap');
    api = adapter;
    root.innerHTML = `
      <style>
        .nvda-saved-heatmap { min-width: 0; }
        .nvda-saved-heatmap [hidden] { display: none !important; }
        .nvda-saved-heatmap .nvda-sh-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .nvda-saved-heatmap .nvda-sh-note { color: var(--muted, #514960); font-size: .84rem; margin: 4px 0 8px; }
        .nvda-saved-heatmap h2 { scroll-margin-top: 12px; }
        .nvda-saved-heatmap .nvda-heatmap-controls { display: grid; grid-template-columns: minmax(190px, 1.7fr) repeat(3, minmax(100px, 1fr)); gap: 10px; margin: 12px 0 8px; align-items: end; }
        .nvda-saved-heatmap label { display: grid; gap: 4px; font-weight: 650; font-size: .82rem; min-width: 0; }
        .nvda-saved-heatmap input, .nvda-saved-heatmap select { min-width: 0; max-width: 100%; }
        .nvda-saved-heatmap .nvda-heatmap-controls input, .nvda-saved-heatmap .nvda-heatmap-controls select { width: 100%; }
        .nvda-saved-heatmap input[type=text] { border: 1px solid var(--line, #ddd4e7); border-radius: 6px; min-height: 34px; padding: 4px 8px; }
        .nvda-saved-heatmap #nvda-heatmap-iv { accent-color: var(--violet, #6b3fa0); }
        .nvda-saved-heatmap .nvda-heatmap-scale { display: flex; gap: 8px; align-items: center; justify-content: flex-end; flex-wrap: wrap; font-size: .77rem; }
        .nvda-saved-heatmap .nvda-heatmap-colors { display: inline-flex; border: 1px solid #cab8e0; border-radius: 4px; overflow: hidden; }
        .nvda-saved-heatmap .nvda-heatmap-colors i { display: block; width: 17px; height: 13px; }
        .nvda-saved-heatmap .nvda-sh-scroll { overflow: auto; max-height: 440px; border: 1px solid var(--line, #ddd4e7); border-radius: 8px; }
        .nvda-saved-heatmap table { width: 100%; border-spacing: 0; font-size: .8rem; font-variant-numeric: tabular-nums; }
        .nvda-saved-heatmap th, .nvda-saved-heatmap td { white-space: nowrap; border-bottom: 1px solid var(--line, #ddd4e7); text-align: right; }
        .nvda-saved-heatmap th { padding: 7px; background: #f8f3fd; }
        .nvda-saved-heatmap thead th { position: sticky; top: 0; z-index: 2; }
        .nvda-saved-heatmap th:first-child { position: sticky; left: 0; text-align: left; z-index: 1; }
        .nvda-saved-heatmap thead th:first-child { z-index: 3; }
        .nvda-saved-heatmap .nvda-heatmap-reference { border-inline: 1px solid #9271c1; }
        .nvda-saved-heatmap .nvda-heatmap-cell { width: 100%; min-width: 56px; min-height: 33px; padding: 4px 7px; border: 1px solid transparent; border-radius: 0; font-size: inherit; }
        .nvda-saved-heatmap .nvda-heatmap-cell[aria-pressed=true], .nvda-saved-heatmap .nvda-heatmap-cell:hover, .nvda-saved-heatmap .nvda-heatmap-cell:focus-visible { outline: 2px solid var(--violet, #6b3fa0); outline-offset: -2px; }
        .nvda-saved-heatmap #nvda-iv-presets { margin-top: 22px; border-top: 1px solid var(--line, #ddd4e7); padding-top: 14px; }
        .nvda-saved-heatmap .nvda-iv-case { margin-top: 12px; }
        .nvda-saved-heatmap .nvda-iv-case h4 { margin: 0 0 4px; color: var(--violet, #6b3fa0); font-size: .96rem; }
        .nvda-saved-heatmap .nvda-heatmap-selection { margin-top: 9px; padding: 9px; border-radius: 7px; background: #f8f3fd; }
        .nvda-saved-heatmap .nvda-saved-table td { padding: 6px 8px; }
        .nvda-saved-heatmap .nvda-saved-table .nvda-saved-name { white-space: normal; min-width: 220px; text-align: left; font-weight: 650; }
        .nvda-saved-heatmap .nvda-saved-actions { display: table-cell; }
        .nvda-saved-heatmap .nvda-saved-actions button + button { margin-left: 4px; }
        @media(max-width: 620px) {
          .nvda-saved-heatmap .nvda-heatmap-controls { grid-template-columns: repeat(3, minmax(0, 1fr)); }
          .nvda-saved-heatmap .nvda-heatmap-controls label:first-child { grid-column: 1 / -1; }
        }
      </style>
      <section class="panel" aria-labelledby="nvda-heatmap-title">
        <div class="heading">
          <h2 id="nvda-heatmap-title">Option premium heatmap</h2>
          <div class="nvda-sh-actions">
            <button id="nvda-heatmap-current" type="button" hidden>Use current contract</button>
            <a href="#nvda-saved-title">Saved options ↓</a>
          </div>
        </div>
        <strong id="nvda-heatmap-contract"></strong>
        <p id="nvda-heatmap-reference-caption" class="nvda-sh-note"></p>
        <div id="nvda-heatmap-controls" class="nvda-heatmap-controls">
          <label>Heatmap IV <output id="nvda-heatmap-iv-label" for="nvda-heatmap-iv">50%</output>
            <input id="nvda-heatmap-iv" type="range" min="0.1" max="200" step="any" value="50">
          </label>
          <label>From spot (USD)<input id="nvda-heatmap-min" type="number" min="1" step="1" value="100"></label>
          <label>To spot (USD)<input id="nvda-heatmap-max" type="number" min="2" max="100000" step="1" value="200"></label>
          <label>Time rows<select id="nvda-heatmap-frequency"><option value="day">Daily</option><option value="week" selected>Weekly</option><option value="month">Monthly</option></select></label>
        </div>
        <div id="nvda-heatmap-legend" class="nvda-heatmap-scale">
          <span id="nvda-heatmap-low"></span><span class="nvda-heatmap-colors" aria-hidden="true">${heatColors.map(color => '<i style="background:' + color + '"></i>').join('')}</span><span id="nvda-heatmap-high"></span>
        </div>
        <p class="nvda-sh-note" id="nvda-heatmap-grid-status" role="status"></p>
        <div class="nvda-sh-scroll" id="nvda-heatmap-table-wrap" role="region" aria-label="Option premium by spot and elapsed time" tabindex="0">
          <table>
            <thead><tr id="nvda-heatmap-head"></tr></thead>
            <tbody id="nvda-heatmap-body"></tbody>
          </table>
        </div>
        <p class="nvda-sh-note">Select a premium to save that spot, date and IV. The last row shows the payoff at expiry.</p>
        <div class="nvda-heatmap-selection" id="nvda-heatmap-selected" hidden>
          <p><strong id="nvda-heatmap-move"></strong></p>
          <div class="nvda-sh-actions">
            <input id="nvda-heatmap-remarks" type="text" maxlength="120" placeholder="Optional remarks" aria-label="Remarks for heatmap scenario">
            <button id="nvda-heatmap-save" type="button">Save selected scenario</button>
          </div>
          <p class="nvda-sh-note" id="nvda-heatmap-save-status" role="status"></p>
        </div>
        <section id="nvda-iv-presets" aria-labelledby="nvda-iv-title" hidden>
          <h3 id="nvda-iv-title">Fixed IV heatmaps</h3>
          <p class="nvda-sh-note">The five IV scenarios use the same contract, spot prices, dates and premium colour scale.</p>
          <div class="nvda-heatmap-scale">
            <span id="nvda-iv-low"></span><span class="nvda-heatmap-colors" aria-hidden="true">${heatColors.map(color => '<i style="background:' + color + '"></i>').join('')}</span><span id="nvda-iv-high"></span>
          </div>
          <p class="nvda-sh-note" id="nvda-iv-grid-status" role="status"></p>
          ${presetIVs.map(percent => `
            <section class="nvda-iv-case" aria-labelledby="nvda-iv-${percent}-title">
              <h4 id="nvda-iv-${percent}-title">${percent}% IV</h4>
              <div class="nvda-sh-scroll" role="region" aria-labelledby="nvda-iv-${percent}-title" tabindex="0">
                <table aria-labelledby="nvda-iv-${percent}-title">
                  <thead><tr id="nvda-iv-${percent}-head"></tr></thead>
                  <tbody id="nvda-iv-${percent}-body"></tbody>
                </table>
              </div>
            </section>`).join('')}
        </section>
      </section>
      <section class="panel" aria-labelledby="nvda-saved-title">
        <div class="heading">
          <h2 id="nvda-saved-title">Saved options report</h2>
          <div class="nvda-sh-actions">
            <button id="nvda-save-current-model" type="button">Save current model</button>
            <button id="nvda-save-current-market" type="button">Save current market quote</button>
          </div>
        </div>
        <p class="nvda-sh-note">Load any saved option into the heatmap and replay its premium from the saved date. Entries stay in this browser.</p>
        <div class="nvda-sh-actions">
          <strong id="nvda-saved-count"></strong>
          <button id="nvda-saved-export" type="button">Download JSON backup</button>
          <button id="nvda-saved-import" type="button">Import JSON backup</button>
          <input id="nvda-saved-file" type="file" accept=".json,application/json" hidden>
        </div>
        <p class="nvda-sh-note" id="nvda-saved-status" role="status"></p>
        <p class="nvda-sh-note" id="nvda-saved-empty">Select an option premium to start the report.</p>
        <div class="nvda-sh-scroll" id="nvda-saved-table-wrap" role="region" aria-label="Saved option report" tabindex="0" hidden>
          <table class="nvda-saved-table">
            <thead><tr><th scope="col">Saved option</th><th scope="col">US expiry</th><th scope="col">Valuation date</th><th scope="col">Time left</th><th scope="col">IV</th><th scope="col">Premium / share</th><th scope="col">Δ vs reference</th><th scope="col">Basis</th><th scope="col">Remarks</th><th scope="col">Actions</th></tr></thead>
            <tbody id="nvda-saved-rows"></tbody>
          </table>
        </div>
      </section>`;
    adjustableGroup = heatmapGroup('nvda-heatmap', ['nvda-heatmap']);
    presetGroup = heatmapGroup('nvda-iv', presetIVs.map(percent => 'nvda-iv-' + percent));
    for (const id of ['nvda-heatmap-iv', 'nvda-heatmap-min', 'nvda-heatmap-max', 'nvda-heatmap-frequency']) {
      get(id).addEventListener('input', render);
    }
    get('nvda-heatmap-current').addEventListener('click', () => { loaded = null; selectedKey = ''; render(); });
    get('nvda-heatmap-save').addEventListener('click', saveChosen);
    get('nvda-save-current-model').addEventListener('click', () => saveCurrent('model'));
    get('nvda-save-current-market').addEventListener('click', () => saveCurrent('quote'));
    get('nvda-saved-export').addEventListener('click', exportRecords);
    get('nvda-saved-import').addEventListener('click', () => get('nvda-saved-file').click());
    get('nvda-saved-file').addEventListener('change', event => importRecords(event.target));
    window.addEventListener('storage', event => {
      if (event.key !== storageKey || storageFailed) return;
      syncRecords();
      if (loaded) {
        loaded = records.find(entry => entry.id === loaded.id) ?? null;
        render();
      }
      renderReport();
    });
    syncRecords();
    renderReport();
    render();
  }

  window.NvdaSaved = { mount, render, save };
})();
