(() => {
  'use strict';
  const modes = [
    ['combined','Puts | Strike | Calls'],
    ['separate','Separate puts and calls'],
    ['percent','% strike ladder'],
    ['scenario','Scenario prices'],
    ['quick','Quick spot check']
  ];

  const styles = `
    #pricing-matrices{min-width:0;scroll-margin-top:14px}
    #pricing-matrices .pm-toolbar{display:flex;gap:12px;align-items:end;justify-content:space-between;flex-wrap:wrap;margin-bottom:12px}
    #pricing-matrices .pm-inputs{display:flex;gap:8px;align-items:end;flex-wrap:wrap}
    #pricing-matrices label{display:grid;gap:3px;color:var(--muted);font-size:.77rem;font-weight:700}
    #pricing-matrices input{width:7rem}
    #pricing-matrices .pm-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}
    #pricing-matrices .pm-tabs button{min-height:36px;padding:.35rem .65rem;font-size:.83rem}
    #pricing-matrices .pm-explanation,#pricing-matrices .pm-legend,#pricing-matrices .pm-status{font-size:.80rem;color:var(--muted);margin:6px 0}
    #pricing-matrices .pm-explanation strong,#pricing-matrices .pm-status{color:var(--ink)}
    #pricing-matrices .pm-status:empty{display:none}
    #pricing-matrices .pm-block{margin-top:10px;min-width:0}
    #pricing-matrices .pm-block h3{font-size:.96rem;margin-bottom:6px}
    #pricing-matrices .pm-wrap{overflow:auto;max-width:100%;border:1px solid var(--line);border-radius:10px;background:var(--paper)}
    #pricing-matrices .pm-grid{width:100%;min-width:max-content;border-collapse:separate;border-spacing:0;text-align:right;font-size:.80rem;font-variant-numeric:tabular-nums}
    #pricing-matrices :is(th,td){border-bottom:1px solid var(--line);padding:5px 7px;white-space:nowrap}
    #pricing-matrices tbody tr:last-child>*{border-bottom:0}
    #pricing-matrices thead th{vertical-align:middle;text-align:center;background:#f5f3f8;min-width:66px;line-height:1.14}
    #pricing-matrices thead .pm-band{min-width:0}
    #pricing-matrices .pm-band{font-size:.78rem;letter-spacing:.015em;text-align:center}
    #pricing-matrices .pm-put{color:#0f665d;background:#f0f9f7}
    #pricing-matrices .pm-call{color:#553191;background:#f5f0ff}
    #pricing-matrices .pm-date{display:block;margin-top:3px;font-size:.64rem;color:var(--muted);font-weight:500}
    #pricing-matrices .pm-strike{position:sticky;left:0;z-index:2;min-width:86px;background:#f7f5fa;box-shadow:1px 0 var(--line);text-align:center}
    #pricing-matrices .pm-paired .pm-strike{right:0;box-shadow:-1px 0 var(--line),1px 0 var(--line)}
    #pricing-matrices tbody .pm-atm>*{background:#faf6ff}
    #pricing-matrices tbody .pm-atm>.pm-strike{background:#e9dcff;color:#5428a0}
    #pricing-matrices .pm-strike span{font-weight:500;font-size:.70rem;color:var(--muted);display:block}
    #pricing-matrices .pm-put-edge{border-right:1px solid #c8b6e6}
    #pricing-matrices .pm-call-edge{border-left:1px solid #c8b6e6}
    #pricing-matrices .pm-premium{display:flex;flex-direction:column;align-items:flex-end;gap:0;min-height:29px;min-width:48px;width:100%;padding:2px 1px;border:1px solid transparent;background:transparent;font-size:.80rem;line-height:1.15;border-radius:5px}
    #pricing-matrices .pm-model{color:#5e36a2}
    #pricing-matrices .pm-quote{color:#164d44}
    #pricing-matrices .pm-premium.pm-picked{background:#f2e7ff;border-color:#8b5fcf;box-shadow:inset 0 0 0 1px #8b5fcf}
    #pricing-matrices .pm-check{font-size:.64rem;color:#5b21b6;padding-left:3px}
    #pricing-matrices .pm-capture{display:flex;align-items:end;flex-wrap:wrap;gap:8px;margin:10px 0}
    #pricing-matrices .pm-capture input{width:min(245px,65vw);min-height:35px;padding:4px 8px;border:1px solid #cfc9db;border-radius:7px}
    #pricing-matrices .pm-premium:hover{border-color:#b39ad9;background:#f3ebff}
    #pricing-matrices .pm-premium:focus-visible{outline-offset:0}
    #pricing-matrices .pm-kind{font-size:.62rem;font-weight:750;color:var(--muted);margin-left:3px}
    #pricing-matrices .pm-premium small{display:block;font-size:.64rem;font-weight:550}
    #pricing-matrices .pm-positive{color:var(--jade,#047857)}
    #pricing-matrices .pm-negative{color:var(--red,#b91c1c)}
    #pricing-matrices .pm-none{color:var(--muted);font-size:.73rem}
    #pricing-matrices .pm-data-key{display:inline-flex;gap:4px;align-items:center;margin-right:10px;font-weight:750}
    #pricing-matrices .pm-quick{display:flex;gap:8px;align-items:end;flex-wrap:wrap;margin:9px 0}
    #pricing-matrices [hidden]{display:none}
    @media(max-width:620px){
      #pricing-matrices .pm-toolbar{gap:8px}
      #pricing-matrices .pm-toolbar h2{line-height:1.2}
      #pricing-matrices .pm-tabs button{min-height:40px}
      #pricing-matrices :is(th,td){padding:5px 6px}
      #pricing-matrices .pm-premium{min-height:29px}
    }
  `;

  const shortDate = new Intl.DateTimeFormat('en-SG', { day:'numeric', month:'short', timeZone:'UTC' });
  let element;
  let api;
  let view = 'combined';
  let quickSpot = null;
  let prices = new Map();
  let lastRender = '';
  let activeTable = '';
  let picking = false;
  let renderedView = null;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char =>
      ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
  }

  function get(id) {
    return element.querySelector('#' + id);
  }

  function positiveSpot(value) {
    return Number.isFinite(value) && value >= 1 && value <= 10000;
  }

  function dollarRows(spot) {
    const center = Math.max(1, Math.round(spot));
    const anchor = Math.round(spot / 10) * 10;
    const rows = [{ strike: center, center: true, label: 'Reference', spot }];
    for (let offset = -50; offset <= 50; offset += 10) {
      const strike = anchor + offset;
      if (!offset || strike <= 0 || strike === center) continue;
      rows.push({ strike, center: false, label: (offset > 0 ? '+' : '−') + api.formatStrike(Math.abs(offset)), spot, anchor, offset });
    }
    return rows.sort((a,b) => a.strike - b.strike);
  }

  function percentageRows(spot) {
    return [-25,-20,-15,-10,-5,0,5,10,15,20,25].map(move => ({
      strike: Math.max(1, Math.round(spot * (1 + move / 100))),
      center: move === 0,
      label: move === 0 ? 'Reference' : (move > 0 ? '+' : '−') + api.formatPercent(Math.abs(move)),
      spot, move
    }));
  }

  function strikeButton(row) {
    const label = api.formatStrike(row.strike);
    if (row.move !== undefined) return mathButton(label, 'Percentage strike',
      'Strike = max(1, round(reference spot × (1 + move ÷ 100)))',
      ['Reference spot = ' + api.mathUSD(row.spot) + ' · move = ' + row.move + '%',
        'Rounded strike = ' + api.mathUSD(row.strike)]);
    if (row.center) return mathButton(label, 'Reference strike',
      'Strike = max(1, round(reference spot to the nearest dollar))',
      ['Reference spot = ' + api.mathUSD(row.spot) + ' → strike ' + api.mathUSD(row.strike)]);
    return mathButton(label, 'Strike on the US$10 grid',
      'Strike = round(reference spot ÷ 10) × 10 + grid offset',
      ['Reference spot = ' + api.mathUSD(row.spot) + ' → grid anchor ' + api.mathUSD(row.anchor),
        'Grid offset = ' + api.mathUSD(row.offset) + ' → strike ' + api.mathUSD(row.strike)]);
  }

  function formatChange(delta) {
    if (!Number.isFinite(delta)) return null;
    return (delta >= .005 ? '+' : delta <= -.005 ? '−' : '') + api.formatPrice(Math.abs(delta));
  }

  function rangeLabel(term) {
    if (!term.date) return { full: 'No listed expiry', short: '—' };
    const date = new Date(term.date + 'T00:00:00Z');
    if (!Number.isFinite(date.valueOf())) return { full: term.label || term.date, short: term.label || term.date };
    return {
      full: term.label || term.date,
      short: shortDate.format(date)
    };
  }

  function expiryHead(term, side, edge) {
    const { full, short } = rangeLabel(term);
    const month = term.month + 'M';
    const caption = term.date ? mathButton(month, 'Listed expiry for the ' + month + ' target',
      'Use the listed expiry closest to the target calendar month',
      ['Selected US expiry = ' + term.date, 'Calendar days from the snapshot = ' + term.offsetDays],
      'One listed expiry may serve more than one month when dates are sparse.') : escapeHtml(month);
    return '<th class="pm-' + (side === 'P' ? 'put' : 'call') + (edge ? ' pm-' + edge + '-edge' : '') +
      '" scope="col" title="' + escapeHtml(full) + '">' + caption +
      '<span class="pm-date">' + escapeHtml(short) + '</span></th>';
  }

  function priceCell(term, row, side, options) {
    const edge = options.paired && term.month === 1 ? (side === 'P' ? ' pm-put-edge' : ' pm-call-edge') : '';
    const unavailable = label => '<td class="pm-none' + edge + '">' + label + '</td>';
    if (!term.date) return unavailable('—');
    if (options.scenario && Number.isFinite(term.offsetDays) && options.scenario.days > term.offsetDays) return unavailable('Expired');
    const option = api.cell({
      expiry: term.date,
      strike: row.strike,
      side,
      scenario: options.scenario,
      allowSynthetic: true
    });
    if (!option) return unavailable('—');
    const useQuote = options.market && Number.isFinite(option.market);
    const price = useQuote ? option.market : option.model;
    if (!Number.isFinite(price)) return unavailable('—');
    const label = api.formatPrice(price);
    const kind = useQuote ? 'market' : 'theoretical';
    const saved = {
      ...option,
      price,
      priceKind: kind,
      valueMode: useQuote ? 'quote' : 'model',
      view: options.viewName,
      marketSpot: options.marketSpot,
      month: term.month
    };
    if (useQuote) {
      saved.spot = options.marketSpot;
      saved.days = 0;
      saved.model = option.baseline;
      saved.effectiveIV = option.baselineIV ?? option.effectiveIV;
      saved.delta = Number.isFinite(option.baseline) ? 0 : null;
    }
    const item = String(prices.size);
    prices.set(item, saved);
    const caption = (side === 'P' ? 'put' : 'call') + ' · ' + api.formatStrike(row.strike) +
      ' strike · ' + term.month + 'M · ' + rangeLabel(term).full + ' · ' +
      (useQuote ? 'snapshot midpoint ' : 'theoretical premium ') + label;
    const verb = 'View calculation for ' + caption;
    const delta = options.delta ? formatChange(option.delta) : null;
    const color = option.delta > .004999 ? 'pm-positive' : option.delta < -.004999 ? 'pm-negative' : '';
    return '<td class="' + edge.trim() + '"><button type="button" class="pm-premium ' + (useQuote ? 'pm-quote' : 'pm-model') +
      '" data-pm-price="' + item + '" data-pm-caption="' + escapeHtml(caption) +
      '" title="' + escapeHtml(verb) + '" aria-label="' + escapeHtml(verb) +
      '"><span>' + escapeHtml(label) + (options.markKinds ? '<sup class="pm-kind" aria-hidden="true">' + (useQuote ? 'Q' : 'T') + '</sup>' : '') +
      '<sup class="pm-check" aria-hidden="true" hidden>✓</sup></span>' +
      (delta ? '<small class="pm-difference ' + color + '">' + escapeHtml(delta) + '</small>' : '') + '</button></td>';
  }

  function priceTable(title, expiries, rows, sides, options) {
    const paired = sides.length === 2;
    const split = { ...options, paired };
    const left = paired ? [...expiries].reverse() : [];
    const right = expiries;
    const rightSide = paired ? 'C' : sides[0];
    const header = paired
      ? '<tr><th scope="colgroup" class="pm-put pm-band" colspan="' + left.length + '">Puts</th>' +
        '<th class="pm-strike" scope="col" rowspan="2">Strike<br>USD</th>' +
        '<th scope="colgroup" class="pm-call pm-band" colspan="' + right.length + '">Calls</th></tr><tr>' +
        left.map(term => expiryHead(term, 'P', term.month === 1 ? 'put' : null)).join('') +
        right.map(term => expiryHead(term, 'C', term.month === 1 ? 'call' : null)).join('') + '</tr>'
      : '<tr><th scope="col" class="pm-strike">Strike<br>USD</th>' +
        right.map(term => expiryHead(term, rightSide, null)).join('') + '</tr>';
    const body = rows.map(row => {
      const strike = '<th class="pm-strike" scope="row">' + strikeButton(row) +
        (row.label ? '<span>' + escapeHtml(row.label) + '</span>' : '') + '</th>';
      return '<tr' + (row.center ? ' class="pm-atm"' : '') + '>' +
        left.map(term => priceCell(term, row, 'P', split)).join('') + strike +
        right.map(term => priceCell(term, row, rightSide, split)).join('') + '</tr>';
    }).join('');
    return '<div class="pm-block"><h3>' + escapeHtml(title) + '</h3><div tabindex="0" role="region" aria-label="' +
      escapeHtml(title + '. Scroll horizontally to see all expiries.') + '" class="pm-wrap' + (paired ? ' pm-paired' : '') +
      '"><table class="pm-grid"><thead>' + header + '</thead><tbody>' + body + '</tbody></table></div></div>';
  }

  function mount(root, adapter) {
    element = root;
    api = adapter;
    const style = document.createElement('style');
    style.textContent = styles;
    element.append(style);
    const markup = document.createElement('div');
    markup.innerHTML = `
      <div class="pm-toolbar">
        <div><h2 id="pricing-matrices-title">Option pricing tables</h2><p class="pm-explanation">Each column uses the nearest listed expiry to its calendar-month target.</p></div>
        <div class="pm-inputs">
          <label for="pm-reference">Reference spot (USD)<input id="pm-reference" type="number" min="1" max="10000" step="1" inputmode="numeric"></label>
          <button type="button" id="pm-reference-reset" class="small-button">Use baseline spot</button>
        </div>
      </div>
      <div class="pm-tabs" aria-label="Pricing table view">${modes.map(([id,label]) => `<button type="button" data-pm-view="${id}" aria-pressed="${id === view}">${label}</button>`).join('')}</div>
      <p class="pm-explanation" id="pm-context"></p>
      <div class="pm-quick" id="pm-quick-controls" hidden>
        <label for="pm-quick-spot">Quick spot (USD)<input id="pm-quick-spot" type="number" min="1" max="10000" step=".01" inputmode="decimal"></label>
        <button type="button" id="pm-quick-reset" class="small-button">Use scenario spot</button>
      </div>
      <div class="pm-capture">
        <button type="button" id="pm-pick-mode" class="small-button" aria-pressed="false">Mark contracts</button>
        <label for="pm-table-remarks">Table remarks<input id="pm-table-remarks" type="text" maxlength="500" placeholder="Optional notes for the PDF"></label>
        <button type="button" id="pm-save-table" class="small-button">Save this table</button>
        <a class="small-button" href="#saved-tables">Saved tables &amp; PDF</a>
      </div>
      <p class="pm-legend" id="pm-key"></p>
      <div id="pm-tables"></div>
      <p class="pm-status" id="pm-save-status" aria-live="polite"></p>`;
    element.append(markup);
    element.setAttribute('aria-labelledby','pricing-matrices-title');
    get('pm-reference').addEventListener('change', event => {
      const value = event.target.valueAsNumber;
      if (!positiveSpot(value)) {
        event.target.value = Math.max(1, Math.round(api.read().baselineSpot));
        return;
      }
      api.setReferenceSpot(value);
      render();
    });
    get('pm-reference-reset').addEventListener('click', () => {
      const state = api.read();
      api.setReferenceSpot(state.marketSpot);
      render();
    });
    get('pm-quick-spot').addEventListener('input', event => {
      const value = event.target.valueAsNumber;
      if (positiveSpot(value)) {
        quickSpot = value;
        render();
      }
    });
    get('pm-quick-spot').addEventListener('blur', () => {
      get('pm-quick-spot').value = quickSpot ?? api.read().scenario?.spot ?? '';
    });
    get('pm-quick-reset').addEventListener('click', () => {
      quickSpot = null;
      render();
    });
    get('pm-pick-mode').addEventListener('click', () => {
      picking = !picking;
      refreshPicks();
      get('pm-save-status').textContent = picking
        ? 'Select a premium to mark or unmark its contract for the table and PDF.'
        : 'Select a premium for its calculation and save it there.';
    });
    get('pm-save-table').addEventListener('click', () => {
      const snapshot = capture();
      if (!snapshot) return;
      const saved = api.saveTable?.(snapshot);
      if (saved) {
        get('pm-table-remarks').value = '';
        get('pm-save-status').textContent = 'Saved ' + saved.title + ' with ' +
          snapshot.picks.length + ' marked ' + (snapshot.picks.length === 1 ? 'contract.' : 'contracts.');
      }
    });
    element.addEventListener('click', event => {
      const modeButton = event.target.closest('[data-pm-view]');
      if (modeButton) {
        show(modeButton.dataset.pmView);
        return;
      }
      const priceButton = event.target.closest('[data-pm-price]');
      const record = priceButton && prices.get(priceButton.dataset.pmPrice);
      if (!record) return;
      if (picking) {
        const marked = api.pick?.(record);
        refreshPicks();
        get('pm-save-status').textContent = (marked ? 'Marked ' : 'Unmarked ') +
          priceButton.dataset.pmCaption + '.';
        return;
      }
      const [title, formula, steps, note] = api.priceDetails(record,record.valueMode === 'quote');
      if (view === 'scenario' && Number.isFinite(record.delta)) {
        steps.push('Change vs baseline = ' + api.mathUSD(record.model) + ' − ' + api.mathUSD(record.baseline) +
          ' = ' + api.mathUSD(record.delta) + ' per share');
      }
      showFigureMath(title,formula,steps,note,{ label: 'Save option', run: () => {
        if (api.save(record) === false) return;
        get('pm-save-status').textContent = 'Saved ' + (record.side === 'P' ? 'put' : 'call') + ' · ' +
          api.formatStrike(record.strike) + ' strike · ' + record.month + 'M · ' + api.formatPrice(record.price) + '.';
      } },priceButton);
    });
    render();
  }

  function show(next) {
    if (!modes.some(([id]) => id === next)) return;
    view = next;
    for (const button of element.querySelectorAll('[data-pm-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset.pmView === view));
    }
    render();
  }

  function render() {
    if (!element) return;
    const state = api.read();
    if (!state?.scenario || !state.expiries?.length) return;
    const { scenario, expiries, baselineSpot, marketSpot, basis } = state;
    const reference = positiveSpot(baselineSpot) ? baselineSpot : Math.max(1, marketSpot);
    const chosenQuick = quickSpot ?? Math.max(1, scenario.spot);
    if (document.activeElement !== get('pm-reference')) get('pm-reference').value = Math.round(reference);
    if (document.activeElement !== get('pm-quick-spot')) get('pm-quick-spot').value = chosenQuick;
    get('pm-quick-controls').hidden = view !== 'quick';
    const market = view === 'combined' || view === 'separate';
    const percentage = view === 'percent' || view === 'quick';
    const snapshotScenario = { ...scenario, days: 0, spot: reference, iv: 0, mode: 'shift' };
    const pricingScenario = view === 'scenario'
      ? scenario
      : view === 'quick'
        ? { ...scenario, spot: chosenQuick }
        : market && reference === marketSpot ? null : snapshotScenario;
    const signature = JSON.stringify([view, reference, marketSpot, basis, state.revision, expiries, pricingScenario,
      scenario.rate, scenario.dividend]);
    if (lastRender === signature) return;
    lastRender = signature;

    const descriptions = {
      combined: '<strong>Snapshot premiums by strike.</strong> Puts sit left of the strike and calls sit right. Month 1 is closest to the strike. The $10 grid extends to $50 either side of its rounded anchor.',
      separate: '<strong>One table per option type.</strong> Both use the same whole-dollar strike and $10 ladder as the combined view.',
      percent: '<strong>Theoretical prices for percentage strikes.</strong> Each strike applies the displayed move to the reference spot and rounds to the nearest dollar. Pricing uses day 0 and baseline IV.',
      scenario: '<strong>Same strikes, new model prices.</strong> The main sliders set the scenario spot, elapsed days and IV. The number below each premium is the change from its baseline model price.',
      quick: '<strong>Size strikes around a different spot.</strong> The quick spot drives both the strike ladder and the theoretical premiums. Elapsed days and IV come from the main sliders.'
    };
    const datedExpiries = expiries.map(term => term.date).filter(Boolean);
    const duplicate = new Set(datedExpiries).size !== datedExpiries.length;
    get('pm-context').innerHTML = descriptions[view] + ' ' +
      (duplicate ? 'An expiry can serve more than one target month when listed dates are sparse.' : '');
    const rows = percentage ? percentageRows(view === 'quick' ? chosenQuick : reference) : dollarRows(reference);
    const options = { scenario: pricingScenario, market, marketSpot, markKinds: market && state.dataMode === 'imported_cboe_csv', delta: view === 'scenario',
      viewName: modes.find(([id]) => id === view)[1] };
    const tableRoot = get('pm-tables');
    const scroll = Array.from(tableRoot.querySelectorAll('.pm-wrap'), table => table.scrollLeft);
    const reposition = activeTable !== view;
    prices = new Map();
    if (view === 'separate') {
      tableRoot.innerHTML = priceTable('Puts by expiry', expiries, rows, ['P'], options) +
        priceTable('Calls by expiry', expiries, rows, ['C'], options);
    } else {
      const title = view === 'combined' ? 'Calls and puts by expiry' : modes.find(([id]) => id === view)[1];
      tableRoot.innerHTML = priceTable(title, expiries, rows, ['P','C'], options);
    }
    const hasQuotes = [...prices.values()].some(item => item.valueMode === 'quote');
    get('pm-key').innerHTML = (hasQuotes
      ? '<span class="pm-data-key pm-quote">Q · Quote midpoint</span><span class="pm-data-key pm-model">T · Theoretical premium</span> ' +
        'Quote prices stay at the imported snapshot. '
      : '<span class="pm-data-key pm-model">' + (options.markKinds ? 'T · ' : '') + 'Theoretical premium</span> ') +
      'USD per share. Click a price for its calculation and to save the option. Use Mark contracts to include picks in a saved table. ' +
      'Strike prices are rounded to whole dollars. Premiums display in whole dollars from $10, tenths below $10, $0.05 increments below $1, and cents below $0.20.' + (basis ? ' ' + escapeHtml(basis) : '');
    const tables = Array.from(tableRoot.querySelectorAll('.pm-wrap'));
    for (const [index, table] of tables.entries()) {
      if (reposition && table.classList.contains('pm-paired')) {
        const strikeColumn = table.querySelector('thead .pm-strike');
        const precedingWidth = Array.from(table.querySelectorAll('thead tr:nth-child(2) .pm-put'))
          .reduce((total, cell) => total + cell.offsetWidth, 0);
        table.scrollLeft = precedingWidth - (table.clientWidth - strikeColumn.offsetWidth) / 2;
      } else if (!reposition) {
        table.scrollLeft = scroll[index] ?? 0;
      }
    }
    activeTable = view;
    renderedView = {
      view, title: options.viewName, referenceSpot: view === 'quick' ? chosenQuick : reference,
      scenario: pricingScenario ?? { ...scenario, spot: marketSpot, days: 0, iv: 0, mode: 'shift' },
      basis, quoteDate: state.quoteDate, expiries
    };
    refreshPicks();
  }

  function refreshPicks() {
    if (!element) return;
    get('pm-pick-mode').setAttribute('aria-pressed', String(picking));
    for (const button of element.querySelectorAll('[data-pm-price]')) {
      const selected = api.isPicked?.(prices.get(button.dataset.pmPrice));
      const caption = button.dataset.pmCaption;
      button.classList.toggle('pm-picked', Boolean(selected));
      button.querySelector('.pm-check').hidden = !selected;
      const label = (picking ? selected ? 'Unmark ' : 'Mark ' : 'View calculation for ') + caption;
      button.setAttribute('aria-label', label);
      button.title = label;
      if (picking) button.setAttribute('aria-pressed', String(Boolean(selected)));
      else button.removeAttribute('aria-pressed');
    }
  }

  function capture() {
    if (!renderedView) return null;
    const {expiries, ...state} = renderedView;
    const groups = side => expiries.map((term, index) => ({
      header: (side === 'P' ? 'Put ' : 'Call ') + term.month + 'M · ' + (term.date ?? '—'),
      index
    }));
    const puts = groups('P');
    const calls = groups('C');
    const picked = new Map();
    const snapshots = Array.from(element.querySelectorAll('.pm-block'), block => {
      const table = block.querySelector('.pm-grid');
      const paired = table.parentElement.classList.contains('pm-paired');
      const strikeColumn = paired ? expiries.length : 0;
      const title = block.querySelector('h3').textContent;
      const headers = paired
        ? [...puts.toReversed().map(x=>x.header), 'Strike (USD)', ...calls.map(x=>x.header)]
        : ['Strike (USD)', ...(title.startsWith('Puts') ? puts : calls).map(x=>x.header)];
      const rows = Array.from(table.tBodies[0].rows, row => Array.from(row.cells, cell => {
        const button = cell.querySelector('[data-pm-price]');
        const premium = button ? prices.get(button.dataset.pmPrice) : null;
        const selected = premium ? Boolean(api.isPicked?.(premium)) : false;
        if (selected) {
          const key = JSON.stringify([premium.uid,premium.spot,premium.days,premium.price,premium.valueMode,premium.effectiveIV]);
          picked.set(key,premium);
        }
        const parts = cell.tagName === 'TH' ? [cell.firstChild.textContent, cell.querySelector('span')?.textContent] :
          button ? [button.querySelector('span').firstChild.textContent, button.querySelector('.pm-kind')?.textContent,
            button.querySelector('.pm-difference')?.textContent] : [cell.textContent];
        return {text: parts.filter(Boolean).join(' '), selected};
      }));
      const columnGroups = paired ? [
        {label:'Puts · M1 to M12', columns: puts.map(x=>strikeColumn - x.index - 1)},
        {label:'Calls · M1 to M12', columns: calls.map(x=>strikeColumn + x.index + 1)}
      ] : undefined;
      return {title, headers, rows, strikeColumn, groups: columnGroups};
    });
    return {...state, remarks: get('pm-table-remarks').value, tables: snapshots, picks: Array.from(picked.values())};
  }

  window.NvdaMatrices = { mount, render, show, refreshPicks, capture };
})();
