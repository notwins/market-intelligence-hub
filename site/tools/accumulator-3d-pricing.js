(function (root) {
  'use strict';

  const guarantees = [1, 2, 3];
  const summarySpreads = [300, 200, 100];
  const deskSpreads = [200, 100];
  const sourceId = (product, spreadBps) => spreadBps == null ? product : product + '-' + spreadBps;
  const cents = value => Math.round(value * 100);
  const integer = new Intl.NumberFormat('en-US');
  const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
  const date = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});
  const percent = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});
  const money = value => value === null ? '—' : dollars.format(value);
  const usdAttr = value => value === null ? '' : ' data-usd-value="' + value + '"';
  const formatDay = iso => date.format(new Date(iso + 'T12:00:00Z'));
  const deskLabel = source => source.upfrontBps ? 'Desk ' + source.upfrontBps + ' bp' : 'Desk';
  const chargeLabel = source => source.spreadBps === null || source.upfrontBps ? deskLabel(source) : source.spreadBps + ' bp';
  // Keep the two contemporary SN quotes together ahead of archived grids.
  const summarySourceOrder = sources => sources.slice().sort((a, b) => Number(Boolean(b.upfrontBps)) - Number(Boolean(a.upfrontBps)));
  function quoteDates(sources) {
    const groups = new Map();
    for (const source of sources.filter(item => !item.theoretical)) {
      if (!groups.has(source.asOf)) groups.set(source.asOf, []);
      groups.get(source.asOf).push(source.upfrontBps ? source.upfrontBps + ' bp upfront' : chargeLabel(source));
    }
    return [...groups].map(([day, labels]) => labels.join(' / ') + ' · ' + formatDay(day)).join('  |  ');
  }
  // Use a common scale across spreads and desk quotes so a level keeps its colour.
  const heatBand = value => value > 9500 ? 4 : value >= 9000 ? 3 : value >= 8500 ? 2 : 0;
  const strikeHeat = value => 'strike-heat-' + heatBand(value);
  const summaryStrike = value => (value / 100).toFixed(2) + '%';
  const termKey = row => [row.tenor, row.ko, row.g].join('-');
  const koHeat = value => 'ko-heat-' + Math.min(5, Math.max(0, Math.round((value - 105) / 5)));

  function flatten(table) {
    return table.rows.flatMap(row => row.strikes.map((strike, i) => {
      const g = (row.guarantees ?? table.guarantees)[i];
      const known = (row.ends ?? table.guaranteeDays?.[row.months])?.[g - 1];
      // Match the Hub observation schedule when a desk supplies months but no fixing calendar.
      const guaranteeDays = known ?? (row.days ? Math.round(row.days * g / row.months) : null);
      return {
        issuer: table.id, spreadBps: table.spreadBps ?? null, tenor: row.months, days: row.days, ko: row.ko, g,
        guaranteeDays, estimated: known == null && guaranteeDays !== null,
        cents: strike == null ? null : cents(strike)
      };
    }));
  }

  function amounts(row, spot, target) {
    const spotCents = spot === null ? null : cents(spot);
    // Spot cents times one hundredth of a percentage point gives millionths of a dollar.
    const strikeUnits = spotCents === null || row.cents === null ? null : spotCents * row.cents;
    const dailyLot = strikeUnits === null || !row.days ? null : strikeUnits * row.days;
    const dailyShares = dailyLot === null || target === null ? null : Math.ceil(cents(target) * 10000 / dailyLot);
    const minShares = dailyShares === null || row.guaranteeDays == null ? null : dailyShares * row.guaranteeDays;
    return {
      ...row,
      spot,
      strikePrice: strikeUnits === null ? null : strikeUnits / 1000000,
      koPrice: spotCents === null ? null : spotCents * cents(row.ko) / 1000000,
      dailyShares,
      minShares,
      fullShares: dailyShares === null ? null : dailyShares * row.days,
      minCost: minShares === null ? null : minShares * strikeUnits / 1000000,
      discount: row.cents === null ? null : (10000 - row.cents) / 100,
      nominal: dailyShares === null ? null : dailyShares * dailyLot / 1000000
    };
  }

  // The web grids, printable summaries and daily attachment all use this exact cell order.
  function uniqueTerms(rows) {
    const terms = new Map();
    for (const row of rows) {
      const key = termKey(row);
      terms.set(key, terms.has(key) ? null : row);
    }
    return terms;
  }
  function summaryRows(grids) {
    const levels = new Map();
    const columns = grids.map(rows => {
      for (const row of rows) {
        if (!levels.has(row.tenor)) levels.set(row.tenor, new Set());
        levels.get(row.tenor).add(row.ko);
      }
      return uniqueTerms(rows);
    });
    return [...levels].sort(([a], [b]) => b - a).map(([tenor, knocks]) => ({
      tenor,
      rows: [...knocks].sort((a, b) => b - a).map(ko => ({
        ko, cells: guarantees.flatMap(g => {
          const key = termKey({tenor, ko, g});
          return columns.map(column => ({key, cents: column.get(key)?.cents ?? null}));
        })
      }))
    }));
  }

  function pricingSources(tables, snapshot) {
    const products = ['sn', 'si'];
    const desk = products.map(id => {
      const table = tables.find(t => t.id === id);
      return {id, issuer: id, spreadBps: null, upfrontBps: table.upfrontBps,
        label: id.toUpperCase() + ' desk', asOf: table.asOf, rows: flatten(table)};
    });
    const spreads = summarySpreads.flatMap(spreadBps => products.map(issuer => {
      const exact = issuer === 'sn' && spreadBps === 200 ? snapshot.snDesk200 : null;
      if (exact) return {
        id: sourceId(issuer, spreadBps), issuer, spreadBps, upfrontBps: exact.upfrontBps,
        label: 'SN 200 bps', asOf: exact.asOf, rows: flatten({...exact, spreadBps})
      };
      const grid = snapshot.strikes[issuer][spreadBps];
      const ends = snapshot.guaranteeDays[issuer];
      const rows = snapshot.tenors.flatMap(tenor => snapshot.knockOuts.map((ko, i) => ({
        ...tenor, ko, ends, strikes: grid[tenor.months][i]
      })));
      return {
        id: sourceId(issuer, spreadBps), issuer, spreadBps, label: issuer.toUpperCase() + ' ' + spreadBps + ' bps',
        asOf: snapshot.asOf, rows: flatten({id: issuer, spreadBps, rows})
      };
    }));
    return desk.concat(spreads);
  }

  function deskSpreadEstimates(desk, iv, model) {
    const rows = desk.rows.map(row => {
      if (!Number.isFinite(iv) || row.cents === null || !row.days) return null;
      try {
        return model.price({
          iv, rate: 4, dividend: 0, spread: 300, ko: row.ko, tenor: row.tenor, gm: row.g,
          days: row.days, gmDays: row.guaranteeDays
        });
      } catch {
        return null;
      }
    });
    return deskSpreads.map(spreadBps => ({
      ...desk, id: desk.id + '-desk-' + spreadBps, spreadBps, upfrontBps: undefined, iv,
      label: desk.label + ' ' + spreadBps + ' bp est.', theoretical: true,
      rows: desk.rows.map((row, i) => {
        const basis = rows[i];
        const strike = basis ? 100 * basis.asset / (basis.units - basis.days * spreadBps / 10000) : null;
        const adjusted = strike === null ? null : row.cents + 100 * (strike - basis.strike);
        return {...row, spreadBps, cents: adjusted > 0 ? adjusted : null};
      })
    }));
  }

  function koLabel(row) {
    return '<span class="pricing-percent">' + percent.format(row.ko) + '%</span>' +
      '<small data-price-detail="prices"' + usdAttr(row.koPrice) + '>' + money(row.koPrice) + '</small>';
  }

  function strikeLabel(row) {
    return '<span class="pricing-percent" data-percent-value="' + (row.cents / 100) + '">' + percent.format(row.cents / 100) + '%</span>' +
      '<small data-price-detail="prices"' + usdAttr(row.strikePrice) + '>' + money(row.strikePrice) + '</small>';
  }

  function nominalLabel(value, title = 'Full-tenor cost') {
    return value === null ? '—' : '<span title="' + title + ' ' + money(value) + '">$' +
      integer.format(Math.round(value / 1000)) + 'K</span>';
  }

  function sharesLabel(value) {
    return value === null ? '—' : integer.format(value);
  }

  function minimumLabel(row) {
    return (row.estimated && row.minShares !== null ? '≈' : '') + sharesLabel(row.minShares);
  }

  const columns = [
    {key: 'tenor', label: 'Tenor', render: row => row.tenor + 'M'},
    {key: 'spot', label: 'NVDA USD', detail: 'prices', render: row => money(row.spot), colour: () => 'pricing-spot'},
    {key: 'ko', label: 'KO', render: koLabel, colour: row => koHeat(row.ko)},
    {key: 'g', label: 'GM', render: row => row.g},
    {key: 'cents', label: 'Strike', render: strikeLabel, colour: row => strikeHeat(row.cents)},
    {key: 'discount', label: 'Discount', detail: 'sizing', render: row => percent.format(row.discount) + '%'},
    {key: 'dailyShares', label: 'Shares/day', detail: 'shares', render: row => sharesLabel(row.dailyShares)},
    {key: 'guaranteeDays', label: 'GM days', detail: 'sizing', render: row => (row.estimated ? '≈' : '') + sharesLabel(row.guaranteeDays)},
    {key: 'minShares', label: 'Min shares', detail: 'sizing', render: minimumLabel, colour: () => 'pricing-minimum'},
    {key: 'fullShares', label: 'Full shares', detail: 'sizing', render: row => sharesLabel(row.fullShares)},
    {key: 'minCost', label: 'Min USD', detail: 'nominal', render: row => (row.estimated && row.minCost !== null ? '≈' : '') + nominalLabel(row.minCost, 'Minimum cost')},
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
            '</small><div data-price-detail="sizing" class="pricing-range"><span>Min ' + minimumLabel(quote) +
            '</span> <span>Full ' + sharesLabel(quote.fullShares) + '</span></div>' +
            '<small data-price-detail="nominal">' + nominalLabel(quote.nominal) + '</small></td>';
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

  function summaryMarkup(sources, headingId) {
    const columns = sources.length;
    const colgroups = '<colgroup><col class="pricing-summary-ko-col"></colgroup>' +
      ('<colgroup span="' + columns + '"></colgroup>').repeat(guarantees.length);
    const groups = guarantees.map(g => '<th scope="colgroup" colspan="' + columns + '">GM ' + g + '</th>').join('');
    const headings = sources.map(source => {
      if (source.spreadBps === null || source.upfrontBps) return '<th scope="col" class="pricing-summary-desk">' +
        chargeLabel(source) + '</th>';
      if (source.theoretical) return '<th scope="col" class="pricing-summary-estimate" title="Estimated desk strike at ' +
        source.spreadBps + ' bp">Est. ' + source.spreadBps + '</th>';
      return '<th scope="col">' + source.spreadBps + ' bp</th>';
    }).join('').repeat(guarantees.length);
    const body = summaryRows(sources.map(s => s.rows)).map(({tenor, rows: termRows}) => {
      const rows = termRows.map(({ko, cells: levels}) => {
        const cells = levels.map(({key, cents: strike}, i) => {
          const edge = (i + 1) % columns === 0 ? ' pricing-summary-edge' : '';
          if (strike === null) return '<td class="pricing-missing' + edge + '" title="No strike available">—</td>';
          const display = summaryStrike(strike);
          const source = sources[i % columns];
          const label = tenor + 'M, KO ' + ko + '%, GM ' + (1 + Math.floor(i / columns)) + ', ' + source.label + ', ' + display;
          return '<td class="' + strikeHeat(strike) + edge + '"><button type="button" data-compare="' + key + '" data-source="' + source.id +
            '" data-percent-value="' + (strike / 100) +
            '" aria-haspopup="dialog" aria-label="Compare ' + label + '" tabindex="-1">' + display + '</button></td>';
        });
        return '<tr><th scope="row" class="pricing-summary-ko ' + koHeat(ko) + '">' +
          percent.format(ko) + '%</th>' + cells.join('') + '</tr>';
      });
      return '<tbody data-summary-tenor="' + tenor + '"><tr class="pricing-summary-tenor"><th scope="rowgroup" colspan="' +
        (1 + columns * guarantees.length) + '">' +
        tenor + 'M tenor</th></tr>' + rows.join('') + '</tbody>';
    }).join('');
    return '<table class="pricing-summary-table" aria-labelledby="' + headingId + '">' + colgroups +
      '<thead><tr><th scope="col" rowspan="2" class="pricing-summary-ko">KO</th>' + groups +
      '</tr><tr>' + headings + '</tr></thead>' + body + '</table>';
  }

  function mountSummaries(spot, target, closeDay = () => null) {
    const section = document.getElementById('strike-summary');
    const dialog = document.getElementById('pricing-compare');
    const picker = document.getElementById('summary-tenor');
    let sources = [], grids = [];
    function filterTenor() {
      for (const table of section.querySelectorAll('.pricing-summary-table')) {
        for (const body of table.tBodies) body.hidden = picker.value !== 'all' && body.dataset.summaryTenor !== picker.value;
        const previous = table.querySelector('[data-compare][tabindex="0"]');
        if (previous) previous.tabIndex = -1;
        const first = table.querySelector('tbody:not([hidden]) [data-compare]');
        if (first) first.tabIndex = 0;
      }
    }
    picker.addEventListener('change', filterTenor);

    // One tab stop per table. Arrow keys follow only available strikes.
    section.addEventListener('focusin', event => {
      const cell = event.target.closest('[data-compare]');
      if (!cell) return;
      const previous = cell.closest('table').querySelector('[data-compare][tabindex="0"]');
      if (previous) previous.tabIndex = -1;
      cell.tabIndex = 0;
    });
    section.addEventListener('keydown', event => {
      const button = event.target.closest('[data-compare]');
      if (!button || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const table = button.closest('table');
      const available = [...table.querySelectorAll('tbody:not([hidden]) [data-compare]')];
      const vertical = ['ArrowUp', 'ArrowDown'].includes(event.key);
      const axis = vertical ? available.filter(item => item.parentElement.cellIndex === button.parentElement.cellIndex) : available;
      const position = axis.indexOf(button);
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? axis.length - 1 :
        position + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1);
      axis[index]?.focus();
    });

    dialog.querySelector('button').addEventListener('click', () => dialog.close());
    section.addEventListener('click', event => {
      const button = event.target.closest('[data-compare]');
      if (!button) return;
      const key = button.dataset.compare;
      const [tenor, ko, gm] = key.split('-');
      const price = spot(), trade = target();
      const rows = grids.map(grid => grid.get(key)).map(row => row?.cents == null ? null : amounts(row, price, trade));
      const first = rows.find(Boolean);
      const current = sources.findIndex(s => s.id === button.dataset.source);
      const selectedQuote = rows[current], src = sources[current];
      if (!first || !selectedQuote || !src) return;
      const basis = src.theoretical ? 'Model estimate' : src.upfrontBps ? 'Indicative upfront' :
        src.spreadBps !== null ? 'Archived spread' : 'Indicative desk';
      const charge = src.upfrontBps ?? src.spreadBps;
      const info = dialog.querySelector('.compare-quote-basis');
      const quoteDay = formatDay(src.asOf);
      const reference = closeDay();
      if (info) info.textContent = src.issuer.toUpperCase() + ' · ' + basis +
        (charge!=null ? ' ' + charge + ' bp' : '') + ' · ' + quoteDay + ' · ' +
        summaryStrike(selectedQuote.cents) + ' strike · ' + (selectedQuote.days ?? '—') + ' trading days. ' +
        (price===null ? 'No reference price.' : 'Illustration at ' + money(price) +
          (reference ? ' close on ' + formatDay(reference) : ' manual reference') + '.');
      dialog.querySelector('h2').textContent = tenor + 'M tenor · KO ' + ko + '% · GM ' + gm;
      dialog.querySelector('.compare-basis').textContent = 'KO ' + money(first.koPrice) + '   ·   Target ' + money(trade);
      const metrics = [
        ['Strike', r => percent.format(r.cents / 100) + '%'],
        ['Strike USD', r => money(r.strikePrice)],
        ['Discount', r => percent.format(r.discount) + '%'],
        ['Trading days', r => sharesLabel(r.days ?? null)],
        ['GM days', r => (r.estimated ? '≈' : '') + sharesLabel(r.guaranteeDays)],
        ['Shares/day', r => sharesLabel(r.dailyShares)],
        ['Min shares', minimumLabel],
        ['Full shares', r => sharesLabel(r.fullShares)],
        ['Min cost', r => (r.estimated && r.minCost !== null ? '≈' : '') + money(r.minCost)],
        ['Nominal', r => money(r.nominal)],
        ['Above target', r => money(r.nominal === null ? null : r.nominal - trade)]
      ];
      dialog.querySelector('thead').innerHTML = '<tr><th scope="col">Terms</th>' +
        sources.map(s => '<th scope="col">' + s.issuer.toUpperCase() + ' ' +
          (s.theoretical ? 'Est. ' + s.spreadBps + ' bp' : s.upfrontBps ? deskLabel(s) :
            s.spreadBps !== null ? 'Archive ' + chargeLabel(s) : chargeLabel(s)) +
          '<br><small>' + formatDay(s.asOf) + '</small></th>').join('') + '</tr>';
      dialog.querySelector('tbody').innerHTML = metrics.map(([name, format], index) =>
        (index < 2 ? '<tr data-rounding-ignore>' : '<tr>') + '<th scope="row">' + name + '</th>' + rows.map(r => !r ? '<td>—</td>' :
          '<td class="' + (index < 2 ? strikeHeat(r.cents) : '') + '">' + format(r) + '</td>').join('') + '</tr>'
      ).join('');
      dialog.querySelector('.compare-dates').textContent = sources.some(s => s.theoretical) ?
        'Est. indicates a modelled strike. Compare only the same quote date, trading days and guarantee.' : 'Check the quote date and trading days for each column.';
      dialog.showModal();
      const scroller = dialog.querySelector('.pricing-scroll');
      scroller.scrollLeft = 0;
      const sourceIndex = sources.findIndex(s => s.id === button.dataset.source);
      const selected = dialog.querySelector('thead tr').cells[sourceIndex + 1];
      selected.classList.add('compare-selected');
      scroller.scrollLeft = Math.max(0, selected.getBoundingClientRect().right - scroller.getBoundingClientRect().right + 12);
    });
    return function render(nextSources) {
      sources = ['sn', 'si'].flatMap(issuer => summarySourceOrder(nextSources.filter(source => source.issuer === issuer)));
      grids = sources.map(source => uniqueTerms(source.rows));
      const focus = document.activeElement.dataset;
      for (const product of section.querySelectorAll('[data-strike-summary]')) {
        const productSources = sources.filter(source => source.issuer === product.dataset.strikeSummary);
        product.querySelector('.pricing-summary-date').textContent = quoteDates(productSources);
        const scroll = product.querySelector('.pricing-scroll');
        const {scrollLeft, scrollTop} = scroll;
        scroll.innerHTML = summaryMarkup(productSources, product.querySelector('h3').id);
        scroll.scrollLeft = scrollLeft;
        scroll.scrollTop = scrollTop;
      }
      filterTenor();
      if (focus?.compare) section.querySelector('[data-compare="' + focus.compare + '"][data-source="' + focus.source + '"]')
        ?.focus({preventScroll: true});
    };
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
    const sources = pricingSources(root.AccumulatorQuotes, root.AccumulatorSpreadQuotes);
    const quotes = sources.flatMap(source => source.rows.filter(row => row.cents !== null));
    const renderList = sortableTable(list, 'Strike pricing');
    const issuerLists = [...main.querySelectorAll('.plots [data-issuer]')].map(card => [
      card.dataset.issuer,
      sortableTable(card.querySelector('.rows'), card.querySelector('h2').textContent + ' exact quotes')
    ]);
    let close = spotInput.valueAsNumber;
    let closeDate = spotInput.dataset.asOf;
    let customSpot = false;
    let visibleQuotes = [];
    let quoteEmptyMessage = '';
    const valueOf = input => input.validity.valid && input.valueAsNumber > 0 ? input.valueAsNumber : null;
    const spot = () => valueOf(spotInput);
    const target = () => valueOf(amountInput);
    const desks = sources.filter(source => source.spreadBps === null);
    const renderSummaries = mountSummaries(spot, target, () => customSpot ? null : closeDate);
    const hasQuotedSN200 = sources.some(source => source.id === 'sn-200' && source.upfrontBps);
    const estimatesAt = iv => desks.flatMap(desk => deskSpreadEstimates(desk, iv?.get(desk.asOf), root.SNStrikeModel))
      .filter(source => !hasQuotedSN200 || source.id !== 'sn-desk-200');
    let estimates = estimatesAt();
    const summarized = () => desks.flatMap(desk => [
      desk, ...estimates.filter(source => source.issuer === desk.issuer),
      ...sources.filter(source => source.issuer === desk.issuer && source.spreadBps !== null)
    ]);
    renderSummaries(summarized());
    const download = document.getElementById('pricing-download');
    const exportStatus = document.getElementById('pricing-export-status');
    const pdfStyle = document.getElementById('pricing-pdf-style');
    const pdfButtons = [...main.querySelectorAll('[data-pdf]')];
    function updateDownloadLabels() {
      const {value:id, label} = pdfStyle.selectedOptions[0];
      for (const button of pdfButtons) {
        const action = button.dataset.pdf === 'summary' ? 'Download 2-page summary' : 'Download PDF';
        button.querySelector('[data-pdf-label]').textContent = action + ' · ' + label;
        button.dataset.pdfStyle = id;
      }
    }
    pdfStyle.addEventListener('change', updateDownloadLabels);
    updateDownloadLabels();

    let exporting = false;
    for (const button of pdfButtons) {
      button.addEventListener('click', async () => {
        const summaryOnly = button.dataset.pdf === 'summary';
        if (exporting || (!summaryOnly && (!spot() || !target()))) return;
        const design = root.AccumulatorFullPackThemes.select(pdfStyle.value);
        exporting = true;
        button.parentElement.append(exportStatus);
        exportStatus.textContent = 'Preparing ' + design.label + '…';
        try {
          const edition = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Singapore'}).format(new Date());
          const report = await root.Accumulator3DPdf.render({
            jsPDF: root.jspdf.jsPDF, pricing: api, sources, edition, summaryOnly,
            spot: spot(), target: target(), closeDate: customSpot ? null : closeDate
          }, design.id);
          const url = URL.createObjectURL(new Blob([report.bytes], {type: 'application/pdf'}));
          const link = document.createElement('a');
          link.href = url;
          link.download = report.filename;
          document.body.append(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
          exportStatus.textContent = report.pages.length + '-page PDF ready · ' + design.label;
        } catch (error) {
          console.error('Accumulator PDF', error);
          exportStatus.textContent = 'PDF unavailable. Refresh the page and try again.';
        } finally {
          exporting = false;
        }
      });
    }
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

    const deskText = spread.querySelector('[data-desk-label]');
    function renderPricing() {
      const desk = desks.find(source => source.issuer === dataset.value);
      deskText.textContent = deskLabel(desk);
      const asMatrix = layout.querySelector(':checked').value === 'matrix';
      const estimated200 = spread.querySelector('[value="desk-200"]');
      estimated200.disabled = hasQuotedSN200 && dataset.value === 'sn';
      estimated200.parentElement.hidden = estimated200.disabled;
      if (estimated200.disabled && estimated200.checked) spread.querySelector('[value="200"]').checked = true;
      const selection = spread.querySelector(':checked').value;
      const table = selection.startsWith('desk-') ?
        estimates.find(source => source.id === dataset.value + '-' + selection) :
        sources.find(source => source.id === sourceId(dataset.value, selection === 'desk' ? null : Number(selection)));
      const label = table.upfrontBps ? table.issuer.toUpperCase() + ' ' + table.upfrontBps + ' bp upfront' : table.label;
      const sourceNote = label + ' · ' + formatDay(table.asOf) + (table.theoretical ?
        (Number.isFinite(table.iv) ? ' · Based on ' + summaryStrike(table.iv * 100) + ' 30-day IV.' : ' · Dated IV unavailable.') :
        ' · Indicative pricing.');
      if (basis.textContent !== sourceNote) basis.textContent = sourceNote;
      const raw = table.rows;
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
      download.disabled = !spotValid || !targetValid;
      exportStatus.textContent = '';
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
      document.dispatchEvent(new Event('accumulator:3d-spot'));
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
    amountInput.addEventListener('input', updateSpot);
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
    refreshAmounts();
    root.Accumulator3DHistory.load().then(({iv}) => {
      estimates = estimatesAt(iv);
      renderSummaries(summarized());
      if (spread.querySelector(':checked').value.startsWith('desk-')) renderPricing();
    });
    return {
      quotes, spot,
      usdTerms(row) {
        const {strikePrice, koPrice} = amounts(row, spot(), null);
        return money(strikePrice) + ' strike · ' + money(koPrice) + ' KO';
      },
      sizingTerms(row) {
        const sized = amounts(row, spot(), target());
        if (sized.dailyShares === null) return '';
        const pairs = [
          ['shares', 'Shares/day', sharesLabel(sized.dailyShares)],
          ['sizing', sized.estimated ? 'Est. min shares' : 'Min shares', minimumLabel(sized)],
          ['sizing', 'Full shares', sharesLabel(sized.fullShares)],
          ['nominal', 'Nominal USD', nominalLabel(sized.nominal)]
        ];
        return pairs.map(([detail, label, value]) => '<div' + detailAttr(detail) +
          '><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('');
      },
      showQuoteRows(rows, emptyMessage) {
        visibleQuotes = rows;
        quoteEmptyMessage = emptyMessage;
        renderIssuerTables();
      },
      setClose(price, asOf) {
        close = cents(price) / 100;
        closeDate = asOf;
        spotInput.dataset.asOf = asOf;
        closeLabel.textContent = 'NVDA regular close · ' + date.format(new Date(asOf + 'T12:00:00Z')) + ' · ' + money(close);
        if (customSpot) return;
        spotInput.value = close;
        updateSpot();
      }
    };
  }

  // Compact simulator uses the same summaries and PDF renderer, without mounting 3D plots.
  function mountSummary(spot, target) {
    const sources = pricingSources(root.AccumulatorQuotes, root.AccumulatorSpreadQuotes);
    mountSummaries(spot, target)(sources);
    const button = document.querySelector('#strike-summary [data-pdf="summary"]');
    const status = document.createElement('span');
    status.className = 'pricing-help';
    status.setAttribute('role', 'status');
    button.after(status);
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      button.disabled = true;
      status.textContent = 'Preparing Swiss Grid…';
      try {
        const edition = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Singapore'}).format(new Date());
        const report = await root.Accumulator3DPdf.render({
          jsPDF: root.jspdf.jsPDF, pricing: api, sources, edition, summaryOnly: true,
          spot: spot(), target: target(), closeDate: null
        }, 'swiss-grid');
        const url = URL.createObjectURL(new Blob([report.bytes], {type:'application/pdf'}));
        const link = document.createElement('a');
        link.href = url;
        link.download = report.filename;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        status.textContent = report.pages.length + '-page PDF ready · Swiss Grid';
      } catch (error) {
        console.error('Accumulator summary PDF', error);
        status.textContent = 'PDF unavailable. Refresh the page and try again.';
      } finally { button.disabled = false; }
    });
  }

  const api = {flatten, amounts, pricingSources, deskSpreadEstimates, summarySpreads, summaryRows, summarySourceOrder, summaryStrike, heatBand};
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.Accumulator3DPricing = {...api, mount, mountSummary};
  }
})(globalThis);
