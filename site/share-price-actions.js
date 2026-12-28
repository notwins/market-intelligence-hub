/* Shortcuts to the existing share views. No changes to the ticker set, dates, basis or persistence. */
(() => {
  'use strict';
  const ui = window.HubHistoryUI;
  if (!ui) return;
  const { button, make, group, set } = ui;
  const names = [['NVDA','nvda'],['AAPL','aapl'],['MSFT','msft'],['GOOGL','alphabet'],['AMZN','amzn'],['TSM','tsmc'],['BABA','baba']];
  function decorate(page) {
    const head = page.querySelector('.yield-masthead > div');
    if (!head || head.querySelector('.hd-share-links')) return;
    const commands = group('Share history actions', 'hd-share-tools');
    for (const [key, text] of [['compare','Compare shares'],['cards','Watchlist cards'],['valuation','Valuations']]) {
      const target = key === 'valuation' ? 'share-valuation-history' : 'history-analysis';
      const action = button(text, () => {
        if (key !== 'valuation') page.querySelector('[data-share-history-view="' + key + '"]')?.click();
        const section = document.getElementById(target);
        section?.scrollIntoView({block:'start'});
        section?.focus({preventScroll:true});
      });
      action.dataset.quickChart = key;
      action.setAttribute('aria-controls',target);
      commands.append(action);
    }
    const links = group('Company histories', 'hd-share-links');
    for (const [ticker, file] of names) {
      const a = make('a','hd-button',ticker);
      a.href = file + '-history.html';
      a.title = 'Open ' + ticker + ' history';
      a.setAttribute('aria-label',a.title);
      links.append(a);
    }
    head.append(commands, links);
  }
  function lineup(box) {
    const main = box.querySelector('select[data-share-primary]');
    const add = box.querySelector('select[data-share-add-select]');
    const addButton = box.querySelector('button[data-share-add]');
    if (!main || !add || !addButton || box.querySelector('.hd-lineup')) return;
    const shortcuts = make('div','hd-lineup hd-addition');
    function contains(list,ticker) {
      return !list.disabled && Array.from(list.options).some(opt => opt.value === ticker && !opt.hidden && !opt.disabled);
    }
    for (const [label,field] of [['Show',main],['Add',add]]) {
      const row = group(label === 'Show' ? 'Change main ticker' : 'Add to comparison', 'hd-tickers');
      row.append(make('span','hd-label',label));
      for (const [ticker] of names) {
        if (!contains(field,ticker)) continue;
        const change = button(ticker, () => {
          if (field === main && main.value === ticker) return;
          if (!contains(field,ticker)) return;
          if (field === main) {
            if (set(main,ticker)) focusNext = '[data-quick-primary="' + ticker + '"]';
          } else if (!addButton.disabled && set(add,ticker)) {
            focusNext = '[data-share-remove="' + ticker + '"]';
            addButton.click();
          }
        });
        if (field === main) {
          change.dataset.quickPrimary = ticker;
          change.setAttribute('aria-pressed',String(field.value === ticker));
        } else change.dataset.quickAdd = ticker;
        change.setAttribute('aria-label', label + ' ' + ticker);
        change.setAttribute('aria-controls','mp-history');
        row.append(change);
      }
      if (row.childElementCount > 1) shortcuts.append(row);
    }
    const links = box.querySelector('.mp-share-add');
    if (links && shortcuts.childElementCount) links.before(shortcuts);
    if (focusNext) {
      const target = box.querySelector(focusNext);
      focusNext = '';
      target?.focus({preventScroll:true});
    }
  }
  function chartControls(chart) {
    if (chart.closest('.hd-chart-scroll')) return;
    const row = group('Chart and comparison options','hd-chart-row');
    const box = make('div','hd-chart-scroll');
    const wide = button('Wider chart', () => {
      const on = box.classList.toggle('hd-wide');
      wide.setAttribute('aria-pressed',String(on));
      wide.textContent = on ? 'Fit chart' : 'Wider chart';
      box.tabIndex = on ? 0 : -1;
      if (!on) box.scrollLeft = 0;
    });
    wide.setAttribute('aria-pressed','false');
    box.setAttribute('role','region');
    box.setAttribute('aria-label','Share price chart');
    const area = chart.closest('.mp-workbench-result');
    const compact = button('Compact table', () => {
      compact.setAttribute('aria-pressed',String(area.classList.toggle('hd-dense')));
    });
    compact.setAttribute('aria-pressed','false');
    row.append(wide);
    if (area?.querySelector('table')) row.append(compact);
    chart.before(row,box);
    box.append(chart);
  }
  let queued = false;
  let focusNext = '';
  function sync() {
    queued = false;
    const page = document.querySelector('#view .share-history-page[data-history-topic="shares"]');
    if (!page) { focusNext = ''; return; }
    decorate(page);
    const pane = page.querySelector('#mp-history');
    if (!pane) return;
    const view = pane.querySelector('[data-share-history-view][aria-pressed=true]')?.dataset.shareHistoryView;
    for (const node of page.querySelectorAll('[data-quick-chart]')) {
      const key = node.dataset.quickChart;
      if (key !== 'valuation') {
        node.hidden = !pane.querySelector('[data-share-history-view="'+key+'"]') && key === 'cards';
        node.setAttribute('aria-pressed',String(view === key));
      }
    }
    const box = pane.querySelector('[data-share-workbench=history]');
    if (!box) return;
    lineup(box);
    const chart = box.querySelector('.mp-workbench-result svg.mp-chart');
    if (chart) chartControls(chart);
  }
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(sync);
  }
  const root = document.getElementById('view');
  if (root) {
    new MutationObserver(schedule).observe(root,{subtree:true,childList:true});
    schedule();
  }
})();
