const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const C=require('../site/v3-core.js'),root=path.join(__dirname,'../site');
const source=fs.readFileSync(path.join(root,'v4-tools.js'),'utf8'),code=source.replace('return{routeSuffix,','return{_test:{loadHistory,chooseHistory,timeData,lineChart,addHistoryComparison,historyChartPeriod,getState:()=>X,setHost:api=>host=api},routeSuffix,');
const responses=Object.fromEntries(['history-v3','history-fed','history-fed-status'].map(name=>[name,JSON.parse(fs.readFileSync(path.join(root,'data/'+name+'.json')))]));
const handlers={},context={window:{},MarketCore:C,USTDecisionEngine:{},USTDecisionImport:{},localStorage:{getItem:()=>null},Intl,Date,URL,location:{href:'https://example.com/v4.html'},matchMedia:()=>({matches:false}),document:{addEventListener(type,fn){handlers[type]=fn;},documentElement:{style:{getPropertyValue:()=>1},dataset:{}},querySelector:()=>null},fetch:async url=>({ok:!!responses[url.slice(5,-5)],json:async()=>structuredClone(responses[url.slice(5,-5)])})};
vm.createContext(context);vm.runInContext(code,context);const app=context.window.MarketV3,api=app._test;
(async()=>{
 await api.loadHistory();let renders=0;api.setHost({render(){renders++;},navigate(){},getView:()=>"history"});const change=async(id,value,checked)=>handlers.change({target:{id,value,checked,dataset:{}}}),click=async(tool,second=false)=>handlers.click({target:{closest:selector=>selector==='[data-tool]'?{dataset:{tool,second:String(second)}}:null},preventDefault(){}});const x=api.getState();let html=app.historyView();assert.equal((html.match(/id="history-period"/g)||[]).length,1);assert.match(html,/Expand chart/);assert.match(html,/Add one more/);assert(!html.includes('id="history-series-2"'));
 await click('history-add');const original=[x.historyA,x.historyB];assert(x.historySecond);assert(!original.includes(x.historyA2));assert(!original.includes(x.historyB2));html=app.historyView();assert.equal((html.match(/id="history-period"/g)||[]).length,1);assert.match(html,/id="history-series-2"/);assert.match(html,/id="history-compare-2"/);assert.match(html,/Remove chart/);assert(!html.includes('id="history-add"'));assert(html.indexOf('id="history-comparison-2"')>html.indexOf('id="history-comparison-1"'));
 await change('history-series-2','UST 1Y');await change('history-compare-2','UST 30Y');assert.deepEqual([x.historyA,x.historyB],original);assert.equal(api.timeData(true).a.id,'UST 1Y');assert.equal(api.timeData(true).b.id,'UST 30Y');assert.equal(api.timeData().a.id,'UST 10Y');
 await change('history-start','2020-01-01');await change('history-end','2022-01-01');for(const second of [false,true])for(const line of api.timeData(second).lines)assert(line.points.every(p=>p[0]>=x.start&&p[0]<=x.end));assert.deepEqual([...api.historyChartPeriod()],['2020-01-01','2022-01-01']);
 await click('history-expand');assert(x.historyExpanded);html=app.historyView();const first=html.split('id="history-comparison-2"')[0];assert.match(first,/v4-history-expanded/);assert(!first.includes('v4-history-side'));assert.match(first,/Read the data/);assert.match(first,/Hypothetical path/);assert.match(first,/Use split view/);
 x.start='2006-10-01';x.end='2026-10-01';html=app.historyView();for(const name of ['QE1','QE2','QE3','COVID','Rate hikes'])assert(html.includes(name));assert.match(html,/10 COVID/);assert.match(html,/Fed pandemic rate cut and purchases/);assert.match(html,/monetary20200315a.htm/);assert(!html.includes('NaN'));const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,'unique IDs');
 x.historyB2='';api.chooseHistory('workbook');assert.equal(x.historyB2,'');api.chooseHistory('published');assert.equal(x.historyB2,'');x.historyA2='SGD 10Y';api.chooseHistory('published');assert(x.history.series.some(s=>s.id===x.historyA2));
 app.applyRoute('history','fx');html=app.historyView();assert(!html.includes('history-comparison-2'));assert(!html.includes('Add one more'));assert.match(html,/id="fx-mode"/);app.applyRoute('history','yield');assert(app.historyView().includes('history-comparison-2'));
 // Rolling periods end at the latest published observation, which advances with the feed.
 const latest = x.history.series.reduce((end, series) => series.points.reduce(
  (latestPoint, [day]) => day > latestPoint ? day : latestPoint, end), '');
 const expectedStart = `${Number(latest.slice(0, 4)) - 5}${latest.slice(4)}`;
 await change('history-period','5');assert.equal(x.historyPeriod,'5');assert.equal(x.end,latest);assert.equal(x.start,expectedStart);await change('history-start','2020-01-01');assert.equal(x.historyPeriod,'custom');await change('history-events-2',undefined,false);assert.equal(x.events,false);await change('history-events',undefined,true);assert.equal(x.events,true);await change('history-scenario-2','50');await change('history-horizon-2','24');assert.equal(x.scenario2,50);assert.equal(x.horizon2,24);assert.equal(x.scenario,0);await click('history-remove');assert.equal(x.historySecond,false);await click('history-add');await click('history-add');assert.equal((app.historyView().match(/id="history-comparison-2"/g)||[]).length,1);assert(renders>10);
 // Verify collision-free SVG marker boxes at narrow width and large type, without a browser.
 for(const width of [280,390,900])for(const scale of [1,2]){context.window.MarketLayout={chartWidth:()=>width};context.document.documentElement.style.getPropertyValue=()=>scale;x.start='2006-10-01';x.end='2026-10-01';const chart=api.lineChart(api.timeData().lines,{period:api.historyChartPeriod()}),boxes=[...chart.matchAll(/<a class="event-marker-link"[\s\S]*?<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)].map(m=>m.slice(1).map(Number));for(let i=0;i<boxes.length;i++){const[a,b,w,h]=boxes[i];assert(a>=0&&a+w<=width);for(const[c,d,k,l]of boxes.slice(i+1))assert(a+w<=c||c+k<=a||b+h<=d||d+l<=b);}assert(!chart.includes('NaN'));}
 // Phone labels must not consume the plot; full event context and official links remain available.
 const eventSnapshot=JSON.parse(source.match(/const events=(\[.*?\]);/s)[1]),observationsBefore=JSON.stringify(x.history),originalMatchMedia=context.matchMedia;
 x.events=true;x.eventSelection=null;x.start='2006-10-01';x.end='2026-10-01';
 for(const width of [280,320,390])for(const scale of [1,2]){
  context.window.MarketLayout={chartWidth:()=>width};context.document.documentElement.style.getPropertyValue=()=>scale;
  context.matchMedia=()=>({matches:false});const desktop=api.lineChart(api.timeData().lines,{period:api.historyChartPeriod()});
  context.matchMedia=()=>({matches:true});const mobile=api.lineChart(api.timeData().lines,{period:api.historyChartPeriod()}),svg=mobile.split('</svg>')[0];
  const height=html=>Number(html.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1]);assert(height(mobile)<height(desktop),`${width}/${scale}: shorter event stack`);
  assert.match(mobile,/<details class="section history-event-details"><summary>Events in this chart \(12\)<\/summary>/);assert(!mobile.includes('history-event-details" open'));
  assert(!svg.includes('10 COVID'),'phone marker is numbered');assert.match(svg,/>10<\/tspan>/);
  for(const ev of eventSnapshot){assert(mobile.includes(ev.url));assert(mobile.includes(ev.label));assert(mobile.includes(ev.date));assert(svg.includes(ev.shortName+' · '+ev.label+' · '+ev.date+' · official source'));}
  assert.equal((mobile.match(/class="event-marker-link"/g)||[]).length,12);assert(!mobile.includes('NaN'));
 }
 context.matchMedia=()=>({matches:true});context.document.documentElement.style.getPropertyValue=()=>1;
 let panel=app.historyView().split('id="history-comparison-2"')[0];assert(panel.indexOf('id="history-events"')<panel.indexOf('<svg class="v3-chart"'),'event control precedes plot');
 x.eventSelection=['event-2020-03-15'];let filtered=api.lineChart(api.timeData().lines,{period:api.historyChartPeriod()});assert.match(filtered,/Events in this chart \(1\)/);assert.equal((filtered.match(/class="event-marker-link"/g)||[]).length,1);
 x.events=false;filtered=api.lineChart(api.timeData().lines,{period:api.historyChartPeriod()});assert(!filtered.includes('event-marker-link'));assert(!filtered.includes('history-event-details'));
 x.events=true;x.eventSelection=null;context.matchMedia=originalMatchMedia;assert.equal(JSON.stringify(x.history),observationsBefore,'display changes preserve observations');
 // Empty primary with available comparison must not construct an invalid hypothetical path.
 x.start='2000-01-01';x.end='2100-01-01';x.history.series.find(s=>s.id===x.historyA).points=[];x.scenario=25;assert.doesNotThrow(()=>app.historyView());
 console.log('PASS independent yield comparison, shared period, full-width single card, named sourced markers, unique controls, source switching, FX preservation and empty-series scenario');
})().catch(e=>{console.error(e);process.exitCode=1;});

