const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const context=vm.createContext({assert,console,setTimeout,window:{},pdfPrice:value=>String(value),
 $:()=>({textContent:'',addEventListener(){}})});
for(const file of ['nvda-paired-strategies.js','nvda-strategy-model.js','nvda-strategy-parameters.js',
 'accumulator-quotes.js','nvda-strategy-report-analysis.js','nvda-full-strategy-report.js']){
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../site/tools',file),'utf8'),context,{filename:file});
}
vm.runInContext('const pathKeys=Object.keys(pathShapes);',context);
const tests=String.raw`
(async()=>{
 const find=id=>specs.find(item=>item.id===id);
 const p={...defaults(),cashRate:0};
 const daily=[150,168,159,...Array(20).fill(158)];
 const plain=run(find('acc110'),daily,p,true);
 const measured=run(find('acc110'),daily,p,true,false,{audit:true});
 assert.equal(plain.snapshot.pnl,measured.snapshot.pnl);
 assert.deepEqual(plain.snapshots,measured.snapshots);
 assert.deepEqual(measured.audit.trades.slice(0,3).map(t=>[t.action,t.day]),[['Open',0],['KO',1],['Roll',1]]);
 assert.equal(measured.audit.trades[1].guaranteed,370);
 assert.equal(measured.audit.trades[1].released,249750);
 assert.equal(measured.audit.maxReserved.value,299700);
 assert.equal(measured.audit.maxReserved.day,0);
 const delayed=run(find('acc110'),daily,p,true,false,{audit:true,reentryDelay:2});
 assert.equal(delayed.audit.trades.find(t=>t.action==='Roll').day,3);
 assert.equal(delayed.snapshot.fundingBlocked,false);
 const cover=run(find('callPlain110'),daily,p,true,false,{audit:true});
 assert.deepEqual(cover.audit.inventory,{shares:2000,cash:0,price:150});
 assert.equal(cover.audit.maxDelivery.value,2000);
 assert.equal(cover.audit.turnover,300000);
 assert.equal(cover.audit.optionUnits,20);
 const coveredMatch=run(find('callPlain110'),daily,p,true,false,{audit:true,openingInventory:{shares:1950,price:150,cash:7500}});
 assert.equal(coveredMatch.audit.inventory.shares,1950);
 assert.equal(coveredMatch.audit.maxDelivery.value,1900);
 const lowerPremium=run(find('callPlain110'),daily,p,false,true,{premiumFactor:.9});
 assert.ok(Math.abs(lowerPremium.snapshot.pnl-cover.snapshot.pnl+.1*cover.snapshot.premium)<1e-8);
 const cash=run(find('c4'),daily,p,true,false,{audit:true});
 assert.equal(cash.audit.drawdown.value,0);
 assert.equal(cash.audit.minFree.value,300000);

 const issued={date:'2026-12-03',quotes:[{months:12,minimum:3,ko:'90',strike:'108.54'}]};
 const report=await fullBuildReport(p,1,{},fullReportDate(new Date('2026-12-07T17:00:00Z')),()=>{},issued);
 assert.equal(report.totalPages,71);
 assert.equal(report.endpoints[0].summaryPage,12);
 assert.equal(report.endpoints[0].paths[0].page,14);
 assert.equal(report.endpoints.at(-1).paths.at(-1).page,report.totalPages);
 assert.deepEqual([...new Set(report.analysisPages.map(page=>page.key))],['paths','benchmarks','replay','funding','stress']);
 assert.equal(report.analysis.pathCount,40);
 const pair=report.analysis.comparison.get('pair-range');
 assert.equal(pair.both,0);
 assert.equal(pair.unfundedCash,40);
 assert.equal(pair.hold.median,0);
 assert.equal(report.analysis.comparison.get('acc120').byShape.steady.count,5);
 assert.equal(report.analysis.comparison.get('dec110').call.count,40);
 assert.equal(report.analysis.replay.examples.length,2);
 for(const {path,row} of report.analysis.replay.examples){
  assert.equal(path.prices.at(-1),150);
  const s=row.snapshot;
  assert.ok(Math.abs(s.pnl-s.real-s.unreal-s.premium-s.interest-s.mark)<1e-8);
 }
 const {scenarios,quoted}=report.analysis.sensitivity;
 assert.equal(quoted.edits.acc120.strike,90.01);
 assert.equal(quoted.edits.dec110.strike,108.54);
 assert.equal(quoted.edits.dec105,undefined);
 assert.equal(scenarios[0].pathChanges,0);
 assert.equal(scenarios[0].averages.acc120,report.overall.find(row=>row.id==='acc120').avg);
 assert.ok(scenarios.find(row=>row.id==='fee').averages.hold<scenarios[0].averages.hold);
 assert.ok(scenarios.find(row=>row.id==='premium').averages.put90<scenarios[0].averages.put90);
 assert.equal(reportDatedStrikes({...report,p:{...p,monitor:'monthly'}},window.AccumulatorQuotes[0],issued).compatible,false);
 console.log('PASS NVDA PDF decision pages, benchmark matching, day-zero funding, event and marks reconciliation, and stress cases');
})()
`;
vm.runInContext(tests,context).catch(error=>{console.error(error);process.exitCode=1;});
