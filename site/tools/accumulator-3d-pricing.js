(function (root) {
  'use strict';

  const referenceSpread = 100;
  const guarantees = [1, 2, 3];
  const summarySpreads = [100, 200, 300];
  const cents = value => Math.round(value * 100);
  const integer = new Intl.NumberFormat('en-US');
  const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
  const date = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});
  const percent = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});
  const summaryPercent = new Intl.NumberFormat('en-US', {minimumFractionDigits: 1, maximumFractionDigits: 1});
  const money = value => value === null ? '—' : dollars.format(value);
  // Use a common scale across spreads and desk quotes so a level keeps its colour.
  const strikeHeat = value => 'strike-heat-' + Math.min(4, Math.max(0, Math.floor((value - 8500) / 350)));
  const koHeat = value => 'ko-heat-' + Math.min(5, Math.max(0, Math.round((value - 105) / 5)));

  function flatten(table, strikeAdjustment = 0) {
    return table.rows.flatMap(row => row.strikes.map((strike, i) => ({
      issuer: table.id,
      tenor: row.months,
      days: row.days,
      ko: row.ko,
      g: (row.guarantees ?? table.guarantees)[i],
      cents: strike === null ? null : cents(strike) + strikeAdjustment
    })));
  }

  function modelRows(reference, spread) {
    const rows = reference.flatMap(({months, days, rows}) => rows.map(row => ({...row, months, days})));
    return flatten({id: 'model', guarantees, rows}, spread - referenceSpread);
  }

  function amounts(row, spot, target) {
    const spotCents = spot === null ? null : cents(spot);
    // Spot cents times one hundredth of a percentage point gives millionths of a dollar.
    const strikeUnits = spotCents === null || row.cents === null ? null : spotCents * row.cents;
    const dailyLot = strikeUnits === null || !row.days ? null : strikeUnits * row.days;
    const dailyShares = dailyLot === null || target === null ? null : Math.ceil(cents(target) * 10000 / dailyLot);
    return {
      ...row,
      spot,
      strikePrice: strikeUnits === null ? null : strikeUnits / 1000000,
      koPrice: spotCents === null ? null : spotCents * cents(row.ko) / 1000000,
      dailyShares,
      nominal: dailyShares === null ? null : dailyShares * dailyLot / 1000000
    };
  }

  function koLabel(row) {
    return '<span class="pricing-percent">' + percent.format(row.ko) + '%</span>' +
      '<small data-price-detail="prices">' + money(row.koPrice) + '</small>';
  }

  function strikeLabel(row) {
    return '<span class="pricing-percent">' + percent.format(row.cents / 100) + '%</span>' +
      '<small data-price-detail="prices">' + money(row.strikePrice) + '</small>';
  }

  function nominalLabel(value) {
    return value === null ? '—' : '<span title="Full-tenor cost ' + money(value) + '">$' +
      integer.format(Math.round(value / 1000)) + 'K</span>';
  }

  function sharesLabel(value) {
    return value === null ? '—' : integer.format(value);
  }

  const columns = [
    {key: 'tenor', label: 'Tenor', render: row => row.tenor + 'M'},
    {key: 'spot', label: 'NVDA USD', detail: 'prices', render: row => money(row.spot), colour: () => 'pricing-spot'},
    {key: 'ko', label: 'KO', render: koLabel, colour: row => koHeat(row.ko)},
    {key: 'g', label: 'GM', render: row => row.g},
    {key: 'cents', label: 'Strike', render: strikeLabel, colour: row => strikeHeat(row.cents)},
    {key: 'dailyShares', label: 'Shares/day', detail: 'shares', render: row => sharesLabel(row.dailyShares)},
    {key: 'nominal', label: 'Nominal USD', detail: 'nominal', render: row => nominalLabel(row.nominal)}
  ];
  const detailAttr = detail => detail ? ' data-price-detail="' + detail + '"' : '';
  const byTerms = (a, b) => a.tenor - b.tenor || a.ko - b.ko || a.g - b.g;

  function sortableTable(host, label) {
    const table = document.createElement('table');
    table.className = 'pricing-flat';
    table.setAttribute('aria-label', label);
    const empty = document.createElement('p');
    empty.className = 'pricing-help';
    table.innerHTML = '<thead><tr>' + columns.map(({key, label, detail}) =>
      '<th scope="col"' + detailAttr(detail) + '><button type="button" data-sort="' + key + '">' + label +
      '<span aria-hidden="true"></span></button></th>').join('') + '</tr></thead><tbody></tbody>';
    host.replaceChildren(table, empty);
    const buttons = [...table.querySelectorAll('[data-sort]')];
    let rows = [];
    let sort = 'tenor';
    let ascending = true;

    function draw() {
      for (const button of buttons) {
        const active = button.dataset.sort === sort;
        const header = button.parentElement;
        if (active) header.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
        else header.removeAttribute('aria-sort');
        button.lastElementChild.textContent = active ? (ascending ? '↑' : '↓') : '↕';
      }
      const direction = ascending ? 1 : -1;
      const sorted = rows.slice().sort((a, b) => {
        const left = a[sort], right = b[sort];
        if (left === right) return byTerms(a, b);
        if (left === null) return 1;
        if (right === null) return -1;
        return direction * (left - right);
      });
      table.tBodies[0].innerHTML = sorted.map(row => '<tr>' + columns.map(column =>
        '<td' + detailAttr(column.detail) + (column.colour ? ' class="' + column.colour(row) + '"' : '') + '>' +
        column.render(row) + '</td>').join('') + '</tr>').join('');
    }

    table.tHead.addEventListener('click', event => {
      const button = event.target.closest('[data-sort]');
      if (!button) return;
      const key = button.dataset.sort;
      ascending = key === sort ? !ascending : true;
      sort = key;
      draw();
    });

    return (nextRows, emptyMessage) => {
      rows = nextRows;
      table.hidden = !rows.length;
      empty.hidden = rows.length > 0;
      empty.textContent = emptyMessage;
      host.tabIndex = rows.length ? 0 : -1;
      draw();
    };
  }

  function matrixMarkup(rows) {
    const tenors = [...new Set(rows.map(row => row.tenor))].sort((a, b) => b - a);
    return tenors.map(tenor => {
      const term = rows.filter(row => row.tenor === tenor);
      const days = term.find(row => row.days)?.days;
      const levels = [...new Set(term.map(row => row.ko))].sort((a, b) => b - a);
      const quotes = new Map(term.map(row => [row.ko + '-' + row.g, row]));
      const body = levels.map(ko => {
        const row = term.find(item => item.ko === ko);
        const cells = guarantees.map(g => {
          const quote = quotes.get(ko + '-' + g);
          if (quote?.cents == null) return '<td class="pricing-missing" title="No strike available">—</td>';
          return '<td class="' + strikeHeat(quote.cents) + '">' + strikeLabel(quote) +
            '<small data-price-detail="shares">' +
            (quote.dailyShares === null ? '—' : sharesLabel(quote.dailyShares) + ' sh/day') +
            '</small><small data-price-detail="nominal">' + nominalLabel(quote.nominal) + '</small></td>';
        }).join('');
        return '<tr><th scope="row" class="' + koHeat(ko) + '">' + koLabel(row) + '</th>' + cells + '</tr>';
      }).join('');
      return '<table class="pricing-matrix"><caption>' + tenor + 'M tenor' +
        (days ? ' <span>' + days + ' trading days</span>' : '') + '</caption>' +
        '<thead><tr><th scope="col">KO level</th>' +
        guarantees.map(g => '<th scope="col">GM ' + g + '</th>').join('') +
        '</tr></thead><tbody>' + body + '</tbody></table>';
    }).join('');
  }

  function summaryMarkup(grids, headingId) {
    const key = (tenor, ko, guarantee) => [tenor, ko, guarantee].join('-');
    const levels = new Map();
    const columns = grids.map(rows => new Map(rows.map(row => {
      if (!levels.has(row.tenor)) levels.set(row.tenor, new Set());
      levels.get(row.tenor).add(row.ko);
      return [key(row.tenor, row.ko, row.g), row.cents];
    })));
    const colgroups = '<colgroup><col class="pricing-summary-ko-col"></colgroup>' +
      '<colgroup span="4"></colgroup>'.repeat(guarantees.length);
    const groups = guarantees.map(g => '<th scope="colgroup" colspan="4">GM ' + g + '</th>').join('');
    const headings = ('<th scope="col" class="pricing-summary-desk">Desk</th>' +
      summarySpreads.map(spread => '<th scope="col">' + spread + ' bps</th>').join('')).repeat(guarantees.length);
    const body = [...levels].sort(([a], [b]) => b - a).map(([tenor, knocks]) => {
      const rows = [...knocks].sort((a, b) => b - a).map(ko => {
        const cells = guarantees.flatMap(guarantee => {
          const term = key(tenor, ko, guarantee);
          return columns.map(column => {
            const strike = column.get(term);
            if (strike == null) return '<td class="pricing-missing" title="No strike available">—</td>';
            const display = summaryPercent.format(Math.floor((strike + 5) / 10) / 10) + '%';
            return '<td class="' + strikeHeat(strike) + '">' + display + '</td>';
          });
        });
        return '<tr><th scope="row" class="pricing-summary-ko ' + koHeat(ko) + '">' +
          percent.format(ko) + '%</th>' + cells.join('') + '</tr>';
      });
      return '<tbody><tr class="pricing-summary-tenor"><th scope="rowgroup" colspan="13">' +
        tenor + 'M tenor</th></tr>' + rows.join('') + '</tbody>';
    }).join('');
    return '<table class="pricing-summary-table" aria-labelledby="' + headingId + '">' + colgroups +
      '<thead><tr><th scope="col" rowspan="2" class="pricing-summary-ko">KO</th>' + groups +
      '</tr><tr>' + headings + '</tr></thead>' + body + '</table>';
  }

  function mount(onSpotChange) {
    const main = document.getElementById('accumulator-3d');
    const spotInput = document.getElementById('pricing-spot');
    const amountInput = document.getElementById('pricing-amount');
    const inputStatus = document.getElementById('pricing-input-status');
    const closeLabel = document.getElementById('close-date');
    const useClose = document.getElementById('pricing-reset-spot');
    const dataset = document.getElementById('pricing-dataset');
    const spread = document.getElementById('pricing-spread');
    const layout = document.getElementById('pricing-layout');
    const basis = document.getElementById('pricing-basis');
    const matrix = document.getElementById('pricing-matrix');
    const list = document.getElementById('pricing-list');
    const compact = document.getElementById('pricing-compact');
    const toggles = [...main.querySelectorAll('[data-pricing-toggle]')];
    const desk = new Map(root.AccumulatorQuotes.map(table => [table.id, {
      ...table, rows: flatten(table)
    }]));
    const quotes = [...desk.values()].flatMap(table => table.rows.filter(row => row.cents !== null));
    const modelGrids = summarySpreads.map(bps => modelRows(root.AccumulatorModelPricing.si, bps));
    for (const section of main.querySelectorAll('[data-strike-summary]')) {
      const table = desk.get(section.dataset.strikeSummary);
      const heading = section.querySelector('h3');
      section.querySelector('.pricing-summary-date').textContent =
        'Desk quote date ' + date.format(new Date(table.asOf + 'T12:00:00Z'));
      section.querySelector('.pricing-scroll').innerHTML = summaryMarkup([table.rows, ...modelGrids], heading.id);
    }
    const renderList = sortableTable(list, 'Strike pricing');
    const issuerLists = [...main.querySelectorAll('.plots [data-issuer]')].map(card => [
      card.dataset.issuer,
      sortableTable(card.querySelector('.rows'), card.querySelector('h2').textContent + ' exact quotes')
    ]);
    let close = spotInput.valueAsNumber;
    let customSpot = false;
    let visibleQuotes = [];
    let quoteEmptyMessage = '';
    const valueOf = input => input.validity.valid && input.valueAsNumber > 0 ? input.valueAsNumber : null;
    const spot = () => valueOf(spotInput);
    const target = () => valueOf(amountInput);
    function withAmounts(rows) {
      const price = spot(), tradeAmount = target();
      return rows.map(row => amounts(row, price, tradeAmount));
    }

    function syncToggles() {
      for (const toggle of toggles) {
        main.setAttribute('data-show-' + toggle.dataset.pricingToggle, toggle.getAttribute('aria-pressed'));
      }
      compact.setAttribute('aria-pressed', String(toggles.every(toggle => toggle.getAttribute('aria-pressed') === 'false')));
    }

    function renderPricing() {
      const isModel = dataset.value === 'model';
      const asMatrix = layout.querySelector(':checked').value === 'matrix';
      const table = desk.get(dataset.value);
      spread.hidden = !isModel;
      const sourceNote = isModel
        ? 'Illustrative pricing. The 100 bps model uses published SI reference strikes. Each extra 100 bps adds 1 percentage point to the strike.'
        : 'Indicative desk quotes · ' + date.format(new Date(table.asOf + 'T12:00:00Z')) + '.';
      if (basis.textContent !== sourceNote) basis.textContent = sourceNote;
      const raw = isModel ? modelRows(root.AccumulatorModelPricing.si, Number(spread.querySelector(':checked').value)) : table.rows;
      matrix.hidden = !asMatrix;
      list.hidden = asMatrix;
      if (asMatrix) matrix.innerHTML = matrixMarkup(withAmounts(raw));
      else renderList(withAmounts(raw.filter(row => row.cents !== null)), 'No strikes available for this source.');
    }

    function renderIssuerTables() {
      for (const [issuer, render] of issuerLists) {
        render(withAmounts(visibleQuotes.filter(row => row.issuer === issuer)), quoteEmptyMessage);
      }
    }

    function refreshAmounts() {
      const spotValid = spot() !== null, targetValid = target() !== null;
      spotInput.setAttribute('aria-invalid', String(!spotValid));
      amountInput.setAttribute('aria-invalid', String(!targetValid));
      inputStatus.hidden = spotValid && targetValid;
      inputStatus.textContent = [
        spotValid ? '' : 'Enter an NVDA price between $0.01 and $100,000.',
        targetValid ? '' : 'Enter a trade amount between $0.01 and $1,000,000,000.'
      ].filter(Boolean).join(' ');
      renderPricing();
      renderIssuerTables();
    }

    function updateSpot() {
      refreshAmounts();
      onSpotChange();
    }

    spotInput.addEventListener('input', () => {
      customSpot = true;
      useClose.hidden = false;
      updateSpot();
    });
    useClose.addEventListener('click', () => {
      customSpot = false;
      spotInput.value = close;
      spotInput.focus({preventScroll: true});
      useClose.hidden = true;
      updateSpot();
    });
    amountInput.addEventListener('input', refreshAmounts);
    for (const control of [dataset, spread, layout]) control.addEventListener('change', renderPricing);

    for (const toggle of toggles) {
      toggle.addEventListener('click', () => {
        toggle.setAttribute('aria-pressed', String(toggle.getAttribute('aria-pressed') !== 'true'));
        syncToggles();
      });
    }
    compact.addEventListener('click', () => {
      const showDetails = compact.getAttribute('aria-pressed') === 'true';
      for (const toggle of toggles) toggle.setAttribute('aria-pressed', String(showDetails));
      syncToggles();
    });

    syncToggles();
    renderPricing();
    return {
      quotes, spot,
      usdTerms(row) {
        const {strikePrice, koPrice} = amounts(row, spot(), null);
        return money(strikePrice) + ' strike · ' + money(koPrice) + ' KO';
      },
      showQuoteRows(rows, emptyMessage) {
        visibleQuotes = rows;
        quoteEmptyMessage = emptyMessage;
        renderIssuerTables();
      },
      setClose(price, asOf) {
        close = cents(price) / 100;
        closeLabel.textContent = 'NVDA regular close · ' + date.format(new Date(asOf + 'T12:00:00Z')) + ' · ' + money(close);
        if (customSpot) return;
        spotInput.value = close;
        updateSpot();
      }
    };
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {flatten, modelRows, amounts};
  } else {
    root.Accumulator3DPricing = {mount};
  }
})(globalThis);
