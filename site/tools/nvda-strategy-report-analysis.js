'use strict';

const reportTolerance=.005;
const reportPathLabels={
 steady:'Steady move',rally:'Early rally',selloff:'Early sell-off',gap:'Day-one gap',
 doubleBottom:'Double bottom',whipsaw:'Whipsaw',lateMove:'Range / late move',lateDrop:'Rally / late drop'
};
const reportIsStructure=record=>['acc','dec','pair'].includes(record.type);
const reportMean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;
function reportMedian(values){
 const sorted=values.slice().sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);
 return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;
}

function fullAnalysisPlan(codes){
 const plan=[];
 const kindOrder=['acc','pair','dec','call','put','dca','stock','cash'];
 const ordered=codes.slice().sort((a,b)=>kindOrder.indexOf(a.type)-kindOrder.indexOf(b.type));
 function add(key,title,rows,perPage){
  for(let i=0;i<rows.length;i+=perPage)plan.push({key,title,rows:rows.slice(i,i+perPage),page:4+plan.length,part:1+i/perPage});
 }
 add('paths','When does ACCU work best?',ordered,20);
 add('benchmarks','Head-to-head benchmarks',ordered.filter(reportIsStructure),21);
 add('replay','Same finish, different outcome',[null],1);
 add('funding','Drawdown and funding',ordered,20);
 add('stress','Sensitivity to trade terms',ordered,20);
 return plan;
}

function reportEdge(values){
 return {median:reportMedian(values),wins:values.filter(value=>value>reportTolerance).length,count:values.length};
}

function reportPathAnalysis(report,primary){
 const byId=new Map(report.codes.map(code=>[code.id,[]]));
 for(const path of primary)for(const row of path.runs)byId.get(row.id).push({path,row});
 const matchedCalls=new Map();
 const comparison=new Map();
 const risk=new Map();
 for(const record of report.codes){
  const tests=byId.get(record.id);
  const byShape=Object.fromEntries(pathKeys.map(key=>{
   const rows=tests.filter(entry=>entry.path.key===key).map(entry=>entry.row);
   return [key,{median:reportMedian(rows.map(row=>row.snapshot.pnl)),wins:rows.filter(row=>row.rank===1).length,count:rows.length}];
  }));
  const extrema={};
  for(const [field,better] of [['drawdown',(a,b)=>a>b],['maxReserved',(a,b)=>a>b],
   ['minFree',(a,b)=>a<b],['maxDelivery',(a,b)=>a>b]]){
   extrema[field]=tests.reduce((previous,{path,row})=>{
    const metric=row.audit[field];
    return !previous||better(metric.value,previous.value)?{...metric,path}:previous;
   },null);
  }
  risk.set(record.id,extrema);
  if(!reportIsStructure(record)){comparison.set(record.id,{byShape});continue;}
  const againstHold=[],againstPut=[],againstDca=[],againstCall=[];
  const call=report.codes.find(row=>row.id==='callPlain110');
  let both=0,unfundedCash=0,opened=0;
  for(const {path,row} of tests){
   const {snapshot,audit}=row,{inventory,trades}=audit;
   const stockValue=inventory.shares*path.prices.at(-1);
   const cashValue=inventory.cash*Math.pow(1+report.p.cashRate/100,(path.prices.length-1)/Y);
   againstHold.push(snapshot.pnl-(stockValue+cashValue-report.p.capital));
   const sides=new Set(trades.filter(t=>t.action==='Open'||t.action==='Reopen'||t.action==='Roll').map(t=>t.side));
   if(sides.size)opened++;
   if(sides.size===2)both++;
   if(!sides.size&&snapshot.shares===0&&snapshot.fundingBlocked)unfundedCash++;
   if(record.type==='acc'){
    againstPut.push(snapshot.pnl-path.byId.get('put90').snapshot.pnl);
    againstDca.push(snapshot.pnl-path.byId.get('dca180').snapshot.pnl);
   }
   if(record.type==='dec'){
    const key=[path.page,inventory.shares,inventory.price].join('/');
    if(!matchedCalls.has(key)){
     matchedCalls.set(key,run(call.spec,path.prices,report.p,false,true,{openingInventory:inventory}).snapshot.pnl);
    }
    againstCall.push(snapshot.pnl-matchedCalls.get(key));
   }
  }
  comparison.set(record.id,{byShape,hold:reportEdge(againstHold),opened,both,unfundedCash,
   put:againstPut.length?reportEdge(againstPut):null,dca:againstDca.length?reportEdge(againstDca):null,
   call:againstCall.length?reportEdge(againstCall):null});
 }
 return {comparison,risk};
}

