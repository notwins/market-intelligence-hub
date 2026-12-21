const iconDirectory = new URL('./assets/page-icons/', import.meta.url);
const workspaceIcons = new Map(Object.entries({
  'overview': 'briefing',
  'policy': 'policy',
  'calls': 'calls',
  'headlines': 'wire',
  'hourly': 'hourly',
  'reports': 'calendar',
  'research': 'papers',
  'tools': 'tools',
  'nvidia-gold': 'gold',
  'feeds': 'upload',
  'credit': 'credit',
  'ust': 'treasury',
  'watchlist': 'bookmark',
  'earnings': 'earnings',
  'history': 'history',
  'history/yield': 'yield',
  'history/shares': 'ticker',
  'history/beta2-shares': 'event',
  'history/beta4-shares': 'layers',
  'history/fx': 'fx',
  'history/curves': 'curves',
  'history/spx': 'index',
  'history/si': 'pricing',
  'master': 'catalog',
  'master/explore': 'security',
  'master/pivot': 'pivot',
  'master/watchlists': 'watch',
  'master/screens': 'screen',
  'master/review': 'review'
}));

export function setPageFavicon(name) {
  for (const [rel, size] of [['icon', 32], ['apple-touch-icon', 180]]) {
    const href = new URL(name + '-' + size + '.png', iconDirectory).href;
    const existing = document.head.querySelector('link[rel~="' + rel + '"]');
    if (existing?.href === href) continue;
    const link = existing || document.createElement('link');
    link.rel = rel;
    link.type = 'image/png';
    link.setAttribute('sizes', size + 'x' + size);
    link.href = href;
    if (!existing) document.head.append(link);
  }
}

function mountWorkspaceFavicon() {
  function update() {
    const route = location.hash.slice(1);
    const icon = workspaceIcons.get(route) || workspaceIcons.get(route.split('/')[0]) || 'briefing';
    setPageFavicon(icon);
  }
  // The workspace emits this event after replacing or pushing its canonical route.
  window.addEventListener('hub-v4-route', update);
  update();
}

if (document.head.querySelector('[data-workspace-favicon]')) mountWorkspaceFavicon();
