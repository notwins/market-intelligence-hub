/* Security master presentation only. Grouping, row identity, filtering, undo,
   saved workspaces and quote validation remain in the original tools. */
(() => {
  'use strict';
  const view = document.getElementById('view');
  if (!view) return;
  const id = key => document.getElementById(key);
  const one = (selector, parent = view) => parent?.querySelector(selector);
  const many = (selector, parent = view) => [...(parent?.querySelectorAll(selector) || [])];
  const node = (tag, css, text) => {
    const el = document.createElement(tag);
    el.className = css;
    if (text) el.textContent = text;
    return el;
  };
  const ui = { pane:'working', size:'compact', heat:true, precise:false, cards:null, autoQuotes:true, focus:null };
  function button(text, name, handler) {
    const b = node('button', 'pv-key', text);
    b.type = 'button';
    b.title = name;
    b.setAttribute('aria-label',name);
    b.addEventListener('click',handler);
    return b;
  }
  function bar(label, css='') {
    const row = node('div','pv-actions ' + css);
    row.setAttribute('role','group');
    row.setAttribute('aria-label',label);
    return row;
  }
  function active(b,on) { b.setAttribute('aria-pressed',String(on)); }
  function position(target, focus=target) {
    if (!target) return;
    if (focus) {
      if (!focus.matches('input,button,a,select,textarea,[tabindex]')) focus.tabIndex = -1;
      focus.focus({preventScroll:true});
    }
    target.scrollIntoView({block:'start',behavior:'instant'});
  }
  function sectionNames() {
    const compactNames = {'Explore':'Explore','Watchlists':'Lists','Saved screens':'Screens','Master Pivot':'Pivot','Data review':'Review'};
    const strip = document.querySelector('.top-subsections');
    for (const b of many('button[data-key=masterTab]',strip)) {
      const text = b.textContent.trim();
      if (!Object.hasOwn(compactNames,text) || b.hasAttribute('data-pv-short')) continue;
      b.dataset.pvShort = compactNames[text];
      if (!b.hasAttribute('title')) b.title = text;
      if (!b.hasAttribute('aria-label')) b.setAttribute('aria-label',text);
    }
  }
  function measure() {
    const top = document.querySelector('.shell > .topbar');
    if (!top) return;
    const height = Math.ceil(top.getBoundingClientRect().height);
    view.style.setProperty('--pv-top',Math.min(height,174) + 'px');
  }
  const axes = [
    ['standard','Category','category','currency'],
    ['type','Vendor type','vendorType','currency'],
    ['status','Quote status','quoteStatus','currency'],
    ['ar','Source AR','category','ar'],
    ['terms','Duration / CPN','duration','coupon']
  ];
  const order = [['working','Working'],['records','Records'],['original','Original'],['all','All']];
  const inPivot = selector => one(selector,id('master-grouping-pivot'));
  function group(y,x,origin) {
    const rows = inPivot('[data-gp-direct-y]'), cols = inPivot('[data-gp-direct-x]');
    if (!rows || !cols || y===x || rows.disabled || cols.disabled) return;
    if (![...rows.options].some(o => !o.disabled && o.value===y) ||
        ![...cols.options].some(o => !o.disabled && o.value===x)) return;
    if (rows.value===y && cols.value===x) return;
    // The existing handler reads both selectors as one undoable change.
    ui.focus = origin;
    rows.value = y;
    cols.value = x;
    rows.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function preferences() {
    const tools = bar('Table appearance','pv-options');
    const size = button('Larger text','Larger table text',() => {
      ui.size = ui.size==='compact' ? 'large' : 'compact';
      appearance();
    });
    size.dataset.mpSize = '';
    const heat = button('Font heat','Emphasise relative values in the figures. Turn off for original cell shading.',() => {
      ui.heat = !ui.heat;
      appearance();
    });
    heat.dataset.mpHeat = '';
    tools.append(size,heat);
    return tools;
  }
  function appearance() {
    view.dataset.pvSize = ui.size;
    view.dataset.pvHeat = String(ui.heat);
    many('[data-mp-size]').forEach(b => active(b,ui.size==='large'));
    many('[data-mp-heat]').forEach(b => active(b,ui.heat));
  }
  const formats = new Map();
  function compact(value) {
    if (value===0) return '0';
    const amount = Math.abs(value);
    if (amount < .0001) return value.toExponential(3);
    const digits = amount >= 100 ? 2 : amount >= 1 ? 3 : amount >= .01 ? 4 : 6;
    if (!formats.has(digits)) formats.set(digits,new Intl.NumberFormat('en',{maximumFractionDigits:digits}));
    return formats.get(digits).format(value);
  }
  function precision(host) {
    const button = one('[data-mp-digits]',host);
    if (button) active(button,ui.precise);
    const label = one('.pv-numbers',host);
    if (label) label.textContent=ui.precise ? 'Source digits shown' : 'Auto rounding';
    for (const td of many('.gp-matches td[data-tp-value]',host)) {
      const value = Number(td.dataset.tpValue);
      if (!Number.isFinite(value) || td.childElementCount) continue;
      if (!td.hasAttribute('data-pv-label')) {
        td.dataset.pvLabel = td.textContent;
        td.title = 'Source value ' + td.dataset.tpValue;
      }
      const label = ui.precise ? td.dataset.pvLabel : compact(value);
      if (td.textContent !== label) td.textContent = label;
    }
  }
  function colourNumbers(host) {
    for (const table of many('table',host)) {
      const cells = many('td.tp-heat[data-tp-value]',table);
      const max = new Map();
      for (const cell of cells) {
        const key = cell.dataset.tpColumn || '';
        max.set(key,Math.max(max.get(key)||0,Math.abs(Number(cell.dataset.tpValue))));
      }
      for (const cell of cells) {
        const value = Number(cell.dataset.tpValue);
        const peak = Number(cell.dataset.tpMax) || max.get(cell.dataset.tpColumn || '');
        if (!Number.isFinite(value) || !peak || !value) continue;
        const weight = Math.sqrt(Math.abs(value)/peak);
        cell.dataset.pvInk = value<0 ? 'negative' : weight>.66 ? 'high' : weight>.25 ? 'mid' : 'base';
      }
    }
  }
  function recordLayout() {
    const compact = ui.cards ?? matchMedia('(max-width:960px)').matches;
    const list = inPivot('.gp-matches');
    const toggle = inPivot('[data-mp-cards]');
    if (!list || !toggle) return;
    list.dataset.pvCards=String(compact);
    active(toggle,compact);
    toggle.title=compact ? 'Use the original table layout' : 'Show the same rows as cards';
  }
  function rowsToolbar(host,records) {
    const wrap = bar('Matching records','pv-records');
    const digits = button('Source digits','Show the original number formatting',() => {
      ui.precise = !ui.precise;
      precision(host);
    });
    digits.dataset.mpDigits = '';
    const card = button('Cards','Show matching records as cards',() => {
      ui.cards=card.getAttribute('aria-pressed')!=='true';
      recordLayout();
    });
    card.dataset.mpCards='';
    const labels=many('thead th',records).map(e=>e.textContent.trim());
    const table=one('table',records);
    if (table && labels.length) {
      // The same table, same rows and same fields stay in the reading order.
      table.setAttribute('role','table');
      for (const group of many('thead,tbody',table)) group.setAttribute('role','rowgroup');
      for (const row of table.rows) {
        row.setAttribute('role','row');
        for (const cell of row.cells) {
          cell.setAttribute('role',cell.tagName==='TH' ? 'columnheader' : 'cell');
          if (cell.tagName==='TD') cell.dataset.pvField=labels[cell.cellIndex] || '';
        }
      }
    }
    const display = bar('Record format','pv-display');
    display.append(card,digits,node('span','pv-numbers'));
    const controls = bar('Matching record pages','pv-pager');
    for (const [step,label] of [[-1,'Prev'],[1,'Next']]) {
      const selector = '[data-gp-page="' + step + '"]';
      const b = button(label,label + ' page of source records',() => {
        ui.focus = '[data-mp-record-page="' + step + '"]';
        one(selector,records)?.click();
      });
      b.dataset.mpRecordPage = String(step);
      b.disabled = !one(selector,records) || one(selector,records).disabled;
      controls.append(b);
      if (step===-1) controls.append(node('span','pv-page',one('.gp-pages span',records)?.textContent));
    }
    wrap.append(display,controls);
    one('h4',records)?.after(wrap);
    recordLayout();
    precision(host);
  }
  function setPane(host,key,move=false) {
    if (!host?.isConnected) return;
    ui.pane = key;
    host.dataset.pvPane = key;
    for (const b of many('[data-mp-pane]',host)) active(b,b.dataset.mpPane===key);
    if (move) position(one('.pv-views',host),one('[data-mp-pane="' + key + '"]',host));
  }
  function installPivot(host) {
    const box = one(':scope > .gp-explorer > .gp-content',host);
    if (!box || host.hidden || one('.pv-views',box)) return;
    const grids = many(':scope > .gp-scroll',box);
    const original = grids.find(g => one('button[data-original=true]',g)) || grids[0];
    const working = grids.find(g => one('button[data-original=false]',g)) || grids[1];
    const records = one(':scope > .gp-matches',box);
    const rows = one('[data-gp-direct-y]',box), cols = one('[data-gp-direct-x]',box);
    if (!original || !working || !records || !rows || !cols) return;
    host.classList.add('pv-root');
    original.classList.add('pv-original');
    working.classList.add('pv-working');
    const [baseTitle,workTitle] = many(':scope > h4',box);
    baseTitle?.classList.add('pv-original-title');
    workTitle?.classList.add('pv-working-title');
    const legend = one(':scope > .tp-legend',box);
    if (legend) {
      const explanation = node('p','tp-legend pv-heat-note',
        'USD and SGD first · Other categories by frequency · Numbers and dates ascending. Darker, bolder numbers show larger values. Rose marks negative values. Totals are unshaded.');
      legend.after(explanation);
    }
    const views = bar('Security master tables','pv-views');
    const list = bar('Visible table','pv-choice');
    for (const [key,text] of order) {
      const b = button(text,key==='all' ? 'Show all tables and original controls' : text + ' table',() => setPane(host,key,true));
      b.dataset.mpPane = key;
      list.append(b);
    }
    const toTable = button('Go to table','Jump to the table in this view',() => {
      const target = ui.pane==='records' ? one('.gp-matches',host) : ui.pane==='original' ? original : working;
      position(target);
    });
    toTable.dataset.mpTable = '';
    const options = preferences();
    options.prepend(toTable);
    views.append(list,options);
    box.prepend(views);
    const choices = bar('Working pivot presets','pv-pairs');
    for (const [key,name,y,x] of axes) {
      const label = (select,v) => [...select.options].find(o => o.value===v)?.textContent;
      const a = label(rows,y), b = label(cols,x);
      if (!a || !b) continue;
      const option = button(name,a + ' by ' + b,() => group(y,x,'[data-mp-pair="' + key + '"]'));
      option.dataset.mpPair = key;
      active(option,rows.value===y && cols.value===x);
      choices.append(option);
    }
    const swap = button('Swap axes','Swap rows and columns',() => group(cols.value,rows.value,'[data-mp-swap]'));
    swap.dataset.mpSwap = '';
    swap.disabled = ![...rows.options].some(o => o.value===cols.value && !o.disabled);
    choices.append(swap);
    const controls = one('.gp-controls',box);
    const edit = one('.gp-actions > [data-gp-groups]',box);
    if (edit) edit.before(choices);
    else controls.before(choices);
    // Reading the supplied cell label keeps names, buckets and counts consistent with the table.
    for (const scroll of [original,working]) {
      const hint = matchMedia('(pointer:coarse)').matches ? 'Tap a count for records. Swipe for columns.' : 'Choose a count to see the matching records.';
      const info = node('span','pv-readout',hint);
      scroll.before(info);
      info.classList.add(scroll===original ? 'pv-original-info' : 'pv-working-info');
      const describe = e => {
        const value = e.target.closest('[data-gp-cell]')?.getAttribute('aria-label');
        if (value && info.textContent !== value) info.textContent = value;
      };
      scroll.addEventListener('focusin',describe);
      scroll.addEventListener('pointerover',e => {
        if (e.pointerType!=='touch' && matchMedia('(hover:hover)').matches) describe(e);
      });
      scroll.addEventListener('pointerleave',() => {
        const focused = scroll.contains(document.activeElement) && document.activeElement.matches('[data-gp-cell]') ?
          document.activeElement.getAttribute('aria-label') : '';
        info.textContent = focused || hint;
      });
      scroll.addEventListener('focusout',e => {
        if (!scroll.contains(e.relatedTarget)) info.textContent = hint;
      });
    }
    rowsToolbar(host,records);
    colourNumbers(host);
    setPane(host,ui.pane);
    appearance();
    if (ui.focus) {
      const item = ui.focus;
      ui.focus = null;
      const target = one(item,host);
      if (target?.getClientRects().length && !target.disabled) position(one('.pv-views',host),target);
      else position(one('.pv-views',host),one('[data-mp-pane][aria-pressed=true]',host));
    }
  }
  function shortcut(key,value) {
    if (key==='categories' || key==='currencies') {
      return many('.master-toolbar [data-facet="' + key + '"]').find(el => el.value===value);
    }
    return id('master-' + key);
  }
  function selected(control,v) {
    return control.matches('input') ? control.checked : control.value===v;
  }
  function filterRow(parent,key,title,values) {
    const group = bar(title,'pv-choice pv-filter');
    group.dataset.mpField = key;
    group.append(node('span','pv-label',title));
    for (const [v,text] of values) {
      const input = shortcut(key,v);
      if (!input || (input.options && ![...input.options].some(o => o.value===v))) continue;
      const opt = button(text,title + ' · ' + text,() => {
        const el = shortcut(key,v);
        if (!el || el.matches(':disabled')) return;
        if (key==='precision') ui.autoQuotes=false;
        if (el.matches('input')) el.click();
        else if (el.value!==v) {
          el.value = v;
          el.dispatchEvent(new Event('change',{bubbles:true}));
        }
        queue();
      });
      opt.dataset.mpValue = v;
      if (input.id) opt.setAttribute('aria-controls',input.id);
      group.append(opt);
    }
    if (group.childElementCount>1) parent.append(group);
  }
  function jumpButton(wrap,key,text,target,focus) {
    const b = button(text,text,() => {
      const section = one(target);
      if (!section || section.hidden) return;
      const details = one(':scope > details.gp-explorer',section);
      if (details && !details.open) details.open = true;
      position(section,focus ? one(focus) : section);
    });
    b.dataset.mpTarget = key;
    wrap.append(b);
    return b;
  }
  // Format numeric text only, leaving missing values, source IDs, non-decimal
  // bond conventions, ordering and all linked records with the original model.
  const originals = new WeakMap();
  function showQuotes() {
    const digits = id('master-precision');
    if (!digits) return;
    const auto = ui.autoQuotes && digits.value==='source';
    const control = one('[data-mp-auto]');
    if (control) active(control,auto);
    const source = one('[data-mp-field=precision] [data-mp-value=source]');
    if (source && auto) active(source,false);
    const note = one('.pv-rounding');
    if (note) note.hidden = !auto;
    for (const box of many('#master-rows .cell-number')) {
      if (!originals.has(box)) {
        const textNodes = [];
        const walker = document.createTreeWalker(box,NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const part = walker.currentNode;
          if (!part.parentElement.closest('.label')) textNodes.push([part,part.nodeValue]);
        }
        const label = one('.label',box);
        originals.set(box,{textNodes,label,heading:label?.textContent,title:box.getAttribute('title')});
      }
      const {textNodes,label,heading,title} = originals.get(box);
      const exact = textNodes.map(t=>t[1]).join('');
      if (!exact.split(/\s+\/\s+/).every(part=>/^(?:—|[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?%?)$/i.test(part.trim()))) continue;
      const rounded = [];
      const rewrite = value => value.replace(/(^|\s)([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)(%?)(?=\s|$)/ig,
        (token,prefix,number,unit) => {
          const v = Number(number);
          if (!Number.isFinite(v)) return token;
          const text = compact(v);
          const n = Number(text.replaceAll(',',''));
          rounded.push({v,n});
          return prefix + (n===v ? '' : '≈') + text + unit;
        });
      const values = textNodes.map(([,text])=>auto ? rewrite(text) : text);
      // Never turn a visibly crossed or narrow two-sided quote into equal numbers.
      const collision = rounded.length===2 && rounded[0].n===rounded[1].n && rounded[0].v!==rounded[1].v;
      for (let i=0;i<values.length;i++) {
        const [part,raw] = textNodes[i];
        const value = collision ? raw : values[i];
        if (part.nodeValue!==value) part.nodeValue=value;
      }
      if (label && heading==='Raw bid / ask') {
        const name = auto ? 'Bid / ask' : heading;
        if (label.textContent!==name) label.textContent = name;
      }
      if (auto) box.title='Source · ' + exact;
      else if (title===null) box.removeAttribute('title');
      else box.title=title;
    }
  }
  function updateFilters() {
    for (const group of many('[data-mp-field]')) {
      for (const b of many('[data-mp-value]',group)) {
        const value = b.dataset.mpValue;
        const input = shortcut(group.dataset.mpField,value);
        b.disabled = !input || input.matches(':disabled');
        active(b, !!input && selected(input,value));
      }
    }
    const filters = one('.pv-context');
    if (filters) {
      const activeFilters = many('.master-toolbar [data-facet]:checked').map(control=>control.value);
      for (const k of ['quote','ar']) {
        const select = id('master-' + k);
        if (select?.value) activeFilters.push((k==='ar' && !/AR/.test(select.selectedOptions[0].textContent) ? 'AR ' : '') +
          select.selectedOptions[0].textContent);
      }
      const label = activeFilters.slice(0,4).join(' · ') +
        (activeFilters.length>4 ? ' +' + (activeFilters.length-4) : '');
      if (filters.textContent!==label) filters.textContent=label;
      filters.hidden = !label;
    }
    const filtered = one('[data-mp-target=filtered]');
    if (filtered) {
      const root = id('master-grouping-pivot');
      filtered.hidden = !root || root.hidden || !one('.gp-content',root);
    }
    const pages = one('#master-result-area .pager');
    for (const b of many('[data-mp-pager]')) {
      const original = one('[data-step="' + b.dataset.mpPager + '"]',pages);
      b.disabled = !original || original.disabled;
    }
    const pager = one('.pv-results .pv-page');
    const text = one('span',pages)?.textContent || '';
    if (pager && pager.textContent!==text) pager.textContent=text;
    showQuotes();
  }
  function explore() {
    const search = id('master-search');
    const toolbar = one('.master-toolbar');
    if (!search || !toolbar || id('pv-explore')) return;
    const first = one(':scope > .tp-master-entry');
    const advanced = id('master-quote')?.closest('details');
    const tools = one('[data-tool="screen-save"]')?.closest('.tools-row');
    const result = id('master-result-area');
    const pivot = id('master-grouping-pivot');
    if (!first || !advanced || !result || !tools || !pivot) return;
    const head = node('section','pv-explore');
    head.id = 'pv-explore';
    head.setAttribute('aria-label','Find and filter securities');
    const nav = bar('Explore sections','pv-nav');
    jumpButton(nav,'rows','Results','#master-result-area').classList.add('pv-primary');
    jumpButton(nav,'filtered','Filtered pivot','#master-grouping-pivot');
    jumpButton(nav,'prices','Bond prices','.daily-bonds');
    jumpButton(nav,'pinned','Bond watchlist','#bw-master');
    jumpButton(nav,'bos','BOS research','.bos-equity');
    const clear = button('Clear filters','Clear the current search and filters',() => {
      one('#master-result-area [data-tool=clear-filters]')?.click();
    });
    clear.dataset.mpClear = '';
    nav.append(clear);
    const filters = node('div','pv-filter-panel');
    filters.id = 'pv-shortcuts';
    filterRow(filters,'categories','Category',[['Shares','Shares'],['Funds','Funds'],['Eurobonds','Eurobonds'],['Government Bond','Government']]);
    filterRow(filters,'currencies','Currency',[['USD','USD'],['SGD','SGD'],['HKD','HKD'],['EUR','EUR'],['GBP','GBP']]);
    filterRow(filters,'quote','Quotes',[['','Any'],['Two-sided','Two-sided'],['Crossed quote','Crossed'],['No quote','No quote']]);
    filterRow(filters,'ar','Source AR',[['','Any'],['70','≥ 70%'],['zero','Zero'],['missing','Missing']]);
    const options = node('div','pv-filter-panel pv-sorts');
    filterRow(options,'sort','Sort',[['cap','Market cap'],['name','Name'],['price','Last price'],['ar','Source AR']]);
    filterRow(options,'precision','Digits',[['source','Source'],['2','2 dp'],['4','4 dp']]);
    const auto = button('Auto','Round displayed prices to fit. Source shows the original figures.',() => {
      const digits = id('master-precision');
      if (!digits || digits.disabled) return;
      if (digits.value!=='source') {
        digits.value='source';
        digits.dispatchEvent(new Event('change',{bubbles:true}));
      }
      ui.autoQuotes = true;
      queue();
    });
    auto.dataset.mpAuto = '';
    const group = one('[data-mp-field=precision]',options);
    if (group) one('.pv-label',group).after(auto);
    const rows = bar('Search result controls','pv-results');
    const pager = bar('Security result pages','pv-pager');
    for (const [step,name] of [[-1,'Prev'],[1,'Next']]) {
      const b = button(name,name + ' page of securities',() => {
        one('#master-result-area [data-tool=page][data-step="' + step + '"]')?.click();
      });
      b.dataset.mpPager = String(step);
      pager.append(b);
      if (step===-1) pager.append(node('span','pv-page'));
    }
    jumpButton(rows,'search','Search','.master-toolbar','#master-search');
    rows.append(node('span','pv-context'),node('span','pv-rounding','≈ Rounded · Choose Source for full figures'),pager);
    // Move the actual controls so checked facets, saved screens and focus keep
    // using the existing listeners. The original research panels stay mounted.
    first.before(head);
    head.append(nav,toolbar,filters,advanced,tools);
    const activeList = one('[data-tool=full-master]')?.closest('.source-notice');
    if (activeList) toolbar.before(activeList);
    first.before(options,rows,result,pivot);
    if (!one('.bos-equity')) one('[data-mp-target=bos]',nav).hidden=true;
    if (!one('.daily-bonds')) one('[data-mp-target=prices]',nav).hidden=true;
    if (!id('bw-master')) one('[data-mp-target=pinned]',nav).hidden=true;
    const note = one('.bw-master-note');
    if (note) result.before(note);
    updateFilters();
  }
  function lists() {
    const openList = one(':scope > [data-tool=default-bonds]');
    const prices = one(':scope > .daily-bonds');
    if (!openList || !prices || id('pv-lists')) return;
    const links = bar('Watchlist sections','pv-nav');
    links.id = 'pv-lists';
    jumpButton(links,'prices','Bond prices','.daily-bonds');
    if (id('bw-saved')) jumpButton(links,'pinned','Pinned bonds','#bw-saved');
    const saved = [];
    for (let cursor = openList.nextElementSibling; cursor; cursor=cursor.nextElementSibling) {
      saved.push(cursor);
      if (cursor.matches('.links')) break;
    }
    prices.before(links,...saved);
    links.prepend(openList);
  }
  function refresh() {
    if (view.dataset.marketView!=='master') {
      if (view.hasAttribute('data-pv-view')) {
        delete view.dataset.pvView;
        delete view.dataset.pvSize;
        delete view.dataset.pvHeat;
        view.style.removeProperty('--pv-top');
      }
      ui.pane='working';
      ui.focus=null;
      return;
    }
    const pivot = id('master-grouping-pivot');
    const mode = id('master-search') ? 'explore' : pivot ? 'pivot' :
      one('[data-tool=default-bonds]') ? 'lists' : one('[data-tool=review-cross]') ? 'review' : 'screens';
    if (view.dataset.pvView !== mode) {
      ui.pane = 'working';
      ui.focus = null;
      view.dataset.pvView = mode;
    }
    const heading = one(':scope > .page-head h1');
    const title = [...(heading?.childNodes || [])].find(el => el.nodeType===3 &&
      el.nodeValue.trim()==='Find securities. Keep the source.');
    if (title) title.nodeValue = {
      explore:'Explore securities',pivot:'Master Pivot',lists:'Security watchlists',
      screens:'Saved screens',review:'Data review'
    }[mode];
    if (mode==='explore') explore();
    if (mode==='lists') lists();
    if (pivot && !pivot.hidden) installPivot(pivot);
    if (mode==='explore') updateFilters();
    sectionNames();
    recordLayout();
    measure();
  }
  let scheduled = false;
  function queue() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {scheduled=false;refresh();});
  }
  view.addEventListener('click',event => {
    if (view.dataset.marketView!=='master') return;
    const target = event.target.closest('button');
    if (!target || target.disabled) return;
    if (target.matches('[data-tool=clear-filters]')) {
      // V4 replaces the result region and mounts the other research panels on reset.
      // Restore focus after the replacement toolbar has reached its final position.
      requestAnimationFrame(() => {
        refresh();
        requestAnimationFrame(() => position(one('#pv-explore .master-toolbar'),id('master-search')));
      });
    }
    if (target.matches('[data-tool=review-cross],[data-tool=review-zero],[data-tool=review-missing],[data-tool=saved-open],[data-tool=explore]')) {
      // The original handlers set the screen or filter, then redraw Explore.
      // Use the existing navigation path when the old tab's URL remains.
      requestAnimationFrame(() => {
        if (!id('master-search')) return;
        if (/^#master\/(?:review|watchlists|screens)$/.test(location.hash)) {
          document.querySelector('[data-key=masterTab][data-tab=explore]')?.click();
        }
        requestAnimationFrame(() => position(id('master-result-area')));
      });
    }
    if (!target.closest('#master-grouping-pivot')) return;
    if (target.matches('[data-gp-cell]')) {
      ui.pane='records';
      ui.focus='.gp-matches h4';
    } else if (target.matches('[data-gp-reset],[data-gp-root],[data-gp-undo],[data-gp-apply],[data-tn-pair],[data-tn-step]')) {
      ui.pane='working';
      ui.focus='.pv-working';
    } else if (target.matches('[data-gp-page]')) {
      ui.focus='.gp-matches h4';
    } else if (target.matches('[data-gp-crumb]')) {
      ui.focus = ui.pane==='records' ? '.gp-matches h4' : '.pv-working';
    }
  },true);
  view.addEventListener('change',event => {
    if (view.dataset.marketView!=='master') return;
    if (event.target.id==='master-precision') ui.autoQuotes=false;
    if (event.target.closest('#master-grouping-pivot') && event.target.matches('[data-gp-direct-x],[data-gp-direct-y]')) {
      if (!ui.focus) ui.focus = event.target.hasAttribute('data-gp-direct-y') ? '[data-gp-direct-y]' : '[data-gp-direct-x]';
    }
    queue();
  },true);
  new MutationObserver(records => {
    if (view.dataset.marketView!=='master' && !view.hasAttribute('data-pv-view')) return;
    if (records.some(record => record.target===view ||
      ['master-grouping-pivot','master-result-area'].includes(record.target.id))) queue();
  }).observe(view,{childList:true,subtree:true});
  const sections = document.querySelector('.shell > .topbar');
  if (sections) new MutationObserver(records => {
    if (view.dataset.marketView==='master' && records.some(r =>
      r.target===sections || r.target.classList?.contains('top-subsections'))) queue();
  }).observe(sections,{subtree:true,childList:true});
  window.addEventListener('resize',() => {
    if (view.dataset.marketView==='master') queue();
  },{passive:true});
  queue();
})();