function reportReplay(report){
 const endpoint=report.endpoints.find(item=>item.price===150);
 const record=report.codes.find(item=>item.id==='acc120');
 const candidates=endpoint.paths.map(path=>{
  const row=path.byId.get(record.id);
  const ko=row.audit.trades.find(event=>event.action==='KO'&&event.side==='ACCU');
  return {path,row,ko};
 });
 const withKO=candidates.filter(item=>item.ko).sort((a,b)=>a.ko.day-b.ko.day);
 const withNoKO=candidates.filter(item=>!item.ko&&item.row.audit.trades.length);
 const byPnl=candidates.slice().sort((a,b)=>b.row.snapshot.pnl-a.row.snapshot.pnl);
 const first=withKO[0]??byPnl[0];
 const second=withNoKO.find(item=>item!==first)??withKO.at(-1)??byPnl.at(-1);
 return {record,finish:endpoint.price,examples:[first,second===first?byPnl.find(item=>item!==first):second]};
}

async function reportDecuSheet(){
 try{
  const response=await fetch('decumulator-beta.html',{signal:AbortSignal.timeout(4500)});
  if(!response.ok)return null;
  const doc=new DOMParser().parseFromString(await response.text(),'text/html');
  const history=JSON.parse(doc.getElementById('published-pricing')?.textContent??'null');
  return history?.editions?.at(-1)??null;
 }catch{return null;}
}

function reportDatedStrikes(report,accSheet,decSheet){
 const p=report.p,edits={...p.strategyEdits},changes=new Set(),matches=[];
 if(p.monitor!=='daily'||p.settlement!=='1')return {edits,changes,matches,compatible:false};
 for(const record of report.codes.filter(item=>item.type==='acc'||item.type==='dec')){
  const t=strategyTerms(record.spec,p);
  const isAcc=record.type==='acc';
  const sheet=isAcc?accSheet:decSheet;
  const quote=isAcc?
   sheet?.rows?.find(row=>row.months===t.tenor&&row.ko===t.ko&&row.strikes[(row.guarantees??sheet.guarantees).indexOf(t.gm)]>0):
   sheet?.quotes?.find(row=>row.months===t.tenor&&+row.ko===t.ko&&row.minimum===t.gm&&+row.strike>0);
  if(!quote)continue;
  const strike=isAcc?quote.strikes[(quote.guarantees??sheet.guarantees).indexOf(t.gm)]:+quote.strike;
  matches.push({id:record.id,date:isAcc?sheet.asOf:sheet.date,strike,before:t.strike,type:record.type});
  if(strike===t.strike)continue;
  edits[record.id]={...edits[record.id],strike};
  changes.add(record.id);
 }
 return {edits,changes,matches,compatible:true};
}

async function reportSensitivity(report,primary,progress,accSheet,decSheet){
 const quoted=reportDatedStrikes(report,accSheet,decSheet);
 const p=report.p;
 const affectedByQuotes=record=>{
  if(quoted.changes.has(record.id))return true;
  const t=strategyTerms(record.spec,p);
  return (record.type==='pair'&&(quoted.changes.has(t.accPreset)||quoted.changes.has(t.decPreset)))||
   (record.spec.decOverlay&&quoted.changes.has(t.overlayPreset));
 };
 const fees=row=>.001*row.audit.turnover+row.audit.optionUnits;
 const scenarios=[
  {id:'base',label:'Configured'},
  {id:'quote',label:'Dated strikes',params:{...p,strategyEdits:quoted.edits},applies:affectedByQuotes,available:quoted.matches.length>0},
  {id:'premium',label:'Premium -10%',options:{premiumFactor:.9},applies:row=>['call','put'].includes(row.type)},
  {id:'fee',label:'Sample fees',deduction:fees},
  {id:'delay',label:'KO wait 2 days',options:{reentryDelay:2},applies:reportIsStructure}
 ];
 const base=primary.map(path=>path.runs.filter(row=>row.rank===1).map(row=>row.code).sort().join(','));
 for(const scenario of scenarios){
  if(scenario.available===false)continue;
  progress('Checking '+scenario.label.toLowerCase()+' across the same paths.');
  await new Promise(resolve=>setTimeout(resolve,0));
  const totals=Object.fromEntries(report.codes.map(record=>[record.id,[]]));
  let changed=0;
  for(const [index,path] of primary.entries()){
   if(index&&index%8===0)await new Promise(resolve=>setTimeout(resolve,0));
   const values=path.runs.map(row=>{
    let result=row.snapshot.pnl;
    if(scenario.applies?.(row))result=run(row.spec,path.prices,scenario.params??p,false,true,scenario.options).snapshot.pnl;
    if(scenario.deduction)result-=scenario.deduction(row);
    totals[row.id].push(result);
    return {code:row.code,pnl:result};
   }).sort((a,b)=>b.pnl-a.pnl||a.code.localeCompare(b.code,'en',{numeric:true}));
   const split=values.findIndex((row,i)=>i>0&&values[i-1].pnl-row.pnl>=reportTolerance);
   const winnerSet=values.slice(0,split===-1?undefined:split).map(row=>row.code);
   if(winnerSet.sort().join(',')!==base[index])changed++;
  }
  scenario.averages=Object.fromEntries(Object.entries(totals).map(([id,values])=>[id,reportMean(values)]));
  scenario.lead=report.codes.slice().sort((a,b)=>scenario.averages[b.id]-scenario.averages[a.id]||a.code.localeCompare(b.code,'en',{numeric:true}))[0];
  scenario.pathChanges=changed;
 }
 return {scenarios,quoted,accDate:accSheet?.asOf,decDate:decSheet?.date};
}

