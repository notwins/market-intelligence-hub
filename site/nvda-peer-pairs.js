(() => {
  "use strict";

  const root = document.getElementById("nv-peer-pair-comparison");
  if (!root) return;
  const byId = id => document.getElementById("nv-pair-" + id);
  const group = byId("group"), choices = byId("options");
  const summary = group.querySelector("summary"), menu = byId("group-menu"), more = byId("more");
  const precision = byId("precision"), geographyPeriod = byId("geo-period");
  const status = byId("status");
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
  const keyMetrics = new Set(["revenue", "netIncome", "assets", "liabilities"]);
  const logoPaths = {
    GOOGL: "company-logos/GOOG.webp",
    SKHY: "company-logos/000660.KS.webp",
    "005930": "company-logos/005930.KS.webp",
    HPE: "shares-beta3-logos/HPE.webp",
  };
  const allGroups = -1;
  let data, groupNames, primaryGroup = 0;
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
    const added = [...choices.querySelectorAll("input:checked")]
      .map(input => Number(input.value)).filter(index => index !== primaryGroup);
    const tickers = primaryGroup === allGroups ? Object.keys(data.companies) :
      [...new Set([primaryGroup, ...added].flatMap(index => data.groups[index]))];
    byId("count").textContent = added.length ? added.length + " added" : "";
    const companies = tickers.map(ticker => data.companies[ticker]);
    drawFinancials(companies, tickers);
    drawGeography(companies, tickers);
    status.hidden = true;
    byId("result").hidden = false;
  }

  function groupLabel(index) {
    const row = element("span", "", "nv-pair-group-choice");
    const name = index === allGroups ? "All " + Object.keys(data.companies).length + " companies" : groupNames[index];
    row.append(element("span", name));
    if (index === allGroups) return row;

    const logos = element("span", "", "mih-company-logos");
    for (const ticker of data.groups[index]) {
      const mark = element("span", "", "mih-company-logo");
      mark.title = data.companies[ticker].name;
      const img = element("img");
      img.alt = mark.title;
      img.width = img.height = 24;
      img.loading = "lazy";
      img.addEventListener("error", () => {
        mark.setAttribute("aria-label", mark.title);
        mark.setAttribute("role", "img");
        img.replaceWith(element("span", ticker, "mih-logo-fallback"));
      }, { once: true });
      img.src = "assets/" + (logoPaths[ticker] || "company-logos/" + ticker + ".webp");
      mark.append(img);
      logos.append(mark);
    }
    row.append(logos);
    return row;
  }

  function setGroup(index) {
    primaryGroup = index;
    byId("current").replaceChildren(groupLabel(index));
    for (const option of menu.children) {
      option.setAttribute("aria-current", String(Number(option.value) === index));
    }
    for (const label of choices.children) {
      label.hidden = Number(label.firstElementChild.value) === index;
    }
    more.hidden = index === allGroups;
    if (more.hidden) more.open = false;
    draw();
  }

  function mountGroups() {
    groupNames = data.groups.map((_, index) => {
      const number = index + 1;
      const heading = document.querySelector("#nv-peer-report-group-" + number + " .nv-alt-band-head h4");
      return number + " · " + heading.textContent.replace(/\s*[↗↓]\s*$/, "").trim();
    });
    const indexes = data.groups.map((_, index) => index);
    menu.replaceChildren(...[...indexes, allGroups].map(index => {
      const option = element("button");
      option.type = "button";
      option.value = index;
      option.append(groupLabel(index));
      option.addEventListener("click", () => {
        setGroup(index);
        group.open = false;
        summary.focus();
      });
      return option;
    }));
    choices.replaceChildren(...indexes.map(index => {
      const label = element("label", "", "nv-pair-extra-group");
      const input = element("input");
      input.type = "checkbox";
      input.value = index;
      label.append(input, groupLabel(index));
      return label;
    }));
    setGroup(primaryGroup);
  }

  document.querySelectorAll("[data-nv-peer-compare]").forEach(link => link.addEventListener("click", () => {
    primaryGroup = Number(link.dataset.nvPeerCompare) - 1;
    if (data) setGroup(primaryGroup);
  }));
  group.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !group.open) return;
    event.preventDefault();
    group.open = false;
    summary.focus();
  });
  document.addEventListener("click", event => {
    if (!group.contains(event.target)) group.open = false;
  });
  group.addEventListener("focusout", event => {
    if (event.relatedTarget && !group.contains(event.relatedTarget)) group.open = false;
  });
  choices.onchange = draw;
  precision.onchange = geographyPeriod.onchange = draw;

  fetch(root.querySelector("[download]").href).then(response => {
    if (!response.ok) throw new Error("Filing comparison data unavailable");
    return response.json();
  }).then(result => {
    data = result;
    mountGroups();
    root.querySelector(".nv-pair-controls").hidden = false;
  }).catch(() => { status.textContent = "The comparison could not load. Download the exact figures to view the data and filing links."; });
})();
