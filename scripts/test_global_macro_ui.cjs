"use strict";
// Contract and dynamic display tests without requiring a browser or network.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const snapshot=JSON.parse(fs.readFileSync('site/data/global-macro.json','utf8'));
const src=fs.readFileSync('site/global-macro.js','utf8');
async function render(data,search='',narrow=false){
 const nodes=new Map(),events={},root={dataset:{}};
 const get=id=>{if(!nodes.has(id))nodes.set(id,{id,disabled:true,innerHTML:'',textContent:'',attrs:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(k,fn){events[id+':'+k]=fn},showModal(){this.open=true},focus(){}});return nodes.get(id)};
 const context={window:{MACRO_SNAPSHOT:data,print(){}},document:{getElementById:get,documentElement:root,activeElement:null},location:{search},URLSearchParams,URL,matchMedia:()=>({matches:narrow,addEventListener(){}}),localStorage:{getItem(){return null},setItem(){}},console};
 await vm.runInNewContext(src,context);
 assert.equal(root.dataset.ready,'true');
 return {nodes,events,root,get,html:get('content').innerHTML,context};
}
function click(model,cls,dataset){
 const b={dataset,matches(s){return s.split(',').includes(cls)},focus(){}};
 model.events['content:click']({target:{closest:()=>b}});
}
(async()=>{
 const x=await render(snapshot,'?edition=2026-12-25%2019%3A00');
 assert.equal((x.html.match(/class="nation /g)||[]).length,5);
 assert.equal((x.html.match(/class="matrix"/g)||[]).length,4);
 assert.equal((x.html.match(/class="fx-value"/g)||[]).length,80);
 assert.equal((x.html.match(/class="diag"/g)||[]).length,20);
 assert.match(x.html,/>4\.125<\/button>/);assert.match(x.html,/>1\.7994<\/button>/);
 assert.match(x.html,/>3\.8<\/button>/);assert.doesNotMatch(x.html,/>3\.80<\/button>/);
 assert.match(x.html,/>5\.03<\/button>/);assert.match(x.html,/Base ↓/);
 assert.match(x.get('checked').textContent,/2026-12-25 19:00 SGT/);
 assert.equal(x.root.dataset.history,'full');assert.equal(x.root.dataset.fx,'return');
 assert.equal(x.get('print').disabled,false);assert.equal(x.get('print-gray').disabled,false);
 click(x,'.datum',{country:'US',key:'gdp',index:'0'});assert.match(x.get('note-content').innerHTML,/Exact source value/);
 click(x,'.fx-value',{b:'2',q:'1',h:'1'});assert.match(x.get('note-content').innerHTML,/CHF\/SGD/);assert.match(x.get('note-content').innerHTML,/Exact calculated cross/);
 click(x,'.yield-value',{c:'AU',t:'10Y'});assert.match(x.get('note-content').innerHTML,/Indicative market quote/);
 x.get('compact').onclick();assert.equal(x.root.dataset.history,'compact');x.get('fx-rate').onclick();assert.equal(x.root.dataset.fx,'rate');
 x.get('print-gray').onclick();assert.equal(x.root.dataset.print,'gray');x.get('print').onclick();assert.equal(x.root.dataset.print,'colour');
 const m=await render(snapshot,'',true);assert.equal(m.root.dataset.history,'compact');
 // Synthetic edge cases: no negative zero, tiny nonzero change, exact zero and null.
 const tiny=structuredClone(snapshot);tiny.countries.US.cpi.v[0][1]=.001; tiny.countries.US.jobs.v[0][1]=0;
 tiny.fx[1]=[tiny.fx[1][0],...tiny.fx[0].slice(1)];
 const e=await render(tiny);assert.match(e.html,/>0\.001<\/button>/);
 assert.doesNotMatch(e.html,/>[+−]0(?:\.0+)?<\/button>/);
 assert.match(e.html,/class="flat fx-cell"/);assert.match(e.html,/class="diag">—/);
 const gray=await render(snapshot,'?print=gray');assert.equal(gray.root.dataset.print,'gray');
 console.log('PASS five countries, 4 × 25 FX cells, exact/rounded/near-zero values, detail panels, toggles, print modes and mobile defaults');
})().catch(e=>{console.error(e);process.exitCode=1});
