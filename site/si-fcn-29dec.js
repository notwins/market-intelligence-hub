(() => {
  'use strict';
  const shortlist = document.getElementById('si-pricing-29-dec');
  if (!shortlist) return;

  function reveal(target) {
    if (!target || !shortlist.contains(target)) return;
    shortlist.open = true;
    const group = target.closest('.fcn29-detail');
    if (group) group.open = true;
  }

  function revealHash() {
    const target = document.getElementById(window.location.hash.slice(1));
    reveal(target);
  }

  function revealLink(event) {
    const link = event.target.closest('a[href^="#si"]');
    if (!link || (!shortlist.contains(link) && !link.classList.contains('fcn29-shortcut'))) return;
    reveal(document.getElementById(link.hash.slice(1)));
  }

  document.addEventListener('click', revealLink);
  window.addEventListener('hashchange', revealHash);
  const url = new URL(window.location.href);
  if (url.searchParams.get('pricing') === '29dec' && (!url.hash || url.hash === '#si-library')) {
    url.hash = shortlist.id;
    window.history.replaceState(null, '', url);
    reveal(shortlist);
    window.requestAnimationFrame(() => shortlist.scrollIntoView());
  }
  revealHash();
})();
