(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const dialog = byId("baba-pdf-dialog");
  const form = byId("baba-pdf-form");
  const status = byId("baba-pdf-status");
  const submit = form.querySelector('[type="submit"]');
  const triggers = [...document.querySelectorAll("[data-baba-pdf]")];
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
    const pdf = new Pdf({ format: "a4", unit: "mm" });
    const left = 15;
    const width = 180;
    let y;

    function start(title, next) {
      if (next) pdf.addPage();
      pdf.setFillColor("#432735");
      pdf.rect(0, 0, 210, 27, "F");
      pdf.setTextColor("#ffffff");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(18);
      pdf.text("Alibaba Historical", left, 13);
      pdf.setFontSize(9);
      pdf.text("NYSE BABA  /  HKEX 9988", left, 20);
      y = 35;
      line(title, 15, true);
    }

    function ensure(height) {
      if (y + height <= 277) return;
      pdf.addPage();
      y = 17;
    }

    function line(value, size = 10, bold = false) {
      if (!clean(value)) return;
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      pdf.setTextColor("#331f2b");
      pdf.setFontSize(size);
      const lines = pdf.splitTextToSize(clean(value), width);
      for (const row of lines) {
        ensure(5);
        pdf.text(row, left, y);
        y += size * .42;
      }
      y += 2;
    }

    function table(element) {
      if (!element?.rows.length) return;
      const cols = element.rows[0].cells.length;
      const widths = cols === 2 ? [112, 68] : [40, ...Array(cols - 1).fill(140 / (cols - 1))];
      const draw = (row, heading = false) => {
        pdf.setFont("helvetica", heading ? "bold" : "normal");
        pdf.setFontSize(8.5);
        const cells = Array.from(row.cells, (cell, i) => pdf.splitTextToSize(clean(cell.textContent), widths[i] - 4));
        const height = 3 + Math.max(...cells.map(lines => lines.length)) * 4;
        if (!heading && y + height > 277) {
          ensure(height);
          draw(element.rows[0], true);
          pdf.setFont("helvetica", "normal");
        }
        if (heading) {
          pdf.setFillColor("#f3e4e7");
          pdf.rect(left, y - 2, width, height, "F");
        }
        let x = left;
        pdf.setTextColor("#331f2b");
        cells.forEach((lines, i) => {
          pdf.text(lines, x + 2, y + 2, { lineHeightFactor: 1.3 });
          x += widths[i];
        });
        pdf.setDrawColor("#ded1d6");
        pdf.line(left, y + height - 2, left + width, y + height - 2);
        y += height;
      };
      Array.from(element.rows).forEach((row, i) => draw(row, i === 0));
      y += 4;
    }

    function graph(id) {
      const element = byId(id);
      if (element.hidden) return;
      const result = window.NvidiaCharts.printChart(element, { width: 660, height: 237 });
      if (!result) return;
      ensure(69);
      pdf.addImage(result.image.src, "PNG", left, y, width, 64.6);
      y += 70;
      line(element.querySelector(".nv-chart-values")?.innerText, 9);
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
        graph("baba-peer-chart");
        line(byId("baba-peer-reading").innerText);
      },
      market: () => {
        line(byId("baba-market-title").innerText, 12, true);
        line(byId("baba-market-detail").innerText);
        line(byId("baba-market-print-window").textContent);
        graph("baba-market-chart");
        line(byId("baba-market-range").innerText);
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

    sections.forEach((id, index) => {
      const section = byId(id);
      start(section.querySelector("h2").textContent, index > 0);
      content[id]();
      const links = [...section.querySelectorAll("a[href]")].filter(a => a.textContent.trim() && !a.getAttribute("href").startsWith("#"));
      for (const link of links) {
        ensure(6);
        pdf.setFontSize(8);
        pdf.setTextColor("#97452e");
        pdf.textWithLink(clean(link.textContent), left, y, { url: link.href });
        y += 4.5;
      }
    });

    const pages = pdf.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      pdf.setPage(i);
      pdf.setFontSize(8);
      pdf.setTextColor("#684e5c");
      pdf.text("Market Intelligence Hub  |  Alibaba Historical", left, 288);
      pdf.text(i + " / " + pages, 195, 288, { align: "right" });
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
    const needsData = sections.some(id => ["financials", "comparisons", "market"].includes(id));
    if (needsData && sections.some(id =>
      id === "financials" && !byId("baba-statement-rows").rows.length ||
      id === "comparisons" && !byId("baba-peer-table").tBodies[0].rows.length ||
      id === "market" && !byId("baba-market-chart").querySelector("canvas"))) {
      status.textContent = "A selected section is still loading or unavailable.";
      return;
    }
    submit.disabled = true;
    status.textContent = "Preparing PDF…";
    try {
      const Pdf = await loadPdf();
      file(Pdf, sections).save("Alibaba-Historical.pdf");
      dialog.close();
    } catch (error) {
      console.error(error);
      status.textContent = "The PDF could not be generated. You can still print the page.";
    } finally {
      submit.disabled = false;
    }
  });
})();
