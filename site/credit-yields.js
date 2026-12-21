'use strict';
const tenors = [...Array.from({ length: 15 }, (_, i) => i + 1), 20, 25, 30, 40, 50];
const yieldBands = [
  { below: 3, colour: '#5932a0' },
  { below: 4, colour: '#1d4db5' },
  { below: 5, colour: '#006880' },
  { below: 5.5, colour: '#087049' },
  { below: 6, colour: '#855700' },
  { below: 7, colour: '#b23c08' },
  { below: Infinity, colour: '#b11542' },
];
function displayYield(rate) {
  // Match the visible precision at band edges without rounding the underlying quotes.
  const text = rate.toFixed(2);
  const { colour } = yieldBands.find(({ below }) => Number(text) < below);
  return { text, colour };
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
if (typeof module !== 'undefined') module.exports = { tenors, nearest, average, byCoupon, displayYield };
else start();

async function start() {
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  const yieldKey =
    '<div class="yieldKey"><b>Yield (%)</b>' +
    yieldBands
      .map(({ below, colour }, i) => {
        const lower = yieldBands[i - 1]?.below;
        const label =
          i === 0 ? '&lt;' + below : below === Infinity ? '≥' + lower : lower + '–' + (below - 0.01).toFixed(2);
        return '<span style="color:' + colour + '">' + label + '</span>';
      })
      .join('') +
    '</div>';
  const coupon = (n) => Number(n.toFixed(4)) + '%';
  const date = (d) =>
    new Date(d).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const day = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
  const src = { USD: 'BOS FCY', SGD: 'BOS SGD', UST: 'WSJ · UST', SIGB: 'MAS · SIGB' };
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
  const gov = { USD: 'UST', SGD: 'SIGB' };
  let data;
  try {
    data = await window.MarketComparisons.load();
  } catch {
    $('grids').textContent = 'Quotes unavailable. Reload the page to retry.';
    document.querySelector('#comparison .mc-status').textContent = 'Quotes unavailable. Reload the page to retry.';
    return;
  }
  window.MarketComparisons.mountCredit($('comparison'), data, window.CrossAssetEngine.roster, tenors, nearest);
  const { feeds, groups } = data;
  const name = (t) => names[t] || data.names[t];
  const size = (c) => (c === 'USD' ? 'USD 200,000' : 'SGD 250,000');
  const today = day();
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
            : 'File · prior close';
      return (
        '<a rel="noopener" target="_blank" href="' +
        esc(f.urls[0]) +
        '"><strong>' +
        src[k] +
        ' <svg aria-hidden="true" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 10L10 2M3 2H10V9"/></svg></strong><b>' +
        date(f.date) +
        '</b><small>' +
        esc(note) +
        ' · ' +
        (age < 0 ? 'Check date' : age === 0 ? 'Today' : age + 'd old') +
        '</small></a>'
      );
    })
    .join('');
  $('method').innerHTML =
    '<b>Feed check · ' +
    stamp +
    ' SGT</b><p>BOS dates identify files. Prices are indicative previous business day closes. Bank of Singapore’s multicurrency list supplies USD and SGD issues. The BOS-hosted OCBC list adds issues confirmed as SGD by exact ISIN in Master Pivot. WSJ shows asked yields. MAS shows primary dealer closing bids. Sources can have different dates.</p>' +
    '<p>Each outstanding bond goes to the nearest displayed year from the source date, with the shorter term winning ties. The outer columns include shorter and longer terms. Cells show simple means of the quoted yields. A dash means no matching quote. There is no interpolation. Coupon bands are one percentage point wide.</p>' +
    '<p>The first ten are a selected large-cap group with BOS coverage, followed by ten smaller issuers. Equity tickers identify the group. Perpetuals use yield to next call (YTC). Calls are optional. Cashflows hold the coupon constant and assume par redemption at the call for perpetuals, or at maturity for dated bonds.</p>' +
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
  function open(c, k, t, y, list) {
    const perp = list[0].perp,
      f = feeds[k],
      basis = perp ? 'YTC' : k === 'UST' ? 'Asked yield' : k === 'SIGB' ? 'Bid yield' : 'YTM';
    $('kicker').textContent = c + '   /   ' + t + '   /   ' + y + 'Y ' + (perp ? 'to call' : 'to maturity');
    const mean = displayYield(average(list));
    $('title').innerHTML =
      esc(name(t)) + ' · <b class="rate" style="--yield:' + mean.colour + '">' + mean.text + '%</b>';
    $('title').style.color = tone(t);
    $('description').textContent =
      list.length +
      ' bond' +
      (list.length === 1 ? '' : 's') +
      ' · ' +
      basis +
      ' · ' +
      src[k] +
      ' · ' +
      date(f.date) +
      (k === c ? ' file · prior close' : '');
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
      const rate = displayYield(b.rate);
      const band = Math.floor(b.coupon);
      if (band !== last)
        html +=
          '<tr class="band"><th colspan="6">Coupon ' + band + '% to under ' + (band + 1) + '%</th></tr>';
      last = band;
      const url =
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
        b.price.toFixed(2) +
        '</td><td class="rate" style="--yield:' +
        rate.colour +
        '" data-field="' +
        basis +
        '">' +
        rate.text +
        '%</td></tr>';
    }
    popup.querySelector('.issues').innerHTML = html + '</tbody></table>';
    $('action').textContent =
      'Select a bond name to open cashflow and heat map in a new tab · ' +
      size(c) +
      ' nominal.' +
      (perp ? ' Assumes a call at par. Redemption is optional.' : '');
    popup.showModal();
    popup.querySelector('.issues').scrollTo(0, 0);
  }
  function draw() {
    const needle = $('search').value.trim().toLowerCase();
    $('grids').replaceChildren();
    for (const c of ['USD', 'SGD']) {
      const s = document.createElement('section'),
        g = gov[c],
        buttons = [];
      s.id = c;
      let n = 0,
        count = 0;
      function row(t, k, perp = false) {
        const isGov = k === g,
          label = name(t);
        const list = feeds[k].rows.filter((b) => b.ticker === t && !!b.perp === perp && b.end > today);
        count += list.length;
        const icon = isGov
          ? '<span class="flag">' + (g === 'UST' ? '🇺🇸' : '🇸🇬') + '</span>'
          : '<img alt="" src="assets/' +
            (local.includes(t) ? 'credit' : 'company-logos') +
            '/' +
            t +
            '.webp">';
        return (
          '<tr class="' +
          (isGov ? 'benchmark' : 'issuer') +
          '"><th scope="row"><div>' +
          icon +
          '<span style="color:' +
          tone(t) +
          '">' +
          (isGov ? t + ' · ' : '') +
          esc(label) +
          '<small>' +
          (isGov ? src[k] + ' · ' + date(feeds[k].date) : t + (perp ? ' · PERP' : '')) +
          '</small></span></div></th>' +
          tenors
            .map((y) => {
              const issues = list.filter((b) => nearest(b.end, feeds[k].date) === y);
              if (!issues.length) return '<td>–</td>';
              const i = buttons.push(() => open(c, k, t, y, issues)) - 1,
                rate = displayYield(average(issues));
              return (
                '<td><button data-cell="' +
                i +
                '" style="--yield:' +
                rate.colour +
                '" aria-label="' +
                t +
                ' ' +
                y +
                ' years ' +
                rate.text +
                '%, ' +
                issues.length +
                ' bonds">' +
                rate.text +
                (issues.length > 1 ? '<sup>' + issues.length + '</sup>' : '') +
                '</button></td>'
              );
            })
            .join('') +
          '</tr>'
        );
      }
      let body = row(g, g);
      for (const [group, ts] of groups[c]) {
        const matches = ts.filter((t) =>
          (t + ' ' + name(t) + ' ' + data.names[t]).toLowerCase().includes(needle),
        );
        if (!matches.length) continue;
        n += matches.length;
        const perp = /perpetual/i.test(group);
        body +=
          '<tr class="group"><th colspan="21"><span>' +
          group +
          ' &nbsp; · &nbsp; ' +
          matches.length +
          ' &nbsp; / &nbsp; ' +
          (perp ? 'YTC · next call' : 'YTM · maturity') +
          '</span></th></tr>' +
          matches.map((t) => row(t, c, perp)).join('');
      }
      s.innerHTML =
        '<div class="bar"><div><h2>' +
        c +
        ' <span> / ' +
        (c === 'USD' ? 'US dollar' : 'Singapore dollar') +
        '</span></h2><small>' +
        n +
        ' issuer rows · ' +
        count +
        ' bonds · ' +
        size(c) +
        ' nominal</small></div>' +
        yieldKey +
        '<div class="jump"><button>1–10Y</button><button>11–50Y</button></div></div>' +
        (!n ? '<p>No matching issuer. The government benchmark stays visible.</p>' : '') +
        '<div class="matrix" tabindex="0" role="region" aria-label="' +
        c +
        ' bond yields"><table><thead><tr><th>Issuer <span>Years →</span></th>' +
        tenors.map((y) => '<th scope="col">' + y + 'Y</th>').join('') +
        '</tr></thead><tbody>' +
        body +
        '</tbody></table></div>' +
        '<p class="foot">Annual yield (%) · ' +
        (c === 'USD' ? 'WSJ asked yield' : 'MAS closing bid yield') +
        ' in the first row · BOS YTM for dated issues and YTC for perpetuals. ' +
        (c === 'USD' ? 'The 50Y column includes maturities beyond 50 years.' : '') +
        '</p>';
      $('grids').append(s);
      const m = s.querySelector('.matrix');
      m.onclick = (e) => {
        const b = e.target.closest('button');
        if (b) buttons[b.dataset.cell]();
      };
      s.querySelectorAll('.jump button').forEach(
        (b, i) =>
          (b.onclick = () =>
            (m.scrollLeft = i
              ? 10 * m.querySelector('thead th:nth-child(2)').getBoundingClientRect().width
              : 0)),
      );
    }
  }
  $('search').oninput = draw;
  draw();
  if (['#USD', '#SGD'].includes(location.hash)) $(location.hash.slice(1)).scrollIntoView();
}
