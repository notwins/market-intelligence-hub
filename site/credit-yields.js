'use strict';
const tenors = [...Array.from({ length: 15 }, (_, i) => i + 1), 20, 25, 30, 40, 50];
const benchmarks = { USD: 'UST', SGD: 'SIGB' };
const overlays = { USD: ['Large companies', 'Other companies', 'Banks'], SGD: ['Banks', 'REITs', 'Perpetuals'] };
const seriesColors = ['#15374e', '#175cbb', '#00795f', '#ac490b'];
const linePatterns = [[], [10, 4], [2.7, 4], [10, 4, 2.7, 4]];
const yieldEdges = { USD: [3, 4, 5, 5.5, 6, 7], SGD: [2, 2.25, 2.5, 3, 3.5, 4.5] };
const yieldTints = ['#eee3fa', '#e1edfc', '#d9f0f5', '#d8f0e3', '#faebc4', '#f9d5b8', '#f3c5d3'];
const yieldInks = ['#562787', '#174d91', '#005b6f', '#075c3e', '#674600', '#8d2e00', '#8c143f'];
const spreadEdges = [-50, 0, 1, 50, 100, 200];
const spreadTints = ['#bfd7fa', '#e2edfe', '#ebeef0', '#ddf2eb', '#fae9c0', '#fbd5b8', '#f3c4d2'];
const spreadInks = ['#173e78', '#214f8a', '#303940', '#075746', '#654300', '#842e0b', '#84163f'];

// Quoted half increments are rounded away from zero for display only.
function fixed(value, decimals) {
  const unit = 10 ** decimals;
  const rounded = Math.round(Number((Math.abs(value) * unit).toFixed(9)));
  return ((value < 0 ? -rounded : rounded) / unit).toFixed(decimals);
}
function displayYield(rate, currency = 'USD', spread = false) {
  const digits = fixed(rate, spread ? 0 : 2);
  const text = spread && Number(digits) > 0 ? '+' + digits : digits;
  const edge = (spread ? spreadEdges : yieldEdges[currency]).filter(n => Number(text) >= n).length;
  return { text, colour: (spread ? spreadInks : yieldInks)[edge], tint: (spread ? spreadTints : yieldTints)[edge] };
}

// The wider comparison feed can cover issuers outside the curated groups.
// Include only same-file, same-close issues and keep them out of the curves.
function includeAdditional(data, today) {
  const groups = {}, names = { ...data.names };
  const current = { ...data.feeds }, previous = { ...data.priorBonds?.feeds };
  for (const currency of ['USD', 'SGD']) {
    groups[currency] = [...data.groups[currency]];
    for (const perp of [false, true]) {
      const assigned = new Set(data.groups[currency]
        .filter(([label]) => /perpetual/i.test(label) === perp).flatMap(([, tickers]) => tickers));
      function extra(feed, wider) {
        if (!feed || !wider?.rows || wider.date !== feed.date || !feed.priceDate ||
            wider.priceDate !== feed.priceDate || wider.urls?.[0] !== feed.urls?.[0] ||
            !wider.urls?.[0]?.startsWith('https://productgroup.bankofsingapore.com/fixed_income_research/Daily_Price/')) return [];
        const seen = new Set(feed.rows.map(row => row.isin));
        return wider.rows.filter(b => {
          if (b.currency !== currency || Boolean(b.perp) !== perp || assigned.has(b.ticker) ||
              !/^[A-Z0-9.\-]+$/.test(b.ticker) || !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(b.isin) ||
              !(b.end > today) || ![b.rate, b.price, b.coupon].every(Number.isFinite) || seen.has(b.isin)) return false;
          seen.add(b.isin);
          return true;
        }).map(b => ({ ...b, additional: true }));
      }
      const issues = extra(current[currency], data.companyBonds);
      if (!issues.length) continue;
      const tickers = [...new Set(issues.map(b => b.ticker))];
      groups[currency].push([perp ? 'Additional perpetuals' : 'Additional issuers', tickers]);
      for (const b of issues) names[b.ticker] ||= b.issuer || b.ticker;
      current[currency] = { ...current[currency], rows: current[currency].rows.concat(issues) };
      if (previous[currency]) {
        const older = extra(previous[currency], data.priorBonds.companyBonds).filter(b => tickers.includes(b.ticker));
        previous[currency] = { ...previous[currency], rows: previous[currency].rows.concat(older) };
      }
    }
  }
  return { ...data, names, groups, feeds: current,
    priorBonds: data.priorBonds && { ...data.priorBonds, feeds: previous } };
}

