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

  function options(select, choices, preferred = select.value) {
    select.replaceChildren(...choices.map(([value, title]) => new Option(title, value)));
    if (choices.some(([value]) => value === preferred)) select.value = preferred;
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
      const focus = name === "financial" ? el("financial-focus-period") : null;
      if (focus) {
        options(focus, rows.toReversed().map(row => [row.end, row.label]), focus.dataset.frequency === period.value ? focus.value : "");
        focus.dataset.frequency = period.value;
      }
      const showFiling = index => {
        const row = rows[index];
        if (!focus || !row) return;
        const snapshot = el("financial-focus");
        const key = period.value + view.title + row.end;
        if (focus.value === row.end && snapshot.dataset.rendered === key) return;
        focus.value = row.end;
        snapshot.dataset.rendered = key;
        table(snapshot, ["Line item", row.label + " · " + date(row.end)],
          [...view.series.map(([key, label]) => [label, format(row[key])]), ["Filed", date(row.filed)], ["Source", link(row.url, "SEC filing")]]);
      };
      renderChart(chartBox, rows, view, {
        axisLabels: rows.map(period.value === "annual" ? annualLabel : quarterLabel), selectionLabels: rows.map(annualLabel),
        ...(focus && { active: rows.findIndex(row => row.end === focus.value), onSelect: showFiling }),
      });
      if (focus) focus.onchange = () => chart.seek(chartBox, focus.value);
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

  function peerSection(history, prices, bos) {
    const frequency = el("peer-frequency");
    const period = el("peer-period");
    const selector = el("peer-metric");
    const statement = el("peer-statement");
    const first = el("peer-first");
    const second = el("peer-second");
    const windowSize = el("peer-window");
    const statements = {
      income: [["revenue", "Revenue", billions], ["growth", "Revenue growth YoY", percent], ["opIncome", "Operating income", billions], ["opMargin", "Operating margin", percent], ["netIncome", "Net income attributable to parent", billions]],
      balance: [["cash", "Cash and equivalents", billions], ["assets", "Total assets", billions], ["debt", "Debt", billions], ["equity", "Total equity", billions]],
      cash: [["ocf", "Operating cash flow", billions], ["capex", "Capital expenditures", billions], ["fcf", "Operating cash flow less capex", billions]],
    };
    const companies = new Map(Object.values(history.quarterly).flat().map(row => [row.symbol, row]));
    const choices = [...companies].map(([ticker, row]) => [ticker, `${row.name} (${ticker})`]);
    options(first, choices, "AMZN");
    options(second, choices.filter(([ticker]) => ticker !== first.value), "MSFT");
    el("peer-bos-note").textContent = `Bank of Singapore coverage dated ${date(bos.end)} · USD reference quotes as of ${date(bos.quoteDate)}. Forward P/E uses consensus earnings. A dash marks restricted or unavailable fair value.`;
    table(el("peer-bos"), ["Company", "BOS rating", "Reference price", "Fair value", "Forward P/E", "Source"],
      bos.rows.toSorted((a, b) => b.forwardPe - a.forwardPe).map(row => [
        `${companies.get(row.symbol).name} (${row.symbol})`, row.rating, dollars(row.price), dollars(row.value),
        multiple(row.forwardPe), link(row.url, `Page ${row.page}`),
      ]));
    const selectedRows = () => history[frequency.value][period.value];
    const prettyPeriod = () => period.value.replace(/(\d{4})-Q(\d)/, "Q$2 $1");

    function drawPair() {
      const chosen = [first.value, second.value];
      const rows = chosen.map(symbol => selectedRows().find(row => row.symbol === symbol));
      const labels = chosen.map(symbol => companies.get(symbol).name);
      const columns = statements[statement.value];
      const diff = (a, b, format) => {
        if (!Number.isFinite(a) || !Number.isFinite(b)) return "—";
        return format === percent ? `${(a - b).toFixed(1)} pp` : billions(a - b);
      };
      const cell = (row, key) => row ? date(row[key]) : "—";
      const metrics = columns.map(([key, label, format]) => [label, ...rows.map(row => format(row?.[key])), diff(rows[0]?.[key], rows[1]?.[key], format)]);
      table(el("peer-pair"), ["Metric", ...labels, "First minus second"], [
        ["Period start", ...rows.map(row => cell(row, "start")), "—"],
        ["Period end", ...rows.map(row => cell(row, "end")), "—"],
        ...metrics,
        ["Source", ...rows.map(row => link(row?.url, "Open filing")), "—"],
      ]);
      el("peer-pair-note").textContent = `${prettyPeriod()} · ${statement.selectedOptions[0].text} · ${chosen.join(" vs ")}`
        + (rows.some(row => !row) ? " · Filing figures unavailable for one company in the selected period." : "");
    }

    function drawPrice() {
      const [left, right] = [first.value, second.value];
      const other = new Map(prices[right]);
      const shared = prices[left].filter(([day]) => other.has(day));
      const window = windowSize.value === "all" ? shared : shared.slice(-Number(windowSize.value));
      const [base, close] = window[0];
      const rows = window.map(([day, price]) => ({ end: day, left: 100 * price / close, right: 100 * other.get(day) / other.get(base) }));
      renderChart(el("peer-price-chart"), rows, {
        title: "Indexed price comparison",
        series: [["left", left], ["right", right]], format: value => formatted(value, v => v.toFixed(1)),
      }, { marketStyle: true });
      const latest = rows.at(-1);
      el("peer-price-note").textContent = `${date(base)} to ${date(latest.end)} · 100 at the first shared close · ${left} ${percent(latest.left - 100)} · ${right} ${percent(latest.right - 100)}. Split-adjusted USD prices exclude dividends. November 2026 ends on the archive’s 25 November close.`;
    }

    function draw() {
      const peers = selectedRows();
      const columns = statements[statement.value];
      const [key, rankLabel, format] = columns.find(([key]) => key === selector.value);
      const sorted = peers.toSorted((a, b) => (b[key] ?? -Infinity) - (a[key] ?? -Infinity));
      const ranked = sorted.filter(row => Number.isFinite(row[key]));
      const low = Math.min(0, ...ranked.map(row => row[key]));
      const high = Math.max(0, ...ranked.map(row => row[key]));
      const position = value => 100 * (value - low) / (high - low || 1);
      const zero = position(0);
      const ranking = ranked.map((row, index) => {
        const line = node("div", "", "amzn-rank-row");
        if (row.symbol === "AMZN") line.setAttribute("data-amazon", "");
        const label = node("div", "", "amzn-rank-name");
        const logo = node("img");
        logo.alt = "";
        logo.width = 26;
        logo.height = 26;
        logo.src = `assets/company-logos/${row.symbol === "GOOGL" ? "GOOG" : row.symbol}.webp`;
        label.append(node("span", String(index + 1), "amzn-rank-position"), logo, row.name);
        const track = node("span", "", "amzn-rank-track");
        track.setAttribute("aria-hidden", "true");
        const bar = node("span", "", "amzn-rank-fill");
        const value = position(row[key]);
        bar.style.left = `${Math.min(zero, value)}%`;
        bar.style.width = `${Math.abs(value - zero)}%`;
        track.style.setProperty("--amzn-rank-zero", `${zero}%`);
        track.append(bar);
        line.append(label, track, node("strong", format(row[key]), "amzn-rank-value"));
        return line;
      });
      el("peer-rank").replaceChildren(...ranking);
      const amazonRank = ranked.findIndex(row => row.symbol === "AMZN");
      el("peer-rank-note").textContent = `${prettyPeriod()} · ${statement.selectedOptions[0].text} · Ranked by ${rankLabel}`
        + (amazonRank >= 0 ? ` · Amazon ranks ${amazonRank + 1} of ${ranked.length}` : " · Amazon value unavailable");
      table(el("peer-table"), ["Company", "Period end", ...columns.map(([, label]) => label), "Filing"],
        sorted.map(row => [`${row.name} (${row.symbol})`, date(row.end), ...columns.map(([metric, , format]) => format(row[metric])), link(row.url, "Open filing")]));
      table(el("peer-identity"), ["Company", "Ticker", "Listing", "Period start", "Period end", "Comparison"],
        peers.map(row => [row.name, row.symbol, row.listing, date(row.start), date(row.end), row.comparison]));
      drawPair();
    }

    function updatePeriods() {
      options(period, Object.keys(history[frequency.value]).reverse().map(key => [key, key.replace(/(\d{4})-Q(\d)/, "Q$2 $1")]));
      draw();
    }
    function updateStatement() {
      const columns = statements[statement.value].map(([key, label]) => [key, label]);
      options(selector, columns);
    }
    frequency.addEventListener("change", updatePeriods);
    period.addEventListener("change", draw);
    selector.addEventListener("change", draw);
    statement.addEventListener("change", () => { updateStatement(); draw(); });
    first.addEventListener("change", () => {
      options(second, choices.filter(([ticker]) => ticker !== first.value), second.value);
      drawPair();
      drawPrice();
    });
    second.addEventListener("change", () => { drawPair(); drawPrice(); });
    windowSize.addEventListener("change", drawPrice);
    updateStatement();
    updatePeriods();
    drawPrice();
  }

  function competitorSection(data) {
    const select = el("competitor-group");
    const metric = el("competitor-metric");
    const container = el("competitor-groups");
    const { groups, bos } = data;
    const format = value => formatted(value, v => `$${(v / 1000).toFixed(2)}B`);
    options(select, [...groups.map(group => [group.id, group.title]), ["all", "All four groups"]]);

    function draw() {
      const groupsToShow = groups.filter(group => select.value === "all" || group.id === select.value);
      container.replaceChildren(...groupsToShow.map(group => {
        const section = node("article", "", "amzn-panel amzn-competitor-group");
        const valueKey = metric.value;
        const valueFormat = valueKey === "sales" ? format : percent;
        const sorted = group.rows.toSorted((a, b) => (b[valueKey] ?? -Infinity) - (a[valueKey] ?? -Infinity));
        const ranked = sorted.filter(row => Number.isFinite(row[valueKey]));
        const lowest = Math.min(0, ...ranked.map(row => row[valueKey]));
        const highest = Math.max(0, ...ranked.map(row => row[valueKey]));
        const point = value => 100 * (value - lowest) / (highest - lowest || 1);
        const zero = point(0);
        const ranking = node("div", "", "amzn-ranking");
        ranking.setAttribute("aria-label", metric.selectedOptions[0].text);
        for (const [index, row] of ranked.entries()) {
          const line = node("div", "", "amzn-rank-row");
          line.toggleAttribute("data-amazon", row.symbol === "AMZN");
          const name = node("div", "", "amzn-rank-name");
          name.append(node("span", String(index + 1), "amzn-rank-position"), row.name);
          const track = node("span", "", "amzn-rank-track");
          track.setAttribute("aria-hidden", "true");
          track.style.setProperty("--amzn-rank-zero", `${zero}%`);
          const bar = node("span", "", "amzn-rank-fill");
          const end = point(row[valueKey]);
          bar.style.left = `${Math.min(zero, end)}%`;
          bar.style.width = `${Math.abs(end - zero)}%`;
          track.append(bar);
          line.append(name, track, node("strong", valueFormat(row[valueKey]), "amzn-rank-value"));
          ranking.append(line);
        }
        const figures = node("div", "", "amzn-table");
        const profit = group.rows.some(row => Number.isFinite(row.profit));
        table(figures, ["Company", "Reported business line", "Period end", "Sales", "YoY", ...(profit ? ["Operating income"] : []), "Filing"],
          sorted.map(row => [`${row.name} (${row.symbol})`, row.line, date(row.end), format(row.sales),
            formatted(row.growth, value => `${percent(value)} · ${row.growthBasis}`),
            ...(profit ? [format(row.profit)] : []), link(row.url, row.locator)]));
        const quotes = node("div", "", "amzn-table");
        const sourceRows = group.rows.toSorted((a, b) => (bos.quotes[b.symbol]?.pe ?? -Infinity) - (bos.quotes[a.symbol]?.pe ?? -Infinity));
        table(quotes, ["Company", "BOS rating", "Quote", "Fair value", "Forward P/E", "Source"],
          sourceRows.map(row => {
            const quote = bos.quotes[row.symbol];
            return [row.symbol, quote?.rating || "—", dollars(quote?.price), dollars(quote?.fair), multiple(quote?.pe), link(quote?.url, `Page ${quote?.page}`)];
          }));
        const rationale = node("div", "", "amzn-table");
        table(rationale, ["Company", "Listing", "Why it belongs"], group.rows.map(row => [row.name, row.listing, row.reason]));
        for (const [element, heading] of [[figures, "Reported business results"], [quotes, "BOS valuation"], [rationale, "Company and listing rationale"]]) {
          element.tabIndex = 0;
          element.setAttribute("role", "region");
          element.setAttribute("aria-label", group.title + " · " + heading);
        }
        section.append(node("h3", group.title), node("p", group.summary),
          node("p", `Ranked by ${metric.selectedOptions[0].text}. A dash marks an unavailable value.`, "amzn-note"),
          ranking, figures, node("p", group.basis, "amzn-note"),
          node("h3", "Company and listing rationale", "amzn-comparison"), rationale,
          node("h3", "BOS valuation", "amzn-comparison"),
          node("p", `Issuer-level forward P/E and USD per share. Coverage dated ${date(bos.report)}, quotes as of ${date(bos.quoteDate)}. Restricted or unavailable values remain blank.`, "amzn-note"), quotes);
        return section;
      }));
    }
    select.addEventListener("change", draw);
    metric.addEventListener("change", draw);
    draw();
    el("competitor-pdf").disabled = false;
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
    const bosWindow = el("bos-window");
    function drawBos() {
      const observations = bosWindow.value === "editions" ? data.bos.filter(row => row.url)
        : bosWindow.value === "all" ? data.bos : data.bos.slice(-Number(bosWindow.value));
      el("bos-note").textContent = `${observations.length} observations · ${date(observations[0].end)} to ${date(observations.at(-1).end)}. Quotes and fair values before 6 June 2022 are split-adjusted. “To fair value” divides the fair value by the quote and subtracts one.`;
      table(el("bos-table"), ["Publication", "Quote date", "BOS rating", "Reference price", "Fair value", "To fair value", "Forward P/E", "Source"],
        observations.toReversed().map(row => [date(row.end), date(row.quoteDate), row.rating, dollars(row.close), dollars(row.value),
          percent(row.close > 0 && Number.isFinite(row.value) ? 100 * (row.value / row.close - 1) : null),
          multiple(row.forwardPe), row.url ? link(row.url, `Page ${row.page}`) : (row.page ? `Archive p. ${row.page}` : "—")]));
    }
    bosWindow.addEventListener("change", drawBos);
    drawBos();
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
    const latestClose = data.prices.at(-1);
    const latestBos = data.bos.at(-1);
    el("price-reference-note").textContent = `The calculation divides the hypothetical price by ${dollars(reportEps)} of diluted EPS from the four quarters through ${date(quarter.end)}. Each reference keeps its original date and basis.`;
    table(el("price-reference"), ["Reference", "Date", "USD per share"], [
      ["Split-adjusted market close", date(latestClose.end), dollars(latestClose.close)],
      ["BOS reference quote", date(latestBos.quoteDate), dollars(latestBos.close)],
      [link(latestBos.url, "Fair value in BOS coverage"), date(latestBos.end), dollars(latestBos.value)],
      ["Morningstar fair value estimate", date(asOf), dollars(fairValue)],
    ]);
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
    const submit = el("print-form").querySelector('button[type="submit"]');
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
    const boxes = [...el("print-options").querySelectorAll("input")];
    const sync = () => { submit.disabled = !boxes.some(box => box.checked); };
    el("print-options").addEventListener("change", sync);
    const selectPreset = preset => {
      boxes.forEach(box => { box.checked = !box.disabled && (preset === "all" || ["peers", "market", "research"].includes(box.value)); });
      sync();
    };
    print.querySelectorAll("[data-amzn-pdf-preset]").forEach(button =>
      button.addEventListener("click", () => selectPreset(button.dataset.amznPdfPreset)));
    el("peer-pdf").addEventListener("click", () => { selectPreset("peers"); print.showModal(); });
    el("competitor-pdf").addEventListener("click", () => {
      boxes.forEach(box => { box.checked = box.value === "competitors"; });
      sync();
      print.showModal();
    });
    el("print-form").addEventListener("submit", async event => {
      event.preventDefault();
      const sections = printable.filter((_, index) => boxes[index].checked);
      if (!sections.length) return;
      const open = el("print-open");
      const peerOpen = el("peer-pdf");
      const competitorOpen = el("competitor-pdf");
      const competitorWasDisabled = competitorOpen.disabled;
      const includeTables = el("pdf-tables").checked;
      print.close();
      open.disabled = true;
      peerOpen.disabled = true;
      competitorOpen.disabled = true;
      const announce = text => [el("pdf-status"), el("peer-pdf-status"), el("competitor-pdf-status")].forEach(status => {
        status.hidden = false;
        status.textContent = text;
      });
      announce("Preparing your Amazon PDF…");
      try {
        await window.AmazonHistoryPdf.download(sections, { includeTables });
        announce("Amazon PDF downloaded.");
      } catch (error) {
        announce("The PDF could not be generated. Try again.");
        console.error(error);
      } finally {
        open.disabled = false;
        peerOpen.disabled = false;
        competitorOpen.disabled = competitorWasDisabled;
      }
    });
    window.addEventListener("beforeprint", () => {
      for (const container of document.querySelectorAll(".amzn-chart")) {
        if (container.querySelector(".amzn-print-chart")) continue;
        const snapshot = chart?.printChart(container, { width: 650, height: 290 });
        if (!snapshot) continue;
        snapshot.image.className = "amzn-print-chart";
        container.prepend(snapshot.image);
      }
    });
    window.addEventListener("afterprint", () => {
      document.querySelectorAll(".amzn-print-chart").forEach(image => image.remove());
    });
  }

  async function start() {
    const competitors = fetch("data/amzn-competitors.json?v=1").then(response => {
      if (!response.ok) throw new Error(`Competitor request returned ${response.status}`);
      return response.json();
    }).then(data => {
      if (data.schema !== 1) throw new Error("Invalid competitor snapshot");
      competitorSection(data);
    }).catch(error => {
      el("competitor-groups").append(node("p", "Competitor comparisons could not be loaded. Refresh the page to try again.", "amzn-note"));
      [el("competitor-group"), el("competitor-metric")].forEach(control => { control.disabled = true; });
      const checkbox = el("print-options").querySelector('input[value="competitors"]');
      checkbox.checked = false;
      checkbox.disabled = true;
      console.error(error);
    });
    const response = await fetch("data/amzn-history.json?v=4");
    if (!response.ok) throw new Error(`History request returned ${response.status}`);
    const data = await response.json();
    if (!chart || data.schema !== 2) throw new Error("Invalid Amazon history snapshot");
    const latestClose = data.prices.at(-1);
    window.ShareHistoryStamps?.price([{ ticker: "AMZN", value: latestClose?.close, day: latestClose?.end,
      basis: "split-adjusted close" }]);
    window.ShareHistoryStamps?.filing(data.filings.at(-1));
    periodSection("financial", data.financial, financial);
    periodSection("segment", data.financial, segmentViews);
    marketSection(data);
    peerSection(data.peers, data.peerPrices, data.peerBos);
    periodSection("credit", data.financial, { default: { title: "Liquidity and debt", series: [["liquid", "Cash and short-term investments"], ["debt", "Debt"], ["equity", "Shareholders’ equity"]] } });
    otherSections(data);
    await competitors;
    el("print-open").disabled = false;
    el("peer-pdf").disabled = false;
  }

  pageControls();
  start().catch(error => {
    window.ShareHistoryStamps?.unavailable("price", "filing");
    el("status").textContent = "Amazon’s historical data could not be loaded. Refresh the page to try again.";
    el("status").hidden = false;
    console.error(error);
  });
})();
