(() => {
  "use strict";

  const prices = window.MarketPrices;
  const chart = window.NvdaSigmaChart;
  const overlay = window.NvdaChartOverlay;
  const data = window.NvdaPeerHistoryData;
  const $ = id => document.getElementById(id);
  const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
  const day = value => dateFormat.format(new Date(value + "T12:00:00Z"));
  const price = (value, currency) => value.toLocaleString("en-US", {
    minimumFractionDigits: currency === "KRW" ? 0 : 2,
    maximumFractionDigits: currency === "KRW" ? 0 : 2,
  });
  const number = (value, digits = 2) => value.toLocaleString("en-US", {
    maximumFractionDigits: digits, minimumFractionDigits: digits,
  });
  const signed = value => (value > 0 ? "+" : "") + number(value, 1) + "%";

  function mount(context) {
    const status = $("peer-history-status"), kpis = $("peer-history-kpis"), host = $("peer-history-plot");
    const records = $("peer-history-records"), scrub = $("peer-scrub"), source = $("peer-history-source");
    const slider = $("peer-history-session"), output = $("peer-history-close");
    const control = $("peer-history-overlay"), benchmark = $("peer-benchmark"), pair = $("peer-benchmark-plot");
    const evidence = new Map();
    let key = "", revision = 0, row, model, plot, hairline;
    let preference = "filings", filings, monthEnd;

    function metric(label, value, detail, color) {
      const block = document.createElement("div");
      const head = document.createElement("span"), number = document.createElement("strong"), note = document.createElement("small");
      head.textContent = label;
      number.textContent = value;
      if (color) number.style.color = color;
      note.textContent = detail;
      block.append(head, number, note);
      return block;
    }

    function renderKpis() {
      const { company, pe } = row;
      const { points, high, low, anchor, end } = model;
      const currency = company.quoteCurrency;
      const label = n => currency + " " + price(n, currency);
      const heat = n => overlay.priceHeat(n, low[1], high[1]);
      const change = (anchor / points[0][1] - 1) * 100;
      kpis.replaceChildren(
        metric("Last plotted close", label(anchor), day(end), heat(anchor)),
        metric("Price change", signed(change), "Since " + day(points[0][0]), overlay.changeHeat(change / 100)),
        metric("Window closing high", label(high[1]), day(high[0]), heat(high[1])),
        metric("Window closing low", label(low[1]), day(low[0]), heat(low[1])),
        metric("Snapshot P/E TTM", pe > 0 ? number(pe) + "×" : "N/M", row.date ? day(row.date) : "—", overlay.peHeat(pe))
      );
    }

    function inspect(index) {
      const [date, close] = model.points[index];
      const currency = row.company.quoteCurrency;
      slider.value = index;
      const text = day(date) + " · " + currency + " " + price(close, currency);
      output.textContent = text;
      slider.setAttribute("aria-valuetext", text);
      output.style.color = overlay.priceHeat(close, model.low[1], model.high[1]);
      const px = plot.x(date).toFixed(2);
      hairline.setAttribute("x1", px);
      hairline.setAttribute("x2", px);
      hairline.removeAttribute("visibility");
    }

    function renderPlot() {
      const choice = preference === "filings" && !filings.rows.length && monthEnd.rows.length ? "monthly" : preference;
      control.options[0].disabled = !filings.rows.length;
      control.options[1].disabled = !monthEnd.rows.length;
      const selected = choice === "filings" ? filings : choice === "monthly" ? monthEnd : null;
      const { ticker, quoteCurrency: currency } = row.company;
      plot = chart.chart(model, { ticker, currency, overlay: selected });
      host.innerHTML = plot.svg;
      control.value = choice;
      records.hidden = !selected?.rows.length;
      $("peer-history-table").innerHTML = selected
        ? overlay.recordsTable(selected, { currency, low: model.low[1], high: model.high[1] }) : "";
      const svg = host.querySelector("svg");
      hairline = document.createElementNS(svg.namespaceURI, "line");
      for (const [name, value] of Object.entries({
        y1: plot.top, y2: plot.bottom, stroke: "#365e76", "stroke-width": 1.2,
        "stroke-dasharray": "3 3", "pointer-events": "none", "aria-hidden": "true",
      })) hairline.setAttribute(name, value);
      svg.append(hairline);
      slider.max = model.points.length - 1;
      inspect(Math.min(Number(slider.value), Number(slider.max)));
    }

    async function renderBenchmark() {
      if (!benchmark.open || benchmark.hidden || !model) return;
      const currentRevision = revision;
      pair.textContent = "Loading NVIDIA daily closes…";
      try {
        const { daily } = await prices.series("NVDA");
        if (currentRevision !== revision) return;
        const nvda = new Map(daily);
        const overlap = model.points.filter(([date]) => nvda.has(date));
        if (overlap.length < 2) {
          pair.textContent = "Two shared closing dates are required for an indexed comparison.";
          return;
        }
        const [start, initial] = overlap[0];
        const [end, final] = overlap.at(-1), nvdaInitial = nvda.get(start);
        const ticker = row.company.ticker;
        const legend = document.createElement("p");
        legend.className = "peer-bench-legend";
        const left = document.createElement("strong"), right = document.createElement("strong");
        left.textContent = ticker + " " + signed((final / initial - 1) * 100);
        right.textContent = "NVDA " + signed((nvda.get(end) / nvdaInitial - 1) * 100);
        legend.append(left, right, document.createTextNode(day(start) + " – " + day(end)));
        const graph = document.createElement("div");
        graph.className = "peer-indexed";
        graph.innerHTML = prices.svg([
          { name: ticker, points: overlap.map(([date, close]) => [date, close / initial * 100]) },
          { name: "NVDA", points: overlap.map(([date]) => [date, nvda.get(date) / nvdaInitial * 100]) },
        ], [], [], { expanded: true, width: graph.clientWidth || pair.clientWidth, maxWidth: 980,
          seriesLabel: "indexed close", colors: ["#6d28d9", "#137268"] });
        pair.replaceChildren(legend, graph);
      } catch {
        if (currentRevision === revision) pair.textContent = "NVIDIA daily closing prices are unavailable.";
      }
    }

    async function show(nextRow, period) {
      row = nextRow;
      const { company } = row, ticker = company.ticker, currency = company.quoteCurrency;
      const changeKey = [ticker, period, row.date || ""].join("|");
      if (changeKey === key) {
        if (model) renderKpis();
        return;
      }
      key = changeKey;
      const currentRevision = ++revision;
      model = null;
      host.replaceChildren();
      kpis.replaceChildren();
      source.replaceChildren();
      scrub.hidden = records.hidden = benchmark.hidden = $("peer-history-hint").hidden = true;
      control.disabled = true;
      status.textContent = ticker + " · Loading daily closing prices…";

      try {
        if (period !== "daily" && !row.date) throw new Error("No close in the selected month.");
        if (!evidence.has(ticker)) {
          evidence.set(ticker, data.load(company).catch(error => {
            evidence.delete(ticker);
            throw error;
          }));
        }
        const [history, updates] = await Promise.all([prices.series(company.symbol), evidence.get(ticker)]);
        if (currentRevision !== revision) return;
        const item = history.item;
        if (item.ticker !== company.symbol || item.currency !== currency) throw new Error("Exact listing unavailable.");
        model = chart.historyWindow(history.daily, row.date || undefined);
        if (!model) throw new Error("Fewer than two verified daily closes in this window.");

        const first = model.points[0][0];
        status.textContent = company.name + " · " + day(first) + " – " + day(model.end)
          + " · " + model.points.length.toLocaleString("en-US") + " daily closes";
        filings = data.filings(context, row.index, updates, history.daily, model);
        monthEnd = data.monthly(context, row.index, updates, history.daily, model);
        const link = document.createElement("a");
        link.href = prices.sourceUrl(item.history_url);
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = (item.provider || "Daily close") + " history ↗";
        source.append("Split-adjusted daily closes in " + currency + " · Dividends excluded. ", link);
        control.disabled = false;
        scrub.hidden = $("peer-history-hint").hidden = false;
        benchmark.hidden = ticker === "NVDA";
        slider.max = model.points.length - 1;
        slider.value = slider.max;
        renderKpis();
        renderPlot();
        renderBenchmark();
      } catch (error) {
        if (currentRevision !== revision) return;
        model = null;
        status.textContent = ticker + " · " + error.message;
        key = "";
      }
    }

    control.onchange = () => {
      preference = control.value;
      renderPlot();
    };
    slider.oninput = () => inspect(Number(slider.value));
    benchmark.ontoggle = renderBenchmark;
    function inspectPointer(event) {
      if (!model || !plot || !host.firstElementChild || event.target.closest("[data-nvs-overlay]")) return;
      const box = host.firstElementChild.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width * plot.svgWidth;
      const y = (event.clientY - box.top) / box.width * plot.svgWidth;
      if (x < plot.left || x > plot.right || y < plot.top || y > plot.bottom) return;
      const nearest = model.points.reduce((best, [date], i) =>
        Math.abs(plot.x(date) - x) < Math.abs(plot.x(model.points[best][0]) - x) ? i : best, 0);
      inspect(nearest);
    }
    host.onpointermove = event => { if (event.pointerType === "mouse") inspectPointer(event); };
    host.onpointerdown = inspectPointer;
    return { show };
  }

  window.NvdaPeerHistoryView = { mount };
})();
