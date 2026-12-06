(() => {
  'use strict';

  const key = 'market-intel.nvda-pricing.table-archive.v1';
  const clock = new Intl.DateTimeFormat('en-SG', {
    timeZone: 'Asia/Singapore', day: '2-digit', month: 'short', year: '2-digit',
    hour: 'numeric', minute: '2-digit', hour12: true
  });
  let root;
  let api;
  let snapshots = [];
  let draft = [];
  let checked = new Set();
  let expanded = new Set();
  let memoryOnly = false;

  const clean = (value, limit = 200) => typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, limit) : '';
  const number = value => Number.isFinite(value) ? value : null;
  const $ = selector => root.querySelector(selector);
  const price = n => n === null ? '—' : api.formatPrice?.(n) ?? ('$' + n.toFixed(2));
  const spotPrice = n => n === null ? '—' : api.formatStrike?.(n) ?? ('$' + Math.round(n));
  const pct = n => n === null ? '—' : api.formatPercent?.(n) ?? (n.toFixed(Math.abs(n) < 10 ? 1 : 0) + '%');
  const uuid = () => globalThis.crypto?.randomUUID?.() ?? (Date.now() + '-' + Math.random().toString(36).slice(2));
  const btn = (label, run) => node('button', label, { type: 'button' }, run);

  function node(tag, text, attrs = {}, run = null) {
    const result = document.createElement(tag);
    if (text !== undefined && text !== null) result.textContent = text;
    for (const [name, value] of Object.entries(attrs)) result.setAttribute(name, value);
    if (run) result.addEventListener('click', run);
    return result;
  }

  function stamp(value = new Date()) {
    const date = new Date(value);
    if (!Number.isFinite(date.valueOf())) return '';
    const part = Object.fromEntries(clock.formatToParts(date).map(item => [item.type, item.value]));
    return part.hour + '.' + part.minute + ' ' + part.dayPeriod.toLowerCase() + ' ' +
      part.day + '-' + part.month + '-' + part.year + ' SGT';
  }

  function normalizedPick(value) {
    if (!value || !['P','C'].includes(value.side) || !/^\d{4}-\d{2}-\d{2}$/.test(value.expiry || '')) return null;
    const strike = number(value.strike);
    const premium = number(value.price) ?? number(value.valueMode === 'quote' ? value.market : value.model) ??
      number(value.premium);
    if (!(strike > 0) || premium === null || premium < 0) return null;
    const roll = value.roll ?? value;
    const result = {
      uid: clean(value.uid || value.symbol), side: value.side, strike, expiry: value.expiry,
      price: premium, spot: number(value.spot), days: number(value.days), month: number(value.month),
      valueMode: value.valueMode === 'quote' ? 'quote' : 'model', effectiveIV: number(value.effectiveIV),
      iv: number(value.iv), takeProfitPercent: number(roll.takeProfitPercent), buybackTarget: number(roll.buybackTarget),
      feePerSide: number(roll.feePerSide), contracts: number(roll.contracts),
      parameterNote: clean(value.parameterNote || value.note, 400), quoteDate: clean(value.quoteDate, 20), view: clean(value.view, 100),
      basis: clean(value.basis, 160), remarks: clean(value.remarks, 300)
    };
    result.key = JSON.stringify([result.side, result.strike, result.expiry, result.price, result.spot,
      result.days, result.valueMode, result.effectiveIV, result.iv, result.quoteDate, result.takeProfitPercent, result.buybackTarget, result.feePerSide, result.contracts]);
    return result;
  }

  function normalizeTable(table) {
    if (!table || !Array.isArray(table.headers) || !Array.isArray(table.rows)) return null;
    const headers = table.headers.map(header => clean(typeof header === 'object' && header ? header.text ?? header.label : String(header ?? ''), 120));
    if (!headers.length) return null;
    const rows = table.rows.filter(Array.isArray).map(row => headers.map((_, index) => {
      const cell = row[index];
      return typeof cell === 'object' && cell
        ? { text: clean(String(cell.text ?? cell.label ?? ''), 180), selected: cell.selected === true }
        : { text: clean(String(cell ?? ''), 180), selected: false };
    }));
    const foundStrike = headers.findIndex(header => /strike/i.test(header));
    const strike = Number.isInteger(table.strikeColumn) && table.strikeColumn >= 0 && table.strikeColumn < headers.length
      ? table.strikeColumn : foundStrike;
    const groups = Array.isArray(table.groups) ? table.groups.flatMap(group => {
      if (!group || !Array.isArray(group.columns)) return [];
      const columns = [...new Set(group.columns)].filter(index => Number.isInteger(index) && index >= 0 && index < headers.length && index !== strike);
      return columns.length ? [{ label: clean(group.label || group.title, 100), columns }] : [];
    }) : [];
    return { title: clean(table.title, 100), headers, rows, strikeColumn: strike, groups };
  }

  function normalizeCapture(capture, selected) {
    if (!capture || !Array.isArray(capture.tables)) return null;
    const tables = capture.tables.map(normalizeTable).filter(Boolean);
    if (!tables.length || !tables.some(table => table.rows.length)) return null;
    const scenario = capture.scenario ?? {};
    const validSavedAt = typeof capture.savedAt === 'string' && Number.isFinite(new Date(capture.savedAt).valueOf());
    return {
      id: clean(capture.id, 100) || uuid(), title: clean(capture.title, 110) || clean(capture.view, 110) || 'Option pricing table',
      view: clean(capture.view, 110), savedAt: validSavedAt ? capture.savedAt : new Date().toISOString(),
      quoteDate: clean(capture.quoteDate || capture.reportDate, 30), referenceSpot: number(capture.referenceSpot),
      basis: clean(capture.basis, 180),
      scenario: { spot: number(scenario.spot), days: number(scenario.days), iv: number(scenario.iv), mode: clean(scenario.mode, 30),
        rate: number(scenario.rate), dividend: number(scenario.dividend ?? scenario.dividendYield) },
      remarks: clean(capture.remarks, 600), tables,
      picks: (Array.isArray(capture.picks) ? capture.picks : selected).map(normalizedPick).filter(Boolean)
    };
  }

  function read() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key) || 'null'); }
    catch { return null; }
    if (!saved || saved.version !== 1) return { snapshots: [], draft: [] };
    return {
      snapshots: Array.isArray(saved.snapshots) ? saved.snapshots.map(record => normalizeCapture(record, [])).filter(Boolean) : [],
      draft: Array.isArray(saved.draft) ? saved.draft.map(normalizedPick).filter(Boolean) : []
    };
  }

  function sync() {
    if (memoryOnly) return;
    const state = read();
    if (state) ({ snapshots, draft } = state);
  }

  function status(message) {
    if (root) $('#nvda-archive-status').textContent = message;
  }

  function write(message = '') {
    try {
      localStorage.setItem(key, JSON.stringify({ version: 1, snapshots, draft }));
      memoryOnly = false;
      status(message);
    } catch {
      memoryOnly = true;
      status(message + ' Browser space is unavailable. Download a PDF before closing this tab.');
    }
  }

  function picks() { return draft.map(pick => ({ ...pick })); }

  function isPicked(value) {
    const pick = normalizedPick(value);
    return Boolean(pick && draft.some(item => item.key === pick.key));
  }

  function togglePick(value) {
    const pick = normalizedPick(value);
    if (!pick) return false;
    sync();
    const old = draft.findIndex(item => item.key === pick.key);
    if (old === -1) draft.push(pick);
    else draft.splice(old, 1);
    write(old === -1 ? 'Added ' + pickTitle(pick) + '.' : 'Removed from the current selection.');
    renderDraft();
    api?.onPickChange?.(picks());
    return old === -1;
  }

  function save(capture) {
    if (!root) return null;
    sync();
    const snapshot = normalizeCapture({ ...capture, id: '', savedAt: '' }, draft);
    if (!snapshot) {
      status('Open a pricing table before saving.');
      return null;
    }
    const notesByKey = new Map(draft.map(pick => [pick.key, pick.remarks]));
    for (const pick of snapshot.picks) {
      if (notesByKey.has(pick.key)) pick.remarks = notesByKey.get(pick.key);
    }
    if (!snapshot.remarks) snapshot.remarks = clean($('#nvda-archive-table-remarks').value, 600);
    snapshots.unshift(snapshot);
    checked.add(snapshot.id);
    $('#nvda-archive-table-remarks').value = '';
    write('Saved ' + snapshot.title + '.');
    renderArchive();
    return snapshot;
  }

  function pickTitle(pick) {
    const symbol = pick.side === 'P' ? 'Put' : 'Call';
    return [symbol + ' ' + spotPrice(pick.strike), pick.expiry, pick.month === null ? '' : pick.month + 'M',
      price(pick.price), pick.valueMode === 'quote' ? 'Quote midpoint' : 'Model'].filter(Boolean).join(' · ');
  }

  function pickSpot(pick) {
    if (!(pick.spot > 0)) return '';
    return 'Spot ' + spotPrice(pick.spot) + ' · Strike ' + pct(pick.strike / pick.spot * 100) + ' of spot';
  }

  function pickParameters(pick) {
    const parts = [];
    if (pick.contracts > 0) parts.push(pick.contracts + (pick.contracts === 1 ? ' contract' : ' contracts'));
    if (pick.takeProfitPercent !== null) parts.push('Target ' + pct(pick.takeProfitPercent) + ' of premium');
    if (pick.buybackTarget !== null) parts.push('Buyback at ' + price(pick.buybackTarget));
    if (pick.feePerSide !== null) parts.push('$' + pick.feePerSide.toFixed(2) + ' fee per contract per side');
    if (pick.parameterNote) parts.push(pick.parameterNote);
    return parts.join(' · ');
  }

  function scenarioText(snapshot) {
    const scenario = snapshot.scenario;
    const terms = [];
    if (snapshot.referenceSpot !== null) terms.push('Reference ' + spotPrice(snapshot.referenceSpot));
    if (scenario.spot !== null) terms.push('Scenario spot ' + spotPrice(scenario.spot));
    if (scenario.days !== null) terms.push('Elapsed ' + scenario.days + 'd');
    if (scenario.iv !== null) {
      const iv = scenario.iv * 100;
      terms.push(scenario.mode === 'shift' ? 'IV shift ' + (iv > 0 ? '+' : '') + pct(iv).replace(/%$/, '') + ' pp' : 'IV ' + pct(iv));
    }
    if (scenario.rate !== null) terms.push('Rate ' + pct(scenario.rate * 100));
    if (scenario.dividend !== null) terms.push('Dividend yield ' + pct(scenario.dividend * 100));
    return terms.join(' · ');
  }

  function renderDraft() {
    if (!root) return;
    const list = $('#nvda-archive-draft');
    $('#nvda-archive-pick-count').textContent = draft.length + ' selected';
    list.replaceChildren();
    for (const pick of draft) {
      const item = node('li');
      const wrap = node('div');
      wrap.append(node('strong', pickTitle(pick)));
      if (pickSpot(pick)) wrap.append(node('small', pickSpot(pick)));
      if (pickParameters(pick)) wrap.append(node('small', pickParameters(pick)));
      const remarks = node('input', null, { type:'text', maxlength:300, value:pick.remarks,
        placeholder:'Contract remarks', 'aria-label':'Remarks for ' + pickTitle(pick) });
      remarks.addEventListener('change', () => {
        sync();
        const fresh = draft.find(item => item.key === pick.key);
        if (!fresh) { renderDraft(); return; }
        fresh.remarks = clean(remarks.value, 300);
        write('Contract remarks saved.');
      });
      item.append(wrap, remarks, btn('Remove', () => togglePick(pick)));
      list.append(item);
    }
    $('#nvda-archive-draft-empty').hidden = draft.length > 0;
  }

  function renderSavedPicks(snapshot, holder) {
    if (!snapshot.picks.length) return;
    holder.append(node('h4', 'Selected contracts'));
    const list = node('ul', null, { class:'nta-picks' });
    snapshot.picks.forEach(pick => {
      const item = node('li');
      const heading = node('div');
      heading.append(node('strong',pickTitle(pick)));
      if (pickSpot(pick)) heading.append(node('small',pickSpot(pick)));
      if (pickParameters(pick)) heading.append(node('small',pickParameters(pick)));
      const remarks = node('input', null, { type:'text', maxlength:300, value:pick.remarks,
        placeholder:'Contract remarks', 'aria-label':'Saved remarks for ' + pickTitle(pick) });
      remarks.addEventListener('change', () => {
        sync();
        const target = snapshots.find(record => record.id === snapshot.id)?.picks.find(item => item.key === pick.key);
        if (!target) { renderArchive(); return; }
        target.remarks = clean(remarks.value, 300);
        write('Contract remarks saved.');
      });
      item.append(heading, remarks);
      list.append(item);
    });
    holder.append(list);
  }

  function renderTables(record, target) {
    renderSavedPicks(record, target);
    const note = node('p', 'Selected cells are highlighted in purple.', { class:'nta-muted' });
    if (record.tables.some(table => table.rows.some(row => row.some(cell => cell.selected)))) target.append(note);
    for (const saved of record.tables) {
      target.append(node('h4',saved.title || record.title));
      const scroller = node('div', null, { class:'nta-table-wrap', tabindex:0, role:'region',
        'aria-label':'Saved ' + (saved.title || record.title) });
      const table = node('table');
      const head = node('thead');
      const headings = node('tr');
      for (const label of saved.headers) headings.append(node('th', label, { scope:'col' }));
      head.append(headings);
      const body = node('tbody');
      for (const cells of saved.rows) {
        const row = node('tr');
        cells.forEach((cell, index) => row.append(node(index === saved.strikeColumn ? 'th' : 'td', cell.text,
          { ...(index === saved.strikeColumn ? {scope:'row'} : {}), ...(cell.selected ? {class:'nta-picked'} : {}) })));
        body.append(row);
      }
      table.append(head, body);
      scroller.append(table);
      target.append(scroller);
    }
  }

  function renderArchive() {
    if (!root) return;
    const list = $('#nvda-archive-list');
    list.replaceChildren();
    checked = new Set(snapshots.filter(record => checked.has(record.id)).map(record => record.id));
    $('#nvda-archive-empty').hidden = snapshots.length > 0;
    $('#nvda-archive-all').disabled = !snapshots.length;
    $('#nvda-archive-count').textContent = snapshots.length + (snapshots.length === 1 ? ' saved table' : ' saved tables');
    for (const record of snapshots) {
      const card = node('article', null, { class:'nta-record' });
      const header = node('div', null, { class:'nta-row' });
      const label = node('label', null, { class:'nta-select' });
      const check = node('input', null, { type:'checkbox' });
      check.checked = checked.has(record.id);
      check.addEventListener('change', () => {
        if (check.checked) checked.add(record.id);
        else checked.delete(record.id);
        updateExport();
      });
      const title = node('span');
      title.append(node('strong',record.title), node('small',stamp(record.savedAt) + ' · ' +
        record.picks.length + ' selected option' + (record.picks.length === 1 ? '' : 's')));
      label.append(check,title);
      const remove = btn('Remove', () => {
        sync();
        snapshots = snapshots.filter(item => item.id !== record.id);
        checked.delete(record.id);
        expanded.delete(record.id);
        write('Removed saved table.');
        renderArchive();
      });
      remove.setAttribute('aria-label','Remove saved table ' + record.title);
      header.append(label,remove);
      card.append(header);
      const subtitle = [scenarioText(record), record.basis].filter(Boolean).join(' · ');
      if (subtitle) card.append(node('p',subtitle,{class:'nta-muted'}));
      const remarksLabel = node('label','Table remarks',{class:'nta-note-label'});
      const remarks = node('textarea',null,{maxlength:600,rows:2,placeholder:'Add your trade rationale or take-profit plan'});
      remarks.value = record.remarks;
      remarks.addEventListener('change', () => {
        sync();
        const saved = snapshots.find(item => item.id === record.id);
        if (!saved) { renderArchive(); return; }
        saved.remarks = clean(remarks.value,600);
        write('Table remarks saved.');
      });
      remarksLabel.append(remarks);
      card.append(remarksLabel);
      const details = node('details');
      const review = node('div');
      details.append(node('summary','Review saved prices and picks'),review);
      details.open = expanded.has(record.id);
      if (details.open) renderTables(record,review);
      details.addEventListener('toggle', () => {
        if (details.open) {
          expanded.add(record.id);
          if (!review.firstChild) renderTables(record,review);
        } else expanded.delete(record.id);
      });
      card.append(details);
      list.append(card);
    }
    updateExport();
  }

  function updateExport() {
    $('#nvda-archive-pdf').disabled = checked.size === 0;
    $('#nvda-archive-pdf').textContent = 'Download PDF' + (checked.size ? ' (' + checked.size + ')' : '');
    $('#nvda-archive-all').textContent = checked.size && checked.size === snapshots.length ? 'Clear report selection' : 'Select all tables';
  }

  const ink = '#211932';
  const muted = '#594e69';
  const faint = '#e6ddee';
  const accent = '#6433ac';
  const light = '#f1e6fb';
  const margin = 11;

  function pdfText(value) {
    return String(value ?? '').replace(/[−–—]/g, '-').replace(/[↓↑→]/g, ' / ')
      .replace(/Δ/g, 'Change').replace(/[₀-₉]/g, digit => String(digit.charCodeAt(0) - 8320))
      .replace(/[\u00a0\u2000-\u200b]/g, ' ');
  }

  function renderPdf(records, title, remarks) {
    const JsPDF = globalThis.jspdf?.jsPDF;
    if (!JsPDF) throw Error('The PDF engine is unavailable on this page.');
    const doc = new JsPDF({ orientation:'landscape', unit:'mm', format:'a4', compress:true, putOnlyUsedFonts:true });
    const width = doc.internal.pageSize.getWidth();
    const height = doc.internal.pageSize.getHeight();
    const full = width - margin * 2;
    const bottom = height - 16;
    const generated = stamp();
    let y = 0;

    function font(size, color = ink, style = 'normal') {
      doc.setFont('helvetica', style);
      doc.setFontSize(size);
      doc.setTextColor(color);
    }

    function lines(text, width, size = 9, style = 'normal') {
      font(size, ink, style);
      return doc.splitTextToSize(pdfText(text), width);
    }

    function page(kicker, heading, more) {
      if (y !== 0) doc.addPage();
      doc.setFillColor(accent);
      doc.rect(0, 0, width, 2, 'F');
      font(8,accent,'bold');
      doc.text(pdfText(kicker),margin,10);
      y = 19;
      for (const line of lines(heading,full,16,'bold')) {
        font(16,ink,'bold');
        doc.text(line,margin,y);
        y += 6;
      }
      if (more) {
        for (const line of lines(more,full,8)) {
          font(8,muted);
          doc.text(line,margin,y);
          y += 4;
        }
      }
      y += 3;
    }

    function paragraph(text, options = {}) {
      const size = options.size ?? 9;
      const step = options.step ?? 4.5;
      const color = options.color ?? ink;
      const style = options.bold ? 'bold' : 'normal';
      for (const line of lines(text,full,size,style)) {
        if (y + step > bottom) options.next();
        font(size,color,style);
        doc.text(line,margin,y);
        y += step;
      }
      y += 2;
    }

    const cover = () => page('NVDA  /  OPTION TABLES', title, 'Generated ' + generated);
    cover();
    if (remarks) paragraph(remarks,{next:cover});
    paragraph(records.length + (records.length === 1 ? ' saved view' : ' saved views') +
      '  /  Premiums in USD per share', {bold:true,next:cover});
    const toc = [];
    for (const [index, record] of records.entries()) {
      toc.push({page:doc.getNumberOfPages(),y});
      paragraph((index + 1) + '. ' + record.title + '  /  ' + stamp(record.savedAt) + '  /  ' +
        record.picks.length + ' selected', {next:cover});
    }

    function splitColumns(table) {
      const strike = table.strikeColumn;
      const all = table.headers.map((_, index) => index).filter(index => index !== strike);
      const sets = table.groups.length ? table.groups.slice() :
        strike > 0 && strike < table.headers.length - 1 && table.headers.length > 16
          ? [{label:'Left side',columns:all.filter(index => index < strike)},
            {label:'Right side',columns:all.filter(index => index > strike)}]
          : [{label:'',columns:all}];
      const covered = new Set(sets.flatMap(set => set.columns));
      const missing = all.filter(index => !covered.has(index));
      if (missing.length) sets.push({label:'Other columns',columns:missing});
      return sets.flatMap(set => {
        const chunks = [];
        for (let start = 0; start < set.columns.length || !chunks.length; start += 12) {
          const columns = set.columns.slice(start,start + 12);
          if (strike >= 0) columns.unshift(strike);
          const part = Math.ceil(set.columns.length / 12) > 1
            ? 'Columns ' + (start + 1) + '-' + Math.min(start + 12,set.columns.length) : '';
          chunks.push({ label:[set.label,part].filter(Boolean).join(' / '), columns });
        }
        return chunks;
      });
    }

    function grid(table, part, next) {
      const columns = part.columns;
      if (!columns.length) return;
      const strike = columns[0] === table.strikeColumn && columns.length > 1;
      const widths = columns.map((_, index) => strike
        ? (index === 0 ? 31 : (full - 31) / (columns.length - 1)) : full / columns.length);
      const pad = 2;
      const step = 3.25;
      const layout = (values, bold = false) => values.map((value, index) => lines(value, widths[index] - 2 * pad, 8, bold ? 'bold' : 'normal'));
      const rowHeight = values => Math.max(7, Math.max(...values.map(value => value.length)) * step + 3);
      function draw(values, groups, header, rowIndex = 0) {
        const h = rowHeight(values);
        let x = margin;
        for (const [j, value] of values.entries()) {
          const active = groups[j]?.selected;
          const emphasized = header || active || (strike && j === 0);
          doc.setFillColor(header ? '#e8d9f7' : active ? '#e5d1fa' : rowIndex % 2 ? '#faf7fc' : '#ffffff');
          doc.setDrawColor(faint);
          doc.rect(x,y,widths[j],h,'FD');
          font(8, active ? accent : ink, emphasized ? 'bold' : 'normal');
          value.forEach((line,i) => doc.text(line, x+pad, y+4+i*step));
          x += widths[j];
        }
        y += h;
      }
      const heading = layout(columns.map(index => table.headers[index]), true);
      const tableHeader = () => draw(heading, [], true);
      if (y + rowHeight(heading) + 7 > bottom) next();
      tableHeader();
      for (const [ri, row] of table.rows.entries()) {
        const cells = columns.map(index => row[index]);
        const text = layout(cells.map(cell => cell.text));
        if (y + rowHeight(text) > bottom) {
          next();
          tableHeader();
        }
        draw(text,cells,false,ri);
      }
      y += 5;
    }

    for (const [index, record] of records.entries()) {
      toc[index].first = doc.getNumberOfPages() + 1;
      const section = index + 1 + ' / ' + records.length + '  |  SAVED OPTION TABLE';
      const meta = [stamp(record.savedAt),record.quoteDate && 'Quote date ' + record.quoteDate,scenarioText(record),record.basis]
        .filter(Boolean).join('  /  ');
      const contextPage = () => page(section,record.title,meta);
      contextPage();
      const body = { next:contextPage };
      if (record.remarks) {
        paragraph('Table remarks',{...body,bold:true});
        paragraph(record.remarks,body);
      }
      if (record.picks.length) {
        paragraph('Selected contracts',{...body,bold:true});
        for (const pick of record.picks) {
          paragraph([pickTitle(pick),pickSpot(pick),pick.effectiveIV === null ? '' : 'IV ' + pct(pick.effectiveIV * 100),
            pick.basis,pickParameters(pick),pick.remarks].filter(Boolean).join('  /  '),body);
        }
      } else {
        paragraph('No contracts were selected for this snapshot.',{...body,color:muted});
      }
      for (const table of record.tables) {
        const parts = splitColumns(table);
        const sectionTitle = table.title || 'Premiums by strike and expiry';
        for (const [partIndex, part] of parts.entries()) {
          const title = [sectionTitle,part.label].filter(Boolean).join('  /  ');
          const tablePage = () => {
            page(section,record.title,meta);
            paragraph(title,{bold:true,next:contextPage});
          };
          if (partIndex || y + 26 >= bottom) tablePage();
          else paragraph(title,{bold:true,next:contextPage});
          grid(table,part,tablePage);
        }
      }
    }

    const pages = doc.getNumberOfPages();
    for (const entry of toc) {
      if (entry.y + 5 >= bottom) continue;
      doc.setPage(entry.page);
      font(8,accent,'bold');
      doc.text(String(entry.first),width-margin,entry.y,{align:'right'});
    }
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setDrawColor(faint);
      doc.line(margin,height - 11,width-margin,height - 11);
      font(8,muted);
      doc.text('Market Intel  /  ' + generated,margin,height - 6);
      doc.text(i + ' / ' + pages,width-margin,height - 6,{align:'right'});
    }
    doc.setProperties({title:pdfText(title),subject:'Saved NVDA option pricing tables and selected contracts'});
    return doc;
  }

  function download() {
    sync();
    const chosen = snapshots.filter(item => checked.has(item.id)).reverse();
    if (!chosen.length) { status('Select saved tables to include in the PDF.'); return; }
    const title = clean($('#nvda-archive-report-title').value,100) || 'NVDA Saved Option Tables';
    const remarks = clean($('#nvda-archive-report-remarks').value,800);
    try {
      const doc = renderPdf(chosen, title, remarks);
      const date = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      doc.save('NVDA-Saved-Option-Tables-' + date.replace(/[^0-9-]/g,'-') + '.pdf');
      status('Downloaded ' + chosen.length + (chosen.length === 1 ? ' saved table.' : ' saved tables.'));
    } catch (error) {
      status(error?.message || 'The PDF could not be generated.');
    }
  }

  function mount(container, adapter = {}) {
    root = container;
    api = adapter;
    sync();
    checked = new Set(snapshots.map(record => record.id));
    root.innerHTML = `
      <style>
        #nvda-table-archive [hidden]{display:none!important}
        #nvda-table-archive h3{font-size:1.05rem;margin:12px 0 8px}
        #nvda-table-archive h4{font-size:.9rem;margin:10px 0 5px}
        .nta-muted,.nta-record small,.nta-picks small{font-size:.8rem;color:var(--muted,#594e69)}
        .nta-row{display:flex;align-items:center;gap:8px;justify-content:space-between;flex-wrap:wrap}
        .nta-row button,.nta-picks button{font-size:.82rem}
        .nta-controls{display:flex;gap:8px;flex-wrap:wrap}
        .nta-action{background:#6433ac;color:white;border-color:#6433ac}
        .nta-action:hover:not(:disabled){background:#4c198a;color:white}
        .nta-muted{margin:5px 0}
        .nta-picks{list-style:none;padding:0;margin:7px 0}
        .nta-picks li{display:flex;justify-content:space-between;align-items:center;gap:7px;flex-wrap:wrap;margin:5px 0;padding:7px 8px;background:#f8f2fd;border:1px solid #ebdef6;border-radius:7px;font-size:.83rem}
        .nta-picks strong,.nta-picks small,.nta-record small{display:block}
        .nta-picks input{flex:1 1 10rem;width:100%;max-width:20rem}
        .nta-note-label{display:grid;gap:4px;font-size:.83rem;font-weight:650;margin:8px 0}
        .nta-note-label :is(input,textarea), .nta-picks input{width:100%;min-width:0;color:var(--ink,#211932);border:1px solid #dbcee7;border-radius:6px;background:white;padding:.45rem .55rem;font:inherit;font-weight:400}
        .nta-note-label textarea{resize:vertical}
        .nta-note-label #nvda-archive-report-title{max-width:25rem}
        .nta-record{min-width:0;margin:9px 0;padding:10px 11px;border:1px solid #e7d9ed;background:#fdfaff;border-radius:9px}
        .nta-select{display:flex;align-items:center;gap:7px;cursor:pointer}
        .nta-select input{width:17px;height:17px;accent-color:#6433ac}
        .nta-record details summary{cursor:pointer;font-size:.84rem}
        .nta-table-wrap{overflow:auto;max-height:24rem;border:1px solid #e6ddee;border-radius:8px}
        .nta-table-wrap table{border-collapse:collapse;min-width:100%;font-size:.75rem;line-height:1.35}
        .nta-table-wrap :is(th,td){padding:5px 7px;text-align:right;white-space:pre;border-bottom:1px solid #e6ddee}
        .nta-table-wrap thead th{position:sticky;top:0;background:#f1e6fb;z-index:1}
        .nta-table-wrap .nta-picked{font-weight:750;color:#4c198a;background:#ebd9fb}
        .nta-feedback{min-height:1.2em;font-size:.85rem;font-weight:650;color:#4c198a}
        @media(max-width:520px){.nta-picks input{max-width:none}.nta-controls button{min-height:40px}}
      </style>
      <section class="panel" id="nvda-table-archive" aria-labelledby="nvda-archive-title">
        <div class="nta-row"><h2 id="nvda-archive-title">Saved option tables</h2><strong id="nvda-archive-count"></strong></div>
        <p class="nta-muted">Save the whole pricing grid with your selected contracts and notes. Choose saved views to collate them into one PDF.</p>
        <div class="nta-row"><h3>Current selection</h3><strong id="nvda-archive-pick-count"></strong></div>
        <p id="nvda-archive-draft-empty" class="nta-muted">Use Mark contracts in a pricing table or Pick in the rollover comparison.</p>
        <ul id="nvda-archive-draft" class="nta-picks"></ul>
        <label class="nta-note-label">Remarks for the next table save<textarea id="nvda-archive-table-remarks" rows="2" maxlength="600" placeholder="Take-profit target, strike or expiry preference"></textarea></label>
        <div class="nta-controls"><button type="button" id="nvda-archive-save">Save current table</button></div>
        <h3>Collate a PDF</h3>
        <label class="nta-note-label">PDF title<input id="nvda-archive-report-title" type="text" maxlength="100" placeholder="NVDA Saved Option Tables"></label>
        <label class="nta-note-label">PDF remarks<textarea id="nvda-archive-report-remarks" rows="2" maxlength="800"></textarea></label>
        <div class="nta-controls">
          <button type="button" id="nvda-archive-all">Select all tables</button>
          <button type="button" class="nta-action" id="nvda-archive-pdf" disabled>Download PDF</button>
        </div>
        <p class="nta-feedback" id="nvda-archive-status" role="status"></p>
        <p class="nta-muted" id="nvda-archive-empty">Saved tables appear here. These views stay in this browser.</p>
        <div id="nvda-archive-list"></div>
      </section>`;
    $('#nvda-archive-save').hidden = typeof api.capture !== 'function';
    $('#nvda-archive-save').addEventListener('click', () => save(api.capture?.()));
    $('#nvda-archive-all').addEventListener('click', () => {
      checked = checked.size === snapshots.length ? new Set() : new Set(snapshots.map(item => item.id));
      renderArchive();
    });
    $('#nvda-archive-pdf').addEventListener('click',download);
    window.addEventListener('storage',event => {
      if (event.key !== key || memoryOnly) return;
      sync();
      renderDraft();
      renderArchive();
      api?.onPickChange?.(picks());
    });
    renderDraft();
    renderArchive();
  }

  window.NvdaTableArchive = { mount, save, togglePick, isPicked, picks };
})();
