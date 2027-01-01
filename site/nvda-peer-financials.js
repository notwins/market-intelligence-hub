(() => {
  "use strict";

  const archive = "https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/nvda-history/";
  const quickGroups = {
    "AI chips": ["AMD", "AVGO", "INTC", "MRVL", "ARM"],
    "Chip supply": ["TSM", "ASML", "MU", "SKHY", "005930"],
    "Cloud": ["MSFT", "AMZN", "GOOGL", "META", "ORCL"],
  };
  const site = new URL("./", document.currentScript.src);
  const peerTickers = Object.freeze(["AMD", "AVGO", "MRVL", "CBRS", "INTC", "QCOM", "688256", "06082", "ARM"]);
  const numeric = Number.isFinite;
  const nativeKey = (group, name) => group + " / " + name + " (million in reporting currency)";
  const read = (data, period, field, index) => data.periods[period]?.[field]?.[index] ?? null;
  const divide = (a, b, scale = 1) => numeric(a) && b > 0 ? scale * a / b : null;
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value);
  const safeUrl = value => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  };

  async function json(url, cache = "default") {
    const response = await (globalThis.MarketData?.request||fetch)(url, { cache, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error("Financial source returned HTTP " + response.status);
    return response.json();
  }

  function applyFilings(data, update) {
    if (update.schemaVersion !== 1 || !validDate(update.reviewedOn) || !Array.isArray(update.filings)) {
      throw new Error("Unexpected peer financial update");
    }
    const periods = { ...data.periods };
    const fields = new Set(data.fields);
    for (const filing of update.filings) {
      const { ticker, end, filed, start, form, source, quarterCashSource, income, balance, cash, prior } = filing;
      const index = data.companies.findIndex(company => company.ticker === ticker);
      if (index < 0 || !validDate(end) || !validDate(filed) || !safeUrl(source) || !Array.isArray(filing.periods)) {
        throw new Error("Invalid issuer filing update");
      }
      const raw = {
        "Period ending": end,
        "Filing or release date": filed,
        "Form or source type": form,
        "Source document": source,
        "Quarter cash flow source": quarterCashSource,
        "Period starting (filing date range or inferred)": start
      };
      if (income && balance && cash) {
        const freeCash = numeric(cash["Operating cash flow"]) && numeric(cash["Capital expenditures"])
          ? cash["Operating cash flow"] - cash["Capital expenditures"] : null;
        const debt = numeric(balance["Current debt"]) && numeric(balance["Long-term debt"])
          ? balance["Current debt"] + balance["Long-term debt"] : null;
        const ratio = (name, numerator, denominator, scale = 100) => {
          raw["Ratios and growth / " + name] = divide(numerator, denominator, scale);
        };
        const revenue = income.Revenue, netIncome = income["Net income to parent"];
        ratio("Gross margin %", income["Gross profit"], revenue);
        ratio("Operating margin %", income["Operating income"], revenue);
        ratio("Net margin %", netIncome, revenue);
        ratio("Operating cash flow margin %", cash["Operating cash flow"], revenue);
        ratio("Free cash flow margin %", freeCash, revenue);
        ratio("Current ratio", balance["Total current assets"], balance["Total current liabilities"], 1);
        ratio("Debt to equity", debt, balance["Total equity"], 1);
        ratio("Return on ending assets %", netIncome, balance["Total assets"]);
        ratio("Return on ending equity %", netIncome, balance["Total equity"]);
        ratio("Cash dividends as % of net income", cash["Cash dividends paid"], netIncome);
        ratio("Capex as % of revenue", cash["Capital expenditures"], revenue);
        raw["Reporting currency"] = "USD";
        raw["Reporting currency per USD, period average"] = 1;
        raw["Reporting currency per USD, period end"] = 1;
        for (const [group, values] of [
          ["Income statement", income], ["Balance sheet", balance], ["Cash flow", cash],
          ["Ratios and growth", {
            "Free cash flow": freeCash, "Total debt": debt,
            "Net debt": numeric(debt) ? debt - balance["Cash and cash equivalents"] : null
          }]
        ]) {
          for (const [name, value] of Object.entries(values)) raw[nativeKey(group, name)] = value;
        }
      }
      for (const period of filing.periods) {
        const current = periods[period] || {};
        const oldEnd = current["Period ending"]?.[index];
        const oldFiled = current["Filing or release date"]?.[index];
        if (oldEnd > end || (oldEnd === end && oldFiled > filed)) continue;
        const samePeriod = oldEnd === end;
        if (!samePeriod && !income) continue;
        const changes = { ...raw };
        for (const [basis, [priorEnd, revenue, netIncome]] of Object.entries(prior || {})) {
          changes[basis + " / Prior reporting period ending"] = priorEnd;
          for (const [name, previous] of [["Revenue", revenue], ["Net income to parent", netIncome]]) {
            const field = nativeKey("Income statement", name);
            const actual = raw[field] ?? (samePeriod ? current[field]?.[index] : null);
            if (!numeric(actual) || !numeric(previous)) continue;
            const change = actual - previous;
            changes[basis + " / " + name + " change (million in reporting currency)"] = change;
            changes[basis + " / " + name + " change (USD million)"] = change;
            changes[basis + " / " + name + " growth (%)"] = divide(change, previous, 100);
          }
        }
        const next = { ...current };
        const replacedFields = samePeriod ? Object.keys(changes) : new Set([...Object.keys(current), ...Object.keys(changes)]);
        for (const field of replacedFields) {
          if (samePeriod && changes[field] === undefined) continue;
          const values = [...(current[field] || [])];
          values[index] = changes[field] ?? null;
          next[field] = values;
          fields.add(field);
        }
        periods[period] = next;
      }
    }
    return { ...data, periods, fields: [...fields], reviewedOn: update.reviewedOn, marketShare: update.marketShare };
  }

  async function load() {
    const [base, release] = await Promise.all([
      json(archive + "2026-11-27-r2/financials.json"),
      json(new URL("data/nvda-peer-latest.json", site), "no-cache").catch(() => null)
    ]);
    if (base.schemaVersion !== 1 || !base.periods || !base.companies?.length) throw new Error("Unexpected financial archive");
    if (!release) return base;
    try {
      return applyFilings(base, release);
    } catch (error) {
      console.warn("Using the dated financial archive", error);
      return base;
    }
  }

  async function loadMarket() {
    return json(archive + "2026-11-27/monthly.json");
  }

  function validateSnapshots(financial, market) {
    if (financial.schemaVersion !== 1 || market.schemaVersion !== 1 || financial.asOf !== market.asOf
      || financial.companies?.length !== 31 || market.tickers?.length !== financial.companies.length
      || !market.tickers.every((ticker, index) => ticker === financial.companies[index].ticker)) {
      throw new Error("The two peer snapshots do not match.");
    }
  }

  function companyMark(company, logos) {
    const mark = document.createElement("span");
    mark.className = "nv-peer-mark";
    mark.textContent = company.ticker.slice(0, 3);
    mark.setAttribute("aria-hidden", "true");
    const logo = logos.get(company.ticker) || logos.get(company.symbol);
    const path = logo ? "assets/company-logos/" + encodeURIComponent(logo)
      : ["HPE", "SNPS"].includes(company.ticker) ? "assets/shares-beta3-logos/" + company.ticker + ".webp" : null;
    if (!path) return mark;
    const image = document.createElement("img");
    image.alt = "";
    image.loading = "lazy";
    image.width = image.height = 27;
    image.src = new URL(path, site).href;
    image.addEventListener("error", () => image.replaceWith(mark), { once: true });
    return image;
  }

  async function loadLogos() {
    const catalogue = await json(new URL("assets/company-logos/company-logos.json", site));
    const names = new Map(catalogue.companies.map(company => [company.ticker, company.file]));
    for (const [alias, id] of Object.entries(catalogue.aliases || {})) {
      if (!names.has(alias) && names.has(id)) names.set(alias, names.get(id));
    }
    return names;
  }

  function usd(data, period, metric, group, index) {
    const stated = read(data, period, "USD comparison / " + metric + " (USD million)", index);
    if (numeric(stated)) return stated / 1000;
    const source = read(data, period, nativeKey(group, metric), index);
    const currency = read(data, period, "Reporting currency", index) || data.companies[index].currency;
    const rate = currency === "USD" ? 1 : read(data, period,
      "Reporting currency per USD, period " + (group === "Balance sheet" ? "end" : "average"), index);
    return divide(source, rate, 0.001);
  }

  const value = (market, month, field, index) => market.months[month]?.[field]?.[index] ?? null;
  const valuationKeys = ["Estimated or Observed Market Cap USD bn", "P/E TTM x", "P/B Latest Filed x", "Cash Dividend Yield TTM %"];
  const closeFields = Object.freeze({
    "Close As Traded": row => row.price,
    "Split-adjusted Close": row => row.price,
    "Close Date": row => row.date,
    "Estimated or Observed Market Cap USD bn": row => row.values.cap,
    "P/E TTM x": row => row.values.pe,
    "P/B Latest Filed x": row => row.values.pb,
    "Cash Dividend Yield TTM %": row => row.values.div,
    ...Object.fromEntries(["Market Cap Basis", "Shares Source Date", "TTM Net Income Period End",
      "Earnings Disclosure Date", "Earnings Basis", "Book Equity Period End", "Book Equity Disclosure Date"]
      .map(field => [field, row => row.basis.cell(field)])),
  });

  function exactListing(item, company) {
    return item?.ticker === company.symbol && item.currency === company.quoteCurrency
      && item.basis === "source_close_not_total_return";
  }

  function dailyClose(company, earliest = "") {
    const feed = window.MarketPrices;
    const item = feed?.resolve(company.symbol);
    if (!exactListing(item, company)) return null;
    const quote = feed.rawQuote(item);
    const day = Date.parse(quote?.date + "T00:00:00Z");
    if (!numeric(quote?.close) || quote.close <= 0 || !validDate(quote.date) || !numeric(day)
        || day > Date.now() || quote.date < earliest) return null;
    return {
      price: quote.close, date: quote.date,
      retained: ["basis_review", "fetch_failed", "source_unverified", "provider_lag", "manual_source"].includes(quote.status),
      stale: Date.now() - day > 5 * 864e5,
    };
  }

  function dailyValuation(financial, month, index) {
    const company = financial.companies[index];
    const archivePrice = month["Close As Traded"]?.[index];
    const archiveDate = month["Close Date"]?.[index];
    const close = dailyClose(company, archiveDate || "");
    const basis = window.NvidiaValuation.companyBasis(financial, month, index, close?.date);
    const price = close?.price ?? archivePrice ?? null;
    const values = window.NvidiaValuation.valuations(basis, price);
    return { ...close, price, date: close?.date ?? archiveDate, archived: !close, basis, values,
      closeChange: close && archivePrice > 0 ? price / archivePrice - 1 : null };
  }

  function valuation(financial, market, monthKeys, index, period) {
    const daily = period === "daily";
    const month = daily ? monthKeys.at(-1) : period;
    const atMonth = field => value(market, month, field, index);
    const price = atMonth("Close As Traded"), date = atMonth("Close Date");
    const [cap, pe, pb, dividend] = valuationKeys.map(atMonth);
    const priorMonth = monthKeys[monthKeys.indexOf(month) - 1];
    const priorPrice = value(market, priorMonth, "Split-adjusted Close", index);
    const comparablePrice = atMonth("Split-adjusted Close");
    const closeChange = comparablePrice > 0 && priorPrice > 0 ? comparablePrice / priorPrice - 1 : null;
    const base = { price, date, cap, pe, pb, yield: dividend, closeChange };
    if (!daily) return base;

    const current = dailyValuation(financial, market.months[month], index);
    if (current.archived) return { ...base, archived: true };
    return {
      price: current.price, date: current.date, closeChange: current.closeChange,
      retained: current.retained, stale: current.stale,
      cap: current.values.cap, pe: current.values.pe, pb: current.values.pb, yield: current.values.div,
      earningsEnd: current.basis.cell("TTM Net Income Period End"),
      bookEnd: current.basis.cell("Book Equity Period End"),
    };
  }

  function tableRows(financial, market, monthKeys, period, month, growthBasis) {
    return financial.companies.map((company, index) => {
      const get = field => read(financial, period, field, index);
      const amount = (metric, group) => usd(financial, period, metric, group, index);
      return {
        company, index,
        end: get("Period ending"),
        source: get("Source document"),
        revenue: amount("Revenue", "Income statement"),
        income: amount("Net income to parent", "Income statement"),
        assets: amount("Total assets", "Balance sheet"),
        liabilities: amount("Total liabilities", "Balance sheet"),
        calculatedLiabilities: Boolean(get("Total liabilities calculation basis")),
        margin: get("Ratios and growth / Gross margin %"),
        growth: get(growthBasis + " / Revenue growth (%)"),
        ...valuation(financial, market, monthKeys, index, month),
      };
    });
  }

  const ratioDefinitions = {
    "Gross margin %": ["Income statement", "Gross profit"],
    "Operating margin %": ["Income statement", "Operating income"],
    "Net margin %": ["Income statement", "Net income to parent"],
    "Operating cash flow margin %": ["Cash flow", "Operating cash flow"],
    "Free cash flow margin %": ["Ratios and growth", "Free cash flow"],
    "Return on ending equity %": ["Income statement", "Net income to parent", "Balance sheet", "Total equity"],
    "Current ratio": ["Balance sheet", "Total current assets", "Balance sheet", "Total current liabilities", 1]
  };

  function readRatio(data, period, metric, index) {
    const rule = ratioDefinitions[metric];
    if (rule) {
      const [numeratorGroup, numerator, denominatorGroup = "Income statement", denominator = "Revenue", scale = 100] = rule;
      const a = read(data, period, nativeKey(numeratorGroup, numerator), index);
      const b = read(data, period, nativeKey(denominatorGroup, denominator), index);
      if (numeric(a) && numeric(b)) return divide(a, b, scale);
    }
    return read(data, period, "Ratios and growth / " + metric, index);
  }

  function leadership(subject, peers, direction = 1) {
    const values = peers.filter(numeric).map(value => value * direction);
    if (!numeric(subject) || !values.length) return null;
    const gap = subject * direction - Math.max(...values);
    return { best: gap >= 0, tied: gap === 0, gap, rank: 1 + values.filter(value => value > subject * direction).length,
      count: values.length + 1 };
  }

  window.NvdaPeerFinancials = {
    site, peerTickers, quickGroups, load, loadMarket, validateSnapshots, loadLogos, companyMark,
    read, nativeKey, usd, readRatio, leadership, safeUrl, value, exactListing, dailyClose, dailyValuation, closeFields, tableRows,
  };
})();
