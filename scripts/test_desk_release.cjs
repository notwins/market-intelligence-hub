'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {destination}=require('../site/legacy-redirect.js');
const desk=require('../site/desk.js');
const {validDashboard,barScale}=require('../site/desk-briefings.js');
const {researchEditions,monthOffset,calendarDays,verifiedDocument}=require('../site/policy-archive.js');
const {originalReportBytes}=require('../site/research-feed.js');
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
console.log('PASS structured dashboard evidence and signed bars');

assert.match(html, /id="central-banks-archive"/);
assert.match(html, /data-research-lane>[\s\S]+value="economy"[\s\S]+value="bonds"[\s\S]+value="earnings"/);
assert.match(html, /data-research-list-toggle><option value="calendar">Calendar<\/option><option value="list">List<\/option>/);
assert.match(html, /id="policy-full-dialog"/);
assert.match(html, /class="policy-full-frame"[^>]+sandbox="allow-scripts allow-popups allow-downloads"/);
assert.equal(monthOffset('2026-01',-1),'2025-12');
assert.equal(monthOffset('2026-12',1),'2027-01');
const days = calendarDays('2026-12');
assert.equal(days.length,35);
assert.equal(days[0],'');
assert.equal(days[1],'2026-12-01');
assert.equal(days[31],'2026-12-31');
assert.equal(days[32],'');

const qualify = (record, hash) => ({
  ...record,kind:'complete-report',full_report_url:`research/${record.id}/index.html`,
  full_report_sha256:hash,assets:{'index.html':hash}
});
const earlier = {...policy,id:'central-banks-policy-full-2026-11-30',cutoff_sgt:'2026-11-30T08:01:32+08:00'};
const mismatch = {...policy,id:'central-banks-policy-full-2026-12-09'};
const archiveRecords = [credit,earnings,policy,correction,earlier,mismatch].map(r=>qualify(r,'a'.repeat(64)));
archiveRecords.push({...qualify({...policy,id:policy.id+'-r3'},'b'.repeat(64)),full_report_url:'https://invalid.example/'});
archiveRecords.push({...qualify({...credit,id:credit.id+'-r2'},'b'.repeat(64)),kind:'preview'});
archiveRecords.push(qualify({...earnings,id:'us-earnings-full-2026-02-30',cutoff_sgt:'2026-02-30T08:00:00+08:00'},'b'.repeat(64)));
const feed = {records:archiveRecords};
assert.deepEqual(researchEditions(feed,'economy').map(({day,report,revision})=>[day,report.id,revision]),[
  ['2026-12-08',correction.id,2],['2026-12-08',policy.id,1],['2026-11-30',earlier.id,1],
]);
assert.deepEqual(researchEditions(feed,'bonds').map(({report})=>report.id),[credit.id]);
assert.deepEqual(researchEditions(feed,'earnings').map(({report})=>report.id),[earnings.id]);
assert.deepEqual(researchEditions(feed,'news'),[]);

async function checkFullDocument() {
  const {createHash,webcrypto} = require('node:crypto');
  const standalone = '<!doctype html><html><head><style>body{color:#355762}</style></head><body><table><tr><td>Bond yields</td></tr></table></body></html>';
  const deployed = standalone.replace('</head>','<script defer data-mih-archive-navigation src="/market-intelligence-hub/archive-navigation.js"></script></head>');
  const record = qualify(policy,createHash('sha256').update(standalone).digest('hex'));
  const url = 'https://notwins.github.io/market-intelligence-content/' + record.full_report_url;
  const fetcher = async (received, options) => {
    assert.equal(received,url);
    assert.equal(options.redirect,'error');
    return new Response(deployed);
  };
  const found = await verifiedDocument(record,url,originalReportBytes,fetcher,webcrypto.subtle);
  assert.match(found, /<script>document\.addEventListener\("click",function scrollToSection\(/);
  assert.equal(found.replace(/<script>[\s\S]*?<\/script>/,''),standalone.replace('<head>',`<head><base href="${url}" target="_blank">`));
  await assert.rejects(verifiedDocument(record,url,originalReportBytes,async()=>new Response(standalone+'changed'),webcrypto.subtle),/hash did not match/);
  await assert.rejects(verifiedDocument(record,url,originalReportBytes,async()=>new Response(null,{status:404}),webcrypto.subtle),/unavailable/);
  console.log('PASS all three archive lanes, dates and revisions, full HTML byte integrity and unavailable fallback');
}
checkFullDocument().catch(error => { console.error(error); process.exitCode = 1; });
require('./test_original_report_archive.cjs');
