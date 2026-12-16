(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const source = byId("apple-data");
  if (!source) {
    window.ShareHistoryStamps?.price();
    window.ShareHistoryStamps?.filing();
    byId("load-error").hidden = false;
    return;
  }

  const data = JSON.parse(source.textContent);
  const chart = window.NvidiaCharts;
  const colors = ["#5546b5", "#226d9a", "#9e4e7f", "#876225", "#467880", "#745966", "#547536", "#243256", "#8d5d3f"];
  const last = values => values.at(-1);
  const isNum = Number.isFinite;
  const numeric = (value, digits = 0) => isNum(value) ? value.toLocaleString("en-US", {maximumFractionDigits: digits}) : "—";
  const cash = (value, digits = 2) => isNum(value) ? (value < 0 ? "−" : "") + "$" + Math.abs(value).toLocaleString("en-US", {minimumFractionDigits: digits, maximumFractionDigits: digits}) : "—";
  const amount = value => isNum(value) ? (value < 0 ? "−" : "") + "$" + numeric(Math.abs(value) / 1e9, 1) + "B" : "—";
  const percentage = value => isNum(value) ? numeric(value, 1) + "%" : "—";
  const multiple = value => isNum(value) ? numeric(value, 2) + "×" : "—";
  const esc = value => String(value ?? "—").replace(/[&<>"']/g, character => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[character]);
  const text = (id, value) => { byId(id).textContent = value; };
  const link = (url, label) => url && /^https:\/\//i.test(url)
    ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + '</a>' : "";

  function options(select, entries, current) {
    select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
    if (entries.some(([value]) => String(value) === String(current))) select.value = current;
  }

  function table(id, headers, rows) {
    const area = byId(id);
    area.tabIndex = 0;
    area.setAttribute("role", "region");
    area.setAttribute("aria-label", ({ "financial-table": "Financial chart data", "statement-lines": "Statement lines",
      "market-table": "Market chart data", "peer-table": "Peer statement comparison", "credit-table": "Liquidity figures",
      "filing-table": "Filing archive", "research-table": "Research data",
      "research-dates": "Dated research figures", "audit-summary": "Source checks",
      "maturity-table": "Term debt principal by fiscal year" })[id] ?? "Data table");
    area.innerHTML = '<table><thead><tr>' + headers.map(header => '<th scope="col">' + esc(header) + '</th>').join("")
      + '</tr></thead><tbody>' + rows.map(({cells, highlight}) => '<tr' + (highlight ? ' class="apple-row"' : "")
      + '><th scope="row">' + cells[0] + '</th>' + cells.slice(1).map(cell => "<td>" + cell + "</td>").join("") + "</tr>").join("")
      + '</tbody></table>';
  }

  function metrics(id, cards) {
    byId(id).innerHTML = cards.map(([label, value, note]) => '<article><span>' + esc(label) + '</span><strong>' + esc(value)
      + '</strong>' + (note ? '<small>' + esc(note) + '</small>' : '') + '</article>').join("");
  }

  function plot(id, title, points, labels, format, controls = {}) {
    chart.render(byId(id), {
      title,
      dates: points.map(point => point.date),
      axisLabels: points.map(point => point.axis ?? chart.date(point.date, true)),
      selectionLabels: points.map(point => point.label ?? chart.date(point.date)),
      series: labels.map((label, index) => ({ label, color: colors[index], values: points.map(point => point.values[index]) })),
      axis: format,
      format,
      ...controls,
    });
  }

  function pointTable(id, points, labels, format, select) {
    table(id, ["Period", ...labels], points.map((point, index) => ({
      cells: [select ? '<button type="button" data-point="' + index + '">' + esc(point.label || chart.date(point.date)) + '</button>'
        : esc(point.label || chart.date(point.date)), ...point.values.map(value => esc(format(value)))]
    })).reverse());
    byId(id).onclick = select ? event => {
      const button = event.target.closest("[data-point]");
      if (button) chart.select(byId(select), Number(button.dataset.point));
    } : null;
  }

  function value(report, ...names) {
    if (!report) return null;
    const row = names.map(name => report.rows.find(row => name instanceof RegExp ? name.test(row[1]) : name === row[1]))
      .find(row => isNum(row?.[2]));
    return row?.[2] ?? null;
  }

  const findPeriod = (collection, type, end) => collection?.[type]?.find(period => period.end === end);
  const revenueLabels = ["Revenue", "Total revenue", "Total revenues", "Total net revenue", "Total net sales"];
  function financials(collection, end) {
    const income = findPeriod(collection, "income", end);
    const balance = findPeriod(collection, "balance", end);
    const flows = findPeriod(collection, "cash", end);
    const revenue = value(income, ...revenueLabels);
    const gross = value(income, "Gross profit", "Gross margin", "Total gross margin");
    const operating = value(income, "Operating income", "Income from operations");
    const net = value(income, "Net income to parent", "Net income");
    const ocf = value(flows, "Operating cash flow", "Net cash from operations", "Change in cash from operating activities",
      /^(?:Net )?Cash (?:generated by|provided by|used in) (?:\(used in\) )?operating activities$/i);
    const capex = value(flows, "Capital expenditures", "Additions to property and equipment",
      "Purchases related to property and equipment and intangible assets",
      "Capital expenditures and capitalized software development costs", "Purchases of property and equipment",
      /Payments for acquisition of property, plant and equipment/i);
    const fcf = isNum(ocf) && isNum(capex) ? ocf - Math.abs(capex) : null;
    const abs = number => isNum(number) ? Math.abs(number) : null;
    const margin = number => isNum(number) && revenue > 0 ? number / revenue * 100 : null;
    return { revenue, gross, operating, net, ocf, fcf, capex: abs(capex),
      eps: value(income, "Diluted EPS", "Diluted earnings per share",
        /^(?:earnings per share|net income per share).*diluted/i),
      grossMargin: margin(gross), opMargin: margin(operating), netMargin: margin(net), fcfMargin: margin(fcf),
      assets: value(balance, "Total assets"), liabilities: value(balance, "Total liabilities"),
      equity: value(balance, "Total equity", "Parent shareholders' equity"),
      shares: value(balance, "Common shares outstanding"),
      dividends: abs(value(flows, "Cash dividends paid", /Payments for dividends/i)),
      buybacks: abs(value(flows, "Share repurchases", "Repurchases of common stock")) };
  }

  const periods = data.statements;
  const mostRecent = periods.annual.income[0];
  window.ShareHistoryStamps?.filing(mostRecent);
  const annual = financials(periods.annual, mostRecent.end);
  const previous = financials(periods.annual, periods.annual.income[1].end);
  const quarter = periods.quarterly.income[0];
  const latestQuarter = financials(periods.quarterly, quarter.end);
  const latestFacts = data.facts.annual[mostRecent.end];
  metrics("latest-metrics", [
    ["Fiscal 2026 revenue", amount(annual.revenue), percentage((annual.revenue / previous.revenue - 1) * 100) + " year over year"],
    ["September-quarter revenue", amount(latestQuarter.revenue), quarter.label + " · " + chart.date(quarter.end)],
    ["Gross margin", percentage(annual.grossMargin), "Fiscal 2026"],
    ["Free cash flow", amount(annual.fcf), "Operating cash flow less capital expenditures"],
  ]);

  const productLabels = ["iPhone", "Mac", "iPad", "Wearables, Home and Accessories", "Services"];
  const regionLabels = ["Americas", "Europe", "Greater China", "Japan", "Rest of Asia Pacific"];
  const financeViews = {
    income: {title:"Sales and profit", labels:["Revenue","Operating income","Net income"], keys:["revenue","operating","net"]},
    products: {title:"Product and Services mix", labels:productLabels, facts:"products"},
    regions: {title:"Revenue by geography", labels:regionLabels, facts:"regions"},
    margins: {title:"Margins", labels:["Gross margin","Operating margin","Net margin"], keys:["grossMargin","opMargin","netMargin"], format:percentage},
    balance: {title:"Balance sheet", labels:["Assets","Liabilities","Equity"], keys:["assets","liabilities","equity"]},
    cash: {title:"Cash flow", labels:["Operating cash flow","Capital expenditures","Free cash flow"], keys:["ocf","capex","fcf"]},
    capital: {title:"Capital returns", labels:["Cash dividends","Share repurchases"], keys:["dividends","buybacks"]},
  };
  let selectedEnd = mostRecent.end;

  function renderFinancial() {
    const frequency = byId("financial-frequency").value;
    const collection = periods[frequency];
    const view = financeViews[byId("financial-view").value];
    const points = [...collection.income].reverse().map(period => {
      const record = view.facts ? data.facts[frequency][period.end]?.[view.facts] ?? {} : financials(collection, period.end);
      return {date:period.end, label:period.label + " · " + chart.date(period.end),
        axis:frequency === "annual" ? period.label.replace("FY ", "FY") : chart.date(period.end, true),
        values:(view.keys ?? view.labels).map(key => record[key] ?? null)};
    });
    const format = view.format ?? amount;
    text("financial-title", view.title);
    text("financial-note", (view.format ? "Percent of revenue" : "USD billions") + (view.facts ? " · SEC filing disclosures. Gaps indicate unavailable breakdowns." + (view.facts === "products" ? " Early filings call wearables and accessories Other Products." : "") : " · SEC filing data."));
    const chosen = points.findIndex(point => point.date === selectedEnd);
    plot("financial-chart", view.title, points, view.labels, format, {zero:true,
      active: chosen >= 0 && points[chosen].values.some(isNum) ? chosen : undefined,
      onSelect: index => { selectedEnd = points[index].date; renderStatement(); }});
    pointTable("financial-table", points, view.labels, format, "financial-chart");
  }

  function renderStatement() {
    const frequency = byId("financial-frequency").value;
    const kind = byId("statement-kind").value;
    const select = byId("statement-period");
    const filing = findPeriod(periods[frequency], kind, selectedEnd);
    const all = periods[frequency][kind];
    options(select, all.map(period => [period.end, period.label]), filing?.end ?? all[0]?.end);
    select.dataset.source = "filing";
    const record = findPeriod(periods[frequency], kind, select.value);
    byId("statement-note").innerHTML = esc(record.label + " · " + chart.date(record.end) + " · " + record.basis)
      + " · " + link(record.url, record.form + " filed " + chart.date(record.filed))
      + (record.published ? " · " + link(record.published.url + "#page=1", "Reported EPS and shares, p. 1") : "")
      + (kind === "cash" && record.label.startsWith("Q4") ? " · Fiscal-year cash flows less the first nine months." : "");
    table("statement-lines", ["Line item", "Amount", "Unit"], record.rows.map(([group, label, number, unit]) => ({
      cells: [esc(label) + (group ? "<small>" + esc(group) + "</small>" : ""), esc(numeric(number, unit.includes("share") ? 2 : 0)), esc(unit)]
    })));
  }

  byId("financial-frequency").addEventListener("change", renderFinancial);
  byId("financial-view").addEventListener("change", renderFinancial);
  for (const id of ["statement-kind","statement-source"]) byId(id).addEventListener("change", renderStatement);
  byId("statement-period").addEventListener("change", () => {
    selectedEnd = byId("statement-period").value;
    renderFinancial();
  });
  document.querySelectorAll("[data-fin-link]").forEach(anchor => anchor.addEventListener("click", () => {
    byId("financial-view").value = anchor.dataset.finLink;
    renderFinancial();
  }));
  renderFinancial();

  const marketSelect = byId("market-view");
  options(marketSelect,[["return","Total shareholder return"],["eps","Annual diluted EPS"],["dividend","Annual dividends declared"]],"return");
  function renderMarket() {
    const mode = marketSelect.value;
    const title = marketSelect.selectedOptions[0].textContent;
    const isReturn = mode === "return";
    const names = isReturn ? data.totalReturn.names : [title];
    const points = isReturn ? data.totalReturn.periods.map((date,index) => ({
      date,axis:"Sep " + date.slice(0,4),label:"September " + date.slice(0,4),values:data.totalReturn.values.map(row => row[index])
    })) : [...periods.annual.income].reverse().map(period => {
      const fact = data.facts.annual[period.end];
      const factor = data.splits.filter(split => split.date > period.end).reduce((n,split) => n * split.factor,1);
      const value = mode === "eps" ? fact?.eps : fact?.dps;
      return {date:period.end,axis:period.label,values:[isNum(value) ? value / factor : null]};
    });
    text("market-title",title);
    byId("market-note").innerHTML = isReturn
      ? "Value of $100 invested at the close on 24 September 2021; dividends reinvested. Rounded annual September observations. " + link(data.totalReturn.source,"Apple 10-K, Item 5, p. 23")
      : "Reported fiscal-year per-share figures adjusted for Apple’s 4-for-1 2020 split where the reported values are on the older share basis.";
    plot("market-chart",title,points,names,cash,{marketStyle:true});
    pointTable("market-table",points,names,cash,"market-chart");
  }
  text("split-note","Apple’s 4-for-1 split took effect in August 2020.");
  marketSelect.addEventListener("change",renderMarket);
  renderMarket();

  const peers = Object.entries(data.peers);
  const yearSelect = byId("peer-year");
  const frequencySelect = byId("peer-frequency");
  const currencyAmount = (value,currency) => !isNum(value) ? "—"
    : currency === "USD" ? amount(value) : numeric(value / 1e9,1) + "B " + currency;
  const peerSort = byId("peer-sort");
  const periodKey = (day, frequency) => frequency === "annual" ? day.slice(0,4)
    : day.slice(0,4) + " Q" + Math.ceil(Number(day.slice(5,7)) / 3);
  const priorFiscalYear = period => period.label.replace(/\d{4}/, year => Number(year) - 1);
  function peerPeriods() {
    const frequency = frequencySelect.value;
    const keys = [...new Set(peers.flatMap(([,peer]) => peer[frequency].income.map(row => periodKey(row.end,frequency))))].sort().reverse();
    options(yearSelect,[["latest","Latest available"],...keys.map(key => [key,key])],"latest");
  }

  function renderPeers() {
    const period = yearSelect.value;
    const frequency = frequencySelect.value;
    const sortKey = peerSort.value;
    const isRatio = sortKey.endsWith("Margin") || sortKey === "growth";
    const rows = peers.map(([ticker,peer]) => {
      const records = peer[frequency].income;
      const record = period === "latest" ? records[0] : records.find(row => periodKey(row.end,frequency) === period);
      const currency = record?.rows.find(row => revenueLabels.includes(row[1]))?.[3] || "";
      const readings = financials(peer[frequency],record?.end);
      const prior = record ? records.find(row => row.label === priorFiscalYear(record)) : null;
      const samePeriodRevenue = record?.priorRevenue ?? value(prior,...revenueLabels);
      readings.growth = isNum(readings.revenue) && samePeriodRevenue > 0 ? (readings.revenue / samePeriodRevenue - 1) * 100 : null;
      const fx = currency === "KRW" ? data.fx?.[frequency + "." + record.end] : null;
      const usd = (value,key) => !isNum(value) ? null : currency === "USD" ? value
        : fx ? value / (key === "assets" ? fx.spot : fx.average) : null;
      return {ticker,peer,record,currency,readings,usd,fx,score:isRatio ? readings[sortKey] : usd(readings[sortKey],sortKey)};
    }).sort((a,b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
    let rank = 0;
    const title = frequency === "annual" ? "Annual statement comparison" : "Quarterly statement comparison";
    text("peer-title",title);

    text("peer-note",(period === "latest" ? "Latest published period per company" : "Fiscal periods ending in " + period) + " · ranked by " +
      peerSort.selectedOptions[0].textContent.toLowerCase() + (isRatio ? ". Ratios use reported values." : " in USD.") +
      " Amounts in billions. FCF = operating cash flow less capital expenditures.");
    const won = rows.find(row => row.fx)?.fx;
    byId("peer-fx").innerHTML = won ? esc("Samsung FX · average " + numeric(won.average,2) +
      " KRW/USD for flows · " + numeric(won.spot,2) + " on " + chart.date(won.spotDate) + " for assets. ") + link(data.fxSource,"FRED DEXKOUS") : "FX rates are shown when a selected KRW period has full source coverage.";
    const qcomNote = rows.find(row => row.ticker === "QCOM")?.record?.notice;
    byId("peer-valuation-note").innerHTML = qcomNote ? esc(qcomNote.text) + " " + link(qcomNote.url,"Qualcomm results") : "";
    const header = ["Company","Rank","Fiscal end / source","Revenue","YoY","Op. margin","Net income","Net margin","Op. cash flow","Capex","FCF / margin","Assets","Diluted EPS"];
    table("peer-table",header,rows.map(({ticker,peer,record,currency,readings,usd,score}) => {
      const money = key => {
        const original = readings[key];
        if (currency === "USD" || !isNum(original)) return esc(amount(original));
        return esc(amount(usd(original,key))) + "<small>" + esc(currencyAmount(original,currency)) + "</small>";
      };
      const source = record?.published ?? record;
      const dates = record ? (link(source.url,chart.date(record.end)) || esc(chart.date(record.end))) + "<small>" +
        esc((source.form || "Source") + " · " + chart.date(source.filed)) + "</small>" : "—";
      const cells = [esc(peer.name) + "<small>" + esc(ticker + " · " + peer.listing) + "</small><small>" + esc(peer.role) + "</small>",
        isNum(score) ? ++rank : "—",dates,money("revenue"),percentage(readings.growth),percentage(readings.opMargin),
        money("net"),percentage(readings.netMargin),money("ocf"),money("capex"),
        money("fcf") + (isNum(readings.fcfMargin) ? "<small>" + percentage(readings.fcfMargin) + "</small>" : ""),money("assets"),
        !isNum(readings.eps) ? "—" : esc(currency === "USD" ? cash(readings.eps) : numeric(readings.eps,2) + " " + currency)];
      return {highlight:ticker === "AAPL",cells};
    }));
  }
  frequencySelect.addEventListener("change",() => { peerPeriods(); renderPeers(); });
  yearSelect.addEventListener("change", renderPeers);
  peerSort.addEventListener("change", renderPeers);
  peerPeriods();
  renderPeers();

  const liquidity = latestFacts.cash + latestFacts.currentSecurities + latestFacts.longSecurities;
  const debt = latestFacts.commercialPaper + latestFacts.currentTermDebt + latestFacts.longTermDebt;
  const credit = [
    ["Cash and cash equivalents",latestFacts.cash],["Current marketable securities",latestFacts.currentSecurities],
    ["Noncurrent marketable securities",latestFacts.longSecurities],["Cash and marketable securities",liquidity],
    ["Commercial paper",latestFacts.commercialPaper],["Current term debt",latestFacts.currentTermDebt],
    ["Noncurrent term debt",latestFacts.longTermDebt],["Carrying debt",debt],["Net cash and marketable securities",liquidity-debt],
  ];
  table("credit-table", ["Balance sheet item","USD"], credit.map(([label,value],index) => ({
    highlight:[3,7,8].includes(index),cells:[esc(label),amount(value)]
  })));
  const fiscalYear = Number(mostRecent.end.slice(0,4));
  const maturity = latestFacts.maturities.map((value,index) => ({
    date:(fiscalYear + index + 1) + "-09-30",axis:index === 5 ? "Thereafter" : "FY" + (fiscalYear + index + 1),
    label:index === 5 ? "Thereafter" : "FY " + (fiscalYear + index + 1),values:[value]
  }));
  plot("credit-chart","Term debt principal due",maturity,["Scheduled principal"],amount,{bars:true});
  table("maturity-table",["Fiscal year","Principal · USD"],maturity.map(point => ({
    cells:[esc(point.label),"$" + numeric(point.values[0] / 1e9,3) + "B"]
  })));
  text("credit-print-terms",maturity.map(point => point.axis + " $" + numeric(point.values[0] / 1e9,3) + "B").join(" · "));
  byId("credit-stories").innerHTML = [
    ["Cash generation",amount(annual.ocf) + " of operating cash flow less " + amount(annual.capex) + " of capital spending left " + amount(annual.fcf) + " of free cash flow."],
    ["Shareholder distributions",amount(annual.buybacks) + " of repurchases and " + amount(annual.dividends) + " of cash dividends in FY2026."],
    ["Credit research","Review debt maturities, cash, and marketable securities with the Apple filing."],
  ].map(([title,description],index) => index === 2 ? '<a href="#research" data-credit-research><strong>' + esc(title) + '</strong><span>' + esc(description) + '</span></a>'
    : '<article><strong>' + esc(title) + '</strong><span>' + esc(description) + '</span></article>').join("");

  const input = byId("sim-price");
  const book = annual.shares > 0 ? annual.equity / annual.shares : null;
  const fcfPerShare = annual.shares > 0 ? annual.fcf / annual.shares : null;
  function renderSimulator() {
    const price = input.valueAsNumber;
    const valid = isNum(price) && price >= Number(input.min) && price <= Number(input.max);
    input.setAttribute("aria-invalid", String(!valid));
    const metricsAt = (name,value,format,note) => [name,valid ? format(value) : "—",note];
    text("sim-basis", valid ? "Hypothetical price " + cash(price) + " • FY2026 filing inputs, not a market quote." : "Enter a price between $0.01 and $10,000,000.");
    metrics("sim-metrics", [
      metricsAt("Trailing P/E",price / latestFacts.eps,multiple,"FY2026 diluted EPS " + cash(latestFacts.eps)),
      metricsAt("Earnings yield",latestFacts.eps / price * 100,percentage,"Diluted EPS ÷ price"),
      metricsAt("Price / book",price / book,multiple,"Book value per fiscal year-end share " + cash(book)),
      metricsAt("FCF yield",fcfPerShare / price * 100,percentage,"Free cash flow ÷ fiscal year-end shares ÷ price"),
      metricsAt("Dividend yield",latestFacts.dps / price * 100,percentage,"FY2026 declared per share " + cash(latestFacts.dps)),
      metricsAt("Implied market cap",price * annual.shares,amount,"Using fiscal year-end shares"),
    ]);
  }
  const examplePrice = "325.00";
  window.ShareHistoryStamps?.price([{ ticker: "AAPL", value: Number(examplePrice), basis: "hypothetical starting price" }]);
  function resetSimulator() { input.value = examplePrice; renderSimulator(); }
  input.addEventListener("input",renderSimulator);
  byId("sim-reset").addEventListener("click",resetSimulator);
  resetSimulator();

  const researchCards = [
    {title:"September quarter and FY2026",eyebrow:"Issuer results",body:"Apple reported " + amount(latestQuarter.revenue) + " in September-quarter sales and $2.10 in diluted EPS. The full year reached " + amount(annual.revenue) + ".",
      href:"https://www.apple.com/newsroom/pdfs/fy2026q4/FY26_Q4_Consolidated_Financial_Statements.pdf#page=1",linkLabel:"Apple quarterly financial statements"},
    {title:"Products and Services",eyebrow:"Apple 10-K · FY2026",body:"iPhone generated " + amount(latestFacts.products.iPhone) + " or " + percentage(latestFacts.products.iPhone / annual.revenue * 100) +
      " of fiscal sales. Services reached " + amount(latestFacts.products.Services) + " in revenue.",href:"#financials",linkLabel:"Open the product-mix chart",view:"products"},
    {title:"Growth by geography",eyebrow:"Apple 10-K · FY2026",body:"The Americas accounted for " + amount(latestFacts.regions.Americas) + " of annual sales. Greater China contributed " + amount(latestFacts.regions["Greater China"]) + ".",
      href:"#financials",linkLabel:"Open the geography chart",view:"regions"},
    {title:"Cash generation and capital returns",eyebrow:"Apple 10-K · FY2026",body:"Free cash flow of " + amount(annual.fcf) + " compares with " +
      amount(annual.buybacks + annual.dividends) + " paid in repurchases and dividends.",href:"#credit",linkLabel:"Open Apple's liquidity analysis"},
    {title:"Debt priorities",eyebrow:"Apple 10-K · FY2026",body:"The maturities below show scheduled term-debt principal. Carrying debt and scheduled principal are different accounting measures.",
      href:data.filings[0].url,linkLabel:"Apple FY2026 Form 10-K"},
  ];
  const topic = byId("research-topic");
  options(topic,researchCards.map((card,index) => [index,card.title]),0);
  function openResearch(index) {
    topic.value = index;
    renderResearch();
  }

  function researchCardBody(card,print = false) {
    const destination = card.href
      ? '<a href="' + card.href + '"' + (card.view ? ' data-card-fin="' + card.view + '"' : "") +
        (card.market ? ' data-card-market="' + card.market + '"' : "") + '>' + esc(card.linkLabel) + '</a>' : "";
    return '<p class="label">' + esc(card.eyebrow) + '</p><h3>' + esc(card.title) + '</h3><p>' +
      esc(card.body) + '</p>' +
      (destination ? '<p>' + destination + '</p>' : "");
  }

  function renderResearch() {
    const index = Number(topic.value);
    const card = researchCards[index];
    text("research-position", (index + 1) + " of " + researchCards.length);
    byId("research-card").innerHTML = researchCardBody(card);
    if (card.grid) table("research-table",card.grid.headers,card.grid.rows.map(row => ({cells:row.map(esc)})));
    byId("research-prev").disabled = index === 0;
    byId("research-next").disabled = index === researchCards.length - 1;
  }
  topic.addEventListener("change",renderResearch);
  byId("research-prev").addEventListener("click",() => openResearch(Number(topic.value) - 1));
  byId("research-next").addEventListener("click",() => openResearch(Number(topic.value) + 1));
  document.querySelector("[data-credit-research]").addEventListener("click",() => openResearch(researchCards.length - 1));
  byId("research-card").addEventListener("click",event => {
    const target = event.target.closest("a");
    if (target?.dataset.cardFin) {
      byId("financial-view").value = target.dataset.cardFin;
      renderFinancial();
    }
    if (target?.dataset.cardMarket) {
      marketSelect.value = target.dataset.cardMarket;
      renderMarket();
    }
  });
  renderResearch();
  byId("report-grid").innerHTML = [
    ["Annual financial statements",data.filings[0].url,"Apple FY2026 Form 10-K"],
    ["Quarterly financial statements","https://www.apple.com/newsroom/pdfs/fy2026q4/FY26_Q4_Consolidated_Financial_Statements.pdf#page=1","Apple September-quarter actuals"],
    ["Original filings","https://www.sec.gov/edgar/browse/?CIK=320193&owner=exclude","Apple SEC filing directory"],
  ].map(([name,url,label]) => '<article><p class="label">Public source</p><h3>' + esc(name) + '</h3><p>' +
    link(url,label) + '</p></article>').join("");

  function renderFilings() {
    const filter = byId("filing-filter").value;
    const filings = data.filings.filter(filing => filter === "all" || filing.form === filter);
    text("filing-count", filings.length + " filings · period end and original submission date");
    table("filing-table", ["Fiscal period","Form","Period end","Filed","Originals"], filings.map(filing => ({
      cells:[esc(filing.label),esc(filing.form),esc(chart.date(filing.end)),esc(chart.date(filing.filed)),
        '<span class="cell-links">' + link(filing.url,"SEC") + '</span>']
    })));
  }
  byId("filing-filter").addEventListener("change",renderFilings);
  renderFilings();

  table("audit-summary",["Check","Result"],[
    {cells:["Apple annual and quarterly","September-quarter results and fiscal-year 10-K reconciled. Fiscal Q4 cash flows use full year less first nine months."]},
    {cells:["Market performance","Item 5 uses dividend-reinvested annual observations; daily history is not embedded."]},
    {cells:["Research boundary","Third-party archives and analyst exports are not included in this public edition."]},
    ...peers.map(([ticker,peer]) => ({
      cells:[esc(peer.name + " · " + ticker),esc("Annual · " + peer.audit.annual + ". Quarterly · " + peer.audit.quarterly + ".")]
    })),
  ]);

  const sections = [...document.querySelectorAll(".jump a")];
  let ticking = false;
  function syncJump() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const current = sections.findLast(anchor => byId(anchor.hash.slice(1)).getBoundingClientRect().top <= 100) ?? sections[0];
      for (const anchor of sections) {
        if (anchor === current) anchor.setAttribute("aria-current","location");
        else anchor.removeAttribute("aria-current");
      }
      ticking = false;
    });
  }
  window.addEventListener("scroll",syncJump,{passive:true});
  syncJump();

  const tour = byId("tour");
  const stops = [
    ["Financial history","Switch between annual and quarterly views. Select a chart point to open the corresponding filing and statement lines.","financials"],
    ["Price and valuation","View Apple’s filing-based total return against benchmarks, or switch to EPS and dividends.","market"],
    ["Peer comparison","Choose a fiscal period and rank by the metric you care about. Original currency and filing links are shown.","peers"],
    ["Credit and price sensitivity","Read the debt maturity schedule and model a hypothetical share price using dated fiscal metrics.","credit"],
    ["Apple research and sources","Browse company disclosures, commentary and links to SEC filings.","research"],
  ];
  let step = 0;
  function renderTour() {
    text("tour-title",stops[step][0]);
    text("tour-text",stops[step][1]);
    text("tour-next",step === stops.length - 1 ? "Start again" : "Next");
  }
  byId("tour-open").addEventListener("click",() => { step = 0; renderTour(); tour.showModal(); });
  byId("tour-next").addEventListener("click",() => { step = (step + 1) % stops.length; renderTour(); });
  byId("tour-go").addEventListener("click",() => { tour.close(); location.hash = stops[step][2]; });

  const printDialog = byId("print-options");
  const printGroups = [...document.querySelectorAll("[data-print-group]")];
  byId("print-sections").innerHTML = printGroups.map(section => '<label><input type="checkbox" checked name="section" value="' +
    section.dataset.printGroup + '">' + esc(section.querySelector("h2").textContent) + "</label>").join("");
  byId("print-open").addEventListener("click",() => printDialog.showModal());
  byId("print-cancel").addEventListener("click",() => printDialog.close());
  byId("print-form").addEventListener("submit",event => {
    event.preventDefault();
    const selected = new Set(new FormData(event.currentTarget).getAll("section"));
    for (const group of printGroups) group.toggleAttribute("data-print-hide", !selected.has(group.dataset.printGroup));
    printDialog.close();
    window.print();
  });
  window.addEventListener("beforeprint",() => {
    const selected = printGroups.filter(group => !group.hasAttribute("data-print-hide"));
    for (const group of printGroups) group.classList.toggle("print-first",selected[0] === group);
    document.body.classList.toggle("print-without-overview",!selected.includes(byId("latest")));
    for (const element of document.querySelectorAll(".chart")) {
      element.querySelector(".print-chart")?.remove();
      if (element.closest("[data-print-hide]")) continue;
      const print = chart.printChart(element,element.id === "credit-chart" ? {width:400,height:185} : {width:660,height:210});
      if (print) {
        print.image.className = "print-chart";
        element.prepend(print.image);
      }
    }
    const selectedResearch = Number(topic.value);
    const printResearch = byId("research-print");
    printResearch.innerHTML = '<h3>Research cards</h3><p class="muted">Selected on screen · ' +
      esc(researchCards[selectedResearch].title) + '</p>' + researchCards.map(card => {
        const grid = card.grid ? '<table><thead><tr>' + card.grid.headers.map(label => '<th>' + esc(label) + '</th>').join("") +
          '</tr></thead><tbody>' + card.grid.rows.map(row => '<tr>' + row.map(value => '<td>' + esc(value) + '</td>').join("") +
          '</tr>').join("") + '</tbody></table>' : "";
        return '<article>' + researchCardBody(card,true) + grid + '</article>';
      }).join("");
    for (const chartId of ["financial-chart","market-chart"]) {
      const element = byId(chartId);
      element.querySelector(".print-context")?.remove();
      if (element.closest("[data-print-hide]")) continue;
      const context = ({
        "financial-chart":[byId("financial-frequency"),byId("financial-view")],
        "market-chart":[marketSelect],
      })[chartId].map(control => control.selectedOptions[0].textContent);
      const note = document.createElement("p");
      note.className = "print-context muted";
      note.textContent = "Selected view · " + context.join(" · ");
      element.prepend(note);
    }
  });
  window.addEventListener("afterprint",() => {
    document.querySelectorAll(".print-chart,.print-context").forEach(element => element.remove());
    byId("research-print").replaceChildren();
    for (const group of printGroups) {
      group.removeAttribute("data-print-hide");
      group.classList.remove("print-first");
    }
    document.body.classList.remove("print-without-overview");
  });
})();
