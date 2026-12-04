(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const finite = Number.isFinite;
  const number = (value, places = 1) => finite(value) ? value.toLocaleString("en-US", { maximumFractionDigits: places }) : "—";
  const percent = value => finite(value) ? number(value) + "%" : "—";
  const difference = (a, b) => finite(a) && finite(b) ? a - b : null;
  const signed = (value, suffix = " pp") => finite(value) ? (value > 0 ? "+" : "") + number(value) + suffix : "—";
  const esc = value => String(value ?? "—").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const link = (url, title) => /^https:\/\//.test(url || "") ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(title) + "</a>" : esc(title);
  const palette = ["#862f48", "#2a6664", "#ab572a", "#4b547e"];
  const metrics = {
    operatingMargin: "Operating margin", grossMargin: "Gross margin",
    growth: "Revenue growth", capexIntensity: "Capex / revenue", fcfMargin: "Free cash flow margin",
  };
  const metricNotes = {
    operatingMargin: "Operating income per 100 of sales", grossMargin: "Gross profit per 100 of sales",
    growth: "Change in sales from the prior fiscal year", capexIntensity: "Cash capital spending per 100 of sales", fcfMargin: "Operating cash flow less cash PP&E purchases per 100 of sales",
  };
  function choices(id, list, current) {
    const el = byId(id);
    el.replaceChildren(...list.map(([value, label]) => new Option(label, value)));
    if (list.some(([value]) => value === current)) el.value = current;
  }
  function grid(headers, rows) {
    return "<table><thead><tr>" + headers.map(h => '<th scope="col">' + esc(h) + "</th>").join("") + "</tr></thead><tbody>" +
      rows.map(row => "<tr>" + row.map((cell, i) => i === 0 ? '<th scope="row">' + cell + "</th>" : "<td>" + cell + "</td>").join("") + "</tr>").join("") + "</tbody></table>";
  }
  function drawLines(el, plot, compact = false) {
    const width = Math.max(280, Math.round(el.clientWidth || 850)), height = compact ? 150 : width < 550 ? 224 : 292;
    const l = width < 500 ? 48 : 58, r = width - 12, t = 14, b = height - 30;
    const values = plot.series.flatMap(s => s.values.filter(finite));
    if (!values.length) { el.textContent = "No reported observations for this selection."; return; }
    const min = Math.min(...values), max = Math.max(...values), span = max - min || Math.max(1, Math.abs(max) * .1);
    const low = Math.max(0, min - span * .1), high = max + span * .08;
    const x = i => l + (r - l) * i / Math.max(1, plot.labels.length - 1), y = v => b - (b - t) * (v - low) / (high - low);
    const nTicks = compact ? 3 : 5;
    const guides = Array.from({ length:nTicks }, (_, i) => {
      const v = low + (high - low) * i / (nTicks - 1);
      return '<path class="guide" d="M' + l + ' ' + y(v) + 'H' + r + '"/><text x="' + (l - 7) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + esc(number(v, max < 35 ? 1 : 0)) + '</text>';
    });
    const count = Math.min(plot.labels.length, width < 500 ? 3 : 6);
    for (let i = 0; i < count; i++) {
      const idx = Math.round(i * (plot.labels.length - 1) / Math.max(1, count - 1));
      guides.push('<text x="' + x(idx) + '" y="' + (height - 8) + '" text-anchor="' + (i === 0 ? "start" : i === count - 1 ? "end" : "middle") + '">' + esc(plot.labels[idx].slice(0, 7)) + "</text>");
    }
    const lines = plot.series.map((s, k) => {
      const d = s.values.map((v, i, vs) => !finite(v) ? "" : (i && finite(vs[i-1]) ? "L" : "M") + x(i).toFixed(2) + "," + y(v).toFixed(2)).join("");
      const v = s.values[plot.active], dash = ["", "7 4", "2 4", "9 4 2 4"][k % 4];
      return '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2.6" stroke-dasharray="' + dash + '"/>' +
        (finite(v) ? '<circle cx="' + x(plot.active) + '" cy="' + y(v) + '" r="4" stroke="white" stroke-width="1.6" fill="' + s.color + '"/>' : "");
    });
    el.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + esc(plot.title + ". " + plot.series.map(s => s.label).join(", ")) + '"><title>' + esc(plot.title) + '</title>' +
      guides.join("") + '<path class="cursor" d="M' + x(plot.active) + " " + t + "V" + b + '"/>' + lines.join("") + '</svg>';
    el.onclick = event => {
      const pct = Math.max(0, Math.min(1, (event.clientX - el.getBoundingClientRect().left - l) / (r - l)));
      const input = byId(plot.control); input.value = Math.round(pct * (plot.labels.length - 1)); input.dispatchEvent(new Event("input"));
    };
  }
  function csvCell(value) {
    let text = String(value ?? "");
    if (typeof value === "string" && /^[=+@\-\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"','""') + '"';
  }
  function start(data, signal) {
    const {peers, markets, issuer} = window.TsmcComparisonData;
    const all = peers.rows, tsm = all.find(v => v.ticker === "TSM");
    const groups = Object.fromEntries(peers.groups.map(g => [g.id, g.name]));
    const listen = (id, type, fn) => byId(id).addEventListener(type, fn, {signal});
    const starts = issuer.periods.slice().sort((a,b) => a.end.localeCompare(b.end));
    const last = starts.at(-1);
    const previousYear = starts.find(p => p.end === String(+last.end.slice(0,4) - 1) + last.end.slice(4)) || starts.at(-2);
    const periodChoice = p => [p.end,p.label];
    choices("mix-to",starts.slice(1).map(periodChoice),last.end);
    choices("compare-company",all.filter(v => v !== tsm).map(v=>[v.ticker, v.name + " · " + v.ticker]),"NVDA");
    choices("compare-group",[["all","All companies"],...Object.entries(groups)],"all");
    choices("compare-metric",Object.entries(metrics),"operatingMargin");
    const model = {all,tsm,groups,metrics,metricNotes,markets,issuer};
    function mix() {
      const end = starts.find(p=>p.end === byId("mix-to").value);
      const eligible = starts.filter(p=>p.end < end.end);
      const old = byId("mix-from").value || previousYear.end;
      choices("mix-from",eligible.map(periodChoice), eligible.some(p=>p.end===old) ? old : eligible.at(-1).end);
      const begin = eligible.find(p=>p.end === byId("mix-from").value);
      const isAmount = byId("mix-measure").value === "amount";
      const unit = isAmount ? "NT$ billions" : "Share", valueText = isAmount ? v => number(v,2) : percent;
      const deltaText = v => signed(v,isAmount?" bn":" pp");
      const mixTable = values => grid([unit,begin.label,end.label,"Change"],values.map(([name,a,b])=>[esc(name),esc(valueText(a)),esc(valueText(b)),esc(deltaText(difference(b,a)))]));
      const amount = (n, key) => finite(n?.[key]) ? n[key]/1e6 : null;
      const convert = (p,field,key) => isAmount ? amount(p[field==="nodes"?"nodeNTDThousands":"platformNTDThousands"],key) : p[field][key];
      const rows = field => Object.keys(end[field]).map(k=>[k,convert(begin,field,k),convert(end,field,k)]);
      const advanced = p => isAmount ? finite(p.waferRevenueNTDThousands) && finite(p.nodeNTDThousands?.["Other nodes"]) ? (p.waferRevenueNTDThousands-p.nodeNTDThousands["Other nodes"])/1e6 : null : p.advanced;
      const nodes = [...rows("nodes"),["7nm and below",advanced(begin),advanced(end)]], platforms=rows("platforms");
      byId("node-mix").innerHTML=mixTable(nodes); byId("platform-mix").innerHTML=mixTable(platforms);
      const hpc = difference(end.platforms.HPC,begin.platforms.HPC);
      let summary = "HPC moved from " + percent(begin.platforms.HPC) + " to " + percent(end.platforms.HPC) + " of sales (" + signed(hpc) + ").";
      if (finite(begin.platformNTDThousands?.Smartphone) && finite(end.platformNTDThousands?.Smartphone) && begin.platformNTDThousands.Smartphone > 0) {
        summary += " Smartphone revenue moved from NT$" + number(begin.platformNTDThousands.Smartphone / 1e6) + "bn to NT$" + number(end.platformNTDThousands.Smartphone / 1e6) + "bn.";
      }
      byId("mix-note").innerHTML = esc(summary) + " The issuer rounds shares to whole percentages. A dash marks an undisclosed category. " + link(begin.source,begin.label + " management report") + " · " + link(end.source,end.label + " management report") + (end.platformSource ? " · " + link(end.platformSource,"Consolidated revenue note") : "");
      model.mix = {begin,end,nodes,platforms,summary,isAmount};
    }
    function pair() {
      const b = all.find(v=>v.ticker === byId("compare-company").value);
      const identity = row=>'<div class="company-ident"><small>' + esc(groups[row.group]) + '</small><h4>' + esc(row.name) + '</h4><p>' + esc(row.listing) + '</p><p>' + esc(row.role) + '</p>' + link(row.sourceLinks?.income || row.url, row.form + " · " + row.end) + (row.sourceLinks?.cash ? " · " + link(row.sourceLinks.cash,"Cash flows") : "") + (row.note ? '<p class="note">' + esc(row.note) + "</p>" : "") + '</div>';
      const pairs = Object.entries(metrics).map(([key,label])=>[label,tsm[key],b[key],difference(tsm[key],b[key])]);
      byId("compare-pair").innerHTML = '<div class="company-duo">' + identity(tsm) + identity(b) + '</div><div class="pair-scores">' + pairs.map(([label,a,v,d])=>'<div><small>' + esc(label) + '</small><p><strong>' + percent(a) + '</strong><span> / ' + percent(v) + '</span></p><small>TSMC gap ' + signed(d) + '</small></div>').join("") + '</div>';
      model.pair = {a:tsm,b,items:pairs};
    }
    function ranking() {
      const key=byId("compare-metric").value, group=byId("compare-group").value;
      const rows=all.filter(row=>group==="all" || row.group===group || row===tsm).sort((a,b)=>(b[key]??-Infinity)-(a[key]??-Infinity) || a.name.localeCompare(b.name));
      const valid=rows.filter(v=>finite(v[key])), ordered=valid.map(row=>[1+valid.filter(v=>v[key]>row[key]).length,row]);
      const rank=ordered.find(([_,row])=>row===tsm)?.[0];
      const headline=rank ? "TSMC ranks " + rank + " of " + valid.length + " on " + metrics[key].toLowerCase() + " at " + percent(tsm[key]) + "." : "The selected period has no reported TSMC value.";
      const population=(group==="all" ? "All companies" : groups[group] + (group!==tsm.group ? " + TSMC" : ""));
      const clearText = " " + population + ". " + (key==="capexIntensity" ? "A higher ratio means more reinvestment per unit of sales." : metricNotes[key] + ".");
      byId("rank-finding").textContent=headline+clearText;
      const shown=ordered.slice(0,7); if(rank && !shown.some(v=>v[1]===tsm)) shown.push(ordered.find(v=>v[1]===tsm));
      const lo=Math.min(0,...shown.map(x=>x[1][key])), hi=Math.max(1,...shown.map(x=>x[1][key])), zero=(-lo)/(hi-lo)*100;
      byId("rank-chart").innerHTML=shown.map(([pos,row])=>{
        const n=row[key], where=(n-lo)/(hi-lo)*100;
        return '<div class="rank-row'+(row===tsm?" focus-company":"")+'"><span class="rank-pos">'+pos+'</span><span>'+esc(row.name)+'</span><i style="--origin:'+zero+'%"><b style="left:'+Math.min(zero,where)+'%;width:'+Math.abs(where-zero)+'%"></b></i><strong>'+percent(n)+'</strong></div>';
      }).join("");
      byId("rank-label").textContent="Full ranking and source filings ("+rows.length+" companies)";
      byId("rank-table").innerHTML=grid(["Rank","Company","Listing and class","Group","Fiscal year end",metrics[key],"Source"],rows.map(row=>[String(ordered.find(v=>v[1]===row)?.[0]??"—"),esc(row.name),esc(row.listing),esc(groups[row.group]),esc(row.end),percent(row[key]),link((["capexIntensity","fcfMargin"].includes(key)?row.sourceLinks?.cash:row.sourceLinks?.income)||row.url,row.form)]));
      const medians=Object.entries(groups).filter(([id])=>group==="all"||group===id).map(([id,name])=>{
        const others=all.filter(row=>row!==tsm && row.group===id), nums=others.map(row=>row[key]).filter(finite).sort((a,b)=>a-b);
        const middle=Math.floor(nums.length/2), median=nums.length ? (nums.length % 2 ? nums[middle] : (nums[middle-1]+nums[middle])/2) : null;
        return [name,nums.length,others.length,median,difference(tsm[key],median)];
      });
      byId("group-medians").innerHTML=grid(["Group","Available peers","Median "+metrics[key].toLowerCase(),"TSMC gap"],medians.map(([n,count,total,v,d])=>[esc(n),count+" / "+total,percent(v),signed(d)]));
      model.ranking={key,group,population,rows,ordered,headline,medians};
    }
    listen("compare-company","change",pair);
    for(const id of ["compare-group","compare-metric"]) listen(id,"change",ranking);
    listen("compare-reset","click",()=>{byId("compare-company").value="NVDA";byId("compare-group").value="all";byId("compare-metric").value="operatingMargin";pair();ranking();});
    listen("compare-csv","click",()=>{
      const heads=["Company","Ticker","Listing / share class","Group","Role","Fiscal year end","Reporting currency",...Object.values(metrics).map(k=>k+" (%)"),"Rank by "+metrics[model.ranking.key],"Filing","Source"];
      const rows=model.ranking.rows.map(row=>[row.name,row.ticker,row.listing,groups[row.group],row.role,row.end,row.currency,...Object.keys(metrics).map(k=>row[k]),model.ranking.ordered.find(x=>x[1]===row)?.[0],row.form,row.url]);
      const text=[heads,...rows].map(row=>row.map(csvCell).join(",")).join("\r\n"), url=URL.createObjectURL(new Blob(["\ufeff"+text],{type:"text/csv;charset=utf-8"}));
      const a=document.createElement("a");a.href=url;a.download="TSMC-peer-comparison-"+model.ranking.group+"-"+model.ranking.key+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);
    });
    ["mix-from","mix-to","mix-measure"].forEach(id=>listen(id,"change",mix));
    mix();pair();ranking();
    byId("comparison-method").innerHTML=Object.entries(peers.methods).map(([k,v])=>"<p>"+(metrics[k]?"<strong>"+esc(metrics[k])+"</strong> · ":"")+esc(v)+"</p>").join("");
    const holders=window.TsmcComparisonData.holdings, h=holders.holdings;
    byId("holder-sample").innerHTML='<p class="muted">'+esc(holders.period)+' · sponsored ADS · CUSIP '+esc(holders.cusip)+'</p><div class="table-wrap">'+grid(["Reporting manager","Filed","ADS held","Reported value · USD"],h.map(r=>[link(r.source,r.manager),esc(r.filed),number(r.shares,0),number(r.valueUSD,0)]))+'</div><p class="note">'+esc(holders.method)+'</p>';
    model.holdings=holders;
    const marketSeries=markets.prices.series;
    byId("price-series").insertAdjacentHTML("beforeend",marketSeries.map((s,i)=>'<label style="--series:'+palette[i%4]+'"><input type="checkbox" value="'+esc(s.id)+'" '+(s.id!=="nvda"?"checked ":"")+(s.id==="tsm"?"disabled ":"")+'>'+esc(s.label)+'</label>').join(""));
    function windowed(rows) {return rows.slice(-(Number(byId("price-window").value)+1));}
    function selectIndex(id,n,reset) {
      const input=byId(id);input.max=Math.max(0,n-1);
      if(reset)input.value=input.max;
      return Math.min(n-1,Number(input.value));
    }
    function setAria(id,value){byId(id).setAttribute("aria-valuetext",value);}
    function indexed(reset=false){
      const rows=windowed(markets.prices.rows), active=selectIndex("indexed-point",rows.length,reset);
      const enabled=new Set([...byId("price-series").querySelectorAll("input:checked")].map(i=>i.value));
      const series=marketSeries.map((s,i)=>({...s,color:palette[i%4]})).filter(s=>enabled.has(s.id)).map(s=>({...s,values:rows.map(r=>finite(r[s.id]) && rows[0][s.id]>0 ? r[s.id]/rows[0][s.id]*100 : null)}));
      const plot={title:"Price performance · starting value 100",labels:rows.map(r=>r.date),series,active,control:"indexed-point"};
      drawLines(byId("indexed-chart"),plot);
      byId("indexed-values").innerHTML=series.map(s=>'<div style="--series:'+s.color+'"><small>'+esc(s.label)+'</small><strong>'+signed(difference(s.values[active],100),"%")+'</strong><span>Index '+number(s.values[active])+'</span></div>').join("");
      const text="From "+rows[0].date+" to "+rows[active].date+". Price returns exclude dividends and fees. Index levels and split-adjusted share prices share a starting value of 100.";
      byId("indexed-note").innerHTML=esc(text)+" "+marketSeries.filter(s=>enabled.has(s.id)).map(s=>link(s.source,s.label)).join(" · ");setAria("indexed-point",rows[active].date);model.indexed={plot,text};
    }
    function overlays(reset=false){
      const rows=windowed(markets.overlays.rows),active=selectIndex("overlay-point",rows.length,reset);
      const labels=rows.map(r=>r.date), specs=[["price","TSM ADR close","USD per ADR",palette[0]], ...(byId("show-pe").checked?[["pe","Trailing P/E","times",palette[1]]]:[]), ...(byId("show-revenue").checked?[["revenueBn","Quarterly revenue","NT$ billions",palette[2]]]:[])];
      const plots=specs.map(([id,title,unit,color])=>({title:title+" · "+unit,labels,series:[{label:title,color,values:rows.map(r=>r[id])}],active,control:"overlay-point"}));
      byId("overlay-charts").innerHTML=plots.map((p,i)=>'<div class="mini-overlay"><div><strong>'+esc(specs[i][1])+'</strong><span>'+number(p.series[0].values[active],2)+' '+esc(specs[i][2])+'</span></div><div class="comparison-line"></div></div>').join("");
      [...byId("overlay-charts").querySelectorAll(".comparison-line")].forEach((el,i)=>drawLines(el,plots[i],true));
      const p=rows[active], text="Observation "+p.date+(p.releaseDate?" · latest public result "+p.period+" released "+p.releaseDate:"")+". P/E uses the last four released quarters of USD earnings per ADR. Revenue uses the latest released quarter in NT$ billions.";
      const release=markets.overlays.sources.find(r=>r.releaseDate===p.releaseDate); byId("overlay-note").innerHTML=esc(text)+(release?" "+link(release.url,"Earnings release, page 1"):""); setAria("overlay-point",p.date);model.overlays={plots,text};
    }
    listen("price-series","change",()=>indexed());listen("indexed-point","input",()=>indexed());
    listen("overlay-switches","change",()=>overlays());listen("overlay-point","input",()=>overlays());
    listen("price-window","change",()=>{indexed(true);overlays(true);});
    indexed(true);overlays(true);
    let timer; addEventListener("resize",()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!signal.aborted){indexed();overlays();}},120);},{signal});
    if(data.bos){
      const fallback=[...data.bos.map(r=>({edition:r.coverage_report_date,priceDate:r.price_as_of,price:r.price,target:r.fair_value_or_target_price,pe:r.forward_pe,upside:r.upside_pct,rating:r.bos_rating,page:r.source_page})),data.latestCoverage];
      const issues=(data.coverageIssues?.length?data.coverageIssues:fallback.slice(-4)).slice().sort((a,b)=>a.edition.localeCompare(b.edition));
      const values=issues.map(r=>[r.edition,r.priceDate,r.rating,"US$"+number(r.price,2),finite(r.target)?"US$"+number(r.target,2):"—",finite(r.pe)?number(r.pe,2)+"×":"—",finite(r.price)&&r.price>0&&finite(r.target)?signed((r.target/r.price-1)*100,"%"):"—",r.page]);
      byId("research-compare").innerHTML='<div class="table-wrap" tabindex="0">'+grid(["Edition","Quote date","Rating","Spot","Fair value / target","Forward P/E","Implied upside","PDF page"],values.map(row=>row.map(esc)))+'</div><p class="note">Implied upside equals the dated target divided by that edition’s spot price, less one. Targets and forward P/E are estimates.</p>';
      model.issues=issues;
    }
    return model;
  }

  function tour(){
    const steps=[
      ["#mix-comparison","How did the mix change?","Choose two quarters to see which process nodes and customer platforms gained share."],
      ["#pair-panel","Compare the business models","Choose a company to put its growth, margins and reinvestment beside TSMC’s."],
      ["#rank-panel","Find TSMC in a peer group","Select a group and a measure. Open the full ranking to follow a figure back to its filing."],
      ["#return-panel","Compare price performance","Change the window or add NVIDIA. Move the observation slider to read returns on a particular date."],
      ["#overlay-panel","Connect price with results","Use the aligned price, trailing P/E and quarterly revenue panels to compare the same month."],
      ["#simulator","Try an ADR price","Enter a US-dollar price to see the implied trailing earnings multiple."],
      ["#research","Read the dated research","Open your local BOS file here to compare dated quotes and targets."],
      ["[data-print-open]","Take your comparisons with you","Download TSMC PDF opens the section picker. Your choices carry into the report."],
    ];
    const panel=byId("tour-card");let index=0,previous,originalY,active=false;
    function draw(){document.querySelector(".tour-target")?.classList.remove("tour-target");const [sel,title,copy]=steps[index];const node=document.querySelector(sel);node.classList.add("tour-target");node.scrollIntoView({block:"start",behavior:"instant"});
      byId("tour-count").textContent="Step "+(index+1)+" of "+steps.length;byId("tour-title").textContent=title;byId("tour-copy").textContent=copy;byId("tour-prev").disabled=index===0;byId("tour-next").textContent=index===steps.length-1?"Finish":"Next";}
    function close(){if(!active)return;active=false;panel.hidden=true;document.querySelector(".tour-target")?.classList.remove("tour-target");previous?.focus({preventScroll:true});window.scrollTo({top:originalY,behavior:"instant"});}
    byId("tour-start").addEventListener("click",()=>{if(active)return;previous=document.activeElement;originalY=window.scrollY;index=0;active=true;panel.hidden=false;draw();byId("tour-next").focus({preventScroll:true});});
    byId("tour-next").addEventListener("click",()=>{if(index===steps.length-1)close();else{index++;draw();}});
    byId("tour-prev").addEventListener("click",()=>{if(index){index--;draw();}});byId("tour-exit").addEventListener("click",close);
    document.addEventListener("keydown",e=>{if(active&&e.key==="Escape"){e.preventDefault();close();}});
  }
  window.TsmcComparisons={start,tour};
})();
