/* Navigation and local filters only. No changes to feeds, saved lists or permissions. */
(() => {
  'use strict';
  const shortcuts = document.querySelector('#main.content > .hub-daily');
  if (shortcuts) {
    function showShortcuts() {
      const route = location.hash.slice(1).split('?')[0] || 'overview';
      shortcuts.hidden = !['overview', 'tools', 'nvidia-gold'].includes(route);
      shortcuts.parentElement.classList.toggle('hub-landing', !shortcuts.hidden);
    }
    ['hashchange', 'pageshow', 'hub-v4-route'].forEach(type => window.addEventListener(type, showShortcuts));
    showShortcuts();
  }
  const finder = document.querySelector('#main.qa > .hub-finder');
  if (!finder) return;
  const query = finder.querySelector('input');
  const choices = Array.from(finder.querySelectorAll('button'));
  const info = finder.querySelector('output');
  const links = Array.from(document.querySelectorAll('#main.qa .shortcuts > a:not([data-ui-version])'));
  const group = link => {
    const url = link.getAttribute('href');
    if (/^(si-beta2|v4\.html#history\/si|tools\/accumulator-|nvda-accu-logs)/.test(url)) return 'si';
    if (url.startsWith('tools/pdf-') || url === 'daily-pdfs.html') return 'pdf';
    return 'market';
  };
  function matches(link, selection) {
    if (selection === 'all' || selection === group(link)) return true;
    return selection === 'pdf' && /pdf/i.test(link.textContent);
  }
  function filter() {
    const tokens = query.value.trim().toLowerCase().split(/\s+/);
    const selection = choices.find(button => button.getAttribute('aria-pressed') === 'true').dataset.category;
    let count = 0;
    for (const link of links) {
      const words = (link.textContent + ' ' + link.getAttribute('href')).toLowerCase();
      link.hidden = !matches(link, selection) || !tokens.every(token => words.includes(token));
      if (!link.hidden) count++;
    }
    info.textContent = count ? count + (count === 1 ? ' shortcut' : ' shortcuts') : 'No matches. Clear search or select All.';
  }
  function select(choice) {
    for (const button of choices) button.setAttribute('aria-pressed', String(choice === button));
    filter();
  }
  choices.forEach(button => button.addEventListener('click', () => select(button)));
  query.addEventListener('input', filter);
  query.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      query.value = '';
      select(choices[0]);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const visible = links.filter(link => !link.hidden);
      if (visible.length === 1) visible[0].click();
      else visible[0]?.focus();
    }
  });
  finder.hidden = false;
  filter();
})();
