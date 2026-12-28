/* Screen controls for the existing fixed-income tools. Keep the quote sources,
   report generators, calculator and saved view as the only owners of state. */
(() => {
  'use strict';
  const id = key => document.getElementById(key);
  const one = (selector, within = document) => within.querySelector(selector);
  const page = document.body.dataset.fiPage;
  const file = location.pathname.split('/').at(-1);
  if (page === 'live' && new URLSearchParams(location.search).has('chart')) return;
  const element = (tag, css, text) => {
    const el = document.createElement(tag);
    el.className = css;
    if (text) el.textContent = text;
    return el;
  };
  function row(name, css = '') {
    const wrap = element('div', 'fi-tools ' + css);
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', name);
    return wrap;
  }
  function action(name, label, run) {
    const btn = element('button', 'fi-key', name);
    btn.type = 'button';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.addEventListener('click', run);
    return btn;
  }
  function toggle(btn, active) {
    btn.setAttribute('aria-pressed', String(active));
  }
  function change(select, value) {
    if (!select || select.matches(':disabled') || select.value === value) return;
    const opt = [...select.options].find(o => o.value === value);
    if (!opt || opt.matches(':disabled')) return;
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles:true }));
  }
  function jump(target, focus = target) {
    if (!target) return;
    if (focus && !focus.matches('a,button,input,select,textarea,[tabindex]')) focus.tabIndex = -1;
    focus?.focus({ preventScroll:true });
    target.scrollIntoView({ block:'start', behavior:'instant' });
  }
  function links(name, list) {
    const wrap = row(name, 'fi-links');
    for (const [text, href] of list) {
      const el = element('a', 'fi-key', text);
      el.href = href;
      el.dataset.fiLink = '';
      wrap.append(el);
    }
    return wrap;
  }
  // A select may be populated later, or updated by a matrix cell without a
  // change event. Read back the actual choices and their disabled states.
  function choices(wrap, key, name, options) {
    const select = id(key);
    if (!select || !wrap) return;
    let group = one('[data-fi-for="' + key + '"]', wrap);
    if (!group) {
      group = row(name, 'fi-choice');
      group.dataset.fiFor = key;
      group.append(element('span','fi-label',name));
      for (const [value, text] of options) {
        const btn = action(text, name + ' · ' + text, () => {
          change(id(key), value);
          queue();
          if (!btn.isConnected) requestAnimationFrame(() => {
            const next = one('[data-fi-for="' + key + '"]');
            [...(next?.querySelectorAll('button') || [])].find(b => b.dataset.fiValue === value)?.focus({ preventScroll:true });
          });
        });
        btn.setAttribute('aria-controls',key);
        btn.dataset.fiValue = value;
        group.append(btn);
      }
      wrap.append(group);
    }
    const available = new Map([...select.options].map(o => [o.value,o]));
    let count = 0;
    for (const btn of group.querySelectorAll('button')) {
      const opt = available.get(btn.dataset.fiValue);
      btn.hidden = !opt || opt.hidden;
      btn.disabled = select.matches(':disabled') || !opt || opt.matches(':disabled');
      toggle(btn, !!opt && opt.selected);
      if (!btn.hidden) count++;
    }
    group.hidden = count < 2;
    if (['comparisonBasis','comparisonScope','ipo-size','ipo-currency','ipo-measure','heatMetric'].includes(key)) {
      select.closest('label')?.classList.toggle('fi-covered',count >= 2 && count === select.length);
    }
    return group;
  }
  function strip(anchor, key, name, where = 'before') {
    if (!anchor) return;
    let wrap = id('fi-' + key);
    if (!wrap) {
      wrap = row(name, 'fi-strip');
      wrap.id = 'fi-' + key;
      anchor[where](wrap);
    }
    return wrap;
  }
  function heightChoices(wrap, host) {
    if (!wrap || !host || one('.fi-height', wrap)) return;
    const options = row('Chart height', 'fi-height');
    options.append(element('span', 'fi-label', 'Height'));
    for (const [key, text] of [['regular','Standard'],['large','Tall']]) {
      const btn = action(text, text + ' chart height', () => {
        host.dataset.fiHeight = key;
        options.querySelectorAll('button').forEach(b => toggle(b,b === btn));
      });
      btn.dataset.fiSize = key;
      toggle(btn, key === (host.dataset.fiHeight || 'regular'));
      options.append(btn);
    }
    wrap.append(options);
  }

  function liveToolbar() {
    const controls = id('bb-controls'), cards = id('bb-cards'), inspection = id('bb-inspect');
    const cursor = id('bb-cursor'), ace = id('bb-ace-only');
    if (!controls || !cards || !inspection || !cursor || !ace) return;
    const start = strip(id('bb-status'),'start','Find a bond');
    const browse = action('Browse all bonds','Browse all bonds in the public catalogue', () => {
      if (ace.checked) ace.click();
      jump(matchMedia('(max-width:700px)').matches ? id('bb-search') : controls,id('bb-search'));
    });
    browse.dataset.fiBrowse = '';
    const picker = action('Find a chart','Find a chart in the visible bond cards', () => openPicker());
    picker.dataset.fiPick = '';
    start.append(browse, picker, links('Bond tools', [['Credit & yields','credit-yields.html'],['Yield history','v4.html#history/yield']]));
    const refresh = () => {
      browse.disabled = controls.hidden || ace.matches(':disabled');
      picker.disabled = !cards.querySelector('[data-isin]');
      toggle(browse,!ace.checked);
    };
    new MutationObserver(refresh).observe(controls,{attributes:true,attributeFilter:['hidden']});
    new MutationObserver(refresh).observe(cards,{childList:true});
    ace.addEventListener('change',refresh);
    controls.addEventListener('click',() => requestAnimationFrame(refresh));
    refresh();
    const period = strip(id('bb-chart-controls'), 'period','Bond chart options','prepend');
    heightChoices(period,cards);
    const dialog = element('dialog','fi-picker');
    dialog.setAttribute('aria-labelledby','fi-find-title');
    const top = row('Visible cards','fi-picker-head');
    const heading = element('h2','fi-find','Find a chart');
    heading.id = 'fi-find-title';
    const search = element('input','fi-search');
    search.type = 'search';
    search.placeholder = 'Bond name, maturity or ISIN';
    search.autocomplete = 'off';
    search.setAttribute('aria-label','Search visible bond charts');
    const list = element('div','fi-options');
    const count = element('p','fi-count');
    count.setAttribute('role','status');
    top.append(heading, action('Close','Close chart finder', () => dialog.close()));
    dialog.append(top,search,count,list);
    document.body.append(dialog);
    function filter() {
      const terms = search.value.trim().toLowerCase().split(/\s+/);
      let matches = 0;
      for (const btn of list.children) {
        const label = btn.getAttribute('aria-label');
        btn.hidden = !terms.every(term => label.toLowerCase().includes(term));
        if (!btn.hidden) matches++;
      }
      count.textContent = matches ? matches + ' of ' + list.childElementCount + ' visible charts' :
        'No match in this group. Try another name or change the card group.';
    }
    function openPicker() {
      search.value = '';
      list.replaceChildren();
      for (const card of cards.querySelectorAll('[data-isin]')) {
        if (card.hidden) continue;
        const title = one('h2',card)?.textContent || card.dataset.isin;
        const detail = one('.bb-id',card)?.textContent || card.dataset.isin;
        const btn = action(title,title + ' · ' + detail, () => {
          dialog.close();
          if (card.isConnected) jump(card,one('h2',card));
        });
        btn.append(element('small','',detail));
        list.append(btn);
      }
      dialog.showModal();
      filter();
      list.scrollTop = 0;
      search.focus();
    }
    search.addEventListener('input',filter);
    search.addEventListener('keydown',event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        one('button:not([hidden])',list)?.click();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        one('button:not([hidden])',list)?.focus();
      }
    });
    const controlsRow = row('Inspect bond charts','fi-dates');
    for (const [key, label, description] of [
      ['prev','Prev','Previous chart date'], ['next','Next','Next chart date'], ['latest','Latest','Latest date in range']
    ]) {
      const btn = action(label,description,() => {
        if (cursor.matches(':disabled')) return;
        if (key === 'latest') cursor.value = cursor.max;
        else if (key === 'prev') cursor.stepDown();
        else cursor.stepUp();
        cursor.dispatchEvent(new Event('input',{ bubbles:true }));
      });
      btn.dataset.fiStep = key;
      btn.setAttribute('aria-controls','bb-cursor');
      controlsRow.append(btn);
    }
    function syncSteps() {
      const list = controlsRow.querySelectorAll('[data-fi-step]');
      for (const button of list) {
        button.disabled = cursor.matches(':disabled') || Number(cursor.max) <= Number(cursor.min);
      }
    }
    new MutationObserver(syncSteps).observe(cursor,{attributes:true,attributeFilter:['min','max','disabled']});
    syncSteps();
    const hold = action('Hold','Hold chart date while hovering',() => toggle(hold,hold.getAttribute('aria-pressed') !== 'true'));
    toggle(hold,false);
    hold.dataset.fiHold = '';
    cards.addEventListener('pointermove',event => {
      if (hold.getAttribute('aria-pressed') === 'true' && event.target.matches('canvas[data-plot]')) event.stopPropagation();
    },true);
    const find = action('Find','Find a visible chart',openPicker);
    find.dataset.fiPick = '';
    controlsRow.append(hold,find,action('Filters','Return to bond filters',() => jump(controls,id('bb-search'))));
    inspection.append(controlsRow);
  }
  function studioActions() {
    const heading = one('.input-panel .panel-heading');
    const calc = id('calculate');
    if (!heading || !calc) return;
    const build = action('Calculate','Calculate with current inputs',() => calc.click());
    build.dataset.fiRebuild = '';
    build.classList.add('fi-main');
    build.setAttribute('aria-controls','heatResults');
    const bar = row('Calculate cashflows', 'fi-rebuild');
    bar.append(build);
    heading.insertBefore(bar,id('reset'));
    const sync = () => { build.disabled = calc.matches(':disabled'); };
    new MutationObserver(sync).observe(calc,{attributes:true,attributeFilter:['disabled']});
    sync();
    const nav = one('.edition-jumps');
    if (nav) {
      const chart = element('a','fi-key','Bonds Live');
      chart.href = 'bonds-beta.html';
      chart.dataset.fiLink = '';
      nav.append(chart);
    }
  }
  const usTenors = [['2','2Y'],['5','5Y'],['10','10Y'],['20','20Y']];
  function standalone() {
    if (page === 'live') {
      choices(id('fi-period'),'bb-range','Period',[
        ['1','1M'],['3','3M'],['ytd','YTD'],['12','1Y'],['36','3Y'],['60','5Y'],['all','All']
      ]);
    } else if (page === 'yield') {
      const curves = strip(id('curveKey'),'curve','Yield curve options');
      choices(curves,'curveTenor','Tenor',usTenors);
      heightChoices(curves,id('curves'));
      const compare = strip(one('#comparison .mc-controls'),'compare','Compare quotes');
      choices(compare,'comparisonCurrency','Currency',[['USD','USD'],['SGD','SGD']]);
      choices(compare,'comparisonBasis','Yield to',[['maturity','Maturity'],['call','Next call']]);
      choices(compare,'comparisonScope','Issuers',[['all','All'],['top','Top 30']]);
      if (compare && !one('[data-fi-link]',compare)) {
        compare.append(links('Related tools',[['Bonds Live','bonds-beta.html'],['History','v4.html#history/yield']]));
      }
    } else if (page === 'studio') {
      choices(strip(id('heatKey'),'metric','Cashflow table'),'heatMetric','Show',[
        ['total','Total value'],['nav','Capital'],['cumulativeCF','Interest received']
      ]);
    } else if (page === 'ipo') {
      const filters = strip(one('#ipo-filters .ipo-fields'),'issues','Issue register options');
      choices(filters,'ipo-currency','Currency',[['','All'],['USD','USD'],['SGD','SGD']]);
      choices(filters,'ipo-size','Table',[['compact','Compact'],['standard','Standard'],['large','Large']]);
      if (filters && !one('[data-fi-link]',filters)) filters.append(links('Issue register sections',[['Analysis','#ipo-analysis']]));
      const measure = strip(id('ipo-matrix'),'measure','Bond analysis');
      choices(measure,'ipo-measure','Measure',[['count','Issues'],['coupon_pct','Coupon']]);
      if (measure && !one('[data-fi-link]',measure)) measure.append(links('Bond tools',[['Register','#ipo-register'],['Bonds Live','bonds-beta.html']]));
    }
  }
  function stepDates(panel) {
    const date = id('curve-b');
    if (!date || !panel) return;
    if (!one('[data-fi-curve-step]',panel)) {
      panel.append(element('span','fi-label','Date B'));
      for (const [step, direction, name] of [['older',1,'Earlier'],['newer',-1,'Later']]) {
        const btn = action(name, name + ' observation for date B', () => {
          const current = id('curve-b');
          const next = current?.options[current.selectedIndex + direction];
          if (next) change(current, next.value);
          queue();
          requestAnimationFrame(() => one('[data-fi-curve-step="' + step + '"]')?.focus({preventScroll:true}));
        });
        btn.dataset.fiCurveStep = step;
        btn.setAttribute('aria-controls','curve-b');
        panel.append(btn);
      }
    }
    for (const btn of panel.querySelectorAll('[data-fi-curve-step]')) {
      const index = date.selectedIndex + (btn.dataset.fiCurveStep === 'older' ? 1 : -1);
      const next = date.options[index];
      btn.disabled = date.disabled || date.selectedIndex < 0 || !next || next.disabled;
      btn.title = btn.disabled ? 'No further observation' : next.textContent;
    }
  }
  function workspace() {
    const history = one('#view [data-history-topic="yield"],#view [data-history-topic="curves"]');
    if (history) {
      const mast = one('.yield-masthead > div',history);
      const series = history.dataset.historyTopic === 'yield';
      if (mast && !one('.fi-links',mast)) {
        const tools = links('Fixed income',[
          [series ? 'Historical curves' : 'Yield history',series ? '#history/curves' : '#history/yield'],
          ['Credit & yields','credit-yields.html'],['Bonds Live','bonds-beta.html']
        ]);
        if (series) tools.prepend(action('US Treasuries','Jump to US Treasury comparisons',() => jump(id('fi-trends'))));
        mast.append(tools);
      }
      if (series) {
        const windowTools = strip(id('history-period')?.closest('.history-period-controls'),'trends','Yield chart options');
        choices(windowTools,'history-period','Period',[['5','5Y'],['10','10Y'],['20','20Y'],['all','All']]);
        const tenor = strip(id('history-series')?.closest('.history-series-controls'),'tenors','First chart maturity');
        choices(tenor,'history-series','First series',[['UST 2Y','2Y'],['UST 10Y','10Y'],['UST 30Y','30Y']]);
      } else stepDates(strip(id('curve-b')?.closest('.tool-controls'),'dates','Move date B by one observation','after'));
    }
    const issuer = id('credit-issuer'), sorting = id('ust-sort');
    if (issuer || sorting) {
      const head = one('#view .page-head');
      if (head && !id('fi-route')) {
        const route = links('Fixed income tools', [
          ['Bonds Live','bonds-beta.html'],['Credit & yields','credit-yields.html'],
          ['Bond IPOs','bond-ipo.html'],['Yield history','#history/yield']
        ]);
        route.id = 'fi-route';
        if (sorting) route.prepend(action('Sort & group','Jump to Treasury sorting and grouping',() => jump(id('fi-screener'))));
        route.prepend(issuer ?
          action('Dated issues','Jump to dated issues',() => jump(id('credit-issuance-desk'))) :
          action('Find a Treasury','Search the Treasury list',() => jump(matchMedia('(max-width:700px)').matches ? id('ust-search') : id('fi-screener'),id('ust-search'))));
        route.firstElementChild.classList.add('fi-main');
        head.after(route);
      }
      if (issuer) {
        const bar = strip(issuer.closest('.tool-controls') || issuer.closest('label')?.parentElement,'issuers','Issue filters');
        choices(bar,'credit-issuer','Issuers',[['all','All'],['tech','Technology']]);
      }
      if (sorting) {
        const bar = strip(sorting.closest('.tool-controls') || sorting.closest('label')?.parentElement,'screener','Treasury list options');
        choices(bar,'ust-sort','Sort',[['maturity','Maturity ↑'],['yield','Yield ↓'],['coupon','Coupon ↓']]);
        choices(bar,'ust-group','Group',[['none','None'],['year','Year'],['coupon','Coupon']]);
      }
    }
  }
  function desk() {
    for (const [key,items] of [
      ['yield-curves',[['Compare dates','v4.html#history/curves'],['Yield history','v4.html#history/yield'],['Issuer curves','credit-yields.html'],['Bonds Live','bonds-beta.html']]],
      ['market-bonds',[['Bonds Live','bonds-beta.html'],['Cashflows','bond-cashflow.html'],['Treasuries','v4.html#ust'],['Yield history','v4.html#history/yield']]]
    ]) {
      const block = id(key);
      if (!block || one('.fi-links',block)) continue;
      const nav = links('Fixed income tools', items);
      const header = one('h2',block);
      (header?.closest('header') || header?.parentElement?.closest('.section-head') || header || block.firstElementChild)?.after(nav);
    }
  }
  let pending = false;
  function queue() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (page) standalone();
      else if (file === 'desk.html') desk();
      else workspace();
    });
  }
  if (page === 'live') liveToolbar();
  if (page === 'studio') studioActions();
  const root = page ? id('main') : file === 'desk.html' ? id('markets') : id('view');
  if (!root) return;
  // Keep shortcuts in sync when the page replaces a select or renders a new tab.
  new MutationObserver(changes => {
    if (changes.some(c => c.type === 'attributes' ? c.target.matches('select,option,fieldset') :
      [...c.addedNodes].some(n => n.nodeType === 1 && !n.classList.contains('fi-tools')))) queue();
  }).observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','selected']});
  root.addEventListener('change',queue);
  root.addEventListener('click',queue);
  queue();
})();
