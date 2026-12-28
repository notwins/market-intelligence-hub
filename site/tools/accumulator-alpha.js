/* The desktop split and compact navigation are a view of the original simulator.
   Hover only previews. A selection is committed through the native quote control. */
(() => {
  'use strict';
  const id = name => document.getElementById(name);
  const main = document.querySelector('main');
  const tabs = [...main.querySelectorAll('[data-alpha-tab]')];
  const group = {
    setup:'pricing', 'alpha-explorer':'pricing',
    library:'compare', 'sn-model-pricing':'compare', compare:'compare',
    overview:'scenarios', sim:'scenarios', after:'scenarios',
    'nvda-game-plan':'plan', 'nvda-strategies':'plan', 'short-put-game-plan':'plan',
    'full-page-pdf':'pdf', 'accumulator-reports':'pdf',
    'accumulator-guide':'notes', 'pricing-archive':'notes', 'notes-and-terms':'notes'
  };
  const shortcuts = {
    compare: [['library','Quote grids'],['sn-model-pricing','Strike model'],['compare','KO comparison']],
    scenarios: [['overview','Summary'],['client-sheet','Client PDF'],['delivery-sales-title','Sell shares'],
      ['chartTitle','Price path'],['ledger','Ledger'],['scenario-returns','Returns'],
      ['nvda-volatility-chart','Volatility'],['nvda-stress-context','Financials']],
    plan: [['nvda-game-plan','Rollover'],['nvda-strategies','Strategies'],['short-put-game-plan','Short puts']],
    pdf: [['full-page-pdf','Full PDF'],['accumulator-reports','Reports'],['client-sheet','Client sheet'],['ko-export','KO returns']],
    notes: [['pricing-archive','Price archive'],['notes-and-terms','Terms & sources'],['accumulator-guide','How to use']]
  };
  const jump = document.createElement('nav');
  jump.className = 'alpha-shortcuts alpha-index';
  jump.setAttribute('aria-label','Sections in this view');
  main.querySelector('.beta-display').after(jump);
  // Keep the panel elements themselves visible to Beta's section PDF renderer.
  // Hidden fields and invalid simulations retain their original hidden attributes.
  const containers = [];
  for (const panel of main.querySelectorAll(':scope > .panel, :scope > #sim, :scope > #alpha-explorer')) {
    const key = panel.id || panel.getAttribute('aria-labelledby');
    const wrapper = document.createElement('div');
    wrapper.dataset.alphaGroup = group[key] || 'notes';
    wrapper.dataset.alphaPanel = key;
    panel.before(wrapper);
    wrapper.append(panel);
    containers.push(wrapper);
  }
  const economics = document.createElement('div');
  economics.dataset.alphaGroup = 'pricing';
  economics.className = 'alpha-economics';
  id('alpha-explorer').parentElement.after(economics);
  economics.append(id('quote-case'));
  containers.push(economics);
  function activate(name) {
    if (main.dataset.view === name) return;
    main.dataset.view = name;
    for (const part of containers) part.classList.toggle('alpha-off',part.dataset.alphaGroup !== name);
    for (const tab of tabs) {
      if (tab.dataset.alphaTab === name) tab.setAttribute('aria-current','page');
      else tab.removeAttribute('aria-current');
    }
    jump.hidden = !shortcuts[name];
    jump.replaceChildren(...(shortcuts[name] || []).map(([target,label]) => {
      const link = document.createElement('a');
      link.href = '#' + target;
      link.textContent = label;
      return link;
    }));
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
  const bar = main.querySelector('.beta-display');
  function section(hash,scroll) {
    const key = hash.slice(1);
    const dest = id(key);
    const params = new URLSearchParams(key);
    const linkedPdf = params.get('pdf') === '1' || params.get('report') === '1' || params.get('view') === 'pdf';
    const view = dest?.closest('[data-alpha-group]')?.dataset.alphaGroup ||
      (linkedPdf ? 'pdf' : key.startsWith('gp-') ? 'plan' : 'pricing');
    activate(view);
    if (dest) {
      for (let el = dest; el; el = el.parentElement) if (el.tagName === 'DETAILS') el.open = true;
      if (scroll) dest.scrollIntoView({block:'start',behavior:'instant'});
    } else if (!hash && scroll) window.scrollTo({top:0,behavior:'instant'});
  }
  main.addEventListener('click', e => {
    const link = e.target.closest('a[href^="#"]');
    if (!link || e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return;
    if (link.closest('#alpha-links')) id('alpha-links').open = false;
    if (link.hasAttribute('data-alpha-tab')) {
      e.preventDefault();
      if (location.hash !== link.hash) history.pushState(null,'',link.hash);
      section(link.hash,false);
      if (main.getBoundingClientRect().top < -92) bar.scrollIntoView({block:'start',behavior:'instant'});
      return;
    }
    if (id(link.hash.slice(1))) section(link.hash,false);
  });
  window.addEventListener('hashchange', () => section(location.hash,true));
  document.addEventListener('accumulator:plot-comparison', () => activate('scenarios'), true);
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('#alpha-links')) id('alpha-links').open = false;
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && id('alpha-links').open) {
      id('alpha-links').open = false;
      id('alpha-links').querySelector('summary').focus();
    }
  });
  new ResizeObserver(() => main.style.setProperty('--alpha-bar', bar.offsetHeight + 'px')).observe(bar);
  section(location.hash,Boolean(location.hash));

  window.AccumulatorAlphaView = {
    label: q => q.product + (q.upfrontBps ? ' '+q.upfrontBps+' bp upfront' : '')
  };
  const api = window.Accumulator3DPricing;
  const model = window.AccumulatorModel;
  const tables = [Accumulator.pricingTables.find(t => t.id === 'sn'), Accumulator.additionalGrid,
    Accumulator.pricingTables.find(t => t.id === 'si')];
  const levels = tables.flatMap(table => api.flatten(table).filter(r => r.cents != null)
    .map(r => ({...r,key:[table.id,r.tenor,r.ko,r.g].join('-')})));
  const quotes = new Map(levels.map(q => [q.key,q]));
  const plot = window.AccumulatorQuotePlot(levels,new Map([[3,'#59636f'],[6,'#883d77'],[9,'#235e9b'],[12,'#217157']]),q=>q.key,true);
  const root = id('alpha-explorer');
  const chart = id('alpha-chart');
  const picker = id('quote');
  const number = new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
  const dollars = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
  const date = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const percent = cents => number.format(cents/100)+'%';
  const sourceName = t => t.upfrontBps ? 'SN '+t.upfrontBps+' bp' : t.label;
  const value = pct => id('spot').validity.valid ? dollars.format(model.percentagePriceCents(id('spot').valueAsNumber,pct)/100) : '—';
  const initialCamera = () => ({turn:31,tilt:23,axis:''});
  const closestQuote = () => quotes.get(picker.value);
  let camera = initialCamera();
  let source = tables[0];
  let tenor = closestQuote()?.tenor || 9;
  let previousId = '';
  let activeRows = [];
  let selectedKey = '';
  let highlight = '';
  function addChoice(parent, attr, key, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset[attr] = key;
    button.textContent = label;
    parent.append(button);
  }
  tables.forEach(t => addChoice(id('alpha-source'),'source',t.id,sourceName(t)));
  [3,6,9,12].forEach(m => addChoice(id('alpha-tenor'),'tenor',m,m+'M'));
  function highlightQuote(key) {
    if (highlight) root.querySelectorAll('.alpha-hover').forEach(node => node.classList.remove('alpha-hover'));
    const current = quotes.get(key);
    const selected = activeRows.find(q => q.key === selectedKey);
    const q = current || selected;
    const preview = id('alpha-preview');
    highlight = q?.key || '';
    if (!q) {
      preview.textContent = activeRows.length ? 'Select a strike to apply these terms.' : 'No strikes quoted for this tenor.';
      return;
    }
    if (current) root.querySelectorAll('[data-surface-key="'+q.key+'"]').forEach(node=>node.classList.add('alpha-hover'));
    const mode = q === selected ? 'Applied' : 'Preview';
    preview.innerHTML = '<span>'+mode+'</span><b>'+percent(q.cents)+' · '+value(q.cents/100)+'</b>'+
      '<span>KO '+q.ko+'% · '+value(q.ko)+'</span><span>'+q.g+' GM · '+q.tenor+'M</span>';
  }
  function draw() {
    chart.innerHTML = plot(activeRows,camera,selectedKey);
    if (!chart.querySelector('[tabindex="0"]')) chart.querySelector('[data-surface-key]')?.setAttribute('tabindex','0');
    for (const b of root.querySelectorAll('[data-axis]')) b.setAttribute('aria-pressed',String(b.dataset.axis === camera.axis));
  }
  function renderGrid() {
    activeRows = levels.filter(q => q.issuer === source.id && q.tenor === tenor);
    for (const b of root.querySelectorAll('[data-source]')) b.setAttribute('aria-pressed',String(b.dataset.source === source.id));
    for (const b of root.querySelectorAll('[data-tenor]')) {
      b.setAttribute('aria-pressed',String(Number(b.dataset.tenor) === tenor));
      b.disabled = !levels.some(q => q.issuer === source.id && q.tenor === Number(b.dataset.tenor));
      b.title = b.disabled ? 'No quote for this tenor' : b.dataset.tenor + ' months';
    }
    id('alpha-asof').textContent = date.format(new Date(source.asOf+'T12:00:00Z'))+' · '+activeRows.length+' quotes';
    const focusKey = document.activeElement?.dataset.surfaceKey;
    const focusInChart = chart.contains(document.activeElement);
    id('alpha-rows').innerHTML = [130,125,120,115,110,105].map(ko => {
      const cells = [1,2,3].map(g => {
        const q = activeRows.find(r => r.ko === ko && r.g === g);
        if (!q) return '<td><span aria-label="No quote" title="No quoted strike">—</span></td>';
        const strike = percent(q.cents);
        const amount = value(q.cents/100);
        return '<td><button type="button" data-surface-key="'+q.key+'" data-band="'+api.heatBand(q.cents)+
          '" aria-label="'+ko+'% knock-out, '+g+' guaranteed months, strike '+strike+', '+amount+
          '" aria-pressed="'+(q.key===selectedKey)+'">'+strike+'<small>'+amount+'</small></button></td>';
      }).join('');
      return '<tr><th scope="row">'+ko+'%</th>'+cells+'</tr>';
    }).join('');
    draw();
    highlightQuote();
    if (focusKey) (focusInChart ? chart : id('alpha-rows')).querySelector('[data-surface-key="'+focusKey+'"]')?.focus({preventScroll:true});
  }
  function sync() {
    const live = window.AccumulatorMarket.getClientSelection();
    const q = closestQuote();
    selectedKey = q && id('strikeBasis').value === 'quote' && live ? q.key : '';
    if (q && picker.value !== previousId) {
      source = tables.find(t => t.id === q.issuer);
      tenor = q.tenor;
    }
    previousId = picker.value;
    const summary = id('alpha-selection');
    if (!live) summary.textContent = 'Check your inputs before exporting.';
    else {
      const {quote,simulation} = live;
      const label = quote.product+(quote.upfrontBps?' '+quote.upfrontBps+' bp':'');
      summary.textContent = (selectedKey ? 'Applied' : 'Current setup')+' · '+label+' · '+quote.months+'M · '+quote.minimum+
        ' GM · Strike '+dollars.format(simulation.strike)+' · KO '+dollars.format(simulation.ko);
    }
    renderGrid();
  }
  function apply(key) {
    const q = quotes.get(key);
    if (!q || !activeRows.includes(q)) return;
    picker.value = key;
    id('strikeBasis').value = 'quote';
    picker.dispatchEvent(new Event('change',{bubbles:true}));
    scheduleSync();
  }
  let pending = false;
  function scheduleSync() {
    if (pending) return;
    pending = true;
    queueMicrotask(() => { pending = false; sync(); });
  }
  document.addEventListener('accumulator:inputs',scheduleSync);
  document.addEventListener('accumulator:chart-selection',scheduleSync);
  id('pricing-inputs').addEventListener('input',scheduleSync);
  root.addEventListener('click',e => {
    const node = e.target.closest('button,[data-surface-key]');
    if (!node) return;
    const d = node.dataset;
    if (d.surfaceKey) apply(d.surfaceKey);
    else if (d.source || d.tenor) {
      source = tables.find(t => t.id === d.source) || source;
      tenor = Number(d.tenor) || tenor;
      if (!levels.some(q => q.issuer === source.id && q.tenor === tenor)) {
        tenor = levels.find(q => q.issuer === source.id).tenor;
      }
      renderGrid();
    } else if (d.angle || d.axis != null) {
      camera = d.angle ? {turn:camera.turn + Number(d.angle),tilt:camera.tilt || 23,axis:''} :
        d.axis ? {turn:d.axis === 'ko' ? 0 : 90,tilt:0,axis:d.axis} : initialCamera();
      draw();
    }
  });
  for (const name of ['pointerover','focusin']) root.addEventListener(name,e => {
    const node = e.target.closest('[data-surface-key]');
    if (node && e.pointerType !== 'touch') highlightQuote(node.dataset.surfaceKey);
  });
  for (const name of ['pointerout','focusout']) root.addEventListener(name,e => {
    if (e.target.closest('[data-surface-key]') && !e.relatedTarget?.closest?.('[data-surface-key]')) highlightQuote();
  });
  root.addEventListener('keydown',e => {
    const node = e.target.closest('[data-surface-key]');
    if (!node) return;
    const q = quotes.get(node.dataset.surfaceKey);
    if (['Enter',' '].includes(e.key) && chart.contains(node)) {
      e.preventDefault();
      apply(q.key);
      return;
    }
    if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const horizontal = ['ArrowLeft','ArrowRight'].includes(e.key);
    const step = ['ArrowRight','ArrowUp'].includes(e.key) ? 1 : -1;
    const axis = horizontal ? 'g' : 'ko';
    const peer = horizontal ? 'ko' : 'g';
    const next = activeRows.filter(r => r[peer] === q[peer] && (r[axis]-q[axis])*step > 0)
      .sort((a,b) => (a[axis]-b[axis])*step)[0];
    if (next) (chart.contains(node) ? chart : id('alpha-rows')).querySelector('[data-surface-key="'+next.key+'"]').focus();
  });
  let drag;
  chart.addEventListener('pointerdown',e => {
    if (e.button || !e.isPrimary || e.target.closest('[data-surface-key]')) return;
    drag = {x:e.clientX,y:e.clientY,initial:camera};
    chart.setPointerCapture(e.pointerId);
  });
  chart.addEventListener('pointermove',e => {
    if (!drag || !chart.hasPointerCapture(e.pointerId)) return;
    camera = {turn:drag.initial.turn + (e.clientX-drag.x)*.55,
      tilt:Math.max(-45,Math.min(55,(drag.initial.tilt||23) - (e.clientY-drag.y)*.38)),axis:''};
    draw();
  });
  chart.addEventListener('lostpointercapture',() => { drag = null; });
  sync();
})();
