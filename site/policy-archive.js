/* Calendar and full-document viewer for the independent daily research feed. */
(function (root) {
  'use strict';
  const idsByLane = {
    economy: /^central-banks-policy-full-(\d{4}-\d{2}-\d{2})(?:-r([1-9][0-9]*))?$/,
    bonds: /^bond-credit-full-(\d{4}-\d{2}-\d{2})(?:-r([1-9][0-9]*))?$/,
    earnings: /^us-earnings-full-(?:weekly-)?(\d{4}-\d{2}-\d{2})(?:-r([1-9][0-9]*))?$/
  };
  const cutoffPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?\+08:00$/;
  const hashPattern = /^[a-f0-9]{64}$/;
  const originalId = /^original-us-earnings-(daily|weekly|compilation)-(\d{4}-\d{2}-\d{2})(?:-r([1-9][0-9]*))?$/;
  const typeLabels = {daily: 'Daily', weekly: 'Weekly', compilation: 'Compilation'};
  const typeOrder = {daily: 0, weekly: 1, compilation: 2};
  const validDay = day => /^\d{4}-\d{2}-\d{2}$/.test(day)
    && Number.isFinite(Date.parse(day + 'T12:00:00+08:00'))
    && new Date(day + 'T12:00:00+08:00').toISOString().slice(0,10) === day;
  const editionSort = (a, b) => b.day.localeCompare(a.day)
    || typeOrder[a.edition_type] - typeOrder[b.edition_type] || b.revision - a.revision;
  // A report asset base resolves bare fragments to the standalone URL. Keep
  // ordinary in-document jumps inside the sandbox without changing report links.
  function scrollToSection(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href^="#"]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    let id;
    try { id = decodeURIComponent(link.getAttribute('href').slice(1)); } catch { return; }
    const section = id ? document.getElementById(id) : document.documentElement;
    if (!section) return;
    event.preventDefault();
    section.scrollIntoView();
    if (section.tabIndex < 0 && !section.hasAttribute('tabindex')) section.tabIndex = -1;
    section.focus({preventScroll: true});
  }

  function researchEditions(feed, lane) {
    if (!Object.hasOwn(idsByLane, lane)) return [];
    const editions = [];
    for (const report of feed?.records || []) {
      const match = idsByLane[lane].exec(report.id);
      const day = typeof report.cutoff_sgt === 'string' && report.cutoff_sgt.slice(0, 10);
      if (report.kind !== 'complete-report' || !match || match[1] !== day
        || !cutoffPattern.test(report.cutoff_sgt) || !Number.isFinite(Date.parse(report.cutoff_sgt))
        || new Date(day + 'T12:00:00+08:00').toISOString().slice(0,10) !== day
        || report.full_report_url !== `research/${report.id}/index.html`
        || !hashPattern.test(report.full_report_sha256)
        || report.assets?.['index.html'] !== report.full_report_sha256) continue;
      const revision = Number(match[2] || 1);
      const edition_type = report.id.startsWith('us-earnings-full-weekly-') ? 'weekly' : 'daily';
      if (Number.isSafeInteger(revision)) editions.push({day, report, revision, edition_type});
    }
    return editions.sort(editionSort);
  }

  function originalEditions(manifest, lane) {
    if (!manifest) return [];
    if (manifest.schema !== 1 || manifest.timezone !== 'Asia/Singapore' || !Array.isArray(manifest.records)) {
      throw Error('Original report index is invalid');
    }
    const ids = new Set(), editions = [];
    for (const entry of manifest.records) {
      const match = originalId.exec(entry.id);
      if (!match || ids.has(entry.id) || entry.channel !== 'earnings'
        || !Number.isSafeInteger(Number(match[3] || 1))
        || entry.edition_type !== match[1] || entry.date !== match[2] || !validDay(entry.date)
        || typeof entry.title !== 'string' || !entry.title.trim() || entry.title.length > 500
        || entry.full_report_url !== `original-reports/${entry.id}/index.html`
        || !hashPattern.test(entry.full_report_sha256)
        || !Number.isSafeInteger(entry.bytes) || entry.bytes < 1 || entry.bytes > 50000000
        || !(entry.cutoff_sgt === null || (cutoffPattern.test(entry.cutoff_sgt)
          && entry.cutoff_sgt.slice(0,10) === entry.date && Number.isFinite(Date.parse(entry.cutoff_sgt))))) {
        throw Error('Original report entry is invalid');
      }
      ids.add(entry.id);
      if (entry.channel !== lane) continue;
      const report = {...entry, kind: 'complete-report', original: true};
      editions.push({day: entry.date, report, revision: Number(match[3] || 1), edition_type: entry.edition_type});
    }
    return editions.sort(editionSort);
  }

  function mergedEditions(feed, originals, lane) {
    const preferred = originalEditions(originals, lane);
    const replaced = new Set(preferred.map(entry => entry.day + ':' + entry.edition_type));
    return [...preferred, ...researchEditions(feed, lane).filter(entry => !replaced.has(entry.day + ':' + entry.edition_type))]
      .sort(editionSort);
  }

  function monthOffset(month, offset) {
    const date = new Date(month + '-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth() + offset);
    return date.toISOString().slice(0, 7);
  }

  function calendarDays(month) {
    const first = new Date(month + '-01T00:00:00Z');
    const count = Math.round((new Date(monthOffset(month, 1) + '-01T00:00:00Z') - first) / 86400000);
    const days = Array((first.getUTCDay() + 6) % 7).fill('');
    for (let day = 1; day <= count; day++) days.push(month + '-' + String(day).padStart(2, '0'));
    while (days.length % 7) days.push('');
    return days;
  }

  async function verifiedDocument(report, url, normalise, fetcher, subtle) {
    const response = await fetcher(url, {cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000)});
    if (!response.ok) throw Error('Published dashboard unavailable');
    const received = await response.arrayBuffer();
    const bytes = report.original ? new Uint8Array(received) : normalise(received);
    if (report.original && bytes.byteLength !== report.bytes) throw Error('Original report size did not match');
    const digest = await subtle.digest('SHA-256', bytes);
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (hash !== report.full_report_sha256) throw Error('Published dashboard hash did not match');
    const html = new TextDecoder().decode(bytes);
    // Use the vetted public document as the asset base without changing its report markup.
    const frameNavigation = '<script>document.addEventListener("click",' + scrollToSection.toString() + ')</script>';
    const readerSetup = '<base href="' + url + '" target="_blank">' + frameNavigation;
    if (/<head(?:\s[^>]*)?>/i.test(html)) return html.replace(/<head(?:\s[^>]*)?>/i, head => head + readerSetup);
    // HTML permits an omitted head. The browser creates it when it encounters
    // the base element, keeping compact prepared originals usable unchanged.
    if (report.original && /<html(?:\s[^>]*)?>/i.test(html)) return html.replace(/<html(?:\s[^>]*)?>/i, tag => tag + readerSetup);
    throw Error('Published dashboard has no document head');
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {researchEditions, originalEditions, mergedEditions, monthOffset, calendarDays, verifiedDocument};
    return;
  }

  let archive = document.getElementById('central-banks-archive');
  let dialog = document.getElementById('policy-full-dialog');
  const v4View = !archive && document.getElementById('view');
  if (v4View) {
    // Keep one archive instance across V4 route refreshes; report HTML stays in
    // its isolated reader and is never inserted into the parent page.
    const template = document.createElement('template');
    template.innerHTML = `<section class="card section policy-archive" id="earnings-original-archive" aria-labelledby="policy-archive-title" tabindex="-1">
      <div class="briefing-heading"><h2 id="policy-archive-title">Past earnings reports</h2><button type="button" data-policy-latest hidden>Open latest dashboard</button></div>
      <div class="research-archive-filters"><label hidden>Report <select data-research-lane><option value="earnings">US Earnings</option></select></label>
      <label>View <select data-research-list-toggle><option value="calendar">Calendar</option><option value="list">List</option></select></label></div>
      <p class="briefing-status" data-policy-status role="status">Checking published research dashboards…</p>
      <div class="policy-archive-browser" data-policy-browser hidden><div class="policy-calendar-controls">
        <button type="button" class="outline" data-policy-prev aria-label="Previous month">‹</button><h3 id="policy-calendar-title" data-policy-month aria-live="polite"></h3><button type="button" class="outline" data-policy-next aria-label="Next month">›</button></div>
        <section class="briefing-panel" aria-labelledby="policy-calendar-title" data-research-calendar-panel><table class="policy-calendar" aria-labelledby="policy-calendar-title"><thead><tr><th scope="col">Mon</th><th scope="col">Tue</th><th scope="col">Wed</th><th scope="col">Thu</th><th scope="col">Fri</th><th scope="col">Sat</th><th scope="col">Sun</th></tr></thead><tbody data-policy-calendar></tbody></table><p class="fine">Choose a date to open the original full HTML. Dates are Singapore time.</p></section>
        <section class="briefing-panel" aria-labelledby="policy-editions-title" data-research-list-panel hidden><h3 id="policy-editions-title">Published editions</h3><ul class="policy-edition-list" data-policy-list></ul></section>
      </div></section>
      <dialog id="policy-full-dialog" aria-labelledby="policy-full-title"><header class="policy-full-head"><div><h2 id="policy-full-title"></h2><time data-policy-cutoff></time></div><div class="policy-full-actions"><a class="briefing-full-link" data-policy-direct target="_blank" rel="noopener noreferrer">Go to report</a><button type="button" class="outline" data-policy-close autofocus>Close</button></div></header><p class="policy-full-message" data-policy-message role="status" hidden></p><iframe class="policy-full-frame" title="Full research dashboard" sandbox="allow-scripts allow-popups allow-downloads" hidden></iframe></dialog>`;
    archive = template.content.querySelector('section');
    dialog = template.content.querySelector('dialog');
    document.body.append(dialog);
    const placeArchive = () => {
      const anchor = v4View.querySelector('#earnings-edition');
      if (anchor && !v4View.contains(archive)) anchor.before(archive);
      if (!anchor) { archive.remove(); if (dialog.open) dialog.close(); }
    };
    placeArchive();
    new MutationObserver(placeArchive).observe(v4View, {childList: true});
    root.addEventListener('hub-v4-route', placeArchive);
  }
  if (!archive || !dialog) return;
  const lanePicker = archive.querySelector('[data-research-lane]');
  const calendarPanel = archive.querySelector('[data-research-calendar-panel]');
  const listPanel = archive.querySelector('[data-research-list-panel]');
  const listToggle = archive.querySelector('[data-research-list-toggle]');
  const calendar = archive.querySelector('[data-policy-calendar]');
  const back = archive.querySelector('[data-policy-prev]');
  const next = archive.querySelector('[data-policy-next]');
  const list = archive.querySelector('[data-policy-list]');
  const label = archive.querySelector('[data-policy-month]');
  const status = archive.querySelector('[data-policy-status]');
  const latest = archive.querySelector('[data-policy-latest]');
  const message = dialog.querySelector('[data-policy-message]');
  const direct = dialog.querySelector('[data-policy-direct]');
  const title = dialog.querySelector('#policy-full-title');
  const cutoff = dialog.querySelector('[data-policy-cutoff]');
  const frame = dialog.querySelector('iframe');
  const dayFormat = new Intl.DateTimeFormat('en-SG', {dateStyle: 'long', timeZone: 'Asia/Singapore'});
  const monthFormat = new Intl.DateTimeFormat('en-SG', {month: 'long', year: 'numeric', timeZone: 'Asia/Singapore'});
  const dateText = day => dayFormat.format(new Date(day + 'T12:00:00+08:00'));
  const cutoffText = (report, day) => dateText(day) + (report.cutoff_sgt ? ' · ' + report.cutoff_sgt.slice(11,-6) + ' SGT' : ' · Original report date');
  let feedsByLane = new Map(), unavailable;
  let baseFeed = null, originals = null, originalRequest = false, originalAttempt = 0;
  let month, selectedDay, opener, request = 0;
  const typeLabel = make('label', 'Edition ');
  const typePicker = make('select');
  typePicker.setAttribute('aria-label', 'Edition type');
  for (const [value, name] of Object.entries({all: 'All editions', ...typeLabels})) {
    const option = make('option', name); option.value = value; typePicker.append(option);
  }
  typeLabel.append(typePicker);
  archive.querySelector('.research-archive-filters').append(typeLabel);
  const showMonth = make('button', 'Show all dates in this month', 'outline');
  showMonth.type = 'button'; showMonth.hidden = true;
  list.before(showMonth);
  const currentEditions = () => (feedsByLane.get(lanePicker.value) || [])
    .filter(edition => typePicker.value === 'all' || edition.edition_type === typePicker.value);

  function make(tag, content, className) {
    const el = document.createElement(tag);
    if (content) el.textContent = content;
    if (className) el.className = className;
    return el;
  }

  function openEdition(edition, trigger) {
    if (!edition || dialog.open) return false;
    const {day, report} = edition;
    const base = report.original ? root.ContentDelivery.CONTENT : (report.delivery_base || root.ContentDelivery.HUB);
    if (![root.ContentDelivery.CONTENT, root.ContentDelivery.HUB].includes(base)) return false;
    const url = new URL(report.full_report_url, base).href;
    const ticket = ++request;
    opener = trigger;
    title.textContent = report.title;
    cutoff.dateTime = report.cutoff_sgt || day;
    cutoff.textContent = (report.cutoff_sgt ? 'Cutoff ' : '') + cutoffText(report, day);
    direct.href = url;
    frame.title = report.title;
    frame.hidden = true;
    message.textContent = 'Loading the published HTML dashboard…';
    message.hidden = false;
    dialog.showModal();
    verifiedDocument(report, url, root.ResearchFeed.originalReportBytes, root.fetch.bind(root), root.crypto?.subtle)
      .then(html => {
        if (!dialog.open || ticket !== request) return;
        frame.srcdoc = html;
        frame.hidden = false;
        message.hidden = true;
      })
      .catch(() => {
        if (!dialog.open || ticket !== request) return;
        message.textContent = 'This edition could not load in the popup. Open the published HTML to continue.';
      });
    return true;
  }

  function draw() {
    const editions = currentEditions();
    if (!editions.length) return;
    const monthLabel = monthFormat.format(new Date(month + '-01T12:00:00+08:00'));
    label.textContent = monthLabel;
    back.disabled = month <= editions.at(-1).day.slice(0, 7);
    next.disabled = month >= editions[0].day.slice(0, 7);
    const latestByDay = new Map(), countsByDay = new Map();
    for (const edition of editions) {
      if (!latestByDay.has(edition.day)) latestByDay.set(edition.day, edition);
      countsByDay.set(edition.day, (countsByDay.get(edition.day) || 0) + 1);
    }
    const rows = [], days = calendarDays(month);
    for (let week = 0; week < days.length; week += 7) {
      const row = make('tr');
      for (const day of days.slice(week, week + 7)) {
        const cell = make('td');
        const edition = latestByDay.get(day);
        if (edition) {
          const button = make('button', String(Number(day.slice(-2))), 'outline');
          button.type = 'button';
          button.dataset.researchDay = day;
          const count = countsByDay.get(day);
          button.setAttribute('aria-label', (count > 1 ? 'Choose from ' + count + ' reports for ' : 'Open dashboard for ') + dateText(day));
          if (count > 1) button.append(make('small', String(count), 'research-date-count'));
          cell.append(button);
        } else if (day) {
          cell.textContent = String(Number(day.slice(-2)));
        }
        row.append(cell);
      }
      rows.push(row);
    }
    calendar.replaceChildren(...rows);
    const entries = editions.filter(edition => selectedDay ? edition.day === selectedDay : edition.day.startsWith(month + '-'));
    showMonth.hidden = !selectedDay;
    list.replaceChildren(...entries.map(({day, report, revision, edition_type}) => {
      const row = make('li');
      const editionName = dateText(day) + ' · ' + typeLabels[edition_type] + (revision > 1 ? ' · r' + revision : '');
      const button = make('button', editionName, 'outline');
      button.type = 'button';
      button.dataset.researchEdition = report.id;
      const detail = make('div', undefined, 'research-edition-detail');
      detail.append(make('strong', report.title), make('small', cutoffText(report, day)));
      row.append(button, detail);
      return row;
    }));
    if (!entries.length) list.append(make('li', 'No published editions for ' + monthLabel + '.'));
  }

  function renderArchive() {
    const editions = currentEditions();
    const current = editions[0];
    const browser = archive.querySelector('[data-policy-browser]');
    typeLabel.hidden = lanePicker.value !== 'earnings';
    latest.hidden = !current;
    browser.hidden = !current;
    if (!current) {
      status.textContent = unavailable ? 'The published research archive is temporarily unavailable.'
        : 'No published full editions are listed for this report.';
      return;
    }
    month ||= current.day.slice(0, 7);
    status.textContent = unavailable ? 'Archive refresh unavailable. Showing previously verified editions.' : '';
    latest.dataset.researchEdition = current.report.id;
    latest.textContent = 'Open latest dashboard · ' + dateText(current.day);
    draw();
  }

  function rebuild() {
    const prior = currentEditions();
    const priorLatestMonth = prior[0]?.day.slice(0, 7);
    feedsByLane = new Map(Object.keys(idsByLane).map(lane => [lane, mergedEditions(baseFeed, originals, lane)]));
    const incoming = currentEditions();
    if (month === priorLatestMonth) month = undefined;
    if (selectedDay && !incoming.some(edition => edition.day === selectedDay)) selectedDay = undefined;
    renderArchive();
    root.dispatchEvent(new Event('daily-research-archive-updated'));
  }

  async function refreshOriginalReports() {
    if (originalRequest || Date.now() - originalAttempt < 30000) return;
    originalRequest = true; originalAttempt = Date.now();
    try {
      const response = await root.fetch(new URL('data/original-reports.json', root.ContentDelivery.CONTENT), {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw Error('Original report index unavailable');
      const incoming = await response.json();
      originalEditions(incoming, 'earnings');
      if (originals?.records.some(old => !incoming.records.some(record => record.id === old.id))) {
        throw Error('Original report index lost a published edition');
      }
      originals = incoming;
      rebuild();
    } catch {
      // Existing verified original editions and the regular feed remain usable.
    } finally { originalRequest = false; }
  }

  function refresh(feed, failed) {
    baseFeed = feed; unavailable = failed;
    rebuild();
    void refreshOriginalReports();
  }

  function selectLane(lane) {
    if (!Object.hasOwn(idsByLane, lane) || lane === lanePicker.value) return;
    lanePicker.value = lane;
    month = selectedDay = undefined; typePicker.value = 'all';
    renderArchive();
  }

  archive.addEventListener('click', event => {
    const dateTrigger = event.target.closest('[data-research-day]');
    if (dateTrigger) {
      const matches = currentEditions().filter(edition => edition.day === dateTrigger.dataset.researchDay);
      if (matches.length === 1) openEdition(matches[0], dateTrigger);
      if (matches.length > 1) {
        selectedDay = dateTrigger.dataset.researchDay;
        listToggle.value = 'list'; syncView(); draw();
        list.querySelector('button')?.focus();
      }
      return;
    }
    const trigger = event.target.closest('[data-research-edition]');
    if (trigger) openEdition(currentEditions().find(({report}) => report.id === trigger.dataset.researchEdition), trigger);
  });
  lanePicker.addEventListener('change', () => {
    month = selectedDay = undefined; typePicker.value = 'all';
    renderArchive();
  });
  function syncView() {
    const showList = listToggle.value === 'list';
    calendarPanel.hidden = showList;
    listPanel.hidden = !showList;
  }
  listToggle.addEventListener('change', () => { selectedDay = undefined; syncView(); draw(); });
  typePicker.addEventListener('change', () => { month = selectedDay = undefined; renderArchive(); });
  showMonth.addEventListener('click', () => { selectedDay = undefined; draw(); });
  syncView();
  for (const [control, step] of [[back, -1], [next, 1]]) {
    control.addEventListener('click', () => {
      month = monthOffset(month, step);
      selectedDay = undefined;
      draw();
      if (control.disabled) (step < 0 ? next : back).focus();
    });
  }
  dialog.querySelector('[data-policy-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    request++;
    frame.removeAttribute('srcdoc');
    frame.hidden = true;
    if (opener?.isConnected) opener.focus();
  });

  root.DailyResearchArchive = {
    refresh,
    selectLane,
    locate(lane, day, editionType = 'daily') {
      return (feedsByLane.get(lane) || []).find(edition => (!day || edition.day === day) && edition.edition_type === editionType);
    },
    openEdition
  };
  void refreshOriginalReports();
  if (v4View) {
    let loading = false;
    const loadV4Feed = async () => {
      if (loading) return;
      loading = true;
      try {
        const response = await root.fetch(new URL('data/research-feed.json', root.ContentDelivery.HUB), {
          cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) throw Error('Research index unavailable');
        const local = root.ResearchFeed.validate(await response.json());
        try { refresh(await root.ContentDelivery.research(local), false); }
        catch { refresh(baseFeed || local, true); }
      } catch { refresh(baseFeed, true); } finally { loading = false; }
    };
    void loadV4Feed();
    root.addEventListener('focus', loadV4Feed);
  }
})(typeof window === 'undefined' ? globalThis : window);
