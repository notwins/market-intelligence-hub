(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const dialog = byId("baba-pdf-dialog");
  const form = byId("baba-pdf-form");
  const status = byId("baba-pdf-status");
  const submit = form.querySelector('[type="submit"]');
  const triggers = [...document.querySelectorAll("[data-baba-pdf]")];
  const sitePage = "https://notwins.github.io/market-intelligence-hub/baba-history.html";
  const titles = {
    "book-value": "Book value and latest results",
    financials: "Financial history",
    comparisons: "Peer ranking and trend",
    "peer-pair": "Alibaba head-to-head",
    market: "Price and valuation history",
    credit: "Liquidity and capital allocation",
    "related-research": "BOS and Morningstar research",
    "price-simulator": "Price scenario",
  };
  let library;
  let opener;

  function loadPdf() {
    if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
    if (!library) {
      library = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "vendor/jspdf-4.2.0.umd.min.js";
        script.onload = () => window.jspdf?.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error("PDF library unavailable"));
        script.onerror = () => { script.remove(); reject(new Error("PDF library unavailable")); };
        document.head.append(script);
      }).catch(error => { library = null; throw error; });
    }
    return library;
  }

  const clean = value => String(value ?? "").replace(/[–—−‑]/g, "-").replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"').replace(/¥/g, "CNY ").replace(/↗/g, "").replace(/\s+/g, " ").trim();

  function file(Pdf, sections) {
    const pdf = new Pdf({ format: "a4", unit: "mm", compress: true });
    pdf.setProperties({ title: "Alibaba History", subject: "Book value, financial history and peer comparisons" });
    const left = 15;
    const width = 180;
    const bottom = 276;
    const ink = "#331f2b";
    const accent = "#963c25";
    const destinations = [];
    let y;
    let chapter;

    function start(title, continued = false) {
      pdf.addPage();
      pdf.setFillColor("#432735");
      pdf.rect(0, 0, 210, 20, "F");
      pdf.setTextColor("#ffffff");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(12);
      pdf.text("Alibaba History  |  BABA and 9988", left, 12);
      y = 30;
      line(title + (continued ? " (continued)" : ""), 15, true);
    }

    function ensure(height) {
      if (y + height <= bottom) return false;
      start(chapter, true);
      return true;
    }

    function line(value, size = 10, bold = false) {
      if (!clean(value)) return;
      const style = () => {
        pdf.setFont("helvetica", bold ? "bold" : "normal");
        pdf.setTextColor(ink);
        pdf.setFontSize(size);
      };
      style();
      const lines = pdf.splitTextToSize(clean(value), width);
      for (const row of lines) {
        if (ensure(size * .44)) style();
        pdf.text(row, left, y);
        y += size * .44;
      }
      y += 2;
    }

    function externalLinks(nodes) {
      const seen = new Set();
      for (const link of nodes) {
        if (!link.textContent.trim() || !link.getAttribute("href") || link.getAttribute("href").startsWith("#") || seen.has(link.href)) continue;
        seen.add(link.href);
        ensure(6);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9);
        pdf.setTextColor(accent);
        pdf.textWithLink(clean(link.textContent), left, y, { url: link.href });
        y += 4.9;
      }
    }

    function table(element) {
      if (!element?.rows.length) return;
      const rows = Array.from(element.rows);
      const cols = rows[0].cells.length;
      const cloud = rows[0].cells[0].textContent === "Cloud business";
      const widths = cloud ? [38, 22, 20, 29, 54, 17]
        : cols === 2 ? [110, 70]
        : cols === 7 ? [39, 24, 26, 24, 24, 27, 16]
        : [44, ...Array(cols - 1).fill(136 / (cols - 1))];

      function measure(row, heading) {
        const font = heading ? "bold" : "normal";
        pdf.setFont("helvetica", font);
        pdf.setFontSize(8.7);
        const cells = Array.from(row.cells, (cell, index) => ({
          lines: pdf.splitTextToSize(clean(cell.innerText || cell.textContent), widths[index] - 4),
          href: cell.querySelector("a[href]")?.href,
        }));
        return { font, cells, height: 2.8 + Math.max(...cells.map(cell => cell.lines.length)) * 3.9, heading,
          focal: row.classList.contains("baba-total") };
      }

      function draw(row) {
        if (row.heading || row.focal) {
          pdf.setFillColor(row.heading ? "#f3e4e7" : "#fbefe8");
          pdf.rect(left, y, width, row.height, "F");
        }
        pdf.setFont("helvetica", row.font);
        pdf.setFontSize(8.7);
        let x = left;
        row.cells.forEach(({ lines, href }, index) => {
          pdf.setTextColor(href ? accent : ink);
          pdf.text(lines, x + 2, y + 3.6, { lineHeightFactor: 1.24 });
          if (href) pdf.link(x + 1, y, widths[index] - 2, row.height, { url: href });
          x += widths[index];
        });
        pdf.setDrawColor("#ded1d6");
        pdf.line(left, y + row.height, left + width, y + row.height);
        y += row.height;
      }

      const headers = measure(rows[0], true);
      const body = rows.slice(1).map(row => measure(row, false));
      ensure(headers.height + (body[0]?.height ?? 0));
      draw(headers);
      for (const row of body) {
        if (ensure(row.height)) draw(headers);
        draw(row);
      }
      y += 5;
    }

    function graph(id, includeValues = true) {
      const element = byId(id);
      if (element.closest("[hidden]")) return;
      const result = window.NvidiaCharts.printChart(element, { width: 720, height: 240 });
      if (!result) return;
      ensure(68);
      if (!window.NvidiaCharts.drawPdfChart?.(pdf, result.image, left, y, width, 60)) {
        pdf.addImage(result.image.src, "PNG", left, y, width, 60);
      }
      y += 64;
      if (includeValues) {
        line(element.querySelector(".nv-chart-values")?.innerText, 9);
        return;
      }
      let x = left;
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      const legends = result.series.map(series => [series, pdf.getTextWidth(clean(series.label)) + 11]);
      for (const [series, span] of legends) {
        if (x + span > left + width) {
          x = left;
          y += 5;
        }
        pdf.setTextColor(ink);
        pdf.setDrawColor(series.color);
        pdf.setLineWidth(.65);
        pdf.line(x, y - 1, x + 4, y - 1);
        pdf.setLineWidth(.2);
        pdf.text(clean(series.label), x + 6, y);
        x += span;
      }
      y += 7;
    }

    function cloudRanking() {
      const rows = [...byId("baba-peer-rank").children];
      line(byId("baba-peer-rank-title").textContent, 11, true);
      ensure(rows.length * 8);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.setTextColor(ink);
      for (const row of rows) {
        const cellWidth = 91;
        const scale = parseFloat(row.style.getPropertyValue("--baba-rank-width")) / 100 || 0;
        pdf.text(clean(row.querySelector(".baba-company-chip").innerText), left, y + 3);
        pdf.setFillColor(row.style.getPropertyValue("--baba-rank-color"));
        if (scale > 0) pdf.rect(left + 44, y + .6, cellWidth * scale, 2.8, "F");
        pdf.text(clean(row.querySelector("strong").textContent), left + 153, y + 3);
        y += 7;
      }
      y += 4;
    }

    const content = {
      "book-value": () => {
        line(document.querySelector(".baba-hero-figure").innerText);
        table(document.querySelector("#book-value table"));
        for (const item of document.querySelectorAll("#book-value .baba-fine, #book-value .nv-insights article")) line(item.innerText);
        line(document.querySelector("#quarter-summary h2").innerText, 12, true);
        line(document.querySelector("#quarter-summary .nv-kpis").innerText);
      },
      financials: () => {
        line(byId("baba-financial-title").innerText, 12, true);
        line(byId("baba-financial-detail").innerText);
        graph("baba-financial-chart");
        table(document.querySelector("#financials table"));
      },
      comparisons: () => {
        line(byId("baba-peer-title").innerText, 12, true);
        line(byId("baba-peer-basis").innerText);
        table(byId("baba-peer-table"));
        if (byId("baba-peer-history").hidden) cloudRanking();
        else {
          line(byId("baba-peer-rank-title").innerText + " · " + byId("baba-peer-trend-title").innerText, 11, true);
          graph("baba-peer-chart", false);
        }
        line(byId("baba-peer-reading").innerText, 9);
        externalLinks(byId("baba-peer-sources").querySelectorAll("a[href]"));
      },
      "peer-pair": () => {
        line(byId("baba-peer-pair-period").innerText, 12, true);
        line(byId("baba-peer-basis").innerText);
        table(byId("baba-peer-pair-table"));
        line(byId("baba-peer-reading").innerText, 9);
        externalLinks(byId("baba-peer-pair").querySelectorAll("a[href]"));
        externalLinks(byId("baba-peer-sources").querySelectorAll("a[href]"));
      },
      market: () => {
        line(byId("baba-market-title").innerText, 12, true);
        line(byId("baba-market-detail").innerText);
        line(byId("baba-market-print-window").textContent);
        graph("baba-market-chart");
        line(byId("baba-market-range").innerText);
      },
      credit: () => {
        line(document.querySelector("#credit .nv-section-head > p").innerText);
        for (const item of document.querySelectorAll("#credit .nv-insights article")) line(item.innerText);
      },
      "related-research": () => {
        line(document.querySelector("#related-research .nv-section-head > p").innerText);
        table(document.querySelector("#related-research table"));
        for (const item of document.querySelectorAll("#related-research .nv-panel > p, #related-research .nv-insights article")) line(item.innerText);
      },
      "price-simulator": () => {
        line(byId("baba-sim-print-selection").textContent, 12, true);
        for (const result of document.querySelectorAll(".baba-sim-results > div")) line(result.innerText);
        line(byId("baba-sim-note").innerText);
      },
    };

    for (const id of sections) {
      chapter = titles[id];
      start(chapter);
      destinations.push({ title: chapter, page: pdf.getNumberOfPages() });
      content[id]();
      if (!["comparisons", "peer-pair"].includes(id)) externalLinks(byId(id).querySelectorAll("a[href]"));
    }

    chapter = "Contents";
    pdf.setPage(1);
    pdf.setFillColor("#432735");
    pdf.rect(0, 0, 210, 91, "F");
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor("#f9e6df");
    pdf.setFontSize(11);
    pdf.text("MARKET INTELLIGENCE HUB  /  SHARES", left, 28);
    pdf.setTextColor("#ffffff");
    pdf.setFontSize(31);
    pdf.text("Alibaba History", left, 46);
    pdf.setFontSize(12);
    pdf.text("NYSE BABA ADS  |  HKEX 9988 ordinary shares", left, 60);
    pdf.setFillColor("#f4b390");
    pdf.rect(left, 72, 26, 1, "F");

    y = 108;
    line("Contents", 18, true);
    y += 3;
    for (const { title, page } of destinations) {
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(11);
      pdf.setTextColor(ink);
      pdf.text(title, left, y);
      pdf.text(String(page), left + width, y, { align: "right" });
      pdf.setDrawColor("#ded1d6");
      pdf.line(left, y + 3, left + width, y + 3);
      pdf.link(left, y - 4, width, 9, { pageNumber: page });
      pdf.outline.add(null, title, { pageNumber: page });
      y += 11;
    }
    y += 6;
    pdf.setFontSize(10);
    pdf.setTextColor(accent);
    pdf.textWithLink("Open Alibaba History", left, y, { url: sitePage });

    const pages = pdf.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      pdf.setPage(i);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor("#684e5c");
      pdf.text("Market Intelligence Hub  |  Alibaba History", left, 288);
      if (i > 1) {
        pdf.text("Contents", 175, 288, { align: "right" });
        pdf.link(158, 284.5, 18, 5, { pageNumber: 1 });
      }
      pdf.text(i + " / " + pages, left + width, 288, { align: "right" });
    }
    return pdf;
  }

  for (const button of triggers) button.addEventListener("click", () => {
    opener = button;
    status.textContent = "";
    dialog.showModal();
  });
  dialog.addEventListener("close", () => opener?.focus());
  byId("baba-pdf-cancel").addEventListener("click", () => dialog.close());
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const sections = new FormData(form).getAll("section");
    if (!sections.length) {
      status.textContent = "Choose at least one section.";
      return;
    }
    const hasMissingData = sections.some(id =>
      id === "financials" && !byId("baba-statement-rows").rows.length ||
      id === "comparisons" && !byId("baba-peer-table").tBodies[0].rows.length ||
      id === "peer-pair" && (byId("baba-peer-pair").hidden || !byId("baba-peer-pair-table").tBodies[0].rows.length) ||
      id === "market" && !byId("baba-market-chart").querySelector("canvas"));
    if (hasMissingData) {
      status.textContent = "A selected section is still loading or unavailable.";
      return;
    }
    submit.disabled = true;
    status.textContent = "Preparing PDF…";
    try {
      const Pdf = await loadPdf();
      file(Pdf, sections).save("Alibaba History.pdf");
      dialog.close();
    } catch (error) {
      console.error(error);
      status.textContent = "The PDF could not be generated. You can still print the page.";
    } finally {
      submit.disabled = false;
    }
  });
})();
