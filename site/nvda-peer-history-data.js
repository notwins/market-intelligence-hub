/* Align source disclosures and month-end valuations to the displayed listing. */
(() => {
  "use strict";

  const financials = window.NvdaPeerFinancials;
  const si = window.SIEarnings;
  const overlay = window.NvdaChartOverlay;
  const hasNumber = Number.isFinite;
  const isDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value || "") && Number.isFinite(Date.parse(value));
  const keep = (rows, model) => rows.filter(row => row.date >= model.cutoff && row.date <= model.end).slice(-8);

  function bosTicker(company) {
    if (company.quoteCurrency === "USD" && company.symbol === company.ticker) return company.ticker + " US";
    return company.symbol === "ASML.AS" ? "ASML NA" : "";
  }

  async function load(company) {
    const id = bosTicker(company);
    const resultDates = id === "NVDA US" || id === "AVGO US";
    const [estimates, reports, releases] = await Promise.all([
      id ? si.loadForward(id, company.quoteCurrency) : [],
      resultDates ? new Map() : si.loadReported(company.ticker, company.quoteCurrency),
      resultDates ? si.load(id, company.quoteCurrency) : null,
    ]);
    return { estimates, reports, releases };
  }

  function filingRows(context, index, evidence, daily, model) {
    const { financial, market, monthKeys } = context;
    const company = financial.companies[index], currency = company.quoteCurrency;
    const periods = Object.keys(financial.periods).filter(key => /^Quarterly \d{4}-Q[1-4]$/.test(key));
    const cutYear = model.cutoff.slice(0, 4);
    const comparedMonths = monthKeys.filter(month => month >= (Number(cutYear) - 1) + "-01" && month <= model.end.slice(0, 7));
    // Price histories are split-adjusted. Use ordinary-share EPS only where the
    // archive shows the same share basis over the displayed and trailing periods.
    const sharePairs = comparedMonths.map(month => [
      financials.value(market, month, "Close As Traded", index),
      financials.value(market, month, "Split-adjusted Close", index),
    ]).filter(([traded, adjusted]) => traded > 0 && adjusted > 0);
    const sameShareBasis = sharePairs.length > 0
      && sharePairs.every(([traded, adjusted]) => Math.abs(traded / adjusted - 1) < .001)
      && !["TSM", "BABA"].includes(company.ticker);
    const snapshots = new Map();

    for (const period of periods) {
      const read = field => financials.read(financial, period, field, index);
      const end = read("Period ending"), filed = read("Filing or release date");
      const source = financials.safeUrl(read("Source document"));
      if (!isDay(end) || !isDay(filed) || end > filed || !source) continue;
      const report = evidence.reports.get(end);
      const knownRelease = report && isDay(report.date) && report.date >= end && report.date <= filed
        && hasNumber(report.eps) && (sameShareBasis || ["TSM", "BABA"].includes(company.ticker));
      const reportedEPS = read("Income statement / Diluted EPS (reporting currency per ordinary share)");
      const netIncome = read(financials.nativeKey("Income statement", "Net income to parent"));
      const diluted = read("Income statement / Diluted weighted-average shares (million shares)");
      const canDerive = sameShareBasis && read("Reporting currency") === currency && hasNumber(netIncome) && diluted > 0;
      const derived = canDerive ? netIncome / diluted : null;
      const corroborated = hasNumber(derived) && hasNumber(reportedEPS)
        && Math.abs(derived - reportedEPS) < Math.max(.01, Math.abs(derived) * .02);
      const eps = knownRelease ? report.eps : corroborated ? reportedEPS : derived;
      const actuals = {
        revenue: financials.usd(financial, period, "Revenue", "Income statement", index),
        income: financials.usd(financial, period, "Net income to parent", "Income statement", index),
      };
      if (knownRelease ? report.date > model.end : filed > model.end) continue;
      if (!knownRelease && !hasNumber(actuals.revenue) && !hasNumber(eps)) continue;
      const releaseType = /earnings|press release|financial results/i.test(read("Form or source type") || "");
      const row = knownRelease
        ? {
            date: report.date, eps, source: report.source, kind: "Earnings release",
            revenue: report.revenue, income: report.income,
          }
        : { date: filed, eps, source, kind: releaseType ? "Earnings release" : "Filing", ...actuals };
      if (!snapshots.has(end) || row.date < snapshots.get(end).date) snapshots.set(end, row);
    }
    const facts = new Map([...snapshots.values()].map(row => [row.date, row]));
    const calc = si.rows([...facts.values()].map(row => [row.date, row.eps ?? NaN, row.source]), daily, evidence.estimates);
    return keep(calc.map(row => ({ ...row, ...facts.get(row.date) })), model);
  }

  function filings(context, index, evidence, daily, model) {
    if (evidence.releases?.length) return overlay.results(evidence.releases, daily, evidence.estimates, model.cutoff, model.end);
    const rows = filingRows(context, index, evidence, daily, model);
    return { label: "Published", keys: ["revenue", "income", "eps", "close", "pe", "forward"], rows };
  }

  function monthly({ market, monthKeys }, index, evidence, daily, model) {
    const dates = new Map(daily);
    const inRange = monthKeys.map(month => {
      const get = field => financials.value(market, month, field, index);
      const date = get("Close Date"), pe = get("P/E TTM x");
      if (!dates.has(date) || date < model.cutoff || date > model.end) return null;
      return { month, date, pe, nm: !(pe > 0), kind: "Month-end valuation" };
    }).filter(Boolean);
    const last = inRange.at(-1);
    const history = inRange.filter(row => row === last || /-(03|06|09|12)$/.test(row.month)).slice(-8);
    const estimates = si.rows(history.map(row => [row.date, NaN]), daily, evidence.estimates);
    return {
      label: "Month close", keys: ["close", "pe", "forward"],
      rows: estimates.map((row, i) => ({ ...row, ...history[i] })),
    };
  }

  window.NvdaPeerHistoryData = { load, filings, monthly };
})();
