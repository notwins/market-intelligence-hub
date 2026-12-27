const $ = id => document.getElementById(id);
const vendor = new URL('./tools/pdf-merge/vendor/', import.meta.url).href;
const dateFormat = new Intl.DateTimeFormat('en-GB', {weekday:'short', day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
const kinds = ['Market', 'Accumulator', 'FCN', 'SI', 'Other'];
const viewer = $('viewer');
let current, library, engine;
let kind = 'All';
let readers = [];
let expanded;

function describe({name}) {
  const plain = name.replace(/\.pdf$/i, '');
  if (/^Daily[- ]Market[- ]Intel/i.test(name)) {
    const grey = /gr[ae]yscale/i.test(name);
    return ['Market', 'chart', 'Daily Market Intel', grey ? 'Grayscale' : 'Colour'];
  }
  const pricing = plain.match(/^nvda (\d{4}-\d\d-\d\d) pricing (swiss-grid|private-bank|decision-brief|mobile-ledger)$/i);
  if (pricing) {
    const design = pricing[2].toLowerCase().split('-').map(word=>word[0].toUpperCase()+word.slice(1)).join(' ');
    return ['Accumulator', 'steps', 'NVDA SN & SI pricing', design+' · '+pricing[1]];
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
  const file = entry.file;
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

let days = [], selectedSlot = '';
const downloads = new Set();
const pdfCount = n => n.toLocaleString('en-GB') + (n === 1 ? ' PDF' : ' PDFs');

function closeReader() {
  viewer.setAttribute('aria-label','Expanded PDF reader');
  if (!expanded) return;
  if (current) expanded.expand(false);
  else {
    expanded.destroy();
    expanded = null;
    $('cards').replaceChildren();
  }
}
viewer.onclose = () => { if (!viewer.open) closeReader(); };
viewer.onclick = event => { if (event.target === viewer) viewer.close(); };

function node(tag, parent, text, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  parent.append(el);
  return el;
}

function buildCatalogue() {
  const fragment = document.createDocumentFragment();
  let day;
  for (const edition of library) {
    const {date,slot,names} = edition;
    if (day?.date !== date) {
      const section = node('section',fragment,'','catalogue-day');
      section.dataset.date = date;
      const h = node('h2',section,dateFormat.format(new Date(date)));
      day = {date,section,count:node('span',h),editions:[]};
      days.push(day);
    }
    const section = node('section',day.section,'','catalogue-edition');
    section.dataset.slot = slot;
    const header = node('header',section);
    node('h3',header,time(slot)+' SGT');
    const count = node('span',header);
    const show = node('button',header,'View edition');
    show.onclick = () => loadEdition(edition);
    const list = node('ul',section);
    const rows = names.map((name,index) => {
      const row = $('file-row').content.firstElementChild.cloneNode(true);
      const info = describe({name});
      row.dataset.kind = info[0];
      row.querySelector('use').setAttribute('href','#'+info[1]);
      const open = row.querySelector('.filename'), save = row.querySelector('.save-file');
      open.textContent = name;
      open.setAttribute('aria-label','Open '+name);
      save.setAttribute('aria-label','Download '+name);
      save.title = 'Download original PDF';
      open.onclick = () => openFile(edition,index,row,false);
      save.onclick = () => openFile(edition,index,row,true);
      list.append(row);
      return {row,group:info[0],text:[name,...info,date,time(slot)].join(' ').toLowerCase()};
    });
    day.editions.push({slot,section,count,rows});
  }
  $('catalogue').replaceChildren(fragment);
}

function filter() {
  const query = $('search').value.trim().toLowerCase().split(/\s+/);
  const matches = (group,text) => (kind === 'All' || kind === group) && query.every(word => text.includes(word));
  let total = 0;
  if (current) {
    for (const {article, entry} of readers) {
      article.hidden = !matches(entry.info[0],[entry.name,...entry.info].join(' ').toLowerCase());
      if (!article.hidden) total++;
    }
  } else {
    const date = $('date').value;
    for (const day of days) {
      let dayCount = 0;
      for (const group of day.editions) {
        const include = (!date || day.date === date) && (!selectedSlot || selectedSlot === group.slot);
        let count = 0;
        for (const {row,group:category,text} of group.rows) {
          row.hidden = !include || !matches(category,text);
          if (!row.hidden) count++;
        }
        group.section.hidden = !count;
        group.count.textContent = pdfCount(count);
        dayCount += count;
      }
      day.section.hidden = !dayCount;
      day.count.textContent = pdfCount(dayCount);
      total += dayCount;
    }
    $('older').disabled = $('date').selectedIndex === $('date').length-1;
    $('newer').disabled = $('date').selectedIndex === 0;
    for (const button of $('slots').children) button.setAttribute('aria-pressed',button.dataset.slot === selectedSlot);
  }
  $('results').textContent = pdfCount(total) + (current ? ' in this edition' : ' shown');
  $('reset').hidden = !(query[0] || kind !== 'All' || (!current && ($('date').value || selectedSlot)));
  $('no-match').hidden = !!total;
  for (const button of $('kinds').children) button.setAttribute('aria-pressed', button.dataset.kind === kind);
}
function resetFilters() {
  $('search').value = '';
  kind = 'All';
  selectedSlot = '';
  if (!current) $('date').value = '';
  filter();
}
$('clear').onclick = $('reset').onclick = resetFilters;
$('search').oninput = filter;

function choice(text, handler, selected) {
  const button = document.createElement('button');
  button.textContent = text;
  button.onclick = handler;
  button.setAttribute('aria-pressed', selected);
  return button;
}
function clearReaders() {
  if (viewer.open) viewer.close();
  closeReader();
  for (const reader of readers) reader.destroy();
  readers = [];
}
function display(edition = null, preserve = false) {
  clearUnlockFields();
  $('code-option').open = false;
  $('connect').hidden = true;
  $('collection').hidden = false;
  $('refresh').hidden = $('lock-device').hidden = !!offline;
  clearReaders();
  current = edition;
  const catalogue = !edition;
  $('all-pdfs').hidden = !library.every(item => item.names);
  $('all-pdfs').setAttribute('aria-pressed',catalogue);
  $('catalogue').hidden = !catalogue;
  $('cards').hidden = catalogue;
  $('search').placeholder = catalogue ? 'Search all filenames' : 'Find in this edition';
  $('latest').disabled = !!edition && edition.date === library[0].date && edition.slot === library[0].slot;
  $('latest').setAttribute('aria-pressed',$('latest').disabled);
  const dates = [...new Set(library.map(item=>item.date))];
  const previous = $('date').value;
  $('date').replaceChildren(...dates.map(date => new Option(dateFormat.format(new Date(date)),date)));
  let categories;
  if (catalogue) {
    $('date').prepend(new Option('All dates',''));
    if (preserve && dates.includes(previous)) $('date').value = previous;
    else $('date').value = '';
    $('slots').replaceChildren(...['',...slots].map(slot => {
      const button = choice(slot ? time(slot) : 'All', () => { selectedSlot = slot; filter(); }, !slot);
      button.dataset.slot = slot;
      return button;
    }));
    if (!days.length) buildCatalogue();
    categories = days.flatMap(day => day.editions.flatMap(group => group.rows.map(item => item.group)));
  } else {
    const {date,slot,items} = edition;
    $('date').value = date;
    $('older').disabled = $('date').selectedIndex === $('date').length-1;
    $('newer').disabled = $('date').selectedIndex === 0;
    $('slots').replaceChildren(...library.filter(item => item.date === date).reverse().map(item =>
      choice(time(item.slot), () => loadEdition(item), item.slot === slot)));
    readers = items.map(createReader);
    categories = items.map(item => item.info[0]);
  }
  $('zone').hidden = !catalogue && !edition.slot;
  const groups = ['All',...kinds.filter(key => categories.includes(key))];
  $('kinds').replaceChildren(...groups.map(key => {
    const count = key === 'All' ? categories.length : categories.filter(category => category === key).length;
    const button = choice(key+' '+count, () => { kind = key; filter(); }, key === 'All');
    button.dataset.kind = key;
    return button;
  }));
  if (preserve) filter();
  else resetFilters();
}
function changeDate(index) {
  if (!current) {
    $('date').selectedIndex = index;
    filter();
    return;
  }
  const date = $('date').options[index].value;
  const options = library.filter(item => item.date === date);
  loadEdition(options.find(item => item.slot === current.slot) || options[0]);
}
$('date').onchange = () => changeDate($('date').selectedIndex);
$('older').onclick = () => changeDate($('date').selectedIndex+1);
$('newer').onclick = () => changeDate($('date').selectedIndex-1);
$('latest').onclick = () => loadEdition(library[0]);
$('all-pdfs').onclick = () => {
  activeRequest?.abort();
  activeRequest = null;
  setBusy(false);
  activity();
  notice();
  display();
};

function notice(message = '') {
  $('notice').hidden = !message;
  $('notice').textContent = message;
}
const archive = 'https://market-intel-daily-editions.vercel.app/';
const offline = $('offline-library');
const slots = ['0900','1300','1900'];
const time = slot => slot.slice(0,2)+':'+slot.slice(2);
let accessKey, activeRequest, lastCheck = 0;

function activity(message = '') {
  $('activity').hidden = !message;
  $('activity').textContent = message;
}

function setBusy(busy) {
  for (const id of ['refresh','unlock','unlock-password','access','password','remember']) {
    $(id).disabled = busy;
  }
}

function clearUnlockFields() {
  $('password').value = $('access').value = '';
}

async function accessStore(action, key) {
  const db = await new Promise((resolve,reject) => {
    const request = indexedDB.open('daily-email-editions',1);
    request.onupgradeneeded = () => request.result.createObjectStore('access');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction('access',action === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('access');
      const request = action === 'put' ? store.put(key,'key') : store[action]('key');
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

async function readObject(file, key, signal, label) {
  const response = await fetch(archive+file, {
    cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal
  });
  if (!response.ok) throw Error('Unavailable');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < 29 || bytes.length > (label ? 64000028 : 2000000)) throw Error('Invalid length');
  const algorithm = {name:'AES-GCM',iv:bytes.subarray(0,12)};
  if (label) algorithm.additionalData = new TextEncoder().encode(label);
  const raw = await crypto.subtle.decrypt(algorithm, key, bytes.subarray(12));
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
}

const validName = name => typeof name === 'string' && /^[^/\\\x00-\x1f]+\.pdf$/i.test(name);

async function readIndex(key, signal) {
  const {version, editions} = await readObject('index.bin',key,signal);
  if (version !== 1 || !Array.isArray(editions) || !editions.length) throw Error('Invalid index');
  const seen = new Set();
  for (const {date,slot,file,count,names} of editions) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || new Date(date).toISOString().slice(0,10) !== date ||
        !slots.includes(slot) || !/^[0-9a-f]{64}\.bin$/.test(file) ||
        !Number.isSafeInteger(count) || count < 1 || seen.has(date+slot)) throw Error('Invalid edition');
    if (names !== undefined && (!Array.isArray(names) || names.length !== count ||
        !names.every(validName) || new Set(names).size !== count)) throw Error('Invalid catalogue');
    seen.add(date+slot);
  }
  return editions.sort((a,b) => (b.date+b.slot).localeCompare(a.date+a.slot));
}

function listEditions(editions) {
  library = editions;
  days = [];
  $('catalogue').replaceChildren();
  const count = library.reduce((sum,e)=>sum+e.count,0);
  $('totals').textContent = library.length+' edition'+(library.length===1?'':'s')+' · '+count+' PDF'+(count===1?'':'s');
}

function prepare(items) {
  for (const item of items) {
    if (!validName(item.name) ||
        typeof item.data !== 'string' || !item.data.startsWith('JVBERi0')) throw Error('Invalid PDF');
    const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(item.data) :
      Uint8Array.from(atob(item.data), c=>c.charCodeAt(0));
    item.file = new File([bytes],item.name,{type:'application/pdf'});
    item.info = describe(item);
    delete item.data;
  }
  return items.sort((a,b) => kinds.indexOf(a.info[0])-kinds.indexOf(b.info[0]) ||
    a.info[2].localeCompare(b.info[2]) || a.info[3].localeCompare(b.info[3]));
}

async function readBundle(edition,key,signal) {
  const items = await readObject(edition.file,key,signal,edition.date+'/'+edition.slot);
  if (!Array.isArray(items) || items.length !== edition.count ||
      (edition.names && items.some((item,i) => item.name !== edition.names[i]))) {
    throw Error('Attachment mismatch');
  }
  return items;
}

function forgetDownload(url) {
  if (downloads.delete(url)) URL.revokeObjectURL(url);
}

async function openFile(edition,index,row,save) {
  activeRequest?.abort();
  const request = activeRequest = new AbortController();
  const timer = setTimeout(()=>request.abort(),30000);
  row.setAttribute('aria-busy','true');
  const status = node('span',row,save ? 'Downloading…' : 'Opening…','file-status');
  status.setAttribute('role','status');
  notice();
  try {
    const items = await readBundle(edition,accessKey,request.signal);
    if (activeRequest !== request || request.signal.aborted) return;
    // Only decode the selected attachment. prepare() normally reorders card previews.
    const [entry] = prepare([items[index]]);
    if (save) {
      const link = document.createElement('a');
      const url = URL.createObjectURL(entry.file);
      downloads.add(url);
      link.href = url;
      link.download = entry.name;
      link.click();
      setTimeout(()=>forgetDownload(url),30000);
    } else {
      createReader(entry).expand(true);
    }
  } catch {
    if (activeRequest === request) {
      notice('This PDF could not be verified. Refresh the archive and try again.');
      $('notice').scrollIntoView({block:'nearest'});
    }
  } finally {
    clearTimeout(timer);
    status.remove();
    row.removeAttribute('aria-busy');
    if (activeRequest === request) {
      activeRequest = null;
      setBusy(false);
      activity();
    }
  }
}

async function loadEdition(target, key = accessKey, remember = null, background = false) {
  if (offline) {
    if (!target.items[0].file) prepare(target.items);
    display(target);
    return;
  }
  activeRequest?.abort();
  const request = activeRequest = new AbortController();
  const timer = setTimeout(()=>request.abort(),30000);
  const signal = request.signal;
  setBusy(true);
  if (!background) activity(target ? 'Opening '+time(target.slot)+' SGT…' : 'Checking for email editions…');
  notice();
  try {
    const next = target ? library : await readIndex(key,signal);
    if (activeRequest !== request || signal.aborted) return;
    const edition = target || next[0];
    // A background check must never interrupt a reader or replace the selected date.
    if (background) {
      if (next.length !== library.length || next[0].file !== library[0].file)
        notice('A new email edition is available. Select Refresh to read it.');
      lastCheck = Date.now();
      return;
    }
    const catalogue = !target && next.every(item => item.names);
    const preserve = catalogue && !!library && !current;
    const items = catalogue ? null : await readBundle(edition,key,signal);
    if (activeRequest !== request || signal.aborted) return;
    if (items) prepare(items);
    if (remember !== null) {
      try { await accessStore(remember ? 'put' : 'delete',key); }
      catch { notice('Access is available for this visit. Your browser could not save the preference.'); }
    }
    if (activeRequest !== request || signal.aborted) return;
    accessKey = key;
    if (!target) {
      listEditions(next);
      lastCheck = Date.now();
    }
    display(catalogue ? null : {...edition,items},preserve);
    if (target) $('collection').scrollIntoView({block:'start'});
  } catch (error) {
    if (activeRequest !== request) return;
    if (library) {
      if (current) $('date').value = current.date;
      notice('The requested email edition could not be verified. Your current PDFs are still open. Try Refresh.');
    } else {
      $('connect').hidden = false;
      $('refresh').hidden = !accessKey;
      notice(error.name==='OperationError' ? 'Could not unlock the editions. Check your private access code.' :
        'Email editions are unavailable. Check your connection and try again.');
    }
  } finally {
    clearTimeout(timer);
    if (activeRequest === request) {
      activeRequest = null;
      setBusy(false);
      activity();
    }
  }
}

class UnlockError extends Error {}
const denied = 'Could not unlock Daily PDFs. Check your password and try again.';

function decodeBase64url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+={0,2}$/.test(value)) throw Error('Invalid encoding');
  return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), c=>c.charCodeAt(0));
}

async function importSecret(value, algorithm, usage) {
  const raw = decodeBase64url(value);
  try {
    return await crypto.subtle.importKey('raw',raw,algorithm,false,[usage]);
  } finally { raw.fill(0); }
}

async function exchange(message, signal) {
  const response = await fetch('https://market-intel-daily-unlock.vercel.app/api/unlock', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(message),
    credentials:'omit', redirect:'error', cache:'no-store', referrerPolicy:'no-referrer', signal
  });
  if (response.status === 409) throw new UnlockError('Password access is not set up yet. Run Set Daily PDFs Password on your PC once, or use your private access code.');
  if (response.status === 429) throw new UnlockError('Too many attempts. Try later or use your private access code.');
  if (response.status === 401 || response.status === 403) throw new UnlockError(denied);
  if (!response.ok) throw Error('Unavailable');
  return response.json();
}

