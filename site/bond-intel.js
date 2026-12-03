/* Public issuer facts and original news notes. Imported POEMS rows stay in this browser. */
(() => {
  'use strict';
  const base = 'https://notwins.github.io/market-intelligence-content/data/';
  const lanes = { bondsupermart: 'Bondsupermart', poems: 'POEMS' };
  const regions = ['Singapore', 'Rest of world', 'Unverified'];
  const stages = ['Announced', 'Priced', 'Issued', 'Reopening priced', 'Reopening issued', 'Withdrawn'];
  const storageKey = 'mih:poems-bond-issues:1';
  const csvHeader = 'row_id,region,issuer,bond_name,currency,isin,coupon_pct,maturity,call_date,minimum_amount,ask_price_per_100,ask_yield_pct,poems_listed_sgt,source_as_of,source_url';
  const issuerDate = new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' });
  const textCompare = new Intl.Collator('en-SG', { sensitivity: 'base', numeric: true });
  const isoDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  const isinOk = value => /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(value);
  const currencyOk = value => value === 'USD' || value === 'SGD';
  const decimal = value => /^-?\d+(?:\.\d+)?$/.test(value) && Number.isFinite(Number(value));
  const element = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  function httpsUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url : null;
    } catch {
      return null;
    }
  }
  function link(text, href) {
    const el = element('a', text);
    el.href = href;
    return el;
  }
  function time(day) {
    const el = element('time', issuerDate.format(new Date(day)));
    el.dateTime = day;
    return el;
  }
  async function fetchFeed(name) {
    const path = name === 'news' ? 'bond-news.json' : 'bond-ipo-' + name + '.json';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(base + path, { cache: 'no-cache', signal: controller.signal });
      if (!res.ok) throw Error('Feed unavailable');
      const feed = await res.json();
      if (feed.schema_version !== 1 || feed.source !== name || !Array.isArray(feed.rows) ||
          !Number.isFinite(Date.parse(feed.checked_at)) || !isoDate(feed.checked_at.slice(0, 10))) throw Error('Invalid feed');
      return feed;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function mountNews(host) {
    try {
      const feed = await fetchFeed('news');
      const rows = feed.rows.filter(row => {
        const url = httpsUrl(row.source_url);
        return isoDate(row.date) && typeof row.title === 'string' && typeof row.summary === 'string' &&
          url?.hostname === 'www.bondsupermart.com' && url.pathname.startsWith('/bsm/article-detail/');
      }).slice(0, 4);
      if (!rows.length) return;
      const list = host.querySelector('.bond-news-list');
      list.replaceChildren(...rows.map(row => {
        const item = element('li');
        const meta = element('div', null, 'bond-news-meta');
        meta.append(time(row.date), ' · Bondsupermart');
        const title = element('h4', row.title);
        const sources = element('div', null, 'bond-news-links');
        sources.append(link('Read Bondsupermart', row.source_url));
        if (httpsUrl(row.verified_url)) sources.append(link('Original announcement', row.verified_url));
        item.append(meta, title, element('p', row.summary), sources);
        return item;
      }));
      host.hidden = false;
      if (location.hash === '#bond-news') host.scrollIntoView({ block: 'start' });
    } catch {
      // A source failure leaves the rest of Main news available.
    }
  }

  function publicRows(feeds) {
    const rows = new Map();
    for (const feed of feeds) for (const row of feed.rows) {
      if (!currencyOk(row.currency) || !regions.includes(row.region) || !stages.includes(row.stage) ||
          !isoDate(row.date) || typeof row.issuer !== 'string' || typeof row.name !== 'string' || !httpsUrl(row.source_url)) continue;
      const key = row.id;
      const previous = rows.get(key);
      const sources = [...new Set([...(previous?.sources ?? []), lanes[feed.source]])];
      const current = !previous || row.date >= previous.date ? row : previous;
      rows.set(key, { ...previous, ...current, sources });
    }
    return [...rows.values()].sort((a, b) => b.date.localeCompare(a.date) || textCompare.compare(a.issuer, b.issuer));
  }

  function parseArchive(csv) {
    const records = window.BondsBetaData.splitCsv(csv);
    const header = records.next().value;
    if (header?.join(',') !== csvHeader) throw Error('Choose the POEMS bond-issues CSV supplied for this register.');
    const ids = new Set();
    const rows = [];
    for (const cells of records) {
      const [id, region, issuer, name, currency, isin, coupon_pct, maturity, call_date, minimum,
        ask_price, ask_yield, listed, as_of, source_url] = cells;
      const src = httpsUrl(source_url);
      const factsheet = /^\/bond-screener\/[a-z0-9]{4}\/?$/i.test(src?.pathname ?? '');
      const validListing = listed === '' ? factsheet :
        isoDate(listed?.slice(0, 10)) && Number.isFinite(Date.parse(listed));
      if (cells.length !== header.length || !/^[a-f0-9]{20}$/.test(id) || ids.has(id) ||
          !regions.includes(region) || !issuer || !name || !currencyOk(currency) || (isin && !isinOk(isin)) ||
          (maturity && maturity !== 'Perpetual' && !isoDate(maturity)) || (call_date && !isoDate(call_date)) ||
          !isoDate(as_of) || !validListing ||
          ![coupon_pct, minimum, ask_price, ask_yield].every(value => value === '' || decimal(value)) ||
          src?.hostname !== 'www.poems.com.sg' ||
          !['/bonds/new-or-recent/', '/bond-screener/'].some(path => src.pathname.startsWith(path))) {
        throw Error('The POEMS CSV contains an invalid or repeated row.');
      }
      ids.add(id);
      rows.push({ id, region, issuer, name, currency, isin, coupon_pct, maturity, call_date, minimum,
        ask_price, ask_yield, date: listed.slice(0, 10), as_of, source_url,
        sources: [listed ? 'POEMS recent issues' : 'POEMS factsheet'] });
    }
    if (!rows.length || rows.length > 10000) throw Error('The CSV must contain between 1 and 10,000 POEMS rows.');
    return rows.sort((a, b) => b.date.localeCompare(a.date) || textCompare.compare(a.issuer, b.issuer));
  }

  function mountRegister() {
    const get = id => document.getElementById('ipo-' + id);
    const views = [...document.querySelectorAll('[data-ipo-view]')];
    const regionButtons = [...document.querySelectorAll('[data-ipo-region]')];
    const grid = get('grid'), file = get('file'), upload = get('import'), forget = get('forget');
    const sourceStatus = get('source-status'), fileStatus = get('file-status');
    const state = { view: 'public', region: '', public: [], poems: [], checks: null };
    const densityKey = 'mih:bond-ipo:size';

    function remember(key, value) {
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    }
    function saved(key) {
      try { return localStorage.getItem(key); } catch { return null; }
    }
    function fileMessage(message) {
      fileStatus.textContent = message;
      fileStatus.hidden = !message;
    }

    const money = new Intl.NumberFormat('en-SG', { maximumFractionDigits: 10 });
    const column = (key, label, kind) => ({ key, label, kind });
    function columns(archive) {
      return [column('name', 'Bond'), column('issuer', 'Issuer'), column('region', 'Region'),
        column('currency', 'Currency'), column('coupon_pct', 'Coupon', 'percent'),
        column('maturity', 'Maturity', 'date'),
        ...(archive ? [column('call_date', 'Call date', 'date'), column('minimum', 'Minimum amount†', 'quantity'),
          column('ask_price', 'Ask price / 100', 'number'), column('ask_yield', 'Ask yield', 'percent')]
          : [column('stage', 'Status'), column('issue_date', 'Issue / settlement', 'date')]),
        column('date', archive ? 'POEMS listing' : 'Evidence date', 'date'), column('sources', 'Source')];
    }
    function cell(col, row) {
      const value = row[col.key];
      if (col.key === 'name') {
        const heading = element('th', row.name);
        heading.scope = 'row';
        heading.dataset.tcValue = row.name;
        if (isinOk(row.isin)) heading.append(element('span', row.isin, 'ipo-detail'));
        if (row.note) heading.append(element('span', row.note, 'ipo-detail'));
        return heading;
      }
      const td = element('td');
      if (col.key === 'sources') {
        const label = row.sources.join(' / ');
        td.dataset.tcValue = label;
        td.append(link(label, row.source_url));
        if (row.as_of) {
          const snapshot = element('span', 'Data as of ', 'ipo-detail');
          snapshot.append(time(row.as_of));
          td.append(snapshot);
        }
      } else if (col.key === 'region') {
        const label = element('span', value, 'ipo-region');
        label.dataset.region = value;
        td.append(label);
      } else if (col.kind === 'date') {
        td.dataset.tcValue = isoDate(value) ? value : '—';
        td.append(isoDate(value) ? time(value) : value === 'Perpetual' ? value : '—');
      } else if (col.kind) {
        td.className = 'ipo-number';
        if (col.kind === 'quantity') td.dataset.tcValue = value || '—';
        td.textContent = decimal(value)
          ? col.kind === 'quantity' ? money.format(Number(value)) : value + (col.kind === 'percent' ? '%' : '')
          : '—';
      } else {
        td.textContent = value || '—';
      }
      return td;
    }

    function buildTable(rows, archive) {
      if (!rows.length) {
        grid.replaceChildren();
        return;
      }
      const defs = columns(archive);
      const table = element('table', null, 'ipo-grid-table');
      table.id = archive ? 'ipo-poems-table' : 'ipo-public-table';
      table.dataset.tableControls = 'on';
      table.dataset.explorerOwner = 'ipo-pivot';
      table.dataset.size = get('size').value;
      const header = table.createTHead().insertRow();
      for (const col of defs) {
        const th = element('th', col.label);
        th.scope = 'col';
        th.dataset.tcKey = col.key;
        if (col.kind === 'quantity') th.dataset.tableKind = 'mixed';
        if (col.kind === 'percent') th.dataset.tableUnit = '%';
        header.append(th);
      }
      const group = get('group').value;
      const groups = new Map();
      for (const row of rows) {
        const key = group ? row[group] : '';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      const order = group === 'region' ? (a, b) => regions.indexOf(a) - regions.indexOf(b) : textCompare.compare;
      for (const [label, matches] of [...groups].sort(([a], [b]) => order(a, b))) {
        const body = table.createTBody();
        if (label) {
          const tr = body.insertRow();
          tr.dataset.tableStatic = '';
          const th = element('th', label + ' · ' + matches.length);
          th.scope = 'rowgroup';
          th.colSpan = defs.length;
          tr.append(th);
        }
        for (const row of matches) body.insertRow().append(...defs.map(col => cell(col, row)));
      }
      const scroll = element('div', null, 'ipo-scroll');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', (archive ? 'POEMS archive' : 'Latest issues') + ' table, scroll horizontally');
      scroll.append(table);
      grid.replaceChildren(scroll);
    }

    function render() {
      const archive = state.view === 'poems', source = state[state.view];
      const stage = get('stage').value, currency = get('currency').value;
      const query = get('search').value.trim().toLowerCase();
      const rows = source.filter(row => (!state.region || row.region === state.region) &&
        (!currency || row.currency === currency) && (archive || !stage || row.stage === stage) &&
        (!query || [row.name, row.issuer, row.isin].some(value => value?.toLowerCase().includes(query))));
      for (const button of views) button.setAttribute('aria-pressed', String(button.dataset.ipoView === state.view));
      for (const button of regionButtons) {
        button.hidden = button.dataset.ipoRegion === 'Unverified' && !source.some(row => row.region === 'Unverified');
        button.setAttribute('aria-pressed', String(button.dataset.ipoRegion === state.region));
      }
      get('stage-label').hidden = archive;
      get('filters').hidden = !source.length;
      forget.hidden = !state.poems.length;
      if (archive) {
        const date = state.poems.map(row => row.as_of).sort().at(-1);
        sourceStatus.textContent = date
          ? 'POEMS archive · latest source date ' + issuerDate.format(new Date(date)) + ' SGT · stored in this browser'
          : 'Open the downloaded POEMS CSV to load the recent-issues archive in this browser.';
      } else if (state.checks) {
        sourceStatus.textContent = state.checks.map(({ lane, feed }) => lanes[lane] +
          (feed ? ' update saved ' + issuerDate.format(new Date(feed.checked_at)) + ' SGT' : ' feed unavailable')).join(' · ');
      } else {
        sourceStatus.textContent = 'Loading the latest saved issues…';
      }
      get('count').textContent = rows.length ? rows.length + ' of ' + source.length + ' records match' +
        (archive ? ' · † Minimum amount in the bond currency.' : '.') : 'No records match these filters.';
      buildTable(rows, archive);
      if (!source.length && !archive && state.checks) {
        grid.append(element('p', 'No verified issue records are available in the saved feeds.'));
      }
      const pivotFields = [
        { key: 'region', label: 'Region', type: 'category' },
        { key: 'currency', label: 'Currency', type: 'category', role: 'currency' },
        { key: 'issuer', label: 'Issuer', type: 'category' },
        { key: 'maturity', label: 'Maturity', type: 'year' },
        { key: 'coupon_pct', label: 'Coupon (%)', type: 'number', unit: '%', verifiedCoupon: false,
          value: row => decimal(row.coupon_pct) ? Number(row.coupon_pct) : null },
      ];
      window.GroupingPivot?.mount(get('pivot'), {
        key: 'ipo-register', label: archive ? 'POEMS archive' : 'Latest issues',
        sourceRows: source, rows, fields: pivotFields, detailFields: [...pivotFields.slice(0, 3),
          { key: 'name', label: 'Bond', group: false }, pivotFields[3]],
        columnCount: columns(archive).length, rowId: row => row.id,
        defaultY: 'region', defaultX: 'currency', completeness: archive ? 'imported POEMS snapshot' : 'verified public issue feed',
        version: state.view + '|' + rows.map(row => row.id).join('|'),
      });
    }

    for (const button of views) button.addEventListener('click', () => {
      state.view = button.dataset.ipoView;
      if (state.region === 'Unverified' && !state[state.view].some(row => row.region === 'Unverified')) state.region = '';
      render();
    });
    for (const button of regionButtons) button.addEventListener('click', () => {
      state.region = button.dataset.ipoRegion;
      render();
    });
    for (const id of ['currency', 'stage', 'group']) get(id).addEventListener('change', render);
    let pendingSearch;
    get('search').addEventListener('input', () => {
      clearTimeout(pendingSearch);
      pendingSearch = setTimeout(render, 100);
    });
    const size = get('size');
    const preferred = saved(densityKey);
    if (['standard', 'compact', 'large'].includes(preferred)) size.value = preferred;
    size.addEventListener('change', () => {
      if (grid.querySelector('table')) grid.querySelector('table').dataset.size = size.value;
      remember(densityKey, size.value);
    });
    upload.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const selected = file.files[0];
      if (!selected) return;
      try {
        if (selected.size > 3_000_000) throw Error('Choose a POEMS CSV smaller than 3 MB.');
        const csv = await selected.text();
        state.poems = parseArchive(csv);
        const persisted = remember(storageKey, csv);
        state.view = 'poems';
        state.region = '';
        get('currency').value = '';
        get('search').value = '';
        fileMessage(persisted ? 'POEMS archive opened and saved in this browser.' : 'POEMS archive opened for this visit.');
        render();
      } catch (error) {
        fileMessage(error.message);
      } finally {
        file.value = '';
      }
    });
    forget.addEventListener('click', () => {
      if (!remember(storageKey, null)) {
        fileMessage('Browser storage could not be cleared.');
        return;
      }
      state.poems = [];
      state.region = '';
      fileMessage('Saved POEMS archive removed from this browser.');
      upload.focus();
      render();
    });
    const csv = saved(storageKey);
    if (csv) {
      try {
        state.poems = parseArchive(csv);
        state.view = 'poems';
      } catch {
        fileMessage('Open the POEMS CSV again to replace the unreadable saved copy.');
      }
    }
    render();
    Promise.all(Object.keys(lanes).map(async lane => {
      try { return { lane, feed: await fetchFeed(lane) }; }
      catch { return { lane, feed: null }; }
    })).then(checks => {
      state.checks = checks;
      state.public = publicRows(checks.map(check => check.feed).filter(Boolean));
      if (state.view === 'public') render();
    });
  }

  const news = document.querySelector('[data-bond-news]');
  if (news) mountNews(news);
  if (document.getElementById('ipo-register')) mountRegister();
})();
