(() => {
  "use strict";

  const countries = [
    [/^united states and canada$/i, "🇺🇸🇨🇦", "americas"],
    [/^(united states|u\.?s\.?a?\.?)$/i, "🇺🇸", "us"],
    [/^(china|mainland china|prc|greater china)\b/i, "🇨🇳", "china"],
    [/^hong kong\b/i, "🇭🇰", "china"],
    [/^taiwan\b/i, "🇹🇼", "other-asia"],
    [/^singapore\b/i, "🇸🇬", "other-asia"],
    [/^japan\b/i, "🇯🇵", "other-asia"],
    [/^(south korea|republic of korea|korea)\b/i, "🇰🇷", "other-asia"],
    [/^india\b/i, "🇮🇳", "other-asia"],
    [/^malaysia\b/i, "🇲🇾", "other-asia"],
    [/^thailand\b/i, "🇹🇭", "other-asia"],
    [/^vietnam\b/i, "🇻🇳", "other-asia"],
    [/^canada\b/i, "🇨🇦", "americas"],
    [/^united kingdom\b/i, "🇬🇧", "other"],
    [/^germany\b/i, "🇩🇪", "other"],
    [/^netherlands\b/i, "🇳🇱", "other"],
    [/^ireland\b/i, "🇮🇪", "other"],
    [/^israel\b/i, "🇮🇱", "other"],
    [/^(rest of asia|other asia|southeast asia|asia \(other than china\))/i, "🌏", "other-asia"],
    [/^asia(?:[ -]pacific)?(?: and japan|, japan and china)?$/i, "🌏", "asia"],
    [/^asia\b/i, "🌏", "other"],
    [/^(europe|emea)\b/i, "🌍", "europe"],
    [/^(americas?|north america|other americas|latin america)\b/i, "🌎", "americas"],
  ];
  const columns = [
    ["us", "🇺🇸", "U.S."],
    ["china", "🇨🇳", "China"],
    ["other-asia", "🌏", "Other Asia"],
    ["asia", "🌏", "Asia / APAC"],
    ["americas", "🌎", "Americas"],
  ];
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
  const shareFormat = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
  const amountFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const formatShare = share => share > .9995 && share < 1 ? ">99.9%"
    : share > 0 && share < .0005 ? "<0.1%" : shareFormat.format(share);
  const element = (tag, text = "", className = "") => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };

  function label(node, name, marker, color) {
    const [, icon = "🌐", region = "other"] = countries.find(([pattern]) => pattern.test(name)) || [];
    const flag = element("span", marker || icon, "nv-geo-flag");
    flag.setAttribute("aria-hidden", "true");
    node.classList.add("nv-geo-label", "nv-region-" + (color || region));
    node.append(flag, document.createTextNode(name));
  }

  function reportedPeriod(history, ticker, frequency, end, latestDisclosure) {
    const series = history[ticker];
    if (!series || !end) return null;
    const exact = series[frequency]?.find(item => item.end === end);
    if (exact) return { ...exact, frequency };
    const annual = series.annual?.find(item => item.end <= end);
    const quarter = latestDisclosure && frequency === "quarterly"
      ? series.quarterly?.find(item => item.end <= end) : null;
    if (quarter && (!annual || quarter.end >= annual.end)) return { ...quarter, frequency: "quarterly" };
    return annual ? { ...annual, frequency: "annual" } : null;
  }

  function geoCell(geo, key) {
    const cell = element("td", "", "nv-region-" + key);
    if (geo.qualitative?.[key]) {
      cell.append(element("strong", geo.qualitative[key]));
      return cell;
    }
    const items = geo.items.filter(([name]) => countries.find(([pattern]) => pattern.test(name))?.[2] === key);
    if (!items.length || !(geo.total > 0)) {
      cell.textContent = "—";
      cell.setAttribute("aria-label", "No separate figure");
      return cell;
    }
    const share = items.reduce((sum, [, amount]) => sum + amount, 0) / geo.total;
    cell.title = items.map(([name]) => name).join(" · ");
    cell.append(element("strong", formatShare(share)));
    const bar = element("span", "", "nv-geo-share-bar");
    bar.setAttribute("aria-hidden", "true");
    bar.style.setProperty("--nv-geo-share", Math.min(1, Math.max(0, share)) * 100 + "%");
    cell.append(bar);
    return cell;
  }

  function companyDetails(company, geo) {
    const details = element("details", "", "nv-history-geo-details");
    details.append(element("summary", company.ticker + " · " + company.name));
    const list = element("dl");
    for (const [name, amount] of geo.items) {
      const heading = element("dt");
      label(heading, name);
      const value = geo.currency + " " + amountFormat.format(amount) + "M";
      const share = geo.total > 0 ? " · " + formatShare(amount / geo.total) : "";
      list.append(heading, element("dd", value + share));
    }
    const filing = element("a", "Geographic revenue filing ↗");
    filing.href = geo.source;
    filing.target = "_blank";
    filing.rel = "noopener";
    if (list.childElementCount) details.append(list);
    details.append(element("p", geo.basis), filing);
    return details;
  }

  function render(host, history, { companies, frequency, end, period, latestDisclosure = false }) {
    const regionColumns = latestDisclosure ? [...columns, ["europe", "🌍", "Europe / EMEA"]] : columns;
    const rows = companies.map(({ ticker, name, filingEnd }) => ({
      ticker, name, geo: reportedPeriod(history, ticker, frequency, filingEnd || end, latestDisclosure),
    }));
    const available = rows.filter(row => row.geo);
    const matching = available.filter(({ geo }) => geo.frequency === frequency).length;
    const heading = element("h4", latestDisclosure ? "Peer revenue geography" : "Revenue by geography");
    const quantitative = available.filter(({ geo }) => geo.items.length).length;
    const coverage = element("p", period + " · " + quantitative + " of " + rows.length + " companies with figures"
      + (available.length > quantitative ? " · " + (available.length - quantitative) + " qualitative disclosures" : ""), "nv-muted");
    if (!available.length) {
      host.replaceChildren(heading, coverage, element("p", "No geographic disclosures are available for this selection."));
      return;
    }
    if (matching < available.length) coverage.textContent += " · " + (available.length - matching) + " use fiscal-year disclosures";
    const scroll = element("div", "", "nv-table-scroll nv-history-geo-scroll");
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", "Geographic revenue share by company");
    const table = element("table", "", "nv-table nv-history-geo-table");
    const header = table.createTHead().insertRow();
    for (const name of ["Company", "Revenue period"]) {
      const cell = element("th", name);
      cell.scope = "col";
      if (name === "Revenue period") cell.classList.add("nv-geo-period-cell");
      header.append(cell);
    }
    for (const [key, icon, name] of regionColumns) {
      const cell = element("th");
      cell.scope = "col";
      label(cell, name, icon, key);
      header.append(cell);
    }
    const body = table.createTBody();
    for (const { ticker, name, geo } of rows) {
      const row = body.insertRow();
      const title = element("th", ticker);
      title.title = name;
      title.scope = "row";
      row.append(title);
      const periodCell = row.insertCell();
      if (geo) {
        periodCell.classList.add("nv-geo-period-cell");
        const isAnnual = geo.frequency === "annual";
        const endDate = date.format(new Date(geo.end));
        title.append(element("small", (isAnnual ? "FY · " : "Q · ") + endDate, "nv-geo-compact-period"));
        periodCell.append(element("strong", isAnnual ? "Fiscal year" : "Quarter"), element("small", endDate));
        if (latestDisclosure) periodCell.append(element("small", geo.basis, "nv-geo-basis"));
        row.append(...regionColumns.map(([key]) => geoCell(geo, key)));
      } else {
        periodCell.colSpan = regionColumns.length + 1;
        periodCell.textContent = "Geographic figures unavailable";
      }
    }
    scroll.append(table);
    const note = element("p", "Shares use each company’s total revenue. Other Asia sums separately reported markets outside China. China can include Hong Kong or Taiwan where the issuer groups them. Broad regions use the issuer’s definitions. A dash means the issuer gives no separate figure. Expand the disclosures for details and filing links.", "nv-muted");
    const details = element("details", "", "nv-history-geo-all");
    details.append(element("summary", "All reported countries and regions"),
      ...available.map(company => companyDetails(company, company.geo)));
    const scrollHint = element("p", "Scroll for more regions ↔", "nv-horizontal-note");
    host.replaceChildren(heading, coverage, scrollHint, scroll, note, details);
  }

  function renderNvidia(host, history) {
    const nvda = history.NVDA;
    const quarterDates = ["2026-10-25", "2025-10-26"];
    const annualDates = ["2026-01-25", "2025-01-26", "2024-01-28"];
    const quarters = quarterDates.map(end => nvda?.quarterly?.find(row => row.end === end));
    const annual = annualDates.map(end => nvda?.annual?.find(row => row.end === end));
    if ([...quarters, ...annual].some(row => !row)) {
      host.replaceChildren(element("p", "NVIDIA geographic series is unavailable.", "nv-muted"));
      return;
    }
    const filing = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/nvda-20261025.htm";
    const outlook = "https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-third-quarter-fiscal-2027";
    const names = ["United States", "Taiwan", "China (including Hong Kong)", "Other"];
    const colors = ["us", "tw", "cn", "other"];
    const billions = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const amount = (row, name) => row.items.find(([key]) => key === name)?.[1] ?? null;
    const share = (row, name) => amount(row, name) / row.total;
    function citation(parent, url, title) {
      const a = element("a", title);
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener";
      parent.append(" ", a);
    }
    function mixAndTable(periods, labels, description) {
      const view = element("div", "", "peer-nvda-mix");
      const bars = element("div", "", "nv-geo-mix");
      bars.setAttribute("aria-hidden", "true");
      const scroll = element("div", "", "nv-table-scroll nv-geo-table");
      scroll.tabIndex = 0;
      scroll.setAttribute("role", "region");
      scroll.setAttribute("aria-label", description);
      const table = element("table", "", "nv-table");
      const head = table.createTHead().insertRow();
      head.append(element("th", "Direct customer HQ"));
      for (const [i, row] of periods.entries()) {
        const th = element("th", labels[i]);
        th.append(element("small", date.format(new Date(row.end))));
        head.append(th);
        const chartRow = element("div", "", "nv-geo-mix-row");
        const bar = element("div", "", "nv-geo-mix-bar");
        bar.style.gridTemplateColumns = names.map(name => amount(row, name) + "fr").join(" ");
        for (const color of colors) bar.append(element("span", "", "nv-geo-" + color));
        chartRow.append(element("span", labels[i]), bar);
        bars.append(chartRow);
      }
      for (const cell of head.cells) cell.scope = "col";
      const body = table.createTBody();
      for (const [i, name] of names.entries()) {
        const row = body.insertRow();
        const th = element("th", "", "nv-geo-" + colors[i]);
        th.scope = "row";
        th.append(element("span", "", "nv-geo-swatch"));
        label(th, name);
        row.append(th);
        for (const period of periods) {
          const value = amount(period, name);
          const td = row.insertCell();
          td.textContent = value == null ? "—" : billions.format(value / 1000);
          if (value != null) td.append(element("small", formatShare(value / period.total)));
        }
      }
      const total = table.createTFoot().insertRow();
      const totalLabel = element("th", "Total revenue");
      totalLabel.scope = "row";
      total.append(totalLabel);
      for (const row of periods) total.insertCell().textContent = billions.format(row.total / 1000);
      scroll.append(table);
      view.append(bars, scroll);
      return view;
    }
    const title = element("h3", "NVIDIA revenue by geography");
    const basis = element("p", "USD billions and share of revenue by direct customer headquarters.", "nv-muted");
    const current = quarters[0], prior = quarters[1], china = names[2], us = names[0];
    const usIncrease = (amount(current, us) - amount(prior, us)) / 1000;
    const mix = element("p", "", "peer-geo-analysis");
    mix.append(
      element("strong", "U.S. customers contributed $" + billions.format(usIncrease) + " bn of the year-over-year revenue gain."),
      " Their share fell from " + formatShare(share(prior, us)) + " to " + formatShare(share(current, us))
        + " as Taiwan and China grew faster. China’s share nearly doubled from "
        + formatShare(share(prior, china)) + " to " + formatShare(share(current, china)) + "."
    );
    citation(mix, filing, "Quarterly filing ↗");
    const grid = element("div", "", "nv-geo-grid");
    const access = element("aside", "", "nv-geo-access");
    const hopper = element("p", "NVIDIA reported $2.4 bn in China Data Center Hopper revenue in Q3 FY2027. U.S. licensing and Chinese restrictions constrained H200 shipments, which NVIDIA said ceased in November 2026.");
    citation(hopper, filing, "Q3 FY2027 10-Q ↗");
    const guidance = element("p", "NVIDIA’s $130 bn Q4 FY2027 revenue outlook assumes zero Data Center compute revenue from China.");
    citation(guidance, outlook, "November outlook ↗");
    access.append(element("h4", "China’s advanced AI chip market"), hopper, guidance);
    grid.append(mixAndTable(quarters, ["Q3 FY2027", "Q3 FY2026"], "NVIDIA quarterly geographic revenue"), access);

    const years = element("details", "", "nv-geo-annual");
    years.append(element("summary", "Annual comparison · FY2024–FY2026"),
      element("p", "USD billions and share of total revenue. Earlier years use the recast customer-headquarters basis.", "nv-muted"),
      mixAndTable(annual, ["FY2026", "FY2025", "FY2024"], "NVIDIA annual geographic revenue"));
    const compare = element("div", "", "peer-geo-analysis");
    const chipPeers = [["AMD", "China (including Hong Kong)"], ["ARM", "PRC"], ["QCOM", "China (including Hong Kong)"]];
    const chipData = chipPeers.map(([ticker, name]) => [ticker, name, history[ticker]?.annual?.[0]])
      .filter(([, name, geo]) => geo && amount(geo, name) != null);
    const chipNote = element("p");
    if (chipData.length) {
      chipNote.append(element("strong", "China’s reported share was higher at several chip peers."),
        " NVIDIA reported " + formatShare(share(annual[0], china)) + " in FY2026. "
          + chipData.map(([ticker, name, geo]) => ticker + " " + formatShare(share(geo, name))
            + " (" + date.format(new Date(geo.end)) + ")").join(" · ")
          + ". AMD uses billing location. Arm and Qualcomm use customer or licensee headquarters.");
      for (const [ticker, , geo] of chipData) citation(chipNote, geo.source, ticker + " filing ↗");
      compare.append(chipNote);
    }
    const method = element("p", "NVIDIA estimated that 76% of FY2026 Data Center revenue from Taiwan-headquartered customers was attributable to end customers in the U.S. and Europe. Geography below follows the attribution basis in each filing.");
    citation(method, annual[0].source, "NVIDIA annual filing ↗");
    compare.append(method);
    host.replaceChildren(title, basis, grid, mix, years, compare);
  }

  let history;
  function load() {
    if (!history) {
      history = fetch("data/nvda-peer-geography.json?v=20261222.peer-charts").then(response => {
        if (!response.ok) throw new Error("Geographic revenue data unavailable");
        return response.json();
      }).catch(error => {
        history = null;
        throw error;
      });
    }
    return history;
  }

  window.NvdaPeerGeography = { label, load, render, renderNvidia };
})();
