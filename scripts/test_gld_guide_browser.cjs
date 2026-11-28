const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

const base = new URL('tools/gld-strategy.html',process.env.SITE_URL || 'http://127.0.0.1:8789/');
const ko = '?mode=historical&quote=Q04&date=2020-04-14#path-rebound';

async function withHubNavigation(page) {
  // Raw site/ lacks the primary navigation that the Pages build injects. Exercise
  // the real stylesheet and script locally, and the unmodified document on Pages.
  if (['localhost','127.0.0.1','[::1]'].includes(base.hostname)) {
    await page.route(url=>url.pathname===base.pathname,async route=>{
      const response = await route.fetch();
      let html = await response.text();
      if (!html.includes('id="hub-primary-assets"')) {
        const nav = '<link id="hub-primary-assets" rel="stylesheet" href="../Primary Navigation - Type CSS - 16-Nov-16.06.css">'+
          '<script defer src="../Primary Navigation - Type JS - 16-Nov-16.06.js"></script>';
        html=html.replace('</head>',nav+'</head>');
      }
      await route.fulfill({response,body:html});
    });
  }
  // To exercise a candidate against deployed markup, pricing, and navigation:
  // set SITE_URL to Pages and GLD_GUIDE_LOCAL_ASSETS=1.
  if (process.env.GLD_GUIDE_LOCAL_ASSETS==='1') {
    for (const asset of ['gld-guide.css','gld-guide-player.js','gld-guide.js']) {
      const url = new URL(asset,base);
      await page.route(u=>u.origin===url.origin && u.pathname===url.pathname,route=>
        route.fulfill({path:path.resolve(__dirname,'../site/tools',asset)}));
    }
  }
}

async function assertHitTarget(page, selector, label) {
  // A mobile navigation flyout is in the browser top layer. Bounds of its
  // toolbar alone miss the Search link that used to cover the second launch.
  function obstruction(selector) {
    const target = document.querySelector(selector);
    if (!target) return 'missing '+selector;
    const box=target.getBoundingClientRect();
    for (const [x,y] of [[.5,.5],[.2,.5],[.8,.5],[.5,.25],[.5,.75]]) {
      const px=box.x+x*box.width, py=box.y+y*box.height;
      const hit=document.elementFromPoint(px,py);
      if (!target.contains(hit)) {
        const link=hit?.closest('a');
        return Math.round(px)+','+Math.round(py)+' hits '+(link?.href || hit?.tagName || 'outside the viewport');
      }
    }
    return null;
  }
  const end=Date.now()+3000;
  let blocked;
  do {
    blocked=await page.evaluate(obstruction,selector);
    if (!blocked) return;
    await page.waitForTimeout(50);
  } while (Date.now()<end);
  assert.fail(label+' ('+page.viewportSize().width+'px): '+blocked);
}

async function checkMenu(browser,width) {
  const page=await browser.newPage({viewport:{width,height:840},reducedMotion:'reduce'});
  try {
    await withHubNavigation(page);
    await page.goto(base+'?mode=historical');
    await page.locator('html.hub-primary-ready .hub-primary-group').first().waitFor();
    await page.evaluate(()=>window.scrollTo(0,0));
    const group=page.locator('.hub-primary-group').filter({has:page.getByRole('button',{name:'News subsections'})});
    await group.locator('.hub-primary-link').hover();
    const menu=group.locator('.hub-primary-dropdown');
    await menu.waitFor({state:'visible'});
    if (width<600) assert(await menu.evaluate(el=>el.matches(':popover-open')),'Expected the real mobile top-layer menu');
    await menu.evaluate(el=>{ el.scrollTop=el.scrollHeight; });
    await assertHitTarget(page,'.hub-primary-dropdown:not([hidden]) a[data-nav-art="search"]','Search inside News menu');
    await assertHitTarget(page,'#play-walkthrough','Launcher with News menu open');
    await page.locator('#play-walkthrough').click();
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.locator('html.hub-primary-ready:not(.hub-primary-hidden)').waitFor({state:'attached'});
    await assertHitTarget(page,'.gld-guide-next','Next after launch');
    await assertHitTarget(page,'.gld-guide-close','Stop after launch');
    await page.locator('.gld-guide-close').click();
    await assertHitTarget(page,'#play-walkthrough','Launcher after Stop');
  } finally { await page.close(); }
}

