"use strict";

const fullSummaryColors={
 navy:'#151e32',white:'#ffffff',mint:'#07685a',red:'#9d2d42',
 gold:'#784801',sky:'#edf3fa',goldPale:'#f6e5ac',stripe:'#f3f6fa'
};
const fullCodeColumn=32;
const fullLabel=record=>pdfStrategy(record.name);
const fullSignedMoney=value=>pdfMoney(value,true,'$');
const fullRoundedPct=(v,signed=false)=>v===null||!Number.isFinite(v)?'n/a':pdfPercent(v,signed);
const pdfMonthlyHeatNote='Each month: teal marks up to 5 highest P&L, rose up to 5 lowest. Ties at the cutoff stay unshaded.';
const pdfMonthlyHeatTones=[fullSummaryColors.mint,fullSummaryColors.red].map(color=>{
 const rgb=color.slice(1).match(/../g).map(channel=>parseInt(channel,16));
 return [.31,.26,.21,.16,.11].map(strength=>'#'+rgb.map(channel=>
  Math.round(255+(channel-255)*strength).toString(16).padStart(2,'0')
 ).join(''));
});

function pdfMonthlyHeat(runs,months){
 // Absorb only numerical noise, not the differences hidden by PDF display rounding.
 const samePnl=(a,b)=>Math.abs(a-b)<1e-8;
 return Array.from({length:months+1},(_,month)=>{
  const fills=Array(runs.length).fill(null);
  const ordered=runs.map((run,index)=>({index,value:run.snapshots[month]?.pnl}))
   .filter(({value})=>Number.isFinite(value))
   .sort((a,b)=>b.value-a.value);
  const limit=Math.min(5,Math.floor(ordered.length/2));
  if(!limit||samePnl(ordered[0].value,ordered.at(-1).value))return fills;
  const apply=(side,tones)=>{
   let start=0;
   while(start<limit){
    let end=start+1;
    while(end<side.length&&samePnl(side[start].value,side[end].value))end++;
    if(end>limit)break;
    for(let i=start;i<end;i++)fills[side[i].index]=tones[start];
    start=end;
   }
  };
  apply(ordered,pdfMonthlyHeatTones[0]);
  apply(ordered.reverse(),pdfMonthlyHeatTones[1]);
  return fills;
 });
}

