(() => {
  "use strict";
  const margin = 12;
  const top = 11;
  const pageWidth = 210;
  const pageHeight = 297;
  const paperWidth = pageWidth - margin * 2;
  const paperHeight = pageHeight - top * 2;
  const rankingsPerPage = 3;
  const peerLimit = 9;
  const yieldMetrics = new Set(["ey", "fcfy"]);
  const navy = "#17251c";
  const muted = "#43574a";
  const libraries = new Map();

  function load(url, get) {
    if (get()) return Promise.resolve(get());
    if (!libraries.has(url)) {
      const script = document.createElement("script");
      script.src = url;
      const ready = new Promise((resolve, reject) => {
        script.onload = () => get() ? resolve(get()) : reject(new Error("Missing PDF library: " + url));
        script.onerror = () => reject(new Error("Could not load " + url));
        document.head.append(script);
      }).catch(error => {
        script.remove();
        libraries.delete(url);
        throw error;
      });
      libraries.set(url, ready);
    }
    return libraries.get(url);
  }

  async function mountStage() {
    const frame = document.createElement("iframe");
    frame.title = "NVIDIA PDF layout";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText = "position:fixed;left:-9999px;top:0;border:0;pointer-events:none";
    frame.style.width = paperWidth + "mm";
    frame.style.height = paperHeight + "mm";
    const ready = new Promise(resolve => { frame.onload = resolve; });
    frame.srcdoc = '<!doctype html><meta charset="utf-8"><html lang="en"><head></head><body></body></html>';
    document.body.append(frame);
    try {
      await ready;
      const doc = frame.contentDocument;
      const base = doc.createElement("base");
      base.href = document.baseURI;
      doc.head.append(base);
      const styles = [...document.querySelectorAll('link[rel="stylesheet"]')].filter(link =>
        /\/(?:nvda-history|nvda-financial-focus|nvda-peer-lab|nvda-statement-comparisons|history-gallery)\.css$/.test(new URL(link.href).pathname));
      await Promise.all(styles.map(source => new Promise((resolve, reject) => {
        const link = doc.createElement("link");
        link.rel = "stylesheet";
        link.href = source.href;
        link.onload = resolve;
        link.onerror = () => reject(new Error("Could not load " + source.href));
        doc.head.append(link);
      })));
      const printStyle = doc.createElement("style");
      const printRules = styles.flatMap(source => [...source.sheet.cssRules]
        .filter(rule => rule.media?.mediaText === "print")
        .flatMap(rule => [...rule.cssRules]
          .filter(child => child.type !== CSSRule.PAGE_RULE)
          .map(child => child.cssText)));
      printStyle.textContent = printRules.join("\n") + `
        html { scrollbar-width: none; }
        .nv-statement-print { display: flow-root !important; }
        .nv-statement-print > .nv-print-sheet + .nv-print-sheet {
          margin-top: 3mm;
          padding-top: 2mm;
          border-top: .25mm solid var(--nv-line);
        }
        .nv-print-intro > div { flex: 1; min-width: 0; }
        .nv-print-layout { display: grid; grid-template-columns: 1fr; gap: 3mm; }
        .nv-print-card .nv-print-figure > img { max-height: 55mm; }
        .nv-print-sheet .nv-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .nv-print-sheet .nv-source-grid { align-items: start; }
        .nv-print-sheet .nv-source-grid article { display: block; }
        .nv-statement-print .workspace-icon { width: 1em; height: 1em; vertical-align: -.12em; margin-right: .22em; }
        .nv-print-sheet .nv-print-bubble {
          padding: 1.5mm 2.2mm;
          border: 0;
          border-radius: 2.2mm;
          background: var(--nv-bubble-bg);
          color: #334155;
        }
        .nv-print-sheet .nv-insights article.nv-print-bubble { padding-top: 1.5mm; }
        .nv-print-sheet .nv-print-bubble h3 { font-size: 9pt; margin: .7mm 0 .5mm; }
        .nv-print-bubble[data-tone="explain"] { --nv-bubble-bg: #f0f9ff; --nv-bubble-ink: #075985; }
        .nv-print-bubble[data-tone="takeaway"] { --nv-bubble-bg: #f5f3ff; --nv-bubble-ink: #6d28d9; }
        .nv-print-bubble[data-tone="watch"] { --nv-bubble-bg: #fef2f2; --nv-bubble-ink: #a61b25; }
        .nv-print-bubble[data-tone="cashflow"] { --nv-bubble-bg: #edf8f6; --nv-bubble-ink: #115e59; }
        .nv-print-peer-aside { min-width: 0; }
        .nv-print-peer-aside > .nv-print-issuer-table { border-inline-start: .4mm solid var(--nv-line); }
        .nv-print-peer-aside > .nv-print-presenter { margin-top: 1.5mm; }
        .nv-print-peer-charts > .nv-print-presenter { grid-column: 2 / -1; }
        .nv-print-presenter { font-size: 8.5pt; line-height: 1.26; }
        .nv-print-presenter p { margin: 0; }
        .nv-print-presenter p + p { margin-top: .65mm; }
        .nv-print-peer-sheet .nv-print-presenter-table :is(th, td) { padding-inline: .75mm; }
        .nv-print-peer-sheet .nv-print-presenter-table th:first-child { width: 18%; }
        .nv-print-peer-sheet .nv-print-presenter-table th:nth-child(2) { width: 9%; }
        .nv-print-overview-sets h3 { margin: 1.3mm 0 .6mm; }
        .nv-print-bubble-title {
          display: block;
          margin-bottom: .4mm;
          color: var(--nv-bubble-ink);
          font-weight: 730;
        }
        .nv-print-full .nv-print-liability,
        .nv-print-full .nv-print-table td.nv-print-liability,
        .nv-print-full .nv-print-table td.nv-print-adverse,
        .nv-print-full .nv-print-rank-band .nv-print-adverse,
        .nv-print-full .nv-print-rank-band[data-accent="liabilities"] :is(.nv-print-rank-table td:last-child, .nv-print-rank-notes .nv-print-now) {
          color: #9e292d;
        }
        .nv-print-peer-overview .nv-print-liability-heading { white-space: nowrap; }
        .nv-print-rank-band[data-accent="liabilities"] .nv-print-rank-bar,
        .nv-print-margin-change .nv-print-rank-bar.nv-print-rank-negative { background: #a4494f; }
        .nv-print-fcf-margin-change .nv-print-rank-zero { border-left: .32mm solid #334155; z-index: 1; }
        .nv-print-fcf-margin-change .nv-print-rank-table thead th:nth-child(2) { width: auto; }
        .nv-print-fcf-margin-change .nv-print-rank-table thead th:nth-child(3) { width: 34%; }
        .nv-print-rank-reference { margin: 3mm 0 0; }
        .nv-print-rank-reference .nv-print-table { margin: 1mm 0; }
        .nv-print-rank-reference .nv-print-note { margin: 1mm 0; }
        .nv-print-move-scale, .nv-print-peer-series-note {
          display: flex; justify-content: space-between; align-items: center;
          color: #36495b; font-size: 9pt; margin: 1mm 0 3mm;
        }
        .nv-print-move-scale span { display: flex; gap: 1mm; align-items: center; }
        .nv-print-move-scale i { width: 4mm; height: 3mm; border-radius: .6mm; }
        .nv-print-event-axis {
          display: flex; justify-content: space-between;
          padding: 0 23mm 0 15mm; font-size: 8.7pt; color: #36495b;
        }
        .nv-print-event-title { display: block; margin: 1.8mm 0 .8mm; font-size: 11pt; }
        .nv-print-event-series, .nv-print-peer-bar-row {
          display: grid; gap: 2mm; align-items: center; min-height: 5.4mm; font-size: 10pt;
        }
        .nv-print-event-series { grid-template-columns: 13mm 1fr 21mm; }
        .nv-print-event-series b, .nv-print-peer-bar-row b { text-align: right; }
        .nv-print-compare-track { position: relative; height: 3.2mm; background: #eef3f1; }
        .nv-print-compare-track i { position: absolute; top: 0; height: 100%; }
        .nv-print-compare-zero { z-index: 1; width: .25mm; background: #627772; }
        .nv-print-event-notes {
          display: grid; gap: 1.6mm; margin: 4mm 0 2mm; font-size: 10.6pt;
        }
        .nv-print-event-notes article { border-top: .22mm solid #d5e2dd; padding: 1.5mm 0 0; }
        .nv-print-event-notes h3 { margin: 0 0 .6mm; font-size: 11pt; }
        .nv-print-event-notes p { margin: 0 0 .6mm; }
        .nv-print-event-notes a { font-size: 8pt; }
        .nv-print-peer-series, .nv-print-peer-series-label {
          display: grid; grid-template-columns: 27mm 1.3fr 1fr; gap: 3mm; align-items: center;
          padding: 2.4mm 2mm; border-bottom: .22mm solid #d5e2dd; font-size: 11pt;
        }
        .nv-print-peer-series-label {
          background: #e6f0e9; color: #124b33; font-weight: 700;
        }
        .nv-print-peer-series-note { margin: 1.6mm 2mm .5mm; }
        .nv-print-peer-series-note span:nth-child(1) { color: #245e91; }
        .nv-print-peer-series-note span:nth-child(2) { color: #a65011; }
        .nv-print-peer-series-note span:nth-child(3) { color: #664199; }
        .nv-print-peer-logo { display: flex; align-items: center; gap: 2mm; }
        .nv-print-peer-logo img, .nv-print-peer-logo .nv-peer-mark {
          width: 5.8mm; height: 5.8mm; object-fit: contain;
        }
        .nv-print-peer-bar-row { grid-template-columns: 1fr 21mm; }
        .nv-print-peer-prices { margin: 5mm 0 2mm !important; width: 100%; }
        .nv-print-peer-prices th, .nv-print-peer-prices td { white-space: nowrap; padding: 1.7mm .8mm; font-size: 10pt; }
      `;
      doc.head.append(printStyle);
      doc.body.className = "nvda-history-page nv-statement-printing";
      const report = doc.createElement("main");
      report.className = "nv-statement-print nv-print-full";
      doc.body.append(report);
      return { frame, doc, report };
    } catch (error) {
      frame.remove();
      throw error;
    }
  }

  function markFinancialValues(report) {
    const isLiability = label => /^(?:total\s+)?(?:current\s+)?liabilities$/i.test(label.trim());
    for (const row of report.querySelectorAll(".nv-print-filings tbody tr")) {
      const label = row.cells[0].textContent;
      for (const cell of [...row.cells].slice(1)) {
        if (isLiability(label)) cell.classList.add("nv-print-liability");
        if (/\bmargin\b/i.test(label) && /^[-−]\s*\d.*\bpp$/.test(cell.textContent.trim())) {
          cell.classList.add("nv-print-adverse");
        }
      }
    }
    for (const table of report.querySelectorAll(".nv-print-peer-overview, .nv-print-issuer-table")) {
      for (const [i, heading] of [...table.tHead.rows[0].cells].entries()) {
        if (isLiability(heading.firstChild?.textContent || "")) {
          heading.classList.add("nv-print-liability-heading");
          for (const row of table.tBodies[0].rows) row.cells[i].classList.add("nv-print-liability");
        }
      }
    }
  }

  function formatAmounts(sheet) {
    const format = window.NvidiaCharts.formatPdfBillions;
    const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) walker.currentNode.data = format(walker.currentNode.data);
    for (const table of sheet.querySelectorAll(".nv-print-peer-overview")) {
      for (const [i, heading] of [...table.tHead.rows[0].cells].entries()) {
        const unit = heading.querySelector("small");
        if (unit?.textContent !== "USD bn") continue;
        unit.textContent = "USD bil";
        for (const row of table.tBodies[0].rows) {
          const amount = row.cells[i].firstChild;
          if (amount?.nodeType !== Node.TEXT_NODE) continue;
          amount.data = amount.data.replace(/\d[\d,]*(?:\.\d+)?/, value => format(value + "B").replace(/ bil$/, ""));
        }
      }
    }
  }

  function mergeGroup(sheet) {
    if (!sheet || sheet.classList.contains("nv-print-filings") ||
        !sheet.querySelector(".nv-print-figure, .nv-print-rank-band, .nv-print-rank-reference")) return null;
    return sheet.dataset.statementFamily || sheet.dataset.printTopic;
  }

  function continuationSheet(previous, next) {
    if (!previous.classList.contains("nv-print-ranked-page") || !next.classList.contains("nv-print-ranked-page")) return next;
    const panels = ".nv-print-rank-band, .nv-print-rank-reference";
    const headers = sheet => [...sheet.children].filter(child => !child.matches(panels));
    const first = headers(previous), second = headers(next);
    if (!first.length || first.length !== second.length || !second.every((child, i) => child.isEqualNode(first[i]))) return next;
    const continuation = next.cloneNode(false);
    continuation.append(...[...next.children].filter(child => child.matches(panels)).map(child => child.cloneNode(true)));
    return continuation;
  }

  function fitsPage(stage) {
    const { width, height } = stage.report.getBoundingClientRect();
    return Math.ceil(height) <= paperHeight * width / paperWidth && stage.report.scrollWidth <= Math.ceil(width);
  }

  async function packChartPages(pages, stage) {
    const packed = [pages[0]];
    for (const page of pages.slice(1)) {
      const previous = packed.at(-1);
      const next = page.nodes[0];
      const category = mergeGroup(next);
      if (category && category === mergeGroup(previous.nodes.at(-1))) {
        const continuation = continuationSheet(previous.nodes[0], next);
        const combined = [...previous.nodes, continuation];
        await showPage(stage, combined);
        if (fitsPage(stage)) {
          previous.nodes.push(continuation);
          continue;
        }
      }
      packed.push(page);
    }
    return packed;
  }

  async function plan(report, rankings, companyMark, stage) {
    markFinancialValues(report);
    const [intro, contents, ...sheets] = [...report.children];
    const caption = intro.querySelector("div > p:last-child");
    if (sheets.some(sheet => sheet.companyResearch)) caption.append(" · Research " + window.CompanyResearchPdf.edition);
    caption.append(" · bil = billion");
    const pages = [{ nodes: [intro, contents] }];
    for (const sheet of sheets) {
      if (sheet.companyResearch) {
        pages.push({ nodes: [sheet], research: sheet.companyResearch });
        continue;
      }
      const group = rankings[sheet.dataset.printTopic];
      if (!group?.length) {
        formatAmounts(sheet);
        pages.push({ nodes: [sheet] });
        continue;
      }
      for (let i = 0; i < group.length;) {
        const count = group.length - i === rankingsPerPage + 1 ? rankingsPerPage - 1 : rankingsPerPage;
        const page = sheet.cloneNode(true);
        if (i) page.removeAttribute("id");
        page.classList.add("nv-print-ranked-page");
        const prices = group[i].prices;
        if (prices) {
          page.querySelector("h2").textContent = "What if NVDA is " + prices.whatIf + "?";
          const summary = node("div", "", "nv-print-scenario-strip");
          summary.append(node("strong", "Is NVDA worth it now?", "nv-print-purpose"),
            node("span", "NVDA now " + prices.now, "nv-print-now"),
            node("span", "What if " + prices.whatIf, "nv-print-what-if"));
          page.append(summary, node("p", prices.cohort + " · Close on " + prices.quote
            + " · Each NVIDIA price ranks separately against the same peers.", "nv-print-note"));
        } else {
          page.append(node("p", group[i].detail + " · Highest values first", "nv-print-note"));
        }
        const batch = group.slice(i, i + count);
        const yields = batch.filter(rank => yieldMetrics.has(rank.metric));
        batch.forEach((rank, index) => {
          if (rank === yields[0]) page.append(yieldReference(yields));
          else if (rank.metric === "evEbitda") page.append(ebitdaReference(rank));
          else if (!yieldMetrics.has(rank.metric)) page.append(rankingPanel(rank, companyMark, (i + index) % 2 === 1));
        });
        formatAmounts(page);
        pages.push({ nodes: [page] });
        i += count;
      }
    }
    const packed = await packChartPages(pages, stage);
    const destinations = new Map();
    packed.forEach(({ nodes }, i) => {
      for (const section of nodes) if (section.id) destinations.set("#" + section.id, i + 1);
    });
    contents.querySelector(".nv-print-toc-count").textContent = packed.length + " pages";
    const bookmarks = [...contents.querySelectorAll("a")].map(link => {
      const href = link.getAttribute("href");
      const pageNumber = destinations.get(href);
      link.querySelector(".nv-print-toc-page").textContent = pageNumber;
      let title = link.dataset.outlineTitle;
      if (href === "#nv-pdf-simulation" && rankings.simulation?.[0]?.prices) {
        title = "What if NVDA is " + rankings.simulation[0].prices.whatIf + "?";
        link.querySelector(".nv-print-toc-label").textContent = title;
      }
      return [title, pageNumber];
    });
    return { pages: packed, destinations, bookmarks };
  }

  function text(pdf, value, x, y, { size = 9, color = navy, bold = false, align = "left", serif = false } = {}) {
    pdf.setFont(serif ? "times" : "helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color);
    pdf.text(String(value).replaceAll("−", "-").replaceAll("—", "-"), x, y, { align });
  }

  function node(tag, value = "", className = "") {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = value;
    return element;
  }

  function referenceTable(title, columns, rows) {
    const section = node("section", "", "nv-print-rank-reference");
    const table = node("table", "", "nv-print-table");
    table.setAttribute("aria-label", title);
    const head = table.createTHead().insertRow();
    for (const label of columns) head.append(node("th", label));
    const body = table.createTBody();
    for (const values of rows) {
      const row = body.insertRow();
      for (const value of values) row.append(node("td", value));
    }
    section.append(node("h3", title), table);
    return section;
  }

  function yieldReference(ranks) {
    const cases = ranks[0].entries.filter(entry => entry.featured);
    const columns = ["Measure", ...cases.map(entry => entry.name), "Peer median"];
    const rows = ranks.map(rank => [rank.title,
      ...rank.entries.filter(entry => entry.featured).map(entry => rank.format(entry.value)), rank.median]);
    const section = referenceTable("Valuation yields", columns, rows);
    const fcf = ranks.find(rank => rank.metric === "fcfy");
    if (fcf) {
      const negatives = fcf.entries.filter(entry => !entry.featured && entry.value < 0)
        .sort((a, b) => a.value - b.value)
        .map(entry => entry.company.ticker + " " + fcf.format(entry.value).replace(/^-/, "−"));
      if (negatives.length) {
        const note = node("p", "Negative free cash flow yields · " + negatives.join(" · "), "nv-print-note");
        note.style.color = "#9e292d";
        section.append(note);
      }
    }
    return section;
  }

  function ebitdaReference(rank) {
    const cases = rank.entries.filter(entry => entry.featured);
    const peers = rank.entries.filter(entry => !entry.featured && Number.isFinite(entry.value));
    const reference = peers.find(entry => entry.company.ticker === "QCOM") || peers[0];
    const columns = [...cases.map(entry => entry.name), reference?.company.name || "Peer reference"];
    const values = [...cases.map(entry => rank.format(entry.value)), rank.format(reference?.value)];
    const section = referenceTable(rank.title, columns, [values]);
    section.append(node("p", cases[0].formula + " · " + peers.length + " eligible " +
      (peers.length === 1 ? "peer" : "peers") + " in the selected group", "nv-print-note"));
    return section;
  }

  function rankingPanel(rank, companyMark, alternate) {
    const ordered = window.NvidiaLogoRanking.orderEntries(rank.entries, !rank.higher);
    const topPeers = new Set(ordered.filter(entry => !entry.featured).slice(0, peerLimit));
    const shown = ordered.filter(entry => entry.featured || topPeers.has(entry))
      .concat(rank.entries.filter(entry => entry.featured && !Number.isFinite(entry.value)));
    const panel = node("section", "", "nv-print-rank-band");
    panel.classList.toggle("nv-print-rank-alternate", alternate);
    const key = rank.title.split(" / ")[0];
    const marginChange = rank.title.endsWith(" change (pp)");
    const fcfMarginChange = marginChange && /^free cash flow margin$/i.test(key);
    panel.classList.toggle("nv-print-margin-change", marginChange);
    panel.classList.toggle("nv-print-fcf-margin-change", fcfMarginChange);
    const accent = /liabilit/i.test(key) ? "liabilities" : /cash flow/i.test(key) ? "cashflow"
      : /assets|equity/i.test(key) ? "assets" : /cash/i.test(key) ? "cash" : "revenue";
    panel.dataset.accent = accent;
    const chart = node("div", "", "nv-print-rank-chart");
    chart.dataset.watermark = key.toUpperCase();
    chart.append(node("h3", rank.title));
    const table = node("table", "", "nv-print-rank-table");
    table.setAttribute("aria-label", rank.title + " ranking");
    const heading = table.createTHead().insertRow();
    const columns = fcfMarginChange ? ["Rank", "Company", "Relative bar", "Value"] : ["Rank", "Relative bar", "Company", "Value"];
    for (const label of columns) heading.append(node("th", label));
    const body = table.createTBody();
    const values = shown.map(entry => entry.value).filter(Number.isFinite);
    const low = Math.min(0, ...values), high = Math.max(0, ...values);
    const point = value => (value - low) / (high - low || 1) * 100;
    const zero = point(0);
    for (const entry of shown) {
      const row = body.insertRow();
      const valid = Number.isFinite(entry.value);
      if (entry.featured) row.dataset.scenario = entry.scenario || "now";
      const position = valid ? (entry.rank ?? ordered.findIndex(item => item.value === entry.value) + 1) : null;
      const bar = node("td", "", "nv-print-rank-track");
      if (valid) {
        const axis = node("i", "", "nv-print-rank-zero");
        axis.style.left = zero + "%";
        const block = node("i", "", entry.value < 0 ? "nv-print-rank-bar nv-print-rank-negative" : "nv-print-rank-bar");
        const edge = point(entry.value);
        block.style.left = Math.min(zero, edge) + "%";
        block.style.width = Math.max(.6, Math.abs(edge - zero)) + "%";
        bar.append(axis, block);
      }
      const company = node("th");
      company.scope = "row";
      const name = node("span", entry.name || entry.company.name, "nv-print-rank-company");
      name.prepend(companyMark(entry.company));
      company.append(name);
      const amount = node("td", valid ? rank.format(entry.value) : "—");
      amount.classList.toggle("nv-print-adverse", marginChange && entry.value < 0);
      row.append(node("td", position ? "#" + position : "—"), ...(fcfMarginChange ? [company, bar] : [bar, company]), amount);
    }
    chart.append(table);

    const notes = node("aside", "", "nv-print-rank-notes");
    const cases = rank.entries.filter(entry => entry.featured);
    if (rank.prices) {
      notes.append(node("p", cases[0].description), node("strong", cases[0].formula, "nv-print-rank-formula"));
      for (const entry of cases) {
        const block = node("div", "", "nv-print-" + entry.scenario);
        block.append(node("strong", entry.name + (entry.rank ? " · #" + entry.rank + " of " + entry.total : "")),
          node("p", entry.calculation));
        notes.append(block);
      }
      notes.append(node("p", "Peer median " + rank.median, "nv-print-note"));
    } else {
      const issuer = cases[0];
      const position = ordered.findIndex(entry => entry.value === issuer?.value) + 1;
      if (rank.description) notes.append(node("strong", rank.description, "nv-print-rank-formula"));
      if (position && marginChange && issuer.value < 0) {
        const summary = node("div", "NVIDIA  #" + position + " of " + ordered.length + "  ·  ", "nv-print-now");
        summary.append(node("span", rank.format(issuer.value), "nv-print-adverse"));
        notes.append(summary);
      } else if (position) notes.append(node("div", "NVIDIA  #" + position + " of " + ordered.length + "  ·  " + rank.format(issuer.value), "nv-print-now"));
      else notes.append(node("p", "NVIDIA value unavailable"));
    }
    const peerCount = ordered.filter(entry => !entry.featured).length;
    const display = Math.min(peerLimit, peerCount);
    const direction = rank.higher ? "Higher ranks first" : "Lower ranks first";
    notes.append(node("p", direction + " · " + display + " of " + peerCount + " eligible peers displayed", "nv-print-note"));
    panel.append(chart, notes);
    return panel;
  }

  function addSearchText(pdf, doc, report, bounds, scale) {
    const walker = doc.createTreeWalker(report, NodeFilter.SHOW_TEXT);
    const range = doc.createRange();
    pdf.setFont("helvetica", "normal");
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const content = node.textContent.trim().replace(/\s+/g, " ").replaceAll("−", "-").replaceAll("↗", "");
      if (!content) continue;
      range.selectNodeContents(node);
      const rect = range.getClientRects()[0];
      if (!rect?.width || !rect.height) continue;
      const font = parseFloat(doc.defaultView.getComputedStyle(node.parentElement).fontSize);
      pdf.setFontSize(font * scale * 72 / 25.4);
      pdf.text(content, margin + (rect.left - bounds.left) * scale,
        top + (rect.top - bounds.top + rect.height * .8) * scale, { renderingMode: "invisible" });
    }
  }

  async function showPage(stage, nodes) {
    const { doc, report } = stage;
    report.replaceChildren(...nodes.map(node => doc.importNode(node, true)));
    const images = [...report.querySelectorAll("img")];
    images.forEach(img => { img.loading = "eager"; });
    await Promise.allSettled(images.map(img => img.decode()));
  }

  async function addReportPage(pdf, stage, nodes, destinations, imageTools, fontEmbedCSS) {
    const { doc, report } = stage;
    await showPage(stage, nodes);
    const bounds = report.getBoundingClientRect();
    const height = Math.ceil(bounds.height);
    const scale = Math.min(paperWidth / bounds.width, paperHeight / height);
    const image = await imageTools.toJpeg(report, { width: Math.ceil(bounds.width), height, pixelRatio: 1.6,
      backgroundColor: "#ffffff", quality: .89, fontEmbedCSS });
    pdf.addImage(image, "JPEG", margin, top, bounds.width * scale, height * scale, undefined, "FAST");
    addSearchText(pdf, doc, report, bounds, scale);
    for (const link of report.querySelectorAll("a[href]")) {
      const target = destinations.get(link.getAttribute("href"));
      const options = target ? { pageNumber: target } : { url: link.href };
      for (const rect of link.getClientRects()) {
        pdf.link(margin + (rect.left - bounds.left) * scale, top + (rect.top - bounds.top) * scale,
          rect.width * scale, rect.height * scale, options);
      }
    }
  }

  async function save(report, { rankings, companyMark, asOf, status }) {
    const generatedAt = new Date();
    const [JsPdf, imageTools] = await Promise.all([
      load("vendor/jspdf-4.2.0.umd.min.js", () => window.jspdf?.jsPDF),
      load("vendor/html-to-image-1.11.13.min.js", () => window.htmlToImage),
    ]);
    const pdf = new JsPdf({ orientation: "portrait", format: "a4", unit: "mm", compress: true, putOnlyUsedFonts: true });
    pdf.setProperties({ title: "NVIDIA historical dashboard", subject: "Financial history and peer rankings" });
    const stage = await mountStage();
    try {
      stage.report.append(stage.doc.importNode(report.firstElementChild, true));
      await stage.doc.fonts.ready;
      const { pages, destinations, bookmarks } = await plan(report, rankings, companyMark, stage);
      await showPage(stage, pages[0].nodes);
      const fontEmbedCSS = await imageTools.getFontEmbedCSS(stage.report, { preferredFontFormat: "woff2" });
      for (const [i, page] of pages.entries()) {
        if (i) pdf.addPage();
        status("Preparing PDF · " + (i + 1) + " of " + pages.length + " pages");
        if (page.research) await window.CompanyResearchPdf.draw(pdf, page.research);
        else await addReportPage(pdf, stage, page.nodes, destinations, imageTools, fontEmbedCSS);
        text(pdf, "NVDA  /  MARKET INTELLIGENCE HUB", margin, pageHeight - 5, { size: 7, color: muted });
        text(pdf, i + 1, pageWidth - margin, pageHeight - 5, { size: 8, color: muted, align: "right" });
      }
      for (const [label, pageNumber] of bookmarks) pdf.outline.add(null, label, { pageNumber });
      const filename = window.MarketIntelPdfNames?.filename({
        section: "Shares", subsection: "NVDA", type: "Dashboard", title: "Financial History",
        edition: asOf, editionType: "As of"
      }, generatedAt) ?? ("NVIDIA Historical Dashboard - " + asOf + ".pdf");
      pdf.save(filename);
    } finally {
      stage.frame.remove();
    }
  }

  window.NvdaPdfDownload = { save };
})();