async function checkPlayback(browser,width,height) {
  const page = await browser.newPage({
    viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'
  });
  try {
    await withHubNavigation(page);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.addInitScript(() => {
      window.guideSpoken = [];
      window.guideCanceled = 0;
      Object.defineProperty(window, 'SpeechSynthesisUtterance', {value:class { constructor(text) { this.text=text; } }});
      Object.defineProperty(window, 'speechSynthesis', {value:{
        getVoices:()=>[], cancel(){ window.guideCanceled++; },
        speak(utterance){ window.guideSpoken.push(utterance); utterance.onstart?.(); }
      }});
    });
    const trigger=page.locator('#play-walkthrough'), next=page.locator('.gld-guide-next');
    const previous=page.locator('.gld-guide-prev'), voice=page.locator('.gld-guide-voice');
    const confirm=page.locator('.gld-guide-confirm'), cancel=page.locator('.gld-guide-cancel');
    const replay=page.locator('.gld-guide-repeat'), speed=page.locator('.gld-guide-speed');
    const caption=page.locator('.gld-guide-caption'), stop=page.locator('.gld-guide-close');
    const date=page.locator('#path-rebound input[type=range]');
    const chart=page.locator('#path-rebound .play-chart svg');
    const target=page.locator('.gld-guide-active-target');
    const chartMarkers=new Map();
    async function selected(day,fixing,key,amount) {
      assert.equal(await date.inputValue(),day);
      assert.match(await caption.innerText(),fixing);
      assert.match(await chart.getAttribute('aria-label'),fixing);
      const x=Number(await chart.locator('line[x1]').getAttribute('x1'));
      assert(x>0,'The chart should mark the active date.');
      if (chartMarkers.has(day)) assert.equal(x,chartMarkers.get(day),'Replay should leave the chart marker in place.');
      else {
        assert(![...chartMarkers.values()].includes(x),'Changing the fixing should move the marker.');
        chartMarkers.set(day,x);
      }
      const reading=await caption.evaluate(el=>{
        const dock=el.closest('.gld-guide-dock'), toolbar=dock.querySelector('.gld-guide-toolbar');
        const bounds=el.getBoundingClientRect();
        return {dockScroll:dock.scrollTop,captionScroll:el.scrollTop,
          clippedPixels:Math.max(el.scrollHeight-el.clientHeight,toolbar.getBoundingClientRect().bottom-bounds.top,
            bounds.bottom-dock.getBoundingClientRect().bottom)};
      });
      assert(reading.dockScroll===0 && reading.captionScroll===0 && reading.clippedPixels<=1,
        'The Q04 caption should fit on arrival at '+width+'px, day '+day+': '+JSON.stringify(reading));
      if (key) {
        assert.match(await target.innerText(),amount);
        assert.equal(await target.getAttribute('data-guide-post'),key);
      }
      await page.locator('.gld-guide-spotlight').waitFor();
    }
    async function spoken(count,rate,words) {
      const result=await page.evaluate(()=>({
        count:window.guideSpoken.length,
        rate:window.guideSpoken.at(-1)?.rate,
        text:window.guideSpoken.at(-1)?.text
      }));
      assert.equal(result.count,count);
      if (rate!==undefined) {
        assert.equal(result.rate,rate);
        assert.match(result.text,words);
      }
      return result.text;
    }
    const koDate=/14 Apr(?:il)? 2020/, coverDate=/17 Apr(?:il)? 2020/, buyDate=/23 Apr(?:il)? 2020/;
    await page.goto(base+ko);
    await page.locator('html.hub-primary-ready').waitFor({state:'attached'});
    await trigger.tap();
    assert.equal(await page.locator('[data-guide-start]').count(),1);
    await selected('18',koDate);
    assert.equal(await stop.innerText(),'Stop');
    assert.match(await replay.innerText(),/Replay/);
    await spoken(0);

    await voice.tap();
    await confirm.waitFor();
    await spoken(0);
    await cancel.tap();
    await confirm.waitFor({state:'hidden'});
    await voice.tap();
    await confirm.waitFor();
    await page.keyboard.press('Escape');
    await confirm.waitFor({state:'hidden'});
    await selected('18',koDate);
    await spoken(0);
    await next.tap();
    await selected('21',coverDate,'decu',/225\.24/);
    await spoken(0);
    await previous.tap();
    await selected('18',koDate);
    await speed.tap();
    await spoken(0);

    // Retapping the opener at the same location must not confirm a voice prompt.
    const voiceRect=await voice.boundingBox();
    await voice.tap();
    await confirm.waitFor();
    await page.touchscreen.tap(voiceRect.x+voiceRect.width/2,voiceRect.y+voiceRect.height/2);
    await spoken(0);
    if (!await confirm.isVisible()) await voice.tap();
    await confirm.tap();
    await spoken(1,1.25,koDate);
    await selected('18',koDate);

    await page.evaluate(()=>{
      const first=window.guideSpoken.at(-1);
      window.staleVoiceEnd=first.onend;
      window.staleVoiceError=first.onerror;
    });
    const beforeSpeed=await page.evaluate(()=>window.guideCanceled);
    await speed.tap();
    await spoken(1,1.25,koDate);
    assert.equal(await page.evaluate(()=>window.guideCanceled),beforeSpeed);
    await replay.tap();
    await spoken(2,.85,koDate);
    await selected('18',koDate);
    assert(await page.evaluate(()=>window.guideCanceled)>beforeSpeed,'Replay should replace the current narration.');
    await page.evaluate(()=>{ window.staleVoiceEnd?.(); window.staleVoiceError?.(); });

    await next.tap();
    await selected('21',coverDate,'decu',/225\.24/);
    const saleSpeech=await spoken(3,.85,/225 US dollars and 24 cents/);
    assert.match(saleSpeech,coverDate);
    assert.match(await caption.innerText(),/225\.24/);
    assert.match(await caption.innerText(),/169\.80/);
    assert.match(await caption.innerText(),/158\.57/);
    assert.match(await caption.innerText(),/21\.59/);
    const ledger=page.locator('.gld-guide-workings');
    assert.match(await ledger.textContent(),/814\.44/);
    assert.match(await ledger.textContent(),/792\.85/);
    await page.evaluate(()=>window.guideSpoken.at(-1).onend?.());
    await selected('21',coverDate,'decu',/225\.24/);
    await speed.tap();
    await spoken(3,.85,coverDate);
    await replay.tap();
    assert.equal(await spoken(4,1,coverDate),saleSpeech);
    await selected('21',coverDate,'decu',/225\.24/);

    await page.locator('.gld-guide-evidence summary').tap();
    assert(await caption.evaluate(el=>{
      const dock=el.closest('.gld-guide-dock');
      dock.scrollTop=dock.scrollHeight;
      return dock.scrollTop>0;
    }), 'Expand the workings and scroll to reproduce the next-step reset.');
    await next.tap();
    await selected('25',buyDate,'hold',/964\.16/);
    assert.match(await caption.innerText(),/161\.71.*163\.34.*922\.58/);
    const buySpeech=await spoken(5,1,/964 US dollars and 16 cents/);
    assert.match(buySpeech,buyDate);
    const beforeStop=await page.evaluate(()=>{
      const utterance=window.guideSpoken.at(-1);
      window.staleVoiceEnd=utterance.onend;
      window.staleVoiceError=utterance.onerror;
      return window.guideCanceled;
    });
    await stop.tap();
    assert(await page.evaluate(()=>window.guideCanceled)>beforeStop,'Stop should cancel active narration.');
    await page.evaluate(()=>{ window.staleVoiceEnd?.(); window.staleVoiceError?.(); });
    assert.equal(await page.locator('.gld-guide-dock,.gld-guide-active-target').count(),0);
    assert.equal(await date.inputValue(),'25');
    assert.match(await chart.getAttribute('aria-label'),buyDate);

    // Restart from another user-selected fixing and skip directly to a fresh winner.
    await page.locator('#path-rebound .replay-cell[data-index="3"][data-day="18"]').tap();
    await assertHitTarget(page,'#play-walkthrough','Restart after selecting the Q04 KO');
    await trigger.tap();
    await selected('18',koDate);
    await spoken(5);
    await replay.tap();
    if (await cancel.isVisible()) await cancel.tap();
    await spoken(5);
    await next.tap();
    await selected('21',coverDate,'decu',/225\.24/);
    await spoken(5);
    await voice.tap();
    await confirm.tap();
    await spoken(6,1,coverDate);
    const beforeMute=await page.evaluate(()=>window.guideCanceled);
    await voice.tap();
    assert(await page.evaluate(()=>window.guideCanceled)>beforeMute,'Voice off should cancel active narration.');
    await next.tap();
    await selected('25',buyDate,'hold',/964\.16/);
    await spoken(6);
    await stop.tap();

    if (width===390) {
      await page.locator('#walkthrough-script summary').tap();
      await page.selectOption('#guide-line','leaderKo');
      const edit=page.locator('#guide-line-text');
      await edit.fill((await edit.inputValue())+' Editing test.');
      await page.tap('#guide-save');await page.reload();
      await trigger.tap();assert.match(await caption.innerText(),/Editing test/);
      await stop.tap();
      await page.goto(base+'?mode=historical&quote=Q04&date=2021-03-18#path-rebound');
      await trigger.tap();assert.equal(await date.inputValue(),'252');assert(await next.isDisabled());
      await stop.tap();await page.goto(base+'?mode=historical#path-bear');
      await page.locator('#path-bear .replay-cell[data-index="0"][data-day="0"]').tap();
      await trigger.tap();assert.match(await caption.innerText(),/matur/i);assert(await next.isDisabled());
    }
    assert.deepEqual(errors,[]);
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  try {
    for (const [width,height] of [[320,568],[390,844]]) await checkPlayback(browser,width,height);
    for (const width of [320,390,1280]) await checkMenu(browser,width);
    console.log('Silent launch, explicit voice consent, speed, replay, readable captions, and chart/P&L sync passed at 320×568 and 390×844 with touch. Navigation hit targets passed at 320px, 390px and 1280px.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