// The top comparison has independent MAS, UST and FX publication dates.
{
  const {compare,fxRates,spreadOf}=require('../site/sgs-ust-comparison.js');
  const mas={tenors:[{label:'1Y'}], observations:[
    {date:'2026-12-17',values:[2]}, {date:'2026-12-16',values:[1.98]},
    {date:'2026-12-15',values:[1.97]}]};
  const fed={series:[
    {id:'UST 1Y',points:[['2026-12-16',4.69],['2026-12-15',4.71],['2026-11-30',4.64]]},
    {id:'USD/SGD',points:[['2026-12-11',1.2969],['2026-12-16',null],['2026-12-15',0],['2026-12-14',-1],['2026-11-27',1.2917],['2026-10-22',1.27]]}]};
  const monthly={result:{records:[{DataSeries:'Government Securities - 1-Year Treasury Bills Yield','2026Nov':'1.86'}]}};
  const result=compare(monthly,mas,fed)['1Y'];
  assert.deepEqual(result.sgs,{date:'2026-12-17',value:2});
  assert.deepEqual(result.ust,{date:'2026-12-16',value:4.69});
  assert.equal(result.daily.date,'2026-12-16');
  assert.equal(Math.round(spreadOf(result.daily)),271);
  assert.deepEqual(result.history,[{date:'2026-11-30',usDate:'2026-11-30',sgs:1.86,ust:4.64}]);
  const fx=fxRates('USD/SGD',fed);
  assert.deepEqual(fx.latest,{date:'2026-12-11',value:1.2969});
  assert.deepEqual(fx.months.get('2026-11'),{date:'2026-11-27',value:1.2917});
  assert(!fx.months.has('2026-10') && !fx.months.has('2026-12'));
  assert(!fxRates('EUR/USD',fed).latest);
  const saved={'1Y':{history:result.history,daily:{date:'2026-11-25',ust:4.6,sgs:1.9}}};
  const fallback=compare(null,mas,fed,saved)['1Y'];
  assert(fallback.savedHistory);
  assert.deepEqual(fallback.daily,result.daily);
  assert.deepEqual(fallback.history,result.history);
  const latest={series:[{id:'UST 1Y',date:'2026-12-16',value:4.69},{id:'USD/SGD',date:'2026-12-11',value:1.2969}]};
  assert.deepEqual(compare(null,mas,null,saved,latest)['1Y'].daily,result.daily);
  assert.deepEqual(fxRates('USD/SGD',null,latest).latest,fx.latest);
  assert.equal(compare(null,null,fed,saved)['1Y'].daily,undefined);
  assert.equal(compare(null,mas,null,saved)['1Y'].daily,undefined);
  console.log('PASS distinct MAS, FRED and FX dates, shared spread, month-end limits and independent fallback');
}
