(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const text = id => $(id).textContent.trim();
  const choice = id => $(id).selectedOptions[0]?.textContent || "";
  const copy = node => {
    const article = node.cloneNode(true);
    for (const el of [article, ...article.querySelectorAll("[id], .nv-reveal")]) {
      el.removeAttribute("id");
      el.classList.remove("nv-reveal", "nv-seen");
    }
    linkToDashboard(article);
    return article;
  };

  function linkToDashboard(panel) {
    for (const link of panel.querySelectorAll('a[href^="#"]')) {
      link.href = new URL(location.pathname + link.getAttribute("href"), location.origin).href;
    }
  }

  function indexedRevenue(model) {
    const first = model.dates.findIndex((_, i) => model.series.every(series => series.values[i] > 0));
    if (first < 0) return model;
    const latest = model.dates.findLastIndex((_, i) => model.series.every(series => Number.isFinite(series.values[i])));
    const start = model.dates[first];
    const base = start.slice(0, 4) + " Q" + Number(start.slice(5, 7)) / 3;
    const amounts = model.series.map(series => series.label + " " + model.format(series.values[latest]));
    const dates = model.extra?.[latest];
    const caption = ["100 at first shared quarter (" + base + ")", "Latest shared quarter", ...amounts, dates].filter(Boolean);
    const index = value => value.toLocaleString("en-US", { maximumFractionDigits: 0 });
    return {
      ...model, dates: model.dates.slice(first), axis: index, format: index,
      series: model.series.map(series => ({
        ...series,
        values: series.values.slice(first).map(value => Number.isFinite(value) ? value / series.values[first] * 100 : null),
      })),
      printActive: latest - first,
      printCaption: caption.join(" · "),
    };
  }

  function addContents(report, make) {
    const pages = [...report.querySelectorAll(":scope > :is(.nv-print-sheet, .nv-print-card)")];
    const topicEntries = (prefix, shorten) => pages
      .filter(page => page.dataset.printTopic?.startsWith(prefix))
      .map(({ dataset: { printTopic, tocLabel } }) => [printTopic, tocLabel, shorten(tocLabel)]);
    const groups = [
      ["NVIDIA research", pages.filter(page => page.companyResearch)
        .map(page => [page.dataset.printTopic, page.companyResearch.title])],
      ["Financial statements and rankings", [
        ["financials", "Financials", "NVIDIA financial statements"],
        ["peers", "Peer comparisons", "Peer financial overview"],
        ["income", "Peer income statements", "Income statement comparisons"],
        ["balance", "Peer balance sheets", "Balance sheet comparisons"],
        ["cash", "Peer cash flows", "Cash flow comparisons"],
        ["rankings", "Financial peer rankings", "Peer rankings"],
      ]],
      ["Peer prices and valuation", [
        ["simulation", "What if NVDA trades at your selected price?"],
        ...topicEntries("shares-", label => label.replace("Peer share prices · ", "")),
      ]],
      ["Market history and events", [
        ["market", "Market history", "Price and valuation history"],
        ...topicEntries("events-", label => label.replace("NVDA event moves · ", "Price moves after events ")),
      ]],
      ["Credit and references", [
        ["credit", "Credit", "Credit and liquidity"],
        ["sources", "Sources and notes"],
      ]],
    ];
    const contents = make("nav", "", "nv-print-toc");
    contents.setAttribute("aria-label", "Table of contents");
    const header = make("div", "", "nv-print-toc-header");
    header.append(make("h2", "Contents"), make("span", "", "nv-print-toc-count"));
    contents.append(header);
    for (const [heading, entries] of groups) {
      const list = make("ul");
      for (const [key, bookmark, label = bookmark] of entries) {
        const target = pages.find(page => page.dataset.printTopic === key || page.dataset.statementFamily === key);
        if (!target) continue;
        target.id = "nv-pdf-" + key;
        const [name, context] = label.split(" / ");
        const item = make("li");
        const link = make("a");
        link.href = "#" + target.id;
        link.dataset.outlineTitle = bookmark;
        const description = make("span", "", "nv-print-toc-description");
        description.append(make("strong", name, "nv-print-toc-label"));
        if (context) description.append(make("span", context, "nv-print-toc-context"));
        link.append(description, make("span", "", "nv-print-toc-page"));
        item.append(link);
        list.append(item);
      }
      if (!list.childElementCount) continue;
      const group = make("section", "", "nv-print-toc-group");
      group.append(make("h3", heading), list);
      contents.append(group);
    }
    report.firstElementChild.after(contents);
  }

  function append(report, { picked, make, printFigure, printTable, printFilings, peerCards, overviewGroups, shareGroups, companyMark }) {
    function bubble(content, tone, label) {
      content.classList.add("nv-print-bubble");
      content.dataset.tone = tone;
      content.prepend(make("strong", label, "nv-print-bubble-title"));
      return content;
    }

    function sheet(group, title, tone, detail = "") {
      const page = make("section", "", "nv-print-sheet");
      page.dataset.printTopic = tone;
      const heading = make("header", "", "nv-print-heading");
      if (group) heading.append(make("p", group, "nv-print-group"));
      heading.append(make("h2", title));
      if (detail) heading.append(make("p", detail, "nv-print-caption"));
      page.append(heading);
      report.append(page);
      return page;
    }

    function chart(id, title, detail = "", wide = false, options = {}) {
      const panel = make("section", "", "nv-print-chart-panel");
      if (title) panel.append(make("h3", title));
      if (detail) panel.append(make("p", detail, "nv-print-description"));
      const figure = printFigure($(id), { ...(wide ? { width: 920, height: 290 } : {}), ...options });
      const emphasis = /cash flow|liabilities|assets|revenue|cash/i.exec(title || "")?.[0];
      if (emphasis) figure.dataset.watermark = emphasis.toUpperCase();
      const selected = $(id).querySelector(".nv-chart-values:not([hidden])");
      if (selected && figure.querySelector("img") && !figure.querySelector("figcaption")) {
        const values = Array.from(selected.children, item => item.textContent.trim()).filter(Boolean);
        const caption = make("figcaption", options.balance ? "" : values.join(" · "), "nv-print-note");
        if (options.balance) {
          values.forEach((value, i) => {
            if (i) caption.append(" · ");
            caption.append(/^liabilities\s/i.test(value) ? make("span", value, "nv-print-liability") : value);
          });
        }
        figure.append(caption);
      }
      panel.append(figure);
      return panel;
    }

    function pair(...blocks) {
      const grid = make("div", "", "nv-print-pair");
      grid.append(...blocks);
      return grid;
    }

    if (picked.has("customer-revenue")) {
      // These sheets reserve destinations in the contents. The PDF writer draws
      // the shared company pages directly, independent of the lazy article iframe.
      const research = window.CompanyResearchPdf?.pagesFor("NVDA");
      if (!research?.length) throw new Error("NVIDIA company research did not load.");
      for (const entry of research) {
        sheet("Company research", entry.title, "research-" + entry.id).companyResearch = entry;
      }
    }

    if (picked.has("financials")) {
      const summary = document.querySelector(".nv-summary");
      const financials = sheet("Financials", summary.querySelector("h2").textContent, "financials", summary.querySelector(".nv-label").textContent);
      const explanation = make("p", summary.querySelector(".nv-section-head > p").textContent, "nv-print-description");
      financials.append(
        bubble(explanation, "takeaway", "What this means for NVIDIA"),
        copy(summary.querySelector(".nv-kpis")),
        chart("nv-fin-chart", text("nv-fin-chart-title"), text("nv-fin-detail"), true),
        chart("nv-fin-chart", "NVDA share price", "Split-adjusted monthly closes · USD per share", true,
          { transform: model => model.printPrice?.(model.dates) }),
      );

      const trends = sheet("Financials", "Balance sheet and margin history", "financials", choice("nv-frequency"));
      trends.append(
        pair(chart("nv-balance-chart", "Assets, liabilities & equity", "Closing balances · USD billions", false, { balance: true }),
          chart("nv-margin-chart", "Margins over time", "Gross, operating and net · % of revenue")),
        copy(summary.querySelector(".nv-insights")),
      );

      const filings = printFilings();
      for (let i = 0; i < filings.length; i += 2) {
        const heading = i === 0 ? "NVIDIA filing statements" : "NVIDIA cash flow and ratios";
        const page = sheet("Financials", heading, "financials", text("nv-sheet-date"));
        page.classList.add("nv-print-filings");
        for (const { title, table } of filings.slice(i, i + 2)) {
          const section = make("section");
          section.append(make("h3", title), printTable(table, "NVIDIA " + title));
          page.append(section);
        }
        page.append(make("p", "QoQ = quarter over quarter · YoY = year over year · pp = percentage points", "nv-print-note"));
      }
    }

    if (picked.has("peers")) {
      const source = document.querySelector("#peers table");
      const rows = [...source.tBodies[0].rows];
      const sets = rows.length > 10 ? Object.entries(overviewGroups) : [["Peer comparisons", null]];
      const peers = sheet("Peer comparisons", "Actuals and valuation across the AI supply chain", "peers", text("nv-peer-detail"));
      peers.classList.add("nv-print-overview-sets");
      for (const [group, tickers] of sets) {
        const overview = printTable(source, group + " actuals and valuation");
        const tableRows = [...overview.tBodies[0].rows].filter(row => !tickers || row.dataset.company === "NVDA" || tickers.includes(row.dataset.company));
        if (tickers && tableRows.length <= 1) continue;
        overview.tBodies[0].replaceChildren(...tableRows);
        // Preserve the dated quote and omit the separate filing-end column.
        const filing = overview.querySelector("[data-peer-filing]").cellIndex;
        overview.tHead.rows[0].deleteCell(filing);
        for (const row of tableRows) row.deleteCell(filing);
        overview.classList.add("nv-print-peer-overview");
        if (tickers) peers.append(make("h3", group));
        peers.append(overview);
      }

      const growth = sheet("Peer comparisons", "Financial scale and growth", "peers", text("nv-revenue-coverage"));
      const growthBars = make("section", "", "nv-print-chart-panel");
      const bars = copy($("nv-revenue-growth-bars"));
      bars.style.setProperty("--nv-print-bar-rows", Math.ceil(bars.children.length / 2));
      const barFigure = make("figure", "", "nv-print-figure");
      barFigure.append(bars);
      growthBars.append(make("h3", text("nv-revenue-growth-title")),
        make("p", text("nv-revenue-growth-detail"), "nv-print-description"), barFigure);
      growth.append(pair(chart("nv-revenue-scale-chart", text("nv-revenue-scale-title")), growthBars));

      const trendMetric = choice("lab-trend-metric");
      growth.append(chart("lab-trend", "Historical peer trend", choice("lab-trend-peer") + " · " + trendMetric, true,
        trendMetric === "Revenue" ? { transform: indexedRevenue } : {}));
    }

    report.append(...peerCards);
    if (picked.has("rankings")) sheet("", "Financial peer rankings", "rankings");
    if (picked.has("simulation")) sheet("Valuation", "Is NVDA worth it now?", "simulation");

    if (shareGroups.length) window.NvdaPdfComparisons.peerSections(make,sheet,shareGroups,companyMark);

    if (picked.has("market")) {
      const market = sheet("Market history", "Price & valuation", "market", choice("nv-market-range") + " · " + text("nv-market-detail"));
      const peerHistory = chart("nv-peer-chart", "Indexed peer price history", "100 at the first shared month · " + choice("nv-peer-range"), true);
      bubble(peerHistory.querySelector(".nv-print-description"), "explain", "How to read this");
      market.append(
        copy($("nv-market-kpis")),
        chart("nv-market-chart", text("nv-market-title"), "", true),
        peerHistory,
      );

      const secondary = [
        ["nv-market-pe-chart", "Trailing P/E", "× earnings"],
        ["nv-market-revenue-chart", "Latest reported quarterly revenue", "USD billions"],
      ].filter(([id]) => !$(id).parentElement.hidden)
        .map(([id, title, detail]) => chart(id, title, detail));
      if (secondary.length) {
        const overlays = sheet("Market history", "Valuation and revenue overlays", "market");
        overlays.append(pair(...secondary));
      }

      window.NvdaPdfComparisons.eventSections(make,sheet,window.NvdaMarketEvents,window.NvdaMarketEventPrices.forEvent);
    }

    if (picked.has("credit")) {
      const credit = sheet("Credit", "Liquidity and leverage", "credit");
      const insights = copy(document.querySelector("#credit .nv-insights"));
      bubble(insights.lastElementChild, "watch", "Watch next");
      credit.append(copy(document.querySelector("#credit .nv-grid-2")), insights);
    }

    if (picked.has("sources")) {
      const sources = sheet("", "Sources and notes", "sources");
      sources.append(copy(document.querySelector("#sources .nv-source-grid")));
      const notes = make("div", "", "nv-source-grid nv-print-endnotes");
      const filingNotes = make("article");
      filingNotes.append(
        make("h3", "Statement comparisons"),
        copy($("nv-filing-source")),
        make("p", "Peer trends use calendar quarter-end buckets. The online Statement explorer shows fiscal dates and source filings. A dash indicates missing data. An asterisk marks liabilities derived as assets less equity. Some issuers report other interests outside liabilities and equity."),
        make("p", "Growth uses issuer reporting currency and requires a positive prior-period base. Margin movements are in percentage points. Peer-set shares use available figures from the same bucket. Net income shares use positive earnings only."),
      );
      const metricNotes = make("article");
      metricNotes.append(
        make("h3", "Financial measures"),
        make("p", "Quick ratio is current assets less inventory, divided by current liabilities. Other current assets, including prepayments, stay in the numerator. Cash coverage uses cash and equivalents. Interest coverage divides operating income by the magnitude of interest expense. Debt/equity requires positive equity."),
        make("p", "Working capital is current assets less current liabilities. Operating costs are gross profit less operating income. Free cash flow is operating cash flow less capex. Capex is shown as a positive spend and negative cash flows are outflows."),
      );
      if (picked.has("simulation")) metricNotes.append(make("p", text("sim-basis")));
      const marketNotes = make("article");
      marketNotes.append(
        make("h3", "Prices and events"),
        copy($("nv-market-month-method")),
        make("p", "Indexed peer prices are in local currency and exclude dividends and currency conversion."),
        copy($("nv-market-returns-method")),
      );
      for (const note of $("nv-market-overlay-note").children) {
        if (!$(note.dataset.chart).parentElement.hidden) marketNotes.append(copy(note));
      }
      const creditNotes = make("article");
      creditNotes.append(make("h3", "Credit and liquidity"),
        copy($("nv-credit-liquidity-method")), copy($("nv-credit-risk-method")));
      notes.append(filingNotes, metricNotes, marketNotes, creditNotes);
      sources.append(notes);
    }

    addContents(report, make);
  }

  window.NvdaFullPrint = { append };
})();
