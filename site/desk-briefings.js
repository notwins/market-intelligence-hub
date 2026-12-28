/* Public Daily Desk editions and progressively enhanced briefing card navigation. */
(() => {
  'use strict';
  const topics = [
    ['news', 'Daily News', 'news'], ['bonds', 'Bonds & Credit', 'credit'],
    ['earnings', 'Earnings', 'earnings'], ['economy', 'Economy & Economic News', 'policy']
  ];
  const date = new Intl.DateTimeFormat('en-SG', {dateStyle: 'long', timeZone: 'Asia/Singapore'});
  const time = new Intl.DateTimeFormat('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Singapore'});
  const dateText = day => date.format(new Date(day + 'T12:00:00+08:00'));
  const cutoffText = e => dateText(e.date) + ' · ' + time.format(new Date(e.cutoff)) + ' SGT';
  const researchLanes = new Set(['bonds', 'earnings', 'economy']);
  const nonempty = value => typeof value === 'string' && value.trim().length > 0;

  function validDashboard(dashboard, safeHref) {
    if (dashboard === undefined) return true;
    if (!dashboard || typeof dashboard !== 'object' || Array.isArray(dashboard)) return false;
    const {metrics = [], charts = [], no_visuals_reason: reason} = dashboard;
    const sourced = item => item && nonempty(item.as_of) && nonempty(item.source_url)
      && item.source_url.startsWith('https://') && safeHref(item.source_url);
    return (reason === undefined || nonempty(reason))
      && Array.isArray(metrics) && metrics.every(item => sourced(item) && nonempty(item.label)
        && (nonempty(item.value) || Number.isFinite(item.value)))
      && Array.isArray(charts) && charts.every(chart => sourced(chart) && nonempty(chart.title)
        && nonempty(chart.units) && nonempty(chart.note) && Array.isArray(chart.points) && chart.points.length
        && chart.points.every(point => point && nonempty(point.label) && Number.isFinite(point.value)));
  }

  function barScale(points) {
    const maxMagnitude = points.reduce((max, point) => Math.max(max, Math.abs(point.value)), 0) || 1;
    const values = points.map(point => point.value / maxMagnitude);
    const min = values.reduce((current, value) => Math.min(current, value), 0);
    const max = values.reduce((current, value) => Math.max(current, value), 0);
    const range = max - min || 1;
    const zero = (0 - min) / range * 100;
    return values.map(value => {
      const position = (value - min) / range * 100;
      return {zero, left: Math.min(zero, position), width: Math.abs(position - zero)};
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {validDashboard, barScale};
    return;
  }

  const node = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  const list = document.getElementById('dashboard-report-cards');
  const picker = document.getElementById('dashboard-edition');
  const status = document.getElementById('dashboard-edition-status');
  const retry = document.getElementById('dashboard-retry');
  const dialog = document.getElementById('dashboard-report-dialog');
  const body = document.getElementById('dashboard-report-body');
  const archive = window.DailyResearchArchive;
  const reportThemes = {news: 'markets', bonds: 'credit', earnings: 'markets', economy: 'global'};
  const preview = import('./research-quick-preview.js?v=3').then(({quickPreview}) => quickPreview(dialog, {
    body, label: 'Daily report', jumpLabel: 'Jump to briefing',
    sectionIcons: {'What happened': 'news', 'Key things to note': 'report', 'What to watch': 'watch', Coverage: 'folio', Sources: 'source'},
    motionTargets: 'h3'
  })).catch(() => undefined);
  let editions = [], requestActive = false, lastAttempt = 0, previousBytes = '', opener;
  let fullResearch = null, activeDashboard = null, fullResearchRequest = false;
  const dashboardTime = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Singapore'
  });

  function panel(title, className = '') {
    const section = node('section', undefined, ('briefing-panel ' + className).trim());
    section.append(node('h3', title));
    return section;
  }

  function sourceLink(url, label) {
    const link = node('a', 'Source');
    link.href = url;
    link.setAttribute('aria-label', 'Source for ' + label);
    return link;
  }

  function updateOpenDashboard() {
    if (!activeDashboard || !dialog.open) return;
    const {key, day, slot} = activeDashboard;
    const report = archive?.locate(key, day)?.report;
    if (!report) {
      const text = fullResearchRequest ? 'Checking for the full dashboard for this date…'
        : 'Full dashboard unavailable for this edition date.';
      slot.replaceChildren(node('p', text));
      return;
    }
    const link = node('a', 'Go to report', 'briefing-full-link');
    link.href = window.ResearchFeed.destination(report, report.full_report_url, report.original ? window.ContentDelivery.CONTENT : window.ContentDelivery.HUB);
    const cutoff = node('time', dateText(day) + (report.cutoff_sgt ? ' · ' + report.cutoff_sgt.slice(11,-6) + ' SGT' : ' · Original report date'));
    cutoff.dateTime = report.cutoff_sgt || day;
    const metadata = node('p', 'Full dashboard cutoff ');
    metadata.append(cutoff);
    slot.replaceChildren(link, metadata);
  }

  async function refreshFullDashboards() {
    if (fullResearchRequest) return;
    fullResearchRequest = true;
    let unavailable = false;
    let changed = false;
    try {
      const url = new URL('data/research-feed.json', window.ContentDelivery.HUB);
      const response = await fetch(url, {cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000)});
      if (!response.ok) throw Error('Full dashboard feed unavailable');
      const local = window.ResearchFeed.validate(await response.json());
      let incoming;
      try { incoming = await window.ContentDelivery.research(local); }
      catch { unavailable = true; incoming = fullResearch || local; }
      changed = fullResearch?.revision !== incoming.revision;
      fullResearch = incoming;
    } catch {
      // Keep the last verified index. The Desk edition can be read independently.
      unavailable = true;
    } finally {
      fullResearchRequest = false;
      archive?.refresh(fullResearch, unavailable);
      if (changed && !dialog.open && !document.getElementById('policy-full-dialog').open) draw();
      updateOpenDashboard();
    }
  }

  window.addEventListener('daily-research-archive-updated', () => {
    if (!dialog.open && !document.getElementById('policy-full-dialog').open) draw();
    updateOpenDashboard();
  });

  function metricPanel(metrics) {
    const section = panel('Key figures');
    const tiles = node('dl', undefined, 'briefing-metric-grid');
    for (const metric of metrics) {
      const tile = node('div', undefined, 'briefing-metric');
      const value = node('dd', String(metric.value), 'briefing-metric-value');
      const meta = node('dd', 'As of ' + metric.as_of + ' · ', 'briefing-exhibit-meta');
      meta.append(sourceLink(metric.source_url, metric.label));
      tile.append(node('dt', metric.label), value, meta);
      tiles.append(tile);
    }
    section.append(tiles);
    return section;
  }

  function chartPanel(chart) {
    const figure = panel(chart.title, 'briefing-chart');
    const meta = node('p', chart.units + ' · As of ' + chart.as_of + ' · ', 'briefing-exhibit-meta');
    meta.append(sourceLink(chart.source_url, chart.title));
    const bars = node('ul', undefined, 'briefing-chart-points');
    const geometry = barScale(chart.points);
    for (const [index, point] of chart.points.entries()) {
      const row = node('li');
      const label = node('span', point.label, 'briefing-chart-label');
      const value = node('strong', String(point.value), 'briefing-chart-value');
      const track = node('span', undefined, 'briefing-chart-track');
      track.setAttribute('aria-hidden', 'true');
      const bar = node('span', undefined, 'briefing-chart-bar');
      const zero = node('span', undefined, 'briefing-chart-zero');
      bar.dataset.direction = point.value < 0 ? 'negative' : 'positive';
      bar.style.left = geometry[index].left + '%';
      bar.style.width = geometry[index].width + '%';
      zero.style.left = geometry[index].zero + '%';
      track.append(bar, zero);
      row.append(label, value, track);
      bars.append(row);
    }
    figure.append(meta, bars, node('p', chart.note, 'briefing-chart-note'));
    return figure;
  }

  function openReport(edition, key, title, mark, trigger, full) {
    if (full && archive.openEdition(full, trigger)) {
      document.dispatchEvent(new CustomEvent('hub-report-open', {detail: key}));
      return;
    }
    const report = edition.reports[key];
    const card = trigger.closest('.dashboard-brief');
    opener = trigger;
    const byline = cutoffText(edition);
    document.getElementById('dashboard-report-date').textContent = byline;
    document.getElementById('dashboard-report-title').textContent = researchLanes.has(key) ? title + ' · Briefing preview' : title;
    body.dataset.topic = key;
    const lead = panel('Overview', 'briefing-panel-lead');
    lead.append(node('p', report.summary, 'briefing-standfirst'));
    activeDashboard = null;
    if (researchLanes.has(key)) {
      const slot = node('div', undefined, 'briefing-full-slot');
      slot.setAttribute('aria-live', 'polite');
      lead.append(slot);
      activeDashboard = {key, day: edition.date, slot};
    }
    body.replaceChildren(lead);
    const metrics = report.dashboard?.metrics || [];
    const charts = report.dashboard?.charts || [];
    if (metrics.length) body.append(metricPanel(metrics));
    if (charts.length) {
      const chartGrid = node('div', undefined, 'briefing-chart-grid');
      for (const chart of charts) chartGrid.append(chartPanel(chart));
      body.append(chartGrid);
    }
    if (report.dashboard?.no_visuals_reason) {
      const notes = panel('Visual coverage');
      notes.append(node('p', report.dashboard.no_visuals_reason));
      body.append(notes);
    }
    const sections = node('div', undefined, 'briefing-analysis-grid');
    for (const [field, label] of [['happened','What happened'],['key_points','Key things to note'],['watch','What to watch']]) {
      if (!report[field].length) continue;
      const section = panel(label);
      const ul = node('ul');
      report[field].forEach(point => ul.append(node('li', point)));
      section.append(ul);
      sections.append(section);
    }
    const coverage = panel('Coverage');
    coverage.append(node('p', report.coverage));
    sections.append(coverage);
    body.append(sections);
    if (report.sources.length) {
      const section = panel('Sources');
      const sources = node('ul', undefined, 'briefing-source-list');
      for (const source of report.sources) {
        const li = node('li'), a = node('a',source.title);
        a.href = source.url;
        li.append(a);
        sources.append(li);
      }
      section.append(sources);
      body.append(section);
    }
    dialog.showModal();
    updateOpenDashboard();
    preview.then(reader => {
      if (dialog.open && opener === trigger) reader?.cover({
        title, theme: reportThemes[key], mark, byline,
        artwork: card.querySelector('.brief-illustration')?.src,
        credit: card.querySelector('.card-artwork-credit')?.href
      });
    });
    document.dispatchEvent(new CustomEvent('hub-report-open', {detail: key}));
    body.parentElement.scrollTop = 0;
  }
  dialog.querySelector('[data-close-dashboard]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    activeDashboard = null;
    if (opener?.isConnected) opener.focus({preventScroll: true});
  });
  function draw() {
    const edition = editions.find(e => e.date === picker.value) || editions[0];
    if (!edition) return;
    status.textContent = 'Desk briefing cutoff · ' + cutoffText(edition);
    list.replaceChildren(...topics.map(([key,title,icon]) => {
      const report = edition.reports[key];
      const latestFull = edition === editions[0] ? archive?.locate(key) : null;
      const full = latestFull?.day >= edition.date ? latestFull : archive?.locate(key, edition.date);
      const cardDay = full?.day || edition.date;
      const card = node('article', undefined, 'dashboard-brief');
      card.dataset.topic = key;
      card.dataset.artDate = cardDay;
      const identity = node('div', undefined, 'brief-identity');
      const emblem = node('span', undefined, 'brief-emblem');
      emblem.setAttribute('aria-hidden', 'true');
      emblem.innerHTML = window.HistoryNavigation.icon(icon);
      const illustration = node('img', undefined, 'brief-illustration');
      illustration.src = 'assets/desk/report-' + key + '.webp';
      illustration.alt = ''; illustration.width = 120; illustration.height = 120;
      illustration.loading = 'lazy';
      identity.append(illustration, emblem, node('h3',title), node('p',dateText(cardDay)));
      const story = node('div', undefined, 'brief-story');
      if (full) story.append(node('p',full.report.title,'briefing-exhibit-meta'));
      if (!full || full.report.summary) story.append(node('p',full?.report.summary || report.summary,'brief-summary'));
      if (!full && report.watch.length) {
        const watch = node('div',undefined,'brief-watch');
        watch.append(node('strong','What to watch'),node('p', report.watch[0]));
        story.append(watch);
      }
      const actionLabel = full ? 'Read full HTML' : researchLanes.has(key) ? 'Read briefing preview' : 'Read report';
      const action = node('button',actionLabel);
      action.className = 'card-primary-action';
      action.type = 'button';
      action.setAttribute('aria-label',actionLabel + ' · ' + title + ' · ' + dateText(cardDay));
      action.addEventListener('click', () => openReport(edition, key, title, icon, action, full || archive?.locate(key, cardDay)));
      story.append(action);
      if (researchLanes.has(key)) {
        const archiveLink = node('a', 'Browse editions', 'briefing-policy-archive-link');
        archiveLink.href = '#central-banks-archive';
        archiveLink.setAttribute('aria-label', 'Browse editions · ' + title);
        archiveLink.addEventListener('click', () => archive?.selectLane(key));
        story.append(archiveLink);
      }
      card.append(identity,story);
      return card;
    }));
  }
  function validEdition(e) {
    const text = s => typeof s === 'string' && s.trim().length > 0;
    return e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && typeof e.cutoff === 'string'
      && e.cutoff.startsWith(e.date + 'T') && e.cutoff.endsWith('+08:00') && Number.isFinite(Date.parse(e.cutoff))
      && topics.every(([key]) => {
        const r = e.reports?.[key];
        return r && text(r.summary) && text(r.coverage)
          && ['happened','key_points','watch'].every(f => Array.isArray(r[f]) && r[f].every(text))
          && Array.isArray(r.sources) && r.sources.every(s => s && text(s.title) && typeof s.url === 'string'
              && s.url.startsWith('https://') && window.Desk.safeHref(s.url))
          && validDashboard(r.dashboard, window.Desk.safeHref);
      });
  }
  async function refresh() {
    if (requestActive) return;
    requestActive = true;
    lastAttempt = Date.now();
    refreshFullDashboards();
    try {
      const url = new URL('data/daily-desk.json', window.ContentDelivery.CONTENT);
      const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(15000)});
      if (!response.ok) throw Error('Report feed unavailable');
      const payload = await response.json();
      if (payload.schema_version !== 1 || !Array.isArray(payload.editions) || !payload.editions.length
          || !payload.editions.every(validEdition)) throw Error('Invalid report feed');
      const incoming = [...payload.editions].sort((a,b) => b.date.localeCompare(a.date));
      if (editions.length && incoming[0].cutoff < editions[0].cutoff) throw Error('Older snapshot');
      const bytes = JSON.stringify(incoming);
      if (bytes !== previousBytes) {
        const olderChoice = picker.value && picker.value !== editions[0]?.date ? picker.value : null;
        editions = incoming;
        picker.replaceChildren(...editions.map((e,i) => new Option((i ? '' : 'Latest · ') + dateText(e.date), e.date)));
        if (editions.some(e => e.date === olderChoice)) picker.value = olderChoice;
        picker.parentElement.hidden = editions.length < 2;
        draw();
        previousBytes = bytes;
      } else if (!retry.hidden) {
        const selected = editions.find(e => e.date === picker.value) || editions[0];
        status.textContent = 'Desk briefing cutoff · ' + cutoffText(selected);
      }
      retry.hidden = true;
    } catch {
      const selected = editions.find(e => e.date === picker.value) || editions[0];
      status.textContent = selected ? 'Refresh unavailable · Showing published cutoff ' + cutoffText(selected)
        : 'The published dashboard reports could not be loaded.';
      retry.hidden = false;
    } finally { requestActive = false; }
  }
  picker.addEventListener('change', draw);
  retry.addEventListener('click', refresh);
  function refreshIfDue() {
    if (!document.hidden && Date.now() - lastAttempt >= 15 * 60 * 1000) refresh();
  }
  document.addEventListener('visibilitychange', refreshIfDue);
  window.setInterval(refreshIfDue, 15 * 60 * 1000);
  refresh();

  const desktop = matchMedia('(min-width: 761px) and (hover: hover) and (pointer: fine)');
  const tabbar = document.querySelector('.modebar');
  function mountSequence(section) {
    const sticky = section.querySelector('.briefing-sticky');
    const track = section.querySelector('.briefing-track');
    const pager = section.querySelector('.briefing-pager');
    const [prev,next] = pager.querySelectorAll('button');
    let index = 0, mode = 'grid', stride = 0, top = 0, frame = 0;
    let cards = [];
    // Only the current desk supplies this optional index. Use the existing cards and page controls.
    const chooser = section.querySelector('.hub-report-index');
    let showAll = false, shortcuts = [], allButton, lastTitles;
    function buildIndex() {
      if (!chooser) return;
      const titles = cards.map(card => card.querySelector('.brief-identity h3')?.textContent);
      if (titles.length < 2 || titles.some(title => !title)) {
        chooser.hidden = true;
        return;
      }
      const signature = JSON.stringify(titles);
      if (lastTitles !== signature) {
        lastTitles = signature;
        shortcuts = titles.map((title, i) => {
          const button = node('button', title === 'Economy & Economic News' ? 'Economy' : title);
          button.type = 'button';
          button.setAttribute('aria-controls', track.id);
          button.addEventListener('click', () => {
            if (mode !== 'grid') {
              go(i, true);
            } else {
              const card = cards[i];
              card.scrollIntoView({block:'start', behavior:'instant'});
              card.querySelector('.card-primary-action')?.focus({preventScroll:true});
            }
          });
          return button;
        });
        allButton = node('button', 'All reports');
        allButton.type = 'button';
        allButton.setAttribute('aria-controls', track.id);
        allButton.addEventListener('click', () => {
          showAll = !showAll;
          layout();
          section.scrollIntoView({block:'start', behavior:'instant'});
        });
        chooser.replaceChildren(...shortcuts, allButton);
      }
      chooser.hidden = false;
      allButton.hidden = !document.documentElement.classList.contains('desk-motion');
      allButton.setAttribute('aria-pressed', String(showAll));
      allButton.textContent = showAll ? 'Single card' : 'All reports';
    }
    function select(i) {
      index = Math.max(0, Math.min(cards.length - 1, i));
      pager.querySelector('output').textContent = (index + 1) + ' / ' + cards.length;
      shortcuts.forEach((button, n) => button.setAttribute('aria-pressed', String(mode !== 'grid' && n === index)));
      prev.disabled = index === 0;
      next.disabled = index >= cards.length - 1;
      cards.forEach((card,n) => { card.inert = mode !== 'grid' && n !== index; });
    }
    function left(i) { return cards[i].offsetLeft - cards[0].offsetLeft; }
    function updateFromPage(instant = false) {
      if (mode !== 'pinned') return;
      const travelled = top - section.getBoundingClientRect().top;
      const i = Math.min(cards.length - 1, Math.max(0, Math.floor(travelled / stride + .35)));
      if (!instant && i === index) return;
      select(i);
      track.style.setProperty('--brief-offset', (-100 * i) + '%');
    }
    function onScroll() {
      if (frame || mode !== 'pinned') return;
      frame = requestAnimationFrame(() => { frame = 0; updateFromPage(); });
    }
    function layout() {
      cards = [...track.children];
      buildIndex();
      const enhanced = !showAll && document.documentElement.classList.contains('desk-motion') && cards.length > 1;
      section.classList.toggle('briefing-deck', enhanced);
      pager.hidden = !enhanced;
      top = Math.max(0, parseFloat(getComputedStyle(tabbar).top) || 0) + tabbar.offsetHeight + 8;
      const height = sticky.offsetHeight;
      const pinned = enhanced && desktop.matches && height > 0 && height + top + 12 <= innerHeight;
      mode = pinned ? 'pinned' : enhanced ? 'swipe' : 'grid';
      section.classList.toggle('briefing-pinned', pinned);
      stride = Math.max(210,Math.min(380,innerHeight * .36));
      section.style.setProperty('--brief-top', top + 'px');
      section.style.setProperty('--brief-height', (height + stride * (cards.length - .55)) + 'px');
      select(index);
      if (pinned) updateFromPage(true);
      else if (cards.length) track.scrollTo({left: enhanced ? left(index) : 0, behavior:'instant'});
    }
    function go(i, instant = false) {
      if (mode === 'grid' || i < 0 || i >= cards.length) return;
      if (mode === 'pinned') {
        window.scrollBy({top: section.getBoundingClientRect().top - top + i * stride, behavior:'instant'});
        updateFromPage();
      } else {
        track.scrollTo({left:left(i), behavior:instant ? 'instant' : 'smooth'});
      }
    }
    prev.addEventListener('click', () => go(index - 1));
    next.addEventListener('click', () => go(index + 1));
    track.addEventListener('keydown', e => {
      if (mode === 'grid' || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      e.preventDefault();
      track.focus({preventScroll:true});
      go(e.key === 'Home' ? 0 : e.key === 'End' ? cards.length - 1 : index + (e.key === 'ArrowRight' ? 1 : -1));
    });
    track.addEventListener('scroll', () => {
      if (mode === 'swipe' && cards.length > 1) select(Math.round(track.scrollLeft / Math.max(1, left(1))));
    }, {passive:true});
    new MutationObserver(layout).observe(track, {childList:true});
    const ro = new ResizeObserver(layout);
    ro.observe(sticky);
    ro.observe(tabbar);
    desktop.addEventListener('change', layout);
    window.addEventListener('resize', layout);
    window.addEventListener('desk-motion-change', layout);
    window.addEventListener('scroll', onScroll, {passive:true});
    layout();
  }
  document.querySelectorAll('[data-briefing-sequence]').forEach(mountSequence);
})();
