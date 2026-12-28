/* Optional shortcuts for the published chart views. Each action uses that view's own selection logic. */
(() => {
  'use strict';
  if (!window.HubHistoryUI || window.self !== window.top) return;
  const { make, button, group, choices, byId, sticky, directory } = window.HubHistoryUI;
  const page = document.body.dataset.marketPage;
  function onBuild(node, install) {
    if (!node) return;
    const observer = new MutationObserver(() => {
      if (install()) observer.disconnect();
    });
    if (!install()) observer.observe(node, {childList:true, subtree:true});
  }
  function compact(host, target) {
    const dense = button('Compact rows', () => {
      dense.setAttribute('aria-pressed', String(target.classList.toggle('hd-dense')));
    });
    dense.setAttribute('aria-pressed','false');
    if (target.id) dense.setAttribute('aria-controls', target.id);
    host.append(dense);
  }
  function tint(el) {
    for (const cell of el.querySelectorAll('tbody td')) {
      const value = cell.textContent.trim();
      if (/^[+−-]\d+(?:[.,]\d+)?(?:\s?(?:%|bp|bps|pp))?$/.test(value)) {
        cell.dataset.hdMove = value[0] === '+' ? 'up' : 'down';
      }
    }
  }
  if (page === 'curves') {
    const episodes = byId('market-episodes');
    const menu = byId('episode-index');
    onBuild(episodes, () => {
      const fields = Array.from(episodes.querySelectorAll('select.tenor'));
      if (!fields.length || !menu?.querySelector('a')) return false;
      for (const field of fields) {
        const article = field.closest('article[id]');
        if (!article) continue;
        choices(field, 'Tenor', [['2Y','2Y'],['5Y','5Y'],['10Y','10Y']], article.id + '-tenor');
      }
      const action = group('Comparison tables', 'hd-episode-buttons');
      compact(action, episodes);
      menu.before(action);
      const links = make('div', 'hd-episode-list');
      links.append(...Array.from(menu.childNodes));
      menu.append(links);
      const rail = sticky(menu);
      directory(menu, 'Market episodes', rail, [['sgs-report','SGS research'],['methods','Methods']]);
      tint(episodes);
      return true;
    });
  }
  if (page === 'events') {
    const figure = byId('reaction-figure');
    const wall = byId('replay');
    const controls = document.querySelector('#price-path .chart-controls');
    if (figure && controls && wall) {
      const sizes = group('Market reaction chart height', 'hd-height');
      sizes.append(make('span','hd-label','Height'));
      for (const label of ['Small','Auto','Large']) {
        const option = button(label, () => {
          figure.dataset.historySize = label.toLowerCase();
          for (const el of sizes.querySelectorAll('button')) el.setAttribute('aria-pressed',String(el === option));
          // This chart derives the plot height from the active SVG on redraw.
          byId('chart-window').querySelector('[aria-pressed=true]')?.click();
        });
        option.setAttribute('aria-pressed', String(label === 'Auto'));
        option.setAttribute('aria-controls',figure.id);
        sizes.append(option);
      }
      const row = group('Chart and table options', 'hd-event-options');
      row.append(sizes);
      compact(row, wall);
      controls.append(row);
      const tick = () => tint(wall);
      tick();
      new MutationObserver(tick).observe(wall,{childList:true,subtree:true});
      const picker = byId('event-select');
      onBuild(picker, () => {
        if (picker.options.length <= 1) return false;
        const dates = Array.from(picker.options).filter(opt => !opt.disabled).map(opt => opt.value);
        if (!dates.length || dates.some(value => !/^\d{4}-\d{2}-\d{2}$/.test(value))) return true;
        const newest = dates.sort().at(-1);
        const recent = button('Latest event', () => window.HubHistoryUI.set(picker,newest), 'hd-addition');
        recent.dataset.latestEvent = '';
        recent.setAttribute('aria-controls', 'event-select');
        byId('newer-event').after(recent);
        return true;
      });
    }
  }
  if (page === 'fx') {
    choices('fx-range','Chart range',[['5','5Y'],['10','10Y'],['20','20Y'],['all','All']]);
    const slider = byId('fx-scrub');
    const chart = byId('fx-plot');
    const actions = group('Inspect an exchange rate', 'hd-fx-dates');
    function inspect(amount) {
      if (!slider || slider.disabled) return;
      if (amount === 0) slider.value = slider.max;
      else if (amount > 0) slider.stepUp();
      else slider.stepDown();
      slider.dispatchEvent(new Event('input',{bubbles:true}));
    }
    for (const [label, name, delta] of [['‹ Prev','prev',-1],['Next ›','next',1],['Latest','latest',0]]) {
      const key = button(label, () => inspect(delta));
      key.setAttribute('aria-controls','fx-cursor');
      key.dataset.fxNudge = name;
      actions.append(key);
    }
    const lock = button('Hold', () => {
      const active = lock.getAttribute('aria-pressed') !== 'true';
      lock.textContent = active ? 'Held' : 'Hold';
      lock.setAttribute('aria-pressed',String(active));
    });
    lock.setAttribute('aria-pressed','false');
    lock.title = 'Keep the selected date while moving the pointer';
    actions.append(lock);
    chart.addEventListener('pointermove', e => {
      if (lock.getAttribute('aria-pressed') === 'true') e.stopImmediatePropagation();
    },true);
    slider.closest('figcaption').append(actions);
  }
  if (page === 'gold') {
    const nav = document.querySelector('.gold-jump');
    if (nav) {
      const rail = sticky(nav);
      directory(nav,'Gold history',rail,[['full-history','Full history'],['compare','Compare indicators'],['monthly-lab','Driver lab']]);
      const compare = make('a','hd-button hd-primary','Compare');
      compare.href = '#compare';
      rail.append(compare);
    }
    const plot = byId('xo-full-plot');
    if (!plot) return;
    function keys() {
      if (!plot.querySelector('svg[tabindex]') || plot.querySelector('.hd-gold-dates')) return;
      const options = group('Review gold history by month', 'hd-gold-dates');
      for (const [label, key, name] of [['First','Home','First month'],['−1Y','PageUp','Previous year'],['‹ Prev','ArrowLeft','Previous month'],['Next ›','ArrowRight','Next month'],['+1Y','PageDown','Next year'],['Latest','End','Latest month']]) {
        const step = button(label, () => {
          const target = plot.querySelector('svg[tabindex]');
          target?.dispatchEvent(new KeyboardEvent('keydown',{key, bubbles:true, cancelable:true}));
        });
        step.title = name;
        step.setAttribute('aria-label',name);
        step.dataset.chartKey = key;
        options.append(step);
      }
      plot.prepend(options);
    }
    keys();
    new MutationObserver(keys).observe(plot,{childList:true});
  }
})();
