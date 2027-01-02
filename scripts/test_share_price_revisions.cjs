/* Synthetic files only. Hold an old immutable month open across a same-close correction. */
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'),crypto=require('node:crypto');
const turn=()=>new Promise(done=>setImmediate(done));
const tick=async check=>{for(let i=0;i<120;i++){if(check())return;await new Promise(r=>setTimeout(r,3));}assert.fail('Render did not settle');};
function fixture(showCard=true){
 const files=new Map(), holds=new Map(), unavailable=new Set(), listeners={};
 function file(path,data){
  const bytes=Buffer.from(JSON.stringify(data));
  const hash=crypto.createHash('sha256').update(bytes).digest('hex');
  files.set(path,bytes);return {path,sha256:hash};
 }
 const basis='source_close_not_total_return', item={id:'test',name:'Fixture',ticker:'TEST',exchange:'TEST',currency:'USD',unit:'USD',aliases:[],basis,asset_type:'equity',
  history:file('history.json',{schema_version:1,id:'test',basis,monthly:[],weekly:[],daily:[['2026-11-30',90]]})};
 const quote={date:'2026-12-31',close:120,status:'provider_checked'};
 const manifest={public_display_approved:true,public_display_basis:'synthetic fixture',schema_version:1,mode:'daily_close',count:1,generated_at:'2027-01-01T08:00:00Z',
  register:file('register.json',{instruments:[item]}),latest:file('last.json',{quotes:{test:quote}}),events:file('events.json',{schema_version:1,events:[]}),
  months:{'2026-11':file('nov.json',{month:'2026-11',series:{test:[['2026-11-30',90]]}})}};
 function correct(value,path='dec-'+value+'.json'){
  const ref=file(path,{month:'2026-12',series:{test:[['2026-12-15',value],['2026-12-31',120]]}});
  manifest.months['2026-12']=ref;return ref;
 }
 const old=correct(100);
 let notifications=0,paints=0,started=0;
 const card={dataset:{priceKey:'fixture',priceSymbol:'TEST',priceStart:'2026-12-15'},classList:{contains:()=>false},
  isConnected:true,hasAttribute:()=>false,closest:()=>null,querySelector:()=>null,
  set innerHTML(s){paints++;this.html=s;}};
 const summary={isConnected:true},nodes={'mp-si-summary':summary,'mp-si-controls':{},'mp-si-charts':{}};
 const document={getElementById:id=>nodes[id],querySelector:sel=>sel==='[data-price-si-record]'?{}:null,
  querySelectorAll:sel=>sel==='[data-price-symbol]'&&showCard?[card]:[],addEventListener:(name,fn)=>{listeners[name]=fn;},
  dispatchEvent:e=>{if(e.type==='market-prices-updated')notifications++;}};
 const context={URL,TextDecoder,Uint8Array,crypto:crypto.webcrypto,document,setInterval(){},CustomEvent:class{constructor(type){this.type=type;}},
  location:{hostname:'test.invalid',href:'https://test.invalid/'},MARKET_PRICE_BASE:'https://test.invalid/prices/',
  MarketSI:{records:()=>[{reference:'SYNTHETIC',shares:['TEST'],source_date:'2026-12-15'}]},
  async fetch(url){
   const path=url.split('/').at(-1);
   if(path==='manifest.json')return {ok:true,json:async()=>structuredClone(manifest)};
   const bytes=files.get(path);
   if(holds.has(path)){started++;await holds.get(path);}
   if(unavailable.has(path)||!bytes)return {ok:false};
   return {ok:true,arrayBuffer:async()=>Uint8Array.from(bytes).buffer};
  }};
 context.window=context;vm.createContext(context);
 for(const name of ['market-data','share-prices'])vm.runInContext(fs.readFileSync('site/'+name+'.js','utf8'),context);
 return {p:context.MarketPrices,md:context.MarketData,manifest,correct,old,item,file,card,summary,unavailable,
  counts:()=>({notifications,paints,started}),select:()=>listeners.change({target:{matches:q=>q==='[data-price-si-record]',value:'SYNTHETIC'}}),
  hold(path){let release;holds.set(path,new Promise(done=>{release=done;}));return release;}};
}
async function probe(failOld=false){
 const f=fixture(),p=f.p,release=f.hold(f.old.path);
 await p.refresh(true);f.select();
 const pending=Promise.allSettled([p.series('TEST'),p.recentCloses(),p.comparisonRows(['TEST']),f.md.close({ticker:'TEST'},'2026-12-15')]);
 await tick(()=>f.counts().started===1);
 const before=p.version(), paintBefore=f.card.dataset.priceVersion;
 const next=f.correct(96);
 await p.refresh(true);
 await tick(()=>f.summary.textContent?.includes('125.00%')&&f.card.html);
 const fresh=await p.series('TEST'),paintAfter=f.card.dataset.priceVersion;
 const after=p.version();
 if(failOld)f.unavailable.add(f.old.path);
 release();
 const results=await pending;
 await turn();await turn();
 const [s,r,c,d]=results.map(o=>o.value);
 const on15=points=>points?.find(row=>row[0]==='2026-12-15')?.[1];
 const summary=f.summary.textContent;
 const oldCounts=f.counts();
 f.manifest.months=Object.fromEntries(Object.entries(f.manifest.months).reverse());
 await p.refresh(true);await p.series('TEST');await turn();
 return {changed:before!==after,cardChanged:paintBefore!==paintAfter,fresh:on15(fresh.daily),held:on15(s?.daily),
  recent:on15(r?.get('test')),comparison:on15(c?.TEST?.dailyPoints),record:d?.value,correctHash:d?.revision===next.sha256,
  summary:summary.includes('125.00%'),healthy:after.split('|')[3]==='',orderStable:p.version()===after,
  events:f.counts().notifications-oldCounts.notifications,repaints:f.counts().paints-oldCounts.paints,
  close:p.currentQuote('TEST').close};
}
async function testSessions(){
 // Even a checksum-valid nonregular snapshot must not replace the saved quote.
 const f=fixture(false),{p,manifest:m}=f;
 await p.refresh(true);
 const prior=m.latest;
 for(const flag of [{session:'overnight'},{session:'unknown'},{test:true},{status:'after_hours'},{status:'overnight'}]){
  m.latest=f.file('flagged.json',{quotes:{test:{date:'2027-01-04',close:121,...flag}}});
  await p.refresh(true);
  assert.match(p.version().split('|')[3],/Unverified daily session/);
  assert.equal(p.rawQuote('TEST').close,120);
 }
 m.latest=prior;
 m.session='extended';await p.refresh(true);assert.match(p.version().split('|')[3],/Unverified daily session/);
 delete m.session;
 m.months['2026-12']=f.file('test.json',{month:'2026-12',isTest:true,series:{test:[['2026-12-31',121]]}});
 await p.refresh(true);
 await assert.rejects(p.series('TEST'),/Unverified daily session/);
 await assert.rejects(p.recentCloses(),/Unverified daily session/);
 const saved=await p.series('TEST',{allowSaved:true});
 assert(saved.saved);assert.equal(saved.daily.at(-1)[0],'2026-11-30');
 m.months['2026-12']=f.old;await p.refresh(true);
 assert.equal((await p.series('TEST')).daily.at(-1)[1],120);
}
module.exports=async function testRevisions(){
 await testSessions();
 for(const fail of [false,true]){
  const result=await probe(fail);
  assert.deepEqual(result,{changed:true,cardChanged:true,fresh:96,held:96,recent:96,comparison:96,record:96,correctHash:true,summary:true,healthy:true,orderStable:true,events:0,repaints:0,close:120});
 }
 const f=fixture(),{p,manifest:m}=f;
 await p.refresh(true);
 const first=p.historyVersion(),before=await p.series('TEST');
 assert.deepEqual(p.version().split('|').slice(0,4),[m.latest.sha256,m.register.sha256,m.events.sha256,'']);
 const counts=f.counts();
 await p.refresh(true);
 assert.equal((await p.series('TEST')).daily,before.daily);
 assert.equal(f.counts().notifications,counts.notifications);
 const oldVersion=p.version();
 const changed=f.correct(96,f.old.path); // same URL, different verified file hash
 await p.refresh(true);
 assert.notEqual(p.version(),oldVersion);assert.notEqual(p.historyVersion(),first);
 assert(p.version().split('|').at(-1).includes('2026-12:'+changed.sha256));
 assert.equal((await p.series('TEST')).daily[1][1],96);
 const adjusted=p.historyVersion();
 m.register=f.file('next-register.json',{instruments:[{...f.item,name:'Renamed fixture'}]});
 await p.refresh(true);assert.notEqual(p.historyVersion(),adjusted);
 const next=p.historyVersion();
 m.events=f.file('more-events.json',{schema_version:1,events:[],checked:true});
 await p.refresh(true);assert.equal(p.historyVersion(),next);
 assert.equal(p.version().split('|')[3],'');
 m.months['2026-12']=null;await p.refresh(true);
 assert.equal(p.historyVersion(),next);assert.match(p.version().split('|')[3],/Invalid price file reference/);
 assert.equal((await p.series('TEST')).daily[1][1],96);
 const missing=f.correct(95);f.unavailable.add(missing.path);await p.refresh(true);
 assert.equal(p.version().split('|')[3],'');
 await assert.rejects(p.series('TEST'),/unavailable/);
 const saved=await p.series('TEST',{allowSaved:true});assert(saved.saved);
 assert.equal(saved.daily.length,1);assert.equal(p.rawQuote('TEST').close,120);
 const unavailable=await f.md.close({ticker:'TEST'},'2026-12-15');
 assert.equal(unavailable.value,null);assert(unavailable.reason);assert.equal(unavailable.revision,null);
 f.unavailable.delete(missing.path);
 const recovered=await f.md.close({ticker:'TEST'},'2026-12-15');
 assert.equal(recovered.value,95);assert.equal(recovered.revision,missing.sha256);
 const base=fixture();delete base.manifest.months['2026-11'];
 const older=await base.md.close({ticker:'TEST'},'2026-11-30');assert.equal(older.revision,base.item.history.sha256);
 // A second concurrent correction cannot force an unbounded retry.
 const race=fixture(false),unblock=race.hold(race.old.path);
 const pending=race.p.series('TEST');await tick(()=>race.counts().started===1);
 const mid=race.correct(98),release=race.hold(mid.path);
 await race.p.refresh(true);unblock();await tick(()=>race.counts().started===2);
 race.correct(97);await race.p.refresh(true);release();
 await assert.rejects(pending,/history changed/);
 assert.equal((await race.p.series('TEST')).daily[1][1],97);
 const E=require('../site/cross-asset-engine.js'),G=require('../site/cross-asset-grid.js');
 const last=E.completed(new Date('2027-01-04T21:59:00Z')),firstClose=E.completed(new Date('2027-01-04T22:00:00Z'));
 assert.equal(E.completed(new Date('2027-01-01T23:00:00Z')),'2026-12-31');
 assert.equal(last,'2026-12-31');assert.equal(firstClose,'2027-01-04');
 const a=G.priceWindows([],last),b=G.priceWindows([],firstClose);
 assert.equal(a.year[0],'2025-12-31');assert.deepEqual(b.year,[last,firstClose]);
 const sample={ticker:'^GSPC',basis:'price',latest:last,values:new Map(a.year.map((d,i)=>[d,100+i]))};
 assert.equal(G.priceWindows([sample],firstClose).cut,last);
 assert.equal(G.returns(sample,b).ytd,null);
 sample.latest=firstClose;sample.values.set(firstClose,sample.values.get(last)*1.02);
 assert(Math.abs(G.returns(sample,G.priceWindows([sample],firstClose)).ytd-.02)<1e-12);
 console.log('PASS monthly corrections, stale responses, fallback, SI, register, error slots and New York YTD');
};
