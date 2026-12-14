(() => {
  "use strict";

  const root = document.getElementById("nv-peer-pair-comparison");
  if (!root) return;
  const byId = id => document.getElementById("nv-pair-" + id);
  const group = byId("group"), choices = byId("options");
  const precision = byId("precision"), geographyPeriod = byId("geo-period");
  const status = byId("status");
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
  const keyMetrics = new Set(["revenue", "netIncome", "assets", "liabilities"]);
  let data, requestedGroup = 0;
  const metrics = [
    ["Revenue", "revenue"], ["Net income", "netIncome"], ["Gross profit", "grossProfit"], ["Operating income", "operatingIncome"],
    ["Gross margin", "grossMargin", "%", 1], ["Operating margin", "operatingMargin", "%", 1],
    ["Operating cash flow", "operatingCashFlow"], ["Cash capital spending", "capex"],
    ["Cash after capex", "freeCashFlow"], ["Cash after capex margin", "cashMargin", "%", 1],
    ["Total assets", "assets"], ["Total liabilities", "liabilities"],
    ["Liabilities / assets", "leverage", "%", -1], ["Current ratio", "currentRatio", "×", 1],
  ];
  const known = Number.isFinite;
  const asDate = end => date.format(new Date(end));
  const ratio = (n, d, factor = 1) => known(n) && d > 0 ? factor * n / d : null;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function link(label, href) {
    const node = element("a", label);
    node.href = href;
    node.target = "_blank";
    node.rel = "noopener";
    return node;
  }

  function decimals(value) {
    if (precision.value !== "auto") return Number(precision.value);
    const magnitude = Math.abs(value);
    return magnitude >= 100 ? 1 : magnitude >= 1 || !magnitude ? 2 : Math.min(6, 1 - Math.floor(Math.log10(magnitude)));
  }

  function formatted(n, unit = "") {
    if (!known(n)) return "—";
    const digits = decimals(n);
    return n.toLocaleString("en-US", { minimumFractionDigits: precision.value === "auto" ? 0 : digits, maximumFractionDigits: digits }) + unit;
  }

  function money(n, currency) {
    if (!known(n)) return "—";
    const magnitude = Math.abs(n);
    const [scale, suffix] = magnitude >= 1e6 ? [1e6, "T"] : magnitude >= 1000 ? [1000, "B"] : [1, "M"];
    return currency + " " + formatted(n / scale, suffix);
  }

  function figures({ values }) {
    const v = values;
    const freeCashFlow = known(v.operatingCashFlow) && known(v.capex) ? v.operatingCashFlow - v.capex : null;
    return { ...v, freeCashFlow, grossMargin: ratio(v.grossProfit, v.revenue, 100),
      operatingMargin: ratio(v.operatingIncome, v.revenue, 100), cashMargin: ratio(freeCashFlow, v.revenue, 100),
      leverage: ratio(v.liabilities, v.assets, 100), currentRatio: ratio(v.currentAssets, v.currentLiabilities) };
  }

  function drawFinancials(companies, tickers) {
    const table = byId("table");
    table.style.setProperty("--nv-pair-columns", tickers.length);
    table.replaceChildren();
    table.append(element("caption", "Annual financial statements and ratios"));
    const head = table.createTHead().insertRow();
    const label = element("th", "Measure");
    label.scope = "col";
    head.append(label);
    companies.forEach((company, i) => {
      const cell = element("th");
      cell.scope = "col";
      cell.append(element("strong", tickers[i]), element("span", company.name), link(asDate(company.end) + " filing ↗", company.source));
      head.append(cell);
    });
    const body = table.createTBody();
    const values = companies.map(figures);
    for (const [label, key, unit, direction] of metrics) {
      const raw = values.map(value => value[key]);
      const display = raw.map((value, i) => unit ? formatted(value, unit) : money(value, companies[i].currency));
      const comparable = raw.filter(known);
      const best = direction && comparable.length > 1 ? Math.max(...comparable.map(value => value * direction)) : null;
      const showLead = best !== null && comparable.some(value => value * direction < best);
      const row = body.insertRow();
      if (keyMetrics.has(key)) row.classList.add("nv-key-financial");
      const title = element("th", label);
      title.scope = "row";
      row.append(title);
      raw.forEach((value, i) => {
        const cell = row.insertCell();
        cell.append(element("span", display[i]));
        if (known(value)) cell.title = String(value) + (unit || " " + companies[i].currency + " million");
        if (showLead && value * direction === best && known(value)) {
          cell.classList.add("nv-pair-leads");
          cell.append(element("span", "Leads", "nv-pair-lead-label"));
        } else if (showLead && known(value)) cell.classList.add("nv-pair-trails");
      });
    }
  }

  function drawGeography(companies, tickers) {
    geographyPeriod.closest("label").hidden = !tickers.includes("NVDA");
    byId("geography").replaceChildren(...companies.map((company, i) => {
      const isQuarter = tickers[i] === "NVDA" && geographyPeriod.value === "quarter";
      const geo = isQuarter ? data.nvidiaQuarterGeography : company.geography;
      const card = element("article", "", "nv-pair-geo-card");
      card.append(element("h5", company.name), element("p", (isQuarter ? "Quarter · " : "Fiscal year · ") + asDate(geo.end)));
      const list = element("dl", "", "nv-pair-geo-list");
      for (const [label, value] of geo.items) {
        const row = element("div");
        const amount = element("dd", money(value, geo.currency));
        amount.title = value + " " + geo.currency + " million";
        const name = element("dt");
        window.NvdaPeerGeography.label(name, label);
        row.append(name, amount, element("dd", formatted(ratio(value, geo.total, 100), "%")));
        list.append(row);
      }
      card.append(list, element("p", geo.basis, "nv-muted"), link("Geographic revenue filing ↗", geo.source));
      return card;
    }));
  }

  function draw() {
    const tickers = [...choices.querySelectorAll("input:checked")].map(input => input.value);
    byId("count").textContent = tickers.length + " selected";
    byId("result").hidden = !tickers.length;
    status.hidden = Boolean(tickers.length);
    if (!tickers.length) {
      status.textContent = "Choose companies to display the comparison.";
      return;
    }
    const companies = tickers.map(ticker => data.companies[ticker]);
    drawFinancials(companies, tickers);
    drawGeography(companies, tickers);
  }

  function setGroup(index) {
    const tickers = index === -1 ? Object.keys(data.companies) : data.groups[index];
    choices.replaceChildren(...tickers.map(ticker => {
      const label = element("label", "", "nv-statement-peer-option");
      const input = element("input");
      input.type = "checkbox";
      input.value = ticker;
      input.checked = true;
      label.append(input, element("span", ticker + " · " + data.companies[ticker].name));
      return label;
    }));
    group.value = index;
    draw();
  }

  document.querySelectorAll("[data-nv-peer-compare]").forEach(link => link.addEventListener("click", () => {
    requestedGroup = Number(link.dataset.nvPeerCompare) - 1;
    if (data) setGroup(requestedGroup);
  }));
  group.onchange = () => setGroup(Number(group.value));
  choices.onchange = draw;
  precision.onchange = geographyPeriod.onchange = draw;

  fetch(root.querySelector("[download]").href).then(response => {
    if (!response.ok) throw new Error("Filing comparison data unavailable");
    return response.json();
  }).then(result => {
    data = result;
    group.replaceChildren(new Option("All " + Object.keys(data.companies).length + " companies", -1), ...data.groups.map((_, i) =>
      new Option((i + 1) + " · " + document.querySelector("#nv-peer-report-group-" + (i + 1) + " .nv-alt-band-head h4").textContent, i)));
    setGroup(requestedGroup);
    root.querySelector(".nv-pair-controls").hidden = false;
  }).catch(() => { status.textContent = "The comparison could not load. Download the exact figures to view the data and filing links."; });
})();
