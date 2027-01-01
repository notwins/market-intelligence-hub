/* Share cards, quarterly filings and historical financial statements. */
(function (root) {
  'use strict';

  const types = { balance: 'Balance Sheet', cash: 'Cash Flow', income: 'Net Income' };
  const initialSeries = {
    income: /^Net Income(?:\/Loss)?(?:, Total| Attributable to Parent)?$/i,
    balance: /^Total Assets$/,
    cash: /^Cash Flow from(?:\/Used in)? Operating Activities/
  };
  const suffixes = {
    XHKG: 'HK', XSHG: 'SS', XSES: 'SI', XLON: 'L', XTSE: 'TO', XSWX: 'SW',
    XETR: 'DE', XTKS: 'T', XPAR: 'PA', XAMS: 'AS', XMAD: 'MC', XASX: 'AX'
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const norm = value => String(value ?? '').trim().replace(/\s+Equity$/i, '').replace(/\s+/g, ' ').toUpperCase();
  const currency = value => /^(GBX|GBp)$/.test(value) ? 'GBP' : value;
  const fields = ['bbTicker', 'instrumentId', 'ticker', 'publicTicker', 'symbol', 'id'];
  const doc = root.document;
  const assets = doc?.currentScript?.src;
  const asset = path => assets ? new URL(path, assets).href : path;
  let historyModule;
  function loadHistory() {
    historyModule ??= import(asset('./historical-statements.js?v=20261201.explorer')).catch(error => {
      historyModule = null;
      throw error;
    });
    return historyModule;
  }
  const figures = root.FinancialDisplay || (typeof module !== 'undefined' ? require('./financial-display.js') : null);
  let directoryRequest, databaseRequest, loadRequest, researchRequest, memory, publicStatements, publicRequest;
  let publicState;
  const publicArchiveUrl = 'https://market-intel-fundamentals-vault.vercel.app/statements-public.json';
  const privateArchiveUrl = 'https://market-intel-fundamentals-vault.vercel.app/statements.bin';
  const privateArchiveKey = 'private-online';
  let frequency = 'quarterly';
  let quarterlyFeedRequest;

  function quarterlyFeed(retry = false) {
    if (!root.SharesQuarterlyCore) return Promise.resolve(null);
    if (retry || !quarterlyFeedRequest) quarterlyFeedRequest = root.SharesQuarterlyCore.load(retry).catch(() => null);
    return quarterlyFeedRequest;
  }

  function statementCompany(bundle, id, quarterlyBundle) {
    const history = bundle?.companies?.[id] || null;
    const core = root.SharesQuarterlyCore;
    const record = core?.listing(quarterlyBundle, id);
    const current = core?.view(record);
    if (!current) return history;
    return core.overlay(history || { statements: {}, quarterly: {}, quarterlyCapturedAt: quarterlyBundle.asOf }, record);
  }
  const frequencyKey = 'mih.fundamentals.frequency';
  let temporary = false, writing = false;
  const importPanels = new Set();

  function aliases([id, mic, symbol]) {
    const names = [id, mic + ':' + symbol];
    if (id.endsWith(' US')) names.push(symbol, symbol.replace('.', '-'));
    const suffix = suffixes[mic];
    if (suffix) {
      names.push(symbol + '.' + suffix);
      if (mic === 'XHKG') names.push(String(Number(symbol)).padStart(4, '0') + '.HK');
    }
    return names.map(norm);
  }

  function findListing(item, directory) {
    if (!item) return null;
    const source = typeof item === 'string' ? { ticker: item } : item;
    if (/conflict|unresolved/i.test(source.identityStatus || '') || source.currentEligible === false
        || (source.asset_type && source.asset_type !== 'equity')
        || (source.instrumentType && !/^(stock|equity)$/i.test(source.instrumentType))) return null;
    const explicit = [source.bbTicker, source.instrumentId, source.ticker].map(norm).filter(v => /^[^ ]+ [A-Z]{2}$/.test(v));
    const names = fields.map(key => norm(source[key])).filter(Boolean);
    const listed = names.concat((source.aliases || []).map(norm));
    const refs = explicit.length ? explicit : listed;
    const matches = directory.filter(row => {
      const [, mic, symbol, unit] = row;
      if (source.currency && currency(source.currency) !== currency(unit)) return false;
      const exchange = norm(source.exchangeMic || source.mic);
      if (exchange && exchange !== mic) return false;
      if (exchange && names.includes(norm(symbol))) return true;
      return aliases(row).some(name => refs.includes(name));
    });
    return matches.length === 1 ? matches[0] : null;
  }

  function validReport(report, quarterly = false) {
    const periodPattern = quarterly ? /^(?:Q[1-4] \d{4}|TTM)$/ : /^(?:\d{4}|TTM)$/;
    return /^[A-Z]{3}$/.test(report?.currency) && typeof report.fiscalEnd === 'string'
      && report.fiscalEnd.length < 35 && Array.isArray(report.periods)
      && report.periods.length > 0 && report.periods.length <= 30
      && report.periods.every(period => periodPattern.test(period))
      && new Set(report.periods).size === report.periods.length
      && Array.isArray(report.rows) && report.rows.length > 0 && report.rows.length <= 400
      && report.rows.every(row => Array.isArray(row) && row.length === 3 && Number.isInteger(row[0])
        && row[0] >= 0 && row[0] <= 16 && typeof row[1] === 'string' && row[1].trim() && row[1].length <= 400
        && Array.isArray(row[2]) && row[2].length === report.periods.length
        && row[2].every(amount => amount === null || Number.isFinite(amount)));
  }

  function unpack(value, directory) {
    if (![1, 2].includes(value?.version) || value.source !== 'Morningstar' || !value.companies
        || typeof value.companies !== 'object' || Array.isArray(value.companies)) {
      throw new Error('Choose a Stocks BETA 2 Fundamentals JSON file.');
    }
    const ids = new Set(directory.map(row => row[0]));
    const entries = Object.entries(value.companies);
    const valid = entries.length > 0 && entries.every(([id, company]) => ids.has(id)
      && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/.test(company?.capturedAt)
      && Object.keys(types).every(key => validReport(company.statements?.[key]))
      && (value.version === 1 || (/^\d{4}-\d\d-\d\d$/.test(company.quarterlyCapturedAt)
        && Object.keys(types).every(key => company.quarterly?.[key] === null || validReport(company.quarterly?.[key], true)))));
    if (!valid) throw new Error('The file contains an unknown listing or an invalid statement.');
    return value;
  }

  function database() {
    return databaseRequest ??= new Promise((resolve, reject) => {
      const request = root.indexedDB.open('market-intel-fundamentals', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('imports');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function stored(action, value, key = 'annual') {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('imports', action === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('imports');
      const request = action === 'put' ? store.put(value, key) : store[action](key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function load() {
    return loadRequest ??= stored('get').then(value => { memory = value; }).catch(() => {});
  }

  function importMessage() {
    const companies = Object.values(memory?.companies || {});
    const captured = [...new Set(companies.map(item => item.capturedAt.slice(0, 10)))].sort().at(-1);
    return captured ? companies.length + ' listings loaded ' + (temporary ? 'for this page' : 'in this browser')
      + '. Latest capture ' + new Date(captured + 'T00:00:00Z').toLocaleDateString('en-GB', {
        day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore'
      }) + ' SGT.' : '';
  }

  function updateImportPanels() {
    for (const panel of importPanels) {
      panel.querySelector('.fund-state').textContent = importMessage();
      const clear = panel.querySelector('[data-fund-clear]');
      if (clear) clear.hidden = !memory;
    }
    doc.dispatchEvent(new Event('fundamentals-updated'));
  }

  function bindImport(panel) {
    if (!panel) return;
    importPanels.add(panel);
    load().then(updateImportPanels);
    panel.addEventListener('click', async event => {
      if (!event.target.closest('[data-fund-clear]') || writing) return;
      writing = true;
      try {
        if (!temporary) await stored('delete');
        memory = null;
        temporary = false;
        updateImportPanels();
      } catch { panel.querySelector('.fund-state').textContent = 'The browser copy could not be cleared.'; }
      finally { writing = false; }
    });
    panel.addEventListener('change', async event => {
      const input = event.target;
      const file = input.matches('[data-fund-file]') && input.files[0];
      if (!file || writing) return;
      const status = panel.querySelector('.fund-state');
      writing = true;
      input.disabled = true;
      status.textContent = 'Reading the local file…';
      try {
        if (file.size > 12e6) throw new Error('The file exceeds the 12 MB import limit.');
        const next = unpack(JSON.parse(await file.text()), await directory());
        await load();
        try { await stored('put', next); temporary = false; } catch { temporary = true; }
        memory = next;
        updateImportPanels();
      } catch (error) {
        status.textContent = error instanceof SyntaxError ? 'This file is not valid JSON.' : error.message;
      } finally {
        writing = false;
        input.value = '';
        input.disabled = false;
      }
    });
  }

  async function decryptArchive(key, bytes) {
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 29 || bytes.byteLength > 12e6) {
      throw new Error('Invalid encrypted statements');
    }
    const gzip = await root.crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
    return new Response(new Blob([gzip]).stream().pipeThrough(new DecompressionStream('gzip')));
  }

  async function validateCompleteArchive(data) {
    const listings = await directory();
    if (data.version !== 2 || Object.keys(data.companies ?? {}).length !== listings.length) {
      throw new Error('Incomplete statements archive');
    }
    return unpack(data, listings);
  }

  async function openArchive(key, bytes) {
    return validateCompleteArchive(await (await decryptArchive(key, bytes)).json());
  }

  function readPublic(force = false) {
    if (publicRequest) return publicRequest;
    if (publicStatements && !force) return Promise.resolve(publicStatements);
    publicState = 'loading';
    publicRequest = (async () => {
      try {
        const response = await (globalThis.MarketData?.request||root.fetch)(publicArchiveUrl, {
          cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout?.(45000)
        });
        if (!response.ok) throw new Error('Statement feed is unavailable');
        publicStatements = await validateCompleteArchive(await response.json());
        publicState = 'ready';
        return publicStatements;
      } catch (error) {
        publicState = publicStatements ? 'ready' : 'unavailable';
        throw error;
      }
    })().finally(() => { publicRequest = null; });
    return publicRequest;
  }

  function bindPublic(panel) {
    if (!panel) return;
    const status = panel.querySelector('[role="status"]');
    const retry = panel.querySelector('button');
    async function refresh() {
      status.textContent = 'Loading public annual and quarterly statements…';
      retry.hidden = true;
      try {
        const companies = Object.values((await readPublic(true)).companies);
        const captured = companies.map(company => company.quarterlyCapturedAt).sort().at(-1);
        const date = new Date(captured + 'T00:00:00Z').toLocaleDateString('en-GB', {
          day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
        });
        status.textContent = companies.length + ' listings · Quarterly capture ' + date + ' SGT';
      } catch {
        status.textContent = 'The public statements could not load.';
        retry.hidden = false;
      }
      updateImportPanels();
    }
    retry.addEventListener('click', refresh);
    refresh();
  }

  async function fetchSealed(url, timeout) {
    const response = await (globalThis.MarketData?.request||root.fetch)(url, {
      cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout(timeout)
    });
    if (!response.ok) throw new Error('The private archive is unavailable.');
    return response.arrayBuffer();
  }

  async function fetchArchive(key, url, timeout) {
    const bytes = await fetchSealed(url, timeout);
    return { bytes, bundle: await openArchive(key, bytes) };
  }

  function bindOnline(panel) {
    if (!panel) return;
    const field = panel.querySelector('[data-fund-access]');
    const form = panel.querySelector('[data-fund-key-form]');
    const code = form.querySelector('input');
    const submit = form.querySelector('button');
    const status = panel.querySelector('[data-fund-online-state]');
    const download = panel.querySelector('[data-fund-quarterly-download]');
    const downloadStatus = panel.querySelector('[data-fund-download-status]');
    const forget = panel.querySelector('[data-fund-forget-access]');
    const source = panel.dataset.fundOnline || privateArchiveUrl;
    const prompt = 'Use your private access key to download the original CSV archive.';
    let busy = false, activeKey, archiveBundle, downloading = false;
    const lockControls = disabled => {
      field.disabled = code.disabled = submit.disabled = forget.disabled = disabled;
    };
    const show = (bundle, cached = false) => {
      archiveBundle = bundle;
      forget.hidden = !bundle;
      download.hidden = !bundle;
      status.textContent = bundle ? Object.keys(bundle.companies).length
        + ' listings · ' + (cached ? 'Saved private copy' : 'Private online statements ready') : prompt;
    };
    async function connect(key, savedBytes) {
      busy = true;
      lockControls(true);
      status.textContent = 'Loading private online statements…';
      try {
        const { bundle, bytes } = await fetchArchive(key, source, 15000);
        activeKey = key;
        show(bundle);
        try { await stored('put', { key, bytes }, privateArchiveKey); }
        catch { status.textContent = 'Private statements ready for this page. This browser could not remember the connection.'; }
      } catch {
        try {
          const bundle = await openArchive(key, savedBytes);
          activeKey = key;
          show(bundle, true);
        }
        catch {
          status.textContent = 'Could not open the private archive. Check your access key or try again.';
        }
      } finally {
        busy = false;
        lockControls(false);
      }
    }
    status.textContent = prompt;
    stored('get', undefined, privateArchiveKey).then(saved => { if (saved?.key && !busy) connect(saved.key, saved.bytes); }).catch(() => {});
    async function unlock(value) {
      const text = value.trim();
      if (!/^[A-Za-z0-9_-]{43}$/.test(text)) throw new Error('Invalid access key');
      const bytes = Uint8Array.from(root.atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='), char => char.charCodeAt(0));
      const key = await root.crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);
      await connect(key);
    }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      const value = code.value;
      code.value = '';
      try { await unlock(value); }
      catch { status.textContent = 'Paste the key from your Private Fundamentals Access file.'; }
    });
    field.addEventListener('change', async () => {
      const file = field.files[0];
      if (!file || busy) return;
      try {
        if (file.size > 128) throw new Error();
        await unlock(await file.text());
      } catch { status.textContent = 'Choose the Private Fundamentals Access file.'; }
      finally { field.value = ''; }
    });
    download.addEventListener('click', async () => {
      if (!activeKey || downloading || busy) return;
      const key = activeKey;
      const date = Object.values(archiveBundle?.companies || {}).map(company => company.quarterlyCapturedAt).sort().at(-1);
      downloading = download.disabled = true;
      downloadStatus.textContent = 'Preparing the quarterly CSV archive…';
      try {
        const bytes = await fetchSealed(new URL('quarterly-csv.bin', source), 20000);
        const archive = await decryptArchive(key, bytes);
        const zip = await archive.blob();
        if (key !== activeKey) return;
        const url = URL.createObjectURL(zip);
        const link = doc.createElement('a');
        link.href = url;
        link.download = 'Morningstar BETA 2 Quarterly' + (date ? ' ' + date : '') + '.zip';
        doc.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        downloadStatus.textContent = 'Quarterly CSV archive ready.';
      } catch {
        downloadStatus.textContent = 'The quarterly CSV archive is unavailable. Try again shortly.';
      } finally {
        downloading = download.disabled = false;
      }
    });
    forget.addEventListener('click', async () => {
      if (busy) return;
      try {
        await stored('delete', undefined, privateArchiveKey);
        activeKey = null;
        downloadStatus.textContent = '';
        show(null);
      }
      catch { status.textContent = 'This browser could not forget the private connection.'; }
    });
  }

  function directory() {
    return directoryRequest ??= (globalThis.MarketData?.request||root.fetch)(asset('data/company-fundamentals-listings.json?v=1'))
      .then(response => {
        if (!response.ok) throw new Error('The listing index is unavailable.');
        return response.json();
      })
      .catch(error => { directoryRequest = null; throw error; });
  }

  function section(item, { label = '', research = true, compareYears = false } = {}) {
    if (!item) return '';
    const source = typeof item === 'string' ? { ticker: item } : item;
    const pick = [...fields, 'aliases', 'currency', 'exchangeMic', 'mic', 'asset_type',
      'instrumentType', 'identityStatus', 'currentEligible', 'name'];
    const identity = Object.fromEntries(pick.filter(key => source[key] !== undefined).map(key => [key, source[key]]));
    return '<market-fundamentals data-identity="' + esc(JSON.stringify(identity)) + '" data-label="'
      + esc(label) + '"' + (research ? ' data-bos-research' : '')
      + (compareYears ? ' data-compare-years' : '') + '></market-fundamentals>';
  }

  function unit(label, report, values = []) {
    if (/per share|\b(?:EPS|DPS)\b/i.test(label)) return { scale: 1, text: 'per share' };
    if (report.compact) {
      const scale = figures.scaleFor(values);
      const marker = figures.unit(scale);
      const qualifier = /shares outstanding|weighted average shares/i.test(label) ? 'shares' : report.currency;
      return { scale, text: [qualifier, marker].filter(Boolean).join(' ') };
    }
    if (/shares outstanding|weighted average shares/i.test(label)) return { scale: 1e6, text: 'million shares' };
    return { scale: 1e6, text: report.currency ? report.currency + ' millions' : 'Millions of reported units' };
  }

  const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
  const perShareNumber = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 6 });
  const valueText = (value, scale) => value === null ? '—' : number.format(value / scale);
  const reportValue = (value, scale, report) => report.compact ? figures.amount(value, scale) : valueText(value, scale);

  function periods(report) {
    const rank = label => {
      if (label === 'TTM') return Infinity;
      return label.startsWith('Q') ? Number(label.slice(3)) * 4 + Number(label[1]) : Number(label) * 4;
    };
    return report.periods.map((label, index) => ({ label, index }))
      .sort((left, right) => rank(right.label) - rank(left.label));
  }

  function statementHierarchy(rows) {
    const parents = [];
    return rows.map(([depth, label, values], index) => {
      while (parents.length && parents.at(-1).depth >= depth) parents.pop();
      const parent = parents.at(-1)?.index;
      const heading = /^(?:section|income statement|balance sheet|cash flow)$/i.test(label) && !values.some(Number.isFinite);
      const expandable = rows[index + 1]?.[0] > depth && !heading;
      if (expandable) parents.push({depth, index});
      return {parent, expandable};
    });
  }

  function tableControls(hasGroups) {
    return '<div class="fund-table-controls">'
      + (hasGroups ? '<button type="button" data-fund-all>Expand all details</button>' : '')
      + '<label>Table height <input type="range" min="260" max="1200" step="20" value="560" data-fund-height>'
      + '<output>560 px</output></label>'
      + '<button type="button" data-fund-fit aria-pressed="false">Fit height</button></div>';
  }

  const keyStatementTotals = new Set([
    'total revenue', 'revenue', 'gross profit', 'total operating profit/loss',
    'operating income', 'net income', 'net income after non-controlling/minority interests',
    'total assets', 'total liabilities', 'total equity',
    'cash flow from operating activities, indirect', 'cash flow from/used in operating activities, direct',
    'cash and cash equivalents, end of period',
  ]);

  function table(report, layout, grouped = false, quarterly = false, explorer) {
    const columns = report.filings
      ? report.periods.map((label, index) => ({ label, index }))
      : periods(report);
    const outline = grouped ? statementHierarchy(report.rows) : [];
    const controls = grouped ? tableControls(outline.some(row => row.expandable)) : '';
    const growthRows = new Map();
    if (report.compact && quarterly && layout === 'income') {
      for (const [label, pattern] of [['Revenue', figures.revenue], ['Net income', figures.netIncome]]) {
        const index = report.rows.findIndex(([, name, values]) => pattern.test(name) && values.some(Number.isFinite));
        if (index >= 0) growthRows.set(index, { label, changes: figures.quarterChanges(report.periods, report.rows[index][2]) });
      }
    }
    return controls + '<div class="fund-table-wrap" role="region" aria-label="Financial statement table" tabindex="0"'
      + (grouped ? ' data-fund-resizable' : '') + '><table class="fund-table"'
      + (layout ? ' data-tc-layout="annual-statement-' + esc(layout) + '" data-tc-fixed-rows' : '')
      + ' style="--fund-periods:' + columns.length + '">'
      + '<thead><tr><th scope="col">' + (explorer?.head('Line item') ?? 'Reported line item') + '</th>'
      + columns.map(({ label, index }) => {
        const heading = explorer?.head(label, index) ?? (esc(label) + (report.filings?.[index]?.end
          ? '<small class="fund-filing-date">' + esc(report.filings[index].end) + '</small>' : ''));
        return '<th scope="col" data-table-kind="mixed"' + (label === 'TTM' ? ' class="fund-ttm"' : '') + '>' + heading + '</th>';
      }).join('') + '</tr></thead><tbody>'
      + report.rows.map(([depth, label, values], index) => {
        const parent = report.rows[index + 1]?.[0] > depth;
        const rowClass = depth === 0 ? 'fund-group' : parent || /^(?:Total|Net)\b/.test(label) ? 'fund-subtotal' : '';
        const rowUnit = report.units?.[index];
        const { scale, text } = rowUnit === 'shares' ? { scale: 1e6, text: 'million shares' }
          : rowUnit === 'per share' ? { scale: 1, text: 'per share' }
          : rowUnit ? { scale: 1e6, text: rowUnit + ' millions' } : unit(label, report, values);
        const available = values.some(Number.isFinite);
        const keyTotal = available && keyStatementTotals.has(label.toLowerCase());
        const entry = outline[index];
        const toggle = entry?.expandable ? '<button type="button" class="fund-row-toggle" data-fund-toggle aria-expanded="false" aria-label="Details for '
          + esc(label) + '"></button>' : '';
        const labelHtml = available && !report.historical
          ? '<button type="button" data-fund-row="' + index + '" title="Chart ' + esc(label) + '">' + esc(label) + '</button>'
          : explorer?.name(label, index) ?? esc(label);
        const treeAttrs = entry ? ' data-fund-index="' + index + '"'
          + (entry.parent == null ? '' : ' data-fund-parent="' + entry.parent + '" hidden') : '';
        const metric = '<tr class="' + rowClass + '" style="--fund-depth:' + Math.min(depth, 5) + '"'
          + (keyTotal ? ' data-fund-key-total' : '') + (explorer?.rowAttributes(index, entry?.expandable) || '') + treeAttrs + '>'
          + '<th scope="row">' + (toggle ? '<div class="fund-line-label">' + toggle + '<span>' + labelHtml + '</span></div>' : labelHtml)
          + (!explorer && (report.compact || report.units?.[index]) && available ? '<small class="fund-display-unit">' + esc(text) + '</small>' : '')
          + '</th>' + columns.map(({ index: column, label: period }) => {
            const value = values[column];
            const classes = [period === 'TTM' ? 'fund-ttm' : '', value === null ? 'fund-missing' : value < 0 ? 'fund-negative' : ''];
            const display = explorer?.cell(value, index, column)
              ?? esc(rowUnit === 'per share' && value !== null ? perShareNumber.format(value) : reportValue(value, scale, report));
            return '<td class="' + classes.join(' ') + '"' + (value === null ? ' aria-label="Unavailable"' :
              (explorer ? '' : ' title="' + esc(value) + '"') + (report.compact ? ' data-tc-value="' + esc(value) + '"' : ''))
              + '>' + display + '</td>';
          }).join('') + '</tr>';
        const growth = growthRows.get(index);
        if (!growth) return metric;
        const growthAttrs = grouped ? ' data-fund-index="qoq-' + index + '"'
          + (entry?.parent == null ? '' : ' data-fund-parent="' + entry.parent + '" hidden') : '';
        return metric + '<tr class="fund-growth" style="--fund-depth:' + Math.min(depth + 1, 5) + '"' + growthAttrs + '>'
          + '<th scope="row">' + esc(growth.label) + ' QoQ</th>'
          + columns.map(({ index: column, label: period }) => {
            const change = growth.changes[column];
            if (change === null) return '<td class="fund-missing' + (period === 'TTM' ? ' fund-ttm' : '') + '" aria-label="Unavailable">—</td>';
            return '<td class="fund-change-value" data-direction="' + figures.direction(change)
              + '" data-tc-value="' + esc(change) + '">' + esc(figures.changeText(change)) + '</td>';
          }).join('') + '</tr>';
      }).join('') + '</tbody>' + (report.filings ? '<tfoot><tr><th scope="row">Source</th>'
        + report.filings.map(filing => {
          if (!filing?.url?.startsWith('https://')) return '<td>—</td>';
          return '<td><a href="' + esc(filing.url) + '" target="_blank" rel="noopener noreferrer"'
            + ' aria-label="' + esc(filing.label + ' ' + filing.form) + '">' + esc(filing.form) + '</a>'
            + (filing.filed ? '<small>' + esc(filing.filed) + '</small>' : '')
            + (filing.basis ? '<small>' + esc(filing.basis) + '</small>' : '') + '</td>';
        }).join('') + '</tr></tfoot>' : '') + '</table></div>';
  }

  function chart(report, index) {
    const [, label, values] = report.rows[index];
    const series = periods(report).filter(p => p.label !== 'TTM').reverse();
    const available = series.map(p => values[p.index]).filter(Number.isFinite);
    const { scale, text } = unit(label, report, values);
    if (!available.length) return '<p class="fund-note">No reported periods for this line.</p>';
    const min = Math.min(0, ...available);
    const max = Math.max(0, ...available);
    const range = max - min || 1;
    const baseline = -min / range * 100;
    return '<figure class="fund-chart"><figcaption><strong>' + esc(label) + '</strong><span>' + esc(text) + '</span></figcaption>'
      + '<div class="fund-plot' + (series.some(period => period.label.startsWith('Q')) ? ' fund-quarter-plot' : '')
      + '" style="--fund-zero:' + baseline.toFixed(4) + '%">'
      + series.map(({ index: column, label: year }) => {
        const value = values[column];
        const height = Math.abs(value ?? 0) / range * 100;
        const offset = value < 0 ? baseline - height : baseline;
        const full = year + ' · ' + (value === null ? 'Unavailable' : reportValue(value, scale, report) + ' ' + text);
        return '<div class="fund-year" title="' + esc(full) + '" aria-label="' + esc(full) + '" role="img"><div>'
          + (value === null ? '<i class="fund-gap"></i>'
            : '<i class="' + (value < 0 ? 'fund-down' : '') + '" style="--fund-offset:' + offset.toFixed(4)
              + '%;--fund-size:' + height.toFixed(4) + '%"></i>') + '</div><span>' + esc(year) + '</span></div>';
      }).join('') + '</div></figure>';
  }

  function readResearch() {
    return researchRequest ??= (globalThis.MarketData?.request||root.fetch)('data/stocks-beta2-research-briefs.json?v=20261121.3', {
      signal: AbortSignal.timeout(10000)
    }).then(async response => {
      if (!response.ok) throw new Error('The BOS research index is unavailable.');
      const data = await response.json();
      if (data.version !== 1 || !data.briefs) throw new Error('The BOS research index is invalid.');
      return data.briefs;
    }).catch(error => { researchRequest = null; throw error; });
  }

  function researchLink(brief) {
    if (!brief?.source) return '';
    try {
      const url = new URL(brief.source);
      if (url.origin !== 'https://productgroup.bankofsingapore.com' || url.username || url.password
          || !/^\/(?:apollo\/assets\/reports|equities_research)\/.*\.pdf$/i.test(url.pathname)) return '';
      return url.href;
    } catch { return ''; }
  }

  const bar = (label, amount, colour, start = 0) => ({ label, amount, colour, start });
  const lane = (label, amount, colour) => ({ label, amount, bars: [bar(label, amount, colour)] });

  function reconciles(total, ...parts) {
    return [total, ...parts].every(Number.isFinite)
      && Math.abs(total - parts.reduce((sum, part) => sum + part, 0)) <= Math.max(1, Math.abs(total) * 1e-10);
  }

  function breakdown(report, key, index, { stack = true, splitAssets = true, waterfall = true, fixedColour = false } = {}) {
    const get = (...labels) => {
      for (const label of labels) {
        const row = report.rows.find(([, name, values]) => name === label && Number.isFinite(values[index]));
        if (row) return row[2][index];
      }
      return null;
    };
    if (key === 'balance') {
      const assets = get('Total Assets');
      const liabilities = get('Total Liabilities');
      const equity = get('Total Equity');
      const current = get('Total Current Assets');
      const nonCurrent = get('Total Non-Current Assets', 'Total Noncurrent Assets');
      const assetLane = lane('Total assets', assets, 'blue');
      if (splitAssets && current >= 0 && nonCurrent >= 0 && reconciles(assets, current, nonCurrent)) {
        assetLane.bars = [bar('Current assets', current, 'blue'), bar('Non-current assets', nonCurrent, 'purple', current)];
      }
      if (stack && liabilities >= 0 && equity >= 0 && reconciles(assets, liabilities, equity)) {
        return { kind: 'stacked', title: 'Assets and how they are funded', lanes: [assetLane, {
          label: 'Liabilities + equity', amount: liabilities + equity,
          bars: [bar('Liabilities', liabilities, 'amber'), bar('Equity', equity, 'teal', liabilities)]
        }] };
      }
      return {
        title: 'Reported balance sheet totals',
        note: 'Separate bars show the reported totals when a funding stack would hide a negative balance or require an unverified amount.',
        lanes: [assetLane, lane('Liabilities', liabilities, 'amber'), lane('Equity', equity, 'teal')]
      };
    }
    if (key === 'cash') {
      return {
        title: 'Cash inflows and outflows by activity',
        lanes: [
          lane('Operating', get('Cash Flow from Operating Activities, Indirect', 'Cash Flow from/Used in Operating Activities, Direct'), 'teal'),
          lane('Investing', get('Cash Flow from Investing Activities'), 'purple'),
          lane('Financing', get('Cash Flow from Financing Activities'), 'amber')
        ]
      };
    }
    const pretax = get('Pretax Income');
    const tax = get('Provision for Income Tax');
    const net = get('Net Income from Continuing Operations');
    const afterTaxEquity = get('Earnings from Equity Interest, Post-Tax');
    const totalNet = get('Net Income after Non-Controlling/Minority Interests');
    const taxRow = lane('Income tax', tax, !fixedColour && tax > 0 ? 'teal' : 'rose');
    const netRow = lane('Net income from continuing operations', net, 'blue');
    const lanes = [lane('Pretax income', pretax, 'blue'), taxRow];
    const equityBridge = !reconciles(net, pretax, tax) && reconciles(net, pretax, tax, afterTaxEquity);
    if (waterfall && (reconciles(net, pretax, tax) || equityBridge)) {
      taxRow.bars[0].start = pretax;
      if (equityBridge) lanes.push({
        label: 'Post-tax equity income', amount: afterTaxEquity,
        bars: [bar('Post-tax equity income', afterTaxEquity, 'purple', pretax + tax)]
      });
      return { kind: 'waterfall', title: 'From pretax income to continuing net income', lanes: [...lanes, netRow] };
    }
    return {
      title: 'Reported income and tax',
      note: 'A waterfall needs reported steps that add up to the reported total. These bars show each available amount separately.',
      lanes: [...lanes, netRow, lane('Net income attributable to parent', totalNet, 'teal')]
    };
  }

  function barScale(bars) {
    const bounds = bars.flatMap(segment => [segment.start, segment.start + segment.amount]);
    const low = Math.min(0, ...bounds);
    const high = Math.max(0, ...bounds);
    const range = high - low || 1;
    const position = value => ((value - low) / range * 100).toFixed(4) + '%';
    const percent = value => (value / range * 100).toFixed(4) + '%';
    return { low, high, position, percent, zero: -low / range };
  }

  function barTrack(bars, { position, percent }) {
    return '<div class="fund-track" aria-hidden="true">' + bars.filter(segment => Number.isFinite(segment.amount)).map(segment =>
      '<i data-colour="' + segment.colour + '" style="--fund-start:'
      + position(segment.start + Math.min(0, segment.amount)) + ';--fund-extent:' + percent(Math.abs(segment.amount)) + '"></i>'
    ).join('') + '</div>';
  }

  function breakdownPlot(report, view) {
    const bars = view.lanes.flatMap(row => row.bars).filter(segment => Number.isFinite(segment.amount));
    if (!bars.length) return '<p class="fund-note">No reported values for the summary chart in this period.</p>';
    const scale = barScale(bars);
    const { low, high, position, zero } = scale;
    const displayScale = report.compact ? figures.scaleFor([low, high]) : 1e6;
    const label = value => reportValue(value, displayScale, report);
    const ticks = low === high ? [0] : [low, ...(zero >= .15 && zero <= .85 ? [0] : []), high];
    const units = report.compact ? [report.currency, figures.unit(displayScale)].filter(Boolean).join(' ')
      : report.currency ? report.currency + ' millions' : 'Millions of reported units';
    return '<figure class="fund-breakdown-figure" style="--fund-baseline:' + position(0) + '">'
      + '<figcaption><strong>' + esc(view.title) + '</strong><span>' + esc(units) + '</span></figcaption>'
      + view.lanes.map(row => '<div class="fund-bar-row"><div class="fund-bar-label"><span>' + esc(row.label)
        + '</span><b>' + (Number.isFinite(row.amount) ? esc(label(row.amount)) : 'Unavailable') + '</b></div>'
        + barTrack(row.bars, scale)
        + (row.bars.length > 1 ? '<ul class="fund-bar-key">' + row.bars.map(segment =>
          '<li><i data-colour="' + segment.colour + '" aria-hidden="true"></i>' + esc(segment.label)
          + ' <b>' + esc(label(segment.amount)) + '</b></li>'
        ).join('') + '</ul>' : '') + '</div>').join('')
      + '<div class="fund-bar-axis" aria-hidden="true">' + ticks.map(value =>
        '<span style="--fund-tick:' + position(value) + '">' + esc(label(value)) + '</span>'
      ).join('') + '</div>'
      + (view.note ? '<p class="fund-note">' + esc(view.note) + '</p>' : '') + '</figure>';
  }

  const signedChange = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

  function changeLabel(series, displayScale = 1e6, compact = false) {
    const reported = series.filter(({ amount }) => Number.isFinite(amount));
    if (reported.length < 2) return '<span class="fund-missing" aria-label="Two reported periods needed">—</span>';
    const oldest = reported[0], latest = reported.at(-1);
    const amount = latest.amount - oldest.amount;
    const change = amount / displayScale;
    const direction = change > 0 ? 'increase' : change < 0 ? 'decrease' : 'flat';
    const label = compact ? (change > 0 ? '+' : change < 0 ? '−' : '') + figures.amount(Math.abs(amount), displayScale)
      : change && Math.abs(change) < .005 ? (change > 0 ? '+' : '−') + '<0.01' : signedChange.format(change);
    return '<span class="fund-change-value" data-direction="' + direction + '" title="'
      + esc(latest.year) + ' minus ' + esc(oldest.year) + '">' + esc(label) + '</span>';
  }

  function comparisonPlot(report, key, views, quarterly) {
    const period = quarterly ? 'quarter' : 'year';
    const years = views.slice(0, 5).reverse();
    if (!years.length) return '';
    const available = years.filter(({ view }) => view.lanes.some(row => Number.isFinite(row.amount)));
    const options = {
      stack: available.every(({ view }) => view.kind === 'stacked'),
      splitAssets: available.every(({ view }) => view.lanes[0].bars.length > 1),
      waterfall: available.every(({ view }) => view.kind === 'waterfall'),
      fixedColour: true
    };
    const panels = years.map(({ label, index, view }) => ({
      label: quarterly ? label : 'FY ' + label,
      view: breakdown(report, key, index, options),
      available: view.lanes.some(row => Number.isFinite(row.amount))
    }));
    const reference = panels.find(panel => panel.available)?.view;
    if (!reference) return '<div class="fund-comparison"><p class="fund-note">No reported values in these fiscal ' + period + 's.</p></div>';
    const rows = new Set(panels.filter(panel => panel.available).flatMap(({ view }) => view.lanes.map(row => row.label)));
    // The optional post-tax step belongs before the continuing-income total in every waterfall.
    if (options.waterfall && rows.has('Post-tax equity income')) {
      rows.delete('Net income from continuing operations');
      rows.add('Net income from continuing operations');
    }
    const bars = panels.filter(panel => panel.available).flatMap(({ view }) =>
      view.lanes.flatMap(row => row.bars).filter(segment => Number.isFinite(segment.amount)));
    const scale = barScale(bars);
    const displayScale = report.compact ? figures.scaleFor([scale.low, scale.high]) : 1e6;
    const units = report.compact ? [report.currency, figures.unit(displayScale)].filter(Boolean).join(' ')
      : report.currency ? report.currency + ' millions' : 'Millions of reported units';
    const numberLabel = amount => esc(reportValue(amount, displayScale, report));
    const legend = [...new Map(bars.map(segment => [segment.label, segment.colour]))];
    return '<figure class="fund-breakdown fund-comparison" style="--fund-baseline:' + scale.position(0) + '">'
      + '<figcaption><strong>' + esc(reference.title) + '</strong>'
      + '<span>' + esc(units) + ' · Shared scale ' + numberLabel(scale.low) + ' to ' + numberLabel(scale.high) + '</span></figcaption>'
      + '<ul class="fund-bar-key">' + legend.map(([label, colour]) => '<li><i data-colour="' + colour
        + '" aria-hidden="true"></i>' + esc(label) + '</li>').join('') + '</ul>'
      + '<div class="fund-compare-scroll" role="region" aria-label="Fiscal-' + period + ' comparison" tabindex="0">'
      + '<table class="fund-compare-table" data-table-controls="off" style="--fund-year-count:' + panels.length + '">'
      + '<thead><tr><th scope="col">Reported line item</th>'
      + panels.map(panel => '<th scope="col">' + esc(panel.label) + '</th>').join('')
      + '<th scope="col" class="fund-change">5-' + period + ' change</th></tr></thead><tbody>'
      + [...rows].map(label => {
        const series = panels.map(({ label: year, view, available }) => ({
          year, row: available ? view.lanes.find(candidate => candidate.label === label) : undefined
        }));
        const cells = series.map(({ row }) => {
          if (!Number.isFinite(row?.amount)) return '<td class="fund-missing" aria-label="Unavailable">—</td>';
          return '<td><b>' + numberLabel(row.amount) + '</b>' + barTrack(row.bars, scale)
            + (row.bars.length > 1 ? '<small>' + row.bars.map(segment =>
              '<span title="' + esc(segment.label) + '"><i data-colour="' + segment.colour + '" aria-hidden="true"></i>'
              + '<span class="fund-visually-hidden">' + esc(segment.label) + ' </span>' + numberLabel(segment.amount) + '</span>'
            ).join('') + '</small>' : '') + '</td>';
        }).join('');
        const total = changeLabel(series.map(({ year, row }) => ({ year, amount: row?.amount })), displayScale, report.compact);
        const parts = series.find(({ row }) => row?.bars.length > 1)?.row.bars;
        const components = parts ? '<small>' + parts.map(part => (
          '<span><i data-colour="' + part.colour + '" aria-hidden="true"></i>'
          + '<span class="fund-visually-hidden">' + esc(part.label) + ' </span>'
          + changeLabel(series.map(({ year, row }) => ({
            year, amount: row?.bars.find(segment => segment.label === part.label)?.amount
          })), displayScale, report.compact) + '</span>'
        )).join('') + '</small>' : '';
        return '<tr><th scope="row">' + esc(label) + '</th>' + cells
          + '<td class="fund-change"><b>' + total + '</b>' + components + '</td></tr>';
      }).join('')
      + '</tbody></table></div>'
      + '<p class="fund-note">Change is the latest minus the oldest reported value in these fiscal ' + period + 's.</p>'
      + (reference.note ? '<p class="fund-note">' + esc(reference.note) + '</p>' : '') + '</figure>';
  }

  function reportContent(company, key, id, compareYears = false, grouped = false, quarterly = false, compact = false) {
    const original = quarterly ? company.quarterly?.[key] : company.statements?.[key];
    if (!original) return { html: '<p class="fund-note">This statement has no '
      + (quarterly ? 'quarterly' : 'annual') + ' figures available.</p>' };
    const core = quarterly ? company.coreQuarter : null;
    // TSMC's audited FY2025 filings reconcile to the export totals in Taiwan dollars.
    // The provider's field mirrors the listing currency for several other cross-listings.
    const report = { ...original, currency: core ? original.currency : id === 'TSM US' ? 'TWD' : '', compact };
    const filingNote = core ? '<p class="fund-note"><b>' + esc(core.periodLabel) + '</b> · '
      + '<a href="' + esc(core.source) + '" target="_blank" rel="noopener noreferrer">' + esc(core.kind) + '</a>'
      + (core.kind === 'Morningstar' ? '' : ' · Published ' + esc(core.asOf || 'date unavailable'))
      + '. This period uses figures from the linked source where available. The table also shows figures from the statement history.</p>' : '';
    const currentCash = core?.observation;
    const filingCash = key === 'cash' && currentCash?.span === 'quarter' && Number.isFinite(core.values.operatingCashFlow);
    const ytdCash = currentCash?.ytd?.operatingCashFlow;
    const reconciled = filingCash && currentCash.reconciledFields?.values?.includes('operatingCashFlow')
      && /^https:\/\//i.test(currentCash.reconciledSource);
    const cashBasis = filingCash ? '<p class="fund-note">Latest operating cash flow covers the standalone quarter.'
      + (currentCash.quarter > 1 && Number.isFinite(ytdCash) ? ' Filed year-to-date operating cash flow was '
        + esc(original.currency + ' ' + number.format(ytdCash) + 'm') + '.' : '')
      + (reconciled ? ' <a href="' + esc(currentCash.reconciledSource)
        + '" target="_blank" rel="noopener noreferrer">Quarter figure reconciled with Morningstar</a>.' : '')
      + '</p>' : '';
    const options = report.rows.map((row, index) => ({ row, index })).filter(({ row }) => row[2].some(Number.isFinite));
    const selected = options.find(({ row }) => initialSeries[key].test(row[1])) || options[0];
    const title = key === 'income' ? 'Income statement · ' : '';
    const scale = report.currency ? report.currency + ' millions' : 'millions of reported units';
    const years = periods(report).filter(period => period.label !== 'TTM');
    const views = years.map(period => ({ ...period, view: breakdown(report, key, period.index) }));
    const latest = views.find(period => period.view.lanes.some(row => Number.isFinite(row.amount))) || views[0];
    const summary = latest ? '<div class="fund-breakdown fund-single-year"><label>Fiscal '
      + (quarterly ? 'quarter' : 'year') + ' <select data-fund-year>'
      + views.map(period => '<option value="' + period.index + '"' + (period === latest ? ' selected' : '')
        + '>' + esc(period.label) + '</option>').join('')
      + '</select></label><div data-fund-breakdown>' + breakdownPlot(report, latest.view) + '</div></div>' : '';
    const chartPanel = selected ? '<details class="fund-line-chart"><summary>Chart a line item</summary>'
      + '<label class="fund-chart-select">Line item <select data-fund-series>' + options.map(({ row, index }) => (
        '<option value="' + index + '"' + (index === selected.index ? ' selected' : '') + '>' + esc(row[1]) + '</option>'
      )).join('') + '</select></label><div data-fund-chart>' + chart(report, selected.index) + '</div></details>' : '';
    return {
      report,
      html: filingNote + '<p class="fund-note">' + title + (quarterly ? 'Quarterly' : 'Annual') + ' · As Originally Reported · Fiscal year ends ' + esc(report.fiscalEnd)
        + (compact ? ". M = millions · '000 = thousands. Each line uses a consistent unit. "
          : '. Amounts in ' + esc(scale) + ', with shares in millions and per-share figures as reported. ')
        + (core ? 'Reporting currency: ' : 'Export currency field: ') + esc(original.currency) + '.'
        + (report.periods.includes('TTM') ? ' TTM is trailing 12 months.' : '') + '</p>'
        + summary + (compareYears ? comparisonPlot(report, key, views, quarterly) : '') + chartPanel
        + (compact && quarterly && key === 'income'
          ? '<p class="fund-note">Quarter-over-quarter (QoQ) compares adjacent fiscal quarters using the absolute prior-quarter amount. A dash marks a missing figure or zero comparison base.</p>' : '')
        + table(report, key, grouped, quarterly) + '<p class="fund-note">'
        + ((quarterly ? company.quarterlyCapturedAt : company.capturedAt?.slice(0, 10))
          ? 'Statement history captured ' + esc(quarterly ? company.quarterlyCapturedAt : company.capturedAt.slice(0, 10)) + ' (SGT). '
          : '')
        + 'Dashes mark unavailable values.</p>' + cashBasis
    };
  }

  function bindTableControls(body) {
    const area = body.querySelector('[data-fund-resizable]');
    if (!area) return;
    const rows = [...area.querySelectorAll('[data-fund-index]')];
    const toggles = [...area.querySelectorAll('[data-fund-toggle]')];
    const all = body.querySelector('[data-fund-all]');
    const height = body.querySelector('[data-fund-height]');
    const fit = body.querySelector('[data-fund-fit]');
    const sizeLabel = body.querySelector('.fund-table-controls output');
    const expanded = button => button.getAttribute('aria-expanded') === 'true';

    const search = body.querySelector('[data-fund-search]');
    function syncRows() {
      const term = search?.value.trim().toLowerCase();
      if (term) {
        const parents = new Map(rows.map(row => [row.dataset.fundIndex, row.dataset.fundParent]));
        const included = new Set();
        for (const row of rows) {
          if (!row.querySelector('th').textContent.toLowerCase().includes(term)) continue;
          for (let index = row.dataset.fundIndex; index != null; index = parents.get(index)) included.add(index);
        }
        rows.forEach(row => { row.hidden = !included.has(row.dataset.fundIndex); });
        body.querySelector('[data-fund-search-empty]').hidden = included.size > 0;
        return;
      }
      if (search) body.querySelector('[data-fund-search-empty]').hidden = true;
      const open = new Set();
      for (const row of rows) {
        const {fundParent, fundIndex} = row.dataset;
        const hidden = fundParent != null && !open.has(fundParent);
        if (row.hidden !== hidden) row.hidden = hidden;
        const toggle = row.querySelector('[data-fund-toggle]');
        if (!hidden && toggle && expanded(toggle)) open.add(fundIndex);
      }
      if (all) all.textContent = toggles.every(expanded) ? 'Collapse all details' : 'Expand all details';
    }
    area.addEventListener('click', event => {
      const button = event.target.closest('[data-fund-toggle]');
      if (!button) return;
      button.setAttribute('aria-expanded', String(!expanded(button)));
      syncRows();
    });
    function setAll(show) {
      toggles.forEach(toggle => toggle.setAttribute('aria-expanded', String(show)));
      syncRows();
    }
    search?.addEventListener('input', syncRows);
    all?.addEventListener('click', () => {
      if (search) search.value = '';
      setAll(!toggles.every(expanded));
    });
    area.addEventListener('fund-set-details', event => setAll(event.detail === true));
    if (area.closest('[data-fund-expand-details]')) setAll(true);

    function syncHeight(fitted) {
      area.style.setProperty('--fund-table-height', height.value + 'px');
      area.toggleAttribute('data-fund-fit-height', fitted);
      fit.setAttribute('aria-pressed', String(fitted));
      sizeLabel.textContent = fitted ? 'Fitted' : height.value + ' px';
    }
    height.addEventListener('input', () => syncHeight(false));
    fit.addEventListener('click', () => syncHeight(fit.getAttribute('aria-pressed') !== 'true'));
  }

  const statementRequests = new WeakMap();

  async function paintStatement(disclosure, id, force = false) {
    const body = disclosure.querySelector('[data-fund-body]');
    const display = disclosure.closest('market-fundamentals')?.dataset.statementFrequency || frequency;
    const quarterly = display === 'quarterly';
    const pending = Symbol();
    statementRequests.set(disclosure, pending);
    if (!publicStatements || (quarterly && !root.SharesQuarterlyCore?.data) || force) {
      body.innerHTML = '<p class="fund-note" role="status">Loading financial statements…</p>';
    }
    const [bundle, current] = await Promise.all([
      readPublic(force).catch(async () => { await load().catch(() => {}); return publicStatements ?? memory; }),
      quarterly ? quarterlyFeed(force) : null
    ]);
    if (!disclosure.isConnected || statementRequests.get(disclosure) !== pending) return;
    if (!disclosure.open) { body.replaceChildren(); return; }
    const company = quarterly ? statementCompany(bundle, id, current) : bundle?.companies?.[id];
    if (!company || (quarterly && !company.quarterly)) {
      body.innerHTML = publicState === 'ready' ? '<p class="fund-note">No statements available for this listing and period.</p>'
        : '<p class="fund-note" role="status">Public statements could not load.</p><button type="button">Retry statements</button>';
      body.querySelector('button')?.addEventListener('click', () => paintStatementAfterRetry(disclosure, id));
      return;
    }
    const key = disclosure.dataset.fundStatement;
    const { html, report } = reportContent(company, key, id,
      !!disclosure.closest('[data-compare-years]'), !!disclosure.closest('[data-fund-grouped]'), quarterly,
      !!disclosure.closest('[data-compact-statement-figures]'));
    body.innerHTML = html;
    bindTableControls(body);
    const year = body.querySelector('[data-fund-year]');
    year?.addEventListener('change', () => {
      const result = breakdown(report, key, Number(year.value));
      body.querySelector('[data-fund-breakdown]').innerHTML = breakdownPlot(report, result);
    });
    const select = body.querySelector('[data-fund-series]');
    if (!select) return;
    const plot = body.querySelector('[data-fund-chart]');
    const draw = () => { plot.innerHTML = chart(report, Number(select.value)); };
    select.addEventListener('change', draw);
    body.querySelector('.fund-table').addEventListener('click', event => {
      const button = event.target.closest('[data-fund-row]');
      if (!button) return;
      select.value = button.dataset.fundRow;
      select.closest('details').open = true;
      draw();
      select.focus();
    });
  }

  function paintStatementAfterRetry(disclosure, id) {
    paintStatement(disclosure, id, true).then(updateImportPanels, () => {});
  }

  function rowsFor([id, mic, symbol], research, label) {
    const source = 'https://www.morningstar.com/stocks/' + mic.toLowerCase() + '/'
      + encodeURIComponent(symbol.toLowerCase()) + '/financials';
    return '<section class="fund-inline" data-no-ticker-links>'
      + (label ? '<h4 class="fund-card-heading">' + esc(label) + '</h4>' : '')
      + '<div data-fund-core></div>'
      + '<market-statement-history data-listing="' + esc(id) + '"></market-statement-history>'
      + (!doc?.querySelector('[data-fund-frequency]') ? '<div class="fund-period-control" role="group" aria-label="Statement period">'
        + '<button type="button" data-fund-period="quarterly" aria-pressed="true">Quarterly</button>'
        + '<button type="button" data-fund-period="annual" aria-pressed="false">Annual</button></div>' : '')
      + (research ? '<details class="fund-research"><summary>BOS Equity Research</summary>'
        + '<p class="fund-note" data-fund-research>Loading the listing’s equity research…</p></details>' : '')
      + Object.entries(types).map(([key, title]) => '<details class="fund-statement" data-fund-statement="' + key
        + '"><summary>' + title + '</summary><div class="fund-statement-body" data-fund-body></div></details>').join('')
      + '<p class="fund-source"><a href="' + esc(source) + '" target="_blank" rel="noopener noreferrer">Morningstar Financials</a></p></section>';
  }

  // The SI exporter and statement panels use the same exact listing and public feed.
  async function snapshot(item) {
    const listings = await directory();
    const listing = findListing(item, listings);
    if (!listing) return null;
    const [bundle, briefs, current] = await Promise.all([
      readPublic().catch(async () => { await load().catch(() => {}); return publicStatements ?? memory; }),
      readResearch().catch(() => ({})), quarterlyFeed()
    ]);
    const [id, mic, symbol] = listing;
    return { id, mic, symbol, company: statementCompany(bundle, id, current),
      research: briefs[id] || null,
      statementsUrl: 'https://notwins.github.io/market-intelligence-hub/stocks-beta2.html?ticker='
        + encodeURIComponent(id) + '&research=1',
      financialsUrl: 'https://www.morningstar.com/stocks/' + mic.toLowerCase() + '/'
        + encodeURIComponent(symbol.toLowerCase()) + '/financials' };
  }

  const historyServices = { directory, readPublic, table, bindTableControls };
  const api = { button: section, snapshot, refreshPublic: () => readPublic(true), findListing, unpack, unit, table, chart, researchLink, reportContent, rowsFor, breakdown, statementHierarchy };
  root.CompanyFundamentals = api;
  if (typeof module !== 'undefined') module.exports = api;
  if (!doc || !root.customElements) return;
  root.customElements.define('market-statement-history', class extends root.HTMLElement {
    static observedAttributes = ['data-listing'];
    connectedCallback() { this.reset(); }
    attributeChangedCallback() { if (this.isConnected && this.historyDetails) this.reset(); }

    reset() {
      const details = doc.createElement('details');
      details.className = 'fund-history';
      details.open = this.historyDetails?.open ?? this.hasAttribute('data-open');
      details.innerHTML = '<summary>Historical financial statements</summary><div class="fund-history-body"></div>';
      this.replaceChildren(details);
      this.historyDetails = details;
      const body = details.lastElementChild;
      let loaded = false;
      const open = async () => {
        if (!details.open || loaded) return;
        loaded = true;
        body.innerHTML = '<p class="fund-note" role="status">Loading filing history…</p>';
        try {
          const module = await loadHistory();
          if (!this.isConnected || this.historyDetails !== details) return;
          await module.mount(body, this.dataset.listing, historyServices);
        } catch {
          loaded = false;
          body.innerHTML = '<p class="fund-note" role="status">Historical statements could not load.</p><button type="button">Retry</button>';
          body.lastElementChild.addEventListener('click', open);
        }
      };
      details.addEventListener('toggle', open);
      open();
    }
  });
  const importPanel = doc.querySelector('[data-fund-import-panel]');
  if (importPanel) {
    const revealImport = () => {
      if (root.location.hash !== '#sb2-fundamentals-import') return;
      const options = importPanel.parentElement.closest('details');
      if (options) options.open = true;
      importPanel.open = true;
    };
    revealImport();
    root.addEventListener('hashchange', revealImport);
    bindImport(importPanel);
    bindPublic(importPanel.querySelector('[data-fund-public]'));
    const originals = importPanel.querySelector('[data-fund-originals]');
    if (originals) {
      const loadOriginals = () => {
        if (!originals.open) return;
        originals.removeEventListener('toggle', loadOriginals);
        bindOnline(originals.querySelector('[data-fund-online]'));
      };
      originals.addEventListener('toggle', loadOriginals);
      loadOriginals();
    } else bindOnline(importPanel.querySelector('[data-fund-online]'));
  }
  const frequencyControl = doc.querySelector('[data-fund-frequency]');
  if (frequencyControl) {
    try { if (root.localStorage.getItem(frequencyKey) === 'annual') frequency = 'annual'; } catch {}
    frequencyControl.value = frequency;
    frequencyControl.addEventListener('change', () => {
      frequency = frequencyControl.value === 'quarterly' ? 'quarterly' : 'annual';
      try { root.localStorage.setItem(frequencyKey, frequency); } catch {}
      doc.dispatchEvent(new Event('fundamentals-updated'));
    });
  }

  root.customElements.define('market-fundamentals', class extends root.HTMLElement {
    connectedCallback() {
      if (this.refresh) {
        doc.addEventListener('fundamentals-updated', this.refresh);
        this.refresh();
        return;
      }
      if (this.hasAttribute('data-fund-pending')) return;
      this.setAttribute('data-fund-pending', '');
      const item = JSON.parse(this.dataset.identity);
      directory().then(rows => {
        const match = findListing(item, rows);
        if (!this.isConnected) return;
        if (!match) {
          if (!/conflict|unresolved/i.test(item.identityStatus || '') &&
              (item.asset_type === 'equity' || !item.asset_type) &&
              (!item.instrumentType || /^(stock|equity)$/i.test(item.instrumentType))) {
            const history = doc.createElement('market-statement-history');
            history.dataset.listing = item.bbTicker || item.ticker || item.instrumentId || item.symbol || '';
            if (history.dataset.listing) this.replaceChildren(history);
          }
          return;
        }
        this.innerHTML = rowsFor(match, this.hasAttribute('data-bos-research'), this.dataset.label);
        const refresh = () => {
          const quarter = this.querySelector('[data-fund-core]');
          quarterlyFeed().then(bundle => {
            if (!this.isConnected || !bundle) return;
            const core = root.SharesQuarterlyCore;
            quarter.innerHTML = core.card(core.listing(bundle, match[0]));
          });
          for (const detail of this.querySelectorAll('[data-fund-statement][open]')) paintStatement(detail, match[0]);
          for (const detail of this.querySelectorAll('[data-fund-statement]:not([open])')) {
            detail.querySelector('[data-fund-body]').replaceChildren();
          }
        };
        this.addEventListener('toggle', event => {
          const detail = event.target;
          if (!detail.matches('[data-fund-statement]') || !detail.open || detail.querySelector('[data-fund-body]').childElementCount) return;
          paintStatement(detail, match[0]);
        }, true);
        this.addEventListener('click', event => {
          const control = event.target.closest('[data-fund-period]');
          if (!control || control.getAttribute('aria-pressed') === 'true') return;
          this.dataset.statementFrequency = control.dataset.fundPeriod;
          for (const button of this.querySelectorAll('[data-fund-period]'))
            button.setAttribute('aria-pressed', String(button === control));
          refresh();
        });
        this.refresh = refresh;
        refresh();
        doc.addEventListener('fundamentals-updated', refresh);
        this.dispatchEvent(new CustomEvent('fund-statements-ready', { bubbles: true }));
        const link = this.querySelector('[data-fund-research]');
        if (link) {
          const loadLink = async () => {
            try {
              const brief = (await readResearch())[match[0]];
              const url = researchLink(brief);
              if (!url) { link.textContent = 'No linked BOS equity research for this listing.'; return; }
              const summary = link.previousElementSibling;
              summary.textContent = 'BOS Equity Research · ' + brief.provider;
              link.innerHTML = esc(brief.date) + ' · <a href="' + esc(url)
                + '" target="_blank" rel="noopener noreferrer">Open research PDF</a>';
              link.parentElement.removeEventListener('toggle', retryLink);
            } catch { link.textContent = 'BOS equity research could not load. Reopen to retry.'; }
          };
          const retryLink = () => { if (link.parentElement.open) loadLink(); };
          link.parentElement.addEventListener('toggle', retryLink);
          loadLink();
        }
      }).catch(() => {}).finally(() => { this.removeAttribute('data-fund-pending'); });
    }

    disconnectedCallback() {
      if (this.refresh) doc.removeEventListener('fundamentals-updated', this.refresh);
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
