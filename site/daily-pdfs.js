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
function display(edition) {
  $('connect').hidden = true;
  $('collection').hidden = false;
  $('refresh').hidden = $('lock-device').hidden = !!offline;
  clearReaders();
  current = edition;
  const {date,slot,items} = edition;
  $('date').value = date;
  $('older').disabled = $('date').selectedIndex === $('date').length-1;
  $('newer').disabled = $('date').selectedIndex === 0;
  $('latest').disabled = date === library[0].date && slot === library[0].slot;
  $('slots').replaceChildren(...library.filter(item => item.date === date).reverse().map(item =>
    choice(time(item.slot), () => loadEdition(item), item.slot === slot)));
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
  loadEdition(options.find(item => item.slot === current.slot) || options[0]);
}
$('date').onchange = () => changeDate($('date').selectedIndex);
$('older').onclick = () => changeDate($('date').selectedIndex+1);
$('newer').onclick = () => changeDate($('date').selectedIndex-1);
$('latest').onclick = () => loadEdition(library[0]);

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

async function readIndex(key, signal) {
  const {version, editions} = await readObject('index.bin',key,signal);
  if (version !== 1 || !Array.isArray(editions) || !editions.length) throw Error('Invalid index');
  const seen = new Set();
  for (const {date,slot,file,count} of editions) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || new Date(date).toISOString().slice(0,10) !== date ||
        !slots.includes(slot) || !/^[0-9a-f]{64}\.bin$/.test(file) ||
        !Number.isSafeInteger(count) || count < 1 || seen.has(date+slot)) throw Error('Invalid edition');
    seen.add(date+slot);
  }
  return editions.sort((a,b) => (b.date+b.slot).localeCompare(a.date+a.slot));
}

function listEditions(editions) {
  library = editions;
  const dates = [...new Set(library.map(item=>item.date))];
  $('date').replaceChildren(...dates.map(date => new Option(dateFormat.format(new Date(date)),date)));
  const count = library.reduce((sum,e)=>sum+e.count,0);
  $('totals').textContent = library.length+' edition'+(library.length===1?'':'s')+' · '+count+' PDF'+(count===1?'':'s');
}

function prepare(items) {
  for (const item of items) {
    if (typeof item.name !== 'string' || !/^[^/\\\x00-\x1f]+\.pdf$/i.test(item.name) ||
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
  $('refresh').disabled = $('unlock').disabled = true;
  if (!background) activity(target ? 'Opening '+time(target.slot)+' SGT…' : 'Checking for email editions…');
  notice();
  try {
    const next = target ? library : await readIndex(key,signal);
    if (activeRequest !== request) return;
    const edition = target || next[0];
    // A background check must never interrupt a reader or replace the selected date.
    if (background || (current?.file === edition.file && key === accessKey)) {
      if (!library || next[0].file !== library[0].file) {
        if (background) notice('A newer email edition is available. Select Refresh to read it.');
      }
      lastCheck = Date.now();
      return;
    }
    const items = await readObject(edition.file,key,signal,edition.date+'/'+edition.slot);
    if (activeRequest !== request) return;
    if (!Array.isArray(items) || items.length !== edition.count) throw Error('Missing attachments');
    prepare(items);
    if (remember !== null) {
      try { await accessStore(remember ? 'put' : 'delete',key); }
      catch { notice('Access is available for this visit. Your browser could not save the preference.'); }
    }
    if (activeRequest !== request) return;
    accessKey = key;
    if (!target) {
      listEditions(next);
      lastCheck = Date.now();
    }
    display({...edition,items});
  } catch (error) {
    if (activeRequest !== request) return;
    if (current) {
      $('date').value = current.date;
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
      $('unlock').disabled = $('refresh').disabled = false;
      activity();
    }
  }
}

async function unlock(code, remember) {
  $('access').value = '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) {
    activity();
    $('connect').hidden = false;
    notice('Enter the private access code from Open Daily PDFs.html.');
    return;
  }
  const raw = Uint8Array.from(atob(code.replace(/-/g,'+').replace(/_/g,'/')+'='), c=>c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  raw.fill(0);
  return loadEdition(null,key,remember);
}
$('unlock').onclick = () => unlock($('access').value.trim(),$('remember').checked);
$('access').onkeydown = event => { if (event.key==='Enter') $('unlock').click(); };
$('refresh').onclick = () => loadEdition();
$('lock-device').onclick = async () => {
  activeRequest?.abort();
  activeRequest = null;
  clearReaders();
  current = library = accessKey = null;
  $('date').replaceChildren();
  $('slots').replaceChildren();
  $('kinds').replaceChildren();
  $('totals').textContent = $('search').value = '';
  $('collection').hidden = $('lock-device').hidden = $('refresh').hidden = true;
  $('unlock').disabled = false;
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
