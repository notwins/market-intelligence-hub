/* Isolated controller regressions. No browser storage or real network requests. */
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),C=require('../site/si-beta2-core.js');
function deferred(){let resolve;return {promise:new Promise(r=>resolve=r),resolve};}
function harness(references,settings={},marketOverrides={},coneSources,latestSeed=''){
 const rendered=[],nodes=new Map(),timers=new Map(),refresh=deferred(),writes=[],revoked=[],pdfPages=[];let timerId=0;
 function element(){return {value:'',textContent:'',innerHTML:'',hidden:true,disabled:false,options:[],dataset:{},listeners:{},clicks:0,classList:{toggle(){},add(){}},setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},scrollIntoView(){},focus(){},remove(){},append(){},addEventListener(k,f){this.listeners[k]=f;},click(){this.clicks++;return this.listeners.click?.({preventDefault(){}});}};}
 const get=id=>{if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);};
 const form=get('si-form');form.elements=new Proxy({}, {get:(o,k)=>o[k]||(o[k]=element())});form.requestSubmit=()=>form.listeners.submit({preventDefault(){}});
 const p={...C.blank(),id:'saved',shares:[{symbol:'TEST',fixing:100,name:'Test',description:'Layout test'}],ko:100,ki:70,strike:90,step:0,months:11,coupon:8};
 const context={console,structuredClone,Blob,Uint8Array,crypto:{randomUUID:()=>`id-${++timerId}`},URL:{createObjectURL:()=>`blob:test-${++timerId}`,revokeObjectURL:u=>revoked.push(u)},setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),localStorage:{getItem:k=>k==='market-si-beta2-v1'?JSON.stringify({version:1,pages:[p],activeId:p.id,watch:[]}):settings[k]||null,setItem:(k,v)=>writes.push(k==='market-si-beta2-v1'?JSON.parse(v):{key:k,value:v})},document:{getElementById:get,addEventListener(){},querySelectorAll:()=>[],querySelector:()=>element(),head:element(),body:element(),createElement(tag){const e=element();if(tag==='canvas'){e.getContext=()=>({fillRect(){},drawImage(){}});e.toBlob=fn=>fn(new Blob(['test']));}return e;}},Image:class{set src(v){Promise.resolve().then(()=>this.onload());}},window:{SIBetaCore:C,addEventListener(){},MarketSI:{connect(fn){fn();},records:()=>[],refresh(){}},MarketPrices:{refresh:()=>refresh.promise,series:()=>Promise.reject(Error('No data')),instruments:()=>[],resolve:()=>null},PDFLib:{PDFDocument:{create:async()=>({setTitle(){},setProducer(){},embedPng:async()=>({}),addPage:()=>{pdfPages.push({});return {drawImage(){}};},save:async()=>new Uint8Array([37,80,68,70])})}}}};
 Object.assign(context.window.MarketPrices,marketOverrides);
 context.window.SIConeSources={...require('../site/si-cone-sources.js'),...coneSources};
 if(references){context.window.document=context.document;context.window.MarketPrices.currentQuote=()=>null;context.window.MarketSI.records=()=>references;context.window.MarketSI.stepDown=()=>null;vm.runInNewContext(fs.readFileSync('site/si-quick-filter.js','utf8'),context);}
 context.URLSearchParams=URLSearchParams;
 context.window.SIEquityPages=require('../site/si-equity-pages.js');
 context.window.CompanyResearchPdf=require('../site/company-research-pdf.js');
 context.window.SIBetaCore={...C,svg:(...args)=>{
  const result=C.svg(...args);
  rendered.push({source:args[0].source?.reference,hasLookup:Object.values(args[1]||{}).some(d=>d.moaSource||d.bosCalls)});
  return result;
 },loadReferences:async()=>({rows:references||[]})};
 get('si-latest-combo-seed').textContent=latestSeed;
 vm.runInNewContext(fs.readFileSync('site/si-reference-table.js','utf8'),context);
 vm.runInNewContext(fs.readFileSync('site/si-beta2.js','utf8'),context);
 return {get,form,p,refresh,writes,timers,revoked,pdfPages,rendered};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function run(){
 const references=JSON.parse(fs.readFileSync('site/data/si-pricing-reference.json','utf8')).rows,original=JSON.stringify(references),q=harness(references),holder=q.get('library-quick-filter');
 await flush();
 const change=(id,value)=>holder.listeners.change({target:{id:'si-b2-q-'+id,value}}),count=()=>Number.parseInt(q.get('library-count').textContent);
 assert.equal(count(),references.length);assert.match(holder.innerHTML,/id="si-b2-q-share-1"/);assert.doesNotMatch(holder.innerHTML,/id="si-share-[1-4]"/,'Library IDs must not collide with the editor');
 const search=q.get('library-search'),date=references.find(row=>row.source_date).source_date;
 for(const value of [date,C.displayDate(date)]){
  search.value=value;search.listeners.input();
  assert.equal(count(),references.filter(row=>row.settlement_date===date||row.source_date===date).length);
 }
 search.value='';search.listeners.input();
 const writes=q.writes.length,editorCurrency=q.form.elements.currency.value,editorCoupon=q.form.elements.coupon.value;
 const countShares=predicate=>references.filter(r=>predicate(r.shares)).length;
 change('share-1','NVDA');assert.equal(count(),countShares(s=>s.includes('NVDA')));
 change('share-2','TSM');assert.equal(count(),countShares(s=>s.includes('NVDA')&&s.includes('TSM')));
 change('join-2','OR');assert.equal(count(),countShares(s=>s.includes('NVDA')||s.includes('TSM')));
 change('share-3','AMD');change('share-4','GOOGL');assert.equal(count(),references.filter(r=>r.shares.includes('NVDA')||(r.shares.includes('TSM')&&r.shares.includes('AMD')&&r.shares.includes('GOOGL'))).length,'All four shares follow the same AND/OR rules');
 const reset=()=>holder.listeners.click({target:{closest:selector=>selector==='[data-si-b2-q-reset]'?{}:null}});reset();assert.equal(count(),references.length);
 change('currency','USD');change('tenor','11');assert.equal(count(),references.filter(r=>r.currency==='USD'&&r.tenor_source_value===11).length);reset();
 change('coupon-min','8');change('coupon-max','8');assert.equal(count(),references.filter(r=>r.coupon_pct===8&&r.coupon_basis==='per_annum').length,'Coupon p.a. defaults to records with a supplied annual basis');
 holder.listeners.change({target:{id:'si-b2-q-include-unconfirmed',checked:true}});assert.equal(count(),references.filter(r=>r.coupon_pct===8).length);
 change('coupon-min','9');assert.equal(count(),0);assert.match(q.get('si-b2-q-filter-error').innerHTML,/minimum.*maximum/i);reset();assert.equal(count(),references.length);
 assert.equal(q.writes.length,writes,'Filtering must not write to saved drafts or the watchlist');assert.equal(q.form.elements.currency.value,editorCurrency);assert.equal(q.form.elements.coupon.value,editorCoupon);assert.equal(q.get('pending-edits').hidden,true);assert.equal(JSON.stringify(references),original);
 console.log('PASS Beta 2 quick filter: isolated IDs, four-share AND/OR, currency, tenor, coupon bounds, basis controls, reset and unchanged saved terms');
 const h=harness();assert.equal(h.get('pdf-one').disabled,true,'Restored pages must wait for enrichment');assert.equal(h.get('pdf-all').disabled,true);
 await h.get('pdf-one').click();assert.equal(h.get('pdf-ready').hidden,true,'Programmatic export also guards pending data');
 h.refresh.resolve();await flush();await flush();assert.equal(h.get('pdf-one').disabled,false,'Missing data must not permanently block PDF');assert.match(h.get('data-check-text').textContent,/Price history unavailable/);
 h.form.elements.coupon.value='9';h.form.listeners.input();assert.equal(h.get('pending-edits').hidden,false);assert.equal(h.get('pdf-one').disabled,true);
 h.get('new-page').click();assert.equal(h.form.elements.coupon.value,'9','New page must preserve unapplied edits');h.get('backup-pages').click();assert.match(h.get('app-status').textContent,/Apply or discard/);
 h.get('apply-pending').click();await flush();assert.equal(h.get('pending-edits').hidden,true);assert.equal(h.writes.at(-1).pages[0].coupon,9);
 h.form.elements.coupon.value='10';h.form.listeners.change();h.get('discard-pending').click();assert.equal(h.form.elements.coupon.value,9);
 await h.get('pdf-one').click();assert.equal(h.get('pdf-ready').hidden,false);assert.match(h.get('download-pdf').href,/^blob:/);assert.equal(h.get('open-pdf').href,h.get('download-pdf').href);assert.equal(h.get('download-pdf').download,'SI-TEST.pdf');assert.equal(h.get('download-pdf').clicks,1);assert.match(h.get('pdf-ready-text').textContent,/2-page PDF ready/);
 h.get('logo-watermark').click();assert.equal(h.get('logo-watermark')['aria-pressed'],'false');assert.equal(h.get('pdf-ready').hidden,true,'A watermark change invalidates the previous PDF');assert.deepEqual(h.writes.at(-1),{key:'market-si-beta2-logo-watermark',value:'off'},'Store the watermark choice separately from saved terms');assert.equal(h.get('pdf-one').disabled,false,'The watermark toggle does not dirty the form');
 await h.get('pdf-one').click();
 const priorPages=h.pdfPages.length,draftWrites=h.writes.filter(w=>w.version===1).length;
 h.get('include-equity').checked=true;h.get('include-equity').listeners.change();
 assert.equal(h.get('pdf-ready').hidden,true);assert.match(h.get('pdf-all').textContent,/\(3\)/);
 assert.equal(h.writes.filter(w=>w.version===1).length,draftWrites,'The appendix option must not rewrite saved drafts');
 await h.get('pdf-one').click();assert.equal(h.pdfPages.length-priorPages,3,'SI summary, cone page and company page');
 assert.match(h.get('pdf-ready-text').textContent,/3-page PDF ready/);
 h.get('include-terms').checked=true;h.get('include-terms').listeners.change();
 assert.equal(h.get('pdf-ready').hidden,true);
 assert.match(h.get('pdf-all').textContent,/\(4\)/);
 await h.get('pdf-one').click();assert.match(h.get('pdf-ready-text').textContent,/4-page PDF ready/);
 h.get('chart-cone').checked=true;h.get('chart-display').listeners.change();
 assert.equal(h.get('pdf-ready').hidden,true);assert.match(h.get('preview').innerHTML,/not a forecast or barrier-hit probability/);
 assert.equal(h.get('pending-edits').hidden,true,'Chart choices must not dirty the SI terms');
 const remembered=harness(null,{'market-si-beta2-equity-pages':'on','market-si-beta2-chart':JSON.stringify({cone:true})});
 remembered.refresh.resolve();await flush();await flush();assert.equal(remembered.get('include-equity').checked,true);assert.equal(remembered.get('chart-cone').checked,true);
 const selection=harness();
 selection.refresh.resolve();await flush();await flush();
 selection.get('duplicate-page').click();await flush();await flush();
 assert.match(selection.get('pdf-selection-summary').textContent,/2 of 2 selected/);
 selection.get('pdf-clear-all').click();
 assert.equal(selection.get('pdf-all').disabled,true);
 await selection.get('pdf-all').click();
 assert.equal(selection.pdfPages.length,0);
 selection.get('pdf-page-choices').listeners.change({target:{dataset:{pdfPage:selection.p.id},checked:true}});
 assert.match(selection.get('pdf-selection-summary').textContent,/1 of 2 selected/);
 selection.get('include-terms').checked=true;selection.get('include-terms').listeners.change();
 await selection.get('pdf-all').click();
 assert.equal(selection.pdfPages.length,3,'Only the checked summary, its charts and its terms are in the combined PDF');
 selection.get('pdf-select-all').click();
 assert.match(selection.get('pdf-selection-summary').textContent,/2 of 2 selected · 6 PDF pages/);
 assert.equal(selection.get('pdf-ready').hidden,true,'Changing the selection invalidates the old PDF');
 const nvda=harness(),researchCount=require('../site/company-research-pdf.js').pagesFor('NVDA').length;
 nvda.refresh.resolve();await flush();await flush();
 nvda.form.elements.share0.value='NVDA US';nvda.form.requestSubmit();await flush();
 nvda.get('equity-preview').open=true;
 nvda.get('include-equity').checked=true;nvda.get('include-equity').listeners.change();
 assert(nvda.get('equity-pages-note').textContent.includes(`${researchCount} NVDA research`));
 assert.equal((nvda.get('equity-preview-pages').innerHTML.match(/<svg\b/g)||[]).length,2+researchCount);
 nvda.get('duplicate-page').click();await flush();
 assert(nvda.get('pdf-selection-summary').textContent.includes(`${2*(3+researchCount)} PDF pages`));
 nvda.get('include-equity').checked=false;nvda.get('include-equity').listeners.change();
 assert.equal((nvda.get('equity-preview-pages').innerHTML.match(/<svg\b/g)||[]).length,1);
 assert.match(nvda.get('pdf-selection-summary').textContent,/4 PDF pages/);
 h.form.listeners.input();assert.equal(h.get('pdf-ready').hidden,true);assert.equal(h.get('download-pdf').href,undefined);assert(h.revoked.length>0,'Edits invalidate the prior file');
 const slow=harness();[...slow.timers.values()].find(t=>t.ms===20000).fn();await flush();await flush();assert.equal(slow.get('pdf-one').disabled,false,'Initial feed timeout falls back to explicit missing data');
 const latestSeed=fs.readFileSync('site/si-beta2.html','utf8').match(/id="si-latest-combo-seed">([\s\S]*?)<\/script>/)[1];
 assert(!Object.hasOwn(JSON.parse(latestSeed),'upfront_pct'));
 const one=JSON.parse(latestSeed);
 one.variants=one.variants.slice(0,1);
 one.variants[0].quotes=one.variants[0].quotes.slice(0,1);
 const isolated=harness(null,{'market-si-beta2-moa-v1':JSON.stringify({version:1,source:'Synthetic only',
   records:[{ticker:'TEST US',currency:'USD',moaPct:11}]})}, {},undefined,JSON.stringify(one));
 isolated.refresh.resolve();await flush();await flush();
 assert(isolated.rendered.some(r=>r.hasLookup),'Personal preview retains the browser lookup');
 await isolated.get('export-latest-cones').click();
 const sourcePages=isolated.rendered.filter(r=>r.source===one.variants[0].quotes[0].reference);
 assert(sourcePages.length>=1+one.variants[0].shares.length,'Cover and every cone rendered');
 assert(!sourcePages.some(r=>r.hasLookup),'Fresh source PDFs must not use personal browser overlays');
 const latest=harness(null,{}, {},undefined,latestSeed);
 latest.get('load-latest-si-combo').click();
 const batch=latest.writes.at(-1);
 assert.equal(batch.pages.length,17,'Load sixteen quotes alongside the existing draft');
 assert.equal(batch.pages[0].id,latest.p.id);
 assert.equal(batch.watch.length,16);
 assert(batch.pages.slice(1).every(page=>!/upfront/i.test(page.notes)));
 assert.deepEqual(batch.pages.slice(1,11).map(page=>page.strike),[99.6,95.9,95.13,92.29,93.57,87.39,83.22,80.31,81.65,79.03]);
 assert.deepEqual(batch.pages.slice(11).map(page=>[page.coupon,page.step,page.ko,page.ki,page.strike]),[
  [18,2,107,75,91.47],[18,3,107,75,97.88],[16,3,104,75,94.57],
  [14,3,104,75,86.67],[12,3,107,75,76.05],[12,3,104,75,79.67]
 ]);
 for(const page of batch.pages.slice(1,3))assert.match(page.notes,/04-Jan-27 \(7 days\); expire 06-Dec-27; mature 13-Dec-27/);
 for(const page of batch.pages.slice(3))assert.match(page.notes,/11-Jan-27 \(14 days\); expire 13-Dec-27; mature 20-Dec-27/);
 assert(batch.pages.slice(1).every(page=>page.firstStep===null&&page.couponBasis==='unconfirmed'&&page.date==='2026-12-24'));
 latest.get('load-latest-si-combo').click();
 assert.equal(latest.writes.at(-1).pages.length,17,'Reloading the latest combo does not duplicate drafts');
 const datedItem={ticker:'TEST',currency:'USD',provider:'Yahoo Finance',name:'Test'};
 const monthly=Array.from({length:20},(_,i)=>[C.monthsAfter('2025-03-31',i),150+i]);
 const bosFirst=harness(null,{}, {resolve:()=>datedItem,sourceUrl:()=>'',currentQuote:()=>({close:180,date:'2026-11-19',sourceLabel:'BOS'}),
 series:async()=>({item:datedItem,quote:{close:190,date:'2026-11-20'},base:{monthly,weekly:[]},daily:[]}),
 selectPoints:(base,daily,from,to)=>base.monthly.filter(p=>p[0]>=from&&p[0]<=to)});
 bosFirst.refresh.resolve();await flush();await flush();
 assert.match(bosFirst.get('preview').innerHTML,/>Historical close<\/text>[\s\S]*?>180\.0 USD<\/text>/,'BOS supplies the selected current close, separately from Yahoo history');
 const fallback=harness(null,{'market-si-beta2-chart':JSON.stringify({cone:true})},{resolve:()=>datedItem,currentQuote:()=>({close:180,date:'2026-11-19',sourceLabel:'BOS'})},{histories:async()=>[{id:'bos',label:'BOS',splitAdjusted:true,points:monthly}]});
 fallback.refresh.resolve();await flush();await flush();await flush();
 assert.match(fallback.get('preview').innerHTML,/class="si-probability-cone"/,'A Yahoo history failure still permits a dated BOS quote and matched BOS history');
 assert(!fallback.get('preview').innerHTML.includes('purple BOS'),'A primary BOS fan must not be labelled as a separate purple comparison');
 console.log('PASS SI controller: restore readiness, bounded loading, pending edits, apply/discard, explicit PDF links and stale-file invalidation');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
