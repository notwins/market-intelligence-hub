/* Only same-directory, explicitly published UI editions can be selected.
   The date describes the layout. Data, account checks and permissions stay live. */
(() => {
  'use strict';
  const file = location.pathname.split('/').at(-1);
  const prefix = 'previous-';
  const previous = file.startsWith(prefix);
  const name = previous ? file.slice(prefix.length) : file;
  const pages = new Set([
    'si-beta2.html', 'si-beta2-pricing-lab.html', 'v4.html', 'quick-access.html',
    'site-map.html', 'accumulator-beta.html', 'accumulator-3d.html', 'accumulator-alpha.html',
    'desk.html',
    'nvda-history.html',
    'aapl-history.html', 'alphabet-history.html', 'amzn-history.html', 'baba-history.html', 'msft-history.html', 'tsmc-history.html', 'cross-market-history.html', 'cross-market-history-beta2.html', 'usd-sgd-history.html', 'xau-history.html',
    'bonds-beta.html', 'credit-yields.html', 'bond-cashflow.html', 'bond-ipo.html'
  ]);
  if (!pages.has(name)) return;
  const equivalent = new Map([
    ['watchlist','si-library'], ['past-trades','watchlist-2'], ['pricing-history','si-library'],
    ['quotes-28dec','si-library'], ['quotes-22dec','dated-watchlist'], ['quotes-9dec','si-library'],
    ['my-reports','archive'], ['youtube','archive'],
    ['alpha-explorer','setup'], ['alpha-manual','manual-terms']
  ]);
  function destination() {
    const url = new URL(location.href);
    const current = url.hash.slice(1);
    const section = url.searchParams.get('uiSection');
    const backToAlpha = name === 'accumulator-beta.html' && url.searchParams.get('uiAlpha') === '1';
    const alpha = name === 'accumulator-alpha.html';
    const target = previous ? (backToAlpha ? 'accumulator-alpha.html' : name) :
      prefix + (alpha ? 'accumulator-beta.html' : name);
    url.pathname = url.pathname.slice(0,url.pathname.lastIndexOf('/')+1) + target;
    if (previous) {
      if (backToAlpha) url.searchParams.delete('uiAlpha');
      if (equivalent.has(section)) {
        if (current === equivalent.get(section)) url.hash = section;
        url.searchParams.delete('uiSection');
      }
    } else {
      if (alpha) url.searchParams.set('uiAlpha','1');
      if ((name === 'si-beta2.html' || name === 'desk.html' || alpha) && equivalent.has(current)) {
        url.searchParams.set('uiSection',current);
        url.hash = equivalent.get(current);
      }
    }
    return url.href;
  }
  const links = [];
  const label = previous ? "Return to today's version" : 'Previous version';
  function makeLink() {
    const a = document.createElement('a');
    a.href = destination();
    a.textContent = label;
    a.dataset.uiVersion = previous ? 'current' : 'previous';
    a.title = previous ? 'Open the current layout for this page' : 'View the 28 Dec 2026 layout with current data';
    a.referrerPolicy = 'no-referrer';
    // Some workspaces use pushState. Refresh before opening, including middle-click.
    for (const event of ['pointerenter','pointerdown','focus','click','contextmenu']) {
      a.addEventListener(event,() => { a.href = destination(); });
    }
    links.push(a);
    return a;
  }
  function install() {
    const quick = [...document.querySelectorAll('.hub-primary-group')].find(g =>
      g.querySelector('.hub-primary-link')?.pathname.endsWith('/quick-access.html'));
    const group = [...document.querySelectorAll('.hub-menu-group')].find(g =>
      g.querySelector('.more-group-title')?.textContent.trim() === 'Quick Access');
    const places = [quick?.querySelector('.hub-primary-dropdown'), group?.querySelector('.hub-menu-items')];
    if (name === 'quick-access.html') places.push(document.querySelector('.shortcuts'));
    for (const place of places.filter(Boolean)) {
      const a = makeLink();
      a.dataset.navTone = 'blue';
      const icon = place.querySelector('a svg, a .hub-nav-icon')?.cloneNode(true);
      const use = icon?.querySelector('use');
      if (use && use.getAttribute('href')?.includes('#')) {
        use.setAttribute('href',use.getAttribute('href').split('#')[0]+'#history');
        a.prepend(icon);
      }
      place.prepend(a);
    }
    if (previous || !links.length) {
      const status = document.createElement('div');
      status.className = 'hub-version-note';
      if (previous) {
        const text = document.createElement('span');
        text.textContent = 'Previous layout · 28 Dec 2026 · Data follows available feeds';
        status.append(text);
        document.title = 'Previous layout · ' + document.title;
      }
      status.append(makeLink());
      const nav = document.querySelector('.hub-primary');
      if (nav) nav.after(status);
      else document.body.prepend(status);
    }
    function update() {
      for (const a of links) a.href = destination();
    }
    for (const event of ['hashchange','pageshow','popstate','hub-v4-route','hub-desk-route']) window.addEventListener(event,update);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',install,{once:true});
  else install();
})();
