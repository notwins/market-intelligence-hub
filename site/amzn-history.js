(() => {
  "use strict";
  const el = id => document.getElementById(`amzn-${id}`);
  const chart = window.NvidiaCharts;
  const theme = { ink: "#33475d", grid: "#e6ddd0", zero: "#ad9c85", cursor: "#836344" };
  const colors = ["#ab4c08", "#2c5379", "#137375", "#835373", "#6d6b25", "#5d6a8f"];
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const precise = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formatted = (value, render) => Number.isFinite(value) ? render(value) : "—";
  const dollars = value => formatted(value, v => `${v < 0 ? "−" : ""}$${precise.format(Math.abs(v))}`);
  const billions = value => formatted(value, v => `${v < 0 ? "−" : ""}$${number.format(Math.abs(v) / 1000)}B`);
  const percent = value => formatted(value, v => `${v.toFixed(1).replace("-", "−")}%`);
  const multiple = value => formatted(value, v => `${v.toFixed(1)}×`);
  const currentRatio = value => formatted(value, v => `${v.toFixed(2)}×`);
  const date = value => value ? chart.date(value) : "—";
  const annualLabel = row => row.label;
  const quarterLabel = row => row.label.replace(/ (\d{2})(\d{2})$/, " ’$2");
  const segments = [["na", "North America"], ["intl", "International"], ["aws", "AWS"]];

  const financial = {
    income: { title: "Income statement", series: [["revenue", "Net sales"], ["opIncome", "Operating income"], ["netIncome", "Net income"], ["grossProfit", "Gross profit"]] },
    margin: { title: "Margins", series: [["grossMargin", "Gross margin"], ["opMargin", "Operating margin"], ["netMargin", "Net margin"]], format: percent,
      note: "Margins are derived from reported amounts. Gross margin uses net sales less Amazon’s reported cost of sales." },
    balance: { title: "Balance sheet", series: [["assets", "Total assets"], ["equity", "Shareholders’ equity"], ["debt", "Debt"], ["liquid", "Cash and short-term investments"]] },
    cash: { title: "Cash flow", series: [["ocf", "Operating cash flow"], ["netCapex", "Net property and equipment spending"], ["issuerFcf", "Free cash flow"]],
      note: "Free cash flow is operating cash flow less property and equipment spending after proceeds and incentives, following Amazon’s reported definition." },
  };
  const segmentViews = {
    sales: { title: "Segment net sales", series: segments.map(([key, name]) => [key + "Sales", name]) },
    profit: { title: "Segment operating income", series: segments.map(([key, name]) => [key + "Profit", name]) },
    margin: { title: "Segment operating margin", series: segments.map(([key, name]) => [key + "Margin", name]), format: percent },
    products: { title: "Revenue breakdown", series: [["online", "Online stores"], ["sellers", "Third-party seller services"], ["aws", "AWS"], ["ads", "Advertising"], ["subscriptions", "Subscriptions"], ["physical", "Physical stores"]],
      note: "Amazon introduced some of these categories during the archive window. Earlier disclosures and definitions vary. The chart omits the small Other category." },
  };
  const marketViews = {
    price: { title: "Share price", series: [["close", "Split-adjusted close"]], format: dollars },
    trailing: { title: "Trailing price-to-earnings", series: [["trailingPe", "Trailing P/E"]], format: multiple,
      note: "Estimated market cap divided by trailing net income using filings available on the price date. Unavailable or non-positive earnings leave a gap." },
    book: { title: "Price-to-book", series: [["book", "Price / last filed book value"]], format: multiple,
      note: "Estimated market cap divided by common equity from the latest filing available on the price date." },
    cap: { title: "Estimated market capitalisation", series: [["marketCap", "Estimated market cap"]], format: v => formatted(v, amount => billions(amount * 1000)),
      note: "Estimate based on the archived close and most recent share count available at the time. The table shows the share-count date." },
    bosPrices: { title: "BOS quote and fair value", series: [["close", "BOS quote"], ["value", "Fair value in BOS coverage"]], format: dollars, source: "bos" },
    bosPe: { title: "BOS consensus forward P/E", series: [["forwardPe", "BOS consensus forward P/E"]], format: multiple, source: "bos" },
    bosEps: { title: "BOS implied forward EPS", series: [["impliedEps", "Implied forward EPS"]], format: dollars, source: "bos",
      note: "Calculated as split-adjusted BOS quote divided by its same-observation forward P/E. The archived estimates may roll to a new forecast period over time." },
    annual: { title: "Morningstar annual valuation", series: [["trailingPe", "Price / earnings"], ["book", "Price / book"], ["sales", "Price / sales"]], format: multiple, source: "valuation",
      note: "Calendar-year observations from the 21 November 2026 Morningstar capture. Providers can use different valuation methodology." },
  };
  const events = [
    { month: "2017-08", label: "Whole Foods closes", date: "28 Aug 2017", body: "Amazon completed its Whole Foods Market acquisition.", url: "https://www.sec.gov/Archives/edgar/data/1018724/0001018724-18-000005-index.htm" },
    { month: "2020-07", label: "Q2 2020 results", date: "30 Jul 2020", body: "Amazon reported $88.9B of Q2 sales, up 40% against the prior-year quarter.", url: "https://www.sec.gov/Archives/edgar/data/1018724/0001018724-20-000021-index.htm" },
    { month: "2022-06", label: "20-for-1 split", date: "6 Jun 2022", body: "Split-adjusted trading began on 6 June after the 20-for-1 split took effect on 3 June.", url: "https://ir.aboutamazon.com/faqs/default.aspx" },
    { month: "2026-02", label: "FY2025 results", date: "5 Feb 2026", body: "Amazon reported FY2025 net sales of $717B and operating income of $80B.", url: "https://www.sec.gov/Archives/edgar/data/1018724/000101872426000002/amzn-20251231xex991.htm" },
    { month: "2026-10", label: "Q3 2026 results", date: "29 Oct 2026", body: "AWS sales reached $46B, while trailing free cash flow fell to an outflow of $42B.", url: "https://www.sec.gov/Archives/edgar/data/1018724/000101872426000038/amzn-20260930xex991.htm" },
  ];

  function node(tag, content, className) {
    const result = document.createElement(tag);
    if (content instanceof Node) result.append(content);
    else result.textContent = content ?? "";
    if (className) result.className = className;
    return result;
  }

  function link(url, title) {
    if (!url || !url.startsWith("https://")) return "—";
    const anchor = node("a", title);
    anchor.href = url;
    return anchor;
  }

  function table(container, headings, rows) {
    const result = node("table");
    const header = result.createTHead().insertRow();
    for (const label of headings) {
      const cell = node("th", label);
      cell.scope = "col";
      header.append(cell);
    }
    const body = result.createTBody();
    for (const row of rows) {
      const line = body.insertRow();
      row.forEach((value, index) => {
        const cell = node(index === 0 ? "th" : "td", value);
        if (index === 0) cell.scope = "row";
        line.append(cell);
      });
    }
    container.replaceChildren(result);
  }

  function renderChart(container, rows, view, options = {}) {
    const format = view.format || billions;
    const series = view.series.map(([key, label], index) => ({
      label, color: colors[index], dash: index > 2 ? [5, 3] : [], values: rows.map(row => row[key]),
    }));
    chart.render(container, {
      title: view.title, dates: rows.map(row => row.end), theme, series, format, axis: format,
      zero: !options.marketStyle, ...options,
    });
  }

  function printSelection(anchor, summary) {
    let note = anchor.querySelector(".amzn-print-note");
    if (!note) {
      note = node("p", "", "amzn-print-note");
      anchor.append(note);
    }
    note.textContent = summary;
  }

  function periodSection(name, history, views) {
    const select = el(`${name}-kind`);
    const period = el(`${name}-period`);
    const draw = () => {
      const rows = history[period.value];
      const view = views[select?.value || "default"];
      const format = view.format || billions;
      const title = el(`${name}-title`);
      const note = el(`${name}-note`);
      const chartBox = el(`${name}-chart`);
      printSelection(chartBox.previousElementSibling, `${period.selectedOptions[0].text} · ${rows[0].label} to ${rows.at(-1).label}`);
      if (title) title.textContent = view.title;
      if (note) note.textContent = view.note || (name === "segment" && period.value === "quarterly"
        ? "Q4 segment amounts use fiscal-year less nine-month results where available." : "Fiscal years end on 31 December.");
      renderChart(chartBox, rows, view, {
        axisLabels: rows.map(period.value === "annual" ? annualLabel : quarterLabel), selectionLabels: rows.map(annualLabel),
      });
      const more = name === "credit" ? [["currentRatio", "Current ratio", currentRatio]] : [];
      table(el(`${name}-table`), ["Period", ...view.series.map(([, label]) => label), ...more.map(([, label]) => label), "Filing"],
        rows.toReversed().map(row => [row.label, ...view.series.map(([key]) => format(row[key])),
          ...more.map(([key, , formatter]) => formatter(row[key])), link(row.url, "SEC filing")]));
    };
    select?.addEventListener("change", draw);
    period.addEventListener("change", draw);
    document.querySelectorAll(`[data-amzn-${name}]`).forEach(anchor => anchor.addEventListener("click", () => {
      select.value = anchor.getAttribute(`data-amzn-${name}`);
      if (name === "financial") period.value = "quarterly";
      draw();
    }));
    draw();
  }

  function marketSection(data) {
    const select = el("market-kind");
    const range = el("market-range");
    const eventButtons = new Map();
    const monthlyBos = new Map(data.bos.map(row => [row.end.slice(0, 7), row]));
    const bos = data.market.map(row => monthlyBos.get(row.label) || { end: row.label + "-01", missing: true });
    let selectedEvent;
    function draw() {
      const view = marketViews[select.value];
      const annual = view.source === "valuation";
      const price = select.value === "price";
      const source = annual ? data.valuation : view.source === "bos" ? bos : price ? data.prices : data.market;
      const limit = range.value === "all" ? source.length : Number(range.value) / (annual ? 12 : 1);
      const rows = source.slice(-limit);
      const active = price && selectedEvent ? rows.findIndex(row => row.label === selectedEvent.month) : -1;
      const annotations = price ? events.flatMap(event => {
        const index = rows.findIndex(row => row.label === event.month);
        return index < 0 ? [] : [{ index, color: colors[0] }];
      }) : [];
      el("market-title").textContent = view.title;
      printSelection(el("market-title").parentElement, `${range.selectedOptions[0].text} · ${date(rows[0].end)} to ${date(rows.at(-1).end)}`);
      el("market-note").textContent = view.note || (view.source === "bos"
        ? "The chart uses the latest available BOS coverage observation in each report month. Quotes and fair values are split-adjusted. The coverage date and quote date are shown in the table."
        : "The last observation is 25 November 2026. November is a partial month.");
      renderChart(el("market-chart"), rows, view, { marketStyle: true, active: active >= 0 ? active : undefined, annotations,
        axisLabels: annual ? rows.map(row => row.end.slice(0, 4)) : undefined,
        selectionLabels: rows.map(row => annual ? row.end.slice(0, 4) : row.missing ? chart.date(row.end.slice(0, 7)) : date(row.end)) });
      const extra = price ? [["Close as traded", row => dollars(row.traded)]] : view.source === "bos"
        ? [["Quote date", row => date(row.quoteDate)], ["BOS rating", row => row.rating || "—"]]
        : {
          trailing: [["Earnings period", row => date(row.earningsEnd)], ["Disclosure date", row => date(row.disclosed)]],
          book: [["Book period", row => date(row.bookEnd)], ["Disclosure date", row => date(row.bookDisclosed)]],
          cap: [["Share count date", row => date(row.sharesDate)], ["Basis", row => row.capBasis || "—"]],
        }[select.value] || [];
      table(el("market-table"), [annual ? "Year" : view.source === "bos" ? "BOS report date" : "Close date", ...view.series.map(([, label]) => label), ...extra.map(([label]) => label)],
        rows.toReversed().filter(row => !row.missing).map(row => [annual ? row.end.slice(0, 4) : date(row.end), ...view.series.map(([key]) => view.format(row[key])),
          ...extra.map(([, render]) => render(row))]));
    }
    function filterChanged() {
      selectedEvent = undefined;
      for (const button of eventButtons.values()) button.setAttribute("aria-pressed", "false");
      el("event-detail").replaceChildren();
      draw();
    }
    select.addEventListener("change", filterChanged);
    range.addEventListener("change", filterChanged);
    for (const event of events) {
      const button = node("button", event.label);
      button.type = "button";
      button.setAttribute("aria-pressed", "false");
      eventButtons.set(event, button);
      button.addEventListener("click", () => {
        selectedEvent = event;
        select.value = "price";
        range.value = "all";
        for (const [item, control] of eventButtons) control.setAttribute("aria-pressed", String(item === event));
        el("event-detail").replaceChildren(`${event.date} · ${event.body} `, link(event.url, "Source"));
        draw();
      });
      el("event-buttons").append(button);
    }
    table(el("macro-event-table"), ["Event", "Date", "Prior close", "First session", "Return", "Fifth session", "Return"],
      data.events.map(row => [link(row.url, row.name), date(row.end), date(row.priorDate), date(row.firstDate), percent(row.firstReturn), date(row.fifthDate), percent(row.fifthReturn)]));
    draw();
  }

  function peerSection(peers) {
    const selector = el("peer-metric");
    const statement = el("peer-statement");
    const metrics = { revenue: billions, growth: percent, opIncome: billions, opMargin: percent };
    const statements = {
      income: [["revenue", "Revenue", billions], ["growth", "Revenue growth YoY", percent], ["opIncome", "Operating income", billions], ["opMargin", "Operating margin", percent], ["netIncome", "Net income to common shareholders", billions]],
      balance: [["cash", "Cash and equivalents", billions], ["assets", "Total assets", billions], ["debt", "Debt", billions], ["equity", "Total equity", billions]],
      cash: [["ocf", "Operating cash flow", billions], ["capex", "Capital expenditures", billions], ["fcf", "Operating cash flow less capex", billions]],
    };
    table(el("peer-identity"), ["Company", "Ticker", "Listing", "Fiscal period", "Comparison"],
      peers.map(row => [row.name, row.symbol, row.listing, row.fiscal, row.comparison]));
    const draw = () => {
      const key = selector.value;
      const sorted = peers.toSorted((a, b) => (b[key] ?? -Infinity) - (a[key] ?? -Infinity));
      const ranked = sorted.filter(row => Number.isFinite(row[key]));
      const max = Math.max(1, ...ranked.map(row => Math.abs(row[key])));
      const ranking = ranked.map(row => {
        const line = node("div", "", "amzn-rank-row");
        if (row.symbol === "AMZN") line.setAttribute("data-amazon", "");
        const label = node("div", "", "amzn-rank-name");
        const logo = node("img");
        logo.alt = "";
        logo.width = 26;
        logo.height = 26;
        logo.src = `assets/company-logos/${row.symbol === "GOOGL" ? "GOOG" : row.symbol}.webp`;
        label.append(logo, row.name);
        const track = node("span", "", "amzn-rank-track");
        track.setAttribute("aria-hidden", "true");
        const bar = node("span", "", "amzn-rank-fill");
        bar.style.width = `${100 * Math.abs(row[key]) / max}%`;
        track.append(bar);
        line.append(label, track, node("strong", metrics[key](row[key]), "amzn-rank-value"));
        return line;
      });
      el("peer-rank").replaceChildren(...ranking);
      printSelection(el("peer-rank").previousElementSibling, `Rank by ${selector.selectedOptions[0].text} · ${statement.selectedOptions[0].text} comparison`);
      const columns = statements[statement.value];
      table(el("peer-table"), ["Company", ...columns.map(([, label]) => label), "Filing"],
        sorted.map(row => [`${row.name} (${row.symbol})`, ...columns.map(([metric, , format]) => format(row[metric])), link(row.url, "Open filing")]));
    };
    selector.addEventListener("change", draw);
    statement.addEventListener("change", draw);
    draw();
  }

  function otherSections(data) {
    const quarter = data.financial.quarterly.at(-1);
    const notes = el("credit-notes");
    const liquidity = node("article");
    liquidity.append(node("h3", "September balance sheet"), node("p", `${billions(quarter.liquid)} of cash and short-term investments, ${billions(quarter.debt)} of debt and a current ratio of ${quarter.currentRatio.toFixed(2)}×.`));
    notes.append(liquidity);
    for (const { agency, rating, outlook, scope, url, evidence } of data.credit) {
      const card = node("article");
      const dated = evidence.length === 10 ? date(evidence) : evidence;
      card.append(node("h3", agency), node("p", [rating, outlook, scope, dated].filter(Boolean).join(" · ")), link(url, "Rating evidence"));
      notes.append(card);
    }
    table(el("bos-table"), ["Publication", "Quote date", "BOS rating", "Reference price", "Fair value", "Forward P/E", "Source"],
      data.bos.slice(-3).toReversed().map(row => [date(row.end), date(row.quoteDate), row.rating, dollars(row.close), dollars(row.value), multiple(row.forwardPe), link(row.url, "Page 4")]));
    const selector = el("filing-filter");
    const filings = () => table(el("filing-table"), ["Period ended", "Form", "Filed", "SEC archive"], data.filings.toReversed()
      .filter(row => selector.value === "all" || row.form === selector.value)
      .map(row => [date(row.end), row.form, date(row.filed), link(row.url, "Filing documents")]));
    selector.addEventListener("change", filings);
    filings();
    const result = el("price-result");
    const clear = () => { result.textContent = "Enter a share price to compare valuation."; };
    const trailing = data.financial.quarterly.slice(-4);
    const reportEps = trailing.every(row => Number.isFinite(row.eps)) ? trailing.reduce((sum, row) => sum + row.eps, 0) : null;
    const { value: fairValue, asOf } = data.fairValue;
    if (reportEps) el("price-basis").textContent = `The sum of four reported diluted EPS figures through 30 September 2026 is ${dollars(reportEps)}. Morningstar’s fair value is dated ${date(asOf)}. The historical P/E chart instead divides market cap by trailing net income.`;
    el("price-form").addEventListener("submit", event => {
      event.preventDefault();
      const price = el("price").valueAsNumber;
      if (!(price > 0)) return;
      const display = node("dl");
      const values = [["Scenario price", dollars(price)], ["Implied trailing P/E", multiple(reportEps > 0 ? price / reportEps : null)], ["Move to fair value", percent(100 * (fairValue / price - 1))]];
      for (const [label, value] of values) {
        const item = node("div");
        item.append(node("dt", label), node("dd", value));
        display.append(item);
      }
      result.replaceChildren(display);
    });
    el("price-form").addEventListener("reset", clear);
    el("price").addEventListener("input", clear);
  }

  function pageControls() {
    const nav = document.querySelector(".amzn-jump");
    const links = [...nav.querySelectorAll("a")];
    const sections = links.map(anchor => document.querySelector(anchor.hash));
    const highlight = () => {
      const bottom = nav.getBoundingClientRect().bottom + 16;
      const active = sections.findLastIndex(section => section.getBoundingClientRect().top <= bottom);
      links.forEach((anchor, i) => i === Math.max(active, 0) ? anchor.setAttribute("aria-current", "location") : anchor.removeAttribute("aria-current"));
    };
    let pending = false;
    window.addEventListener("scroll", () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => { highlight(); pending = false; });
    }, { passive: true });
    new ResizeObserver(() => {
      document.body.style.setProperty("--amzn-jump-size", `${nav.offsetHeight}px`);
      highlight();
    }).observe(nav);
    const tour = el("tour");
    const steps = [
      ["results", "Latest results", "Start with AWS growth, Amazon’s operating margin and trailing cash flow."],
      ["financials", "Financial history", "Switch between annual and quarterly results and open the underlying filings."],
      ["segments", "Amazon’s business segments", "Compare sales, margins and operating profit in North America, International and AWS."],
      ["market", "Market history", "Browse the split-adjusted price series, valuations and market milestones."],
      ["research", "Equity coverage and research", "Compare BOS’s November coverage ratings with Morningstar’s research conclusions."],
    ];
    let step = 0;
    function showStep() {
      const [id, title, text] = steps[step];
      el("tour-progress").textContent = `${step + 1} of ${steps.length}`;
      el("tour-title").textContent = title;
      el("tour-text").textContent = text;
      el("tour-link").href = `#${id}`;
      el("tour-prev").disabled = step === 0;
      el("tour-next").disabled = step === steps.length - 1;
    }
    el("tour-open").addEventListener("click", () => { step = 0; showStep(); tour.showModal(); });
    el("tour-prev").addEventListener("click", () => { step--; showStep(); });
    el("tour-next").addEventListener("click", () => { step++; showStep(); });
    el("tour-link").addEventListener("click", () => tour.close());

    const print = el("print");
    const printable = [document.getElementById("results"), ...sections.slice(1)];
    for (const section of printable) {
      const label = node("label");
      const box = node("input");
      box.type = "checkbox";
      box.defaultChecked = true;
      box.value = section.id;
      label.append(box, section.querySelector("h2").textContent);
      el("print-options").append(label);
    }
    el("print-open").addEventListener("click", () => print.showModal());
    el("print-close").addEventListener("click", () => print.close());
    el("print-form").addEventListener("submit", event => {
      event.preventDefault();
      el("print-options").querySelectorAll("input").forEach(box => {
        document.getElementById(box.value).toggleAttribute("data-amzn-print-exclude", !box.checked);
      });
      print.close();
      window.print();
    });
    window.addEventListener("beforeprint", () => {
      for (const container of document.querySelectorAll(".amzn-chart")) {
        if (container.closest("[data-amzn-print-exclude]") || container.querySelector(".amzn-print-chart")) continue;
        const snapshot = chart?.printChart(container, { width: 650, height: 290 });
        if (!snapshot) continue;
        snapshot.image.className = "amzn-print-chart";
        container.prepend(snapshot.image);
      }
    });
    window.addEventListener("afterprint", () => {
      printable.forEach(section => section.removeAttribute("data-amzn-print-exclude"));
      document.querySelectorAll(".amzn-print-chart").forEach(image => image.remove());
    });
  }

  async function start() {
    const response = await fetch("data/amzn-history.json?v=3");
    if (!response.ok) throw new Error(`History request returned ${response.status}`);
    const data = await response.json();
    if (!chart || data.schema !== 1) throw new Error("Invalid Amazon history snapshot");
    periodSection("financial", data.financial, financial);
    periodSection("segment", data.financial, segmentViews);
    marketSection(data);
    peerSection(data.peers);
    periodSection("credit", data.financial, { default: { title: "Liquidity and debt", series: [["liquid", "Cash and short-term investments"], ["debt", "Debt"], ["equity", "Shareholders’ equity"]] } });
    otherSections(data);
  }

  pageControls();
  start().catch(error => {
    el("status").textContent = "Amazon’s historical data could not be loaded. Refresh the page to try again.";
    el("status").hidden = false;
    console.error(error);
  });
})();
