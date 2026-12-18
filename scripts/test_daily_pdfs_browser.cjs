// Run against a locally served Pages artifact. All fixtures are generated in a disposable browser.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {chromium} = require('playwright');
const base = new URL(process.env.SITE_URL || 'http://127.0.0.1:8789/');
assert(['localhost','127.0.0.1','[::1]'].includes(base.hostname));

(async () => {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
  try {
    const page = await browser.newPage({acceptDownloads:true});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent('<h1>First page</h1><h2 style="break-before:page">Second page</h2>');
    const bytes = await page.pdf();
    await page.goto(new URL('quick-access.html', base).href);
    await page.click('.shortcuts a[href="daily-pdfs.html"]');
    await page.waitForSelector('#remember-label');
    assert.equal(await page.locator('#mih-usage').count(), 0);
    // Real filesystem handles exercise IndexedDB persistence without granting access to the host.
    await page.evaluate(async encoded => {
      const folder = await navigator.storage.getDirectory();
      const day = await folder.getDirectoryHandle('2026-01-01', {create:true});
      for (const slot of ['0900','1300']) {
        const dir = await day.getDirectoryHandle(slot, {create:true});
        for (const name of ['Daily-Market-Intel', 'SI-Highlights']) {
          const handle = await dir.getFileHandle(name+'.pdf', {create:true});
          const stream = await handle.createWritable();
          await stream.write(Uint8Array.from(atob(encoded), c => c.charCodeAt(0)));
          await stream.close();
        }
      }
      window.showDirectoryPicker = async () => folder;
    },bytes.toString('base64'));
    const unexpected = [];
    page.on('request', request => {
      if (request.method() !== 'GET' || /SI-Highlights|Daily-Market-Intel/i.test(request.url())) unexpected.push(request.url());
    });
    await page.click('#pick');
    await page.waitForSelector('#cards .reader:nth-child(2) canvas:visible');
    assert.equal(await page.textContent('#totals'),'2 editions · 4 PDFs');
    assert.equal(await page.textContent('#slots [aria-pressed="true"]'),'13:00');
    const first = page.locator('#cards .reader').first();
    await first.locator('.next').click();
    await first.locator('canvas[aria-label*="Page 2 of 2"]').waitFor();
    assert(await first.locator('.next').isDisabled());
    assert.equal(await page.locator('.reader input').last().inputValue(), '1');
    await first.locator('.enlarge').click();
    await page.click('#viewer .plus');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.locator('#viewer input').inputValue(),'1');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#viewer', {state:'hidden'});
    const [download] = await Promise.all([page.waitForEvent('download'),first.locator('.download').click()]);
    assert.equal(download.suggestedFilename(),'Daily-Market-Intel.pdf');
    assert.deepEqual(await fs.readFile(await download.path()),bytes);
    await page.click('#slots button:first-child');
    await page.click('#kinds [data-kind="SI"]');
    assert.equal(await page.locator('#cards .reader:visible').count(),1);
    await page.reload();
    await page.waitForSelector('#cards .reader:nth-child(2) canvas:visible');
    for (const width of [320,390,768,1440]) {
      await page.setViewportSize({width,height:850});
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('.reader .controls')].every(el => el.scrollWidth <= el.clientWidth)));
    }
    await page.click('#manage');
    await page.click('#forget');
    await page.waitForSelector('#collection',{state:'hidden'});
    await page.reload();
    await page.waitForSelector('#pick');
    assert.equal(await page.locator('#cards .reader').count(),0);
    assert.deepEqual(errors,[]);
    assert.deepEqual(unexpected,[]);
    console.log('PASS Daily PDFs folder, editions, controls, download, responsive layout and forget');
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
