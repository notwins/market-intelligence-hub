(() => {
  "use strict";
  const margin = 12;
  const top = 11;
  const pageWidth = 210;
  const pageHeight = 297;
  const paperWidth = pageWidth - margin * 2;
  const paperHeight = pageHeight - top * 2;
  const rankingsPerPage = 4;
  const peerLimit = 20;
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

  function plan(report, rankings) {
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
      const heading = sheet.querySelector("h2").textContent;
      for (let i = 0; i < group.length; i += rankingsPerPage) {
        pages.push({ heading, rankings: group.slice(i, i + rankingsPerPage), start: i + 1, total: group.length });
      }
    }
    for (const link of contents.querySelectorAll("a")) {
      link.lastElementChild.textContent = destinations.get(link.getAttribute("href"));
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

  async function rankingLogos(rankings, companyMark) {
    const companies = new Map(Object.values(rankings).flatMap(group => group.flatMap(rank =>
      rank.entries.map(({ company }) => [company.ticker, company]))));
    const logos = new Map();
    await Promise.all([...companies].map(async ([ticker, company]) => {
      const img = companyMark(company);
      if (img.tagName !== "IMG") return;
      img.loading = "eager";
      try {
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 64;
        const scale = 64 / Math.max(img.naturalWidth, img.naturalHeight);
        const width = img.naturalWidth * scale;
        const height = img.naturalHeight * scale;
        canvas.getContext("2d").drawImage(img, (64 - width) / 2, (64 - height) / 2, width, height);
        logos.set(ticker, canvas.toDataURL("image/png"));
      } catch {
        // The ticker remains available even if its logo fails to load.
      }
    }));
    return logos;
  }

  function drawRanking(pdf, rank, logos, x, y, width) {
    // The dashboard lists weaker values first. The PDF starts at rank one.
    const ordered = window.NvidiaLogoRanking.orderEntries(rank.entries, !rank.higher);
    const topPeers = new Set(ordered.filter(entry => !entry.featured).slice(0, peerLimit));
    const shown = ordered.filter(entry => entry.featured || topPeers.has(entry));
    const nvidia = rank.entries.find(entry => entry.featured);
    if (nvidia && !Number.isFinite(nvidia.value)) shown.push(nvidia);

    pdf.setFillColor("#f3f7ef");
    pdf.roundedRect(x, y, width, 119, 2, 2, "F");
    text(pdf, rank.title, x + 4, y + 7, { size: 11.4, bold: true, serif: true });
    text(pdf, rank.detail, x + 4, y + 12, { size: 8.2, color: muted });
    const detail = (rank.higher ? "High to low" : "Low to high") + "  ·  " + ordered.length + " companies with data";
    text(pdf, detail, x + 4, y + 16.6, { size: 7.8, color: muted });
    const values = shown.map(entry => entry.value).filter(Number.isFinite);
    const low = Math.min(0, ...values);
    const high = Math.max(0, ...values);
    const barStart = x + 31;
    const barWidth = width - 58;
    const point = value => barStart + (value - low) / (high - low || 1) * barWidth;
    const zero = point(0);
    const pitch = 4.58;
    shown.forEach((entry, i) => {
      const line = y + 21.2 + i * pitch;
      const { ticker } = entry.company;
      const valid = Number.isFinite(entry.value);
      if (entry.featured || i % 2 === 0) {
        pdf.setFillColor(entry.featured ? "#dcebd5" : "#ffffff");
        pdf.rect(x + 2, line - 3, width - 4, pitch, "F");
      }
      const style = { size: 8.5, bold: entry.featured, color: entry.featured ? green : navy };
      if (valid) {
        const position = ordered.findIndex(other => other.value === entry.value) + 1;
        text(pdf, position, x + 8, line, { ...style, align: "right" });
        const edge = point(entry.value);
        pdf.setFillColor(entry.featured ? green : entry.value < 0 ? "#ab625b" : "#638387");
        pdf.rect(Math.min(edge, zero), line - 2.45, Math.max(.25, Math.abs(edge - zero)), 2.8, "F");
      }
      if (logos.has(ticker)) pdf.addImage(logos.get(ticker), "PNG", x + 10, line - 2.95, 3.6, 3.6, ticker, "FAST");
      text(pdf, ticker, x + 15, line, style);
      text(pdf, valid ? rank.format(entry.value) : "N/A", x + width - 4, line, { ...style, align: "right" });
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

  async function save(report, { rankings, companyMark, asOf, status }) {
    const [JsPdf, imageTools, logos] = await Promise.all([
      load("vendor/jspdf-4.2.0.umd.min.js", () => window.jspdf?.jsPDF),
      load("vendor/html-to-image-1.11.13.min.js", () => window.htmlToImage),
      rankingLogos(rankings, companyMark),
    ]);
    const pdf = new JsPdf({ orientation: "portrait", format: "a4", unit: "mm", compress: true, putOnlyUsedFonts: true });
    pdf.setProperties({ title: "NVIDIA historical dashboard", subject: "Financial history and peer rankings" });
    const { pages, destinations, bookmarks } = plan(report, rankings);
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
          const range = page.start + (page.rankings.length > 1 ? "-" + (page.start + page.rankings.length - 1) : "");
          text(pdf, "Comparisons " + range + " of " + page.total, pageWidth - margin, 17, { color: muted, align: "right" });
          text(pdf, "Top " + peerLimit + " peers per measure, plus NVIDIA. Ranks use all companies with data.", margin, 24, { color: muted });
          const gap = 5;
          const width = (paperWidth - gap) / 2;
          page.rankings.forEach((rank, j) =>
            drawRanking(pdf, rank, logos, margin + (j % 2) * (width + gap), 30 + Math.floor(j / 2) * 124, width));
        }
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
