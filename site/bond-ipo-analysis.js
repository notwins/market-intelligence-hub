(() => {
  'use strict';

  const collator = new Intl.Collator('en-SG', { numeric: true, sensitivity: 'base' });
  const dateLabel = new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' });
  const currentYear = Number(new Intl.DateTimeFormat('en-SG', { year: 'numeric', timeZone: 'Asia/Singapore' }).format(new Date()));
  const integer = new Intl.NumberFormat('en-SG');
  const percent = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 3 });
  const dateOk = value => /^\d{4}-\d{2}-\d{2}$/.test(value);
  const numberOf = value => /^-?\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value)) ? Number(value) : null;
  const rateText = value => percent.format(value) + '%';
  const node = (tag, text, css) => {
    const item = document.createElement(tag);
    if (text != null) item.textContent = text;
    if (css) item.className = css;
    return item;
  };
  const structure = row => row.maturity === 'Perpetual' ? 'Perpetual' : dateOk(row.maturity) ? 'Fixed maturity' : 'Maturity missing';
  function term(row) {
    if (!dateOk(row.maturity)) return row.maturity === 'Perpetual' ? 'Perpetual' : 'No date';
    const start = Math.floor(Number(row.maturity.slice(0, 4)) / 5) * 5;
    return start + '–' + String(start + 4).slice(-2);
  }

  const dimensions = {
    currency: { label: 'Currency', value: row => row.currency },
    region: { label: 'Region', value: row => row.region },
    issuer: { label: 'Issuer', value: row => row.issuer },
    structure: { label: 'Structure', value: structure },
    term: { label: 'Maturity band', value: term },
    all: { label: 'All issues', value: () => 'All issues' },
  };
  const measures = { count: 'Issue count', coupon_pct: 'Average coupon', ask_yield: 'Average ask yield' };
  const rates = { coupon_pct: 'Coupon', ask_yield: 'Ask yield' };
  const dateFields = { maturity: 'Maturity', call_date: 'Call date', issue_date: 'Issue / settlement', date: 'Evidence date' };

  function sortedGroups(rows, key) {
    const groups = new Map();
    for (const row of rows) {
      const value = key(row);
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value).push(row);
    }
    return new Map([...groups].sort(([a], [b]) => collator.compare(a, b)));
  }

  function selectOptions(select, values, preferred) {
    const selected = values.some(([key]) => key === preferred) ? preferred : values[0]?.[0] ?? '';
    if ([...select.options].some((option, i) => option.value !== values[i]?.[0]) || select.options.length !== values.length) {
      select.replaceChildren(...values.map(([key, label]) => new Option(label, key)));
    }
    select.value = selected;
    select.disabled = !values.length;
    return selected;
  }

  function scrollBox(content, label) {
    const scroll = node('div', null, 'ipo-analysis-scroll');
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', label);
    scroll.append(content);
    return scroll;
  }

  function header(table, labels) {
    const row = table.createTHead().insertRow();
    for (const label of labels) {
      const th = node('th', label);
      th.scope = 'col';
      row.append(th);
    }
  }

  function metric(rows, key) {
    if (key === 'count') return { value: rows.length, known: rows.length };
    let total = 0, known = 0;
    for (const row of rows) {
      const n = numberOf(row[key]);
      if (n !== null) {
        total += n;
        known++;
      }
    }
    return { value: known ? total / known : null, known };
  }

  function quantile(sorted, fraction) {
    const rank = (sorted.length - 1) * fraction;
    const lower = Math.floor(rank), upper = Math.ceil(rank);
    return sorted[lower] + (sorted[upper] - sorted[lower]) * (rank - lower);
  }

  function mount(root) {
    if (!root) return null;
    const get = id => root.querySelector('#ipo-' + id);
    const rowAxis = get('rows-by'), columnAxis = get('columns-by'), measure = get('measure'), rate = get('rate'), rangeMode = get('range-mode');
    const field = get('timeline-date'), year = get('timeline-year'), track = get('timeline-track'), detail = get('timeline-detail');
    const previous = get('timeline-prev'), next = get('timeline-next'), clear = get('clear-focus');
    const matrix = get('matrix'), selection = get('pivot-selection');
    let rows = [], archive, focused, pivotButtons = new Map(), dateGroups = new Map(), yearButtons = new Map();
    const scoped = () => focused?.rows ?? rows;
    const empty = text => node('p', text, 'ipo-analysis-empty');
    const timelineLabel = key => archive && key === 'date' ? 'POEMS listing' : dateFields[key];

    const rowFields = ['currency', 'region', 'issuer', 'structure'];
    const columnFields = ['term', 'currency', 'region', 'structure', 'all'];
    rowAxis.replaceChildren(...rowFields.map(key => new Option(dimensions[key].label, key)));
    function optionsForColumns(preferred) {
      const options = columnFields.filter(key => key !== rowAxis.value).map(key => [key, dimensions[key].label]);
      selectOptions(columnAxis, options, preferred);
    }
    optionsForColumns('term');

    function drawPivot() {
      pivotButtons = new Map();
      if (!rows.length) {
        focused = null;
        matrix.replaceChildren(empty('No issues match the table filters.'));
        drawFocus();
        return;
      }
      const rowField = dimensions[rowAxis.value], colField = dimensions[columnAxis.value];
      const byRow = sortedGroups(rows, rowField.value), byCol = sortedGroups(rows, colField.value);
      const columnLabels = [...byCol.keys()];
      const table = node('table', null, 'ipo-matrix-table');
      table.dataset.tableControls = 'off';
      const totalLabel = 'Total';
      const single = columnAxis.value === 'all';
      header(table, [rowField.label, ...(single ? [] : columnLabels), totalLabel]);
      const key = measure.value;
      const lines = [...byRow].map(([label, list]) => [label, list, sortedGroups(list, colField.value)]);
      const scores = lines.flatMap(([, list, groups]) => (single ? [list] : [...groups.values()])
        .map(bonds => metric(bonds, key).value)).filter(value => value !== null);
      const low = Math.min(...scores), high = Math.max(...scores);
      const tbody = table.createTBody();
      let nextFocus;
      function addValue(tr, label, col, list, total) {
        const td = tr.insertCell();
        const { value, known } = metric(list, key);
        if (!list.length) {
          td.textContent = key === 'count' ? '0' : '—';
          td.className = 'ipo-matrix-empty';
          return;
        }
        const token = JSON.stringify([label, col, total]);
        const name = [label, col].filter(Boolean).join(' · ') || 'All issues';
        const valueLabel = value === null ? '—' : key === 'count' ? integer.format(value) : rateText(value);
        const button = node('button', valueLabel, 'ipo-matrix-value');
        button.type = 'button';
        button.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-label', [name, value === null ? 'No rates supplied' : valueLabel,
          key === 'count' ? 'issue count' : known + ' of ' + list.length + ' rates supplied'].join(', '));
        if ((!total || single) && value !== null) {
          const strength = high === low ? .35 : .17 + .5 * (value - low) / (high - low);
          button.style.setProperty('--ipo-cell-strength', Math.min(.67, strength));
        }
        if (key !== 'count' && known < list.length) button.append(node('small', known + '/' + list.length));
        const item = { token, name, rows: list };
        if (focused?.token === token) nextFocus = item;
        pivotButtons.set(token, button);
        button.addEventListener('click', () => {
          focused = focused?.token === token ? null : item;
          drawFocus();
        });
        td.append(button);
      }
      for (const [label, list, groups] of lines) {
        const tr = tbody.insertRow();
        const th = node('th', label);
        th.scope = 'row';
        tr.append(th);
        if (!single) for (const col of columnLabels) addValue(tr, label, col, groups.get(col) ?? [], false);
        addValue(tr, label, '', list, true);
      }
      const footer = table.createTFoot().insertRow();
      const footerLabel = node('th', totalLabel);
      footerLabel.scope = 'row';
      footer.append(footerLabel);
      if (!single) for (const [col, list] of byCol) addValue(footer, '', col, list, true);
      addValue(footer, '', '', rows, true);
      focused = nextFocus ?? null;
      matrix.replaceChildren(scrollBox(table, 'Bond pivot table, scroll for more'));
      drawFocus();
    }

    function drawRates() {
      const host = get('ranges');
      const middle = rangeMode.value === 'middle';
      const groups = [...sortedGroups(scoped(), row => row.currency)].map(([code, bonds]) => {
        const observed = bonds.map(row => numberOf(row[rate.value])).filter(value => value !== null).sort((a, b) => a - b);
        const group = { code, count: bonds.length, known: observed.length };
        if (group.known) {
          group.low = quantile(observed, middle ? .1 : 0);
          group.median = quantile(observed, .5);
          group.high = quantile(observed, middle ? .9 : 1);
        }
        return group;
      });
      const values = groups.filter(group => group.known).flatMap(group => [group.low, group.high]);
      if (!values.length) {
        host.replaceChildren(empty(scoped().length ? 'No ' + rates[rate.value].toLowerCase() + ' values supplied for these issues.' : 'No issues in view.'));
        return;
      }
      const min = Math.floor(Math.min(...values)), max = Math.max(min + 1, Math.ceil(Math.max(...values)));
      const position = value => (value - min) / (max - min) * 100;
      const chart = node('div', null, 'ipo-range-chart');
      const axis = node('div', null, 'ipo-range-axis');
      const ticks = [...new Set([min, min + (max - min) / 2, max])];
      for (const tick of ticks) axis.append(node('span', rateText(tick)));
      chart.append(axis);
      const list = node('ul', null, 'ipo-range-list');
      for (const { code, count, known, low, median, high } of groups) {
        const item = node('li');
        const top = node('div', null, 'ipo-range-row');
        top.append(node('strong', code));
        if (!known) {
          top.append(node('span', '0 of ' + integer.format(count) + ' rates supplied'));
          item.append(top);
          list.append(item);
          continue;
        }
        top.append(node('span', rateText(low) + ' to ' + rateText(high)));
        const plot = node('div', null, 'ipo-range-plot');
        plot.setAttribute('aria-hidden', 'true');
        const band = node('span', null, 'ipo-range-band');
        band.style.insetInlineStart = position(low) + '%';
        band.style.width = position(high) - position(low) + '%';
        const dot = node('span', null, 'ipo-range-dot');
        dot.style.insetInlineStart = position(median) + '%';
        plot.append(band, dot);
        item.append(top, plot, node('p', 'Median ' + rateText(median) + ' · ' + integer.format(known) + ' of ' +
          integer.format(count) + ' rates supplied', 'ipo-analysis-muted'));
        list.append(item);
      }
      chart.append(list);
      if (middle) chart.append(node('p', '10th to 90th percentile within each currency.', 'ipo-analysis-muted'));
      if (rate.value === 'ask_yield' && scoped().some(row => row.text)) {
        chart.append(node('p', 'Pasted ask yields are indicative and undated.', 'ipo-analysis-muted'));
      }
      host.replaceChildren(chart);
    }

    function drawStructure() {
      const host = get('structure'), bonds = scoped();
      if (!bonds.length) {
        host.replaceChildren(empty('No issues in view.'));
        return;
      }
      const chart = node('div', null, 'ipo-structure-chart');
      const bar = node('div', null, 'ipo-structure-bar');
      bar.setAttribute('aria-hidden', 'true');
      const legend = node('dl', null, 'ipo-structure-legend');
      const groups = sortedGroups(bonds, structure);
      for (const [label, tone] of [['Fixed maturity', 'fixed'], ['Perpetual', 'perpetual'], ['Maturity missing', 'unknown']]) {
        const count = groups.get(label)?.length ?? 0;
        if (count) {
          const segment = node('span');
          segment.dataset.tone = tone;
          segment.style.flexGrow = count;
          bar.append(segment);
        }
        const key = node('dt', label);
        key.dataset.tone = tone;
        legend.append(key, node('dd', integer.format(count)));
      }
      chart.append(bar, legend);
      if (archive) {
        const calls = bonds.filter(row => dateOk(row.call_date)).length;
        chart.append(node('p', integer.format(calls) + ' of ' + integer.format(bonds.length) + ' issues have a reported call date.', 'ipo-analysis-muted'));
      }
      host.replaceChildren(chart);
    }

    function updateScrollButtons() {
      previous.disabled = track.scrollLeft < 2;
      next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    }

    function selectYear(value, bringIntoView = false) {
      year.value = value;
      const button = yearButtons.get(value);
      for (const [key, item] of yearButtons) item.setAttribute('aria-pressed', String(key === value));
      if (!button) {
        detail.replaceChildren();
        return;
      }
      if (bringIntoView) {
        track.scrollTo({ left: track.scrollLeft + button.getBoundingClientRect().left - track.getBoundingClientRect().left - 14 });
      }
      const dated = dateGroups.get(value).slice().sort((a, b) => a[field.value].localeCompare(b[field.value]) || collator.compare(a.name, b.name));
      const heading = node('h4', value + ' · ' + integer.format(dated.length) + (dated.length === 1 ? ' issue' : ' issues'));
      const table = node('table', null, 'ipo-timeline-table');
      table.dataset.tableControls = 'off';
      header(table, [timelineLabel(field.value), 'Bond', 'Currency', 'Coupon', ...(archive ? ['Ask yield'] : [])]);
      const tbody = table.createTBody();
      for (const row of dated) {
        const tr = tbody.insertRow();
        const day = row[field.value];
        const time = node('time', dateLabel.format(new Date(day)));
        time.dateTime = day;
        tr.insertCell().append(time);
        const th = node('th', row.name);
        th.scope = 'row';
        tr.append(th);
        tr.insertCell().textContent = row.currency;
        const coupon = numberOf(row.coupon_pct);
        tr.insertCell().textContent = coupon === null ? '—' : rateText(coupon);
        if (archive) {
          const yieldPct = numberOf(row.ask_yield);
          tr.insertCell().textContent = yieldPct === null ? '—' : rateText(yieldPct);
        }
      }
      detail.replaceChildren(heading, scrollBox(table, value + ' timeline issues'));
      updateScrollButtons();
    }

    function drawTimeline(resetYear = false) {
      const scope = scoped();
      const dated = scope.filter(row => dateOk(row[field.value]));
      dateGroups = sortedGroups(dated, row => row[field.value].slice(0, 4));
      const years = [...dateGroups.keys()];
      const chosen = !resetYear && dateGroups.has(year.value) ? year.value :
        years.find(value => Number(value) >= currentYear) ?? years.at(-1);
      selectOptions(year, years.map(value => [value, value]), chosen);
      const perpetual = field.value === 'maturity' ? scope.filter(row => row.maturity === 'Perpetual').length : 0;
      const missing = scope.length - dated.length - perpetual;
      const summary = [integer.format(dated.length) + ' dated'];
      if (perpetual) summary.push(integer.format(perpetual) + ' perpetual');
      if (missing) summary.push(integer.format(missing) + ' with no date supplied');
      get('timeline-note').textContent = summary.join(' · ');
      track.hidden = !years.length;
      yearButtons = new Map();
      if (!years.length) {
        track.replaceChildren();
        detail.replaceChildren(empty('There are no ' + timelineLabel(field.value).toLowerCase() + ' dates to plot for these issues.'));
        updateScrollButtons();
        return;
      }
      const group = node('div', null, 'ipo-timeline-years');
      let lastYear;
      for (const [value, list] of dateGroups) {
        const gap = lastYear ? Number(value) - Number(lastYear) - 1 : 0;
        if (gap) group.append(node('span', gap + (gap === 1 ? ' year' : ' years') + ' with no dates', 'ipo-timeline-gap'));
        const button = node('button', null, 'ipo-timeline-year');
        button.type = 'button';
        button.append(node('strong', value), node('span', integer.format(list.length) + (list.length === 1 ? ' issue' : ' issues')));
        button.addEventListener('click', () => selectYear(value));
        group.append(button);
        yearButtons.set(value, button);
        lastYear = value;
      }
      track.replaceChildren(group);
      selectYear(chosen, true);
      requestAnimationFrame(updateScrollButtons);
    }

    function drawFocus() {
      for (const [token, button] of pivotButtons) button.setAttribute('aria-pressed', String(token === focused?.token));
      selection.hidden = !focused;
      get('pivot-focus').textContent = focused ? 'Charts and timeline · ' + focused.name + ' · ' + integer.format(focused.rows.length) + ' in view' : '';
      drawRates();
      drawStructure();
      drawTimeline();
    }

    rowAxis.addEventListener('change', () => {
      focused = null;
      optionsForColumns(columnAxis.value === rowAxis.value ? 'term' : columnAxis.value);
      drawPivot();
    });
    columnAxis.addEventListener('change', () => { focused = null; drawPivot(); });
    measure.addEventListener('change', drawPivot);
    rate.addEventListener('change', drawRates);
    rangeMode.addEventListener('change', drawRates);
    clear.addEventListener('click', () => {
      const previousFocus = pivotButtons.get(focused?.token);
      focused = null;
      drawFocus();
      previousFocus?.focus();
    });
    field.addEventListener('change', () => drawTimeline(true));
    year.addEventListener('change', () => selectYear(year.value, true));
    track.addEventListener('scroll', updateScrollButtons, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(updateScrollButtons).observe(track);
    const pan = direction => track.scrollBy({ left: direction * track.clientWidth * .8,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    previous.addEventListener('click', () => pan(-1));
    next.addEventListener('click', () => pan(1));

    return {
      update(nextRows, isArchive, hasSource) {
        root.hidden = !hasSource;
        if (!hasSource) return;
        const changedView = archive !== isArchive;
        if (!changedView && rows.length === nextRows.length && rows.every((row, i) => row === nextRows[i])) return;
        archive = isArchive;
        rows = nextRows;
        get('analysis-scope').textContent = integer.format(rows.length) + (rows.length === 1 ? ' issue' : ' issues') + ' in view';
        if (changedView) {
          focused = null;
          const rateOptions = Object.entries(rates).filter(([key]) => archive || key !== 'ask_yield');
          const measureOptions = Object.entries(measures).filter(([key]) => archive || key !== 'ask_yield');
          const dateOptions = (archive ? ['maturity', 'call_date', 'date'] : ['maturity', 'issue_date', 'date'])
            .map(key => [key, timelineLabel(key)]);
          selectOptions(measure, measureOptions, measure.value || 'count');
          selectOptions(rate, rateOptions, archive ? 'ask_yield' : 'coupon_pct');
          selectOptions(field, dateOptions, 'maturity');
          year.replaceChildren();
        }
        drawPivot();
      },
    };
  }

  window.IpoBondAnalysis = { mount };
})();
