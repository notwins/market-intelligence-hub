(() => {
  "use strict";

  const engine = window.CrossAssetEngine, data = window.NvdaPeerReturnsData, plots = window.NvdaPeerReturnPlots;
  const { day, month, esc, fmt, percent } = plots;
  const $ = id => document.getElementById(id);
  const cellsFor = { daily: .075, weekly: .16, monthly: .28 };
  const monthOnly = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

  function mark(asset, identity) {
    if (asset.kind === "equity") return identity(asset);
    const icon = document.createElement("span");
    icon.className = "nv-peer-mark";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = asset.kind === "bond" ? "UST" : "IDX";
    return icon;
  }

  function cellStyle(t) {
    const scale = Math.min(1, Math.abs(t));
    const light = [250, 251, 248], strong = t < 0 ? [229, 140, 144] : [116, 192, 158];
    const rgb = light.map((v, i) => Math.round(v + (strong[i] - v) * scale));
    return "background-color:rgb(" + rgb.join(",") + ");color:" + (t < 0 ? "#711c2c" : t > 0 ? "#124936" : "#485951");
  }

  function renderTable(host, rows, keys, frequency, mode, identity) {
    const groups = [];
    for (const key of keys) {
      const group = data.separator(key, frequency);
      if (groups.at(-1)?.key !== group) groups.push({ key: group, count: 0 });
      groups.at(-1).count++;
    }
    const groupHead = groups.map(({ key, count }) =>
      '<th scope="colgroup" colspan="' + count + '" class="heat-divider">'
       + '<span class="heat-period-title">'
      + (frequency === "monthly" ? esc(key.slice(0, 4) + (key.endsWith("-01") ? " H1" : " H2")) : esc(month(key)))
      + '</span></th>').join("");
    const first = new Set(keys.filter((key, i) => !i || data.separator(key, frequency) !== data.separator(keys[i - 1], frequency)));
    const heads = keys.map(key => '<th scope="col" class="' + (first.has(key) ? "heat-divider" : "") + '" title="' + esc(day(key))
      + '">' + (frequency === "monthly" ? monthOnly.format(new Date(key + "T12:00:00Z")) : Number(key.slice(-2))) + '</th>').join("");
    const changing = mode === "change";
    const rowsHtml = rows.map(({ asset, table, reason }) => {
      const cells = changing ? table.returns : table.observations;
      const values = keys.map(key => cells.get(key)?.value).filter(Number.isFinite);
      const min = Math.min(...values), max = Math.max(...values);
      const label = changing ? "% change" : "Price";
      const ticker = esc(asset.ticker);
      const kind = asset.kind === "index" ? "Index" : asset.currency;
      const icon = mark(asset, identity);
      const series = keys.map(key => {
        const item = cells.get(key), line = first.has(key) ? "heat-divider " : "";
        if (!Number.isFinite(item?.value)) return '<td class="' + line + 'heat-missing" title="' + esc(reason || "No comparable observation") + '">—</td>';
        const { day: date, value, archive, previous } = item;
        const t = changing ? value / cellsFor[frequency] : max > min ? (value - min) / (max - min) * 2 - 1 : 0;
        const digits = value < 10 ? 2 : asset.currency === "KRW" ? 0 : 2;
        const actual = changing ? percent(value) : fmt(value, digits);
        const timing = archive ? " · archived period label" : "";
        const title = asset.ticker + " · " + label + " " + actual + " · " + day(date)
          + (previous ? " from " + day(previous) : "") + timing;
        return '<td class="' + line + '" style="' + cellStyle(t) + '" title="' + esc(title) + '">' + esc(actual) + '</td>';
      }).join("");
      return '<tr data-heat-symbol="' + esc(asset.symbol) + '"><th scope="row"><div class="heat-company" title="'
        + esc(asset.name || asset.ticker) + '">' + icon.outerHTML + '<span>' + ticker + '<small>' + esc(kind) + '</small></span></div></th>' + series + '</tr>';
    }).join("");
    host.innerHTML = '<table class="peer-heat-table"><thead><tr><th scope="col" rowspan="2">Company / asset</th>'
      + groupHead + '</tr><tr>' + heads + '</tr></thead><tbody>' + rowsHtml + '</tbody></table>';
    host.scrollLeft = host.scrollWidth;
  }

  function mount(service, identity) {
    const section = $("peer-returns"), area = $("peer-return-lines"), slider = $("peer-return-week"), readout = $("peer-return-readout");
    const controls = $("peer-return-inputs"), picker = $("peer-return-picker"), heat = $("peer-heat-scroll");
    const preferences = new Map();
    let all = [], group = [], groupName = "all", end, visible = false, basis = "price";
    let frequency = "daily", modes = { daily: "price", weekly: "price", monthly: "price" };
    let chartRequest = 0, heatRequest = 0, groupKey, renderKey, chartData, heatData, chartKey, heatKey;

    const peers = rows => rows.map(row => {
      const { symbol, ticker, quoteCurrency: currency, name } = row.company;
      return { symbol, ticker, currency, name, kind: "equity" };
    });
    function universe() {
      const type = $("peer-return-universe").value;
      const benchmark = data.benchmarkAssets(all);
      if (type === "cross") return benchmark;
      if (type === "all") return all;
      if (type === "combined") {
        const symbols = new Set(all.map(asset => asset.symbol));
        return [...all, ...benchmark.filter(asset => !symbols.has(asset.symbol))];
      }
      return group;
    }

    const scope = () => {
      const value = $("peer-return-universe").value;
      return value === "group" ? value + "|" + groupName : value;
    };
    function selected(assets) {
      const key = scope();
      if (!preferences.has(key)) {
        const lead = new Set(key === "cross" ? ["NVDA", "AAPL", "MSFT", "^GSPC", "^NDX"]
          : ["NVDA", "AMD", "AVGO", "MSFT", "AMZN", "005930.KS"]);
        preferences.set(key, new Set(assets.filter(asset => assets.length <= 7 || lead.has(asset.symbol)).map(asset => asset.symbol)));
      }
      return preferences.get(key);
    }

    function paintPicker(assets) {
      const chosen = selected(assets);
      $("peer-return-pick-summary").textContent = "Chart lines · " + chosen.size + " selected";
      const query = $("peer-return-find").value.trim().toLowerCase();
      $("peer-return-symbols").replaceChildren(...assets.filter(asset =>
        !query || [asset.ticker, asset.name, asset.symbol, asset.currency].join(" ").toLowerCase().includes(query)).map(asset => {
          const label = document.createElement("label"), field = document.createElement("input");
          field.type = "checkbox";
          field.value = asset.symbol;
          field.checked = chosen.has(asset.symbol);
          const symbol = asset.symbol === "ASML.AS" ? "ASML.AS" : asset.ticker;
          label.append(field, mark(asset, identity), document.createTextNode(symbol + " · " + asset.currency));
          return label;
      }));
    }

    function uniqueLabel(asset) {
      return asset.symbol === "ASML.AS" ? { ...asset, ticker: asset.symbol } : asset;
    }

    async function drawChart(assets) {
      if (!visible || !end) return;
      const picked = selected(assets);
      const lines = assets.filter(asset => picked.has(asset.symbol));
      const currency = $("peer-return-currency").value;
      const horizon = $("peer-return-range").value, custom = horizon === "custom";
      const from = custom ? $("peer-return-from").value : data.rangeStart(end, Number(horizon));
      const cut = custom ? $("peer-return-through").value : end;
      if (!engine.dateOK(from) || !engine.dateOK(cut) || cut > end || from >= cut
        || data.bucket(from, "weekly") === data.bucket(cut, "weekly")) {
        ++chartRequest;
        chartKey = null;
        chartData = null;
        $("peer-return-inspect").hidden = $("peer-return-missing").hidden = true;
        $("peer-return-status").textContent = "Choose a range with at least two Friday-ending weeks.";
        area.setAttribute("aria-busy", "false");
        area.replaceChildren();
        return;
      }
      const chartBasis = basis;
      const key = [renderKey, currency, chartBasis, from, cut, ...lines.map(a => a.symbol)].join("|");
      if (chartKey === key) return;
      chartKey = key;
      const request = ++chartRequest;
      chartData = null;
      $("peer-return-inspect").hidden = true;
      $("peer-return-missing").hidden = true;
      area.setAttribute("aria-busy", "true");
      area.innerHTML = '<p class="peer-load">' + (lines.length ? "Loading comparison…" : "Choose chart lines to compare.") + '</p>';
      const [rows, fx] = await Promise.all([Promise.all(lines.map(a => service.load(a, chartBasis))),
        currency === "USD" && lines.some(a => a.currency !== "USD") ? service.rates() : null]);
      if (request !== chartRequest) return;
      area.setAttribute("aria-busy", "false");
      const results = rows.map((series, i) => ({
        asset: uniqueLabel({ ...lines[i], name: series.name }),
        ...data.compare(fx ? data.usd(series, lines[i].currency, fx) : series, from, cut),
      }));
      const usable = results.filter(line => line.points);
      $("peer-return-status").textContent = day(from) + " – " + day(cut) + " · "
        + (currency === "USD" ? "USD" : "Local currencies") + " · Weekly closes · " + usable.length + " of " + lines.length + " lines";
      const gaps = results.filter(line => line.reason);
      if (gaps.length) {
        $("peer-return-missing").hidden = false;
        $("peer-return-missing-items").replaceChildren(...gaps.map(result => {
          const li = document.createElement("li");
          li.textContent = result.asset.ticker + " · " + result.reason;
          return li;
        }));
      }
      if (!usable.length) {
        if (lines.length) area.innerHTML = '<p class="peer-load">No comparable lines for this window. Choose a shorter range or check availability.</p>';
        return;
      }
      const view = plots.performance(area, usable, from, cut, asset => mark(asset, identity));
      chartData = { view, rows: usable.map(line => new Map(line.points.map(point => [point.key, point]))), usable };
      $("peer-return-inspect").hidden = false;
      slider.max = view.keys.length - 1;
      inspect(slider.max);
    }

    function inspect(index) {
      if (!chartData) return;
      const { view, rows, usable } = chartData;
      const key = view.keys[index];
      if (!key) return;
      view.inspect(key);
      slider.value = index;
      slider.setAttribute("aria-valuetext", "Week ending " + day(key));
      readout.innerHTML = '<b>' + esc(day(key)) + '</b>' + rows.map((row, i) => {
        const point = row.get(key);
        return point ? '<span style="color:' + view.colors[i] + '" title="' + esc(day(point.day)) + '">'
          + esc(usable[i].asset.ticker + " " + percent(point.level)) + '</span>' : "";
      }).join("");
    }

    async function drawHeat(assets) {
      if (!visible || !end) return;
      const current = frequency, cut = end, { months } = data.formats[current];
      const key = [renderKey, current].join("|");
      if (heatKey !== key) {
        heatKey = key;
        const request = ++heatRequest;
        heatData = null;
        heat.setAttribute("aria-busy", "true");
        heat.innerHTML = '<p class="peer-load">Loading prices by period…</p>';
        const history = await Promise.all(assets.map(asset => service.load(asset, "price")));
        if (request !== heatRequest) return;
        const start = current === "monthly" ? engine.month(cut, 1 - months) + "-01" : data.rangeStart(cut, months);
        const rows = assets.map((asset, i) => ({
          asset: uniqueLabel({ ...asset, name: history[i].name }), table: data.tableSeries(history[i], current, cut), reason: history[i].reason,
        }));
        const keys = data.columns(current, start, cut, rows.map(row => row.table));
        heatData = { keys, rows, start };
        heat.setAttribute("aria-busy", "false");
      }
      if (!heatData) return;
      const { keys, rows, start } = heatData;
      const displayMode = modes[current];
      $("peer-heat-status").textContent = day(start) + " – " + day(cut) + " · " + keys.length + " periods · " + assets.length
        + " assets · " + (displayMode === "price" ? "Local closes" : "Close-to-close price change");
      if (keys.length) renderTable(heat, rows, keys, current, displayMode, identity);
      else heat.innerHTML = '<p class="peer-load">No verified dated prices for this selection.</p>';
    }

    function draw() {
      if (!visible || !end) return;
      const assets = universe();
      renderKey = [scope(), end, (window.MarketPrices.historyVersion?.()??window.MarketPrices.version()), assets.map(a => a.symbol).join("/")].join("|");
      paintPicker(assets);
      drawChart(assets);
      drawHeat(assets);
    }

    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      visible = true;
      controls.disabled = false;
      observer.disconnect();
      draw();
    }, { rootMargin: "260px" });
    observer.observe(section);

    $("peer-return-universe").onchange = draw;
    $("peer-return-range").onchange = event => {
      $("peer-return-custom").hidden = event.target.value !== "custom";
      drawChart(universe());
    };
    for (const id of ["peer-return-from", "peer-return-through", "peer-return-currency"]) $(id).onchange = () => drawChart(universe());
    $("peer-return-bases").onclick = event => {
      const target = event.target.closest("button");
      if (!target) return;
      basis = target.value;
      for (const button of $("peer-return-bases").querySelectorAll("button")) button.setAttribute("aria-pressed", String(basis === button.value));
      drawChart(universe());
    };
    $("peer-return-show-all").onclick = () => {
      preferences.set(scope(), new Set(universe().map(a => a.symbol)));
      draw();
    };
    $("peer-return-clear").onclick = () => {
      preferences.set(scope(), new Set());
      draw();
    };
    $("peer-return-find").oninput = () => paintPicker(universe());
    picker.onchange = event => {
      const { checked, value, type } = event.target;
      if (type !== "checkbox") return;
      const assets = universe(), chosen = selected(assets);
      if (checked) chosen.add(value);
      else chosen.delete(value);
      $("peer-return-pick-summary").textContent = "Chart lines · " + chosen.size + " selected";
      drawChart(assets);
    };
    $("peer-heat-frequencies").onclick = event => {
      const target = event.target.closest("button");
      if (!target) return;
      frequency = target.value;
      for (const button of $("peer-heat-frequencies").querySelectorAll("button"))
        button.setAttribute("aria-pressed", String(frequency === button.value));
      for (const button of $("peer-heat-modes").querySelectorAll("button"))
        button.setAttribute("aria-pressed", String(modes[frequency] === button.value));
      drawHeat(universe());
    };
    $("peer-heat-modes").onclick = event => {
      const target = event.target.closest("button");
      if (!target) return;
      modes[frequency] = target.value;
      for (const button of $("peer-heat-modes").querySelectorAll("button"))
        button.setAttribute("aria-pressed", String(target.value === button.value));
      drawHeat(universe());
    };
    slider.oninput = () => inspect(Number(slider.value));
    area.onpointerdown = event => { if (chartData) inspect(chartData.view.index(event.clientX)); };

    $("peer-cross-asset-source").ontoggle = event => {
      const details = event.target;
      if (!details.open || details.querySelector("iframe")) return;
      const frame = document.createElement("iframe");
      frame.title = "Complete Cross-Asset Returns dashboard";
      frame.src = "cross-asset-returns.html";
      frame.loading = "lazy";
      details.append(frame);
    };
    return { update(allRows, selectedRows, groupValue, cut) {
      all = peers(allRows);
      group = peers(selectedRows);
      groupName = groupValue;
      end = cut;
      const startField = $("peer-return-from"), endField = $("peer-return-through");
      startField.max = endField.max = cut;
      if (!endField.value || endField.value > cut) endField.value = cut;
      if (!startField.value || startField.value >= endField.value) startField.value = data.rangeStart(cut, 24);
      draw();
    } };
  }

  window.NvdaPeerReturnsView = { mount };
})();
