'use strict';
const assert = require('node:assert/strict');
const {createHash, webcrypto} = require('node:crypto');
const {researchEditions, originalEditions, mergedEditions, verifiedDocument} = require('../site/policy-archive.js');
const {originalReportBytes} = require('../site/research-feed.js');
const digest = text => createHash('sha256').update(text).digest('hex');
const html = '<!doctype html><html><head><style>body{color:teal}</style></head><body><h1>Original report</h1><svg viewBox="0 0 20 20"></svg><script>document.body.dataset.ready="yes"</script></body></html>';
const qualify = (id, day) => ({id,title:id,cutoff_sgt:day+'T08:00:00+08:00',kind:'complete-report',full_report_url:`research/${id}/index.html`,full_report_sha256:'a'.repeat(64),assets:{'index.html':'a'.repeat(64)}});
const prepared = (type, day, cutoff = day+'T08:02:33+08:00') => ({
  id:`original-us-earnings-${type}-${day}`,channel:'earnings',edition_type:type,date:day,cutoff_sgt:cutoff,
  title:'Prepared '+type,full_report_url:`original-reports/original-us-earnings-${type}-${day}/index.html`,
  full_report_sha256:digest(html),bytes:Buffer.byteLength(html)
});
const daily = prepared('daily','2026-12-05');
const weekly = prepared('weekly','2026-12-05');
const compilation = prepared('compilation','2026-11-06',null);
const minuteOnly = prepared('daily','2026-11-18','2026-11-18T17:15+08:00');
const manifest = {schema:1,timezone:'Asia/Singapore',records:[daily,weekly,compilation,minuteOnly]};
const legacy = qualify('us-earnings-full-2026-11-13','2026-11-13');
const remote = {...qualify('us-earnings-full-2026-12-05','2026-12-05'),delivery_base:'https://notwins.github.io/market-intelligence-content/'};
const standardWeekly = qualify('us-earnings-full-weekly-2026-12-05','2026-12-05');
const feed = {records:[legacy,remote,standardWeekly]};
const merged = mergedEditions(feed,manifest,'earnings');
assert.deepEqual(merged.map(x=>x.report.id),[daily.id,weekly.id,minuteOnly.id,legacy.id,compilation.id]);
assert.equal(merged.filter(x=>x.day==='2026-12-05').length,2,'Daily and weekly editions must stay separate');
assert.equal(merged.find(x=>x.report.id===legacy.id).report.delivery_base,undefined,'Legacy origin remains the Hub');
assert.equal(merged.find(x=>x.report.id===compilation.id).report.cutoff_sgt,null,'No time is invented for date-only originals');
assert.equal(merged.find(x=>x.report.id===minuteOnly.id).report.cutoff_sgt,'2026-11-18T17:15+08:00');
assert.equal(researchEditions(feed,'earnings').find(x=>x.report.id===standardWeekly.id).edition_type,'weekly');
assert.deepEqual(originalEditions(manifest,'bonds'),[]);
assert.throws(()=>originalEditions({...manifest,records:[daily,daily]},'earnings'),/invalid/);
for (const altered of [
  {...daily,full_report_url:'https://untrusted.example/report.html'},
  {...daily,full_report_url:'original-reports/../secret/index.html'},
  {...daily,bytes:0}, {...daily,full_report_sha256:'wrong'},
  {...daily,cutoff_sgt:'2026-12-06T08:00:00+08:00'},
  {...daily,date:'2026-02-30'}, {...daily,edition_type:'weekly'}
]) assert.throws(()=>originalEditions({...manifest,records:[altered]},'earnings'),/invalid/);
async function checkOriginal() {
  const report = originalEditions(manifest,'earnings')[0].report;
  const url = 'https://notwins.github.io/market-intelligence-content/'+report.full_report_url;
  const doc = await verifiedDocument(report,url,()=>{throw Error('Original bytes must not be normalised');},async()=>new Response(html),webcrypto.subtle);
  assert.match(doc, /<svg/); assert.match(doc,/document.body.dataset.ready="yes"/);
  assert(doc.includes(html.slice(html.indexOf('<body>'))),'Full original body and scripts must be retained');
  const compact = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Compact original</title><style>h1{color:teal}</style><h1>Report</h1></html>';
  const compactReport = {...report,bytes:Buffer.byteLength(compact),full_report_sha256:digest(compact)};
  const compactDoc = await verifiedDocument(compactReport,url,originalReportBytes,async()=>new Response(compact),webcrypto.subtle);
  assert.match(compactDoc, /<html lang="en"><base href=/);
  assert(compactDoc.endsWith(compact.slice(compact.indexOf('<meta'))), 'Omitted-head original metadata, styles and body stay intact');
  await assert.rejects(verifiedDocument(report,url,originalReportBytes,async()=>new Response(html+' '),webcrypto.subtle),/size/);
  await assert.rejects(verifiedDocument(report,url,originalReportBytes,async()=>new Response(html.replace('teal','blue')),webcrypto.subtle),/hash/);
  console.log('PASS original precedence, legacy fallback, same-date weekly/daily, exact source times, fixed paths, and whole-document byte integrity');
}
checkOriginal().catch(error=>{console.error(error);process.exitCode=1;});
