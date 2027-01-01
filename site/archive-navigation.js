/* Load the Hub banner on direct archive pages. Embedded previews keep the article-only view. */
(() => {
  'use strict';
  import('./pdf-download-names.js?v=20261203-pdf-names').catch(() => {});
  // Keep the original SN grid inside its own keyboard-scrollable region.
  const snReport = '/market-intelligence-content/research/standalone-nvda-sn-pricing-2026-12-29-r2/';
  if (location.pathname === snReport || location.pathname === snReport + 'index.html') {
    const style = document.createElement('style');
    style.media = 'screen and (max-width: 800px)';
    style.textContent = `
      .grids > .card[id^="tenor-"] { min-width: 0; }
      @media (max-width: 450px) {
        .grids > .card[id^="tenor-"] { padding-inline: 6px; }
        .grids > .card[id^="tenor-"] table { min-width: 100%; }
        .grids > .card[id^="tenor-"] :is(th,td) { padding-inline: 2px; }
      }
    `;
    document.head.append(style);
  }
  const sgReport = '/market-intelligence-content/research/standalone-singapore-finance-2026-12-30/';
  if (location.pathname.startsWith(sgReport) && (window.self === window.top || !location.pathname.endsWith('/data.html'))) {
    import('./sg-focus.js?v=1').then(m => m.startFocus()).catch(error => console.warn('Singapore reading tools unavailable',error));
  }
  if (window.self !== window.top) return;
  const base = new URL('./', document.currentScript.src);
  if (!document.getElementById('mih-blueprint-access')) {
    const settings = document.createElement('script');
    settings.id = 'mih-blueprint-access';
    settings.src = new URL('blueprint-access.js?v=20261222.sections1', base);
    document.head.append(settings);
  }
  const path = location.pathname;
  if (path.startsWith('/market-intelligence-content/research/standalone-nvda-')) {
    import('./nvda-peer-research.js?v=3')
      .then(module => module.stylePeerArticle())
      .catch(() => {}); // Keep the archived report readable without the shared presentation.
  }
  function reader() {
    import('./research-direct-reader.js?v=4')
      .then(module => module.openDirectReader())
      .catch(() => {}); // Keep the published article available if the presentation cannot load.
  }
  if (path.startsWith(base.pathname) && !document.head.querySelector('link[rel~="icon"]')) {
    const section = path.slice(base.pathname.length).split('/')[0];
    const icon = section === 'research' ? 'papers' : section === 'market-understanding' ? 'pen' : 'archive';
    import('./page-favicon.js?v=20261222')
      .then(({setPageFavicon}) => setPageFavicon(icon))
      .catch(() => {});
  }
  if (document.getElementById('hub-primary-assets')) {
    reader();
    return;
  }
  const version = '?v=20270101.datarefresh';
  const css = document.createElement('link');
  css.id = 'hub-primary-assets';
  css.rel = 'stylesheet';
  css.href = new URL('Primary Navigation - Type CSS - 16-Nov-16.06.css' + version, base);
  const script = document.createElement('script');
  script.src = new URL('Primary Navigation - Type JS - 16-Nov-16.06.js' + version, base);
  script.dataset.archiveNavigation = '';
  script.addEventListener('load', reader, {once:true});
  script.addEventListener('error', reader, {once:true});
  document.head.append(css, script);
})();
