/* Shared peer and benchmark price series for the grid, performance lines and heat maps. */
(function (root) {
  "use strict";

  const E = root.CrossAssetEngine ?? (typeof require === "function" ? require("./cross-asset-engine.js") : null);
  const stepMs = 86400000;
  const formats = {
    daily: { months: 12, title: "Daily", divider: "month" },
    weekly: { months: 36, title: "Weekly", divider: "month" },
    monthly: { months: 60, title: "Monthly", divider: "half" },
  };
  const benchmarkCurrency = {
    "2222.SR": "SAR", "005930.KS": "KRW", "000660.KS": "KRW", "601939.SS": "CNY", "688825.SS": "CNY", "^STI": "SGD",
  };
  const adjustedIndex = { "^GSPC": "^SP500TR", "^NDX": "^XNDX" };
  const shortIndex = { "^GSPC": "S&P 500", "^NDX": "Nasdaq-100", "^STI": "STI" };
  const date = value => new Date(value + "T12:00:00Z");
  const iso = value => value.toISOString().slice(0, 10);
  const monthStart = day => day.slice(0, 7) + "-01";

  function rangeStart(end, months) {
    const [year, month, day] = end.split("-").map(Number);
    const first = new Date(Date.UTC(year, month - 1 - months, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(day, last));
    return E.shift(iso(first), 1);
  }

  function bucket(day, frequency, archive = false) {
    if (frequency === "daily") return day;
    if (frequency === "monthly") return monthStart(day);
    const weekday = date(day).getUTCDay();
    // The workbook uses Friday through Sunday labels for the completed week.
    // Actual Sunday closes (for example Saudi Arabia) belong to the new week.
    if (archive && (weekday === 0 || weekday === 6)) return E.shift(day, weekday === 0 ? -2 : -1);
    return E.shift(day, (5 - weekday + 7) % 7);
  }

  function periods(series, frequency, cut) {
    const result = new Map();
    const daily = series.daily || [];
    const legacy = frequency === "daily" ? [] : series.base?.[frequency] || [];
    const firstDaily = daily[0]?.[0];
    const firstBucket = firstDaily ? bucket(firstDaily, frequency) : null;
    for (const [day, value] of legacy) {
      const key = bucket(day, frequency, true);
      if (day <= cut && (!firstBucket || key < firstBucket)) {
        result.set(key, { day, value, archive: true });
      }
    }
    for (const [day, value] of daily) {
      if (day > cut) break;
      result.set(bucket(day, frequency), { day, value, archive: false });
    }
    return new Map([...result].sort(([a], [b]) => a.localeCompare(b)));
  }

  function previous(key, frequency) {
    return frequency === "weekly" ? E.shift(key, -7) : E.month(key, -1) + "-01";
  }

  function tableSeries(series, frequency, cut) {
    const observations = periods(series, frequency, cut);
    const returns = new Map();
    let prior;
    for (const [key, value] of observations) {
      const priorValue = frequency === "daily" ? prior : observations.get(previous(key, frequency));
      const adjacent = priorValue && (frequency !== "daily" || Date.parse(value.day) - Date.parse(priorValue.day) <= 7 * stepMs);
      const noBreak = adjacent && !series.breaks?.some(day => day > priorValue.day && day <= value.day);
      if (noBreak && E.good(priorValue.value) && E.good(value.value)) {
        returns.set(key, { ...value, value: value.value / priorValue.value - 1, previous: priorValue.day,
          archive: value.archive || priorValue.archive });
      }
      prior = value;
    }
    return { observations, returns };
  }

  function columns(frequency, start, end, tables) {
    if (frequency === "daily") {
      return [...new Set(tables.flatMap(t => [...t.observations.keys()].filter(key => key >= start && key <= end)))].sort();
    }
    const through = bucket(end, frequency);
    const keys = [];
    for (let key = bucket(start, frequency); key <= through;
      key = frequency === "weekly" ? E.shift(key, 7) : E.month(key, 1) + "-01") {
      keys.push(key);
    }
    return keys;
  }

  function separator(key, frequency) {
    return frequency === "monthly" ? key.slice(0, 4) + (Number(key.slice(5, 7)) <= 6 ? "-01" : "-07") : key.slice(0, 7);
  }

  function compare(series, start, end) {
    const closes = periods(series, "weekly", end);
    // The last real close in the first calendar week sets the base. A later IPO
    // never silently starts at 100 on a different date.
    const first = bucket(start, "weekly");
    const origin = closes.get(first);
    if (!origin || origin.day < start || !E.good(origin.value)) {
      return { reason: series.reason || "No close in the starting week" };
    }
    const through = series.breaks?.find(date => date > origin.day && date <= end);
    const points = [];
    for (const [key, mark] of closes) {
      if (key < first || (through && mark.day >= through)) continue;
      if (E.good(mark.value)) points.push({ ...mark, key, level: mark.value / origin.value - 1 });
    }
    return points.length < 2 ? { reason: series.reason || "Fewer than two available weekly closes" }
      : { points, reason: through ? "History stops before a possible share-basis break" : "" };
  }

  function benchmarkAssets(peers) {
    const existing = new Map(peers.map(peer => [peer.symbol, peer]));
    const assets = E.roster.map(symbol => existing.get(symbol) || {
      symbol, ticker: symbol, currency: benchmarkCurrency[symbol] || "USD", kind: "equity",
    });
    for (const symbol of E.indices.slice(0, 3)) {
      assets.push({ symbol, ticker: shortIndex[symbol], currency: benchmarkCurrency[symbol] || "USD", kind: "index" });
    }
    for (const symbol of E.groups[0].members) assets.push({ symbol, ticker: symbol, currency: "USD", kind: "bond" });
    return assets;
  }

  function extraRates(daily, rates) {
    for (const [symbol, id, code, flip] of [
      ["EUR/USD", "DEXUSEU", "EUR", true], ["USD/HKD", "DEXHKUS", "HKD", false],
    ]) {
      const item = daily?.series?.find(entry => entry.id === symbol && entry.provider_series === id
        && entry.unit === (flip ? "USD per " + code : code + " per USD") && entry.frequency === "daily");
      const values = new Map((item?.points || []).filter(([d, v]) => E.dateOK(d) && E.good(v))
        .map(([d, v]) => [d, flip ? 1 / v : v]));
      rates[code] = { values, latest: [...values.keys()].at(-1) };
    }
    return rates;
  }

  function usd(series, currency, rates) {
    if (currency === "USD") return series;
    // Workbook period labels are not treated as actual same-date FX fixes.
    const daily = series.daily.map(([day, value]) => {
      const rate = rates[currency]?.values.get(day);
      return [day, E.good(rate) ? value / rate : null];
    });
    return { ...series, daily, base: null,
      reason: rates[currency]?.values.size ? series.reason : "No verified " + currency + "/USD fixes" };
  }

  function create() {
    const market = root.MarketPrices;
    const cache = new Map();
    let feedVersion, adjustments, treasuries, fx;
    function resource(path) {
      return (globalThis.MarketData?.request||fetch)(path, { signal: AbortSignal.timeout(18000) })
        .then(response => response.ok ? response.json() : null).catch(() => null);
    }
    async function raw(symbol) {
      const version = market.version().split("|").slice(0, 2).join("|");
      if (feedVersion !== version) {
        cache.clear();
        feedVersion = version;
      }
      if (!cache.has(symbol)) {
        const request = market.series(symbol).catch(() => {
          if (cache.get(symbol) === request) cache.delete(symbol);
          return null;
        });
        cache.set(symbol, request);
      }
      return cache.get(symbol);
    }
    async function load(asset, basis) {
      const { symbol, currency, kind } = asset;
      const empty = reason => ({ daily: [], reason, name: asset.name || asset.ticker });
      if (kind === "bond") {
        treasuries ??= root.CrossAssetTreasuries.load().catch(() => null);
        const bond = (await treasuries)?.observed.find(row => row.ticker === symbol);
        const marks = basis === "total" ? bond?.series : bond?.priceSeries;
        return marks?.length ? { daily: marks.map(({ date, value }) => [date, value]), name: bond.name, source: bond.url }
          : empty(bond?.reason || "No comparable Treasury marks");
      }
      const alias = kind === "index" && basis === "total" ? adjustedIndex[symbol] : symbol;
      if (!alias) return empty("A published total-return index is unavailable");
      const rawData = await raw(alias);
      const accepted = E.listing(alias, rawData, {}, "9999-12-31", { currency, local: true });
      if (!accepted.values.size) return empty(accepted.reason);
      const eligible = values => [...values].filter(([day]) => !accepted.review || day < accepted.review);
      const info = { name: asset.name || accepted.name, source: accepted.url, breaks: accepted.breaks };
      if (basis === "price" || kind === "index") return { ...info, daily: eligible(accepted.values), base: rawData.base };
      adjustments ??= Promise.all([resource("data/nvda-peer-adjustments.json?v=20261222"), resource("data/cross-asset-adjustments.json?v=2")]);
      const [peer, archive] = await adjustments;
      const adjusted = E.adjusted(accepted, peer?.series?.[symbol] ? peer : archive, accepted.latest);
      return { ...info, daily: eligible(adjusted.values), reason: adjusted.reason,
        source: adjusted.url || info.source };
    }
    function rates() {
      fx ??= Promise.all([resource("data/fred-daily.json"), resource("data/fred-weekly-fx.json")])
        .then(([daily, weekly]) => extraRates(daily, E.rates(daily, weekly)));
      return fx;
    }
    return { load, rates };
  }

  const api = { create, formats, rangeStart, bucket, tableSeries, periods, columns, separator, compare, usd, benchmarkAssets };
  root.NvdaPeerReturnsData = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window === "undefined" ? globalThis : window);