// An issuer has one vote per tenor. Quote counts must never weight the group.
function creditModel(data, currency, today) {
  const gov = benchmarks[currency], benchmark = data.feeds[gov], latest = data.feeds[currency];
  const prior = data.priorBonds?.feeds?.[currency];
  const matched = latest.priceDate && latest.priceDate === benchmark.date ? latest
    : latest.priceDate > benchmark.date && prior?.priceDate === benchmark.date && prior.date < latest.date &&
      prior.date > prior.priceDate && Date.parse(latest.date) - Date.parse(prior.date) <= 7 * 86400000 ? prior : null;
  function bucket(feed, ticker, perp) {
    const issues = new Map(), rates = new Map();
    for (const b of feed?.rows ?? []) {
      if (b.ticker !== ticker || Boolean(b.perp) !== perp || !(b.end > today) || !Number.isFinite(b.rate)) continue;
      const y = nearest(b.end, feed.date);
      if (!issues.has(y)) issues.set(y, []);
      issues.get(y).push(b);
    }
    for (const [y, rows] of issues) rates.set(y, average(rows));
    return { ticker, perp, issues, rates, feed };
  }
  const sovereign = bucket(benchmark, gov, false);
  const sections = data.groups[currency].map(([label, tickers]) => {
    const perp = /perpetual/i.test(label);
    const members = [...new Set(tickers)].map(t => bucket(latest, t, perp));
    const rates = new Map();
    for (const y of tenors) {
      const values = members.map(m => m.rates.get(y)).filter(Number.isFinite);
      if (values.length) rates.set(y, values.reduce((sum, n) => sum + n, 0) / values.length);
    }
    const spreadMembers = matched === latest ? members : members.map(m => bucket(matched, m.ticker, perp));
    return { label, perp, members, spreadMembers, rates };
  });
  const curves = [
    { label: currency === 'USD' ? 'UST' : 'SGS', basis: currency === 'USD' ? 'Ask' : 'Bid', ...sovereign },
    ...overlays[currency].map(label => {
      const group = sections.find(section => section.label === label);
      return { label, basis: group?.perp ? 'YTC' : 'YTM', members: group?.members ?? [], rates: group?.rates ?? new Map() };
    }),
  ];
  // Interpolation applies only to interior government references in the spread matrix.
  const references = new Map();
  let prev;
  for (const y of tenors) {
    if (!sovereign.rates.has(y)) continue;
    const rate = sovereign.rates.get(y);
    if (prev) {
      for (const t of tenors.filter(t => prev < t && t < y)) {
        const lower = sovereign.rates.get(prev);
        references.set(t, { rate: lower + (rate - lower) * (t - prev) / (y - prev), estimated: true });
      }
    }
    references.set(y, { rate, estimated: false });
    prev = y;
  }
  return { currency, gov, benchmark, latest, matched, sections, curves, sovereign, references };
}
function nearest(end, asOf) {
  const years = (Date.parse(end) - Date.parse(asOf)) / 31556952000;
  return tenors.reduce((a, b) => (Math.abs(b - years) < Math.abs(a - years) ? b : a));
}
function average(rows) {
  return rows.reduce((s, r) => s + r.rate, 0) / rows.length;
}
function byCoupon(a, b) {
  return a.coupon - b.coupon || a.end.localeCompare(b.end) || a.isin.localeCompare(b.isin);
}
if (typeof module !== 'undefined') module.exports = { tenors, nearest, average, byCoupon, displayYield, creditModel, fixed, includeAdditional };
else start();

