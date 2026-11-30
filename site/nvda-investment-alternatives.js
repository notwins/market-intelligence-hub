(() => {
  "use strict";

  const section = document.getElementById("investment-alternatives");
  if (!section) return;

  const status = document.getElementById("nv-alt-status");
  const cards = document.getElementById("nv-alt-cards");
  const benchmarkData = document.getElementById("nv-alt-benchmark-data");
  const dataLink = section.querySelector("a[download]");
  const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const share = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
  const preciseShare = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

  function el(tag, label, className) {
    const node = document.createElement(tag);
    if (label) node.textContent = label;
    if (className) node.className = className;
    return node;
  }

  function link(label, href) {
    const anchor = el("a", label);
    anchor.href = href;
    if (anchor.origin !== location.origin) {
      anchor.target = "_blank";
      anchor.rel = "noopener";
    }
    return anchor;
  }

  function cash(company, amount) {
    return company.currency + " " + number.format(amount / 1000) + "B";
  }

  function fcf(company) {
    return company.amounts.operatingCashFlow - company.amounts.cashCapex;
  }

  function metrics(company) {
    const { revenue, operatingIncome } = company.amounts;
    const list = el("dl", "", "nv-alt-metrics");
    for (const [label, value] of [
      ["Revenue", cash(company, revenue)],
      ["Operating margin", share.format(operatingIncome / revenue)],
      ["Free cash flow margin", share.format(fcf(company) / revenue)],
    ]) {
      const tile = el("div");
      tile.append(el("dt", label), el("dd", value));
      list.append(tile);
    }
    return list;
  }

  function fiscalEnd(company) {
    const period = el("time", date.format(new Date(company.fiscalEnd)));
    period.dateTime = company.fiscalEnd;
    return period;
  }

  function geography(company) {
    const block = el("div", "", "nv-alt-geography");
    block.append(el("p", company.geographyBasis + ".", "nv-alt-basis"));
    const list = el("dl", "", "nv-alt-geo-list");
    for (const [label, value] of Object.entries(company.geography)) {
      const ratio = value / company.amounts.revenue;
      const country = el("div");
      country.append(el("dt", label), el("dd", preciseShare.format(ratio)));
      list.append(country);
    }
    block.append(list, link("Geography disclosure ↗", company.geographySource));
    return block;
  }

  function financials(company, benchmark, ticker) {
    const container = el("div", "", "nv-alt-comparison");
    const table = el("table", "", "nv-alt-table");
    table.append(el("caption", "Annual amounts in billions of reporting currency"));
    const header = table.createTHead().insertRow();
    for (const label of ["Measure", ticker + " · " + company.currency, "NVDA · " + benchmark.currency]) {
      const cell = el("th", label);
      cell.scope = "col";
      header.append(cell);
    }
    const body = table.createTBody();
    const moneyLine = field => item => number.format(item.amounts[field] / 1000);
    const margin = field => item => share.format(item.amounts[field] / item.amounts.revenue);
    const rows = [
      ["Fiscal year ended", fiscalEnd],
      ["Revenue", moneyLine("revenue")],
      ["Gross margin", margin("grossProfit")],
      ["Operating margin", margin("operatingIncome")],
      ["Operating cash flow", moneyLine("operatingCashFlow")],
      ["Cash capital spending", moneyLine("cashCapex")],
      ["Free cash flow", item => number.format(fcf(item) / 1000)],
      ["Free cash flow margin", item => share.format(fcf(item) / item.amounts.revenue)],
      ["Total assets", moneyLine("assets")],
      ["Total liabilities", moneyLine("liabilities")],
      ["Liabilities / assets", item => share.format(item.amounts.liabilities / item.amounts.assets)],
    ];
    for (const [label, value] of rows) {
      const row = body.insertRow();
      const heading = el("th", label);
      heading.scope = "row";
      row.append(heading);
      for (const item of [company, benchmark]) row.insertCell().append(value(item));
    }
    container.append(table);
    return container;
  }

  function card(ticker, company, benchmark) {
    const article = el("article", "", "nv-alt-card");
    article.id = "alternative-" + ticker.toLowerCase();
    const header = el("header", "", "nv-alt-card-head");
    const logo = el("img");
    logo.src = "assets/company-logos/" + company.logo + ".webp";
    logo.alt = "";
    logo.width = 42;
    logo.height = 42;
    logo.loading = "lazy";
    const title = el("div");
    title.append(el("h4", company.name + " · " + ticker), el("p", company.sector));
    header.append(logo, title);

    const reasons = el("dl", "", "nv-alt-reasons");
    reasons.append(
      el("dt", "Why consider it"), el("dd", company.caseFor),
      el("dt", "Trade-off against NVIDIA"), el("dd", company.tradeoff),
    );
    const details = el("details", "", "nv-alt-details");
    details.append(el("summary", "Financials vs NVIDIA and country revenue"), financials(company, benchmark, ticker));
    details.append(el("h5", "Revenue by country or region"), geography(company));
    const sources = el("p", "", "nv-alt-links");
    sources.append(link(company.form + " annual filing ↗", company.filing));
    if (company.beta3PeerId) {
      const query = new URLSearchParams({ ticker: "NVDA US", peers: company.beta3PeerId });
      sources.append(link("NVIDIA vs " + ticker + " in BETA 3 ↗", "stocks-beta3.html?" + query + "#comparison"));
    }
    if (company.financingSource) sources.append(link("Financing disclosure ↗", company.financingSource));
    if (company.businessSource) sources.append(link("TPU and cloud update ↗", company.businessSource));
    article.append(header, metrics(company), reasons, details, sources);
    return article;
  }

  function openLinkedCard() {
    const hash = location.hash;
    if (!/^#alternative-[a-z]+$/.test(hash)) return;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    target.querySelector("details").open = true;
    target.scrollIntoView({ block: "start" });
  }

  async function render() {
    try {
      const response = await fetch(dataLink.href);
      if (!response.ok) throw new Error("Filing comparison data unavailable");
      const { companies: { NVDA: benchmark, ...alternatives } } = await response.json();
      const reference = el("p", "NVIDIA fiscal year ended ", "nv-alt-basis");
      reference.append(fiscalEnd(benchmark), " · ", link("10-K ↗", benchmark.filing));
      const locations = el("details", "", "nv-alt-details");
      locations.append(el("summary", "NVIDIA revenue by country or region"), geography(benchmark));
      benchmarkData.append(reference, metrics(benchmark), locations);
      cards.replaceChildren(...Object.entries(alternatives).map(([ticker, company]) => card(ticker, company, benchmark)));
      status.hidden = true;
      openLinkedCard();
    } catch (error) {
      status.textContent = "The cards could not load. Open the linked JSON for the figures and filing URLs.";
      console.error(error);
    }
  }

  window.addEventListener("hashchange", openLinkedCard);
  render();
})();
