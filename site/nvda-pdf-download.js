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
        .nv-print-intro > div { flex: 1; min-width: 0; }
        .nv-print-layout { display: grid; grid-template-columns: 1fr; gap: 3mm; }
        .nv-print-card .nv-print-figure > img { max-height: 55mm; }
        .nv-print-sheet .nv-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .nv-print-sheet .nv-source-grid { align-items: start; }
        .nv-print-sheet .nv-source-grid article { display: block; }
        .nv-statement-print .workspace-icon { width: 1em; height: 1em; vertical-align: -.12em; margin-right: .22em; }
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

  function plan(report, rankings, companyMark) {
    const [intro, contents, ...sheets] = [...report.children];
    const pages = [{ nodes: [intro, contents] }];
    const destinations = new Map();
    for (const sheet of sheets) {
      if (sheet.id) destinations.set("#" + sheet.id, pages.length + 1);
      const group = rankings[sheet.dataset.printTopic];
      if (!group?.length) {
        pages.push({ nodes: [sheet] });
        continue;
      }
      for (let i = 0; i < group.length;) {
        const count = group.length - i === rankingsPerPage + 1 ? rankingsPerPage - 1 : rankingsPerPage;
        const page = sheet.cloneNode(true);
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
        page.append(...group.slice(i, i + count).map((rank, index) => rankingPanel(rank, companyMark, (i + index) % 2 === 1)));
        pages.push({ nodes: [page] });
        i += count;
      }
    }
    for (const link of contents.querySelectorAll("a")) {
      link.lastElementChild.textContent = destinations.get(link.getAttribute("href"));
      if (link.getAttribute("href") === "#nv-pdf-simulation" && rankings.simulation?.[0]?.prices) {
        link.firstElementChild.textContent = "What if NVDA is " + rankings.simulation[0].prices.whatIf + "?";
      }
    }
    const bookmarks = [...contents.querySelectorAll("a")].map(link =>
      [link.querySelector(".nv-print-toc-label").textContent, destinations.get(link.getAttribute("href"))]);
    return { pages, destinations, bookmarks };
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

  function rankingPanel(rank, companyMark, alternate) {
    const ordered = window.NvidiaLogoRanking.orderEntries(rank.entries, !rank.higher);
    const topPeers = new Set(ordered.filter(entry => !entry.featured).slice(0, peerLimit));
    const shown = ordered.filter(entry => entry.featured || topPeers.has(entry))
      .concat(rank.entries.filter(entry => entry.featured && !Number.isFinite(entry.value)));
    const panel = node("section", "", "nv-print-rank-band");
    panel.classList.toggle("nv-print-rank-alternate", alternate);
    const key = rank.title.split(" / ")[0];
    const accent = /liabilit/i.test(key) ? "liabilities" : /cash flow/i.test(key) ? "cashflow"
      : /assets|equity/i.test(key) ? "assets" : /cash/i.test(key) ? "cash" : "revenue";
    panel.dataset.accent = accent;
    const chart = node("div", "", "nv-print-rank-chart");
    chart.dataset.watermark = key.toUpperCase();
    chart.append(node("h3", rank.title));
    const table = node("table", "", "nv-print-rank-table");
    table.setAttribute("aria-label", rank.title + " ranking");
    const heading = table.createTHead().insertRow();
    for (const label of ["Rank", "Relative bar", "Company", "Value"]) heading.append(node("th", label));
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
      row.append(node("td", position ? "#" + position : "—"), bar, company,
        node("td", valid ? rank.format(entry.value) : "—"));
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
      if (position) notes.append(node("div", "NVIDIA  #" + position + " of " + ordered.length + "  ·  " + rank.format(issuer.value), "nv-print-now"));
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

  async function addReportPage(pdf, stage, nodes, destinations, imageTools, fontEmbedCSS) {
    const { doc, report } = stage;
    report.replaceChildren(...nodes.map(node => doc.importNode(node, true)));
    const images = [...report.querySelectorAll("img")];
    images.forEach(img => { img.loading = "eager"; });
    await Promise.allSettled(images.map(img => img.decode()));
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
    const [JsPdf, imageTools] = await Promise.all([
      load("vendor/jspdf-4.2.0.umd.min.js", () => window.jspdf?.jsPDF),
      load("vendor/html-to-image-1.11.13.min.js", () => window.htmlToImage),
    ]);
    const pdf = new JsPdf({ orientation: "portrait", format: "a4", unit: "mm", compress: true, putOnlyUsedFonts: true });
    pdf.setProperties({ title: "NVIDIA historical dashboard", subject: "Financial history and peer rankings" });
    const { pages, destinations, bookmarks } = plan(report, rankings, companyMark);
    const stage = await mountStage();
    try {
      stage.report.append(...pages[0].nodes.map(node => stage.doc.importNode(node, true)));
      await stage.doc.fonts.ready;
      const fontEmbedCSS = await imageTools.getFontEmbedCSS(stage.report, { preferredFontFormat: "woff2" });
      for (const [i, page] of pages.entries()) {
        if (i) pdf.addPage();
        status("Preparing PDF · " + (i + 1) + " of " + pages.length + " pages");
        await addReportPage(pdf, stage, page.nodes, destinations, imageTools, fontEmbedCSS);
        text(pdf, "NVDA  /  MARKET INTELLIGENCE HUB", margin, pageHeight - 5, { size: 7, color: muted });
        text(pdf, i + 1, pageWidth - margin, pageHeight - 5, { size: 8, color: muted, align: "right" });
      }
      for (const [label, pageNumber] of bookmarks) pdf.outline.add(null, label, { pageNumber });
      pdf.save("NVIDIA Historical Dashboard - " + asOf + ".pdf");
    } finally {
      stage.frame.remove();
    }
  }

  window.NvdaPdfDownload = { save };
})();