function fullRect(doc,x,y,w,h,fill,radius=0){
 doc.setFillColor(fill);
 if(radius)doc.roundedRect(x,y,w,h,radius,radius,'F');
 else doc.rect(x,y,w,h,'F');
}
function fullSummaryLink(doc,x,y,w,h,page){
 if(Number.isInteger(page)&&typeof doc.link==='function')doc.link(x,y,w,h,{pageNumber:page});
}
function fullSummaryFamily(record){
 return fullFamily(record)??{};
}
function fullSummaryBadge(doc,record,x,y,w=fullCodeColumn,h=4.3){
 const {background,accent}=fullSummaryFamily(record),C=fullSummaryColors;
 fullRect(doc,x,y,w,h,background??C.sky,Math.min(1,h/3));
 pdfText(doc,record.code,x+w/2,y+h*.76,{
  size:Math.min(8,h*2.25),color:accent??C.navy,bold:true,align:'center',width:w-1.4
 });
}
function fullBadgeWidth(doc,record){
 doc.setFont('helvetica','bold');
 doc.setFontSize(8);
 return Math.min(fullCodeColumn,doc.getTextWidth(record.code)+2.8);
}
function fullSummaryRankedRow(doc,row,rank,x,y,h,widths,cells){
 const family=fullSummaryFamily(row),C=fullSummaryColors;
 const total=widths.reduce((a,b)=>a+b,0),baseline=y+h*.71,ink=family.accent??pdfTheme.ink;
 const font=Math.min(8.2,h*2.02);
 fullRect(doc,x,y,total,h,family.background??(rank%2?C.white:C.stripe));
 if(family.accent)fullRect(doc,x,y,.9,h,family.accent);
 pdfText(doc,String(rank).padStart(2,'0'),x+1.6,baseline,{size:font,color:ink,bold:true});
 x+=widths[0];
 fullSummaryBadge(doc,row,x+.2,y+.26,widths[1]-1.4,h-.52);
 x+=widths[1];
 pdfText(doc,fullLabel(row),x+1,baseline,{size:font,color:ink,bold:true,width:widths[2]-2});
 x+=widths[2];
 for(let i=0;i<cells.length;i++){
  const [value,color,bold]=cells[i],width=widths[i+3];
  pdfText(doc,String(value),x+width-1.1,baseline,{size:font,color,bold,align:'right',width:width-1.7});
  x+=width;
 }
}
function fullSummaryTableHead(doc,labels,widths,x,y){
 const C=fullSummaryColors;
 fullRect(doc,x,y,widths.reduce((a,b)=>a+b,0),6,C.navy,1);
 for(let i=0;i<labels.length;i++){
  const width=widths[i];
  pdfText(doc,labels[i],i<3?x+1.4:x+width-1.1,y+4,{
   size:7.65,color:C.white,bold:true,width:width-2,align:i<3?'left':'right'
  });
  x+=width;
 }
}
function fullSummaryCard(doc,x,y,width,label,value,detail,accent){
 fullRect(doc,x,y,width,23,fullSummaryColors.sky,2);
 fullRect(doc,x+3,y+3.3,6,.8,accent,.3);
 pdfText(doc,label,x+11,y+4.8,{size:6.85,color:pdfTheme.muted,bold:true,width:width-13});
 if(Array.isArray(value)){
  value.forEach((line,index)=>pdfText(doc,line,x+3,y+10+index*4.7,{size:9.7,color:accent,bold:true,width:width-6}));
 }else pdfText(doc,value,x+3,y+13.5,{size:15,color:accent,bold:true,width:width-6});
 pdfText(doc,detail,x+3,y+19.1,{size:7.3,width:width-6});
}
function fullCover(doc,report){
 const C=fullSummaryColors,{p,months,endpoints,overall,codes,dateLabel,pathCount}=report;
 const primary=endpoints.filter(e=>!e.control);
 const primaryCount=primary.reduce((n,e)=>n+e.paths.length,0);
 const leading=overall[0],most=Math.max(...overall.map(row=>row.wins));
 const mostCodes=overall.filter(row=>row.wins===most).map(row=>row.code).sort();
 const mostDisplay=mostCodes.length<=2?mostCodes.join(' / '):[
  mostCodes.slice(0,2).join(' / '),
  mostCodes.slice(2,4).join(' / ')+(mostCodes.length>4?' +'+(mostCodes.length-4):'')
 ];
 const worst=primary.flatMap(endpoint=>endpoint.paths.map(path=>({
  endpoint,path,run:path.runs[path.runs.length-1]
 }))).sort((a,b)=>a.run.snapshot.pnl-b.run.snapshot.pnl)[0];
 const control=endpoints.find(e=>e.control),controlLeader=control?.ranked[0];
 pdfHeader(doc,'SCENARIO STUDY  /  '+dateLabel,'NVDA full strategy report',
  pdfPrice(p.spot)+' entry  |  '+pdfDollars(p.capital)+' starting capital  |  '+months+
  ' months  |  '+codes.length+' strategies across '+pathCount+' simulated paths');
 const cards=[
  ['HIGHEST PRIMARY AVERAGE',leading.code+'  '+fullSignedMoney(leading.avg),fullLabel(leading),pdfTheme.purple],
  ['MOST PRIMARY FIRST PLACES',mostDisplay,
   most+' of '+primaryCount+' paths each, counting ties',C.mint],
  ['LOWEST SINGLE PRIMARY P&L',worst.run.code+'  '+fullSignedMoney(worst.run.snapshot.pnl),
   pdfPrice(worst.endpoint.price)+' finish / '+worst.path.label,C.red],
  [control?'RALLY CONTROL LEADER':'MATCHED PATHS',
   control?controlLeader.code+'  '+fullSignedMoney(controlLeader.avg):pathCount+' paths',
   control?pdfPrice(control.price)+' finish / '+fullLabel(controlLeader):'Shared start and horizon',C.gold]
 ];
 const cardW=(275-9)/4;
 cards.forEach((card,i)=>fullSummaryCard(doc,11+i*(cardW+3),41,cardW,...card));
 pdfText(doc,'Best and lowest average by ending price',11,74,{size:13,bold:true,color:C.navy});
 pdfText(doc,'Each ending price uses distinct daily paths. Select a row to jump to its scorecard.',11,80,{
  size:8.3,color:pdfTheme.muted
 });
 const lx=[14,40,69,153,161,253,283];
 fullRect(doc,11,85,275,7,C.navy,1);
 ['END SPOT','SCENARIO','HIGHEST AVERAGE','P&L','LOWEST AVERAGE','P&L','PAGE'].forEach((label,i)=>
  pdfText(doc,label,lx[i],89.8,{size:7.5,color:C.white,bold:true,align:[3,5,6].includes(i)?'right':'left'}));
 const h=Math.min(7.9,47/Math.max(1,endpoints.length));
 endpoints.forEach((endpoint,i)=>{
  const low=endpoint.ranked[endpoint.ranked.length-1],high=endpoint.ranked[0];
  const y=92+i*h,t=y+h*.67;
  fullRect(doc,11,y,275,h,endpoint.control?C.goldPale:i%2?C.stripe:C.white);
  if(endpoint.control)fullRect(doc,11,y,.9,h,C.gold);
  pdfText(doc,pdfPrice(endpoint.price),lx[0],t,{size:9,bold:true,color:C.navy});
  pdfText(doc,endpoint.control?'Rally control':'Primary grid',lx[1],t,{
   size:8,color:endpoint.control?C.gold:pdfTheme.muted
  });
  for(const [row,codeIndex,valueIndex] of [[high,2,3],[low,4,5]]){
   const codeX=lx[codeIndex],codeWidth=fullBadgeWidth(doc,row),nameX=codeX+codeWidth+2;
   fullSummaryBadge(doc,row,codeX,y+(h-4.3)/2,codeWidth);
   pdfText(doc,fullLabel(row),nameX,t,{
    size:8.15,width:lx[valueIndex]-nameX-18,bold:true
   });
   pdfText(doc,fullSignedMoney(row.avg),lx[valueIndex],t,{
    size:8.55,color:pdfGainColor(row.avg),bold:true,align:'right'
   });
  }
  pdfText(doc,String(endpoint.summaryPage).padStart(2,'0'),lx[6],t,{
   size:8,color:pdfTheme.purple,bold:true,align:'right'
  });
  fullSummaryLink(doc,11,y,275,h,endpoint.summaryPage);
 });
 for(const [x,label,page] of [[11,'Overall ranking / 02',2],[72,'Strategy code key / 03',3]]){
  fullRect(doc,x,142,56,8,C.navy,1.2);
  pdfText(doc,label,x+3,147.2,{size:8.3,bold:true,color:C.white,width:50});
  fullSummaryLink(doc,x,142,56,8,page);
 }
 pdfText(doc,'Simulation and ranking',11,159,{size:10.8,bold:true,color:C.navy});
 const notes=[
  'Primary paths receive equal weight for comparison. The rally control is separate. The paths carry no probability weights.',
  'Path ranks use unrounded ending wealth. Group ranks use mean P&L. Tied top and bottom ranks each receive credit.',
  'P&L includes available cash interest and open marks adjusted for each ACCU/DECU entry valuation.',
  'Path volatility '+p.pathVol+'% annualized, seed '+p.pathSeed+'. Entry IV '+p.iv+'%, rollover IV '+p.renewalIV+
   '%. Available cash '+(p.cashRate?p.cashRate+'% p.a.':'interest off.'),
  'Dollar amounts use k (thousands). NVDA prices are USD per share. Rounding applies to display only.'
 ];
 notes.forEach((note,i)=>pdfText(doc,note,11,165+i*5.6,{size:8.25,width:275}));
 pdfText(doc,'Setup ID '+report.replaySettingsId,11,192.5,{
  size:7.65,color:pdfTheme.muted,bold:true,width:275
 });
 fullFooter(doc,report,'Overview / Hypothetical scenario results');
}
function fullOverall(doc,report){
 const C=fullSummaryColors,{overall,endpoints}=report;
 const byEndpoint=endpoints.map(e=>new Map(e.ranked.map(row=>[row.code,row])));
 const primaryCount=endpoints.filter(e=>!e.control).reduce((n,e)=>n+e.paths.length,0);
 const labels=['#','Code','Strategy','Main avg',...endpoints.map(e=>pdfPrice(e.price)+(e.control?' ctl':'')),'Main low','First','Last'];
 const fixed=[9,fullCodeColumn,54,22],tail=[22,12,12];
 const endWidth=(275-[...fixed,...tail].reduce((a,b)=>a+b,0))/endpoints.length;
 const widths=[...fixed,...endpoints.map(()=>endWidth),...tail];
 pdfHeader(doc,'CROSS-ENDPOINT COMPARISON','Overall strategy ranking',
  'Ordered by mean P&L across '+primaryCount+' primary paths. Each ending-price column averages its own paths.');
 pdfText(doc,'Average and downside results across the primary grid',11,44,{size:11.1,bold:true});
 pdfText(doc,'First and last counts use primary paths only. Control results are displayed in their own ending-price column.',11,50,{
  size:8.2,color:pdfTheme.muted,width:275
 });
 fullSummaryTableHead(doc,labels,widths,11,56);
 let x=11+fixed.reduce((a,b)=>a+b,0);
 for(const endpoint of endpoints){
  fullSummaryLink(doc,x,56,endWidth,6,endpoint.summaryPage);
  x+=endWidth;
 }
 const h=Math.min(4.1,122/Math.max(1,overall.length));
 overall.forEach((row,i)=>{
  const pnlCells=[row.avg,...byEndpoint.map(map=>map.get(row.code)?.avg??0),row.low];
  const cells=pnlCells.map((v,j)=>[pdfMoney(v,true),pdfGainColor(v),j===0]);
  cells.push([row.wins,C.mint,true],[row.lasts,pdfTheme.muted,false]);
  fullSummaryRankedRow(doc,row,i+1,11,62+i*h,h,widths,cells);
 });
 pdfText(doc,'USD / k = thousands',286,188.6,{size:7.5,color:pdfTheme.muted,align:'right'});
 fullFooter(doc,report,'Overall ranking / Primary grid and rally control');
}
function fullRuleDescription(row,p){
 return strategyParameterDescription(row.spec,p,pdfDollars);
}
function fullCodeKey(doc,report){
 const C=fullSummaryColors,{codes,p}=report;
 const codeX=14,nameX=codeX+fullCodeColumn+3,ruleX=116;
 pdfHeader(doc,'STRATEGY REFERENCE','Strategy code key',
  'Use the same codes in the scorecards, rankings and monthly ledgers.');
 pdfText(doc,'Current report settings',11,44,{size:11.1,bold:true});
 const rule='Global ticket minimum '+pdfDollars(p.minTicket)+' at strike. '+(p.monitor==='daily'?'Daily KO from trade-day close':'Month-end KO')+
  '. Trade-day close '+pdfPrice(p.tradeClose??p.spot)+'. Settlement every '+p.settlement+' month(s).';
 pdfText(doc,rule,11,50,{size:8.15,color:pdfTheme.muted,width:275});
 fullRect(doc,11,56,275,6,C.navy,1);
 for(const [text,x] of [['CODE',codeX],['STRATEGY',nameX],['RULE USED IN THIS REPORT',ruleX]]){
  pdfText(doc,text,x,60,{size:7.65,color:C.white,bold:true});
 }
 const h=Math.min(4.03,121/Math.max(1,codes.length)),font=Math.min(8.2,h*2.02);
 codes.forEach((row,i)=>{
  const y=62+i*h,base=y+h*.71,family=fullSummaryFamily(row);
  fullRect(doc,11,y,275,h,family.background??(i%2?C.stripe:C.white));
  if(family.accent)fullRect(doc,11,y,.9,h,family.accent);
  fullSummaryBadge(doc,row,codeX,y+.26,fullCodeColumn,h-.52);
  pdfText(doc,fullLabel(row),nameX,base,{size:font,bold:true,color:family.accent??pdfTheme.ink,width:ruleX-nameX-3});
  const snapshot=report.endpoints[0]?.paths[0]?.runs.find(record=>record.id===row.id)?.snapshot;
  const rule=snapshot?.pairTenorMismatch?'Held cash. The matched pair needs equal preset tenors.':snapshot?.pairShortfall!=null?
   'Held cash. Opening pair exceeds available capital by '+pdfDollars(snapshot.pairShortfall)+'.':fullRuleDescription(row,p);
  pdfText(doc,rule,ruleX,base,{size:font,width:168});
 });
 fullFooter(doc,report,'Strategy code key / Current dashboard rules');
}

