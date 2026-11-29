(() => {
  'use strict';

  const $ = name => document.getElementById('gld-beta-' + name);
  const model = GldBetaPriceModel;
  const tickMoney = new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1});
  const usd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
  const pct = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 1});
  const dollars = value => usd.format(value);

  function shape(name, attrs, text) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  const line = (x1, x2, y1, y2, cls) => shape('line', {x1, x2, y1, y2, class: cls});
  const text = (x, y, value, cls, anchor = 'start') => shape('text', {x, y, class: cls, 'text-anchor': anchor}, value);
  const points = pairs => pairs.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');

  function historyWindow(history, date, years) {
    if (!date || !years) return [];
    const cutoff = new Date(`${date}T00:00:00Z`);
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
    const start = cutoff.toISOString().slice(0, 10);
    const window = history.filter(row => row.date >= start && row.date <= date);
    if (years === 1) return window;
    const months = new Map();
    for (const row of window) months.set(row.date.slice(0, 7), row);
    // Keep the endpoints even when the first or last calendar month is incomplete.
    return [...new Set([window[0], ...months.values()])].filter(Boolean);
  }

  function displayPath({spot, closes, replay}, active) {
    let daily = [];
    if (replay) daily = model.dailyPoints(replay.observations.map(row => row.close), replay.monthEnds);
    else if (active) daily = model.dailyPoints(active.daily, active.outcome.monthEnds);
    const remaining = closes.map((price, i) => [i + 1, price]).filter(([month]) => month > (daily.at(-1)?.[0] ?? 0));
    return [[0, spot], ...daily, ...remaining];
  }

  function mount({getHistory, getQuote, refresh}) {
    const axis = $('price-axis'), frame = $('price-scroll');
    const years = $('chart-years'), band = $('chart-cone');
    let pending = 'history', layout, cache;

    function redrawAtHistory() {
      pending = years.value === '0' ? 'trade' : 'history';
      refresh();
    }

    years.addEventListener('change', redrawAtHistory);
    band.addEventListener('change', refresh);
    $('chart-jump').addEventListener('click', event => {
      const mode = event.target.closest('button[data-gld-jump]')?.dataset.gldJump;
      if (mode && layout) jump(mode);
    });

    function jump(mode) {
      const {trade, end} = layout;
      frame.scrollLeft = mode === 'history' ? 0 : mode === 'trade' ? trade - 14 : end;
    }

    function clear(svg) {
      svg.replaceChildren();
      axis.replaceChildren();
      layout = undefined;
      $('chart-ko-summary').hidden = true;
      $('chart-after-ko').hidden = true;
      $('chart-band-key').hidden = true;
      $('chart-history-key').hidden = true;
      $('chart-levels').hidden = true;
      $('chart-history-jump').disabled = true;
      band.disabled = true;
      $('chart-inspect-note').textContent = '';
      $('chart-source').textContent = '';
    }

    function draw(svg, state) {
      const {spot, closes, replay, ranked, month, frozen} = state;
      const history = getHistory();
      const last = history.at(-1);
      const yearCount = Number(years.value);
      const asOf = replay?.first.date ?? last?.date;
      if (!cache || cache.history !== history || cache.date !== asOf || cache.years !== yearCount) {
        cache = {history, date: asOf, years: yearCount, window: historyWindow(history, asOf, yearCount),
          volatility: cache?.history === history ? cache.volatility : model.volatility(history)};
      }
      const past = cache.window;
      const risk = cache.volatility;
      band.disabled = Boolean(replay) || !risk;
      const showCone = band.checked && !band.disabled;
      const active = ranked.find(run => run.quote.id === getQuote()) ?? ranked[0];
      const outcome = active?.outcome;
      const path = displayPath(state, active);
      const koDay = outcome?.koDay ?? 0;
      const termination = koDay || outcome?.days || 0;
      const split = termination ? path[termination] : null;
      const afterKo = koDay > 0 && path.at(-1)[0] > split[0];
      const afterExit = split && split[0] < 12;
      const range = [...past.map(row => row.close), ...path.map(point => point[1])];
      if (outcome) range.push(outcome.strike, outcome.ko);
      if (showCone) range.push(...model.cone(spot, risk.annualised, 12));
      const low = Math.min(...range), high = Math.max(...range);
      const gap = Math.max(high - low, spot * .12);
      const inset = Math.max(0, (gap - (high - low)) / 2);
      const min = frozen?.min ?? Math.max(0, low - inset - gap * .10);
      const max = frozen?.max ?? high + inset + gap * .12;
      const viewport = frame.clientWidth;
      const height = viewport < 420 ? 274 : 322;
      const top = 28, bottom = height - 36;
      const start = 14;
      const pastWidth = Math.max(134, Math.min(242, Math.round(viewport * .23)));
      const trade = past.length ? start + pastWidth + 28 : 25;
      const step = Math.max(viewport < 420 ? 47 : 52, (viewport - trade - 21) / 12);
      const x = m => trade + m * step;
      const end = x(12);
      const width = Math.ceil(end + 21);
      const y = v => bottom - (bottom - top) * (v - min) / (max - min);
      axis.setAttribute('viewBox', `0 0 55 ${height}`);
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svg.style.width = `${width}px`;
      svg.style.height = axis.style.height = `${height}px`;

      const labels = [text(49, 16, 'USD', 'gld-beta-axis-label', 'end')];
      const drawing = [];
      if (afterKo) drawing.push(shape('rect', {x: x(split[0]), y: top, width: end - x(split[0]),
        height: bottom - top, class: 'gld-beta-chart-after'}));
      for (let i = 0; i <= 4; i++) {
        const value = min + (max - min) * i / 4;
        labels.push(text(49, y(value) + 4, tickMoney.format(value), '', 'end'));
        drawing.push(line(0, width, y(value), y(value), 'gld-chart-rule'));
      }
      if (past.length) {
        const firstDate = Date.parse(past[0].date);
        const duration = Date.parse(past.at(-1).date) - firstDate || 1;
        const hx = day => start + (Date.parse(day) - firstDate) / duration * pastWidth;
        const historical = shape('polyline', {points: points(past.map(row => [hx(row.date), y(row.close)])), class: 'gld-beta-chart-history'});
        historical.append(shape('title', {}, `GLD recorded closes through ${past.at(-1).date}`));
        drawing.push(text(start, 17, 'GLD HISTORY', 'gld-beta-history-label'), historical,
          text(start, bottom + 20, past[0].date.slice(0, 7), 'gld-beta-axis-label'));
        if (past.length > 1) drawing.push(text(trade - 28, bottom + 20, past.at(-1).date.slice(0, 7), 'gld-beta-axis-label', 'end'));
      }
      drawing.push(line(trade, trade, top - 4, bottom, 'gld-chart-cursor'),
        text(trade + 6, 17, replay ? 'RECORDED GLD REPLAY' : 'SIMULATED GLD CLOSES', 'gld-beta-path-label'));
      if (showCone) {
        const upper = [], lower = [];
        for (let m = 0; m <= 12; m += .25) {
          const [lo, hi] = model.cone(spot, risk.annualised, m);
          upper.push([x(m), y(hi)]);
          lower.push([x(m), y(lo)]);
        }
        drawing.push(shape('polygon', {points: points(upper.concat(lower.reverse())), class: 'gld-beta-chart-cone'}));
      }
      if (outcome) {
        for (const [label, value, cls] of [['Strike', outcome.strike, 'gld-beta-chart-strike'], ['Knock-out', outcome.ko, 'gld-beta-chart-ko']]) {
          const guide = line(trade, end, y(value), y(value), cls);
          guide.append(shape('title', {}, `${active.quote.id} · ${label} ${dollars(value)}`));
          drawing.push(guide);
        }
      }
      const poly = (pairs, cls) => shape('polyline', {points: points(pairs.map(([m, v]) => [x(m), y(v)])), class: cls});
      drawing.push(line(x(month), x(month), top, bottom, 'gld-chart-cursor'));
      drawing.push(poly(afterExit ? path.slice(0, termination + 1) : path, 'gld-beta-chart-path'));
      if (afterExit) drawing.push(poly(path.slice(termination), 'gld-beta-chart-carried'));
      if (koDay) {
        const px = x(split[0]), py = y(split[1]);
        const dot = shape('circle', {cx: px, cy: py, r: 5, class: 'gld-beta-chart-ko-dot'});
        dot.append(shape('title', {}, `Knock-out on fixing ${koDay} at ${dollars(outcome.exit.price)}`));
        drawing.push(line(px, px, top, bottom, 'gld-beta-chart-ko'), dot,
          text(px + 6, Math.min(bottom - 6, py + 19), `KO day ${koDay}`, 'gld-beta-ko-label'));
      }
      drawing.push(text(trade, bottom + 20, 'Trade', 'gld-beta-axis-label', 'middle'));
      for (const [i, price] of closes.entries()) {
        const m = i + 1, cx = x(m), cy = y(price);
        const handle = shape('circle', {cx, cy, r: 13, fill: 'transparent', 'data-month': m, 'data-editable': String(!replay)});
        handle.append(shape('title', {}, `Month ${m} · ${dollars(price)}`));
        drawing.push(handle, shape('circle', {cx, cy, r: m === month ? 5 : 3.4,
          class: m === month ? 'gld-beta-chart-dot active' : 'gld-beta-chart-dot', 'pointer-events': 'none'}),
        text(cx, bottom + 20, 'M' + m, 'gld-beta-axis-label', 'middle'));
      }
      axis.replaceChildren(...labels);
      svg.replaceChildren(...drawing);
      layout = {trade, end};
      if (pending) { jump(pending); pending = undefined; }

      $('chart-history-key').hidden = !past.length;
      $('chart-history-jump').disabled = !past.length;
      $('chart-path-key').textContent = replay ? 'Recorded replay' : 'Simulated GLD · drag a monthly dot';
      $('chart-levels').hidden = !outcome;
      $('chart-band-key').hidden = !showCone;
      $('chart-after-ko').hidden = !afterKo;
      const koDate = replay?.observations[koDay - 1]?.date;
      $('chart-ko-summary').hidden = !koDay;
      const status = koDay ? `${active.quote.id} · Knock-out ${koDate ?? 'on day ' + koDay} · ${dollars(outcome.exit.price)} · ${dollars(outcome.exit.refunded)} cash refunded` : '';
      if ($('chart-ko-summary').textContent !== status) $('chart-ko-summary').textContent = status;
      const opening = `Trade starts at ${dollars(spot)}.`;
      $('chart-inspect-note').textContent = outcome ? `${active.quote.id} · ${active.quote.months}M · Strike ${dollars(outcome.strike)} · Knock-out ${dollars(outcome.ko)}. ${opening}` : opening;
      const source = last ? `GLD history through ${asOf} · Gold History daily closes.` : 'GLD history is unavailable.';
      const coneNote = replay ? 'Replay uses recorded prices.' : risk ?
        `Cone uses ${risk.sessions} daily returns through ${risk.date} (${pct.format(risk.annualised)} annualised volatility).` : 'The cone needs at least 60 daily returns.';
      $('chart-source').textContent = `${source} ${coneNote}`;
      return {min, max, monthAt: px => px < trade ? null : Math.max(1, Math.min(12, Math.round((px - trade) / step))),
        priceAt: py => Math.round(100 * Math.max(0, Math.min(1000000, max - (py - top) * (max - min) / (bottom - top)))) / 100};
    }

    return {draw, clear, resizeTarget: frame};
  }

  window.GldBetaPriceChart = {mount};
})();
