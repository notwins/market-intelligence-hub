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
   requests.set(path,root.fetch('data/'+path+'.json',{signal:AbortSignal.timeout(10000)})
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
   const eps=checkedEPS??officialEPS??first(report,/^(?:Diluted EPS|Earnings per share.*Diluted|Diluted (?:net income|earnings) per .*share)$/i,'per share');
   const cf=cash.get(report.end),balance=balances.get(report.end);
   const cashAvailable=cf?.filed&&cf.filed<=asOf;
   const operating=cashAvailable?first(cf,/^(?:Operating cash flow|Net cash (?:provided by|used in|from) operating activities)$/i,currency):null;
   const capex=cashAvailable?first(cf,/^(?:Capital expenditures|Purchases related to property and equipment and intangible assets)$/i,currency):null;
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

 function landscapeSvg(share,data={},page=2,total=2,{links=[],source=''}={}){
  const symbol=share.symbol,fin=data.shareFinancials||{},quarters=fin.quarters||[];
  const paper=drawing(W,H,symbol+' price, earnings and cash flow');
  const {text,line,rect,logo,link}=paper;
  const snap=fin.snapshot||{},currency=fin.currency||'',marketCurrency=data.currency||fin.marketCurrency||'';
  const name=share.name||data.name||symbol;
  const asOf=fin.asOf||data.quote?.date||'';
  const hasLogo=Boolean(data.logo);
  text(28,31,'MARKET INTEL  /  SI SHARE RESEARCH',11,blue,true);
  text(W-28,31,[source,page+' / '+total].filter(Boolean).join('  ·  '),11,muted,true,'end');
  logo(29,43,30,data.logo);
  text(hasLogo?69:28,67,symbol+'  ·  '+name,25,navy,true);
  text(28,89,'Price and valuation through '+(C.displayDate(asOf)||'the latest available close')+'  ·  '+(fin.units>1?'U.S. ADS, '+fin.units+' underlying ordinary shares per ADS':'Listed share'),11,muted);
  const cards=[
   ['Reference close',snap.priceDate?marketCurrency+' '+C.quotePrice(snap.price):'—'],
   ['Trailing P/E',multiple(snap.pe)],
   ['Trailing free cash flow',finite(snap.trailingFCF)?currency+' '+billions(snap.trailingFCF)+'B':'—'],
   ['Trailing price / FCF',finite(snap.pfcf)?multiple(snap.pfcf):finite(snap.trailingFCF)&&snap.trailingFCF<=0?'N/M':'—']
  ];
  const full=W-56, card=(full-3*10)/4;
  cards.forEach(([label,value],i)=>{
   const x=28+i*(card+10);
   rect(x,105,card,55,'#f1f5f6',border);
   text(x+13,123,label,11,muted,true);
   text(x+13,146,value,18,i===1||i===3?blue:navy,true);
  });
  const daily=(data.daily||[]).filter(([date,close])=>date<=asOf&&date>=C.yearsBefore(asOf||'2026-12-28',2)&&positive(close));
  const prices=daily.length>1?daily.filter((_,i)=>i%4===0||i===daily.length-1):[];
  const cardW=(full-14)/2, right=28+cardW+14;
  const left={x:28,w:cardW,h:129}, rightSide={x:right,w:cardW,h:129};
  const ticks=quarters.map(({end},i)=>[i,shortDate(end)]).filter(([i])=>i%2===0||i===quarters.length-1);
  const priceTicks=prices.length?[...new Set([0,Math.floor(prices.length/2),prices.length-1])].map(i=>[i,shortDate(prices[i][0])]):[];
  plot(paper,{...left,y:175,title:'Share price',sub:marketCurrency+' close · two years',series:[{values:prices.map(p=>p[1]),color:blue}],labels:priceTicks});
  plot(paper,{...rightSide,y:175,title:'Trailing valuation',sub:'P/E (blue)   ·   Price / FCF (green)   ·   ×',
   series:[{values:quarters.map(q=>q.pe),color:blue},{values:quarters.map(q=>q.pfcf),color:green}],labels:ticks});
  plot(paper,{...left,y:316,title:'Quarterly diluted EPS',sub:currency+' per ordinary share',
   series:[{values:quarters.map(q=>q.eps),color:blue}],labels:ticks,bars:true});
  plot(paper,{...rightSide,y:316,title:'Quarterly free cash flow',sub:currency+' billions',
   series:[{values:quarters.map(q=>finite(q.fcf)?q.fcf/1e9:null),color:green}],labels:ticks,bars:true});
  const start=28, top=477, rowH=22, labelW=239,colW=(full-labelW)/Math.max(8,quarters.length);
  text(start,top-13,'Quarterly earnings and cash flow',15,navy,true);
  text(W-28,top-13,'Fiscal periods shown by actual quarter-end date',11,muted,false,'end');
  rect(start,top,full,rowH,'#e7eff3');
  text(start+9,top+15,'Quarter ended',11,navy,true);
  quarters.forEach((q,i)=>text(start+labelW+(i+.5)*colW,top+15,C.displayDate(q.end),11,navy,true,'middle'));
  const peHeat=C.multipleHeat?.(quarters.map(q=>q.pe));
  const pfcfHeat=C.multipleHeat?.(quarters.map(q=>q.pfcf));
  const rows=[
   ['Revenue · '+currency+' B','revenue',billions],['Net income · '+currency+' B','net',billions],
   ['Diluted EPS · '+currency,'eps',v=>shown(v,2)],['Operating cash flow · '+currency+' B','operating',billions],
   ['Capital expenditure · '+currency+' B','capex',billions],['Free cash flow · '+currency+' B','fcf',billions],
   ['Trailing P/E · ×','pe',multiple,peHeat],['Trailing price / FCF · ×','pfcf',multiple,pfcfHeat]
  ];
  rows.forEach(([label,key,format,heat],i)=>{
   const y=top+(i+1)*rowH;
   rect(start,y,full,rowH,i%2===0?'#ffffff':'#f2f5f5');
   text(start+9,y+15,label,12,navy,key==='eps'||key==='fcf');
   quarters.forEach((q,j)=>{
    const nm=key==='pfcf'&&finite(q.trailingFCF)&&q.trailingFCF<=0;
    text(start+labelW+(j+.5)*colW,y+15,nm?'N/M':format(q[key]),12,
     heat?.(q[key])||(finite(q[key])?(q[key]<0?red:navy):muted),key==='eps'||key==='fcf','middle');
   });
  });
  const footer=top+rowH*(rows.length+1)+12;
  line(start,footer-4,W-28,footer-4);
  text(start,footer+10,'FCF = operating cash flow less capital expenditure. P/E and price / FCF use four reported quarters and the closest prior Hub close when needed.',10.5,muted);
  text(start,footer+26,'Price / FCF uses estimated equity value on the matching share basis. Foreign figures use available Fed H.10 FX. N/M = non-positive FCF. — = unavailable.',10.5,muted);
  text(start,footer+42,'Sources · Market Intel closes · company filings and earnings releases · Fed H.10'+(snap.priceDate?' · Close used '+C.displayDate(snap.priceDate):''),10.5,muted);
  link(start,footer+60,'Latest earnings / filing',quarters.at(-1)?.source,links);
  link(start+158,footer+60,'Market Intel statements',data.fundamentals?.statementsUrl,links);
  return paper.finish();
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
