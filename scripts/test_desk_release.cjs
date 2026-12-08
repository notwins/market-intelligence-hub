'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {destination}=require('../site/legacy-redirect.js');
const desk=require('../site/desk.js');
const {validDashboard,selectPublishedDashboard,barScale}=require('../site/desk-briefings.js');
const target=s=>destination(new URL(s,'https://example.test/hub/'));
assert.equal(target('index.html'),'desk.html');
assert.equal(target('./'),'desk.html');
assert.equal(target('index.html#bonds'),'v2.html?directory=bonds#directory');
for(const route of ['briefing','markets','stock-moves','stock-prices','main-company-cards','market-rates','market-bonds','full-history','featured','reading','yields','company-NVDA','company-BRK.B'])assert.equal(target('index.html#'+route),'desk.html#'+route);
for(const route of ['hourly','reports','history/fx','watchlist'])assert.equal(target('index.html#'+route),'v4.html#'+route);
for(const page of ['v1.html','v3.html'])assert.equal(target(page),'v4.html#overview');
assert.equal(target('index.html?view=archive&day=2026-11-14'),'archive.html?day=2026-11-14');
assert.equal(target('index.html?view=saved'),'saved-securities.html');
for(const host of ['notwins.github.io','127.0.0.1.evil.test','localhost.evil.test'])assert.equal(desk.canEdit({hostname:host,protocol:'https:'}),false);
for(const host of ['localhost','127.0.0.1','[::1]'])assert.equal(desk.canEdit({hostname:host,protocol:'http:'}),true);
const html=fs.readFileSync(require('node:path').join(__dirname,'../site/desk.html'),'utf8');
assert(html.includes('id="choose-reports" class="outline" hidden'));
assert(!html.includes('Redesign preview'));
assert(!html.includes('v4-tools.js'));
assert.match(html,/<iframe id="full-history-frame" title="[^"]+" data-src="cross-market-history\.html\?embed=1"><\/iframe>/);
console.log('PASS homepage, old bookmarks, public read-only shelf and retained full workspace');

const source = 'https://www.reuters.com/markets/';
const dated = {as_of:'2026-12-08T08:00:00+08:00',source_url:source};
const metric = {label:'10-year yield',value:'5.01%',...dated};
const chart = {title:'Yield changes',units:'bp',...dated,note:'One move each side of zero.',
  points:[{label:'2Y',value:-2},{label:'5Y',value:0},{label:'10Y',value:2}]};
const dashboard = {metrics:[metric],charts:[chart]};
assert.equal(validDashboard(undefined,desk.safeHref),true);
assert.equal(validDashboard({no_visuals_reason:'No sourced points'},desk.safeHref),true);
assert.equal(validDashboard(dashboard,desk.safeHref),true);
assert.equal(validDashboard({...dashboard,metrics:[{...metric,source_url:'https://chatgpt.com/c/private'}]},desk.safeHref),false);
assert.equal(validDashboard({...dashboard,charts:[{...chart,points:[{label:'2Y',value:'−2'}]}]},desk.safeHref),false);
assert.equal(validDashboard({...dashboard,charts:[{...chart,points:[]}]},desk.safeHref),false);
assert.deepEqual(barScale(chart.points),[
  {zero:50,left:0,width:50},
  {zero:50,left:50,width:0},
  {zero:50,left:50,width:50},
]);
assert.deepEqual(barScale([{value:-5},{value:-10}]),[
  {zero:100,left:50,width:50},
  {zero:100,left:0,width:100},
]);
assert.deepEqual(barScale([{value:0}]),[{zero:0,left:0,width:0}]);

const policy = {id:'central-banks-policy-full-2026-12-08',cutoff_sgt:'2026-12-08T08:01:32+08:00'};
const credit = {id:'bond-credit-full-2026-12-08',cutoff_sgt:'2026-12-08T08:03:12+08:00'};
const earnings = {id:'us-earnings-full-2026-12-07',cutoff_sgt:'2026-12-07T08:00:00+08:00'};
const correction = {...policy,id:policy.id+'-r2'};
const unrelated = {...policy,id:policy.id+'9'};
const feed = {records:[policy,credit,earnings,correction,unrelated]};
assert.equal(selectPublishedDashboard(feed,'economy','2026-12-08'),correction);
assert.equal(selectPublishedDashboard(feed,'bonds','2026-12-08'),credit);
assert.equal(selectPublishedDashboard(feed,'earnings','2026-12-08'),null);
assert.equal(selectPublishedDashboard(feed,'news','2026-12-08'),null);
console.log('PASS structured dashboard evidence, signed bars, and exact-date/same-channel dashboard links');
