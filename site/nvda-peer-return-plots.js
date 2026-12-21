(() => {
  "use strict";

  const E = window.CrossAssetEngine;
  const data = window.NvdaPeerReturnsData;
  const heat = window.NvdaChartOverlay;
  const fmt = (value, digits = 2) => value.toLocaleString("en-US", { maximumFractionDigits: digits });
  const percent = (value, digits = 2) => (value > 0 ? "+" : "") + fmt(value * 100, digits) + "%";
  const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
  const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
  const day = value => dateFormat.format(new Date(value + "T12:00:00Z"));
  const month = value => monthFormat.format(new Date(value + "T12:00:00Z"));
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const axisLine = (x1, y1, x2, y2, attrs = "") =>
    '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" ' + attrs + '/>';
  const text = (x, y, value, attrs = "") => '<text x="' + x + '" y="' + y + '" ' + attrs + '>' + esc(value) + '</text>';
  const proportion = (d, start, end) => (Date.parse(d) - Date.parse(start)) / (Date.parse(end) - Date.parse(start) || 86400000);
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
  const color = i => ["#315e9a", "#a45922", "#0a7b72", "#762db8", "#ad2f45", "#50632b", "#567483", "#804867",
    "#2497a0", "#8d5c1b", "#5b69a6", "#397755"][i % 12];

  function mini(points, start, end, low, high, breaks = []) {
    const left = 46, right = 324, top = 12, bottom = 89;
    const px = date => left + proportion(date, start, end) * (right - left);
    const spread = high - low || high * .02;
    const py = value => bottom - (value - low + spread * .1) / (spread * 1.2) * (bottom - top);
    const blocked = new Set(breaks);
    const path = points.map(([date, value], i) => (i && !blocked.has(date) && Date.parse(date) - Date.parse(points[i - 1][0]) <= 9 * 86400000 ? "L" : "M")
      + px(date).toFixed(2) + "," + py(value).toFixed(2)).join(" ");
    const [lastDate, close] = points.at(-1);
    const ticks = [low, high].map(value => axisLine(left, py(value), right, py(value), 'class="grid"')
      + text(left - 6, py(value) + 3, fmt(value, value < 50 ? 1 : 0), 'text-anchor="end"')).join("");
    return '<svg viewBox="0 0 340 114" role="img" aria-label="' + esc("Closing prices from " + day(start) + " to " + day(end)) + '">'
      + ticks + axisLine(left, bottom, right, bottom, 'class="grid"') + axisLine(right, top, right, bottom, 'class="grid"')
      + '<path class="mini-line" d="' + path + '"/>'
      + '<circle cx="' + px(lastDate) + '" cy="' + py(close) + '" r="3" fill="'
      + (heat.priceHeat(close, low, high) || "#315e9a") + '"/>'
      + text(left, bottom + 17, month(start)) + text(right, bottom + 17, month(end), 'text-anchor="end"')
      + '</svg>';
  }

  function performance(host, lines, start, end, logo) {
    const first = data.bucket(start, "weekly"), last = data.bucket(end, "weekly");
    const width = 1040, left = 72, right = 815, top = 23, step = 26;
    const height = Math.max(355, lines.length * step + 80), bottom = height - 44;
    const lo = Math.min(0, ...lines.flatMap(line => line.points.map(p => p.level)));
    const hi = Math.max(0, ...lines.flatMap(line => line.points.map(p => p.level)));
    const target = (hi - lo || .01) / 5;
    const order = 10 ** Math.floor(Math.log10(target));
    const interval = [1, 2, 2.5, 5, 10].find(v => v * order >= target) * order;
    const floor = Math.max(-1, Math.floor(lo / interval) * interval);
    const ceiling = Math.max(floor + interval, Math.ceil(hi / interval) * interval);
    const px = key => left + proportion(key, first, last) * (right - left);
    const py = value => bottom - (value - floor) / (ceiling - floor) * (bottom - top);
    const middle = Array.from({ length: Math.round(ceiling / interval) - Math.ceil(floor / interval) + 1 },
      (_, i) => (Math.ceil(floor / interval) + i) * interval);
    const ticks = floor < middle[0] ? [floor, ...middle] : middle;
    const horizontal = ticks.map(value => axisLine(left, py(value), right, py(value), 'class="grid"')
      + text(left - 8, py(value) + 4, percent(value, hi - lo < .1 ? 1 : 0), 'text-anchor="end"')).join("");
    const keys = [];
    for (let key = first; key <= last; key = E.shift(key, 7)) keys.push(key);
    const every = Math.max(1, Math.ceil(keys.length / 6));
    const labels = keys.filter((key, i) => key === first || key === last || (i % every === 0 && keys.length - i > every / 2));
    const vertical = labels.map(key => axisLine(px(key), top, px(key), bottom, 'class="grid"')
      + text(px(key), bottom + 25, month(key), 'text-anchor="middle"')).join("");
    const paths = lines.map((line, i) => {
      const path = line.points.map((point, j) => (j && E.shift(line.points[j - 1].key, 7) === point.key ? "L" : "M")
        + px(point.key).toFixed(2) + "," + py(point.level).toFixed(2)).join(" ");
      const dash = ["none", "6 3", "2 3", "8 3 2 3", "12 3"][Math.floor(i / 12) % 5];
      return '<g data-return-line="' + i + '"><path d="' + path + '" class="performance-line" stroke="' + color(i)
        + '" stroke-dasharray="' + dash + '"><title>' + esc(line.asset.name || line.asset.ticker) + '</title></path></g>';
    }).join("");
    const ends = lines.map((line, i) => ({ line, i, point: line.points.at(-1) }))
      .sort((a, b) => b.point.level - a.point.level);
    let lastY = top - step;
    const endLabels = ends.map(({ line, i, point }, rank) => {
      const y = py(point.level);
      const labelY = lastY = Math.max(lastY + step, Math.min(y, bottom - 3 - (ends.length - 1 - rank) * step));
      const endX = px(point.key), labelX = right + 18;
      const tone = color(i), asset = line.asset, image = logo(asset).src;
      const badge = image
        ? '<image href="' + esc(image) + '" width="20" height="20" x="' + (labelX + 1) + '" y="' + (labelY - 10)
          + '" preserveAspectRatio="xMidYMid meet" data-end-logo="' + esc(asset.symbol) + '"/>'
        : text(labelX + 11, labelY + 3, asset.kind === "bond" ? "T" : "·", 'text-anchor="middle" font-weight="700"');
      return '<g class="line-end" tabindex="0" data-return-line="' + i + '" aria-label="' + esc(asset.ticker + " "
        + percent(point.level) + " on " + day(point.day)) + '"><title>'
        + esc(asset.ticker + " · " + day(line.points[0].day) + " – " + day(point.day) + " · " + percent(point.level)) + '</title>'
        + '<path d="M' + endX + ',' + y + ' L' + (labelX - 6) + ',' + labelY + '" stroke="' + tone + '" fill="none" opacity=".55"/>'
        + '<circle cx="' + endX + '" cy="' + y + '" r="3.2" fill="' + tone + '"/>'
        + '<rect x="' + labelX + '" y="' + (labelY - 11) + '" width="22" height="22" rx="4" fill="#fff" stroke="#d6e0df"/>'
        + badge + text(labelX + 28, labelY + 4, asset.ticker, 'font-weight="700"')
        + text(width - 13, labelY + 4, percent(point.level), 'text-anchor="end" font-weight="700" fill="' + tone + '"')
        + '</g>';
    }).join("");
    host.innerHTML = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="Cumulative percentage change by listing">'
      + horizontal + vertical + axisLine(left, py(0), right, py(0), 'class="zero"') + paths + endLabels
      + axisLine(right, top, right, bottom, 'class="inspect" data-return-cursor aria-hidden="true"') + '</svg>';
    const svg = host.firstElementChild;
    function inspect(key) {
      const cursor = svg.querySelector("[data-return-cursor]");
      cursor.setAttribute("x1", px(key));
      cursor.setAttribute("x2", px(key));
    }
    function index(clientX) {
      const rect = svg.getBoundingClientRect();
      const rel = ((clientX - rect.left) * width / rect.width - left) / (right - left);
      return clamp(Math.round(rel * (keys.length - 1)), 0, keys.length - 1);
    }
    return { keys, inspect, index, colors: lines.map((_, i) => color(i)) };
  }

  window.NvdaPeerReturnPlots = { mini, performance, fmt, percent, day, month, esc };
})();
