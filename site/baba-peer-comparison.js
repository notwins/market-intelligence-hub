(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const chart = window.NvidiaCharts;
  const missing = "—";
  const focus = "9988 HK";
  const companies = [
    { ticker: focus, name: "Alibaba", label: "9988 HK", logo: "BABA", slug: "baba", currency: "CNY", color: "#963c25" },
    { ticker: "700 HK", name: "Tencent", label: "0700 HK", logo: "TCEHY", currency: "CNY", color: "#236884" },
    { ticker: "JD US", name: "JD.com", label: "JD ADS", logo: "JD", currency: "CNY", color: "#8a4d94" },
    { ticker: "PDD US", name: "PDD", label: "PDD ADS", logo: "PDD", currency: "CNY", color: "#956712" },
    { ticker: "AMZN US", name: "Amazon", label: "AMZN", logo: "AMZN", slug: "amzn", currency: "USD", color: "#2f7458" },
    { ticker: "GOOGL US", name: "Alphabet", label: "GOOGL A", logo: "GOOG", slug: "googl", currency: "USD", color: "#5c6074" },
    { ticker: "MSFT US", name: "Microsoft", label: "MSFT", logo: "MSFT", slug: "msft", currency: "USD", color: "#9a4264" },
  ];
  const companyMap = new Map(companies.map(company => [company.ticker, company]));
  const groups = {
    all: companies.map(company => company.ticker),
    china: [focus, "700 HK", "JD US", "PDD US"],
    commerce: [focus, "JD US", "PDD US", "AMZN US"],
    cloud: [focus, "AMZN US", "GOOGL US", "MSFT US"],
  };

  const financialColumns = [
    { key: "revenue", title: "Revenue", unit: "USD bn", digits: 2 },
    { key: "netProfit", title: "Net profit to parent", unit: "USD bn", digits: 2 },
    { key: "growth", title: "Revenue growth YoY", unit: "%", digits: 1 },
    { key: "margin", title: "Operating margin", unit: "%", digits: 1 },
    { key: "cash", title: "Operating cash / revenue", unit: "%", digits: 2 },
  ];
  const valuationColumns = [
    { key: "forward_pb", title: "Forward P/B", unit: "×", digits: 1, ascend: true },
    { key: "forward_pe", title: "Forward P/E", unit: "×", digits: 1, ascend: true },
    { key: "forward_roe_pct", title: "Forward ROE", unit: "%", digits: 0 },
    { key: "dividend_yield_pct", title: "Dividend yield", unit: "%", digits: 1 },
  ];
  const cloudColumns = financialColumns.filter(column => ["revenue", "growth"].includes(column.key));
  const metricSets = { actual: financialColumns, bos: valuationColumns, cloud: cloudColumns };
  const defaults = { actual: "revenue", bos: "forward_pb", cloud: "growth" };

  const number = (value, decimals) => value.toLocaleString("en-SG", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const growth = (now, prior) => Number.isFinite(now) && Number.isFinite(prior) && prior > 0
    ? (now / prior - 1) * 100 : null;
  const ratio = (part, whole) => Number.isFinite(part) && Number.isFinite(whole) && whole > 0
    ? part / whole * 100 : null;
  const yearsAgo = end => (Number(end.slice(0, 4)) - 1) + end.slice(4);
  const display = (value, column, mode = "table") => {
    if (!Number.isFinite(value)) return missing;
    const unit = column.unit === "USD bn" ? (mode === "table" ? "" : "bn") : column.unit;
    const prefix = column.unit === "USD bn" && mode !== "table" ? "US$" : "";
    return prefix + number(value, column.digits) + unit;
  };
  const asUsdBillions = (millions, divisor) => Number.isFinite(millions) ? millions / divisor / 1000 : null;

  function element(tag, label, className) {
    const node = document.createElement(tag);
    if (label) node.textContent = label;
    if (className) node.className = className;
    return node;
  }

  function reference(label, href) {
    const node = element("a", label);
    node.href = href;
    return node;
  }

  function companyChip(company, detail, title = company.name) {
    const chip = element("span", "", "baba-company-chip");
    const logo = element("img");
    logo.src = "assets/company-logos/" + company.logo + ".webp";
    logo.alt = "";
    logo.width = 25;
    logo.height = 25;
    const name = element("span", title);
    if (detail) name.append(element("small", detail));
    chip.append(logo, name);
    return chip;
  }

  function archiveRecords(company, archive, quarters) {
    if (!archive) return new Map();
    const statements = archive.quarterly;
    const cash = new Map(statements.cash.map(period => [period.end, period]));
    const income = new Map(statements.income.map(period => [period.end, period]));
    const figures = (period, ...labels) => {
      const values = period?.rows.filter(([, name, value, unit]) =>
        labels.includes(name) && Number.isFinite(value) && unit === company.currency) ?? [];
      return values.length === 1 ? values[0][2] / 1e6 : null;
    };
    return new Map(quarters.flatMap(({ end }) => {
      const period = income.get(end);
      if (!period) return [];
      const revenue = figures(period, "Revenue", "Total revenue");
      return [[end, {
        fiscal: period.label.replace(/^Q(\d) (\d{4})$/, "Q$1 FY$2"),
        revenue,
        priorRevenue: figures(income.get(yearsAgo(end)), "Revenue", "Total revenue"),
        operatingProfit: figures(period, "Operating income", "Operating loss"),
        netProfit: figures(period, "Net income to parent", "Net income"),
        operatingCash: figures(cash.get(end), "Operating cash flow", "Net cash from operations"),
        url: period.url,
        cashSources: cash.get(end)?.url !== period.url && cash.get(end)?.url ? [cash.get(end).url] : [],
      }]];
    }));
  }

  function actualRows(companiesInView, quarter, ledger) {
    return companiesInView.map(company => {
      const filing = ledger.get(company.ticker)?.get(quarter.end);
      const divisor = company.currency === "CNY" ? quarter.cnyPerUsd : 1;
      return {
        company,
        detail: company.label + (filing ? " · " + filing.fiscal : ""),
        values: {
          revenue: asUsdBillions(filing?.revenue, divisor),
          netProfit: asUsdBillions(filing?.netProfit, divisor),
          growth: growth(filing?.revenue, filing?.priorRevenue),
          margin: ratio(filing?.operatingProfit, filing?.revenue),
          cash: ratio(filing?.operatingCash, filing?.revenue),
        },
        source: filing ? { label: "Filing", url: filing.url } : null,
        extraSources: filing?.cashSources ?? [],
      };
    });
  }

  function ordering(rows, metric) {
    const known = row => Number.isFinite(row.values[metric.key]);
    const direction = metric.ascend ? 1 : -1;
    return rows.slice().sort((a, b) => {
      if (!known(a)) return known(b) ? 1 : 0;
      return known(b) ? direction * (a.values[metric.key] - b.values[metric.key]) : -1;
    });
  }

  function setTable(table, columns, rows, rowName = "Company") {
    const heading = element("tr");
    for (const column of [rowName, ...columns.map(col => col.label)]) {
      const th = element("th", column);
      th.scope = "col";
      heading.append(th);
    }
    columns.forEach((column, index) => {
      if (column.order) heading.cells[index + 1].setAttribute("aria-sort", column.order);
    });
    table.tHead.replaceChildren(heading);
    table.tBodies[0].replaceChildren(...rows.map(row => {
      const tr = element("tr");
      tr.classList.toggle("baba-total", row.focal === true);
      const name = element("th");
      name.scope = "row";
      name.append(row.name);
      tr.append(name);
      for (const value of row.cells) {
        const td = element("td");
        td.append(value);
        tr.append(td);
      }
      return tr;
    }));
  }

  async function init(read, babaFilings, bosHistory) {
    const [data, bos, ...files] = await Promise.all([
      read("data/baba-peer-comparison.json?v=20261204"),
      bosHistory,
      babaFilings,
      ...["amzn", "googl", "msft"].map(slug => read("data/historical-statements/" + slug + ".json")),
    ]);
    const archives = new Map(["baba", "amzn", "googl", "msft"].map((slug, index) => [slug, files[index]]));
    const ledger = new Map(companies.map(company => [
      company.ticker,
      company.slug ? archiveRecords(company, archives.get(company.slug), data.quarters) :
        new Map(data.quarters.map(({ end }, index) => [end, data.supplemental[company.ticker][index]])),
    ]));
    const archiveColumns = bos.metrics.map(([key]) => key);
    const archivePeers = new Map(bos.securities.map(row => [row.ticker, new Map(row.observations.map(obs => [obs[0], obs]))]));
    const monthIndex = byId("baba-peer-month");
    const quarterIndex = byId("baba-peer-quarter");
    const metric = byId("baba-peer-metric");
    const group = byId("baba-peer-group");
    const listing = byId("baba-peer-listing");
    const mode = byId("baba-peer-mode");
    const opponent = byId("baba-peer-opponent");
    const graph = byId("baba-peer-chart");
    const history = byId("baba-peer-history");
    const pair = byId("baba-peer-pair");
    const pairCheckbox = byId("baba-pdf-pair");
    const selectedMetrics = { ...defaults };
    const day = data.dailyBOS;
    const latestQuarter = data.quarters.length - 1;

    quarterIndex.replaceChildren(...data.quarters.map(({ end }, index) => new Option(chart.date(end), index)).reverse());
    monthIndex.replaceChildren(new Option(chart.date(day.issued) + " · daily", "daily"), ...bos.months
      .map(([label, issued], index) => new Option((issued ? chart.date(issued) : label) + " · monthly", index)).reverse());

    const marketTicker = company => company.ticker === focus ? listing.value : company.ticker;

    function monthly(company, index) {
      const raw = archivePeers.get(marketTicker(company))?.get(index);
      return Object.fromEntries(valuationColumns.map(({ key }) => [key, raw?.[archiveColumns.indexOf(key) + 1]]));
    }

    function valuationRows(selected, isDaily) {
      return selected.map(company => {
        const raw = day.rows[marketTicker(company)];
        return {
          company,
          detail: company.ticker === focus ? listing.selectedOptions[0].text : company.label,
          values: isDaily ? Object.fromEntries(day.metrics.map((key, index) => [key, raw?.[index]]))
            : monthly(company, Number(monthIndex.value)),
          source: isDaily && raw ? { label: "BOS p. " + raw.at(-1), url: day.url + "#page=" + raw.at(-1) } : null,
        };
      });
    }

    function cloudRows() {
      const quarter = data.quarters.find(({ end }) => end === data.cloud.end);
      return data.cloud.rows.map(row => {
        const divisor = row.currency === "CNY" ? quarter.cnyPerUsd : 1;
        return {
          company: companyMap.get(row.ticker),
          name: row.name,
          detail: row.ticker === focus ? "Alibaba" : companyMap.get(row.ticker).name,
          values: { revenue: asUsdBillions(row.revenue, divisor), growth: growth(row.revenue, row.priorRevenue) },
          profit: Number.isFinite(row.profit) ? display(asUsdBillions(row.profit, divisor), financialColumns[0]) + " · " + row.profitLabel : missing,
          basis: row.basis,
          source: { label: "Results", url: row.url },
        };
      });
    }

    function renderRanks(rows, selectedMetric) {
      byId("baba-peer-rank-title").textContent = selectedMetric.title + (selectedMetric.ascend ? " · low to high" : "");
      const values = rows.map(row => row.values[selectedMetric.key]).filter(Number.isFinite);
      const lower = Math.min(0, ...values);
      const upper = Math.max(0, ...values);
      const span = upper - lower || 1;
      const items = rows.map(row => {
        const value = row.values[selectedMetric.key];
        const item = element("li", "", "baba-peer-rank-row");
        item.classList.toggle("is-alibaba", row.company.ticker === focus);
        if (Number.isFinite(value)) {
          item.style.setProperty("--baba-rank-from", (Math.min(value, 0) - lower) / span * 100 + "%");
          item.style.setProperty("--baba-rank-width", Math.abs(value) / span * 100 + "%");
        }
        item.style.setProperty("--baba-rank-zero", -lower / span * 100 + "%");
        item.style.setProperty("--baba-rank-color", row.company.color);
        const cell = element("span", "", "baba-peer-rank-meter");
        cell.setAttribute("aria-hidden", "true");
        item.append(companyChip(row.company, "", row.name || row.company.name),
          element("strong", display(value, selectedMetric, "value")), cell);
        return item;
      });
      byId("baba-peer-rank").replaceChildren(...items);
    }

    function renderTrend(selected, isDaily, selectedMetric) {
      history.hidden = mode.value === "cloud";
      if (history.hidden) return;
      const corporate = mode.value === "actual";
      const slots = corporate ? data.quarters.map(({ end }) => end) : bos.months
        .slice(0, isDaily ? bos.months.length : Number(monthIndex.value) + 1).slice(-36).map(([, issued]) => issued);
      const offset = corporate ? 0 : (isDaily ? bos.months.length : Number(monthIndex.value) + 1) - slots.length;
      const values = corporate ? data.quarters.map(period => actualRows(selected, period, ledger)) : null;
      const active = corporate ? Number(quarterIndex.value) : slots.length - 1;
      const lines = selected.map((company, index) => ({
        label: company.name,
        color: company.color,
        values: slots.map((_, position) => corporate ? values[position][index].values[selectedMetric.key]
          : monthly(company, position + offset)[selectedMetric.key]),
      })).filter(series => series.values.some(Number.isFinite));
      byId("baba-peer-trend-title").textContent = corporate ? "Five-quarter trend" :
        isDaily ? "Monthly history through the last archive edition" : "Monthly history through " + chart.date(slots.at(-1));
      chart.render(graph, {
        title: selectedMetric.title + " history",
        dates: slots,
        series: lines,
        zero: true,
        active,
        printActive: active,
        axis: value => number(value, value % 1 ? 1 : 0) + (selectedMetric.unit === "USD bn" ? "bn" : selectedMetric.unit),
        format: value => display(value, selectedMetric, "value"),
        extra: corporate ? undefined : bos.months.slice(offset, offset + slots.length).map(([, , quote]) =>
          quote ? "Quote date " + chart.date(quote) : ""),
      });
    }

    function renderPair(rows, columns, period) {
      pair.hidden = mode.value === "cloud";
      pairCheckbox.disabled = pair.hidden;
      if (pair.hidden) return;
      const opponents = rows.filter(row => row.company.ticker !== focus);
      const preferred = opponent.value || "AMZN US";
      opponent.replaceChildren(...opponents.map(row => new Option(row.company.name + " · " + row.company.label, row.company.ticker)));
      if (opponents.some(row => row.company.ticker === preferred)) opponent.value = preferred;
      const comparison = opponents.find(row => row.company.ticker === opponent.value);
      const alibaba = rows.find(row => row.company.ticker === focus);
      if (!comparison || !alibaba) return;
      const title = byId("baba-peer-pair-period");
      title.textContent = period + " · " + alibaba.company.name + " and " + comparison.company.name;
      const headers = [["Alibaba", mode.value === "bos" ? alibaba.detail : ""].filter(Boolean).join(" · "), comparison.company.name, "Alibaba minus peer"].map(label => ({ label }));
      const details = columns.map(column => {
        const left = alibaba.values[column.key];
        const right = comparison.values[column.key];
        const gap = Number.isFinite(left) && Number.isFinite(right) ? left - right : null;
        const delta = column.unit === "%" ? { ...column, unit: " pp", digits: 1 } : column;
        const factor = 10 ** delta.digits;
        const rounded = Number.isFinite(gap) ? Math.sign(gap) * Math.round(Math.abs(gap) * factor) / factor : null;
        return { name: column.title, cells: [display(left, column, "value"), display(right, column, "value"),
          (rounded > 0 ? "+" : "") + display(rounded, delta, "value")] };
      });
      setTable(byId("baba-peer-pair-table"), headers, details, "Metric");
      const sources = [alibaba, comparison].filter(row => row.source);
      pair.querySelector(".baba-pair-sources")?.remove();
      if (sources.length) {
        const links = element("div", "", "baba-links baba-pair-sources");
        links.append(...sources.map(row => reference(row.company.name + " " + row.source.label, row.source.url)));
        pair.append(links);
      }
    }

    function render() {
      const view = mode.value;
      const corporate = view === "actual";
      const broker = view === "bos";
      const cloud = view === "cloud";
      const isDaily = broker && monthIndex.value === "daily";
      const selected = (cloud ? groups.cloud : groups[group.value]).map(ticker => companyMap.get(ticker));
      const quarter = data.quarters[Number(quarterIndex.value)];
      const columns = metricSets[view];
      const selectedMetric = columns.find(col => col.key === metric.value);
      const rows = ordering(corporate ? actualRows(selected, quarter, ledger) : broker ? valuationRows(selected, isDaily)
        : cloudRows(), selectedMetric);
      const displayPeriod = corporate ? quarter.end : broker ? (isDaily ? day.issued : bos.months[Number(monthIndex.value)][1])
        : data.cloud.end;
      const title = broker ? "BOS edition · " + chart.date(displayPeriod)
        : (cloud ? "Cloud businesses · " : "Quarter ended ") + chart.date(displayPeriod);
      const coverage = broker ? (isDaily ? day.quote : bos.months[Number(monthIndex.value)][2]) : "";
      const label = cloud ? "Global cloud" : group.selectedOptions[0].text;
      const basis = corporate ?
        label + " · Consolidated results · USD amounts translated at " + number(quarter.cnyPerUsd, 4) + " CNY/USD at quarter end."
        : broker ? label + " · " + (isDaily ? "Daily" : "Monthly") + " edition · Quote date " + chart.date(coverage) +
          " · Forward metrics are BOS estimates."
        : "Segment or product revenue as disclosed. Alibaba’s USD amounts use quarter-end H.10 FX.";
      const reading = corporate ?
        "US GAAP except Tencent (IFRS). Growth and ratios use reporting currencies. Operating cash flow is before capital expenditure. Tencent’s standalone cash flow is derived from its filing periods."
        : broker ? "The archive does not specify a forecast horizon. Daily and monthly editions are kept on their own dates. A dash marks a missing figure."
        : "Alibaba’s adjusted EBITA and peer operating income use different definitions. The ranking uses only revenue or growth. Azure standalone profit is unavailable.";
      byId("baba-peer-title").textContent = title;
      byId("baba-peer-basis").textContent = basis;
      byId("baba-peer-reading").textContent = reading;
      byId("baba-peer-visuals").hidden = false;
      const header = columns.map(column => ({
        label: column.title + (column.unit === "USD bn" ? " (USD bn)" : ""),
        order: column.key === selectedMetric.key ? (column.ascend ? "ascending" : "descending") : undefined,
      }));
      if (cloud) header.push({ label: "Profit (USD bn)" }, { label: "Reporting basis" });
      if (corporate || cloud || isDaily) header.push({ label: "Source" });
      const tableRows = rows.map(row => {
        const cells = columns.map(col => display(row.values[col.key], col));
        if (cloud) cells.push(row.profit, row.basis);
        if (corporate || cloud || isDaily) cells.push(row.source ? reference(row.source.label, row.source.url) : missing);
        return { name: companyChip(row.company, row.detail, row.name), cells, focal: row.company.ticker === focus };
      });
      setTable(byId("baba-peer-table"), header, tableRows, cloud ? "Cloud business" : "Company / period");
      const links = [];
      if (!broker) links.push(reference("Federal Reserve H.10 FX", data.fxSource));
      if (broker && isDaily) links.push(reference("4 December BOS coverage · pp. 3, 4, 11, 23", day.url));
      if (broker && !isDaily) links.push(reference("BOS monthly equity archive", "bos-monthly.html"));
      const tencent = rows.find(row => corporate && row.company.ticker === "700 HK");
      for (const [index, url] of (tencent?.extraSources ?? []).entries()) {
        links.push(reference("Tencent cash flow source " + (index + 1), url));
      }
      byId("baba-peer-sources").replaceChildren(...links);
      renderRanks(rows, selectedMetric);
      renderTrend(selected, isDaily, selectedMetric);
      renderPair(rows, columns, title + (broker ? " · Quotes " + chart.date(coverage) : ""));
    }

    function changeMode() {
      const view = mode.value;
      byId("baba-peer-quarter-control").hidden = view !== "actual";
      byId("baba-peer-month-control").hidden = view !== "bos";
      byId("baba-peer-group-control").hidden = view === "cloud";
      byId("baba-peer-listing-control").hidden = view !== "bos";
      metric.replaceChildren(...metricSets[view].map(({ key, title }) => new Option(title, key)));
      metric.value = selectedMetrics[view];
      render();
    }

    mode.addEventListener("change", changeMode);
    metric.addEventListener("change", () => {
      selectedMetrics[mode.value] = metric.value;
      render();
    });
    for (const control of [group, quarterIndex, monthIndex, listing, opponent]) control.addEventListener("change", render);
    byId("baba-peer-reset").addEventListener("click", () => {
      Object.assign(selectedMetrics, defaults);
      mode.value = "actual";
      group.value = "all";
      quarterIndex.value = String(latestQuarter);
      monthIndex.value = "daily";
      listing.value = focus;
      opponent.value = "AMZN US";
      changeMode();
    });
    byId("baba-peer-book-ranking").addEventListener("click", () => {
      mode.value = "bos";
      group.value = "all";
      monthIndex.value = "daily";
      listing.value = focus;
      selectedMetrics.bos = "forward_pb";
      changeMode();
      metric.focus();
    });
    // Seed the pair preference before the first group choices are rendered.
    opponent.append(new Option("Amazon", "AMZN US"));
    for (const control of document.querySelectorAll("#baba-peer-controls :disabled, #baba-peer-book-ranking")) control.disabled = false;
    changeMode();
  }

  window.BabaPeerComparison = { init };
})();