async function passwordKey(password, signal) {
  // Send only the OPAQUE protocol messages. The export key stays in this browser.
  const opaque = await import('./tools/daily-pdfs/opaque.js');
  await opaque.ready;
  signal.throwIfAborted();
  const {clientLoginState,startLoginRequest} = opaque.client.startLogin({password});
  const {id,loginResponse} = await exchange({action:'login',startLoginRequest},signal);
  if (typeof id !== 'string' || !id || typeof loginResponse !== 'string' || !loginResponse) throw Error('Invalid login');
  const result = opaque.client.finishLogin({clientLoginState,loginResponse,password});
  if (!result) throw new UnlockError(denied);
  const {iv,wrapped} = await exchange({action:'finish',id,finishLoginRequest:result.finishLoginRequest},signal);
  const nonce = decodeBase64url(iv), envelope = decodeBase64url(wrapped);
  if (nonce.length !== 12 || envelope.length !== 48) throw Error('Invalid envelope');
  const encoder = new TextEncoder();
  const label = encoder.encode('Daily PDFs v1');
  const secret = await importSecret(result.exportKey,'HKDF','deriveKey');
  const wrappingKey = await crypto.subtle.deriveKey({
    name:'HKDF', hash:'SHA-256', salt:label, info:encoder.encode('archive access')
  },secret,{name:'AES-GCM',length:256},false,['unwrapKey']);
  return crypto.subtle.unwrapKey('raw',envelope,wrappingKey,{
    name:'AES-GCM', iv:nonce, additionalData:label
  },'AES-GCM',false,['decrypt']);
}

