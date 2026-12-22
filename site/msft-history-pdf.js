(() => {
  "use strict";
  const find = selector => document.querySelector(selector);
  const dialog = find("#ms-report-dialog");
  const form = find("#ms-report-form");
  const status = find("#ms-report-status");
  const opener = find("#ms-download");
  const submit = form.querySelector('[type="submit"]');
  let library;

  function loadPdf() {
    if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
    library ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("vendor/jspdf-4.2.0.umd.min.js", document.baseURI);
      script.onload = () => window.jspdf?.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error("PDF library unavailable"));
      script.onerror = () => { script.remove(); reject(new Error("PDF library unavailable")); };
      document.head.append(script);
    }).catch(error => { library = undefined; throw error; });
    return library;
  }

  const clean = value => (value ?? "").replace(/[–—−]/g, "-").replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"').replace(/…/g, "...").replace(/\s+/g, " ").trim();
  const content = selector => clean(find(selector)?.textContent);
  const chosen = selector => clean(find(selector)?.selectedOptions[0]?.textContent);

  function report(JsPDF, selected) {
    const pdf = new JsPDF({unit: "mm", format: "a4", compress: true});
    const paper = 210;
    const left = 14;
    const width = paper - 2 * left;
    let y = 0;
    let topic = "";
    const pages = [];
    const starts = [];
    let coverContentsY;
    pdf.setProperties({title: "Microsoft History", subject: "Financial statements, market history and BOS research"});

    function page(label) {
      if (pages.length) pdf.addPage();
      pages.push(label);
      pdf.setFillColor("#14396c");
      pdf.rect(0, 0, paper, 15, "F");
      pdf.setFont("helvetica", "bold").setFontSize(10).setTextColor("#ffffff");
      pdf.text("MICROSOFT HISTORY   /   MSFT", left, 9.5);
      pdf.setTextColor("#132945").setFontSize(19);
      pdf.text(label, left, 27);
      y = 35;
    }

    function space(height) {
      if (y + height > 278) page(topic + " (continued)");
    }

    function paragraphs(text, {size = 10, bold = false, url} = {}) {
      if (!text) return;
      pdf.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
      const lines = pdf.splitTextToSize(clean(text), width);
      for (const line of lines) {
        space(5);
        pdf.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(url ? "#245eb6" : "#253b57");
        pdf.text(line, left, y);
        if (url) pdf.link(left, y - 4, pdf.getTextWidth(line), 5, {url});
        y += 4.7;
      }
      y += 2;
    }

    function links(selector) {
      for (const link of document.querySelectorAll(selector)) {
        if (/^https:\/\//.test(link.href)) paragraphs(link.textContent, {size: 9, url: link.href});
      }
    }

    function chart(id, height = 64) {
      const node = find("#" + id);
      const snapshot = NvidiaCharts.printChart(node, {width: 780, height: Math.round(780 * height / width)});
      if (!snapshot) {
        paragraphs("Chart unavailable for this selection.");
        return;
      }
      space(height + 13);
      if (!window.NvidiaCharts.drawPdfChart?.(pdf, snapshot.image, left, y, width, height)) {
        pdf.addImage(snapshot.image.src, "PNG", left, y, width, height);
      }
      y += height + 4;
      const labels = [...node.querySelectorAll(".nv-chart-values > *")].map(element => clean(element.textContent));
      paragraphs(labels.join("  /  ") || snapshot.series.map(series => series.label).join("  /  "), {size: 9});
    }

    function table(selector, {limit = Infinity, omitLast = false, first = 2, compact = false} = {}) {
      const node = find(selector);
      if (!node?.tHead || !node.tBodies[0]?.rows.length) {
        paragraphs("Table unavailable for this selection.");
        return;
      }
      const cells = row => [...row.cells].slice(0, omitLast ? -1 : row.cells.length);
      const headers = cells(node.tHead.rows[0]);
      const columns = headers.length;
      const weights = headers.map((_, index) => index === 0 ? first : 1);
      const unit = width / weights.reduce((sum, weight) => sum + weight, 0);
      const widths = weights.map(weight => unit * weight);
      const textSize = columns >= 7 ? 8 : compact ? 8.5 : 9;
      const lineHeight = textSize * 25.4 / 72 * 1.32;
      const padding = compact ? 2.3 : 3;
      const rowHeight = lines => Math.max(...lines.map(item => item.length)) * lineHeight + padding;
      const linesFor = (cells, bold) => {
        pdf.setFont("helvetica", bold ? "bold" : "normal").setFontSize(textSize);
        return cells.map((cell, index) => pdf.splitTextToSize(clean(cell.textContent), widths[index] - 4));
      };
      function render(cells, lines, header, index = 0) {
        const height = rowHeight(lines);
        pdf.setFillColor(header ? "#e0eaf9" : index % 2 ? "#f0f5fc" : "#ffffff").rect(left, y, width, height, "F");
        pdf.setFont("helvetica", header ? "bold" : "normal").setFontSize(textSize);
        let x = left;
        lines.forEach((lines, cell) => {
          const url = cells[cell].querySelector("a")?.href;
          pdf.setTextColor(url?.startsWith("https://") ? "#245eb6" : "#253b57");
          pdf.text(lines, x + 2, y + (compact ? 3.7 : 4.3), {lineHeightFactor: 1.32});
          if (url?.startsWith("https://")) pdf.link(x, y, widths[cell], height, {url});
          x += widths[cell];
        });
        y += height;
      }
      const headline = linesFor(headers, true);
      space(rowHeight(headline) + 12);
      render(headers, headline, true);
      [...node.tBodies[0].rows].slice(0, limit).forEach((row, index) => {
        const fields = cells(row);
        const lines = linesFor(fields, false);
        if (y + rowHeight(lines) > 278) {
          page(topic + " (continued)");
          render(headers, headline, true);
        }
        render(fields, lines, false, index);
      });
      y += 5;
    }

    const sections = {
      overview: ["Company overview", () => {
        paragraphs(content("#ms-latest-title"), {bold: true, size: 13});
        paragraphs(content("#ms-latest-title") && clean(find("#ms-latest-title").parentElement.nextElementSibling?.textContent));
        for (const card of document.querySelectorAll(".ms-quarter-kpis > div")) {
          paragraphs([...card.children].map(element => clean(element.textContent)).join("  /  "), {bold: true});
        }
        links("#overview .nv-hero-foot a:first-child");
        const cover = find("#overview .nv-hero-image img");
        if (cover?.complete && cover.naturalWidth && cover.naturalHeight) {
          const canvas = document.createElement("canvas");
          canvas.width = 1000;
          canvas.height = Math.round(canvas.width * cover.naturalHeight / cover.naturalWidth);
          canvas.getContext("2d").drawImage(cover, 0, 0, canvas.width, canvas.height);
          const height = Math.min(106, width * canvas.height / canvas.width);
          const imageWidth = height * canvas.width / canvas.height;
          space(height + 8);
          pdf.addImage(canvas.toDataURL("image/jpeg", .85), "JPEG", left, y, imageWidth, height);
          y += height + 5;
          paragraphs("Cloud infrastructure illustration", {size: 9});
        }
        coverContentsY = y;
      }],
      financials: ["Financial history", () => {
        paragraphs([chosen("#ms-fin-frequency"), chosen("#ms-fin-type"), chosen("#ms-fin-period")].join("  /  "), {bold: true});
        chart("ms-fin-chart");
        paragraphs(content("#ms-fin-source"));
        links("#ms-fin-source a");
        table("#ms-fin-table table", {first: 3});
      }],
      peers: ["Peer comparison", () => {
        paragraphs([chosen("#ms-peer-group"), chosen("#ms-peer-metric"), chosen("#ms-peer-year")].join("  /  "), {bold: true});
        paragraphs(content("#ms-peer-status"), {size: 9});
        chart("ms-peer-chart", 50);
        table("#ms-peer-table table", {compact: true});
        paragraphs("Statement comparison - " + [chosen("#ms-comparison-type"), chosen("#ms-comparison-view")].join(" / "), {bold: true});
        paragraphs(content("#ms-comparison-status"));
        table("#ms-comparison-table table", {first: 1.2, compact: true});
      }],
      "peer-filing": ["Peer filing detail", () => {
        paragraphs(chosen("#ms-detail-issuer") + " / " + chosen("#ms-comparison-type"), {bold: true});
        paragraphs(content("#ms-detail-source"));
        links("#ms-detail-source a");
        table("#ms-detail-table table", {first: 3, compact: true});
      }],
      market: ["Market history", () => {
        paragraphs(content("#ms-market-status"));
        chart("ms-market-chart");
        paragraphs("Milestone price changes", {bold: true});
        paragraphs("Price changes use the prior month's close and the close one or three calendar months after the event month.");
        table("#ms-event-table table", {omitLast: true, first: 1.2});
      }],
      "bos-research": ["BOS coverage and Morningstar research", () => {
        paragraphs(content("#ms-bos-latest"));
        const valuation = [...document.querySelectorAll("#ms-bos-kpis > div")].slice(3);
        paragraphs(valuation.map(metric => [...metric.children].map(element => clean(element.textContent)).join(" ")).join("  /  "));
        paragraphs("Most recent 12 monthly observations. Forward P/E is reconstructed from quoted price and implied forward EPS.");
        table("#ms-bos-table table", {limit: 12, first: 1});
        paragraphs(content("#ms-research-date"), {bold: true});
        for (const note of document.querySelectorAll("#ms-research-brief > p")) {
          if (!note.querySelector("a")) paragraphs(note.textContent);
        }
        links("#ms-research-brief a");
        paragraphs("Morningstar forecast table. A = actual. E = estimate.", {bold: true});
        table("#ms-research-brief table", {first: 2.8});
      }],
      credit: ["Cash flow and liquidity", () => {
        chart("ms-cash-chart");
        table("#ms-cash-table table");
        chart("ms-credit-chart");
        table("#ms-credit-table table");
      }],
      valuation: ["Price scenario", () => {
        paragraphs(content("#ms-what-if-status"));
        table("#ms-what-if-table table");
      }],
      sources: ["Sources and methodology", () => {
        for (const article of document.querySelectorAll("#sources article")) {
          paragraphs(article.querySelector("h3")?.textContent, {bold: true});
          for (const paragraph of article.querySelectorAll("p")) if (!paragraph.querySelector("a")) paragraphs(paragraph.textContent);
          for (const link of article.querySelectorAll("a")) if (link.href.startsWith("https://")) paragraphs(link.textContent, {url: link.href});
        }
        paragraphs("Source differences and cross-checks", {bold: true});
        for (const paragraph of document.querySelectorAll("#sources details p")) paragraphs(paragraph.textContent);
      }]
    };
    for (const id of selected) {
      const [label, render] = sections[id];
      topic = label;
      page(topic);
      starts.push({label, pageNumber: pages.length});
      render();
    }
    const entries = starts.slice(1);
    if (starts[0]?.label === "Company overview" && entries.length && coverContentsY + 8 + Math.ceil(entries.length / 2) * 5 < 278) {
      pdf.setPage(1);
      pdf.setFont("helvetica", "bold").setFontSize(11).setTextColor("#132945");
      pdf.text("Report contents", left, coverContentsY + 2);
      pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor("#245eb6");
      const columnWidth = width / 2;
      entries.forEach(({label, pageNumber}, i) => {
        const x = left + (i % 2) * columnWidth;
        const row = coverContentsY + 9 + Math.floor(i / 2) * 5;
        pdf.text(label, x, row);
        pdf.text(String(pageNumber), x + columnWidth - 5, row, {align: "right"});
        pdf.link(x, row - 3.8, columnWidth - 3, 4.7, {pageNumber});
      });
    }
    pages.forEach((_, index) => {
      pdf.setPage(index + 1).setDrawColor("#d7e4f6").line(left, 284, paper - left, 284);
      pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor("#415774");
      pdf.text("Market Intelligence Hub", left, 290);
      pdf.text((index + 1) + " / " + pages.length, paper - left, 290, {align: "right"});
    });
    return pdf;
  }

  opener.addEventListener("click", () => {
    status.textContent = "";
    dialog.showModal();
  });
  const presets = {
    brief: ["overview", "financials", "market", "bos-research", "sources"],
    compare: ["overview", "peers", "peer-filing", "credit", "sources"]
  };
  for (const button of form.querySelectorAll("[data-ms-preset]")) {
    button.addEventListener("click", () => {
      const choice = presets[button.dataset.msPreset];
      for (const section of form.querySelectorAll('input[name="section"]')) {
        section.checked = !choice || choice.includes(section.value);
      }
      status.textContent = "";
    });
  }
  find("#ms-report-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => opener.focus());
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const sections = new FormData(form).getAll("section");
    if (!sections.length) {
      status.textContent = "Choose at least one section.";
      return;
    }
    submit.disabled = true;
    status.textContent = "Preparing PDF...";
    try {
      const Pdf = await loadPdf();
      report(Pdf, sections).save("Microsoft History.pdf");
      dialog.close();
    } catch (error) {
      console.error(error);
      status.textContent = "The download could not be prepared. Try again or use Print.";
    } finally {
      submit.disabled = false;
    }
  });
})();
