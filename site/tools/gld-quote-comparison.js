(() => {
  'use strict';

  const $ = name => document.getElementById('gld-compare-' + name);
  const model = GldQuoteComparisonModel;
  const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
  const compact = new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1});
  const funding = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0});
  const colors = ['#09666d', '#9c481f', '#47449e', '#246b3c', '#9d3568', '#81580c', '#315895', '#526474'];
  const dashes = ['none', '7 4', '2 4', '9 3 2 3'];
  const presets = {
    flat: [0, 0, 0, 0, 0], rally: [0, 0.13, 0.16, 0.19, 0.23],
    recovery: [0, -0.18, -0.10, 0.04, 0.13], fall: [0, -0.06, -0.12, -0.18, -0.24]
  };
  const month = () => $('month').valueAsNumber;
  const money = value => dollars.format(value);
  function signed(value, metric) {
    if (metric !== 'rate') return (value > 0 ? '+' : '') + money(value);
    const displayed = Number(value.toFixed(2));
    return (displayed > 0 ? '+' : '') + displayed.toFixed(2) + '%';
  }
  const quoteCode = quote => quote.id;
  const quoteTerms = quote => `${quote.months}M · ${quote.strike}% strike · ${quote.ko}% KO · ${quote.guarantee}M guaranteed`;
  const quoteKey = quote => [quote.months, quote.days, quote.strike, quote.ko, quote.guarantee].join('/');
  const rounded = value => Math.round(value * 100) / 100;
  const clampPrice = value => rounded(Math.max(0, Math.min(1000000, value)));

  function node(tag, label, className) {
    const el = document.createElement(tag);
    if (label !== undefined) el.textContent = label;
    if (className) el.className = className;
    return el;
  }

  function svgNode(tag, attributes, label) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    if (label !== undefined) el.textContent = label;
    return el;
  }

  function pathCloses(spot, preset, overrides = new Map()) {
    return Array.from({length: 12}, (_, i) => {
      if (preset.length === 12) return overrides.get(i + 1) ?? clampPrice(spot * preset[i] / 100);
      const m = i + 1, left = Math.min(3, Math.floor(m / 3)), t = m / 3 - left;
      return overrides.get(m) ?? clampPrice(spot * (1 + preset[left] + t * (preset[left + 1] - preset[left])));
    });
  }

  function chart(svg, lines, selectedMonth, {isPrice = false, frozen, format, editable = isPrice}) {
    const width = Math.max(220, svg.clientWidth), height = isPrice ? 230 : 190;
    const narrow = width < 480;
    const left = narrow ? 57 : 76, right = width - 15, top = 15, bottom = height - 32;
    const values = lines.flatMap(line => line.values);
    const low = Math.min(...values), high = Math.max(...values);
    const span = Math.max(high - low, isPrice ? Math.max(high * .16, .01) : 1);
    const center = (low + high) / 2;
    const min = frozen?.min ?? (isPrice ? Math.max(0, center - span * .65) : center - span * .58);
    const max = frozen?.max ?? center + span * (isPrice ? .65 : .58);
    const x = m => left + m * (right - left) / 12;
    const y = value => bottom - (bottom - top) * (value - min) / (max - min);
    const content = [];
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const ticks = Array.from({length: 5}, (_, i) => min + i * (max - min) / 4);
    for (const value of ticks) {
      content.push(svgNode('line', {x1: left, x2: right, y1: y(value), y2: y(value), class: 'gld-chart-rule'}));
      content.push(svgNode('text', {x: left - 6, y: y(value) + 4, 'text-anchor': 'end'}, format(value)));
    }
    if (!isPrice && min < 0 && max > 0) {
      content.push(svgNode('line', {x1: left, x2: right, y1: y(0), y2: y(0), class: 'gld-chart-zero'}));
    }
    const monthTicks = narrow ? [0, 3, 6, 9, 12] : [0, 2, 4, 6, 8, 10, 12];
    for (const m of monthTicks) {
      content.push(svgNode('text', {x: x(m), y: bottom + 20, 'text-anchor': 'middle'}, m ? 'M' + m : 'Trade'));
    }
    content.push(svgNode('line', {x1: x(selectedMonth), x2: x(selectedMonth), y1: top, y2: bottom, class: 'gld-chart-cursor'}));
    for (const line of lines) {
      content.push(svgNode('polyline', {points: line.values.map((value, m) => `${x(m)},${y(value)}`).join(' '),
        fill: 'none', stroke: line.color, 'stroke-width': isPrice ? 2.7 : 1.9, 'stroke-dasharray': line.dash || 'none'}));
      const markers = isPrice ? line.values.keys() : [selectedMonth];
      for (const m of markers) {
        const active = m === selectedMonth;
        if (isPrice && m > 0) content.push(svgNode('circle', {cx: x(m), cy: y(line.values[m]), r: 13, fill: 'transparent',
          'data-month': m, 'data-editable': String(editable)}));
        content.push(svgNode('circle', {cx: x(m), cy: y(line.values[m]), r: active ? 5.4 : 3.3,
          fill: active ? line.color : '#fff', stroke: line.color, 'stroke-width': 2, 'pointer-events': 'none'}));
      }
    }
    svg.replaceChildren(...content);
    return {min, max, monthAt: px => Math.max(1, Math.min(12, Math.round((px - left) * 12 / (right - left)))),
      priceAt: px => clampPrice(max - (px - top) * (max - min) / (bottom - top))};
  }

  function table(caption, headings) {
    const result = node('table');
    result.createCaption().textContent = caption;
    const head = result.createTHead().insertRow();
    for (const heading of headings) {
      const th = node('th');
      th.scope = 'col';
      th.append(heading);
      head.append(th);
    }
    return {table: result, body: result.createTBody()};
  }

  function quoteCell(row, quote) {
    const name = node('th');
    name.scope = 'row';
    const swatch = svgNode('svg', {class: 'gld-quote-swatch', width: 16, height: 8, 'aria-hidden': 'true'});
    swatch.append(svgNode('line', {x1: 0, y1: 4, x2: 16, y2: 4, stroke: quote.color, 'stroke-width': 3, 'stroke-dasharray': quote.dash}));
    name.append(swatch, node('strong', quoteCode(quote)), node('small', quoteTerms(quote)));
    row.append(name);
  }

  function mount(readTerms, {onUpdate, priceView, scenarioPaths} = {}) {
    const priceChart = $('price-chart'), pnlChart = $('pnl-chart');
    const overrides = new Map(), selected = new Set();
    const availablePaths = {...presets, ...scenarioPaths};
    const startingPreset = $('preset').value;
    let preset = Object.hasOwn(availablePaths, startingPreset) ? startingPreset : 'flat';
    $('preset').value = preset;
    let quotes = [], customCount = 0, pricingStatus = 'Loading saved quotes…';
    let priceScale, pnlScale, drag, frame, replay, replayError;

    function schedule() {
      if (frame === undefined) frame = requestAnimationFrame(() => { frame = undefined; render(); });
    }

    function setMonth(value) {
      $('month').value = value;
      schedule();
    }

    function setClose(value) {
      overrides.set(month(), value);
      $('preset').value = 'custom';
      if ($('close').valueAsNumber !== value) $('close').value = value;
      schedule();
    }

    function setPreset(value) {
      preset = value;
      $('preset').value = value;
      overrides.clear();
      schedule();
    }

    function pickerState() {
      $('selection').textContent = `Choose quotes · ${selected.size} selected`;
      $('all').disabled = selected.size === quotes.length;
      $('clear').disabled = !selected.size;
    }

    function renderPicker() {
      const groups = new Map();
      for (const quote of quotes) {
        const key = quote.source;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(quote);
      }
      $('quotes').replaceChildren();
      if (pricingStatus) $('quotes').append(node('p', pricingStatus, 'hint'));
      for (const [source, entries] of groups) {
        const group = node('fieldset');
        const options = node('div', undefined, 'gld-quote-options');
        group.append(node('legend', source), options);
        for (const quote of entries) {
          const label = node('label', undefined, 'gld-quote-option');
          const input = node('input');
          Object.assign(input, {type: 'checkbox', checked: selected.has(quote.id)});
          input.dataset.quote = quote.id;
          input.addEventListener('change', () => {
            if (input.checked) selected.add(quote.id);
            else selected.delete(quote.id);
            pickerState();
            schedule();
          });
          const caption = node('span');
          caption.append(node('strong', quoteCode(quote)), node('small', quoteTerms(quote)));
          label.append(input, caption);
          options.append(label);
        }
        $('quotes').append(group);
      }
      pickerState();
    }

    function makeQuote(row, id, source, index) {
      const group = Math.floor(index / colors.length);
      return {...row, id, source, color: colors[(index + 3 * group) % colors.length], dash: dashes[group % dashes.length]};
    }

    function chooseQuote(row) {
      let quote = quotes.find(candidate => quoteKey(candidate) === quoteKey(row));
      if (!quote) {
        quote = makeQuote(row, 'Custom ' + ++customCount, 'Terms added from the calculator', quotes.length);
        quotes.push(quote);
      }
      selected.add(quote.id);
      return quote;
    }

    function setPricing(pricing) {
      const date = pricing?.addedDate ?? pricing?.requestDate;
      const source = `${pricing?.issuer ?? 'Saved GLD quotes'} · ${date}`;
      const priced = pricing?.rows.filter(row => row.strike != null) ?? [];
      const saved = priced.map((row, i) => makeQuote(row, 'Q' + String(i + 1).padStart(2, '0'), source, i));
      // Start with different tenors and barriers so the scenario shows contrasting payoffs.
      const examples = [[6, 105], [9, 110], [12, 120]];
      for (const [months, ko] of examples) {
        const quote = saved.find(q => q.months === months && q.ko === ko) ?? saved.find(q => q.months === months);
        if (quote) selected.add(quote.id);
      }
      if (!selected.size && saved.length) selected.add(saved[0].id);
      quotes = [...saved, ...quotes];
      pricingStatus = saved.length ? '' : 'Saved quotes are unavailable. You can add terms from the calculator below.';
      renderPicker();
      schedule();
    }

    function addQuote() {
      try {
        const row = readTerms();
        const quote = chooseQuote(row);
        $('add-status').textContent = `${quote.id} selected for comparison.`;
        renderPicker();
        schedule();
      } catch (error) {
        $('add-status').textContent = error.message;
      }
    }

    function bestMessage(ranked, markMonth, close, metric) {
      const best = ranked.filter(row => row.score === ranked[0].score);
      const value = signed(best[0].mark[metric], metric);
      if (ranked.length === 1) return `Month ${markMonth} · ${money(close)} · ${best[0].quote.id} ${value}`;
      if (best.length === ranked.length) return `Month ${markMonth} · ${money(close)} · All selected quotes tie at ${value}`;
      const names = best.map(row => row.quote.id).join(', ');
      return `Month ${markMonth} · ${money(close)} · ${names} ${best.length === 1 ? 'leads' : 'tie for the lead'} at ${value}`;
    }

    function renderRankings(ranked, markMonth, metric) {
      const byReturn = metric === 'rate';
      const {table: ranking, body} = table(`Month ${markMonth} quote rankings`,
        ['Quote', ...(byReturn ? ['Return', 'P&L (USD)'] : ['P&L (USD)', 'Return']), 'Status', 'Shares', 'Funding']);
      const showLeaders = ranked.some(run => run.score !== ranked[0].score);
      for (const {quote, outcome, mark, score} of ranked) {
        const row = body.insertRow();
        quoteCell(row, quote);
        if (showLeaders && score === ranked[0].score) row.className = 'gld-best';
        const status = mark.knockedOut ? `KO M${outcome.koMonth} · day ${outcome.koDay}` :
          mark.matured ? `Matured M${quote.months}` : 'Accruing';
        const profit = signed(mark.profit, 'profit'), rate = signed(mark.rate, 'rate');
        for (const value of [...(byReturn ? [rate, profit] : [profit, rate]), status,
          mark.shares.toLocaleString('en-US'), funding.format(outcome.payment)]) row.insertCell().textContent = value;
      }
      $('rankings').replaceChildren(ranking);
    }

    function renderSensitivity(ranked, spot, capital, closes, markMonth, metric) {
      const close = closes[markMonth - 1];
      const cases = model.alternatives(spot, close).map(alternate => {
        if (alternate === close) return {alternate, ranked};
        const changed = [...closes];
        changed[markMonth - 1] = alternate;
        const runs = ranked.map(({quote}) => model.simulate(quote, spot, capital, changed));
        return {alternate, ranked: model.rank(runs, markMonth, metric)};
      });
      const column = ({alternate}) => {
        const button = node('button', money(alternate));
        button.type = 'button';
        button.dataset.close = alternate;
        button.setAttribute('aria-label', `Set month ${markMonth} close to ${money(alternate)}`);
        button.setAttribute('aria-pressed', String(alternate === close));
        return button;
      };
      const {table: grid, body} = table(`Month ${markMonth} · ${metric === 'rate' ? 'Return on funding (%)' : 'P&L (USD)'}`,
        ['Quote', ...cases.map(column)]);
      for (const {quote} of ranked) {
        const row = body.insertRow();
        quoteCell(row, quote);
        for (const scenario of cases) {
          const run = scenario.ranked.find(item => item.quote === quote);
          const cell = row.insertCell();
          cell.textContent = signed(run.mark[metric], metric);
          if (run.score === scenario.ranked[0].score && run.score !== scenario.ranked.at(-1).score) {
            cell.className = 'gld-best';
            cell.append(node('small', 'Highest'));
          }
        }
      }
      $('sensitivity-note').textContent = `These scenarios vary the Month ${markMonth} close by 5% and 10% of the starting price in either direction, within the input limits. Earlier monthly closes stay fixed. Select a column price to apply it.`;
      const keepFocus = $('grid').contains(document.activeElement) && document.activeElement.matches('button[data-close]');
      $('grid').replaceChildren(grid);
      if (keepFocus) grid.querySelector('button[aria-pressed=true]')?.focus({preventScroll: true});
    }

    function render() {
      const spot = replay?.first.close ?? $('spot').valueAsNumber, capital = $('capital').valueAsNumber, markMonth = month();
      const date = replay?.marks[markMonth - 1].date;
      $('month-label').textContent = date ? `Valuation month · ${markMonth} · ${date}` : `Valuation month · ${markMonth} of 12`;
      $('month').setAttribute('aria-valuetext', `Month ${markMonth}${date ? ' · ' + date : ''}`);
      $('results').hidden = true;

      function empty(message, clearPrice = false) {
        $('leader').textContent = message;
        if (clearPrice) {
          if (priceView) priceView.clear(priceChart);
          else priceChart.replaceChildren();
          priceScale = undefined;
        }
        onUpdate?.(null);
      }

      if (replayError) return empty(replayError, true);
      if ((!replay && !$('spot').checkValidity()) || !(spot > 0)) {
        return empty('Enter a valid starting GLD price to plot the path.', true);
      }
      const closes = replay ? replay.marks.map(row => row.close) : pathCloses(spot, availablePaths[preset], overrides);
      const close = closes[markMonth - 1];
      if (document.activeElement !== $('close') || !$('close').matches(':invalid')) {
        if ($('close').valueAsNumber !== close) $('close').value = close;
      }
      const drawPrice = (ranked = []) => {
        priceScale = priceView ? priceView.draw(priceChart, {spot, closes, month: markMonth, replay, ranked, frozen: drag?.scale}) :
          chart(priceChart, [{values: [spot, ...closes], color: '#826326'}], markMonth,
            {isPrice: true, editable: !replay, frozen: drag?.scale, format: n => '$' + compact.format(n)});
      };
      if (!$('capital').checkValidity() || !(capital > 0)) {
        drawPrice();
        return empty('Enter valid target capital to compare quotes.');
      }
      if (!selected.size) {
        drawPrice();
        return empty('Select quotes to compare their P&L.');
      }
      const metric = $('metric').value;
      try {
        const runs = quotes.filter(q => selected.has(q.id)).map(quote => model.simulate(quote, spot, capital, closes, replay));
        const ranked = model.rank(runs, markMonth, metric);
        drawPrice(ranked);
        $('results').hidden = false;
        $('leader').textContent = bestMessage(ranked, markMonth, close, metric);
        $('pnl-title').textContent = metric === 'rate' ? 'Return on funding over time' : 'P&L over time';
        const lines = runs.map(({quote, series}) => ({...quote, values: [0, ...series.map(mark => mark[metric])]}));
        pnlScale = chart(pnlChart, lines, markMonth, {format: n => metric === 'rate' ? compact.format(n) + '%' : '$' + compact.format(n)});
        renderRankings(ranked, markMonth, metric);
        $('grid').parentElement.hidden = Boolean(replay);
        if (!replay) renderSensitivity(ranked, spot, capital, closes, markMonth, metric);
        onUpdate?.({ranked, spot, capital, closes, month: markMonth, replay});
      } catch (error) {
        $('results').hidden = true;
        drawPrice();
        empty(error.message);
      }
    }

    $('spot').addEventListener('input', schedule);
    $('capital').addEventListener('input', schedule);
    $('metric').addEventListener('change', schedule);
    $('month').addEventListener('input', schedule);
    $('close').addEventListener('input', () => {
      if ($('close').value && $('close').checkValidity()) setClose($('close').valueAsNumber);
    });
    $('close').addEventListener('blur', schedule);
    $('preset').addEventListener('change', () => setPreset($('preset').value));
    $('reset').addEventListener('click', () => setPreset('flat'));
    for (const name of ['all', 'clear']) {
      $(name).addEventListener('click', () => {
        selected.clear();
        if (name === 'all') for (const q of quotes) selected.add(q.id);
        for (const input of $('quotes').querySelectorAll('input')) input.checked = selected.has(input.dataset.quote);
        pickerState();
        schedule();
      });
    }
    $('add').addEventListener('click', addQuote);
    $('grid').addEventListener('click', event => {
      const button = event.target.closest('button[data-close]');
      if (!button) return;
      setClose(Number(button.dataset.close));
    });

    priceChart.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !priceScale || drag) return;
      const m = Number(event.target.dataset.month);
      const selectedMonth = m || priceScale.monthAt(event.clientX - priceChart.getBoundingClientRect().left);
      if (!selectedMonth) return;
      setMonth(selectedMonth);
      if (!m || replay) return;
      drag = {id: event.pointerId, y: event.clientY, scale: priceScale};
      priceChart.setPointerCapture(event.pointerId);
    });
    priceChart.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId || Math.abs(event.clientY - drag.y) < 2 && !drag.moved) return;
      drag.moved = true;
      setClose(drag.scale.priceAt(event.clientY - priceChart.getBoundingClientRect().top));
    });
    priceChart.addEventListener('lostpointercapture', () => { drag = undefined; schedule(); });
    pnlChart.addEventListener('click', event => setMonth(pnlScale.monthAt(event.clientX - pnlChart.getBoundingClientRect().left)));
    new ResizeObserver(schedule).observe(priceView?.resizeTarget ?? priceChart);
    renderPicker();
    schedule();

    return {
      setPricing,
      setReference(spot) {
        if (!$('spot').value && spot > 0) $('spot').value = rounded(spot);
        schedule();
      },
      setReplay(window, message) {
        replay = window;
        replayError = message;
        for (const name of ['spot', 'preset', 'close', 'reset']) $(name).disabled = Boolean(window || message);
        schedule();
      },
      setPreset,
      refresh: schedule,
      getSetup() {
        const terms = quotes.filter(quote => selected.has(quote.id)).map(({months, ko, guarantee, strike, days}) =>
          ({months, ko, guarantee, strike, days}));
        return {terms, preset, overrides: [...overrides], spot: $('spot').value, capital: $('capital').value,
          metric: $('metric').value, month: month()};
      },
      loadSetup(setup) {
        setPreset(Object.hasOwn(availablePaths, setup.preset) ? setup.preset : 'flat');
        for (const [m, price] of setup.overrides ?? []) {
          if (Number.isInteger(m) && m >= 1 && m <= 12 && Number.isFinite(price)) overrides.set(m, clampPrice(price));
        }
        if (overrides.size) $('preset').value = 'custom';
        $('spot').value = setup.spot;
        $('capital').value = setup.capital;
        $('metric').value = setup.metric === 'rate' ? 'rate' : 'profit';
        setMonth(setup.month);
        selected.clear();
        for (const terms of setup.terms.filter(row => model.validQuote(row))) chooseQuote(terms);
        renderPicker();
      }
    };
  }

  window.GldQuoteComparison = {mount, scenarioPath: (spot, preset, paths = presets) => pathCloses(spot, paths[preset])};
})();
