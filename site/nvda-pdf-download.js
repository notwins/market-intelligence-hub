(() => {
  "use strict";
  const margin = 12;
  const top = 11;
  const paperWidth = 297 - margin * 2;
  const paperHeight = 210 - top * 2;
  const navy = "#17251c";
  const green = "#246b42";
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
    frame.style.cssText = "position:fixed;left:-9999px;top:0;width:1032px;height:716px;border:0;pointer-events:none";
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
        .nv-print-intro h1 { white-space: nowrap; }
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

  function plan(report, groups) {
    const [intro, contents, ...sheets] = [...report.children];
    const pages = [{ nodes: [intro, contents] }];
    const destinations = new Map();
    const rankingDestinations = new Map();
    for (const sheet of sheets) {
      if (sheet.id) destinations.set("#" + sheet.id, pages.length + 1);
      if (sheet.dataset.pdfRankings === undefined) {
        pages.push({ nodes: [sheet] });
        continue;
      }
      const group = groups[Number(sheet.dataset.pdfRankings)];
      const heading = sheet.querySelector("h2").textContent;
      rankingDestinations.set(heading, pages.length + 1);
      if (!group.length) {
        pages.push({ nodes: [sheet] });
        continue;
      }
      for (let i = 0; i < group.length; i += 2) {
        pages.push({ heading, rankings: group.slice(i, i + 2), start: i + 1, total: group.length });
      }
    }
    for (const link of contents.querySelectorAll("a")) {
      link.lastElementChild.textContent = destinations.get(link.getAttribute("href"));
    }
    const bookmarks = [...contents.querySelectorAll("a")].map(link =>
      [link.querySelector(".nv-print-toc-label").textContent, destinations.get(link.getAttribute("href"))]);
    return { pages, destinations, bookmarks: [...bookmarks, ...rankingDestinations] };
  }

  function text(pdf, value, x, y, { size = 9, color = navy, bold = false, align = "left", serif = false } = {}) {
    pdf.setFont(serif ? "times" : "helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color);
    pdf.text(String(value).replaceAll("−", "-").replaceAll("—", "-"), x, y, { align });
  }

  function drawRanking(pdf, rank, y) {
    const { axis, orderEntries } = window.NvidiaLogoRanking;
    const values = orderEntries(rank.entries, rank.higher);
    const featured = values.find(entry => entry.featured);
    const direction = rank.higher ? "Higher values rank better" : "Lower values rank better";
    const detail = rank.detail + "  ·  " + direction + "  ·  " + values.length + " of " + rank.entries.length + " with data";
    const position = featured ? 1 + values.filter(entry => rank.higher ? entry.value > featured.value : entry.value < featured.value).length : null;
    const nvda = featured ? "NVDA  #" + position + " of " + values.length + "  ·  " + rank.format(featured.value) : "NVDA  ·  Value unavailable";
    const left = margin + 25;
    const right = 297 - margin - 4;
    const height = 49;
    const bottom = y + 66;
    const scale = axis(values.map(entry => entry.value));
    const point = n => bottom - height * scale.pct(n) / 100;
    const baseline = point(0);
    pdf.setFillColor("#f3f7ef");
    pdf.roundedRect(margin, y, paperWidth, 81, 2, 2, "F");
    text(pdf, rank.title, margin + 4, y + 6, { size: 14, bold: true, serif: true });
    text(pdf, detail, margin + 4, y + 11, { size: 8.5, color: muted });
    text(pdf, nvda, 297 - margin - 4, y + 7, { size: 11, color: green, bold: true, align: "right" });
    if (!values.length) {
      text(pdf, "No comparable values for this selection.", left, y + 32, { color: muted });
      return;
    }
    const interval = (right - left) / values.length;
    const barWidth = Math.min(15, interval * .60);
    const format = rank.axis || rank.format;
    for (const tick of scale.ticks) {
      const at = point(tick);
      pdf.setLineWidth(tick === 0 ? .24 : .14);
      pdf.setDrawColor(tick === 0 ? "#8ba18c" : "#d3dfd0");
      pdf.line(left, at, right, at);
      text(pdf, format(tick), left - 2, at + 1, { size: 7.4, align: "right", color: muted });
    }
    values.forEach((entry, i) => {
      const x = left + interval * (i + .5);
      const end = point(entry.value);
      pdf.setFillColor(entry.featured ? green : entry.value < 0 ? "#ab625b" : "#638387");
      pdf.rect(x - barWidth / 2, Math.min(end, baseline), barWidth, Math.max(.22, Math.abs(end - baseline)), "F");
      const lower = values.length >= 22 && i % 2;
      text(pdf, entry.company.ticker, x, bottom + 4 + (lower ? 4.25 : 0),
        { size: 8.1, bold: entry.featured, color: entry.featured ? green : navy, align: "center" });
    });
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

  async function save(report, groups, asOf, status) {
    const [JsPdf, imageTools] = await Promise.all([
      load("vendor/jspdf-4.2.0.umd.min.js", () => window.jspdf?.jsPDF),
      load("vendor/html-to-image-1.11.13.min.js", () => window.htmlToImage),
    ]);
    const pdf = new JsPdf({ orientation: "landscape", format: "a4", unit: "mm", compress: true, putOnlyUsedFonts: true });
    pdf.setProperties({ title: "NVIDIA historical dashboard", subject: "Financial history and peer rankings" });
    const { pages, destinations, bookmarks } = plan(report, groups);
    const stage = await mountStage();
    try {
      stage.report.append(...pages[0].nodes.map(node => stage.doc.importNode(node, true)));
      await stage.doc.fonts.ready;
      const fontEmbedCSS = await imageTools.getFontEmbedCSS(stage.report, { preferredFontFormat: "woff2" });
      for (const [i, page] of pages.entries()) {
        if (i) pdf.addPage();
        status("Preparing PDF · " + (i + 1) + " of " + pages.length + " pages");
        if (page.nodes) {
          await addReportPage(pdf, stage, page.nodes, destinations, imageTools, fontEmbedCSS);
        } else {
          text(pdf, page.heading, margin, 17, { size: 21, bold: true, serif: true });
          const range = page.start + (page.rankings.length > 1 ? "-" + (page.start + 1) : "");
          text(pdf, "Charts " + range + " of " + page.total, 297 - margin, 17, { color: muted, align: "right" });
          page.rankings.forEach((rank, j) => drawRanking(pdf, rank, 24 + j * 87));
        }
        text(pdf, "NVDA  /  MARKET INTELLIGENCE HUB", margin, 205.5, { size: 7, color: muted });
        text(pdf, i + 1, 297 - margin, 205.5, { size: 8, color: muted, align: "right" });
      }
      for (const [label, pageNumber] of bookmarks) pdf.outline.add(null, label, { pageNumber });
      pdf.save("NVIDIA Historical Dashboard - " + asOf + ".pdf");
    } finally {
      stage.frame.remove();
    }
  }

  window.NvdaPdfDownload = { save };
})();
