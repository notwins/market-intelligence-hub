import {sections, observeSections, mountSectionSettings} from './section-numbers.js?v=1';
import {isOriginalArchive} from './research-reader-route.js?v=3';

const $ = id => document.getElementById(id);
const base = new URL('./', import.meta.url);
const entries = JSON.parse($('section-directory').textContent).map(([href, title, group, archived]) =>
  ({href, title, group, archived, url:new URL(href, base)}));
const currentURL = new URL(location.href);
const requested = currentURL.searchParams.get('page') || 'desk.html#briefing';
const independent = 'Published editions';
let selected, stop, items = [], listSignature = '';
let archiveStatus = 'Loading published editions…';

mountSectionSettings($('section-preference'), {catalog:false});

function create(tag, label, className) {
  const node = document.createElement(tag);
  if (label) node.textContent = label;
  if (className) node.className = className;
  return node;
}

function matching(text, query) {
  return text.toLowerCase().includes(query.trim().toLowerCase());
}

function renderDirectory() {
  const query = $('page-search').value;
  const category = $('page-group').value;
  const visible = entries.filter(entry => (!category || entry.group === category) &&
    matching(entry.title + ' ' + entry.href, query));
  $('page-count').textContent = visible.length + ' pages and views' + (archiveStatus ? ' · ' + archiveStatus : '');
  $('section-pages').replaceChildren(...visible.map(entry => {
    const button = create('button', entry.title);
    button.type = 'button';
    if (selected === entry) button.setAttribute('aria-current', 'page');
    button.append(create('small', entry.group));
    button.addEventListener('click', () => select(entry, true));
    const row = create('li');
    row.append(button);
    return row;
  }));
  const list = $('section-pages');
  const current = list.querySelector('[aria-current]');
  if (!query && current) {
    const bounds = list.getBoundingClientRect();
    const row = current.getBoundingClientRect();
    if (row.top < bounds.top || row.bottom > bounds.bottom) list.scrollTop += row.top - bounds.top;
  }
}

function sectionURL(item) {
  const url = new URL(selected.url);
  if (isOriginalArchive(url) && url.origin === location.origin) {
    const reader = new URL('research-reader.html', base);
    reader.searchParams.set('article', url.pathname);
    reader.searchParams.set('title', selected.title);
    reader.searchParams.set('mih-section', item.key);
    return reader;
  }
  url.searchParams.set('mih-section', item.key);
  if (!url.hash && selected.archived) {
    if (item.node.id) url.hash = item.node.id;
    else if (url.origin !== location.origin) url.hash = ':~:text=' + encodeURIComponent(item.label).replace(/-/g, '%2D');
  }
  return url;
}

function renderOutline() {
  const query = $('section-search').value;
  const included = new Set();
  for (const item of items) {
    if (!matching(item.number + ' ' + item.label, query)) continue;
    const path = item.number.split('.');
    while (path.length) {
      included.add(path.join('.'));
      path.pop();
    }
  }
  const root = create('ol', '', 'sc-tree');
  const parents = new Map([['', root]]);
  for (const item of items) {
    if (!included.has(item.number)) continue;
    const parent = item.number.split('.').slice(0, -1).join('.');
    if (!parents.has(parent)) {
      const children = create('ol', '', 'sc-tree');
      root.querySelector('[data-section="' + parent + '"]').append(children);
      parents.set(parent, children);
    }
    const row = create('li');
    row.dataset.section = item.number;
    const link = create('a');
    link.href = sectionURL(item);
    link.append(create('span', item.number, 'sc-number'), create('span', item.label, 'sc-section-label'));
    row.append(link);
    parents.get(parent).append(row);
  }
  $('section-filter').hidden = items.length === 0;
  $('outline-count').textContent = items.length
    ? (query ? included.size + ' of ' : '') + items.length + ' sections'
    : 'This view has no section headings.';
  $('section-outline').replaceChildren(root);
}

