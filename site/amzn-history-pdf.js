(() => {
  "use strict";
  const ink = "#172739";
  const amber = "#9f470a";
  const soft = "#f7eee2";
  const margin = 15;
  const width = 180;
  const bottom = 279;
  let library;

  function load() {
    if (!library) {
      library = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "vendor/jspdf-4.2.0.umd.min.js";
        script.onload = () => window.jspdf?.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error("PDF library is unavailable"));
        script.onerror = () => reject(new Error("PDF library failed to load"));
        document.head.append(script);
      }).catch(error => { library = undefined; throw error; });
    }
    return library;
  }

  const plain = value => value.replace(/[‐‑‒–—−]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
  const text = element => plain(element.textContent);
  function destination(anchor) {
    if (!anchor) return null;
    // Relative links in the downloaded file should work outside a preview server.
    const url = new URL(anchor.getAttribute("href"), "https://notwins.github.io/market-intelligence-hub/amzn-history.html");
    return url.protocol === "https:" ? url.href : null;
  }

  function capture(section, includeTables) {
    const heading = section.querySelector("h2");
    const blocks = [];
    const compact = section.id === "competitors";
    let competitorGroups = 0;
    function visit(element) {
      if (element.hidden || element === heading || element.matches(".amzn-controls,.amzn-kicker,.amzn-actions,form,button,summary,[data-amzn-pdf-hide]")) return;
      if (compact && element.matches(".amzn-heading")) return;
      if (!includeTables && element.matches("details,.amzn-filings")) return;
      if (!includeTables && element.matches(".amzn-events") && !element.querySelector("#amzn-event-detail").textContent) return;
      if (element.matches(".amzn-competitor-group") && competitorGroups++ > 0) blocks.push({ kind: "page" });
      if (element.matches(".amzn-chart")) {
        const output = window.NvidiaCharts.printChart(element, { width: 740, height: 280 });
        if (output) blocks.push({
          kind: "chart", image: output.image,
          series: output.series, current: [...element.querySelectorAll(".nv-chart-values > span")].map(text).join(" · "),
        });
        return;
      }
      if (element.matches("table")) {
        const rows = [...element.rows].map(row => [...row.cells].map(cell => ({
          label: text(cell), url: destination(cell.querySelector("a")),
        })));
        if (rows.length > 1) blocks.push({ kind: "table", rows });
        return;
      }
      if (element.matches("dl") && element.querySelector("dt")) {
        const entries = [...element.querySelectorAll("dt")].map(term => [
          { label: text(term) }, { label: text(term.nextElementSibling) },
          ...(!element.closest(".amzn-price-result") ? [{ label: text(term.parentElement.querySelector("small")) }] : []),
        ]);
        const labels = entries[0].length === 3 ? ["Metric", "Value", "Basis"] : ["Scenario metric", "Value"];
        blocks.push({ kind: "table", rows: [labels.map(label => ({ label })), ...entries] });
        return;
      }
      if (element.matches(".amzn-ranking")) {
        const rows = [...element.querySelectorAll(".amzn-rank-row")].map(row => ({
          name: text(row.querySelector(".amzn-rank-name")).replace(/^\d+/, ""),
          value: text(row.querySelector(".amzn-rank-value")),
          start: parseFloat(row.querySelector(".amzn-rank-fill").style.left),
          length: parseFloat(row.querySelector(".amzn-rank-fill").style.width),
          zero: parseFloat(row.querySelector(".amzn-rank-track").style.getPropertyValue("--amzn-rank-zero")),
          amazon: row.hasAttribute("data-amazon"),
        }));
        if (rows.length) blocks.push({ kind: "ranking", rows });
        return;
      }
      if (element.matches("h3,p,a") || element.matches(".amzn-price-result") && !element.children.length) {
        if (text(element)) blocks.push({
          kind: element.matches("h3") ? "heading" : "text",
          label: text(element), url: element.matches("a") ? destination(element) : null,
          links: element.matches("p") ? [...element.querySelectorAll("a")].map(anchor => ({ label: text(anchor), url: destination(anchor) })) : [],
        });
        return;
      }
      for (const child of element.children) visit(child);
    }
    visit(section);
    return { title: text(heading), blocks, compact };
  }

  function render(pdf, sections) {
    let y = 0;
    let chapter = "Contents";
    const bookmarkRows = [];
    const font = (size, bold = false, color = ink) => {
      pdf.setFont("helvetica", bold ? "bold" : "normal");
      pdf.setFontSize(size);
      pdf.setTextColor(color);
    };
    function page(first = false) {
      if (!first) pdf.addPage();
      pdf.setFillColor(soft);
      pdf.rect(0, 0, 210, 20, "F");
      font(9, true, amber);
      pdf.text("AMAZON HISTORY  /  AMZN", margin, 12);
      font(8, false);
      pdf.text(chapter, 195, 12, { align: "right" });
      y = 26;
    }
    function need(height) {
      if (y + height > bottom) page();
    }
    function paragraph(label, { size = 10, bold = false, url = null, color = ink } = {}) {
      font(size, bold, url ? amber : color);
      const lines = pdf.splitTextToSize(label, width);
      const lineHeight = size * .43;
      for (const line of lines) {
        need(lineHeight);
        font(size, bold, url ? amber : color);
        if (url) pdf.textWithLink(line, margin, y + lineHeight - 1, { url });
        else pdf.text(line, margin, y + lineHeight - 1);
        y += lineHeight;
      }
      y += 2;
    }
    function table(rows, compact) {
      const n = rows[0].length;
      let weights = [n <= 3 ? 1.25 : 1.4, ...Array(n - 1).fill(1)];
      if (compact && rows[0][1].label === "Listing") weights = [16, 25, 59];
      if (compact && rows[0][1].label === "Reported business line") {
        weights = n === 7 ? [17, 23, 12, 10, 12, 11, 15] : [17, 28, 13, 11, 14, 17];
      }
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      const widths = weights.map(weight => width * weight / total);
      const size = n > 6 ? 7.6 : compact ? 8.2 : 8.6;
      const step = size * .43;
      const padding = compact ? 2.6 : 3.4;
      function layout(row, heading) {
        font(size, heading);
        const cells = row.map((cell, index) => ({ ...cell, lines: pdf.splitTextToSize(cell.label, widths[index] - 4) }));
        return { cells, height: Math.max(1, ...cells.map(cell => cell.lines.length)) * step + padding };
      }
      function line(row, heading, stripe) {
        pdf.setFillColor(heading ? soft : stripe ? "#f8f7f5" : "#ffffff");
        pdf.rect(margin, y, width, row.height, "F");
        let x = margin;
        row.cells.forEach((cell, index) => {
          font(size, heading, cell.url ? amber : ink);
          cell.lines.forEach((label, offset) => {
            const baseline = y + padding / 2 + (offset + 1) * step - .4;
            if (cell.url) pdf.textWithLink(label, x + 2, baseline, { url: cell.url });
            else pdf.text(label, x + 2, baseline);
          });
          x += widths[index];
        });
        y += row.height;
      }
      const header = layout(rows[0], true);
      const body = rows.slice(1).map(row => layout(row, false));
      need(header.height + body[0].height);
      line(header, true);
      body.forEach((row, index) => {
        if (y + row.height > bottom) {
          page();
          line(header, true);
        }
        line(row, false, index % 2 === 1);
      });
      y += 5;
    }
    function chart(block) {
      const height = width / 740 * 280;
      need(height + 21);
      if (!window.NvidiaCharts.drawPdfChart?.(pdf, block.image, margin, y, width, height)) {
        pdf.addImage(block.image.src, "PNG", margin, y, width, height);
      }
      y += height + 2;
      font(8, true);
      let x = margin;
      for (const { label, color } of block.series) {
        const item = plain(label);
        const w = pdf.getTextWidth(item) + 9;
        if (x + w > margin + width) { x = margin; y += 4; }
        pdf.setFillColor(color);
        pdf.rect(x, y + .6, 3, 1.6, "F");
        pdf.text(item, x + 4, y + 2.6);
        x += w;
      }
      y += 5;
      if (block.current) paragraph(plain(block.current), { size: 8 });
    }

    function ranking(rows) {
      need(6.5 * rows.length + 5);
      for (const [index, row] of rows.entries()) {
        const start = margin + 59;
        const span = 92;
        pdf.setFillColor(soft);
        pdf.roundedRect(start, y + 1, span, 4, .8, .8, "F");
        pdf.setDrawColor("#85715f");
        pdf.line(start + span * row.zero / 100, y + 1, start + span * row.zero / 100, y + 5);
        if (row.length) {
          pdf.setFillColor(row.amazon ? amber : "#315270");
          pdf.rect(start + span * row.start / 100, y + 1.3, span * row.length / 100, 3.4, "F");
        }
        font(9, row.amazon);
        pdf.text(`${index + 1}  ${row.name}`, margin, y + 4.4);
        pdf.text(row.value, margin + width, y + 4.4, { align: "right" });
        y += 6.5;
      }
      y += 4;
    }

    page(true);
    y += 12;
    paragraph("Amazon in history", { size: 30, bold: true });
    paragraph("Financial statements, share prices and equity research", { size: 13, color: amber });
    paragraph("Price archive through 25 Nov 2026. The newest Amazon financial period is 30 Sep 2026. Comparison pages show each issuer's period end.");
    paragraph("Open the interactive dashboard", { url: destination(document.querySelector(".amzn-jump a")) });
    y += 10;
    paragraph("Contents", { size: 16, bold: true });
    for (const section of sections) {
      bookmarkRows.push(y);
      paragraph(section.title, { bold: true });
    }
    const targets = [];
    for (const section of sections) {
      chapter = section.title;
      page();
      const start = pdf.getNumberOfPages();
      targets.push(start);
      pdf.outline.add(null, section.title, { pageNumber: start });
      if (!section.compact) paragraph(section.title, { size: 21, bold: true });
      for (const [index, block] of section.blocks.entries()) {
        if (block.kind === "page") page();
        else if (block.kind === "heading") {
          need(section.blocks[index + 1]?.kind === "chart" ? width / 740 * 280 + 34 : 18);
          y += 2;
          paragraph(block.label, { size: 13, bold: true });
        } else if (block.kind === "table") table(block.rows, section.compact);
        else if (block.kind === "chart") chart(block);
        else if (block.kind === "ranking") ranking(block.rows);
        else {
          paragraph(block.label, { url: block.url });
          for (const link of block.links) paragraph(link.label, { url: link.url, size: 9 });
        }
      }
    }
    pdf.setPage(1);
    font(10, true, amber);
    targets.forEach((target, index) => {
      const row = bookmarkRows[index];
      pdf.text(String(target), 195, row + 3.3, { align: "right" });
      pdf.link(margin, row, width, 6, { pageNumber: target });
    });
    const count = pdf.getNumberOfPages();
    for (let page = 1; page <= count; page++) {
      pdf.setPage(page);
      font(8);
      pdf.text(`Amazon History  ·  ${page} / ${count}`, 195, 288, { align: "right" });
    }
  }

  async function download(selected, { includeTables }) {
    const sections = selected.map(section => capture(section, includeTables));
    const competitorsOnly = selected.length === 1 && selected[0].id === "competitors";
    const JsPdf = await load();
    const pdf = new JsPdf({ orientation: "portrait", unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
    pdf.setProperties({ title: "Amazon History", subject: "Amazon financial history, comparisons and equity research", creator: "Market Intelligence Hub" });
    render(pdf, sections);
    await pdf.save(competitorsOnly ? "Amazon Competitor Comparison.pdf" : "Amazon History.pdf", { returnPromise: true });
  }

  window.AmazonHistoryPdf = { download };
})();
