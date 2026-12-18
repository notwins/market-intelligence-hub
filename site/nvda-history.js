(() => {
  "use strict";

  const snapshot = "https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/nvda-history/";
  const $ = id => document.getElementById(id);
  const charts = window.NvidiaCharts;
  const colors = ["#286d42", "#4b749d", "#8c5482"];
  const fmt = (n, decimals = 2) => Number.isFinite(n)
    ? n.toLocaleString("en-US", { maximumFractionDigits: decimals })
    : "—";
  const dollar = (n, decimals = 2) => Number.isFinite(n) ? (n < 0 ? "−" : "") + "$" + fmt(Math.abs(n), decimals) : "—";
  const withUnit = (n, unit) => Number.isFinite(n) ? fmt(n) + unit : "—";
  const signed = (n, formatter) => Number.isFinite(n) ? (n > 0 ? "+" : "") + formatter(n) : "—";
  const scaleBn = n => Number.isFinite(n) ? n / 1000 : null;
  const prefix = "million in reporting currency";
  const unitsByGroup = { "Income statement": prefix, "Balance sheet": prefix, "Cash flow": prefix };
  const defaultPeerGroup = "Chip design & IP";
  const peerFinancials = window.NvdaPeerFinancials;
  const groups = {
    [defaultPeerGroup]: [...peerFinancials.peerTickers, "SNPS"],
    "Foundry, memory & server hardware": ["TSM", "SKHY", "MU", "005930", "ASML", "DELL", "HPE", "SMCI", "VRT", "ALAB"],
    "Cloud, platforms & networking": ["GOOGL", "AMZN", "MSFT", "META", "BABA", "ORCL", "CRWV", "AAPL", "ANET", "CSCO"],
  };
  const marketMeasures = [
    ["Split-adjusted price", "Split-adjusted Close", "price"],
    ["Price as traded", "Close As Traded", "price"],
    ["Market cap", "Estimated or Observed Market Cap USD bn", "cap"],
    ["Trailing P/E", "P/E TTM x", "multiple"],
    ["Latest filed P/B", "P/B Latest Filed x", "multiple"],
    ["Trailing dividend yield", "Cash Dividend Yield TTM %", "pct"],
    ["Cash dividend per share", "Cash Dividend per Share in Month (Split-Adjusted)", "div"],
    ["Trailing cash dividend per share", "Cash Dividend per Share TTM (Split-Adjusted)", "price"],
    ["BOS quoted price", "BOS Price", "price"],
    ["BOS forward P/E", "BOS Consensus Forward P/E x", "multiple"],
    ["BOS forward P/B", "BOS Consensus Forward P/B x", "multiple"],
    ["BOS forward dividend yield", "BOS Consensus Forward Dividend Yield %", "pct"],
    ["BOS market cap", "BOS Market Cap USD bn", "cap"],
  ];
  const valuationKeys = ["Estimated or Observed Market Cap USD bn", "P/E TTM x", "P/B Latest Filed x", "Cash Dividend Yield TTM %"];
  const keyRows = new Set([
    "Revenue", "Gross profit", "Operating income", "Net income to parent",
    "Total assets", "Total liabilities", "Total equity", "Operating cash flow", "Free cash flow",
    "Gross margin %", "Operating margin %", "Net margin %", "Total debt",
  ]);
  const performanceRows = new Set([
    "Revenue", "Gross profit", "Operating income", "Net income to parent", "Consolidated net income",
    "Operating cash flow", "Free cash flow", "Gross margin %", "Operating margin %", "Net margin %",
  ]);
  let financial, market, companies, logos, descriptors, monthKeys, nvidiaPeriods, marketTimeline;

  const actual = (period, field, i = 0) => financial.periods[period]?.[field]?.[i] ?? null;
  const mkt = (month, field, i = 0) => market.months[month]?.[field]?.[i] ?? null;
  const nativeField = (group, metric) => group + " / " + metric + " (" + (unitsByGroup[group] || prefix) + ")";
  const growth = (period, metric, mode, kind, i = 0) => actual(period, mode + " / " + metric + " " + kind, i);
  const endDate = (period, index = 0) => actual(period, "Period ending", index);

  function element(tag, value = "", className = "") {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  }

  function options(node, entries, current = node.value) {
    node.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
    if (entries.some(([value]) => value === current)) node.value = current;
    if (!node.dataset.peerSelect) return;
    const members = new Map(entries.map(([value, , tickers]) => [
      value, tickers ?? (node.dataset.peerSelect === "company" ? [value]
        : value === "all" ? companies.slice(1).map(company => company.ticker) : groups[value] ?? []),
    ]));
    window.NvidiaPeerControls.mount(node, { members, groups, mark: dropdownMark });
  }

  function fieldInfo(field) {
    const split = field.indexOf(" / ");
    const group = field.slice(0, split);
    const label = field.slice(split + 3);
    const name = label.replace(/ \((?:million in reporting currency|reporting currency per ordinary share|million shares)\)$/, "");
    const type = label.endsWith(" (million in reporting currency)") ? "money"
      : label.endsWith(" (reporting currency per ordinary share)") ? "perShare"
      : label.endsWith(" (million shares)") ? "shares"
      : label.includes("%") ? "pct" : "multiple";
    return { field, group, label, name, type };
  }

  function financialAmount(number, type, short = false) {
    if (type === "money") return Number.isFinite(number) ? dollar(scaleBn(number), 3) + "B" : "—";
    if (type === "pct") return withUnit(number, "%");
    if (type === "points") return withUnit(number, " pp");
    if (type === "perShare") return dollar(number, 4);
    if (type === "shares") return withUnit(number, short ? "M" : " million");
    return withUnit(number, "×");
  }

  function modeChoices(descriptor, annual) {
    const entry = [["actual", "Actual"]];
    const periods = annual ? ["YoY"] : ["QoQ", "YoY"];
    if (descriptor.type === "money") {
      for (const period of periods) {
        entry.push([period + "-amount", period + " · dollar change"], [period + "-rate", period + " · growth %"]);
      }
    } else if (descriptor.type === "pct") {
      for (const period of periods) entry.push([period + "-points", period + " · percentage points"]);
    }
    return entry;
  }

  function change(period, descriptor, mode, kind) {
    const { name, type } = descriptor;
    if (type === "money") {
      const unit = kind === "amount" ? "change (million in reporting currency)" : "growth (%)";
      return growth(period, name, mode, unit);
    }
    if (kind === "amount" && type === "pct") {
      return growth(period, name.replace(" %", ""), mode, "change (percentage points)");
    }
    return null;
  }

  function financialWindowPrice(dates) {
    const start = dates[0], end = dates.at(-1);
    const observations = monthKeys.map(month => {
      const closeDate = mkt(month, "Close Date");
      return { date: closeDate || month + "-01", price: closeDate ? mkt(month, "Split-adjusted Close") : null };
    }).filter(observation => observation.date >= start && observation.date <= end);
    const firstClose = observations.find(observation => Number.isFinite(observation.price));
    const lastClose = observations.findLast(observation => Number.isFinite(observation.price));
    if (!lastClose) return null;
    if (observations[0].date !== start) observations.unshift({ date: start, price: null });
    if (observations.at(-1).date !== end) observations.push({ date: end, price: null });
    const format = value => dollar(value);
    return {
      title: "NVDA share price", dates: observations.map(observation => observation.date),
      zero: true, format, axis: value => dollar(value, 0),
      series: [{ label: "NVDA split-adjusted close", color: colors[1], values: observations.map(observation => observation.price) }],
      printActive: observations.indexOf(lastClose),
      printCaption: "Financial window " + charts.date(start) + "–" + charts.date(end)
        + " · First monthly close " + charts.date(firstClose.date) + " " + format(firstClose.price)
        + " · Last monthly close " + charts.date(lastClose.date) + " " + format(lastClose.price),
    };
  }

  function drawFinancialHistory({ metric, view, detail, chart, title }) {
    const annual = $("nv-frequency").value === "annual";
    const list = nvidiaPeriods[annual ? "annual" : "quarterly"];
    const dates = list.map(period => endDate(period));
    const descriptor = descriptors.get(metric.value);
    options(view, modeChoices(descriptor, annual));
    const mode = view.value;
    const [interval, measure] = mode.split("-");
    const type = measure === "rate" ? "pct" : measure === "points" ? "points" : descriptor.type;
    const data = list.map(period => mode === "actual"
      ? actual(period, descriptor.field)
      : change(period, descriptor, interval, measure === "rate" ? "rate" : "amount"));
    const seriesName = descriptor.name + (mode === "actual" ? "" : " · " + interval);
    if (title) title.textContent = descriptor.name + " history";
    detail.textContent = (annual ? "Annual" : "Quarterly") + " · " + view.selectedOptions[0].text;
    const display = value => mode === "actual" ? financialAmount(value, type) : signed(value, n => financialAmount(n, type));
    charts.render(chart, { title: seriesName, dates, bars: true,
      zero: type === "money", format: display, axis: n => financialAmount(n, type, true),
      series: [{ label: seriesName, values: data, color: colors[0] }],
      printPrice: title ? financialWindowPrice : undefined,
      extra: mode === "actual" ? undefined : list.map(period => {
        const prior = actual(period, interval + " / Prior reporting period ending");
        return prior ? "vs. " + charts.date(prior) : "";
      }),
    });
  }

  function financialPlot() {
    drawFinancialHistory({ metric: $("nv-fin-metric"), view: $("nv-fin-mode"),
      chart: $("nv-fin-chart"), title: $("nv-fin-chart-title"), detail: $("nv-fin-detail") });
    const list = nvidiaPeriods[$("nv-frequency").value];
    const dates = list.map(period => endDate(period));
    charts.render($("nv-balance-chart"), { title: "Assets, liabilities and equity", dates, zero: true,
      format: n => financialAmount(n, "money"), axis: n => dollar(scaleBn(n), 1) + "B",
      series: ["Total assets", "Total liabilities", "Total equity"].map((metric, i) => ({
        label: metric.replace("Total ", ""), color: colors[i],
        values: list.map(period => actual(period, nativeField("Balance sheet", metric))),
      })),
    });
    charts.render($("nv-margin-chart"), { title: "Gross, operating and net margins", dates,
      format: n => withUnit(n, "%"), axis: n => withUnit(n, "%"),
      series: ["Gross", "Operating", "Net"].map((metric, i) => ({
        label: metric, color: colors[i], values: list.map(period => actual(period, "Ratios and growth / " + metric + " margin %")),
      })),
    });
  }

  function td(value, type = "", original) {
    const tone = type === "change" && Number.isFinite(original) ? (original > 0 ? "nv-pos" : original < 0 ? "nv-neg" : "") : "";
    return element("td", value, tone);
  }

  function statementAmount(value, type, displayInMillions) {
    if (type !== "money" || !Number.isFinite(value)) return financialAmount(value, type);
    if (value === 0) return "$0";
    if (displayInMillions) return dollar(value, 6) + "M";
    const absolute = Math.abs(value);
    if (absolute >= 1000) return dollar(scaleBn(value)) + "B";
    if (absolute >= 1) return dollar(value) + "M";
    if (absolute >= .001) return dollar(value * 1000) + "K";
    return dollar(value * 1000000);
  }

  const filingLabels = new Map([
    ["Net income to parent", "Net income attributable to NVIDIA"],
    ["Consolidated net income", "Net income (consolidated)"],
    ["Net accounts receivable", "Accounts receivable, net"],
    ["Intangibles excluding goodwill", "Intangible assets excluding goodwill"],
    ["Operating cash flow", "Cash flow from operations"],
    ["Investing cash flow", "Cash flow from investing"],
    ["Financing cash flow", "Cash flow from financing"],
    ["Gross margin %", "Gross margin"],
    ["Operating margin %", "Operating margin"],
    ["Net margin %", "Net margin"],
    ["Operating cash flow margin %", "Operating cash flow margin"],
    ["Free cash flow margin %", "Free cash flow margin"],
    ["R&D as % of revenue", "R&D as a share of revenue"],
    ["Effective tax rate %", "Effective tax rate"],
    ["Return on ending assets %", "Return on period-end assets"],
    ["Cash dividends as % of net income", "Cash dividends as a share of net income"],
    ["Capex as % of revenue", "Capital expenditure as a share of revenue"],
  ]);

  function filingRows(period, group, displayInMillions) {
    const formatAmount = (amount, type) => statementAmount(amount, type, displayInMillions);
    const output = document.createDocumentFragment();
    for (const desc of descriptors.values()) {
      if (desc.group !== group) continue;
      const value = actual(period, desc.field);
      if (value === null) continue;
      const row = element("tr", "", keyRows.has(desc.name) ? "nv-key-row" : "");
      const tone = performanceRows.has(desc.name) ? "change" : "";
      const th = element("th", filingLabels.get(desc.name) || desc.name);
      th.scope = "row";
      const qAmount = change(period, desc, "QoQ", "amount");
      const qGrowth = change(period, desc, "QoQ", "rate");
      const yAmount = change(period, desc, "YoY", "amount");
      const yGrowth = change(period, desc, "YoY", "rate");
      const changeUnit = desc.type === "pct" ? "points" : desc.type;
      row.append(th, td(formatAmount(value, desc.type)),
        td(signed(qAmount, n => formatAmount(n, changeUnit)), tone, qAmount),
        td(signed(qGrowth, n => withUnit(n, "%")), tone, qGrowth),
        td(signed(yAmount, n => formatAmount(n, changeUnit)), tone, yAmount),
        td(signed(yGrowth, n => withUnit(n, "%")), tone, yGrowth));
      output.append(row);
    }
    if (!output.childElementCount) {
      const row = element("tr");
      const cell = td("No reported values are available in this statement for this period.");
      cell.colSpan = 6;
      row.append(cell);
      output.append(row);
    }
    return output;
  }

  function filingSheet() {
    const period = $("nv-filing-select").value;
    const dateParts = [charts.date(endDate(period)), actual(period, "Form or source type")];
    $("nv-sheet-date").textContent = dateParts.filter(Boolean).join(" · ");
    $("nv-statement-rows").replaceChildren(filingRows(period, $("nv-statement").value, $("nv-statement-units").value === "millions"));
    const source = actual(period, "Source document");
    const filed = actual(period, "Filing or release date");
    const earlier = [actual(period, "QoQ / Prior reporting period ending"), actual(period, "YoY / Prior reporting period ending")];
    const metadata = [
      filed ? "Disclosed " + charts.date(filed) : null,
      ...earlier.map((v, i) => v ? ["QoQ", "YoY"][i] + " base " + charts.date(v) : null),
    ].filter(Boolean);
    const notes = $("nv-filing-source");
    notes.replaceChildren(document.createTextNode(metadata.join(" · ")));
    if (source) {
      const link = element("a", "Open source filing ↗");
      link.href = source;
      notes.append(document.createTextNode(metadata.length ? " · " : ""), link);
    }
  }

  function printFilings() {
    const period = $("nv-filing-select").value;
    const millions = $("nv-statement-units").value === "millions";
    const header = $("nv-statement-rows").parentElement.tHead;
    return Array.from($("nv-statement").options, option => {
      const table = element("table");
      table.append(header.cloneNode(true));
      table.createTBody().append(filingRows(period, option.value, millions));
      return { title: option.textContent, table };
    });
  }

  function marketFormat(n, type) {
    if (type === "pct") return withUnit(n, "%");
    if (type === "multiple") return withUnit(n, "×");
    if (type === "cap") return Number.isFinite(n) ? dollar(n, 1) + "B" : "—";
    return dollar(n, type === "div" ? 5 : 3);
  }

  function marketKpis() {
    const month = monthKeys.at(-1);
    const date = mkt(month, "Close Date");
    const fields = [
      ["Last traded close", "Close As Traded", "price", "Price as traded"],
      ["Market cap", valuationKeys[0], "cap", mkt(month, "Market Cap Basis") || ""],
      ["Trailing P/E", valuationKeys[1], "multiple", "Positive trailing earnings"],
      ["Trailing dividend yield", valuationKeys[3], "pct", "Cash dividends · trailing 12 months"],
    ];
    $("nv-market-kpis").replaceChildren(...fields.map(([label, key, type, sub]) => {
      const node = element("div");
      node.append(element("dt", label), element("dd", marketFormat(mkt(month, key), type)),
        element("small", key === "Close As Traded" ? charts.date(date) : sub));
      return node;
    }));
  }

  function marketPlot() {
    const [label, key, type] = marketMeasures[Number($("nv-market-metric").value)];
    const dates = monthKeys.slice(-Number($("nv-market-range").value));
    const bos = key.startsWith("BOS ");
    $("nv-market-title").textContent = label;
    $("nv-market-detail").textContent = bos ? "Bank of Singapore · quoted snapshot" : "NVIDIA · monthly history";
    marketTimeline({
      title: label, dates, bars: type === "div", zero: type === "price" || type === "div",
      format: n => marketFormat(n, type), axis: n => marketFormat(n, type),
      series: [{ label, color: bos ? colors[1] : colors[0], values: dates.map(month => mkt(month, key)) }],
      extra: dates.map(month => {
        const quote = mkt(month, bos ? "BOS Quote Date" : "Close Date");
        if (!quote) return "";
        const currency = bos ? mkt(month, "BOS Price Currency") : "USD";
        return (bos ? "BOS quote " : "Close ") + charts.date(quote) + (type === "price" && currency ? " · " + currency : "");
      }),
    }, key);
  }

  function usd(period, metric, group, index) {
    return peerFinancials.usd(financial, period, metric, group, index);
  }

  function peerLiabilities(period, index) {
    return {
      liabilities: usd(period, "Total liabilities", "Balance sheet", index),
      calculatedLiabilities: Boolean(actual(period, "Total liabilities calculation basis", index)),
    };
  }

  function companyMark(company) {
    const mark = element("span", company.ticker.slice(0, 3), "nv-peer-mark");
    mark.setAttribute("aria-hidden", "true");
    const logo = logos.get(company.ticker) || logos.get(company.symbol);
    const logoPath = logo ? "assets/company-logos/" + encodeURIComponent(logo)
      : ["HPE", "SNPS"].includes(company.ticker) ? "assets/shares-beta3-logos/" + company.ticker + ".webp" : null;
    if (logoPath) {
      const img = element("img");
      img.alt = "";
      img.loading = "lazy";
      img.width = img.height = 27;
      img.src = logoPath;
      img.addEventListener("error", () => img.replaceWith(mark), { once: true });
      return img;
    }
    return mark;
  }

  function dropdownMark(ticker) {
    const company = companies.find(item => item.ticker === ticker);
    const label = company?.name ?? ticker;
    const mark = element("span", "", "mih-company-logo");
    mark.title = label + " · " + ticker;
    mark.setAttribute("role", "img");
    mark.setAttribute("aria-label", label);
    mark.append(companyMark(company ?? { ticker }));
    return mark;
  }

  function companyCell(company) {
    const result = element("th");
    result.scope = "row";
    const label = element("span", "", "nv-peer-name");
    label.append(companyMark(company));
    const info = element("span", company.name);
    info.append(element("small", company.ticker));
    label.append(info);
    result.append(label);
    return result;
  }

  const quickGroups = {
    "AI chips": ["AMD", "AVGO", "INTC", "MRVL", "ARM"],
    "Chip supply": ["TSM", "ASML", "MU", "SKHY", "005930"],
    "Cloud": ["MSFT", "AMZN", "GOOGL", "META", "ORCL"],
  };
  const priceMonth = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  const closePrice = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let peerScenarios, scenarioMonth, fetchingCloses = true;

  function peerValuation(company, index, period) {
    const daily = period === "daily";
    const month = daily ? monthKeys.at(-1) : period;
    const read = key => mkt(month, key, index);
    const price = read("Close As Traded"), date = read("Close Date");
    const [cap, pe, pb, dividend] = valuationKeys.map(read);
    const base = { price, date, cap, pe, pb, yield: dividend };
    if (!daily) return base;

    // Use the exact traded listing. The short ticker may point to another
    // currency or exchange (e.g. ASML in Amsterdam versus the US listing).
    const listing = window.MarketPrices?.resolve(company.symbol);
    const quote = listing?.ticker === company.symbol && listing.currency === company.quoteCurrency
      ? window.MarketPrices.rawQuote(company.symbol) : null;
    const day = Date.parse(quote?.date + "T00:00:00Z");
    if (!Number.isFinite(quote?.close) || quote.close <= 0 || !Number.isFinite(day)
        || day > Date.now() || quote.date < date) return { ...base, archived: true };
    const factor = price > 0 ? quote.close / price : null;
    const scaled = value => factor && Number.isFinite(value) ? value * factor : null;
    const retained = ["basis_review", "fetch_failed", "source_unverified"].includes(quote.status);
    return {
      price: quote.close, date: quote.date, retained, stale: Date.now() - day > 5 * 864e5,
      cap: scaled(cap), pe: scaled(pe), pb: scaled(pb),
      yield: factor && Number.isFinite(dividend) ? dividend / factor : null,
    };
  }

  function peerPriceSummary(rows, period) {
    if (period !== "daily") return $("nv-peer-month").selectedOptions[0].text + " closes";
    const dates = rows.filter(r => !r.archived).map(r => r.date).sort();
    if (!dates.length) return fetchingCloses ? "Checking daily closes…" : "Daily feed unavailable · Showing archived closes";
    const count = rows.length - dates.length;
    const retained = rows.filter(r => r.stale || r.retained).length;
    const label = fetchingCloses ? "Checking daily closes…" : "Daily closes";
    const range = " · " + charts.date(dates[0])
      + (dates[0] !== dates.at(-1) ? " – " + charts.date(dates.at(-1)) : "");
    return label + range + (count ? " · " + count + " archived" : "")
      + (retained ? " · " + retained + " retained" : "");
  }

  function mountPeerPrices() {
    const group = $("nv-peer-group"), month = $("nv-peer-month"), mirror = $("nv-scenario-month");
    const quick = Object.entries(quickGroups);
    options(group, [...Object.keys(groups).map(name => [name, name]),
      ...quick.map(([name, tickers]) => [name, name, tickers]), ["all", "All 31 companies"]], defaultPeerGroup);
    const periods = [["daily", "Latest daily close"], ...[...monthKeys].reverse()
      .map(key => [key, priceMonth.format(new Date(key + "-01T00:00Z"))])];
    options(month, periods, "daily");
    options(mirror, periods, "daily");
    // A different universe changes the height of the table above the simulator.
    // Keep the price controls under the user's pointer when that happens.
    const change = (select, value, origin) => {
      const panel = origin.closest("#nv-peer-price-scenarios");
      const before = panel?.getBoundingClientRect().top;
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      if (panel) scrollBy({ top: panel.getBoundingClientRect().top - before, behavior: "instant" });
    };
    mirror.onchange = () => change(month, mirror.value, mirror);
    for (const host of document.querySelectorAll("#peers .nv-quick-groups")) {
      host.replaceChildren(element("span", "Quick groups"));
      for (const [name, members] of [...quick, ["all", []]]) {
        const button = element("button", name === "all" ? "All 31" : name);
        button.type = "button";
        button.value = name;
        if (members.length) {
          const preview = element("span", "", "nv-quick-logos");
          preview.setAttribute("aria-hidden", "true");
          preview.append(...members.map(t => companyMark(companies.find(c => c.ticker === t))));
          button.append(preview);
          button.title = ["NVDA", ...members].join(" · ");
          button.setAttribute("aria-label", name + " · " + button.title);
        }
        button.onclick = () => {
          for (const input of $("nv-universe-more").querySelectorAll("input")) input.checked = false;
          $("nv-universe-more").open = false;
          change(group, name, host);
        };
        host.append(button);
      }
    }
    const refresh = $("nv-peer-refresh");
    const redraw = () => { if (month.value === "daily") comparePeers(); };
    document.addEventListener("market-prices-updated", redraw);
    async function loadCloses(force) {
      fetchingCloses = refresh.disabled = true;
      if (force) redraw();
      try { await window.MarketPrices?.refresh(force); }
      catch { /* The dated price remains available if the service is offline. */ }
      finally {
        fetchingCloses = refresh.disabled = false;
        redraw();
      }
    }
    refresh.onclick = () => loadCloses(true);
    loadCloses(false);
  }

  function peerTableRows(period,month,growthBasis) {
    return companies.map((company, index) => ({
      company, index,
      end: endDate(period, index),
      source: actual(period, "Source document", index),
      revenue: usd(period, "Revenue", "Income statement", index),
      income: usd(period, "Net income to parent", "Income statement", index),
      assets: usd(period, "Total assets", "Balance sheet", index),
      ...peerLiabilities(period, index),
      margin: actual(period, "Ratios and growth / Gross margin %", index),
      growth: growth(period, "Revenue", growthBasis, "growth (%)", index),
      ...peerValuation(company, index, month),
    }));
  }

  function pdfPeerShareGroups() {
    const period = $("nv-peer-period");
    const all = peerTableRows(period.value,"daily",$("nv-peer-growth").value);
    const sort = $("nv-peer-sort").value;
    return Object.entries(quickGroups).map(([name,tickers])=>{
      const ranked = sortedPeers(all,new Set(tickers),sort);
      const rows = [all[0],...ranked];
      return {name,rows,period:period.selectedOptions[0].text,quotes:peerPriceSummary(rows,"daily")};
    });
  }

  function sortedPeers(rows,peers,sort) {
    const ranked = rows.slice(1).filter(row => peers.has(row.company.ticker));
    ranked.sort((a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity) || a.company.name.localeCompare(b.company.name));
    return ranked;
  }

  function comparePeers() {
    const period = $("nv-peer-period").value;
    const month = $("nv-peer-month").value;
    const peers = new Set(window.NvidiaPeerControls.peers($("nv-peer-group")));
    const sort = $("nv-peer-sort").value;
    const growthBasis = $("nv-peer-growth").value;
    $("nv-peer-growth-label").textContent = "Revenue " + growthBasis;
    const rows = peerTableRows(period,month,growthBasis);
    const ranked = sortedPeers(rows,peers,sort);
    const result = document.createDocumentFragment();
    const selected = [rows[0], ...ranked];
    for (const row of selected) {
      const tr = element("tr", "", row.index === 0 ? "nv-focus" : "");
      tr.dataset.company = row.company.ticker;
      const date = charts.date(row.end);
      const dateCell = td(date);
      if (row.end && row.source) {
        const link = element("a", date);
        link.href = row.source;
        link.setAttribute("aria-label", row.company.name + " filing for " + date);
        dateCell.replaceChildren(link);
      }
      const liabilityCell = td(fmt(row.liabilities));
      if (row.calculatedLiabilities) {
        const marker = element("sup", "*");
        marker.setAttribute("aria-hidden", "true");
        liabilityCell.append(marker);
        liabilityCell.title = "Calculated from the " + charts.date(row.end) + " filing as assets less total equity.";
        liabilityCell.setAttribute("aria-label", fmt(row.liabilities) + " billion US dollars, calculated as assets less total equity");
      }
      const currency = row.company.quoteCurrency;
      const close = td(row.price > 0 ? currency + " " + (currency === "KRW" ? fmt(row.price, 0) : closePrice.format(row.price)) : "—");
      close.className = "nv-peer-close";
      const note = row.archived ? "Archive · " : row.stale || row.retained ? "Retained · " : "";
      if (row.date) close.append(element("small", note + charts.date(row.date), note ? "nv-old-price" : ""));
      tr.append(companyCell(row.company), close, dateCell, td(fmt(row.revenue)), td(fmt(row.income)),
        td(fmt(row.assets)), liabilityCell, td(withUnit(row.margin, "%")),
        td(signed(row.growth, n => withUnit(n, "%")), "change", row.growth),
        td(fmt(row.cap)), td(withUnit(row.pe, "×")), td(withUnit(row.pb, "×")), td(withUnit(row.yield, "%")));
      result.append(tr);
    }
    $("nv-peer-rows").replaceChildren(result);
    const summary = $("nv-peer-period").selectedOptions[0].text + " · " + peerPriceSummary(selected, month);
    $("nv-peer-detail").textContent = summary + " · " + ranked.length + " peers";
    $("nv-scenario-month").value = month;
    $("nv-peer-refresh").hidden = month !== "daily";
    const group = $("nv-peer-group").value;
    for (const button of document.querySelectorAll("#peers .nv-quick-groups button")) {
      const exact = button.value === "all" || quickGroups[button.value].length === peers.size;
      button.setAttribute("aria-pressed", String(button.value === group && exact));
    }

    if (window.NvidiaPriceScenarios) {
      peerScenarios ??= window.NvidiaPriceScenarios.mount($("nv-peer-price-scenarios"), companyMark);
      $("nv-scenario-period").textContent = summary + " · Drag a slider or enter a price.";
      peerScenarios.setRows(selected, month !== scenarioMonth);
      scenarioMonth = month;
    }
  }

  function peerPlot() {
    const index = companies.findIndex(entry => entry.ticker === $("nv-line-peer").value);
    const frame = monthKeys.slice(-Number($("nv-peer-range").value));
    const key = "Split-adjusted Close";
    const first = frame.findIndex(month => mkt(month, key) > 0 && mkt(month, key, index) > 0);
    const dates = first < 0 ? [] : frame.slice(first);
    const series = [0, index].map((companyIndex, i) => {
      const base = mkt(dates[0], key, companyIndex);
      const values = dates.map(month => {
        const price = mkt(month, key, companyIndex);
        return price > 0 && base > 0 ? price * 100 / base : null;
      });
      return { label: companies[companyIndex].name, values, color: colors[i] };
    });
    charts.render($("nv-peer-chart"), { title: "Indexed prices " + companies[index].name + " and NVIDIA",
      dates, format: n => fmt(n, 1), axis: n => fmt(n, 0), series });
  }

  function financialMetricFamilies() {
    const layout = [
      ["Income statement", "earnings", "Revenue", [
        ["Sales & earnings", ["Revenue", "Gross profit", "Operating income", "Pretax income", "Net income to parent", "Consolidated net income", "EBITDA proxy", "Interest income"], ["Revenue", "Operating income", "Net income to parent"]],
        ["Expenses", ["Cost of revenue", "Research and development", "Total operating expenses", "Selling, general and administrative", "Sales and marketing", "General and administrative", "Interest expense", "Income tax expense"], ["Cost of revenue", "Research and development", "Total operating expenses"]],
        ["Margins & returns", ["Gross margin %", "Operating margin %", "Net margin %", "R&D as % of revenue", "Effective tax rate %", "Return on ending assets %", "Return on ending equity %"], ["Gross margin %", "Operating margin %", "Net margin %"]],
        ["Per share", ["Basic EPS", "Diluted EPS", "Basic weighted-average shares", "Diluted weighted-average shares"], ["Basic EPS", "Diluted EPS"]],
      ]],
      ["Balance sheet", "scales", "Total assets", [
        ["Assets", ["Total assets", "Total current assets", "Net accounts receivable", "Inventories", "Net property, plant and equipment", "Goodwill", "Intangibles excluding goodwill"], ["Total assets", "Net accounts receivable", "Inventories"]],
        ["Liabilities & debt", ["Total liabilities", "Total current liabilities", "Total debt", "Accounts payable", "Deferred revenue, current", "Current debt", "Long-term debt", "Net debt"], ["Total liabilities", "Total current liabilities", "Total debt"]],
        ["Cash & equity", ["Cash and cash equivalents", "Short-term investments", "Total equity", "Parent shareholders' equity", "Retained earnings", "Common shares outstanding", "Current ratio", "Debt to equity"], ["Cash and cash equivalents", "Total equity", "Current ratio"]],
      ]],
      ["Cash flow", "cashflow", "Free cash flow", [
        ["Cash generation", ["Operating cash flow", "Investing cash flow", "Financing cash flow", "Free cash flow", "Capital expenditures", "Change in cash and restricted cash"], ["Operating cash flow", "Free cash flow", "Capital expenditures"]],
        ["Capital allocation", ["Cash dividends paid", "Share repurchases", "Business acquisitions, net", "Debt issuance proceeds", "Long-term debt repayments", "Stock-based compensation", "Depreciation and amortization"], ["Cash dividends paid", "Share repurchases", "Debt issuance proceeds"]],
        ["Cash flow ratios", ["Operating cash flow margin %", "Free cash flow margin %", "Capex as % of revenue", "Cash dividends as % of net income"], ["Operating cash flow margin %", "Free cash flow margin %"]],
      ]],
    ];
    const lookup = new Map([...descriptors.values()].map(desc => [desc.name, desc.field]));
    const displayed = new Set();
    const families = layout.map(([label, icon, initial, groups]) => ({
      label, icon, initial: lookup.get(initial), groups: groups.map(([name, metrics, quick]) => {
        const items = metrics.filter(metric => lookup.has(metric)).map(metric => {
          const field = lookup.get(metric);
          displayed.add(field);
          return [field, metric];
        });
        return { label: name, items, quick: quick.map(metric => lookup.get(metric)) };
      }),
    }));
    for (const { field, group, name } of descriptors.values()) {
      if (displayed.has(field)) continue;
      const family = families.find(item => item.label === group) || families[0];
      let other = family.groups.at(-1);
      if (!other.label.startsWith("Other measures") || other.items.length === 8) {
        const count = family.groups.filter(item => item.label.startsWith("Other measures")).length;
        other = { label: count ? "Other measures " + (count + 1) : "Other measures", items: [], quick: [] };
        family.groups.push(other);
      }
      other.items.push([field, name]);
    }
    return families;
  }

  function mountMarketMetrics() {
    const layout = [
      ["Price & market cap", [0, 1, 2], []],
      ["Valuation & dividends", [3, 4, 5, 6, 7], [3, 4, 5]],
      ["BOS quotes", [8, 9, 10, 11, 12], [8, 9, 11]],
    ];
    window.NvdaChartControls.mount("nv-market-metric", layout.map(([label, metrics, quick]) => ({
      label, groups: [{ label, items: metrics.map(index => [String(index), marketMeasures[index][0]]), quick: quick.map(String) }],
    })), "0");
  }

  function mountAllStatements(families) {
    const page = $("nv-fin-all");
    const template = $("nv-fin-statement-template");
    const controls = window.NvdaChartControls;
    const plots = families.map(family => {
      const card = template.content.firstElementChild.cloneNode(true);
      const title = card.querySelector("[data-statement-title]");
      title.append(controls.statementIcon(family.icon), family.label);
      const metric = card.querySelector("[data-statement-metric]");
      const view = card.querySelector("[data-statement-mode]");
      const chart = card.querySelector("[data-statement-chart]");
      const detail = card.querySelector("[data-statement-detail]");
      page.append(card);
      controls.mount(metric, [family], family.initial);
      controls.expandable(card, family.label);
      const draw = () => drawFinancialHistory({ metric, view, chart, detail });
      metric.addEventListener("change", draw);
      view.addEventListener("change", draw);
      return draw;
    });
    function render() {
      if (!page.hidden) plots.forEach(draw => draw());
    }
    $("nv-frequency").addEventListener("change", render);
    $("nv-fin-all-toggle").disabled = false;
    return render;
  }

  function mountDesktopExpansion() {
    const targets = [
      ["nv-revenue-growth-bars", "peer growth chart"],
      ["nv-revenue-scale-chart", "peer USD chart"],
      ["nv-market-chart", "market history chart"],
      ["nv-peer-chart", "indexed peer chart"],
      ["lab-trend", "peer trend chart"],
      ["nv-peer-rows", "peer companies table"],
      ["lab-rows", "full comparison table"],
      ["sim-ranks", "peer rankings table"],
    ];
    for (const [id, label] of targets) {
      window.NvdaChartControls.expandable($(id)?.closest(".nv-panel"), label);
    }
    window.NvdaChartControls.expandable($("nv-fin-solo"), "NVIDIA financial history");
    window.NvdaChartControls.expandable($("nv-revenue-table-card"), "metric comparison table");
  }

  function wirePage() {
    const statementGroups = new Set([...Object.keys(unitsByGroup), "Ratios and growth"]);
    descriptors = new Map(financial.fields.filter(field => statementGroups.has(field.split(" / ")[0])).map(field => [field, fieldInfo(field)]));
    const keys = Object.keys(financial.periods);
    nvidiaPeriods = Object.fromEntries(["quarterly", "annual"].map(frequency => {
      const capital = frequency[0].toUpperCase() + frequency.slice(1);
      const periods = keys.filter(period => period.startsWith(capital + " ") && endDate(period))
        .sort((a, b) => endDate(a).localeCompare(endDate(b)));
      return [frequency, periods];
    }));
    monthKeys = Object.keys(market.months).sort();
    const families = financialMetricFamilies();
    const metricControls = window.NvdaChartControls.mount("nv-fin-metric", families, families[0].initial);
    const renderAllStatements = mountAllStatements(families);
    const dates = [...nvidiaPeriods.quarterly, ...nvidiaPeriods.annual]
      .sort((a, b) => endDate(b).localeCompare(endDate(a)) || a.localeCompare(b));
    options($("nv-filing-select"), dates.map(p => [p, (p.startsWith("Quarterly") ? "Quarter · " : "Annual · ") + charts.date(endDate(p))]), nvidiaPeriods.quarterly.at(-1));
    mountMarketMetrics();
    marketTimeline = window.NvdaMarketTimeline.mount({
      events: window.NvdaMarketEvents, months: monthKeys, quarters: nvidiaPeriods.quarterly, actual, mkt, usd, dollar, marketFormat, element, refresh: marketPlot,
    });
    const historical = keys.filter(period => !period.startsWith("Latest")).sort((a, b) => b.split(" ")[1].localeCompare(a.split(" ")[1]));
    options($("nv-peer-period"), [["Latest quarterly", "Latest quarter"], ["Latest annual", "Latest year"],
      ...historical.map(period => [period, period])], "Latest quarterly");
    mountPeerPrices();
    options($("nv-line-peer"), companies.slice(1).map(company => [company.ticker, company.name + " · " + company.ticker]), "AMD");
    for (const [controls, render] of [
      [["nv-frequency", "nv-fin-metric", "nv-fin-mode"], financialPlot],
      [["nv-filing-select", "nv-statement", "nv-statement-units"], filingSheet],
      [["nv-market-metric", "nv-market-range"], marketPlot],
      [["nv-peer-group", "nv-peer-period", "nv-peer-month", "nv-peer-growth", "nv-peer-sort"], comparePeers],
      [["nv-line-peer", "nv-peer-range"], peerPlot],
    ]) {
      for (const id of controls) $(id).onchange = render;
      render();
    }
    const revenueComparison = window.NvidiaRevenuePeerHistory.mount({
      financial, companies, nvidiaPeriods, groups, defaultPeerGroup, descriptors, metricControls, nativeField, usd, fmt, dollar, companyCell, companyMark, element, options, renderAllStatements,
    });
    for (const story of document.querySelectorAll("[data-story]")) {
      story.onclick = () => {
        revenueComparison.show(false);
        $("nv-frequency").value = story.dataset.story === "annual" ? "annual" : "quarterly";
        metricControls.setValue(story.dataset.story === "annual"
          ? nativeField("Income statement", "Revenue") : "Ratios and growth / Gross margin %");
        $("nv-fin-mode").value = "actual";
        financialPlot();
      };
    }
    marketKpis();
    const peerLab = window.NvidiaPeerLab.mount({ financial, market, groups, defaultPeerGroup, companyCell, companyMark, usd, fmt, dollar, element, options });
    window.NvidiaStatementComparisons.mount({
      financial, groups, defaultPeerGroup, companyCell, companyMark, usd, element, options, printFilings, preparePeerPrint: revenueComparison.preparePrint, pdfPeerShareGroups,
      pdfRankings: {
        rankings: revenueComparison.pdfRankings,
        simulation: peerLab.pdfRankings,
      },
    });
    mountDesktopExpansion();
  }

  function chapterTopics(section) {
    // Follow the actual page order, including the visual brief nested in group 09.
    const topics = [];
    const mark = (target, label) => {
      if (typeof target === "string") target = section.querySelector(target);
      if (target) topics.push({ target, label });
    };
    switch (section.id) {
      case "overview":
        mark($("nv-quarter-summary"), "Latest quarterly results");
        mark($("nv-quarter-summary").querySelector(".nv-insights"), "Financial highlights");
        break;
      case "customer-revenue":
        mark("#nv-customer-details", "Customer concentration and export scenarios");
        break;
      case "financials":
        mark(".nv-fin-history-toolbar", "Historical charts");
        mark("#financial-peer-ranking", "Company ranking");
        mark(".nv-fin-pair", "Balance sheet and margins");
        mark(":scope > article", "Statement explorer");
        break;
      case "statement-comparisons":
        mark("#nv-gpu-market-share", "GPU market share");
        mark(".nv-statement-peer-tools", () =>
          $("nv-statement-peer-tabs").querySelector('[aria-pressed="true"]')?.textContent.trim() || "Peer financial statements");
        break;
      case "market":
        mark(".nv-section-head", "Price and valuation");
        mark("#nv-market-events", "Market events");
        mark("#nvda-event-returns", "Price moves after each event");
        break;
      case "peers":
        mark("#nv-peer-price-scenarios", "Share price simulator");
        mark(".nv-peer-chart-box", "Indexed price comparison");
        break;
      case "credit":
        mark(".nv-insights", "Cash flow and credit risks");
        break;
      case "investment-alternatives":
        mark(".nv-alt-risk", "Circular financing and credit support");
        mark("#nv-alternative-companies", "Ten alternatives");
        mark("#nv-peer-report-directory", "Peer research groups");
        mark("#nv-peer-pair-comparison", "Compare companies");
        for (const link of section.querySelectorAll(".nv-alt-index-card")) {
          mark(link.hash, "Group " + link.querySelector(".nv-alt-index-number").textContent + " · " + link.querySelector("strong").textContent);
        }
        for (const link of section.querySelectorAll(".g9-jumps a")) mark(link.hash, "Group 09 · " + link.textContent);
        break;
      case "comparison-lab":
        mark("article.lab-spaced", "Compare the trend");
        mark("#nvda-sales-geography", "Revenue by geography");
        mark(".lab-desks", "Company research and filings");
        break;
      case "price-simulator":
        mark("#sim-ranking", "Peer valuation ranking");
        break;
      case "related-research":
        mark("#nv-accumulator-research-title", "Accumulator knock-out");
        mark(".nv-peer-thoughts", "NVIDIA peer comparisons");
        break;
      case "nv-peer-sources":
      case "sources":
        for (const item of section.querySelectorAll(".nv-methods > details > summary")) mark(item, item.textContent);
        break;
    }
    return topics.sort((a, b) => a.target.compareDocumentPosition(b.target) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  }

  function trackChapter() {
    const nav = document.querySelector(".nv-jump");
    const track = nav.firstElementChild;
    const trail = element("div", "", "nv-shell nv-location");
    const chapterName = element("strong");
    const topicName = element("span");
    trail.append(chapterName, topicName);
    nav.append(trail);
    const desktop = matchMedia("(min-width: 761px)");
    const introductions = {
      overview: "NVIDIA", "customer-revenue": "Sales and valuation", financials: "Filed statements",
      market: "Price and volatility", peers: "Actuals and valuation", "investment-alternatives": "Investment case",
      "comparison-lab": "Financials and market data", "price-simulator": "NVIDIA at your price",
      "related-research": "The risk beneath the low P/E", "nv-peer-sources": "References and definitions",
      sources: "Data sources",
    };
    const chapters = [...track.querySelectorAll("a")].map(link => {
      const section = $(link.hash.slice(1));
      return {
        link, heading: section.querySelector("#nvda-volatility-chart, .nv-section-head") || section,
        title: section.id === "peers" ? "Peer comparisons" : link.textContent.trim(),
        introduction: introductions[section.id] || section.querySelector("h2").textContent.trim(),
        topics: chapterTopics(section),
      };
    });
    let pending = false, selected;
    const activeChapter = () => {
      pending = false;
      const style = getComputedStyle(nav);
      const stickyBottom = nav.offsetHeight + (parseFloat(style.top) || 0);
      const offset = Math.max(nav.getBoundingClientRect().bottom, stickyBottom) + 42;
      const bottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      const barHeight = desktop.matches ? parseFloat(style.getPropertyValue("--hub-primary-size")) || 0 : 0;
      const landing = Math.max(offset, nav.offsetHeight + barHeight + 42);
      const anchored = chapters.find(({ link, heading }) =>
        link.hash === location.hash && heading.getBoundingClientRect().top <= landing
        && heading.getBoundingClientRect().top > offset);
      const visible = chapters.findLast(({ heading }) => heading.getBoundingClientRect().top <= offset);
      const chapter = bottom ? chapters.at(-1) : anchored || visible || chapters[0];
      const topic = chapter.topics.findLast(({ target }) => {
        const rect = target.getBoundingClientRect();
        return rect.width > 0 && rect.top <= landing;
      });
      const label = typeof topic?.label === "function" ? topic.label() : topic?.label || chapter.introduction;
      if (topicName.textContent !== label) topicName.textContent = label;
      const active = chapter.link;
      if (active === selected) return;
      chapterName.textContent = chapter.title;
      selected = active;
      for (const { link } of chapters) {
        if (link === active) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
      const item = active.getBoundingClientRect();
      const rail = track.getBoundingClientRect();
      if (item.left < rail.left || item.right > rail.right) {
        track.scrollBy({ left: (item.left + item.right - rail.left - rail.right) / 2, behavior: "instant" });
      }
    };
    const scheduleChapter = () => {
      if (!pending) {
        pending = true;
        requestAnimationFrame(activeChapter);
      }
    };
    // The large filing tables above both simulators arrive after the initial
    // fragment jump. Keep the linked card in place until the reader takes over.
    const fragment = $(location.hash.slice(1));
    let initialCard = fragment?.matches(".nv-scenarios") ? fragment : null;
    if (initialCard) {
      const stop = () => { initialCard = null; };
      for (const event of ["pointerdown", "keydown", "wheel", "touchstart", "hashchange"]) {
        addEventListener(event, stop, { passive: true, once: true });
      }
    }
    const updateLayout = () => {
      const height = nav.offsetHeight + "px";
      if (document.body.style.getPropertyValue("--nv-jump-height") !== height) {
        document.body.style.setProperty("--nv-jump-height", height);
      }
      if (initialCard && location.hash === "#" + initialCard.id) {
        const inset = nav.offsetHeight + (parseFloat(getComputedStyle(nav).top) || 0) + 12;
        const shift = initialCard.getBoundingClientRect().top - inset;
        if (Math.abs(shift) > 1) scrollBy({ top: shift, behavior: "instant" });
      }
      scheduleChapter();
    };
    const sizing = new ResizeObserver(updateLayout);
    sizing.observe(nav);
    sizing.observe($("main"));
    new MutationObserver(updateLayout).observe(document.documentElement, { attributeFilter: ["class", "style"] });
    $("nv-statement-peer-tabs").addEventListener("click", scheduleChapter);
    nav.addEventListener("transitionend", scheduleChapter);
    addEventListener("hashchange", scheduleChapter);
    addEventListener("scroll", scheduleChapter, { passive: true });
    activeChapter();
  }

  async function fetchJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Snapshot returned HTTP " + response.status);
    return response.json();
  }

  async function start() {
    const status = $("nv-status");
    status.hidden = false;
    status.querySelector("span").textContent = "Loading the NVIDIA historical data…";
    $("nv-retry").hidden = true;
    try {
      const catalogue = peerFinancials.loadLogos().catch(() => new Map());
      [financial, market] = await Promise.all([peerFinancials.load(), fetchJson(snapshot + "2026-11-27/monthly.json")]);
      if (financial.schemaVersion !== 1 || market.schemaVersion !== 1 || financial.asOf !== market.asOf
        || financial.companies?.length !== 31 || !market.tickers.every((ticker, index) => ticker === financial.companies[index].ticker)
        || market.tickers.length !== financial.companies.length) throw new Error("The two data snapshots do not match.");
      companies = financial.companies;
      logos = await catalogue;
      wirePage();
      status.hidden = true;
      document.body.dataset.nvdaHistory = "ready";
    } catch (error) {
      console.error(error);
      status.querySelector("span").textContent = "The charts could not load. The overview and credit analysis are available below.";
      $("nv-retry").hidden = false;
    }
  }

  $("nv-retry").onclick = start;
  if (window.ResizeObserver) trackChapter();
  start();
})();