function plotCurves(canvas, curves, selected) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);
  const values = curves.flatMap(c => [...c.rates.values()]);
  if (!values.length) return;
  const low = Math.min(...values), high = Math.max(...values);
  const step = [0.25, 0.5, 1, 2, 5, 10, 20, 50].find(s => s >= (high - low) / 7) ?? 100;
  const min = Math.floor(low / step) * step;
  const max = Math.max(min + step, Math.ceil(high / step) * step);
  const left = width >= 1040 ? 136 : 52;
  const top = 13, bottom = height - (width >= 1040 ? 7 : 26), right = width >= 1040 ? width : width - 8;
  const dx = (right - left) / tenors.length;
  const x = i => left + dx * (i + 0.5);
  const y = rate => bottom - (rate - min) * (bottom - top) / (max - min);
  const active = tenors.indexOf(selected);
  ctx.fillStyle = '#eaf3fc';
  ctx.fillRect(x(active) - dx / 2, 3, dx, bottom - 3);
  ctx.font = '600 12px "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let tick = min; tick <= max; tick += step) {
    ctx.fillStyle = '#4a6175';
    ctx.fillText(tick.toFixed(2) + '%', left - 5, y(tick));
    ctx.fillStyle = '#d5e0e9';
    ctx.fillRect(left, y(tick), right - left, 1);
  }
  ctx.textAlign = 'center';
  tenors.forEach((t, i) => {
    if (width >= 1040) return; // On desktop the aligned tenor header labels the chart directly.
    if (t !== selected && dx < 32 && (![1, 5, 10, 15, 30, 50].includes(t) || dx * Math.abs(i - active) < 30)) return;
    ctx.fillStyle = t === selected ? '#074f95' : '#40576d';
    ctx.fillText(t + 'Y', x(i), bottom + 15);
  });

  curves.forEach((line, n) => {
    ctx.strokeStyle = seriesColors[n];
    ctx.lineWidth = n ? 2.85 : 3.15;
    ctx.lineJoin = 'round';
    ctx.setLineDash(linePatterns[n]);
    ctx.beginPath();
    let connected = false;
    tenors.forEach((t, i) => {
      if (!line.rates.has(t)) {
        connected = false;
        return;
      }
      const py = y(line.rates.get(t));
      if (connected) ctx.lineTo(x(i), py);
      else ctx.moveTo(x(i), py);
      connected = true;
    });
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1.9;
    tenors.forEach((t, i) => {
      if (!line.rates.has(t)) return;
      const px = x(i), py = y(line.rates.get(t)), r = t === selected ? 4.6 : 3.4;
      ctx.beginPath();
      if (n === 0) ctx.arc(px, py, r, 0, Math.PI * 2);
      if (n === 1) ctx.rect(px - r, py - r, 2 * r, 2 * r);
      if (n === 2) {
        ctx.moveTo(px, py - r * 1.25);
        ctx.lineTo(px + r * 1.15, py + r);
        ctx.lineTo(px - r * 1.15, py + r);
      }
      if (n === 3) {
        ctx.moveTo(px, py - r * 1.35);
        ctx.lineTo(px + r * 1.2, py);
        ctx.lineTo(px, py + r * 1.35);
        ctx.lineTo(px - r * 1.2, py);
      }
      ctx.closePath();
      ctx.fillStyle = t === selected ? seriesColors[n] : '#fff';
      ctx.fill();
      ctx.stroke();
    });
  });
  canvas.onclick = event => {
    const index = Math.floor((event.clientX - canvas.getBoundingClientRect().left - left) / dx);
    if (tenors[index]) canvas.dispatchEvent(new CustomEvent('selecttenor', { detail: tenors[index] }));
  };
}

