const assert=require('node:assert/strict'),fs=require('node:fs'),S=require('../site/global-search.js');
const standard=null;assert(!S.validStandard(standard));
for(const bad of ['javascript:alert(1)','//evil.test','../secret.html','a/../secret.html','https://user:password@example.com','https://chatgpt.com/c/private','https://chatgpt.com/g/private','research/with space/'])assert.equal(S.safe(bad),null,bad);
for(const good of ['v4.html#research','v4.html#history/fx','v4.html?security=isin%3AUS3030751057#master/explore','research/googl/','research/wealth-inequality-2026-11-04/sharpe.html','external-sources.html?q=https%3A%2F%2Fexample.com','https://example.com/report.pdf'])assert.equal(S.safe(good),good,good);
const entries=[{kind:'Section',title:'Research papers',href:'v4.html#research'},{kind:'Subsection',title:'Master explorer',href:'v4.html#master/explore'},{kind:'Page',title:'Alphabet research',href:'research/googl/',tags:['GOOGL'],text:'Google company results'},{kind:'Headline',title:'Federal Reserve decision',href:'https://example.com/fed',text:'Dated economic research'},{kind:'Section',title:'Bad <img> section',href:'v4.html#overview'}],prepared=S.prepare(entries);
assert.equal(S.suggest(prepared,'rese').entries[0],entries[0]);assert(S.suggest(prepared,'research').entries.includes(entries[2]));assert.equal(S.suggest(prepared,'GOOGL').entries[0],entries[2]);assert.equal(S.suggest(prepared,'expl').entries[0],entries[1]);assert.equal(S.suggest(prepared,'xxxxxxxx').total,0);
assert.equal(S.mappedTag(entries[2],standard),null);assert(!S.rowHTML(entries[4],0,standard).includes('<img>'));assert(S.rowHTML(entries[4],0,standard).includes('&lt;img&gt;'));assert(S.rowHTML(entries[0],0,standard).includes('gs-section'));assert(S.rowHTML(entries[1],0,standard).includes('gs-subsection'));assert(S.rowHTML(entries[3],0,standard).includes('noopener noreferrer'));
const catalogue=JSON.parse(fs.readFileSync('site/data/site-search.json','utf8')),actual=S.prepare(catalogue.entries),found=S.suggest(actual,'research');assert(found.entries.some(e=>e.kind==='Section'));assert(found.entries.some(e=>!['Section','Subsection'].includes(e.kind)));assert(found.entries.length<=14);for(const e of found.entries)assert(catalogue.entries.includes(e));
for(const [ticker,path] of [['AMZN','amzn'],['GOOGL','alphabet'],['MSFT','msft'],['BABA','baba'],['TSM','tsmc'],['NVDA','nvda']]){
 const href=path+'-history.html',hits=S.suggest(actual,ticker).entries;
 assert(catalogue.entries.some(e=>e.kind==='Dashboard'&&e.href===href),href);
 assert(hits.some(e=>e.kind==='Dashboard'&&e.href===href),ticker);
 assert(hits.some(e=>e.kind==='Subsection'&&e.href.startsWith(href+'#')),ticker);
 assert(!catalogue.entries.some(e=>e.kind==='Page'&&e.href===href),href);
}
assert(S.suggest(actual,'daily dashboards').entries.some(e=>e.href==='desk.html#daily-dashboards'));
const html=fs.readFileSync('site/v4.html','utf8'),js=fs.readFileSync('site/global-search.js','utf8'),css=fs.readFileSync('site/global-search.css','utf8');assert.equal((html.match(/id="global-search-button"/g)||[]).length,1);assert(html.includes('global-search.js'));assert(html.includes('global-search.css'));assert(js.includes("fetch('data/site-search.json'"));assert(!js.includes('localStorage'));assert(!js.includes('fetch(input'));assert(css.includes('@media(forced-colors:active)'));console.log('PASS typeahead prefixes, canonical aliases, exact public destinations, result hierarchy, neutral fallback without unpublished assets, escaping and accessible integration');
const verified=JSON.parse(fs.readFileSync('site/data/search-colour-standard.json','utf8'));
assert(S.validStandard(verified));
for(const [title,id] of [['Nvidia research','ticker.nvidia_nvda'],['NASDAQ:NVDA earnings','ticker.nvidia_nvda'],['Federal Reserve policy','institution.federal_reserve'],['Monetary Authority of Singapore policy','institution.monetary_authority_of_singapore']])assert.equal(S.mappedTag({title},verified)?.id,id);
for(const title of ['US USD Fed FedEx','BOC DE C AI','NVDA earnings','Singaporeanism','Nvidiabank'])assert.equal(S.mappedTag({title},verified),null,title);
const nv=S.mappedTag({title:'Nvidia'},verified);assert.equal(nv.text,'#6D28D9');assert.equal(nv.background,'#F5F3FF');assert(S.rowHTML({title:'Nvidia research',kind:'Report',href:'v4.html#research'},0,verified).includes('--gs-row-bg:#F5F3FF'));
console.log('PASS verified search-only V1.2 whitelist, longest phrase, alias exclusions and exact source HEX');
