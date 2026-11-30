import {readingPreference} from './research-reading.js?v=3';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const preference = 'market-hub-desk-motion';
const presets = {
  chapter: {opacity: .12, distance: 34, duration: 850},
  image: {opacity: .38, distance: 20, duration: 960},
  card: {opacity: .28, distance: 18, duration: 610},
  report: {opacity: .28, distance: 23, duration: 710}
};

function allowed() {
  if (reduced.matches) return false;
  try {
    return localStorage.getItem(preference) !== 'off';
  } catch {
    return true;
  }
}

function observeStage(root, selector) {
  if (!window.IntersectionObserver || !Element.prototype.animate) return;

  const seen = new WeakSet();
  const playing = new Map();
  let enabled = allowed();

  function play(node, kind) {
    if (!enabled || !node.getClientRects().length || node.contains(document.activeElement)) return;
    playing.get(node)?.cancel();
    const {opacity, distance, duration} = presets[kind];
    const start = {opacity, translate: '0 ' + distance + 'px'};
    const finish = {opacity: 1, translate: '0 0'};
    if (kind === 'image') {
      start.clipPath = 'inset(0 0 14% 0 round 15px)';
      finish.clipPath = 'inset(0 0 0 0 round 15px)';
    }
    const delay = Number(node.dataset.nvStageDelay) || 0;
    const animation = node.animate([start, finish], {
      duration,
      delay,
      easing: 'cubic-bezier(.16, 1, .3, 1)',
      fill: 'backwards'
    });
    playing.set(node, animation);
    animation.finished.catch(() => {}).finally(() => {
      if (playing.get(node) === animation) playing.delete(node);
    });
  }

  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      seen.add(target);
      const jump = document.getElementById(location.hash.slice(1));
      if (jump && target.contains(jump)) continue;
      play(target, target.dataset.nvStage ||
        (target.matches('.nv-section-head, .nv-alt-band-head') ? 'chapter' : 'card'));
    }
  }, {rootMargin: '0px 0px -8% 0px'});

  function reset() {
    enabled = allowed();
    observer.disconnect();
    for (const animation of playing.values()) animation.cancel();
    playing.clear();
    if (enabled) {
      for (const node of root.querySelectorAll(selector)) {
        if (!seen.has(node)) observer.observe(node);
      }
    }
  }

  function onFocus(event) {
    for (const [node, animation] of playing) {
      if (node.contains(event.target)) animation.cancel();
    }
  }

  root.addEventListener('focusin', onFocus);
  root.addEventListener('nvda-report-ready', event => play(event.target, 'report'));
  window.addEventListener('beforeprint', () => {
    for (const animation of playing.values()) animation.cancel();
  });
  window.addEventListener('storage', event => {
    if (event.key === preference || event.key === null) reset();
  });
  window.addEventListener('research-motion-change', reset);
  reduced.addEventListener('change', reset);
  reset();
}

export function presentNvidiaHistory(root) {
  const toggle = document.getElementById('nv-scroll-effects');
  const note = document.getElementById('nv-scroll-effects-note');
  const setting = toggle.closest('label');
  readingPreference(toggle, note, () => {
    root.classList.toggle('nv-stage-enabled', toggle.checked);
  });
  setting.hidden = false;
  root.querySelectorAll('.nv-alt-topic-rail, .nv-alt-index, .nv-peer-list').forEach(rail => {
    [...rail.children].forEach((card, index) => {
      card.dataset.nvStageDelay = String((index % 4) * 65);
    });
  });
  observeStage(root, [
    '[data-nv-stage]', '.nv-section-head', '.nv-alt-band-head', '.nv-alt-index-card',
    '.nv-alt-topic-rail > article', '.nv-peer-list > li', '.nv-related-research-card',
    '.nv-kpis', '.g9-intro', '.g9-figure'
  ].join(','));
}

export function presentNvidiaArticle(hero) {
  if (window.self !== window.top) return;
  hero.dataset.nvStage = 'chapter';
  observeStage(document.body, [
    '[data-nv-stage]', 'main figure:not(.nv-peer-article-hero figure)', 'main section > .table-scroll', 'main section > .table-wrap'
  ].join(','));
}
