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
for(const route of ['briefing','my-reports','youtube','markets','stock-moves','stock-prices','main-company-cards','market-rates','market-bonds','full-history','featured','reading','yields','company-NVDA','company-BRK.B'])assert.equal(target('index.html#'+route),'desk.html#'+route);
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

{
  const shelf = require('../site/report-shelf.js');
  const logoIndex = require('../site/assets/company-logos/company-logos.json');
  const logos = require('../site/company-logos.js');
  const item = (id,title,day) => ({
    id,title,research_date:day,tags:[],independent:true,
    href:'https://notwins.github.io/market-intelligence-content/research/'+id+'/index.html'
  });
  const pricing = item('standalone-nvda-sn-pricing-2026-12-29','NVDA SN pricing','2026-12-29');
  const updated = item(pricing.id+'-r2','NVDA SN pricing update','2026-12-29');
  const video = item('standalone-rba-gold-aud-selloff-2026-12-24','RBA and Australian gold','2026-12-24');
  const report = {id:'research-example',title:'Singapore bond yields',href:'research/example/',summary:'YouTube advertising revenue',tags:['United States']};
  const dated = item('central-banks-policy-full-2026-12-30-r2','Daily rates','2026-12-30');
  const records = [pricing,updated,video,report,dated,{...report,href:'research/example/index.html'}];
  const snapshot = JSON.stringify(records);
  const library = shelf.catalogue(records,logoIndex,logos);
  assert.equal(library.length,4);
  assert.equal(shelf.publication(dated),'');
  assert.equal(shelf.publication({...report,full_edition:{completeness_verified:true}}),'');
  assert.equal(shelf.publication({...pricing,href:updated.href}),'');
  for (const href of ['research/a/../other.html','//example.test/private','research/a/test.pdf','javascript:void(0)']) {
    assert.equal(shelf.publication({...report,href}),'');
  }
  const own = shelf.select(library,{shelf:'research'});
  assert.equal(own.matched,3);
  assert.deepEqual(own.results.map(g=>g.map(r=>r.id)),[[updated.id,pricing.id],[report.id]]);
  assert.equal(own.results[0][1].href,pricing.href+'?view=original');
  assert.equal(own.results[0][0].primary.code,'NVDA');
  const renamed = shelf.catalogue([{...pricing,title:'Former title'},updated],logoIndex,logos);
  const earlier = shelf.select(renamed,{shelf:'research',query:'Former title'});
  const revision = shelf.select(renamed,{shelf:'research',query:'pricing update'});
  assert.equal(earlier.matched,2);
  assert.deepEqual(earlier.results[0].map(r=>r.id),[pricing.id,updated.id]);
  assert.deepEqual(revision.results[0].map(r=>r.id),[updated.id,pricing.id]);
  assert.equal(shelf.select(renamed,{shelf:'youtube',query:'Former title'}).matched,0);
  assert.equal(own.results[1][0].primary.code,'sg');
  assert.equal(own.results[1][0].supporting[0].code,'us');
  assert.equal(shelf.select(library,{shelf:'research',topic:'Yields',query:'Singapore'}).matched,1);
  assert.equal(shelf.select(library,{shelf:'research',query:'unknown issuer'}).matched,0);
  const youtube = shelf.select(library,{shelf:'youtube',query:'Australia'});
  assert.equal(youtube.matched,1);
  assert.equal(youtube.results[0][0].primary.code,'au');
  assert.equal(youtube.results[0][0].video[0],'1EiqObF70bo');
  assert.equal(shelf.sourceWords({...report,summary:'https://youtube.com.example.org/watch?v=1EiqObF70bo'}),'');
  assert.match(shelf.sourceWords({...report,summary:'Source https://youtu.be/1EiqObF70bo?t=22'}),/1EiqObF70bo/);
  assert.match(shelf.sourceWords({...report,tags:['YouTube videos']}),/YouTube/);
  assert.equal(JSON.stringify(records),snapshot);
  console.log('PASS HTML reports, source separation, filters, subject marks and exact editions');
}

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