function outline(doc, entry) {
  if (selected !== entry) return;
  const rows = sections(doc);
  if (!rows.length && doc.defaultView && doc.readyState !== 'complete') return;
  const previous = listSignature;
  listSignature = JSON.stringify(rows.map(({number, label, key}) => [number, label, key]));
  items = rows;
  if (listSignature !== previous) renderOutline();
}

function renderFailed(entry) {
  if (selected === entry) $('outline-count').textContent = 'The outline could not load. You can open the page directly.';
}

function loadArchive(entry) {
  const controller = new AbortController();
  fetch(entry.url, {signal:controller.signal, redirect:'error'})
    .then(response => {
      if (!response.ok) throw Error('Page unavailable');
      return response.text();
    })
    .then(html => outline(new DOMParser().parseFromString(html, 'text/html'), entry))
    .catch(() => { if (!controller.signal.aborted) renderFailed(entry); });
  return () => controller.abort();
}

function loadPage(entry) {
  const frame = create('iframe', '', 'sc-page-preview');
  frame.name = 'mih-section-catalog';
  frame.title = 'Section outline source';
  frame.tabIndex = -1;
  frame.inert = true;
  frame.setAttribute('aria-hidden', 'true');
  let stopObserving, later, loaded;
  const expired = setTimeout(() => renderFailed(entry), 15000);
  function attach() {
    const doc = frame.contentDocument;
    if (!doc?.body || doc.URL === 'about:blank' || doc.readyState === 'loading') return;
    if (doc === loaded) return outline(doc, entry);
    loaded = doc;
    clearInterval(probe);
    clearTimeout(expired);
    stopObserving?.();
    outline(doc, entry);
    stopObserving = observeSections(doc, () => {
      if (later) return;
      later = setTimeout(() => { later = 0; outline(doc, entry); }, 80);
    });
  }
  const probe = setInterval(attach, 150);
  frame.addEventListener('load', attach);
  frame.src = entry.url;
  document.body.append(frame);
  return () => { stopObserving?.(); clearInterval(probe); clearTimeout(later); clearTimeout(expired); frame.remove(); };
}

function select(entry, focus = false) {
  stop?.();
  selected = entry;
  items = [];
  listSignature = '';
  currentURL.searchParams.set('page', entry.href);
  history.replaceState(null, '', currentURL);
  $('sc-outline-title').textContent = entry.title;
  $('outline-count').textContent = 'Loading section outline…';
  $('section-open-page').href = entry.url;
  $('section-open-page').hidden = false;
  $('section-search').value = '';
  $('section-filter').hidden = true;
  $('section-outline').replaceChildren();
  renderDirectory();
  if (focus) $('sc-outline-title').focus();
  stop = entry.archived ? loadArchive(entry) : loadPage(entry);
}

function find(href) {
  const path = href.replace(/\/index\.html$/, '/').replace(/\/$/, '');
  return entries.find(entry => entry.href === href) ||
    entries.find(entry => entry.href.replace(/\/index\.html$/, '/').replace(/\/$/, '') === path) ||
    entries.find(entry => entry.href.split('#')[0] === href.split('#')[0]);
}

$('page-search').addEventListener('input', renderDirectory);
$('page-group').addEventListener('change', renderDirectory);
$('section-search').addEventListener('input', renderOutline);
const first = find(requested);
if (first) select(first);
else renderDirectory();

window.ContentDelivery.search([]).then(records => {
  const known = new Set(entries.map(entry => entry.url.href));
  for (const record of records) {
    if (!['Research edition','Reuters Read-Up','Original research edition','Earnings quality article'].includes(record.kind)) continue;
    const url = new URL(record.href);
    if (known.has(url.href)) continue;
    known.add(url.href);
    entries.push({href:url.pathname, url, title:record.title, group:independent, archived:true});
  }
  archiveStatus = records.length ? '' : 'Published editions are temporarily unavailable.';
  if (!selected) {
    const entry = find(requested) || entries[0];
    if (entry) select(entry);
    else $('outline-count').textContent = 'No page directory is available.';
  }
  renderDirectory();
});
