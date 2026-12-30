/* The private document stays on the device. This reader makes no network requests. */
(() => {
  'use strict';
  const root = document.getElementById('ui-review');
  const el = id => root.querySelector('#' + id);
  const all = selector => [...root.querySelectorAll(selector)];
  const kinds = ['Keep', 'Revert', 'Later'];
  const selectors = ['before', 'after'];
  const name = (field, page) => field + '_' + String(page).padStart(3, '0');
  const home = 'https://notwins.github.io/market-intelligence-hub/';
  const prefix = 'mih-ui-review-v1.';
  const offline = document.getElementById('local-review');
  const blank = () => ({pick:'Later', note:''});
  const active = answer => answer.pick !== 'Later' || answer.note.trim();
  const openDialog = () => root.querySelector('dialog[open]');
  const key = id => PDFLib.PDFName.of(id);
  const count = () => book.rows.length;
  const cursor = () => book.rows[position - 1];
  let book, position = 1, answers = [], cache, stateSaved = true, fileSaved = false;
  let photos = [], zoomSide = 0, magnified = true, pending = false, messageTimer;
  let notice = el('alert');
  const hideNotice = () => {notice.hidden = true;};
  function tell(message) {
    clearTimeout(messageTimer);
    (openDialog() || root).append(notice);
    notice.hidden = false;
    notice.textContent = message;
    messageTimer = setTimeout(hideNotice, 5800);
  }
  function ask(title, message, approve) {
    const dialog = el('confirm');
    el('confirm-title').textContent = title;
    el('question').textContent = message;
    el('approve').textContent = approve;
    dialog.returnValue = '';
    return new Promise(resolve => {
      dialog.onclose = () => resolve(dialog.returnValue === 'yes');
      el('cancel').onclick = () => dialog.close('no');
      el('approve').onclick = () => dialog.close('yes');
      dialog.showModal();
      el('cancel').focus();
    });
  }
  all('[data-close]').forEach(button => button.onclick = () => button.closest('dialog').close());
  root.addEventListener('close', () => {hideNotice();root.append(notice);}, true);

  // Keep only the selected file in IndexedDB. Decisions are small synchronous writes,
  // separated by document and page, so leaving in the middle of a note is safe.
  function database() {
    if (!cache) cache = new Promise((resolve, reject) => {
      const req = indexedDB.open('mih-layout-review', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('document');
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => reject(new Error('Storage unavailable.'));
    });
    return cache;
  }
  async function saveFile(action, bytes) {
    const db = await database();
    return new Promise((resolve,reject) => {
      const txn = db.transaction('document', action === 'get' ? 'readonly' : 'readwrite');
      const table = txn.objectStore('document');
      const req = action === 'put' ? table.put(bytes, 'last') : table[action]('last');
      txn.oncomplete = () => resolve(req.result);
      txn.onabort = txn.onerror = () => reject(new Error('File could not be stored.'));
    });
  }
  function read(key) {
    try { return JSON.parse(localStorage.getItem(prefix + key)); }
    catch { stateSaved = false; return null; }
  }
  function store(key, data) {
    try { localStorage.setItem(prefix + key, JSON.stringify(data)); }
    catch { stateSaved = false; }
  }
  function status() {
    const output = el('save-state');
    output.classList.toggle('warn', !stateSaved || !fileSaved);
    const message = !stateSaved ? 'Save a backup now' : fileSaved ? '✓ Saved here' : 'Notes saved · reopen PDF';
    if (output.textContent !== message) output.textContent = message;
    el('file-info').textContent = !stateSaved ? 'Browser storage is unavailable or full. Save a backup before you close this tab.' :
      (fileSaved ? 'Your review is saved in this browser.' : 'Your notes are saved here. Reopen the same PDF to see them.') +
      ' Page ' + position + ' of ' + count() + '. ' + el('stats').textContent;
  }
  function pageKey(n) {return book.id + '.' + n;}
  function save(n) {
    if (n) store(pageKey(n), answers[n-1]);
    store(book.id + '.page', position);
    status();
  }
  function validAnswer(a) {
    return a && kinds.includes(a.pick) && typeof a.note === 'string' && a.note.length <= 500;
  }
  function safeRoute(value) {
    if (typeof value !== 'string' || !value.startsWith(home) || value.length > 600) return false;
    const u = new URL(value);
    return u.href.startsWith(home) && !u.username && !u.password && u.pathname.endsWith('.html');
  }
  function validRow(row,index) {
    return row.n === index + 1 && [row.topic, row.title, row.status, row.old, row.new, row.impact, row.action]
      .every(t => typeof t === 'string' && t.length <= 700) &&
      Number.isInteger(row.chapter) && row.chapter > 0 && row.chapter <= 100 &&
      Number.isInteger(row.width) && Number.isInteger(row.height) &&
      row.width > 0 && row.width <= 4000 && row.height > 0 && row.height <= 4000 &&
      Array.isArray(row.links) && row.links.length === 2 && row.links.every(safeRoute) &&
      selectors.every(k => {
        const rect = row[k];
        if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite)) return false;
        const [x,y,w,h] = rect;
        return x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= row.width && y + h <= row.height;
      });
  }
  // Only the review format is supported. Read embedded JPEG streams as images.
  // Never render a PDF as HTML, open its attachments or execute document actions.
  async function parse(bytes) {
    if (bytes.byteLength > 120 * 1024 * 1024) throw new Error('size');
    const pdf = await PDFLib.PDFDocument.load(bytes, {updateMetadata:false});
    const rawData = pdf.catalog.lookup(key('MIReview'))?.asBytes();
    const encoding = rawData?.[0] === 254 && rawData?.[1] === 255 ? 'utf-16be' : 'utf-8';
    const metadata = rawData && new TextDecoder(encoding).decode(rawData);
    if (!metadata || metadata.length > 1500000) throw new Error('reader');
    const data = JSON.parse(metadata);
    if (data.format !== 'mih-layout-1' || !/^[a-z0-9-]{5,64}$/.test(data.id) ||
        !Array.isArray(data.rows) || !data.rows.length || data.rows.length > 500 ||
        data.rows.length !== pdf.getPageCount() || !data.rows.every(validRow)) throw new Error('format');
    const form = pdf.getForm();
    const images = [], imported = [];
    pdf.getPages().forEach((page,i) => {
      const row = data.rows[i];
      const sources = page.node.lookup(key('MIImages'));
      if (sources?.size() !== 2) throw new Error('images');
      images.push([0,1].map(k => {
        const stream = sources.lookup(k);
        const filter = stream.dict.lookup(key('Filter')).toString().replace(/[\s[\]]/g,'');
        const raw = stream.getContents();
        if (filter !== '/DCTDecode' || raw[0] !== 255 || raw[1] !== 216 || raw.length > 6000000 ||
            stream.dict.lookup(key('Width')).asNumber() !== row.width ||
            stream.dict.lookup(key('Height')).asNumber() !== row.height) throw new Error('picture');
        return raw;
      }));
      const pick = form.getRadioGroup(name('choice',row.n)).getSelected() || 'Later';
      const note = (form.getTextField(name('remarks',row.n)).getText() || '').replace(/\r\n?/g,'\n');
      if (!validAnswer({pick, note})) throw new Error('choice');
      imported.push({pick,note});
    });
    return {rows:data.rows,id:data.id,bytes,images,imported,resume:pdf.catalog.lookup(key('MIPage'))?.asNumber()};
  }
  function storedPage(id) {
    const page = read(id + '.page');
    return Number.isInteger(page) && page > 0 ? page : 0;
  }
  async function load(bytes, mode) {
    if (pending) return;
    pending = true;
    el('desk').inert = true;
    const welcome = el('opening');
    el('start').disabled = true;
    welcome.textContent = 'Reading your file on this device…';
    try {
      const next = await parse(bytes);
      const supplied = mode === 'open';
      if (offline && supplied && next.id !== offline.dataset.id) throw new Error('different review');
      const previous = next.id === book?.id ? answers : next.rows.map(row => read(next.id + '.' + row.n));
      const conflicts = [];
      const updated = previous.map((a,i) => {
        const imported = next.imported[i];
        if (!validAnswer(a)) return imported;
        if (!supplied || !active(imported)) return a;
        if (active(a) && (a.pick !== imported.pick || a.note !== imported.note)) conflicts.push(i+1);
        return imported;
      });
      if (conflicts.length && !(await ask('Replace conflicting pages?',
        'This PDF has different entries on ' + conflicts.length + ' saved page(s). Use those PDF entries and keep your other answers? Cancel to leave your saved review unchanged.',
        'Use PDF entries'))) {
        welcome.textContent = 'Cancelled. Choose a PDF when you are ready.';
        return;
      }
      if (supplied && !offline) {
        try {
          await saveFile('put', bytes);
          fileSaved = true;
          store('skip',false);
        } catch {
          fileSaved = false;
          store('skip',true);
        }
      } else fileSaved = true;
      const previousPage = storedPage(next.id);
      book = next;
      answers = updated;
      if (supplied) {
        book.imported.forEach((row,i) => {if (active(row)) store(pageKey(i+1), answers[i]);});
      }
      const group = el('group');
      group.length = 1;
      const topics = new Map(book.rows.map(row => [row.chapter,row.topic]));
      topics.forEach((title,id) => group.add(new Option(title,String(id))));
      el('number').maxLength = String(count()).length;
      el('meter').max = count();
      el('total').textContent = '/ ' + count();
      el('welcome').hidden = true;
      el('desk').hidden = false;
      el('search').value = el('filter').value = group.value = '';
      const start = linkedPage() || previousPage || next.resume || 1;
      go(start >= 1 && start <= count() && Number.isInteger(start) ? start : 1, false);
      if (!stateSaved) tell('Storage unavailable. Download a backup before closing this tab.');
    } catch {
      const error = 'Choose the fillable Market Intel review PDF. Use a saved copy with its form fields intact.';
      welcome.textContent = error;
      if (book) tell(error);
    } finally {
      pending = false;
      el('desk').inert = false;
      el('start').disabled = false;
    }
  }

  // PDF links can open in a fresh tab or retarget an existing review.
  // Leave the fragment in place until the local file is available.
  function linkedPage() {
    const link = /^#page=(\d+)$/.exec(location.hash);
    if (!link || !book) return 0;
    const n = Number(link[1]);
    if (!Number.isSafeInteger(n) || n < 1 || n > count()) return 0;
    try {history.replaceState(history.state, '', location.href.split('#')[0]);} catch { /* local file */ }
    return n;
  }
  window.addEventListener('hashchange', () => {
    if (pending) return;
    const page = linkedPage();
    if (!page) return;
    for (const popup of all('dialog[open]')) popup.close();
    go(page);
  });

  function counts() {
    let keep = 0, revert = 0, notes = 0;
    for (const a of answers) {
      if (a.pick === 'Keep') keep++;
      if (a.pick === 'Revert') revert++;
      if (a.note.trim()) notes++;
    }
    return {keep,revert,notes,remaining:count() - keep - revert};
  }
  function updateCounts() {
    const c = counts();
    el('counter').textContent = (count()-c.remaining) + ' / ' + count() + ' decided';
    el('meter').value = count()-c.remaining;
    el('stats').textContent = c.keep + ' keep · ' + c.revert + ' revert · ' + c.remaining + ' undecided · ' + c.notes + ' with remarks';
    el('pending').disabled = !c.remaining;
    el('length').textContent = '· ' + el('remarks').value.length + ' / 500';
    el('next').textContent = position < count() ? 'Next →' : c.remaining ? 'Undecided →' : 'Prompt';
    all('[data-pick]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pick === answers[position-1].pick)));
  }
  function mark(frame,side) {
    const row = cursor();
    const [x,y,w,h] = row[selectors[side]];
    const box = frame.querySelector('.mark');
    const pct = (v,total) => v / total * 100 + '%';
    Object.assign(box.style, {left:pct(x,row.width),top:pct(y,row.height),width:pct(w,row.width),height:pct(h,row.height)});
    frame.querySelector('img').src = photos[side];
  }
  function releasePhotos() {
    for (const src of photos) URL.revokeObjectURL(src);
    photos = [];
  }
  function go(n,scroll = true) {
    if (!book || !Number.isInteger(n) || n < 1 || n > count()) {
      el('number').value = position;
      return;
    }
    position = n;
    const row = cursor();
    el('number').value = n;
    el('topic').textContent = row.title;
    el('chapter').textContent = row.topic + '  /  ' + (row.width < row.height ? 'Phone' : 'Desktop') + '  /  ' + row.status;
    el('effect').textContent = row.impact;
    el('action').textContent = row.action;
    el('old-summary').textContent = row.old;
    el('new-summary').textContent = row.new;
    el('older').href = row.links[0];
    el('newer').href = row.links[1];
    el('back').disabled = n === 1;
    el('forward').disabled = n === count();
    el('remarks').value = answers[n-1].note;
    el('pair').classList.toggle('phone', row.width < row.height);
    releasePhotos();
    photos = book.images[n-1].map(data => URL.createObjectURL(new Blob([data],{type:'image/jpeg'})));
    all('.picture .frame').forEach((frame,side) => {
      const img = frame.querySelector('img');
      img.width = row.width;
      img.height = row.height;
      img.alt = (side ? 'After' : 'Before') + ' · ' + row.title;
      mark(frame,side);
    });
    updateCounts();
    save();
    if (scroll) window.scrollTo({top:0,behavior:'instant'});
  }
  function nextPending() {
    for (let offset = 1; offset <= count(); offset++) {
      const index = (position - 1 + offset) % count();
      if (answers[index].pick === 'Later') {
        if (index === position - 1) tell('This is the last undecided page.');
        go(index + 1);
        return;
      }
    }
  }
  function choose(pick) {
    answers[position-1].pick = pick;
    updateCounts();
    save(position);
    if (el('advance').checked && position < count() && pick !== 'Later') go(position+1);
  }
  el('remarks').oninput = () => {
    answers[position-1].note = el('remarks').value;
    updateCounts();
    save(position);
  };
  all('[data-pick]').forEach(b => b.onclick = () => choose(b.dataset.pick));
  el('back').onclick = () => go(position-1);
  el('forward').onclick = () => go(position+1);
  el('next').onclick = () => position < count() ? go(position+1) : counts().remaining ? nextPending() : promptText();
  el('pending').onclick = nextPending;
  el('jump').onsubmit = event => {
    event.preventDefault();
    const n = Number(el('number').value);
    if (!(Number.isInteger(n) && n >= 1 && n <= count())) tell('Enter a number from 1 to ' + count() + '.');
    el('number').blur();
    go(n);
  };
  el('number').onfocus = () => el('number').select();
  el('marks').onchange = () => {
    el('desk').classList.toggle('no-marks', !el('marks').checked);
    el('photo').classList.toggle('no-marks', !el('marks').checked);
  };
  document.addEventListener('keydown',event => {
    if (!book || pending || openDialog() || event.ctrlKey || event.metaKey || event.altKey || event.isComposing ||
        event.target.closest('input,textarea,select,[contenteditable],.hub-primary,dialog')) return;
    const shortcuts = {arrowleft:() => go(position-1),arrowright:() => go(position+1),
      k:() => choose('Keep'),r:() => choose('Revert'),l:() => choose('Later')};
    if (event.key.length === 1 && !el('keys').checked) return;
    const shortcut = shortcuts[event.key.toLowerCase()];
    if (typeof shortcut === 'function' && !event.repeat) {event.preventDefault();shortcut();}
  });
  window.addEventListener('storage',event => {
    if (!book || !event.key?.startsWith(prefix + book.id + '.')) return;
    const n = Number(event.key.split('.').pop());
    if (Number.isInteger(n) && n > 0 && n <= count()) {
      const v = read(pageKey(n));
      answers[n-1] = validAnswer(v) ? v : blank();
      if (n === position) el('remarks').value = answers[n-1].note;
      updateCounts();
      status();
      if (el('contents').open) showResults();
    }
  });

  function showResults() {
    const term = el('search').value.trim().toLowerCase();
    const filter = el('filter').value;
    const chapter = el('group').value;
    const list = document.createDocumentFragment();
    for (const row of book.rows) {
      const a = answers[row.n-1];
      if (chapter && String(row.chapter) !== chapter) continue;
      if (filter && (filter === 'notes' ? !a.note.trim() : filter !== a.pick)) continue;
      const label = String(row.n).padStart(3,'0');
      if (term && !(label + ' ' + row.title + ' ' + row.topic + ' ' + a.note).toLowerCase().includes(term)) continue;
      const item = document.createElement('button');
      const no = document.createElement('b'), badge = document.createElement('span');
      no.textContent = label;
      badge.textContent = (a.note.trim() ? '✎ ' : '') + (a.pick === 'Later' ? 'Undecided' : a.pick);
      item.append(no,document.createTextNode(row.title),badge);
      if (row.n === position) item.setAttribute('aria-current','page');
      item.onclick = () => {el('contents').close();go(row.n);};
      // A page number wins over a price or other number in the caption.
      if (/^\d+$/.test(term) && Number(term) === row.n) list.prepend(item);
      else list.append(item);
    }
    el('results').replaceChildren(list.childNodes.length ? list : 'No matching pages. Try a different filter.');
  }
  el('browse').onclick = () => {
    showResults();
    el('contents').showModal();
    el('results').querySelector('[aria-current]')?.scrollIntoView({block:'center'});
    el('search').focus();
  };
  el('search').oninput = el('filter').onchange = el('group').onchange = showResults;
  el('search').onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    // Closing this dialog restores focus to Pages. Consume Enter so it
    // cannot also activate that button and immediately reopen the list.
    e.preventDefault();
    el('results').querySelector('button')?.click();
  };
  function detailView(side, zoom) {
    zoomSide = side;
    magnified = zoom;
    const photo = el('photo'), canvas = el('canvas'), frame = canvas.querySelector('.frame');
    const row = cursor();
    photo.classList.toggle('after',side === 1);
    photo.classList.toggle('before',side === 0);
    el('photo-title').textContent = (side ? 'After' : 'Before') + ' · ' + row.title;
    el('detail').textContent = side ? row.new : row.old;
    el('switch').textContent = side ? 'See before' : 'See after';
    el('zoom').textContent = zoom ? 'Fit' : 'Zoom';
    mark(frame,side);
    if (!photo.open) photo.showModal();
    const [x,y,w,h] = row[selectors[side]];
    const fit = Math.min(canvas.clientWidth/row.width, parseFloat(getComputedStyle(canvas).maxHeight)/row.height);
    const scale = zoom ? Math.max(fit*1.6,Math.min(2,canvas.clientWidth*0.86/w),1) : fit;
    frame.style.width = Math.floor(row.width*scale) + 'px';
    frame.style.height = Math.floor(row.height*scale) + 'px';
    canvas.scrollLeft = (x+w/2)*scale-canvas.clientWidth/2;
    canvas.scrollTop = (y+h/2)*scale-canvas.clientHeight/2;
  }
  el('old-picture').onclick = () => detailView(0,true);
  el('new-picture').onclick = () => detailView(1,true);
  el('zoom').onclick = () => detailView(zoomSide,!magnified);
  el('switch').onclick = () => detailView(1-zoomSide,magnified);
  window.addEventListener('resize',() => {
    if (el('photo').open) detailView(zoomSide,magnified);
  });
  function download(data, type, ext) {
    const src = URL.createObjectURL(new Blob([data],{type}));
    const link = document.createElement('a');
    link.download = 'Market Intel - UI decisions - ' + new Date().toISOString().replace(/[:.]/g,'-') + '.' + ext;
    link.href = src;
    link.click();
    setTimeout(() => URL.revokeObjectURL(src),60000);
  }
  function promptText() {
    const c = counts();
    const decided = count() - c.remaining;
    el('recap').textContent = el('stats').textContent;
    const text = ['Please review my Market Intel interface decisions for ' + book.id + '.',
      'Change only the identified interface elements. Revert means restore that element’s earlier behaviour or layout. Preserve subsequent data, calculations, URLs, saved lists, permissions and unrelated work.',
      'Keep the other changes in place. Leave undecided pages alone. Flag any conflict or unclear remark before editing that item. Test on desktop and phone.'];
    const keep = [], revert = [], notes = [];
    for (const row of book.rows) {
      const a = answers[row.n-1];
      if (a.pick === 'Keep') keep.push(row.n);
      if (a.pick !== 'Revert' && !a.note.trim()) continue;
      const label = 'Page ' + row.n + ' · ' + row.topic + ' · ' + row.title + ' (' +
        (row.width < row.height ? 'phone' : 'desktop') + ')';
      const lines = [label + ' · ' + row.status, row.links[1]];
      if (a.pick === 'Revert') {
        lines.push(row.status === 'Changed' ? 'Restore the highlighted earlier feature. ' + row.old :
            'This view was marked ' + row.status.toLowerCase() + '. Confirm what differs before editing. Earlier view — ' + row.old,
            'Reviewed view — ' + row.new, 'Reference ' + row.links[0]);
      } else lines.push(a.pick === 'Keep' ? 'Keep this change.' : 'Undecided. For discussion only.');
      if (a.note.trim()) lines.push('My remark\n' + a.note.trim().split('\n').map(line => '  > ' + line).join('\n'));
      (a.pick === 'Revert' ? revert : notes).push(lines.join('\n'));
    }
    if (revert.length) text.push('REQUESTED REVERSIONS',revert.join('\n\n'));
    if (keep.length) text.push('KEEP THE CHANGES ON THESE PAGES',keep.join(', '));
    if (notes.length) text.push('OTHER REMARKS',notes.join('\n\n'));
    if (!decided && !c.notes) text.splice(0,text.length,'No decisions or remarks yet. Leave the site unchanged.');
    el('draft').value = text.join('\n\n');
    el('requests').showModal();
    el('draft').scrollTop = 0;
  }
  el('prepare').onclick = promptText;
  el('copy').onclick = async () => {
    const box = el('draft');
    try {
      await navigator.clipboard.writeText(box.value);
      tell('Prompt copied.');
    } catch {
      box.focus();box.select();
      tell('Text selected. Use Copy or download the text file.');
    }
  };
  el('text-file').onclick = () => download(el('draft').value,'text/plain;charset=utf-8','txt');
  el('advance').checked = read('advance') === true;
  el('advance').onchange = () => store('advance',el('advance').checked);
  el('keys').checked = read('keys') !== false;
  el('keys').onchange = () => store('keys',el('keys').checked);
  el('files').onclick = () => {status();el('storage').showModal();};
  el('save-json').onclick = () => {
    const data = {format:'mih-answers-1',id:book.id,page:position,answers};
    download(JSON.stringify(data,null,2),'application/json','json');
  };
  el('load-json').onclick = () => el('open-notes').click();
  el('open-notes').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 2000000) throw new Error('size');
      const data = JSON.parse(await file.text());
      if (data.format !== 'mih-answers-1' || data.id !== book.id || !Number.isInteger(data.page) ||
          data.page < 1 || data.page > count() || !Array.isArray(data.answers) ||
          data.answers.length !== count() || !data.answers.every(validAnswer)) throw new Error('invalid');
      if (!await ask('Restore this backup?', 'This replaces the decisions and remarks in this browser and opens page ' +
          data.page + '. Cancel to keep your current entries.', 'Restore')) return;
      answers = data.answers.map(a => ({pick:a.pick,note:a.note}));
      answers.forEach((a,i) => store(pageKey(i+1),a));
      el('storage').close();
      go(data.page);
      if (stateSaved) tell('Backup restored.');
    } catch { tell('Choose the JSON backup from this same review. Nothing was replaced.'); }
  };
  // Keep the editable Unicode value. Use the browser's glyphs for the printed
  // appearance when a note cannot be represented by the PDF's standard font.
  async function unicodeAppearance(pdf, field, note) {
    const widget = field.acroField.getWidgets()[0];
    const {width,height} = widget.getRectangle();
    const page = document.createElement('canvas');
    const scale = 2;
    page.width = Math.ceil(width*scale);
    page.height = Math.ceil(height*scale);
    const ctx = page.getContext('2d');
    ctx.scale(scale,scale);
    ctx.fillStyle = '#fbfdfc';ctx.fillRect(0,0,width,height);
    ctx.strokeStyle = '#a5bdbb';ctx.strokeRect(.5,.5,width-1,height-1);
    ctx.fillStyle = '#193646';
    ctx.textBaseline = 'top';
    let size = 13, lines;
    for (;size >= 8;size--) {
      ctx.font = size + 'px "Segoe UI",sans-serif';
      lines = [];
      for (const paragraph of note.split('\n')) {
        let line = '';
        for (const ch of paragraph) {
          if (ctx.measureText(line+ch).width > width-12) {lines.push(line);line = '';}
          line += ch;
        }
        lines.push(line);
      }
      if (lines.length*size*1.26 <= height-6 || size === 8) break;
    }
    lines.forEach((line,i) => ctx.fillText(line,6,4+i*size*1.26));
    const picture = await pdf.embedPng(page.toDataURL('image/png'));
    const appearance = pdf.context.formXObject([PDFLib.pushGraphicsState(),PDFLib.scale(width,height),
      PDFLib.drawObject('Remark'),PDFLib.popGraphicsState()],{
      BBox:[0,0,width,height],Resources:{XObject:{Remark:picture.ref}}
    });
    widget.setNormalAppearance(pdf.context.register(appearance));
  }
  el('save-pdf').onclick = async () => {
    const button = el('save-pdf');
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = 'Preparing PDF…';
    try {
      const source = book;
      const rows = answers.map(a => ({...a}));
      const resume = position;
      const pdf = await PDFLib.PDFDocument.load(source.bytes);
      const form = pdf.getForm();
      const font = await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
      for (const [i,answer] of rows.entries()) {
        const field = form.getTextField(name('remarks',i+1));
        if ((field.getText() || '') !== answer.note || /[^\x20-\x7e]/.test(answer.note)) {
          let standard = answer.note.split('\n').length <= 5;
          try {font.encodeText(answer.note.replace(/[\r\n]/g,''));}
          catch {standard = false;}
          field.setText(answer.note);
          if (standard) field.updateAppearances(font);
          else await unicodeAppearance(pdf,field,answer.note);
        }
        const radio = form.getRadioGroup(name('choice',i+1));
        if (radio.getSelected() !== answer.pick) radio.select(answer.pick);
      }
      pdf.catalog.set(key('MIPage'),PDFLib.PDFNumber.of(resume));
      const output = await pdf.save({updateFieldAppearances:false,useObjectStreams:false});
      download(output,'application/pdf','pdf');
    } catch {tell('Could not prepare this PDF. Download a JSON backup to keep all decisions.');}
    finally {button.disabled = false;button.textContent = 'Download filled PDF';}
  };
  el('forget').onclick = async () => {
    if (!await ask('Remove saved data?', 'Remove the saved PDF, all decisions and every remark for this review from this browser? Save a backup first. Files on disk will stay in place.', 'Remove')) return;
    let failed = false;
    try {if (!offline) await saveFile('delete');}
    catch {failed = true;}
    try {
      for (const row of book.rows) localStorage.removeItem(prefix+pageKey(row.n));
      localStorage.removeItem(prefix + book.id + '.page');
      if (failed) store('skip',true);
    } catch {tell('Could not remove all remarks. Clear this review in the browser storage settings.');return;}
    if (!failed) {location.reload();return;}
    releasePhotos();
    answers = [];
    book = null;
    el('storage').close();
    el('desk').hidden = true;
    el('welcome').hidden = false;
    el('opening').textContent = 'Cleared saved decisions. The browser could not confirm removal of the cached PDF.';
  };
  async function open(file) {
    if (!file || pending) return;
    if (file.size > 120 * 1024 * 1024) {tell('Choose a review PDF under 120 MB.');return;}
    try {
      if (el('storage').open) el('storage').close();
      await load(await file.arrayBuffer(),'open');
    } catch {tell('Could not read the selected file.');}
  }
  el('start').onclick = el('load-pdf').onclick = () => el('open-file').click();
  el('open-file').onchange = event => {
    const file = event.target.files[0];event.target.value = '';open(file);
  };
  const drop = el('drop');
  drop.ondragover = event => {event.preventDefault();drop.classList.add('over');};
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = event => {
    event.preventDefault();drop.classList.remove('over');
    open(event.dataTransfer.files[0]);
  };
  async function restore() {
    el('start').disabled = true;
    try {
      if (!window.PDFLib) {
        el('opening').textContent = 'The review reader could not load. Refresh this page or open the PDF directly.';
        return;
      }
      if (offline) {
        el('opening').textContent = 'Opening the included review…';
        const encoded = offline.textContent.trim();
        const parts = [];
        for (let offset=0;offset<encoded.length;offset+=131072) {
          const chunk = atob(encoded.slice(offset,offset+131072));
          const bytes = new Uint8Array(chunk.length);
          for (let i=0;i<bytes.length;i++) bytes[i]=chunk.charCodeAt(i);
          parts.push(bytes);
        }
        offline.textContent = '';
        offline.remove();
        await load(await new Blob(parts).arrayBuffer(),'included');
      } else {
        const saved = await saveFile('get');
        if (saved && !read('skip')) await load(saved,'resume');
      }
    } catch {
      el('opening').textContent = 'Choose the PDF here. Save a backup if local storage is unavailable.';
    } finally {el('start').disabled = false;}
  }
  restore();
})();