async function start() {
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  const coupon = (n) => Number(n.toFixed(4)) + '%';
  const date = (d) =>
    new Date(d).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const day = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
  const src = { USD: 'BOS FCY', SGD: 'BOS SGD', UST: 'WSJ · UST', SIGB: 'MAS · SGS' };
  const names = {
    UST: 'US Treasury',
    SIGB: 'Singapore Government',
    '2222.SR': 'Saudi Aramco',
    KO: 'Coca-Cola',
    GS: 'Goldman Sachs',
    PBR: 'Petrobras',
  };
  const local =
    '0883.HK 1299.HK A17U.SI ACA.PA BARC.L BNP.PA BP BUOU.SI ING J69U.SI K71U.SI M44U.SI ME8U.SI N2IU.SI PBR PFE STAN.L VOD WDS'.split(
      ' ',
    );
  const palette = {
    '#166534': ['JNJ', 'PFE', 'UST'],
    '#047857': ['U11.SI', 'SIGB'],
    '#86198F': ['KO'],
    '#0E7490': ['BABA'],
    '#92400E': ['2222.SR', 'XOM', '0883.HK', 'BHP', 'PBR'],
    '#334155': ['RELIANCE.NS'],
    '#0369A1': ['AAPL', 'GOOG', 'AMZN', 'MSFT', 'TCEHY'],
    '#1E40AF': ['HSBC', 'BNP.PA', 'BAC', 'MS', 'C', 'GS', 'JPM', 'ALV.DE'],
  };
  const tone = (t) => Object.keys(palette).find((c) => palette[c].includes(t)) || '#475569';
  const icon = t => '<img class="mc-logo" alt="" src="assets/' +
    (local.includes(t) ? 'credit' : 'company-logos') + '/' + encodeURIComponent(t) + '.webp">';
  let data;
  try {
    data = await window.MarketComparisons.load();
  } catch {
    $('curveDate').textContent = $('grids').textContent = 'Quotes unavailable. Reload the page to retry.';
    $('curvePlot').hidden = true;
    document.querySelector('#comparison .mc-status').textContent = 'Quotes unavailable. Reload the page to retry.';
    return;
  }
  window.MarketComparisons.mountCredit($('comparison'), data, window.CrossAssetEngine.roster, tenors, nearest, icon);
  const today = day();
  data = includeAdditional(data, today);
  const { feeds } = data;
  const name = (t) => names[t] || data.names[t];
  const size = (c) => (c === 'USD' ? 'USD 200,000' : 'SGD 250,000');
  const stamp = new Date(data.checked).toLocaleString('en-GB', {
    timeZone: 'Asia/Singapore',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  $('sources').innerHTML = ['UST', 'USD', 'SIGB', 'SGD']
    .map((k) => {
      const f = feeds[k],
        age = Math.floor((Date.parse(today) - Date.parse(f.date)) / 86400000);
      const note = f.retained
        ? 'Refresh failed · retained'
        : k === 'UST'
          ? f.coverage
          : k === 'SIGB'
            ? 'Closing bid'
            : f.priceDate ? 'Close · ' + date(f.priceDate) : 'File · prior close';
      return (
        '<a rel="noopener" target="_blank" href="' +
        esc(f.urls[0]) +
        '"><strong>' +
        src[k] +
        ' <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 10L10 2M3 2H10V9"/></svg></strong><b>' +
        (f.priceDate ? 'File · ' : '') + date(f.date) +
        '</b><small>' +
        esc(note) +
        (f.priceDate ? '' : ' · ' + (age < 0 ? 'Check date' : age === 0 ? 'Today' : age + 'd old')) +
        '</small></a>'
      );
    })
    .join('');
  $('method').innerHTML =
    '<b>Feed check · ' +
    stamp +
    ' SGT</b><p>BOS dates identify files. Prices are indicative previous business day closes. Bank of Singapore’s multicurrency list supplies USD and SGD issues. The BOS-hosted OCBC list adds issues confirmed as SGD by exact ISIN in Master Pivot. WSJ shows asked yields. MAS shows primary dealer closing bids. Sources can have different dates.</p>' +
    '<p>Each outstanding bond goes to the nearest displayed year from the source date, with the shorter term winning ties. The outer columns include shorter and longer terms. Cells show simple means of the quoted yields. A dash means no matching quote. Yield curves use equal weights across quoted issuers and break at missing tenors. Spread tables use a same-date government reference, interpolating only between observed tenor means. If the latest close is unmatched, the dated previous file can supply a matched comparison. Coupon bands are one percentage point wide.</p>' +
    '<p>Additional issuers come from the same dated BOS comparison file and sit outside the three group curves. Their bond names open the price source. Perpetuals use yield to next call (YTC). Calls are optional. Cashflows hold the coupon constant and assume par redemption at the call for perpetuals, or at maturity for dated bonds.</p>' +
    Object.entries(feeds)
      .map(([k, f]) =>
        f.urls
          .map(
            (u, i) =>
              '<a target="_blank" rel="noopener" href="' +
              esc(u) +
              '">' +
              src[k] +
              ' · ' +
              (k === 'SIGB' ? (i ? u.split('=').pop() : 'ISIN register') : i ? 'OCBC list' : 'Source') +
              ' <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 10L10 2M3 2H10V9"/></svg></a>',
          )
          .join(' '),
      )
      .join(' ');
  const popup = $('popup');
  $('close').onclick = () => popup.close();
  popup.onclick = (e) => {
    const r = popup.getBoundingClientRect();
    if (
      e.target === popup &&
      (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    )
      popup.close();
  };
  function open(c, k, t, y, list, f = feeds[k], spread = '') {
    const sourceOnly = f !== feeds[k] || list.some(issue => issue.additional);
    const perp = list[0].perp,
      basis = perp ? 'YTC' : k === 'UST' ? 'Asked yield' : k === 'SIGB' ? 'Bid yield' : 'YTM';
    $('kicker').textContent = c + '   /   ' + t + '   /   ' + y + 'Y ' + (perp ? 'to call' : 'to maturity');
    const mean = displayYield(average(list), c);
    $('title').innerHTML =
      (k === c ? icon(t) : '') + esc(name(t)) + ' · <b class="rate" style="--yield:' + mean.colour + '">' + mean.text + '%</b>';
    $('title').style.color = tone(t);
    $('description').textContent =
      [spread, basis, src[k], date(f.date) + (k === c ? ' file · ' + (f.priceDate ? 'close ' + date(f.priceDate) : 'prior close') : '')]
        .filter(Boolean).join(' · ');
    let last = -1,
      html =
        '<table><thead><tr><th>Bond name <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 10L10 2M3 2H10V9"/></svg></th><th>ISIN</th><th>' +
        (perp ? 'Next call' : 'Maturity') +
        '</th><th>Coupon</th><th>' +
        (k === 'SIGB' ? 'Bid' : 'Ask') +
        '</th><th>' +
        basis +
        '</th></tr></thead><tbody>';
    for (const b of list.slice().sort(byCoupon)) {
      const rate = displayYield(b.rate, c);
      const band = Math.floor(b.coupon);
      if (band !== last)
        html +=
          '<tr class="band" style="--band:' + yieldTints[band % 7] + ';--band-ink:' + yieldInks[band % 7] + '"><th colspan="6">Coupon ' + band + '% to under ' + (band + 1) + '%</th></tr>';
      last = band;
      const url = sourceOnly ? f.urls[0] :
        'bond-cashflow.html?' +
        new URLSearchParams({ credit: k, isin: b.isin, currency: c, asof: f.date }) +
        '#bond-heat-maps';
      const label =
        (b.code ? 'SIGB ' + b.code : data.names[t] || name(t)) +
        ' ' +
        coupon(b.coupon) +
        (perp ? ' PERP' : ' ' + b.end.slice(0, 4));
      html +=
        '<tr><td><a target="_blank" rel="noopener" style="color:' +
        tone(t) +
        '" href="' +
        esc(url) +
        '">' +
        esc(label) +
        ' <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 10L10 2M3 2H10V9"/></svg></a></td><td>' +
        esc(b.isin) +
        '</td><td>' +
        date(b.end) +
        '</td><td class="cp" data-field="Coupon">' +
        coupon(b.coupon) +
        '</td><td data-field="' +
        (k === 'SIGB' ? 'Bid' : 'Ask') +
        '">' +
        fixed(b.price, 1) +
        '</td><td class="rate" style="--yield:' +
        rate.colour +
        ';--tint:' + rate.tint + '" data-field="' +
        basis +
        '">' +
        rate.text +
        '%</td></tr>';
    }
    popup.querySelector('.issues').innerHTML = html + '</tbody></table>';
    $('action').textContent = sourceOnly ? 'Select a name to open the dated BOS price list.' :
      'Select a bond name to open cashflow and heat map in a new tab · ' +
      size(c) +
      ' nominal.' +
      (perp ? ' Assumes a call at par. Redemption is optional.' : '');
    popup.showModal();
    popup.querySelector('.issues').scrollTo(0, 0);
  }
  const models = Object.fromEntries(['USD', 'SGD'].map(c => [c, creditModel(data, c, today)]));
  const printed = n => Number.isFinite(n) ? fixed(n, 2) + '%' : '—';
  const asOf = f => f.priceDate ? date(f.priceDate) : 'prior close · file ' + date(f.date);
  const active = { currency: location.hash === '#SGD' || location.hash === '#curves-SGD' ? 'SGD' : 'USD', tenor: 5 };
  const plot = $('curvePlot'), table = document.querySelector('.curveData');
  const mark = i => '<span class="curveMark" aria-hidden="true">' + ['●', '■', '▲', '◆'][i] + '</span>';
  $('curveTenor').innerHTML = tenors.map(y => '<option value="' + y + '">' + y + 'Y</option>').join('');
  function paint() {
    plotCurves(plot, models[active.currency].curves, active.tenor);
  }
  function selectTenor(tenor) {
    active.tenor = tenor;
    $('curveTenor').value = String(tenor);
    const { currency, curves } = models[active.currency];
    $('curveKey').innerHTML = curves.map((curve, i) =>
      '<div style="--line-ink:' + seriesColors[i] + '">' + mark(i) +
      '<span>' + curve.label + '<small>' + tenor + 'Y · ' + curve.basis + '</small></span>' +
      '<strong>' + printed(curve.rates.get(tenor)) + '</strong></div>').join('');
    for (const header of table.querySelectorAll('th button')) {
      header.setAttribute('aria-pressed', String(+header.dataset.tenor === tenor));
    }
    table.querySelectorAll('[data-active]').forEach(cell => cell.removeAttribute('data-active'));
    table.querySelectorAll('[data-tenor="' + tenor + '"]').forEach(cell => cell.setAttribute('data-active', ''));
    const target = table.querySelector('th [data-active]');
    if (target && table.scrollWidth > table.clientWidth) {
      const pinned = table.querySelector('th').offsetWidth;
      const delta = target.getBoundingClientRect().left - table.getBoundingClientRect().left;
      if (delta < pinned || delta + target.offsetWidth > table.clientWidth) {
        table.scrollLeft += delta + target.offsetWidth / 2 - (pinned + table.clientWidth) / 2;
      }
    }
    $('memberTitle').textContent = 'Companies by group · ' + tenor + 'Y';
    const actions = [];
    $('members').innerHTML = curves.slice(1).map((group, i) =>
      '<div style="--line-ink:' + seriesColors[i + 1] + '"><h4>' + mark(i + 1) + group.label +
      '<span>' + group.basis + ' %</span></h4>' + group.members.map(member => {
        const { ticker, rates, issues } = member;
        const label = esc(name(ticker));
        const content = icon(ticker) + '<b>' + esc(ticker) + '</b><span>' + label +
          '</span><strong>' + printed(rates.get(tenor)) + '</strong>';
        if (!issues.has(tenor)) return '<div class="member unquoted">' + content + '</div>';
        const n = actions.push(() => open(currency, currency, ticker, tenor, issues.get(tenor))) - 1;
        return '<button type="button" class="member" data-issuer="' + n + '">' + content + '</button>';
      }).join('') + '</div>').join('');
    $('members').onclick = e => {
      const button = e.target.closest('button[data-issuer]');
      if (button) actions[button.dataset.issuer]();
    };
    paint();
  }
  function showCurves(currency) {
    active.currency = currency;
    const { curves, benchmark, latest } = models[currency];
    document.querySelectorAll('[data-currency]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.currency === currency)));
    $('curveTitle').textContent = currency + ' yield curves';
    $('curveDate').textContent = (currency === 'USD' ? 'US Treasury ask' : 'Singapore Government Securities bid') +
      ' · ' + date(benchmark.date) + '   /   BOS · ' + asOf(latest) +
      (currency === 'SGD' ? '   /   Perpetuals use yield to next call' : '');
    $('matrixLink').href = '#' + currency;
    $('matrixLink').textContent = currency + ' issuer table ↓';
    table.innerHTML = '<table><thead><tr><th scope="col">Yield (%)</th>' +
      tenors.map(y => '<th scope="col"><button type="button" data-tenor="' + y + '">' + y + 'Y</button></th>').join('') +
      '</tr></thead><tbody>' + curves.map((curve, i) =>
        '<tr style="--line-ink:' + seriesColors[i] + '"><th scope="row">' + mark(i) + curve.label + '</th>' +
        tenors.map(y => '<td data-tenor="' + y + '">' +
          (curve.rates.has(y) ? fixed(curve.rates.get(y), 2) : '—') + '</td>').join('') + '</tr>').join('') +
      '</tbody></table>';
    selectTenor(active.tenor);
  }
  document.querySelectorAll('[data-currency]').forEach(button => {
    button.onclick = () => showCurves(button.dataset.currency);
  });
  $('curveTenor').onchange = e => selectTenor(+e.target.value);
  plot.addEventListener('selecttenor', e => selectTenor(e.detail));
  table.onclick = e => {
    const cell = e.target.closest('[data-tenor]');
    if (cell) selectTenor(+cell.dataset.tenor);
  };
  showCurves(active.currency);
  if (window.ResizeObserver) new ResizeObserver(paint).observe(plot);
  else window.addEventListener('resize', paint);

  const spreadMode = { USD: false, SGD: false };
  function legend(currency, spread) {
    const edges = spread ? spreadEdges : yieldEdges[currency];
    const labels = spread ? ['<−50', '−50 to −1', '0', '+1 to +49', '+50 to +99', '+100 to +199', '+200+']
      : ['<' + edges[0].toFixed(2), ...edges.slice(1).map((v, i) =>
        edges[i].toFixed(2) + '–' + (v - 0.01).toFixed(2)), edges.at(-1).toFixed(2) + '+'];
    return '<div class="yieldKey"><b>' + (spread ? 'Spread (bp)' : 'Yield (%)') + '</b>' +
      labels.map((label, i) => '<span style="background:' + (spread ? spreadTints : yieldTints)[i] +
        ';color:' + (spread ? spreadInks : yieldInks)[i] + '">' + esc(label) + '</span>').join('') + '</div>';
  }

  function drawGrid(c) {
    const s = $(c), needle = $('search').value.trim().toLowerCase();
    const { gov, benchmark, latest, matched, sections, references, sovereign } = models[c];
    const spread = spreadMode[c], buttons = [];
    const ref = c === 'USD' ? 'UST' : 'SGS';
    const scroll = s.querySelector('.matrix');
    const prev = scroll ? [scroll.scrollLeft, scroll.scrollTop] : [0, 0];
    let found = false;

    function row(member, isGov = false) {
      const { ticker: t, perp, rates, issues, feed } = member;
      const label = isGov && spread ? ref + ' reference (%)' : name(t);
      const symbol = isGov ? '<span class="flag">' + (c === 'USD' ? 'US' : 'SG') + '</span>' : icon(t);
      return '<tr class="' + (isGov ? 'benchmark' : 'issuer') + '"><th scope="row"><div>' + symbol +
        '<span style="color:' + tone(t) + '">' + esc(label) + '<small>' +
        (isGov ? src[gov] + ' · ' + date(benchmark.date) : esc(t) + (perp ? ' · PERP' : '')) +
        '</small></span></div></th>' + tenors.map(y => {
          const reference = references.get(y);
          if (spread && isGov && reference?.estimated) return '<td class="estimate">~' + fixed(reference.rate, 2) + '</td>';
          const rate = rates.get(y);
          if (!Number.isFinite(rate) || (spread && !reference)) return '<td>–</td>';
          const bp = spread && !isGov;
          const value = displayYield(bp ? (rate - reference.rate) * 100 : rate, c, bp);
          const i = buttons.push(() => open(c, isGov ? gov : c, t, y, issues.get(y), feed,
            bp ? value.text + ' bp vs ' + ref + (reference.estimated ? ' (interpolated)' : '') : '')) - 1;
          return '<td><button data-cell="' + i + '" style="--yield:' + value.colour + ';--tint:' + value.tint +
            '" aria-label="' + esc(t) + ' ' + y + ' years ' + value.text + (bp ? ' bp' : '%') + '">' +
            value.text + '</button></td>';
        }).join('') + '</tr>';
    }
    let body = row(sovereign, true);
    for (const group of sections) {
      const members = (spread ? group.spreadMembers : group.members).filter(({ ticker: t }) =>
        (t + ' ' + name(t) + ' ' + data.names[t]).toLowerCase().includes(needle));
      if (!members.length) continue;
      found = true;
      body += '<tr class="group"><th colspan="21"><span>' + esc(group.label) + ' &nbsp; / &nbsp; ' +
        (group.perp ? 'YTC · next call' : 'YTM · maturity') + '</span></th></tr>' +
        members.map(m => row(m)).join('');
    }
    const source = !spread ? 'BOS · ' + asOf(latest) + '   /   ' + ref + ' · ' + date(benchmark.date)
      : matched ? (matched === latest ? 'Matched close · ' : 'Last matched close · ') + date(benchmark.date) +
        '   /   BOS file · ' + date(matched.date) + (matched === latest ? '' : '   /   Latest bond close · ' + asOf(latest))
      : 'Awaiting a same-day comparison. BOS · ' + asOf(latest) + '   /   ' + ref + ' · ' + date(benchmark.date);
    s.innerHTML = '<div class="bar"><div><h2>' + c + (spread ? ' credit spreads' : ' credit yields') +
      '</h2><small>' + source + '</small></div><div class="switch" role="group" aria-label="' + c + ' table">' +
      '<button data-metric="yield" aria-pressed="' + !spread + '">Yields %</button>' +
      '<button data-metric="spread" aria-pressed="' + spread + '">Spreads bp</button></div></div>' +
      '<div class="bar">' + legend(c, spread) +
      '<div class="jump"><button>1–10Y</button><button>11–50Y</button></div></div>' +
      (!found ? '<p>No matching issuer. The government benchmark stays visible.</p>' : '') +
      '<div class="matrix" tabindex="0" role="region" aria-label="' + c + (spread ? ' credit spreads' : ' bond yields') +
      '"><table><thead><tr><th>Issuer <span>Years →</span></th>' +
      tenors.map(y => '<th scope="col">' + y + 'Y</th>').join('') +
      '</tr></thead><tbody>' + body + '</tbody></table></div><p class="foot">' +
      (spread ? 'Issuer mean less the same-day government tenor mean, in basis points. ~ marks an interpolated reference. No extrapolation. Perpetuals use the optional next call.'
       : (c === 'USD' ? 'WSJ asked yield' : 'MAS closing bid yield') +
         ' in the first row. BOS yields to maturity for dated bonds and to optional next call for perpetuals. The 50Y bucket includes longer terms.') + '</p>';
    const m = s.querySelector('.matrix');
    m.scrollLeft = prev[0];
    m.scrollTop = prev[1];
    m.onclick = e => {
      const b = e.target.closest('button');
      if (b) buttons[b.dataset.cell]();
    };
    for (const b of s.querySelectorAll('[data-metric]')) {
      b.onclick = () => {
        spreadMode[c] = b.dataset.metric === 'spread';
        drawGrid(c);
        s.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      };
    }
    s.querySelectorAll('.jump button').forEach((b, i) => {
      b.onclick = () => { m.scrollLeft = i ? 10 * m.querySelector('thead th:nth-child(2)').getBoundingClientRect().width : 0; };
    });
  }
  $('grids').innerHTML = '<section id="USD"></section><section id="SGD"></section>';
  $('search').oninput = () => Object.keys(models).forEach(drawGrid);
  $('search').oninput();
  if (['#USD', '#SGD', '#curves', '#comparison'].includes(location.hash)) $(location.hash.slice(1)).scrollIntoView();
}