function fullDailyChart(doc,report,endpoint){
 const C=fullSummaryColors,points=endpoint.paths.flatMap(path=>path.prices);
 const lo=Math.min(...points),hi=Math.max(...points),tick=Math.max(10,Math.ceil((hi-lo+10)/75)*10);
 const a=Math.max(0,Math.floor((lo-5)/tick)*tick),b=Math.ceil((hi+5)/tick)*tick;
 const width=255,left=27,top=62,bottom=111;
 const dayCount=endpoint.paths[0].prices.length-1;
 const x=d=>left+width*d/dayCount,y=v=>bottom-(bottom-top)*(v-a)/(b-a);
 fullRect(doc,left,top,width,bottom-top,'#f7f9fd');
 pdfText(doc,'Simulated daily price paths',11,58.6,{size:10.7,bold:true});
 pdfText(doc,'USD per share  /  M labels mark monthly closes',286,58.6,{
  size:7.65,color:pdfTheme.muted,align:'right'
 });
 for(let value=a;value<=b;value+=tick){
  pdfLine(doc,left,y(value),left+width,y(value),pdfTheme.line,.18);
  pdfText(doc,pdfPrice(value),left-1.8,y(value)+.9,{
   size:7.2,color:pdfTheme.muted,align:'right',width:15
  });
 }
 for(let m=0;m<=report.months;m++){
  const xx=x(dayCount*m/report.months);
  pdfLine(doc,xx,top,xx,bottom,'#e2e8f0',.13);
  pdfText(doc,'M'+m,xx,bottom+4,{size:7.2,color:pdfTheme.muted,align:'center'});
 }
 const legendW=275/endpoint.paths.length;
 endpoint.paths.forEach((path,i)=>{
  const {color,dash}=pathStyles[path.key]??{color:C.navy,dash:[]};
  const sequence=path.prices.map((price,day)=>[x(day),y(price)]);
  const lines=sequence.slice(1).map(([currentX,currentY],j)=>[
   currentX-sequence[j][0],currentY-sequence[j][1]
  ]);
  doc.setDrawColor(color);
  doc.setLineWidth(.42);
  doc.setLineDashPattern(dash.map(n=>n*.20),0);
  doc.lines(lines,...sequence[0]);
  const lx=11+i*legendW;
  doc.line(lx,120.5,lx+4.1,120.5);
  doc.setLineDashPattern([],0);
  pdfText(doc,path.label,lx+5.1,121.5,{
   size:7.15,color,bold:true,width:legendW-6
  });
 });
}
function fullOutcomeCodes(doc,rows,x,y,width,height){
 const records=rows.slice(0,4),extra=rows.length-records.length;
 const lines=records.length>2?2:1,gap=1.2,badgeH=(height-.55)/lines;
 const badgeW=Math.min(fullCodeColumn,(width-gap-(extra?6:0))/Math.min(2,records.length));
 records.forEach((row,i)=>fullSummaryBadge(doc,row,x+(i%2)*(badgeW+gap),y+.28+Math.floor(i/2)*badgeH,
  badgeW,badgeH-.2));
 if(extra)pdfText(doc,'+'+extra,x+width,y+height*.83,{
  size:6.4,color:pdfTheme.muted,bold:true,align:'right',width:5.8
 });
}
function fullEndpointScorecard(doc,report,endpoint){
 const C=fullSummaryColors,{price,paths,ranked,summaryPage,control}=endpoint;
 const lead=ranked[0],last=ranked[ranked.length-1],hold=ranked.find(row=>row.id==='hold');
 pdfHeader(doc,control?'HIGH-RALLY CONTROL':'PRIMARY SCENARIO','NVDA ends at '+pdfPrice(price),
  'Path scorecard  |  '+pdfPrice(report.p.spot)+' entry  |  '+paths.length+
  ' daily trajectories share the same month-'+report.months+' finish',control?C.gold:pdfTheme.purple);
 fullRect(doc,11,40,275,11,control?C.goldPale:C.sky,1.2);
 for(const [label,row,x] of [['Highest average',lead,14],['Lowest average',last,91]]){
  pdfText(doc,label,x,46.7,{size:8.3,bold:true,color:C.navy});
  fullSummaryBadge(doc,row,x+29,43.15,Math.min(29,fullBadgeWidth(doc,row)));
  pdfText(doc,fullSignedMoney(row.avg),x+74,46.55,{size:8.85,bold:true,color:pdfGainColor(row.avg),align:'right',width:15});
 }
 if(hold){
  pdfText(doc,'Buy & hold '+hold.code,170,46.7,{size:8.3,color:C.gold,bold:true,width:39});
  pdfText(doc,fullSignedMoney(hold.avg),225,46.55,{size:8.85,bold:true,color:pdfGainColor(hold.avg),align:'right',width:15});
 }
 pdfText(doc,'All strategy averages / '+(summaryPage+1),282,46.7,{
  size:8.25,color:pdfTheme.purple,bold:true,align:'right',width:61
 });
 fullSummaryLink(doc,228,40,58,11,summaryPage+1);
 fullDailyChart(doc,report,endpoint);
 pdfText(doc,'Winner and lowest P&L for each path',11,130.5,{size:11.1,bold:true});
 const lx=[14,72,149,158,232,261,282];
 fullRect(doc,11,134.2,275,6.7,C.navy,1.1);
 const labels=['PRICE PATH','WINNER CODES','P&L','LOWEST CODES','P&L','REAL. VOL','PAGE'];
 labels.forEach((label,i)=>pdfText(doc,label,lx[i],138.45,{
  size:7.65,bold:true,color:C.white,align:[2,4,5,6].includes(i)?'right':'left'
 }));
 const h=Math.min(5.45,43.6/paths.length);
 paths.forEach((path,i)=>{
  const y=141+i*h,base=y+h*.70;
  const first=path.runs[0],lastRun=path.runs[path.runs.length-1];
  const winners=path.runs.filter(row=>row.rank===first.rank);
  const lasts=path.runs.filter(row=>row.rank===lastRun.rank);
  const color=pathStyles[path.key]?.color??C.navy;
  fullRect(doc,11,y,275,h,i%2?C.stripe:C.white);
  fullRect(doc,11,y,.85,h,color);
  pdfText(doc,path.code+'  '+path.label,lx[0],base,{
   size:8.3,color:C.navy,bold:true,width:55
  });
  fullOutcomeCodes(doc,winners,lx[1],y,60,h);
  fullOutcomeCodes(doc,lasts,lx[3],y,59,h);
  for(const [column,entry] of [[2,first],[4,lastRun]]){
   const v=entry.snapshot.pnl;
   pdfText(doc,fullSignedMoney(v),lx[column],base,{size:8.5,color:pdfGainColor(v),bold:true,align:'right'});
  }
  pdfText(doc,fullRoundedPct(path.stats.realizedVol),lx[5],base,{
   size:8.05,color:pdfTheme.muted,align:'right'
  });
  pdfText(doc,String(path.page),lx[6],base,{size:8.25,color:pdfTheme.purple,bold:true,align:'right'});
  fullSummaryLink(doc,11,y,275,h,path.page);
 });
 pdfText(doc,'Select a path row to open its monthly ledger.',286,190,{
  size:7.5,color:pdfTheme.muted,align:'right'
 });
 fullFooter(doc,report,pdfPrice(price)+' finish / Path scorecard');
}
function fullEndpointRanking(doc,report,endpoint){
 const C=fullSummaryColors,{price,ranked,paths,control}=endpoint;
 pdfHeader(doc,'ENDPOINT STRATEGY RANKING',pdfPrice(price)+' finish / Strategy averages',
  'All '+ranked.length+' strategies ranked by equal-weight mean P&L across '+paths.length+
  ' paths to the same ending price.',control?C.gold:pdfTheme.purple);
 pdfText(doc,'Month-'+report.months+' P&L by path',11,44,{size:11.1,bold:true});
 pdfText(doc,'First and last count path finishes, including ties. Select a path heading to view its monthly ledger.',11,50,{
  size:8.15,color:pdfTheme.muted,width:275
 });
 const fixed=[9,fullCodeColumn,51,22,21,21,11,11],pathWidth=(275-fixed.reduce((a,b)=>a+b,0))/paths.length;
 const widths=[...fixed,...paths.map(()=>pathWidth)];
 fullSummaryTableHead(doc,['#','Code','Strategy','Avg P&L','Worst','Best','First','Last',
  ...paths.map(path=>path.code)],widths,11,56);
 let x=11+fixed.reduce((a,b)=>a+b,0);
 for(const path of paths){
  fullSummaryLink(doc,x,56,pathWidth,6,path.page);
  x+=pathWidth;
 }
 const h=Math.min(4.1,122/Math.max(1,ranked.length));
 ranked.forEach((row,i)=>{
  const moneyCell=v=>[pdfMoney(v,true),pdfGainColor(v),false];
  const cells=[...([row.avg,row.low,row.high].map(moneyCell)),[row.wins,C.mint,true],
   [row.lasts,pdfTheme.muted,false],...row.values.map(moneyCell)];
  cells[0][2]=true;
  fullSummaryRankedRow(doc,row,i+1,11,62+i*h,h,widths,cells);
 });
 pdfText(doc,'< Back to path scorecard',286,188.6,{
  size:7.5,color:pdfTheme.purple,bold:true,align:'right'
 });
 fullSummaryLink(doc,247,185.2,39,6,endpoint.summaryPage);
 fullFooter(doc,report,pdfPrice(price)+' finish / Strategy averages and path results (USD)');
}
function fullPathRankCard(doc,x,y,width,label,runs){
 const leader=runs[0], {background,accent}=fullFamily(leader), color=accent??pdfTheme.ink;
 const codes=runs.slice(0,4).map(run=>run.code).join(' / ')+(runs.length>4?' +'+(runs.length-4):'');
 doc.setFillColor(background??pdfTheme.light);
 doc.roundedRect(x,y,width,12.8,1.1,1.1,'F');
 doc.setFillColor(color);
 doc.rect(x,y+1.4,1,10,'F');
 pdfText(doc,label+'  |  '+codes,x+3.4,y+4.6,{size:9.1,color,bold:true,width:width-7});
 const title=runs.length===1?fullLabel(leader):'Joint rank';
 const amount=fullSignedMoney(leader.snapshot.pnl);
 pdfText(doc,title,x+3.4,y+10,{size:8.1,color:pdfTheme.muted,width:width-37});
 pdfText(doc,amount,x+width-3,y+10,{size:9.1,color:pdfGainColor(leader.snapshot.pnl),bold:true,align:'right',width:30});
}

