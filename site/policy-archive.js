/* Calendar and full-document viewer for the independent daily research feed. */
(function (root) {
  'use strict';
  const idsByLane = {
    economy: /^central-banks-policy-full-(\d{4}-\d{2}-\d{2})(?:-r([1-9][0-9]*))?$/,
    bonds: /^bond-credit-full-(\d{4}-\d{2}-\d{2})(?:-r([1-9][0-9]*))?$/,
    earnings: /^us-earnings-full-(\d{4}-\d{2}-\d{2})(?:-r([1-9][0-9]*))?$/
  };
  const cutoffPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/;
  const hashPattern = /^[a-f0-9]{64}$/;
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
      if (Number.isSafeInteger(revision)) editions.push({day, report, revision});
    }
    return editions.sort((a, b) => b.day.localeCompare(a.day) || b.revision - a.revision);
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
    const bytes = normalise(await response.arrayBuffer());
    const digest = await subtle.digest('SHA-256', bytes);
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (hash !== report.full_report_sha256) throw Error('Published dashboard hash did not match');
    const html = new TextDecoder().decode(bytes);
    if (!/<head(?:\s[^>]*)?>/i.test(html)) throw Error('Published dashboard has no document head');
    // Use the vetted public document as the asset base without changing its report markup.
    const frameNavigation = '<script>document.addEventListener("click",' + scrollToSection.toString() + ')</script>';
    return html.replace(/<head(?:\s[^>]*)?>/i, head => head + '<base href="' + url + '" target="_blank">' + frameNavigation);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {researchEditions, monthOffset, calendarDays, verifiedDocument};
    return;
  }

  const archive = document.getElementById('central-banks-archive');
  const dialog = document.getElementById('policy-full-dialog');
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
  const timeFormat = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Singapore'
  });
  const dateText = day => dayFormat.format(new Date(day + 'T12:00:00+08:00'));
  const cutoffText = (report, day) => dateText(day) + ' · ' + timeFormat.format(new Date(report.cutoff_sgt)) + ' SGT';
  let feedsByLane = new Map(), unavailable;
  let month, opener, request = 0;
  const currentEditions = () => feedsByLane.get(lanePicker.value) || [];

  function make(tag, content, className) {
    const el = document.createElement(tag);
    if (content) el.textContent = content;
    if (className) el.className = className;
    return el;
  }

  function openEdition(edition, trigger) {
    if (!edition || dialog.open) return false;
    const {day, report} = edition;
    const url = new URL(report.full_report_url, root.ContentDelivery.CONTENT).href;
    const ticket = ++request;
    opener = trigger;
    title.textContent = report.title;
    cutoff.dateTime = report.cutoff_sgt;
    cutoff.textContent = 'Cutoff ' + cutoffText(report, day);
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
    const latestByDay = new Map();
    for (const edition of editions) {
      if (!latestByDay.has(edition.day)) latestByDay.set(edition.day, edition);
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
          button.dataset.researchEdition = edition.report.id;
          button.setAttribute('aria-label', 'Open dashboard for ' + dateText(day));
          cell.append(button);
        } else if (day) {
          cell.textContent = String(Number(day.slice(-2)));
        }
        row.append(cell);
      }
      rows.push(row);
    }
    calendar.replaceChildren(...rows);
    const entries = editions.filter(edition => edition.day.startsWith(month + '-'));
    list.replaceChildren(...entries.map(({day, report, revision}) => {
      const row = make('li');
      const editionName = dateText(day) + (revision > 1 ? ' · r' + revision : '');
      const button = make('button', editionName, 'outline');
      button.type = 'button';
      button.dataset.researchEdition = report.id;
      const meta = make('small', cutoffText(report, day));
      row.append(button, meta);
      return row;
    }));
    if (!entries.length) list.append(make('li', 'No published editions for ' + monthLabel + '.'));
  }

  function renderArchive() {
    const editions = currentEditions();
    const current = editions[0];
    const browser = archive.querySelector('[data-policy-browser]');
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

  function refresh(feed, failed) {
    const prior = currentEditions();
    const priorLatestMonth = prior[0]?.day.slice(0, 7);
    const failureChanged = unavailable !== failed;
    feedsByLane = new Map(Object.keys(idsByLane).map(lane => [lane, researchEditions(feed, lane)]));
    unavailable = failed;
    const incoming = currentEditions();
    if (!failureChanged && incoming.length === prior.length
      && incoming.every((edition, index) => edition.report.id === prior[index].report.id)) return;
    if (month === priorLatestMonth) month = undefined;
    renderArchive();
  }

  function selectLane(lane) {
    if (!Object.hasOwn(idsByLane, lane) || lane === lanePicker.value) return;
    lanePicker.value = lane;
    month = undefined;
    renderArchive();
  }

  archive.addEventListener('click', event => {
    const trigger = event.target.closest('[data-research-edition]');
    if (trigger) openEdition(currentEditions().find(({report}) => report.id === trigger.dataset.researchEdition), trigger);
  });
  lanePicker.addEventListener('change', () => {
    month = undefined;
    renderArchive();
  });
  function syncView() {
    const showList = listToggle.value === 'list';
    calendarPanel.hidden = showList;
    listPanel.hidden = !showList;
  }
  listToggle.addEventListener('change', syncView);
  syncView();
  for (const [control, step] of [[back, -1], [next, 1]]) {
    control.addEventListener('click', () => {
      month = monthOffset(month, step);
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
    locate(lane, day) {
      return (feedsByLane.get(lane) || []).find(edition => !day || edition.day === day);
    },
    openEdition
  };
})(typeof window === 'undefined' ? globalThis : window);
