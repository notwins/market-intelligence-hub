/* The page and daily PDF use the same unrounded comparisons and exact dates. */
(function (root) {
  'use strict';
  const E = root.CrossAssetEngine;
  const valid = Number.isFinite;

  // Give equal observations one midrank. Small groups never mark both ends on one cell.
  function ranks(values) {
    const sorted = values.filter(valid).sort((a, b) => a - b);
    const total = sorted.length, limit = Math.min(3, Math.floor(total / 2));
    const result = new Map();
    for (let i = 0; i < total;) {
      const value = sorted[i];
      let end = i + 1;
      while (end < total && sorted[end] === value) end++;
      const above = total - end;
      const position = (i - above) / Math.max(1, total - 1);
      const mark = i < limit && position < 0 ? -1 : above < limit && position > 0 ? 1 : 0;
      const anchor = position < 0 ? [232, 140, 69] : [85, 136, 204];
      const weight = Math.max(mark ? .25 : 0, Math.abs(position) * .38);
      const rgb = [240, 245, 246].map((c, k) => Math.round(c + (anchor[k] - c) * weight));
      result.set(value, { mark, rgb: rgb.join(','), rank: above + 1, total });
      i = end;
    }
    return result;
  }

  function heat(rows, fields, cohort = () => '') {
    const groups = new Map();
    const key = (row, field) => field + '|' + cohort(row, field);
    for (const row of rows) for (const field of fields) {
      const id = key(row, field);
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(row[field]);
    }
    for (const [id, values] of groups) groups.set(id, ranks(values));
    return (row, field) => groups.get(key(row, field))?.get(row[field]);
  }

  function paint(style, content) {
    if (!style) return content;
    const { mark, rgb, rank, total } = style;
    const end = mark > 0 ? 'top' : mark < 0 ? 'bottom' : 'middle';
    const marker = mark ? '<span class="ca-mark" aria-hidden="true">' + (mark > 0 ? '▲' : '▼') + '</span>' : '';
    const title = (mark ? (mark > 0 ? 'Top 3' : 'Bottom 3') + ' · ' : '') + 'Rank ' + rank + ' of ' + total;
    return '<span class="ca-heat" data-heat="' + end + '" style="--ca-fill:rgb(' + rgb + ')" title="' + title + '">'
      + marker + '<span>' + content + '</span><span class="ca-sr"> ' + title + '</span></span>';
  }

  function ratio(n, d) {
    return valid(n) && E.good(d) ? n / d : null;
  }
  function business(f, v) {
    const cap = E.dateOK(v?.ratioDate) && E.good(v.cap) ? v.cap : null;
    const canUseSales = E.dateOK(f?.balanceDate) && f.balanceDate <= v?.ratioDate;
    return {
      cap, salesMultiple: canUseSales ? ratio(cap, f.revenue) : null,
      margin: ratio(f?.income, f?.revenue), liabilitiesRatio: ratio(f?.liabilities, f?.assets),
      earningsYield: ratio(1, v?.trailingPE),
    };
  }

  function priceWindows(list, session) {
    const benchmark = list.find(row => row.ticker === '^GSPC');
    const cut = benchmark?.values.has(benchmark.latest) && !benchmark.reason ? benchmark.latest : session;
    const dates = E.boundaries(cut);
    const year = dates.filter(d => d >= (+cut.slice(0, 4) - 1) + '-12-01');
    const full = dates.filter(d => d === E.end(E.month(d)));
    const base = benchmark && E.change(benchmark, year, 'price');
    return { cut, dates, year, full, base };
  }

  function returns(row, windows) {
    const { dates, year, full, base } = windows;
    const completed = n => full.length > n ? E.change(row, full.slice(-n - 1), 'price') : null;
    const ytd = E.change(row, year, 'price');
    const risk = E.volatility(row, dates, 'price', false);
    return {
      mtd: E.change(row, dates.slice(-2), 'price'), ytd,
      m3: completed(3), m6: completed(6), m12: completed(12),
      excess: valid(ytd) && valid(base) ? ytd - base : null,
      vol: risk.value, months: risk.n,
    };
  }

  const api = { ranks, heat, paint, business, priceWindows, returns };
  root.CrossAssetGrid = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