function fullPathPage(doc,report,endpoint,path,ordinal){
 const {runs,prices,stats}=path, {months,p}=report;
 const left=11,right=286,bodyWidth=right-left;
 const pathNumber=String(ordinal).padStart(2,'0');
 const totalPaths=String(endpoint.paths.length).padStart(2,'0');
 const spot=pdfPrice(endpoint.price);
 const pathSuffix=endpoint.control?'  /  RALLY CONTROL':'';
 const pathColor=endpoint.control?'#92620c':pathStyles[path.key]?.color??pdfTheme.purple;
 const subtitle=months+'-month simulation  |  Strategy ranks use unrounded ending wealth';
 pdfHeader(doc,'PATH '+path.code+'  |  '+pathNumber+' OF '+totalPaths+'  |  FINISH US'+spot+pathSuffix,path.label,subtitle,pathColor);

 const metrics=[
  ['Realized volatility',Number.isFinite(stats.realizedVol)?pdfPercent(stats.realizedVol)+' annualized':'Unavailable'],
  ['Daily close range',pdfPrice(stats.low)+' to '+pdfPrice(stats.high)],
  ['Best day',Number.isFinite(stats.up)?pdfPercent(stats.up,true):'Unavailable'],
  ['Worst day',Number.isFinite(stats.down)?pdfPercent(stats.down,true):'Unavailable']
 ];
 metrics.forEach(([label,value],index)=>{
  const x=left+index*bodyWidth/metrics.length;
  pdfText(doc,label,x,40.6,{size:7.7,color:pdfTheme.muted});
  pdfText(doc,value,x,45.3,{size:9.4,bold:true,width:bodyWidth/metrics.length-3});
 });
 const cardWidth=(bodyWidth-4)/2;
 fullPathRankCard(doc,left,49,cardWidth,'Best P&L',runs.filter(run=>run.rank===runs[0].rank));
 fullPathRankCard(doc,left+cardWidth+4,49,cardWidth,'Lowest P&L',runs.filter(run=>run.rank===runs.at(-1).rank));

 const rankWidth=7.5,codeWidth=fullCodeColumn,nameWidth=50;
 const wealthWidth=20,returnWidth=12;
 const codeX=left+rankWidth,nameX=codeX+codeWidth,monthsX=nameX+nameWidth;
 const wealthX=right-wealthWidth-returnWidth,returnX=right-returnWidth;
 const colWidth=(wealthX-monthsX)/(months+1);
 const colCenter=m=>monthsX+(m+.5)*colWidth;
 const colRight=m=>monthsX+(m+1)*colWidth-1.25;
 doc.setFillColor('#e7edf6');
 doc.roundedRect(left,65,bodyWidth,11.8,1,1,'F');
 pdfText(doc,'Modeled trading month',left+2,69.5,{size:8.1,color:pdfTheme.muted,bold:true});
 pdfText(doc,'NVDA close (USD)',left+2,74.5,{size:8.5,bold:true});
 for(let m=0;m<=months;m++){
  pdfText(doc,'M'+m,colCenter(m),69.5,{size:7.9,align:'center',bold:true,color:pdfTheme.muted});
  pdfText(doc,pdfPrice(prices[m*D]),colCenter(m),74.5,{size:8.25,align:'center',bold:true,width:colWidth-2});
 }

 const top=84,bottomLimit=182;
 const rowHeight=Math.min(4.1,(bottomLimit-top)/runs.length);
 const textSize=Math.min(8.0,rowHeight*2.27);
 const tableBottom=top+runs.length*rowHeight;
 const monthHeat=pdfMonthlyHeat(runs,months);
 pdfText(doc,'Rank',left+rankWidth/2,82,{size:7.3,bold:true,align:'center'});
 pdfText(doc,'Strategy code and name',codeX+1.5,82,{size:7.8,bold:true});
 pdfText(doc,'Monthly cumulative P&L (USD)',(monthsX+wealthX)/2,82,{size:8.3,bold:true,align:'center'});
 pdfText(doc,'Ending wealth',returnX-1.1,82,{size:7.8,bold:true,align:'right',width:wealthWidth-2});
 pdfText(doc,'Return',right-1.3,82,{size:7.8,bold:true,align:'right'});

 runs.forEach((record,index)=>{
  const y=top+index*rowHeight,textY=y+.735*rowHeight;
  const {background,accent}=fullFamily(record),color=accent??pdfTheme.ink;
  const first=record.rank===runs[0].rank;
  const stripe=index%2===0?pdfTheme.light:fullSummaryColors.white;
  fullRect(doc,left,y,monthsX-left,rowHeight,background??stripe);
  fullRect(doc,monthsX,y,right-monthsX,rowHeight,stripe);
  if(accent){
   doc.setFillColor(accent);
   doc.rect(left,y,.9,rowHeight,'F');
  }
  pdfText(doc,String(record.rank).padStart(2,'0'),left+rankWidth/2,textY,{
   size:textSize,color,bold:true,align:'center',width:rankWidth-2
  });
  pdfText(doc,record.code,codeX+1.5,textY,{size:textSize,color,bold:true,width:codeWidth-2.7});
  const heldCash=record.snapshot.pairShortfall!=null||record.snapshot.pairTenorMismatch;
  pdfText(doc,fullLabel(record)+(heldCash?' (held cash)':''),nameX+1.3,textY,{
   size:textSize,color,bold:first,width:nameWidth-2.7
  });
  for(let m=0;m<=months;m++){
   const value=record.snapshots[m].pnl;
   const fill=monthHeat[m][index];
   if(fill)fullRect(doc,monthsX+m*colWidth+.22,y+.16,colWidth-.44,rowHeight-.32,fill);
   pdfText(doc,pdfMoney(value,true),colRight(m),textY,{
    size:textSize,color:pdfTheme.ink,align:'right',bold:m===months,width:colWidth-2
   });
  }
  const {nav,pnl}=record.snapshot,ret=pnl/p.capital*100;
  pdfText(doc,pdfMoney(nav,false,'$'),returnX-1.1,textY,{
   size:textSize,color,bold:first,align:'right',width:wealthWidth-2.5
  });
  pdfText(doc,pdfPercent(ret,true),right-1.3,textY,{
   size:textSize,color:pdfGainColor(ret),bold:first,align:'right',width:returnWidth-2.2
  });
 });
 pdfLine(doc,left,top,right,top,'#b3c0d2',.27);
 for(const divider of [monthsX,wealthX-colWidth,wealthX,returnX]){
  pdfLine(doc,divider,top,divider,tableBottom,'#cad4df',.16);
 }

 const notes='P&L vs original US'+pdfDollars(p.capital)+
  ' includes marked open positions and cash interest. USD, k = thousands.';
 pdfText(doc,notes,left,187.3,{size:7.65,color:pdfTheme.muted,width:bodyWidth-49});
 pdfText(doc,pdfMonthlyHeatNote,left,192.5,{size:7.65,color:pdfTheme.muted,width:bodyWidth-88});
 pdfText(doc,'Code key',right-44,192.5,{size:8,color:pdfTheme.purple,bold:true,align:'right'});
 pdfText(doc,'Endpoint scorecard',right,192.5,{size:8,color:pdfTheme.purple,bold:true,align:'right'});
 fullSummaryLink(doc,right-62,188.9,20,4.7,3);
 fullSummaryLink(doc,right-40,188.9,40,4.7,endpoint.summaryPage);
 fullFooter(doc,report,path.code+'  /  '+report.replaySettingsId);
}
"use strict";

