'use strict';

const assert = require('node:assert/strict');
const {channels, morningStart, checkpoints, collectRecords, reportOutcome,
  fallbackEdition, auditRows} = require('../site/automation-dashboard.js');

const credit = channels.find(({stem}) => stem === 'bond-credit-full');
const origin = 'https://notwins.github.io/market-intelligence-content/';
const clock = {day: morningStart, time: '08:20'};
const make = (day, rev, time) => {
  const id = credit.stem + '-' + day + (rev > 1 ? '-r' + rev : '');
  return {id, kind:'complete-report', title:'Credit ' + day + ' r' + rev,
    cutoff_sgt: day + 'T' + time + '+08:00', full_report_url:'research/' + id + '/index.html',
    full_report_sha256:'a'.repeat(64), assets:{'index.html':'a'.repeat(64)}};
};
const original = make(morningStart,1,'08:19:01');
const corrected = make(morningStart,2,'08:06:01');
const prior = make('2026-12-10',1,'08:04:00');
const badLinks = make(morningStart,3,'08:07:00');
const records = [original,corrected,prior];
const index = records.map(r=>({id:'content-'+r.id, title:r.title, href:origin+r.full_report_url,date:r.cutoff_sgt}));
const feed = {schema_version:1,records:[...records,{...badLinks,full_report_url:'https://example.invalid/a'}]};
const search = {schema_version:1,entries:index};
const editions = collectRecords(feed,search);
const well = {editions,files:new Map(records.map(r=>[r.id,true])),history:{}};

assert.deepEqual(channels.map(c=>[c.produce,c.upload]).sort(),[['07:00','08:00'],['07:10','08:15'],['07:20','08:30']]);
assert.deepEqual(checkpoints.map(([time])=>time),['07:45','08:00','08:45','09:00','11:00','13:00']);
assert.match(checkpoints.find(([time])=>time==='08:00')[2],/separate 08:15 and 08:30 upload runs/);
assert.match(checkpoints.find(([time])=>time==='08:45')[2],/The 08:30 Credit run also checks/);
const today = editions.get(morningStart+'/'+credit.stem);
assert.deepEqual(today.map(r=>r.id),[corrected.id,original.id],'highest genuine revision first');
assert.equal(reportOutcome(credit,morningStart,clock,well).edition.id,corrected.id);
assert.equal(reportOutcome(credit,morningStart,clock,well).fileVerified,true);
const withoutToday = {...well,editions:new Map([[prior.cutoff_sgt.slice(0,10)+'/'+credit.stem,[{...prior,indexOK:true}]]])};
assert.equal(reportOutcome(credit,morningStart,clock,withoutToday).state,'scheduled');
assert.equal(reportOutcome(credit,morningStart,{...clock,time:'08:45'},withoutToday).state,'failed');
assert.equal(fallbackEdition(credit,morningStart,withoutToday).id,prior.id);

const weekly = {...original, title:'Weekly Corporate Credit', category:'Weekly Corporate Credit'};
const weeklySearch = {...search, entries:index.map(entry =>
  entry.id === 'content-' + weekly.id ? {...entry,title:weekly.title} : entry)};
const weeklyEditions = collectRecords({...feed,records:[weekly,prior]},weeklySearch);
const weeklyResult = reportOutcome(credit,morningStart,{...clock,time:'08:45'},
  {...well,editions:weeklyEditions,posts:[weekly,prior]});
assert.equal(weeklyResult.state,'failed','a verified weekly article does not fill the daily lane');
assert.match(weeklyResult.detail,/Weekly Credit is listed/);
assert.equal(collectRecords({...feed,records:[weekly,corrected,prior]},weeklySearch)
  .get(morningStart+'/'+credit.stem)[0].id,corrected.id,'a genuine daily revision can fill the lane');

well.files.set(corrected.id,'unknown');
assert.equal(reportOutcome(credit,morningStart,{...clock,time:'08:45'},well).state,'unknown');
assert.equal(fallbackEdition(credit,morningStart,well).id,original.id);
assert.equal(reportOutcome(credit,morningStart,{...clock,time:'08:45'},{...well,editions:null}).state,'unknown');
const mismatch = collectRecords(feed,{...search,entries:index.map(x=>x.id.endsWith('-r2')?{...x,title:'Wrong report'}:x)});
assert.equal(reportOutcome(credit,morningStart,{...clock,time:'08:45'},{...well,editions:mismatch}).state,'failed');
const historical = auditRows('2026-12-10',clock,well).filter(row=>row.kind==='publisher');
assert.deepEqual(historical.map(row=>row.time),['09:00','13:00','17:00']);
const current = auditRows(morningStart,clock,well).filter(row=>row.kind==='publisher');
assert.deepEqual(current.map(row=>row.time),checkpoints.map(([time])=>time));
assert.equal(current.find(row=>row.time==='08:45').state,'scheduled');
assert.equal(current.find(row=>row.time==='08:00').state,'unknown','schedule does not attest a run');

const earnings = channels.find(({stem}) => stem === 'us-earnings-full');
const reportDate = '2026-12-10';
const id = 'original-us-earnings-daily-' + reportDate;
const report = {id, date:reportDate, channel:'earnings', edition_type:'daily', title:'Original Earnings',
  cutoff_sgt:reportDate+'T08:00:40+08:00', full_report_url:'original-reports/'+id+'/index.html',
  full_report_sha256:'b'.repeat(64), bytes:512};
const entry = {id:'content-'+id, href:origin+report.full_report_url, date:report.cutoff_sgt, title:report.title};
const originalSearch = {...search, entries:[...index, entry]};
const originalManifest = {schema:1, records:[report]};
const originalEvidence = {...well, editions:collectRecords(feed, originalSearch, originalManifest), files:new Map([[id,true]])};
assert.equal(reportOutcome(earnings,reportDate,clock,originalEvidence).edition.id,id);
assert.equal(reportOutcome(earnings,reportDate,clock,{...originalEvidence, files:new Map([[id,false]])}).state,'failed');
for (const invalid of [
  {...originalManifest, records:[report, report]},
  {...originalManifest, records:[{...report, cutoff_sgt:'2026-12-09T08:00:40+08:00'}]},
  {...originalManifest, records:[{...report, edition_type:'weekly'}]}
]) {
  assert.equal(collectRecords(feed,originalSearch,invalid).has(reportDate+'/'+earnings.stem),false);
}

console.log('PASS controlled SGT schedule, historical windows, exact public evidence, revisions and fallback');
