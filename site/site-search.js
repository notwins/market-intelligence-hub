(function(root){
'use strict';
const Q=typeof module!=='undefined'&&module.exports?require('./search-query.js'):root.MarketSearchQuery;
const M=typeof module!=='undefined'&&module.exports?require('./search-metadata.js'):root.SearchMetadata;
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function safe(s){try{if(typeof s!=='string'||/[\\\x00-\x20]/.test(s))return null;if(/^https:\/\//.test(s)){const u=new URL(s);if(['chatgpt.com','chat.openai.com'].includes(u.hostname)&&/^\/(?:c|g)(?:\/|$)/.test(decodeURIComponent(u.pathname)))return null;return !u.username&&!u.password?s:null;}const path=s.split(/[?#]/)[0];if(path.split('/').some(p=>p==='.'||p==='..'))return null;return /^(?:[a-zA-Z0-9_-]+\/)*(?:[a-zA-Z0-9_.-]+\.html)?(?:[?#].*)?$/.test(s)&&path?s:null;}catch{return null;}}
function sentences(text){return typeof Intl.Segmenter==='function'?[...new Intl.Segmenter('en',{granularity:'sentence'}).segment(text)].map(x=>x.segment.trim()).filter(Boolean):[text];}
function summaryExcerpt(text){const parts=sentences(text);if(parts.length===1)return text;const picked=[parts[0]];if(parts[1]&&picked[0].length+parts[1].length<330)picked.push(parts[1]);return picked.join(' ')+(picked.length<parts.length?' …':'');}
function readingHTML(sections){return (sections||[]).filter(s=>s&&typeof s.label==='string'&&typeof s.text==='string'&&s.text.trim()).map(s=>{const parts=sentences(s.text);return '<section class="reading-section"><h3>'+E(s.label)+'</h3>'+(parts.length>1?'<ul>'+parts.map(x=>'<li>'+E(x)+'</li>').join('')+'</ul>':'<p>'+E(s.text)+'</p>')+'</section>';}).join('');}
function brief(entry){const sections=entry.reading||[];if(!sections.length)return '';const body=sections[0].text||'',analysis=sections.find(s=>s.label==='Saved analysis');return '<p class="result-summary">'+E(summaryExcerpt(body))+'</p>'+(analysis?'<aside class="result-takeaway"><strong>Saved analysis</strong><p>'+E(analysis.text)+'</p></aside>':'')+'<details class="saved-text"><summary>Read saved briefing · facts &amp; context</summary>'+readingHTML(sections)+'<details class="original-text"><summary>Original indexed text &amp; metadata</summary><p>'+E(entry.text)+'</p></details></details>';}
function tagStats(entries){const counts=new Map();for(const entry of entries)for(const tag of Q.record(entry).tags){const v=counts.get(tag)||{tag,count:0,articles:0};v.count++;if(Q.isArticle(entry))v.articles++;counts.set(tag,v);}return [...counts.values()].sort((a,b)=>b.articles-a.articles||b.count-a.count||a.tag.localeCompare(b.tag));}
function insertRule(query,start,end,token,join='AND'){
 query=String(query||'');start=Number.isInteger(start)?Math.max(0,Math.min(query.length,start)):query.length;end=Number.isInteger(end)?Math.max(start,Math.min(query.length,end)):start;
 if(!['AND','OR','NOT','text:','tag:','(',')'].includes(token))return{query,caret:end};
 const left=query.slice(0,start).trimEnd(),right=query.slice(end).trimStart(),selected=query.slice(start,end);let part=token;
 if(['AND','OR'].includes(token)&&!left)return{query,caret:start};
 if(token.endsWith(':')){if(selected.trim())part+=JSON.stringify(selected.trim());if(left&&!/(?:\bAND|\bOR|\bNOT|\()$/i.test(left))part=(join==='OR'?'OR':'AND')+' '+part;}
 const prefix=left+(left&&!left.endsWith('(')&&token!==')'?' ':''),suffix=token.endsWith(':')&&!selected.trim()?'':' ';
 return{query:prefix+part+suffix+right,caret:(prefix+part+suffix).length};
}
const api={search:Q.search,safe,E,readingHTML,brief,summaryExcerpt,tagStats,insertRule};if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(!root.document)return;
let data=null,companyResources=null,standard=null,offset=0,results=[],size=40,timer;const $=id=>document.getElementById(id);
function link(href,label){const u=safe(href);return u?'<a href="'+E(u)+'"'+(u.startsWith('https:')?' target="_blank" rel="noopener noreferrer"':'')+'>'+E(label)+'</a>':E(label);}
function snippet(entry,terms){const text=String(entry.text||''),folded=text.toLowerCase();let at=-1;for(const term of terms){const pos=folded.indexOf(term.value.toLowerCase());if(pos>=0&&(at<0||pos<at))at=pos;}const start=Math.max(0,at-80);return (start?'…':'')+text.slice(start,start+300)+(text.length>start+300?'…':'');}
function resultHTML(entry,group,terms){
 const location=entry.location||{label:entry.kind,href:entry.href};
 const href=safe(entry.href),locationHref=safe(location.href),external=href?.startsWith('https:');
 const head='<h3>'+link(href,entry.title)+(external?'<span class="external-label">External ↗</span>':'')+'</h3>';
 if(group==='dashboards'||group==='sections'){
  const parent=location.label===entry.title?'':'<p class="meta">'+E(location.label)+'</p>';
  const summary=entry.text&&entry.text!==entry.title?'<p class="result-summary">'+E(snippet(entry,terms))+'</p>':'';
  return '<article class="result navigation-result">'+head+parent+summary+'</article>';
 }
 const separateLocation=locationHref&&(!href||new URL(locationHref,root.location.href).href!==new URL(href,root.location.href).href);
 const kind=entry.kind==='Page'&&group==='articles'?'Published article':entry.kind;
 const badge=kind+(href&&href===locationHref&&location.exact===false?' · Section link':'');
 const content=brief(entry)||'<p class="result-summary">'+E(snippet(entry,terms))+'</p>'+
  (entry.text.length>300?'<details class="saved-text"><summary>Read the full saved text</summary><p>'+E(entry.text)+'</p></details>':'');
 const source=entry.source_access==='restricted'?'<p class="meta">Source access restricted · not linked</p>':
  safe(entry.source)&&entry.source!==entry.href?link(entry.source,'External source reference ↗'):'';
 return '<article class="result"><span class="badge">'+E(badge)+'</span>'+head+
  '<p class="result-date"><strong>'+E(M.dateLabel(entry))+':</strong> '+M.sourceDate(entry)+'</p>'+
  '<p class="result-location"><strong>Located in:</strong> '+E(location.label)+
  (separateLocation?' · '+link(locationHref,'Open '+(location.exact?'saved page':'section')):'')+'</p>'+
  M.compactTagsHTML(Q.record(entry).tags,standard,Q.canonical)+content+'<p class="meta">'+E(entry.status)+'</p>'+source+'</article>';
}
function companyHub(){
 const tree=Q.parse($('q').value).tree, names={Alibaba:'BABA',Google:'GOOGL',Microsoft:'MSFT',Amazon:'AMZN',Nvidia:'NVDA',Apple:'AAPL',Meta:'META',Tesla:'TSLA','Berkshire Hathaway':'BRK.B',AMD:'AMD',Broadcom:'AVGO',Micron:'MU',TSMC:'TSM'};
 const name=tree?.type==='term'&&tree.field!=='text'?Q.canonical(tree.value):null,ticker=names[name],slot=$('company-hub');
 if(!slot)return;
 if($('search-intro'))$('search-intro').hidden=!!ticker;
 if(!ticker){slot.innerHTML='';return;}
 const source=data.entries.find(e=>e.kind==='Stock directory'&&e.title.startsWith(ticker+' · ')),chartURL=safe(root.MorningstarLinks?.resolve(ticker)?.url||source?.source);
 const all=Q.search(data.entries,name),news=all.filter(e=>['Headline','Hourly story'].includes(e.kind)).length,reports=all.filter(e=>Q.isArticle(e)&&!['Headline','Hourly story'].includes(e.kind)).length;
 const bos=root.BOSResources?.sources?.find(x=>x.kind==='equities'),report=companyResources?.companies?.[ticker],reportURL=safe(report?.url);const reportLink=reportURL?'<a class="resource-button" href="'+E(reportURL)+'" target="_blank" rel="noopener noreferrer">Research PDF <span>External ↗ · Morningstar via BOS · '+E(report.report_date)+'</span></a>':bos?'<a class="resource-button" href="'+E(safe(bos.url))+'" target="_blank" rel="noopener noreferrer">BOS coverage-universe PDF <span>External ↗ · '+E(bos.edition)+'</span></a>':'';
 slot.innerHTML='<div class="hub-header"><span class="hub-monogram">'+E(name.slice(0,1))+'</span><div><span class="eyebrow">Company research hub · saved records</span><h1>'+E(name==='Google'?'Google / Alphabet':name)+'</h1><p>'+E(ticker)+' · News, research and past editions in one place.</p></div></div><div class="hub-stats"><span><b>'+all.length+'</b> saved records</span><span><b>'+news+'</b> news items</span><span><b>'+reports+'</b> reports &amp; references</span></div><div class="hub-links">'+reportLink+(chartURL?'<a class="resource-button secondary" href="'+E(chartURL)+'" target="_blank" rel="noopener noreferrer">Morningstar quote / chart <span>External ↗ · '+E(ticker)+'</span></a>':'')+'</div><p class="hub-note">'+(reportURL?'Morningstar company report hosted by Bank of Singapore. Dated edition, not a live update. External access may vary.':'BOS is a dated coverage-universe PDF, not a company-specific report. External access may be required.')+'</p>';
}
function tagChoices(){
 const stats=tagStats(data.entries),articleTags=stats.filter(x=>x.articles>0),chip=x=>'<button class="tag-button" type="button" data-tag="'+E(x.tag)+'" title="'+E(x.count+' saved records; '+x.articles+' article/report records')+'">'+E(x.tag)+' <small>'+x.count+'</small></button>';
 if($('top-tags'))$('top-tags').innerHTML='<h3>Top tags</h3><p class="help">Ranked by use in saved articles and reports. Counts cover the whole library, including past editions.</p><div class="quick-tag-grid">'+articleTags.slice(0,16).map(chip).join('')+'</div>'+(articleTags.length>16?'<details><summary>More saved tags ('+(articleTags.length-16)+')</summary><div class="quick-tag-grid">'+articleTags.slice(16).map(chip).join('')+'</div></details>':'');
 const quick=[['Inflation','text:inflation'],['CPI','text:CPI'],['Jobs','text:jobs'],['Employment','text:employment'],['USA','text:USA OR text:"United States" OR text:"U.S."']];
 if($('quick-text'))$('quick-text').innerHTML='<h3>Quick text filters</h3><p class="help">Search saved words directly. These are text rules, not added classifications.</p><div class="quick-tag-grid">'+quick.map(([name,rule])=>'<button type="button" class="tag-button" data-append-rule="'+E(rule)+'">'+E(name)+' <small>'+Q.search(data.entries,rule).length+'</small></button>').join('')+'</div>';
 const sectors=new Set(data.entries.filter(e=>e.kind==='Stock directory').flatMap(e=>(e.tags||[]).filter(t=>Q.canonical(t)!==Q.canonical(e.title.split(' · ')[0]))));
 if($('sector-tags'))$('sector-tags').innerHTML='<summary>+ Sectors ('+sectors.size+')</summary><p class="help">Exact sector tags saved in the stock directory. Results include only explicitly tagged records; company exposure is not inferred.</p><div class="quick-tag-grid">'+stats.filter(x=>sectors.has(x.tag)).sort((a,b)=>a.tag.localeCompare(b.tag)).map(chip).join('')+'</div>';
}
function appendRule(rule){try{Q.parse($('q').value);Q.parse(rule);}catch(e){error('Fix the current rule before adding a filter. '+e.message);$('q').focus();return;}$('q').value=$('q').value.trim()?'('+$('q').value.trim()+') '+($('join').value==='OR'?'OR':'AND')+' ('+rule+')':'('+rule+')';offset=0;render();}
function activeFilters(){
 const query=$('q').value.trim(),scope=$('scope').value,kind=$('kind').value,slot=$('active-filters');if(!slot)return;
 const chips=[];if(query)chips.push('<span class="active-filter"><strong>Rule:</strong> '+E(query)+' <button type="button" data-clear-filter="q" aria-label="Clear search rule">×</button></span>');if(Object.hasOwn(Q.resultGroups,scope))chips.push('<span class="active-filter">'+E(Q.resultGroups[scope])+' <button type="button" data-clear-filter="scope" aria-label="Show all content">×</button></span>');if(kind)chips.push('<span class="active-filter">'+E(kind)+' <button type="button" data-clear-filter="kind" aria-label="Clear content group">×</button></span>');
 slot.innerHTML='<div class="active-filter-list">'+(chips.join('')||'<span class="meta">All saved content · no search rule</span>')+'</div><p class="meta">'+($('sort').value==='newest'?'Newest dated first':'Best text match')+' within groups · <button type="button" data-open-tags>Tag clicks: '+E($('join').value)+' · change</button></p>';
}
function error(message){if($('active-filters'))$('active-filters').innerHTML='<p class="meta">The rule is incomplete. No filters have been applied to results.</p>';$('query-error').textContent=message;$('q').setAttribute('aria-invalid','true');$('results').innerHTML='';$('status').textContent='Fix the rule above to search. No results are being shown.';$('prev').disabled=$('next').disabled=true;}
function render(){
 const query=$('q').value;
 let terms;
 try{results=Q.search(data.entries,query,$('kind').value,$('scope').value);terms=Q.parse(query).terms;}catch(e){error(e.message);return;}
 const groups=Q.groupResults(results);
 if($('sort').value==='newest')for(const group of ['articles','references'])groups[group].sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0));
 results=Object.values(groups).flat();
 $('query-error').textContent='';$('q').removeAttribute('aria-invalid');companyHub();activeFilters();offset=Math.min(offset,Math.max(0,Math.floor((results.length-1)/size)*size));
 const page=results.slice(offset,offset+size);
 $('status').textContent=results.length+' matches from '+data.entries.length+' indexed records. Showing '+(results.length?offset+1:0)+'–'+Math.min(offset+size,results.length)+'.'+(results.length>size?' Use Next to see every match.':'');
 $('results').innerHTML=Object.entries(Q.groupResults(page)).filter(([,rows])=>rows.length).map(([group,rows])=>
  '<section class="result-group" aria-labelledby="results-'+group+'"><h2 id="results-'+group+'">'+E(Q.resultGroups[group])+
  ' <span class="result-count">'+groups[group].length+'</span></h2>'+rows.map(entry=>resultHTML(entry,group,terms)).join('')+'</section>'
 ).join('')||'<p class="note">No matching saved text or tags. Try OR, fewer terms, or All content. Private reports and external article bodies are not indexed. This is not evidence that an event did not occur.</p>';
 $('prev').disabled=offset===0;$('next').disabled=offset+size>=results.length;
 const u=new URL(location.href);for(const id of ['q','kind','scope','sort']){const value=$(id).value;if(value&&!((id==='scope'&&value==='all')||(id==='sort'&&value==='newest')))u.searchParams.set(id,value);else u.searchParams.delete(id);}history.replaceState({},'',u);
}
function addTag(tag){try{Q.parse($('q').value);}catch(e){error('Fix the current rule before adding a tag. '+e.message);$('q').focus();return;}$('q').value=Q.appendTag($('q').value,tag,$('join').value);offset=0;render();}
function fromURL(){const q=new URLSearchParams(location.search),scope=q.get('scope');$('q').value=q.get('q')||'';$('kind').value=q.get('kind')||'';$('scope').value=Object.hasOwn(Q.resultGroups,scope)?scope:'all';$('sort').value=q.get('sort')==='relevance'?'relevance':'newest';}
// Accept a query immediately; loading the catalogue must not reset typing or submit the page.
let ready=false,pendingKind=new URLSearchParams(location.search).get('kind')||'';
fromURL();
if(location.hash==='#search-rules')$('search-rules').open=true;
$('q').addEventListener('input',()=>{offset=0;clearTimeout(timer);if(ready)timer=setTimeout(render,120);});
$('search-form').addEventListener('submit',e=>{e.preventDefault();clearTimeout(timer);offset=0;if(ready)render();});
$('clear').onclick=()=>{$('q').value='';$('kind').value='';pendingKind='';$('scope').value='all';$('sort').value='newest';offset=0;if(ready)render();$('q').focus();};
async function init(){try{
 const r=await fetch('data/site-search.json',{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);data=await r.json();if(!Array.isArray(data.entries))throw Error('Invalid catalogue');if(root.ContentDelivery)data.entries=await root.ContentDelivery.search(data.entries);
 const groups=new Map();
 for(const entry of data.entries)groups.set(entry.kind,(groups.get(entry.kind)||0)+1);
 data.counts=Object.fromEntries([...groups].sort(([a],[b])=>a.localeCompare(b)));
 try{const colours=await fetch('data/search-colour-standard.json');if(colours.ok)standard=await colours.json();}catch{}
 try{const resourceResponse=await fetch('data/watchlist/company-resources.json',{cache:'no-store'});if(resourceResponse.ok){const metadata=await resourceResponse.json();if(metadata&&typeof metadata.companies==='object')companyResources=metadata;}}catch{}
 $('kind').innerHTML='<option value="">All groups</option>'+Object.keys(data.counts).map(k=>'<option value="'+E(k)+'">'+E(k)+' ('+data.counts[k]+')</option>').join('');
 const tags=[...new Set(data.entries.flatMap(e=>Q.record(e).tags))].sort((a,b)=>a.localeCompare(b));$('tag-options').innerHTML=tags.map(t=>'<option value="'+E(t)+'"></option>').join('');
 $('kind').value=pendingKind;tagChoices();$('limits').textContent=data.limits;$('built').textContent='Catalogue built: '+data.built_at+'. This is an indexing timestamp, not a market-data cutoff.';$('counts').innerHTML=Object.entries(data.counts).map(([k,v])=>'<span class="badge">'+E(k)+': '+v+'</span>').join('');
 for(const id of ['kind','scope','sort'])$(id).addEventListener('change',()=>{offset=0;render();});
 $('add-tag').onclick=()=>{const tag=$('tag-value').value.trim();if(!tag)return;if(!tags.some(t=>t.toLowerCase()===Q.canonical(tag).toLowerCase())){$('tag-help').textContent='Choose one of the saved tags, or enter this as a text rule above.';return;}$('tag-help').textContent='';addTag(tag);$('tag-value').value='';};
 $('join').addEventListener('change',activeFilters);
 $('tag-value').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('add-tag').onclick();}});
 document.addEventListener('pointerdown',e=>{if(e.target.closest('[data-insert]'))e.preventDefault();});
 document.addEventListener('click',e=>{const insert=e.target.closest('[data-insert]'),quick=e.target.closest('[data-append-rule]');if(insert){const input=$('q'),next=insertRule(input.value,input.selectionStart,input.selectionEnd,insert.dataset.insert,$('join').value);input.value=next.query;offset=0;render();input.focus();input.setSelectionRange(next.caret,next.caret);return;}if(quick){appendRule(quick.dataset.appendRule);return;}const reset=e.target.closest('[data-clear-filter]'),open=e.target.closest('[data-open-tags]');if(reset){const id=reset.dataset.clearFilter;if(['q','scope','kind'].includes(id)){$(id).value=id==='scope'?'all':'';offset=0;render();$('q').focus();}return;}if(open){$('tag-builder-panel').open=true;$('join').focus();return;}const tag=e.target.closest('[data-tag]'),example=e.target.closest('[data-query]');if(tag)addTag(tag.dataset.tag);if(example){$('q').value=example.dataset.query;offset=0;render();}});
 $('prev').onclick=()=>{offset=Math.max(0,offset-size);render();$('status').scrollIntoView({block:'nearest'});};$('next').onclick=()=>{offset+=size;render();$('status').scrollIntoView({block:'nearest'});};
 root.addEventListener('popstate',()=>{fromURL();offset=0;render();});ready=true;render();
}catch(e){$('status').textContent='Search could not load. Use Home or Site map above to find a report. Reload to try again.';}}
init();
})(typeof window!=='undefined'?window:globalThis);
