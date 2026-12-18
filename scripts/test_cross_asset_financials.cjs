'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const E=require('../site/cross-asset-engine.js');
const F=require('../site/cross-asset-financials.js');
const get=async file=>JSON.parse(await fs.promises.readFile(path.join(__dirname,'../site/data',file+'.json'),'utf8'));
const close=(a,b)=>assert(Math.abs(a-b)<1e-9, String(a)+' != '+b);
(async()=>{
  const rows=await F.load(get);
  assert.deepEqual(rows.map(r=>r.ticker),E.roster);
  for(const r of rows) {
    const pairs=E.decompose(r);
    if(pairs[1])close(r.liabilities+r.equity,r.assets);
    if(pairs[0])assert(r.period);
    if(pairs.some(Boolean))assert(r.sources.length && r.sources.every(s=>s.url.startsWith('https://')));
    if(!pairs.every(Boolean))assert(r.reason || /unavailable/.test(r.fxNote));
  }
  const item=t=>rows.find(r=>r.ticker===t);
  if(fs.existsSync(path.join(__dirname,'../site/data/cross-asset-filings.json'))) {
    assert.equal(rows.filter(r=>E.decompose(r).every(Boolean)).length,30);
    close(item('MU').revenue,183.158);
    close(item('SPCX').income,-2.76);
    close(item('WMT').equity,106.761);
  }
  close(item('AAPL').revenue,478.834);
  close(item('AAPL').income,132.175);
  close(item('AVGO').revenue,106.531);
  assert.equal(item('AVGO').balanceDate,'2026-11-01');
  close(item('2222.SR').income,447.181/3.75);
  close(item('2222.SR').assets,2769.253/3.75);
  close(item('601939.SS').assets,48725.437/6.711);
  close(item('TCEHY').equity,1297.944/6.711);
  close(item('688825.SS').assets,672.53521019862/6.711);
  close(item('688825.SS').income/item('688825.SS').revenue,209656787945.08/298739759953.75);
  assert(item('ABBV').equity<0 && item('ABBV').liabilities>item('ABBV').assets);
  assert.equal(item('GOOG').name,'Alphabet');
  const apple=await get('historical-statements/aapl');
  apple.quarterly.income.splice(2,1);
  assert.equal(F.archive('AAPL',apple).revenue,null,'Never bridge a missing quarter');
  const doc=await get('historical-statements/msft');
  doc.quarterly.income[1].url='https://example.invalid/unconfirmed';
  assert.equal(F.archive('MSFT',doc).income,null);
  const weekly=await get('fred-weekly-fx');
  const tsm=await get('historical-statements/tsm');
  assert.equal(F.archive('TSM',tsm,null).revenue,null);
  const converted=F.archive('TSM',tsm,weekly);
  close(converted.assets,10052.887514/31.82);
  close(item('ASML').assets,58.9812*1.14);
  assert.match(converted.fxNote,/2026-09-25/);
  const i=weekly.columns.findIndex(c=>c.provider_series==='DEXTAUS');
  const fixings=weekly.observations.filter(x=>x.date>='2025-10-01'&&x.date<='2026-09-30'&&x.values[i]>0);
  close(converted.revenue,(1494.243284+1270.38025+1134.10344+1046.090421)*fixings.reduce((s,x)=>s+1/x.values[i],0)/fixings.length);
  const stale={...weekly,observations:weekly.observations.filter(x=>x.date<'2026-09-01')};
  assert.equal(F.archive('TSM',tsm,stale).assets,null);
  const filing={revenue:12000,income:-3000,assets:18000,liabilities:20000,equity:-2000,
    balanceDate:'2026-09-30',period:'2025-10-01 – 2026-09-30',sources:[{url:'https://www.sec.gov/Archives/edgar/data/123/',label:'Example'}]};
  const loss=F.supplement('TEST','Test',filing);
  const [flow,stock]=E.decompose(loss);
  assert.deepEqual([flow.a,flow.b,flow.total],[-3,15,12]);
  assert.deepEqual([stock.a,stock.b,stock.total],[20,-2,18]);
  assert.throws(()=>F.supplement('TEST','Test',{...filing,sources:[]}));
  assert.throws(()=>F.supplement('TEST','Test',{...filing,currency:'CNY'}));
  assert.equal(F.supplement('TEST','Test',{...filing,liabilities:15000}).equity,null);
  console.log('Cross-asset financials passed · '+rows.filter(r=>E.decompose(r).every(Boolean)).length+' full pairs, '+
    rows.filter(r=>E.decompose(r)[0]).length+' flow bars, '+rows.filter(r=>E.decompose(r)[1]).length+' balance bars.');
})().catch(error=>{ console.error(error); process.exitCode=1; });
