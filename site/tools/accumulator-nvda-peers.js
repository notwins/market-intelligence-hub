(() => {
  "use strict";
  const model = window.NvdaPeerFinancials;
  const income = "Income statement", balance = "Balance sheet", cash = "Cash flow", ratios = "Ratios and growth";
  const finite = Number.isFinite;
  const compare = (label, unit, value, category) => ({ label, unit, value, category });
  const native = (context, group, field) => context.read(model.nativeKey(group, field));
  const amount = (group, field, category, label = field) =>
    compare(label, "money", context => context.usd(group, field), category);
  const ratio = (label, field, unit = "%") =>
    compare(label, unit, context => context.ratio(field), "lead");
  const rows = [
    ["Key ratios", [
      compare("Share of selected peer revenue", "%", (context, total) => {
        const revenue = context.usd(income, "Revenue");
        return total > 0 && finite(revenue) ? 100 * revenue / total : null;
      }, "scale"),
      compare("Revenue growth YoY", "%", context => context.read("YoY / Revenue growth (%)"), "lead"),
      ratio("Gross margin", "Gross margin %"),
      ratio("Operating margin", "Operating margin %"),
      ratio("Net margin", "Net margin %"),
      ratio("Return on ending equity", "Return on ending equity %"),
      ratio("Free cash flow margin", "Free cash flow margin %"),
      ratio("Current ratio", "Current ratio", "×"),
      compare("Liabilities / assets", "%", context => {
        const debt = native(context, balance, "Total liabilities");
        const assets = native(context, balance, "Total assets");
        return finite(debt) && assets > 0 ? 100 * debt / assets : null;
      }, "lower")
    ]],
    [income, [
      amount(income, "Revenue", "scale"),
      compare("Prior-year revenue", "money", context => {
        const current = context.usd(income, "Revenue");
        const change = context.read("YoY / Revenue change (USD million)");
        return finite(current) && finite(change) ? current - change / 1000 : null;
      }),
      amount(income, "Gross profit", "scale"),
      amount(income, "Operating income", "scale"), amount(income, "Net income to parent", "scale", "Net income")
    ]],
    [balance, [
      amount(balance, "Cash and cash equivalents", "scale", "Cash and equivalents"),
      amount(balance, "Total current assets", "scale", "Current assets"),
      amount(balance, "Total current liabilities", null, "Current liabilities"),
      amount(balance, "Total assets", "scale"), amount(balance, "Total liabilities"), amount(balance, "Total equity", "scale")
    ]],
    ["Cash flow statement", [
      amount(cash, "Operating cash flow", "scale"), amount(cash, "Investing cash flow"), amount(cash, "Financing cash flow"),
      amount(cash, "Capital expenditures", null, "Cash capex"), amount(ratios, "Free cash flow", "scale")
    ]]
  ];

  const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const number = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
  const printDate = value => value ? date.format(new Date(value + "T00:00:00Z")) : "—";
  const currency = value => {
    const inMillions = value !== 0 && Math.abs(value) < 0.01;
    return (value < 0 ? "−$" : "$") + number.format(Math.abs(value) * (inMillions ? 1000 : 1)) + (inMillions ? "M" : "B");
  };
  const format = (value, unit) => finite(value) ? (unit === "money" ? currency(value) : number.format(value) + unit) : "—";

  function element(tag, text, className) {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function sourceLink(url, text) {
    const href = model.safeUrl(url);
    if (!href) return null;
    const link = element("a", text);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }

  function logo(company, logos) {
    const file = logos.get(company.ticker) || logos.get(company.symbol);
    if (!file) return null;
    const image = element("img");
    image.src = new URL("assets/company-logos/" + encodeURIComponent(file), model.site);
    image.width = image.height = 22;
    image.alt = "";
    image.loading = "lazy";
    image.addEventListener("error", () => image.remove(), { once: true });
    return image;
  }

  async function mount(panel) {
    const loading = element("p", "Loading public financials…");
    panel.replaceChildren(loading);
    let data, logos;
    try {
      [data, logos] = await Promise.all([model.load(), model.loadLogos().catch(() => new Map())]);
    } catch {
      const retry = element("button", "Retry financials");
      retry.type = "button";
      retry.addEventListener("click", () => mount(panel));
      panel.replaceChildren(element("p", "The public financial comparison could not load."), retry);
      return;
    }

    const byTicker = new Map(data.companies.map((company, index) => [company.ticker, { ...company, index }]));
    const selected = new Set(model.peerTickers);
    const period = element("select");
    const addPeer = element("select");
    const reset = element("button", "Reset 10-company set");
    reset.type = "button";
    const label = (name, select) => {
      const item = element("label", name);
      item.append(select);
      return item;
    };
    const controls = element("div", "", "nvda-peer-controls");
    controls.append(label("Reporting basis", period), label("Add company", addPeer), reset);
    const chips = element("div", "", "nvda-peer-chips");
    const status = element("p", "", "nvda-peer-status");
    status.setAttribute("role", "status");
    const leads = element("p", "", "nvda-peer-leads");
    const output = element("div", "", "nvda-peer-tables");
    const notes = element("details");
    notes.append(element("summary", "Comparison method"), element("p",
      "Quarter and year views use each issuer’s own reporting dates. Revenue share uses the sum of available company-wide revenues. Return on ending equity uses income divided by closing equity where positive. Cash flow margin uses operating cash flow less cash capex, divided by revenue. USD amounts use the filing dataset’s period-average FX for flows and period-end FX for balances where needed. Rankings use available figures, with lower liabilities relative to assets ranked first. Balance-sheet and cash-flow amounts marked Largest indicate scale."));
    panel.replaceChildren(controls, chips, status, leads, output, notes);

    const allPeriods = Object.keys(data.periods);
    const recent = allPeriods.filter(key => key.startsWith("Quarterly ")).sort().slice(-4).reverse();
    const interim = allPeriods.filter(key => key.startsWith("Half-year ")).sort().at(-1);
    const periods = [["Latest quarterly", "Latest quarter by issuer"], ["Latest annual", "Latest fiscal year by issuer"],
      ...recent.map(key => [key, key.replace("Quarterly ", "Quarter · ")])];
    if (interim) periods.push([interim, interim.replace("Half-year ", "Half-year · ")]);
    for (const [key, title] of periods) period.add(new Option(title, key));

    function draw() {
      const basis = period.value;
      const companies = ["NVDA", ...selected].map(ticker => byTicker.get(ticker)).filter(Boolean);
      const contexts = companies.map(company => ({
        read: name => model.read(data, basis, name, company.index),
        ratio: name => model.readRatio(data, basis, name, company.index),
        usd: (group, name) => model.usd(data, basis, name, group, company.index)
      }));
      const coverage = contexts.filter(context => context.read("Period ending")).length;
      const total = contexts.reduce((sum, context) => sum + (context.usd(income, "Revenue") ?? 0), 0);
      const open = [...output.children].map(section => section.open);
      const wins = [];
      addPeer.replaceChildren(new Option(selected.size >= 9 ? "Remove a peer to add another" : "Choose a peer…", ""));
      addPeer.disabled = selected.size >= 9;
      for (const company of [...byTicker.values()].sort((a, b) => a.name.localeCompare(b.name))) {
        if (company.ticker !== "NVDA" && !selected.has(company.ticker)) {
          addPeer.add(new Option(company.name + " · " + company.ticker, company.ticker));
        }
      }
      chips.replaceChildren(...companies.slice(1).map(company => {
        const button = element("button", company.ticker + " ×");
        const mark = logo(company, logos);
        if (mark) button.prepend(mark);
        button.type = "button";
        button.setAttribute("aria-label", "Remove " + company.name);
        button.addEventListener("click", () => { selected.delete(company.ticker); draw(); addPeer.focus(); });
        return button;
      }));
      status.textContent = (data.reviewedOn ? "Chip-design filings reviewed " + printDate(data.reviewedOn)
        : "December filing update unavailable · archive dated " + printDate(data.asOf)) +
        " · " + coverage + " of " + companies.length + " companies with filings for this view · USD billions, small values in millions.";
      if (selected.has("06082") && !model.read(data, basis, "Period ending", byTicker.get("06082").index) && interim) {
        const button = element("button", "View Biren’s half-year filing", "nvda-peer-inline");
        button.type = "button";
        button.addEventListener("click", () => { period.value = interim; draw(); period.focus(); });
        status.append(" ", button);
      }
      output.replaceChildren(...rows.map(([title, metrics], sectionIndex) => {
        const section = element("details", "", "nvda-peer-statement");
        section.open = open[sectionIndex] ?? true;
        const scroll = element("div", "", "nvda-peer-scroll");
        scroll.setAttribute("role", "region");
        scroll.setAttribute("aria-label", title + " comparison table");
        scroll.tabIndex = 0;
        const table = element("table");
        table.style.setProperty("--nvda-peer-columns", companies.length);
        const headings = table.createTHead().insertRow();
        const metricHeading = element("th", "Metric");
        metricHeading.scope = "col";
        headings.append(metricHeading);
        companies.forEach((company, index) => {
          const cell = element("th");
          cell.scope = "col";
          if (!index) cell.className = "nvda-peer-nvidia";
          const mark = logo(company, logos);
          const name = element("span", company.ticker, "nvda-peer-ticker");
          if (mark) name.prepend(mark);
          const context = contexts[index];
          const end = context.read("Period ending");
          const filing = sourceLink(context.read("Source document"), printDate(end));
          cell.append(name, element("small", company.name), filing || element("small", end ? printDate(end) : "No filing"));
          const cashSource = sectionIndex === 3 ? sourceLink(context.read("Quarter cash flow source"), "Quarter cash flows") : null;
          if (cashSource) cell.append(cashSource);
          headings.append(cell);
        });
        const body = table.createTBody();
        for (const metric of metrics) {
          const tr = body.insertRow();
          const heading = element("th", metric.label);
          heading.scope = "row";
          tr.append(heading);
          const values = contexts.map(context => metric.value(context, total));
          const rank = metric.category && model.leadership(values[0], values.slice(1), metric.category === "lower" ? -1 : 1);
          values.forEach((value, index) => {
            const cell = tr.insertCell();
            cell.textContent = format(value, metric.unit);
            if (finite(value)) cell.dataset.value = String(value);
            if (value < 0) cell.classList.add("nvda-peer-negative");
            if (!index) cell.classList.add("nvda-peer-nvidia");
            if (!index && rank?.best) {
              const badge = rank.tied ? "Tied #1" : metric.category === "scale" ? "Largest" : "Leads";
              cell.classList.add("nvda-peer-leader");
              cell.append(element("small", badge, "nvda-peer-leader-label"));
              cell.title = "Rank 1 of " + rank.count + " with data";
              if (sectionIndex === 0 && metric.category !== "scale" && !rank.tied) {
                wins.push(metric.label + " by " + number.format(rank.gap) + (metric.unit === "%" ? " pp" : "×"));
              }
            }
          });
        }
        scroll.append(table);
        section.append(element("summary", title), scroll);
        return section;
      }));
      leads.textContent = wins.length ? "NVIDIA leads selected peers on " + wins.join(" · ") : "";
      leads.hidden = !wins.length;
    }

    period.addEventListener("change", draw);
    addPeer.addEventListener("change", () => {
      if (addPeer.value && selected.size < 9) selected.add(addPeer.value);
      draw();
    });
    reset.addEventListener("click", () => {
      selected.clear();
      model.peerTickers.forEach(ticker => selected.add(ticker));
      draw();
    });
    draw();
  }

  window.AccumulatorNvdaPeers = { mount };
})();
