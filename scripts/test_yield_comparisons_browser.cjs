const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});try{for(const width of [1600,390,320]){const page=await browser.newPage({viewport:{width,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto((process.env.TEST_BASE_URL||'http://127.0.0.1:8787')+'/v4.html#history/yield');await page.locator('#history-series').waitFor();
 const first=page.locator('#history-comparison-1'),second=page.locator('#history-comparison-2');await first.locator('[data-tool="history-expand"]').click();assert.equal(await first.locator('.v4-history-side').count(),0);assert.equal(await first.locator('[data-tool="history-expand"]').getAttribute('aria-pressed'),'true');const dimensions=await first.locator('.chart-panel').boundingBox(),view=await page.locator('#view').boundingBox();assert(Math.abs(dimensions.width-view.width)<3);
 await page.locator('#history-add').click();assert.equal(await second.count(),1);assert.notEqual(await page.locator('#history-series-2').inputValue(),await page.locator('#history-series').inputValue());await page.selectOption('#history-series-2','UST 1Y');await page.selectOption('#history-compare-2','UST 30Y');assert.equal(await page.locator('#history-series').inputValue(),'UST 10Y');assert.equal(await page.locator('#history-compare').inputValue(),'UST 5Y');
 await page.selectOption('#history-period','5');assert.equal(await page.locator('#history-period').inputValue(),'5');const ticks=async p=>(await p.locator('svg text.history-date').allTextContents()).filter(t=>/^\d{4}-\d{2}-\d{2}$/.test(t));
 const firstTicks=await ticks(first),secondTicks=await ticks(second);
 assert(firstTicks.length>=2,'weekly chart shows observation dates');
 assert.deepEqual([firstTicks[0],firstTicks.at(-1)],[secondTicks[0],secondTicks.at(-1)]);assert.equal(await page.locator('#history-period').count(),1);
 await page.selectOption('#history-period','all');
 const covidMarker=first.locator('.event-marker-link[aria-label^="10. COVID"] .event-marker-label');
 assert.equal(await covidMarker.count(),1);
 if(width<=760){
  assert.equal(await covidMarker.textContent(),'10');
  assert.match(await first.locator('.history-event-details').textContent(),/10 COVID/);
 }else assert.match(await covidMarker.textContent(),/COVID/);
 const markers=await first.locator('.event-marker-link').evaluateAll(els=>els.map(el=>{const r=el.querySelector('rect').getBoundingClientRect(),t=el.querySelector('text').getBoundingClientRect();return{rect:{x:r.x,y:r.y,right:r.right,bottom:r.bottom},text:{x:t.x,right:t.right}};}));for(let i=0;i<markers.length;i++){const a=markers[i];assert(a.text.x>=a.rect.x-1&&a.text.right<=a.rect.right+1,`marker text fits ${width}`);for(let j=i+1;j<markers.length;j++){const b=markers[j];assert(a.rect.right<=b.rect.x||b.rect.right<=a.rect.x||a.rect.bottom<=b.rect.y||b.rect.bottom<=a.rect.y,`markers do not overlap ${width}`);}}
 await first.locator('[data-tool="history-expand"]').click();assert.equal(await first.locator('.v4-history-side').count(),1);await first.locator('[data-tool="history-expand"]').click();await first.locator('#history-events').uncheck();assert.equal(await second.locator('.event-marker-link').count(),0);await first.locator('#history-events').check();assert((await second.locator('.event-marker-link').count())>0);

 const rawRows=second.locator('details[data-history-values] .table-scroll table tbody tr');
 assert.equal(await rawRows.count(),0,'no hidden full history before opening the table');
 await second.getByText('Read the data',{exact:true}).click();
 const saved=JSON.parse(fs.readFileSync('site/data/fred-weekly-yields.json')).observations;
 assert.equal(await rawRows.count(),saved.length);
 assert.equal(await rawRows.first().locator('td').first().textContent(),saved.at(-1).date);
 assert.equal(await rawRows.last().locator('td').first().textContent(),saved[0].date);
 if(width===1600){
  const retained=await rawRows.first().evaluate(async row=>{
   await refresh();
   return row.isConnected&&row.closest('details[data-history-values]').open;
  });
  assert(retained,'a background data check leaves the opened table in place');
 }
 await second.locator('[data-tool="history-remove"]').click();assert.equal(await second.count(),0);assert.equal(await page.locator('#history-add').count(),1);await page.locator('#history-add').click();assert.equal(await second.count(),1);assert.equal(await page.locator('#history-series-2').count(),1);
 const overflow=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth}));assert(overflow.scroll<=overflow.viewport+1,`no page overflow ${width}: ${JSON.stringify(overflow)}`);await first.scrollIntoViewIfNeeded();await page.screenshot({path:`/tmp/yield-history-${width}.png`,fullPage:false});assert.deepEqual(errors,[]);console.log('PASS browser interactions, independent series, shared period, full width, sourced nonoverlapping markers, remove/re-add, no overflow at '+width+'px');
 if(width===390){await page.evaluate(()=>{document.documentElement.style.setProperty('--text-scale','2');window.dispatchEvent(new CustomEvent('market-display-change'));});await page.waitForTimeout(200);const scaled=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth}));assert(scaled.scroll<=scaled.viewport+1);await first.scrollIntoViewIfNeeded();await page.screenshot({path:'/tmp/yield-history-390-large-text.png'});console.log('PASS enlarged text has no page overflow');}
 await page.close();}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