const fullReportFinishes = [150, 175, 200, 125, 100, 250];

const fullReportDateFormat = new Intl.DateTimeFormat("en-GB", {
 timeZone: "Asia/Singapore", day: "numeric", month: "long", year: "numeric"
});
const fullReportFilenameFormat = new Intl.DateTimeFormat("en-CA", {
 timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit",
 hour:"2-digit", minute:"2-digit", hourCycle:"h23"
});

function fullReportDate(now) {
 const fields = Object.fromEntries(fullReportFilenameFormat.formatToParts(now).map(({type, value}) => [type, value]));
 return {
  dateLabel: fullReportDateFormat.format(now) + " " + fields.hour + ":" + fields.minute + " SGT",
  filenameDate: [fields.year, fields.month, fields.day].join("-"),
  filenameTime: fields.hour + fields.minute
 };
}

function fullFamily(record) {
 if (record.control) return {background:"#f6e5ac", accent:"#784801"};
 if (record.type === "acc") return {background:"#e7d7fa", accent:"#5b279a"};
 if (record.type === "dec") return {background:"#cfeeea", accent:"#075f66"};
 if (["call","put","pair"].includes(record.type)) return {background:"#fdf4ff", accent:"#86198f"};
 if (["dca","stock"].includes(record.type)) return {background:"#f5f3ff", accent:"#5b21b6"};
 return {background:null, accent:null};
}

