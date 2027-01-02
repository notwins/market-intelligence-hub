// Run against a served copy of the Hub. The default points to a local preview.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=process.env.HUB_URL||'http://127.0.0.1:8765/';
const tests=async (p,width)=>{
  const open=async path=>p.goto(base+path,{waitUntil:'domcontentloaded',timeout:60000});
  const group=p.locator('#morning-trading-desk');
  const href='[href$="quick-access.html#morning-trading-desk"]';
  const funding=name=>p.locator('#funding-'+name);
  const results=()=>p.locator('#funding-results strong').evaluateAll(a=>a.map(x=>x.title));
  const near=(actual,n)=>assert(Math.abs(parseFloat(actual)-n)<1e-9,actual+' vs '+n);
  const fits=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.setViewportSize({width,height:880});
  for(const path of ['','v4.html#overview']){
    await open(path);
    if(!path)await p.waitForURL('**/desk.html*');
    const jump=width===390 && path.startsWith('v4');
    if(jump)await p.locator('.hub-primary-more').click();
    const quick=p.locator((jump?'.hub-menu-main a':'.hub-primary a.hub-primary-link')+href);
    await quick.waitFor();
    assert.match(await quick.innerText(),/Quick\s*Access/i);
    if(width===390)await quick.click();
    else {await quick.focus();await p.keyboard.press('Enter');}
    await p.waitForURL('**/quick-access.html#morning-trading-desk');
    await group.waitFor();
    assert.equal(await group.locator('li').count(),6);
    const hrefs=await group.locator('a').evaluateAll(a=>a.map(x=>x.href));
    assert.equal(new Set(hrefs).size,hrefs.length);
    const bounds=await group.locator('.morning-grid').boundingBox();
    assert(bounds.y>=0&&bounds.y+bounds.height<=835);
    await fits();
  }
  await p.waitForFunction(()=>document.querySelectorAll('#morning-trading-desk time[datetime]').length===3);
  await p.locator('.hub-nav-settings').click();
  await p.locator('#hub-nav-options [data-step="5"]').click();
  await p.keyboard.press('Escape');
  const finder=p.locator('.hub-finder input');
  await finder.fill('funding');
  assert.equal(await group.locator('li:visible').count(),1);
  await finder.fill('');
  await p.locator('.hub-finder [data-category="si"]').click();
  assert.equal(await group.locator('li:visible').count(),2);
  await p.locator('.hub-finder [data-category="all"]').click();
  assert.equal(await group.locator('li:visible').count(),6);
  // Currency and source link must agree with the selected pair even on a slow connection.
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  const hold=async route=>{await pending;await route.continue();};
  const path='**/data/fred-latest.json*';
  await p.route(path,hold);
  try{
    await group.locator('a[href*="funding=SGD"]').click();
    await p.waitForURL('**/carry-trade.html?funding=SGD#funding-check',{waitUntil:'domcontentloaded'});
    await funding('pair').waitFor();
    assert.equal(await funding('pair').textContent(),'SGD per USD at entry');
    assert.equal(await funding('source').evaluate(a=>new URL(a.href).searchParams.get('series')),'USD/SGD');
    assert(await funding('reference').isDisabled());
    assert.match(await funding('dates').textContent(),/Checking/);
  }finally{
    release();
  }
  await p.waitForFunction(()=>document.querySelector('#funding-reference:enabled'));
  await p.unroute(path,hold);
  assert.equal(await funding('unit').inputValue(),'SGD');
  await p.locator('.hub-nav-settings').click();
  assert.equal(await p.locator('#hub-nav-options output').textContent(),'105%');
  await p.locator('#hub-nav-options [data-restore]').click();
  await p.keyboard.press('Escape');
  assert.deepEqual(await results(),['','','','','']);
  for (const [name,value] of Object.entries({base:2,margin:50,return:5,entry:1.3,move:-5})) {
    await funding(name).fill(String(value));
  }
  const checkPair=async currency=>{
    const labels=await funding('results').locator('div').evaluateAll(nodes=>nodes.map(n=>n.firstChild.textContent));
    assert.deepEqual(labels.slice(2,4),['Break-even USD/'+currency,'Stressed USD/'+currency]);
    assert.equal(await funding('pair').textContent(),currency+' per USD at entry');
  };
  await checkPair('SGD');
  const values=await results();
  [2.5,2.5,1.3*1.025/1.05,1.3*.95,105-102.5/.95].forEach((want,i)=>near(values[i],want));
  await funding('move').fill('-100');
  assert.equal((await results())[4],'');
  await funding('unit').selectOption('CHF');
  for(const id of ['base','margin','entry'])assert.equal(await funding(id).inputValue(),'');
  await funding('reference').click();
  assert(Number(await funding('entry').inputValue())>0);
  await checkPair('CHF');
  await p.locator('#funding-form button[type=reset]').click();
  await p.waitForFunction(()=>document.querySelector('#funding-pair').textContent==='SGD per USD at entry');
  assert.equal(await funding('unit').inputValue(),'SGD');
  assert.deepEqual(await results(),['','','','','']);
  await fits();
  console.log('Entry, filters, dates, preferences and funding passed at',width);
};
(async()=>{
  const browser=await chromium.launch(process.env.EDGE?{channel:'msedge'}:{});
  try{
    const p=await browser.newPage();
    await p.addInitScript(()=>{try{localStorage.setItem('mih-usage-disabled','1');}catch{}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    for(const width of [1480,390])await tests(p,width);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
