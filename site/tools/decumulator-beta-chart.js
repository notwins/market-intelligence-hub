(() => {
  'use strict';
  const fmt = DecumulatorFigures.wholeMoney;
  const axisFormat = new Intl.NumberFormat('en-SG', {notation: 'compact', maximumFractionDigits: 0});
  const tickFormat = new Intl.DateTimeFormat('en-SG', {timeZone: 'UTC', month: 'short', year: '2-digit'});
  const date = iso => Date.parse(iso + 'T00:00:00Z');

  function mount(frame, label, compact, onChange, onInspect) {
    frame.innerHTML = `<canvas class="axis" aria-hidden="true"></canvas><div class="ec-scroll" tabindex="0" aria-label="${label}"><div class="ec-content"><canvas role="img" aria-label="NVDA close and hypothetical decumulator path in US dollars"></canvas><div class="ec-dots"></div></div></div>`;
    const scroll = frame.querySelector('.ec-scroll');
    const axis = frame.querySelector('.axis');
    const canvas = scroll.querySelector('canvas');
    const dots = scroll.querySelector('.ec-dots');
    let state = null;
    let layout = null;
    let gesture = null;
    let lastDrag = null;
    let cachedWidth = 0;

    function surface(element, width, height) {
      const px = Math.min(devicePixelRatio || 1, 2);
      element.style.width = width + 'px';
      element.style.height = height + 'px';
      element.width = Math.round(width * px);
      element.height = Math.round(height * px);
      const ctx = element.getContext('2d');
      ctx.scale(px, px);
      ctx.font = '12px system-ui';
      return ctx;
    }

    function line(ctx, points, colour, width = 1, dash = []) {
      if (points.length < 2) return;
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    function jump(where) {
      if (!layout) return;
      scroll.scrollLeft = {history: 0, start: Math.max(0, layout.start - 25), end: scroll.scrollWidth}[where] ?? 0;
    }

    function draw() {
      if (!state || !scroll.clientWidth) return;
      const {market, spot, values, result} = state;
      const {closes, monthEnds, strike, ko, exitDay, koDay} = result;
      const width = scroll.clientWidth;
      const height = compact ? 277 : 346;
      const start = market.length > 1 ? Math.max(250, width * .55, (date(market.at(-1)[0]) - date(market[0][0])) / 86400000 * .48) : 24;
      const scenarioWidth = Math.max(width - 48, monthEnds.length * (compact ? 57 : 72));
      const end = start + scenarioWidth;
      const scale = [Math.max(0, ...closes), spot, strike, ko, ...market.map(p => p[1]), ...values];
      const smallest = Math.min(spot, strike, ko, ...closes, ...market.map(p => p[1]), ...values);
      const largest = Math.max(...scale);
      const pad = Math.max(.05, (largest - smallest) * .12);
      const low = Math.max(0, smallest - pad);
      const high = largest + pad;
      const top = 20;
      const bottom = height - 31;
      const y = v => bottom - (bottom - top) * (v - low) / (high - low);
      const x = day => start + scenarioWidth * day / closes.length;
      layout = {start, y, x, span: high - low, height: bottom - top, historicalX: null};

      const palette = getComputedStyle(document.body);
      const colour = name => palette.getPropertyValue(name).trim();
      const ctx = surface(canvas, Math.ceil(end + 21), height);
      const a = surface(axis, frame.clientWidth <= 740 ? 51 : 62, height);
      ctx.fillStyle = colour('--beta-ko');
      if (exitDay < closes.length) ctx.fillRect(x(exitDay), top, end - x(exitDay), bottom - top);
      ctx.textAlign = 'center';
      a.textAlign = 'right';
      a.fillStyle = colour('--muted');
      a.fillText('USD', axis.clientWidth - 5, 13);
      for (let i = 0; i <= 4; i++) {
        const level = low + (high - low) * i / 4;
        line(ctx, [[0, y(level)], [end, y(level)]], colour('--line'));
        const tick = level >= 1000 && (high - low) >= 4000
          ? axisFormat.format(level) : Number(level.toFixed(high - low < 4 ? 2 : 0)).toLocaleString('en-US');
        a.fillText(tick, axis.clientWidth - 5, y(level) + 4);
      }
      ctx.fillStyle = colour('--muted');

      if (market.length > 1) {
        const first = date(market[0][0]);
        const span = date(market.at(-1)[0]) - first || 1;
        const hx = iso => 12 + (start - 31) * (date(iso) - first) / span;
        layout.historicalX = hx;
        line(ctx, market.map(([iso, value]) => [hx(iso), y(value)]), colour('--beta-history'), 1.6);
        let lastTick = -60;
        for (const [iso] of market) {
          const px = hx(iso);
          if (px - lastTick < 76 || start - px < 32) continue;
          ctx.fillText(tickFormat.format(date(iso)), Math.max(27, px), bottom + 18);
          lastTick = px;
        }
      }
      line(ctx, [[start, y(strike)], [end, y(strike)]], colour('--beta-tertiary'), 2, [7, 5]);
      line(ctx, [[start, y(ko)], [end, y(ko)]], colour('--lav'), 2, [2, 5]);
      line(ctx, [[start, top], [start, bottom]], colour('--beta-hero-edge'), 1, [3, 4]);
      const future = [[start, y(spot)], ...closes.map((value, i) => [x(i + 1), y(value)])];
      line(ctx, future.slice(0, exitDay + 1), colour('--beta-secondary'), 2.4);
      if (exitDay < closes.length) line(ctx, future.slice(exitDay), colour('--beta-history'), 1.7, [3, 4]);
      ctx.fillText('Start', start, bottom + 18);
      if (koDay) {
        ctx.fillStyle = colour('--lav');
        ctx.beginPath();
        ctx.arc(x(koDay), y(closes[koDay - 1]), 5, 0, 2 * Math.PI);
        ctx.fill();
      }

      if (dots.children.length !== monthEnds.length) {
        dots.innerHTML = monthEnds.map((_, i) => `<button class="ec-dot" type="button" data-month="${i}"></button>`).join('');
      }
      for (const [i, day] of monthEnds.entries()) {
        const button = dots.children[i];
        const value = values[i];
        const dx = x(day);
        const dy = y(value);
        button.style.left = dx + 'px';
        button.style.top = dy + 'px';
        button.setAttribute('aria-label', 'Month ' + (i + 1) + ' · ' + AccumulatorFormat.price(value) + ' · View exact value or use up/down to edit');
        button.setAttribute('aria-haspopup', 'dialog');
        button.title = 'Month ' + (i + 1) + ' · ' + fmt(value);
        ctx.fillStyle = colour('--muted');
        ctx.fillText('M' + (i + 1), dx, bottom + 18);
        if (scenarioWidth / monthEnds.length >= 70) ctx.fillText(fmt(value), dx, dy < 39 ? dy + 25 : dy - 13);
      }
    }

    dots.addEventListener('pointerdown', event => {
      const button = event.target.closest('button');
      if (!button || event.button !== 0 || !layout || !state) return;
      const month = +button.dataset.month;
      lastDrag = null;
      gesture = {month, startY: event.clientY, value: state.values[month], going: state.values[month],
        y: layout.y, unit: layout.span / layout.height, moved: false};
      button.setPointerCapture(event.pointerId);
    });
    dots.addEventListener('pointermove', event => {
      if (!gesture) return;
      const change = event.clientY - gesture.startY;
      if (Math.abs(change) >= 4) gesture.moved = true;
      if (!gesture.moved) return;
      gesture.going = Math.max(0, Math.min(1000000, gesture.value - change * gesture.unit));
      dots.children[gesture.month].style.top = gesture.y(gesture.going) + 'px';
    });
    dots.addEventListener('pointerup', () => {
      if (!gesture) return;
      const {month, going, moved} = gesture;
      gesture = null;
      if (moved) {
        lastDrag = month;
        onChange(month, going);
      }
    });
    dots.addEventListener('pointercancel', () => { gesture = null; draw(); });
    dots.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || !state) return;
      const month = +button.dataset.month;
      if (lastDrag === month && event.detail > 0) {
        lastDrag = null;
        event.stopPropagation();
        return;
      }
      onInspect({month: month + 1, price: state.values[month]}, button);
    });
    canvas.addEventListener('click', event => {
      if (!layout || !state) return;
      const px = event.clientX - canvas.getBoundingClientRect().left;
      if (px < layout.start && layout.historicalX) {
        const {market} = state;
        const point = market.reduce((nearest, current) =>
          Math.abs(layout.historicalX(current[0]) - px) < Math.abs(layout.historicalX(nearest[0]) - px) ? current : nearest);
        onInspect({date:point[0], price:point[1]}, scroll);
      } else {
        const day = Math.max(0, Math.min(state.result.closes.length, Math.round((px - layout.start) / (layout.x(1) - layout.start))));
        onInspect({day, price:day ? state.result.closes[day - 1] : state.spot}, scroll);
      }
    });
    dots.addEventListener('keydown', event => {
      const button = event.target.closest('button');
      if (!button || !['ArrowUp', 'ArrowDown'].includes(event.key) || !state) return;
      event.preventDefault();
      const month = +button.dataset.month;
      onChange(month, Math.max(0, Math.min(1000000, state.values[month] +
        (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 10 : 1))));
    });
    new ResizeObserver(() => {
      if (scroll.clientWidth === cachedWidth) return;
      cachedWidth = scroll.clientWidth;
      draw();
    }).observe(scroll);

    return {
      update(next, toStart = false) {
        state = next;
        frame.hidden = !next;
        if (!next) return;
        draw();
        if (toStart) jump('start');
      },
      jump
    };
  }

  window.DecumulatorChart = {mount};
})();
