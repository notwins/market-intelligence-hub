(() => {
  "use strict";
  const root = document.getElementById("g9-valuation");
  if (!root || !window.NvidiaPriceScenarios) return;
  // Dated Group 09 brief. Market values and prices are paired at 25 Nov.
  // Trailing USD Bil from financials.json (2026-11-27-r2), as cited in the brief.
  const snapshot = [
    ["NVDA", "NVIDIA",   9.31, 150.49, 149.30, 3598.13007, 361.807, 226.256, "2026-10-25"],
    ["ARM",  "Arm",      0.88, 171.55, 161.50999, 172.81569, 5.464, 0.936, "2026-09-30"],
    ["QCOM", "Qualcomm", 12.7, 179.27, 168.66, 180.4662, 43.120, 13.628, "2026-09-27"],
    ["AAPL", "Apple",    8.98, 358.54, 355.57999, 5167.35308, 478.834, 132.175, "2026-09-26"],
  ];
  const status = root.querySelector("#g9-price-status");
  const view = window.NvidiaPriceScenarios.mount(root, company => {
    const img = new Image(24, 24);
    img.alt = "";
    img.src = "assets/company-logos/" + company.ticker + ".webp";
    img.onerror = () => img.remove();
    return img;
  });
  function display() {
    let count = 0;
    const rows = snapshot.map(([ticker, name, eps, fallback, basis, cap, revenue, income, end]) => {
      const quote = window.MarketPrices?.rawQuote(ticker);
      const fresh = Number.isFinite(quote?.close) && quote.close > 0 && /^\d{4}-\d{2}-\d{2}$/.test(quote.date)
        && window.MarketPrices.resolve(ticker)?.currency === "USD" && quote.date >= "2026-11-27";
      if (fresh) count++;
      const price = fresh ? quote.close : fallback;
      const date = fresh ? quote.date : "2026-11-27";
      const stale = Date.now() - Date.parse(date + "T23:59:59Z") > 4 * 864e5;
      return { company: { ticker, name, quoteCurrency: "USD" }, price, date, stale, archived: !fresh,
        eps, cap: cap * price / basis, revenue, income, end };
    });
    view.setRows(rows);
    status.textContent = count === 4 ? "Four validated daily closes loaded."
      : count + " of 4 daily closes available. Other prices use the archived 27 Nov 2026 close.";
  }
  async function load(force = false) {
    status.textContent = "Checking daily closes…";
    try { await window.MarketPrices?.refresh(force); } catch { /* Keep the dated fallback. */ }
    display();
  }
  root.querySelector("#g9-refresh").onclick = () => load(true);
  document.addEventListener("market-prices-updated", display);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
  window.setInterval(() => { if (!document.hidden) load(); }, 300000);
  display();
  load(true);
})();
