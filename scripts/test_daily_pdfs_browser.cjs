// Serve a local Pages artifact. No real mailbox, activation key or remote archive is used.
'use strict';
const assert = require('node:assert/strict');
const {createCipheriv, createHash, randomBytes} = require('node:crypto');
const fs = require('node:fs/promises');
const {chromium} = require('playwright');
const base = new URL(process.env.SITE_URL || 'http://127.0.0.1:8789/');
assert(['localhost','127.0.0.1','[::1]'].includes(base.hostname));
const archive = 'https://market-intel-daily-editions.vercel.app';
const key = randomBytes(32);
const activation = key.toString('base64url');

function encrypt(value, edition) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  if (edition) cipher.setAAD(Buffer.from(edition));
  return Buffer.concat([iv, cipher.update(JSON.stringify(value)), cipher.final(), cipher.getAuthTag()]);
}

(async () => {
  const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
  try {
    const page = await browser.newPage({acceptDownloads:true});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent('<h1>First page</h1><h2 style="break-before:page">Second page</h2>');
    const bytes = await page.pdf();
    const data = bytes.toString('base64');
    const editions = [], requests = [];
    const files = new Map();
    function publish(date, slot) {
      const name = 'Daily-Market-Intel-'+date+'-'+slot+'SGT.pdf';
      const body = encrypt([{name, data}, {name:'SI-Highlights.pdf', data}], date+'/'+slot);
      const file = createHash('sha256').update(body).digest('hex')+'.bin';
      files.set(file, body);
      editions.unshift({date, slot, file, count:2});
      files.set('index.bin', encrypt({version:1, editions}));
      return name;
    }
    const previous = publish('2026-01-01', '1900');
    const morning = publish('2026-01-02', '0900');
    const midday = publish('2026-01-02', '1300');
    const first = page.locator('#cards .reader').first();
    async function expectEdition(name, time) {
      await page.locator('#cards .download[download="'+name+'"]').waitFor();
      await page.waitForSelector('#cards .reader:nth-child(2) canvas:visible');
      assert.equal(await page.textContent('#slots [aria-pressed="true"]'), time);
    }
    await page.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() !== 'GET' || /SI-Highlights|Daily-Market-Intel/i.test(url.href) ||
          url.href.includes(activation) || JSON.stringify(request.headers()).includes(activation)) {
        errors.push('Unexpected outbound request or private data in request');
        return route.abort();
      }
      if (url.origin === base.origin) return route.continue();
      const file = url.pathname.slice(1);
      if (url.origin !== archive || !files.has(file)) {
        errors.push('Unexpected external resource');
        return route.abort();
      }
      requests.push(file);
      return route.fulfill({
        headers:{'Access-Control-Allow-Origin':base.origin, 'Cache-Control':'no-store'},
        contentType:'application/octet-stream', body:files.get(file)
      });
    });
    await page.goto(new URL('quick-access.html', base).href);
    await page.click('.shortcuts a[href="daily-pdfs.html"]');
    await page.waitForSelector('#connect');
    assert.equal(await page.locator('#mih-usage, #pick, #files, input[type="file"], #cards .reader').count(), 0);
    assert(await page.locator('#collection').isHidden());
    // Open a fresh document, as when following the private activation link from outside the Hub.
    await page.goto('about:blank');
    await page.goto(new URL('daily-pdfs.html#key='+activation, base).href);
    await expectEdition(midday, '13:00');
    assert(!new URL(page.url()).hash, 'Activation fragment was not erased');
    assert(await page.locator('#connect').isHidden());
    assert.equal(await page.textContent('#totals'),'3 editions · 6 PDFs');
    assert.equal(await page.locator('#slots button:enabled').filter({hasText:'19:00'}).count(),0);
    assert(requests.includes('index.bin') && requests.includes(editions[0].file));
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
    assert.equal(download.suggestedFilename(),midday);
    assert.deepEqual(await fs.readFile(await download.path()),bytes);
    await page.locator('#slots button').filter({hasText:'09:00'}).click();
    await expectEdition(morning, '09:00');
    await page.click('#kinds [data-kind="SI"]');
    assert.equal(await page.locator('#cards .reader:visible').count(),1);
    await page.click('#older');
    await expectEdition(previous, '19:00');
    assert.equal(await page.inputValue('#date'),'2026-01-01');
    await page.click('#latest');
    await expectEdition(midday, '13:00');
    const evening = publish('2026-01-02', '1900');
    await page.click('#refresh');
    await expectEdition(evening, '19:00');
    assert.equal(await page.textContent('#totals'),'4 editions · 8 PDFs');
    await page.reload();
    await expectEdition(evening, '19:00');
    for (const width of [320,390,768,1440]) {
      await page.setViewportSize({width,height:850});
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('.reader .controls')].every(el => el.scrollWidth <= el.clientWidth)));
    }
    // Reject a damaged authentication tag and keep the last verified edition readable.
    const index = files.get('index.bin');
    index[index.length-1] ^= 1;
    await Promise.all([
      page.waitForResponse(response => response.url().startsWith(archive+'/index.bin')),
      page.click('#refresh')
    ]);
    await page.waitForSelector('#refresh:enabled');
    await page.waitForSelector('#notice');
    await expectEdition(evening, '19:00');
    index[index.length-1] ^= 1;
    await page.click('#lock-device');
    await page.waitForSelector('#collection',{state:'hidden'});
    await page.waitForSelector('#connect');
    assert.equal(await page.locator('#cards .reader').count(),0);
    await page.reload();
    await page.waitForSelector('#connect');
    assert(await page.locator('#collection').isHidden());
    assert.equal(await page.locator('#cards .reader').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS private Daily PDFs activation, editions, exact download, layout, refresh, integrity and lock');
  } finally { await browser.close(); }
})().catch(error => {
  console.error(String(error.stack || error).replaceAll(activation,'[redacted]'));
  process.exitCode = 1;
});