async function fullAnalyzeReport(report,progress,decSheet){
 const primary=report.endpoints.filter(endpoint=>!endpoint.control).flatMap(endpoint=>endpoint.paths);
 for(const path of primary)path.byId=new Map(path.runs.map(row=>[row.id,row]));
 const accSheet=window.AccumulatorQuotes?.find(sheet=>sheet.id==='sn');
 return {...reportPathAnalysis(report,primary),pathCount:primary.length,replay:reportReplay(report),
  sensitivity:await reportSensitivity(report,primary,progress,accSheet,decSheet)};
}


function reportGridHead(doc,labels,widths,y){
 fullRect(doc,11,y,275,7,fullSummaryColors.navy,1);
 let x=11;
 labels.forEach((label,i)=>{
  pdfText(doc,label,x+(i?widths[i]/2:2),y+4.7,{size:7.8,bold:true,
   color:fullSummaryColors.white,align:i?'center':'left',width:widths[i]-3});
  x+=widths[i];
 });
}

function reportGridRow(doc,record,index,widths,cells,y,h){
 const tint=fullFamily(record);
 fullRect(doc,11,y,275,h,index%2?fullSummaryColors.stripe:fullSummaryColors.white);
 if(tint.accent)fullRect(doc,11,y,.75,h,tint.accent);
 pdfText(doc,record.code+'  '+fullLabel(record),13,y+h*.68,{size:8.15,
  bold:true,color:tint.accent??pdfTheme.ink,width:widths[0]-4});
 let x=11+widths[0];
 cells.forEach((cell,i)=>{
  const width=widths[i+1];
  if(cell.fill)fullRect(doc,x+.3,y+.25,width-.6,h-.5,cell.fill,.55);
  pdfText(doc,cell.main,x+width/2,y+(cell.detail?h*.43:h*.67),{size:8.25,
   bold:true,color:cell.color??pdfTheme.ink,align:'center',width:width-2.5});
  if(cell.detail)pdfText(doc,cell.detail,x+width/2,y+h*.82,{size:6.75,
   color:pdfTheme.muted,align:'center',width:width-2.5});
  x+=width;
 });
}

const reportDay=d=>d===0?'Entry':'D'+d;
const reportPrice=n=>'$'+precise.format(n);
const reportMoney=n=>(Math.abs(n)<.5?'':n<0?'-':'+')+'$'+amount.format(Math.abs(n));
const reportHeat=n=>n>.005?'#e4f1e9':n<-.005?'#f5e7e6':'#edf1f7';

