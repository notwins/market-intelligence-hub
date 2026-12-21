(() => {
  "use strict";

  const source = window.NvdaPeerFinancials;
  const prices = window.MarketPrices;
  const geography = window.NvdaPeerGeography;
  const heat = window.NvdaChartOverlay;
  const $ = id => document.getElementById(id);
  const date = value => value ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(value + "T12:00:00Z")) : "—";
  const monthName = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  const fmt = (value, decimals = 2, fixed = false) => Number.isFinite(value)
    ? value.toLocaleString("en-US", { maximumFractionDigits: decimals, minimumFractionDigits: fixed ? decimals : 0 })
    : "—";
  const unit = (value, suffix) => Number.isFinite(value) ? fmt(value) + suffix : "—";
  const signed = value => value > 0 ? "+" + unit(value, "%") : unit(value, "%");
  const options = (select, rows) => select.replaceChildren(...rows.map(([value, label]) => new Option(label, value)));
  const periodName = select => select.selectedOptions[0].text;
  const groups = source.quickGroups;
  const requested = new URLSearchParams(location.search).get("ticker") || "NVDA";

  let context, logos, peerHistory, grid, returns, scenarios, lastMonth, geoData;
  let allRows = [], selectedRows = [], loading = false, refreshing = false;
  function node(tag, content, className) {
    const el = document.createElement(tag);
    if (content != null) el.textContent = content;
    if (className) el.className = className;
    return el;
  }
  const mark = company => source.companyMark(company, logos);
  const td = content => node("td", content);
  function painted(content, color) {
    const span = node("span", content, "peer-heat");
    if (color) span.style.color = color;
    return span;
  }

  function companyHref(ticker) {
    const url = new URL(location.href);
    url.searchParams.set("ticker", ticker);
    url.hash = "price-history";
    return url;
  }

  function compareRow(row) {
    const { company, end, archived, retained, stale, price, pe, closeChange } = row;
    const tr = node("tr", null, row.index === 0 ? "nv-focus" : "");
    tr.dataset.company = company.ticker;
    const issuer = node("th");
    issuer.scope = "row";
    const link = node("a", null, "nv-peer-name peer-company");
    link.href = companyHref(company.ticker);
    link.dataset.peerCompany = company.ticker;
    const label = node("span", company.name);
    label.append(node("small", company.ticker));
    link.append(mark(company), label);
    issuer.append(link);

    const close = td();
    close.className = "peer-close";
    const digits = company.quoteCurrency === "KRW" ? 0 : 2;
    close.append(painted(price > 0 ? company.quoteCurrency + " " + fmt(price, digits, true) : "—",
      Number.isFinite(closeChange) ? heat.changeHeat(closeChange) : ""));
    if (row.date) {
      const state = archived ? "Archive · " : retained || stale ? "Retained · " : "";
      close.append(node("small", state + date(row.date), state ? "nv-old-price" : ""));
    }
    const filing = td(date(end));
    const url = source.safeUrl(row.source);
    if (end && url) {
      const filingLink = node("a", date(end));
      filingLink.href = url;
      filingLink.rel = "noopener";
      filingLink.target = "_blank";
      filingLink.setAttribute("aria-label", company.name + " filing for " + date(end));
      filing.replaceChildren(filingLink);
    }
    const liabilities = td(fmt(row.liabilities));
    if (row.calculatedLiabilities) {
      liabilities.append(node("sup", "*"));
      liabilities.title = "Calculated as assets less total equity";
    }
    const growth = td(signed(row.growth));
    growth.className = row.growth > 0 ? "peer-up" : row.growth < 0 ? "peer-down" : "";
    const multiple = td();
    multiple.append(painted(pe > 0 ? fmt(pe, 2, true) + "×" : "N/M", heat.peHeat(pe)));
    if (row.earningsEnd) multiple.title = "Trailing earnings through " + date(row.earningsEnd);
    const book = td(unit(row.pb, "×"));
    if (row.bookEnd) book.title = "Book equity at " + date(row.bookEnd);
    tr.append(issuer, close, filing, td(fmt(row.revenue)), td(fmt(row.income)), td(fmt(row.assets)), liabilities,
      td(unit(row.margin, "%")), growth, td(fmt(row.cap)), multiple, book, td(unit(row.yield, "%")));
    return tr;
  }

  function summary(rows, month) {
    const period = periodName($("peer-period"));
    const head = [period];
    if (month === "daily") {
      const days = rows.filter(row => !row.archived && row.date).map(row => row.date).sort();
      if (!days.length) head.push("Daily closes unavailable · Archived closes");
      else {
        const range = date(days[0]) + (days[0] === days.at(-1) ? "" : " – " + date(days.at(-1)));
        head.push("Daily closes", range);
        const archives = rows.filter(row => row.archived && row.date).length;
        const retained = rows.filter(row => row.retained || row.stale).length;
        if (archives) head.push(archives + " archived");
        if (retained) head.push(retained + " retained");
      }
    } else head.push(periodName($("peer-month")) + " closes");
    const peers = rows.length - 1;
    return [...head, peers + (peers === 1 ? " peer" : " peers")].join(" · ");
  }

  function selectChart(ticker) {
    const row = allRows.find(item => item.company.ticker === ticker);
    if (!row) return;
    $("peer-history-company").value = ticker;
    peerHistory.show(row, $("peer-month").value);
  }

  function comparison() {
    if (!context) return;
    const { financial, market, monthKeys } = context;
    const month = $("peer-month").value, period = $("peer-period").value;
    const growth = $("peer-growth").value, sort = $("peer-sort").value, group = $("peer-group").value;
    allRows = source.tableRows(financial, market, monthKeys, period, month, growth);
    const others = allRows.slice(1).filter(row => group === "all" || groups[group].includes(row.company.ticker));
    others.sort((a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity) || a.company.name.localeCompare(b.company.name));
    selectedRows = [allRows[0], ...others];
    $("peer-rows").replaceChildren(...selectedRows.map(compareRow));
    $("peer-growth-label").textContent = "Revenue " + growth;
    const subtitle = summary(selectedRows, month);
    $("peer-status").textContent = subtitle;
    $("peer-scenario-caption").textContent = subtitle + " · Drag a slider or enter a price.";
    for (const button of document.querySelectorAll("button[data-peer-group]")) {
      button.setAttribute("aria-pressed", String(group === button.dataset.peerGroup));
    }
    scenarios.setRows(selectedRows, lastMonth !== month);
    lastMonth = month;
    $("peer-scenario-month").value = month;
    $("peer-refresh").hidden = month !== "daily";
    selectChart($("peer-history-company").value);
    const cut = allRows[0].date || financial.asOf;
    grid.update(selectedRows, cut);
    returns.update(allRows, selectedRows, group, cut);
    compareGeography();
  }

  function compareGeography() {
    if (!geoData || !selectedRows.length) return;
    const period = $("peer-period").value;
    const frequency = /annual/i.test(period) ? "annual" : "quarterly";
    const defaultEnd = context.financial.asOf;
    geography.render($("peer-geography-table"), geoData, {
      companies: selectedRows.map(row => ({ ...row.company, filingEnd: row.end })),
      frequency, end: selectedRows[0].end || defaultEnd, latestDisclosure: true,
      period: (period.startsWith("Latest") ? "Latest available disclosures" : periodName($("peer-period")))
        + " · " + periodName($("peer-group")),
    });
  }

  function mountControls() {
    const { financial, monthKeys } = context;
    const groupOptions = [["all", "All 31 companies"], ...Object.keys(groups).map(name => [name, name])];
    options($("peer-group"), groupOptions);
    const periods = Object.keys(financial.periods).filter(key => /^(Quarterly|Annual) /.test(key))
      .sort((a, b) => b.split(" ")[1].localeCompare(a.split(" ")[1]));
    options($("peer-period"), [["Latest quarterly", "Latest quarter"], ["Latest annual", "Latest year"],
      ...periods.map(period => [period, period])]);
    const dates = [["daily", "Latest daily close"], ...monthKeys.slice().reverse()
      .map(month => [month, monthName.format(new Date(month + "-01T12:00:00Z"))])];
    options($("peer-month"), dates);
    const scenarioMonth = $("peer-scenario-month");
    options(scenarioMonth, dates);
    scenarioMonth.disabled = false;
    scenarioMonth.onchange = () => {
      $("peer-month").value = scenarioMonth.value;
      comparison();
    };
    options($("peer-history-company"), financial.companies.map(({ ticker, name }) => [ticker, ticker + " · " + name]));
    if (financial.companies.some(({ ticker }) => ticker === requested)) $("peer-history-company").value = requested;
    for (const host of [$("peer-groups"), $("grid-groups"), $("scenario-groups")]) {
      const label = node("span", "Quick groups");
      const buttons = [...Object.keys(groups), "all"].map(group => {
        const button = node("button", group === "all" ? "All 31" : group);
        button.type = "button";
        button.dataset.peerGroup = group;
        if (groups[group]) {
          const logos = node("span", null, "nv-quick-logos");
          logos.setAttribute("aria-hidden", "true");
          logos.append(...groups[group].map(ticker => mark(financial.companies.find(row => row.ticker === ticker))));
          button.append(logos);
        }
        button.onclick = () => {
          const anchor = host.closest("#peer-price-scenarios, #peer-chart-grid");
          const before = anchor?.getBoundingClientRect().top;
          $("peer-group").value = group;
          comparison();
          if (anchor && Number.isFinite(before)) scrollBy({ top: anchor.getBoundingClientRect().top - before, behavior: "instant" });
        };
        return button;
      });
      host.replaceChildren(label, ...buttons);
    }
    for (const id of ["peer-group", "peer-period", "peer-month", "peer-growth", "peer-sort"]) $(id).onchange = comparison;
    $("peer-history-company").onchange = event => {
      const url = new URL(location.href);
      url.searchParams.set("ticker", event.target.value);
      history.replaceState(null, "", url);
      selectChart(event.target.value);
    };
    function activateChart(event) {
      const link = event.target.closest("[data-peer-company]");
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.replaceState(null, "", link.href);
      selectChart(link.dataset.peerCompany);
      $("price-history").scrollIntoView({ block: "start" });
      $("peer-history-company").focus({ preventScroll: true });
    }
    $("peer-rows").onclick = activateChart;
    $("peer-grid-cards").onclick = activateChart;
    $("peer-controls").disabled = false;
    $("peer-history-company").disabled = false;
    $("peer-refresh").disabled = false;
    document.querySelector("[data-scenario-reset]").disabled = false;
  }

  $("peer-collapse").onclick = event => {
    const body = $("peer-table-body");
    body.hidden = !body.hidden;
    event.target.setAttribute("aria-expanded", String(!body.hidden));
    event.target.textContent = body.hidden ? "Expand" : "Collapse";
  };

  $("peer-refresh").onclick = async event => {
    const button = event.target;
    refreshing = true;
    button.disabled = true;
    try { await prices.refresh(true); }
    finally {
      refreshing = false;
      button.disabled = false;
      comparison();
    }
  };

  async function start() {
    if (loading) return;
    loading = true;
    $("peer-retry").hidden = true;
    $("peer-error").hidden = true;
    $("peer-status").textContent = "Loading peer financials and daily closes…";
    const geo = geography.load().then(data => {
      geoData = data;
      geography.renderNvidia($("peer-nvda-geography"), data);
      compareGeography();
    }).catch(() => { $("peer-geography-table").textContent = "Geographic disclosures are unavailable. Reload to retry."; });
    try {
      const [financial, market, catalogue] = await Promise.all([
        source.load(), source.loadMarket(), source.loadLogos().catch(() => new Map()), prices.refresh(),
      ]);
      source.validateSnapshots(financial, market);
      logos = catalogue;
      context = { financial, market, monthKeys: Object.keys(market.months).sort() };
      scenarios = window.NvidiaPriceScenarios.mount($("peer-price-scenarios"), mark, { heat: true });
      peerHistory = window.NvdaPeerHistoryView.mount(context);
      const sharedReturns = window.NvdaPeerReturnsData.create();
      grid = window.NvdaPeerChartGrid.mount(sharedReturns, mark, companyHref);
      returns = window.NvdaPeerReturnsView.mount(sharedReturns, mark);
      mountControls();
      comparison();
    } catch (error) {
      console.error(error);
      $("peer-status").textContent = "Peer comparison unavailable";
      $("peer-error").textContent = "The financial archive could not load.";
      $("peer-error").hidden = false;
      $("peer-retry").hidden = false;
    } finally {
      loading = false;
    }
    await geo;
  }

  $("peer-retry").onclick = start;
  document.addEventListener("market-prices-updated", () => {
    if (context && !refreshing) comparison();
  });
  const refreshVisible = () => { if (!document.hidden) prices.refresh(); };
  document.addEventListener("visibilitychange", refreshVisible);
  window.setInterval(refreshVisible, 300000);
  start();
})();
