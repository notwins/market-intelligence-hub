"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const model = require("../site/nvda-valuation.js").NvidiaValuation;

let listing = { ticker: "NVDA", currency: "USD", basis: "source_close_not_total_return" };
let quote = { close: 125, date: "2026-01-20", status: "provider_checked" };
const window = { NvidiaValuation: model, MarketPrices: { resolve: () => listing, rawQuote: () => quote } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../site/nvda-peer-financials.js"), "utf8"), {
  window, URL, document: { currentScript: { src: "https://example.test/nvda-peer-financials.js" } },
  Date: class extends Date { static now() { return Date.parse("2026-01-21T12:00Z"); } },
});
const source = window.NvdaPeerFinancials;
const company = { ticker: "NVDA", symbol: "NVDA", currency: "USD", quoteCurrency: "USD" };
const market = { months: { "2025-12": {
  "Close As Traded": [100], "Split-adjusted Close": [100], "Close Date": ["2025-12-31"],
  "Estimated or Observed Market Cap USD bn": [80], "P/E TTM x": [15], "P/B Latest Filed x": [4],
  "Cash Dividend Yield TTM %": [1], "TTM Net Income Period End": ["2025-09-30"],
  "Book Equity Period End": ["2025-09-30"], "BOS Price": [120], "BOS Quote Date": ["2025-12-18"],
  "BOS Consensus Forward P/E x": [12],
} } };
const quarter = (start, end, filed, earnings, book) => ({
  "Period starting (filing date range or inferred)": [start], "Period ending": [end], "Filing or release date": [filed],
  "Income statement / Net income to parent (million in reporting currency)": [earnings],
  "Balance sheet / Parent shareholders' equity (million in reporting currency)": [book],
});
const financial = { companies: [company], periods: {
  "Quarterly 2025-Q1": quarter("2025-01-01", "2025-03-31", "2025-04-15", 1000, 20000),
  "Quarterly 2025-Q2": quarter("2025-04-01", "2025-06-30", "2025-07-15", 1000, 20000),
  "Quarterly 2025-Q3": quarter("2025-07-01", "2025-09-30", "2025-10-15", 1000, 20000),
  "Quarterly 2025-Q4": quarter("2025-10-01", "2025-12-31", "2026-01-15", 2000, 40000),
} };
const month = market.months["2025-12"];
const latest = () => source.dailyValuation(financial, month, 0);
const table = period => source.tableRows(financial, market, ["2025-12"], "Quarterly 2025-Q4", period, "YoY")[0];

const daily = latest();
assert.equal(daily.price, 125);
assert.equal(daily.values.cap, 100);
assert.equal(daily.values.pe, 20);
assert.equal(daily.values.pb, 2.5);
assert.equal(daily.values.div, 0.8);
assert.equal(daily.values.forwardPE, 12.5);
assert.equal(table("daily").pe, daily.values.pe);
assert.equal(table("2025-12").pe, 15);
assert.equal(table("2025-12").price, 100);

quote = { ...quote, date: "2026-01-10", status: "provider_lag" };
assert.equal(latest().values.pe, 18.75);
assert.ok(latest().retained);
quote = { ...quote, date: "2026-02-01" };
assert.ok(latest().archived);
quote = { ...quote, date: "2026-01-20" };
listing = { ...listing, currency: "EUR" };
assert.ok(latest().archived);
listing = { ...listing, currency: "USD" };
quote = null;
assert.equal(latest().date, "2025-12-31");
assert.equal(latest().values.pe, 15);
console.log("PASS NVIDIA daily repricing, as-of filing basis, exact listing, retained feed and dated archive");
