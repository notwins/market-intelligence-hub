// Run against the immutable public report. Intercept only the Hub display script.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const base='https://notwins.github.io/market-intelligence-content/research/';
const report=base+'standalone-nvda-sn-pricing-2026-12-29-r2/index.html?mih-view=original#tenor-12m';

(async()=>{
  const browser=await chromium.launch(process.env.EDGE?{channel:'msedge'}:{});
  try{
    const page=await browser.newPage({viewport:{width:390,height:900}});
    const script=path.join(__dirname,'../site/archive-navigation.js');
    await page.route('**/market-intelligence-hub/archive-navigation.js',r=>
      r.fulfill({path:script,contentType:'text/javascript'}));
    await page.goto(report,{waitUntil:'domcontentloaded'});
    await page.locator('#tenor-12m .table-scroll').waitFor();
    await page.evaluate(()=>document.fonts.ready);
    for(const width of [390,320,360,430,768,1480]){
      await page.setViewportSize({width,height:900});
      const sizes=await page.evaluate(()=>({
        page:document.documentElement.scrollWidth,
        tables:[...document.querySelectorAll('.grids .table-scroll')].map(t=>
          ({extra:t.scrollWidth-t.clientWidth,tabIndex:t.tabIndex}))
      }));
      assert.equal(sizes.page,width);
      assert.equal(sizes.tables.length,4);
      assert(sizes.tables.every(t=>t.tabIndex===0 && (width<390 || !t.extra)));
    }
    await page.setViewportSize({width:390,height:900});
    await page.emulateMedia({media:'print'});
    const cell=page.locator('#tenor-12m td').first();
    assert.equal(await cell.evaluate(e=>getComputedStyle(e).paddingLeft),'6px');
    console.log('SN archive tables fit six screen widths and preserve print spacing');
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1});
