(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const charts = window.NvidiaCharts;
  const directPeers = ["AMD", "INTC", "QCOM"];
  const windows = { quarterly: 45, annual: 125 };
  const day = 86_400_000;
  const green = "#267044";
  const blue = "#416e9b";
  const peerColors = [blue, "#946241", "#7b568c", "#237c84"];

  function bindColumnResize(divider) {
    const grid = divider.parentElement;
    const storageKey = "mih-nvda-financial-divider";
    const min = Number(divider.getAttribute("aria-valuemin"));
    const max = Number(divider.getAttribute("aria-valuemax"));
    const initial = Number(divider.getAttribute("aria-valuenow"));
    let width = initial;
    let startX, startWidth;

    function resize(value) {
      width = Math.min(max, Math.max(min, Math.round(value)));
      grid.style.setProperty("--nv-peer-left", width + "fr");
      grid.style.setProperty("--nv-peer-right", (100 - width) + "fr");
      divider.setAttribute("aria-valuenow", width);
      divider.setAttribute("aria-valuetext", "Left column " + width + "%");
    }

    function saveWidth() {
      try {
        if (width === initial) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, String(width));
      } catch { /* The divider still works without browser storage. */ }
    }

    try {
      const savedWidth = Number(localStorage.getItem(storageKey));
      if (Number.isInteger(savedWidth) && savedWidth >= min && savedWidth <= max) resize(savedWidth);
    } catch { /* Keep the default split when storage is unavailable. */ }

    divider.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      divider.focus({ preventScroll: true });
      divider.setPointerCapture(event.pointerId);
      startX = event.clientX;
      startWidth = width;
    });
    divider.addEventListener("pointermove", event => {
      if (!divider.hasPointerCapture(event.pointerId)) return;
      const space = grid.clientWidth - divider.offsetWidth;
      if (space > 0) resize(startWidth + 100 * (event.clientX - startX) / space);
    });
    divider.addEventListener("lostpointercapture", () => {
      if (width !== startWidth) saveWidth();
    });
    divider.addEventListener("dblclick", () => {
      resize(initial);
      saveWidth();
    });
    divider.addEventListener("keydown", event => {
      const widths = { ArrowLeft: width - 5, ArrowRight: width + 5, Home: min, End: max, Enter: initial };
      if (!Object.hasOwn(widths, event.key)) return;
      event.preventDefault();
      resize(widths[event.key]);
      saveWidth();
    });
  }

  function mount({ financial, companies, nvidiaPeriods, groups, defaultPeerGroup, descriptors, metricControls, nativeField, usd, fmt, dollar,
    companyCell, companyMark, element, options, renderAllStatements }) {
    const periods = financial.periods;
    const dateKey = "Period ending";
    const get = (period, key, i) => periods[period][key]?.[i] ?? null;
    const fig = value => Number.isFinite(value) ? dollar(value, 3) + "B" : "—";
    const pct = value => Number.isFinite(value) ? fmt(value, 2) + "%" : "—";
    const points = value => Number.isFinite(value) ? fmt(value, 2) + " pp" : "—";
    const signed = format => value => (value > 0 ? "+" : "") + format(value);
    const growthPct = signed(pct);
    const signedPoints = signed(points);
    const compare = $("nv-fin-compare");
    bindColumnResize($("nv-revenue-splitter"));
    const chooser = $("nv-revenue-period");
    const basis = $("nv-revenue-growth-basis");
    const lookback = $("nv-revenue-range");
    const units = $("nv-revenue-units");
    const metric = $("nv-fin-metric");
    const revenueField = metric.value;
    const marginMetrics = [
      ["Ratios and growth / Operating margin %", "Operating Margin"],
      ["Ratios and growth / Free cash flow margin %", "Free Cash Flow Margin"],
      ["Ratios and growth / Gross margin %", "Gross Margin"],
      ["Ratios and growth / Net margin %", "Net Profit Margin"],
    ];
    const isComparable = field => descriptors.get(field)?.type === "money" || marginMetrics.some(([key]) => key === field);
    const chart = $("nv-revenue-scale-chart");
    const tableRows = $("nv-revenue-rows");
    const companyChoices = $("nv-revenue-peer-options");
    const selected = new Set(groups[defaultPeerGroup]);
    const inputs = [];
    const activePeriods = {};
    const rankingMode = $("fin-rank-mode");
    const logoRanking = window.NvidiaLogoRanking;
    const ranking = logoRanking.mount("fin-rank", { companyMark, element });
    const rankingMetrics = [
      [nativeField("Income statement", "Revenue"), "Revenue"],
      [nativeField("Income statement", "Net income to parent"), "Net Income"],
      [nativeField("Balance sheet", "Total assets"), "Assets"],
      [nativeField("Balance sheet", "Total liabilities"), "Liabilities"],
      [nativeField("Cash flow", "Operating cash flow"), "Operating Cash Flow"],
      [nativeField("Ratios and growth", "Free cash flow"), "Free Cash Flow"],
      ...marginMetrics,
    ];
    logoRanking.bindNext({ select: metric, button: $("fin-rank-next"), choices: rankingMetrics, setValue: metricControls.setValue });
    let isComparing = false;
    let activeCompany = 0;

    function closest(candidates, target, maxDays) {
      let match = null;
      let best = maxDays * day;
      for (const candidate of candidates) {
        const gap = Math.abs(candidate.time - target);
        if (gap < best || (gap === best && (!match || candidate.time < match.time))) {
          match = candidate;
          best = gap;
        }
      }
      return match;
    }

    const statements = Object.fromEntries(Object.keys(windows).map(frequency => {
      const prefix = frequency === "annual" ? "Annual " : "Quarterly ";
      const keys = Object.keys(periods).filter(key => key.startsWith(prefix));
      const indexed = (list, i) => list.map(key => {
        const end = get(key, dateKey, i);
        return { key, end, time: Date.parse(end) };
      }).filter(row => Number.isFinite(row.time));
      const references = indexed(nvidiaPeriods[frequency], 0);
      const matched = companies.map((_, i) => {
        if (i === 0) return new Map(references.map(reference => [reference.key, reference]));
        const matches = new Map();
        // Assign each peer filing to a single NVIDIA period before choosing the closest filing for that period.
        for (const candidate of indexed(keys, i)) {
          const reference = closest(references, candidate.time, windows[frequency]);
          if (!reference) continue;
          const prior = matches.get(reference.key);
          const match = closest(prior ? [prior, candidate] : [candidate], reference.time, windows[frequency]);
          matches.set(reference.key, match);
        }
        return matches;
      });
      return [frequency, matched];
    }));

    function comparison(period, peers, frequency, descriptor, revenueShare) {
      const end = get(period, dateKey, 0);
      const { field, name, group, type } = descriptor;
      const margin = type === "pct";
      const changeField = margin ? name.replace(/ %$/, "") + " change (percentage points)" : name + " growth (%)";
      const rows = [0, ...peers].map(i => {
        const match = statements[frequency][i].get(period);
        if (!match) return { i, amount: null, growth: {}, end: null, source: null };
        const key = match.key;
        return {
          i, end: match.end, amount: margin ? get(key, field, i) : usd(key, name, group, i),
          growth: { QoQ: get(key, "QoQ / " + changeField, i), YoY: get(key, "YoY / " + changeField, i) },
          source: get(key, "Source document", i),
        };
      });
      const reported = rows.slice(1).filter(row => Number.isFinite(row.amount));
      const own = rows[0].amount;
      const peerTotal = !margin && reported.length ? reported.reduce((sum, row) => sum + row.amount, 0) : null;
      const complete = peers.length > 0 && reported.length === peers.length && own >= 0
        && Number.isFinite(own) && reported.every(row => row.amount >= 0);
      const total = revenueShare && complete ? own + peerTotal : null;
      return { period, end, rows, own, reported, peerTotal, total: total > 0 ? total : null };
    }

    function showCompany(index) {
      activeCompany = index;
      for (const row of tableRows.rows) row.classList.toggle("nv-statement-selected", Number(row.dataset.company) === index);
      $("nv-revenue-growth-bars").querySelectorAll("button").forEach(button => {
        button.setAttribute("aria-pressed", String(Number(button.dataset.company) === index));
      });
    }

    function drawGrowth(rows, title, growthBasis, format) {
      const bars = $("nv-revenue-growth-bars");
      bars.setAttribute("aria-label", title + " by company");
      const values = rows.map(row => ({ i: row.i, growth: row.growth[growthBasis] }));
      const present = values.filter(row => Number.isFinite(row.growth));
      const maxUp = Math.max(0, ...present.map(row => row.growth));
      const maxDown = Math.max(0, ...present.map(row => -row.growth));
      const span = maxUp + maxDown || 1;
      bars.style.setProperty("--bar-zero", 100 * maxDown / span + "%");
      bars.replaceChildren(...values.map(({ i, growth }) => {
        const company = companies[i];
        const button = element("button", "", "nv-statement-bar-row");
        const label = element("span", company.ticker);
        const track = element("span", "", "nv-statement-bar-track");
        track.setAttribute("aria-hidden", "true");
        const value = element("span", format(growth), "nv-revenue-bar-value");
        button.type = "button";
        button.dataset.company = i;
        button.setAttribute("aria-label", company.name + ", " + title + " " + (Number.isFinite(growth) ? format(growth) : "unavailable"));
        if (Number.isFinite(growth)) {
          const bar = element("i", "", growth === 0 ? "nv-statement-bar-zero" : "");
          bar.style.left = 100 * (maxDown + Math.min(0, growth)) / span + "%";
          bar.style.width = 100 * Math.abs(growth) / span + "%";
          bar.style.backgroundColor = growth < 0 ? "#933e44" : i === 0 ? green : blue;
          track.append(bar);
        }
        button.append(label, track, value);
        button.addEventListener("click", () => {
          showCompany(i);
          const row = tableRows.querySelector('tr[data-company="' + i + '"]');
          row.focus({ preventScroll: true });
          row.scrollIntoView({ block: "center", inline: "nearest" });
        });
        return button;
      }));
    }

    function drawTable(snapshot, annual, revenueShare, formatAmount, formatChange) {
      tableRows.replaceChildren(...snapshot.rows.map(item => {
        const { i, end, amount, growth, source } = item;
        const row = element("tr");
        row.dataset.company = i;
        row.tabIndex = -1;
        if (i === 0) row.classList.add("nv-focus");
        const filing = element("td");
        const filingDate = charts.date(end);
        if (end && /^https:\/\//.test(source)) {
          const link = element("a", filingDate);
          link.href = source;
          link.target = "_blank";
          link.rel = "noopener";
          link.setAttribute("aria-label", companies[i].name + " filing for the period ended " + filingDate);
          filing.append(link);
        } else {
          filing.textContent = filingDate;
        }
        const growthCell = value => element("td", formatChange(value), value < 0 ? "nv-neg" : value > 0 ? "nv-pos" : "");
        const qoq = growthCell(growth.QoQ);
        qoq.hidden = annual;
        const share = snapshot.total && Number.isFinite(amount) ? amount / snapshot.total * 100 : null;
        const shareCell = element("td", pct(share));
        shareCell.hidden = !revenueShare;
        row.append(companyCell(companies[i]), filing, element("td", formatAmount(amount)), qoq, growthCell(growth.YoY), shareCell);
        return row;
      }));
    }

    function render(printPeers) {
      const forPrint = printPeers instanceof Set;
      if (!isComparing && !forPrint) return;
      const field = isComparable(metric.value) ? metric.value : revenueField;
      const frequency = $("nv-frequency").value;
      const annual = frequency === "annual";
      basis.querySelector('[value="QoQ"]').disabled = annual;
      if (annual) basis.value = "YoY";
      rankingMode.querySelector('[value="QoQ"]').disabled = annual;
      if (annual && rankingMode.value === "QoQ") rankingMode.value = "YoY";
      const descriptor = descriptors.get(field);
      const margin = descriptor.type === "pct";
      const shortName = rankingMetrics.find(([key]) => key === field)?.[1];
      const name = margin ? shortName : descriptor.name === "Net income to parent" ? "Net income to shareholders" : descriptor.name;
      const changeName = margin ? "change" : "growth";
      const changeUnit = margin ? " (pp)" : "";
      const growthTitle = name + " " + changeName;
      const formatAmount = margin ? pct : fig;
      const formatChange = margin ? signedPoints : growthPct;
      const axisAmount = margin ? pct : value => dollar(value, 1) + "B";
      rankingMode.querySelector('[value="actual"]').textContent = margin ? "Margin %" : "Actual USD";
      rankingMode.querySelector('[value="QoQ"]').textContent = "QoQ " + changeName + changeUnit;
      rankingMode.querySelector('[value="YoY"]').textContent = "YoY " + changeName + changeUnit;
      $("nv-revenue-basis-label").textContent = margin ? "Change basis" : "Growth basis";
      const revenueShare = field === revenueField;
      const shareOption = units.querySelector('[value="share"]');
      units.closest("label").hidden = !revenueShare;
      $("nv-revenue-share").hidden = !revenueShare;
      $("nv-revenue-share-column").hidden = !revenueShare;
      $("nv-revenue-qoq-column").hidden = annual;
      $("nv-revenue-qoq-column").textContent = "QoQ " + changeName + changeUnit;
      $("nv-revenue-growth-column").textContent = "YoY " + changeName + changeUnit;
      $("nv-revenue-growth-title").textContent = growthTitle;
      $("nv-revenue-scale-title").textContent = revenueShare ? "Revenue scale and share" : name + (margin ? " over time" : " · USD billions");
      $("nv-revenue-amount-column").textContent = name + (margin ? " (%)" : " (USD)");
      const dates = nvidiaPeriods[frequency].slice(-Number(lookback.value));
      const peerSet = forPrint ? printPeers : selected;
      const peers = companies.map((_, i) => i).filter(i => i > 0 && peerSet.has(companies[i].ticker));
      const snapshots = dates.map(period => comparison(period, peers, frequency, descriptor, revenueShare));
      const peerMedian = margin && peers.length > peerColors.length;
      $("nv-revenue-method").textContent = (margin ? "Margin changes are current minus prior margin, shown in percentage points. "
          + (peerMedian ? "The peer trend shows the median of selected peers with data. " : "")
          : "Growth uses each issuer’s reporting currency and requires a positive prior-period figure. ")
        + "Quarterly filing ends match within 45 days of NVIDIA’s. Annual filing ends match within 125 days.";
      const shareAvailable = snapshots.some(item => item.total !== null);
      shareOption.disabled = !shareAvailable;
      shareOption.textContent = shareAvailable || !revenueShare ? "Revenue share %" : "Revenue share % · incomplete data";
      if (revenueShare && !shareAvailable) units.value = "usd";
      const labels = dates.map(period => period.split(" ")[1]);
      const asShare = revenueShare && units.value === "share";
      const plottedValue = (item, value) => {
        if (!asShare) return value;
        return item.total && Number.isFinite(value) ? 100 * value / item.total : null;
      };
      const series = [{ label: "NVIDIA", color: green, values: snapshots.map(item => plottedValue(item, item.own)) }];
      if (peers.length <= peerColors.length) {
        peers.forEach((company, index) => {
          series.push({ label: companies[company].ticker, color: peerColors[index],
            values: snapshots.map(item => plottedValue(item, item.rows[index + 1].amount)) });
        });
      } else if (margin) {
        series.push({ label: "Peer median", color: blue, values: snapshots.map(item =>
          window.NvidiaValuation.median(item.reported.map(row => row.amount))) });
      } else {
        if (asShare || !snapshots.some(item => item.reported.some(row => row.amount < 0))) {
          series.push({ label: "Matched peers", color: blue, values: snapshots.map(item => plottedValue(item, item.peerTotal)) });
        } else {
          for (const [label, color, sign] of [["Peer positives", blue, 1], ["Peer negatives", "#933e44", -1]]) {
            const values = snapshots.map(item => {
              const amounts = item.reported.filter(row => sign * row.amount >= 0);
              return amounts.length ? amounts.reduce((sum, row) => sum + row.amount, 0) : null;
            });
            if (values.some(Number.isFinite)) series.push({ label, color, values });
          }
        }
      }
      const hasPlot = series.some(line => line.values.some(Number.isFinite));
      if (!peers.includes(activeCompany)) activeCompany = 0;
      $("nv-revenue-peer-count").textContent = peers.length + " of " + (companies.length - 1);
      options(chooser, [...snapshots].reverse().map(({ period, end }) => [period, charts.date(end)]), activePeriods[frequency]);
      let initial = dates.indexOf(chooser.value);
      if (initial < 0) initial = dates.length - 1;
      function rankSnapshot(snapshot) {
        const mode = rankingMode.value;
        const actual = mode === "actual";
        const entries = snapshot.rows.map(row => ({
          company: companies[row.i], i: row.i, featured: row.i === 0,
          value: actual ? row.amount : row.growth[mode],
          context: row.end ? "Filing ended " + charts.date(row.end) : "",
          filingEnd: row.end,
        }));
        const count = entries.filter(row => Number.isFinite(row.value)).length;
        const unit = rankingMode.selectedOptions[0].textContent;
        $("fin-rank-summary").textContent = (shortName || name) + " · " + unit + " · NVIDIA period ended " + charts.date(snapshot.end)
          + " · " + count + " of " + entries.length + " companies with data";
        ranking.render(entries, {
          key: [field, mode, frequency, ...peers].join("/"), label: shortName || name, higher: true,
          format: actual ? formatAmount : formatChange,
          axisFormat: actual ? axisAmount : margin ? points : pct,
          onSelect: row => showCompany(row.i),
        });
      }
      rankingMode.onchange = () => rankSnapshot(snapshots[dates.indexOf(chooser.value)]);
      const inspect = index => {
        const snapshot = snapshots[index];
        if (!forPrint) activePeriods[frequency] = snapshot.period;
        chooser.value = snapshot.period;
        $("nv-revenue-growth-detail").textContent = basis.value + (margin ? " · Percentage points" : "") + " · NVIDIA period ended " + charts.date(snapshot.end);
        $("nv-revenue-share-value").textContent = pct(snapshot.total ? snapshot.own / snapshot.total * 100 : null);
        const matched = snapshot.reported.length;
        const coverage = matched + " of " + peers.length + " selected peers with a matched figure";
        $("nv-revenue-coverage").textContent = peers.length ? coverage : "NVIDIA only";
        $("nv-revenue-share-coverage").textContent = peers.length === 0 ? "Select a peer to calculate NVIDIA’s share."
          : snapshot.total ? fig(snapshot.total) + " combined"
            : "Every selected company needs a matched revenue figure.";
        drawGrowth(snapshot.rows, growthTitle, basis.value, formatChange);
        drawTable(snapshot, annual, revenueShare, formatAmount, formatChange);
        showCompany(activeCompany);
        rankSnapshot(snapshot);
      };
      chooser.onchange = () => {
        const index = dates.indexOf(chooser.value);
        if (index < 0) return;
        if (hasPlot) charts.select(chart, index);
        else inspect(index);
      };
      if (!hasPlot) inspect(initial);
      charts.render(chart, {
        title: asShare ? "Share of selected revenue by company"
          : name + (margin ? " in percent, NVIDIA and " + (peerMedian ? "the peer median" : "matched peers") : " in US dollars, NVIDIA and matched peers"),
        dates: snapshots.map(item => item.end),
        axisLabels: labels, selectionLabels: snapshots.map(item => charts.date(item.end)),
        domain: asShare ? { floor: 0, ceil: 100, step: 25 } : undefined,
        axis: asShare ? pct : axisAmount, format: asShare ? pct : formatAmount,
        bars: !margin, stacked: !margin, active: initial, onSelect: inspect, series,
      });
    }

    function show(view) {
      isComparing = view === true;
      const all = view === "all";
      const solo = !all && !isComparing;
      const changedMetric = metricControls.setFilter(isComparing ? isComparable : () => true);
      $("nv-fin-solo").hidden = $("nv-fin-solo-filters").hidden = !solo;
      $("nv-fin-all").hidden = !all;
      $("nv-fin-metric-controls").hidden = all;
      compare.hidden = $("nv-fin-peer-filters").hidden = !isComparing;
      $("nv-fin-solo-toggle").setAttribute("aria-pressed", String(solo));
      $("nv-fin-peer-toggle").setAttribute("aria-pressed", String(isComparing));
      $("nv-fin-all-toggle").setAttribute("aria-pressed", String(all));
      if (changedMetric) metric.dispatchEvent(new Event("change"));
      else render();
      if (all) renderAllStatements();
    }

    $("nv-fin-solo-toggle").onclick = () => show(false);
    $("nv-fin-peer-toggle").onclick = () => show(true);
    $("nv-fin-all-toggle").onclick = () => show("all");
    [$("nv-frequency"), metric, basis, lookback, units].forEach(control => control.addEventListener("change", render));

    const preset = $("nv-revenue-peer-preset");
    options(preset, [["", "Choose a peer set"], ["direct", "AMD, Intel and Qualcomm"],
      ...Object.keys(groups).map(name => [name, name]), ["all", "All 30 peers"], ["none", "Clear selection"]], defaultPeerGroup);
    preset.onchange = () => {
      if (!preset.value) return;
      const tickers = preset.value === "all" ? companies.slice(1).map(company => company.ticker)
        : preset.value === "direct" ? directPeers : groups[preset.value] || [];
      selected.clear();
      for (const ticker of tickers) selected.add(ticker);
      for (const box of inputs) box.checked = selected.has(box.value);
      render();
    };
    companyChoices.replaceChildren();
    for (const company of companies.slice(1)) {
      const label = element("label", "", "nv-statement-peer-option");
      const box = element("input");
      box.type = "checkbox";
      box.value = company.ticker;
      box.checked = selected.has(company.ticker);
      box.onchange = () => {
        if (box.checked) selected.add(box.value);
        else selected.delete(box.value);
        preset.value = "";
        render();
      };
      inputs.push(box);
      label.append(box, element("span", company.name + " · " + company.ticker));
      companyChoices.append(label);
    }
    show(false);
    return {
      show,
      preparePrint: peers => { if (!isComparing) render(peers); },
      pdfRankings() {
        const frequency = $("nv-frequency").value;
        const dates = nvidiaPeriods[frequency];
        const period = [chooser.value, activePeriods[frequency]].find(value => dates.includes(value)) || dates.at(-1);
        const peers = companies.slice(1).map((_, index) => index + 1);
        return rankingMetrics.flatMap(([field, label]) => {
          const descriptor = descriptors.get(field);
          const margin = descriptor.type === "pct";
          const snapshot = comparison(period, peers, frequency, descriptor, false);
          const metricLabel = label === "Net Income" ? "Net profit" : label;
          return ["actual", "YoY"].map(mode => {
            const actual = mode === "actual";
            const measure = actual ? (margin ? "%" : "USD billions") : mode + (margin ? " change (pp)" : " growth (%)");
            return {
              title: metricLabel + " / " + measure,
              description: actual ? (margin ? metricLabel + " as a share of revenue." : "Reported " + metricLabel.toLowerCase() + " in USD billions.")
                : margin ? "Current margin minus prior-year margin, in percentage points."
                  : "Change from the comparable prior-year period divided by its positive base.",
              detail: "NVIDIA period ended " + charts.date(snapshot.end),
              higher: true,
              format: actual ? (margin ? pct : fig) : (margin ? signedPoints : growthPct),
              entries: snapshot.rows.map(row => ({
                company: companies[row.i], featured: row.i === 0, value: actual ? row.amount : row.growth[mode],
              })),
            };
          });
        });
      },
    };
  }

  window.NvidiaRevenuePeerHistory = { mount };
})();
