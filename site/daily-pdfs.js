const $ = id => document.getElementById(id);
const vendor = new URL('./tools/pdf-merge/vendor/', import.meta.url).href;
const dateFormat = new Intl.DateTimeFormat('en-GB', {weekday:'short', day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
const kinds = ['Market', 'Accumulator', 'FCN', 'SI', 'Other'];
const viewer = $('viewer');
let current, library, folder, savedFolder, engine;
let kind = 'All';
let readers = [];
let expanded;

function identify(file, path = '') {
  const name = file.name;
  const edition = (path + '/' + name).match(/\d{4}-\d\d-\d\d/)?.[0];
  const date = edition && Number.isFinite(Date.parse(edition)) ? edition : '';
  const hour = (path + '/' + name).match(/(?:^|[ \/-])((?:[01]\d|2[0-3])[0-5]\d)(?=-?SGT|\/)/i);
  const slot = hour?.[1] || (date && /^Daily[- ]Market[- ]Intel/i.test(name) ? '1900' : '');
  return {file, name, date, slot};
}

function describe({name}) {
  const plain = name.replace(/\.pdf$/i, '');
  if (/^Daily[- ]Market[- ]Intel/i.test(name)) {
    const grey = /gr[ae]yscale/i.test(name);
    return ['Market', 'chart', 'Daily Market Intel', grey ? 'Grayscale' : 'Colour'];
  }
  if (/Accumulator/i.test(name)) {
    const terms = plain.match(/(\d+GM)-(\d+M)-KO([\d.]+)/i);
    return ['Accumulator', 'steps', 'NVDA Accumulator', terms ? terms[1]+' · '+terms[2]+' · KO '+terms[3]+'%' : plain];
  }
  if (/FCN/i.test(name)) {
    const id = plain.match(/SIQ-\d+/i)?.[0];
    const terms = plain.match(/Coupon([\d.]+)-Strike([\d.]+)/i);
    return ['FCN', 'note', id ? 'NVDA FCN · '+id : 'FCN', terms ? 'Coupon '+terms[1]+'% · Strike '+terms[2]+'%' : plain];
  }
  if (/^NVDA-SI-/i.test(name)) {
    const terms = plain.match(/(\d+GM)-(\d+M)-KO([\d.]+)-K([\d.]+)/i);
    if (terms) return ['SI', 'bars', 'NVDA SI · '+terms[1]+' · '+terms[2], 'Strike '+terms[4]+'% · KO '+terms[3]+'%'];
  }
  if (/^SI-Highlights/i.test(name)) return ['SI', 'bars', 'SI Highlights', 'NVDA · AVGO'];
  return ['Other', 'note', plain, 'PDF'];
}

async function getEngine() {
  const pdfjs = await import(vendor + 'pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = vendor + 'pdf.worker.min.mjs';
  const worker = new pdfjs.PDFWorker();
  await worker.promise;
  return {pdfjs, worker};
}

function createReader(entry) {
  const [group, icon, title, detail] = entry.info;
  const article = $('reader').content.firstElementChild.cloneNode(true);
  const find = selector => article.querySelector(selector);
  const paper = find('.paper'), progress = find('.progress'), pageInput = find('input');
  const previous = find('.previous'), next = find('.next'), enlarge = find('.enlarge');
  const download = find('.download');
  const file = entry.file || new File([Uint8Array.from(atob(entry.data), c => c.charCodeAt(0))], entry.name, {type:'application/pdf'});
  const url = URL.createObjectURL(file);
  const label = title+' · '+detail;
  article.setAttribute('aria-label', label);
  article.dataset.kind = group;
  find('.mark use').setAttribute('href', '#'+icon);
  find('h2').textContent = title;
  find('.identity p').textContent = detail;
  find('.identity').title = entry.name;
  download.href = url;
  download.download = entry.name;
  download.title = 'Download '+entry.name;
  download.setAttribute('aria-label', 'Download '+label);
  let number = 1, scale = 1, serial = 0, task, render, pdf, destroyed;
  let canvas = find('canvas');
  let anchor;

  function controls() {
    pageInput.value = number;
    previous.disabled = !pdf || number <= 1;
    next.disabled = !pdf || number >= pdf.numPages;
    find('.minus').disabled = scale <= 0.5;
    find('.plus').disabled = scale >= 3;
  }
  function failed() {
    progress.hidden = false;
    canvas.hidden = true;
    progress.textContent = 'Preview unavailable. Download the original to open it.';
  }
  async function paint() {
    if (!pdf || !paper.clientWidth || destroyed) return;
    const request = ++serial;
    render?.cancel();
    const full = article.parentNode === viewer;
    try {
      const page = await pdf.getPage(number);
      if (request !== serial) return;
      const base = page.getViewport({scale:1});
      const padding = full && innerWidth <= 690 ? 12 : 24;
      const width = paper.clientWidth - padding;
      const ratio = full ? scale * width / base.width :
        Math.min(width / base.width, (paper.clientHeight - padding) / base.height);
      if (ratio <= 0) return;
      const view = page.getViewport({scale:ratio});
      const density = Math.min(Math.max(devicePixelRatio, 1.5), 2.5, Math.sqrt(12000000 / (view.width * view.height)));
      const fresh = document.createElement('canvas');
      fresh.width = Math.ceil(view.width * density);
      fresh.height = Math.ceil(view.height * density);
      fresh.style.width = view.width+'px';
      fresh.style.height = view.height+'px';
      fresh.setAttribute('aria-label', label+' · Page '+number+' of '+pdf.numPages);
      render = page.render({canvasContext:fresh.getContext('2d'), viewport:view, transform:[density,0,0,density,0,0]});
      await render.promise;
      if (request !== serial) return;
      canvas.replaceWith(fresh);
      canvas = fresh;
      progress.hidden = true;
    } catch (error) {
      if (request === serial && error.name !== 'RenderingCancelledException') failed();
    }
  }
  function go(value) {
    if (!pdf) return;
    const target = Math.min(pdf.numPages, Math.max(1, Math.round(Number(value)) || number));
    if (number !== target) {
      number = target;
      paper.scrollTo(0,0);
      canvas.hidden = true;
      progress.hidden = false;
      progress.textContent = 'Opening page '+number+'…';
      paint();
    }
    controls();
  }
  function zoom(value) {
    scale = value;
    controls();
    paint();
  }
  function expand(full) {
    if (full) {
      anchor = document.createElement('div');
      anchor.style.height = article.offsetHeight+'px';
      article.before(anchor);
      expanded = api;
      viewer.append(article);
      viewer.setAttribute('aria-label', label);
      viewer.showModal();
    } else {
      anchor.replaceWith(article);
      expanded = null;
    }
    scale = 1;
    enlarge.title = full ? 'Close reader' : 'Expand reader';
    enlarge.setAttribute('aria-label', enlarge.title);
    enlarge.querySelector('use').setAttribute('href', full ? '#close' : '#expand');
    find('.zoom').hidden = !full;
    enlarge.focus({preventScroll:true});
    paper.scrollTo(0,0);
    controls();
    paint();
  }
  previous.onclick = () => go(number-1);
  next.onclick = () => go(number+1);
  pageInput.onfocus = () => pageInput.select();
  pageInput.onchange = () => go(pageInput.value);
  pageInput.onkeydown = event => {
    if (event.key === 'Enter') { go(pageInput.value); pageInput.select(); }
  };
  enlarge.onclick = () => expanded ? viewer.close() : expand(true);
  paper.onclick = () => { if (!expanded) expand(true); };
  find('.minus').onclick = () => zoom(scale - 0.25);
  find('.plus').onclick = () => zoom(scale + 0.25);
  find('.fit').onclick = () => zoom(1);
  article.onkeydown = event => {
    if (event.target === pageInput || event.altKey || event.ctrlKey || event.metaKey) return;
    if (['ArrowLeft','ArrowRight'].includes(event.key)) {
      event.preventDefault();
      go(number + (event.key === 'ArrowRight' ? 1 : -1));
    }
  };
  const resize = new ResizeObserver(paint);
  resize.observe(paper);
  async function open() {
    try {
      const [{pdfjs, worker}, data] = await Promise.all([engine ??= getEngine(), file.arrayBuffer()]);
      if (destroyed) return;
      task = pdfjs.getDocument({
        data, worker, isEvalSupported:false, enableXfa:false,
        ...(vendor && {cMapUrl:vendor+'cmaps/', cMapPacked:true, standardFontDataUrl:vendor+'standard_fonts/', wasmUrl:vendor+'wasm/'})
      });
      task.onPassword = () => { failed(); task.destroy(); };
      pdf = await task.promise;
      if (destroyed) return;
      pageInput.disabled = false;
      find('.counter span').textContent = '/ '+pdf.numPages;
      controls();
      paint();
    } catch { if (!destroyed) failed(); }
  }
  const api = {article, entry, expand, destroy() {
    destroyed = true;
    serial++;
    render?.cancel();
    resize.disconnect();
    task?.destroy();
    URL.revokeObjectURL(url);
    article.remove();
  }};
  $('cards').append(article);
  open();
  return api;
}

viewer.onclose = () => expanded?.expand(false);
viewer.onclick = event => { if (event.target === viewer) viewer.close(); };

function filter() {
  const query = $('search').value.trim().toLowerCase();
  for (const {article, entry} of readers) {
    article.hidden = (kind !== 'All' && kind !== entry.info[0]) ||
      ![entry.name,...entry.info].join(' ').toLowerCase().includes(query);
  }
  $('no-match').hidden = readers.some(reader => !reader.article.hidden);
  for (const button of $('kinds').children) button.setAttribute('aria-pressed', button.dataset.kind === kind);
}
function resetFilters() {
  $('search').value = '';
  kind = 'All';
  filter();
}
$('clear').onclick = resetFilters;
$('search').oninput = filter;

function choice(text, handler, selected) {
  const button = document.createElement('button');
  button.textContent = text;
  button.onclick = handler;
  button.setAttribute('aria-pressed', selected);
  return button;
}
function clearReaders() {
  for (const reader of readers) reader.destroy();
  readers = [];
}
function show(edition) {
  clearReaders();
  current = edition;
  const {date,slot,items} = edition;
  $('date').value = date;
  $('older').disabled = $('date').selectedIndex === $('date').length-1;
  $('newer').disabled = $('date').selectedIndex === 0;
  $('latest').disabled = current === library[0];
  $('slots').replaceChildren(...library.filter(item => item.date === date).reverse().map(item =>
    choice(item.slot ? item.slot.slice(0,2)+':'+item.slot.slice(2) : 'Other PDFs', () => show(item), item.slot === slot)));
  $('zone').hidden = !slot;
  const groups = ['All',...kinds].filter(key => key === 'All' || items.some(item => item.info[0] === key));
  $('kinds').replaceChildren(...groups.map(key => {
    const count = items.filter(item => key === 'All' || item.info[0] === key).length;
    const button = choice(key+' '+count, () => { kind = key; filter(); }, key === 'All');
    button.dataset.kind = key;
    return button;
  }));
  readers = items.map(createReader);
  resetFilters();
}
function changeDate(index) {
  const date = $('date').options[index].value;
  const options = library.filter(item => item.date === date);
  show(options.find(item => item.slot === current.slot) || options[0]);
}
$('date').onchange = () => changeDate($('date').selectedIndex);
$('older').onclick = () => changeDate($('date').selectedIndex+1);
$('newer').onclick = () => changeDate($('date').selectedIndex-1);
$('latest').onclick = () => show(library[0]);

function notice(message = '') {
  $('notice').hidden = !message;
  $('notice').textContent = message;
}
function togglePanel(open) {
  $('connect').hidden = !open;
  $('manage').setAttribute('aria-expanded', open);
}
$('manage').onclick = () => togglePanel($('connect').hidden);
function populate(entries, handle = null) {
  if (!entries.length) {
    notice('No PDFs found. Choose the Daily PDFs folder or select individual PDFs.');
    return false;
  }
  const byTime = new Map();
  for (const entry of entries) {
    entry.info = describe(entry);
    const {date, slot} = entry;
    const key = date+'/'+slot;
    if (!byTime.has(key)) byTime.set(key, {date, slot, items:[]});
    byTime.get(key).items.push(entry);
  }
  library = [...byTime.keys()].sort().reverse().map(key => byTime.get(key));
  for (const {items} of library) items.sort((a,b) =>
    kinds.indexOf(a.info[0])-kinds.indexOf(b.info[0]) || a.info[2].localeCompare(b.info[2]) || a.info[3].localeCompare(b.info[3]));
  const dates = [...new Set(library.map(item => item.date))];
  $('date').replaceChildren(...dates.map(date => new Option(date ? dateFormat.format(new Date(date)) : 'Undated', date)));
  $('totals').textContent = library.length+' edition'+(library.length === 1 ? '' : 's')+' · '+entries.length+' PDF'+(entries.length === 1 ? '' : 's');
  $('collection').hidden = false;
  $('manage').hidden = !!$('offline-library');
  $('refresh').hidden = !handle;
  folder = handle;
  togglePanel(false);
  notice();
  show(library[0]);
  return true;
}

// Persist only a user-selected, read-only folder handle. Files never leave the browser.
async function storedFolder(action, handle) {
  const db = await new Promise((resolve,reject) => {
    const request = indexedDB.open('daily-pdf-library',1);
    request.onupgradeneeded = () => request.result.createObjectStore('folders');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction('folders',action === 'get' ? 'readonly' : 'readwrite');
      const table = tx.objectStore('folders');
      const op = action === 'put' ? table.put(handle,'library') : table[action]('library');
      tx.oncomplete = () => resolve(op.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
function remember(handle) {
  savedFolder = handle;
  $('forget').hidden = !handle;
  $('resume').hidden = !handle || folder === handle;
}
async function collect(handle, path = '') {
  const entries = [];
  for await (const item of handle.values()) {
    if (item.kind === 'file' && /\.pdf$/i.test(item.name)) {
      entries.push(identify(await item.getFile(),path));
    } else if (item.kind === 'directory' && /^(?:\d{4}-\d\d-\d\d|\d{4})$/.test(item.name) && path.split('/').length < 3) {
      entries.push(...await collect(item, path+'/'+item.name));
    }
  }
  return entries;
}
async function openFolder(handle, save) {
  try {
    notice('Checking editions…');
    if (!populate(await collect(handle),handle)) return;
    if (save !== undefined) {
      try {
        await storedFolder(save ? 'put' : 'delete', handle);
        remember(save ? handle : null);
      } catch { notice('Folder open for this visit. Your browser could not save the folder preference.'); }
    } else remember(savedFolder);
  } catch {
    notice('Cannot read the folder. Reopen it or choose the PDFs directly.');
    togglePanel(true);
  }
}
async function reconnect(handle) {
  try {
    if (await handle.requestPermission({mode:'read'}) === 'granted') return openFolder(handle);
  } catch { /* The directory may no longer exist. */ }
  notice('Folder access is unavailable. Choose the folder again or open individual files.');
  togglePanel(true);
}
$('refresh').onclick = () => reconnect(folder);
$('resume').onclick = () => reconnect(savedFolder);
$('forget').onclick = async () => {
  try { await storedFolder('delete'); }
  catch { notice('Could not clear the saved folder. Check browser storage settings.'); return; }
  remember(null);
  folder = current = library = null;
  clearReaders();
  $('collection').hidden = $('refresh').hidden = $('manage').hidden = true;
  $('totals').textContent = '';
  notice('Folder forgotten. All original files are unchanged.');
};
$('pick').onclick = async () => {
  if (!window.showDirectoryPicker) return $('directory').click();
  try {
    const handle = await window.showDirectoryPicker({mode:'read', id:'daily-pdfs'});
    await openFolder(handle,$('remember').checked);
  } catch (error) {
    if (error.name !== 'AbortError') notice('Folder selection is unavailable. Use Choose PDFs instead.');
  }
};
$('files').onclick = () => $('uploads').click();
for (const input of [$('uploads'),$('directory')]) {
  input.onchange = () => {
    const entries = [...input.files].filter(file => /\.pdf$/i.test(file.name))
      .map(file => identify(file,file.webkitRelativePath));
    if (populate(entries)) remember(savedFolder);
    input.value = '';
  };
}

async function start() {
  const offline = $('offline-library');
  if (offline) {
    populate(JSON.parse(offline.textContent));
    offline.remove();
    return;
  }
  if (!window.showDirectoryPicker) return;
  $('remember-label').hidden = false;
  try {
    const handle = await storedFolder('get');
    if (!handle || library) return;
    remember(handle);
    if (await handle.queryPermission({mode:'read'}) === 'granted') await openFolder(handle);
  } catch { /* A fresh selection remains available when browser storage is blocked. */ }
}
start();
