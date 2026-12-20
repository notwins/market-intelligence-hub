const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const C=require('../site/v3-core.js');
const code=fs.readFileSync(require('node:path').join(__dirname,'../site/v4-tools.js'),'utf8').replace('return{routeSuffix,','return{_test:{scheduleNote,scheduleList,loadHistory,chooseHistory,timeData,lineChart,historyControls,showHistoryTable,historyPivots,toggleEventGroup,chosenEvents,contextControls,getState:()=>X},routeSuffix,');
const workbook=JSON.parse(fs.readFileSync(require('node:path').join(__dirname,'../site/data/history-v3.json')));
const sample={schemaVersion:1,status:'provider_snapshot',verified_provider_refresh:true,source_file:'Fed via FRED',archive_path:'history-fed-archive/test.json',series:['USD/SGD','CHF/SGD','UST 10Y','UST 5Y'].map((id,i)=>({id,family:id.includes('/')?'fx':'ust',unit:id.includes('/')?'SGD per unit':'% p.a.',points:[['2020-01-01',1+i],['2020-03-01',2+i],['2020-04-01',3+i]],missing_periods:['2020-02-01'],latest_observation:'2020-04-01',source:'Fed via FRED',source_url:'https://fred.stlouisfed.org/series/GS10'})),recession_context:{periods:[{start:'2020-03-01',end_exclusive:'2020-05-01'}],source:'St. Louis Fed / NBER',source_url:'https://fred.stlouisfed.org/series/USREC',chronology_url:'https://www.nber.org/research/business-cycle-dating',latest_observation:'2020-04-01',convention:'Month following peak through trough'}};
function setup(published=sample,status={status:'success',last_success:new Date().toISOString()},weekly){
 const responses={'history-v3':workbook,'history-fed':published,'history-fed-status':status};
 const context={window:{FredWeekly:weekly},MarketCore:C,USTDecisionEngine:{},USTDecisionImport:{},localStorage:{getItem:()=>null},Intl,Date,URL,location:{href:'https://example.com/v4.html'},matchMedia:()=>({matches:false}),document:{addEventListener(){},documentElement:{style:{getPropertyValue:()=>1},dataset:{}},querySelector:()=>null},fetch:async url=>({ok:!!responses[url.slice(5,-5)],json:async()=>structuredClone(responses[url.slice(5,-5)])})};
 vm.createContext(context);vm.runInContext(code,context);return context.window.MarketV3;
}
(async()=>{
 const app=setup(),api=app._test;
 const files=name=>JSON.parse(fs.readFileSync(require('node:path').join(__dirname,'../site/data/'+name+'.json')));
 const schedule=api.scheduleList();
 assert.equal((schedule.match(/Daily at 08:00/g)||[]).length,2);
 assert.match(schedule,/Daily at 19:00/);
 assert.ok(schedule.includes('fred-feed.html?series=UST%2010Y&amp;frequency=daily'));
 assert.ok(schedule.includes('fred-feed.html?series=USD%2FSGD&amp;frequency=daily'));
 assert.match(schedule,/carry-trade.html#swiss-data/);
 assert.match(schedule,/desk.html#yield-curves/);
 const fedStatus=files('fred-daily-status');
 for(const kind of ['fx','yields']){
  const info=api.scheduleNote(kind,fedStatus);
  assert.ok(info.includes(fedStatus.retrieval_route));
  assert.ok(info.includes(kind==='fx'?'USD/SGD':'UST 10Y'));
 }
 assert.match(api.scheduleNote('swiss',{status:'awaiting_release',through:'2026-11'}),/Awaiting release.*2026-11/);
 assert.match(api.scheduleNote('sgs',{status:'failed',latest_observation_date:'2026-11-05',last_attempt:'2026-11-07T17:15:00Z'}),/Check failed.*5 Nov 2026.*8 Nov 2026.*01:15/);
 assert.equal(api.scheduleNote('swiss',null),'Saved dates unavailable');
 // Simulate a single failed weekly request. The four series in the report
 // must still draw from daily-derived monthly averages with daily IDs.
 const bondSource=fs.readFileSync(require('node:path').join(__dirname,'../site/bond-cashflow/market-data.js'),'utf8');
 const saved=files('fed-monthly');
 const bondEnv={
  window:{BondsBetaData:{
   historyStorage:async()=>null,loadFredCurves:async()=>[],
   mergeCatalogue:()=>new Map(),mergeHistory:()=>new Map()
  }}, AbortSignal,
  FredWeekly:{load:async kind=>{
   if(kind==='fx')throw Error('unavailable');
   return {data:files('fred-weekly-yields')};
  }},
  fetch:async name=>({ok:name==='data/fed-monthly.json',json:async()=>saved})
 };
 vm.runInNewContext(bondSource,bondEnv);
 const {load:loadBond}=bondEnv.window.BondCashflowMarket;
 const snapshot=await loadBond();
 assert.equal(snapshot.historyFrequency,'monthly');
 assert.ok(!snapshot.missing.includes('FRED chart history'));
 for(const [key,id] of Object.entries({fx:'DEXSIUS',y10:'DGS10',y20:'DGS20',y30:'DGS30'})){
  assert.equal(snapshot.seriesSources[key],'https://fred.stlouisfed.org/series/'+id);
  const actual=Array.from(snapshot.history.filter(row=>key in row),row=>[row.date,row[key]]);
  assert.deepEqual(actual,saved.series.find(s=>s.provider_series===id).points);
 }
 saved.series=saved.series.filter(s=>s.provider_series!=='DGS30');
 assert.ok((await loadBond()).missing.includes('FRED chart history'));

 await api.loadHistory();assert.equal(api.getState().history.status,'mixed_source_snapshot');assert.equal(api.getState().end,'2026-08-01');assert.equal(api.getState().history.series.filter(s=>s.family==='sgs').length,9);api.chooseHistory('published');assert.equal(api.getState().end,'2020-04-01');
 assert.match(app.historyView(),/History source/);assert.match(app.historyView(),/Last successful Fed retrieval/);
 assert.match(api.contextControls(),/Monetary and currency policy/);assert.match(api.contextControls(),/U.S. recessions/);
 const all=api.chosenEvents().length;api.toggleEventGroup('fed-qe',false);assert.equal(api.chosenEvents().length,all-5);assert.ok(api.chosenEvents().some(e=>e.group==='snb'));api.toggleEventGroup('fed-qe',true);assert.equal(api.chosenEvents().length,all);
 app.applyRoute('history','fx');let data=api.timeData();assert.equal(data.lines[0].points.find(p=>p[0]==='2020-02-01')[1],null);
 assert.equal(api.getState().fxMode,'index','mixed FX comparisons start rebased');
 assert.match(app.historyView(),/Summary above shows USD\/SGD levels/);
 api.getState().fxMode='level';assert.match(app.historyView(),/USD\/SGD = SGD per USD; CHF\/SGD = SGD per CHF/);
 api.getState().fxB='';assert.doesNotMatch(app.historyView(),/CHF\/SGD = SGD per CHF/);api.getState().fxB='CHF/SGD';
 api.getState().fxMode='index';data=api.timeData();assert.equal(data.lines[0].points[0][1],100);assert.equal(data.lines[0].points[1][1],null);
 const chart=api.lineChart(data.lines,{unit:'100'});assert.match(chart,/recession-band/);assert.ok((chart.match(/<polyline/g)||[]).length>=4);assert.match(chart,/USREC/);
 api.getState().recessions=false;assert.doesNotMatch(api.lineChart(data.lines),/recession-band/);
 api.chooseHistory('workbook');assert.equal(api.getState().history.series.length,31);assert.equal(api.getState().end,'2026-08-01');assert.match(app.historyView(),/Supplied monthly observations/);
 const original=JSON.stringify(workbook);api.chooseHistory('published');assert.equal(JSON.stringify(workbook),original);
 // The selected dates, rendered headings and numeric curves must use one valid date pair.
 const live=setup(JSON.parse(fs.readFileSync(require('node:path').join(__dirname,'../site/data/history-fed.json'))));
 await live._test.loadHistory();live._test.chooseHistory('published');live.applyRoute('history','fx');
 for(const pair of ['SGD/JPY','AUD/SGD','SGD/MYR']){
  live._test.getState().fxA=pair;live._test.getState().fxB='';
  const rendered=live.historyView();
  assert.ok(rendered.includes(pair+' · FX history'));
  assert.ok(rendered.includes('Derived cross: '+pair));
  assert.doesNotMatch(rendered,/CHF\/SGD is a derived cross/);
 }
 await live._test.loadHistory();const state=live._test.getState();state.curveB='2026-09-01';
 live._test.chooseHistory('workbook');live.applyRoute('history','curves');
 let html=live.historyView();
 assert.equal(state.curveA,'2026-08-01');assert.equal(state.curveB,'2026-07-01');
 assert.match(html,/<option value="2026-07-01" selected>/);assert.doesNotMatch(html,/USD UST · 2026-09/);
 const july=workbook.series.find(s=>s.id==='UST 10Y').points.find(p=>p[0]==='2026-07-01')[1];
 assert.ok(html.includes(july.toFixed(2)+'%'));
 state.curveB='2021-08-01';live._test.chooseHistory('published');assert.equal(state.curveB,'2021-08-01','preserve a valid comparison date');
 // Family changes must also reconcile dates when the two families cover different periods.
 live._test.chooseHistory('workbook');
 state.history={schemaVersion:1,source_file:'Synthetic fixture',series:[
  {id:'UST 10Y',family:'ust',points:[['2020-01-01',2],['2020-02-01',3]]},
  {id:'SGD 10Y',family:'sgs',points:[['2019-01-01',1],['2019-02-01',1.5]]}
 ]};state.curveFamily='sgs';state.curveA='2020-02-01';state.curveB='2020-01-01';
 html=live.historyView();assert.equal(state.curveA,'2019-02-01');assert.equal(state.curveB,'2019-01-01');assert.match(html,/SGD SGS · 2019-01/);
 state.curveFamily='both';html=live.historyView();assert.equal(state.curveB,'2019-01-01');assert.match(html,/Not interpolated/);
 state.history.series[1].points=[['2019-01-01',1]];state.curveFamily='sgs';state.curveA='invalid';state.curveB='invalid';
 html=live.historyView();assert.equal(state.curveA,'2019-01-01');assert.equal(state.curveB,'2019-01-01');assert.doesNotMatch(html,/NaN|undefined/);
 state.history.series[1].points=[];html=live.historyView();assert.match(html,/No dated curve observations/);assert.doesNotMatch(html,/NaN|undefined/);
 const failed=setup(null,{status:'failed',last_attempt:'2026-11-03T00:00:00Z'});await failed._test.loadHistory();assert.equal(failed._test.getState().history.series.length,31);assert.match(failed.historyView(),/Latest Fed refresh failed/);
 const invalid=setup({...sample,series:[]});await invalid._test.loadHistory();assert.equal(invalid._test.getState().history.series.length,31);
 const weeklyReader=require('../site/fred-weekly.js');
 const weeklyApp=setup(undefined,undefined,{load:async family=>({
  series:weeklyReader.series(JSON.parse(fs.readFileSync('site/data/fred-weekly-'+family+'.json','utf8')),family)
 })});
 await weeklyApp._test.loadHistory();
 const series=weeklyApp._test.getState().history.series;
 assert.equal(series.filter(s=>s.family==='fx').length,47);
 assert.equal(series.filter(s=>s.family==='ust').length,11);
 weeklyApp.applyRoute('history','fx');
 const weeklyLines=weeklyApp._test.timeData().lines;
 assert(weeklyLines[0].points.length>=2300);
 assert([...weeklyApp._test.lineChart(weeklyLines).matchAll(/<polyline points="([^"]*)"/g)]
  .some(([, points])=>points.split(' ').length>50));
 const fxPage=weeklyApp.historyView();
 assert.match(fxPage,/Weekly observations/);
 assert.match(fxPage,/data-history-values="1"/);
 assert.ok(!fxPage.includes('<td>'+weeklyLines[0].points[0][0]+'</td>'),'the closed table does not pre-render weekly rows');
 function readValues(instance) {
  const target={firstElementChild:null,innerHTML:''};
  const details={dataset:{historyValues:'1'},isConnected:true,querySelector:()=>target};
  instance._test.showHistoryTable(details);
  const html=target.innerHTML;
  target.firstElementChild={};
  target.innerHTML='previous table with filters';
  instance._test.showHistoryTable(details);
  assert.equal(target.innerHTML,'previous table with filters');
  return html;
 }
 const entries=readValues(weeklyApp);
 assert.equal((entries.match(/<tr><td>/g)||[]).length,new Set(weeklyLines.flatMap(line=>line.points.map(p=>p[0]))).size);
 assert.ok(entries.includes('<td>'+weeklyLines[0].points[0][0]+'</td><td>100.0000</td>'));
 weeklyApp.applyRoute('history','yield');
 weeklyApp.historyView();
 const yieldTable=readValues(weeklyApp);
 const tenYear=series.find(s=>s.id==='UST 10Y');
 assert.equal((yieldTable.match(/<tr><td>/g)||[]).length,tenYear.points.length);
 for(const [day,rate] of [tenYear.points[0],tenYear.points.at(-1)]){
  assert.ok(yieldTable.includes('<td>'+day+'</td><td>'+rate.toFixed(2)+'</td>'));
 }
 const pivot=weeklyApp._test.historyPivots.get('history-table-pivot-1');
 assert.equal(pivot.grain,'weekly observations');
 assert.equal(pivot.sourceRows.length,tenYear.points.length);
 assert.equal(pivot.detailFields[0].label,'Observation date');
 const monthly=setup();
 await monthly._test.loadHistory();
 monthly._test.chooseHistory('published');
 monthly.applyRoute('history','yield');
 monthly.historyView();
 const monthlyTable=readValues(monthly);
 assert.ok(monthlyTable.includes('<td>2020-02</td><td>—</td>'),'preserve missing months');
 assert.equal(monthly._test.historyPivots.get('history-table-pivot-1').grain,'monthly observations');
 weeklyApp.applyRoute('history','curves');
 assert.match(weeklyApp.historyView(),/USD UST · \d{4}-\d{2}-\d{2}/);
 console.log('PASS weekly source selection, latest dates, original history retention, gap-safe rebasing, recession toggle and failure fallback');
})().catch(error=>{console.error(error);process.exitCode=1;});
