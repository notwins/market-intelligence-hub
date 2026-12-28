/* Preserve each issuer's original data, calculator, chart renderer and report writer. */
(() => {
  'use strict';
  const ui = window.HubHistoryUI;
  const page = document.body.dataset.sharePage;
  const settings = {
    aapl:     ['Apple',     'simulator',       '#print-open',       'financial-frequency',    'financial-chart',      'market-chart'],
    alphabet: ['Alphabet',  'valuation',       '#ah-print',         'ah-fin-period',          'ah-fin-plot',          'ah-market-plot'],
    amzn:     ['Amazon',    'simulator',       '#amzn-print-open',  'amzn-financial-period',   'amzn-financial-chart', 'amzn-market-chart'],
    baba:     ['Alibaba',   'price-simulator', '[data-baba-pdf]',   'baba-frequency',         'baba-financial-chart', 'baba-market-chart'],
    msft:     ['Microsoft', 'valuation',       '#ms-download',      'ms-fin-frequency',       'ms-fin-chart',         'ms-market-chart'],
    tsmc:     ['TSMC',      'simulator',       '[data-print-open]', 'fin-frequency',          'fin-chart',            'market-chart']
  };
  if (!ui || !Object.hasOwn(settings, page)) return;
  const [company, simulator, pdf, frequency, financial, market] = settings[page];
  const { make, button, group, byId, choices } = ui;
  const header = document.querySelector('header#overview');
  const nav = document.querySelector('nav.jump,nav.ah-jump,nav.amzn-jump,nav.nv-jump');
  const original = header?.querySelector(pdf);
  if (!header || !nav || !original || !byId('market') || !byId(simulator)) return;
  const top = original.parentElement;
  top.classList.add('hd-commands');
  const grid = header.querySelector('[class*="hero-grid"]');
  grid?.classList.add('hd-hero-grid');
  // Keep all existing document links, commands and labels discoverable.
  const short = new Map([
    ['#financials', 'Financials'], ['#peers', 'Peers'], ['#competitors', 'Competitors'],
    ['#comparisons', 'Compare'], ['#book-value', 'Book value'], ['#research', 'Research'],
    ['#bos-research', 'BOS research']
  ]);
  function shorten(node, text) {
    if (!node || !text) return;
    const name = node.textContent.trim();
    if (!name || name === text) return;
    const label = Array.from(node.childNodes).find(t => t.nodeType === Node.TEXT_NODE && t.data.trim());
    if (!label) return;
    node.title = node.title || name;
    label.data = text;
  }
  for (const a of top.querySelectorAll('a[href]')) shorten(a, short.get(a.hash));
  shorten(original, page === 'aapl' ? 'Print / PDF' : 'Download PDF');
  const shortcuts = [['market','Price chart'], [simulator,'Simulator']];
  if (!top.querySelector('[href="#financials"]')) shortcuts.unshift(['financials','Financials']);
  const place = top.querySelector('button');
  for (const [id, text] of shortcuts) {
    const a = make('a','hd-addition hd-shortcut',text);
    a.href = '#' + id;
    top.insertBefore(a, place);
  }
  const rail = ui.sticky(nav);
  const priority = [[financial,'Financial chart'],[market,'Price chart'],[simulator,'Price simulator']];
  ui.directory(nav, company + ' History', rail, priority);
  const report = button(page === 'aapl' ? 'Print / PDF' : 'PDF', () => original.click(), 'hd-primary');
  report.dataset.shareReport = page;
  report.setAttribute('aria-label', 'Open ' + company + ' report options');
  report.setAttribute('aria-haspopup', 'dialog');
  if (original.hasAttribute('aria-controls')) report.setAttribute('aria-controls', original.getAttribute('aria-controls'));
  const syncReport = () => {
    report.disabled = original.disabled;
    report.hidden = original.hidden;
  };
  new MutationObserver(syncReport).observe(original, {attributes:true,attributeFilter:['disabled','hidden']});
  syncReport();
  rail.append(report);

  const recent = [['quarterly','Quarterly'],['annual','Annual']];
  const years = [['all','All'],['5','5Y'],['3','3Y'],['1','1Y']];
  const months = [['12','1Y'],['36','3Y'],['60','5Y'],['120','10Y']];
  const watch = [];
  function offer(id, caption, items) {
    const sync = choices(id, caption, items);
    if (sync) watch.push(sync);
  }
  const selections = {
    aapl: [['peer-frequency','Peer periods',recent]],
    alphabet: [['ah-market-range','Range',years],['ah-seg-period','Frequency',recent],
      ['ah-seg-mode','Measure',[['usd','USD'],['share','Share %']]],['ah-peer-period','Peer periods',recent]],
    amzn: [['amzn-market-range','Range',[['all','All'],...months.slice(0,3).reverse()]],
      ['amzn-segment-period','Frequency',recent],['amzn-credit-period','Frequency',recent],
      ['amzn-peer-frequency','Peer periods',recent]],
    baba: [['baba-market-window','Window',years]],
    msft: [['ms-market-range','Range',[...months,['240','20Y']]],['ms-comparison-period','Peer periods',recent]],
    tsmc: [['market-range','Observations',[['all','All'],['24','Last 24'],['12','Last 12']]],
      ['price-window','Window',months],['peer-frequency','Peer periods',recent]]
  };
  document.addEventListener('change', () => {
    queueMicrotask(() => { for (const sync of watch) sync(); });
  });

  // TSMC uses selectable SVG observations. Use only the points the page already renders.
  function bindPoints(id) {
    const chart = byId(id);
    const reading = byId(id.replace(/-chart$/, '-readout'));
    if (!chart || !reading || chart.closest('[data-private]')) return;
    const actions = group('Review chart observations', 'hd-points');
    const steps = group('Read observations');
    const sizes = group('Chart height');
    actions.append(steps, sizes);
    reading.after(actions);
    const points = () => [...chart.querySelectorAll('.target[data-point]')];
    const selected = nodes => nodes.findIndex(node => node.tabIndex === 0);
    function choose(delta) {
      const nodes = points();
      const i = delta ? selected(nodes) + delta : nodes.length - 1;
      nodes[i]?.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    }
    const prev = button('‹ Prev', () => choose(-1));
    const next = button('Next ›', () => choose(1));
    const latest = button('Latest', () => choose(0));
    const hold = button('Hold', () => {
      const fixed = hold.getAttribute('aria-pressed') !== 'true';
      hold.setAttribute('aria-pressed', String(fixed));
      hold.textContent = fixed ? 'Held' : 'Hold';
    });
    hold.setAttribute('aria-pressed','false');
    hold.title = 'Hold the value while moving the pointer. Select a point to change it.';
    chart.addEventListener('pointerenter', e => {
      if (e.target.matches('.target') && hold.getAttribute('aria-pressed') === 'true') e.stopPropagation();
    }, true);
    steps.append(prev, next, latest, hold);
    sizes.append(make('span','hd-label','Height'));
    for (const name of ['Small','Auto','Large']) {
      const control = button(name, () => {
        if (name === 'Auto') delete chart.dataset.plotSize;
        else chart.dataset.plotSize = name.toLowerCase();
        for (const other of sizes.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === control));
        chart.dispatchEvent(new Event('history-plot-resize'));
      });
      control.setAttribute('aria-pressed', String(name === 'Auto'));
      sizes.append(control);
    }
    for (const el of actions.querySelectorAll('button')) el.setAttribute('aria-controls',id);
    const sync = () => {
      const nodes = points();
      const index = selected(nodes);
      actions.hidden = nodes.length === 0 || chart.hidden;
      prev.disabled = index <= 0;
      next.disabled = index === nodes.length - 1;
    };
    new MutationObserver(sync).observe(chart,{childList:true,subtree:true,attributes:true,attributeFilter:['tabindex','hidden']});
    sync();
  }
  // TSMC redraws its original sections on local import or clear. Bind only the new nodes.
  function mountSections() {
    watch.length = 0;
    offer(frequency, 'Frequency', recent);
    for (const args of selections[page]) offer(...args);
    if (page === 'tsmc') for (const id of ['fin-chart','monthly-chart','market-chart']) bindPoints(id);
  }
  mountSections();
  if (page === 'tsmc') document.addEventListener('history-sections-ready', mountSections);
})();