function fullReportPathMatrix(doc,report,page){
 const data=report.analysis.comparison;
 pdfHeader(doc,'PATH COMPARISON  /  '+page.part,page.title,
  report.analysis.pathCount+' primary paths | Median terminal P&L and first-place counts by path template');
 pdfText(doc,'ACCU, paired structures and DECU appear first. Each column groups paths sharing the named starting shape.',11,42,{size:8.4,width:275});
 pdfText(doc,'Green = positive median, red = negative median. Wins include ties. The $250 rally control has its own scorecard.',11,48,{size:8.4,width:275});
 const widths=[66,...pathKeys.map(()=>209/pathKeys.length)];
 reportGridHead(doc,['Strategy',...pathKeys.map(key=>reportPathLabels[key])],widths,53);
 page.rows.forEach((record,i)=>{
  const stats=data.get(record.id).byShape;
  const cells=pathKeys.map(key=>{
   const {median,wins,count}=stats[key];
   return {main:fullSignedMoney(median),detail:wins+'/'+count+' first',color:pdfGainColor(median),fill:reportHeat(median)};
  });
  reportGridRow(doc,record,i,widths,cells,60+i*6.05,6.05);
 });
 pdfText(doc,'Win counts describe the selected simulations. Daily volatility and curve edits can change the realised path within a template.',11,188,
  {size:8,color:pdfTheme.muted,width:275});
 fullFooter(doc,report,'Path comparison / Primary grid');
}

function fullReportBenchmarks(doc,report,page){
 pdfHeader(doc,'MATCHED PATHS  /  '+page.part,page.title,
  'Median strategy P&L minus benchmark P&L | Strict wins on the same '+report.analysis.pathCount+' primary paths');
 const call=report.codes.find(row=>row.id==='callPlain110');
 pdfText(doc,'Matched hold keeps the strategy’s opening shares and cash. '+call.code+' covered call is run with the same opening shares and cash as DECU.',11,42,{size:8.25,width:275});
 pdfText(doc,'Acquisition references use the configured S16 put and S05 DCA strategies from cash. Positive edge means the strategy beat that reference.',11,48,{size:8.25,width:275});
 const widths=[65,39,39,39,39,18,18,18];
 reportGridHead(doc,['Strategy','Matched hold','S16 put','S05 DCA',call.code+' covered call','Opened','Both legs','Cash / min.'],widths,53);
 const edge=e=>e?{main:fullSignedMoney(e.median),detail:e.wins+'/'+e.count+' wins',color:pdfGainColor(e.median)}:{main:'-'};
 page.rows.forEach((record,i)=>{
  const {hold,put,dca,call:matched,opened,both,unfundedCash}=report.analysis.comparison.get(record.id);
  const count=report.analysis.pathCount;
  reportGridRow(doc,record,i,widths,[edge(hold),edge(put),edge(dca),edge(matched),
   {main:opened+'/'+count},{main:record.type==='pair'?both+'/'+count:'-'},{main:record.type==='pair'?unfundedCash+'/'+count:'-'}],60+i*5.85,5.85);
 });
 pdfText(doc,'Both legs = each opened at least once. Cash / min. = paired strategy opened neither leg, held no shares and hit a funding minimum.',11,188,
  {size:8,color:pdfTheme.muted,width:275});
 fullFooter(doc,report,'Benchmarks / Median dollar edge and path counts');
}

function reportReplayEvents(events){
 const first=events[0],ko=events.find(event=>event.action==='KO');
 const before=ko?events.slice(0,events.indexOf(ko)).findLast(event=>event.action==='Settle'):events.find(event=>event.action==='Settle');
 const after=ko?events.slice(events.indexOf(ko)+1).find(event=>event.action==='Roll'||event.action==='Reopen'):null;
 const selected=new Set([first,before,ko,after,events.at(-1)]);
 return events.filter(event=>selected.has(event));
}

