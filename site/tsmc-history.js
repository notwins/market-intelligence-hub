(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const base = JSON.parse($("tsmc-data").textContent);
  const hosted = base.edition === "public";
  let current = base;
  let events;
  const resetMarkup = () => {
    const sections = [...document.querySelectorAll("main > section")];
    return sections.map(section => [section.id, section.innerHTML]);
  };
  const originalSections = resetMarkup();
  const originalPrint = $("print-options").innerHTML;
  const privateKeys = ["bos", "taiwan", "events", "morningstar", "reports", "library", "brief", "latestCoverage"];

  function activate(data) {
    events?.abort();
    events = new AbortController();
    current = data;
    for (const [id, html] of originalSections) $(id).innerHTML = html;
    $("print-options").innerHTML = originalPrint;
    renderDashboard(data, events.signal);
    if (document.body.dataset.sharePage === "tsmc") document.dispatchEvent(new Event("history-sections-ready"));
    if (!hosted) return;
    const loaded = !!current.morningstar;
    $("private-loader").hidden = false;
    $("private-clear").hidden = !loaded;
    $("private-status").textContent = loaded ? "Local research loaded for this tab." : "Your archive files stay on your computer.";
    $("private-clear").onclick = () => {
      activate(base);
      $("private-file").focus();
    };
    $("private-file").onchange = async event => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        if (file.size > 5_000_000) throw new Error("The file is too large.");
        const pack = JSON.parse(await file.text());
        const p = pack.data;
        if (pack.format !== "mih-tsmc-private-research" || pack.version !== 1 || pack.issuer !== "TSM" ||
            !p || !privateKeys.every(key => Object.hasOwn(p, key)) ||
            !["bos", "taiwan", "events", "reports"].every(key => Array.isArray(p[key])) ||
            !Array.isArray(p.morningstar?.valuation?.rows) || !Array.isArray(p.library?.notes) ||
            !Array.isArray(p.library?.peers?.rows) || !Array.isArray(p.library?.projections?.rows) ||
            !Number.isFinite(p.latestCoverage?.price)) throw new Error("Choose the TSMC research data JSON.");
        try {
          const issues = Array.isArray(p.coverageIssues) ? p.coverageIssues.filter(r => typeof r?.edition === "string" && typeof r.priceDate === "string" && Number.isFinite(r.price)) : [];
          activate({ ...base, ...Object.fromEntries(privateKeys.map(key => [key, p[key]])), coverageIssues: issues });
        } catch {
          activate(base);
          throw new Error("The research data could not be read.");
        }
        $("private-clear").focus();
      } catch (error) {
        $("private-status").textContent = error instanceof SyntaxError ? "Choose the TSMC research data JSON." : error.message;
        $("private-file").value = "";
      }
    };
  }

  function renderDashboard(data, signal) {
  const privateReady = !!data.morningstar;
  const local = !hosted;
  $("edition-label").textContent = local ? "Owner-local research edition" : "Market Intelligence Hub";
  document.querySelectorAll("[data-private]").forEach(panel => { panel.hidden = !privateReady; });
  $("statement-source").querySelector('[value="morningstar"]').disabled = !privateReady;
  const valid = Number.isFinite;
  const number = (n, places = 0) => valid(n) ? n.toLocaleString("en-US", { maximumFractionDigits: places }) : "—";
  const pct = n => valid(n) ? number(n, 1) + "%" : "—";
  const multiple = n => valid(n) ? number(n, 2) + "×" : "—";
  const bil = n => valid(n) ? "NT$" + number(n / 1e9, 1) + "B" : "—";
  const usd = n => valid(n) ? "US$" + number(n, 2) : "—";
  const esc = raw => String(raw ?? "—").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const link = (url, label) => (/^https:\/\//.test(url || "") || (local && /^file:\/\/\//.test(url || "")))
    ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>` : esc(label);
  const get = (period, ...labels) => {
    const rows = period?.rows ?? [];
    for (const label of labels) {
      const row = rows.find(item => item[1] === label && valid(item[2]));
      if (row) return row[2];
    }
    return null;
  };
  const div = (a, b) => valid(a) && valid(b) && b !== 0 ? a / b : null;
  const delta = (a, b) => valid(a) && valid(b) ? a - b : null;
  const scale = (n, by) => valid(n) ? n * by : null;

  function choices(id, options, wanted) {
    const field = $(id);
    field.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
    if (options.some(([value]) => String(value) === String(wanted))) field.value = wanted;
  }

  function table(headers, rows, { numeric = [], highlight = () => false } = {}) {
    const cell = (tag, value, i) => `<${tag}${numeric.includes(i) ? ' class="num"' : ""}${tag === "th" ? ' scope="col"' : ""}>${value}</${tag}>`;
    if (!rows.length) return '<p class="note">No matching observations.</p>';
    return `<table><thead><tr>${headers.map((h, i) => cell("th", esc(h), i)).join("")}</tr></thead><tbody>
      ${rows.map((r, j) => `<tr${highlight(j) ? ' class="selected"' : ""}>${r.map((c, i) => cell("td", c, i)).join("")}</tr>`).join("")}</tbody></table>`;
  }

  function kpis(id, cards) {
    $(id).innerHTML = cards.map(([label, value, detail]) =>
      `<article class="kpi"><small>${esc(label)}</small><strong>${esc(value)}</strong><small>${esc(detail)}</small></article>`).join("");
  }

  function bars(id, rows, format, maximum = 100) {
    const diverging = rows.some(row => row[1] < 0);
    $(id).innerHTML = `<div class="bar-list${diverging ? " diverging" : ""}">${rows.filter(row => valid(row[1])).map(([name, n, highlight]) => {
      const limit = diverging ? 50 : 100;
      const length = Math.min(limit, Math.abs(n) / maximum * limit);
      const offset = diverging ? (n < 0 ? 50 - length : 50) : 0;
      return `<div class="bar-row${highlight ? " highlight" : ""}"><span>${esc(name)}</span><span class="track" aria-hidden="true"><span style="width:${length}%;margin-left:${offset}%"></span></span><strong>${esc(format(n))}</strong></div>`;
    }).join("")}</div>`;
  }

  const chartSelections = new Map();
  const chartSnapshots = new Map();
  let printing = false;
  function draw(id, readout, points, { name, units, format = number, selected, onSelect } = {}) {
    const mount = $(id);
    const out = $(readout);
    const naturalWidth = mount.clientWidth || 600;
    const width = Math.max(300, Math.round(printing ? Math.min(naturalWidth, 610) : naturalWidth));
    const mode = !printing && document.body.dataset.sharePage === "tsmc" ? mount.dataset.plotSize : "";
    const height = mode === "large" ? (width < 500 ? 360 : 470) :
      mode === "small" ? (width < 500 ? 158 : 190) : (width < 500 ? 206 : 265);
    const left = width < 500 ? 47 : 55;
    const right = width - 17;
    const top = 16;
    const bottom = height - 35;
    const observed = points.map((point, index) => ({ ...point, index })).filter(point => valid(point.value));
    if (!observed.length) {
      chartSnapshots.delete(id);
      mount.replaceChildren();
      out.textContent = "No observations for this selection.";
      return;
    }
    const values = observed.map(p => p.value);
    const low = Math.min(0, ...values);
    const high = Math.max(0, ...values);
    const span = high === low ? 1 : high - low;
    const max = high + span * .09;
    const min = low < 0 ? low - span * .09 : low;
    const numericX = points.every(point => valid(point.x)) && points.length > 1;
    const xMin = numericX ? points[0].x : 0;
    const xMax = numericX ? points.at(-1).x : points.length - 1;
    const x = i => xMax === xMin ? (left + right) / 2 : left + ((numericX ? points[i].x : i) - xMin) * (right - left) / (xMax - xMin);
    const y = value => bottom - (value - min) / (max - min) * (bottom - top);
    const selectionKey = [id, name, units].join("|");
    const active = observed.find(point => point.label === (selected ?? chartSelections.get(selectionKey))) ?? observed.at(-1);
    const snapshot = {title:name + " · " + units, labels:points.map(p => p.label), series:[{label:name, color:"#862f48", values:points.map(p => p.value)}], active:active.index};
    chartSnapshots.set(id, snapshot);
    let path = "";
    points.forEach(({ value }, i) => {
      if (valid(value)) path += `${i > 0 && valid(points[i - 1].value) ? "L" : "M"}${x(i).toFixed(1)},${y(value).toFixed(1)} `;
    });
    const labels = Math.min(points.length, Math.max(2, Math.floor(width / 95)));
    const ticks = Array.from({ length: labels }, (_, i) => labels === 1 ? 0 : Math.round(i * (points.length - 1) / (labels - 1)));
    const grid = Array.from({ length: 5 }, (_, i) => {
      const tick = min + i / 4 * (max - min);
      return `<line class="axis" x1="${left}" x2="${right}" y1="${y(tick)}" y2="${y(tick)}"/><text class="tick" x="${left - 5}" y="${y(tick) + 4}" text-anchor="end">${esc(number(tick, Math.abs(max) < 25 ? 1 : 0))}</text>`;
    }).join("");
    const xLabels = ticks.map((i, j) => `<text class="tick" x="${x(i)}" y="${height - 12}" text-anchor="${j === 0 ? "start" : j === ticks.length - 1 ? "end" : "middle"}">${esc(points[i].tick || points[i].label)}</text>`).join("");
    mount.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="group" aria-label="${esc(name + " · " + units)}">
      ${grid}${xLabels}<path class="line" d="${path}"/>
      ${observed.map(point => `<g class="target" data-point="${point.index}" tabindex="${point === active ? "0" : "-1"}" role="button" aria-label="${esc(point.label + " · " + format(point.value))}">
        <circle cx="${x(point.index)}" cy="${y(point.value)}" r="10" fill="transparent"/><circle class="marker${point === active ? " selected" : ""}" cx="${x(point.index)}" cy="${y(point.value)}" r="${points.length > 45 ? 2.5 : 3.5}"><title>${esc(point.label + " · " + format(point.value))}</title></circle></g>`).join("")}</svg>`;
    const show = point => { out.textContent = `${point.label} · ${name} ${format(point.value)} · ${units}${point.note ? " · " + point.note : ""}`; };
    show(active);
    mount.querySelectorAll(".target").forEach(node => {
      const index = Number(node.dataset.point);
      const point = points[index];
      node.addEventListener("pointerenter", () => show(point));
      node.addEventListener("focus", () => show(point));
      const selectPoint = () => {
        show(point);
        chartSelections.set(selectionKey, point.label);
        snapshot.active = index;
        mount.querySelector('[tabindex="0"]')?.setAttribute("tabindex", "-1");
        node.setAttribute("tabindex", "0");
        mount.querySelector(".marker.selected")?.classList.remove("selected");
        node.querySelector(".marker").classList.add("selected");
        onSelect?.(point);
      };
      node.addEventListener("click", selectPoint);
      node.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectPoint();
        } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          const position = observed.findIndex(candidate => candidate.index === index);
          const next = observed[position + (e.key === "ArrowRight" ? 1 : -1)];
          if (next) {
            const target = mount.querySelector(`[data-point="${next.index}"]`);
            target.focus();
            target.dispatchEvent(new MouseEvent("click"));
          }
        }
      });
    });
  }

  const filings = data.statements;
  const recent = filings.quarterly;
  const income = recent.income[0];
  const balance = recent.balance[0];
  const cash = recent.cash[0];
  const revenue = get(income, "Revenue");
  const revenueOf = period => get(period, "Revenue", "Net revenue", "Total revenue", "Total net revenue", "Revenue from contracts with customers", "Net sales");
  const margin = (period, ...fields) => scale(div(get(period, ...fields), revenueOf(period)), 100);
  const priorIncome = recent.income.find(period => period.end === "2025-09-30");
  const change = (curr, prior) => scale(delta(div(curr, prior), 1), 100);
  const signed = (n, suffix) => valid(n) ? (n > 0 ? "+" : "") + number(n, 1) + suffix : "—";
  const revenueGrowth = change(revenue, revenueOf(priorIncome));
  kpis("latest-kpis", [
    ["Revenue", bil(revenue), signed(revenueGrowth, "% year over year")],
    ["Gross margin", pct(margin(income, "Gross profit")), signed(delta(margin(income, "Gross profit"), margin(priorIncome, "Gross profit")), " percentage points YoY")],
    ["Operating margin", pct(margin(income, "Operating income")), signed(delta(margin(income, "Operating income"), margin(priorIncome, "Operating income")), " percentage points YoY")],
    ["Net income to parent", bil(get(income, "Net income to parent")), signed(change(get(income, "Net income to parent"), get(priorIncome, "Net income to parent")), "% year over year")],
    ["Diluted earnings", twdAmount(get(income, "Diluted EPS")), "Per common share · US$4.60 per ADR"],
  ]);
  function twdAmount(n) { return valid(n) ? "NT$" + number(n, 2) : "—"; }

  const moneyFin = n => number(n, 2);
  const finMetrics = {
    revenue: ["Revenue", "NT$ billions", p => scale(get(p.income, "Revenue"), 1e-9), moneyFin, "income"],
    gross: ["Gross margin", "% of revenue", p => margin(p.income, "Gross profit"), pct, "income"],
    operating: ["Operating margin", "% of revenue", p => margin(p.income, "Operating income"), pct, "income"],
    netMargin: ["Net margin to parent", "% of revenue", p => margin(p.income, "Net income to parent"), pct, "income"],
    net: ["Net income to parent", "NT$ billions", p => scale(get(p.income, "Net income to parent"), 1e-9), moneyFin, "income"],
    eps: ["Diluted EPS", "NT$ per common share", p => get(p.income, "Diluted EPS"), moneyFin, "income"],
    assets: ["Assets", "NT$ billions", p => scale(get(p.balance, "Total assets"), 1e-9), moneyFin, "balance"],
    liabilities: ["Liabilities", "NT$ billions", p => scale(get(p.balance, "Total liabilities"), 1e-9), moneyFin, "balance"],
    equity: ["Total equity", "NT$ billions", p => scale(get(p.balance, "Total equity"), 1e-9), moneyFin, "balance"],
    cash: ["Operating cash flow", "NT$ billions", p => scale(get(p.cash, "Operating cash flow"), 1e-9), moneyFin, "cash"],
    capex: ["Capital expenditure", "NT$ billions", p => scale(get(p.cash, "Capital expenditures"), 1e-9), moneyFin, "cash"],
    fcf: ["Free cash flow", "NT$ billions", p => scale(delta(get(p.cash, "Operating cash flow"), get(p.cash, "Capital expenditures")), 1e-9), moneyFin, "cash"],
  };
  choices("fin-metric", Object.entries(finMetrics).map(([key, metric]) => [key, metric[0]]));

  function periods(group) {
    const byEnd = new Map();
    for (const [kind, items] of Object.entries(group)) {
      for (const period of items) {
        if (!byEnd.has(period.end)) byEnd.set(period.end, { end: period.end, label: period.label });
        byEnd.get(period.end)[kind] = period;
      }
    }
    return [...byEnd.values()].sort((a, b) => a.end.localeCompare(b.end));
  }
  const financialPeriods = Object.fromEntries(["annual", "quarterly"].map(key => [key, periods(filings[key])]));
  let statementRows = [];
  let statementMeta = [];
  let lineSources = {};

  let bridge;
  function renderBridge(){
    const rows = financialPeriods[$("fin-frequency").value];
    const now = rows.find(p => p.end === $("fin-period").value);
    const prevEnd = String(Number(now.end.slice(0,4)) - 1) + now.end.slice(4);
    const prev = rows.find(p => p.end === prevEnd);
    function measures(p){
      if(!p) return Array(6).fill(null);
      const rev = revenueOf(p.income);
      const cashFlow = get(p.cash,"Operating cash flow"), spending=get(p.cash,"Capital expenditures");
      return [get(p.income,"Gross profit"), get(p.income,"Operating income"), get(p.income,"Net income to parent"), cashFlow, spending, delta(cashFlow,spending)].map(n=>scale(div(n,rev),100));
    }
    const a=measures(prev), b=measures(now);
    const labels=["Gross profit","Operating profit","Net income to parent","Operating cash flow","Cash capital spending","Free cash flow"];
    bridge={previous:prev?.label??"Prior-year gap",current:now.label,rows:labels.map((k,i)=>[k,a[i],b[i],delta(b[i],a[i])]),url:now.income?.url,cashUrl:now.cash?.url};
    $("bridge-rows").innerHTML=table(["Per NT$100 of revenue",bridge.previous,bridge.current,"Change"],bridge.rows.map(([k,a,b,d])=>[esc(k),twdAmount(a),twdAmount(b),esc(signed(d," NT$"))]),{numeric:[1,2,3]});
    $("bridge-note").innerHTML="Profit measures and cash flows use different accounting bases. Free cash flow equals operating cash flow less cash capital spending. "+link(bridge.url,"Income statement")+" · "+link(bridge.cashUrl,"Cash flow statement");
  }
  function renderStatement() {
    renderBridge();
    lineSources = {};
    const frequency = $("fin-frequency").value;
    const kind = $("statement-kind").value;
    const source = $("statement-source").value;
    const selected = financialPeriods[frequency].find(item => item.end === $("fin-period").value);
    const period = selected[kind];
    const isExport = source === "morningstar";
    $("export-control").hidden = !isExport;
    if (isExport) {
      const raw = data.morningstar[frequency][kind];
      const label = selected.label.replace("FY ", "");
      if ($("export-period").dataset.scope !== [frequency, kind, label].join("/")) {
        choices("export-period", raw.periods.filter(Boolean).map(key => [key, key]), label);
        $("export-period").dataset.scope = [frequency, kind, label].join("/");
      }
      const index = raw.periods.indexOf($("export-period").value);
      statementRows = raw.rows.map(([line, ...values]) => ["", line, values[index], /per share|earnings per share|eps|dividends per/i.test(line) ? "TWD per common share" : /shares outstanding/i.test(line) ? "Shares" : "Provider units"]);
      $("statement-note").innerHTML = `${esc($("export-period").value)} · Morningstar, as originally reported${local && raw.path ? " · " + link(raw.path, "Open original export") : ""}. The export preserves original signs and scale. Provider units apply where the row’s unit is unspecified.`;
      statementMeta = ["Morningstar", $("export-period").value, "", "As originally reported", raw.label];
    } else {
      statementRows = period?.rows ?? [];
      const original = data.archive.find(item => item.end === selected.end);
      const filingBasis = period?.basis || "Source gap";
      const page = selected.end === "2026-09-30" ? { income: "5–6", balance: "4", cash: "8–9" }[kind] : null;
      $("statement-note").innerHTML = `${esc(selected.label)} · ${esc(selected.end)} · ${esc(filingBasis)}${page ? " · pages " + page : ""}${period ? " · " + link(period.url, "Issuer filing") : ""}${local && original?.path ? " · " + link(original.path, "Local original") : ""}`;
      lineSources=period?.rowSources||{};
      const extra=(period?.sourceUrls||[]).filter(href=>href!==period.url);
      if(extra.length)$("statement-note").innerHTML+=" · "+extra.map((href,i)=>link(href,"Supporting source "+(i+1)+(href.includes("#page=")?" · p. "+href.split("#page=")[1]:""))).join(" · ");
      statementMeta = ["TSMC", selected.label, selected.end, filingBasis + (page ? " (pages " + page + ")" : ""), period?.url];
    }
    const query = $("statement-search").value.trim().toLowerCase();
    statementRows = statementRows.filter(([section, line]) => `${section} ${line}`.toLowerCase().includes(query));
    $("statement-table").innerHTML = table(["Line item", "Value", "Basis"], statementRows.map(([, line, n, unit]) => [
      esc(line), esc(number(n, 4)), esc(unit === "per share" ? "TWD per common share" : unit)+(lineSources[line]?" · "+link(lineSources[line].url,"Original source for this row"):""),
    ]), { numeric: [1] });
  }
  function renderFinancial() {
    const rows = financialPeriods[$("fin-frequency").value];
    choices("fin-period", rows.toReversed().map(row => [row.end, row.label]), $("fin-period").value);
    const [name, units, derive, format] = finMetrics[$("fin-metric").value];
    draw("fin-chart", "fin-readout", rows.map(row => ({
      label: row.label, tick: row.label.endsWith(row.end.slice(0, 4)) ? row.label.replace("FY ", "").replace(/(Q\d) 20/, "$1 ’") : row.label,
      value: derive(row), end: row.end,
    })), { name, units, format, selected: rows.find(row => row.end === $("fin-period").value).label, onSelect: point => {
      $("fin-period").value = point.end;
      renderStatement();
    } });
    renderStatement();
  }

  $("fin-frequency").addEventListener("change", () => { $("fin-period").replaceChildren(); renderFinancial(); });
  $("fin-metric").addEventListener("change", () => { $("statement-kind").value = finMetrics[$("fin-metric").value][4]; renderFinancial(); });
  $("fin-period").addEventListener("change", renderFinancial);
  for (const id of ["statement-kind", "statement-source", "export-period"]) $(id).addEventListener("change", renderStatement);
  $("statement-search").addEventListener("input", renderStatement);
  $("statement-reset").addEventListener("click", () => {
    $("fin-frequency").value = "quarterly";
    $("fin-metric").value = "revenue";
    $("fin-period").replaceChildren();
    $("statement-source").value = "filing";
    $("statement-kind").value = "income";
    $("statement-search").value = "";
    renderFinancial();
  });
  $("statement-csv").addEventListener("click", () => {
    const csvCell = raw => {
      const cell = String(raw ?? "");
      return '"' + (typeof raw === "string" && /^[=+@\-\t\r]/.test(cell) ? "'" + cell : cell).replaceAll('"', '""') + '"';
    };
    const rows = [["Group", "Line item", "Value", "Unit", "Publisher", "Period", "Period end", "Basis", "Source"],
      ...statementRows.map(([group, line, value, unit]) => [group, line, value, unit === "per share" ? "TWD per common share" : unit, ...statementMeta.slice(0,3),lineSources[line]?.basis||statementMeta[3],lineSources[line]?.url||statementMeta[4]])];
    const href = URL.createObjectURL(new Blob(["\ufeff", rows.map(row => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = href;
    a.download = `TSMC-${$("statement-source").value}-${$("statement-kind").value}-${$("statement-source").value === "filing" ? $("fin-period").value : $("export-period").value}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  });
  function renderMonthly() {
    const values = [401.255, 317.657, 415.191, 410.726, 416.975, 442.680, 467.580, 514.806, 511.857, 586.890];
    draw("monthly-chart", "monthly-readout", values.map((value, i) => ({ label: new Date(Date.UTC(2026, i)).toLocaleString("en", { month: "short", timeZone: "UTC" }), value })),
      { name: "Monthly revenue", units: "NT$ billions", format: n => number(n, 3) });
  }

  const bosMetrics = {
    price: ["BOS snapshot price", "USD per ADR", usd],
    fair_value_or_target_price: ["BOS fair value or target", "USD per ADR", usd],
    forward_pe: ["BOS forward P/E", "multiple", multiple],
    implied_forward_eps: ["BOS implied forward EPS", "USD per ADR", usd],
    forward_pb: ["BOS forward P/B", "multiple", multiple],
    dividend_yield_pct: ["BOS consensus dividend yield", "%", pct],
    forward_eps_growth_pct: ["BOS forward EPS growth", "%", pct],
    forward_roe_pct: ["BOS forward ROE", "%", pct],
    market_cap_usd_bn: ["BOS market capitalization", "USD billions", n => number(n, 1)],
    upside_pct: ["BOS source upside or downside", "%", pct],
  };
  const twd = twdAmount;
  const taiwanMetrics = {
    price: ["BOS snapshot price", "TWD per common share", twd, 1],
    forward_pe: ["BOS forward P/E", "multiple", multiple, 2],
    implied_forward_eps: ["BOS implied forward EPS", "TWD per common share", twd, 3],
    pe_change: ["BOS forward P/E change", "%", pct, 4],
  };
  function renderMarket() {
    const symbol = $("market-listing").value;
    const us = symbol === "tsm";
    const quoteUnit = us ? "USD per ADR" : "TWD per common share";
    const quoteFormat = us ? usd : twd;
    const metrics = {
      months: ["Month-end closing price", quoteUnit, quoteFormat],
      close: ["Recent daily closing price", quoteUnit, quoteFormat],
      ...(data.listingHistory[symbol].dividends.length ? { dividends: [
        data.dividendBasis[symbol] === "month" ? "Historical cash dividends by month" : "Cash dividends by ex-date", quoteUnit,
        n => valid(n) ? (us ? "US$" : "NT$") + number(n, 4) : "—",
      ] } : {}),
      ...(privateReady ? (us ? bosMetrics : taiwanMetrics) : {}),
    };
    choices("market-metric", Object.entries(metrics).map(([key, value]) => [key, value[0]]), $("market-metric").value);
    const selected = $("market-metric").value;
    const [name, units, format, column] = metrics[selected];
    let points;
    if (selected === "close") {
      points = data.market[symbol].map(([label, value]) => ({ label, tick: label.slice(5), value, x: Date.parse(label), note: us ? (label === data.market.tsm.at(-1)[0] ? "Nasdaq Historical" : "Hub daily close feed") : "Taiwan Stock Exchange" }));
    } else if (selected === "months" || selected === "dividends") {
      points = data.listingHistory[symbol][selected].map(([label, value]) => ({
        label, tick: label.slice(0, 7), value, x: Date.parse(label),
        note: selected === "dividends" ? "Issuer-reported cash dividend" : (us ? "Hub archive · last close" : "Taiwan Stock Exchange · last close"),
      }));
    } else if (us) {
      points = data.bos.map(row => ({
        label: row.archive_month, tick: row.archive_month, value: row[selected], x: Date.parse(row.archive_month + "-01"),
        note: `Edition ${row.coverage_report_date} · price as of ${row.price_as_of || "unspecified"}`,
      }));
    } else {
      points = data.taiwan.map(row => ({ label: row[0], value: row[column], note: "Consolidated BOS edition month" }));
    }
    const range = $("market-range").value;
    if (range !== "all") points = points.slice(-Number(range));
    draw("market-chart", "market-readout", points, { name, units, format });
    $("market-table").innerHTML = table(["Observation", name, "Basis"], points.toReversed().map(point =>
      [esc(point.label), esc(format(point.value)), esc(point.note || "Closing price")]), { numeric: [1] });
  }
  for (const id of ["market-listing", "market-metric", "market-range"]) $(id).addEventListener("change", renderMarket);

  const valuation = data.morningstar?.valuation;
  if (valuation) choices("valuation-metric", valuation.rows.map(([label], index) => [index, label]), 1);
  function renderValuation() {
    const [name, ...values] = valuation.rows[Number($("valuation-metric").value)];
    const points = valuation.periods.map((label, index) => ({ label, value: values[index] }));
    const format = /return|yield/i.test(name) ? pct : /\(Bil\)/i.test(name) ? n => number(n, 2) : multiple;
    draw("valuation-chart", "valuation-readout", points.filter(point => /^20\d\d$/.test(point.label)), { name, format, units: "Morningstar calendar-year history" });
    $("valuation-table").innerHTML = table(["Calendar or basis", name], points.map(point => [esc(point.label), esc(format(point.value))]), { numeric: [1] });
  }
  $("valuation-metric").addEventListener("change", renderValuation);

  if (data.events) choices("event-pick", [...new Map(data.events.map(row => [row.event, row.event_date])).entries()].map(([name, date]) => [name, date + " · " + name]));
  function renderEvents() {
    const event = $("event-pick").value;
    const available = data.events.filter(row => row.event === event);
    choices("event-listing", [...new Set(available.map(row => row.ticker))].sort().reverse().map(ticker => [ticker, ticker]), $("event-listing").value);
    const rows = available.filter(row => row.ticker === $("event-listing").value).sort((a, b) => a.month_offset - b.month_offset);
    draw("event-chart", "event-readout", rows.map(row => ({
      label: row.price_date || `Month ${row.month_offset}`,
      tick: (row.month_offset > 0 ? "+" : "") + row.month_offset,
      note: `Baseline ${row.baseline_price_date}`, value: row.change_vs_pre_event_pct, x: row.month_offset,
    })), { name: "Change from pre-event close", units: "%", format: pct });
    $("event-table").innerHTML = table(["Month offset", "Quote date", "Price", "Change", "Source"], rows.map(row => [
      esc(row.month_offset), esc(row.price_date), esc(number(row.split_adjusted_price, 2) + " " + row.currency), esc(pct(row.change_vs_pre_event_pct)), link(row.source_url, "BOS edition"),
    ]), { numeric: [2, 3] });
  }
  for (const id of ["event-pick", "event-listing"]) $(id).addEventListener("change", renderEvents);

  const companies = { tsm: { name: "TSMC", role: "Pure-play foundry", ...filings }, ...data.peers };
  const peerMetrics = {
    gross: ["Gross margin", p => margin(p.income, "Gross profit", "Gross margin"), pct, "income"],
    operating: ["Operating margin", p => margin(p.income, "Operating income", "Operating income (loss)", "Income from operations", "Operating profit"), pct, "income"],
    leverage: ["Liabilities / assets", p => scale(div(get(p.balance, "Total liabilities"), get(p.balance, "Total assets")), 100), pct, "balance"],
    capex: ["Capex / revenue", p => {
      const cap = get(p.cash, "Capital expenditures", "Purchases of property and equipment");
      return valid(cap) ? scale(div(Math.abs(cap), revenueOf(p.income)), 100) : null;
    }, pct, "cash"],
    cash: ["Operating cash flow / revenue", p => scale(div(get(p.cash, "Operating cash flow", "Net cash provided by operating activities"), revenueOf(p.income)), 100), pct, "cash"],
  };
  choices("peer-metric", Object.entries(peerMetrics).map(([key, metric]) => [key, metric[0]]));
  const day = 86400000;
  function renderPeers() {
    const frequency = $("peer-frequency").value;
    const windows = financialPeriods[frequency].toReversed().map(row => [row.end, row.label.replace(/^FY /, "")]);
    choices("peer-window", windows, $("peer-window").value);
    const target = Date.parse($("peer-window").value);
    const [, derive, format, kind] = peerMetrics[$("peer-metric").value];
    const limit = frequency === "annual" ? 184 : 46;
    const rows = Object.entries(companies).map(([key, company]) => {
      const eligible = periods(company[frequency]).map(p => ({ ...p, distance: Math.abs(Date.parse(p.end) - target) / day }))
        .filter(p => p.distance <= limit).sort((a, b) => a.distance - b.distance || b.end.localeCompare(a.end));
      const source = eligible[0];
      const groupedSpend = key === "nvda" && $("peer-metric").value === "capex";
      return { key, company, source, value: source && !groupedSpend ? derive(source) : null };
    }).sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
    bars("peer-bars", rows.map(row => [row.company.name, row.value, row.key === "tsm"]), format,
      Math.max(1, ...rows.filter(row => valid(row.value)).map(row => Math.abs(row.value))));
    $("peer-table").innerHTML = table(["Company", "Listing & share class", "Supply-chain role", "Reported period", "Period end", $("peer-metric").selectedOptions[0].textContent, "Filing"], rows.map(row => [
      esc(row.company.name), esc(data.peerListings[row.key]), esc(row.company.role), esc(row.source?.label), esc(row.source?.end), esc(format(row.value)),
      row.source?.[kind] ? link(row.source[kind].url, "Source") : "—",
    ]), { numeric: [5], highlight: i => rows[i].key === "tsm" });
  }
  for (const id of ["peer-frequency", "peer-window", "peer-metric"]) $(id).addEventListener("change", renderPeers);
  $("foundry-table").innerHTML = table(["Company", "Listing & share class", "FY end", "Currency", "Sales in billions", "Operating margin", "Capex / sales", "Source"],
    data.foundries.map(company => {
      const f = company.financials;
      return [esc(company.name), esc(data.foundryListings[company.ticker]), esc(company.period), esc(company.currency), number(scale(f.sales, 0.001), 1),
        pct(scale(div(f.operatingProfit, f.sales), 100)), company.ticker === "GFS US" ? "—" : pct(scale(div(f.capex, f.sales), 100)), link(company.source, "Filing")];
    }), { numeric: [4, 5, 6], highlight: i => data.foundries[i].ticker === "TSM US" });

  const ocf = get(cash, "Operating cash flow");
  const capex = get(cash, "Capital expenditures");
  const free = delta(ocf, capex);
  kpis("credit-kpis", [
    ["Operating cash flow", bil(ocf), "Q3 2026 standalone"],
    ["Capital expenditure", bil(capex), "Q3 2026 cash outlay"],
    ["Free cash flow", bil(free), "Operating cash flow less capex"],
    ["Current ratio", multiple(div(get(balance, "Total current assets"), get(balance, "Total current liabilities"))), "At 30 September 2026"],
  ]);
  $("credit-table").innerHTML = table(["Filing measure", "30 September 2026"], [
    ...["Cash and cash equivalents", "Total current assets", "Total current liabilities", "Long-term debt", "Total liabilities", "Total assets"].map(key => [key, bil(get(balance, key))]),
    ["Liabilities / assets", pct(scale(div(get(balance, "Total liabilities"), get(balance, "Total assets")), 100))],
  ].map(row => row.map(esc)), { numeric: [1] });

  const [closeDate, reference] = data.market.tsm.at(-1);
  const earnings = [3.14, 3.49, 4.31, 4.60];
  const ttm = earnings.reduce((sum, n) => sum + n, 0);
  function renderSimulator() {
    const price = $("sim-price").valueAsNumber;
    const active = valid(price) && price > 0;
    kpis("sim-results", [
      ["Reference close", usd(reference), closeDate],
      ["Trailing earnings / ADR", usd(ttm), "Q4 2025 through Q3 2026"],
      ["Reference trailing P/E", multiple(reference / ttm), "Reference close ÷ trailing earnings"],
      ["Hypothetical trailing P/E", active ? multiple(price / ttm) : "—", active ? pct((price / reference - 1) * 100) + " vs. reference price" : "Enter a positive USD price"],
    ]);
  }
  $("sim-sensitivity").innerHTML=table(["Illustrative trailing P/E","Implied ADR price","Change vs. reference close"],[15,20,25,30,35].map(m=>[multiple(m),usd(m*ttm),signed((m*ttm/reference-1)*100,"%")]),{numeric:[0,1,2]});
  $("sim-note").innerHTML = `Earnings are the sum of four issuer-reported USD figures per ADR: US$3.14, US$3.49, US$4.31 and US$4.60. See ${link("https://investor.tsmc.com/english/quarterly-results/2025/q4", "Q4 2025")}, ${link("https://investor.tsmc.com/english/quarterly-results/2026/q1", "Q1 2026")}, ${link("https://investor.tsmc.com/english/quarterly-results/2026/q2", "Q2 2026")} and ${link("https://investor.tsmc.com/english/quarterly-results/2026/q3", "Q3 2026")}.`;
  $("sim-price").addEventListener("input", renderSimulator);
  $("sim-reference").addEventListener("click", () => { $("sim-price").value = reference.toFixed(2); renderSimulator(); });
  $("sim-reset").addEventListener("click", () => { $("sim-price").value = ""; renderSimulator(); $("sim-price").focus(); });

  if (privateReady) {
  $("research-cards").innerHTML = data.reports.toReversed().map((report, i) => `
    <article class="panel"><div class="eyebrow">Morningstar · via Bank of Singapore</div><h3>${i === 0 ? "November report" : "October report"}</h3>
      <p class="muted">Issued ${esc(report.asOf)} UTC · ${esc(report.pages)} pages · figures from page 1</p>
      <dl class="report-facts"><div><dt>Fair value · ${esc(report.fairDate)}</dt><dd>${usd(report.fair)}</dd></div><div><dt>Chart close</dt><dd>${usd(report.chartClose)}</dd></div><div><dt>Published price / fair value</dt><dd>${multiple(report.ratio)}</dd></div><div><dt>Economic moat / uncertainty</dt><dd>${esc(report.moat)} / ${esc(report.uncertainty)}</dd></div></dl>
      <p>Cover last price ${usd(report.price)} on ${esc(report.priceDate)}. ${report.price !== report.chartClose ? "The chart uses the 10 November close. " : ""}Capital allocation assessment is ${esc(report.capitalAllocation.toLowerCase())}.</p>
      <p>${local ? link(report.path, "Open original PDF") : esc(report.label)}</p></article>`).join("");
  const latestCoverage = data.latestCoverage;
  $("latest-coverage").innerHTML = `<p>${esc(latestCoverage.edition)} edition · prices as of ${esc(latestCoverage.priceDate)} · ${local ? link(latestCoverage.path + "#page=11", "Open original, page 11") : "Original report, page 11"}</p>
    <dl class="report-facts"><div><dt>Coverage rating</dt><dd>${esc(latestCoverage.rating)}</dd></div><div><dt>Price</dt><dd>${usd(latestCoverage.price)}</dd></div><div><dt>Fair value / target</dt><dd>${usd(latestCoverage.target)}</dd></div><div><dt>Forward P/E</dt><dd>${multiple(latestCoverage.pe)}</dd></div><div><dt>Forward yield</dt><dd>${pct(latestCoverage.yield)}</dd></div><div><dt>Source upside</dt><dd>${pct(latestCoverage.upside)}</dd></div></dl>
    <p class="note">Other published fields include forward P/B ${multiple(latestCoverage.pb)}, forward EPS growth ${pct(latestCoverage.epsGrowth)}, forward ROE ${pct(latestCoverage.roe)} and market capitalization ${usd(latestCoverage.cap)}B.</p>`;
  const coverage = data.bos.toReversed();
  $("bos-table").innerHTML = table(["Edition", "Price as of", "BOS rating", "Price", "Fair value / target", "Fwd P/E", "Implied EPS", "Fwd yield", "Fwd P/B", "Fwd ROE", "Fwd EPS growth", "Market cap US$B", "Source upside", "Risk score", "Page"],
    coverage.map(r => [
      esc(r.coverage_report_date), esc(r.price_as_of), esc(r.bos_rating || "—"), usd(r.price), usd(r.fair_value_or_target_price), multiple(r.forward_pe), usd(r.implied_forward_eps),
      pct(r.dividend_yield_pct), multiple(r.forward_pb), pct(r.forward_roe_pct), pct(r.forward_eps_growth_pct), number(r.market_cap_usd_bn, 1),
      pct(r.upside_pct), number(r.risk_rating, 1), esc(r.source_page),
    ]), { numeric: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] });
  function researchRows(rows) {
    return rows.map(row => Array.isArray(row) ? row.map(esc) : Object.values(row).flat().map(esc));
  }
  const research = data.library;
  $("library-research").innerHTML = `
    ${research.notes.map(note => `<p><strong>${esc(note.date)} · ${esc(note.provider)}</strong> ${esc(note.summary)}</p>`).join("")}
    ${data.brief?.outlook ? `<p class="note">Archived outlook · ${esc(data.brief.outlook_date)}. ${esc(data.brief.outlook)} ${esc(data.brief.management_guidance)}</p>` : ""}
    <details><summary>Foundry peer valuation comparison</summary><p class="note">${esc(research.peers.date)} · page ${esc(research.peers.page)}. ${esc(research.peers.summary)} The provider’s P/B fields are retained as captured. Check the original PDF before relying on their comparability.</p><div class="table-wrap" tabindex="0" role="region" aria-label="Morningstar foundry peer figures">${table(["Company", ...research.peers.columns], researchRows(research.peers.rows))}</div></details>
    <details><summary>Morningstar projection table</summary><p class="note">${esc(research.projections.date)} · page ${esc(research.projections.page)} · ${esc(research.projections.units)}. Column labels identify historical and forecast periods.</p><div class="table-wrap" tabindex="0" role="region" aria-label="Morningstar projections">${table(["Metric", ...research.projections.periods.map((label, i) => label + (i < research.projections.actuals ? " actual" : " estimate"))], researchRows(research.projections.rows))}</div>${research.projections.readthrough.map(line => `<p class="note">${esc(line)}</p>`).join("")}</details>`;
  }
  $("research-open").innerHTML = link("https://notwins.github.io/market-intelligence-hub/research/tsm-2026-11-05/index.html", "Open Hub equity research")
    + (local && data.hubResearch?.path ? " · " + link(data.hubResearch.path, "Open local copy") : "");
  $("market-method").textContent = "Recent TSM closes use the Hub feed through 2 December 2026 and Nasdaq Historical for 3 December. NYSE month-end prices generally retain month labels from the Hub archive. Taiwan prices use actual trading dates from TWSE. Cash dividends follow TSMC’s distribution table by ex-date. Close prices exclude dividend reinvestment." +
    (privateReady ? " BOS edition and quote dates can differ. Implied forward EPS is the quoted price divided by forward P/E. The forecast horizon is unspecified in the archive." : "");
  function renderArchive() {
    const query = $("filing-search").value.trim().toLowerCase();
    const rows = data.archive.filter(row => `${row.label} ${row.end} ${row.form}`.toLowerCase().includes(query));
    $("filing-table").innerHTML = table(["Period", "End date", "Filing", ...(local ? ["Local archive"] : []), "Publisher", "Source check"],
      rows.map(row => [esc(row.label), esc(row.end), esc(row.form), ...(local ? [link(row.path, "Local original")] : []),
        link(row.url, "Publisher filing") + (row.corroboration ? " · " + link(row.corroboration, "Earnings release") : ""), esc(row.check)]));
  }
  $("filing-search").addEventListener("input", renderArchive);
  if (privateReady) {
    const exports = Object.values(data.morningstar.annual).concat(Object.values(data.morningstar.quarterly), valuation);
    const originals = local ? [...data.localFiles, ...exports, ...data.duplicates, ...data.records, data.hubResearch] : exports;
    $("raw-sources").innerHTML = `<p>Company and provider exports retain their source definitions. ${esc(valuation.reconciledRevenue)} overlapping revenue values match at source precision. The table shows all overlapping differences in whole TWD using the Taiwan consolidated filing figures.</p>
      ${table(["Period", "Company filing", "Morningstar", "Morningstar less company"], (valuation.revenueAudit || []).map(r => r.map(value => typeof value === "number" ? number(value) : esc(value))), { numeric: [1, 2, 3] })}
      <ul class="sources-list">${originals.map(row => `<li>${link(row.path, row.label)}${(row.urls || []).map(url => " · " + link(url, "Publisher")).join("")}</li>`).join("")}</ul>`;
  }

  const jumpLinks = [...document.querySelectorAll(".jump a")];
  function setCurrent() {
    const match = jumpLinks.findLast(link => document.querySelector(link.hash).getBoundingClientRect().top <= 105) ?? jumpLinks[0];
    jumpLinks.forEach(link => link === match ? link.setAttribute("aria-current", "location") : link.removeAttribute("aria-current"));
  }
  addEventListener("scroll", setCurrent, { passive: true, signal });
  setCurrent();
  const comparisons=window.TsmcComparisons.start(data,signal);
  const printSections = [
    ["latest","Earnings and revenue mix"], ["comparisons","Company pair and peer rankings"],
    ["financials","Financial history and selected statement"], ["market","Indexed returns, valuation and selected listing"],
    ["timeline","Foundry milestones"], ["peers","Historical peer comparison"], ["credit","Cash flow and liquidity"],
    ["simulator","ADR price scenario"], ["sources","Sources and methodology"],
    ...(privateReady ? [["research","Private BOS and Morningstar research"]] : []),
  ];
  $("print-options").insertAdjacentHTML("beforeend", printSections.map(([id,label])=>
    `<label><input type="checkbox" value="${id}" ${id==="research"?"":"checked"}> ${esc(label)}</label>`).join(""));
  const openPdf=()=>{$("pdf-status").textContent="";$("print-dialog").showModal();};
  document.querySelectorAll("[data-print-open]").forEach(button=>button.addEventListener("click",openPdf,{signal}));
  const selectedSections=()=>[...$("print-options").querySelectorAll("input:checked")].map(i=>i.value);
  function checkPdf(){
    const ids=selectedSections();
    const privateSelection=(ids.includes("financials") && $("statement-source").value === "morningstar") ||
      (ids.includes("market") && !["months","close","dividends"].includes($("market-metric").value));
    const msg=!ids.length?"Choose at least one section.":privateSelection && !ids.includes("research")?"Include private research to export the selected provider figures, or choose company filings and public market prices.":"";
    $("pdf-status").textContent=msg;return !msg;
  }
  $("pdf-download").addEventListener("click",async()=>{
    if(!checkPdf())return;
    const button=$("pdf-download");button.disabled=true;$("pdf-status").textContent="Preparing your PDF…";
    try{
      const ids=selectedSections();
      await window.TsmcHistoryPdf.save({ids,sections:printSections,data,comparisons,financialPeriods,bridge,statementRows,statementMeta,lineSources,chartSnapshots,closeDate,reference,ttm});
      $("pdf-status").textContent="PDF ready. Your browser has received the download.";
    }catch(err){console.error(err);$("pdf-status").textContent="The download could not be prepared. Try again or use Print page sections.";}
    finally{button.disabled=false;}
  },{signal});
  $("print-run").addEventListener("click", () => {
    if(!checkPdf())return;
    const ids=selectedSections();
    for(const section of document.querySelectorAll("main > section"))section.toggleAttribute("data-print-hidden",!ids.includes(section.id));
    document.body.toggleAttribute("data-print-public",!ids.includes("research"));
    $("print-dialog").close();
    printing=true;drawAll();window.print();
  },{signal});
  addEventListener("afterprint", () => {
    printing = false;
    document.body.removeAttribute("data-print-public");
    document.querySelectorAll("[data-print-hidden]").forEach(el=>el.removeAttribute("data-print-hidden"));
    drawAll();
  }, { signal });

  function drawAll() {
    renderFinancial();
    renderMonthly();
    renderMarket();
    if (privateReady) {
      renderValuation();
      renderEvents();
    }
  }
  if (document.body.dataset.sharePage === "tsmc") {
    for (const [id, refresh] of [["fin-chart", renderFinancial], ["monthly-chart", renderMonthly], ["market-chart", renderMarket]]) {
      $(id).addEventListener("history-plot-resize", () => refresh(), { signal });
    }
  }
  drawAll();
  renderPeers();
  renderSimulator();
  renderArchive();
  let resize;
  addEventListener("resize", () => {
    clearTimeout(resize);
    resize = setTimeout(() => { if (!signal.aborted) drawAll(); }, 120);
  }, { signal });
  }
  activate(base);
  window.TsmcComparisons.tour();
  if (location.hash === "#pdf") document.querySelector("[data-print-open]").click();
})();
