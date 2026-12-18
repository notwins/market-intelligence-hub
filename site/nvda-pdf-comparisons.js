// Charts in the full dashboard download. Source data comes from the market timeline
// and the same statement and dated close rows used by Peer share prices.
((root) => {
  "use strict";
  const swatches = {
    up: ["#D8F1E1", "#8ED3A6", "#4AAB74", "#176944"],
    down: ["#FBE2E3", "#F1A8AE", "#D66370", "#9A2F48"],
  };
  const thresholds = [.10,.25,.50];
  const tone = rate => {
    const strength = thresholds.filter(t => Math.abs(rate) >= t).length;
    return swatches[rate < 0 ? "down" : "up"][strength];
  };
  const date = text => root.NvidiaCharts.date(text);
  const number = (value, digits = 2) => Number.isFinite(value)
    ? value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits })
    : "—";
  const pct = rate => Number.isFinite(rate) ? root.NvdaMarketEventPrices.format("rate",rate) : "—";

  function rankedEvents(events, prices) {
    return events.flatMap(event => {
      const { windows } = prices(event.date);
      const rates = windows.map(w => w.rate);
      const available = rates.filter(Number.isFinite);
      return available.length ? [{event,rates,max:Math.max(...available.map(Math.abs))}] : [];
    }).sort((a,b) => b.max - a.max || a.event.date.localeCompare(b.event.date)).slice(0,15);
  }

  function bar(make, value, lo, hi, color) {
    const track = make("div", "", "nv-print-compare-track");
    const zero = -lo/(hi-lo)*100;
    const zeroLine = make("i", "", "nv-print-compare-zero");
    zeroLine.style.left = zero + "%";
    track.append(zeroLine);
    if (Number.isFinite(value) && value !== 0) {
      const endpoint = (value-lo)/(hi-lo)*100;
      const fill = make("i", "", "nv-print-compare-fill");
      fill.style.left = Math.min(zero,endpoint) + "%";
      fill.style.width = Math.abs(endpoint-zero) + "%";
      fill.style.backgroundColor = color;
      track.append(fill);
    }
    return track;
  }

  function eventSections(make, sheet, events, prices) {
    const ranked = rankedEvents(events, prices);
    const limit = Math.max(.25,Math.ceil(Math.max(0,...ranked.map(v=>v.max))*4)/4);
    for (let start = 0; start < ranked.length; start += 5) {
      const rows = ranked.slice(start,start+5);
      const label = "NVDA event moves · " + (start+1) + "–" + (start+rows.length);
      const page = sheet("Market history",label,"events-"+start,
        "Ranked by largest absolute 1- or 3-month return from the pre-event close");
      page.dataset.tocLabel = label;
      const legend = make("div", "", "nv-print-move-scale");
      for (const [i,labelText] of ["<10%","10–<25%","25–<50%","50%+"].entries()) {
        const swatch = make("span", labelText);
        for (const direction of ["down","up"]) {
          const block = make("i");
          block.style.backgroundColor = swatches[direction][i];
          swatch.prepend(block);
        }
        legend.append(swatch);
      }
      const scale = make("div", "", "nv-print-event-axis");
      for (const labelText of [pct(-limit),"0%",pct(limit)]) scale.append(make("span",labelText));
      const chart = make("div", "", "nv-print-event-chart");
      for (const [offset,{event,rates}] of rows.entries()) {
        const title = (start+offset+1)+". "+event.title;
        chart.append(make("strong",title,"nv-print-event-title"));
        rates.forEach((rate,i)=>{
          const row = make("div","","nv-print-event-series");
          row.append(make("span",i ? "3 mos" : "1 mo"),bar(make,rate,-limit,limit,tone(rate)),make("b",pct(rate)));
          chart.append(row);
        });
      }
      const notes = make("div", "", "nv-print-event-notes");
      rows.forEach(({event},i) => {
        const note = make("article");
        const source = make("a",event.source);
        source.href = event.url;
        note.append(make("h3", (start+i+1)+". "+date(event.date)+" · "+event.title),
          make("p",event.note),source);
        notes.append(note);
      });
      page.append(legend,scale,chart,notes,
        make("p","Split-adjusted closes, excluding dividends. Returns describe performance after each date.","nv-print-note"));
    }
  }

  function peerSections(make,sheet,groups,mark) {
    const flat = groups.flatMap(group=>group.rows);
    const amounts = flat.flatMap(row=>[row.revenue,row.income]).filter(Number.isFinite);
    const min = Math.min(0,...amounts), max = Math.max(1,...amounts);
    const maxPE = Math.max(1,...flat.map(r=>r.pe>0?r.pe:0));
    for (const {name,rows,period,quotes} of groups) {
      const title = "Peer share prices · "+name;
      const sheetName = name.toLowerCase().replaceAll(" ","-");
      const page = sheet("",title,"shares-"+sheetName,period+" · "+quotes);
      page.dataset.tocLabel = title;
      const values = make("div","","nv-print-peer-compare");
      const legend = make("div","","nv-print-peer-series-label");
      legend.append(make("span","Company"),make("span","Revenue and net income · USD bil"),make("span","Trailing P/E"));
      values.append(legend);
      const range = make("div","","nv-print-peer-series-note");
      range.append(make("span","Blue = revenue"),make("span","Orange = net income"),make("span","Purple = P/E"));
      values.append(range);
      for (const row of rows) {
        const entry = make("div", "", "nv-print-peer-series");
        const ticker = make("strong", row.company.ticker, "nv-print-peer-logo");
        ticker.prepend(mark(row.company));
        const sales = make("div", "", "nv-print-peer-bars");
        for (const [amount,col] of [[row.revenue,"#3385C6"],[row.income,"#BC631B"]]) {
          const measure = make("div", "", "nv-print-peer-bar-row");
          measure.append(bar(make,amount,min,max,col),make("b",number(amount)));
          sales.append(measure);
        }
        const pe = make("div", "", "nv-print-peer-bar-row");
        const positivePE = row.pe > 0 ? row.pe : null;
        pe.append(bar(make,positivePE,0,maxPE,row.company.ticker==="NVDA"?"#267647":"#8961B9"),
          make("b",Number.isFinite(positivePE)?number(positivePE)+"×":"N/M"));
        entry.append(ticker,sales,pe);
        values.append(entry);
      }
      const table = make("table","","nv-print-table nv-print-peer-prices");
      const head = table.createTHead().insertRow();
      for(const title of ["Company","Dated close","Price date","Quarter end","Market cap*","Earnings yield"])
        head.append(make("th",title));
      const body = table.createTBody();
      rows.forEach(row=>{
        const price = row.price>0 ? row.company.quoteCurrency+" "+number(row.price,row.company.quoteCurrency==="KRW"?0:2) : "—";
        const stamp = row.date ? date(row.date)+(row.archived?" (arch.)":row.retained||row.stale?" (ret.)":"") : "—";
        const rowNode = body.insertRow();
        const cells=[row.company.ticker,price,stamp,row.end?date(row.end):"—",number(row.cap),
          row.pe>0?number(100/row.pe)+"%":"N/M"];
        cells.forEach(text=>rowNode.append(make("td",text)));
      });
      const link = make("a","Open Peer share prices");
      link.href = new URL(location.pathname+"#nv-peer-price-scenarios",location.origin).href;
      page.append(values,table,
        make("p","* Market cap in USD billions. Earnings yield = 1 / trailing P/E. Company fiscal dates may differ.","nv-print-note"),
        link);
    }
  }

  root.NvdaPdfComparisons = {eventSections,peerSections,rankedEvents};
})(typeof window === "undefined" ? globalThis : window);