function fullFooter(doc, report, caption) {
 pdfLine(doc, 11, 195, 286, 195);
 pdfText(doc, "MARKET INTEL / NVDA OPTIONS", 11, 201, {size:7.2, bold:true, color:pdfTheme.muted});
 pdfText(doc, report.dateLabel + " | " + caption, 148.5, 201, {size:7.1, align:"center", width:167, color:pdfTheme.muted});
 pdfText(doc, doc.getCurrentPageInfo().pageNumber + " / " + report.totalPages, 286, 201, {size:7.2, align:"right", color:pdfTheme.muted});
}

function fullReportCodes(p) {
 return specs.map((spec,order) => ({
  id:spec.id, code:strategyCode(spec,p), order, name:strategyName(spec,p), type:spec.type,
  control:["c2","c4","c5","hold"].includes(spec.id), spec
 }));
}

function fullRankedSummary(codes, paths) {
 const byPath = paths.map(path => new Map(path.runs.map(row => [row.id,row])));
 return codes.map(record => {
  const runs = byPath.map(index => index.get(record.id));
  const values = runs.map(row => row.snapshot.pnl);
  const avg = values.reduce((sum,value) => sum+value,0)/values.length;
  const wins = runs.filter(row => row.rank===1).length;
  const lasts = runs.filter((row,i) => row.rank===paths[i].runs.at(-1).rank).length;
  return {...record, avg, low:Math.min(...values), high:Math.max(...values), wins, lasts, values};
 }).sort((a,b) => b.avg-a.avg || a.order-b.order);
}

