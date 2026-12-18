(() => {
  "use strict";

  const balanceColors = new Map([
    ["liabilities", "#a4494f"], ["current liabilities", "#a4494f"], ["cash", "#326b9d"],
  ]);

  function make(tag, text = "", className = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  }

  function printFigure(chart, { balance = false, lines = false, transform, ...dimensions } = {}) {
    const figure = make("figure", "", "nv-print-figure");
    if (chart.classList.contains("nv-chart")) {
      if (balance) {
        transform = model => ({
          ...model,
          ...(lines ? { bars: false, stacked: false, grouped: false } : {}),
          series: model.series.map(series => {
            const color = balanceColors.get(series.label.toLowerCase());
            return color ? { ...series, color, dash: lines && /liabilities/i.test(series.label) ? [5, 3] : series.dash } : series;
          }),
        });
      }
      const snapshot = window.NvidiaCharts.printChart(chart, { ...dimensions, transform });
      if (!snapshot) {
        figure.append(make("p", "No chart data for this selection."));
        return figure;
      }
      figure.append(snapshot.image);
      const legend = make("ul", "", "nv-print-legend");
      snapshot.series.forEach(({ label, color, dash }) => {
        const item = make("li", label);
        const marker = make("i");
        marker.style.borderColor = color;
        if (dash?.length) marker.style.borderTopStyle = "dashed";
        item.prepend(marker);
        legend.append(item);
      });
      figure.append(legend);
      if (snapshot.caption) figure.append(make("figcaption", snapshot.caption, "nv-print-note"));
    } else {
      const bars = [...chart.children].map(node => node.cloneNode(true));
      const rows = bars.find(node => node.classList.contains("nv-statement-bar-body"));
      if (rows) rows.style.setProperty("--nv-print-bar-rows", Math.ceil(rows.children.length / 2));
      figure.append(...bars);
      if (balance) {
        const replacement = new Map();
        for (const item of figure.querySelectorAll(".nv-statement-legend li")) {
          const color = balanceColors.get(item.textContent.trim().toLowerCase());
          const marker = item.firstElementChild;
          if (!color || !marker) continue;
          replacement.set(marker.style.backgroundColor, color);
          marker.style.backgroundColor = color;
        }
        for (const bar of figure.querySelectorAll(".nv-statement-bar-track i")) {
          const color = replacement.get(bar.style.backgroundColor);
          if (color) bar.style.backgroundColor = color;
        }
      }
    }
    return figure;
  }

  function printTable(source, label) {
    const table = source.cloneNode(true);
    table.className = "nv-print-table";
    table.removeAttribute("aria-describedby");
    table.setAttribute("aria-label", label);
    table.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
    table.querySelectorAll("thead button").forEach(button => button.replaceWith(button.textContent));
    table.querySelectorAll(".nv-peer-name small").forEach(ticker => ticker.prepend("· "));
    table.querySelectorAll(".nv-peer-name img").forEach(logo => {
      logo.loading = "eager";
      logo.decoding = "sync";
    });
    return table;
  }

  function printCard(card, group, full) {
    const article = make("article", "", "nv-print-card");
    article.dataset.statementFamily = card.dataset.statement;
    article.dataset.chartKind = card.dataset.chartKind;
    const figure = printFigure(card.querySelector(".nv-statement-peer-layout > :first-child"));
    const header = make("header", "", "nv-print-heading");
    const title = card.querySelector(".nv-panel-head h3").textContent;
    header.append(
      make("p", group, "nv-print-group"),
      make("h3", title),
      make("p", card.querySelector(".nv-statement-table-caption").textContent, "nv-print-caption"),
    );
    const layout = make("div", "", "nv-print-layout");
    layout.append(figure);
    article.append(header, layout);

    const table = printTable(card.querySelector("table"), title + " comparison table");
    layout.append(table);
    const note = document.getElementById(card.getAttribute("aria-describedby"));
    if (note && !full) figure.append(make("figcaption", note.textContent, "nv-print-note"));
    return article;
  }

  const peerPages = {
    income: [
      ["Revenue and earnings trends", [0, 4, 5]],
      ["Revenue, growth and margins", [1, 2, 3], true],
    ],
    balance: [
      ["Assets, liabilities and cash", [0, 1], true],
      ["Balance sheet through time", [2, 3, 4]],
      ["Liquidity, solvency and leverage", [5, 7, 8], true],
      ["Quick ratio, working capital and equity", [6, 9, 10]],
    ],
    cash: [
      ["Operating cash flow and free cash flow margin", [0, 4, 5]],
      ["Cash flow, capex and shareholder returns", [1, 2, 3], true],
    ],
  };

  function financialAccent(title, family) {
    if (/^cash and current/i.test(title)) return ["CASH", "cash"];
    if (/liabilit/i.test(title)) return ["LIABILITIES", "liabilities"];
    if (/assets|equity|working capital/i.test(title)) return ["ASSETS & EQUITY", "assets"];
    if (/cash flow|capex/i.test(title) || family === "cash") return ["CASH FLOW", "cashflow"];
    if (/cash|liquid|quick ratio/i.test(title)) return ["CASH", "cash"];
    if (/revenue|sales/i.test(title)) return ["REVENUE", "revenue"];
    if (family === "income") return ["EARNINGS", "revenue"];
    return ["BALANCE SHEET", "assets"];
  }

  function sharedPeerTable(cards, colors, family) {
    const tables = cards.map(card => card.querySelector("table"));
    const headers = new Map();
    const issuers = new Map();
    for (const table of tables) {
      const labels = [...table.tHead.rows[0].cells].slice(2).map(cell => {
        const label = cell.textContent.trim();
        return family === "cash" && label === "Operating" ? "Operating cash flow" : label;
      });
      for (const label of labels) if (!headers.has(label.toLowerCase())) headers.set(label.toLowerCase(), label);
      for (const row of table.tBodies[0].rows) {
        const key = row.dataset.company;
        if (!issuers.has(key)) issuers.set(key, { row, cells: new Map() });
        const { cells } = issuers.get(key);
        labels.forEach((label, i) => {
          const cell = row.cells[i + 2];
          const name = label.toLowerCase();
          if (!cells.has(name) || cells.get(name).dataset.value === undefined) cells.set(name, cell);
        });
      }
    }
    const labels = [...headers.keys()];
    const numeric = cell => cell?.dataset.value === undefined ? -Infinity : Number(cell.dataset.value);
    const order = [...issuers.values()].sort((a, b) => numeric(b.cells.get(labels[0])) - numeric(a.cells.get(labels[0])));
    const table = make("table", "", "nv-print-table nv-print-issuer-table");
    table.classList.toggle("nv-print-single-metric-rank", cards.length === 1);
    const header = table.createTHead().insertRow();
    for (const label of [cards.length === 1 ? "Rank" : "", "Company", ...headers.values()].filter(Boolean)) {
      const cell = make("th", label);
      cell.scope = "col";
      header.append(cell);
    }
    const body = table.createTBody();
    const values = order.map(issuer => numeric(issuer.cells.get(labels[0])));
    for (const [i, { row, cells }] of order.entries()) {
      const next = body.insertRow();
      next.classList.toggle("nv-focus", row.dataset.company === "0");
      if (cards.length === 1) next.append(make("td", Number.isFinite(values[i]) ? "#" + (values.indexOf(values[i]) + 1) : "—"));
      const name = row.cells[0].cloneNode(true);
      const marker = colors.get(row.dataset.ticker);
      if (marker) {
        const swatch = make("i", "", "nv-print-line-key");
        swatch.style.backgroundColor = marker;
        name.querySelector(".nv-peer-name").prepend(swatch);
      }
      next.append(name);
      for (const label of labels) next.append(cells.get(label)?.cloneNode(true) || make("td", "—"));
    }
    return table;
  }

  function presenterBubble(chart, name, presenterValue) {
    const selected = {
      "Net income over time": ["How much profit did NVIDIA keep?", "takeaway",
        "Net income measures profit after tax. Net margin measures profit kept per dollar of sales."],
      "Revenue bridge": ["Where did each $100 of sales go?", "takeaway",
        "The revenue bridge separates production costs, operating expenses, and operating profit."],
      "Free cash flow margin over time": ["How much cash was left after investment?", "cashflow",
        "Dashboard FCF measures operating cash left after capex. Its margin expresses that cash per dollar of sales."],
    }[name];
    if (!selected) return null;
    const [title, tone, measure] = selected;
    const aside = make("aside", "", "nv-print-bubble nv-print-presenter");
    aside.dataset.tone = tone;
    aside.append(make("strong", title, "nv-print-bubble-title"), make("p", measure));
    const append = (...lines) => aside.append(...lines.map(line => make("p", line)));
    const value = (group, field, ticker = "NVDA") => presenterValue(chart, group, field, ticker);
    const income = (field, ticker) => value("Income statement", field, ticker);
    const cash = (field, ticker) => value("Cash flow", field, ticker);
    const number = (n, digits) => n.toLocaleString("en-US", { maximumFractionDigits: digits });
    const dollars = (n, digits = 3) => (n < 0 ? "−" : "") + "$" + number(Math.abs(n), digits) + "B";
    const percent = n => number(n, 2) + "%";
    const per100 = n => (n < 0 ? "−" : "") + "$" + number(Math.abs(n), 0);
    const all = (...values) => values.every(Number.isFinite);
    const revenue = income("Revenue");
    if (name === "Net income over time") {
      const pretax = income("Pretax income"), tax = income("Income tax expense"), net = income("Net income to parent");
      if (all(net, revenue) && revenue > 0) {
        const margin = 100 * net / revenue;
        const bridge = all(pretax, tax) && Math.abs(pretax - tax - net) < .0011
          ? dollars(pretax, 2) + " pretax − " + dollars(tax, 2) + " tax ≈ " + dollars(net, 2) + " net income. " : "";
        append(bridge + dollars(net) + " ÷ " + dollars(revenue) + " sales = " + percent(margin) + " net margin.");
        const peers = [["MSFT", "Microsoft"], ["AMD", "AMD"]].flatMap(([ticker, issuer]) => {
          const sales = income("Revenue", ticker), profit = income("Net income to parent", ticker);
          return sales > 0 && Number.isFinite(profit) ? [per100(100 * profit / sales) + " for " + issuer] : [];
        });
        append("NVIDIA kept about " + per100(margin) + " per $100 of sales"
          + (peers.length ? ", versus " + peers.join(" and ") + "." : ". That puts profit on a comparable scale across companies."));
      }
    } else if (name === "Revenue bridge") {
      const cost = income("Cost of revenue"), gross = income("Gross profit"), operating = income("Operating income");
      if (all(revenue, cost, gross, operating) && revenue > 0) {
        const share = amount => 100 * amount / revenue;
        append("For each $100 of sales, NVIDIA spent about " + per100(share(cost)) + " on cost of revenue and "
          + per100(share(gross - operating)) + " on operating expenses, leaving " + per100(share(operating)) + " in operating profit.",
        "The gap between " + percent(share(gross)) + " gross margin and " + percent(share(operating))
          + " operating margin compares operating expenses per dollar of sales across peers.");
      }
    } else {
      const ocf = cash("Operating cash flow"), capex = cash("Capital expenditures");
      if (all(ocf, capex, revenue) && revenue > 0) {
        const fcf = ocf - Math.abs(capex), margin = 100 * fcf / revenue;
        append(dollars(ocf) + " operating cash flow − " + dollars(Math.abs(capex)) + " capex = " + dollars(fcf)
          + " dashboard FCF. " + dollars(fcf) + " ÷ " + dollars(revenue) + " sales = " + percent(margin) + " FCF margin.");
        const msCash = cash("Operating cash flow", "MSFT");
        const msMargin = value(null, "Ratios and growth / Free cash flow margin %", "MSFT");
        append(all(msCash, msMargin) && msCash > ocf && margin > msMargin
          ? "Microsoft generated more operating cash (" + dollars(msCash) + "). NVIDIA kept more after capex per dollar of sales ("
            + percent(margin) + " vs " + percent(msMargin) + ")."
          : "The margin compares cash retained after capex per dollar of sales across companies.");
      }
    }
    if (aside.children.length === 2) append("The source figures for NVIDIA’s calculation are unavailable for the period shown.");
    return aside;
  }

  function groupedPeerPages(groups, coverage, filing, presenterValue) {
    return groups.flatMap(([family, section]) => {
      const cards = [...section.querySelectorAll(".nv-statement-peer-card")].sort((a, b) => a.dataset.chartIndex - b.dataset.chartIndex);
      return peerPages[family].map(([title, indices, shared]) => {
        const page = make("section", "", "nv-print-sheet nv-print-peer-sheet");
        page.dataset.statementFamily = family;
        const heading = make("header", "", "nv-print-heading");
        heading.append(make("p", section.querySelector(".nv-statement-group-title").textContent, "nv-print-group"),
          make("h2", title), make("p", coverage + " · " + filing, "nv-print-caption"));
        page.append(heading);
        const peerCards = indices.map(index => cards[index]);
        let groupBubble;
        const panels = peerCards.map(card => {
          const name = card.querySelector(".nv-panel-head h3").textContent;
          const chart = card.querySelector(".nv-statement-peer-layout > :first-child");
          const presenter = presenterBubble(chart, name, presenterValue);
          const figure = printFigure(chart, {
            width: 475, height: 186, balance: family === "balance",
            lines: name === "Cash and current liabilities over time",
          });
          figure.dataset.watermark = financialAccent(name, family)[0];
          const marks = chart.classList.contains("nv-chart") ? figure.querySelectorAll(".nv-print-legend li") : [];
          const colors = new Map([...marks].map(mark => [mark.textContent, mark.firstElementChild.style.borderColor]));
          const panel = make("section", "", "nv-print-peer-panel");
          panel.dataset.accent = financialAccent(name, family)[1];
          panel.append(make("h3", name));
          const detail = card.querySelector(".nv-statement-table-caption").textContent;
          if (!shared || detail.includes(" · ")) panel.append(make("p", detail, "nv-print-note"));
          panel.append(figure);
          if (!shared) {
            const table = sharedPeerTable([card], colors, family);
            if ([...table.tBodies[0].rows].some(row => colors.has(row.querySelector(".nv-peer-name small")?.textContent))) {
              figure.querySelector(".nv-print-legend")?.remove();
            }
            const layout = make("div", "", "nv-print-peer-split");
            figure.replaceWith(layout);
            if (presenter) {
              const aside = make("div", "", "nv-print-peer-aside");
              aside.append(table, presenter);
              layout.append(figure, aside);
            } else {
              layout.append(figure, table);
            }
          } else if (presenter) {
            groupBubble = presenter;
          }
          return panel;
        });
        if (shared) {
          const table = sharedPeerTable(peerCards, new Map(), family);
          const layout = make("div", "", table.tHead.rows[0].cells.length <= 6 ? "nv-print-peer-split" : "nv-print-peer-wide");
          const charts = make("div", "", "nv-print-peer-charts");
          charts.style.setProperty("--chart-count", panels.length);
          charts.append(...panels);
          if (groupBubble) {
            charts.append(groupBubble);
            table.classList.add("nv-print-presenter-table");
          }
          layout.append(charts, table);
          page.append(layout);
          page.append(make("p", "Table sorted by its first measure. Charts rank companies by their first plotted measure.", "nv-print-note"));
        } else {
          page.append(...panels);
        }
        page.append(make("p", "USD billions where marked bil · dash means unavailable · * liabilities derived from assets less equity", "nv-print-note"));
        return page;
      });
    });
  }

  function mount(selection, { pdfRankings, companyMark, presenterValue, pdfPeerShareGroups }) {
    const printButton = document.getElementById("nv-statement-peer-print");
    const downloadButtons = [...document.querySelectorAll("[data-nv-pdf-download]")];
    const statuses = [...document.querySelectorAll("[data-nv-pdf-status]")];
    const report = make("main", "", "nv-statement-print");
    report.id = "nv-statement-print";
    document.body.append(report);

    const issuerLogo = document.querySelector(".nv-brand img");
    const logoSources = [...new Set([...document.querySelectorAll("#peers .nv-peer-name img, #statement-comparisons .nv-peer-name img, .nv-brand img")]
      .map(logo => logo.src))];
    const artworkReady = Promise.allSettled([
      document.fonts.load('620 17pt "STIX Two Text"'),
      document.fonts.load('500 8pt "DM Sans"'),
      ...logoSources.map(src => {
        const logo = new Image();
        logo.src = src;
        return logo.decode();
      }),
    ]);
    const prepare = (target, picked) => {
      const full = Boolean(picked);
      const { groups, statements, filing, range, coverage, asOf, printFilings, peerSets, overviewGroups } = selection(picked);
      const intro = make("header", "", "nv-print-intro");
      if (issuerLogo) intro.append(issuerLogo.cloneNode(false));
      const copy = make("div");
      copy.append(
        make("p", "NASDAQ · NVDA", "nv-print-market"),
        make("h1", full ? "NVIDIA historical dashboard" : "NVIDIA peer financial comparison"),
      );
      if (!full) copy.append(make("p", filing + " · " + range + " · " + coverage));
      copy.append(make("p", "Financial archive as of " + window.NvidiaCharts.date(asOf) + (full ? "" : " · Dollar amounts in USD billions")));
      intro.append(copy);
      target.classList.toggle("nv-print-full", full);
      target.replaceChildren(intro);
      if (full) {
        const peerCards = peerSets((sets, label) => groupedPeerPages(sets, label, filing, presenterValue));
        window.NvdaFullPrint.append(target, { picked, make, printFigure, printTable, printFilings, peerCards, overviewGroups,
          shareGroups: picked.has("peer-shares") ? pdfPeerShareGroups() : [], companyMark });
      } else {
        target.append(...groups.flatMap(([key, section]) =>
          Array.from(section.querySelectorAll(".nv-statement-peer-card"), card => printCard(card, statements[key], full))));
      }
      return asOf;
    };
    window.addEventListener("beforeprint", () => {
      prepare(report);
      document.body.classList.add("nv-statement-printing");
    });
    window.addEventListener("afterprint", () => {
      document.body.classList.remove("nv-statement-printing");
      report.replaceChildren();
    });
    printButton.addEventListener("click", async () => {
      await artworkReady;
      window.print();
    });
    printButton.disabled = false;
    const dialog = document.getElementById("nv-pdf-sections");
    const form = document.getElementById("nv-pdf-form");
    const submit = form.querySelector('button[type="submit"]');
    const selected = () => new Set(new FormData(form).getAll("section"));
    const updateSubmit = () => { submit.disabled = selected().size === 0; };
    form.addEventListener("change", updateSubmit);
    document.getElementById("nv-pdf-cancel").addEventListener("click", () => dialog.close());
    let opener;
    for (const button of downloadButtons) {
      button.addEventListener("click", () => {
        opener = button;
        updateSubmit();
        dialog.showModal();
      });
      button.disabled = false;
    }
    const status = message => statuses.forEach(node => { node.textContent = message; });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const picked = selected();
      if (!dialog.open || !picked.size) return;
      dialog.close();
      downloadButtons.forEach(button => { button.disabled = true; });
      status("Preparing PDF…");
      try {
        await artworkReady;
        if (picked.has("market")) await window.NvdaMarketEventPrices.refreshFor(window.NvdaMarketEvents.at(-1).date);
        const exportReport = make("main", "", "nv-statement-print");
        const asOf = prepare(exportReport, picked);
        const rankings = Object.fromEntries(Object.entries(pdfRankings)
          .filter(([key]) => picked.has(key)).map(([key, build]) => [key, build()]));
        await window.NvdaPdfDownload.save(exportReport, { rankings, companyMark, asOf, status });
        status("PDF downloaded.");
      } catch (error) {
        console.error("NVIDIA PDF export failed", error);
        status("The PDF could not be prepared. Try again.");
      } finally {
        downloadButtons.forEach(button => { button.disabled = false; });
        if (document.activeElement === document.body) opener.focus({ preventScroll: true });
      }
    });
  }

  window.NvdaStatementPrint = { mount };
})();

