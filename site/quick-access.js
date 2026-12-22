/* Quick Access. Private files are validated locally. Never place data from a list in a URL. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const bundled = window.QuickAccessBundle;
  const legacy = { key:'market-hub-quick-private-v1', version:1, list:undefined, remember:false };
  const crm = { key:'market-hub-quick-book-v2', version:2, list:undefined, remember:false };
  const dates = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' });
  const day = value => MarketCore.validDate(value) ? dates.format(new Date(value + 'T00:00:00Z')) : '—';
  const decimal = (value, places = 3) => Number.isFinite(value) ?
    value.toLocaleString('en-GB', {maximumFractionDigits:places}) : '—';
  const count = n => n.toLocaleString('en-GB');
  const fxView = 'holdings-fx', sharesView = 'holdings-shares', privateView = 'holdings-private', historyView = 'holdings-history';
  const names = {
    holdings:'Bonds', watchlist:'Temasek & U.S. Treasuries', sgd:'SGD bonds', usd:'USD bonds',
    [fxView]:'FX pairs', [sharesView]:'Shares', [privateView]:'Private bonds', [historyView]:'Price History'
  };
  const marketViews = new Set(['watchlist','sgd','usd']);
  const state = () => view===privateView ? legacy : crm;
  const size = 60;
  let book, client, view, sort = '', direction = 1, page = 0;
  let fx = null, marketFx = new Map(), shareQuotes = new Map(), privateBook, privateReferences;
  function part(tag, label, className) {
    const x = document.createElement(tag);
    if (label != null) x.textContent = label;
    if (className) x.className = className;
    return x;
  }
  function notice(id, label) {
    $(id).textContent = label;
    $(id).hidden = !label;
  }
  function validate(list) {
    const require = ok => { if (!ok) throw Error('Invalid list'); };
    const validCode = code => typeof code === 'string' && /^[A-Z]{3}$/.test(code);
    const date = x => x === null || MarketCore.validDate(x);
    const unique = new Set();
    const fields = (obj, keys) => Object.keys(obj).every(k => keys.split(' ').includes(k));
    const bookList = list.schemaVersion === 2;
    const commonFields = 'schemaVersion sourceDate bonds currencies fx';
    require((bookList || list.schemaVersion === 1) && date(list.sourceDate) &&
      fields(list, bookList ? commonFields+' checkedOn shares history' : commonFields));
    require(Array.isArray(list.bonds) && Array.isArray(list.currencies) && Array.isArray(list.fx));
    require(list.currencies.every(validCode));
    if (bookList) require(MarketCore.validDate(list.checkedOn) && Array.isArray(list.shares));
    require(list.bonds.length + list.fx.length + (list.shares?.length ?? 0) > 0);
    for (const item of list.bonds) {
      require(fields(item,'isin currency name coupon maturity provisional review hasConflict'));
      require(validCode(item.currency) && typeof item.name === 'string' && item.name.trim() && item.name.length <= 200);
      require(typeof item.review === 'boolean' && typeof item.provisional === 'boolean');
      require(!bookList || !item.review);
      require(item.hasConflict == null || typeof item.hasConflict === 'boolean');
      require(date(item.maturity) && (item.coupon === null || Number.isFinite(item.coupon)));
      if (item.provisional) require(item.isin === null);
      else {
        require(/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(item.isin));
        const id = 'bond:'+item.isin+item.currency;
        require(!unique.has(id));
        unique.add(id);
      }
    }
    for (const item of list.shares ?? []) {
      require(fields(item,'isin currency name type') && validCode(item.currency) &&
        typeof item.name === 'string' && item.name.trim() && item.name.length <= 200 &&
        ['Share','ETF'].includes(item.type));
      if (item.isin===null) continue;
      require(/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(item.isin));
      const id = 'share:'+item.isin+item.currency;
      require(!unique.has(id));
      unique.add(id);
    }
    for (const item of list.fx) {
      require(fields(item,'pair lastDate') && /^[A-Z]{3}\/[A-Z]{3}$/.test(item.pair) && date(item.lastDate));
      require(!unique.has(item.pair));
      unique.add(item.pair);
    }
    if (bookList) WatchlistHistoryData.validate(list.history, list);
    return list;
  }
  async function getFX() {
    try {
      const res = await fetch('data/fred-weekly-fx.json',{cache:'no-cache',signal:AbortSignal.timeout(16000)});
      return res.ok ? await res.json() : null;
    } catch { return null; }
  }
  function reference(pair) {
    if (!Array.isArray(fx?.columns) || !Array.isArray(fx.observations)) return null;
    const [base, term] = pair.split('/');
    const index = id => fx.columns.findIndex(c => c.id === id);
    const direct = index(pair);
    for (let i=fx.observations.length-1; i>=0; i--) {
      const row = fx.observations[i];
      if (!MarketCore.validDate(row?.date) || !Array.isArray(row.values)) continue;
      const value = pos => Number.isFinite(row.values[pos]) && row.values[pos] > 0 ? row.values[pos] : null;
      const usd = code => {
        if (code === 'USD') return 1;
        const inverted = value(index(code+'/USD'));
        return value(index('USD/'+code)) ?? (inverted ? 1 / inverted : null);
      };
      const spot = value(direct);
      if (spot) return {date:row.date, rate:spot, method:fx.columns[direct].formula ? 'Cross' : 'Direct'};
      const a = usd(base), b = usd(term);
      if (a && b) return {date:row.date, rate:b/a, method:[base,term].includes('USD') ? 'Inverse' : 'Cross'};
    }
    return null;
  }
  function showClient() {
    const has = Boolean(client);
    const bookList = view!==privateView;
    $('portfolio').hidden = !has || bookList;
    if (bookList) {
      $('choose').textContent = has ? 'Replace list' : 'Open list';
      $('forget').hidden = !has;
      $('local-state').textContent = has ? 'Saved watchlist' : 'Open your private watchlist';
      $('local-hint').textContent = has
        ? 'Checked '+day(client.checkedOn)+'. Saved open positions.'
        : 'Choose the watchlist saved on this device. It opens in this browser.';
      return;
    }
    $('forget').hidden = !has;
    $('choose').textContent = has ? 'Replace list' : 'Open list';
    $('local-state').textContent = has ? (bundled ? 'Private copy' : 'Private list on this device') : 'Open your private list';
    $('local-hint').textContent = has ?
      (client.sourceDate ? 'Positions as of ' + day(client.sourceDate) : 'The source has no holdings date.') +
      (bundled ? ' This copy contains a saved list.' : ' Clear the list before sharing this device.') :
      'Choose the private bond and FX JSON file. Your file stays in this browser. Do not load a client workbook.';
    if (!has) {
      $('breakdown').replaceChildren();
      $('pairs').replaceChildren();
      return;
    }
    const held = client.bonds.filter(r => !r.review);
    const ccy = [...new Set(held.map(x=>x.currency))].sort();
    const breakdown = ccy.map(code => part('strong',code + ' ' + count(held.filter(x=>x.currency===code).length)));
    const nReview = client.bonds.length - held.length;
    if (nReview) breakdown.push(part('span', count(nReview) + ' for quantity review','flag'));
    breakdown.push(part('span','All position currencies  ' + (client.currencies.join(', ') || '—')));
    $('breakdown').replaceChildren(...breakdown);
    $('pairs').replaceChildren(...client.fx.map(({pair,lastDate}) => {
      const rate = reference(pair);
      const tile = part('div');
      tile.append(part('span',pair),part('strong',rate ? decimal(rate.rate,5) : '—'),
        part('small',rate ? rate.method + ' · ' + day(rate.date) : 'No reference'),
        part('small','Booked ' + day(lastDate)));
      return tile;
    }));
    $('fx-note').textContent = count(client.fx.length) + ' pairs from recorded trades. Dates show the latest booking for each pair. ' +
      (fx ? 'Reference rates use weekly FRED data.' : 'Reference rates are unavailable.');
  }
  function openPrivateView() {
    const selected = state();
    if (selected.list===undefined) selected.list = restore(selected);
    client = selected.list;
    $('remember').checked = selected.remember;
    showClient();
    if (view!==privateView || !client || privateReferences) return;
    const loadBook = bundled ? Promise.resolve(book) : QuickAccessData.load().catch(() => book);
    const loadRates = bundled ? Promise.resolve(bundled.fx) : getFX();
    privateReferences = Promise.all([loadBook, loadRates]).then(([referenceBook, rates]) => {
      privateBook = referenceBook;
      fx = rates;
      if (view!==privateView || !client) return;
      showClient();
      $('basis').textContent = masterLabel(privateBook)+'. Master prices are undated.';
      table(false);
    });
  }
  function persist() {
    if (bundled) return;
    const selected = state();
    selected.remember = Boolean(client && $('remember').checked);
    try {
      if (selected.remember) localStorage.setItem(selected.key, JSON.stringify(client));
      else localStorage.removeItem(selected.key);
      notice('file-error','');
    } catch {
      selected.remember = false;
      $('remember').checked = false;
      notice('file-error','Browser storage could not be updated. Check saved site data before sharing this device.');
    }
  }
  function restore(selected) {
    if (bundled) {
      $('choose').closest('.file-actions').hidden = true;
      return bundled.list.schemaVersion===selected.version ? validate(bundled.list) : null;
    }
    selected.remember = false;
    try {
      const raw = localStorage.getItem(selected.key);
      if (raw) {
        const value = validate(JSON.parse(raw));
        if (value.schemaVersion!==selected.version) return null;
        selected.remember = true;
        return value;
      }
    } catch { notice('file-error','Saved list unavailable. Open a valid private list to continue.'); }
    return null;
  }
  function setList(value) {
    client = value;
    state().list = value;
    if (!client) $('remember').checked = false;
    notice('file-error','');
    persist();
    activate();
  }
  $('choose').onclick = () => $('private-file').click();
  $('private-file').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const selected = state();
    try {
      if (file.size > 3e6) throw Error();
      const next = validate(JSON.parse(await file.text()));
      if (marketViews.has(view) || selected!==state()) return;
      if (next.schemaVersion!==selected.version) {
        notice('file-error', selected===crm ? 'Choose a My Watchlist file.' : 'Choose a bond and FX list.');
        return;
      }
      setList(next);
    } catch { notice('file-error','This file did not pass the private watchlist checks.'); }
  };
  $('remember').onchange = persist;
  $('forget').onclick = () => setList(null);
  window.addEventListener('storage',e => {
    if (bundled) return;
    for (const selected of [legacy,crm]) {
      if (selected.remember && (e.key===selected.key || e.key===null)) selected.list = undefined;
    }
    if (marketViews.has(view) || state().list!==undefined) return;
    activate();
  });
  function activeRows() {
    if (view===privateView || view==='holdings') {
      const data = client?.bonds || [];
      const source = view===privateView ? privateBook ?? book : book;
      return QuickAccessData.enrich(data,source.quotes).map((row,i) => {
        const mark = view==='holdings' ? WatchlistHistory.latestFedInvest(row) : null;
        return { ...row, hasConflict:data[i].hasConflict, fedInvestPrice:mark?.price, fedInvestDate:mark?.date };
      });
    }
    if (view===fxView) {
      return (client?.fx ?? []).map(({pair}) => marketFx.get(pair) ?? { pair });
    }
    if (view===sharesView) {
      return (client?.shares ?? []).map(({name,isin,currency,type}) => ({
        security:name, isin, currency, vendorType:type,
        lastPrice:isin ? shareQuotes.get(isin+'|'+currency)?.lastPrice ?? null : null
      }));
    }
    const original = book[view];
    return $('uncategorised').checked ?
      original.concat(book.unclassified[view.toUpperCase()]) : original;
  }
  function columns() {
    if (view===fxView) return [['pair','Pair'],['rate','Rate'],['unit','Unit'],['observed','Observed'],['method','Basis']];
    if (view===sharesView) return [['security','Share'],['currency','Currency'],['vendorType','Type'],['lastPrice','Master last']];
    const fields = [['name','Bond'],['coupon','Coupon %']];
    if (view!=='sgd' && view!=='usd') fields.push(['maturity','Maturity']);
    if (view!=='watchlist') fields.push(['ar','Fixed AR %'],['lastPrice','Master last']);
    if (view==='holdings') fields.push(['fedInvestPrice','FedInvest close']);
    fields.push(['bid','Bid'],['ask','Ask'],['yieldPct','Yield %'],['date','Quote date']);
    return fields;
  }
  const cell = (row, field, title) => {
    const td = part('td');
    td.dataset.label = title;
    const value = row[field];
    if (field==='name') {
      td.append(part('span',row.currency,'currency'),part('strong',row.name || 'Unnamed bond'));
      const tags = [row.isin || 'Provisional ID'];
      if (view==='sgd'||view==='usd') tags.push(row.category || 'Unclassified');
      td.append(part('small',tags.join(' · ')));
      if (row.review) td.append(part('small','Quantity unresolved','flag'));
      else if (row.hasConflict) td.append(part('small','Some quantities unresolved','flag'));
      if (row.referenceConflict) td.append(part('small','Terms differ from reference','flag'));
    } else if (field==='date') {
      td.append(part('span',row.status==='master'?'Undated':day(value)));
      td.append(part('small',(row.source || 'No quote') + (row.status==='retained'?' · retained':'')));
      if (row.status==='retained'||row.status==='unavailable') td.className='flag';
    } else if (field==='fedInvestPrice') {
      td.textContent = decimal(value,4);
      if (row.fedInvestDate) td.append(part('small',day(row.fedInvestDate)));
    } else if (field==='yieldPct') {
      td.textContent = decimal(value,4);
      if (row.yieldBasis) {
        td.className='yield';
        td.append(part('small',row.yieldBasis));
      }
    } else if (field==='security') {
      td.append(part('strong',value),part('small',row.isin || 'Identifier pending',row.isin ? '' : 'flag'));
    } else if (field==='pair') td.append(part('strong',value));
    else if (field==='maturity' || field==='observed') td.textContent = day(value);
    else if (field==='rate') td.textContent = decimal(value,6);
    else if (['unit','method','currency','vendorType'].includes(field)) td.textContent = value || '—';
    else td.textContent = decimal(value,field==='coupon'?5:4);
    if (['holdings',sharesView,fxView].includes(view) &&
        ['name','security','pair'].includes(field) && (row.isin || row.pair)) {
      const chart = part('button','Chart','history-link');
      chart.type = 'button';
      chart.setAttribute('aria-label','Price history for '+(row.name || row.security || row.pair));
      chart.onclick = () => WatchlistHistory.open(row);
      td.append(chart);
    }
    return td;
  };
  function compare(a,b) {
    if (!sort) {
      if (view===privateView) return Number(a.review) - Number(b.review) || a.currency.localeCompare(b.currency) || (a.name||'').localeCompare(b.name||'');
      if (view==='watchlist') return Number(/^Temasek/i.test(b.name)) - Number(/^Temasek/i.test(a.name)) || (a.maturity||'9999').localeCompare(b.maturity||'9999');
      return (a.name || a.security || a.pair || '').localeCompare(b.name || b.security || b.pair || '');
    }
    const x=a[sort], y=b[sort];
    if (x==null || y==null) return Number(x==null)-Number(y==null);
    return direction * (typeof x==='number' ? x-y : x.localeCompare(y));
  }
  function table(resetScroll=true) {
    if (!book) return;
    const items = activeRows();
    const term = $('search').value.trim().toUpperCase();
    const selected = items.filter(x => !term || [x.name,x.security,x.isin,x.currency,x.category,x.vendorType,x.pair,
      x.pair?.replace('/',''),x.unit].join(' ').toUpperCase().includes(term)).sort(compare);
    const last = Math.max(1,Math.ceil(selected.length/size));
    page = Math.max(0,Math.min(page,last-1));
    const fields = columns();
    const tr = part('tr');
    for (const [field,label] of fields) {
      const th = part('th');
      th.scope = 'col';
      if (sort===field) th.setAttribute('aria-sort',direction===1?'ascending':'descending');
      const btn = part('button',label + (sort===field?(direction===1?' ↑':' ↓'):''));
      btn.type = 'button';
      btn.dataset.sort = field;
      btn.onclick = () => {
        direction = sort===field ? -direction : 1;
        sort = field;
        page=0;
        table();
        $('columns').querySelector('[data-sort="'+field+'"]').focus({preventScroll:true});
      };
      th.append(btn); tr.append(th);
    }
    $('columns').replaceChildren(tr);
    $('rows').replaceChildren(...selected.slice(page*size,(page+1)*size).map(row => {
      const tr = part('tr');
      tr.append(...fields.map(([key,title])=>cell(row,key,title)));
      return tr;
    }));
    if (resetScroll) $('rows').closest('.table-box').scrollTop = 0;
    const unit = view===fxView ? 'pair' : view===sharesView ? 'share' : 'bond';
    notice('no-rows',selected.length ? '' : term ? 'No matches.' : 'No '+unit+'s in this list.');
    $('pages').hidden = last===1;
    $('previous').disabled = page===0;
    $('next').disabled = page===last-1;
    $('page').textContent = (page+1)+' / '+last;
    $('results').textContent = (term ? count(selected.length)+' of ' : '') + count(items.length)+' '+unit+(items.length===1 ? '' : 's') +
      (last>1 ? ' · Showing '+count(page*size+1)+'–'+count(Math.min((page+1)*size,selected.length)) : '');
  }
  function pageBy(step) {
    page += step;
    table();
    if (matchMedia('(max-width:760px)').matches) $('list').scrollIntoView();
  }
  $('previous').onclick = () => pageBy(-1);
  $('next').onclick = () => pageBy(1);
  $('search').oninput = $('uncategorised').onchange = () => { page=0; table(); };
  function masterLabel(source) {
    return (source.masterSource || 'Master Pivot unavailable') + (source.masterDate?' · File dated '+day(source.masterDate):'');
  }
  function activate() {
    if (!book) return;
    const hash = location.hash.slice(1);
    const fallback = bundled?.list?.schemaVersion===1 ? privateView : 'holdings';
    view = Object.hasOwn(names,hash) ? hash : fallback;
    if (bundled && view==='holdings' && fallback===privateView) view = privateView;
    const market = marketViews.has(view);
    for (const a of document.querySelectorAll('.views a, .bond-views a')) {
      if (a.hash==='#'+view) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    document.querySelector('.bond-views').hidden = !market;
    $('private-view').hidden = market;
    if (!market) openPrivateView();
    else { $('breakdown').replaceChildren(); $('pairs').replaceChildren(); }
    $('count-holdings').textContent = crm.list ? count(crm.list.bonds.length) : '';
    $('count-shares').textContent = crm.list ? count(crm.list.shares.length) : '';
    $('count-fx').textContent = crm.list ? count(crm.list.fx.length) : '';
    for (const id of ['watchlist','sgd','usd']) $('count-'+id).textContent = book[id].length ? count(book[id].length) : '—';
    $('list').hidden = view===historyView || (!market && !client);
    WatchlistHistory.show(crm.list, view===historyView);
    if (view===historyView) {
      $('rows').replaceChildren();
      return;
    }
    const searchLabel = view===fxView ? 'Currency or pair' :
      view===sharesView ? 'Name, ISIN, currency or type' : 'Name, ISIN or currency';
    const search = $('search');
    search.value = '';
    search.placeholder = searchLabel;
    search.setAttribute('aria-label','Search by '+searchLabel.toLowerCase());
    $('uncategorised').checked = false;
    const unknown = book.unclassified[view.toUpperCase()]?.length || 0;
    $('filters').hidden = !unknown;
    $('filters').querySelector('span').textContent = 'Also show '+count(unknown)+' records without a category';
    page=0; sort=''; direction=1;
    const file = masterLabel(book);
    $('list-title').textContent = names[view];
    if (view===privateView) {
      const held = client?.bonds.filter(x => !x.review).length ?? 0;
      const heldLabel = held===1 ? ' held issue' : ' held issues';
      $('list-title').textContent = count(held)+heldLabel + (client?.bonds.length>held ? ' + '+count(client.bonds.length-held)+' for review':'');
      $('basis').textContent = masterLabel(privateBook ?? book)+'. Master prices are undated.';
    } else if (view==='watchlist') {
      const priced = book.watchlist.filter(r=>r.date).length;
      $('basis').textContent = count(priced)+' of '+count(book.watchlist.length)+' watchlist bonds have dated quotes. Prices per 100 of face value.';
    } else if (view===fxView) $('basis').textContent = 'Currencies in open holdings against SGD · Federal Reserve H.10 references';
    else if (view===sharesView) $('basis').textContent = 'Open equity holdings, including listed ETFs. Master Pivot prices are undated.';
    else if (view==='holdings') $('basis').textContent = 'Bond prices are per 100 face value. FedInvest shows the latest published Treasury close and date.';
    else $('basis').textContent = file+'. Master prices are undated. Includes matured issues.';
    table();
    refreshBondCloses();
  }
  function refreshBondCloses() {
    if (view==='holdings' && client?.bonds.length) WatchlistHistory.refreshFedInvest().catch(() => {});
  }
  window.addEventListener('watchlist-fedinvest-updated', () => {
    if (view==='holdings' && client) table(false);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshBondCloses();
  });
  window.setInterval(() => {
    if (!document.hidden) refreshBondCloses();
  }, 30 * 60000);
  async function start() {
    const marketRates = (bundled ? Promise.resolve(bundled.marketFx ?? []) : QuickAccessData.loadFx()).then(rows => {
      marketFx = new Map(rows.map(row => [row.pair,row]));
      if (view===fxView) table(false);
    });
    book = bundled ? {shares:[],
      ...bundled.book,quotes:new Map(bundled.book.quotes)} : await QuickAccessData.load({ publicOnly:true });
    shareQuotes = new Map(book.shares.filter(row=>row.isin).map(row=>[row.isin+'|'+row.currency,row]));
    notice('load-error',book.errors.join(' '));
    activate();
    // A deep link can scroll before the first table has added enough height.
    if (Object.hasOwn(names,location.hash.slice(1))) $('holdings').scrollIntoView();
    window.addEventListener('hashchange',activate);
    await marketRates;
  }
  start().catch(()=>notice('load-error','Quick Access could not open the lists. Reload the page to try again.'));
})();
