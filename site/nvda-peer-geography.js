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

  function reportedPeriod(history, ticker, frequency, end) {
    const series = history[ticker];
    if (!series || !end) return null;
    const exact = series[frequency]?.find(item => item.end === end);
    if (exact) return { ...exact, frequency };
    const annual = series.annual?.find(item => item.end <= end);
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

  function render(host, history, { companies, frequency, end, period }) {
    const rows = companies.map(({ ticker, name, filingEnd }) => ({
      ticker, name, geo: reportedPeriod(history, ticker, frequency, filingEnd || end),
    }));
    const available = rows.filter(row => row.geo);
    const matching = available.filter(({ geo }) => geo.frequency === frequency).length;
    const heading = element("h4", "Revenue by geography");
    const coverage = element("p", period + " · " + available.length + " of " + rows.length + " companies with figures", "nv-muted");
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
    for (const [key, icon, name] of columns) {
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
        row.append(...columns.map(([key]) => geoCell(geo, key)));
      } else {
        periodCell.colSpan = columns.length + 1;
        periodCell.textContent = "Geographic figures unavailable";
      }
    }
    scroll.append(table);
    const note = element("p", "Shares use each company’s total revenue. Other Asia sums separately reported markets outside China. China can include Hong Kong or Taiwan where the issuer groups them. Americas and Asia / APAC are combined regions as reported. Expand the disclosures for details and filing links.", "nv-muted");
    const details = element("details", "", "nv-history-geo-all");
    details.append(element("summary", "All reported countries and regions"),
      ...available.map(company => companyDetails(company, company.geo)));
    const scrollHint = element("p", "Scroll for more regions ↔", "nv-horizontal-note");
    host.replaceChildren(heading, coverage, scrollHint, scroll, note, details);
  }

  let history;
  function load() {
    if (!history) {
      history = fetch("data/nvda-peer-geography.json?v=20261214").then(response => {
        if (!response.ok) throw new Error("Geographic revenue data unavailable");
        return response.json();
      }).catch(error => {
        history = null;
        throw error;
      });
    }
    return history;
  }

  window.NvdaPeerGeography = { label, load, render };
})();
