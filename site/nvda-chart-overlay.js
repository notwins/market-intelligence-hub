/* Dated results and valuation annotations shared by the price charts. */
(function (root) {
  "use strict";

  const number = (value, digits, fixed = false) => Number.isFinite(value)
    ? value.toLocaleString("en-US", {
        maximumFractionDigits: digits,
        minimumFractionDigits: fixed ? digits : 0,
      })
    : "—";
  const dateFormat = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", year: "2-digit", timeZone: "UTC",
  });
  const date = value => dateFormat.formatToParts(new Date(value + "T12:00:00Z"))
    .filter(part => part.type !== "literal").map(part => part.value.slice(0, 3)).join("-");
  const escape = value => String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const clamp = value => Math.max(0, Math.min(1, value));

  function ramp(value, colors) {
    if (!Number.isFinite(value)) return "";
    const offset = clamp(value) * (colors.length - 1);
    const first = Math.min(colors.length - 2, Math.floor(offset));
    const rgb = colors[first].map((channel, i) =>
      Math.round(channel + (offset - first) * (colors[first + 1][i] - channel)));
    return "rgb(" + rgb.join(", ") + ")";
  }

  const priceColors = [[152, 35, 48], [81, 83, 72], [15, 99, 72]];
  const peColors = [[15, 99, 72], [140, 77, 22], [150, 23, 39]];
  const priceHeat = (value, low, high) =>
    ramp(high > low ? (value - low) / (high - low) : NaN, priceColors);
  const changeHeat = change => ramp(.5 + change * 2, priceColors);
  const peHeat = value => value > 0
    ? ramp(Math.log1p(value / 4) / Math.log1p(225 / 4), peColors) : "";

  const fields = {
    eps: ["Diluted EPS", value => number(value, 2, true)],
    close: ["Close", (value, row, currency) => number(value, currency === "KRW" ? 0 : 1, true)],
    pe: ["P/E (TTM)", (value, row) => value > 0 ? number(value, 1, true) + "×" : row.nm ? "N/M" : "—"],
    forward: ["Fwd P/E", value => value > 0 ? number(value, 1, true) + "×" : "—"],
    revenue: ["Revenue · USD bn", value => number(value, 2)],
    income: ["Net income · USD bn", value => number(value, 2)],
  };

  function fill(key, value, { low, high }) {
    if (!Number.isFinite(value)) return "";
    if (key === "close") return priceHeat(value, low, high);
    return key === "pe" || key === "forward" ? peHeat(value) : "";
  }

  function height(overlay) {
    return overlay?.rows.length ? 22 + overlay.keys.length * 15 + 5 : 0;
  }

  function svg(overlay, { left, right, top, low, high, currency }) {
    if (!height(overlay)) return "";
    const { rows, keys, label } = overlay;
    const nameWidth = 150, rowHeight = 15;
    const column = (right - left - nameWidth) / rows.length;
    const field = (x, y, text, options = "") =>
      '<text x="' + x + '" y="' + y + '" ' + options + '>' + escape(text) + '</text>';
    const border = '<rect x="' + left + '" y="' + top + '" width="' + (right - left)
      + '" height="' + height(overlay) + '" rx="4" fill="#fffefa" stroke="#cad8d9"/>';
    let body = border;
    for (const [i, key] of ["date", ...keys].entries()) {
      const topRow = top + 4 + i * rowHeight;
      const baseline = topRow + 11;
      if (i % 2 === 0) {
        body += '<rect x="' + (left + 3) + '" y="' + topRow + '" width="' + (right - left - 6)
          + '" height="' + rowHeight + '" fill="#eef3f5"/>';
      }
      body += field(left + 8, baseline, key === "date" ? label : fields[key][0], 'font-weight="700" fill="#425563"');
      for (const [j, row] of rows.entries()) {
        const value = key === "date" ? date(row.date) : fields[key][1](row[key], row, currency);
        const color = fill(key, row[key], { low, high });
        const attrs = 'text-anchor="end"' + (color ? ' font-weight="700" fill="' + color + '"' : "");
        body += field(left + nameWidth + (j + 1) * column - 10, baseline, value, attrs);
      }
    }
    return '<g data-nvs-overlay aria-hidden="true" font-size="11.5" font-variant-numeric="tabular-nums">' + body + '</g>';
  }

  function markers(overlay, { x, y, top, bottom, currency, low, high }) {
    if (!height(overlay)) return "";
    return overlay.rows.map(row => {
      const px = x(row.date).toFixed(2);
      const label = [date(row.date), row.kind || overlay.label,
        ...overlay.keys.map(key => fields[key][0] + " " + fields[key][1](row[key], row, currency))].join(" · ");
      const dot = Number.isFinite(row.close)
        ? '<circle cx="' + px + '" cy="' + y(row.close).toFixed(2) + '" r="4.1" fill="'
          + (priceHeat(row.close, low, high) || "#365e76") + '" stroke="#fffefa" stroke-width="1.2"/>'
        : "";
      return '<g data-nvs-marker="' + escape(row.date) + '"><title>' + escape(label) + '</title><line x1="' + px
        + '" x2="' + px + '" y1="' + top + '" y2="' + bottom
        + '" stroke="#577b90" stroke-opacity=".6" stroke-dasharray="2 4"/>'
        + '<path d="M' + (Number(px) - 3) + ' ' + (top - 5) + 'h6l-3 4z" fill="#365e76"/>' + dot + '</g>';
    }).join("");
  }

  function sourceLink(value) {
    if (/^\d{10}-\d{2}-\d{6}$/.test(value || "")) {
      return "https://www.sec.gov/Archives/edgar/data/" + Number(value.slice(0, 10))
        + "/" + value.replaceAll("-", "") + "/" + value + "-index.htm";
    }
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  }

  function recordsTable(overlay, { currency, low, high }) {
    if (!height(overlay)) return "";
    const { rows, keys, label } = overlay;
    const heads = keys.map(key => '<th scope="col">' + escape(fields[key][0]) + '</th>').join("");
    const body = rows.map(row => {
      const link = sourceLink(row.source);
      const day = escape(date(row.date));
      const dateCell = link ? '<a href="' + escape(link) + '" target="_blank" rel="noopener">' + day + '</a>' : day;
      const cells = keys.map(key => {
        const color = fill(key, row[key], { low, high });
        const title = key === "forward" && row.forwardReason ? ' title="' + escape(row.forwardReason) + '"' : "";
        return '<td' + title + '><span' + (color ? ' style="color:' + color + '"' : "") + '>'
          + escape(fields[key][1](row[key], row, currency)) + '</span></td>';
      }).join("");
      return '<tr><th scope="row">' + dateCell + '</th><td>' + escape(row.kind || label) + '</td>' + cells + '</tr>';
    }).join("");
    return '<div class="nvs-records" role="region" aria-label="Historical chart data" tabindex="0"><table>'
      + '<caption>Share prices and EPS in ' + escape(currency) + '</caption>'
      + '<thead><tr><th scope="col">Date</th><th scope="col">Observation</th>' + heads + '</tr></thead>'
      + '<tbody>' + body + '</tbody></table></div>';
  }

  function results(events, daily, estimates, cutoff, end) {
    const rows = root.SIEarnings.rows(events, daily, estimates)
      .filter(row => row.date >= cutoff && row.date <= end).slice(-8);
    return { label: "Results", keys: ["eps", "close", "pe", "forward"], rows };
  }

  const api = { priceHeat, changeHeat, peHeat, height, svg, markers, recordsTable, results };
  root.NvdaChartOverlay = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window === "undefined" ? globalThis : window);
