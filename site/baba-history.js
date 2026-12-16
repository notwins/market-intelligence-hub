(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const chart = window.NvidiaCharts;
  const colors = ["#ae482d", "#775371", "#536779"];
  const number = (value, digits = 2) => value.toLocaleString("en-SG", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  const signed = value => `${value > 0 ? "+" : ""}${number(value, 1)}%`;
  const closeDate = "2026-12-01";
  const snapshot = {
    assets: 2137085, liabilities: 898370, mezzanine: 7643, minority: 56101,
    goodwill: 242415, intangibles: 15873, shares: 19367598362,
  };
  const listings = {
    "BABA US": { name: "BABA", currency: "USD", symbol: "US$", close: 88.55, fx: 6.7069, ordinaryPerUnit: 8 },
    "9988 HK": { name: "9988", currency: "HKD", symbol: "HK$", close: 87.35, fx: .85603, ordinaryPerUnit: 1 },
  };
  const marketMetrics = {
    forward_pb: ["BOS forward P/B", "×"],
    reported_pb: ["Morningstar historical P/B", "×"],
    forward_pe: ["BOS forward P/E", "×"],
    forward_roe_pct: ["BOS forward ROE", "%"],
    dividend_yield_pct: ["BOS dividend yield", "%"],
    price: ["Price history", ""],
  };
  // Calendar-year values in the 21 November 2026 valuation exports.
  const historicalBookMultiples = {
    "BABA US": [5.94, 9.15, 5.75, 6.54, 5.48, 2.16, 1.75, 1.39, 1.49, 2.41],
    "9988 HK": [null, null, null, 6.52, 5.65, 2.23, 1.75, 1.39, 1.50, 2.41],
  };
  const statements = {
    income: { title: "Income statement", lines: ["Revenue", "Operating income", "Net income to parent"] },
    balance: { title: "Balance sheet", lines: ["Total assets", "Total liabilities", "Total equity"] },
    cash: { title: "Cash flow", lines: ["Operating cash flow", "Capital expenditures", "Financing cash flow"] },
  };

  async function read(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`${path} returned ${response.status}`);
    return response.json();
  }

  function initSimulator() {
    const listing = byId("baba-sim-listing");
    const price = byId("baba-sim-price");
    const multiples = byId("baba-multiple");
    const parent = snapshot.assets - snapshot.liabilities - snapshot.mezzanine - snapshot.minority;
    const tangible = parent - snapshot.goodwill - snapshot.intangibles;
    const bookPerUnit = (value, item) => value * 1e6 / snapshot.shares * item.ordinaryPerUnit / item.fx;

    function update() {
      const item = listings[listing.value];
      const book = bookPerUnit(parent, item);
      const tangibleBook = bookPerUnit(tangible, item);
      const scenario = price.valueAsNumber;
      const valid = Number.isFinite(scenario) && scenario > 0;
      byId("baba-pb").textContent = valid ? `${number(scenario / book)}×` : "—";
      byId("baba-ptb").textContent = valid ? `${number(scenario / tangibleBook)}×` : "—";
      byId("baba-premium").textContent = valid ? signed((scenario / book - 1) * 100) : "—";
      byId("baba-change").textContent = valid ? signed((scenario / item.close - 1) * 100) : "—";
      byId("baba-sim-print-selection").textContent = valid
        ? `${item.name} scenario · ${item.symbol}${number(scenario)} per ${item.ordinaryPerUnit === 8 ? "ADS" : "ordinary share"}`
        : `${item.name} scenario · Price unavailable`;
      for (const button of multiples.children) {
        button.setAttribute("aria-pressed", String(valid && Math.abs(scenario - Number(button.value)) < .0001));
      }
    }

    function showListing() {
      const item = listings[listing.value];
      const book = bookPerUnit(parent, item);
      const tangibleBook = bookPerUnit(tangible, item);
      price.value = item.close.toFixed(2);
      byId("baba-sim-price-label").textContent = `Scenario price (${item.currency})`;
      const quote = value => `${item.symbol}${number(value)}`;
      byId("baba-sim-note").textContent = `${item.name} · ${chart.date(closeDate)} close ${quote(item.close)} · Reported book ${quote(book)} · Tangible book ${quote(tangibleBook)}.`;
      multiples.replaceChildren(...[.75, 1, 1.25, 1.5, 2].map(multiple => {
        const button = document.createElement("button");
        button.type = "button";
        button.value = (multiple * book).toFixed(2);
        button.textContent = `${multiple}× · ${quote(multiple * book)}`;
        button.addEventListener("click", () => {
          price.value = button.value;
          update();
        });
        return button;
      }));
      update();
    }

    listing.addEventListener("change", showListing);
    price.addEventListener("input", update);
    byId("baba-reset").addEventListener("click", showListing);
    byId("baba-at-book").addEventListener("click", () => {
      price.value = bookPerUnit(parent, listings[listing.value]).toFixed(2);
      update();
    });
    showListing();
  }

  function initFinancials(data) {
    const frequency = byId("baba-frequency");
    const statement = byId("baba-statement");
    const periodSelect = byId("baba-period-select");
    const graph = byId("baba-financial-chart");
    let periods;

    function showPeriod(index) {
      const period = periods[index];
      periodSelect.value = String(index);
      const source = byId("baba-filing-link");
      source.href = period.url;
      source.textContent = `${period.form} · ${chart.date(period.filed)}`;
      byId("baba-financial-detail").textContent = `${period.label} · ${chart.date(period.end)} · ${period.basis || "CNY figures from the linked filing"}`;
      byId("baba-statement-rows").replaceChildren(...period.rows.map(([group, name, value, unit]) => {
        const row = document.createElement("tr");
        const label = document.createElement("th");
        const amount = document.createElement("td");
        label.scope = "row";
        label.textContent = group ? `${group} · ${name}` : name;
        if (unit === "CNY") amount.textContent = `CNY ${number(value / 1e9, 3)}bn`;
        else if (unit === "per share") amount.textContent = `${number(value)} CNY/share`;
        else amount.textContent = `${number(value, 0)} ${unit}`;
        row.append(label, amount);
        return row;
      }));
    }

    function render() {
      periods = [...data[frequency.value][statement.value]].sort((a, b) => a.end.localeCompare(b.end));
      const { title, lines } = statements[statement.value];
      byId("baba-financial-title").textContent = title;
      periodSelect.replaceChildren(...periods.map((period, index) =>
        new Option(`${period.label} · ${chart.date(period.end)}`, index)));
      chart.render(graph, {
        title: `${title}, CNY billions`,
        dates: periods.map(period => period.end),
        selectionLabels: periods.map(period => period.label),
        series: lines.map((label, i) => ({
          label,
          color: colors[i],
          values: periods.map(period => {
            const value = period.rows.find(row => row[1] === label && row[3] === "CNY")?.[2];
            return Number.isFinite(value) ? value / 1e9 : null;
          }),
        })),
        axis: value => `${number(value, 0)}`,
        format: value => `CNY ${number(value, 1)}bn`,
        onSelect: showPeriod,
      });
    }

    frequency.addEventListener("change", render);
    statement.addEventListener("change", render);
    periodSelect.addEventListener("change", () => chart.select(graph, Number(periodSelect.value)));
    render();
  }

  function initMarket(bos, prices) {
    const listing = byId("baba-market-listing");
    const metric = byId("baba-market-metric");
    const windowSelect = byId("baba-market-window");
    const graph = byId("baba-market-chart");

    function render() {
      const item = listings[listing.value];
      const code = metric.value;
      const regularClose = code === "price" && item.name === "BABA";
      const historicalPb = code === "reported_pb";
      const [metricName, unit] = marketMetrics[code];
      const title = code === "price" && !regularClose ? "BOS archived prices" : metricName;
      const security = bos.securities.find(entry => entry.ticker === listing.value);
      const metricIndex = bos.metrics.findIndex(([key]) => key === code) + 1;
      const observations = new Map(security.observations.map(row => [row[0], row[metricIndex]]));
      let source = bos.months.map(([date, edition, quote], index) => ({ date, edition, quote, value: observations.get(index) ?? null }));
      if (regularClose) source = prices.monthly.map(([date, value]) => ({ date, value }));
      if (historicalPb) source = historicalBookMultiples[listing.value].map((value, index) => ({ date: `${2016 + index}-12`, value }));
      const first = source.findIndex(point => Number.isFinite(point.value));
      const last = source.findLastIndex(point => Number.isFinite(point.value));
      const windowSize = windowSelect.value === "all" ? source.length : Number(windowSelect.value) * (historicalPb ? 1 : 12);
      const rows = source.slice(Math.max(first, last + 1 - windowSize), last + 1);
      const points = rows.map(point => point.value);
      const format = value => code === "price" ? `${item.symbol}${number(value)}` : `${number(value)}${unit}`;
      const actual = points.filter(Number.isFinite);
      byId("baba-market-title").textContent = `${item.name} · ${title}`;
      let basis = "BOS monthly editions · select a chart point to see the edition and quote dates";
      if (regularClose) basis = "USD per ADS · Hub month-end close archive through November 2026 · excludes reinvested dividends";
      if (code === "price" && !regularClose) basis = "HKD per ordinary share · BOS archived quotes and edition dates · excludes reinvested dividends";
      if (historicalPb) basis = "Completed calendar years through 2025 · Morningstar export captured 21 November 2026";
      byId("baba-market-detail").textContent = basis;
      byId("baba-market-print-window").textContent = `Selected window · ${windowSelect.selectedOptions[0].text}`;
      const count = `${actual.length} ${actual.length === 1 ? "observation" : "observations"}`;
      byId("baba-market-range").textContent = actual.length ? `${count} · Low ${format(Math.min(...actual))} · High ${format(Math.max(...actual))} · Latest ${format(actual.at(-1))}` : "No observations in this window.";
      const series = [{ label: title, color: colors[0], values: points }];
      if (code === "forward_pb" || historicalPb) series.push({ label: "1× reference", color: colors[1], dash: [5, 5], values: rows.map(() => 1) });
      chart.render(graph, {
        title,
        dates: rows.map(point => point.date),
        series,
        active: points.findLastIndex(Number.isFinite),
        selectionLabels: historicalPb ? rows.map(point => point.date.slice(0, 4)) : undefined,
        extra: rows.map(point => point.edition ? `BOS edition ${chart.date(point.edition)} · Quote ${chart.date(point.quote)}` : basis),
        axis: value => `${number(value, code === "forward_pb" || historicalPb ? 1 : 0)}${unit}`,
        format,
      });
    }

    for (const control of [listing, metric, windowSelect]) control.addEventListener("change", render);
    render();
  }

  function initNavigation() {
    const jump = document.querySelector(".nv-jump");
    const links = [...jump.querySelectorAll("a[href^='#']")];
    const sections = links.map(link => document.getElementById(link.hash.slice(1)));
    let queued = false;
    function update() {
      queued = false;
      const threshold = Math.max(jump.getBoundingClientRect().bottom, 0) + 25;
      const index = Math.max(0, sections.findLastIndex(section => section.getBoundingClientRect().top <= threshold));
      links.forEach((link, current) => {
        if (current === index) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    }
    function schedule() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    }
    new ResizeObserver(() => {
      document.querySelector(".nv-main").style.setProperty("--nv-jump-height", `${jump.offsetHeight}px`);
      schedule();
    }).observe(jump);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("hashchange", schedule);
  }

  function unavailable(id, message, error) {
    byId(id).textContent = message;
    console.error(error);
  }

  function initPrint() {
    const details = new Map();
    window.addEventListener("beforeprint", () => {
      for (const section of document.querySelectorAll(".nv-main details")) {
        if (!details.has(section)) details.set(section, section.open);
        section.open = true;
      }
      for (const id of ["baba-financial-chart", "baba-market-chart", "baba-peer-chart"]) {
        const graph = byId(id);
        if (graph.closest("[hidden]")) continue;
        graph.querySelector(".baba-print-chart")?.remove();
        const exportChart = chart.printChart(graph, { width: 640, height: 225 });
        if (exportChart) {
          exportChart.image.className = "baba-print-chart";
          graph.prepend(exportChart.image);
        }
      }
    });
    window.addEventListener("afterprint", () => {
      for (const [section, open] of details) section.open = open;
      details.clear();
      for (const image of document.querySelectorAll(".baba-print-chart")) image.remove();
    });
    byId("baba-print").addEventListener("click", () => window.print());
  }

  window.ShareHistoryStamps?.price(Object.values(listings).map(item =>
    ({ ticker: item.name === "9988" ? "9988.HK" : item.name, value: item.close, unit: item.symbol, day: closeDate })));
  initSimulator();
  initNavigation();
  initPrint();
  const filings = read("data/historical-statements/baba.json");
  const bos = read("data/stocks-beta2-monthly-history.json");
  filings.then(data => {
    const interimReport = data.quarterly?.balance?.[0];
    window.ShareHistoryStamps?.filing(interimReport ?? data.quarterly?.income?.[0]);
    initFinancials(data);
  }).catch(error => {
    window.ShareHistoryStamps?.unavailable("filing");
    unavailable("baba-financial-chart", "The filing archive could not load. Use the source links below.", error);
  });
  Promise.all([bos, read("data/baba-market-history.json")]).then(([archive, prices]) => initMarket(archive, prices))
    .catch(error => unavailable("baba-market-chart", "The price archive could not load. Use the source links below.", error));
  window.BabaPeerComparison.init(read, filings, bos).catch(error =>
    unavailable("baba-peer-basis", "The peer comparison could not load. See BOS and research for the dated snapshots.", error));
})();
