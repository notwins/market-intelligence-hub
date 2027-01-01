// Run against a served Hub. HUB_URL should include its trailing slash.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const base = process.env.HUB_URL || 'http://127.0.0.1:8765/';
(async () => {
  const browser = await chromium.launch(process.env.EDGE ? {channel:'msedge'} : {});
  try {
    const p = await browser.newPage({viewport:{width:1480,height:940}});
    const errors = [];
    p.on('pageerror',error=>errors.push(error.message));
    const open = () => p.locator('.hub-nav-settings').click();
    const close = async () => {
      await p.keyboard.press('Escape');
      await p.waitForFunction(()=>document.activeElement.matches('.hub-nav-settings'));
    };
    const pick = value => p.locator('#hub-nav-options [data-value="'+value+'"]').click();
    const workspace = async () => {
      await p.goto(base+'v4.html#history/yield',{waitUntil:'domcontentloaded'});
      await p.locator('#history-series').waitFor();
      assert.equal(await p.locator('#display-settings-open:visible, .hub-nav-settings:visible').count(),1);
    };
    await workspace();
    const rail = p.locator('aside.rail');
    assert.equal((await rail.boundingBox()).x,0);
    await p.selectOption('#history-period','5');
    await open();
    await pick('right');
    await pick('compact');
    await p.locator('#hub-nav-options [data-step="5"]').click();
    await close();
    assert((await rail.boundingBox()).x>1000);
    assert((await p.locator('main').boundingBox()).width<=981);
    assert.equal(await p.locator('#history-period').inputValue(),'5');
    await p.goto(base+'quick-access.html',{waitUntil:'domcontentloaded'});
    await open();
    assert.equal(await p.locator('#hub-nav-options output').textContent(),'105%');
    await pick('hidden');
    await close();
    await workspace();
    assert(!await rail.isVisible());
    await p.setViewportSize({width:390,height:844});
    await p.locator('.hub-mobile-menu').click();
    await p.locator('#hub-side-drawer[open] .rail').waitFor();
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>document.activeElement.matches('.hub-mobile-menu'));
    await open();
    await p.locator('#hub-nav-options [data-restore]').click();
    assert.equal(await p.locator('#hub-nav-options output').textContent(),'100%');
    await p.emulateMedia({media:'print'});
    assert(!await p.locator('#hub-nav-options').isVisible());
    await p.emulateMedia({media:'screen'});
    await close();
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.setViewportSize({width:1480,height:940});
    await rail.waitFor();
    assert.equal((await rail.boundingBox()).x,0);
    assert.deepEqual(errors,[]);
    console.log('V4 display and drawer passed.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