function fullReportReplay(doc,report){
 const {record,finish,examples}=report.analysis.replay;
 pdfHeader(doc,'PATH REPLAY', 'Same finish, different outcome',
  record.code+'  '+fullLabel(record)+' | Both daily paths finish at '+reportPrice(finish));
 const prices=examples.flatMap(item=>item.path.prices),lo=Math.min(...prices),hi=Math.max(...prices);
 const low=Math.floor(lo/10)*10,high=Math.max(low+10,Math.ceil(hi/10)*10);
 const chartWidth=133,top=53,bottom=100;
 examples.forEach(({path,row,ko},index)=>{
  const left=11+index*142,x=d=>left+16+(chartWidth-20)*d/(path.prices.length-1);
  const y=price=>bottom-(price-low)*(bottom-top)/(high-low);
  const color=pathStyles[path.key]?.color??pdfTheme.purple;
  pdfText(doc,path.label+'  |  '+(ko?'First KO '+reportDay(ko.day):row.audit.trades.length?'No KO':'No ticket'),left,44,
   {size:11,bold:true,color,width:chartWidth});
  for(const level of [low,(low+high)/2,high]){
   pdfLine(doc,x(0),y(level),x(path.prices.length-1),y(level));
   pdfText(doc,reportPrice(level),left+14,y(level)+.7,{size:7.2,align:'right',width:14});
  }
  for(let i=1;i<path.prices.length;i++)pdfLine(doc,x(i-1),y(path.prices[i-1]),x(i),y(path.prices[i]),color,.38);
  if(ko){
   doc.setFillColor(fullSummaryColors.gold);
   doc.circle(x(ko.day),y(path.prices[ko.day]),1.3,'F');
   pdfText(doc,'KO '+reportDay(ko.day),x(ko.day),Math.max(top-2,y(path.prices[ko.day])-3),
    {size:7.5,bold:true,align:ko.day>path.prices.length*.75?'right':'left'});
  }
  pdfText(doc,'Entry',x(0),105,{size:7.5});
  pdfText(doc,'D'+(path.prices.length-1),x(path.prices.length-1),105,{size:7.5,align:'right'});
  fullRect(doc,left,110,chartWidth,7,fullSummaryColors.navy,1);
  pdfText(doc,'Selected events / shares and cash',left+2,114.65,{size:8,bold:true,color:'#ffffff'});
  pdfText(doc,'Path ledger >',left+chartWidth-2,114.65,{size:8,bold:true,color:'#ffffff',align:'right'});
  fullSummaryLink(doc,left,110,chartWidth,7,path.page);
  const selected=reportReplayEvents(row.audit.trades);
  if(!selected.length)pdfText(doc,'No structure booked in this path.',left+2,123,{size:8.3});
  selected.forEach((event,i)=>{
   const eventY=118+i*7.2;
   fullRect(doc,left,eventY,chartWidth,7.2,i%2?fullSummaryColors.stripe:fullSummaryColors.white);
   const leading=reportDay(event.day)+'  '+event.side+' '+event.action+'  '+amount.format(event.quantity)+' sh @ '+reportPrice(event.strike);
   const detail=event.action==='KO'?
    'Guaranteed '+amount.format(event.guaranteed)+' sh'+(event.released!==undefined?' | Cash released '+pdfPrice(event.released):''):
    event.cash===undefined?'Guaranteed '+amount.format(event.guaranteed)+' sh':'Settlement '+reportMoney(event.cash);
   pdfText(doc,leading,left+2,eventY+2.7,{size:8,bold:true,width:chartWidth-4});
   pdfText(doc,detail,left+2,eventY+5.5,{size:7.5,color:pdfTheme.muted,width:chartWidth-4});
  });
  const s=row.snapshot;
  const values=[['Share P&L',s.real+s.unreal],['Premium',s.premium],['Interest',s.interest],['Open mark',s.mark],['End P&L',s.pnl]];
  const tile=chartWidth/values.length;
  values.forEach(([label,value],i)=>{
   fullRect(doc,left+i*tile,159,tile-.65,14,reportHeat(value),1);
   pdfText(doc,label,left+i*tile+tile/2,163.7,{size:7.2,bold:true,align:'center',width:tile-2.5});
   pdfText(doc,reportMoney(value),left+i*tile+tile/2,169.1,{size:8.5,bold:true,align:'center',width:tile-2.5,color:pdfGainColor(value)});
  });
  pdfText(doc,amount.format(s.shares)+' shares at finish  |  '+pdfPrice(s.free)+' free cash  |  '+pdfPrice(s.reserve)+' reserved',
    left,180,{size:8,color:pdfTheme.muted,width:chartWidth});
 });
 pdfText(doc,'Shared price scale. KO titles use the first recorded event. Share quantities on settlement rows are delivered that day in the model.',
  11,190,{size:8,color:pdfTheme.muted,width:275});
 fullFooter(doc,report,'Same finish / Trade chronology and P&L');
}

function reportRiskDetail(metric){
 const path=metric.path;
 return reportDay(metric.day)+' | '+reportPrice(path.prices.at(-1))+' '+reportPathLabels[path.key];
}

