// Run against the locally served UI or Pages artifact. MARKET_PRICES_ROOT can
// point to a local market-prices checkout for the two historical snapshots.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { PDFDocument, PDFName } = require('../site/vendor/pdf-lib-1.17.1.min.js');
const name = PDFName.of;

async function download(page, label) {
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 180000 }),
    page.locator('#nv-pdf-form button[type=submit]').click(),
  ]);
  if (process.env.PDF_OUTPUT_DIR) await file.saveAs(path.join(process.env.PDF_OUTPUT_DIR, label + '.pdf'));
  const pdf = await PDFDocument.load(await fs.readFile(await file.path()));
  const refs = pdf.getPages().map(p => p.ref.toString());
  const destination = entry => refs.indexOf(entry.lookup(name('Dest')).get(0).toString()) + 1;
  const bookmarks = [];
  let item = pdf.catalog.lookup(name('Outlines')).lookup(name('First'));
  while (item) {
    bookmarks.push({ title: item.lookup(name('Title')).decodeText(), page: destination(item) });
    item = item.lookup(name('Next'));
  }
  const links = pdf.getPage(0).node.Annots();
  const targets = Array.from({ length: links.size() }, (_, i) => destination(links.lookup(i)));
  assert.deepEqual(targets, bookmarks.map(item => item.page), 'Contents and bookmarks must agree');
  assert(targets.every(number => number >= 2 && number <= refs.length));
  assert.deepEqual(targets, [...targets].sort((a,b)=>a-b), 'Contents groups follow the PDF page order');
  console.log(label, refs.length, 'pages,', targets.length, 'linked sections');
  return { bookmarks, count: refs.length };
}

(async () => {
  const url = new URL('nvda-history.html', process.env.SITE_URL || 'http://127.0.0.1:8789/');
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ acceptDownloads: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // The report should work even when the optional embedded article is offline.
    await page.route('**/standalone-nvda-customer-revenue-*/**', route => route.abort());
    await page.route('**/standalone-nvda-sales-and-valuation-*/**', route => route.abort());
    if (process.env.MARKET_PRICES_ROOT) {
      for (const suffix of ['2026-11-27/monthly.json', '2026-11-27-r2/financials.json']) {
        await page.route('**/market-prices/nvda-history/' + suffix, route => route.fulfill({
          path: path.join(process.env.MARKET_PRICES_ROOT, 'nvda-history', suffix),
          headers: { 'Access-Control-Allow-Origin': '*' },
        }));
      }
    }
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.locator('body[data-nvda-history=ready]').waitFor();
    const linked = page.locator('#pdf-reports [data-nvdr-book]');
    assert.equal(await linked.count(), 2);
    for (const [key, pages] of [['valuation',3], ['products',17]]) {
      const card = page.locator('#pdf-reports [data-nvdr-book="' + key + '"]');
      assert.equal(Number(await card.getAttribute('data-count')), pages);
      const url = await card.locator('a[download]').getAttribute('href');
      assert(url.endsWith('.pdf'));
      assert.equal(await card.locator('.nvdr-open').getAttribute('href'), url+'#page=1');
      assert(await card.locator('.nvdr-read').isVisible());
    }
    const titles = await page.evaluate(() => CompanyResearchPdf.pagesFor('NVDA').map(entry => entry.title));
    assert(titles.length >= 3);
    const research = titles.map((title, i) => ({ title, page: i + 2 }));
    const choice = page.locator('#nv-pdf-form input[value=customer-revenue]');
    await page.locator('#nv-full-print').click();
    assert(await choice.isChecked());
    const full = await download(page, 'nvda-default');
    assert.deepEqual(full.bookmarks.slice(0, titles.length), research);
    assert.deepEqual(full.bookmarks[titles.length], { title: 'Financials', page: titles.length + 2 });
    const extras = full.bookmarks.map(item=>item.title).filter(title=>title.startsWith('Peer share prices')||title.startsWith('NVDA event moves'));
    assert.deepEqual(extras, ['Peer share prices · AI chips','Peer share prices · Chip supply','Peer share prices · Cloud',
      'NVDA event moves · 1–5','NVDA event moves · 6–10','NVDA event moves · 11–15']);
    const ranked = await page.evaluate(() => {
      const rows = NvdaPdfComparisons.rankedEvents(NvdaMarketEvents, NvdaMarketEventPrices.forEvent);
      return {count:rows.length, mixed:rows.some(row=>row.rates.some(rate=>rate < 0)),
        ordered:rows.every((row,i)=>i===0 || rows[i-1].max>=row.max)};
    });
    assert.deepEqual(ranked,{count:15,mixed:true,ordered:true});
    await page.locator('[data-nv-pdf-download]').last().click();
    for (const box of await page.locator('#nv-pdf-form input:not([value=customer-revenue])').all()) await box.uncheck();
    const selected = await download(page, 'nvda-research');
    assert.deepEqual(selected, { bookmarks: research, count: titles.length + 1 });
    await page.locator('#nv-full-print').click();
    await choice.uncheck();
    assert(await page.locator('#nv-pdf-form button[type=submit]').isDisabled());
    await page.locator('#nv-pdf-form input[value=credit]').check();
    const other = await download(page, 'nvda-credit');
    assert.deepEqual(other, { bookmarks: [{ title: 'Credit', page: 2 }], count: 2 });
    if (process.env.PDF_OUTPUT_DIR) {
      await page.locator('#nv-full-print').click();
      for (const box of await page.locator('#nv-pdf-form input').all()) await box.check();
      const complete = await download(page, 'nvda-all');
      assert(complete.bookmarks.some(item=>item.title==='Peer balance sheets'));
      assert(complete.bookmarks.some(item=>item.title.startsWith('What if NVDA is ')));
      await page.locator('#nv-full-print').click();
      for (const box of await page.locator('#nv-pdf-form input:not([value=peer-shares])').all()) await box.uncheck();
      const peer = await download(page, 'nvda-peer-groups');
      assert.deepEqual(peer, {count:4,bookmarks:extras.slice(0,3).map((title,i)=>({title,page:i+2}))});
    }
    const comparison = await page.evaluate(() => {
      window.dispatchEvent(new Event('beforeprint'));
      const report = document.getElementById('nv-statement-print');
      const title = report.querySelector('h1').textContent;
      const full = report.classList.contains('nv-print-full');
      window.dispatchEvent(new Event('afterprint'));
      return { title, full };
    });
    assert.deepEqual(comparison, { title: 'NVIDIA peer financial comparison', full: false });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
