(() => {
  "use strict";

  const root = document.getElementById("nv-peer-pair-comparison");
  if (!root) return;
  const byId = id => document.getElementById("nv-pair-" + id);
  const group = byId("group"), left = byId("left"), right = byId("right");
  const precision = byId("precision"), geographyPeriod = byId("geo-period");
  const status = byId("status"), next = byId("next"), announcement = byId("announcement");
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
  let data, requestedGroup = 0, previous = [];
  const metrics = [
    ["Revenue", "revenue"], ["Gross profit", "grossProfit"], ["Operating income", "operatingIncome"],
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
      const lead = direction && raw.every(known) && raw[0] !== raw[1] ? ((raw[0] - raw[1]) * direction > 0 ? 0 : 1) : -1;
      const row = body.insertRow();
      const title = element("th", label);
      title.scope = "row";
      row.append(title);
      raw.forEach((value, i) => {
        const cell = row.insertCell();
        cell.append(element("span", display[i]));
        if (known(value)) cell.title = String(value) + (unit || " " + companies[i].currency + " million");
        if (i === lead) {
          cell.classList.add("nv-pair-leads");
          cell.append(element("span", "Leads", "nv-pair-lead-label"));
        } else if (lead !== -1) cell.classList.add("nv-pair-trails");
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
        row.append(element("dt", label), amount, element("dd", formatted(ratio(value, geo.total, 100), "%")));
        list.append(row);
      }
      card.append(list, element("p", geo.basis, "nv-muted"), link("Geographic revenue filing ↗", geo.source));
      return card;
    }));
  }

  function draw() {
    const tickers = [left.value, right.value];
    if (previous.length && previous[1] !== right.value) {
      announcement.textContent = "Second company: " + right.selectedOptions[0].text;
    }
    previous = tickers;
    const companies = tickers.map(ticker => data.companies[ticker]);
    drawFinancials(companies, tickers);
    drawGeography(companies, tickers);
  }

  function setGroup(index) {
    const tickers = index === -1 ? Object.keys(data.companies) : data.groups[index];
    for (const select of [left, right]) select.replaceChildren(...tickers.map(ticker =>
      new Option(ticker + " · " + data.companies[ticker].name, ticker)));
    group.value = index;
    right.selectedIndex = 1;
    next.disabled = tickers.length < 3;
    draw();
  }

  document.querySelectorAll("[data-nv-peer-compare]").forEach(link => link.addEventListener("click", () => {
    requestedGroup = Number(link.dataset.nvPeerCompare) - 1;
    if (data) setGroup(requestedGroup);
  }));
  group.onchange = () => setGroup(Number(group.value));
  for (const [selected, other] of [[left, right], [right, left]]) {
    selected.onchange = () => {
      if (selected.value === other.value) {
        const prior = previous[selected === left ? 0 : 1];
        other.value = [...other.options].some(option => option.value === prior && prior !== selected.value)
          ? prior : [...other.options].find(option => option.value !== selected.value).value;
      }
      draw();
    };
  }
  next.onclick = () => {
    const options = right.options;
    let index = (right.selectedIndex + 1) % options.length;
    if (options[index].value === left.value) index = (index + 1) % options.length;
    right.selectedIndex = index;
    draw();
  };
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
    byId("result").hidden = false;
    status.hidden = true;
  }).catch(() => { status.textContent = "The comparison could not load. Download the exact figures to view the data and filing links."; });
})();