function fullReportFunding(doc,report,page){
 pdfHeader(doc,'PATH RISK AND CASH  /  '+page.part,page.title,
  'Worst observed checkpoint drawdown and funding extremes across '+report.analysis.pathCount+' primary paths');
 pdfText(doc,'Drawdown is based on starting capital, entry, month-end and trade-event closes. Funding checks also include daily balances and booking states.',
  11,42,{size:8.2,width:275});
 pdfText(doc,'Each column shows its own extreme. D = simulated trading day. Delivery shows pledged shares for covered calls or DECU, as applicable.',
  11,48,{size:8.2,width:275});
 const widths=[65,64,50,48,48];
 reportGridHead(doc,['Strategy','Largest marked drawdown','Peak cash reserved','Lowest free cash','Peak delivery shares'],widths,53);
 page.rows.forEach((record,i)=>{
  const {drawdown,maxReserved,minFree,maxDelivery}=report.analysis.risk.get(record.id);
  const cells=[
   {main:pdfPrice(drawdown.value)+' / '+precise.format(100*drawdown.rate)+'%',detail:reportRiskDetail(drawdown),color:drawdown.value?pdfTheme.red:pdfTheme.muted},
   {main:pdfPrice(maxReserved.value),detail:maxReserved.value?reportRiskDetail(maxReserved):null},
   {main:pdfPrice(minFree.value),detail:reportRiskDetail(minFree)},
   {main:amount.format(maxDelivery.value)+' sh',detail:maxDelivery.value?reportRiskDetail(maxDelivery):null}
  ];
  reportGridRow(doc,record,i,widths,cells,60+i*6.05,6.05);
 });
 pdfText(doc,'The largest drawdown uses the greatest dollar loss from a prior marked peak. Its percentage uses that peak NAV.',
  11,188,{size:8,color:pdfTheme.muted,width:275});
 fullFooter(doc,report,'Funding / Daily exposure and marked checkpoints');
}

function fullReportStress(doc,report,page){
 const {scenarios,quoted,accDate,decDate}=report.analysis.sensitivity;
 pdfHeader(doc,'TRADE ASSUMPTIONS  /  '+page.part,page.title,
  'Same '+report.analysis.pathCount+' primary paths | Mean terminal P&L by strategy and assumption');
 const tileWidth=53;
 scenarios.forEach((scenario,i)=>{
  const x=11+i*55.5;
  fullRect(doc,x,40,tileWidth,15,fullSummaryColors.sky,1.1);
  pdfText(doc,scenario.label,x+2,44.5,{size:8.3,bold:true,width:tileWidth-4});
  const detail=scenario.lead?
   scenario.lead.code+' leads | '+scenario.pathChanges+'/'+report.analysis.pathCount+' path leaders changed':'Comparable strike unavailable';
  pdfText(doc,detail,x+2,51,{size:7.35,color:pdfTheme.muted,width:tileWidth-4});
 });
 const basis=quoted.compatible?
  'Strike-only match by tenor, KO and guarantee. ACCU '+(accDate??'unavailable')+' | DECU '+(decDate??'unavailable')+
   ' | '+quoted.matches.length+' matched standalone rows. Unmatched terms carry through.':
  'Dated strike sensitivity requires the configured daily KO and monthly settlement schedule.';
 pdfText(doc,basis,11,61,{size:8.05,width:275});
 pdfText(doc,'Fees at finish: 10 bps of share turnover plus $1 per 100 option shares written. KO wait delays re-entry; settlement cash flows follow the base model.',
  11,66,{size:7.9,width:275});
 const widths=[65,...scenarios.map(()=>42)];
 reportGridHead(doc,['Strategy',...scenarios.map(s=>s.label)],widths,70);
 page.rows.forEach((record,i)=>{
  const values=scenarios.map(s=>{
   const v=s.averages?.[record.id],base=scenarios[0].averages[record.id];
   const change=v===undefined?null:v-base;
   return v===undefined?{main:'-'}:{main:fullSignedMoney(v),color:pdfGainColor(v),
    detail:s.id==='base'?null:fullSignedMoney(change)+' vs base',fill:s.id==='base'?null:reportHeat(change)};
  });
  reportGridRow(doc,record,i,widths,values,77+i*5.4,5.4);
 });
 pdfText(doc,'Dated strikes are indicative and reuse the simulated calendar. Premium shock affects sale proceeds; valuation IV stays at its configured level.',
  11,190,{size:7.9,color:pdfTheme.muted,width:275});
 fullFooter(doc,report,'Sensitivity / Primary-grid P&L');
}

function fullDrawAnalysisPage(doc,report,page){
 const render={paths:fullReportPathMatrix,benchmarks:fullReportBenchmarks,replay:fullReportReplay,
  funding:fullReportFunding,stress:fullReportStress}[page.key];
 render(doc,report,page);
}

