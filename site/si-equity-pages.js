/* Optional A4 appendices. Private quarterly figures are rendered in the owner's browser. */
(function(root){'use strict';
const C=root.SIBetaCore||(typeof require==='function'?require('./si-beta2-core.js'):null);
const figures=root.FinancialDisplay||(typeof require==='function'?require('./financial-display.js'):null);
const currencyTools=root.SIStatementCurrency||(typeof require==='function'?require('./si-statement-currency.js'):null);
const E=C.escape,navy='#122b43',teal='#276976',muted='#526477',border='#d3dfe6';
const epsChoices=[
 ['Diluted EPS',/^(?:Diluted EPS|Diluted Earnings Per Share|Earnings Per Share.*Diluted.*)$/i],
 ['Normalized diluted EPS',/^Reported Normalized Diluted EPS$/i],
 ['Basic EPS',/^(?:Basic EPS|Basic Earnings Per Share|Earnings Per Share.*Basic.*)$/i],
 ['Normalized basic EPS',/^Reported Normalized Basic EPS$/i]
];
const choices={
 income:[
  ['Revenue',figures.revenue,true],['Gross profit',/^Gross Profit$/i],
  ['Operating income',/^(?:Total Operating Profit\/Loss|Operating Income)$/i],
  ['Net income',figures.netIncome,true]
 ],
 balance:[
  ['Cash & short-term investments',/^Cash, Cash Equivalents and Short Term Investments$/i,true],
  ['Total assets',/^Total Assets$/i],['Total liabilities',/^Total Liabilities$/i],
  ['Total equity',/^Total (?:Equity|Stockholders.? Equity)$/i,true],['Current assets',/^Total Current Assets$/i]
 ],
 cash:[
  ['Operating cash flow',/^Cash Flow from(?:\/Used in)? Operating Activities(?:, (?:Indirect|Direct))?$/i,true],
  ['Investing cash flow',/^Cash Flow from(?:\/Used in)? Investing Activities$/i],
  ['Financing cash flow',/^Cash Flow from(?:\/Used in)? Financing Activities$/i],
  ['Ending cash',/^Cash and Cash Equivalents, End of Period$/i],['Change in cash',/^Change in Cash$/i]
 ]
};
function fiscalQuarters(statements){
 let latest=-Infinity;
 for(const report of Object.values(statements||{})){
  report?.periods.forEach((label,index)=>{
   const quarter=figures.quarterIndex(label);
   if(Number.isFinite(quarter)&&report.rows.some(row=>Number.isFinite(row[2][index]))){
    latest=Math.max(latest,quarter);
   }
  });
 }
 return Number.isFinite(latest)?Array.from({length:12},(_,i)=>figures.quarterLabel(latest-11+i)):[];
}
// Reconcile the flow series with the annual report before treating a period as cumulative.
function periodLabels(report,annual,pattern,semiannual){
 const labels=new Map();
 if(!report)return labels;
 const series=report.rows.find(row=>pattern.test(row[1]))?.[2];
 const yearTotals=annual?.rows.find(row=>pattern.test(row[1]))?.[2];
 const years=new Set(report.periods.filter(label=>/^Q[1-4] /.test(label)).map(label=>label.slice(3)));
 const close=(left,right)=>Math.abs(left-right)<=Math.abs(right)*0.001;
 for(const year of years){
  if(semiannual){
   labels.set('Q2 '+year,'H1 '+year);
   labels.set('Q4 '+year,'H2 '+year);
   continue;
  }
  const [q1,q2,q3,q4]=[1,2,3,4].map(q=>series?.[report.periods.indexOf('Q'+q+' '+year)]);
  const yearTotal=yearTotals?.[annual.periods.indexOf(year)];
  if(![q1,q2,q3,q4,yearTotal].every(Number.isFinite)||yearTotal<=0||close(q1+q2+q3+q4,yearTotal))continue;
  if(close(q4,yearTotal))labels.set('Q4 '+year,'FY '+year);
  else if(q4>q3&&close(q1+q2+q4,yearTotal))labels.set('Q4 '+year,'H2 '+year);
  if(q2>q1&&close(q2+q3+q4,yearTotal))labels.set('Q2 '+year,'H1 '+year);
 }
 return labels;
}
function highlights(report,key,periods=fiscalQuarters({[key]:report}),{listingId,target,fx,annual}={}){
 if(!report||!periods.length)return null;
 const indices=periods.map(label=>report.periods.indexOf(label));
 const sourceCurrency=currencyTools.reportingCurrency(listingId,report);
 const rate=fx?.from===sourceCurrency&&fx.to===target?fx.rate:1;
 const translated=Number.isFinite(rate)&&rate>0&&fx?.from===sourceCurrency&&fx.to===target;
 const flow=key!=='balance';
 const semiannual=currencyTools.semiannualFlowPeriods.has(listingId);
 const displayedPeriods=flow?periodLabels(report,annual,key==='income'?figures.revenue:choices.cash[0][1],semiannual):new Map();
 if(listingId==='DBS SP'&&key==='income'){
  // DBS performance summaries identify these vendor Q4 totals as second-half income.
  const halfTotals={'Q4 2023':10199e6,'Q4 2024':11258e6,'Q4 2025':11263e6};
  const revenue=report.rows.find(row=>figures.revenue.test(row[1]))?.[2];
  for(const [period,total] of Object.entries(halfTotals)){
   if(revenue?.[report.periods.indexOf(period)]===total)displayedPeriods.set(period,'H2 '+period.slice(3));
  }
 }
 const comparable=!flow||!currencyTools.mixedFlowPeriods.has(listingId);
 const comparablePeriod=period=>!displayedPeriods.has(period)&&
  !displayedPeriods.has(figures.quarterLabel(figures.quarterIndex(period)-1));
 const find=pattern=>report.rows.find(row=>pattern.test(row[1])&&indices.some(index=>Number.isFinite(row[2][index])));
 const make=(label,series,{important=false,change=false,kind='amount',definition}={})=>{
  const raw=series||report.periods.map(()=>null);
  const values=indices.map(index=>Number.isFinite(raw[index])?raw[index]*(translated&&kind!=='ratio'?rate:1):null);
  const growth=change&&comparable?figures.quarterChanges(report.periods,raw):null;
  return {label,values,scale:kind==='amount'?figures.scaleFor(values):1,
   changes:change?indices.map(index=>comparablePeriod(report.periods[index])?(growth?.[index]??null):null):null,important,kind,definition};
 };
 const rows=choices[key].map(([label,pattern,important])=>{
  let match=find(pattern);
  if(!match&&label==='Cash & short-term investments'){
   label='Cash & equivalents';
   match=find(/^Cash (?:And|&) Cash Equivalents$/i);
  }
  return make(label,match?.[2],{important,change:['Revenue','Net income','Total equity'].includes(label)});
 });
 if(key==='income'){
  const revenue=find(figures.revenue),net=find(figures.netIncome);
  const margin=revenue?.[2].map((value,i)=>value>0&&Number.isFinite(net?.[2][i])?100*net[2][i]/value:null);
  const eps=epsChoices.map(([label,pattern])=>[label,find(pattern)]).find(([,row])=>row);
  const ebitda=find(/^EBITDA$/i)||find(/^Reported Normalized EBITDA$/i);
  rows.push(make('Net profit margin',margin,{kind:'ratio',important:true}),
   make(eps?.[0]||'Diluted EPS',eps?.[1]?.[2],{kind:'perShare',important:true,change:true}),
   make('EBITA',find(/^(?:EBITA|Earnings Before Interest, Taxes and Amortization)$/i)?.[2],{important:true}));
  if(ebitda)rows.push(make(ebitda[1].includes('Normalized')?'Normalized EBITDA':'EBITDA',ebitda[2]));
 }
 if(key==='cash'){
  const reported=find(/^Free Cash Flow(?:, Reported)?$/i);
  const operating=find(choices.cash[0][1]);
  const capex=find(/^(?:Capital Expenditures?(?:, Reported)?|Purchases? of Property, Plant and Equipment)$/i);
  const netPpe=find(/^Purchase\/Sale and Disposal of Property, Plant and Equipment, Net$/i);
  const derived=(spending,useNet)=>operating?.[2].map((value,i)=>{
   const cap=spending?.[2][i];
   return Number.isFinite(value)&&Number.isFinite(cap)?value+(useNet?cap:-Math.abs(cap)):null;
  });
  const capexFcf=derived(capex,false),netFcf=derived(netPpe,true);
  const useCapex=indices.some(index=>Number.isFinite(capexFcf?.[index]));
  const useNet=!reported&&!useCapex&&indices.some(index=>Number.isFinite(netFcf?.[index]));
  const fcf=reported?.[2]||(useCapex?capexFcf:useNet?netFcf:null);
  const definition=useNet?'Net PP&E cash flow includes disposals.':useCapex&&!reported?'Free cash flow = operating cash flow less reported capital spending.':null;
  rows.splice(1,0,make(useNet?'FCF (net PP&E)':'Free cash flow',fcf,{important:true,change:true,definition}));
 }
 return rows.some(row=>row.values.some(Number.isFinite))?{
  periods,displayedPeriods,rows,currency:translated?target:sourceCurrency,fiscalEnd:report.fiscalEnd,
  sourceCurrency,translation:translated?fx:null,fxMissing:!!target&&sourceCurrency!==target&&!translated,comparable
 }:null;
}
function ratings(record){
 return (record?.credit||[]).filter(r=>r.raw).map(r=>({...r,source:'Bloomberg supplied snapshot',
  date:r.asOf||null,display:r.raw+(r.status==='withdrawn'?' (withdrawn)':r.status==='not_rated'?' (not rated)':'')}));
}
function summary(rows){
 return ['S&P',"Moody's",'Fitch'].flatMap(agency=>{
  const entries=(rows||[]).filter(r=>r.agency===agency),r=entries.find(r=>/issuer/i.test(r.scope))||entries[0];
  return r?[{label:agency+' · '+(/local-currency/i.test(r.scope)?'LC issuer':/default/i.test(r.scope)?'issuer default':/issuer/i.test(r.scope)?'issuer':'senior debt'),value:r.display}]:[];
 });
}
function plan(pages,includeEquity,includeTerms=false,includeReview=false){
 return pages.flatMap(page=>[{kind:'si',page},
  ...(includeReview?[{kind:'review',page}]:[]),
  ...(includeEquity?page.shares.map(share=>({kind:'equity',page,share})):[]),
  ...(includeTerms?[{kind:'terms',page}]:[])]);
}
function paper(links=[]){
 const out=[],text=(x,y,value,size=12,color=navy,bold=false,anchor='start')=>out.push(`<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-size="${size}" fill="${color}" font-weight="${bold?700:400}" text-anchor="${anchor}">${E(value)}</text>`),
 rect=(x,y,w,h,fill,stroke=border)=>out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${fill}" stroke="${stroke}"/>`),
 line=(y)=>out.push(`<path d="M28 ${y}H772" stroke="${border}"/>`);
 const wrap=(value,max)=>String(value||'').trim().split(/\s+/).reduce((lines,word)=>{
  if(!lines.length||lines.at(-1).length+word.length+1>max)lines.push(word);else lines[lines.length-1]+=' '+word;return lines;
 },[]);
 const prose=(x,y,value,max,rows,size=12)=>{const lines=wrap(value,max);lines.slice(0,rows).forEach((s,i)=>text(x,y+i*(size+3),s+(i===rows-1&&lines.length>rows?'...':''),size,muted));};
 const fitted=(x,y,value,width,size=12,color=navy,bold=false,anchor='start')=>{
  text(x,y,value,size,color,bold,anchor);if(String(value).length*size*.56>width)out[out.length-1]=out.at(-1).replace('<text ',`<text textLength="${width}" lengthAdjust="spacingAndGlyphs" `);
 };
 const heading=(y,number,title)=>{rect(28,y-17,23,23,teal,teal);text(39.5,y,number,12,'#fff',true,'middle');text(61,y,title,14,navy,true);};
 const link=(x,y,label,url)=>{if(!/^https:\/\//.test(url||''))return;const width=Math.min(720,label.length*6);
  out.push(`<a href="${E(url)}" target="_blank" rel="noopener noreferrer">`);text(x,y,label,10,teal,true);out.push('</a>');
  links.push({left:x,top:y-11,right:x+width,bottom:y+3,url});};
 return {out,text,rect,line,prose,fitted,heading,link,wrap};
}
const positive=value=>Number.isFinite(value)&&value>0;
function priceReview(data){
 const daily=data.daily||[];
 const last=daily.at(-1),quote=data.historyQuote;
 const latest=positive(quote?.close)&&quote.date&&(!last||quote.date>last[0])?[quote.date,quote.close]:last;
 if(!latest)return {latest:null,high:null};
 const from=C.yearsBefore(latest[0],1);
 if(!daily.length||daily[0][0]>from)return {latest,high:null};
 // Use the most recent date when the same closing high was reached more than once.
 const high=daily.reduce((best,point)=>{
  if(point[0]<from||point[0]>latest[0])return best;
  return point[1]>best[1]||point[1]===best[1]&&point[0]>best[0]?point:best;
 },latest);
 return {latest,high};
}
const incomeReview=[
 ['Revenue',figures.revenue,/^(?:Revenue \/ Total Income|Total Revenue, as Reported)$/i],
 ['Operating / business revenue',/^Operating Revenue$/i,/^Business Revenue$/i],
 ['Operating profit',/^(?:Total Operating Profit\/Loss|Operating Income|Operating Profit(?:\/Loss)?)$/i],
 ['EBITA',/^(?:EBITA|Earnings Before Interest, Taxes,? and Amortization)$/i],
 ['Net profit',/^(?:Net Income Attributable to Parent|Net Income after Non-Controlling\/Minority Interests)$/i,figures.netIncome]
];
const balanceReview=[
 ['Cash & equivalents',/^Cash and Cash Equivalents$/i],
 ['Cash & short-term investments',/^Cash, Cash Equivalents and Short Term Investments$/i],
 ['Total assets',/^Total Assets$/i],
 ['Total liabilities',/^Total Liabilities$/i],
 ['Total equity',/^Total (?:Equity|Stockholders[’']? Equity)$/i],
 ['Total debt',/^Total Debt$/i]
];
function statementValue(report,period,patterns){
 const index=report.periods.indexOf(period);
 for(const pattern of patterns){
  const match=report.rows.find(([,label,series])=>pattern.test(label)&&Number.isFinite(series[index]));
  if(match)return match[2][index];
 }
 return null;
}
function completeTrailingOperatingRevenue(report,quarter,id,revenue,patterns){
 if(!Number.isFinite(revenue)||!quarter||currencyTools.mixedFlowPeriods.has(id)||currencyTools.semiannualFlowPeriods.has(id))return null;
 const start=figures.quarterIndex(quarter)-3;
 const quarters=Array.from({length:4},(_,i)=>figures.quarterLabel(start+i));
 const reported=quarters.map(label=>statementValue(report,label,incomeReview[0].slice(1)));
 const operating=patterns.map(pattern=>quarters.map(label=>statementValue(report,label,[pattern])))
  .find(values=>values.every(Number.isFinite));
 if(!reported.every(Number.isFinite)||!operating)return null;
 const sum=values=>values.reduce((total,value)=>total+value,0);
 return Math.abs(sum(reported)-revenue)<=Math.max(1,Math.abs(revenue)*0.0001)?sum(operating):null;
}
function reviewStatement(info,kind,fields){
 const company=info?.company;
 const periodOrder=period=>/^\d{4}$/.test(period)?Number(period)*4+3:figures.quarterIndex(period);
 const dated=report=>report?.periods.filter(period=>period!=='TTM').sort((a,b)=>periodOrder(b)-periodOrder(a))||[];
 const read=(report,period)=>{
  const values=fields.map(([, ...patterns])=>statementValue(report,period,patterns));
  if(!values.some(Number.isFinite))return null;
  const filing=report.normalizedCurrency?company.coreQuarter:null;
  const trailingQuarter=period==='TTM'&&dated(report).find(label=>Number.isFinite(figures.quarterIndex(label)));
  if(kind==='income'&&values[1]===null&&trailingQuarter){
   values[1]=completeTrailingOperatingRevenue(report,trailingQuarter,info.id,values[0],fields[1].slice(1));
  }
  const caption=period==='TTM'?(trailingQuarter?'TTM to '+(trailingQuarter===filing?.period&&filing.ended?filing.ended:trailingQuarter):'Reported TTM'):
   /^\d{4}$/.test(period)?'FY '+period:period===filing?.period&&filing.ended?filing.ended:period;
  return {values,caption,currency:currencyTools.reportingCurrency(info.id,report)};
 };
 const quarterly=company?.quarterly?.[kind],annual=company?.statements?.[kind];
 const trailing=report=>report?.periods.includes('TTM')?read(report,'TTM'):null;
 const latest=report=>{
  for(const period of dated(report)){
   const statement=read(report,period);
   if(statement)return statement;
  }
  return null;
 };
 return kind==='income'?trailing(quarterly)||trailing(annual)||latest(annual):latest(quarterly)||latest(annual);
}
const compactAmount=value=>Number.isFinite(value)?Math.abs(value)>=1e9?figures.number(value/1e9,2)+'bn':
 figures.number(value/1e6,1)+'m':'—';
const change=(target,base)=>positive(base)&&positive(target)?figures.changeText(figures.percentChange(target,base)):'—';
function reviewSvg(page,data,number,total,{links=[]}={}){
 const {out,text,rect,line,fitted,link}=paper(links);
 const columns=page.shares.map(share=>{
  const stock=data[share.symbol]||{},prices=priceReview(stock),ref=C.reference(page,share,stock);
  const metrics=stock.metrics?.currency===stock.currency?stock.metrics:null;
  return {share,stock,prices,ref,metrics,
   income:reviewStatement(stock.fundamentals,'income',incomeReview),
   balance:reviewStatement(stock.fundamentals,'balance',balanceReview)};
 });
 const width=564/columns.length;
 const edge=i=>765-(columns.length-i-1)*width;
 const section=(y,title)=>{rect(28,y-16,744,22,'#eaf2f5','#eaf2f5');text(38,y,title,13,navy,true);};
 const row=(y,label,cell,{shade=false,ink=navy,size=11}={})=>{
  if(shade)rect(28,y-10,744,14,'#f4f8fa','#f4f8fa');
  fitted(38,y,label,162,size,ink,true);
  columns.forEach((column,i)=>fitted(edge(i),y,cell(column),width-10,size,ink,false,'end'));
 };
 const price=value=>figures.quote(value);
 const at=point=>point?`${price(point[1])} · ${point[0]}`:'—';
 const distinct=(price,high,latest)=>[change(price,high?.[1]),change(price,latest?.[1])].join(' / ');
 const barrier=(column,pct)=>{
  const {ref,prices}=column;
  if(!positive(ref.value)||!positive(pct))return '—';
  const level=ref.value*pct/100;
  return `${price(level)}  ·  ${distinct(level,prices.high,prices.latest)}`;
 };
 const final=C.finalKO(page);
 const levels=[['Initial KO',page.ko,'ko'],['Final KO',final,'ko'],['KI',page.ki,'ki'],['Strike',page.strike,'strike']];
 const monthly=page.tenorUnit==='months'&&Number.isInteger(page.months)&&positive(final);
 const schedule=!monthly?[]:page.months<=12?Array.from({length:page.months},(_,i)=>i+1):
  [1,2,3,4,5,null,page.months-4,page.months-3,page.months-2,page.months-1,page.months];
 const multiples=(metrics,target)=>{
  if(!positive(target)||!positive(metrics?.price))return '—';
  const ratio=target/metrics.price;
  const values=[metrics.pe,metrics.pb,metrics.marketCapUsdBillions];
  if(!values.some(positive))return '—';
  return values.map((value,i)=>positive(value)?figures.number(value*ratio,2)+(i===2?'bn':'×'):'—').join(' / ');
 };
 out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${C.W}" height="${C.H}" viewBox="0 0 ${C.W} ${C.H}" role="img" aria-label="Page 2 · Price, barriers &amp; financials">`);
 rect(0,0,C.W,C.H,'#fff','#fff');
 text(28,37,'SI BETA 2',14,teal,true);
 text(772,37,`MARKET INTEL / ${number} OF ${total}`,11,muted,true,'end');
 text(28,70,'Page 2 · Price, barriers & financials',24,navy,true);
 if(page.source?.reference)text(772,70,`${page.source.reference} · Rounded terms`,10,muted,false,'end');
 section(111,'Past 12 months · daily closes');
 row(141,'Share / quote currency',({share,stock})=>[share.symbol,stock.currency].filter(Boolean).join(' · '),{ink:teal});
 row(163,'Highest close & date',({prices})=>at(prices.high),{shade:true});
 row(185,'Latest close & date',({prices})=>at(prices.latest));
 row(207,'Change from high',({prices})=>prices.high?
  `${price(prices.latest[1]-prices.high[1])}  ·  ${change(prices.latest[1],prices.high[1])}`:'—',{shade:true});
 row(229,'Daily close source',({stock,prices})=>prices.latest?stock.provider||'Shared historical price feed':'—',{ink:muted,size:10});
 section(263,'KO, KI & strike · price / % from high / % from latest');
 const step=page.step==null?'Monthly step-down —':page.step===0?'Monthly step-down 0 pp · Fixed KO':
  `Monthly step-down ${C.fmt(page.step,4)} pp from month ${page.firstStep}`;
 text(28,289,`${step}  ·  KI observation ${page.kiType||'Unconfirmed'}`,11,muted);
 row(312,'Reference price & date',({ref})=>[price(ref.value),ref.value!=null&&ref.date].filter(Boolean).join(' · '));
 row(329,'Reference price basis',({ref})=>ref.basis,{ink:muted,size:10});
 levels.forEach(([label,value,key],i)=>row(352+i*17,`${label} · ${C.pct(value)}`,column=>barrier(column,value),{shade:i%2===0,ink:C.barrierInk[key]}));
 section(435,'Monthly KO schedule · price / % from high / % from latest');
 if(!monthly)text(38,459,'A monthly schedule requires a monthly tenor and a supplied step-down.',11,muted);
 if(schedule.includes(null))text(38,454,'Selected months shown. Subtract the step-down for each month from the first step month onward.',10,muted);
 const scheduleTop=schedule.includes(null)?471:460;
 schedule.forEach((month,i)=>{
  const y=scheduleTop+i*13;
  if(month===null){text(38,y,'…',11,muted);return;}
  const ko=C.finalKO({...page,months:month});
  row(y,`Month ${month} · ${C.pct(ko)}`,column=>barrier(column,ko),{shade:i%2===0,ink:C.barrierInk.ko,size:10.5});
 });
 const valuationY=monthly?scheduleTop+(schedule.length-1)*13+35:492;
 section(valuationY,'Theoretical forward P/E / P/B / market cap (USD)');
 text(28,valuationY+22,'Each scenario scales the BOS snapshot by scenario price ÷ BOS price, holding earnings, book value, share count and FX fixed.',10,muted);
 row(valuationY+40,'BOS price & date',({metrics})=>positive(metrics?.price)?at([metrics.priceAsOf||'—',metrics.price]):'—');
 row(valuationY+54,'BOS market cap (USD)',({metrics})=>positive(metrics?.marketCapUsdBillions)?
  figures.number(metrics.marketCapUsdBillions,2)+'bn':'—',{shade:true});
 const cases=[
  ['At latest close',({prices})=>prices.latest?.[1]],
  ['At 12-month high',({prices})=>prices.high?.[1]],
  ...levels.map(([label,pct])=>['At '+label,({ref})=>positive(ref.value)&&positive(pct)?ref.value*pct/100:null])
 ];
 cases.forEach(([label,target],i)=>row(valuationY+68+i*14,label,column=>multiples(column.metrics,target(column)),{shade:i%2===1}));
 const incomeY=valuationY+170;
 for(const [key,title,fields,y] of [['income','Income statement',incomeReview,incomeY],['balance','Balance sheet',balanceReview,incomeY+116]]){
  section(y,title);
  row(y+25,'Reporting period / currency',column=>column[key]?`${column[key].caption} · ${column[key].currency}`:'—',{ink:teal,size:10.5});
  fields.forEach(([label],i)=>row(y+40+i*13,label,column=>compactAmount(column[key]?.values[i]),{shade:i%2===0,size:10.5}));
 }
 const footer=incomeY+238;
 line(footer);
 text(28,footer+16,'— = unavailable · pp = percentage points · bn = billions · m = millions · EBITA appears when reported.',10,muted);
 text(28,footer+31,'Latest means the most recent saved daily close. Percentages show the signed move to each level.',10,muted);
 columns.forEach(({stock,metrics},i)=>{
  const left=edge(i)-width+10;
  link(left,footer+48,'Statements',stock.fundamentals?.statementsUrl);
  if(metrics)link(left+62,footer+48,'BOS',stock.metricsUrl);
 });
 out.push('</svg>');return out.join('');
}
function svg(share,data={},page=2,total=2,{showWatermarks=true,links=[],source=''}={}){
 const {out,text,rect,line,prose,fitted,heading,link}=paper(links);
 const info=data.fundamentals,company=info?.company,brief=info?.research,credit=data.creditRatings||[],bosCredit=data.creditReports||[];
 out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${C.W}" height="${C.H}" viewBox="0 0 ${C.W} ${C.H}" role="img" aria-label="${E(share.symbol)} equity research and three financial statements">`);
 rect(0,0,C.W,C.H,'#fff','#fff');
 const logo=typeof data.logo==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(data.logo)?data.logo:'';
 if(showWatermarks&&logo)out.push(`<image class="si-equity-watermark" x="170" y="430" width="460" height="460" href="${logo}" opacity="0.045" preserveAspectRatio="xMidYMid meet"/>`);
 text(28,38,'FOR REFERENCE ONLY',17,navy,true);text(772,37,`MARKET INTEL / ${page} OF ${total}`,11,muted,true,'end');
 text(28,58,'Equity research and financial highlights. Historical information; estimates are not actual results.',10,muted);
 rect(28,75,744,35,navy,navy);text(42,98,'Company research & financials',18,'#fff',true);
 if(logo)out.push(`<image x="28" y="123" width="40" height="40" href="${logo}" preserveAspectRatio="xMidYMid meet"/>`);
 fitted(logo?80:28,143,share.name||data.name||share.symbol,logo?565:620,19,navy,true);
 text(772,143,share.symbol,14,teal,true,'end');text(28,180,source?`Underlying of ${source}`:'SI underlying',10,teal,true);
 prose(28,198,share.description||data.description||'Company description unavailable.',112,2,11);
 const card=(x,number,title)=>{
  rect(x,225,365,192,'#fff');
  rect(x,225,365,31,'#eaf2f5');
  rect(x+10,231,18,18,teal,teal);
  text(x+19,244,number,10,'#fff',true,'middle');
  text(x+37,245,title,13,navy,true);
 };
 card(28,'1','Equity research');
 const research=data.metrics,call=research?.rating||brief?.rating||'Unavailable',provider=research?.researchProvider||brief?.provider||'BOS research';
 const currentTarget=Number.isFinite(research?.fairValueOrTargetPrice)?research:null;
 fitted(40,273,`${provider} · ${call}${data.metricsDate?' · '+data.metricsDate:brief?.date?' · '+brief.date:''}`,340,11.7,navy,true);
 const target=currentTarget?`${research.fairValueOrTargetKind==='fair_value'?'Fair value':'Target'}: ${research.currency} ${C.fmt(research.fairValueOrTargetPrice,4)}`:
  brief?.target?`Report fair value / target: ${brief.target.currency} ${brief.target.value}${brief.target.date?' · '+brief.target.date:''}`:'Fair value / target unavailable.';
 fitted(40,292,target,340,11.7,teal,true);
 if(brief?.outlookDate||brief?.date)text(40,309,'Research summary · '+(brief.outlookDate||brief.date),10,muted,true);
 prose(40,325,brief?.outlook||'A matched equity research summary is unavailable.',58,4,10.5);
 if(brief?.guidance)prose(40,382,'Guidance: '+brief.guidance,63,1,10);
 const researchUrl=root.CompanyFundamentals?.researchLink?.(brief)||research?.researchReportUrl;
 link(40,402,'Open full equity research',researchUrl);

 card(407,'2','Credit research');
 if(credit.length){
  text(419,270,'Agency / rating scope',9.5,muted,true);
  text(760,270,'Grade',9.5,muted,true,'end');
  credit.slice(0,5).forEach((r,i)=>{
   const y=287+i*14;
   fitted(419,y,r.agency+' · '+r.scope,245,10.5);
   fitted(760,y,r.display,86,10.5,navy,true,'end');
  });
  text(419,361,'Bloomberg snapshot · rating observation dates unavailable',9.5,muted);
  if(data.creditOutlook)fitted(419,376,'S&P outlook: '+data.creditOutlook,337,9.5,muted);
 }else{
  prose(419,276,'No agency rating supplied for this listing.',60,2,11);
 }
 const bos=bosCredit.find(r=>r.ratings_as_reported);
 if(bos)prose(419,394,`BOS · ${bos.report_date} · ${bos.ratings_as_reported}`,65,2,9);
 const quarters=fiscalQuarters(company?.quarterly);
 const displayCurrency=currencyTools.tradingCurrency(data.currency||data.moaCurrency);
 const definitions=new Set(),translations=new Set(),unconverted=new Set();
 let mixed=false,halfYear=false;
 for(const [section,key,title,top] of [[3,'income','Income statement',452],[4,'balance','Balance sheet',690],[5,'cash','Cash flow',844]]){
  const report=company?.quarterly?.[key];
  const from=currencyTools.reportingCurrency(info?.id,report);
  const table=highlights(report,key,quarters,{listingId:info?.id,target:displayCurrency,fx:data.statementFx?.[from],annual:company?.statements?.[key]});
  heading(top,String(section),title);
  if(!table){
   text(28,top+29,report?'No selected figures in this range.':'Quarterly statement unavailable for this listing.',12,muted);
   continue;
  }
  if(table.fiscalEnd)text(772,top,'Fiscal year end '+table.fiscalEnd,10,muted,false,'end');
  if(table.translation){
   const {from,to,rate,date}=table.translation;
   const quote=rate<1?C.fmt(1/rate,4)+' '+from+' = 1 '+to:'1 '+from+' = '+C.fmt(rate,4)+' '+to;
   translations.add('FRED H.10 display FX '+date+' · '+quote+' · One rate for all periods');
  }
  if(table.fxMissing)unconverted.add(table.sourceCurrency);
  if(!table.comparable)mixed=true;
  if(table.periods.some(period=>table.displayedPeriods.has(period)))halfYear=true;
  const y0=top+10,cellWidth=46,first=218;
  const columns=table.periods.map((period,index)=>({period,index})).reverse();
  const years=new Map();
  columns.forEach(({period},i)=>{
   const year=period.slice(-4),group=years.get(year)||{start:i,count:0};
   group.count++;years.set(year,group);
  });
  rect(28,y0,744,32,'#eaf2f5');
  text(38,y0+25,table.currency,11,teal,true);
  text(207,y0+25,'Unit',10,muted,true,'end');
  for(const [year,group] of years){
   const x=first+cellWidth*(group.start+group.count/2);
   text(x,y0+12,year,10.8,navy,true,'middle');
  }
  columns.forEach(({period},i)=>{
   const label=table.displayedPeriods.get(period)||period;
   out.push(`<g data-period="${E(period)}">`);
   text(first+cellWidth*(i+.5),y0+26,label.split(' ')[0],10,label===period?navy:'#805526',true,'middle');
   out.push('</g>');
  });
  const rows=table.rows.flatMap(row=>row.changes?
   [row,{label:'QoQ change',values:row.changes,kind:'change'}]:[row]);
  let y=y0+46;
  for(const row of rows){
   const change=row.kind==='change';
   if(row.definition)definitions.add(row.definition);
   if(row.important)rect(28,y-10,744,13,'#eef6f7','#eef6f7');
   else if(change)rect(28,y-10,744,13,'#f7f9fb','#f7f9fb');
   fitted(change?50:38,y,row.label,154,11,row.important?teal:change?muted:navy,row.important);
   const unit=row.kind==='amount'?figures.unit(row.scale):row.kind==='perShare'?'per share':'%';
   if(change||row.values.some(Number.isFinite))text(207,y,unit,9.5,muted,false,'end');
   columns.forEach(({index},j)=>{
    const value=row.values[index];
    const color=value===null?muted:change?(value>0?'#226247':value<0?'#a03543':muted):row.important?teal:navy;
    const formatted=change?figures.changeText(value):row.kind==='ratio'&&Number.isFinite(value)?
     figures.number(value,1)+'%':figures.amount(value,row.scale);
    fitted(first+cellWidth*(j+1)-5,y,formatted,cellWidth-6,11,color,row.important||change,'end');
   });
   y+=13.7;
   if(change)y+=6.3; // Blank spacer before the next financial row.
  }
  for(const {start} of years.values()){
   if(start===0)continue;
   const x=first+cellWidth*start;
   out.push(`<path class="si-fiscal-year-divider" d="M${x} ${y0}V${y-9}" stroke="#a8bec7" stroke-width="1"/>`);
  }
 }
 line(1003);
 const captured=company?.quarterlyCapturedAt,core=company?.coreQuarter;
 const hasFiling=core?.kind&&core.kind!=='Morningstar';
 const statementSource=hasFiling
  ? core.periodLabel+' · '+core.kind+' · Morningstar statement history'
  : 'Morningstar · As Originally Reported'+(captured?' · captured '+captured:'');
 fitted(28,1019,statementSource,744,10,muted);
 const footnotes=quarters.length?[
  `12 fiscal periods · ${quarters[0]} to ${quarters.at(-1)} · M = millions · '000 = thousands · — = unavailable`,
  'QoQ = change ÷ absolute prior quarter, before FX. Net profit margin = net income ÷ revenue.',
  [...definitions, ...(mixed||halfYear?['Flow QoQ skips mixed periods. H1/H2 = half-year; FY = full year.']:[])].join(' '),
  unconverted.size?`FX unavailable for ${[...unconverted].join(', ')} to ${displayCurrency}. Amounts shown in reporting currency.`:'',
  ...translations
 ]:['Public quarterly financials are unavailable for this listing.'];
 footnotes.filter(Boolean).forEach((note,i)=>fitted(28,1034+14*i,note,744,10,muted));
 if(hasFiling)link(28,1108,'Latest '+core.kind+' source',core.source);
 else link(28,1108,'Full Morningstar financial statements',info?.financialsUrl);
 if(hasFiling)link(630,1108,'Morningstar history',info?.financialsUrl);
 link(255,1108,'Stocks BETA 2 statements',info?.statementsUrl);
 if(bos)link(445,1108,'BOS credit source · '+bos.report_date,bos.source_pdf);
 out.push('</svg>');return out.join('');
}
function payoffExamples(page){
 const terms=C.payoffTerms(page.payoffTerms),notional=10000;
 const money=value=>`${page.currency} ${C.fmt(value,2)}`;
 const monthlyTenor=page.tenorUnit==='months'&&Number.isInteger(page.months)&&page.months>0;
 const early=monthlyTenor&&page.months>1?Math.min(3,page.months-1):null;
 const standard=!page.source?.bonusEnhanced;
 const coupon=(elapsed,maturity=false)=>{
  if(!standard)return 'Check the coupon and bonus clauses.';
  if(!elapsed||!Number.isFinite(page.coupon))return 'Check coupon amount and timing.';
  let amount=null;
  if(page.couponBasis==='per_annum')amount=notional*page.coupon/100*elapsed/12;
  if(page.couponBasis==='per_month')amount=notional*page.coupon/100*elapsed;
  if(maturity&&page.couponBasis==='total')amount=notional*page.coupon/100;
  return amount===null?'Check coupon amount and timing.':
   money(amount)+(maturity?' over the term.':` through month ${elapsed}; then stops.`);
 };
 const strike=page.strike,ki=page.ki;
 const stress=Number.isFinite(strike)&&strike>0&&Number.isFinite(ki)&&ki>0?
  Math.floor(Math.min(60,0.9*strike,0.9*ki)*100)/100:null;
 const fallback=[
  {condition:early?`Month ${early}, if eligible and the KO test is met.`:
   'KO on an eligible date before maturity, if one exists.',
   coupon:coupon(early),principal:`Par returned: ${money(notional)}.`},
  {condition:'Reaches maturity without a qualifying KI event.',
   coupon:coupon(monthlyTenor?page.months:null,true),principal:`Par returned: ${money(notional)}.`},
  {condition:stress===null?'KI occurs and the worst share ends below strike.':
   `KI occurs; worst share finishes at ${C.pct(stress)} of initial, below strike.`,
   coupon:coupon(monthlyTenor?page.months:null,true),
   principal:stress!==null&&standard?`Cash equivalent ${money(notional*stress/strike)} (${C.pct(100*(1-stress/strike))} principal loss). Share delivery may apply.`:
    'Principal may fall below par. Check the cash or share settlement rule.'}
 ];
 const examples=C.payoffCases.map(([key,title],i)=>{
  const saved=terms.source?terms.cases[key]:{};
  const useIssuer=(saved.coupon||saved.principal);
  const condition=i===0&&useIssuer?'Early redemption on an eligible observation date.':fallback[i].condition;
  const result={title,condition};
  for(const field of C.payoffFields){
   result[field]={confirmed:!!saved[field],text:saved[field]||fallback[i][field]};
  }
  return result;
 });
 return {examples,notional:money(notional),source:terms.source,cashExample:stress!==null&&standard&&!examples[2].principal.confirmed,
  assumedAnnual:page.source?.couponAssumed===true&&page.couponBasis==='per_annum'};
}
function termsSvg(page,data={},number,total){
 const {out,text,rect,line,prose,fitted,heading,wrap}=paper();
 const shareLabels=page.shares.map(share=>share.symbol).join(' + ');
 out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${C.W}" height="${C.H}" viewBox="0 0 ${C.W} ${C.H}" role="img" aria-label="SI terms and KO schedule">`);
 rect(0,0,C.W,C.H,'#fff','#fff');
 text(28,38,'FOR REFERENCE ONLY',17,navy,true);
 text(772,37,`MARKET INTEL / ${number} OF ${total}`,11,muted,true,'end');
 text(28,58,'Reference levels and three examples of how coupon and principal may be paid.',10,muted);
 rect(28,75,744,35,navy,navy);text(42,98,'SI terms & KO schedule',18,'#fff',true);
 fitted(28,140,shareLabels,550,19,navy,true);
 if(page.source?.reference)text(772,139,page.source.reference,12,teal,true,'end');
 const basis={per_annum:' p.a.',per_month:' per month',total:' total'}[page.couponBasis]||' · basis unconfirmed';
 text(28,169,`${page.currency}  ·  ${page.months} ${page.tenorUnit==='months'?'months':'(tenor unit unconfirmed)'}  ·  Coupon ${C.pct(page.coupon)}${basis}`,13,teal,true);
 if(page.issuer)fitted(28,190,'Issuer '+page.issuer,740,11,muted);
 heading(209,'1','Initial price levels');
 const referenceRows=page.shares.map(share=>{
  const stock=data[share.symbol]||{},ref=C.reference(page,share,stock);
  return {share,stock,ref,levels:C.levels(page,ref.value)};
 });
 const ends=[410,526,641,757],ink=[navy,C.barrierInk.ko,C.barrierInk.ki,C.barrierInk.strike];
 rect(28,220,744,22,'#eaf2f5');
 text(39,235,'Share / price basis',11,navy,true);
 ['Reference','Initial KO','KI','Strike'].forEach((label,i)=>text(ends[i],235,label,11,ink[i],true,'end'));
 referenceRows.forEach(({share,stock,ref,levels},i)=>{
  const y=257+i*26;
  if(i%2===0)rect(28,y-11,744,26,'#f4f8fa','#f4f8fa');
  text(39,y,share.symbol+(stock.currency?' · '+stock.currency:''),12,teal,true);
  text(39,y+11,[ref.basis,ref.date].filter(Boolean).join(' · '),9.5,muted);
  [ref.value,levels.ko,levels.ki,levels.strike].forEach((value,j)=>text(ends[j],y,C.fmt(value,4),12,value===null?muted:ink[j],true,'end'));
 });
 heading(374,'2','Monthly knock-out levels');
 const final=C.finalKO(page);
 const scheduleAvailable=Number.isInteger(page.months)&&page.months>=1&&page.tenorUnit==='months'
  &&final!==null&&final>0;
 if(scheduleAvailable){
  const stepText=page.step>0?`KO steps down by ${C.fmt(page.step,4)} percentage points from month ${page.firstStep}.`:'KO is fixed across the entered tenor.';
  text(28,397,stepText+(page.months>12?' First and final months shown.':''),11,muted);
  const right=referenceRows.map((_,i)=>757-(referenceRows.length-1-i)*140);
  rect(28,408,744,22,'#eaf2f5');
  text(39,423,'Month',11,navy,true);text(185,423,'KO %',11,C.barrierInk.ko,true,'end');
  referenceRows.forEach(({share,stock},i)=>fitted(right[i],423,share.symbol+(stock.currency?' · '+stock.currency:''),134,11,navy,true,'end'));
  const months=page.months<=12?Array.from({length:page.months},(_,i)=>i+1):
   [1,2,3,4,5,null,page.months-4,page.months-3,page.months-2,page.months-1,page.months];
  months.forEach((month,index)=>{
   const y=445+index*15;
   if(month===null){text(39,y,'…',11,muted);return;}
   const ko=C.finalKO({...page,months:month});
   if(month%2||month===page.months)rect(28,y-11,744,15,month===page.months?'#eaf2f5':'#f4f8fa','#fff');
   text(39,y,month,11);text(185,y,C.pct(ko),11,C.barrierInk.ko,true,'end');
   referenceRows.forEach(({ref},i)=>{
    const value=Number.isFinite(ref.value)?ref.value*ko/100:null;
    text(right[i],y,C.fmt(value,4),11,value===null?muted:C.barrierInk.ko,true,'end');
   });
  });
 }else{
  text(28,411,'A monthly schedule needs a confirmed monthly tenor and a supplied step-down.',11,muted);
  text(28,433,`Entered initial KO ${C.pct(page.ko)} · Final KO ${C.pct(final)}`,11,C.barrierInk.ko,true);
 }
 heading(655,'3','Payoff examples');
 const {examples,notional,source,cashExample,assumedAnnual}=payoffExamples(page);
 text(28,678,`Illustrative notional ${notional} · Each amount or clause is labelled below.`,11,muted);
 rect(28,691,744,22,'#eaf2f5');
 text(40,706,'Scenario',11,navy,true);
 text(268,706,'Coupon',11,navy,true);
 text(520,706,'Principal',11,navy,true);
 examples.forEach((example,i)=>{
  const y=718+i*78;
  rect(28,y,744,73,i%2?'#fff':'#f4f8fa',border);
  text(40,y+18,example.title,12,navy,true);
  prose(40,y+35,example.condition,37,3,10.3);
  for(const [field,x] of [['coupon',268],['principal',520]]){
   const cell=example[field];
   text(x,y+18,cell.confirmed?'Issuer clause entered':'Illustrative',10,cell.confirmed?teal:muted,true);
   const lines=wrap(cell.text,40);
   const spacing=lines.length>3?10:13.8,size=lines.length>3?9.6:10.8;
   lines.forEach((label,index)=>fitted(x,y+34+index*spacing,label,230,size,navy));
  }
 });
 line(962);
 let footer=980;
 if(source&&examples.some(example=>example.coupon.confirmed||example.principal.confirmed)){
  fitted(28,footer,'Final term sheet reference: '+source,744,10.5,teal,true);
  footer+=17;
 }
 if(examples.some(example=>!example.coupon.confirmed)){
  text(28,footer,'Coupon illustration assumes every scheduled coupon is earned. For p.a. rates, it uses months ÷ 12.',10.5,muted);
  footer+=16;
  if(assumedAnnual){
   text(28,footer,'The archived reference assumes a p.a. coupon basis.',10.5,muted);
   footer+=16;
  }
 }
 if(cashExample){
  text(28,footer,'Cash illustration after KI = notional × final price ÷ strike. Recovery to strike can change the outcome.',10.5,muted);
  footer+=16;
 }
 text(28,footer,'Issuer terms determine eligible observation dates, coupon conditions and cash or share settlement.',10.5,muted);
 footer+=16;
 fitted(28,footer,`Entered KI observation: ${page.kiType||'Unconfirmed'} · Share levels use local quote currency.`,744,10.5,muted);
 if(page.notes)prose(28,footer+16,'Note: '+page.notes,115,2,10);
 out.push('</svg>');return out.join('');
}
const api={fiscalQuarters,highlights,ratings,summary,plan,svg,payoffExamples,termsSvg,reviewSvg};root.SIEquityPages=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
