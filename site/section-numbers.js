/* Shared outline for page headings, content disclosures and the section catalog. */
const base = new URL('./', import.meta.url);
const preference = 'mih-section-numbers';
const panels = new Set();
const mounted = new WeakMap();
const selector = 'h1,h2,h3,h4,h5,h6,[role="heading"],summary,[data-section-jump]';
const groups = 'section,article,details,[role="tabpanel"]';
const chrome = 'nav,aside.rail,aside.sidebar,dialog,[role="dialog"],[role="navigation"],template,#site-catalogue,.mih-legal-footer,' +
  '[data-section-jump-ignore],[data-mih-section-settings],.reader-bar,.research-reading-cover';
let enabled = readPreference();

function readPreference() {
  try { return localStorage.getItem(preference) === 'on'; } catch { return false; }
}

function styles(doc) {
  if (doc.getElementById('mih-section-number-style')) return;
  const link = doc.createElement('link');
  link.id = 'mih-section-number-style';
  link.rel = 'stylesheet';
  link.href = new URL('section-numbers.css?v=1', base);
  doc.head.append(link);
}

function compact(text) { return text.replace(/\s+/g, ' ').trim(); }

function headingLabel(node) {
  const detailTitle = node.tagName === 'SUMMARY' && node.querySelector('strong');
  const content = (detailTitle || node).cloneNode(true);
  content.querySelectorAll('svg,script,style,[aria-hidden="true"]').forEach(child => child.remove());
  return compact(node.getAttribute('data-section-jump') || content.textContent);
}

function isContent(node, scope, panel) {
  if (node.closest(chrome) || node.parentElement.closest('summary')) return false;
  const win = node.ownerDocument.defaultView;
  // A closed details still owns its headings. CSS-hidden UI panels are out of view.
  for (let parent = node; parent; parent = parent.parentElement) {
    if (parent === panel) continue;
    if (parent.matches('[hidden],[inert],[aria-hidden="true"]')) return false;
    const css = win?.getComputedStyle(parent);
    if (css && (css.display === 'none' || css.visibility === 'hidden' || css.visibility === 'collapse')) return false;
    if (parent === scope) break;
  }
  return true;
}

function mainContent(doc) {
  const main = doc.querySelector('main,[role="main"]') || doc.body;
  const deskTab = main.querySelector('.modebar [data-mode][aria-selected="true"]');
  return (deskTab && doc.getElementById(deskTab.getAttribute('aria-controls'))) || main;
}

export function sections(doc) {
  const scope = mainContent(doc);
  const stack = [], rows = [], counts = new Map(), keys = new Map(), groupTitles = new Map();
  const tabs = new Map([...doc.querySelectorAll('[role="tab"][aria-controls]:not(:disabled)')]
    .map(tab => [tab.getAttribute('aria-controls'), tab]));
  let hasTitle = false;
  for (const node of scope.querySelectorAll(selector)) {
    const pane = node.closest('[role="tabpanel"][id]');
    const tab = pane && pane !== scope ? tabs.get(pane.id) : undefined;
    if (!isContent(node, scope, tab ? pane : null)) continue;
    if (node.matches('[data-section-jump]') && node.querySelector(selector)) continue;
    const label = headingLabel(node);
    if (!label) continue;
    const rank = /^H[1-6]$/.test(node.tagName) ? Number(node.tagName[1])
      : node.tagName === 'SUMMARY' ? Infinity : Number(node.getAttribute('aria-level')) || 3;
    if (rank === 1 && !hasTitle) { hasTitle = true; continue; }
    const block = node.closest(groups);
    const group = block && scope.contains(block) ? block : scope;
    while (stack.length) {
      const parent = stack.at(-1);
      const inside = parent.group.contains(node);
      const nested = group !== parent.group && groupTitles.get(parent.group) === parent;
      if (inside && (parent.rank < rank || nested || parent.node.tagName === 'SUMMARY')) break;
      stack.pop();
    }
    const parent = stack.at(-1);
    const index = (counts.get(parent) || 0) + 1;
    counts.set(parent, index);
    const number = parent ? parent.number + '.' + index : String(index);
    const context = node.parentElement.closest('[id]')?.id || '';
    const identity = node.id ? 'id:' + node.id : 'heading:' + context + ':' + label.toLowerCase().slice(0, 160);
    const repeat = (keys.get(identity) || 0) + 1;
    keys.set(identity, repeat);
    const row = {node, label, number, key: repeat === 1 ? identity : identity + ':' + repeat, tab};
    const item = {...row, rank, group};
    if (group !== scope && !groupTitles.has(group)) groupTitles.set(group, item);
    rows.push(row);
    stack.push(item);
  }
  return rows;
}

export function observeSections(doc, refresh) {
  const selectorOrTab = selector + ',[role="tab"]';
  const hasHeading = node => node.nodeType === 1 && (node.matches(selectorOrTab) || node.querySelector(selectorOrTab));
  const observer = new MutationObserver(records => {
    if (records.some(record => {
      const node = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (node?.closest(chrome)) return false;
      if (node?.closest(selectorOrTab)) return true;
      if (record.type === 'attributes') return hasHeading(node);
      return record.type === 'childList' && [...record.addedNodes, ...record.removedNodes].some(hasHeading);
    })) refresh();
  });
  observer.observe(doc.body, {subtree:true, childList:true, characterData:true, attributes:true,
    attributeFilter:['hidden','aria-hidden','inert','aria-selected','aria-level','id','class','style']});
  return () => observer.disconnect();
}

