(() => {
  'use strict';
  const $ = id => document.getElementById('ah-' + id);
  const chart = window.NvidiaCharts;
  const colors = ['#2858bd', '#6544af', '#0b7e8a', '#b45518', '#a53663', '#4a608e'];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const finite = Number.isFinite;
  const date = value => value ? chart.date(value) : '—';
  const number = (value, places = 1) => finite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: places }) : '—';
  const usd = (value, places = 2) => finite(value) ? `${value < 0 ? '−' : ''}$${number(Math.abs(value), places)}` : '—';
  const dollars = value => finite(value) ? `${usd(value, 1)}B` : '—';
  const percent = value => finite(value) ? `${number(value, 1)}%` : '—';
  const move = value => finite(value) && value > 0 ? '+' + percent(value) : percent(value);
  const multiple = value => finite(value) ? number(value, 2) + '×' : '—';
  const link = (url, label) => /^https:\/\//.test(url ?? '') ? `<a href="${esc(url)}">${esc(label)}</a>` : esc(label);
  const option = (value, text) => new Option(text, value);
  const asBillions = value => finite(value) ? value / 1e9 : null;
  const rowValue = (statement, names) => statement?.rows.find(row => names.includes(row[1].toLowerCase()))?.[2] ?? null;
  const years = (points, dateOf) => points.map(point => dateOf(point).slice(0, 4));
  const series = (label, values, colorIndex = 0) => ({ label, values, color: colors[colorIndex] });
  const sec = 'https://www.sec.gov/Archives/edgar/data/1652044/';
  const q3 = sec + '000165204426000080/googexhibit991q32026.htm';
  const q2 = sec + '000165204426000066/googexhibit991q22026.htm';
  const q1 = sec + '000165204426000043/googexhibit991q12026.htm';
  const q4 = sec + '000165204426000012/googexhibit991q42025.htm';
  const faq = 'https://abc.xyz/investor/faqs-and-general-information/default.aspx';
  const debt = 'https://www.sec.gov/Archives/edgar/data/1652044/000119312526475973/d91615d8k.htm';
  const events = [
    ['2026-11-24', 'C$6B senior notes close', debt, false],
    ['2026-10-28', 'Q3 2026 results · Cloud up 103%, capex $51.4B', q3, true],
    ['2026-07-22', 'Q2 2026 results · $98.0B of other income', q2, true],
    ['2026-04-29', 'Q1 2026 results', q1, true],
    ['2026-02-04', 'FY2025 and fourth-quarter results', q4, true],
    ['2022-07-18', 'First trading session on a 20-for-1 split basis', faq, false],
  ];
  const metrics = {
    revenue: ['Revenue', ['revenue', 'revenues', 'total revenue', 'total revenues']],
    op: ['Operating income', ['operating income', 'income from operations', 'operating income (loss)', 'income (loss) from operations']],
    net: ['Net income', ['net income to parent', 'net income', 'net income (loss)']],
    ocf: ['Operating cash flow', ['operating cash flow', 'net cash from operations', 'net cash provided by operating activities', 'net cash provided by (used in) operating activities']],
    capex: ['Cash capital expenditure', ['capital expenditures', 'additions to property and equipment', 'purchases of property and equipment']],
    assets: ['Total assets', ['total assets']],
    liability: ['Total liabilities', ['total liabilities']],
    equity: ['Total equity', ['total equity', 'total stockholders’ equity', "total stockholders' equity"]],
    margin: ['Operating margin'], fcf: ['Free cash flow'],
  };
  const statements = {
    income: ['Revenue and profitability', ['revenue', 'op', 'net']],
    balance: ['Assets, liabilities and equity', ['assets', 'liability', 'equity']],
    cash: ['Cash flow and capital expenditure', ['ocf', 'capex', 'fcf']],
  };
  const companies = { googl: 'Alphabet', msft: 'Microsoft', amzn: 'Amazon', meta: 'Meta', orcl: 'Oracle', aapl: 'Apple' };
  const products = { search: 'Search & other', youtube: 'YouTube ads', network: 'Google Network', subscriptions: 'Subscriptions, platforms & devices', cloud: 'Google Cloud', other: 'Other Bets' };
  let issuer, data, peers = {}, peerPeriods = [], eventRows = [];

  async function fetchJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} loading ${url}`);
    return response.json();
  }
  function plot(id, model) {
    chart.render($(id), { ...model, axis: model.format });
  }
  function setOptions(input, options, selected) {
    input.replaceChildren(...options.map(([value, text]) => option(value, text)));
    if (options.some(([value]) => value === selected)) input.value = selected;
  }
  function download(filename, rows) {
    const line = row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',');
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(line).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function metricValue(key, fields) {
    if (key === 'margin') {
      const revenue = metricValue('revenue', fields), op = metricValue('op', fields);
      return revenue > 0 && finite(op) ? 100 * op / revenue : null;
    }
    if (key === 'fcf') {
      const cash = metricValue('ocf', fields), capex = metricValue('capex', fields);
      return finite(cash) && finite(capex) ? cash - capex : null;
    }
    const value = rowValue(fields, metrics[key][1]);
    return key === 'capex' && finite(value) ? Math.abs(value) : value;
  }

  function updateFinancials() {
    if (!issuer) return;
    const period = $('fin-period').value, kind = $('fin-type').value;
    const items = issuer[period][kind].slice().reverse();
    const [title, keys] = statements[kind];
    const datePicker = $('fin-date');
    const selected = datePicker.value || items.at(-1).end;
    setOptions(datePicker, items.slice().reverse().map(point => [point.end, point.label]), selected);
    $('fin-title').textContent = title;
    plot('fin-plot', {
      title, dates: items.map(point => point.end), axisLabels: years(items, p => p.end),
      selectionLabels: items.map(point => point.label + ' · ' + date(point.end)),
      series: keys.map((key, i) => series(metrics[key][0], items.map(point => asBillions(metricValue(key, point))), i)),
      format: dollars, zero: true, active: items.findIndex(point => point.end === datePicker.value),
      onSelect(index) {
        const point = items[index];
        datePicker.value = point.end;
        $('fin-source').innerHTML = `${esc(point.form)} · filed ${esc(date(point.filed))}${point.basis ? ' · ' + esc(point.basis) : ''} · ${link(point.url, 'Open source filing')}`;
        const rows = [];
        let previous = '';
        for (const [group, label, value, unit] of point.rows) {
          if (group && group !== previous) rows.push(`<tr class="ah-group"><td colspan="2">${esc(group)}</td></tr>`);
          previous = group;
          const shown = unit === 'USD' ? usd(value, 0) : unit === 'per share' ? usd(value) : number(value, 3);
          rows.push(`<tr><th scope="row">${esc(label)}</th><td>${shown}${unit === 'shares' ? ' shares' : ''}</td></tr>`);
        }
        $('fin-rows').innerHTML = rows.join('');
      },
    });
  }
  function updateSegments() {
    if (!data) return;
    const period = $('seg-period').value, share = $('seg-mode').value === 'share';
    const items = Object.entries(data.segments[period]);
    const transform = (value, total) => share ? value * 100 / total : value / 1000;
    const format = share ? percent : dollars;
    plot('seg-plot', {
      title: 'Alphabet products by revenue', dates: items.map(([end]) => end), axisLabels: years(items, p => p[0]),
      series: Object.entries(products).map(([key, name], i) => series(name, items.map(([, p]) => transform(p[key], p.total)), i)),
      format, bars: true, stacked: true,
      onSelect(index) {
        const [end, point] = items[index];
        const cloudShare = percent(100 * point.cloud / point.total);
        const searchShare = percent(100 * point.search / point.total);
        $('seg-detail').innerHTML = `<span>Consolidated revenue <b>${dollars(point.total / 1000)}</b></span><span>Search share <b>${searchShare}</b></span><span>Cloud share <b>${cloudShare}</b></span><span>Currency hedging <b>${finite(point.hedging) ? usd(point.hedging, 0) + 'M' : '—'}</b></span>`;
        $('seg-source').innerHTML = `${link(point.url, 'Source filing')} · ${esc(date(point.filed))} · ${esc(date(end))} period end${point.derived ? ' · fourth quarter from annual less first three quarters' : ''}. Early category names follow their historical equivalents.`;
      },
    });
  }

  function monthCut(points, span, dateOf) {
    if (span === 'all' || !points.length) return points;
    const end = new Date(dateOf(points.at(-1)) + (dateOf(points.at(-1)).length === 7 ? '-01' : ''));
    end.setUTCFullYear(end.getUTCFullYear() - Number(span));
    return points.filter(p => dateOf(p) >= end.toISOString().slice(0, dateOf(p).length));
  }
  function compareOptions(symbol) {
    const picker = $('comparison'), previous = picker.value;
    const other = symbol === 'GOOGL' ? 'GOOG' : 'GOOGL';
    picker.options[0].value = other;
    picker.options[0].text = other + ' · other share class';
    picker.value = Array.from(picker.options).some(o => o.value === previous) ? previous : other;
  }
  function updateMarket() {
    if (!data) return;
    const symbol = $('stock').value, metricPicker = $('market-metric'), span = $('market-range').value;
    for (const opt of metricPicker.options) if (opt.dataset.classA !== undefined) opt.disabled = symbol !== 'GOOGL';
    if (metricPicker.selectedOptions[0]?.disabled) metricPicker.value = 'price';
    const mode = metricPicker.value;
    const item = data.market[symbol];
    compareOptions(symbol);
    $('comparison-label').hidden = mode !== 'index';
    if (mode === 'index') {
      const other = $('comparison').value;
      const monthOf = day => day.slice(0, 7);
      const comparison = new Map(data.market[other].monthly.map(([day, price]) => [monthOf(day), price]));
      const points = monthCut(item.monthly.filter(([day]) => comparison.has(monthOf(day))), span, p => p[0]);
      const [first, base] = points[0] ?? [];
      const compareBase = first ? comparison.get(monthOf(first)) : null;
      $('market-note').textContent = 'Each series starts at 100 in the first shared completed month. Comparisons use USD and exclude reinvested dividends.';
      $('market-detail').innerHTML = `${link(item.url, `${symbol} market source`)} ${link(data.market[other].url, `${other} market source`)}`;
      plot('market-plot', { title: `${symbol} and ${other} indexed closing prices`, dates: points.map(p => monthOf(p[0])), format: p => number(p, 1), series: [series(symbol, points.map(p => 100 * p[1] / base)), series(other, points.map(p => 100 * comparison.get(monthOf(p[0])) / compareBase), 1)] });
    } else if (mode === 'price') {
      const points = monthCut(item.monthly, span, p => p[0]);
      $('market-note').textContent = `Last available exchange close ${usd(item.close[1])} on ${date(item.close[0])}. The chart uses completed months and excludes reinvested dividends.`;
      $('market-detail').innerHTML = link(item.url, `Open ${symbol} market source`);
      plot('market-plot', { title: `${symbol} split-adjusted monthly closes`, dates: points.map(p => p[0].slice(0, 7)), format: usd, series: [series(symbol + ' close', points.map(p => p[1]))] });
    } else if (metricPicker.selectedOptions[0]?.dataset.classA !== undefined) {
      const [label, column, format] = {
        trailing: ['Trailing P/E', 3, multiple], book: ['Price to book', 4, multiple],
        dividend: ['Trailing dividend yield', 5, percent], cap: ['Alphabet market capitalisation', 7, dollars],
      }[mode];
      const points = monthCut(data.valuation, span, p => p[0]);
      $('market-note').textContent = 'Class A market snapshot through November 2026. The final archived observation can precede month-end.';
      plot('market-plot', {
        title: label, dates: points.map(p => p[0]), format, series: [series(label, points.map(p => p[column]))],
        onSelect(index) {
          const [, closeDate, , , , , dividend, , earnings, basis] = points[index];
          $('market-detail').innerHTML = `<span>Close date <b>${date(closeDate)}</b></span><span>Trailing cash dividend <b>${usd(dividend)}</b></span>${mode === 'trailing' ? `<span>Earnings source dated <b>${date(earnings)}</b> · ${esc(basis)}</span>` : ''}`;
        },
      });
    } else {
      const points = monthCut(data.bos[symbol], span, p => p[0]);
      const split = ['eps', 'target'].includes(mode) ? points.findIndex(p => p[2] >= '2022-07-18') : -1;
      const [label, column, format] = {
        pe: ['Forward P/E', 4, multiple], pb: ['Forward P/B', 8, multiple],
        yield: ['Forward dividend yield', 9, percent], eps: ['Implied forward EPS', 5, usd],
        target: ['As-quoted price', 3, usd],
      }[mode];
      const metrics = [series(label, points.map(p => p[column]))];
      if (mode === 'target') metrics.push(series('BOS reference value', points.map(p => p[7]), 1));
      $('market-note').textContent = `Dated Bank of Singapore monthly observations.${split > 0 ? ' The July 2022 split creates a discontinuity in the as-quoted figures.' : ''}`;
      plot('market-plot', {
        title: `${symbol} Bank of Singapore history`, dates: points.map(p => p[0]),
        format, series: metrics,
        annotations: split > 0 ? [{ index: split, color: '#7654aa' }] : [],
        onSelect(index) {
          const [, report, quote, price, pe, eps, rating, target] = points[index];
          $('market-detail').innerHTML = `<span>Report <b>${date(report)}</b> · quote <b>${date(quote)}</b></span><span>Rating <b>${esc(rating || '—')}</b></span><span>Price <b>${usd(price)}</b></span><span>Forward P/E <b>${multiple(pe)}</b></span><span>Implied EPS <b>${usd(eps)}</b></span><span>Reference value <b>${usd(target)}</b></span><a href="bos-monthly.html">Open BOS archive</a>`;
        },
      });
    }
    const daily = item.daily;
    eventRows = events.map(([day, name, url, earnings]) => {
      const index = daily.findIndex(p => p[0] === day);
      const result = n => earnings && index >= 0 && daily[index + n] ? (daily[index + n][1] / daily[index][1] - 1) * 100 : null;
      return [day, name, url, result(1), result(5)];
    });
    $('market-events').innerHTML = eventRows.map(([day, name, url, one, five]) => `<tr><td>${date(day)}</td><th scope="row">${link(url, name)}</th><td>${move(one)}</td><td>${move(five)}</td></tr>`).join('');
  }

  const quarter = end => `${end.slice(0, 4)} Q${Math.ceil(Number(end.slice(5, 7)) / 3)}`;
  function quarterDate(label) {
    return label.slice(0, 4) + ['-03-31','-06-30','-09-30','-12-31'][Number(label.at(-1)) - 1];
  }
  function peerData(id, metric, period) {
    const kind = ['ocf', 'capex', 'fcf'].includes(metric) ? 'cash' : metric === 'assets' ? 'balance' : 'income';
    const row = peers[id]?.quarterly[kind].find(point => quarter(point.end) === period);
    const value = metricValue(metric, row);
    return { row, value: metric === 'margin' ? value : asBillions(value) };
  }
  function updatePeers() {
    if (!peerPeriods.length) return;
    const metric = $('peer-metric').value, title = metrics[metric][0];
    const format = metric === 'margin' ? percent : dollars;
    const selection = Object.keys(companies).filter(id => document.getElementById(`ah-peer-${id}`).checked);
    $('peer-heading').textContent = title;
    plot('peer-plot', {
      title, dates: peerPeriods.map(quarterDate), axisLabels: years(peerPeriods, x => x), selectionLabels: peerPeriods,
      series: selection.map(id => series(companies[id], peerPeriods.map(period => peerData(id, metric, period).value), Object.keys(companies).indexOf(id))),
      format, active: peerPeriods.indexOf($('peer-date').value),
      onSelect(index) {
        const period = peerPeriods[index];
        $('peer-date').value = period;
        $('peer-rows').innerHTML = selection.map(id => ({ id, ...peerData(id, metric, period) }))
          .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity))
          .map(({ id, row, value }) => `<tr><th scope="row">${esc(companies[id])}</th><td>${date(row?.end)}</td><td>${format(value)}</td><td>${link(row?.url, row?.form || '—')}</td></tr>`).join('');
      },
    });
  }

  function updateValuation() {
    if (!data) return;
    const symbol = $('val-stock').value, basis = $('val-basis').value;
    const [day, close] = data.market[symbol].close;
    const snapshot = data.bos[symbol].at(-1);
    const price = $('val-price').valueAsNumber;
    const eps = { reported: 2.82 + 5.11 + 9.11 + 2.12, annualized: 2.12 * 4, bos: snapshot[5], custom: $('val-custom').valueAsNumber }[basis];
    const valid = finite(price) && price > 0 && finite(eps) && eps > 0;
    const refs = [link(q4, 'Q4 2025'), link(q1, 'Q1 2026'), link(q2, 'Q2 2026'), link(q3, 'Q3 2026')].join(' · ');
    const method = {
      reported: `Sum of four reported quarterly diluted EPS values through September 2026. Q2 2026 EPS includes a large unrealised investment gain. ${refs}`,
      annualized: `Four times one quarter’s ${link(q3, 'reported diluted EPS')}. The quarter included equity investment losses. This assumes the same quarterly EPS repeats.`,
      bos: `Price divided by quoted forward P/E at the BOS ${date(snapshot[1])} edition. Underlying price dated ${date(snapshot[2])}.`,
      custom: 'Your scenario uses your price and earnings assumptions.',
    }[basis];
    $('custom-label').hidden = basis !== 'custom';
    $('val-note').textContent = `${symbol} reference close ${usd(close)} · ${date(day)}. Enter a positive share price to simulate.`;
    $('val-method').innerHTML = method;
    $('val-results').innerHTML = [['Earnings per share', eps > 0 ? usd(eps) : '—'], ['Implied P/E', valid ? multiple(price / eps) : '—'], ['Earnings yield', valid ? percent(100 * eps / price) : '—']]
      .map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('');
  }

  function renderLatestBos() {
    const { records, reportDate, sourceUrl } = data.latestBos;
    $('bos-latest').innerHTML = `<div><dt>BOS coverage · ${date(reportDate)}</dt><dd>${link(sourceUrl, 'Original Equity Coverage Universe PDF')}</dd></div>` +
      Object.entries(records).map(([symbol, record]) => `<div><dt>${symbol} · priced ${date(record.priceAsOf)}</dt><dd>${esc(record.rating)} · ${usd(record.fairValueOrTargetPrice)} reference value · ${multiple(record.pe)} forward P/E</dd></div>`).join('');
  }

  function setupTour() {
    const steps = [
      ['Read the two stories in Q3', 'Cloud revenue more than doubled year over year and operating income rose. Free cash flow fell to minus $9.1 billion.', '#overview'],
      ['Open a filing period', 'Select a statement and a period. Use the chart’s left and right arrow keys to move between filings.', '#financials'],
      ['Follow Search and Cloud', 'Switch between USD revenue and share of consolidated sales to see how the revenue mix evolved.', '#segments'],
      ['Compare the two share classes', 'Choose GOOGL or GOOG, compare prices from a common month, or explore archived Bank of Singapore metrics.', '#market'],
      ['Compare peers on a shared quarter', 'Choose companies and a metric. The table keeps each company’s actual fiscal period end.', '#peers'],
      ['Read the funding picture', 'Review debt, liquidity and long-dated commitments beside the original SEC filings and iFAST credit analysis.', '#credit'],
      ['Change the share price', 'Try a different price or earnings basis and see how the P/E and earnings yield move.', '#valuation'],
      ['Open the dated research', 'Read the published equity PDFs for either share class and follow the related coverage.', '#research'],
    ];
    let index = 0;
    const dialog = $('tour');
    function render() {
      const [title, copy, href] = steps[index];
      $('tour-progress').textContent = `Guided tour · ${index + 1} of ${steps.length}`;
      $('tour-title').textContent = title;
      $('tour-copy').textContent = copy;
      $('tour-link').href = href;
      $('tour-back').disabled = index === 0;
      $('tour-next').textContent = index === steps.length - 1 ? 'Finish' : 'Next';
    }
    $('open-tour').addEventListener('click', () => { index = 0; render(); dialog.showModal(); });
    $('tour-back').addEventListener('click', () => { index -= 1; render(); });
    $('tour-next').addEventListener('click', () => {
      if (index === steps.length - 1) dialog.close(); else { index += 1; render(); }
    });
    $('tour-link').addEventListener('click', () => dialog.close());
  }

  ['fin-type', 'fin-date'].forEach(id => $(id).addEventListener('change', updateFinancials));
  $('fin-period').addEventListener('change', () => { $('fin-date').value = ''; updateFinancials(); });
  document.querySelectorAll('[data-fin-story]').forEach(link => link.addEventListener('click', () => {
    $('fin-type').value = link.dataset.finStory;
    $('fin-period').value = 'quarterly';
    $('fin-date').value = '';
    updateFinancials();
  }));
  $('fin-csv').addEventListener('click', () => {
    const kind = $('fin-type').value, selected = $('fin-date').value;
    const point = issuer?.[$('fin-period').value]?.[kind].find(p => p.end === selected);
    if (point) download(`Alphabet-${kind}-${selected}.csv`, [['Group', 'Filing line', 'Value', 'Unit', 'Period end', 'Filed', 'Source'], ...point.rows.map(row => [...row, point.end, point.filed, point.url])]);
  });
  ['seg-period', 'seg-mode'].forEach(id => $(id).addEventListener('change', updateSegments));
  ['stock', 'market-metric', 'comparison', 'market-range'].forEach(id => $(id).addEventListener('change', updateMarket));
  $('events-csv').addEventListener('click', () => {
    if (eventRows.length) download(`Alphabet-${$('stock').value}-events.csv`, [['Date', 'Event', 'Source', 'Next closing session %', 'Five closing sessions %'], ...eventRows]);
  });
  ['peer-metric', 'peer-date', 'peer-list'].forEach(id => $(id).addEventListener('change', updatePeers));
  ['val-stock', 'val-basis'].forEach(id => $(id).addEventListener('change', updateValuation));
  ['val-price', 'val-custom'].forEach(id => $(id).addEventListener('input', updateValuation));
  $('val-reset').addEventListener('click', () => { if (data) $('val-price').value = data.market[$('val-stock').value].close[1].toFixed(2); updateValuation(); });
  setupTour();
  const jumpLinks = Array.from(document.querySelectorAll('.ah-jump a'));
  const printDialog = $('print-dialog');
  const printOptions = jumpLinks.map(link => {
    const label = document.createElement('label'), input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = true;
    input.value = link.hash.slice(1);
    label.append(input, link.textContent);
    $('print-options').append(label);
    return input;
  });
  const printSubmit = $('print-form').querySelector('[type="submit"]');
  $('print-options').addEventListener('change', () => { printSubmit.disabled = !printOptions.some(input => input.checked); });
  $('print').addEventListener('click', () => printDialog.showModal());
  $('print-cancel').addEventListener('click', () => printDialog.close());
  $('print-form').addEventListener('submit', event => {
    event.preventDefault();
    for (const input of printOptions) {
      document.getElementById(input.value).classList.toggle('ah-print-excluded', !input.checked);
    }
    document.querySelector('[data-print-section="overview"]').classList.toggle('ah-print-excluded', !printOptions[0].checked);
    printDialog.close();
    window.print();
  });
  function selectSection() {
    const targets = jumpLinks.map(a => document.getElementById(a.hash.slice(1)));
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const clearance = parseFloat(getComputedStyle(targets[0]).scrollMarginTop) || 0;
    const edge = Math.max(padding + clearance, document.querySelector('.ah-jump').getBoundingClientRect().bottom) + 5;
    const at = targets.findLastIndex(el => el.getBoundingClientRect().top <= edge);
    const active = jumpLinks[Math.max(0, at)];
    jumpLinks.forEach(a => { if (a === active) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
  }
  window.addEventListener('scroll', selectSection, { passive: true });
  window.addEventListener('hashchange', () => window.requestAnimationFrame(selectSection));
  selectSection();
  const issuerRequest = fetchJson('data/historical-statements/googl.json');
  issuerRequest.then(result => { issuer = result; updateFinancials(); }).catch(() => { $('fin-source').textContent = 'The filing data could not be loaded. Open the source index below to view the filings.'; });
  fetchJson('data/alphabet-history.json?v=1').then(result => {
    data = result; updateSegments(); updateMarket(); updateValuation(); renderLatestBos();
  }).catch(error => {
    console.error(error);
    ['seg-source', 'market-note', 'val-note'].forEach(id => { $(id).textContent = 'The historical data could not be loaded. The source links remain available below.'; });
  });
  Promise.allSettled(Object.keys(companies).map(id => id === 'googl' ? issuerRequest : fetchJson(`data/historical-statements/${id}.json`))).then(results => {
    const entries = Object.entries(companies);
    results.forEach((result, index) => {
      const [id, name] = entries[index];
      const label = document.createElement('label'), box = document.createElement('input');
      box.type = 'checkbox'; box.id = `ah-peer-${id}`;
      if (result.status === 'fulfilled') peers[id] = result.value;
      box.checked = ['googl', 'msft', 'amzn', 'meta'].includes(id) && Boolean(peers[id]);
      box.disabled = !peers[id] || id === 'googl';
      label.append(box, peers[id] ? name : `${name} unavailable`);
      $('peer-list').append(label);
    });
    peerPeriods = [...new Set(Object.values(peers).flatMap(peer => peer.quarterly.income.map(point => quarter(point.end))))].sort();
    setOptions($('peer-date'), peerPeriods.slice().reverse().map(period => [period, period]), peerPeriods.at(-1));
    updatePeers();
  });
})();