async function fullBuildReport(p, months, edits, date, progress) {
 const codes = fullReportCodes(p), endpoints = [];
 const overviewPages = 3;
 const pagesPerEndpoint = 2 + pathKeys.length;
 for (const [i,price] of fullReportFinishes.entries()) {
  progress("Simulating ending price " + pdfPrice(price) + " (" + (i+1) + " of " + fullReportFinishes.length + ").");
  await new Promise(resolve => setTimeout(resolve,0));
  const summaryPage = overviewPages+1+i*pagesPerEndpoint;
  const paths = pathKeys.map((key,j) => {
   const prices = scenarioPath(p,price,months,key,edits[key]);
   const runs = codes.map(record => {
    const {snapshot,snapshots} = run(record.spec,prices,p,true);
    return {...record,snapshot,snapshots,rank:1};
   }).sort((a,b) => b.snapshot.nav-a.snapshot.nav || a.order-b.order);
   let rank = 1;
   runs.forEach((row,k) => {
    if(k&&Math.abs(row.snapshot.nav-runs[k-1].snapshot.nav)>=.005)rank=k+1;
    row.rank=rank;
   });
   const stats=dailyMoveStats(prices);
   return {key,code:strategyPathCode(key,stats,prices.at(-1)),label:pathShapes[key].label,
    page:summaryPage+2+j,prices,stats,runs};
  });
  endpoints.push({price,control:price===250,summaryPage,paths,ranked:fullRankedSummary(codes,paths)});
 }
 const primary = endpoints.filter(endpoint => !endpoint.control).flatMap(endpoint => endpoint.paths);
 return {...date,p,months,codes,overall:fullRankedSummary(codes,primary),endpoints,
  replaySettingsId:strategyReplaySettingsId(p,months,edits),
  pathCount:endpoints.reduce((count,endpoint)=>count+endpoint.paths.length,0),
  totalPages:overviewPages+endpoints.length*pagesPerEndpoint};
}

