(() => {
  "use strict";
  const wine="#792a40", dark="#331c25", muted="#65565b", rule="#d9cbca", blush="#f6eeec", teal="#2a6664", copper="#a55735";
  const finite=Number.isFinite;
  const n=(x,places=1)=>finite(x)?x.toLocaleString("en-US",{maximumFractionDigits:places}):"—";
  const pct=x=>finite(x)?n(x)+"%":"—";
  const signed=(x,unit=" pp")=>finite(x)?(x>0?"+":"")+n(x)+unit:"—";
  const usd=x=>finite(x)?"US$"+n(x,2):"—";
  const clean=v=>String(v??"—").replaceAll("\u202f"," ").replaceAll("\u00a0"," ").replaceAll("\u2212","-").replaceAll("→"," to ").replaceAll("≤","<=").replaceAll("≥",">=").replaceAll("\u2011","-");
  const byId=id=>document.getElementById(id);
  const read=id=>byId(id)?.textContent.trim()??"";
  const select=id=>byId(id)?.selectedOptions[0]?.textContent??"";
  const look=(id)=>[...byId(id).querySelectorAll("tbody tr")].map(tr=>[...tr.cells].map(td=>({text:td.textContent.trim(),url:td.querySelector("a")?.href})));
  const url=(text,href)=>({text,url:href});
  const safeLink=href=> /^https:\/\//.test(href||"");
  const ir="https://investor.tsmc.com/english/quarterly-results/2026/q3";
  const dividend="https://investor.tsmc.com/english/dividends";
  const cellText=v=>clean(typeof v==="object"&&v!==null?v.text:v);
  function report(p) {
    const pdf=new window.jspdf.jsPDF({unit:"pt",format:"a4",compress:true,putOnlyUsedFonts:true});
    pdf.setProperties({title:"TSMC in History · Company comparisons",subject:"Financial statements, peer comparisons and market history",author:"Market Intelligence Hub"});
    const W=pdf.internal.pageSize.getWidth(), H=pdf.internal.pageSize.getHeight(), m=39, inner=W-m*2, base=H-48;
    const entries=new Map(), privateEdition=p.ids.includes("research");
    const c=p.comparisons, titles=Object.fromEntries(p.sections);
    let y=0, section="", heading="";
    function font(size=11,color=dark,weight="normal",family="helvetica"){pdf.setFont(family,weight);pdf.setFontSize(size);pdf.setTextColor(color);}
    function line(x1,y1,x2,y2,color=rule,width=.5){pdf.setDrawColor(color);pdf.setLineWidth(width);pdf.line(x1,y1,x2,y2);}
    function solid(x,y,w,h,color){pdf.setFillColor(color);pdf.rect(x,y,w,h,"F");}
    function drawText(txt,x,top,size=10,opts={}){font(size,opts.color||dark,opts.weight||"normal",opts.family||"helvetica");pdf.text(clean(txt),x,top,opts.align?{align:opts.align}:undefined);}
    function page(key,title,desc=""){
      section=key;heading=title;pdf.addPage();if(!entries.has(key))entries.set(key,pdf.getNumberOfPages());
      drawText("TSMC  /  COMPANY HISTORY",m,34,9,{weight:"bold",color:wine});
      drawText(privateEdition?"PRIVATE RESEARCH EDITION":"MARKET INTELLIGENCE HUB",W-m,34,8.5,{align:"right",color:muted});
      line(m,46,W-m,46,wine,1.25);drawText(titles[key]||"Company history",m,70,10,{color:teal,weight:"bold"});
      font(27,dark,"normal","times");const h=pdf.splitTextToSize(clean(title),inner);pdf.text(h,m,102,{lineHeightFactor:1.08});y=105+h.length*9+(h.length-1)*18;
      if(desc)para(desc,{size:10.6,color:muted,after:8});
      y+=5;
    }
    function ensure(height){if(y+height>base)page(section,heading.replace(/ · continued$/,"")+" · continued");}
    function para(text,{size=11,color=dark,weight="normal",after=8}={}){
      font(size,color,weight);const lines=pdf.splitTextToSize(clean(text),inner);ensure(lines.length*size*1.24+after+1);
      font(size,color,weight);pdf.text(lines,m,y+size,{lineHeightFactor:1.24});y+=lines.length*size*1.24+after;
    }
    function sub(text){ensure(47);drawText(text,m,y+17,16,{family:"times",weight:"bold"});y+=26;}
    function source(label,href){if(!safeLink(href))return;ensure(19);font(9,wine);
      const wrapped=pdf.splitTextToSize(clean(label),inner);for(const s of wrapped){pdf.text(s,m,y+9);pdf.link(m,y-1,pdf.getTextWidth(s),13,{url:href});y+=13;}y+=3;
    }
    function table(headers,rows,widths,{size=9.3,numeric=[],accent=[],headingSize=8.5}={}){
      const ws=widths.map(w=>inner*w/widths.reduce((a,b)=>a+b,0));
      function parts(record,header=false){
        return record.map((v,i)=>{font(header?headingSize:size,dark,header?"bold":"normal");return pdf.splitTextToSize(cellText(v),ws[i]-10);});
      }
      function paint(record,header=false,band=false,emphasis=false){
        const lines=parts(record,header), sz=header?headingSize:size;
        const high=Math.max(...lines.map(a=>a.length))*sz*1.17+11;
        if(header||emphasis||band)solid(m,y,inner,high,header?dark:emphasis?"#f2e0df":"#f8f5f4");
        let x=m;lines.forEach((arr,i)=>{
          const align=numeric.includes(i)?"right":"left", clickable=!header&&safeLink(record[i]?.url);
          font(sz,header?"#ffffff":clickable?wine:dark,header||emphasis?"bold":"normal");pdf.text(arr,align==="right"?x+ws[i]-5:x+5,y+sz+3,{align,lineHeightFactor:1.17});
          if(clickable)pdf.link(x,y,ws[i],high,{url:record[i].url});x+=ws[i];
        });y+=high;line(m,y,W-m,y,rule,.35);
      }
      const headerRoom=Math.max(...parts(headers,true).map(a=>a.length))*headingSize*1.17+11;
      const firstHeight=rows.length?Math.max(...parts(rows[0]).map(a=>a.length))*size*1.17+11:0;
      ensure(headerRoom+firstHeight);paint(headers,true);
      rows.forEach((row,i)=>{
        const rowHeight=Math.max(...parts(row).map(a=>a.length))*size*1.17+11;
        if(y+rowHeight>base){page(section,heading.replace(/ · continued$/,"")+" · continued");paint(headers,true);}
        paint(row,false,i%2===1,accent.includes(i));
      });y+=10;
    }
    function chart(plot,height=168,{chartTitle=plot?.title}={}){
      if(!plot?.labels?.length)return;
      const finiteValues=plot.series.flatMap(s=>s.values.filter(finite));if(!finiteValues.length)return;
      const legendHeight=plot.series.length>1?19:0;ensure(height+45+legendHeight);
      drawText(chartTitle,m,y+12,12,{weight:"bold"});y+=20;
      const left=m+46,right=W-m-7,top=y+5,bottom=y+height-17;
      const min=Math.min(...finiteValues),max=Math.max(...finiteValues),span=max-min||Math.max(1,Math.abs(max)*.1);
      const low=min>=0?Math.max(0,min-span*.09):min-span*.09,high=max+span*.09;
      const x=i=>left+(right-left)*i/Math.max(1,plot.labels.length-1),v=a=>bottom-(bottom-top)*(a-low)/(high-low);
      for(let i=0;i<4;i++){const a=low+(high-low)*i/3;line(left,v(a),right,v(a));drawText(n(a,Math.abs(max)<35?1:0),left-6,v(a)+3.2,8.5,{color:muted,align:"right"});}
      const xs=[...new Set([0,Math.round((plot.labels.length-1)/2),plot.labels.length-1])];
      xs.forEach((i,k)=>drawText(plot.labels[i],x(i),bottom+13,8.5,{color:muted,align:k===0?"left":k===xs.length-1?"right":"center"}));
      const active=Math.max(0,Math.min(plot.labels.length-1,plot.active??(plot.labels.length-1)));
      pdf.setLineDashPattern([2,3],0);line(x(active),top,x(active),bottom,"#9c8a8f");pdf.setLineDashPattern([],0);
      plot.series.forEach((s,k)=>{
        pdf.setLineDashPattern([[],[6,3],[2,2],[7,2,2,2]][k%4],0);pdf.setDrawColor(s.color);pdf.setLineWidth(k?1.45:2);
        for(let i=1;i<s.values.length;i++)if(finite(s.values[i])&&finite(s.values[i-1]))pdf.line(x(i-1),v(s.values[i-1]),x(i),v(s.values[i]));
        pdf.setLineDashPattern([],0);if(finite(s.values[active])){pdf.setFillColor(s.color);pdf.circle(x(active),v(s.values[active]),2.3,"F");}
      });
      y+=height+3;
      if(plot.series.length>1){let lx=m;for(const s of plot.series){font(9,muted);const w=pdf.getTextWidth(clean(s.label))+29;if(lx+w>W-m){lx=m;y+=14;}line(lx,y+6,lx+12,y+6,s.color,2);drawText(s.label,lx+16,y+9,9,{color:muted});lx+=w;}y+=19;}y+=5;
    }
    function pairedChart(items,a,b){
      const values=items.flatMap(row=>row.slice(1,3)).filter(finite);
      const low=Math.min(0,...values), high=Math.max(1,...values)*1.05, x0=m+140,x1=W-m-15;
      const sx=v=>x0+(x1-x0)*(v-low)/(high-low);
      ensure(52+items.length*22);drawText("Two profiles on a shared percentage scale",m,y+13,12,{weight:"bold"});y+=29;
      line(m,y,m+12,y,wine,2);drawText(a,m+17,y+3,9,{color:muted});
      line(m+113,y,m+125,y,teal,2);drawText(b,m+130,y+3,9,{color:muted});y+=18;
      for(const [label,first,second] of items){
        drawText(label,m,y+4,9.5);line(x0,y,x1,y,rule,.8);
        if(finite(first)&&finite(second))line(sx(first),y,sx(second),y,"#9d8e91",2.2);
        if(finite(first)){pdf.setFillColor(wine);pdf.circle(sx(first),y,3.5,"F");}
        if(finite(second)){pdf.setDrawColor(teal);pdf.setFillColor("#ffffff");pdf.setLineWidth(1.7);pdf.circle(sx(second),y,3.1,"FD");}y+=20;
      }
      drawText(n(low)+"%",x0,y,8.5,{color:muted});drawText(n(high)+"%",x1,y,8.5,{align:"right",color:muted});y+=16;
    }
    function cards(records){
      const cols=Math.min(3,records.length),gap=8,w=(inner-(cols-1)*gap)/cols;
      for(let i=0;i<records.length;i+=cols){const chunk=records.slice(i,i+cols);ensure(65);
        chunk.forEach(([label,value],j)=>{const x=m+j*(w+gap);solid(x,y,w,52,j===0?dark:blush);drawText(label,x+9,y+15,8.9,{color:j===0?"#f5dfe4":muted});drawText(value,x+9,y+39,19,{family:"times",color:j===0?"#ffffff":wine});});y+=62;}
    }
    const selected=id=>p.ids.includes(id);
    const selectedCell=(v)=>typeof v==="number"?n(v,4):clean(v);
    if(selected("latest")){
      page("latest","What changed in the foundry business?","Latest reported quarter ended 30 September 2026. Revenue is in New Taiwan dollars.");
      const kpis=[...byId("latest-kpis").children].map(el=>[el.querySelector("small").textContent,el.querySelector("strong").textContent]);
      cards(kpis.slice(0,3));para("Revenue grew 50.9% year over year. The gross margin measures what remained after production costs. Operating margin also includes operating expenses.");
      const {begin,end,nodes,platforms,summary,isAmount}=c.mix, heads=[isAmount?"NT$ billions":"Revenue mix",begin.label,end.label,"Change"];
      const display=isAmount ? v=>n(v,2) : pct;
      const changeRows=rs=>rs.map(([name,a,b])=>[name,display(a),display(b),signed(finite(a)&&finite(b)?b-a:null,isAmount?" bn":" pp")]);
      sub("Wafer revenue by process technology");table(heads,changeRows(nodes),[42,20,20,18],{numeric:[1,2,3]});
      sub("Net revenue by customer platform");table(heads,changeRows(platforms),[42,20,20,18],{numeric:[1,2,3]});para(summary,{size:10});source(begin.label+" management report · starting quarter",begin.source);source(end.label+" management report · ending quarter, page "+end.page,end.source);
    }
    if(selected("comparisons")){
      const {a,b,items}=c.pair, r=c.ranking;
      page("comparisons",a.name+" and "+b.name,"Consolidated annual financial statements. Percentage-point gaps subtract the comparison company from TSMC.");
      cards([[a.ticker+" operating margin",pct(a.operatingMargin)],[b.ticker+" operating margin",pct(b.operatingMargin)],["TSMC operating margin gap",signed(finite(a.operatingMargin)&&finite(b.operatingMargin)?a.operatingMargin-b.operatingMargin:null)]]);
      for(const v of [a,b]){sub(v.name);para(v.listing+" · "+c.groups[v.group]+". "+v.role,{after:3});source(v.form+" · "+v.end+" · "+v.currency+" reporting currency",v.url);}
      sub("Profit, growth and capital spending");table(["Measure",a.ticker,b.ticker,"TSMC gap"],items.map(([name,x,z,d])=>[name,pct(x),pct(z),signed(d)]),[44,18,18,20],{numeric:[1,2,3]});
      pairedChart(items,a.ticker,b.ticker);
      para("Gross and operating margins divide profit by sales. Growth compares one issuer’s annual revenue with the previous fiscal year. Capex intensity divides cash paid for property, plant and equipment by sales. A dash marks unavailable or differently defined inputs.",{size:10});
      page("comparisons","Peer rankings by "+c.metrics[r.key].toLowerCase(),r.population+" · fiscal years ending nearest 31 December 2025. The filing link on each issuer opens its source.");
      para(r.headline,{weight:"bold",color:wine});
      const ranked=new Map(r.ordered.map(([rank,row])=>[row.ticker,rank]));
      const rankingRows=r.rows.map(v=>[ranked.get(v.ticker)??"—",url(v.name+" ("+v.ticker+")",v.url),v.end,pct(v.growth),pct(v.grossMargin),pct(v.operatingMargin),pct(v.capexIntensity),pct(v.fcfMargin)]);
      table(["Rank","Company / filing","FY end","Sales growth","Gross margin","Operating margin","Capex / sales","FCF margin"],rankingRows,[6,24,15,10,10,13,11,11],{size:9.2,numeric:[0,3,4,5,6,7],accent:[r.rows.indexOf(c.tsm)]});
      sub("Where do the business groups sit?");
      table(["Group","Available peers","Group median","TSMC gap"],r.medians.map(([name,count,total,median,d])=>[name,count+" of "+total,pct(median),signed(d)]),[42,18,19,21],{numeric:[1,2,3]});
      para("Group medians weight each peer equally and exclude TSMC. Capex and free cash flow require a separately disclosed cash PP&E amount.",{size:10});
      para("Each ratio uses one reporting currency. Fiscal year ends vary. Equal values share a rank.",{size:10});
    }
    if(selected("financials")){
      page("financials","How did TSMC’s financials change?",select("fin-frequency")+" filings · "+select("fin-metric")+" · selected period "+select("fin-period"));
      chart(p.chartSnapshots.get("fin-chart"),175);para(read("fin-readout"),{size:10,weight:"bold",color:wine});
      sub("What did each NT$100 of sales fund?");
      table(["Per NT$100 of revenue",p.bridge.previous,p.bridge.current,"Change"],p.bridge.rows.map(([k,a,b,d])=>[k,n(a,2),n(b,2),signed(d,"")]),[42,20,20,18],{numeric:[1,2,3]});
      para("Free cash flow is operating cash flow less cash capital spending. Each number uses revenue for the same period.",{size:10});source("Selected period · consolidated income statement",p.bridge.url);source("Selected period · consolidated cash flow statement",p.bridge.cashUrl);
      page("financials",select("statement-kind"),p.statementMeta.slice(0,4).filter(Boolean).join(" · "));
      if(byId("statement-search").value)para("Line item filter: "+byId("statement-search").value,{size:10,weight:"bold"});
      if(p.statementRows.length)table(["Line item","Value","Unit / basis"],p.statementRows.map(z=>[p.lineSources[z[1]] ? url(z[1],p.lineSources[z[1]].url) : z[1],selectedCell(z[2]),z[3]==="per share"?"TWD per common share":z[3]]),[51,27,22],{numeric:[1]});
      else para("No line items match this filter.");
      source("Statement source · "+p.statementMeta[0],p.statementMeta[4]);
    }
    if(selected("market")){
      const {plot,text}=c.indexed;
      page("market","How did the ADR perform?",text);
      chart(plot,220);
      const baseDate=plot.labels[0],date=plot.labels[plot.active];
      table(["Price series","Base on "+baseDate,"Index on "+date,"Price return"],plot.series.map(s=>[s.label,"100",n(s.values[plot.active],2),signed(finite(s.values[plot.active])?s.values[plot.active]-100:null,"%")]),[40,19,22,19],{numeric:[1,2,3]});
      para("Every series starts at 100 on the same US trading close. A reading of 125 represents a 25% price gain. Quote currencies are USD for the ADR and US shares. Market indices are shown in points.",{size:10.5});
      for(const s of plot.series){const src=c.markets.prices.series.find(k=>k.id===s.id);source(s.label+" historical price source",src?.source);}
      page("market","Price, trailing P/E and revenue",c.overlays.text);
      for(const q of c.overlays.plots){chart(q,111);para(q.labels[q.active]+" · "+q.series[0].label+" "+n(q.series[0].values[q.active],2),{size:9.5,color:muted,after:4});}
      const selectedMonth=c.overlays.plots[0].labels[c.overlays.plots[0].active], release=c.markets.overlays.rows.find(v=>v.date===selectedMonth);
      const relSource=c.markets.overlays.sources.find(v=>v.releaseDate===release?.releaseDate);source("Issuer earnings release used at the selected date",relSource?.url);
      page("market","The selected listing",select("market-listing")+" · "+select("market-metric")+" · "+select("market-range"));
      chart(p.chartSnapshots.get("market-chart"),215);para(read("market-readout"),{weight:"bold",color:wine});
      sub("Reading the two listings");para("One NYSE American depositary share represents five Taiwan common shares. The ADR trades in USD. The Taiwan common share trades in TWD. Each dividend follows its own listing currency and distribution record.");
      table(["Public reference","Trading date","Close"],[["NYSE TSM · USD per ADR",p.data.market.tsm.at(-1)[0],usd(p.data.market.tsm.at(-1)[1])],["TWSE 2330 · TWD per share",p.data.market["2330-tw"].at(-1)[0],"NT$"+n(p.data.market["2330-tw"].at(-1)[1])]], [53,26,21],{numeric:[2]});
      sub("TSM ADS positions in the archived manager filings");table(["Manager / SEC source","Filing date","ADS held","Value · USD"],c.holdings.holdings.map(r=>[url(r.manager,r.source),r.filed,n(r.shares,0),n(r.valueUSD,0)]),[40,21,16,23],{size:9.2,numeric:[2,3]});para("Positions at "+c.holdings.period+". Two of the three sampled managers filed matching positions. The sample covers only these managers.",{size:9.3});
      source("TSMC · cash dividend history",dividend);source("NYSE TSM · Nasdaq Historical", "https://www.nasdaq.com/market-activity/stocks/tsm/historical");source("TWSE 2330 · historical trading", "https://www.twse.com.tw/en/trading/historical/stock-day.html?stockno=2330");
    }
    if(selected("timeline")){
      page("timeline","The foundry’s milestones","Production milestones, listings and company history");
      for(const li of document.querySelectorAll("#timeline .timeline li")){sub(li.querySelector("time").textContent+" · "+li.querySelector("h3").textContent);para(li.querySelector("p").textContent,{after:3});source(li.querySelector("a").textContent,li.querySelector("a").href);}
    }
    if(selected("peers")){
      page("peers","The earlier-period comparison",select("peer-frequency")+" · "+select("peer-window")+" · "+select("peer-metric"));
      const rows=look("peer-table");table(["Company","Supply-chain role","Reported period","Fiscal end",select("peer-metric")],rows.map(row=>[url(row[0].text,row[6].url),row[2].text,row[3].text,row[4].text,row[5].text]),[21,29,15,19,16],{numeric:[4]});
      sub("Foundry and manufacturer cross-check");
      const found=look("foundry-table");table(["Company / filing","Fiscal end","Currency","Sales (bn)","Operating margin","Capex / sales"],found.map(r=>[url(r[0].text,r[7].url),r[2].text,r[3].text,r[4].text,r[5].text,r[6].text]),[31,16,12,14,14,13],{size:9,numeric:[3,4,5]});
      para("Calendar matches allow up to 46 days for quarters and 184 for annual periods. Samsung and Intel include operations outside foundry services. GlobalFoundries combines equipment purchases with other items, so its comparable cash PP&E ratio is blank. Local-currency sales are shown separately.",{size:10});
    }
    if(selected("credit")){
      page("credit","How much cash remained after building fabs?","Q3 2026 standalone cash flow and 30 September balance sheet · NT$ billions");
      const kpis=[...byId("credit-kpis").children].map(el=>[el.querySelector("small").textContent,el.querySelector("strong").textContent]);cards(kpis.slice(0,3));
      para("The quarterly cash flow is the nine-month total less the first six months. Deducting cash spent on property, plant and equipment from operating cash flow gives the amount remaining before financing and other investing flows.");
      sub("Quarterly cash bridge");
      const cashRows=p.data.statements.quarterly.cash[0].rows, cashValue=key=>cashRows.find(r=>r[1]===key)?.[2]/1e9;
      const ocf=cashValue("Operating cash flow"),capex=cashValue("Capital expenditures"),left=ocf-capex;
      if(finite(ocf)&&ocf>0&&finite(capex)&&left>=0){const x=m+135, g=inner-145;
        for(const [label,start,width,color] of [["Operating cash flow",0,ocf,teal],["Capital spending",left,capex,copper],["Cash remaining",0,left,wine]]){
          drawText(label,m,y+13,10);solid(x+g*start/ocf,y+2,Math.max(.5,g*width/ocf),14,color);y+=28;
        }
        para(n(capex/ocf*100)+"% of operating cash flow went into property, plant and equipment during the quarter.",{size:10,color:muted});}
      sub("Assets and obligations");table(["Reported or derived measure","Period-end value"],look("credit-table"),[65,35],{numeric:[1]});para("Current assets divided by current liabilities gave a current ratio of "+kpis[3][1]+". Liabilities include operating obligations.",{size:10});
      source("Q3 2026 consolidated filings · cash flow, pages 8–9",p.data.statements.quarterly.cash[0].url);source("Q2 2026 consolidated filings · six-month cash flow", "https://investor.tsmc.com/english/quarterly-results/2026/q2");
    }
    if(selected("simulator")){
      page("simulator","What P/E does your ADR price imply?","USD per NYSE TSM ADR · earnings held constant for the illustration");
      const price=byId("sim-price").valueAsNumber;
      cards([["Reference close",usd(p.reference)],["Trailing EPS per ADR",usd(p.ttm)],["Reference trailing P/E",n(p.reference/p.ttm,2)+"×"]]);
      para("The reference close is dated "+p.closeDate+". The trailing EPS adds the four issuer-reported USD amounts per ADR from Q4 2025 through Q3 2026.");
      if(finite(price)&&price>0)para("Your price of "+usd(price)+" implies "+n(price/p.ttm,2)+"× earnings, "+signed((price/p.reference-1)*100,"%")+" versus the reference close.",{weight:"bold",color:wine});
      sub("Prices implied by illustrative earnings multiples");
      table(["Assumed trailing P/E","Implied ADR price","Change vs. reference close"],[15,20,25,30,35].map(v=>[v+"×",usd(v*p.ttm),signed((v*p.ttm/p.reference-1)*100,"%")]),[32,32,36],{numeric:[0,1,2]});
      para("Implied price equals the assumed multiple multiplied by trailing EPS. These are sensitivity calculations. The assumptions do not forecast a price or future earnings.",{size:10});source("TSMC quarterly results and ADR earnings",ir);
    }
    if(selected("research") && c.issues){
      page("research","Bank of Singapore coverage over time","Owner-selected private research · dated prices and forward estimates in USD per ADR");
      table(["Edition","Quote date","Rating","Price","Target","Fwd P/E","Implied upside"],c.issues.map(r=>[r.edition,r.priceDate,r.rating,usd(r.price),usd(r.target),n(r.pe,2)+"×",signed(r.price>0&&finite(r.target)?(r.target/r.price-1)*100:null,"%")]),[16,16,12,13,13,13,17],{numeric:[3,4,5,6]});
      para("The target and forward P/E are the provider’s estimates. Implied upside equals the edition’s target divided by its quoted spot, less one. The coverage table is on page "+c.issues.at(-1).page+" of the selected editions.",{size:10});
      const hist=p.data.bos;
      chart({title:"Monthly BOS snapshots · USD per ADR",labels:hist.map(r=>r.archive_month),series:[{label:"Quoted price",color:wine,values:hist.map(r=>r.price)},{label:"Fair value / target",color:teal,values:hist.map(r=>r.fair_value_or_target_price)}]},147);
      sub("Morningstar reports supplied through BOS");table(["Issue date (UTC)","Cover price / date","Chart close","Fair value","Price / fair value"],p.data.reports.map(r=>[r.asOf,usd(r.price)+" / "+r.priceDate,usd(r.chartClose),usd(r.fair),n(r.ratio,2)+"×"]),[18,28,18,18,18],{numeric:[2,3,4]});para("The two research reports quote the cover price and the chart close on page 1. The published price-to-fair-value ratio uses the chart close.",{size:10});
      if(p.data.events && selected("timeline")){page("research","The selected market event",select("event-pick")+" · "+select("event-listing"));chart(p.chartSnapshots.get("event-chart"),210);para(read("event-readout"));para("The event window measures price change against the archive’s pre-event reference. Several developments can coincide within one window.",{size:10});}
    }
    if(selected("sources")){
      page("sources","How to check the numbers","Source and calculation notes are followed by the original TSMC filing links.");
      for(const [title,body,src] of [
        ["Financial statements","Annual and standalone quarterly flows use TWD. Assets and liabilities are period-end balances. Taiwan consolidated figures underpin the income series and the Q4 subtraction. FY2022 parent income differs from the US 20-F (p. F-7) under IASB IFRS.",ir],
        ["Industry comparison","Fiscal years are selected nearest 31 December 2025. The pair and rankings use each issuer’s consolidated annual filing and show its date. Links in the company column open the source.",c.tsm.url],
        ["Technology and customer platform","Technology uses wafer revenue. Platforms use consolidated net revenue. TSMC publishes rounded percentages. Periods without a separate technology line show a dash.",c.mix.end.source],
        ["Price history and valuation","The indexed comparison uses common US month-end closes and excludes dividends. P/E divides ADR price by four released quarters of ADR EPS. Revenue enters the chart after the issuer releases it.",c.markets.sources[0]?.url],
        ["Statement archive","Quarter labels identify the reporting period. Interim cash flows use the difference between successive year-to-date totals. For FY2016–FY2020 the historical cash-flow table on page 13 provides a rounded cross-check. The explorer links the detailed annual and interim figures.","https://investor.tsmc.com/sites/ir/annual-report/2020/2020_Business_Overview_E.pdf#page=13"]
      ]){sub(title);para(body,{after:3});source("Open original source",src);}
      page("sources","TSMC filing index",p.data.archive.length+" archived filings. Select a period to open the issuer or SEC original.");
      table(["Period / source","Period end","Filing or report"],p.data.archive.map(a=>[url(a.label,a.url),a.end,a.form]),[25,24,51],{size:9.3});
    }
    pdf.setPage(1);
    solid(0,0,W,220,dark);solid(0,216,W,4,copper);
    const image=document.querySelector(".hero-image img");
    if(image?.complete&&image.naturalWidth){try{const canvas=document.createElement("canvas");canvas.width=550;canvas.height=460;const g=canvas.getContext("2d");const scaled=Math.max(canvas.width/image.naturalWidth,canvas.height/image.naturalHeight),w=image.naturalWidth*scaled,h=image.naturalHeight*scaled;
      g.drawImage(image,(canvas.width-w)/2,(canvas.height-h)/2,w,h);pdf.addImage(canvas.toDataURL("image/jpeg",.86),"JPEG",W-216,0,216,216);}catch{/* The report also works when the local image cannot be embedded. */}}
    drawText("MARKET INTELLIGENCE HUB",m,39,9,{color:"#f5dfe5",weight:"bold"});
    drawText("TSMC",m,105,56,{family:"times",color:"#ffffff"});drawText("in history.",m,151,39,{family:"times",color:"#efbfc4"});drawText("NYSE  TSM     /     TWSE  2330",m,193,10,{color:"#ffffff"});
    drawText(privateEdition?"Private research edition  /  4 December 2026":"Public edition  /  4 December 2026",m,252,10,{color:wine,weight:"bold"});
    drawText("Inside this report",m,294,29,{family:"times"});drawText("Select a section to jump to its first page.",m,318,11,{color:muted});
    let top=345;for(const [key,num] of entries){drawText(titles[key],m,top+15,12,{weight:"bold"});drawText(String(num),W-m,top+15,12,{align:"right",color:wine,weight:"bold"});line(m,top+25,W-m,top+25);pdf.link(m,top-2,inner,28,{pageNumber:num});pdf.outline?.add(null,titles[key],{pageNumber:num});top+=35;}
    const total=pdf.getNumberOfPages();for(let i=1;i<=total;i++){pdf.setPage(i);line(m,H-36,W-m,H-36);drawText(i===1?"TSMC in History":"Back to contents",m,H-20,8.8,{color:wine});if(i>1)pdf.link(m,H-33,110,18,{pageNumber:1});drawText("4 Dec 2026   /   "+i+" of "+total,W-m,H-20,8.8,{color:muted,align:"right"});}
    return pdf;
  }
  async function save(settings){
    const pdf=report(settings), privateEdition=settings.ids.includes("research");
    const meta={section:"Shares",subsection:"TSM",type:"Dashboard",title:"TSMC in History",detail:privateEdition?"Private research":"Company comparisons",edition:"2026-12-04"};
    const name=window.MarketIntelPdfNames?.filename(meta)||("TSMC in History - "+(privateEdition?"Private research":"Company comparisons")+".pdf");
    pdf.save(name);
  }
  window.TsmcHistoryPdf={save};
})();
