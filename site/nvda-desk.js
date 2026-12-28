/* Display controls delegate to the original section links, selectors and PDF form. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const main = document.querySelector('main.nv-main');
  const nav = main?.querySelector('nav.nv-jump');
  const download = byId('nv-full-print');
  if (!main || !nav || !download) return;
  function make(tag, cls, label) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (label) el.textContent = label;
    return el;
  }
  function button(label, action) {
    const el = make('button', 'nv-desk-control', label);
    el.type = 'button';
    el.addEventListener('click', action);
    return el;
  }
  function jump(section, label) {
    const a = make('a', 'nv-desk-jump', label);
    a.href = '#' + section;
    return a;
  }
  function group(name) {
    const node = make('div', 'nv-desk-choices');
    node.setAttribute('role', 'group');
    node.setAttribute('aria-label', name);
    return node;
  }

  const hero = main.querySelector('.nv-hero-links');
  hero.querySelector('#nv-presenter-open').before(jump('nv-market-title', 'Price chart'), jump('price-simulator', 'Simulator'));
  const directory = make('dialog', 'nv-directory');
  directory.id = 'nv-directory';
  directory.setAttribute('aria-labelledby', 'nv-directory-title');
  const title = make('h2', '', 'NVIDIA History');
  title.id = 'nv-directory-title';
  const close = button('Close', () => directory.close());
  const top = make('div', 'nv-directory-title');
  top.append(title, close);
  directory.append(top);
  const list = make('div', 'nv-directory-links');
  const quick = [
    ['nvda-filed-statements', 'Filed statements'], ['nv-fin-metric-controls', 'Financial charts'],
    ['nvda-volatility-chart', 'Daily volatility'], ['nv-market-title', 'Price chart'],
    ['nvda-event-returns', 'Event moves'], ['price-simulator', 'Price simulator']
  ];
  const highlights = make('div', 'nv-directory-links nv-directory-highlights');
  for (const [id, label] of quick) if (byId(id)) highlights.append(jump(id, label));
  for (const a of nav.firstElementChild.querySelectorAll('a[href^="#"]')) {
    list.append(jump(a.hash.slice(1), a.textContent.trim()));
  }
  directory.append(make('h3', '', 'Charts and tables'), highlights, make('h3', '', 'All sections'), list);
  document.body.append(directory);
  const open = button('Sections', () => directory.showModal());
  open.setAttribute('aria-haspopup', 'dialog');
  open.setAttribute('aria-controls', directory.id);
  const pdf = button('PDF', () => download.click());
  pdf.setAttribute('aria-label', 'Choose NVIDIA PDF sections');
  pdf.setAttribute('aria-haspopup', 'dialog');
  pdf.setAttribute('aria-controls', 'nv-pdf-sections');
  const syncDownload = () => { pdf.disabled = download.disabled; };
  syncDownload();
  new MutationObserver(syncDownload).observe(download, { attributes: true, attributeFilter: ['disabled'] });
  const tools = make('div', 'nv-rail-actions');
  tools.append(open, pdf);
  nav.append(tools);
  directory.addEventListener('click', event => {
    if (event.target.closest('a[href]')) directory.close();
  });
  directory.addEventListener('close', () => { directory.scrollTop = 0; });
  const form = byId('nv-pdf-form');
  const options = form.querySelector('.nv-pdf-options');
  const boxes = Array.from(options.querySelectorAll('input[type=checkbox][name=section]'));
  const presets = group('PDF selections');
  const choices = [
    ['Standard', box => box.defaultChecked],
    ['All', () => true],
    ['Research', box => box.value === 'customer-revenue'],
    ['Market', box => ['market', 'peer-shares', 'sources'].includes(box.value)]
  ];
  const selections = make('output', 'nv-pdf-count');
  const updateCount = () => {
    const usable = boxes.filter(box => !box.disabled);
    selections.textContent = usable.filter(box => box.checked).length + ' of ' + usable.length + ' selected';
    presets.querySelectorAll('button').forEach((el, i) => {
      el.setAttribute('aria-pressed', String(usable.every(box => box.checked === choices[i][1](box))));
    });
  };
  for (const [name, check] of choices) {
    const select = button(name, () => {
      for (const box of boxes) if (!box.disabled) box.checked = check(box);
      form.dispatchEvent(new Event('change', {bubbles: true}));
      options.scrollTop = 0;
    });
    presets.append(select);
  }
  options.before(presets);
  form.querySelector('.nv-pdf-actions').prepend(selections);
  form.addEventListener('change', updateCount);
  updateCount();

  function choose(control, value) {
    if (control.disabled || control.value === value) return;
    if (!Array.from(control.options).some(opt => opt.value === value && !opt.disabled)) return;
    control.value = value;
    control.dispatchEvent(new Event('change', {bubbles: true}));
  }
  // Use the same select and change handler for every shortcut, including linked charts.
  function choicesFor(id, label, links) {
    const control = byId(id);
    const row = group(label);
    row.dataset.nvFor = id;
    const actions = links.map(([key, name]) => {
      const el = button(name, () => choose(control, key));
      el.dataset.nvOption = key;
      el.setAttribute('aria-controls', id);
      row.append(el);
      return el;
    });
    const sync = () => {
      for (const el of actions) {
        const opt = Array.from(control.options).find(option => option.value === el.dataset.nvOption);
        el.hidden = !opt || opt.disabled || opt.hidden;
        el.disabled = control.disabled;
        el.setAttribute('aria-pressed', String(control.value === el.dataset.nvOption));
        if (opt) el.title = opt.textContent;
      }
      const complete = control.options.length > 0 && Array.from(control.options).every(opt =>
        opt.hidden || opt.disabled || actions.some(el => el.dataset.nvOption === opt.value));
      const label = control.closest('label');
      row.hidden = !complete || label.hidden || actions.every(el => el.hidden);
      label.classList.toggle('nv-choice-source', !row.hidden);
    };
    control.closest('label').after(row);
    control.addEventListener('change', sync);
    new MutationObserver(sync).observe(control, {childList: true, attributes: true, attributeFilter:['disabled']});
    document.addEventListener('change', sync);
    new MutationObserver(sync).observe(control.closest('label'), {attributes:true, attributeFilter:['hidden']});
    sync();
  }
  choicesFor('nv-market-range', 'Price chart range', [['12','1Y'],['36','3Y'],['60','5Y'],['120','10Y']]);
  choicesFor('nv-frequency', 'Reporting period', [['quarterly','Quarterly'],['annual','Annual']]);
  choicesFor('nv-fin-mode', 'Financial chart measure', [['actual','Actual'],['QoQ-amount','QoQ $'],['QoQ-rate','QoQ %'],['QoQ-points','QoQ pp'],['YoY-amount','YoY $'],['YoY-rate','YoY %'],['YoY-points','YoY pp']]);

  const order = byId('nv-peer-sort');
  const table = byId('nv-peer-rows').closest('table');
  const headers = Array.from(table.tHead.rows[0].cells).slice(3);
  const keys = ['revenue','income','assets','liabilities','margin','growth','cap','pe','pb','yield'];
  if (headers.length === keys.length && keys.every(key => Array.from(order.options).some(opt => opt.value === key))) {
    const sortButtons = headers.map((th, i) => {
      const action = button('', () => choose(order, keys[i]));
      const name = Array.from(order.options).find(opt => opt.value === keys[i]).textContent;
      action.title = 'Rank peers by ' + name.toLowerCase() + ', highest first';
      action.setAttribute('aria-label', action.title);
      action.dataset.nvRank = keys[i];
      action.setAttribute('aria-controls', 'nv-peer-rows');
      return action;
    });
    const refreshHeader = () => {
      headers.forEach((th, i) => {
        if (order.value === keys[i]) th.setAttribute('aria-sort', 'descending');
        else th.removeAttribute('aria-sort');
        // The original growth label is rewritten when the period changes.
        if (!th.contains(sortButtons[i])) th.append(sortButtons[i]);
      });
    };
    new MutationObserver(refreshHeader).observe(byId('nv-peer-growth-label'), {childList:true});
    order.addEventListener('change', refreshHeader);
    refreshHeader();
  }
  const dense = button('Compact rows', () => {
    const active = table.classList.toggle('nv-table-compact');
    dense.setAttribute('aria-pressed', String(active));
  });
  dense.setAttribute('aria-controls', 'nv-peer-rows');
  dense.setAttribute('aria-pressed', 'false');
  order.closest('label').after(dense);
})();
