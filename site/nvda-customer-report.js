// Keep the dated content-site article as the single copy of the full report.
(() => {
  const details = document.getElementById('nv-customer-details');
  if (!details) return;
  const frame = details.querySelector('iframe');
  const anchor = '#customer-revenue';
  function openLinkedReport() {
    if (location.hash === anchor) details.open = true;
  }
  openLinkedReport();
  window.addEventListener('hashchange', openLinkedReport);
  document.querySelector('.nv-jump a[href="#customer-revenue"]')?.addEventListener('click', () => {
    details.open = true;
  });

  // Both Pages sites share an origin. On a separate preview host the iframe
  // keeps its own scroll bar, and the full-page link remains available.
  let observer;
  function fitArticle() {
    observer?.disconnect();
    const body = frame.contentDocument?.body;
    if (!body || !body.querySelector('#nvda-report') || !details.open) return;
    const resize = () => {
      const height = Math.ceil(body.getBoundingClientRect().height);
      if (height > 0) frame.style.height = height + 'px';
    };
    observer = new ResizeObserver(resize);
    observer.observe(body);
    resize();
  }
  frame.addEventListener('load', fitArticle);
  details.addEventListener('toggle', fitArticle);
  fitArticle();
})();