function refreshPreference(value) {
  enabled = value;
  for (const panel of panels) {
    if (!panel.input.isConnected) panels.delete(panel);
    else panel.input.checked = enabled;
  }
  window.dispatchEvent(new Event(preference));
}

function savePreference(value) {
  try { localStorage.setItem(preference, value ? 'on' : 'off'); } catch { /* Apply for this document. */ }
  refreshPreference(value);
}

window.addEventListener('storage', event => {
  if (event.key === preference || event.key === null) refreshPreference(readPreference());
});

function catalogURL(host) {
  const doc = host.ownerDocument;
  const url = new URL('section-catalog.html', base);
  const frame = doc.querySelector('.reader-frame');
  const current = new URL(frame?.contentDocument?.URL === 'about:blank' ? doc.URL : frame?.contentDocument?.URL || doc.URL);
  const independent = '/market-intelligence-content/';
  if (current.pathname.startsWith(independent)) url.searchParams.set('page', current.pathname);
  else if (current.pathname.startsWith(base.pathname)) {
    const path = current.pathname.slice(base.pathname.length);
    const activeDesk = doc.querySelector('.modebar [data-mode][aria-selected="true"]');
    const view = path === 'desk.html' && activeDesk ? '#' + activeDesk.dataset.mode : current.hash;
    url.searchParams.set('page', path + view);
  }
  return url;
}

export function mountSectionSettings(host, {catalog = true} = {}) {
  if (host.querySelector('[data-mih-section-settings]')) return;
  const doc = host.ownerDocument;
  styles(doc);
  const panel = doc.createElement('div');
  panel.dataset.mihSectionSettings = '';
  panel.className = 'mih-section-settings';
  const label = doc.createElement('label');
  const input = doc.createElement('input');
  input.type = 'checkbox';
  input.checked = enabled;
  input.addEventListener('change', () => savePreference(input.checked));
  label.append(input, doc.createTextNode('Show section numbers'));
  panel.append(label);
  if (catalog) {
    const link = doc.createElement('a');
    link.textContent = 'Open section catalog';
    link.href = catalogURL(host);
    link.addEventListener('click', () => { link.href = catalogURL(host); });
    panel.append(link);
  }
  const heading = host.querySelector(':scope > .display-heading, :scope > header, :scope > form');
  if (heading) heading.after(panel);
  else host.append(panel);
  panels.add({input});
}

export function mountSectionNumbers(doc = document, target) {
  const win = doc.defaultView;
  if (!win || !doc.body || (win !== win.top && win.name === 'mih-section-catalog')) return;
  if (mounted.has(doc)) {
    if (target) mounted.get(doc)(target);
    return;
  }
  let pending = target || new URL(doc.URL).searchParams.get('mih-section');
  let marked = [], frame = 0, deadline = 0, stop, selectedTab;
  function disconnect() { stop?.(); stop = undefined; }
  function schedule() {
    if (!frame) frame = win.requestAnimationFrame(refresh);
  }
  function refresh() {
    frame = 0;
    const rows = sections(doc);
    const next = new Set(enabled ? rows.map(row => row.node) : []);
    for (const node of marked) if (!next.has(node)) node.removeAttribute('data-mih-section-number');
    marked = next;
    for (const row of rows) {
      if (enabled && row.node.dataset.mihSectionNumber !== row.number) row.node.dataset.mihSectionNumber = row.number;
    }
    const match = pending && rows.find(row => row.key === pending);
    if (!match) return;
    if (match.tab?.getAttribute('aria-selected') === 'false' && match.tab !== selectedTab) {
      selectedTab = match.tab;
      match.tab.click();
      schedule();
      return;
    }
    pending = null;
    win.clearTimeout(deadline);
    if (!enabled) disconnect();
    for (let detail = match.node.closest('details'); detail; detail = detail.parentElement.closest('details')) detail.open = true;
    match.node.dataset.mihSectionTarget = '';
    if (!match.node.hasAttribute('tabindex')) match.node.tabIndex = -1;
    match.node.focus({preventScroll:true});
    match.node.scrollIntoView({block:'start'});
  }
  function start() {
    doc.documentElement.toggleAttribute('data-mih-number-sections', enabled);
    if (enabled || pending) {
      styles(doc);
      stop ||= observeSections(doc, schedule);
      schedule();
    } else {
      disconnect();
      for (const node of marked) node.removeAttribute('data-mih-section-number');
      marked = [];
    }
    win.clearTimeout(deadline);
    if (pending) deadline = win.setTimeout(() => {
      pending = null;
      if (!enabled) disconnect();
    }, 15000);
  }
  mounted.set(doc, key => { pending = key; selectedTab = undefined; start(); });
  window.addEventListener(preference, start, {signal: watchLifetime(win)});
  start();
}

function watchLifetime(win) {
  if (win === window) return undefined;
  const lifecycle = new AbortController();
  win.addEventListener('pagehide', () => lifecycle.abort(), {once:true});
  return lifecycle.signal;
}
