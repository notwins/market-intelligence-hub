(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const dayLabel = new Intl.DateTimeFormat('en-SG', {dateStyle: 'medium', timeZone: 'UTC'});
  const singaporeDay = new Intl.DateTimeFormat('sv-SE', {dateStyle: 'short', timeZone: 'Asia/Singapore'});
  const number = new Intl.NumberFormat('en-SG', {maximumFractionDigits: 6});
  const money = new Intl.NumberFormat('en-SG', {maximumFractionDigits: 2});
  const statusLabels = {active: 'Active', ko: 'KO confirmed', matured: 'Matured', closed: 'Closed early'};
  const issuers = {JPM: 'JPM structured note', OCBC: 'OCBC structured investment'};
  const idleMs = 10 * 60 * 1000;
  const refreshMs = 5 * 60 * 1000;
  const passphrase = byId('passphrase');
  const confirmation = byId('confirmation');
  const vaultForm = byId('vault-form');
  const tradeDialog = byId('trade-dialog');
  const tradeForm = byId('trade-form');
  const purchaseDialog = byId('purchase-dialog');
  const purchaseForm = byId('purchase-form');

  let db, envelope, session, selected, editingTrade, editingPurchase, idleTimer;
  let busy = false, dirty = false, refreshing = false, pricesChecked = false, generation = 0;
  let nvdaCloses, historyUnavailable = false, fullSchedule = false;

  function part(tag, value, className) {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function action(label, run, className = 'secondary') {
    const button = part('button', label, className);
    button.type = 'button';
    button.addEventListener('click', run);
    return button;
  }

  function message(id, text = '', failure = false) {
    const node = byId(id);
    node.textContent = text;
    node.classList.toggle('failure', failure);
  }

  const today = () => singaporeDay.format(new Date());
  const dateText = date => date ? dayLabel.format(new Date(date + 'T12:00:00Z')) : '—';
  const count = value => value === null ? '—' : number.format(value);
  const sharePrice = (value, currency) => currency + ' ' + number.format(value);
  const cash = (value, currency) => currency + ' ' + money.format(value);
  const barrier = (trade, name) => trade.basis === 'percent' ? trade.fixing * trade[name] / 100 : trade[name];
  const trades = () => session?.trades ?? [];
  const current = () => trades().find(trade => trade.id === selected);
  const priceFeed = window.MarketPrices;
  const dailySchedule = window.AccumulatorDailySchedule;
  const supportsSchedule = trade => trade?.symbol === 'NVDA' && trade.currency === 'USD';
  const recordedShares = trade => trade.purchases.reduce((sum, entry) => sum + entry.shares, 0);

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!window.crypto?.subtle || !window.indexedDB) return reject(new Error('Secure browser storage is unavailable.'));
      const request = indexedDB.open('mih-accumulator-actual-trades', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('vault');
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => reject(new Error('Browser storage is unavailable.'));
    });
  }

  function readEnvelope() {
    return new Promise((resolve, reject) => {
      const request = db.transaction('vault').objectStore('vault').get('trades');
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
    });
  }

  function writeEnvelope(next, expectedRevision) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('vault', 'readwrite');
      const store = transaction.objectStore('vault');
      const read = store.get('trades');
      let conflict = false;
      read.onsuccess = () => {
        if ((read.result?.revision ?? null) !== expectedRevision) {
          conflict = true;
          transaction.abort();
          return;
        }
        store.put(next, 'trades');
      };
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(new Error(conflict
        ? 'The vault changed in another tab. Reopen this page before saving again.'
        : 'Browser storage could not save the vault.'));
    });
  }

  async function deriveKey(secret, salt) {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000},
      material, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
  }

  async function seal(records, key, salt) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = new TextEncoder().encode(JSON.stringify(records));
    const ciphertext = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, bytes);
    return {version: 1, revision: crypto.randomUUID(), salt, iv, ciphertext};
  }

  async function unseal(saved, key) {
    if (saved.version !== 1) throw new Error('Unknown vault version.');
    const bytes = await crypto.subtle.decrypt({name: 'AES-GCM', iv: saved.iv}, key, saved.ciphertext);
    const records = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(records)) throw new Error('Invalid trade vault.');
    return records;
  }

  function showVaultPrompt() {
    byId('vault').hidden = false;
    byId('workspace').hidden = true;
    vaultForm.hidden = false;
    byId('confirm-field').hidden = !!envelope;
    confirmation.required = !envelope;
    passphrase.minLength = envelope ? 1 : 12;
    byId('vault-submit').textContent = envelope ? 'Unlock vault' : 'Create encrypted vault';
    message('vault-message', envelope ? 'Unlock to view and update your trades.' : 'Choose a passphrase of at least 12 characters to start.');
  }

  function resetIdle() {
    clearTimeout(idleTimer);
    if (session) idleTimer = setTimeout(() => {
      if (busy) resetIdle();
      else lock('Vault locked after inactivity.');
    }, idleMs);
  }

  function lock(reason, focus = true) {
    const hadDraft = dirty;
    generation++;
    session = selected = null;
    clearTimeout(idleTimer);
    for (const dialog of [tradeDialog, purchaseDialog]) {
      if (dialog.open) dialog.close();
    }
    tradeForm.reset();
    purchaseForm.reset();
    vaultForm.reset();
    byId('trade-list').replaceChildren();
    byId('trade-detail').replaceChildren();
    byId('trade-count').textContent = '';
    byId('nvda-total').textContent = '';
    byId('nvda-total').hidden = true;
    fullSchedule = false;
    for (const id of ['workspace-message', 'trade-message', 'purchase-message', 'price-note']) message(id);
    dirty = false;
    if (db) {
      showVaultPrompt();
      if (reason) message('vault-message', hadDraft ? reason + ' Unsaved edits were discarded.' : reason);
      if (focus) passphrase.focus();
    }
  }

  async function unlock(event) {
    event.preventDefault();
    if (busy || !db) return;
    const secret = passphrase.value;
    if (!envelope && secret !== confirmation.value) return message('vault-message', 'The passphrases do not match.', true);
    vaultForm.reset();
    const requestGeneration = generation;
    busy = byId('vault-submit').disabled = true;
    message('vault-message', 'Opening the encrypted vault…');
    try {
      // Read again so opening a second tab cannot replace an existing vault.
      const existing = await readEnvelope();
      const salt = existing?.salt ?? crypto.getRandomValues(new Uint8Array(16));
      const key = await deriveKey(secret, salt);
      let records = [];
      if (existing) {
        envelope = existing;
        try { records = await unseal(existing, key); }
        catch { throw new Error('Could not unlock this vault. Check your passphrase.'); }
      } else {
        if (requestGeneration !== generation) return;
        const next = await seal(records, key, salt);
        await writeEnvelope(next, null);
        envelope = next;
      }
      if (requestGeneration !== generation) return;
      session = {key, trades: records};
      selected = records[0]?.id;
      byId('vault').hidden = true;
      byId('workspace').hidden = false;
      render();
      resetIdle();
      byId('add-trade').focus();
      refreshPrices(false);
    } catch (error) {
      if (requestGeneration === generation) {
        showVaultPrompt();
        message('vault-message', error.message || 'The vault could not be opened.', true);
        passphrase.focus();
      }
    } finally {
      busy = byId('vault-submit').disabled = false;
    }
  }

  async function save(records, messageId, afterSave) {
    if (!session || busy) return;
    const active = session;
    busy = true;
    for (const button of document.querySelectorAll('dialog button, #workspace button')) button.disabled = true;
    try {
      const next = await seal(records, active.key, envelope.salt);
      await writeEnvelope(next, envelope.revision);
      envelope = next;
      if (session === active) {
        active.trades = records;
        afterSave();
        render();
      }
    } catch (error) {
      if (session === active) message(messageId, error.message || 'The change could not be saved.', true);
    } finally {
      busy = false;
      for (const button of document.querySelectorAll('dialog button, #workspace button')) button.disabled = false;
      byId('refresh-prices').disabled = refreshing;
      resetIdle();
    }
  }

  function addMetric(list, label, value) {
    const item = part('div');
    item.append(part('dt', label), part('dd', value));
    list.append(item);
  }

  function render() {
    const records = trades().slice().sort((a, b) => b.tradeDate.localeCompare(a.tradeDate));
    byId('trade-count').textContent = records.length;
    const nvdaTrades = records.filter(supportsSchedule);
    const total = byId('nvda-total');
    total.hidden = !nvdaTrades.length;
    total.replaceChildren(part('strong', count(nvdaTrades.reduce((sum, trade) => sum + recordedShares(trade), 0))),
      document.createTextNode(' NVDA shares bought across saved trades'));
    byId('empty').hidden = records.length > 0;
    byId('tracker').hidden = records.length === 0;
    if (!current()) selected = records[0]?.id;
    const list = byId('trade-list');
    list.replaceChildren();
    for (const trade of records) {
      const button = action('', () => {
        selected = trade.id;
        fullSchedule = false;
        message('workspace-message');
        render();
        list.querySelector('[aria-current="true"]')?.focus();
      });
      button.setAttribute('aria-current', String(trade.id === selected));
      button.append(part('strong', trade.symbol + ' · ' + trade.issuer),
        part('small', dateText(trade.tradeDate) + ' · ' + statusLabels[trade.status]),
        part('small', cash(trade.amount, trade.currency)));
      list.append(button);
    }
    renderDetail(current());
    showPriceState();
  }

  function marketObservation(trade) {
    const listing = priceFeed?.resolve(trade.symbol);
    if (listing?.ticker !== trade.symbol || listing.currency !== trade.currency) return null;
    return priceFeed.rawQuote(listing);
  }

  function renderMonitor(trade, report) {
    const monitor = byId('monitor');
    if (!monitor || !trade) return;
    const quote = marketObservation(trade);
    const ko = barrier(trade, 'ko');
    monitor.replaceChildren();
    const close = part('div');
    close.append(part('p', 'Latest Hub close'), part('strong', quote ? sharePrice(quote.close, trade.currency) : 'Unavailable'));
    if (quote) close.append(part('p', dateText(quote.date) + ' · ' + quote.sourceLabel));
    const gap = part('div');
    gap.append(part('p', 'Distance to KO'));
    const quoteRow = quote && report?.rows.find(row => row.date === quote.date);
    const usable = quote && (report ? quoteRow?.close != null
      : quote.date >= trade.tradeDate && (!trade.maturity || quote.date <= trade.maturity));
    if (trade.status === 'active' && usable) {
      const difference = (ko - quote.close) / ko * 100;
      const label = difference > 0 ? ' below' : difference < 0 ? ' above' : '';
      gap.append(part('strong', difference ? number.format(Math.abs(difference)) + '%' + label : 'At KO level'));
    } else {
      gap.append(part('strong', trade.status === 'active' ? 'Unavailable' : 'Monitoring ended'));
    }
    let note = 'Dated close only. Verify the issuer’s observation schedule, fixing and KO notice.';
    if (!quote) note = pricesChecked
      ? 'No Hub close is available for this ticker and currency.'
      : 'Checking the Hub closing-price feed…';
    else if (quote.date < (trade.firstObservation || trade.tradeDate)) note = 'The latest Hub close precedes the observation window.';
    else if (trade.status === 'active' && trade.maturity && trade.maturity < today()) note = 'Scheduled maturity has passed. Confirm settlement with the issuer.';
    else if (trade.status === 'active' && usable && (quoteRow ? quoteRow.result === 'candidate' : quote.close >= ko))
      note = 'Close at or above KO level. Check the issuer’s official observation.';
    if (quote) note = priceFeed.quoteStatus(quote) + ' ' + note;
    monitor.append(close, gap, part('p', note, 'context'));
  }

  function showPriceState() {
    if (!session) return;
    const available = priceFeed?.instruments().length;
    const unavailable = pricesChecked && (!available || priceFeed.version().split('|')[3]);
    byId('price-note').textContent = refreshing ? 'Checking the public closing-price feed…'
      : unavailable ? 'Price refresh unavailable. Any retained close keeps its original date.'
      : 'Public daily closes refresh while this tracker is open.';
    const trade = current();
    const now = dailySchedule.clock(new Date());
    const report = supportsSchedule(trade)
      ? dailySchedule.build(trade, nvdaCloses, now, barrier(trade, 'strike'), barrier(trade, 'ko'))
      : null;
    renderMonitor(trade, report);
    renderDailyReport(trade, report, now);
  }

  async function refreshPrices(force) {
    if (!session || refreshing) return;
    refreshing = byId('refresh-prices').disabled = true;
    showPriceState();
    try {
      await priceFeed?.refresh(force);
      const options = (priceFeed?.instruments() ?? []).filter(item => item.currency).map(item => {
        const option = part('option');
        option.value = item.ticker;
        option.label = item.name + ' · ' + item.currency;
        return option;
      });
      byId('public-tickers').replaceChildren(...options);
      // The same public NVDA series is requested for every vault, irrespective of its contents.
      const history = await priceFeed?.series('NVDA');
      if (!history || ['basis_review', 'source_unverified'].includes(history.quote?.status)) {
        nvdaCloses = undefined;
        historyUnavailable = true;
      } else {
        nvdaCloses = new Map(history.daily);
        if (history.quote) nvdaCloses.set(history.quote.date, history.quote.close);
        historyUnavailable = false;
      }
    } catch {
      historyUnavailable = true;
    } finally {
      pricesChecked = true;
      refreshing = byId('refresh-prices').disabled = false;
      showPriceState();
    }
  }

  function renderDetail(trade) {
    const detail = byId('trade-detail');
    detail.replaceChildren();
    if (!trade) return;
    const header = part('header', undefined, 'detail-head');
    const identity = part('div');
    identity.append(part('h3', trade.symbol + ' · ' + issuers[trade.issuer]), part('p', dateText(trade.tradeDate)));
    const status = trade.status === 'active' && trade.maturity && trade.maturity < today() ? 'Maturity due' : statusLabels[trade.status];
    const badgeClass = trade.status === 'active' ? (status === 'Maturity due' ? 'attention' : '') : 'ended';
    header.append(identity, part('span', status, 'badge ' + badgeClass));
    const monitor = part('div', undefined, 'monitor');
    monitor.id = 'monitor';
    const metrics = part('dl', undefined, 'metrics');
    const {currency} = trade;
    const showBarrier = name => sharePrice(barrier(trade, name), currency) +
      (trade.basis === 'percent' ? ' · ' + number.format(trade[name]) + '%' : '');
    addMetric(metrics, 'Invested amount / commitment', cash(trade.amount, currency));
    addMetric(metrics, 'Initial fixing', trade.fixing === null ? '—' : sharePrice(trade.fixing, currency));
    addMetric(metrics, 'Strike', showBarrier('strike'));
    addMetric(metrics, 'KO level', showBarrier('ko'));
    addMetric(metrics, 'Shares per day', count(trade.dailyShares));
    addMetric(metrics, 'Shares bought · recorded', count(recordedShares(trade)));
    addMetric(metrics, 'Shares below strike per day', count(trade.belowShares));
    addMetric(metrics, 'Tenor in months', count(trade.tenor));
    addMetric(metrics, 'Scheduled trading days', count(trade.tradingDays));
    addMetric(metrics, 'Guarantee months', count(trade.guarantee));
    addMetric(metrics, 'Scheduled maturity', dateText(trade.maturity));
    if (trade.firstObservation) addMetric(metrics, 'First KO observation', dateText(trade.firstObservation));
    if (trade.lastObservation) addMetric(metrics, 'Last KO observation', dateText(trade.lastObservation));
    if (trade.eventDate) addMetric(metrics, 'Confirmed event date', dateText(trade.eventDate));
    const tools = part('div', undefined, 'actions');
    tools.append(action('Edit terms / status', () => openTrade(trade)),
      action('Delete trade', () => deleteTrade(trade), 'danger'));
    const report = part('section', undefined, 'ledger daily-report');
    report.id = 'daily-report';
    detail.append(header, monitor, metrics, tools, report, ledger(trade));
  }

  function renderDailyReport(trade, report, now) {
    const target = byId('daily-report');
    if (!target || !trade) return;
    target.replaceChildren();
    const head = part('div', undefined, 'ledger-head');
    const title = part('h3', 'Daily closing-price report');
    title.id = 'daily-report-title';
    target.setAttribute('aria-labelledby', title.id);
    head.append(title);
    target.append(head);
    if (!report) {
      target.append(part('p', 'The daily schedule uses the Nasdaq NVDA listing in USD.'));
      return;
    }
    const {rows, firstCandidate, uncovered} = report;
    if (firstCandidate && trade.status === 'active') {
      const alert = part('p', 'Possible KO · ' + dateText(firstCandidate.date) + ' closed at ' +
        sharePrice(firstCandidate.close, trade.currency) + '. Check the issuer’s observation and confirmation.', 'daily-alert');
      target.append(alert);
    }
    if (historyUnavailable) target.append(part('p', 'Public close history is unavailable for refresh. Missing rows stay pending.'));
    if (uncovered) target.append(part('p', 'The Nasdaq calendar covers 2026 and 2027. Sessions outside that range are omitted.'));
    const summary = part('dl', undefined, 'metrics schedule-summary');
    addMetric(summary, 'Planned shares on reviewed closes', count(report.plannedToDate));
    addMetric(summary, 'Closes pending', count(rows.filter(row => row.result === 'missing').length));
    target.append(summary);
    const calendar = part('a', 'Nasdaq trading calendar');
    calendar.href = 'https://www.nasdaq.com/market-activity/stock-market-holiday-schedule';
    calendar.target = '_blank';
    calendar.rel = 'noopener noreferrer';
    const explanation = part('p', undefined, 'context');
    explanation.append(document.createTextNode('US trading dates. The planned count uses published closes below the barrier before the first possible KO. ' +
      'Use the issuer notice for the official KO and guaranteed purchases. '), calendar);
    target.append(explanation);
    if (!trade.firstObservation) target.append(part('p', 'The provisional schedule starts with the first Nasdaq session after trade date. Set the issuer’s first observation date under Edit terms / status.', 'context'));
    if (!report.hasTerm) target.append(part('p', 'Set the last observation date or scheduled trading days to show the full term.', 'context'));
    if (!rows.length) {
      target.append(part('p', 'No sessions within the covered observation window.'));
      return;
    }
    const toggle = action(fullSchedule ? 'Show recent and next' : 'Show full schedule', () => {
      fullSchedule = !fullSchedule;
      renderDailyReport(trade, report, now);
      target.querySelector('.ledger-head button').focus();
    });
    head.append(toggle);

    const completed = rows.filter(row => dailySchedule.sessionComplete(row.date, now));
    const next = rows.filter(row => !dailySchedule.sessionComplete(row.date, now));
    const shown = fullSchedule ? rows : completed.slice(-12).concat(next.slice(0, 10));
    const table = part('table');
    const header = table.createTHead().insertRow();
    for (const label of ['Session', 'NVDA close', 'KO check', 'Planned shares', 'Bought']) {
      const cell = part('th', label);
      cell.scope = 'col';
      header.append(cell);
    }
    const labels = {below: 'Below KO at close', candidate: 'Possible KO', confirmed: 'Issuer confirmed KO',
      missing: 'Close pending', scheduled: 'Scheduled'};
    const body = table.createTBody();
    for (const entry of shown) {
      const row = body.insertRow();
      row.insertCell().textContent = dateText(entry.date);
      row.insertCell().textContent = entry.close === null ? '—' : sharePrice(entry.close, trade.currency);
      const status = part('span', labels[entry.result], 'daily-result ' + entry.result);
      row.insertCell().append(status);
      row.insertCell().textContent = count(entry.planned);
      const bought = row.insertCell();
      if (entry.purchase || dailySchedule.sessionComplete(entry.date, now)) {
        const button = action(entry.purchase ? count(entry.purchase.shares) : 'Record',
          () => openPurchase(trade, entry.purchase, entry.date));
        button.setAttribute('aria-label', (entry.purchase ? 'Edit recorded shares for ' : 'Record purchase for ') + dateText(entry.date));
        bought.append(button);
      } else bought.textContent = '—';
    }
    const wrap = part('div', undefined, 'table-wrap');
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', 'Daily closing prices and share schedule');
    wrap.append(table);
    target.append(wrap);
  }

  function ledger(trade) {
    const section = part('section', undefined, 'ledger');
    const header = part('div', undefined, 'ledger-head');
    header.append(part('h3', 'Daily shares bought'), action('Record purchase', () => openPurchase(trade), ''));
    section.append(header);
    if (!trade.purchases.length) {
      section.append(part('p', 'No purchases recorded.'));
      return section;
    }
    const totals = part('dl', undefined, 'metrics');
    addMetric(totals, 'Recorded shares', count(recordedShares(trade)));
    addMetric(totals, 'Recorded purchase cost', cash(trade.purchases.reduce((sum, item) => sum + item.shares * item.price, 0), trade.currency));
    const wrap = part('div', undefined, 'table-wrap');
    wrap.tabIndex = 0;
    wrap.setAttribute('aria-label', 'Daily purchases');
    wrap.setAttribute('role', 'region');
    const table = part('table');
    const head = table.createTHead().insertRow();
    for (const label of ['Date', 'Shares', 'Buy price', 'Cost', 'Actions']) {
      const cell = part('th', label);
      cell.scope = 'col';
      head.append(cell);
    }
    const body = table.createTBody();
    for (const entry of trade.purchases.slice().sort((a, b) => b.date.localeCompare(a.date))) {
      const row = body.insertRow();
      for (const value of [dateText(entry.date), count(entry.shares), sharePrice(entry.price, trade.currency), cash(entry.shares * entry.price, trade.currency)]) {
        row.insertCell().textContent = value;
      }
      const tools = part('div', undefined, 'actions');
      tools.append(action('Edit', () => openPurchase(trade, entry)),
        action('Delete', () => deletePurchase(trade, entry), 'danger'));
      for (const button of tools.children) button.setAttribute('aria-label', button.textContent + ' purchase for ' + dateText(entry.date));
      row.insertCell().append(tools);
    }
    wrap.append(table);
    section.append(totals, wrap);
    return section;
  }

  function syncTradeFields() {
    const fields = tradeForm.elements;
    const percent = fields.basis.value === 'percent';
    byId('strike-label').textContent = percent ? 'Strike (%)' : 'Strike price per share';
    byId('ko-label').textContent = percent ? 'KO (%)' : 'KO price per share';
    fields.fixing.required = percent;
    const ended = fields.status.value !== 'active';
    byId('event-date-field').hidden = !ended;
    fields.eventDate.required = ended;
  }

  function openTrade(trade) {
    editingTrade = trade?.id;
    tradeForm.reset();
    if (trade) {
      for (const input of tradeForm.querySelectorAll('[name]')) input.value = trade[input.name] ?? '';
    }
    tradeForm.elements.tradeDate.max = today();
    tradeForm.elements.eventDate.max = today();
    byId('trade-title').textContent = trade ? 'Edit trade terms' : 'Add trade';
    syncTradeFields();
    dirty = false;
    message('trade-message');
    tradeDialog.showModal();
  }

  function submitTrade(event) {
    event.preventDefault();
    const input = new FormData(tradeForm);
    const value = name => input.get(name);
    const numeric = name => value(name) === '' ? null : Number(value(name));
    const previous = trades().find(trade => trade.id === editingTrade);
    const trade = {
      id: previous?.id ?? crypto.randomUUID(),
      issuer: value('issuer'), symbol: value('symbol').toUpperCase(), currency: value('currency'),
      tradeDate: value('tradeDate'), amount: numeric('amount'), tenor: numeric('tenor'), tradingDays: numeric('tradingDays'),
      guarantee: numeric('guarantee'), maturity: value('maturity'), firstObservation: value('firstObservation'),
      lastObservation: value('lastObservation'), basis: value('basis'),
      fixing: numeric('fixing'), strike: numeric('strike'), ko: numeric('ko'),
      dailyShares: numeric('dailyShares'), belowShares: numeric('belowShares'), status: value('status'),
      eventDate: value('status') === 'active' ? '' : value('eventDate'), purchases: previous?.purchases ?? []
    };
    const fail = reason => message('trade-message', reason, true);
    if (trade.maturity && trade.maturity < trade.tradeDate) return fail('Maturity must be on or after the trade date.');
    if ((trade.firstObservation && trade.firstObservation < trade.tradeDate) ||
        (trade.lastObservation && trade.lastObservation < (trade.firstObservation || trade.tradeDate)))
      return fail('Observation dates must be in order and on or after the trade date.');
    if (trade.maturity && [trade.firstObservation, trade.lastObservation].some(date => date > trade.maturity))
      return fail('Observation dates must be on or before maturity.');
    if (trade.eventDate && trade.eventDate < trade.tradeDate) return fail('The event date must be on or after the trade date.');
    if (trade.ko <= trade.strike) return fail('The accumulator KO level must be above strike.');
    if (trade.purchases.some(entry => entry.date < trade.tradeDate)) return fail('A recorded purchase precedes this trade date.');
    if (trade.purchases.length && (trade.symbol !== previous.symbol || trade.currency !== previous.currency))
      return fail('Ticker and currency must match the recorded purchases.');
    const records = previous ? trades().map(item => item.id === trade.id ? trade : item) : [trade, ...trades()];
    save(records, 'trade-message', () => {
      selected = trade.id;
      tradeDialog.close();
      message('workspace-message', 'Trade saved.');
    });
  }

  function openPurchase(trade, entry, date) {
    editingPurchase = entry?.date;
    purchaseForm.reset();
    purchaseForm.elements.date.min = trade.tradeDate;
    purchaseForm.elements.date.max = today();
    purchaseForm.elements.date.value = entry?.date ?? date ?? '';
    purchaseForm.elements.shares.value = entry?.shares ?? '';
    purchaseForm.elements.price.value = entry?.price ?? Number(barrier(trade, 'strike').toPrecision(12));
    byId('purchase-title').textContent = entry ? 'Edit daily purchase' : 'Record daily purchase';
    byId('purchase-price-label').textContent = 'Buy price per share (' + trade.currency + ')';
    dirty = false;
    message('purchase-message');
    purchaseDialog.showModal();
  }

  function savePurchases(trade, purchases, messageId, text) {
    const updated = {...trade, purchases};
    save(trades().map(item => item.id === trade.id ? updated : item), messageId, () => {
      if (purchaseDialog.open) purchaseDialog.close();
      message('workspace-message', text);
    });
  }

  function submitPurchase(event) {
    event.preventDefault();
    const trade = current();
    if (!trade) return;
    const input = new FormData(purchaseForm);
    const entry = {date: input.get('date'), shares: Number(input.get('shares')), price: Number(input.get('price'))};
    if (trade.purchases.some(item => item.date === entry.date && item.date !== editingPurchase))
      return message('purchase-message', 'A purchase is already recorded for that date. Edit that entry to update it.', true);
    const purchases = trade.purchases.filter(item => item.date !== editingPurchase).concat(entry);
    savePurchases(trade, purchases, 'purchase-message', 'Purchase saved.');
  }

  function deletePurchase(trade, entry) {
    if (!window.confirm('Delete the purchase recorded for ' + dateText(entry.date) + '?')) return;
    savePurchases(trade, trade.purchases.filter(item => item.date !== entry.date), 'workspace-message', 'Purchase deleted.');
  }

  function deleteTrade(trade) {
    if (!window.confirm('Delete this ' + trade.symbol + ' trade and its purchase history from the vault?')) return;
    save(trades().filter(item => item.id !== trade.id), 'workspace-message', () => {
      message('workspace-message', 'Trade deleted.');
    });
  }

  vaultForm.addEventListener('submit', unlock);
  tradeForm.addEventListener('submit', submitTrade);
  tradeForm.addEventListener('change', syncTradeFields);
  purchaseForm.addEventListener('submit', submitPurchase);
  for (const dialog of [tradeDialog, purchaseDialog]) {
    dialog.addEventListener('input', () => { dirty = true; });
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      dialog.querySelector('form').reset();
      dirty = false;
      if (session && document.activeElement === document.body) byId('add-trade').focus();
    });
    dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
  }
  byId('add-trade').addEventListener('click', () => { if (!busy) openTrade(); });
  byId('refresh-prices').addEventListener('click', () => refreshPrices(true));
  byId('lock-vault').addEventListener('click', () => lock('Vault locked.'));
  for (const event of ['pointerdown', 'keydown', 'input']) document.addEventListener(event, resetIdle, {passive: true});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshPrices(false); });
  window.addEventListener('pagehide', () => lock('', false));
  window.setInterval(() => { if (!document.hidden) refreshPrices(false); }, refreshMs);

  (async () => {
    try {
      db = await openDatabase();
      envelope = await readEnvelope();
      showVaultPrompt();
    } catch {
      message('vault-message', 'Encrypted saving requires a secure page and browser storage.', true);
    }
  })();
})();
