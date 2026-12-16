(() => {
  "use strict";

  const dateFormat = new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
  const priceFormat = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });

  function date(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "") || !Number.isFinite(Date.parse(value))) return "Date unavailable";
    const time = document.createElement("time");
    time.dateTime = value;
    time.textContent = dateFormat.format(new Date(value));
    return time;
  }

  function price(quotes = []) {
    const stamp = document.querySelector("[data-history-price]");
    if (!stamp) return;
    stamp.replaceChildren();
    for (const { ticker, value, day, unit = "US$", basis = "close" } of quotes) {
      if (!Number.isFinite(value) || value <= 0) continue;
      if (stamp.hasChildNodes()) stamp.append(" / ");
      stamp.append(`${ticker} ${unit}${priceFormat.format(value)} ${basis}`);
      if (day) stamp.append(" · ", date(day));
    }
    if (!stamp.hasChildNodes()) stamp.textContent = "Unavailable";
  }

  function filing({ form, end, filed, url } = {}) {
    const stamp = document.querySelector("[data-history-filing]");
    if (!stamp) return;
    if (!form) {
      stamp.textContent = "Unavailable";
      return;
    }

    const source = document.createElement("a");
    if (/^https:\/\//i.test(url ?? "")) source.href = url;
    source.textContent = form;
    const disclosed = /release/i.test(form) ? "released " : "filed ";
    stamp.replaceChildren(source, " · period ended ", date(end), ` · ${disclosed}`, date(filed));
  }

  function unavailable(...fields) {
    for (const field of fields) {
      const stamp = document.querySelector(`[data-history-${field}]`);
      if (stamp?.textContent === "Loading…") stamp.textContent = "Unavailable";
    }
  }

  window.ShareHistoryStamps = { price, filing, unavailable };
})();
