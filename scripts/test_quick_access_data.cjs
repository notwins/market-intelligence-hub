'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../site/v3-core.js');
const api = require('../site/quick-access-data.js');
const master = require('../site/data/master-v3.json');
const watchlist = require('../site/data/default-bond-watchlist.json');
const prices = require('../site/data/Bond Prices - Type JSON - 16-Nov-03.10.json');
const fxSnapshot = require('../site/data/fred-latest.json');
const sources = { master, watchlist, prices };
const before = JSON.stringify(sources);
const all = api.fromSources(sources);
assert.deepEqual(all.errors, []);
assert.equal(all.masterDate, master.snapshot.filenameDate);
assert.equal(all.watchlist.length, 30);
assert.deepEqual(all.watchlist.map(r => r.isin), watchlist.rows.map(r => r.isin));
assert.equal(all.watchlist.filter(r => r.name.includes('US Treasury')).length, 29);
const masterBonds = master.records.filter(r => /bond/i.test(r.category));
assert.deepEqual(all.bonds.map(r => [r.isin, r.currency]), masterBonds.map(r => [r.isin, r.currency]));
assert.ok(all.bonds.some(r => r.currency === 'AUD'));
assert.deepEqual(all.shares.map(r => [r.security, r.isin, r.currency, r.lastPrice]),
  master.records.filter(r => r.category === 'Shares').map(r => [r.name, r.isin, r.currency, r.lastPrice]));
const fx = api.fromFxSnapshot(fxSnapshot);
assert.deepEqual(fx.map(r => r.pair), fxSnapshot.series.filter(r => r.family === 'fx').map(r => r.id));
const cross = fxSnapshot.series.find(r => r.id === 'CHF/SGD');
assert.deepEqual(fx.find(r => r.pair === cross.id),
  { pair: cross.id, rate: cross.value, observed: cross.date, unit: cross.unit, method: 'Cross' });
assert.deepEqual(api.fromFxSnapshot(null), []);
const unverified = api.fromFxSnapshot({ ...fxSnapshot, verified_provider_refresh: false });
assert.deepEqual(unverified.map(r => r.pair), fx.map(r => r.pair));
assert.ok(unverified.every(r => r.rate === null && r.observed === null));
for (const currency of ['USD', 'SGD']) {
  const expected = master.records.filter(m => m.currency === currency && /bond/i.test(m.category));
  assert.deepEqual(all[currency.toLowerCase()].map(m => m.isin), expected.map(m => m.isin));
  assert.deepEqual(all.unclassified[currency].map(m => m.isin),
    master.records.filter(m => m.currency === currency && !m.category).map(m => m.isin));
}
for (const item of all.watchlist) {
  const raw = master.records.find(m => m.isin === item.isin && m.currency === item.currency);
  const instrument = prices.instruments.find(m => m.isin === item.isin && m.currency === item.currency);
  const q = prices.latest[instrument.id];
  assert.equal(item.lastPrice, raw.lastPrice);
  assert.equal(item.ar, raw.ar);
  assert.equal(item.date, q?.date ?? null);
  assert.equal(item.source, q?.source ?? null);
  assert.equal(item.bid, q?.bid ?? null);
  assert.equal(item.ask, q?.ask ?? null);
  assert.equal(item.yieldPct, q?.yield_pct ?? null);
  assert.equal(item.yieldBasis, q?.yield_basis ?? null);
  assert.equal(item.status, !q ? 'unavailable' : prices.checks[instrument.id]?.status === 'ok' ? 'saved' : 'retained');
}

// Use only public market records. Cover exact identity, missing legs and stale-source handling
// independently of which day the public quote build last succeeded.
const first = watchlist.rows[0];
const instrument = prices.instruments.find(m => m.isin === first.isin);
const masterItem = master.records.find(r => r.isin === first.isin);
const small = { ...master, records: [masterItem] };
const feed = {
  schema_version: 1, instruments: [instrument],
  latest: { [instrument.id]: { date: '2026-11-10', source: 'WSJ', bid: 89.125, ask: null,
    yield_pct: 0, yield_basis: 'Asked yield' } },
  checks: { [instrument.id]: { status: 'unavailable', checked_at: '2026-11-12' } }
};
const partial = api.fromSources({ master: small, watchlist, prices: feed });
const retained = partial.watchlist[0];
assert.equal(retained.status, 'retained');
assert.equal(retained.date, '2026-11-10');
assert.equal(retained.bid, 89.125);
assert.equal(retained.ask, null);
assert.equal(retained.yieldPct, 0);
assert.equal(retained.lastPrice, masterItem.lastPrice);
assert.equal(partial.watchlist[1].status, 'unavailable');
const [matched, foreign, provisional, mismatch, otherDay] = api.enrich([
  { ...first, review: true }, { ...first, currency: 'SGD' }, { ...first, provisional: true },
  { ...first, coupon: first.coupon + 1 }, { ...first, maturity: '2055-03-30' }
], partial.quotes);
assert.equal(matched.review, true);
assert.equal(matched.bid, retained.bid);
assert.equal(matched.ar, masterItem.ar);
assert.equal(provisional.provisional, true);
for (const r of [foreign, provisional, mismatch, otherDay]) {
  assert.equal(r.status, 'unavailable');
  assert.equal(r.lastPrice, null);
  assert.equal(r.bid, null);
  assert.equal(r.review, false);
}
assert.equal(mismatch.referenceConflict, true);
assert.equal(otherDay.referenceConflict, true);
assert.equal(foreign.referenceConflict, false);
const ambiguous = api.fromSources({ master: small, watchlist, prices: { ...feed, instruments: [instrument, instrument] } });
assert.equal(ambiguous.watchlist[0].status, 'unavailable');
assert.ok(ambiguous.errors.length);
const invalid = { ...feed, latest: { [instrument.id]: { ...feed.latest[instrument.id], date: '2026-02-31' } } };
assert.equal(api.fromSources({ master: small, watchlist, prices: invalid }).watchlist[0].status, 'unavailable');
const noPrices = api.fromSources({ master: small, watchlist });
assert.ok(noPrices.errors.length);
assert.equal(noPrices.watchlist[0].bid, null);
assert.equal(noPrices.watchlist[0].lastPrice, masterItem.lastPrice);
const [reference] = api.enrich([first], noPrices.quotes);
assert.equal(reference.source, 'Master Pivot');
assert.equal(reference.date, null);
assert.equal(reference.bid, masterItem.bid);
assert.equal(reference.ask, masterItem.ask);
assert.equal(reference.yieldPct, null);
const noMaster = api.fromSources({ master: { ...small, records: [{ ...masterItem, bid: 1 }] }, watchlist, prices: feed });
assert.ok(noMaster.errors.length);
assert.equal(noMaster.usd.length, 0);
assert.equal(noMaster.watchlist[0].bid, retained.bid);
assert.equal(noMaster.watchlist[0].lastPrice, null);
assert.equal(noMaster.bonds.length, watchlist.rows.length);
assert.equal(noMaster.shares.length, 0);
assert.deepEqual(api.fromSources({}).watchlist, []);

