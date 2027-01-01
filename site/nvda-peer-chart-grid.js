(() => {
  "use strict";

  const data = window.NvdaPeerReturnsData, plots = window.NvdaPeerReturnPlots, heat = window.NvdaChartOverlay;
  const { day, esc, percent } = plots;

  function mount(service, identity, activeLink) {
    const section = document.getElementById("peer-chart-grid");
    const status = document.getElementById("peer-grid-status"), grid = document.getElementById("peer-grid-cards");
    let visible = false, selected, end, version = 0, renderKey;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      visible = true;
      observer.disconnect();
      draw();
    }, { rootMargin: "240px" });
    observer.observe(section);

    function asset(row) {
      const { ticker, symbol, name, quoteCurrency: currency } = row.company;
      return { ticker, symbol, name, currency, kind: "equity" };
    }

    function card(row, series, start, cut) {
      const company = asset(row), currency = company.currency;
      const frame = document.createElement("article");
      frame.className = "peer-trend-card";
      frame.dataset.gridTicker = company.ticker;
      const header = document.createElement("h3");
      const label = document.createElement("a");
      label.href = activeLink(company.ticker);
      label.dataset.peerCompany = company.ticker;
      const name = document.createElement("span");
      name.textContent = company.name;
      const ticker = document.createElement("small");
      ticker.textContent = company.ticker;
      name.append(ticker);
      label.append(identity(company), name);
      header.append(label);
      const figure = document.createElement("div");
      figure.className = "peer-mini-chart";
      const marks = series.daily.filter(([date]) => date >= start && date <= cut);
      const last = marks.at(-1), first = marks[0];
      const low = Math.min(...marks.map(([, close]) => close)), high = Math.max(...marks.map(([, close]) => close));
      const priceColor = last ? heat.priceHeat(last[1], low, high) : "";
      const peColor = heat.peHeat(row.pe);
      const formatClose = value => value.toLocaleString("en-US", {
        maximumFractionDigits: currency === "KRW" ? 0 : 2,
        minimumFractionDigits: currency === "KRW" ? 0 : 2,
      });
      const close = last ? currency + " " + formatClose(last[1]) : "—";
      const pe = row.pe > 0 ? row.pe.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "×" : "N/M";
      const hasBreak = series.breaks?.some(date => first && last && date > first[0] && date <= last[0]);
      const performance = marks.length >= 2 && !hasBreak ? percent(last[1] / first[1] - 1) : "—";
      const values = document.createElement("dl");
      values.innerHTML = [
        ["Close", close, priceColor, last && day(last[0])],
        ["P/E TTM", pe, peColor, row.date && day(row.date)],
        ["Price change", performance, "", first && ("From " + day(first[0]))],
      ].map(([key, value, tone, when]) =>
        '<div title="' + esc(when || "") + '"><dt>' + key + '</dt><dd' + (tone ? ' style="color:' + tone + '"' : "") + '>'
        + esc(value) + '</dd><small>' + esc(when || "—") + '</small></div>').join("");
      if (marks.length >= 2) figure.innerHTML = plots.mini(marks, start, cut, low, high, series.breaks);
      else figure.textContent = series.reason || "Fewer than two daily closes in this window";
      frame.append(header, values, figure);
      return frame;
    }

    async function draw() {
      if (!visible || !end || !selected?.length) return;
      const key = [end, selected.map(row => [row.company.ticker, row.date, row.pe].join("/")).join("|"),
        (window.MarketPrices.historyVersion?.()??window.MarketPrices.version())].join(":");
      if (key === renderKey) return;
      renderKey = key;
      const id = ++version, start = data.rangeStart(end, 24);
      const rows = selected, cut = end;
      status.textContent = day(start) + " – " + day(cut) + " · " + rows.length + " companies";
      grid.setAttribute("aria-busy", "true");
      grid.innerHTML = '<p class="peer-load">Loading daily close histories…</p>';
      const results = await Promise.all(rows.map(row => service.load(asset(row), "price")));
      if (id !== version) return;
      grid.dataset.size = rows.length;
      grid.replaceChildren(...rows.map((row, i) => card(row, results[i], start, cut)));
      grid.setAttribute("aria-busy", "false");
    }

    function update(rows, date) {
      selected = rows;
      end = date;
      draw();
    }
    return { update };
  }

  window.NvdaPeerChartGrid = { mount };
})();
