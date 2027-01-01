(() => {
  'use strict';

  const { sources, historyStorage, publicHistory, readHistory, mergeHistory, treasuryCatalogue, mergeCatalogue, mergeWSJSamples,
    annualPriceChanges, loadFredCurves, reconstructedPrices, chartDateWindow, zoomDateWindow, yearlyExtrema,
    temasek: temasekTerms, isTemasek, loadTemasekBenchmarks, reconstructedTemasekPrices } = BondsBetaData;
  const feedURL = 'data/Bond%20Prices%20-%20Type%20JSON%20-%2016-Nov-03.10.json';
  const temasek = temasekTerms.isin;
  const previewIsin = new URLSearchParams(location.search).get('chart');
  const preview = previewIsin !== null;
  const previewKey = previewIsin + '|USD';
  const get = id => document.getElementById(`bb-${id}`);
  const formatDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const singaporeDate = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Singapore' });
  const dateLabel = date => date ? formatDate.format(new Date(`${date}T00:00:00Z`)) : '—';
  const decimal = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  const extremaNumber = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const formatExtremum = (field, value) => `${extremaNumber.format(value)}${field === 'yield' ? '%' : ''}`;
  const shortNumber = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const displayNumber = value => Number.isFinite(value) ? decimal.format(value) : '—';
  const displayYield = value => Number.isFinite(value) ? `${displayNumber(value)}%` : '—';
  const tenor = value => value < 1 ? `${Math.round(value * 12)}M` : `${value}Y`;
  const quoteColors = { bid: '#147875', yield: '#536aa0' };
  const modelColor = '#754298', peerColor = '#ac741d', peerModelColor = '#a44c31';
  const preIssueColor = '#3465a5';
  const temasekPriceBasis = 'Theoretical price · UST + 50 bp';
  const preIssuePriceBasis = 'Pre-issue · Purely theoretical';
  const extremeColors = { high: '#136a4b', low: '#a03740', equal: '#31516a' };
  const noOverlay = () => new Option('No overlay', '');
  const matchBatchSize = 100;
  const viewKey = 'market-intel.bonds-beta.view.v1';
  const savedView = readView();
  const savedKeys = value => Array.isArray(value) ? value.filter(key => typeof key === 'string') : [];
  const shownMatches = new Set();
  let publicBonds = new Map();
  let wsjSamples;
  let localBonds = new Map();
  let aceRatesAvailable = false;
  let catalogue = new Map();
  let bonds = new Map();
  let curves = [];
  let temasekBenchmarks;
  let modeled = new WeakMap();
  let defaultKeys = [];
  let addedKeys = savedKeys(savedView.addedKeys);
  let removedKeys = new Set(savedKeys(savedView.removedKeys));
  let selected = [];
  let comparison = typeof savedView.comparison === 'string' ? savedView.comparison : '';
  let matchingKeys = [];
  let originalTenor = 0;
  let group = 'all';
  let dates = [];
  let dateIndices = new Map();
  let dateRows = [];
  let from = 0, to = -1;
  let baseWindow;
  let customRange = ['', ''];
  let zoomRange;
  let cursor = 0;
  let cards = [];
  let redrawPending = false;
  let remembered = false;
  let showingSavedHistory = false;
  let publicUnavailable = false;
  let historyMessage = '';
  let pendingFocus;

  function readView() {
    if (preview) return {};
    try {
      const value = JSON.parse(localStorage.getItem(viewKey));
      if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    } catch {
      // A blocked or damaged storage entry should not prevent the page from opening.
    }
    return {};
  }

  function saveView(changes) {
    if (preview) return;
    try {
      localStorage.setItem(viewKey, JSON.stringify({ ...readView(), ...changes }));
    } catch {
      // The controls still apply to the current visit when storage is unavailable.
    }
  }

  function restoreView() {
    selectColumns(savedView.columns ?? 'auto');
    selectGroup(Array.from(document.querySelectorAll('[data-group]')).find(button =>
      button.dataset.group === savedView.group)?.dataset.group ?? 'all');
    get('include-matured').checked = savedView.includeMatured === true;
    get('ace-only').checked = savedView.aceOnly !== false;
    get('price-extrema').checked = savedView.priceExtrema !== false;
    const range = get('range');
    if (Array.from(range.options).some(option => option.value === savedView.period)) {
      range.value = savedView.period;
      if (range.value === 'custom' && Array.isArray(savedView.customRange)) {
        get('from').value = savedView.customRange[0] ?? '';
        get('to').value = savedView.customRange[1] ?? '';
        customRange = [get('from').value, get('to').value];
      }
    }
  }

  function selectColumns(columns) {
    const buttons = get('layout').querySelectorAll('[data-columns]');
    if (!Array.from(buttons).some(button => button.dataset.columns === columns)) columns = 'auto';
    get('cards').dataset.columns = columns;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.columns === columns));
  }

  function updateSelected() {
    // Keep the user's choices while the public feed, catalogue and saved history load independently.
    selected = [...new Set([...addedKeys, ...defaultKeys])].filter(key => bonds.has(key) && !removedKeys.has(key));
  }

  function updateWatchlist() {
    saveView({ addedKeys, removedKeys: [...removedKeys], group });
    updateSelected();
    updateMatchOptions(); refreshDates(); renderCards();
  }

  function setHistoryBusy(busy) {
    for (const name of ['open', 'file', 'clear']) get(name).disabled = busy;
  }

  function updateStatus() {
    if (preview) {
      get('status').hidden = publicBonds.has(previewKey);
      get('status').textContent = publicUnavailable ? 'The public bond chart could not load. Try again.' :
        publicBonds.has(previewKey) ? '' : 'Waiting for the public bond chart…';
      return;
    }
    let status = 'Loading the bond watchlist…';
    if (localBonds.size) {
      status = `Loaded ${localBonds.size.toLocaleString('en-GB')} bond series. ${showingSavedHistory ? 'History and ACE rates are saved in this browser.' : 'History and ACE rates are available for this session.'}`;
      if (publicUnavailable) status += ' The public quote feed is currently unavailable.';
    } else if (publicBonds.size) {
      const lastQuote = [...publicBonds.values()].flatMap(item => [...item.rows.keys()]).sort().at(-1);
      status = `${publicBonds.size} default bonds · Saved public quotes through ${dateLabel(lastQuote)}. Open and remember your CSV once for additional observed history and ACE rates.`;
    } else if (publicUnavailable) {
      status = 'The public watchlist could not load. Retry or open a BONDS LIVE history CSV.';
    }
    get('status').textContent = [status, historyMessage].filter(Boolean).join(' ');
  }

  window.ReturnSparks?.register('bond-beta', ({ symbol }) => {
    const item = bonds.get(symbol);
    if (!item) return null;
    const points = [...item.rows].filter(([, quote]) => Number.isFinite(quote.bid))
      .map(([date, quote]) => [date, quote.bid]).sort((a, b) => a[0].localeCompare(b[0]));
    return { points, name: item.name, unit: item.currency + ' per 100 face', label: 'bid price history',
      basis: 'Saved bid prices. Price changes exclude coupons, accrued interest, fees and FX.' };
  });

  const visible = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const card = cards.find(item => item.element === entry.target);
      if (card) card.near = entry.isIntersecting;
    }
    queueRedraw();
  }, { rootMargin: '350px' });
  new ResizeObserver(queueRedraw).observe(get('cards'));

  function queueRedraw() {
    if (redrawPending) return;
    redrawPending = true;
    requestAnimationFrame(() => {
      redrawPending = false;
      for (const card of cards) if (card.near) drawCard(card);
      for (const card of cards) {
        if (card.near || !card.pointReady) {
          updatePoint(card);
          card.pointReady = true;
        }
      }
    });
  }

  const originalYears = item => Math.round(item.termMonths / 12);

  function showTenor() {
    const available = new Set([...catalogue.values()].map(originalYears));
    for (const button of get('tenors').querySelectorAll('[data-tenor]')) {
      const years = Number(button.dataset.tenor);
      button.disabled = years > 0 && !available.has(years);
      button.setAttribute('aria-pressed', String(years === originalTenor));
    }
  }

  function showCoupon() {
    const track = get('coupon-slider');
    for (const end of ['low', 'high']) {
      const input = get('coupon-' + end);
      const label = input.valueAsNumber.toFixed(2) + '%';
      get('coupon-' + end + '-value').textContent = label;
      input.setAttribute('aria-valuetext', label);
      track.style.setProperty('--coupon-' + end, input.valueAsNumber / Number(input.max) * 100 + '%');
    }
  }

  function updateCouponDomain() {
    const low = get('coupon-low'), high = get('coupon-high');
    const wasFull = high.value === high.max;
    let maxCoupon = .25;
    for (const { coupon } of bonds.values()) {
      if (Number.isFinite(coupon)) maxCoupon = Math.max(maxCoupon, coupon);
    }
    const max = String(Math.ceil(maxCoupon * 4) / 4);
    low.max = high.max = max;
    if (wasFull) high.value = max;
    showCoupon();
  }

  function changeCoupon(input, pointerValue) {
    const low = get('coupon-low'), high = get('coupon-high');
    const value = pointerValue ?? input.valueAsNumber;
    const next = input === low ? Math.min(value, high.valueAsNumber) : Math.max(value, low.valueAsNumber);
    if (pointerValue !== undefined && input.valueAsNumber === next) return;
    input.value = String(next);
    showCoupon();
    populateControls(true);
  }

  function couponAtPointer(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left - 12) / (rect.width - 24)));
    return Math.round(ratio * Number(get('coupon-high').max) * 4) / 4;
  }

  function maturityCutoff() {
    if (get('include-matured').checked) return '';
    const parts = singaporeDate.formatToParts(new Date());
    return ['year', 'month', 'day'].map(key => parts.find(part => part.type === key).value).join('-');
  }

  const pickerMaturity = item => item.maturity || item.listedMaturity;

  function inMaturityScope(item, cutoff) {
    const maturity = pickerMaturity(item);
    return !cutoff || (maturity ? maturity > cutoff : item.isPerpetual);
  }

  function pickerEligible(item, cutoff, aceOnly) {
    return item && inMaturityScope(item, cutoff) && (!aceOnly || Number.isFinite(item.ar));
  }

  function updateMatchOptions(count = 0) {
    const overlay = get('overlay');
    const cutoff = maturityCutoff();
    const aceOnly = get('ace-only').checked;
    const offset = shownMatches.size;
    overlay.options.length = offset + 1;
    const matchOptions = document.createDocumentFragment();
    const comparisonOptions = document.createDocumentFragment();
    for (const key of matchingKeys.slice(offset, offset + count)) {
      const item = bonds.get(key);
      matchOptions.append(new Option(`${item.name} · ${item.isin}`, key));
      comparisonOptions.append(new Option(`${item.name} · ${item.currency}`, key));
      shownMatches.add(key);
    }
    for (const key of new Set([...selected, comparison])) {
      const item = bonds.get(key);
      if (!shownMatches.has(key) && pickerEligible(item, cutoff, aceOnly)) {
        comparisonOptions.append(new Option(`${item.name} · ${item.currency}`, key));
      }
    }
    get('match').append(matchOptions);
    overlay.append(comparisonOptions);
    overlay.value = pickerEligible(bonds.get(comparison), cutoff, aceOnly) ? comparison : '';

    if (!count) return;
    const total = matchingKeys.length;
    const formatCount = value => value.toLocaleString('en-GB');
    const more = shownMatches.size < total;
    get('match-count').textContent = more
      ? `Showing ${formatCount(shownMatches.size)} of ${formatCount(total)} matching bonds.`
      : `${formatCount(total)} matching ${total === 1 ? 'bond' : 'bonds'}.`;
    get('show-more').hidden = !more;
    get('ace-picker-help').hidden = !aceOnly || aceRatesAvailable;
  }

  function populateControls(resetMatches = false) {
    const query = get('search').value.toUpperCase().trim().split(/\s+/).filter(Boolean);
    const low = get('coupon-low'), high = get('coupon-high');
    const min = low.valueAsNumber, max = high.valueAsNumber;
    const couponActive = min > 0 || high.value !== high.max;
    const cutoff = maturityCutoff();
    const aceOnly = get('ace-only').checked;
    const pool = originalTenor ? [...catalogue.keys()] : query.length || couponActive
      ? [...bonds.keys()] : [...new Set([...defaultKeys, ...catalogue.keys(), ...bonds.keys()])];
    matchingKeys = pool.filter(key => {
      const instrument = bonds.get(key);
      if (!pickerEligible(instrument, cutoff, aceOnly)) return false;
      if (originalTenor && originalYears(instrument) !== originalTenor) return false;
      if (couponActive && !(Number.isFinite(instrument.coupon) && instrument.coupon >= min && instrument.coupon <= max)) return false;
      return query.every(term => `${instrument.isin} ${instrument.name} ${instrument.type ?? ''} ${instrument.currency}`.toUpperCase().includes(term));
    });
    const [field, direction] = get('sort').value.split('-');
    if (field) {
      const sign = direction === 'asc' ? 1 : -1;
      const sortValue = field === 'maturity' ? pickerMaturity : item => item.coupon;
      matchingKeys.sort((left, right) => {
        const a = sortValue(bonds.get(left)) ?? '';
        const b = sortValue(bonds.get(right)) ?? '';
        if (a === b) return 0;
        // Some observed-only bonds have no terms. Keep those at the end in either direction.
        if (a === '') return 1;
        if (b === '') return -1;
        return a > b ? sign : -sign;
      });
    }
    const count = resetMatches ? matchBatchSize : Math.max(matchBatchSize, shownMatches.size);
    const matchSelect = get('match');
    const priorMatch = matchSelect.value;
    const overlay = get('overlay');
    shownMatches.clear();
    matchSelect.replaceChildren();
    overlay.replaceChildren(noOverlay());
    updateMatchOptions(count);
    if (shownMatches.has(priorMatch)) matchSelect.value = priorMatch;
    if (!shownMatches.size) matchSelect.add(new Option('No matching bonds', ''));
    get('add').disabled = !shownMatches.size;
    get('clear-filters').disabled = !originalTenor && !couponActive && !query.length && !!cutoff && aceOnly;
  }

  function setCursor(index) {
    cursor = to < from ? -1 : Math.max(from, Math.min(to, index));
    const slider = get('cursor');
    slider.value = String(Math.max(0, cursor));
    slider.setAttribute('aria-valuetext', dateLabel(dates[cursor]));
    get('date').textContent = dateLabel(dates[cursor]);
    queueRedraw();
  }

  function dateRange() {
    const period = get('range').value;
    const latest = dates.at(-1) || '';
    let start = dates[0] || '', end = latest;
    if (period === 'custom') [start, end] = customRange;
    else if (period === 'ytd') {
      end = singaporeDate.format(new Date());
      start = end.slice(0, 4) + '-01-01';
    } else if (Number(period) && latest) {
      start = DailyBondPrices.offsetMonth(new Date(latest + 'T00:00:00Z'), -Number(period)).toISOString().slice(0, 10);
    }
    baseWindow = chartDateWindow(dates, start, end);
    let range = baseWindow;
    if (zoomRange && baseWindow.to >= baseWindow.from) {
      const narrowed = chartDateWindow(dates, zoomRange[0], zoomRange[1]);
      if (narrowed.from >= baseWindow.from && narrowed.to <= baseWindow.to && narrowed.to >= narrowed.from) range = narrowed;
      else zoomRange = undefined;
    }
    ({ from, to } = range);
    get('from').value = zoomRange ? dates[from] || '' : start;
    get('to').value = zoomRange ? dates[to] || '' : end;
    get('zoom-in').disabled = to - from < 2;
    get('zoom-out').disabled = get('zoom-reset').disabled = !zoomRange;
    const slider = get('cursor');
    slider.min = String(from);
    slider.max = String(Math.max(from, to));
    slider.disabled = to <= from;
    get('inspect').hidden = to < from;
    setCursor(cursor);
  }

  function changeZoom(zoomIn) {
    if (to - from < 1) return;
    const next = zoomDateWindow(baseWindow, { from, to }, cursor, zoomIn);
    zoomRange = next === baseWindow ? undefined : [dates[next.from], dates[next.to]];
    dateRange(); showSeries();
  }

  function updatePoint(card) {
    const date = dates[cursor];
    const own = isTemasek(card.instrument) && date < temasekTerms.issueDate ? null : card.instrument.rows.get(date);
    const model = modeled.get(card.instrument);
    const price = model?.points.get(date);
    const displayedPrice = model?.isTemasek && Number.isFinite(own?.bid) ? null : price;
    const yieldEstimate = model?.yields.get(date);
    const priceLabel = card.element.querySelector('[data-bb-price-label]');
    const priceValue = card.element.querySelector('[data-bb-price]');
    priceLabel.textContent = displayedPrice ? (price.preIssue ? 'Pre-issue theoretical price' : 'Theoretical price') : 'Bid price';
    priceLabel.toggleAttribute('data-theoretical', !!displayedPrice);
    priceValue.textContent = displayNumber(displayedPrice?.price ?? own?.bid);
    priceValue.toggleAttribute('data-theoretical', !!displayedPrice);
    card.element.querySelector('[data-bb-yield-label]').textContent = yieldEstimate ? 'Modeled FRED yield' : 'Yield';
    card.element.querySelector('[data-bb-yield]').textContent = displayYield(yieldEstimate?.rate ?? own?.yield);
    const estimate = price ?? yieldEstimate;
    const detail = [date ? dateLabel(date) : 'No dated quotes available'];
    if (price && model.isTemasek) {
      if (!displayedPrice) detail.push(`Theoretical price ${displayNumber(price.price)}`);
      if (price.preIssue) detail.push('Pre-issue · Purely theoretical');
      else if (date === temasekTerms.issueDate) detail.push('Issue date');
      detail.push(`${price.benchmark} ${displayYield(price.benchmarkRate)} + 50 bp = ${displayYield(price.rate)} model yield`);
    } else if (estimate) {
      const bracket = estimate.lower === estimate.upper ? tenor(estimate.lower) : `${tenor(estimate.lower)}–${tenor(estimate.upper)}`;
      detail.push(`${shortNumber.format(estimate.years)} years left`, `FRED ${bracket}`,
        `${displayYield(estimate.rate)} ${price ? 'applied yield' : 'modeled yield'}`);
      if (card.instrument.issueDate && date < card.instrument.issueDate) detail.push('Before issuance');
    }
    if (own) detail.push(...sources[own.source]);
    if (date && card.extrema) {
      for (const {basis, high, low} of [...yearlyHighlights(card, 'bid'), ...yearlyHighlights(card, 'yield')]) {
        if (high.quote === date) detail.push(basis + (high === low ? ' · Year high and low' : ' · Year high'));
        else if (low.quote === date) detail.push(basis + ' · Year low');
      }
    }
    if (date && !own && !estimate) detail.push('No observation');
    card.element.querySelector('.bb-point').textContent = detail.join(' · ');
    const legend = card.element.querySelector('.bb-legend');
    legend.hidden = !card.peer;
    if (card.peer) {
      const peer = isTemasek(card.peer) && date < temasekTerms.issueDate ? null : card.peer.rows.get(date);
      const peerModel = modeled.get(card.peer);
      const peerPrice = peerModel?.points.get(date), peerYield = peerModel?.yields.get(date);
      const values = [card.peer.name];
      if (peerPrice) values.push(`${peerPrice.preIssue ? 'Pre-issue theoretical price' : 'Theoretical price'} ${displayNumber(peerPrice.price)}`);
      if ((!peerPrice || peerModel?.isTemasek) && Number.isFinite(peer?.bid)) values.push(`Bid ${displayNumber(peer.bid)}`);
      if (peerYield) values.push(`Modeled FRED yield ${displayYield(peerYield.rate)}`);
      else if (Number.isFinite(peer?.yield)) values.push(`Yield ${displayYield(peer.yield)}`);
      if (peer) values.push(...sources[peer.source]);
      const peerName = document.createElement('span');
      peerName.innerHTML = DailyBondPrices.bondName(values.shift());
      legend.replaceChildren(peerName, values.length ? ' · ' + values.join(' · ') : '');
    }
  }

  function pointsFor(bond, field, color) {
    if (!bond) return [];
    const lines = new Map();
    for (const [date, quote] of bond.rows) {
      if (isTemasek(bond) && date < temasekTerms.issueDate) continue;
      const index = dateIndices.get(date);
      if (index < from || index > to || !Number.isFinite(quote[field])) continue;
      const key = field === 'yield' ? sources[quote.source][1] : 'Saved bid';
      if (!lines.has(key)) lines.set(key, []);
      lines.get(key).push({ index, quote: date, value: quote[field] });
    }
    return [...lines].map(([basis, points]) => ({ basis, color, maxGapDays: 45, points: points.sort((a, b) => a.index - b.index) }));
  }

  function historyLines(bond, field, observedColor, estimateColor) {
    const observed = pointsFor(bond, field, observedColor);
    const model = modeled.get(bond);
    if (!model) return observed;
    const isPrice = field === 'bid';
    const estimates = isPrice ? model.points : model.yields;
    const points = [...estimates].flatMap(([quote, estimate]) => {
      const index = dateIndices.get(quote);
      return index >= from && index <= to ? [{ index, quote, value: isPrice ? estimate.price : estimate.rate }] : [];
    });
    if (!points.length) return observed;
    if (model.isTemasek) {
      const split = points.findIndex(point => point.quote >= temasekTerms.issueDate);
      const preIssue = split < 0 ? points : points.slice(0, split);
      const issued = split < 0 ? [] : points.slice(split);
      return [
        { basis: preIssuePriceBasis, color: preIssueColor, dash: [2, 3], maxGapDays: 45, points: preIssue },
        { basis: temasekPriceBasis, color: estimateColor, dash: [5, 3], maxGapDays: 45, points: issued },
        ...observed
      ].filter(line => line.points.length);
    }
    const firstSaved = isPrice ? model.firstBid : model.firstYield;
    const last = points.at(-1), first = observed.find(line => line.points[0].quote === firstSaved)?.points[0];
    const handoff = first && Date.parse(first.quote) - Date.parse(last.quote) <= 7 * 86400000;
    return [
      ...(handoff ? [{ color: '#84909e', dash: [2, 3], connector: true, maxGapDays: 7, points: [last, first] }] : []),
      { basis: isPrice ? 'Theoretical FRED price' : 'Modeled FRED yield', color: estimateColor, dash: [5, 3], maxGapDays: 45, points },
      ...observed
    ];
  }

  function drawYearlyExtrema(ctx, plot, rows, format) {
    const markers = rows.flatMap(({ high, low }) =>
      high === low ? [[high, 'equal']] : [[high, 'high'], [low, 'low']]
    ).map(([point, kind]) => ({
      kind, x: plot.forIndex(point.index), y: plot.forValue(point.value), label: format(point.value)
    }));
    const occupied = markers.map(({ x, y }) => ({ left: x - 6, right: x + 6, top: y - 6, bottom: y + 6 }));
    ctx.save();
    ctx.setLineDash([]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#fff';
    for (const { kind, x, y } of markers) {
      const direction = kind === 'low' ? 1 : -1;
      ctx.fillStyle = extremeColors[kind];
      ctx.beginPath();
      ctx.moveTo(x, y + 5 * direction);
      ctx.lineTo(x + 5, kind === 'equal' ? y : y - 4 * direction);
      if (kind === 'equal') ctx.lineTo(x, y + 5);
      ctx.lineTo(x - 5, kind === 'equal' ? y : y - 4 * direction);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.font = '600 11px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    for (const { kind, x, y, label } of markers) {
      const half = ctx.measureText(label).width / 2 + 3;
      if (2 * half > plot.right - plot.left) continue;
      const center = Math.max(plot.left + half, Math.min(plot.right - half, x));
      const offset = kind === 'low' ? 14 : -14;
      for (const labelY of [y + offset, y - offset]) {
        const box = { left: center - half, right: center + half, top: labelY - 7, bottom: labelY + 7 };
        if (box.top < plot.top || box.bottom > plot.bottom ||
            occupied.some(other => box.left < other.right && box.right > other.left &&
              box.top < other.bottom && box.bottom > other.top)) continue;
        ctx.strokeText(label, center, labelY);
        ctx.fillStyle = extremeColors[kind];
        ctx.fillText(label, center, labelY);
        occupied.push(box);
        break;
      }
    }
    ctx.restore();
  }

  function yearlyHighlights(card, field) {
    return field === 'bid' && !get('price-extrema').checked ? [] : card.extrema[field];
  }

  function updateExtremaControls(card, key) {
    const years = yearlyHighlights(card, key.dataset.seriesKey);
    const distinct = years.some(({high, low}) => high !== low);
    key.querySelector('.bb-high-key').hidden = !distinct;
    key.querySelector('.bb-low-key').hidden = !distinct;
    key.querySelector('.bb-equal-key').hidden = !years.some(({high, low}) => high === low);
    key.hidden = Array.from(key.children).every(item => item.hidden);
    const details = key.closest('figure').querySelector('[data-yearly-extrema]');
    details.hidden = !years.length;
    if (!details.hidden && details.open) fillYearlyExtrema(details, years);
  }

  function fillYearlyExtrema(details, rows) {
    const field = details.dataset.yearlyExtrema;
    details.querySelector('tbody').replaceChildren(...rows.map(({year, basis, high, low}) => {
      const row = document.createElement('tr');
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = year;
      row.append(heading);
      row.insertCell().textContent = basis;
      for (const [kind, point] of [['high', high], ['low', low]]) {
        const cell = row.insertCell();
        const value = document.createElement('strong');
        value.className = kind === 'high' ? 'bb-high-key' : 'bb-low-key';
        value.textContent = formatExtremum(field, point.value);
        const date = document.createElement('small');
        date.textContent = dateLabel(point.quote);
        cell.append(value, date);
      }
      return row;
    }));
  }

  function drawBondChart(card, canvas, field, size, cursorIndex = -1) {
    const data = card.series[field];
    if (!data.length || !dates.length) return null;
    const plotFrom = Math.min(...data.map(line => line.points[0].index));
    const plotTo = Math.max(...data.map(line => line.points.at(-1).index));
    const axisSpan = Date.parse(dates[plotTo]) - Date.parse(dates[plotFrom]);
    const axis = axisSpan < 55 * 86400000 ? 'days' : axisSpan < 550 * 86400000 ? 'month' :
      axisSpan < 4 * 365 * 86400000 ? 'quarter' : 'year';
    const plot = StocksBeta2Charts.drawPlot(canvas, data, dateRows,
      { from: plotFrom, to: plotTo, cursor: cursorIndex, axis }, { axisGutter: 58, calendarGrid: true, size });
    if (!plot) return null;
    const highlights = yearlyHighlights(card, field);
    if (highlights.length) drawYearlyExtrema(canvas.getContext('2d'), plot, highlights, value => formatExtremum(field, value));
    return { ...plot, from: plotFrom, to: plotTo };
  }

  function drawCard(card) {
    for (const canvas of card.element.querySelectorAll('[data-plot]')) {
      const field = canvas.dataset.plot;
      const data = card.series[field];
      const empty = !data.length || !dates.length;
      const container = canvas.parentElement;
      container.hidden = empty;
      container.nextElementSibling.hidden = !empty;
      if (empty) {
        card.positions[field] = null;
        continue;
      }
      const width = canvas.clientWidth, height = canvas.clientHeight;
      let position = card.positions[field];
      if (!position || position.data !== data || position.width !== width || position.height !== height) {
        // Plot the series once. The shared date marker updates independently.
        const plot = drawBondChart(card, canvas, field);
        if (!plot) {
          card.positions[field] = null;
          continue;
        }
        const markers = new Map();
        for (const line of data) {
          if (line.connector) continue;
          for (const point of line.points) {
            if (!markers.has(point.index)) markers.set(point.index, []);
            markers.get(point.index).push({ y: plot.forValue(point.value) - plot.top, color: line.color });
          }
        }
        position = { ...plot, data, width, height, markers };
        card.positions[field] = position;
        const indicator = canvas.nextElementSibling;
        indicator.style.top = plot.top + 'px';
        indicator.style.height = plot.bottom - plot.top + 'px';
      }
      if (position.cursor === cursor) continue;
      position.cursor = cursor;
      const indicator = canvas.nextElementSibling;
      indicator.hidden = cursor < position.from || cursor > position.to;
      if (indicator.hidden) continue;
      indicator.style.transform = `translateX(${position.forIndex(cursor)}px)`;
      indicator.replaceChildren(...(position.markers.get(cursor) ?? []).map(({ y, color }) => {
        const dot = document.createElement('span');
        dot.style.top = y + 'px';
        dot.style.backgroundColor = color;
        return dot;
      }));
    }
  }

  function fillReturns(card) {
    const returns = to < from ? [] : annualPriceChanges(card.instrument, dates[from], dates[to]);
    const table = card.element.querySelector('[data-return-provider="bond-beta"]');
    table.dataset.returnSymbol = card.key;
    table.dataset.returnCutoff = dates[to] || '';
    const body = table.tBodies[0];
    body.replaceChildren(...returns.map(row => {
      const tr = document.createElement('tr');
      const title = document.createElement('th');
      title.scope = 'row'; title.textContent = row.year;
      tr.append(title);
      const change = Math.abs(row.change) < .005 ? 0 : row.change;
      [row.first.date, row.last.date, displayNumber(row.first.bid), displayNumber(row.last.bid), `${percent.format(change)}%`]
        .forEach(value => { const cell = tr.insertCell(); cell.textContent = value; });
      tr.lastElementChild.dataset.sign = change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
      return tr;
    }));
    table.parentElement.hidden = !returns.length;
    card.element.querySelector('.bb-returns-empty').hidden = !!returns.length;
  }

  function chartPointer(event, card) {
    const position = card.positions[event.currentTarget.dataset.plot];
    if (!position || (event.type === 'pointermove' && event.pointerType === 'touch')) return;
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let low = position.from, high = position.to;
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (position.forIndex(middle) < x) low = middle;
      else high = middle;
    }
    const nearest = Math.abs(position.forIndex(high) - x) < Math.abs(position.forIndex(low) - x) ? high : low;
    if (nearest !== cursor) setCursor(nearest);
  }

  function createCard(key) {
    const instrument = bonds.get(key);
    const element = get('template').content.firstElementChild.cloneNode(true);
    element.dataset.isin = instrument.isin;
    element.querySelector('.bb-cashflow').href = 'bond-cashflow.html?' + new URLSearchParams({ isin: instrument.isin, currency: instrument.currency });
    element.querySelector('h2').innerHTML = DailyBondPrices.bondName(instrument.name);
    element.querySelector('.bb-id').textContent = [instrument.isin, instrument.currency,
      instrument.issueDate ? `Issued ${dateLabel(instrument.issueDate)}` : ''].filter(Boolean).join(' · ');
    element.querySelector('.bb-temasek-method').hidden = !isTemasek(instrument);
    if (instrument.isTreasury) {
      const panel = element.querySelector('.bb-wsj');
      const quote = instrument.latestWSJ;
      panel.hidden = false;
      panel.querySelector('dl').hidden = !quote;
      panel.querySelector('.bb-wsj-date').textContent = quote
        ? `${dateLabel(quote.date)}${quote.retained || publicUnavailable ? ' · last saved' : ''}`
        : 'No WSJ quote saved for this issue';
      if (quote) {
        panel.querySelector('[data-wsj-bid]').textContent = quote.bid.toFixed(4);
        panel.querySelector('[data-wsj-ask]').textContent = quote.ask.toFixed(4);
        panel.querySelector('[data-wsj-yield]').textContent = quote.yield.toFixed(3) + '%';
      }
    }
    const margin = element.querySelector('[data-bb-ar]');
    if (instrument.ar !== null) {
      margin.hidden = false;
      margin.querySelector('strong').textContent = `${instrument.ar}%`;
    }
    const remove = element.querySelector('.bb-remove');
    remove.setAttribute('aria-label', `Remove ${instrument.name}`);
    remove.addEventListener('click', () => {
      addedKeys = addedKeys.filter(item => item !== key);
      removedKeys.add(key);
      updateWatchlist();
      get('add').focus();
    });
    const card = { key, instrument, element, near: false, positions: {} };
    const print = element.querySelector('.bb-print');
    print.setAttribute('aria-label', `Download landscape PDF for ${instrument.name}`);
    print.addEventListener('click', async () => {
      const status = element.querySelector('.bb-pdf-status');
      print.disabled = true;
      status.textContent = '';
      try {
        const { downloadBondCard } = await import('./bonds-beta-pdf.js?v=20261227.bond-vector-pdf');
        await downloadBondCard(element, (canvas, field, size) => drawBondChart(card, canvas, field, size, cursor),
          () => updatePoint(card));
      } catch (error) {
        status.textContent = 'Could not create the PDF. Select the print icon to try again.';
        console.error('Bond PDF export failed', error);
      } finally {
        print.disabled = false;
      }
    });
    for (const details of element.querySelectorAll('[data-yearly-extrema]')) {
      details.addEventListener('toggle', () => {
        if (details.open && !details.hidden && card.extrema) fillYearlyExtrema(details, yearlyHighlights(card, details.dataset.yearlyExtrema));
      });
    }
    for (const canvas of element.querySelectorAll('canvas')) {
      for (const event of ['pointermove', 'click']) canvas.addEventListener(event, e => chartPointer(e, card));
      canvas.addEventListener('keydown', event => {
        const position = card.positions[canvas.dataset.plot];
        if (!position) return;
        const { from: start, to: end } = position;
        const next = { ArrowLeft: Math.min(end, Math.max(start, cursor - 1)),
          ArrowRight: Math.min(end, Math.max(start, cursor + 1)), Home: start, End: end }[event.key];
        if (next === undefined) return;
        event.preventDefault(); setCursor(next);
      });
    }
    return card;
  }

  function showSeries() {
    const peer = bonds.get(get('overlay').value);
    for (const card of cards) {
      card.peer = peer?.currency === card.instrument.currency && peer.isin !== card.instrument.isin ? peer : null;
      card.series = {};
      card.extrema = {};
      for (const key of card.element.querySelectorAll('[data-series-key]')) {
        const field = key.dataset.seriesKey;
        const own = historyLines(card.instrument, field, quoteColors[field], modelColor);
        const lines = [...own,
          ...historyLines(card.peer, field, peerColor, peerModelColor)];
        card.series[field] = lines;
        const modelInRange = lines.some(line => line.color === modelColor);
        const peerInRange = lines.some(line => line.color === peerModelColor);
        const preIssueInRange = lines.some(line => line.color === preIssueColor);
        card.extrema[field] = yearlyExtrema(own);
        key.querySelector('.bb-model-key').hidden = !modelInRange;
        key.querySelector('.bb-peer-model-key').hidden = !peerInRange;
        if (field === 'bid') {
          key.querySelector('.bb-hypothetical-key').hidden = !preIssueInRange;
          if (isTemasek(card.instrument)) key.querySelector('.bb-model-key').textContent = temasekPriceBasis;
          key.querySelector('.bb-peer-model-key').textContent = isTemasek(card.peer)
            ? 'Comparison · UST + 50 bp' : 'Comparison FRED estimate';
        }
        key.querySelector('.bb-observed-key').hidden = !lines.some(line => line.color === quoteColors[field]);
        updateExtremaControls(card, key);
      }
      fillReturns(card);
    }
    queueRedraw();
  }

  function visibleInGroup(item) {
    if (group === 'all') return true;
    if (group === 'ust') return item.isTreasury || /^US TREASURY/i.test(item.name);
    if (group === 'temasek') return item.isin === temasek;
    return !item.isTreasury && !/^US TREASURY/i.test(item.name) && item.isin !== temasek;
  }

  function renderCards() {
    const deck = get('cards');
    const cutoff = maturityCutoff();
    const previous = new Map(cards.map(card => [card.key, card]));
    cards = selected.filter(key => {
      const item = bonds.get(key);
      return preview || (inMaturityScope(item, cutoff) && visibleInGroup(item));
    }).map(key => {
      const card = previous.get(key);
      return card?.instrument === bonds.get(key) ? card : createCard(key);
    });
    const present = new Set(cards);
    for (const card of previous.values()) {
      if (present.has(card)) continue;
      visible.unobserve(card.element);
      card.element.remove();
    }
    cards.forEach((card, index) => {
      if (deck.children[index] !== card.element) deck.insertBefore(card.element, deck.children[index] ?? null);
      if (!present.has(previous.get(card.key))) visible.observe(card.element);
    });
    get('empty').hidden = !!cards.length || preview;
    get('chart-controls').hidden = !cards.length;
    showSeries();
  }

  function selectGroup(next) {
    group = next;
    document.querySelectorAll('[data-group]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.group === group)));
  }

  function refreshDates() {
    const previous = cursor < to ? dates[cursor] : undefined;
    const unique = new Set();
    const cutoff = maturityCutoff();
    for (const key of new Set([...selected, get('overlay').value])) {
      const item = bonds.get(key);
      if (!item || (!preview && !inMaturityScope(item, cutoff))) continue;
      for (const date of item.rows.keys()) unique.add(date);
      if (curves.length && !modeled.has(item)) {
        const model = isTemasek(item) ? temasekBenchmarks && reconstructedTemasekPrices(item, curves, temasekBenchmarks, DailyBondPrices)
          : reconstructedPrices(item, curves, DailyBondPrices);
        modeled.set(item, model);
      }
      const model = modeled.get(item);
      if (!model) continue;
      for (const date of model.points.keys()) unique.add(date);
      for (const date of model.yields.keys()) unique.add(date);
    }
    dates = [...unique].sort();
    dateIndices = new Map(dates.map((date, index) => [date, index]));
    dateRows = dates.map(date => ['', date, date]);
    cursor = dateIndices.get(previous) ?? Math.max(0, dates.length - 1);
    dateRange();
  }

  function applyData() {
    bonds = mergeWSJSamples(mergeCatalogue(mergeHistory(publicBonds, localBonds), catalogue), wsjSamples);
    aceRatesAvailable = [...localBonds.values()].some(item => Number.isFinite(item.ar));
    defaultKeys = [...publicBonds.keys()];
    if (!defaultKeys.length) defaultKeys = [...localBonds].filter(([, item]) => item.isin === temasek ||
      [...item.rows.values()].some(quote => ['WSJ_ASK','BSM_YTM','BSM_YTW'].includes(quote.source))).map(([key]) => key);
    defaultKeys.sort((a, b) => Number(b.startsWith(temasek)) - Number(a.startsWith(temasek)));
    updateSelected();
    get('controls').hidden = !bonds.size;
    get('clear').hidden = !localBonds.size && !remembered;
    showTenor();
    updateCouponDomain();
    populateControls(); refreshDates(); renderCards();
    updateStatus();
  }

  function inspectLatest(key) {
    const bond = bonds.get(key);
    if (!bond) return false;
    const model = modeled.get(bond);
    // Prefer a price date so a newly added Treasury opens with its latest theoretical price or saved bid.
    const prices = [...bond.rows].filter(([, quote]) => quote.bid > 0).map(([date]) => date);
    if (model) prices.push(...model.points.keys());
    const latest = (prices.length ? prices : [...bond.rows.keys(), ...(model?.yields.keys() ?? [])]).sort().at(-1);
    const index = dateIndices.get(latest);
    if (index === undefined) return false;
    if (index >= from && index <= to) setCursor(index);
    return true;
  }

  async function loadCatalogue() {
    const status = get('catalogue-status');
    try {
      const response = await (globalThis.MarketData?.request||fetch)('data/treasury-catalogue.json', { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw Error('Treasury catalogue unavailable');
      const data = await response.json();
      const verified = treasuryCatalogue(data);
      const asOf = data.latest_auction_date;
      catalogue = new Map([...verified].filter(([key]) => !preview || key === previewKey).sort(([, a], [, b]) => {
        const activeA = a.maturity > asOf, activeB = b.maturity > asOf;
        return Number(activeB) - Number(activeA) ||
          (activeA ? a.maturity.localeCompare(b.maturity) : b.maturity.localeCompare(a.maturity));
      }));
      applyData();
      status.textContent = `${catalogue.size.toLocaleString('en-GB')} fixed-rate U.S. Treasury notes and bonds · Auction data through ${dateLabel(asOf)}.`;
    } catch {
      status.textContent = 'The TreasuryDirect catalogue could not load. Watchlist and imported bonds are still available.';
    }
  }

  function readCurveInBackground() {
    if (!window.Worker) return loadFredCurves();
    let worker;
    try {
      worker = new Worker('bonds-beta-curves-worker.js?v=20261122.weekly-fred');
    } catch {
      return loadFredCurves();
    }
    return new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        worker.terminate();
        if (data.error) reject(Error(data.error));
        else resolve(data.curves);
      };
      worker.onerror = () => {
        worker.terminate();
        resolve(loadFredCurves());
      };
    });
  }

  async function loadCurve() {
    const status = get('model-status');
    try {
      const [data, history] = await Promise.all([readCurveInBackground(), loadTemasekBenchmarks().catch(() => null)]);
      if (!data.length || !window.DailyBondPrices?.cleanPrice || !window.DailyBondPrices?.offsetMonth) throw Error('FRED history has no usable curves');
      curves = data;
      temasekBenchmarks = history;
      modeled = new WeakMap();
      refreshDates();
      showSeries();
      if (pendingFocus) inspectLatest(pendingFocus);
      pendingFocus = undefined;
      status.textContent = history ? 'Weekly estimates use the last available Treasury rate in each Friday-ending week. Estimates before issue are hypothetical.'
        : 'Weekly FRED Treasury estimates are available. The Temasek benchmark history could not load.';
    } catch {
      status.textContent = 'FRED price and yield reconstruction is unavailable. Saved quotes are shown where available.';
    }
  }

  async function loadWatchlist() {
    get('retry').hidden = true;
    try {
      const response = await (globalThis.MarketData?.request||fetch)(feedURL, { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw Error('Watchlist not reachable');
      publicBonds = publicHistory(await response.json());
      if (preview) {
        const instrument = publicBonds.get(previewKey);
        if (!instrument?.isTreasury && !isTemasek(instrument)) throw Error('No public watchlist chart for this ISIN');
        publicBonds = new Map([[previewKey, instrument]]);
        document.title = instrument.name + ' · BONDS LIVE';
      }
      publicUnavailable = false;
      applyData();
    } catch {
      if (preview) publicBonds = new Map();
      publicUnavailable = true;
      applyData();
      get('retry').hidden = false;
    }
  }

  async function loadWSJSamples() {
    try {
      const response = await (globalThis.MarketData?.request||fetch)('data/wsj-treasury-dashboard.json', { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
      if (!response.ok) return;
      wsjSamples = await response.json();
      applyData();
    } catch {
      // The saved watchlist continues to supply its own WSJ quotes.
    }
  }

  async function restoreHistory() {
    setHistoryBusy(true);
    try {
      const text = await historyStorage('get');
      if (text === undefined) return;
      remembered = true;
      try { localBonds = readHistory(text); showingSavedHistory = true; }
      catch { historyMessage = 'The saved history could not be read. Open a fresh copy of your history CSV.'; }
      applyData();
    } catch {
      // A browser with storage disabled can still open a CSV for this visit.
    } finally {
      setHistoryBusy(false);
    }
  }

  get('retry').addEventListener('click', loadWatchlist);
  get('open').addEventListener('click', () => get('file').click());
  get('file').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    setHistoryBusy(true);
    historyMessage = '';
    try {
      if (file.size > 25_000_000) throw Error('Choose a CSV smaller than 25 MB.');
      const text = await file.text();
      localBonds = readHistory(text);
      showingSavedHistory = false;
      try {
        await historyStorage('save', text);
        remembered = true;
        showingSavedHistory = true;
      } catch {
        historyMessage = remembered ? 'The browser kept its previous saved copy. The new file is open for this session.'
          : 'The browser could not save a copy.';
      }
      applyData();
    } catch (error) {
      historyMessage = error.message;
      updateStatus();
    } finally {
      event.target.value = '';
      setHistoryBusy(false);
    }
  });
  get('clear').addEventListener('click', async () => {
    setHistoryBusy(true);
    try {
      if (remembered) await historyStorage('delete');
      remembered = false;
      showingSavedHistory = false;
      historyMessage = '';
      localBonds.clear();
      applyData();
    } catch {
      historyMessage = 'The browser could not remove the saved history. Try again.';
      updateStatus();
    } finally { setHistoryBusy(false); }
  });
  get('search').addEventListener('input', () => populateControls(true));
  get('sort').addEventListener('change', () => populateControls(true));
  get('include-matured').addEventListener('change', () => {
    saveView({ includeMatured: get('include-matured').checked });
    populateControls(true); refreshDates(); renderCards();
  });
  get('ace-only').addEventListener('change', () => {
    saveView({ aceOnly: get('ace-only').checked });
    const previousComparison = get('overlay').value;
    populateControls(true);
    if (get('overlay').value !== previousComparison) {
      refreshDates(); showSeries();
    }
  });
  get('tenors').addEventListener('click', event => {
    const button = event.target.closest('[data-tenor]');
    if (!button || button.disabled) return;
    const next = Number(button.dataset.tenor);
    if (next === originalTenor) return;
    originalTenor = next;
    showTenor();
    populateControls(true);
  });
  for (const end of ['low', 'high']) {
    get('coupon-' + end).addEventListener('input', event => changeCoupon(event.currentTarget));
  }
  const couponSlider = get('coupon-slider');
  let couponDrag;
  couponSlider.addEventListener('pointerdown', event => {
    if (event.button !== 0 || couponDrag) return;
    const low = get('coupon-low'), high = get('coupon-high');
    const value = couponAtPointer(event);
    const input = value > (low.valueAsNumber + high.valueAsNumber) / 2 ? high : low;
    input.focus({ preventScroll: true });
    couponSlider.setPointerCapture(event.pointerId);
    couponDrag = { input, pointerId: event.pointerId };
    changeCoupon(input, value);
  });
  couponSlider.addEventListener('pointermove', event => {
    if (couponDrag?.pointerId === event.pointerId) changeCoupon(couponDrag.input, couponAtPointer(event));
  });
  couponSlider.addEventListener('lostpointercapture', event => {
    if (couponDrag?.pointerId === event.pointerId) couponDrag = undefined;
  });
  get('clear-filters').addEventListener('click', () => {
    originalTenor = 0;
    get('search').value = '';
    get('coupon-low').value = '0';
    get('coupon-high').value = get('coupon-high').max;
    get('include-matured').checked = false;
    get('ace-only').checked = true;
    saveView({ includeMatured: false, aceOnly: true });
    showTenor(); showCoupon(); populateControls(true); refreshDates(); renderCards();
    get('search').focus();
  });
  get('show-more').addEventListener('click', event => {
    // Move focus before the last batch hides this button.
    if (matchingKeys.length - shownMatches.size <= matchBatchSize) {
      if (event.detail === 0) get('match').focus({ preventScroll: true });
      else event.currentTarget.blur();
    }
    updateMatchOptions(matchBatchSize);
  });
  get('add').addEventListener('click', () => {
    const key = get('match').value;
    if (!bonds.has(key)) return;
    addedKeys = [key, ...addedKeys.filter(item => item !== key)];
    removedKeys.delete(key);
    selectGroup('all');
    updateWatchlist();
    pendingFocus = !inspectLatest(key) && !curves.length ? key : undefined;
    cards[0]?.element.scrollIntoView({ block: 'nearest' });
  });
  get('range').addEventListener('change', () => {
    for (const field of ['from', 'to']) get(field).setCustomValidity('');
    if (get('range').value === 'custom') customRange = [get('from').value, get('to').value];
    saveView({ period: get('range').value, customRange });
    zoomRange = undefined;
    dateRange(); showSeries();
  });
  for (const field of ['from', 'to']) {
    get(field).addEventListener('change', event => {
      const start = get('from'), end = get('to');
      start.setCustomValidity(''); end.setCustomValidity('');
      if (start.value && end.value && start.value > end.value) {
        event.currentTarget.setCustomValidity('Choose a start date on or before the end date.');
        event.currentTarget.reportValidity();
        return;
      }
      customRange = [start.value, end.value];
      get('range').value = 'custom';
      saveView({ period: 'custom', customRange });
      zoomRange = undefined;
      dateRange(); showSeries();
    });
  }
  get('zoom-in').addEventListener('click', () => changeZoom(true));
  get('zoom-out').addEventListener('click', () => changeZoom(false));
  get('zoom-reset').addEventListener('click', () => {
    zoomRange = undefined;
    dateRange(); showSeries();
  });
  get('price-extrema').addEventListener('change', () => {
    saveView({ priceExtrema: get('price-extrema').checked });
    for (const card of cards) {
      updateExtremaControls(card, card.element.querySelector('[data-series-key="bid"]'));
      card.positions.bid = null;
    }
    queueRedraw();
  });
  get('overlay').addEventListener('change', () => {
    comparison = get('overlay').value;
    saveView({ comparison });
    refreshDates(); showSeries();
  });
  get('layout').addEventListener('click', event => {
    const button = event.target.closest('[data-columns]');
    if (!button) return;
    selectColumns(button.dataset.columns);
    saveView({ columns: button.dataset.columns });
    queueRedraw();
  });
  get('cursor').addEventListener('input', () => setCursor(Number(get('cursor').value)));
  get('reset').addEventListener('click', () => {
    addedKeys = [];
    removedKeys.clear();
    selectGroup('all');
    updateWatchlist();
  });
  document.querySelectorAll('[data-group]').forEach(button => button.addEventListener('click', () => {
    selectGroup(button.dataset.group);
    saveView({ group });
    renderCards();
  }));
  if (preview) {
    if (parent !== window) document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) {
        parent.postMessage('close-treasury-chart', location.origin);
      }
    });
  } else {
    restoreView();
    restoreHistory();
  }
  loadWatchlist();
  loadWSJSamples();
  loadCatalogue();
  loadCurve();
})();
