/* A saved chart link can land above or below its heading as earlier tables load.
   Follow the initial destination only, ending as soon as the reader takes over. */
(() => {
  'use strict';
  const hash = location.hash;
  if (!hash || hash === '#overview' || self !== top ||
      performance.getEntriesByType('navigation')[0]?.type === 'back_forward') return;
  const target = document.getElementById(hash.slice(1));
  const rail = document.querySelector('.nv-jump, .gold-jump');
  if (!target || !rail || !target.closest('main')) return;
  const detail = new Set([
    'nvda-filed-statements', 'nv-fin-metric-controls', 'nv-fin-peer-toggle',
    'nv-statement-peer-tabs', 'nvda-volatility-chart', 'nv-market-title',
    'nv-market-chart', 'nvda-event-returns', 'nv-peer-sort',
    'xo-full-plot', 'monthly-lab'
  ]);
  if (!detail.has(target.id) && ![...rail.querySelectorAll('a[href^="#"]')].some(a => a.hash === hash)) return;

  const events = new AbortController();
  const signal = events.signal;
  let frame = 0;
  function position() {
    frame = 0;
    if (signal.aborted || location.hash !== hash || !target.isConnected) return;
    const box = target.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const head = (parseFloat(getComputedStyle(rail).top) || 0) + rail.offsetHeight;
    const inset = Math.max(head + 12, parseFloat(getComputedStyle(target).scrollMarginTop) || 0);
    const delta = box.top - inset;
    if (Math.abs(delta) > 1) window.scrollBy({top: delta, behavior: 'instant'});
  }
  function schedule() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(position);
  }
  const sizes = new ResizeObserver(schedule);
  const timeout = setTimeout(stop, 20000);
  function stop() {
    events.abort();
    sizes.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
  }
  for (const type of ['pointerdown','wheel','touchstart','keydown','hashchange','popstate','pagehide','beforeprint']) {
    window.addEventListener(type, stop, {capture: true, passive: true, signal});
  }
  for (const event of ['load','pageshow']) window.addEventListener(event, schedule, {signal});
  for (const node of [document.body, rail, target]) sizes.observe(node);
  schedule();
})();
