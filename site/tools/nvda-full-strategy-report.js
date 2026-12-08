"use strict";

const fullSummaryColors={
 navy:'#151e32',white:'#ffffff',mint:'#07685a',red:'#9d2d42',
 gold:'#784801',sky:'#edf3fa',goldPale:'#f6e5ac',stripe:'#f3f6fa'
};
const fullCodeColumn=26;
const fullCodeSize=6.65;
const fullNameSize=6.8;
const fullTableCapacity=39;
const fullLedgerCapacity=28;
const fullRuleGroups={control:'Controls',core:'Core strategies',combination:'Combinations'};
const fullActionTones={acc:'#5b21b6',dec:'#155e75',call:'#86198f',put:'#8a3e2a',stock:'#75520e'};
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
function fullTableSections(count,capacity){
 const pages=Math.ceil(count/capacity);
 return Array.from({length:pages},(_,i)=>({
  start:Math.floor(i*count/pages),end:Math.floor((i+1)*count/pages)
 }));
}
function fullRowsLabel(section,count){
 return section.end-section.start===count?'':'  |  Rows '+(section.start+1)+'–'+section.end+' of '+count;
}
function fullPageTabs(doc,pages,active,{left=164,right=286,y=189.6}={}){
 if(pages.length<2)return;
 const width=Math.min(31,(right-left)/pages.length);
 pages.forEach((page,index)=>{
  const x=right-(pages.length-index)*width;
  const label='Part '+(index+1)+' / '+String(page).padStart(2,'0');
  pdfText(doc,label,x+width-1.3,y,{size:7.35,color:page===active?pdfTheme.ink:pdfTheme.purple,
   bold:true,align:'right',width:width-2});
  if(page!==active)fullSummaryLink(doc,x,y-3.8,width,5.2,page);
 });
}
function fullSummaryFamily(record){
 return fullFamily(record)??{};
}
function fullSummaryBadge(doc,record,x,y,w=fullCodeColumn,h=4.3){
 const {background,accent}=fullSummaryFamily(record),C=fullSummaryColors;
 fullRect(doc,x,y,w,h,background??C.sky,Math.min(1,h/3));
 pdfText(doc,record.code,x+w/2,y+h*.76,{
  size:Math.min(fullCodeSize,h*2.25),color:accent??C.navy,bold:true,align:'center',width:w-1.4
 });
}
function fullBadgeWidth(doc,record){
 doc.setFont('helvetica','bold');
 doc.setFontSize(fullCodeSize);
 return Math.min(fullCodeColumn,doc.getTextWidth(record.code)+2.8);
}
function fullStrategyRow(doc,record,x,y,width,height,codeWidth,stripe){
 const C=fullSummaryColors,{background,accent}=fullSummaryFamily(record);
 const structured=['acc','dec','pair'].includes(record.family);
 const base=stripe?C.stripe:C.white;
 if(background&&!structured){
  fullRect(doc,x,y,codeWidth,height,background);
  fullRect(doc,x+codeWidth,y,width-codeWidth,height,base);
 }else fullRect(doc,x,y,width,height,background??base);
 if(accent)fullRect(doc,x,y,.9,height,accent);
 return {codeColor:accent??pdfTheme.ink,nameColor:structured?accent:pdfTheme.ink};
}
function fullSummaryRankedRow(doc,row,rank,x,y,h,widths,cells){
 const total=widths.reduce((a,b)=>a+b,0),baseline=y+h*.71;
 const font=Math.min(8.2,h*2.02);
 const {codeColor,nameColor}=fullStrategyRow(doc,row,x,y,total,h,widths[0]+widths[1],rank%2===0);
 pdfText(doc,String(rank).padStart(2,'0'),x+1.6,baseline,{size:font,color:codeColor,bold:true});
 x+=widths[0];
 fullSummaryBadge(doc,row,x+.2,y+.26,widths[1]-1.4,h-.52);
 x+=widths[1];
 pdfText(doc,fullLabel(row),x+1,baseline,{
  size:Math.min(fullNameSize,font),color:nameColor,bold:true,width:widths[2]-2
 });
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
   const codeX=lx[codeIndex],codeWidth=fullBadgeWidth(doc,row);
   fullSummaryBadge(doc,row,codeX,y+.5,codeWidth,3.25);
   pdfText(doc,fullLabel(row),codeX+.8,y+h*.86,{
    size:fullNameSize,width:lx[valueIndex]-codeX-2,bold:true
   });
   pdfText(doc,fullSignedMoney(row.avg),lx[valueIndex],y+h*.43,{
    size:8.55,color:pdfGainColor(row.avg),bold:true,align:'right'
   });
  }
  pdfText(doc,String(endpoint.summaryPage).padStart(2,'0'),lx[6],t,{
   size:8,color:pdfTheme.purple,bold:true,align:'right'
  });
  fullSummaryLink(doc,11,y,275,h,endpoint.summaryPage);
 });
 for(const [x,name,page] of [[11,'Overall ranking',report.overallPages[0]],[72,'Strategy code key',report.codePages[0]]]){
  const label=name+' / '+String(page).padStart(2,'0');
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
function fullOverall(doc,report,section,index){
 const C=fullSummaryColors,{overall,endpoints}=report;
 const byEndpoint=endpoints.map(e=>new Map(e.ranked.map(row=>[row.code,row])));
 const primaryCount=endpoints.filter(e=>!e.control).reduce((n,e)=>n+e.paths.length,0);
 const labels=['#','Code','Strategy','Main avg',...endpoints.map(e=>pdfPrice(e.price)+(e.control?' ctl':'')),'Main low','First','Last'];
 const fixed=[9,fullCodeColumn,69,20],tail=[20,10.5,10.5];
 const endWidth=(275-[...fixed,...tail].reduce((a,b)=>a+b,0))/endpoints.length;
 const widths=[...fixed,...endpoints.map(()=>endWidth),...tail];
 pdfHeader(doc,'CROSS-ENDPOINT COMPARISON','Overall strategy ranking',
  'Ordered by mean P&L across '+primaryCount+' primary paths. Each ending-price column averages its own paths.'+
  fullRowsLabel(section,overall.length));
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
 const h=Math.min(4.1,122/(section.end-section.start));
 overall.slice(section.start,section.end).forEach((row,i)=>{
  const pnlCells=[row.avg,...byEndpoint.map(map=>map.get(row.code)?.avg??0),row.low];
  const cells=pnlCells.map((v,j)=>[pdfMoney(v,true),pdfGainColor(v),j===0]);
  cells.push([row.wins,C.mint,true],[row.lasts,pdfTheme.muted,false]);
  fullSummaryRankedRow(doc,row,section.start+i+1,11,62+i*h,h,widths,cells);
 });
 pdfText(doc,'USD / k = thousands',11,188.6,{size:7.5,color:pdfTheme.muted});
 fullPageTabs(doc,report.overallPages,report.overallPages[index]);
 fullFooter(doc,report,'Overall ranking / Primary grid and rally control');
}
const fullRuleLayout={codeX:14,nameX:43,ruleX:121,ruleWidth:162,nameWidth:75,size:7.7,top:62,bottom:184};
function fullMeasuredLines(doc,text,width,size,face='helvetica',bold=false){
 doc.setFont(face,bold?'bold':'normal');
 doc.setFontSize(size);
 return doc.splitTextToSize(pdfStrategy(text),width);
}
function fullCodeRuleLines(doc,line){
 const {ruleWidth,size}=fullRuleLayout;
 const clause=String(line).match(/^(.*?\(THEN\))\s+(.*)$/);
 const plain=text=>fullMeasuredLines(doc,text,ruleWidth,size).map(text=>[{text,x:0}]);
 if(!clause)return plain(line);
 const [,condition,actions]=clause;
 const number='\\$?[\\d,.]+';
 const reference=new RegExp(
  '(ACCU '+number+'ko '+number+'s)|(DECU '+number+'(?: \\d+\\/\\d+)?)'+
  '|(CC '+number+'(?: \\(\\d+m\\))?)|(SP '+number+'(?: Ladder| \\(\\d+m\\))?)'+
  '|((?:Buy|Sell(?: All)?) Shares)','gi');
 const words=text=>pdfStrategy(text.trim()).split(/\s+/).filter(Boolean).map(text=>({text}));
 const fragments=words(condition);
 let last=0;
 for(const match of actions.matchAll(reference)){
  fragments.push(...words(actions.slice(last,match.index)),{
   text:match[0],color:fullActionTones[['acc','dec','call','put','stock'][match.slice(1).findIndex(Boolean)]]
  });
  last=match.index+match[0].length;
 }
 fragments.push(...words(actions.slice(last)));
 const lines=[[]];
 let width=0;
 doc.setFontSize(size);
 for(const part of fragments){
  doc.setFont(part.color?'courier':'helvetica',part.color?'bold':'normal');
  const textWidth=doc.getTextWidth(part.text),space=doc.getTextWidth(' ');
  if(width&&width+space+textWidth>ruleWidth){
   lines.push([]);
   width=0;
  }
  const x=width?width+space:0;
  lines.at(-1).push({...part,x});
  width=x+textWidth;
 }
 return lines;
}
function fullCodeKeySections(doc,report){
 const {codes,p}=report;
 const {nameWidth,top,bottom}=fullRuleLayout;
 const pages=[[]];
 const headPath=report.endpoints?.[0]?.paths[0];
 let height=top;
 for(const group of Object.keys(fullRuleGroups)){
  const rows=codes.filter(row=>row.group===group);
  for(const [i,row] of rows.entries()){
   const name=fullMeasuredLines(doc,fullLabel(row),nameWidth,fullNameSize,'helvetica',true);
   const clauses=row.type==='pair'?pairedRuleLines(row.spec,row.terms,pdfDollars):
    row.group==='combination'?strategyRuleLines(row.spec,p,row.terms):[];
   const rawRules=clauses.length?clauses:[strategyParameterDescription(row.spec,p,pdfDollars)];
   const snapshot=headPath?.runs.find(record=>record.id===row.id)?.snapshot;
   if(snapshot?.pairTenorMismatch)rawRules.push('Held cash. The matched pair needs equal preset tenors.');
   else if(snapshot?.pairShortfall!=null)
    rawRules.push('Held cash at entry. Opening pair exceeds available capital by '+pdfDollars(snapshot.pairShortfall)+'.');
   const rules=rawRules.flatMap(line=>fullCodeRuleLines(doc,line));
   const rowHeight=1.8+Math.max(name.length,rules.length)*3.2;
   let addHeading=i===0;
   if(height+rowHeight+(addHeading?5.35:0)>bottom){
    pages.push([]);
    height=top;
    addHeading=true;
   }
   if(addHeading){
    pages.at(-1).push({group,y:height,continued:i>0});
    height+=5.35;
   }
   pages.at(-1).push({row,name,rules,y:height,h:rowHeight,stripe:i%2});
   height+=rowHeight;
  }
 }
 return pages;
}
function fullCodeKey(doc,report,section,index){
 const C=fullSummaryColors,{p}=report;
 const {codeX,nameX,ruleX,size}=fullRuleLayout;
 pdfHeader(doc,'STRATEGY REFERENCE','Strategy code key',
  'Use the same codes in the scorecards, rankings and monthly ledgers.'+
  (report.codePages.length>1?'  |  Part '+(index+1)+' of '+report.codePages.length:''));
 pdfText(doc,'Current report settings',11,44,{size:11.1,bold:true});
 const rule='Global ticket minimum '+pdfDollars(p.minTicket)+' at strike. '+(p.monitor==='daily'?'Daily KO from trade-day close':'Month-end KO')+
  '. Trade-day close '+pdfPrice(p.tradeClose??p.spot)+'. Settlement every '+p.settlement+' month(s).';
 pdfText(doc,rule,11,50,{size:8.15,color:pdfTheme.muted,width:275});
 fullRect(doc,11,56,275,6,C.navy,1);
 for(const [text,x] of [['CODE',codeX],['STRATEGY',nameX],['RULE USED IN THIS REPORT',ruleX]]){
  pdfText(doc,text,x,60,{size:7.65,color:C.white,bold:true});
 }
 for(const {group,continued,row,name,rules,y,h,stripe} of section){
  if(group){
   fullRect(doc,11,y,275,5.35,C.sky);
   pdfText(doc,fullRuleGroups[group]+(continued?' / continued':''),14,y+3.65,
    {size:8.55,bold:true,color:C.navy});
   continue;
  }
  const baseline=y+3.25;
  const {nameColor}=fullStrategyRow(doc,row,11,y,275,h,nameX-11,stripe);
  fullSummaryBadge(doc,row,codeX,y+.45,fullCodeColumn,Math.min(4.3,h-.7));
  name.forEach((text,i)=>pdfText(doc,text,nameX,baseline+i*3.2,{
   size:fullNameSize,bold:true,color:nameColor,width:fullRuleLayout.nameWidth
  }));
  rules.forEach((line,i)=>{
   const rowY=baseline+i*3.2;
   for(const {text,x,color} of line){
    if(!color)pdfText(doc,text,ruleX+x,rowY,{size});
    else{
     doc.setFont('courier','bold');
     doc.setFontSize(size);
     doc.setTextColor(color);
     doc.text(text,ruleX+x,rowY);
    }
   }
  });
 }
 fullPageTabs(doc,report.codePages,report.codePages[index]);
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
 fullEndpointHeader(doc,endpoint,control?'HIGH-RALLY CONTROL':'PRIMARY SCENARIO','Ending-price scorecard',
  'Path scorecard  |  '+pdfPrice(report.p.spot)+' entry  |  '+paths.length+
  ' daily trajectories share the same month-'+report.months+' finish');
 fullRect(doc,11,40,275,11,control?C.goldPale:C.sky,1.2);
 for(const [label,row,x] of [['Highest average',lead,14],['Lowest average',last,91]]){
  pdfText(doc,label,x,46.7,{size:8.3,bold:true,color:C.navy});
  fullSummaryBadge(doc,row,x+29,43.15,Math.min(29,fullBadgeWidth(doc,row)));
  pdfText(doc,fullSignedMoney(row.avg),x+74,46.55,{size:8.85,bold:true,color:pdfGainColor(row.avg),align:'right',width:15});
 }
 if(hold){
  pdfText(doc,fullLabel(hold)+' '+hold.code,170,46.7,{size:8.3,color:C.gold,bold:true,width:39});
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
function fullEndpointRanking(doc,report,endpoint,section,index){
 const C=fullSummaryColors,{price,ranked,paths}=endpoint;
 fullEndpointHeader(doc,endpoint,'ENDPOINT STRATEGY RANKING','Strategy averages',
  'All '+ranked.length+' strategies ranked by equal-weight mean P&L across '+paths.length+
  ' paths to the same ending price.'+fullRowsLabel(section,ranked.length));
 pdfText(doc,'Month-'+report.months+' P&L by path',11,44,{size:11.1,bold:true});
 pdfText(doc,'First and last count path finishes, including ties. Select a path heading to view its monthly ledger.',11,50,{
  size:8.15,color:pdfTheme.muted,width:275
 });
 const fixed=[9,fullCodeColumn,67,20,17,17,10,10],pathWidth=(275-fixed.reduce((a,b)=>a+b,0))/paths.length;
 const widths=[...fixed,...paths.map(()=>pathWidth)];
 fullSummaryTableHead(doc,['#','Code','Strategy','Avg P&L','Worst','Best','First','Last',
  ...paths.map(path=>path.code)],widths,11,56);
 let x=11+fixed.reduce((a,b)=>a+b,0);
 for(const path of paths){
  fullSummaryLink(doc,x,56,pathWidth,6,path.page);
  x+=pathWidth;
 }
 const h=Math.min(4.1,122/(section.end-section.start));
 ranked.slice(section.start,section.end).forEach((row,i)=>{
  const moneyCell=v=>[pdfMoney(v,true),pdfGainColor(v),false];
  const cells=[...([row.avg,row.low,row.high].map(moneyCell)),[row.wins,C.mint,true],
   [row.lasts,pdfTheme.muted,false],...row.values.map(moneyCell)];
  cells[0][2]=true;
  fullSummaryRankedRow(doc,row,section.start+i+1,11,62+i*h,h,widths,cells);
 });
 pdfText(doc,'< Back to path scorecard',286,188.6,{
  size:7.5,color:pdfTheme.purple,bold:true,align:'right'
 });
 fullSummaryLink(doc,247,185.2,39,6,endpoint.summaryPage);
 fullPageTabs(doc,endpoint.rankingPages,endpoint.rankingPages[index],{right:244,y:188.6});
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

function fullEndpointHeader(doc,endpoint,kicker,title,subtitle){
 pdfHeader(doc,kicker,title,subtitle,endpoint.control?fullSummaryColors.gold:pdfTheme.purple);
 pdfText(doc,'ENDING NVDA PRICE',286,10,{size:7.8,color:'#dce5f1',bold:true,align:'right'});
 pdfText(doc,'US'+pdfPrice(endpoint.price),286,20,{size:17,color:'#ffffff',bold:true,align:'right'});
}

function fullPathHeader(doc,report,endpoint,path,ordinal,section){
 const {months}=report;
 const lateDrop=path.key==='lateDrop';
 const background=lateDrop?'#482137':fullSummaryColors.navy;
 const accent=lateDrop?'#d992b0':endpoint.control?'#92620c':pathStyles[path.key]?.color??pdfTheme.purple;
 fullRect(doc,0,0,297,34,background);
 fullRect(doc,0,34,297,1.1,accent);
 const nav='PATH '+path.code+'  |  '+String(ordinal).padStart(2,'0')+' OF '+String(endpoint.paths.length).padStart(2,'0')+
  (endpoint.control?'  |  RALLY CONTROL':'');
 pdfText(doc,nav,11,9,{size:8,color:'#dce5f1',bold:true,width:109});
 pdfText(doc,path.label,11,20,{size:22,color:'#ffffff',bold:true,width:110});
 pdfText(doc,months+'-month simulation  |  Unrounded wealth ranks'+fullRowsLabel(section,path.runs.length),11,28,{
  size:8.4,color:'#e2e8f0',width:111
 });
 const x=127,right=286,labelWidth=28,cellWidth=(right-x-labelWidth)/(months+1);
 const grid=lateDrop?'#63374f':'#263850';
 pdfText(doc,'SIMULATED PRICE PATH',x,9,{size:7.65,color:'#dce5f1',bold:true});
 pdfText(doc,'ENDING NVDA  US'+pdfPrice(endpoint.price),right,9,{size:9.8,color:'#ffffff',bold:true,align:'right'});
 fullRect(doc,x,12.1,right-x,7.1,grid,.8);
 fullRect(doc,x,20.4,right-x,9.2,grid,.8);
 pdfText(doc,'Trading month',x+1.8,16.8,{size:7.2,color:'#dce5f1',bold:true,width:labelWidth-3});
 pdfText(doc,'NVDA close (USD)',x+1.8,26.1,{size:7.2,color:'#ffffff',bold:true,width:labelWidth-3});
 for(let month=0;month<=months;month++){
  const cx=x+labelWidth+(month+.5)*cellWidth;
  pdfText(doc,'M'+month,cx,16.8,{size:7.2,color:'#dce5f1',align:'center',width:cellWidth-1});
  pdfText(doc,pdfPrice(path.prices[month*D]),cx,26.1,{
   size:8.4,color:month===months?'#ffe6ab':'#ffffff',bold:true,align:'center',width:cellWidth-1
  });
 }
}

function fullPathAccuDetails(record,p){
 const {spec}=record;
 if(spec.type!=='acc'&&spec.type!=='pair')return '';
 const t=record.terms??strategyTerms(spec,p);
 const prices=n=>'$'+String(n);
 const acc='ACCU K'+t.strike+'% / KO '+t.ko+'% / GM '+t.gm+'/'+t.tenor+'M';
 const dec=(strike,ko,gm,tenor)=>'DECU K'+strike+'% / KO '+ko+'% / GM '+gm+'/'+tenor+'M';
 if(spec.type==='pair'){
  const legs=acc+'  |  '+dec(t.decStrike,t.decKO,t.decGM,t.decTenor);
  return t.lookbackDays?legs+'  |  '+t.lookbackDays+'-close low/high, Decu '+t.decGain+'% over cost':legs;
 }
 const rolling=!(spec.plain||!p.rollEnabled);
 const ceiling=t.useCeiling==='on'||spec.retrace?' below '+prices(t.ceiling):'';
 const retrace=spec.retrace?', '+t.retracePct+'% dip':'';
 const roll=rolling?'Roll K'+t.rollStrike+'%'+ceiling+retrace:'No Accu roll';
 const overlay=spec.decOverlay?specs.find(item=>item.id===t.overlayPreset):null;
 const dt=overlay?strategyTerms(overlay,p):null;
 return acc+'  |  '+roll+(dt?'  |  '+dec(dt.strike,dt.ko,dt.gm,dt.tenor)+' >='+prices(t.overlayAbove):'');
}

function fullPathPage(doc,report,endpoint,path,ordinal,section,index,monthHeat){
 const {runs,stats}=path, {months,p}=report;
 const left=11,right=286,bodyWidth=right-left;
 fullPathHeader(doc,report,endpoint,path,ordinal,section);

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

 const rankWidth=7.5,codeWidth=fullCodeColumn,nameWidth=66;
 const wealthWidth=20,returnWidth=12;
 const codeX=left+rankWidth,nameX=codeX+codeWidth,monthsX=nameX+nameWidth;
 const wealthX=right-wealthWidth-returnWidth,returnX=right-returnWidth;
 const colWidth=(wealthX-monthsX)/(months+1);
 const colCenter=m=>monthsX+(m+.5)*colWidth;
 const colRight=m=>monthsX+(m+1)*colWidth-1.25;
 const top=77,bottomLimit=182;
 const rowHeight=Math.min(4.1,(bottomLimit-top)/(section.end-section.start));
 const textSize=Math.min(8.0,rowHeight*2.27);
 const tableBottom=top+(section.end-section.start)*rowHeight;
 pdfText(doc,'Rank',left+rankWidth/2,73,{size:7.3,bold:true,align:'center'});
 pdfText(doc,'Code',codeX+1.5,73,{size:7.8,bold:true});
 pdfText(doc,'Strategy',nameX+1.3,73,{size:7.8,bold:true});
 pdfText(doc,'Monthly cumulative P&L (USD)',(monthsX+wealthX)/2,67,{size:8.3,bold:true,align:'center'});
 for(let m=0;m<=months;m++)pdfText(doc,'M'+m,colCenter(m),73,{
  size:7.9,align:'center',bold:true,color:pdfTheme.muted,width:colWidth-2
 });
 pdfText(doc,'Ending wealth',returnX-1.1,73,{size:7.8,bold:true,align:'right',width:wealthWidth-2});
 pdfText(doc,'Return',right-1.3,73,{size:7.8,bold:true,align:'right'});

 runs.slice(section.start,section.end).forEach((record,i)=>{
  const y=top+i*rowHeight,textY=y+.68*rowHeight;
  const {codeColor,nameColor}=fullStrategyRow(doc,record,left,y,bodyWidth,rowHeight,nameX-left,(section.start+i)%2===0);
  const first=record.rank===runs[0].rank;
  pdfText(doc,String(record.rank).padStart(2,'0'),left+rankWidth/2,textY,{
   size:textSize,color:codeColor,bold:true,align:'center',width:rankWidth-2
  });
  pdfText(doc,record.code,codeX+1.5,textY,{
   size:Math.min(fullCodeSize,textSize),color:codeColor,bold:true,width:codeWidth-2.7
  });
  const heldCash=record.snapshot.pairShortfall!=null||record.snapshot.pairTenorMismatch;
  const label=fullLabel(record)+(heldCash?' (held cash)':'');
  const details=fullPathAccuDetails(record,p);
  pdfText(doc,label,nameX+1.3,details?y+.41*rowHeight:textY,{
   size:Math.min(fullNameSize,textSize),color:nameColor,bold:first||record.group==='core',width:nameWidth-2.7
  });
  if(details){
   pdfText(doc,details,nameX+1.3,y+.85*rowHeight,{
    size:5.25,color:nameColor,width:nameWidth-2.7
   });
   fullSummaryLink(doc,nameX,y,nameWidth,rowHeight,report.codePageById?.get(record.id));
  }
  for(let m=0;m<=months;m++){
   const value=record.snapshots[m].pnl;
   const fill=monthHeat[m][section.start+i];
   if(fill)fullRect(doc,monthsX+m*colWidth+.22,y+.16,colWidth-.44,rowHeight-.32,fill);
   pdfText(doc,pdfMoney(value,true),colRight(m),textY,{
    size:textSize,color:pdfTheme.ink,align:'right',bold:m===months,width:colWidth-2
   });
  }
  const {nav,pnl}=record.snapshot,ret=pnl/p.capital*100;
  pdfText(doc,pdfMoney(nav,false,'$'),returnX-1.1,textY,{
   size:textSize,color:nameColor,bold:first,align:'right',width:wealthWidth-2.5
  });
  pdfText(doc,pdfPercent(ret,true),right-1.3,textY,{
   size:textSize,color:pdfGainColor(ret),bold:first,align:'right',width:returnWidth-2.2
  });
 });
 pdfLine(doc,left,top,right,top,'#b3c0d2',.27);
 for(const divider of [monthsX,wealthX-colWidth,wealthX,returnX]){
  pdfLine(doc,divider,top,divider,tableBottom,'#cad4df',.16);
 }

 const notes='P&L vs US'+pdfDollars(p.capital)+
  ' includes open marks and cash interest. K = strike, GM = guaranteed months, k = thousands.';
 pdfText(doc,notes,left,187.3,{size:7.65,color:pdfTheme.muted,width:bodyWidth-79});
 pdfText(doc,pdfMonthlyHeatNote,left,192.5,{size:7.65,color:pdfTheme.muted,width:bodyWidth-88});
 pdfText(doc,'Code key',right-44,192.5,{size:8,color:pdfTheme.purple,bold:true,align:'right'});
 pdfText(doc,'Endpoint scorecard',right,192.5,{size:8,color:pdfTheme.purple,bold:true,align:'right'});
 fullSummaryLink(doc,right-62,188.9,20,4.7,report.codePages[0]);
 fullSummaryLink(doc,right-40,188.9,40,4.7,endpoint.summaryPage);
 fullPageTabs(doc,path.pages,path.pages[index],{y:187.3});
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
 if(record.group==='control')return {background:'#fff2c7',accent:fullActionTones.stock};
 if(record.family==='acc')return {background:'#eee5fa',accent:fullActionTones.acc};
 if(record.family==='dec')return {background:'#e3f3f1',accent:fullActionTones.dec};
 if(record.family==='call')return {background:'#f9eefb',accent:fullActionTones.call};
 if(record.family==='put')return {background:'#faeee8',accent:fullActionTones.put};
 if(record.family==='pair')return {background:'#f5f0fa',accent:'#594080'};
 return {background:null, accent:null};
}

function fullFooter(doc, report, caption) {
 pdfLine(doc, 11, 195, 286, 195);
 pdfText(doc, "MARKET INTEL / NVDA OPTIONS", 11, 201, {size:7.2, bold:true, color:pdfTheme.muted});
 pdfText(doc, report.dateLabel + " | " + caption, 148.5, 201, {size:7.1, align:"center", width:167, color:pdfTheme.muted});
 pdfText(doc, doc.getCurrentPageInfo().pageNumber + " / " + report.totalPages, 286, 201, {size:7.2, align:"right", color:pdfTheme.muted});
}

function fullReportCodes(p) {
 return specs.map((spec,order)=>{
  const terms=strategyTerms(spec,p);
  const family=spec.type==='acc'&&terms.mode==='overlay'?'pair':spec.type;
  return {id:spec.id,code:strategyCode(spec,p,terms),order,name:strategyName(spec,p),type:spec.type,
   group:strategyGroup(spec),family,spec,terms};
 });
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
 for (const [i,price] of fullReportFinishes.entries()) {
  progress("Simulating ending price " + pdfPrice(price) + " (" + (i+1) + " of " + fullReportFinishes.length + ").");
  await new Promise(resolve => setTimeout(resolve,0));
  const paths = pathKeys.map(key => {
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
   return {key,code:strategyPathCode(key,stats,prices.at(-1)),label:pathShapes[key].label,prices,stats,runs};
  });
  endpoints.push({price,control:price===250,paths,ranked:fullRankedSummary(codes,paths)});
 }
 const primary = endpoints.filter(endpoint => !endpoint.control).flatMap(endpoint => endpoint.paths);
 return {...date,p,months,codes,overall:fullRankedSummary(codes,primary),endpoints,
  replaySettingsId:strategyReplaySettingsId(p,months,edits),
  pathCount:endpoints.reduce((count,endpoint)=>count+endpoint.paths.length,0)};
}

function fullPaginateReport(doc,report){
 const rankings=fullTableSections(report.codes.length,fullTableCapacity);
 const ledgers=fullTableSections(report.codes.length,fullLedgerCapacity);
 const codeSections=fullCodeKeySections(doc,report);
 let page=2;
 const assign=sections=>sections.map(()=>page++);
 report.overallPages=assign(rankings);
 report.codePages=assign(codeSections);
 report.codePageById=new Map(codeSections.flatMap((section,i)=>
  section.filter(entry=>entry.row).map(({row})=>[row.id,report.codePages[i]])));
 for(const endpoint of report.endpoints){
  endpoint.summaryPage=page++;
  endpoint.rankingPages=assign(rankings);
  for(const path of endpoint.paths){
   path.pages=assign(ledgers);
   path.page=path.pages[0];
  }
 }
 report.totalPages=page-1;
 return {rankings,ledgers,codeSections};
}

function fullOutline(doc, report) {
 if(!doc.outline?.add)return;
 doc.outline.add(null,"Report overview",{pageNumber:1});
 const sections=(entry,title,pages)=>pages.forEach((page,i)=>doc.outline.add(entry,
  title+(pages.length>1?' / Part '+(i+1):''),{pageNumber:page}));
 sections(null,'Overall ranking',report.overallPages);
 sections(null,'Strategy code key',report.codePages);
 for(const endpoint of report.endpoints){
  const title=pdfPrice(endpoint.price)+" finish"+(endpoint.control?" - rally control":"");
  const entry=doc.outline.add(null,title,{pageNumber:endpoint.summaryPage});
  sections(entry,'Strategy averages',endpoint.rankingPages);
  endpoint.paths.forEach(path=>{
   const bookmark=doc.outline.add(entry,path.code+' '+path.label,{pageNumber:path.page});
   if(path.pages.length>1)sections(bookmark,'Strategy rows',path.pages);
  });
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
  const {rankings,ledgers,codeSections}=fullPaginateReport(doc,report);
  doc.setProperties({title:"NVDA Full Strategy Report - "+date.dateLabel,subject:"Simulated strategy comparisons",creator:"Market Intel NVDA Options"});
  fullCover(doc,report);
  rankings.forEach((section,i)=>{doc.addPage();fullOverall(doc,report,section,i);});
  codeSections.forEach((section,i)=>{doc.addPage();fullCodeKey(doc,report,section,i);});
  for (const endpoint of report.endpoints) {
   status.textContent="Composing PDF pages for "+pdfPrice(endpoint.price)+".";
   await new Promise(resolve => setTimeout(resolve,0));
   doc.addPage(); fullEndpointScorecard(doc,report,endpoint);
   rankings.forEach((section,i)=>{doc.addPage();fullEndpointRanking(doc,report,endpoint,section,i);});
   endpoint.paths.forEach((path,i) => {
    const monthHeat=pdfMonthlyHeat(path.runs,months);
    ledgers.forEach((section,j)=>{doc.addPage();fullPathPage(doc,report,endpoint,path,i+1,section,j,monthHeat);});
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
