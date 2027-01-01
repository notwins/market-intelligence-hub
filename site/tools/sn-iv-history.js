(function () {
  'use strict';

  const base = document.currentScript.src;
  const dialog = document.getElementById('sn-iv-history');
  const status = document.getElementById('sn-iv-history-status');
  const plots = document.getElementById('sn-iv-history-plots');
  const reading = document.getElementById('sn-iv-reading');
  const bandLabel = document.getElementById('sn-iv-band-label');
  const ivEmpty = document.getElementById('sn-iv-history-empty');
  const ivInput = document.querySelector('#sn-strike-calculator input[name="iv"]');
  const canvases = [...dialog.querySelectorAll('canvas')];
  const rangeButtons = [...dialog.querySelectorAll('[data-history-months]')];
  const priceColor = '#235377', ivColor = '#5b4385';
  const dateLabel = new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeZone: 'UTC'});
  let request, history, prices = [], months = 3, cursor = -1, view;
  let editingIv = false;

  async function json(path) {
    const response = await (globalThis.MarketData?.request||fetch)(new URL(path, base), {signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error('Historical data unavailable.');
    return response.json();
  }

  function datedValues(rows, column) {
    return (rows ?? []).flatMap(row => /^\d{4}-\d{2}-\d{2}$/.test(row?.[0]) &&
      Number.isFinite(row[column]) && row[column] > 0 ? [[row[0], row[column]]] : []);
  }

  function load() {
    if (request) return request;
    request = Promise.allSettled([
      json('accumulator-trade-market.json'),
      json('../data/nvda-reviewed-iv.json'),
      window.MarketData?.read('iv')
    ]).then(([archive, reviewed, live]) => {
      const source = archive.value;
      const nvda = source?.ticker === 'NVDA' && source.currency === 'USD' ? source : null;
      const D=window.MarketData;
      if(D){
        const {byDate}=D.options('NVDA','USD',D.ivOrder(live.value,reviewed.value,D.ivSeed(nvda)));
        const iv=new Map([...byDate].filter(([,v])=>v[30]!=null).map(([d,v])=>[d,v[30]]).sort(([a],[b])=>a.localeCompare(b)));
        return {closes:new Map(datedValues(nvda?.prices,2)),iv};
      }
      const observed = (reviewed.value?.series ?? []).filter(series => series.ticker === 'NVDA' && series.currency === 'USD');
      const iv = new Map(datedValues(nvda?.iv30, 1));
      for (const series of observed) {
        for (const [session, value] of datedValues(series.rows, 1)) iv.set(session, value);
      }
      return {closes: new Map(datedValues(nvda?.prices, 2)), iv};
    });
    return request;
  }

  function rangeStart(last, count) {
    const [year, month, day] = last.split('-').map(Number);
    const monthLength = new Date(Date.UTC(year, month - count, 0)).getUTCDate();
    return new Date(Date.UTC(year, month - count - 1, Math.min(day, monthLength))).toISOString().slice(0, 10);
  }

  function ivBand(points) {
    if (points.length < 2) return null;
    const mean = points.reduce((sum, point) => sum + point.value, 0) / points.length;
    const sd = Math.sqrt(points.reduce((sum, point) => sum + (point.value - mean) ** 2, 0) / (points.length - 1));
    return {mean, sd, lower: mean - sd, upper: mean + sd};
  }

  function markPriceExtrema(canvas, plot, points, format) {
    const byYear = new Map();
    for (const point of points) {
      const year = point.quote.slice(0, 4);
      if (!byYear.has(year)) byYear.set(year, {high: point, low: point});
      const limits = byYear.get(year);
      if (point.value > limits.high.value) limits.high = point;
      if (point.value < limits.low.value) limits.low = point;
    }
    const ctx = canvas.getContext('2d');
    const boxes = [];
    ctx.save();
    ctx.font = '600 11px "Segoe UI", Arial, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (const {high, low} of byYear.values()) {
      for (const [point, title, color, offset] of [[high, 'High', '#236c51', -9], [low, 'Low', '#9a5143', 10]]) {
        const x = plot.forIndex(point.index), y = plot.forValue(point.value);
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        const label = title + ' ' + format(point.value);
        const width = ctx.measureText(label).width + 6;
        const left = Math.max(plot.left + 1, Math.min(plot.right - width, x - width / 2));
        const top = Math.max(plot.top + 1, Math.min(plot.bottom - 14, y + offset - 6));
        if (boxes.some(box => box.left < left + width && left < box.right && Math.abs(box.top - top) < 15)) continue;
        boxes.push({left, top, right: left + width});
        ctx.fillStyle = '#fffefa';
        ctx.fillRect(left, top, width, 13);
        ctx.fillStyle = color;
        ctx.fillText(label, left + 3, top + 6.5);
      }
    }
    ctx.restore();
  }

  function paint() {
    if (!dialog.open || !view) return;
    const {dates, closePoints, ivPoints, closes, band, iv, from} = view;
    const {usd, percent} = window.Accumulator3DDisplay;
    const to = dates.length - 1;
    const selection = {from, to, cursor, axis: months === 1 ? 'days' : months === 3 ? 'month' : months ? 'quarter' : 'year'};
    const chart = window.StocksBeta2Charts;
    const layout = {calendarGrid: true, axisGutter: 57};
    canvases[0].hidden = closePoints.length === 0;
    canvases[1].hidden = ivPoints.length === 0;
    ivEmpty.hidden = ivPoints.length !== 0;
    const pricePlot = closePoints.length && chart.drawPlot(canvases[0], [{points:closePoints, color:priceColor}], dates,
      selection, {...layout, priceFloor:100, formatAxis:usd});
    if (pricePlot) markPriceExtrema(canvases[0], pricePlot, closePoints, usd);
    const ivPlot = ivPoints.length && chart.drawPlot(canvases[1], [{points:ivPoints, color:ivColor}], dates,
      selection, {...layout, historicalBand:band, formatAxis:percent});
    view.axes = [pricePlot, ivPlot];
    const session = dates[cursor][2];
    reading.textContent = dateLabel.format(new Date(session)) +
      ' · Close ' + (closes.has(session) ? usd(closes.get(session)) : '—') +
      ' · 30-day IV ' + (iv.has(session) ? percent(iv.get(session)) : '—');
    bandLabel.textContent = band ?
      'Mean ' + percent(band.mean) + ' · ±1 SD ' + percent(band.lower) + '–' + percent(band.upper) +
        ' · ' + ivPoints.length + ' observations' : '';
  }

  function buildRange() {
    if (!dialog.open || !history) return;
    const closes = new Map(history.closes);
    const firstArchive = closes.keys().next().value;
    for (const [session, close] of prices) {
      if (!firstArchive || session >= firstArchive) closes.set(session, close);
    }
    const {iv} = history;
    const all = [...new Set([...closes.keys(), ...iv.keys()])].sort();
    const end = all.at(-1);
    if (!end || !window.StocksBeta2Charts) {
      plots.hidden = true;
      status.textContent = 'NVDA history is unavailable.';
      return;
    }
    const start = months ? rangeStart(end, months) : all[0];
    const from = Math.max(0, all.findIndex(session => session >= start));
    const points = values => all.slice(from).flatMap((quote, offset) =>
      values.has(quote) ? [{index: from + offset, quote, value: values.get(quote)}] : []);
    const closePoints = points(closes), ivPoints = points(iv);
    view = {dates: all.map(quote => [null, null, quote]), from, closes, iv, closePoints, ivPoints, band: ivBand(ivPoints)};
    cursor = ivPoints.at(-1)?.index ?? all.length - 1;
    status.textContent = closePoints.length ? '' : 'NVDA closing prices are unavailable in this range.';
    plots.hidden = false;
    paint();
  }

  window.Accumulator3DHistory = {
    load,
    setPrices(daily) {
      prices = datedValues(daily, 1);
      buildRange();
    }
  };
  async function openHistory() {
    dialog.showModal();
    if (!history) {
      status.textContent = 'Loading NVDA price and IV history…';
      history = await load();
    }
    buildRange();
  }
  document.getElementById('sn-iv-history-open').addEventListener('click', openHistory);
  ivInput.addEventListener('click', () => { if (!editingIv) openHistory(); });
  ivInput.addEventListener('input', () => { editingIv = true; });
  ivInput.addEventListener('blur', () => { editingIv = false; });
  document.getElementById('sn-iv-edit').addEventListener('click', () => {
    editingIv = true;
    ivInput.focus();
    ivInput.select();
  });
  dialog.querySelector('[data-history-close]').addEventListener('click', () => dialog.close());
  for (const button of rangeButtons) button.addEventListener('click', () => {
    months = Number(button.dataset.historyMonths);
    for (const option of rangeButtons) option.setAttribute('aria-pressed', String(button === option));
    buildRange();
  });
  for (const [i, canvas] of canvases.entries()) {
    function pointer(event) {
      const plot = view?.axes?.[i];
      if (!plot) return;
      const x = event.clientX - canvas.getBoundingClientRect().left;
      const {from, dates} = view;
      let left = from, right = dates.length - 1;
      while (left < right) {
        const mid = Math.floor((left + right) / 2);
        if (x > (plot.forIndex(mid) + plot.forIndex(mid + 1)) / 2) left = mid + 1;
        else right = mid;
      }
      if (cursor !== left) {
        cursor = left;
        paint();
      }
    }
    canvas.addEventListener('pointerdown', pointer);
    canvas.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') pointer(event); });
    canvas.addEventListener('keydown', event => {
      if (!view || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const end = view.dates.length - 1;
      if (event.key === 'Home') cursor = view.from;
      else if (event.key === 'End') cursor = end;
      else cursor = Math.max(view.from, Math.min(end, cursor + (event.key === 'ArrowLeft' ? -1 : 1)));
      paint();
    });
  }
  const resize = new ResizeObserver(paint);
  canvases.forEach(canvas => resize.observe(canvas));
  document.addEventListener('accumulator:3d-display', paint);
})();
