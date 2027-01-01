/* Filing-backed quarterly series for the SI landscape portfolio pages. */
(function (root) {
 'use strict';
 const C=root.SIBetaCore;
 const fxTools=root.SIStatementCurrency;
 const requests=new Map();
 const usdListing={NVDA:['USD',1],GOOGL:['USD',1],TSM:['TWD',5],ASML:['EUR',1],BABA:['CNY',8]};
 // Exact quarterly GAAP results checked against the issuer release / SEC exhibit.
 // A Q4 annual filing can omit the standalone quarterly EPS. For ASML Q3 2026
 // the archived 383.5 field is a share-count entry, not diluted EPS.
 const verified={
  NVDA:{
   // Restated comparative, adjusted for the June 2024 ten-for-one split.
   '2024-04-28':[0.60,'2024-05-22','https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-first-quarter-fiscal-2026'],
   '2025-01-26':[0.89,'2025-02-26','https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-fourth-quarter-and-fiscal-2025'],
   '2026-01-25':[1.76,'2026-02-25','https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-fourth-quarter-and-fiscal-2026']
  },
  TSM:{
   '2024-12-31':[14.45,'2025-01-16','https://pr.tsmc.com/english/news/3201'],
   '2025-12-31':[19.50,'2026-01-15','https://pr.tsmc.com/english/news/3281']
  },
  GOOGL:{
   '2024-03-31':[1.89],'2024-06-30':[1.89],'2024-09-30':[2.12],'2024-12-31':[2.15],
   '2025-03-31':[2.81],'2025-06-30':[2.31],'2025-09-30':[2.87],
   '2025-12-31':[2.82,'2026-02-04','https://s206.q4cdn.com/479360582/files/doc_financials/2025/q4/2025q4-alphabet-earnings-release.pdf',12228000000],
   '2026-03-31':[5.11],'2026-06-30':[9.11,'2026-07-23','https://www.sec.gov/Archives/edgar/data/1652044/000165204426000066/googexhibit991q22026.htm'],
   '2026-09-30':[2.12,'2026-10-28','https://www.sec.gov/Archives/edgar/data/1652044/000165204426000080/googexhibit991q32026.htm']
  },
  ASML:{
   '2024-12-31':[6.84],'2025-12-31':[7.34],
   '2026-09-27':[12.93,'2026-10-14','https://www.sec.gov/Archives/edgar/data/937966/000162828026065813/a2026_10x14xpresentation.htm']
  },
  BABA:{
   '2025-03-31':[0.65,'2025-05-15'],
   '2026-03-31':[1.30,'2026-05-13','https://data.alibabagroup.com/ecms-files/1532295521/5b1cb883-8d00-4237-a148-6631cc12a5d2/Alibaba%20Group%20Announces%20March%20Quarter%202026%20and%20Fiscal%20Year%202026%20Results.pdf']
  }
 };
 const finite=Number.isFinite;
 const day=86400000;
 const positive=value=>finite(value)&&value>0;
 const first=(report,pattern,unit)=>report?.rows.find(row=>pattern.test(row[1])&&(!unit||row[3]===unit))?.[2]??null;
 function read(path){
  if(!requests.has(path)){
   requests.set(path,(globalThis.MarketData?.request||root.fetch)('data/'+path+'.json',{signal:AbortSignal.timeout(10000)})
    .then(response=>{if(!response.ok)throw Error('Public data unavailable');return response.json();})
    .catch(()=>{requests.delete(path);return null;}));
  }
  return requests.get(path);
 }
 const closeAt=(daily,date)=>daily.findLast(point=>point[0]<=date&&Date.parse(date)-Date.parse(point[0])<=7*day);
 const completeFour=(rows,index,field)=>{
  const group=rows.slice(Math.max(0,index-3),index+1);
  return group.length===4&&group.every((row,i)=>finite(row[field])&&
    (!i||Math.abs((Date.parse(row.end)-Date.parse(group[i-1].end))/day-91)<=15))
   ?group.reduce((sum,row)=>sum+row[field],0):null;
 };
 function build(symbol,market,file,fx,reported,cutoff){
  const listing=usdListing[symbol];
  const last=market.quote?.date;
  const currency=listing?.[0]||firstCurrency(file);
  const units=listing?.[1]??1;
  const marketCurrency=market.currency||'';
  const basisMatched=marketCurrency&&(listing?marketCurrency==='USD':marketCurrency===currency);
  const asOf=cutoff||last||new Date().toISOString().slice(0,10);
  const cash=new Map((file?.quarterly?.cash||[]).map(record=>[record.end,record]));
  const balances=new Map((file?.quarterly?.balance||[]).map(record=>[record.end,record]));
  const daily=(market.daily||[]).filter(point=>positive(point[1])&&point[0]<=asOf).slice().sort((a,b)=>a[0].localeCompare(b[0]));
  const rows=(file?.quarterly?.income||[]).slice(0,16).flatMap(report=>{
   const [checkedEPS,checkedDate,checkedSource,checkedShares]=verified[symbol]?.[report.end]||[];
   const fromRelease=reported?.get(report.end);
   const date=checkedDate||fromRelease?.date||report.filed;
   if(!date||date>asOf||report.end>asOf)return [];
   const officialEPS=currency==='USD'?fromRelease?.eps:undefined;
   const eps=checkedEPS??officialEPS??first(report,/^(?:Diluted EPS|Earnings per share.*Diluted|Net (?:income(?: \(loss\))?|loss) per share.*Diluted|Diluted (?:net income|earnings) per .*share)$/i,'per share');
   const cf=cash.get(report.end),balance=balances.get(report.end);
   const cashAvailable=cf?.filed&&cf.filed<=asOf;
   const operating=cashAvailable?first(cf,/^(?:Operating cash flow|Net cash (?:provided by|used in|from) operating activities)$/i,currency):null;
   const purchases=cf?.rows?.filter(r=>/^Purchases of property and equipment$/i.test(r[1])&&r[3]===currency)||[];
   const capex=cashAvailable?(first(cf,/^(?:Capital expenditures|Purchases related to property and equipment and intangible assets)$/i,currency)
    ??(purchases.length===1?purchases[0][2]:null)):null;
   const fcf=finite(operating)&&finite(capex)?operating-Math.abs(capex):null;
   const net=first(report,/^(?:Net income to parent|Net income)$/i,currency);
   const diluted=first(report,/^(?:Diluted weighted.average shares|Weighted average shares.*Diluted)$/i,'shares');
   const outstanding=balance?.filed<=asOf?first(balance,/^Common shares outstanding$/i,'shares'):null;
   const shares=outstanding??checkedShares??diluted??(positive(eps)&&positive(net)?net/eps:null);
   return [{end:report.end,date,cashDate:cashAvailable?cf.filed:null,
    sharesDate:outstanding?balance.filed:date,eps,fcf,operating,capex:finite(capex)?Math.abs(capex):null,net,shares,
    revenue:first(report,/^(?:Revenue|Total net sales)$/i,currency),source:checkedSource||fromRelease?.source||report.url}];
  }).sort((a,b)=>a.end.localeCompare(b.end));
  const valuations=(row,index,date,fcfDate=date)=>{
   const price=closeAt(daily,date);
   const cashPrice=closeAt(daily,fcfDate);
   const rateFor=when=>basisMatched&&(currency===marketCurrency?1:fxTools.translation(fx,currency,marketCurrency,when)?.rate);
   const rate=rateFor(price?.[0]),cashRate=rateFor(cashPrice?.[0]);
   const trailingEPS=completeFour(rows,index,'eps'),trailingFCF=completeFour(rows,index,'fcf');
   return {
    price:price?.[1]??null,priceDate:price?.[0],fcfPriceDate:cashPrice?.[0],
    trailingEPS,trailingFCF,
    pe:positive(price?.[1])&&positive(trailingEPS)&&positive(rate)?price[1]/(trailingEPS*rate*units):null,
    pfcf:positive(cashPrice?.[1])&&positive(trailingFCF)&&positive(row.shares)&&positive(cashRate)
      ?cashPrice[1]*row.shares/(trailingFCF*cashRate*units):null
   };
  };
  const withRatios=rows.map((row,i)=>({...row,...valuations(row,i,row.date,[row.date,row.cashDate,row.sharesDate].filter(Boolean).sort().at(-1))}));
  const latest=withRatios.at(-1);
  return {currency,marketCurrency,units,asOf,quarters:withRatios.slice(-8),
   snapshot:latest?valuations(latest,rows.length-1,asOf):null};
 }
 function firstCurrency(file){
  return file?.quarterly?.income?.[0]?.rows.find(row=>/^[A-Z]{3}$/.test(row[3]))?.[3]||'';
 }
 async function load(symbol,listing,market,cutoff){
  const index=await read('historical-statements/index');
  const slug=index?.listings?.[listing]||index?.listings?.[symbol];
  if(!/^[a-z0-9.-]+$/i.test(slug||''))return null;
  const [file,fx,reported]=await Promise.all([read('historical-statements/'+slug),read('fred-weekly-fx'),
   root.SIEarnings.loadReported(symbol,usdListing[symbol]?.[0]||market.currency).catch(()=>null)]);
  return file?build(symbol,market,file,fx,reported,cutoff):null;
 }
 const W=C.H,H=C.W,navy='#122b43',muted='#475569',green='#166534',red='#B91C1C',amber='#92400E',blue='#1E40AF',border='#d9e2e7';
 const shown=(value,digits=1)=>finite(value)?C.fmt(value,digits):'—';
 const multiple=value=>finite(value)?shown(value)+'×':'—';
 const billions=value=>finite(value)?shown(value/1e9):'—';
 const shortDate=day=>day?day.slice(2,7):'—';

 function drawing(width,height,title){
  const out=[`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${C.escape(title)}">`];
  const rect=(x,y,w,h,fill,stroke=fill)=>out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${fill}" stroke="${stroke}"/>`);
  const text=(x,y,label,size=12,color=navy,bold=false,anchor='start')=>out.push(`<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-size="${size}" fill="${color}" font-weight="${bold?700:400}" text-anchor="${anchor}">${C.escape(label)}</text>`);
  const line=(x1,y1,x2,y2,stroke=border,weight=1)=>out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${weight}"/>`);
  const logo=(x,y,size,image)=>{if(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(image||''))out.push(`<image x="${x}" y="${y}" width="${size}" height="${size}" href="${image}" preserveAspectRatio="xMidYMid meet"/>`);};
  const link=(x,y,label,url,links)=>{if(!url)return;const width=label.length*6.3;
   out.push(`<a href="${C.escape(url)}">`);text(x,y,label,11,blue,true);out.push('</a>');
   links?.push({left:x,top:y-11,right:x+width,bottom:y+3,url});
  };
  rect(0,0,width,height,'#fcfaf5');
  return {out,rect,text,line,logo,link,finish:()=>out.join('')+'</svg>'};
 }
 function plot(paper,{x,y,w,h,title,sub,series,labels,bars=false}){
  const {out,rect,text,line}=paper;
  rect(x,y,w,h,'#ffffff',border);
  text(x+15,y+22,title,15,navy,true);
  text(x+w-15,y+22,sub,11,muted,false,'end');
  const values=series.flatMap(s=>s.values).filter(finite);
  if(!values.length){text(x+w/2,y+h/2+8,'Data unavailable',13,muted,false,'middle');return;}
  const left=x+53,right=x+w-17,top=y+39,bottom=y+h-26;
  const min=Math.min(...values,...(bars?[0]:[])),max=Math.max(...values,...(bars?[0]:[]));
  const pad=(max-min)*.09||Math.abs(max)*.15||1;
  const low=bars&&min===0?0:min-pad,high=bars&&max===0?0:max+pad;
  const Y=n=>bottom-(n-low)/(high-low)*(bottom-top);
  const count=series[0].values.length, X=i=>left+(bars?(i+.5)/count:count===1?.5:i/(count-1))*(right-left);
  for(let i=0;i<=3;i++){
   const value=low+(high-low)*i/3,yy=Y(value);
   line(left,yy,right,yy);text(left-6,yy+4,shown(value,Math.abs(value)<10?1:0),10,muted,false,'end');
  }
  if(bars&&low<0&&high>0)line(left,Y(0),right,Y(0),'#8498a6');
  for(const {values:points,color} of series){
   let path='';
   points.forEach((value,i)=>{
    if(!finite(value))return;
    const xx=X(i),yy=Y(value);
    if(bars){
     const bw=Math.min(38,(right-left)/count*.55);
     rect(xx-bw/2,Math.min(yy,Y(0)),bw,Math.max(.6,Math.abs(yy-Y(0))),value<0?red:color);
    }else{
     path+=(i&&finite(points[i-1])?' L':' M')+xx.toFixed(2)+' '+yy.toFixed(2);
     if(count<=12)out.push(`<circle cx="${xx}" cy="${yy}" r="2.8" fill="${color}"/>`);
    }
   });
   if(path)out.push(`<path d="${path.trim()}" fill="none" stroke="${color}" stroke-width="2.7"/>`);
  }
  labels.forEach(([index,label])=>text(X(index),bottom+16,label,10,muted,false,
   bars?'middle':index===0?'start':index===count-1?'end':'middle'));
 }

 // Standalone shortlist pages have no common barriers. Individual SI exports
 // pass the complete terms into the same chart renderer in si-beta2.js.
 function landscapeSvg(share,data={},page=2,total=2,{links=[],source='',terms=C.blank(),chart}={}){
  const draft={...terms,shares:[share],source:source?{reference:source}:terms.source};
  return C.svg(draft,{[share.symbol]:data},page,total,{links,chart,chartsOnly:true,landscape:true});
 }
 function comboSvg(quotes,assets,links=[]){
  const p=drawing(C.W,C.H,'28 December 2026 SI shortlist');
  const {text,line,rect,link}=p;
  const width=C.W-56;
  text(28,37,'MARKET INTEL  /  STRUCTURED INVESTMENTS',12,blue,true);
  text(C.W-28,37,'1 / 6',11,muted,true,'end');
  text(28,74,'December 28 SI pricing shortlist',29,navy,true);
  text(28,99,'28 Dec 2026 quote edition · 16 indicative quotes · USD · 11 months',13,muted);
  text(28,121,'Review the quoted terms here. Pages 2–6 show one underlying per page.',12,muted);
  const x=[40,163,410,474,533,584,640,724];
  const columns=['RFQ','Underlying basket','Settle','Coupon','KO','Step','KI','Strike'];
  rect(28,145,width,27,navy);
  columns.forEach((label,i)=>text(x[i],164,label,11,'#ffffff',true,i<2?'start':'middle'));
  quotes.forEach((row,i)=>{
   const y=172+i*23;
   rect(28,y,width,23,i%2===0?'#ffffff':'#f0f4f6');
   link(x[0],y+16,row.reference.replace('SIQ-',''),
    'https://notwins.github.io/market-intelligence-hub/si-beta2.html?reference='+row.reference+'#preview-title',links);
   const fields=[null,row.shares.join('  +  '),row.settlement_days+'d',
    C.pct(row.coupon_pct),C.pct(row.ko_pct),shown(row.step_down_pp,0)+' pp',C.pct(row.ki_pct),C.pct(row.strike_pct,2)];
   fields.forEach((v,j)=>{if(j)text(x[j],y+16,v,11,j===7?blue:navy,j===7,j<2?'start':'middle');});
  });
  text(28,557,'KO = initial knock-out · KI = European knock-in at maturity · Step = monthly KO step-down',10.5,muted);
  text(28,574,'Coupon basis, upfront treatment (3% quoted) and the first KO step remain subject to issuer confirmation.',10.5,muted);
  line(28,591,C.W-28,591);
  text(28,622,'Underlying share prices',18,navy,true);
  text(28,641,'Market Intel historical USD closes · through the 24 Dec 2026 reference session',11,muted);
  Object.entries(assets).forEach(([symbol,data],i)=>{
   const w=(width-12)/2,col=i%2,row=Math.floor(i/2),left=28+col*(w+12),top=651+row*126;
   const history=(data.daily||[]).filter(([date])=>date>='2024-12-24'&&date<='2026-12-24').filter((_,j,a)=>j%5===0||j===a.length-1);
   plot(p,{x:left,y:top,w,h:116,title:symbol,sub:positive(data.quote?.close)?'USD '+C.quotePrice(data.quote.close):'USD',
    series:[{values:history.map(q=>q[1]),color:blue}],labels:history.length>1?[[0,shortDate(history[0][0])],[history.length-1,shortDate(history.at(-1)[0])]]:[]});
  });
  line(28,1043,C.W-28,1043);
  text(28,1062,'Indicative terms. Capital is at risk. Use the issuer’s final terms for execution.',11,muted);
  text(28,1080,'Open an RFQ link for share-level barriers and the individual one-pager.',11,muted);
  return p.finish();
 }
 root.SIShareFinancials=Object.freeze({load,build,landscapeSvg,comboSvg,W,H});
})(typeof window==='undefined'?globalThis:window);
