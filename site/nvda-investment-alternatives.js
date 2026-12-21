(() => {
  "use strict";

  const section = document.getElementById("investment-alternatives");
  if (!section) return;

  const status = document.getElementById("nv-alt-status");
  const cards = document.getElementById("nv-alt-cards");
  const benchmarkData = document.getElementById("nv-alt-benchmark-data");
  const dataLink = document.getElementById("nv-alt-exact-data");
  const filingsLink = document.getElementById("nv-alt-filing-history");
  const priceArchive = "https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/nvda-history/2026-11-27/monthly.json";
  const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const share = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
  const preciseShare = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 });
  const axisNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const signedNumber = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero", maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
  const countryFlags = {
    "United States": ["us"], Taiwan: ["tw"], China: ["cn"], "China (PRC)": ["cn"],
    "China (including Hong Kong)": ["cn", "hk"], "Mainland China (excluding Hong Kong)": ["cn"],
    "Hong Kong": ["hk"], Japan: ["jp"], "South Korea": ["kr"], Singapore: ["sg"],
    Netherlands: ["nl"], Germany: ["de"], "United Kingdom": ["gb"],
  };
  const geographyColors = {
    "United States": "#376782", Taiwan: "#32684c", China: "#a05a52", "China (PRC)": "#a05a52",
    "China (including Hong Kong)": "#a05a52", "Mainland China (excluding Hong Kong)": "#a05a52",
    "Hong Kong": "#a46b45", Japan: "#946d39", "South Korea": "#4e6e9a", Singapore: "#8a4f6e",
    Netherlands: "#876240", Germany: "#6c6443", "United Kingdom": "#595b86",
    EMEA: "#6e588b", "EMEA (excluding the Netherlands)": "#6e588b", Europe: "#6e588b",
    "Asia-Pacific": "#3f7874", "Other Asia-Pacific": "#3f7874", "Rest of Asia": "#3f7874",
    "Other Americas": "#867451",
  };
  const priceListings = {
    TSM: ["TSM ADR", "USD"], ARM: ["ARM ADS", "USD"], ASML: ["ASML.AS", "EUR"],
  };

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

  const divide = (value, total) => Number.isFinite(value) && total > 0 ? value / total : null;
  const fcf = ({ operatingCashFlow, cashCapex }) => Number.isFinite(operatingCashFlow) && Number.isFinite(cashCapex)
    ? operatingCashFlow - cashCapex : null;
  const amount = (label, key) => ({ label, read: values => values[key] });
  const margins = [
    { label: "Gross margin", short: "Gross", direction: 1, color: "#376782", read: a => divide(a.grossProfit, a.revenue) },
    { label: "Operating margin", short: "Operating", direction: 1, color: "#32684c", read: a => divide(a.operatingIncome, a.revenue) },
    { label: "Free cash flow margin", short: "Free cash flow", direction: 1, color: "#6e588b", read: a => divide(fcf(a), a.revenue) },
  ];
  const leverage = { label: "Liabilities / assets", direction: -1, color: "#946d39", read: a => divide(a.liabilities, a.assets) };
  const measures = [
    amount("Revenue", "revenue"), margins[0], margins[1],
    amount("Operating cash flow", "operatingCashFlow"), amount("Cash capital spending", "cashCapex"),
    { label: "Free cash flow", read: fcf }, margins[2],
    amount("Total assets", "assets"), amount("Total liabilities", "liabilities"), leverage,
  ];
  const display = (value, format) => Number.isFinite(value) ? format(value) : "—";
  const money = value => number.format(value / 1000);

  function metrics(company) {
    const panel = el("div", "", "nv-alt-profile");
    const revenue = el("p", "", "nv-alt-revenue");
    revenue.append(el("span", "Revenue"), el("strong", company.currency + " " + money(company.amounts.revenue) + "B"));
    const barChart = el("figure", "", "nv-alt-margins");
    barChart.append(el("figcaption", "Margins"));
    const values = margins.map(metric => metric.read(company.amounts));
    // Keep the zero line visible for loss-making companies.
    const min = Math.min(0, Math.floor(Math.min(...values) * 2) / 2);
    const max = Math.max(1, Math.ceil(Math.max(...values) * 2) / 2);
    const range = max - min;
    const list = el("dl");
    list.style.setProperty("--nv-alt-zero", 100 * -min / range + "%");
    for (const [index, metric] of margins.entries()) {
      const value = values[index];
      const row = el("div", "", "nv-alt-margin-row");
      const track = el("span", "", "nv-alt-margin-track");
      const bar = el("span", "", "nv-alt-margin-mark");
      track.setAttribute("aria-hidden", "true");
      bar.style.insetInlineStart = 100 * (Math.min(0, value) - min) / range + "%";
      bar.style.width = 100 * Math.abs(value) / range + "%";
      bar.style.backgroundColor = value < 0 ? "var(--nv-alt-lower)" : metric.color;
      track.append(bar);
      row.append(el("dt", metric.short), el("dd", display(value, share.format), "nv-alt-margin-value"), track);
      list.append(row);
    }
    const axis = el("div", "", "nv-alt-margin-axis");
    axis.setAttribute("aria-hidden", "true");
    const labels = el("div");
    labels.append(el("span", share.format(min)), el("span", share.format(max)));
    if (min < 0) {
      const zero = el("span", "0%", "nv-alt-axis-zero");
      zero.style.insetInlineStart = 100 * -min / range + "%";
      labels.append(zero);
    }
    axis.append(labels);
    barChart.append(list, axis);
    panel.append(revenue, barChart);
    return panel;
  }

  function fiscalEnd(company) {
    const period = el("time", date.format(new Date(company.fiscalEnd)));
    period.dateTime = company.fiscalEnd;
    return period;
  }

  function geography(company) {
    const block = el("div", "", "nv-alt-geography");
    const heading = el("div", "", "nv-alt-geo-heading");
    heading.append(el("h5", "Revenue by country or region"), link("Disclosure ↗", company.geographySource));
    const stack = el("div", "", "nv-alt-geo-stack");
    stack.setAttribute("aria-hidden", "true");
    const list = el("dl", "", "nv-alt-geo-list");
    const entries = Object.entries(company.geography);
    const positive = entries.reduce((sum, [, value]) => sum + Math.max(value, 0), 0);
    for (const [label, value] of entries) {
      const ratio = value / company.amounts.revenue;
      const color = geographyColors[label] || "#798378";
      const country = el("div", "", value < 0 ? "nv-alt-geo-adjustment" : "");
      const name = el("dt");
      if (value >= 0) {
        const swatch = el("i", "", "nv-alt-geo-swatch");
        swatch.setAttribute("aria-hidden", "true");
        swatch.style.backgroundColor = color;
        name.append(swatch);
      }
      for (const code of countryFlags[label] || []) {
        const flag = el("img", "", "nv-alt-flag");
        flag.src = "assets/news-flags/" + code + ".svg";
        flag.alt = "";
        flag.width = 19;
        flag.height = 14;
        flag.loading = "lazy";
        name.append(flag);
      }
      name.append(el("span", label));
      country.append(name, el("dd", preciseShare.format(ratio)));
      list.append(country);
      if (value > 0) {
        const segment = el("span");
        segment.style.width = 100 * value / positive + "%";
        segment.style.backgroundColor = color;
        segment.title = label + " · " + preciseShare.format(ratio);
        stack.append(segment);
      }
    }
    block.append(heading, stack, list, el("p", company.geographyBasis + ".", "nv-alt-basis"));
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
    const items = [company, benchmark];
    for (const metric of [{ label: "Fiscal year ended" }, ...measures]) {
      const row = body.insertRow();
      const heading = el("th", metric.label);
      heading.scope = "row";
      row.append(heading);
      if (!metric.read) {
        for (const item of items) row.insertCell().append(fiscalEnd(item));
        continue;
      }
      const values = items.map(item => metric.read(item.amounts));
      const mixed = values.every(Number.isFinite) && values[0] !== values[1];
      const format = metric.direction
        ? (mixed && share.format(values[0]) === share.format(values[1]) ? preciseShare.format : share.format)
        : money;
      for (const [index, value] of values.entries()) {
        const cell = row.insertCell();
        cell.textContent = display(value, format);
        if (!metric.direction || !mixed) continue;
        const leads = metric.direction * (value - values[1 - index]) > 0;
        cell.className = leads ? "nv-alt-ratio-lead" : "nv-alt-ratio-trail";
        cell.append(el("span", leads ? " (leads on this ratio)" : " (trails on this ratio)", "nv-alt-sr"));
      }
    }
    const key = el("p", "", "nv-alt-ratio-key");
    key.append(el("strong", "Green leads"), " · Higher margins and lower liabilities / assets");
    container.append(table, key);
    return container;
  }

  const historyRequests = new Map();
  const price = { label: "Share price", color: "#376782", direction: 1 };

  function loadHistory(url) {
    if (!historyRequests.has(url)) {
      const request = fetch(url, { signal: AbortSignal.timeout(15000) }).then(response => {
        if (!response.ok) throw new Error("History returned HTTP " + response.status);
        return response.json();
      }).catch(error => {
        historyRequests.delete(url);
        throw error;
      });
      historyRequests.set(url, request);
    }
    return historyRequests.get(url);
  }

  async function historySeries(ticker, company, metric) {
    if (metric === price) {
      const archive = await loadHistory(priceArchive);
      const index = archive.tickers.indexOf(ticker);
      if (archive.schemaVersion !== 1 || index < 0) throw new Error("Price listing missing from the archive");
      const [listing, currency] = priceListings[ticker] || [ticker, "USD"];
      const points = Object.entries(archive.months).sort(([a], [b]) => a.localeCompare(b)).slice(-61).map(([period, row]) => {
        const observed = row["Close Date"][index];
        const value = row["Split-adjusted Close"][index];
        return observed?.startsWith(period) && value > 0
          ? { period, date: observed, value } : { period, value: null };
      });
      await window.MarketPrices?.refresh();
      const lastDate = points.findLast(point => point.date)?.date || "";
      const symbol = ticker === "ASML" ? "ASML.AS" : ticker;
      const quote = window.NvdaPeerFinancials.dailyClose({ symbol, quoteCurrency: currency }, lastDate);
      if (quote?.date > lastDate) {
        points.push({ period: quote.date.slice(0, 7), date: quote.date, value: quote.price });
      }
      return {
        points, unit: currency, axis: axisNumber.format, format: number.format,
        basis: listing + " · " + currency + " · Monthly archive"
          + (quote?.date > lastDate ? (quote.retained || quote.stale ? " + retained close" : " + latest daily close") : "")
          + " · Split-adjusted closes · Dividends excluded",
      };
    }
    const filings = await loadHistory(filingsLink.href);
    const prior = filings.companies[ticker];
    if (filings.schemaVersion !== 1 || !Array.isArray(prior)) throw new Error("Filing history missing for " + ticker);
    const latestYear = Number(company.fiscalEnd.slice(0, 4));
    const annual = new Map([...prior, company].map(item => [item.fiscalEnd.slice(0, 4), item]));
    const points = Array.from({ length: 5 }, (_, index) => {
      const period = String(latestYear - 4 + index);
      const row = annual.get(period);
      return row
        ? { period, date: row.fiscalEnd, value: metric.read(row.amounts), filing: row.filing }
        : { period, value: null };
    });
    const unit = metric.direction ? "%" : company.currency + "B";
    return {
      points, unit, axis: metric.direction ? share.format : value => axisNumber.format(value / 1000),
      format: metric.direction ? share.format : money,
      basis: metric.direction ? "Annual filings · Fiscal year-end" : "Annual filings · Billions of " + company.currency,
    };
  }

  function historyChange(metric, earlier, later) {
    if (!Number.isFinite(earlier) || !Number.isFinite(later)) return "—";
    if (metric === price) return signedNumber.format(100 * (later / earlier - 1)) + "%";
    if (metric.direction) return signedNumber.format(100 * (later - earlier)) + " pp";
    return signedNumber.format((later - earlier) / 1000) + "B";
  }

  function historyTable(data, metric) {
    const table = el("table", "", "nv-alt-history-table");
    const header = table.createTHead().insertRow();
    const isPrice = metric === price;
    const headings = [isPrice ? "Close date" : "Fiscal year ended", "Value (" + data.unit + ")", isPrice ? "Price change" : "YoY", "Filing"];
    for (const label of isPrice ? headings.slice(0, 3) : headings) {
      const cell = el("th", label);
      cell.scope = "col";
      header.append(cell);
    }
    const body = table.createTBody();
    data.points.forEach((point, index) => {
      if (isPrice && !point.date) return;
      const row = body.insertRow(0);
      const heading = el("th", point.date ? date.format(new Date(point.date)) : "FY " + point.period);
      heading.scope = "row";
      row.append(heading);
      row.insertCell().textContent = display(point.value, data.format);
      row.insertCell().textContent = historyChange(metric, data.points[index - 1]?.value, point.value);
      if (!isPrice) row.insertCell().append(point.filing ? link("Filing ↗", point.filing) : "—");
    });
    return table;
  }

  function history(ticker, company) {
    const details = el("details", "", "nv-alt-details nv-alt-history");
    const label = el("label", "Measure", "nv-alt-history-picker");
    const select = el("select");
    for (const [title, metrics] of [
      ["Price", [price]], ["Annual ratios", [...margins, leverage]], ["Annual financials", measures.filter(metric => !metric.direction)],
    ]) {
      const group = el("optgroup");
      group.label = title;
      group.append(...metrics.map(metric => new Option(metric.label)));
      select.append(group);
    }
    label.append(select);
    const message = el("p", "", "nv-alt-basis");
    message.setAttribute("role", "status");
    const body = el("div", "", "nv-alt-history-content");
    const range = el("div", "", "nv-alt-history-range");
    const basis = el("p", "", "nv-alt-basis");
    const plot = el("div", "", "nv-chart nv-chart-small");
    plot.id = "nv-alt-history-" + ticker.toLowerCase();
    const values = el("details", "", "nv-alt-history-values");
    const table = el("div", "", "nv-alt-history-scroll");
    table.tabIndex = 0;
    table.setAttribute("role", "region");
    table.setAttribute("aria-label", ticker + " historical values");
    const sources = el("p");
    sources.append(link("Published price archive ↗", priceArchive), " · ",
      link("Shared daily closing-price feed ↗", "https://github.com/notwins/market-intelligence-hub/tree/market-prices"));
    values.append(el("summary", "Values and sources"), table, sources);
    body.append(range, basis, plot, values);
    body.hidden = true;
    details.append(el("summary", "Five-year price & financials"), label, message, body);

    let requestId = 0;
    let activeMeasure;
    async function draw() {
      if (!details.open || activeMeasure === select.value) return;
      const id = ++requestId;
      const metric = [price, ...measures].find(item => item.label === select.value);
      activeMeasure = null;
      body.hidden = true;
      message.hidden = false;
      message.textContent = "Loading history…";
      try {
        const data = await historySeries(ticker, company, metric);
        if (id !== requestId) return;
        const { points } = data;
        const observations = points.filter(point => Number.isFinite(point.value));
        const first = observations[0], last = observations.at(-1);
        if (!first) throw new Error("No observations for " + ticker + " " + metric.label);
        const chart = window.NvidiaCharts;
        const magnitude = last.value - first.value;
        const change = el("strong", historyChange(metric, first.value, last.value), "nv-alt-history-change");
        change.title = "Change from first to last observation";
        if (metric.direction && magnitude) {
          change.classList.add(metric.direction * magnitude > 0 ? "nv-alt-ratio-lead" : "nv-alt-ratio-trail");
        }
        range.replaceChildren(
          el("span", date.format(new Date(first.date)) + " – " + date.format(new Date(last.date))), change,
        );
        basis.textContent = data.basis;
        table.replaceChildren(historyTable(data, metric));
        sources.hidden = metric !== price;
        message.hidden = true;
        body.hidden = false;
        chart.render(plot, {
          title: ticker + " " + metric.label,
          dates: points.map(point => point.date || point.period),
          axisLabels: points.map(point => metric === price ? chart.date(point.period, true) : point.period),
          selectionLabels: points.map(point => point.date ? date.format(new Date(point.date))
            : metric === price ? chart.date(point.period, true) : "FY " + point.period),
          series: [{ label: metric.label, color: metric.color || "#376782", values: points.map(point => point.value) }],
          axis: data.axis,
          format: data.format,
        });
        activeMeasure = metric.label;
      } catch (error) {
        if (id !== requestId) return;
        const retry = el("button", "Retry", "nv-alt-history-retry");
        retry.type = "button";
        retry.addEventListener("click", draw);
        body.hidden = true;
        message.hidden = false;
        message.replaceChildren("History could not load. ", retry);
        console.warn(error);
      }
    }
    details.addEventListener("toggle", draw);
    select.addEventListener("change", draw);
    document.addEventListener("market-prices-updated", () => {
      if (select.value !== price.label) return;
      activeMeasure = null;
      draw();
    });
    return details;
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
    details.append(el("summary", "Financials vs NVIDIA"), financials(company, benchmark, ticker));
    const sources = el("p", "", "nv-alt-links");
    sources.append(link(company.form + " annual filing ↗", company.filing));
    if (company.beta3PeerId) {
      const query = new URLSearchParams({ ticker: "NVDA US", peers: company.beta3PeerId });
      sources.append(link("NVIDIA vs " + ticker + " in BETA 3 ↗", "stocks-beta3.html?" + query + "#comparison"));
    }
    if (company.financingSource) sources.append(link("Financing disclosure ↗", company.financingSource));
    if (company.businessSource) sources.append(link("TPU and cloud update ↗", company.businessSource));
    article.append(header, metrics(company), geography(company), reasons, details, history(ticker, company), sources);
    return article;
  }

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function setupRail(track) {
    const items = Array.from(track.children);
    if (!items.length) return;
    const context = track.classList.contains("nv-alt-topic-rail");
    const rtl = track.dir === "rtl";
    const sign = rtl ? -1 : 1;
    const label = track.getAttribute("aria-label") ||
      document.getElementById(track.getAttribute("aria-labelledby")).textContent.trim();

    track.setAttribute("role", "region");
    const controls = el("div", "", "nv-alt-scroll-controls");
    if (context) controls.classList.add("nv-alt-context-controls");
    if (rtl) controls.dir = "rtl";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", label + " scroll controls");
    const count = el("span", "", "nv-alt-scroll-count");
    const positionTrack = el("span", "", "nv-alt-position-track");
    const positionThumb = el("span", "", "nv-alt-position-thumb");
    positionTrack.setAttribute("aria-hidden", "true");
    positionTrack.append(positionThumb);
    const progress = el("div", "", "nv-alt-scroll-progress");
    progress.append(count, positionTrack);

    const buttons = ["previous", "next"].map((direction, i) => {
      const button = el("button", "", "nv-alt-slide-button");
      const mark = el("span", Boolean(i) !== rtl ? "→" : "←", "nv-alt-slide-icon");
      mark.setAttribute("aria-hidden", "true");
      const label = el("span", i ? "Next" : "Previous", "nv-alt-slide-label");
      const hint = el("span", "", "nv-alt-slide-title");
      const copy = el("span", "", "nv-alt-slide-copy");
      copy.append(label, hint);
      button.append(mark, copy);
      button.type = "button";
      button.setAttribute("aria-label", "Scroll to " + direction + " card");
      button.setAttribute("aria-controls", track.id);
      return { button, hint };
    });
    const [{ button: back, hint: backHint }, { button: next, hint: nextHint }] = buttons;
    controls.append(back, progress, next);
    const frame = el("div", "", "nv-alt-rail-frame");
    let endControls;
    let endButtons;
    if (context) {
      const carousel = el("div", "", "nv-alt-context-carousel");
      endControls = el("div", "", "nv-alt-context-end-controls");
      endControls.hidden = true;
      if (rtl) endControls.dir = "rtl";
      endControls.setAttribute("role", "group");
      endControls.setAttribute("aria-label", label + " end controls");
      endButtons = buttons.map(({ button }, i) => {
        const endButton = el("button", button.querySelector(".nv-alt-slide-icon").textContent);
        endButton.type = "button";
        endButton.setAttribute("aria-label", i ? "Next research card" : "Previous research card");
        endButton.setAttribute("aria-controls", track.id);
        endButton.onclick = () => {
          track.focus({ preventScroll: true });
          move(i ? 1 : -1);
        };
        endControls.append(endButton);
        return endButton;
      });
      frame.classList.add("nv-alt-context-frame");
      track.before(carousel);
      carousel.append(controls, frame, endControls);
    } else {
      track.before(controls, frame);
    }
    frame.append(track);

    const topics = items.map(item => item.querySelector("h5, h4, strong")?.textContent.trim() || item.textContent.trim());
    const position = item => sign * (item.offsetLeft - items[0].offsetLeft);
    const startPadding = parseFloat(getComputedStyle(track).paddingInlineStart) || 0;
    const max = () => Math.max(0, track.scrollWidth - track.clientWidth);
    const goTo = (start, instant = false) => {
      const animated = !instant && !reducedMotion.matches && track.closest(".nv-stage-enabled");
      track.scrollTo({ left: sign * start, behavior: animated ? "smooth" : "instant" });
    };
    function move(direction) {
      const current = sign * track.scrollLeft;
      if (direction < 0 ? current <= 2 : current >= max() - 2) return;
      const target = direction > 0
        ? items.find(item => position(item) > current + 2)
        : items.findLast(item => position(item) < current - 2);
      if (context && controls.getBoundingClientRect().bottom <= (document.querySelector(".nv-jump")?.offsetHeight || 0)) {
        controls.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
      }
      goTo(target ? position(target) : direction > 0 ? max() : 0);
    }

    let selected;
    function fitCard() {
      track.style.setProperty("--nv-context-height", selected.offsetHeight + "px");
      endControls.hidden = controls.hidden || selected.offsetHeight <= window.innerHeight - 90;
    }
    const cardSize = context && new ResizeObserver(fitCard);
    let queued = false;
    function update() {
      queued = false;
      const start = Math.max(0, Math.min(max(), sign * track.scrollLeft));
      const width = track.clientWidth;
      if (!width) return;
      const end = start + width;
      const scrollWidth = track.scrollWidth;
      const total = scrollWidth - width;
      const offsets = items.map(item => ({ left: position(item) + startPadding, width: item.offsetWidth }));
      back.disabled = start <= 2;
      next.disabled = start >= total - 2;
      controls.hidden = total <= 2;
      if (context) {
        endButtons[0].disabled = back.disabled;
        endButtons[1].disabled = next.disabled;
      }
      frame.classList.toggle("has-more-left", !(rtl ? next : back).disabled);
      frame.classList.toggle("has-more-right", !(rtl ? back : next).disabled);

      const fullyVisible = offsets.map(({ left, width }) => left >= start - 2 && left + width <= end + 2);
      let first = fullyVisible.indexOf(true);
      if (first < 0) first = Math.max(0, offsets.findIndex(({ left, width }) => left + width / 2 >= start));
      const last = Math.max(first, fullyVisible.lastIndexOf(true));
      if (context && items[first] !== selected) {
        cardSize.disconnect();
        selected = items[first];
        for (const item of items) {
          item.classList.toggle("is-current", item === selected);
          item.inert = item !== selected;
        }
        cardSize.observe(selected);
        track.dispatchEvent(new CustomEvent("nvda-context-card", { bubbles: true, detail: selected }));
      }
      if (context) fitCard();
      count.textContent = (first === last ? String(first + 1) : (first + 1) + "–" + (last + 1)) + " of " + items.length;
      positionThumb.style.insetInlineStart = 100 * start / scrollWidth + "%";
      positionThumb.style.width = 100 * width / scrollWidth + "%";
      for (const [button, hint, index] of [[back, backHint, first - 1], [next, nextHint, last + 1]]) {
        const title = button.disabled ? "" : topics[index] || "";
        hint.textContent = title;
        button.title = title;
        button.setAttribute("aria-description", title);
      }

      offsets.forEach(({ left, width }, i) => {
        const ratio = width > 0 ? Math.max(0, Math.min(1, (Math.min(end, left + width) - Math.max(start, left)) / width)) : 1;
        items[i].style.setProperty("--nv-rail-presence", reducedMotion.matches ? 1 : ratio.toFixed(3));
      });
    }
    function queueUpdate() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    }

    back.onclick = () => move(-1);
    next.onclick = () => move(1);
    if (context) {
      let pan = 0;
      let stepped = false;
      let panEnd;
      track.addEventListener("nvda-context-step", event => move(sign * event.detail));
      track.addEventListener("nvda-context-pan", event => {
        clearTimeout(panEnd);
        panEnd = setTimeout(() => { pan = 0; stepped = false; }, 165);
        pan += event.detail;
        if (!stepped && Math.abs(pan) >= 45) {
          stepped = true;
          move(sign * Math.sign(pan));
        }
      });
      track.addEventListener("nvda-context-select", event => {
        goTo(position(event.detail), true);
        update();
      });
    }
    track.addEventListener("scroll", queueUpdate, { passive: true });
    track.addEventListener("keydown", event => {
      if (event.target !== track) return;
      switch (event.key) {
        case "ArrowLeft": move(-sign); break;
        case "ArrowRight": move(sign); break;
        case "Home": goTo(0); break;
        case "End": goTo(max()); break;
        default: return;
      }
      event.preventDefault();
    });
    new ResizeObserver(queueUpdate).observe(track);
    if (context) window.addEventListener("resize", queueUpdate, { passive: true });
    reducedMotion.addEventListener("change", queueUpdate);
    update();
  }

  function markVisibleGroups() {
    const groupLinks = new Map([...section.querySelectorAll(".nv-alt-index-card")].map(link => [link.hash, link]));
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        target.classList.toggle("is-active", isIntersecting);
        const link = groupLinks.get("#" + target.id);
        if (!link) continue;
        if (isIntersecting) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    }, { rootMargin: "-24% 0px -30% 0px" });
    section.querySelectorAll(".nv-alt-band").forEach(band => observer.observe(band));
  }

  function alignInitialSectionLink() {
    const hash = location.hash;
    const target = document.getElementById(hash.slice(1));
    if (!target || !section.contains(target)) return;

    const events = new AbortController();
    const align = () => {
      if (!events.signal.aborted && location.hash === hash) {
        target.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" });
      }
    };
    // The charts above this section can grow after the browser's first fragment scroll.
    const historyReady = new MutationObserver(() => {
      historyReady.disconnect();
      requestAnimationFrame(align);
    });
    historyReady.observe(document.body, { attributes: true, attributeFilter: ["data-nvda-history"] });
    for (const name of ["pointerdown", "wheel", "keydown", "hashchange"]) {
      window.addEventListener(name, () => {
        events.abort();
        historyReady.disconnect();
      }, { once: true, passive: true, signal: events.signal });
    }
    window.addEventListener("load", align, { once: true, signal: events.signal });
    requestAnimationFrame(align);
  }

  function openLinkedCard() {
    const hash = location.hash;
    if (!/^#alternative-[a-z]+$/.test(hash)) return;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    target.querySelector("details").open = true;
    target.scrollIntoView({ block: "start", inline: "start", behavior: "instant" });
  }

  async function render() {
    try {
      const response = await fetch(dataLink.href);
      if (!response.ok) throw new Error("Filing comparison data unavailable");
      const { companies: { NVDA: benchmark, ...alternatives } } = await response.json();
      const reference = el("p", "NVIDIA fiscal year ended ", "nv-alt-basis");
      reference.append(fiscalEnd(benchmark), " · ", link("10-K ↗", benchmark.filing));
      benchmarkData.append(reference, metrics(benchmark), geography(benchmark), history("NVDA", benchmark));
      cards.replaceChildren(...Object.entries(alternatives).map(([ticker, company]) => card(ticker, company, benchmark)));
      setupRail(cards);
      status.hidden = true;
      openLinkedCard();
    } catch (error) {
      status.textContent = "The cards could not load. Open the linked JSON for the figures and filing URLs.";
      console.error(error);
    }
  }

  section.querySelectorAll("[data-nv-alt-rail]:not(#nv-alt-cards)").forEach(setupRail);
  markVisibleGroups();
  alignInitialSectionLink();
  window.addEventListener("hashchange", openLinkedCard);
  render();
})();
