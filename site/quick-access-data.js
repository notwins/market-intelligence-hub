/* Read-only market lists. Only public reference files are requested, never a holding or watchlist ID. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root, require('./v3-core.js'));
  else root.QuickAccessData = factory(root, root.MarketCore);
})(typeof window !== 'undefined' ? window : globalThis, (root, core) => {
  'use strict';

  const categories = new Set(['Amortize bonds', 'Corporate Bond', 'Convrt Bonds', 'Eurobonds',
    'Government Bond', 'Sub-Perp Bonds']);
  const clean = value => typeof value === 'string' && value.trim() ? value.trim() : null;
  const number = value => Number.isFinite(value) ? value : null;
  const day = value => core.validDate(value) ? value : null;
  function key({ isin, currency }) {
    return /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin) && /^[A-Z]{3}$/.test(currency) ? isin + '|' + currency : null;
  }

  // Master Last Price and AR remain independent fields. A dated quote replaces the entire
  // bid/ask/yield observation, even when a side is missing. Never fill gaps across sources.
  function row(item, reference, watch = false) {
    const coupon = number(item.coupon), maturity = day(item.maturity);
    const conflict = reference && ((coupon !== null && reference.coupon !== null && coupon !== reference.coupon) ||
      (maturity && reference.maturity && maturity !== reference.maturity));
    if (conflict) reference = null;
    const observation = watch && !reference?.date ? null : reference;
    return {
      isin: clean(item.isin), currency: clean(item.currency), name: clean(item.name) ?? reference?.name ?? null,
      category: clean(item.category) ?? reference?.category ?? null, coupon: coupon ?? reference?.coupon ?? null,
      maturity: maturity ?? reference?.maturity ?? null, ar: reference?.ar ?? null,
      lastPrice: reference?.lastPrice ?? null, bid: observation?.bid ?? null, ask: observation?.ask ?? null,
      yieldPct: observation?.yieldPct ?? null, yieldBasis: observation?.yieldBasis ?? null,
      source: observation?.source ?? null, date: observation?.date ?? null, status: observation?.status ?? 'unavailable',
      referenceConflict: Boolean(conflict), review: item.review === true, provisional: item.provisional === true
    };
  }

  function enrich(rows, quotes) {
    return rows.map(item => row(item, item.provisional ? null : quotes.get(key(item))));
  }

  function masterQuote(item) {
    const result = row(item);
    result.ar = number(item.ar);
    result.lastPrice = number(item.lastPrice);
    result.bid = number(item.bid);
    result.ask = number(item.ask);
    if ([result.bid, result.ask, result.lastPrice].some(Number.isFinite)) {
      result.source = 'Master Pivot';
      result.status = 'master';
    }
    return result;
  }

  function addDaily(prices, quotes, errors) {
    if (prices?.schema_version !== 1 || !Array.isArray(prices.instruments) || !prices.latest) {
      errors.push('Daily bond prices are unavailable.');
      return [];
    }
    const daily = [];
    const instruments = new Map();
    for (const item of prices.instruments) {
      const id = item && key(item);
      if (!id || !item.id) continue;
      instruments.set(id, instruments.has(id) ? null : item);
    }
    for (const [id, item] of instruments) {
      if (!item) {
        errors.push('An ambiguous daily bond identity was omitted.');
        continue;
      }
      const result = row(item, quotes.get(id));
      const q = prices.latest[item.id];
      if (q) {
        const basisOK = item.source === 'WSJ' ? q.yield_basis === 'Asked yield' :
          item.source === 'Bondsupermart' && ['Bid yield to maturity', 'Bid yield to worst'].includes(q.yield_basis);
        const bid = number(q.bid), ask = number(q.ask);
        if (q.source !== item.source || !day(q.date) || !basisOK ||
            (bid !== null && bid <= 0) || (ask !== null && ask <= 0) ||
            (bid !== null && ask !== null && bid > ask) || ![bid, ask, q.yield_pct].some(Number.isFinite)) {
          errors.push('A daily bond observation failed validation and was omitted.');
          continue;
        }
        Object.assign(result, { bid, ask, yieldPct: number(q.yield_pct), yieldBasis: q.yield_basis,
          source: q.source, date: q.date, status: prices.checks?.[item.id]?.status === 'ok' ? 'saved' : 'retained' });
      }
      quotes.set(id, result);
      daily.push(result);
    }
    return daily;
  }

  function savedBond(item) {
    return categories.has(item.category) && (
      (item.currency === 'USD' && /^US912/.test(item.isin) && item.vendorType === 'US GOVERNMENT') ||
      /^TEMASEK\b/i.test(item.raw.Name || item.name));
  }

  function fromSources({ master, watchlist, prices, masterSource = 'Published Master Pivot', savedIds = [] }) {
    const quotes = new Map(), errors = [];
    const groups = { SGD: [], USD: [] }, unclassified = { SGD: [], USD: [] };
    const bonds = [], shares = [];
    const selected = new Set(savedIds), extra = [];
    try {
      core.validateMaster(master);
    } catch {
      errors.push('The Master Pivot snapshot is unavailable or invalid.');
      master = null;
    }
    for (const item of master?.records ?? []) {
      if (item.category === 'Shares') {
        const { name, isin, currency, vendorType, lastPrice } = item;
        shares.push({ security: name, isin, currency, vendorType, lastPrice });
      }
      if (item.category && !categories.has(item.category)) continue;
      const id = key(item);
      if (id) quotes.set(id, masterQuote(item));
      if (selected.has(item.id) && savedBond(item)) extra.push(item);
      if (item.category) bonds.push(item);
      const group = item.category ? groups : unclassified;
      if (Object.hasOwn(group, item.currency)) group[item.currency].push(item);
    }
    const daily = addDaily(prices, quotes, errors);
    const watched = new Map();
    if (watchlist?.schemaVersion === 1 && Array.isArray(watchlist.rows)) {
      for (const item of watchlist.rows) {
        if (item && key(item) && (item.issuerType === 'ust' || /^Temasek\b/i.test(item.name))) {
          watched.set(key(item), item);
        }
      }
    }
    if (!watched.size) errors.push('The default bond watchlist is unavailable.');
    for (const item of extra) {
      const id = key(item);
      if (id && !watched.has(id)) watched.set(id, item);
    }
    const masterRows = rows => rows.map(item => row(item, quotes.get(key(item)) ?? masterQuote(item)));
    const watchRows = Array.from(watched, ([id, item]) => row(item, quotes.get(id), true));
    const allBonds = masterRows(bonds);
    const included = new Set(allBonds.map(key));
    for (const item of [...daily, ...watchRows]) {
      const id = key(item);
      if (included.has(id)) continue;
      included.add(id);
      allBonds.push(item);
    }
    return {
      bonds: allBonds, shares, watchlist: watchRows,
      sgd: masterRows(groups.SGD), usd: masterRows(groups.USD),
      unclassified: { SGD: masterRows(unclassified.SGD), USD: masterRows(unclassified.USD) },
      masterDate: day(master?.snapshot.filenameDate), masterSource: master ? masterSource : null,
      errors: [...new Set(errors)], quotes
    };
  }

  // Follow the Security Master's source order. Opening Quick Access alone must not
  // create an empty database that breaks later imports on the master page.
  function storedMaster() {
    if (!root.indexedDB) return null;
    return new Promise((resolve, reject) => {
      const request = root.indexedDB.open('market-intelligence-v3', 1);
      request.onupgradeneeded = () => request.transaction.abort();
      request.onblocked = request.onerror = () => resolve(null);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const read = db.transaction('snapshots', 'readonly').objectStore('snapshots').get('master');
          read.onsuccess = () => resolve(read.result);
          read.onerror = () => resolve(null);
        } catch (error) { reject(error); }
        finally { db.close(); }
      };
    });
  }

  async function file(name) {
    try {
      const response = await root.fetch('data/' + name, { cache: 'no-cache', signal: root.AbortSignal?.timeout?.(20000) });
      return response.ok ? await response.json() : null;
    } catch { return null; }
  }

  function fromFxSnapshot(snapshot) {
    if (snapshot?.schemaVersion !== 1 || snapshot.contractVersion !== 'fred-daily/1.0.0' ||
        !Array.isArray(snapshot.series)) return [];
    return snapshot.series.filter(item => item?.family === 'fx' && /^[A-Z]{3}\/[A-Z]{3}$/.test(item.id))
      .map(item => {
        const hasRate = snapshot.verified_provider_refresh === true &&
          Number.isFinite(item.value) && item.value > 0 && day(item.date);
        return { pair: item.id, rate: hasRate ? item.value : null, observed: hasRate ? item.date : null,
          unit: clean(item.unit), method: item.derived ? 'Cross' : 'Direct' };
      });
  }

  async function loadFx() {
    return fromFxSnapshot(await file('fred-latest.json'));
  }

  async function masterData() {
    if (root.MARKET_OFFLINE?.master) return { master: root.MARKET_OFFLINE.master, masterSource: 'Bundled Master Pivot' };
    let local;
    try { local = await storedMaster(); } catch { /* Storage is optional. */ }
    return local ? { master: local, masterSource: 'Browser Master Pivot' } : { master: await file('master-v3.json') };
  }

  async function load({ publicOnly = false } = {}) {
    const master = publicOnly ? file('master-v3.json').then(master => ({ master })) : masterData();
    const [snapshot, watchlist, prices] = await Promise.all([master, file('default-bond-watchlist.json'),
      file('Bond Prices - Type JSON - 16-Nov-03.10.json')]);
    let savedIds = [];
    if (!publicOnly) {
      try {
        const workspace = JSON.parse(root.localStorage?.getItem('market-hub-v3-workspace') || '{}');
        if (Array.isArray(workspace.watchlists)) savedIds = workspace.watchlists.flatMap(w => Array.isArray(w?.ids) ? w.ids : []);
      } catch { /* Private browsing and malformed saved workspaces leave the default list intact. */ }
    }
    return fromSources({ ...snapshot, watchlist, prices, savedIds });
  }

  return { load, loadFx, fromSources, fromFxSnapshot, enrich };
});
