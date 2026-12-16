(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const escape = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
  const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const format = (value, prefix = "", suffix = "") =>
    Number.isFinite(value) ? prefix + decimal.format(value) + suffix : "—";
  const money = value => format(value, "$");
  const billions = value => format(value, "$", "B");
  const pct = value => format(value, "", "%");
  const multiple = value => format(value, "", "×");
  const ratio = (numerator, denominator) =>
    Number.isFinite(numerator) && Number.isFinite(denominator) && denominator > 0 ? numerator / denominator : null;
  const billion = value => Number.isFinite(value) ? value / 1e9 : null;
  const missing = value => value ?? "—";
  const date = value => value ? NvidiaCharts.date(value) : "—";
  const palette = ["#245eb6", "#8653ad", "#167c87", "#a45a23", "#5b6eaa", "#b64071", "#536e36"];
  const issuers = {
    msft: ["Microsoft", "MSFT · Common", "Azure and enterprise software"],
    amzn: ["Amazon", "AMZN · Common", "AWS competes in cloud infrastructure"],
    googl: ["Alphabet", "GOOGL · Class A", "Google Cloud competes in cloud and AI"],
    meta: ["Meta", "META · Class A", "AI infrastructure spending at comparable scale"],
    orcl: ["Oracle", "ORCL · Common", "OCI competes in cloud infrastructure"],
    aapl: ["Apple", "AAPL · Common", "Device and services benchmark"],
    nvda: ["NVIDIA", "NVDA · Common", "AI accelerator supplier and infrastructure benchmark"]
  };
  const peerGroups = {core: ["msft", "amzn", "googl", "meta", "orcl"], extended: Object.keys(issuers)};
  const rateMetrics = new Set(["margin", "netmargin", "leverage"]);
  const selectedPeers = () => peerGroups[byId("ms-peer-group").value];
  const juneEarnings = {
    url: "https://www.microsoft.com/en-us/investor/earnings/fy-2026-q4/press-release-webcast",
    eps: {"2026-06-30": 4.81, "2025-06-30": 3.65}
  };
  const timeline = [
    ["2026-10-28", "FY2027 Q1 earnings", "https://www.microsoft.com/en-us/investor/earnings/fy-2027-q1/press-release-webcast/"],
    ["2026-07-29", "Azure exceeds $100B in annual revenue", "https://www.microsoft.com/en-us/investor/earnings/fy-2026-q4/press-release-webcast"],
    ["2024-05-20", "Copilot+ PCs announced"],
    ["2023-10-13", "Activision Blizzard acquisition closes"],
    ["2023-03-16", "Microsoft 365 Copilot introduced"],
    ["2022-03-04", "Nuance acquisition closes"],
    ["2021-06-24", "Windows 11 introduced"],
    ["2018-10-26", "GitHub acquisition closes"],
    ["2017-03-17", "Teams rolls out globally"],
    ["2016-12-08", "LinkedIn acquisition closes"]
  ];
  const historySource = "https://news.microsoft.com/facts-about-microsoft/";
  const embedded = window.MsftHistoryEmbedded;
  const statements = {
    income: {title: "Revenue and earnings", metrics: ["revenue", "operating", "net"]},
    balance: {title: "Assets, liabilities, and equity", metrics: ["assets", "liabilities", "equity"]},
    cash: {title: "Operating cash flow and capital expenditure", metrics: ["cash", "capex", "fcf"]}
  };
  const metrics = {
    revenue: ["Revenue", "income", /^(total (net )?(revenues?|sales)|revenues?|net sales)$/i],
    operating: ["Operating income", "income", /^(operating income|income from operations|operating profit|income \(loss\) from operations)$/i],
    net: ["Net income", "income", /^(net income|net income to parent|net income attributable to microsoft)$/i],
    eps: ["Diluted EPS", "income", /^(earnings per share [–—-] diluted|diluted earnings per share|diluted eps)$/i],
    assets: ["Total assets", "balance", /^total assets$/i],
    liabilities: ["Total liabilities", "balance", /^total liabilities$/i],
    equity: ["Stockholders’ equity", "balance", /^total (?:(?:stock|share)holders. )?equity$/i],
    liquidity: ["Cash and short-term investments", "balance", /^total cash, cash equivalents, and short-term investments$/i],
    cash: ["Operating cash flow", "cash", /^(operating cash flow|net cash (from|provided by) (operating activities|operations))$/i],
    capex: ["Cash capex", "cash", /^(capital expenditures|additions to property and equipment|purchases of property and equipment)$/i],
    fcf: ["Free cash flow", "cash", null],
    margin: ["Operating margin", "income", null],
    netmargin: ["Net margin", "income", null],
    leverage: ["Liabilities / assets", "balance", null]
  };
  const companyData = new Map();
  let archive = null;
  let prices = [];
  let close = null;
  let priceError = false;
  let localRead = 0;
  let currentMarketDates = [];

  async function load(path) {
    if (embedded?.data[path]) return embedded.data[path];
    const response = await fetch(path);
    if (!response.ok) throw new Error("Data unavailable");
    return response.json();
  }

  function filingLink(url, label) {
    try {
      if (new URL(url).protocol === "https:") return `<a href="${escape(url)}">${escape(label)}</a>`;
    } catch { /* An absent filing has no destination. */ }
    return escape(label);
  }

  function table(title, columns, rows) {
    if (!rows.length) return '<p class="nv-muted">No observations for this selection.</p>';
    return `<div class="nv-table-scroll" tabindex="0" role="region" aria-label="${escape(title)}"><table class="nv-table">
      <thead><tr>${columns.map(header => `<th scope="col">${escape(header)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(([label, ...cells]) => `<tr><th scope="row" class="ms-row-title">${label}</th>
      ${cells.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }

  function metric(period, key) {
    if (key === "fcf") {
      const operating = metric(period, "cash");
      const capex = metric(period, "capex");
      return operating === null || capex === null ? null : operating - capex;
    }
    if (rateMetrics.has(key)) {
      const [numerator, denominator] = {
        margin: ["operating", "revenue"],
        netmargin: ["net", "revenue"],
        leverage: ["liabilities", "assets"]
      }[key];
      const share = ratio(metric(period, numerator), metric(period, denominator));
      return share === null ? null : share * 100;
    }
    const match = period?.rows.find(row => metrics[key][2].test(row[1].trim()));
    if (key === "liabilities" && !match) {
      const current = period?.rows.find(row => /^total current liabilities$/i.test(row[1]))?.[2];
      const nonCurrent = period?.rows.find(row => /^total non-current liabilities$/i.test(row[1]))?.[2];
      if (Number.isFinite(current) && Number.isFinite(nonCurrent)) return current + nonCurrent;
      const equity = period?.rows.find(row => /^total equity$/i.test(row[1]))?.[2];
      const assets = metric(period, "assets");
      if (Number.isFinite(assets) && Number.isFinite(equity) && assets >= equity) return assets - equity;
    }
    if (match && Number.isFinite(match[2])) return key === "capex" ? Math.abs(match[2]) : match[2];
    if (key === "eps" && period?.label?.startsWith("Q4")) return juneEarnings.eps[period.end] ?? null;
    return null;
  }

  function plot(id, {title, dates, series, format: formatPoint = billions, axis = formatPoint, ...options}) {
    NvidiaCharts.render(byId(id), {title, dates, series, format: formatPoint, axis, ...options});
  }

  function statementRows(period) {
    const figures = period.rows.filter(([, label]) => !/^\(In millions\b/i.test(label));
    const groups = new Set(figures.map(row => row[0]).filter(Boolean));
    const showGroup = groups.size > 1;
    return figures.map(([group, row, amount, unit]) => [
      escape(row),
      ...(showGroup ? [escape(group || "—")] : []),
      unit === "USD" ? format(amount / 1e6) : format(amount),
      unit === "USD" ? "USD millions" : unit === "per share" ? "USD/share" : escape(unit)
    ]);
  }

  function statementDetails(periods, index) {
    const period = periods[index];
    if (!period) return;
    byId("ms-fin-period").value = period.end;
    const isReportedJuneEps = byId("ms-fin-type").value === "income" && period.label.startsWith("Q4") &&
      Object.hasOwn(juneEarnings.eps, period.end);
    const standaloneCash = byId("ms-fin-type").value === "cash" && /^Q[23]/.test(period.label);
    byId("ms-fin-source").innerHTML = [
      filingLink(period.url, period.form || "Source filing"),
      `Period ended ${date(period.end)}`,
      period.filed && `Filed ${date(period.filed)}`,
      standaloneCash ? "Selected standalone amounts derived from successive year-to-date filings" : escape(period.basis),
      isReportedJuneEps && filingLink(juneEarnings.url, "Reported quarterly EPS in the FY2026 Q4 release")
    ].filter(Boolean).join(" · ");
    const rows = statementRows(period);
    if (isReportedJuneEps) {
      rows.push(["Diluted GAAP EPS · reported", ...(rows[0]?.length === 4 ? ["Earnings per share"] : []),
        format(juneEarnings.eps[period.end]), "USD/share"]);
    }
    byId("ms-fin-table").innerHTML = table(period.label + " statement figures",
      rows[0]?.length === 4 ? ["Filing line", "Group", "Amount", "Unit"] : ["Filing line", "Amount", "Unit"], rows);
  }

  function financials(event) {
    const type = byId("ms-fin-type").value;
    const frequency = byId("ms-fin-frequency").value;
    const descriptor = statements[type];
    const periods = companyData.get("msft")?.[frequency]?.[type]?.slice().reverse() ?? [];
    const select = byId("ms-fin-period");
    const oldDate = event?.currentTarget.id === "ms-fin-frequency" ? "" : select.value;
    select.replaceChildren(...periods.slice().reverse().map(period => new Option(period.label, period.end)));
    select.disabled = !periods.length;
    const title = descriptor.title;
    byId("ms-fin-title").textContent = title;
    byId("ms-fin-status").textContent = periods.length
      ? `${frequency === "annual" ? "Annual" : "Quarterly"} · ${periods.length} periods · ${date(periods[0].end)} to ${date(periods.at(-1).end)} · USD billions in chart`
      : "Company filings are temporarily unavailable.";
    const index = periods.findIndex(period => period.end === oldDate);
    plot("ms-fin-chart", {
      title, dates: periods.map(period => period.end), selectionLabels: periods.map(period => `${period.label} · ${date(period.end)}`),
      series: descriptor.metrics.map((key, i) => ({
        label: metrics[key][0], color: palette[i], values: periods.map(period => billion(metric(period, key)))
      })),
      active: index >= 0 ? index : periods.length - 1,
      onSelect: selected => statementDetails(periods, selected)
    });
  }

  function monthEnd(points) {
    const months = new Map();
    for (const point of points) {
      const month = point[0].slice(0, 7);
      if (!months.has(month) || point[0] >= months.get(month)[0]) months.set(month, point);
    }
    return [...months.values()].sort(([a], [b]) => a.localeCompare(b));
  }

  function bosArchive(data) {
    const listing = data.listings.find(row => row[0] === "MSFT US" && row[1] === "USD");
    return listing[2].map(([index, price, eps, rating, reference, , gap]) => {
      const [month, reportDate, priceDate] = data.months[index];
      return {month, reportDate, priceDate, price, eps, rating, reference, gap};
    });
  }

  const marketViews = {
    price: ["Microsoft closing price", money],
    reference: ["BOS price and reference value", money],
    eps: ["BOS implied forward EPS", money],
    pe: ["BOS implied forward P/E", multiple],
    gap: ["BOS gap to reference", pct]
  };

  function market() {
    const key = byId("ms-market-metric").value;
    const requestedMonths = Number(byId("ms-market-range").value);
    const rangeLabel = `${requestedMonths / 12}-year range`;
    const [title, formatter] = marketViews[key];
    const usePublic = key === "price" && prices.length > 0;
    const bosPoints = (archive ?? []).filter(row => row.priceDate).map(row => ({day: row.priceDate, ...row}));
    const source = usePublic ? prices.map(([day, value]) => ({day, price: value})) :
      key === "price" && !priceError ? [] : bosPoints;
    const lastDay = source.at(-1)?.day;
    const cutoff = lastDay ? new Date(lastDay.slice(0, 7) + "-01T00:00:00Z") : null;
    if (cutoff) cutoff.setUTCMonth(cutoff.getUTCMonth() - requestedMonths + 1);
    const cutoffDay = cutoff?.toISOString().slice(0, 10);
    const points = cutoff ? source.filter(row => row.day >= cutoffDay) : [];
    currentMarketDates = points.map(row => row.day);
    const series = key === "reference" ? [["BOS quoted price", "price"], ["BOS reference value", "reference"]] :
      [[key === "price" ? (usePublic ? "USD close" : "BOS quoted price") : title, key]];
    byId("ms-market-title").textContent = key === "price" && !usePublic && priceError ? "BOS archived price" : title;
    byId("ms-market-status").textContent = usePublic
      ? `${embedded?.priceLabel || "Hub public close"} · ${rangeLabel} · ${date(points[0]?.day)} to ${date(lastDay)} · last observation per month`
      : key === "price" && !priceError ? "Loading public closing prices…" : archive
        ? `Bank of Singapore · USD listing · ${rangeLabel} · through ${date(lastDay)}${priceError && key === "price" ? " · public close feed unavailable" : key === "pe" ? " · approximate, derived from archived price and implied EPS" : ""}`
        : "Market archive unavailable.";
    plot("ms-market-chart", {
      title: byId("ms-market-title").textContent, dates: currentMarketDates, format: formatter,
      series: series.map(([label, field], index) => ({
        label, color: palette[index], values: points.map(row =>
          field === "pe" ? ratio(row.price, row.eps) : field === "gap" && Number.isFinite(row.gap) ? 100 * row.gap : row[field])
      })),
      extra: points.map(row => row.reportDate ? `Report ${date(row.reportDate)}` : ""),
      marketStyle: true
    });
  }

  function fillBosTable() {
    const latest = archive?.at(-1);
    byId("ms-bos-latest").textContent = latest
      ? `${date(latest.reportDate)} coverage · ${latest.rating || "Unrated"} · ${money(latest.reference)} reference · price ${money(latest.price)} dated ${date(latest.priceDate)}.`
      : "Bank of Singapore monthly observations are temporarily unavailable.";
    byId("ms-bos-snapshot-date").textContent = latest
      ? `Report ${date(latest.reportDate)} · USD listing · quoted price ${date(latest.priceDate)}`
      : "Bank of Singapore monthly observations are temporarily unavailable.";
    const referenceRatio = latest ? ratio(latest.reference, latest.price) : null;
    const fields = latest ? [
      ["Research rating", latest.rating || "Unrated"], ["Quoted price", money(latest.price)],
      ["Reference value", money(latest.reference)], ["Gap to reference", referenceRatio === null ? "—" : pct((referenceRatio - 1) * 100)],
      ["Implied forward EPS", money(latest.eps)], ["Implied forward P/E", multiple(ratio(latest.price, latest.eps))]
    ] : [];
    byId("ms-bos-kpis").innerHTML = fields.map(([label, value]) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join("");
    byId("ms-bos-table").innerHTML = table("Dated Bank of Singapore observations",
      ["Archive month", "Report date", "Price date", "Price", "Reference", "Rating", "Forward EPS", "Forward P/E"],
      (archive ?? []).slice().reverse().map(row => [
        escape(row.month), date(row.reportDate), date(row.priceDate), money(row.price),
        money(row.reference), escape(missing(row.rating)), money(row.eps), multiple(ratio(row.price, row.eps))
      ]));
  }

  function offsetMonth(day, offset) {
    const month = new Date(day.slice(0, 7) + "-01T00:00:00Z");
    month.setUTCMonth(month.getUTCMonth() + offset);
    return month.toISOString().slice(0, 7);
  }

  function events() {
    const monthly = new Map(prices.map(([day, value]) => [day.slice(0, 7), value]));
    const latestMonth = prices.at(-1)?.[0].slice(0, 7);
    const rows = timeline.map(([day, title, source]) => {
      const previous = monthly.get(offsetMonth(day, -1));
      const change = offset => {
        const target = offsetMonth(day, offset);
        const growth = target < latestMonth ? ratio(monthly.get(target), previous) : null;
        return Number.isFinite(growth) ? pct((growth - 1) * 100) : "—";
      };
      const action = monthly.has(day.slice(0, 7)) ? `<button type="button" data-ms-event="${day}">Show close</button>` : "—";
      return [date(day), filingLink(source ?? historySource, title), change(1), change(3), action];
    });
    byId("ms-event-table").innerHTML = table("Microsoft milestones and subsequent price changes",
      ["Date", "Milestone and source", "1 month after", "3 months after", "Chart"], rows);
  }

  function peers() {
    const key = byId("ms-peer-metric").value;
    const [label, group] = metrics[key];
    const reference = companyData.get("msft")?.annual[group] ?? [];
    const years = reference.slice(0, 5).map(period => period.label.match(/\d{4}/)?.[0]).reverse();
    const selection = selectedPeers().map(symbol => {
      const [name, listing] = issuers[symbol];
      const records = companyData.get(symbol)?.annual?.[group] ?? [];
      return {name, listing, color: palette[Object.keys(issuers).indexOf(symbol)],
        periods: years.map(year => records.find(period => period.label.endsWith(year)))};
    });
    const select = byId("ms-peer-year");
    const previous = years.indexOf(select.value);
    select.replaceChildren(...years.slice().reverse().map(year => new Option("FY" + year, year)));
    select.disabled = !years.length;
    const latestShared = years.findLastIndex((_, i) => selection.every(item => item.periods[i]));
    const active = previous >= 0 ? previous : latestShared >= 0 ? latestShared : years.length - 1;
    const convert = rateMetrics.has(key) ? value => value : billion;
    const formatter = rateMetrics.has(key) ? pct : billions;
    const title = label + " by fiscal year";
    byId("ms-peer-title").textContent = title;
    byId("ms-peer-status").textContent = years.length
      ? `${selectedPeers().filter(symbol => companyData.has(symbol)).length} of ${selection.length} issuers loaded · compare the exact period ends below${key === "leverage" ? ". Liabilities may be derived from assets less reported total equity." : ""}`
      : "Peer filings are temporarily unavailable.";
    plot("ms-peer-chart", {
      title, dates: years.map(year => year + "-06-30"), selectionLabels: years.map(year => "FY" + year),
      series: selection.map(({name, color, periods}) => ({label: name, color, values: periods.map(period => convert(metric(period, key)))})),
      format: formatter, active,
      onSelect: index => {
        select.value = years[index];
        if (byId("ms-comparison-period").value === "annual") compareStatements();
        const rows = selection.map(item => ({
          ...item, period: item.periods[index], value: convert(metric(item.periods[index], key))
        })).sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
        byId("ms-peer-table").innerHTML = table("Peer comparisons", ["Issuer", "Listing", "Period end", label, "Filing"],
          rows.map(({name, listing, period, value}) =>
            [name, listing, date(period?.end), formatter(value), filingLink(period?.url, period?.form ?? "—")]));
      }
    });
    compareStatements();
  }

  function priorPeriod(records, period) {
    const label = period?.label?.trim();
    if (!label || !/\d{4}$/.test(label)) return null;
    const priorLabel = label.replace(/\d{4}$/, year => String(Number(year) - 1));
    return records.find(row => row.label.trim() === priorLabel) ?? null;
  }

  function comparisonValue(period, prior, key, change) {
    const now = metric(period, key);
    if (!change) return rateMetrics.has(key) ? pct(now) : billions(billion(now));
    const previous = metric(prior, key);
    if (rateMetrics.has(key)) return Number.isFinite(now) && Number.isFinite(previous)
      ? format(now - previous, now > previous ? "+" : "", " pp") : "—";
    const growth = ratio(now, previous);
    return growth === null ? "—" : format((growth - 1) * 100, growth > 1 ? "+" : "", "%");
  }

  function updatePeerOptions() {
    const company = byId("ms-detail-issuer");
    const active = company.value || "msft";
    company.replaceChildren(...selectedPeers().map(symbol => new Option(issuers[symbol][0], symbol)));
    company.value = selectedPeers().includes(active) ? active : "msft";
  }

  function compareStatements() {
    const frequency = byId("ms-comparison-period").value;
    const quarterly = frequency === "quarterly";
    const group = byId("ms-comparison-type").value;
    const change = byId("ms-comparison-view").value === "change";
    const year = byId("ms-peer-year").value;
    const quarters = companyData.get("msft")?.quarterly?.income?.slice(0, 12) ?? [];
    const quarter = byId("ms-comparison-quarter");
    const previousQuarter = quarter.value;
    if (quarter.options.length !== quarters.length) {
      quarter.replaceChildren(...quarters.map(period => new Option("Through " + date(period.end), period.end)));
      if (quarters.some(period => period.end === previousQuarter)) quarter.value = previousQuarter;
    }
    const cutoff = quarter.value;
    const start = cutoff ? offsetMonth(cutoff, -2) + "-01" : null;
    byId("ms-comparison-quarter-label").hidden = !quarterly;
    quarter.disabled = !quarterly || !quarters.length;
    const keys = {
      income: ["revenue", "operating", "margin", "net"],
      balance: ["assets", "liabilities", "equity", "leverage"],
      cash: ["cash", "capex", "fcf"]
    }[group];
    const basis = {
      income: "Operating margin uses each issuer’s reported revenue. Net income follows the linked filing basis.",
      balance: "Liabilities / assets compares consolidated balances. Total liabilities may sum filed liability subtotals or equal assets less reported total equity.",
      cash: "Free cash flow is operating cash flow less cash capex."
    }[group];
    const subtitle = quarterly ? (cutoff ? `Period ends from ${date(start)} through ${date(cutoff)}.` : "Loading quarterly filings…")
      : (year ? `FY${year} from the ranking above. Fiscal period ends can differ.` : "Loading annual filings…");
    byId("ms-comparison-status").textContent = subtitle + (change
      ? " Year-over-year changes match each issuer’s fiscal period. Ratios change in percentage points. Growth is blank when the prior value is zero or negative."
      : " Monetary figures in USD billions.") + " " + basis;
    const selection = selectedPeers().map(symbol => {
      const records = companyData.get(symbol)?.[frequency]?.[group] ?? [];
      const period = records.find(item => quarterly ? start && item.end >= start && item.end <= cutoff : year && item.label.endsWith(year));
      return {symbol, period, prior: priorPeriod(records, period)};
    });
    const rows = selection.map(({symbol, period, prior}) => {
      const [name, listing] = issuers[symbol];
      return [name, listing, date(period?.end), ...(change ? [date(prior?.end)] : []),
        ...keys.map(key => comparisonValue(period, prior, key, change)), filingLink(period?.url, period?.form ?? "—")];
    });
    byId("ms-comparison-table").innerHTML = table("Peer statement comparison",
      ["Issuer", "Listing", "Period end", ...(change ? ["Prior end"] : []), ...keys.map(key => metrics[key][0]), "Filing"], rows);

    const active = selection.find(row => row.symbol === byId("ms-detail-issuer").value);
    const period = active?.period;
    byId("ms-detail-source").innerHTML = period ? [
      escape(issuers[active.symbol][0]),
      escape("Period ended " + date(period.end)),
      period.filed && escape("Filed " + date(period.filed)),
      filingLink(period.url, period.form || "Source filing"),
      escape(period.basis),
      change && active.prior && filingLink(active.prior.url, "Prior filing " + date(active.prior.end))
    ].filter(Boolean).join(" · ") : "No filing for this issuer in the selected reporting window.";
    const figures = period ? statementRows(period) : [];
    byId("ms-detail-table").innerHTML = table("Selected filing figures",
      figures[0]?.length === 4 ? ["Filing line", "Group", "Amount", "Unit"] : ["Filing line", "Amount", "Unit"], figures);
  }

  function credit() {
    const data = companyData.get("msft");
    for (const [id, group, keys] of [
      ["cash", "cash", ["cash", "capex", "fcf"]],
      ["credit", "balance", ["liquidity", "equity", "liabilities"]]
    ]) {
      const records = data?.annual[group].slice(0, 6).reverse() ?? [];
      plot(`ms-${id}-chart`, {
        title: id === "cash" ? "Cash flow and investment" : "Balance sheet and liquidity",
        dates: records.map(period => period.end), selectionLabels: records.map(period => period.label),
        series: keys.map((key, index) => ({
          label: metrics[key][0], color: palette[index], values: records.map(period => billion(metric(period, key)))
        })),
        onSelect: index => {
          const period = records[index];
          byId(`ms-${id}-table`).innerHTML = table(period.label + " figures",
            [period.label, "Value"], keys.map(key => [metrics[key][0], billions(billion(metric(period, key)))]));
        }
      });
    }
  }

  function trailing(data, key) {
    const group = metrics[key][1];
    const quarters = data?.quarterly[group]?.slice(0, 4) ?? [];
    if (quarters.length !== 4 || quarters.some((quarter, index) =>
      quarter.end.slice(0, 7) !== offsetMonth(quarters[0].end, -3 * index))) return null;
    const values = quarters.map(period => metric(period, key));
    return values.every(Number.isFinite) ? values.reduce((sum, value) => sum + value, 0) : null;
  }

  function simulation() {
    const data = companyData.get("msft");
    const eps = trailing(data, "eps");
    const stockholders = metric(data?.quarterly.balance[0], "equity");
    const commonStock = data?.quarterly.balance[0].rows.find(row => /shares authorized.*outstanding/i.test(row[1]));
    const sharesMillions = commonStock?.[1].match(/outstanding ([\d,]+)/i)?.[1];
    const shares = sharesMillions ? Number(sharesMillions.replaceAll(",", "")) * 1e6 : null;
    const book = ratio(stockholders, shares);
    const freeCash = trailing(data, "fcf");
    const input = byId("ms-what-if");
    const hypothetical = input.value !== "" && input.validity.valid && input.valueAsNumber > 0 ? input.valueAsNumber : null;
    byId("ms-what-if-status").textContent = [
      close ? `${embedded?.priceLabel || "Latest validated USD close"} · ${date(close.date)}` : "Public close unavailable or loading",
      `Four-quarter diluted EPS ${money(eps)}`, `Trailing free cash flow ${billions(billion(freeCash))}`,
      `Book value per share ${money(book)}`, input.value && hypothetical === null ? "Enter a positive USD price to the nearest cent" : ""
    ].filter(Boolean).join(" · ");
    const outcomes = value => [
      money(value), multiple(ratio(value, eps)), multiple(ratio(value, book)),
      multiple(ratio(value, ratio(freeCash, shares)))
    ];
    const current = outcomes(close?.close);
    const scenario = outcomes(hypothetical);
    byId("ms-what-if-table").innerHTML = table("Microsoft valuation at two prices",
      ["Measure", "Latest USD close", "Your what-if price"],
      ["Price", "P/E on four-quarter diluted EPS", "Price / book", "Price / trailing free cash flow"].map((label, index) =>
        [label, current[index], scenario[index]]));
  }

  function brief(data) {
    byId("ms-research-date").textContent = `${data.provider} · ${date(data.date)} · archived equity research`;
    const detail = data.financials;
    const forecast = detail && table("Morningstar historical actuals and estimates",
      ["Published measure", ...detail.periods], detail.rows.map(row => row.map(escape)));
    byId("ms-research-brief").innerHTML = `
      <p>${escape(data.outlook)}</p>
      <p><strong>${escape(data.rating)}</strong> · analyst fair-value estimate ${escape(data.target.currency)} ${escape(data.target.value)} (dated ${date(data.target.date)}) · report reference close ${escape(data.close.currency)} ${escape(data.close.value)} (dated ${date(data.close.date)}), p. 1</p>
      <p>${filingLink(data.source, "Open the Morningstar report hosted by Bank of Singapore")}</p>
      ${forecast ? `<details class="ms-details"><summary>Morningstar actuals and estimates · p. ${escape(detail.page)}</summary><p class="nv-muted">A marks an actual and E marks a Morningstar estimate as of ${date(detail.date)}. Morningstar’s free cash flow to the firm uses a different definition from Microsoft operating cash flow less cash additions to property and equipment.</p><p>${filingLink(data.source + "#page=" + detail.page, "Open the original forecast table")}</p>${forecast}</details>` : ""}`;
  }

  function researchCarousel() {
    const cards = [...document.querySelectorAll("[data-ms-research-card]")];
    const previous = byId("ms-research-prev");
    const next = byId("ms-research-next");
    let active = 0;
    function show(position) {
      active = (position + cards.length) % cards.length;
      cards.forEach((card, index) => { card.hidden = index !== active; });
      byId("ms-research-position").textContent = `Topic ${active + 1} of ${cards.length}`;
    }
    previous.addEventListener("click", () => show(active - 1));
    next.addEventListener("click", () => show(active + 1));
    show(0);
  }

  function showLocal(data) {
    if (data?.format !== "mih-msft-local-sources" || data.version !== 1 || data.ticker !== "MSFT US" ||
      !Array.isArray(data.collections) || !data.collections.length || data.collections.length > 80 ||
      data.collections.some(item => !item || typeof item.label !== "string" || typeof item.source !== "string" ||
        !Array.isArray(item.columns) || !item.columns.length || item.columns.length > 180 ||
        !Array.isArray(item.rows) || item.rows.length > 8000 ||
        item.rows.some(row => !Array.isArray(row) || row.length !== item.columns.length || row.some(
          value => value !== null && !["string", "number", "boolean"].includes(typeof value))))) {
      throw new Error("Choose a supported Microsoft History source pack.");
    }
    const content = byId("ms-local-content");
    const label = document.createElement("label");
    const controls = document.createElement("div");
    const description = document.createElement("p");
    const output = document.createElement("div");
    const chooser = document.createElement("select");
    const search = document.createElement("input");
    const searchLabel = document.createElement("label");
    const pageStatus = document.createElement("span");
    const prev = document.createElement("button");
    const next = document.createElement("button");
    const navigation = document.createElement("div");
    let page = 0;
    const perPage = 80;
    search.type = "search";
    searchLabel.append("Filter rows", search);
    pageStatus.setAttribute("role", "status");
    prev.type = next.type = "button";
    prev.textContent = "Previous rows";
    next.textContent = "Next rows";
    navigation.className = "ms-local-pagination";
    navigation.append(pageStatus, prev, next);
    controls.className = "nv-controls";
    description.className = "nv-muted";
    label.append("Source", chooser);
    controls.append(label, searchLabel);
    content.replaceChildren(controls, description, output, navigation);
    chooser.replaceChildren(...data.collections.map(({label: name}, index) => new Option(name, index)));
    const show = () => {
      const item = data.collections[Number(chooser.value)];
      const query = search.value.trim().toLowerCase();
      const rows = query ? item.rows.filter(row => row.some(value => String(value ?? "").toLowerCase().includes(query))) : item.rows;
      const first = page * perPage;
      const shown = rows.slice(first, first + perPage);
      description.textContent = [item.source, item.note, `${item.rows.length} rows`].filter(Boolean).join(" · ");
      output.innerHTML = table(item.label, item.columns, shown.map(row => row.map(value => escape(missing(value)))));
      navigation.hidden = rows.length <= perPage;
      pageStatus.textContent = `${first + 1}–${first + shown.length} of ${rows.length}`;
      prev.disabled = page === 0;
      next.disabled = first + shown.length >= rows.length;
    };
    chooser.addEventListener("change", () => { page = 0; search.value = ""; show(); });
    search.addEventListener("input", () => { page = 0; show(); });
    prev.addEventListener("click", () => { page--; show(); });
    next.addEventListener("click", () => { page++; show(); });
    show();
    byId("ms-local-status").textContent = `${data.collections.length} source views open in this tab.`;
    byId("ms-local-clear").hidden = false;
  }

  function closeLocal() {
    localRead++;
    byId("ms-local-input").value = "";
    byId("ms-local-content").replaceChildren();
    byId("ms-local-status").textContent = "";
    byId("ms-local-clear").hidden = true;
  }

  byId("ms-local-input").addEventListener("change", async event => {
    const file = event.currentTarget.files[0];
    closeLocal();
    const selection = localRead;
    if (!file) return;
    try {
      if (file.size > 12 * 1024 * 1024) throw new Error("This source pack exceeds 12 MB.");
      const data = JSON.parse(await file.text());
      if (localRead === selection) showLocal(data);
    } catch (error) {
      if (localRead === selection) byId("ms-local-status").textContent = error instanceof SyntaxError
        ? "The selected file is not a readable source pack." : error.message;
    }
  });
  byId("ms-local-clear").addEventListener("click", () => {
    closeLocal();
    byId("ms-local-input").focus();
  });
  byId("ms-peer-universe").innerHTML = table("Peer group definitions",
    ["Issuer", "Listing / share class", "Reason for comparison"], Object.values(issuers));
  window.addEventListener("beforeprint", () => {
    for (const chart of document.querySelectorAll(".nv-chart")) {
      if (chart.querySelector("img")) continue;
      const small = chart.classList.contains("nv-chart-small");
      const snapshot = NvidiaCharts.printChart(chart, small ? {width: 370, height: 155} : {width: 680, height: 210});
      if (snapshot) chart.prepend(snapshot.image);
    }
  });
  window.addEventListener("afterprint", () => {
    document.querySelectorAll(".nv-chart > img").forEach(image => image.remove());
  });
  byId("ms-print").addEventListener("click", () => window.print());
  for (const id of ["ms-fin-frequency", "ms-fin-type"]) byId(id).addEventListener("change", financials);
  byId("ms-fin-period").addEventListener("change", event => {
    const type = byId("ms-fin-type").value;
    const frequency = byId("ms-fin-frequency").value;
    const records = companyData.get("msft")[frequency][type];
    const index = records.findIndex(period => period.end === event.target.value);
    NvidiaCharts.select(byId("ms-fin-chart"), records.length - 1 - index);
  });
  for (const id of ["ms-market-range", "ms-market-metric"]) byId(id).addEventListener("change", market);
  byId("ms-event-table").addEventListener("click", event => {
    const day = event.target.closest("[data-ms-event]")?.dataset.msEvent;
    if (!day) return;
    byId("ms-market-metric").value = "price";
    byId("ms-market-range").value = "240";
    market();
    const target = currentMarketDates.find(value => value.startsWith(day.slice(0, 7)));
    if (target) NvidiaCharts.seek(byId("ms-market-chart"), target);
    byId("ms-market-chart").querySelector("canvas")?.focus();
  });
  byId("ms-peer-metric").addEventListener("change", peers);
  byId("ms-peer-group").addEventListener("change", () => { updatePeerOptions(); peers(); });
  updatePeerOptions();
  for (const id of ["ms-comparison-period", "ms-comparison-type", "ms-comparison-quarter", "ms-comparison-view", "ms-detail-issuer"]) {
    byId(id).addEventListener("change", compareStatements);
  }
  byId("ms-bos-history-link").addEventListener("click", () => {
    byId("ms-market-metric").value = "reference";
    market();
  });
  compareStatements();
  byId("ms-peer-year").addEventListener("change", event => {
    const select = event.currentTarget;
    NvidiaCharts.select(byId("ms-peer-chart"), select.options.length - select.selectedIndex - 1);
  });
  byId("ms-what-if").addEventListener("input", simulation);
  researchCarousel();

  const jump = document.querySelector(".nv-jump");
  new ResizeObserver(() => document.body.style.setProperty("--ms-jump-height", jump.offsetHeight + "px")).observe(jump);
  const jumpLinks = [...jump.querySelectorAll("a")];
  function highlight() {
    const match = jumpLinks.find(link => link.hash === location.hash) ?? jumpLinks[0];
    jumpLinks.forEach(link => link === match ? link.setAttribute("aria-current", "location") : link.removeAttribute("aria-current"));
  }
  window.addEventListener("hashchange", highlight);
  highlight();

  Promise.allSettled(Object.keys(issuers).map(async symbol => {
    try {
      companyData.set(symbol, await load(`data/historical-statements/${symbol}.json`));
    } finally {
      if (symbol === "msft") {
        window.ShareHistoryStamps?.filing(companyData.get(symbol)?.quarterly?.income?.[0]);
        financials();
        credit();
        simulation();
      }
    }
  })).then(peers);

  load("data/bos-monthly-history.json").then(data => { archive = bosArchive(data); }).catch(() => {}).finally(() => {
    fillBosTable();
    market();
  });
  const priceLoad = embedded?.price ? Promise.resolve(embedded.price) : MarketPrices.series("MSFT");
  priceLoad.then(result => {
    prices = monthEnd([...result.base.monthly, ...result.base.weekly, ...result.daily]);
    close = result.quote;
    window.ShareHistoryStamps?.price([{ ticker: "MSFT", value: close?.close, day: close?.date }]);
  }).catch(() => {
    priceError = true;
    window.ShareHistoryStamps?.price();
  }).finally(() => {
    market();
    simulation();
    events();
  });
  events();
  load("data/stocks-beta2-research-briefs.json").then(data => brief(data.briefs["MSFT US"])).catch(() => {
    byId("ms-research-date").textContent = "The archived summary is temporarily unavailable. Open the Bank of Singapore archive for dated observations.";
  });
  if (embedded?.local) showLocal(embedded.local);
})();