// Simulate a browser with an imported master, duplicate saved IDs and a non-bond security.
const extra = master.records.find(m => m.raw.Name === 'TEMASEK FINANCIAL I LTD' &&
  m.currency === 'USD' && !watchlist.rows.some(w => w.isin === m.isin));
const share = master.records.find(m => m.category === 'Shares');
const local = { ...master, records: [masterItem, extra, share] };
const files = [], requests = [];
let savedListReads = 0;
const browser = {
  MarketCore: core,
  indexedDB: { open(name, version) {
    requests.push([name, version]);
    const request = { result: { close() {}, transaction(store, mode) {
      requests.push([store, mode]);
      return { objectStore: () => ({ get(key) {
        requests.push([key]);
        const read = { result: local };
        queueMicrotask(() => read.onsuccess());
        return read;
      } }) };
    } } };
    queueMicrotask(() => request.onsuccess());
    return request;
  } },
  localStorage: { getItem() {
    savedListReads++;
    return JSON.stringify({ watchlists: [{ ids: [extra.id, extra.id, share.id, masterItem.id] }] });
  } },
  fetch: async url => {
    files.push(url);
    return { ok: true, json: async () => url.includes('watchlist') ? watchlist : url.includes('master') ? small : feed };
  }
};
vm.runInNewContext(fs.readFileSync(require.resolve('../site/quick-access-data.js'), 'utf8'), { window: browser });
(async () => {
  const view = await browser.QuickAccessData.load();
  assert.deepEqual(requests, [['market-intelligence-v3', 1], ['snapshots', 'readonly'], ['master']]);
  assert.equal(view.masterSource, 'Browser Master Pivot');
  assert.equal(view.watchlist.length, 31);
  assert.equal(view.watchlist.at(-1).isin, extra.isin);
  assert.deepEqual(files.sort(), ['data/Bond Prices - Type JSON - 16-Nov-03.10.json', 'data/default-bond-watchlist.json']);
  files.length = 0;
  browser.MARKET_OFFLINE = { master: local };
  const publicView = await browser.QuickAccessData.load({ publicOnly: true });
  assert.equal(publicView.masterSource, 'Published Master Pivot');
  assert.equal(publicView.watchlist.length, 30);
  assert.ok(publicView.bonds.every(r => r.isin !== extra.isin));
  assert.equal(publicView.shares.length, 0);
  assert.equal(requests.length, 3);
  assert.equal(savedListReads, 1);
  assert.deepEqual(files.sort(), ['data/Bond Prices - Type JSON - 16-Nov-03.10.json', 'data/default-bond-watchlist.json', 'data/master-v3.json']);
  browser.MARKET_OFFLINE = { master: small };
  browser.localStorage.getItem = () => { throw Error('Storage blocked'); };
  assert.equal((await browser.QuickAccessData.load()).masterSource, 'Bundled Master Pivot');
  assert.equal(requests.length, 3);
  delete browser.MARKET_OFFLINE;
  delete browser.indexedDB;
  const online = await browser.QuickAccessData.load();
  assert.equal(online.masterSource, 'Published Master Pivot');
  assert.equal(online.watchlist.length, 30);
  browser.fetch = async () => { throw Error('Unavailable'); };
  assert.equal((await browser.QuickAccessData.load()).errors.length, 3);
  assert.equal(JSON.stringify(sources), before, 'Public snapshots changed');
  console.log('My Watchlist data passed:', all.bonds.length, 'bonds,', fx.length, 'FX pairs,', all.shares.length, 'shares.');
})().catch(error => { console.error(error); process.exitCode = 1; });
