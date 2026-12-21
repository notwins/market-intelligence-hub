/* Refresh the peer total-return factors from matched closes in the public Hub feed.
   node scripts/build_nvda_peer_adjustments.cjs [start] [end] */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const E = require('../site/cross-asset-engine.js');
const P = require('../site/share-prices.js');
const { factors } = require('./build_cross_asset_adjustments.cjs');

async function build(start = '2024-12-02', end = E.completed()) {
  if (!E.dateOK(start) || !E.dateOK(end) || end <= start || end > E.completed()) {
    throw Error('Choose completed dates');
  }
  const read = async url => {
    const response = await fetch(url, { signal: AbortSignal.timeout(18000) });
    if (!response.ok) throw Error('HTTP ' + response.status);
    return response;
  };
  global.document = { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null };
  const archive = 'https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/nvda-history/2026-11-27-r2/financials.json';
  const [{ companies }] = await Promise.all([(await read(archive)).json(), P.refresh(true)]);
  if (companies.length !== 31) throw Error('Unexpected peer universe');
  const expected = { '2222.SR':'SAR', '005930.KS':'KRW', '000660.KS':'KRW', '601939.SS':'CNY', '688825.SS':'CNY' };
  const roster = new Map(companies.map(company => [company.symbol, company]));
  for (const symbol of E.roster) {
    if (!roster.has(symbol)) roster.set(symbol, { symbol, quoteCurrency:expected[symbol] || 'USD' });
  }
  const listings = [...roster.values()];
  const series = {}, failures = {};
  const query = '?period1=' + Date.parse(E.shift(start, -1)) / 1000 + '&period2='
    + Date.parse(E.shift(end, 1)) / 1000 + '&interval=1d&events=splits';
  let throttled = false;
  async function collect(company) {
    const ticker = company.symbol;
    if (E.holds[ticker] || throttled) return;
    try {
      const listing = await P.series(ticker), item = listing.item;
      if (item.ticker !== ticker || item.currency !== company.quoteCurrency || item.provider !== 'Yahoo Finance'
          || item.asset_type !== 'equity' || item.basis !== 'source_close_not_total_return') throw Error('Unexpected Hub listing');
      const url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ticker) + query;
      const result = await read(url);
      const verified = factors(listing, Buffer.from(await result.arrayBuffer()), url, start, end);
      series[ticker] = verified;
    } catch (error) {
      failures[ticker] = error.message;
      if (error.message === 'HTTP 429') throttled = true;
      console.warn(ticker, error.message);
    }
  }
  for (let i = 0; i < listings.length && !throttled; i += 3) {
    await Promise.all(listings.slice(i, i + 3).map(collect));
  }
  if (throttled || Object.keys(failures).length || !Object.keys(series).length) {
    throw Error('Could not verify the complete adjustment snapshot');
  }
  const sorted = Object.fromEntries(Object.entries(series).sort(([a], [b]) => a.localeCompare(b)));
  const file = path.join(__dirname, '../site/data/nvda-peer-adjustments.json');
  fs.writeFileSync(file, JSON.stringify({ start, end, series: sorted }) + '\n');
  console.log('Verified adjustment factors for', Object.keys(series).length, 'listings');
}

build(...process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
