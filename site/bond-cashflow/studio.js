(async function () {
  'use strict';
  const M = window.BondCashflowModel,
    R = window.BondStudioReport,
    market = window.BondCashflowMarket,
    $ = (id) => document.getElementById(id);
  document.querySelector('main').inert = true;
  const D = await market.load();
  document.querySelector('main').inert = false;
  const status = [
    D.quick.length + ' watchlist bonds',
    D.catalogue.length.toLocaleString('en-GB') +
      ' searchable Market Intel bonds'
  ];
  if (D.localCount)
    status.push(
      D.localCount.toLocaleString('en-GB') + ' series from this browser'
    );
  if (D.missing.length)
    status.push('Unavailable: ' + D.missing.join(', ') + '. Reload to retry.');
  $('feedHealth').textContent = status.join(' · ');
  const esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;'
        })[c]
    );
  let watchlist = [],
    selected = null,
    result = null,
    report = null,
    pageIndex = 10,
    dirty = true,
    example = false,
    priceOrigin = 'User entered; date not supplied',
    fxOrigin = 'User entered; date not supplied',
    toastTimer;
  const utcToday = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  };
  function stamp() {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Singapore',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(new Date()),
      g = (k) => parts.find((p) => p.type === k).value;
    return g('day') + '-' + g('month') + '-' + g('hour') + '.' + g('minute');
  }
  function reportDate() {
    return (
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Singapore',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      })
        .format(new Date())
        .replace(',', '') + ' SGT'
    );
  }
  function toast(message) {
    $('toast').textContent = message;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($('toast').hidden = true), 5500);
  }
  function download(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type })),
      a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function distinct(rows) {
    const seen = new Set();
    return rows.filter((r) => !seen.has(r.id) && seen.add(r.id));
  }
  const allRows = distinct([...D.catalogue, D.demoBond]);
  const byId = new Map(allRows.map((row) => [row.id, row]));
  const hubBond = () => {
    const row = byId.get(
      $('isin').value.trim().toUpperCase() +
        '|' +
        $('currency').value.toUpperCase()
    );
    return row &&
      (row.coupon == null || row.coupon === getNum('coupon')) &&
      (!row.maturity || row.maturity === $('maturity').value)
      ? row
      : null;
  };
  function rows() {
    const kind = $('list').value;
    return kind === 'watchlist'
      ? watchlist
      : kind === 'catalogue'
        ? D.catalogue
        : kind === 'quick'
          ? D.quick
          : [];
  }
  function populateOptions(keep) {
    const terms = $('search')
      .value.trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const list = rows().filter((r) =>
      terms.every((t) =>
        (r.name + ' ' + r.isin + ' ' + r.currency).toLowerCase().includes(t)
      )
    );
    const shown = list.slice(0, 250);
    const choice = byId.get(keep) || watchlist.find((r) => r.id === keep);
    if (choice && !shown.includes(choice)) shown.unshift(choice);
    const options = [
      new Option('Choose a bond…', ''),
      ...shown.map((r) => new Option(r.name + ' · ' + r.currency, r.id)),
      new Option('Enter another bond', '__custom__')
    ];
    $('bond').replaceChildren(...options);
    $('bond').value = shown.some((r) => r.id === keep)
      ? keep
      : $('list').value === 'custom'
        ? '__custom__'
        : '';
    $('listHint').textContent =
      $('list').value === 'custom'
        ? 'Enter the coupon, maturity and payment terms below.'
        : $('list').value === 'watchlist' && !shown.length
          ? 'Load a Portfolio favourites file to match its bonds by identifier.'
          : list.length.toLocaleString('en-GB') +
            ' matching bonds' +
            (list.length > 250
              ? ' · first 250 shown. Search by issuer, maturity or ISIN.'
              : '.');
  }
  function setValue(id, v) {
    $(id).value = v === null || v === undefined ? '' : String(v);
  }
  function getNum(id) {
    return $(id).value === '' ? null : Number($(id).value);
  }
  const capitalInput = () => $('inputs').elements.capitalCurrency;
  const byNominal = () => capitalInput().value === 'nominal';
  const bondCurrency = () => $('currency').value.trim().toUpperCase();
  const investmentCurrency = () =>
    byNominal() ? bondCurrency() : capitalInput().value;
  function currentFxQuote() {
    return market.fxReference(
      D.fx,
      $('currency').value.toUpperCase(),
      $('settlement').value,
      investmentCurrency()
    );
  }
  function applyFxQuote(ref) {
    setValue('fx', ref.value);
    setValue('fxDate', ref.date);
    fxOrigin = ref.source + ' · ' + ref.date;
  }
  function updateCurrencyFields({ restore = false, dateChanged = false } = {}) {
    const capital = investmentCurrency(),
      currency = bondCurrency();
    const same = currency === capital,
      pair = capital + '/' + currency;
    const changed = $('fx').dataset.pair !== pair;
    $('fx').dataset.pair = pair;
    $('fx').readOnly = same;
    for (const id of ['fx', 'fxDate', 'upFx', 'downFx', 'fxStep']) {
      $(id).closest('label').hidden = same;
      $(id).disabled = same;
    }
    $('fxUnit').textContent = capital + ' per ' + currency;
    $('feeUnit').textContent = $('budgetUnit').textContent = capital;
    $('budgetLabel').textContent = byNominal() ? 'Nominal face value' : 'Cash available';
    $('budget').placeholder = byNominal() ? 'Enter face value' : 'Enter ' + capital + ' amount';
    $('nominalHint').hidden = !byNominal();
    $('constantAssumptions').textContent =
      (same ? 'Purchase yield stays' : 'Purchase yield and FX stay') +
      ' constant.';
    $('gridHint').textContent = same
      ? 'The grid varies bond yield. Interest is received directly in ' +
        capital +
        '.'
      : 'FX runs across the columns. Capital and total value also vary by bond yield.';
    if (same) {
      setValue('fx', 1);
      setValue('fxDate', null);
      fxOrigin = 'Both invested capital and bond are in ' + capital + '.';
    } else if (
      !restore &&
      (changed || (dateChanged && $('fx').dataset.automatic === 'true'))
    ) {
      if (changed && !(getNum('fxStep') > 0)) setValue('fxStep', 5);
      setValue('fx', null);
      setValue('fxDate', null);
      fxOrigin = 'User-entered FX';
      $('fx').dataset.automatic = String(capital === 'USD');
      const quote = capital === 'USD' && currentFxQuote();
      if (quote) applyFxQuote(quote);
    }
  }
  function choose(id) {
    $('creditAssumptions')?.remove();
    selected = byId.get(id) || watchlist.find((r) => r.id === id) || null;
    const b = selected || {},
      curr = b.currency || 'USD';
    setValue('name', b.name || 'Custom bond');
    for (const key of [
      'isin',
      'coupon',
      'maturity',
      'frequency',
      'minimum',
      'increment'
    ])
      setValue(key, b[key]);
    setValue('currency', curr);
    setValue('structure', b.structure || 'unsupported');
    setValue('dayCount', b.dayCount || 'ACT/ACT');
    for (const key of ['price', 'priceDate', 'accrued']) setValue(key, null);
    updateCurrencyFields();
    $('bondDetails').open =
      id === '__custom__' || Boolean(selected && !selected.structure);
    priceOrigin = 'Enter a purchase price or use a dated Market Intel quote.';
    example = false;
    updateTerms();
    markDirty();
  }
  function matchingReference() {
    return market.reference(hubBond(), $('settlement').value);
  }
  function updateTerms() {
    const currency = $('currency').value.toUpperCase();
    $('bondTerms').textContent = [
      $('isin').value,
      getNum('coupon') === null
        ? 'Coupon unconfirmed'
        : getNum('coupon') + '% yearly interest',
      $('maturity').value
    ]
      .filter(Boolean)
      .join(' · ');
    const special = $('structure').value === 'callable-proxy';
    $('structureNotice').textContent = special
      ? 'Conditional no-call illustration. The issuer may redeem early; make-whole and call terms are not modelled.'
      : $('structure').value === 'unsupported'
        ? 'Confirm the bond terms and supported structure before calculating.'
        : 'Regular fixed-coupon model. Verify dealing minimums and terms before use.';
    const row = hubBond();
    window.BondPriceChart.show(row, D.curves);
    const fxQuote = currentFxQuote();
    $('referenceFx').hidden = currency === investmentCurrency();
    $('referenceFx').disabled = !fxQuote;
    $('referenceFx').textContent = fxQuote
      ? 'Use FRED FX · ' + R.fmt(fxQuote.value, 4) + ' · ' + fxQuote.date
      : 'No dated FX available';
    $('fxHint').textContent = getNum('fx') !== null ? fxOrigin : '';
    const q = matchingReference();
    $('referencePrice').disabled = !q;
    $('referencePrice').textContent = q
      ? 'Use ' + q.priceSource + ' · ' + R.fmt(q.price, 3) + ' · ' + q.priceDate
      : 'No dated quote available';
    $('priceHint').textContent =
      priceOrigin + (getNum('price') !== null ? ' · per 100 face value' : '');
  }
  function read() {
    return {
      bond: {
        id: selected?.id || 'custom',
        name: $('name').value.trim() || 'Custom bond',
        isin: $('isin').value.trim(),
        currency: $('currency').value.toUpperCase(),
        coupon: getNum('coupon'),
        frequency: getNum('frequency'),
        maturity: $('maturity').value,
        structure: $('structure').value,
        dayCount: $('dayCount').value,
        minimum: getNum('minimum'),
        increment: getNum('increment')
      },
      capitalCurrency: investmentCurrency(),
      ...(byNominal() ? { nominal: getNum('budget') } : { budget: getNum('budget') }),
      fx: getNum('fx'),
      cleanPrice: getNum('price'),
      settlement: $('settlement').value,
      fees: getNum('fees'),
      accruedOverride: getNum('accrued'),
      lotMode: $('lotMode').value,
      path: $('path').value,
      yieldStep: getNum('yieldStep'),
      fxStep: $('fx').readOnly ? 0 : getNum('fxStep'),
      historyYears: Number($('historyYears').value),
      up: {
        yieldBps: getNum('upYield'),
        fxPct: $('fx').readOnly ? 0 : getNum('upFx')
      },
      down: {
        yieldBps: getNum('downYield'),
        fxPct: $('fx').readOnly ? 0 : getNum('downFx')
      },
      priceSource: priceOrigin,
      fxSource: fxOrigin,
      priceDate: $('priceDate').value || null,
      fxDate: $('fxDate').value || null,
      example
    };
  }
  function write(x) {
    $('creditAssumptions')?.remove();
    const b = x.bond || {};
    const mode = x.nominal !== undefined ? 'nominal' : x.capitalCurrency ?? 'SGD';
    if (!['USD', 'SGD', 'nominal'].includes(mode))
      throw Error('Choose an input file with a supported capital input.');
    capitalInput().value = mode;
    selected = byId.get(b.id) || byId.get(b.isin + '|' + b.currency) || null;
    for (const key of [
      'name',
      'isin',
      'currency',
      'coupon',
      'frequency',
      'maturity',
      'structure',
      'dayCount',
      'minimum',
      'increment'
    ])
      setValue(key, b[key]);
    for (const [id, key] of Object.entries({
      budget: mode === 'nominal' ? 'nominal' : 'budget',
      fx: 'fx',
      price: 'cleanPrice',
      settlement: 'settlement',
      fees: 'fees',
      accrued: 'accruedOverride',
      lotMode: 'lotMode',
      path: 'path',
      yieldStep: 'yieldStep',
      fxStep: 'fxStep',
      historyYears: 'historyYears',
      priceDate: 'priceDate',
      fxDate: 'fxDate'
    }))
      setValue(id, x[key]);
    setValue('upYield', x.up?.yieldBps);
    setValue('upFx', x.up?.fxPct);
    setValue('downYield', x.down?.yieldBps);
    setValue('downFx', x.down?.fxPct);
    priceOrigin = x.priceSource || 'Imported user input; date not supplied';
    fxOrigin = x.fxSource || 'Imported user input; date not supplied';
    example = !!x.example;
    $('fx').dataset.automatic = 'false';
    updateCurrencyFields({ restore: true });
    if (selected) {
      $('list').value = D.quick.some((r) => r.id === selected.id)
        ? 'quick'
        : 'catalogue';
      $('search').value = '';
      populateOptions(selected.id);
    } else {
      $('list').value = 'custom';
      populateOptions();
    }
    updateTerms();
    markDirty();
  }
  function markDirty() {
    dirty = true;
    $('capitalSummary').dataset.stale = 'true';
    $('dirtyNotice').hidden = !report;
    for (const id of ['pdf', 'present', 'csv', 'comparePdf'])
      $(id).disabled = true;
    $('validation').textContent = '';
    $('calculate').textContent = report ? 'Recalculate' : 'Calculate cashflow';
  }
  function build() {
    try {
      const x = read();
      result = M.run(x);
      report = R.build(
        result,
        D,
        reportDate(),
        window.BondPriceChart.snapshot()
      );
      dirty = false;
      $('validation').textContent = '';
      $('dirtyNotice').hidden = true;
      for (const id of ['heatPrompt', 'comparePrompt'])
        $(id).hidden = true;
      for (const id of [
        'insights', 'heatResults', 'compareControls', 'comparePdf',
        'reportAppendix', 'resultNote', 'exactData'
      ])
        $(id).hidden = false;
      for (const id of ['pdf', 'present', 'csv', 'comparePdf'])
        $(id).disabled = false;
      const p = result.prepared,
        base = result.series[1].rows[10];
      const cap = R.capitalSummary(p);
      $('capitalSummary').hidden = false;
      $('capitalSummary').dataset.stale = 'false';
      $('capitalCash').textContent =
        cap.capitalCurrency + ' ' + R.fmt(cap.amount);
      $('capitalNativeLabel').closest('article').hidden = p.x.nominal !== undefined;
      $('capitalNativeLabel').textContent =
        cap.currency === cap.capitalCurrency
          ? 'Cash used at purchase'
          : 'Cash in ' + cap.currency;
      $('capitalNative').textContent =
        cap.currency +
        ' ' +
        R.fmt(
          cap.currency === cap.capitalCurrency ? p.cashUsed : cap.equivalent
        );
      $('capitalFxNote').textContent =
        cap.currency === cap.capitalCurrency
          ? 'Includes accrued interest and upfront fees'
          : cap.capitalCurrency +
            ' ' +
            R.fmt(p.x.fx, 4) +
            ' for ' +
            cap.currency +
            ' 1 · before fees';
      $('maturityValue').textContent =
        cap.currency + ' ' + R.fmt(cap.maturityValue);
      $('maturityDate').textContent =
        'Principal on ' + cap.maturity + ' · assumes repayment';
      $('metricFace').textContent = R.cash(
        base.nav,
        result.prepared.x.capitalCurrency
      );
      $('metricResidual').textContent =
        R.signedCash(base.nav - p.x.budget, result.prepared.x.capitalCurrency) +
        ' capital profit/loss · before received interest';
      $('metricCash').textContent = R.cash(
        base.cumulativeCF,
        result.prepared.x.capitalCurrency
      );
      $('metricTotal').textContent = R.cash(
        base.total,
        result.prepared.x.capitalCurrency
      );
      $('metricGain').textContent =
        R.signedCash(base.gain, result.prepared.x.capitalCurrency) +
        ' vs original cash';
      $('resultNote').textContent =
        'Capital remaining (NAV) is what your investment is worth, excluding interest already received. Capital profit/loss compares that value with your starting cash. It includes unpaid interest and cash left over. Cashflow is the interest already paid to you. ' +
        (p.b.structure === 'callable-proxy'
          ? 'This illustration assumes the issuer pays in full and does not repay the bond early. '
          : '') +
        (p.x.lotMode === 'fractional'
          ? 'Fractional holding: dealing minimums are not enforced.'
          : 'Minimum denomination and face increments are included.');
      $('calculate').textContent = 'Recalculate';
      renderHeatMap();
      renderComparison();
      renderPage();
      return true;
    } catch (e) {
      $('validation').textContent = e.message;
      for (const id of ['pdf', 'present', 'csv', 'comparePdf'])
        $(id).disabled = true;
      return false;
    }
  }
  function renderPage() {
    if (!report) return;
    const presenting = document.body.classList.contains('presentation');
    $('appendixControls').hidden = presenting;
    $('historyControls').hidden = pageIndex !== 12;
    $('historyWindow').value = String(result.prepared.x.historyYears);
    $('pageNavigation').hidden = !presenting;
    const page = report.pages[pageIndex];
    $('pageMount').innerHTML = R.svg(page);
    $('pageCount').textContent =
      'Page ' + (pageIndex + 1) + ' of ' + report.pages.length + ' · ' + page.title;
    $('prev').disabled = pageIndex === 0;
    $('next').disabled = pageIndex === report.pages.length - 1;
  }
  function setPage(i) {
    if (!report) return;
    pageIndex = Math.max(0, Math.min(report.pages.length - 1, i));
    const presenting = document.body.classList.contains('presentation');
    if (pageIndex < 10 && !presenting) {
      $('heatYear').value = String(pageIndex + 1);
      renderHeatMap();
    } else if (!presenting && pageIndex !== 13) {
      $('appendixPage').value = String(pageIndex);
    }
    renderPage();
  }
  function renderHeatMap() {
    if (!result) return;
    const year = Number($('heatYear').value),
      metric = $('heatMetric').value,
      p = result.prepared,
      currency = p.x.capitalCurrency,
      hasFx = p.b.currency !== currency,
      view = R.heatView(p, year),
      interest = metric === 'cumulativeCF',
      title = $('heatMetric').selectedOptions[0].text;
    $('heatKey').textContent = hasFx
      ? 'FX columns show ' + currency + ' per ' + p.b.currency + ' 1. ' +
        (p.x.path === 'gradual' ? 'Axes show Year 10 targets. ' : 'Axes show targets after purchase. ') +
        'Outline marks no change. Teal is above it and amber is below.'
      : (p.x.path === 'gradual' && !interest ? 'Yield rows show Year 10 targets. ' : '') +
        'Outline marks no change. Teal is above it and amber is below.';
    const rows = interest
      ? [{ label: 'Interest received', cells: view.cashflow.map((c, i) => ({
          value: c.value, baseline: i === (hasFx ? 3 : 0)
        })) }]
      : view.rows.map((row, j) => ({
          label: R.fmt(row.yieldTarget, 2) + '%',
          cells: row.cells.map((cell, i) => ({
            value: cell[metric], baseline: j === 3 && i === (hasFx ? 3 : 0)
          }))
        }));
    const reference = view.baseline[metric];
    $('heatTable').innerHTML =
      '<table class="heat-table"><caption>' + title + ' · Year ' + year + ' · ' + currency +
      '</caption><thead><tr><th scope="col">' +
      (interest ? (hasFx ? 'FX target' : 'Cashflow') : 'Yield target') +
      '</th>' + view.columns.map((c) =>
        '<th scope="col">' + (hasFx ? R.fmt(c.fx, 4) : currency) + '</th>'
      ).join('') + '</tr></thead><tbody>' + rows.map(({ label, cells }) =>
        '<tr><th scope="row">' + label + '</th>' +
        cells.map(({ value, baseline }) => {
          const tone = R.tone(reference ? (value - reference) / reference * 100 : 0);
          return '<td style="background-color:' + tone + '"' +
            (baseline ? ' class="heat-baseline" title="No change"' : '') + '>' +
            R.fmt(value, 0) + (baseline ? '<span class="sr-only"> · No change</span>' : '') + '</td>';
        }).join('') + '</tr>'
      ).join('') + '</tbody></table>';
    renderTables(view, year);
  }
  function renderTables(view, year) {
    const hasFx =
      result.prepared.b.currency !== result.prepared.x.capitalCurrency;
    $('dataTables').innerHTML =
      result.series
        .map(
          (s) =>
            '<div class="table-scroll"><table><caption>' +
            esc(s.label) +
            ' · amounts in ' +
            result.prepared.x.capitalCurrency +
            '</caption><thead><tr>' +
            [
              'Year',
              'Bond yield',
              ...(hasFx ? ['FX'] : []),
              'Interest this year',
              'Interest so far',
              'Bond value',
              'Unpaid interest',
              'Cash left',
              'Principal repaid',
              'Capital value',
              'Total'
            ]
              .map((h) => '<th scope="col">' + h + '</th>')
              .join('') +
            '</tr></thead><tbody>' +
            s.rows
              .map(
                (r) =>
                  '<tr>' +
                  [
                    r.years,
                    R.fmt(r.yield, 3) + '%',
                    ...(hasFx ? [R.fmt(r.fx, 4)] : []),
                    R.fmt(r.annualCF, 2),
                    R.fmt(r.cumulativeCF, 2),
                    R.fmt(r.cleanNAV, 2),
                    R.fmt(r.accruedNAV, 2),
                    R.fmt(r.residual, 2),
                    R.fmt(r.principalCash, 2),
                    R.fmt(r.nav, 2),
                    R.fmt(r.total, 2)
                  ]
                    .map((v) => '<td>' + esc(v) + '</td>')
                    .join('') +
                  '</tr>'
              )
              .join('') +
            '</tbody></table></div>'
        )
        .join('') + matrixTable(view, year);
  }
  function matrixTable(v, year) {
    const hasFx =
      result.prepared.b.currency !== result.prepared.x.capitalCurrency;
    const table = (caption, headers, rows) =>
        '<div class="table-scroll"><table><caption>' +
        caption +
        '</caption><thead><tr>' +
        headers.map((h) => '<th scope="col">' + h + '</th>').join('') +
        '</tr></thead><tbody>' +
        rows
          .map(
            (row) =>
              '<tr>' +
              row.map((value) => '<td>' + value + '</td>').join('') +
              '</tr>'
          )
          .join('') +
        '</tbody></table></div>';
    return (
      table(
        'Interest received - Year ' +
          year +
          (hasFx ? ' - changes with FX only' : ''),
        [
          ...(hasFx ? ['Target FX'] : []),
          'Interest received ' + result.prepared.x.capitalCurrency
        ],
        v.cashflow.map((c) => [
          ...(hasFx ? [R.fmt(c.fx, 4)] : []),
          R.fmt(c.value, 2)
        ])
      ) +
      table(
        'Capital remaining - Year ' +
          year +
          ' - exact ' +
          result.prepared.x.capitalCurrency +
          ' values',
        [
          'Target yield %',
          ...(hasFx ? ['Target FX'] : []),
          'Applied yield %',
          ...(hasFx ? ['Applied FX'] : []),
          'Bond price per 100',
          'Capital value',
          'Capital profit/loss',
          'Interest + capital'
        ],
        v.rows.flatMap((row) =>
          row.cells.map((r, i) => [
            R.fmt(row.yieldTarget, 3),
            ...(hasFx ? [R.fmt(v.columns[i].fx, 4)] : []),
            R.fmt(r.yield, 3),
            ...(hasFx ? [R.fmt(r.fx, 4)] : []),
            row.repaid ? 'Repaid' : R.fmt(r.cleanPrice, 3),
            R.fmt(r.nav, 2),
            R.fmt(r.capitalPnl, 2),
            R.fmt(r.total, 2)
          ])
        )
      )
    );
  }
  function demo() {
    capitalInput().value = 'SGD';
    const t = D.demoBond;
    $('list').value = D.quick.includes(t) ? 'quick' : 'catalogue';
    $('search').value = '';
    populateOptions(t.id);
    choose(t.id);
    setValue('budget', 216000);
    setValue('fx', 1.3);
    setValue('price', 50);
    setValue('fees', 0);
    setValue('settlement', '2026-11-16');
    setValue('lotMode', 'round');
    setValue('path', 'gradual');
    setValue('yieldStep', 0.5);
    setValue('fxStep', 5);
    setValue('upYield', -100);
    setValue('upFx', 10);
    setValue('downYield', 100);
    setValue('downFx', -10);
    setValue('historyYears', 99);
    setValue('priceDate', null);
    setValue('fxDate', null);
    priceOrigin = 'Example clean price 50.00';
    fxOrigin = 'Example FX 1.3000';
    example = true;
    $('heatYear').value = '1';
    updateTerms();
    build();

  }
  function clear() {
    $('heatYear').value = $('compareLeft').value = '1';
    $('compareRight').value = '10';
    $('heatMetric').value = 'total';
    $('appendixPage').value = '10';
    $('reportAppendix').open = false;
    clearTimeout(toastTimer);
    $('toast').hidden = true;
    $('compareControls').hidden = true;
    $('historyControls').hidden = true;
    document.body.classList.remove('presentation');
    $('present').textContent = 'Present';
    $('inputs').reset();
    delete $('fx').dataset.pair;
    setValue('budget', null);
    setValue('fx', null);
    setValue('price', null);
    setValue('settlement', utcToday());
    priceOrigin = 'User entered; date not supplied';
    fxOrigin = 'User entered; date not supplied';
    example = false;
    result = report = null;
    pageIndex = 10;
    $('list').value = watchlist.length ? 'watchlist' : 'quick';
    $('search').value = '';
    const t =
      watchlist[0] ||
      D.quick.find((b) => b.isin === 'US87973RAW07') ||
      D.quick[0];
    populateOptions(t?.id);
    choose(t?.id);
    for (const id of ['heatPrompt', 'comparePrompt'])
      $(id).hidden = false;
    for (const id of [
      'insights',
      'heatResults',
      'comparePdf',
      'reportAppendix',
      'pageNavigation',
      'resultNote',
      'exactData',
      'dirtyNotice',
      'capitalSummary'
    ])
      $(id).hidden = true;
    $('pageMount').innerHTML = '';
    $('dataTables').innerHTML = '';
    $('metricFace').textContent =
      $('metricCash').textContent =
      $('metricTotal').textContent =
        '—';
    $('metricResidual').textContent =
      'Profit/loss compared with your starting cash';
    $('metricGain').textContent = 'No-change scenario';
    $('validation').textContent = '';
  }
  function setWatchlist(rowsIn) {
    watchlist = distinct(
      rowsIn
        .map((r) => byId.get(r.id) || byId.get(r.isin + '|' + r.currency))
        .filter(Boolean)
    );
    $('list').value = 'watchlist';
    $('search').value = '';
    populateOptions(watchlist[0]?.id);
    choose(watchlist[0]?.id);
  }
  async function loadWatch(file) {
    if (!file) return;
    try {
      if (file.size > 25e6) throw Error('Choose a JSON file below 25 MB.');
      const raw = JSON.parse(await file.text()),
        r = window.BondStudioAdapter.fromExport(raw, allRows);
      setWatchlist(r.rows);
      toast(
        'Loaded ' +
          r.matched +
          ' bond favourites. ' +
          r.unmatched.length +
          ' identifiers were unavailable or were not bonds. Holdings and loans were ignored.'
      );
    } catch (e) {
      toast(e.message);
    } finally {
      $('watchFile').value = '';
    }
  }
  function present() {
    if (!report || dirty) return;
    const active = document.body.classList.toggle('presentation');
    const appendix = $('reportAppendix');
    if (active) {
      appendix.dataset.wasOpen = String(appendix.open);
      appendix.open = true;
      pageIndex = Number($('heatYear').value) - 1;
    } else {
      appendix.open = appendix.dataset.wasOpen === 'true';
      pageIndex = Number($('appendixPage').value);
    }
    renderPage();
    $('present').textContent = active ? 'Exit presentation' : 'Present';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function savePDF() {
    if (!report || dirty) return;
    const generatedAt = new Date();
    const button = $('pdf'),
      label = button.textContent;
    button.disabled = true;
    button.textContent = 'Generating…';
    try {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const pdf = R.pdf(report, window.jspdf.jsPDF);
      const filename = window.MarketIntelPdfNames?.filename({
        section: 'Bonds', subsection: 'Cashflow', type: 'Simulator', title: 'Portfolio Cashflow'
      }, generatedAt) ?? ('Bond Cashflow Report - Type PDF - ' + stamp() + '.pdf');
      pdf.save(filename);
      toast('15-page A4 landscape PDF generated.');
    } catch (e) {
      toast('PDF could not be generated: ' + e.message);
    } finally {
      button.disabled = dirty;
      button.textContent = label;
    }
  }
  function sourceHTML() {
    const refs = [
      ['bonds-beta.html', 'BONDS LIVE · observed bids and Treasury estimates'],
      ['v4.html#history/fx', 'Market Intel · historical FX'],
      [
        'https://www.treasurydirect.gov/auctions/auction-query/',
        'TreasuryDirect · note and bond terms'
      ],
      [D.temasekSource, 'Temasek · Series 21 terms'],
      [D.callSource, 'Exchange reference · call terms and increment'],
      ...Object.entries(D.seriesSources).map(([k, url]) => [
        url,
        {
          fx: 'FRED · historical USD/SGD',
          y10: 'FRED · 10-year Treasury',
          y20: 'FRED · 20-year Treasury',
          y30: 'FRED · 30-year Treasury'
        }[k]
      ])
    ];
    return (
      '<p>Prices are quoted per 100 of face value. The chart shows observed bids and available Treasury estimates. Purchase inputs can use a dated ask or, when only a newer bid is available, an explicitly labelled bid. The reference buttons use observations on or before settlement.</p><p>' +
      (D.history.length
        ? esc(D.historySource + ' · ' + D.historyFrom + ' to ' + D.historyTo)
        : 'Benchmark history is unavailable.') +
      '</p><ul>' +
      refs
        .map(
          ([url, label]) =>
            '<li><a href="' + esc(url) + '">' + esc(label) + '</a></li>'
        )
        .join('') +
      '</ul>'
    );
  }
  $('inputs').addEventListener('submit', (e) => {
    e.preventDefault();
    build();
  });
  $('inputs').addEventListener('input', (e) => {
    if (e.target.id === 'search') return;
    if (e.target.id === 'price') {
      setValue('priceDate', null);
      priceOrigin = 'User-entered clean price';
      example = false;
    }
    if (e.target.id === 'fx') {
      $('fx').dataset.automatic = 'false';
      setValue('fxDate', null);
      fxOrigin = 'User-entered FX';
      example = false;
    }
    markDirty();
  });
  $('inputs').addEventListener('change', (e) => {
    if (['list', 'bond', 'search'].includes(e.target.id)) return;
    if (e.target.id === 'currency') {
      $('currency').value = $('currency').value.toUpperCase();
      setValue('price', null);
      setValue('priceDate', null);
      priceOrigin = 'Enter the purchase price for this currency.';
    }
    if (e.target.name === 'capitalCurrency') {
      example = false;
      if (getNum('budget') !== null)
        toast(byNominal()
          ? 'The amount is now treated as bond face value.'
          : 'The amount is now treated as available ' + investmentCurrency() + ' cash.');
    }
    updateCurrencyFields({ dateChanged: e.target.id === 'settlement' });
    if (e.target.id === 'priceDate')
      priceOrigin =
        'User-entered clean price' +
        ($('priceDate').value
          ? ' · ' + $('priceDate').value
          : '; date not supplied');
    if (e.target.id === 'fxDate')
      fxOrigin =
        'User-entered FX' +
        ($('fxDate').value ? ' · ' + $('fxDate').value : '; date not supplied');
    updateTerms();
    markDirty();
  });
  $('list').addEventListener('change', () => {
    $('search').value = '';
    const first = rows()[0]?.id;
    populateOptions(first);
    choose(first || '__custom__');
  });
  $('bond').addEventListener('change', () => choose($('bond').value));
  $('search').addEventListener('input', () => {
    populateOptions(selected?.id);
  });
  $('referenceFx').addEventListener('click', () => {
    const ref = currentFxQuote();
    if (!ref) return;
    applyFxQuote(ref);
    $('fx').dataset.automatic = 'true';
    example = false;
    updateTerms();
    markDirty();
  });
  $('referencePrice').addEventListener('click', () => {
    const q = matchingReference();
    if (!q) return;
    setValue('price', q.price);
    setValue('priceDate', q.priceDate);
    priceOrigin =
      (q.priceSource || q.source || 'Stored reference') +
      ' · ' +
      (q.priceDate || 'quote date unknown') +
      ' · not live';
    example = false;
    updateTerms();
    markDirty();
    toast('Dated reference price copied.');
  });
  $('demo').addEventListener('click', demo);
  $('reset').addEventListener('click', clear);
  $('present').addEventListener('click', present);
  $('pdf').addEventListener('click', savePDF);
  $('prev').addEventListener('click', () => setPage(pageIndex - 1));
  $('next').addEventListener('click', () => setPage(pageIndex + 1));
  $('editBond').addEventListener('click', () => ($('bondDetails').open = true));
  for (const id of ['heatYear', 'compareLeft', 'compareRight']) {
    $(id).replaceChildren(...Array.from(
      { length: 10 }, (_, i) => new Option('Year ' + (i + 1), i + 1)
    ));
  }
  $('heatYear').addEventListener('change', renderHeatMap);
  $('heatMetric').addEventListener('change', renderHeatMap);
  $('appendixPage').addEventListener('change', () => setPage(Number($('appendixPage').value)));
  document.addEventListener('keydown', (e) => {
    if (
      !document.body.classList.contains('presentation') ||
      /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)
    )
      return;
    if (e.key === 'Escape') {
      present();
      e.preventDefault();
    }
    if (e.key === 'ArrowRight') {
      setPage(pageIndex + 1);
      e.preventDefault();
    }
    if (e.key === 'ArrowLeft') {
      setPage(pageIndex - 1);
      e.preventDefault();
    }
  });
  $('csv').addEventListener('click', () => {
    if (result && !dirty)
      download(
        'Bond Cashflow Values - Type CSV - ' + stamp() + '.csv',
        M.toCSV(result),
        'text/csv;charset=utf-8'
      );
  });
  $('saveInputs').addEventListener('click', () =>
    download(
      'Bond Cashflow Inputs - Type JSON - ' + stamp() + '.json',
      JSON.stringify(
        {
          schema:
            byNominal() ? 'bond-cashflow-studio/3'
              : investmentCurrency() === 'USD' ? 'bond-cashflow-studio/2'
              : 'bond-cashflow-studio/1',
          exportedAt: new Date().toISOString(),
          inputs: read()
        },
        null,
        2
      ),
      'application/json'
    )
  );
  $('loadInputs').addEventListener('click', () => $('inputsFile').click());
  $('inputsFile').addEventListener('change', async () => {
    try {
      const f = $('inputsFile').files[0];
      if (!f) return;
      if (f.size > 2e6) throw Error('Input file is too large.');
      const x = JSON.parse(await f.text());
      if (
        !['bond-cashflow-studio/1', 'bond-cashflow-studio/2', 'bond-cashflow-studio/3'].includes(
          x.schema
        ) ||
        !x.inputs
      )
        throw Error('Choose an input file saved by Bond Cashflow Studio.');
      write(x.inputs);
      if (build()) toast('Inputs loaded and report rebuilt.');
      else
        toast('Inputs loaded. Complete the highlighted details to calculate.');
    } catch (e) {
      toast(e.message);
    } finally {
      $('inputsFile').value = '';
    }
  });
  $('importWatchlist').addEventListener('click', () => $('watchFile').click());
  $('watchFile').addEventListener('change', () =>
    loadWatch($('watchFile').files[0])
  );
  $('sources').innerHTML = sourceHTML();

  function selectedYears() {
    return ['compareLeft', 'compareRight'].map((id) => Number($(id).value));
  }
  function renderCompareTable(compareYears) {
    if (!result) return;
    $('compareTable').innerHTML =
      '<table><caption>Scenario values in ' +
      result.prepared.x.capitalCurrency +
      '</caption><thead><tr>' +
      [
        'Scenario',
        'Year',
        'Interest received',
        'Capital remaining',
        'Capital profit/loss',
        'Combined value'
      ]
        .map((t) => '<th scope="col">' + t + '</th>')
        .join('') +
      '</tr></thead><tbody>' +
      result.series
        .flatMap((s) =>
          compareYears.map((y) => {
            const r = s.rows[y];
            return (
              '<tr>' +
              [
                s.label,
                y,
                R.fmt(r.cumulativeCF, 2),
                R.fmt(r.nav, 2),
                R.fmt(r.nav - result.prepared.x.budget, 2),
                R.fmt(r.total, 2)
              ]
                .map((v) => '<td>' + esc(v) + '</td>')
                .join('') +
              '</tr>'
            );
          })
        )
        .join('') +
      '</tbody></table>';
  }
  function comparisonReport(years) {
    return R.comparison(
      result,
      years[0],
      years[1],
      reportDate(),
      window.BondPriceChart.snapshot()
    );
  }
  function renderComparison() {
    if (!result) return;
    const compareYears = selectedYears();
    renderCompareTable(compareYears);
    const rows = result.series[1].rows,
      a = rows[compareYears[0]],
      b = rows[compareYears[1]];
    $('compareDelta').innerHTML =
      '<strong>Change from Year ' +
      compareYears[0] +
      ' to Year ' +
      compareYears[1] +
      ' · no-change scenario</strong>' +
      [
        ['Interest received', b.cumulativeCF - a.cumulativeCF],
        ['Capital remaining', b.nav - a.nav],
        ['Combined value', b.total - a.total]
      ]
        .map(
          ([label, v]) =>
            '<span>' +
            label +
            '<b>' +
            esc(R.signedCash(v, result.prepared.x.capitalCurrency)) +
            '</b></span>'
        )
        .join('');
  }
  for (const id of ['compareLeft', 'compareRight'])
    $(id).addEventListener('change', renderComparison);
  $('comparePdf').addEventListener('click', async () => {
    if (!result || dirty) return;
    try {
      const generatedAt = new Date();
      const compareYears = selectedYears();
      const doc = R.pdf(comparisonReport(compareYears), window.jspdf.jsPDF);
      const title = 'Bond Year ' + compareYears[0] + ' vs ' + compareYears[1];
      const filename = window.MarketIntelPdfNames?.filename({
        section: 'Bonds', subsection: 'Cashflow', type: 'Simulator', title
      }, generatedAt) ?? (title + ' - Type PDF - ' + stamp() + '.pdf');
      doc.save(filename);
    } catch (e) {
      toast('Could not generate comparison PDF: ' + e.message);
    }
  });
  $('priceRange').addEventListener('change', () => {
    if (report && !dirty) build();
  });
  $('historyWindow').addEventListener('change', () => {
    setValue('historyYears', $('historyWindow').value);
    if (dirty) {
      toast(
        'History range selected. Update the report to apply all pending changes.'
      );
      return;
    }
    build();
  });
  window.BondCashflowStudio = {
    version: '1.3.0',
    getInputs: () => JSON.parse(JSON.stringify(read())),
    setInputs: write,
    setWatchlist,
    build,
    getResult: () => result,
    getReport: () => report,
    setPage,
    example: demo,
    clear
  };
  clear();
  const query = new URLSearchParams(window.location.search);
  if (query.has('credit')) {
    // Resolve all economic terms against the same public snapshot as the grid.
    // Never take a price, name or cashflow assumption from the URL.
    try {
      const key = query.get('credit');
      const currency = { USD:'USD', SGD:'SGD', UST:'USD', SIGB:'SGD' }[key];
      const response = await fetch('data/credit-yields.json', {cache:'no-store'});
      if (!response.ok || currency !== query.get('currency')) throw Error();
      const {feeds, names} = await response.json();
      const source = feeds[key];
      const b = source.rows.find(row => row.isin === query.get('isin'));
      if (!b || source.date !== query.get('asof') || b.end <= utcToday()) throw Error();
      const issuer = names[b.ticker] || b.code || 'US Treasury';
      const basis = key === 'UST' ? 'WSJ ask' : key === 'SIGB' ? 'MAS bid' : 'BOS ask · prior close, file';
      const label = b.perp ? 'PERP · assumed call ' : '';
      const origin = basis + ' ' + source.date + ' · ' + (b.perp ? 'YTC ' : 'Yield ') + b.rate.toFixed(2) + '%';
      write({
        ...read(),
        nominal: currency === 'USD' ? 200000 : 250000,
        cleanPrice:b.price, priceDate:key === currency ? null : source.date, priceSource:origin,
        lotMode:'fractional', accruedOverride:null, fees:0, fx:1, fxDate:null, fxSource:'Same currency',
        bond:{name:issuer+' '+b.coupon+'% '+label+b.end, isin:b.isin, currency,
          coupon:b.coupon, frequency:b.freq, maturity:b.end, dayCount:'ACT/ACT',
          structure:b.call && !b.perp ? 'callable-proxy' : 'fixed'}
      });
      const notice = document.createElement('p');
      notice.id = 'creditAssumptions';
      notice.textContent = issuer+' · '+b.isin+' · '+currency+' '+(currency==='USD'?'200,000':'250,000')+
        ' nominal · '+origin+'. '+(b.perp ?
        'Perpetual scenario only. The model uses the next call date '+b.end+' as the repayment date at par. The issuer may skip the call or cancel coupons. ' :
        'Assumes repayment at maturity. ')+
        'Illustration uses a constant coupon and Actual/Actual. Resets, losses and dealing minimums are excluded.';
      $('heatResults').before(notice);
      $('inputs').addEventListener('input',()=>notice.remove(),{once:true});
      if (build()) requestAnimationFrame(()=>$('bond-heat-maps').scrollIntoView());
      else $('validation').scrollIntoView();
    } catch {
      choose('__custom__');
      $('validation').textContent='This dated credit quote is unavailable. Reopen Credit & Yields and select a current issue.';
      $('validation').scrollIntoView();
    }
    return;
  }
  if (query.has('isin')) {
    const id = query.get('isin') + '|' + query.get('currency');
    if (byId.has(id)) {
      $('list').value = D.quick.some((b) => b.id === id)
        ? 'quick'
        : 'catalogue';
      populateOptions(id);
      choose(id);
    } else {
      $('list').value = 'custom';
      populateOptions();
      choose('__custom__');
      $('feedHealth').textContent +=
        ' · This bond is unavailable in the current browser.';
    }
  }
})();