function fullOutline(doc, report) {
 if(!doc.outline?.add)return;
 doc.outline.add(null,"Report overview",{pageNumber:1});
 doc.outline.add(null,"Overall ranking",{pageNumber:2});
 doc.outline.add(null,"Strategy code key",{pageNumber:3});
 for(const endpoint of report.endpoints){
  const title=pdfPrice(endpoint.price)+" finish"+(endpoint.control?" - rally control":"");
  const entry=doc.outline.add(null,title,{pageNumber:endpoint.summaryPage});
  doc.outline.add(entry,"Strategy averages",{pageNumber:endpoint.summaryPage+1});
  endpoint.paths.forEach(path => doc.outline.add(entry,path.code+" "+path.label,{pageNumber:path.page}));
 }
}

async function fullDownloadReport() {
 const button = $("download-full-strategy-pdf"), status = $("full-report-status");
 if (button.disabled) return;
 if (!window.jspdf?.jsPDF) {
  status.textContent = "PDF tools are still loading. Try again in a moment.";
  return;
 }
 const now = new Date(), date = fullReportDate(now);
 $("full-report-date").textContent = date.dateLabel;
 if (scheduled) update();
 const {p,months} = state;
 const parameters = structuredClone(p);
 const edits = Object.fromEntries(pathKeys.map(key => [key,{...curveEdits[key]}]));
 button.disabled = true;
 button.textContent = "Generating full PDF…";
 try {
  const report = await fullBuildReport(parameters,months,edits,date,message => {status.textContent=message;});
  const doc = new window.jspdf.jsPDF({format:"a4",orientation:"landscape",unit:"mm",compress:true,putOnlyUsedFonts:true});
  doc.setProperties({title:"NVDA Full Strategy Report - "+date.dateLabel,subject:"Simulated strategy comparisons",creator:"Market Intel NVDA Options"});
  fullCover(doc,report);
  doc.addPage(); fullOverall(doc,report);
  doc.addPage(); fullCodeKey(doc,report);
  for (const endpoint of report.endpoints) {
   status.textContent="Composing PDF pages for "+pdfPrice(endpoint.price)+".";
   await new Promise(resolve => setTimeout(resolve,0));
   doc.addPage(); fullEndpointScorecard(doc,report,endpoint);
   doc.addPage(); fullEndpointRanking(doc,report,endpoint);
   endpoint.paths.forEach((path,i) => {
    doc.addPage(); fullPathPage(doc,report,endpoint,path,i+1);
   });
  }
  fullOutline(doc,report);
  doc.save("NVDA-"+report.codes.length+"-Strategies-"+report.pathCount+"-Paths-"+
   date.filenameTime+"-SGT-"+date.filenameDate+".pdf");
  status.textContent="Downloaded "+report.totalPages+" pages dated "+date.dateLabel+".";
 } catch(error) {
  console.error(error);
  status.textContent="The full PDF could not be generated. Try again after reloading.";
 } finally {
  button.disabled=false;
  button.textContent="Download full strategy PDF";
 }
}

$("full-report-date").textContent=fullReportDate(new Date()).dateLabel;
$("download-full-strategy-pdf").addEventListener("click",fullDownloadReport);