async function unlock(value, remember, usePassword = false) {
  if (offline || activeRequest) return;
  clearUnlockFields();
  const request = activeRequest = new AbortController();
  const timer = setTimeout(()=>request.abort(),30000);
  setBusy(true);
  activity('Unlocking your PDFs…');
  notice();
  try {
    if (!usePassword && !/^[A-Za-z0-9_-]{43}$/.test(value)) {
      throw new UnlockError('Enter the 43-character private access code from Open Daily PDFs.html.');
    }
    const key = usePassword ? await passwordKey(value,request.signal) :
      await importSecret(value,'AES-GCM','decrypt');
    if (activeRequest !== request) return;
    request.signal.throwIfAborted();
    activeRequest = null;
    return loadEdition(null,key,remember);
  } catch (error) {
    if (activeRequest !== request) return;
    $('connect').hidden = false;
    if (!usePassword) $('code-option').open = true;
    notice(error instanceof UnlockError ? error.message : usePassword ?
      'Password access is unavailable. Try again or use your private access code.' :
      'Could not use that access code. Check the code and try again.');
  } finally {
    clearTimeout(timer);
    if (activeRequest === request) {
      activeRequest = null;
      setBusy(false);
      activity();
    }
  }
}
$('password-form').onsubmit = event => {
  event.preventDefault();
  unlock($('password').value,$('remember').checked,true);
};
$('unlock').onclick = () => unlock($('access').value.trim(),$('remember').checked);
$('access').onkeydown = event => { if (event.key==='Enter') $('unlock').click(); };
$('refresh').onclick = () => loadEdition();
$('lock-device').onclick = async () => {
  activeRequest?.abort();
  activeRequest = null;
  clearUnlockFields();
  $('code-option').open = false;
  clearReaders();
  for (const url of downloads) forgetDownload(url);
  current = library = accessKey = null;
  days = [];
  selectedSlot = '';
  kind = 'All';
  $('catalogue').replaceChildren();
  $('results').textContent = '';
  $('date').replaceChildren();
  $('slots').replaceChildren();
  $('kinds').replaceChildren();
  $('totals').textContent = $('search').value = '';
  $('collection').hidden = $('lock-device').hidden = $('refresh').hidden = true;
  setBusy(false);
  $('connect').hidden = false;
  activity();
  notice();
  try { await accessStore('delete'); }
  catch { notice('Close this tab and clear site data to remove saved access from this browser.'); }
};
function checkForMail() {
  if (accessKey && !document.hidden && !activeRequest && Date.now()-lastCheck >= 60000) {
    loadEdition(null, accessKey, null, true);
  }
}
async function start() {
  if (offline) {
    const byTime = new Map();
    for (const entry of JSON.parse(offline.textContent)) {
      const {date,slot} = entry, id = date+slot;
      if (!byTime.has(id)) byTime.set(id,{date,slot,count:0,items:[]});
      const edition = byTime.get(id);
      edition.items.push(entry);
      edition.count++;
    }
    offline.remove();
    listEditions([...byTime.keys()].sort().reverse().map(id=>byTime.get(id)));
    activity();
    return loadEdition(library[0]);
  }
  document.addEventListener('visibilitychange',checkForMail);
  setInterval(checkForMail,180000);
  const code = window.takeDailyAccess?.();
  if (code) return unlock(code,true);
  try { accessKey = await accessStore('get'); } catch { /* Browsing without persistence is supported. */ }
  if (accessKey) return loadEdition();
  activity();
  $('connect').hidden = false;
}
start().catch(()=>{
  activity();
  $('connect').hidden = false;
  notice('Could not open your email editions in this browser. Please try again.');
});
