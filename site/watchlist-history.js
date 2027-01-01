(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const data = WatchlistHistoryData;
  const view = 'holdings-history';
  const panel = $('price-history');
  const select = $('history-instrument');
  const canvas = $('history-plot');
  const cursor = $('history-date');
  const period = $('history-period');
  const base = location.protocol === 'file:'
    ? 'https://notwins.github.io/market-intelligence-hub/' : './';
  const dates = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' });
  const formatDate = day => dates.format(new Date(day+'T00:00:00Z'));
  const color = ['#08756b', '#72519a', '#305d95'];
  const seeded = window.QuickAccessBundle?.historyMarket ?? {};
  const checkInterval = 30 * 60000;
  let current, instruments = [], observed = new Map(), strips = new Map(), selectedKey;
  let treasury = seeded.treasury && BondsBetaData.treasuryCatalogue(seeded.treasury);
  let fed = seeded.fed, supplemental = seeded.supplemental ?? [], marketBonds = new Map(), mas = seeded.mas;
  let fedInvest = data.fromFedInvest(seeded.fedInvest), checkingFedInvest, fedInvestCheckedAt = 0;
  let shareCloses = new Map();
  let readings = [], chartDates = [], plot, cache = new Map();
  let refreshing, checkedAt = 0;
  let bondFeedsChecked = false, shareFeedChecked = false;

  const amount = value => value.toLocaleString('en-GB', { minimumFractionDigits:2, maximumFractionDigits:5 });
  const node = (tag, content, className) => {
    const result = document.createElement(tag);
    if (content) result.textContent = content;
    if (className) result.className = className;
    return result;
  };

  async function feed(path) {
    const response = await (globalThis.MarketData?.request||fetch)(base + 'data/' + path, {
      cache:'no-cache', credentials:'omit', referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(18000)
    });
    if (!response.ok) throw Error('Market feed unavailable');
    return response.json();
  }

  async function refreshFedInvest(force = false) {
    if (checkingFedInvest) return checkingFedInvest;
    if (!force && Date.now() - fedInvestCheckedAt < checkInterval) return;
    checkingFedInvest = feed('fedinvest-eod.json').then(payload => {
      const next = data.fromFedInvest(payload);
      if (!next || (fedInvest && next.date < fedInvest.date)) throw Error('FedInvest prices unavailable');
      fedInvest = next;
      fedInvestCheckedAt = Date.now();
      window.dispatchEvent(new Event('watchlist-fedinvest-updated'));
    }).finally(() => {
      checkingFedInvest = null;
    });
    return checkingFedInvest;
  }

  function latestFedInvest(item) {
    const key = data.quoteId(item);
    const saved = observed.get(key);
    const savedPrice = saved?.source === 'FedInvest' ? saved.points.at(-1) : null;
    const published = fedInvest?.series.get(key)?.at(-1);
    const point = published && (!savedPrice || published[0] >= savedPrice[0]) ? published : savedPrice;
    return point ? { date:point[0], price:point[1] } : null;
  }

  function refresh(force = false) {
    if (!current || refreshing || (!force && Date.now() - checkedAt < checkInterval)) return;
    $('history-refresh').disabled = true;
    $('history-updated').textContent = 'Checking published price feeds…';
    const first = current.history?.start ?? DailyBondPrices.offsetMonth(new Date(), -60).toISOString().slice(0,10);
    const rates = feed('fred-daily.json').then(payload => {
      const next = data.fromFred(payload, first);
      if (!next?.curves.length) throw Error('FRED history unavailable');
      if (!fed || next.curves.at(-1)[0] >= fed.curves.at(-1)[0]) {
        fed = next;
        cache.clear();
      }
    });
    const terms = treasury ? Promise.resolve() : feed('treasury-catalogue.json').then(payload => {
      treasury = BondsBetaData.treasuryCatalogue(payload);
    });
    const latestCurves = feed('treasury-curve-latest.json').then(payload => {
      const next = data.fromTreasury(payload);
      if (!next.length) throw Error('Treasury curve unavailable');
      if (!supplemental.length || next.at(-1)[0] >= supplemental.at(-1)[0]) {
        supplemental = next;
        cache.clear();
      }
    });
    const bonds = feed('Bond Prices - Type JSON - 16-Nov-03.10.json').then(payload => {
      marketBonds = BondsBetaData.publicHistory(payload);
    });
    const sgs = feed('sgs-daily-snapshot.json').then(payload => {
      if (payload?.schema_version !== 1 || !Array.isArray(payload.observations)) throw Error('SGS snapshot unavailable');
      mas = payload;
    });
    const bondFeeds = Promise.all([bonds, sgs, refreshFedInvest(force)]);
    const shares = MarketPrices.refresh(force).then(async () => {
      if (!MarketPrices.instruments().length) throw Error('Share feed unavailable');
      shareCloses = await MarketPrices.recentCloses();
    });
    refreshing = Promise.allSettled([rates, terms, latestCurves, bondFeeds, shares]).then(outcomes => {
      checkedAt = Date.now();
      bondFeedsChecked = outcomes[3].status === 'fulfilled';
      shareFeedChecked = outcomes[4].status === 'fulfilled';
      $('history-updated').textContent = outcomes.some(result => result.status === 'rejected')
        ? 'Some feeds were unavailable. Available dates are shown below.'
        : 'Market feeds checked. Each series shows its latest observation date.';
      if (!panel.hidden) {
        render();
        renderGaps();
      }
    }).finally(() => {
      $('history-refresh').disabled = false;
      refreshing = null;
    });
  }

  function sgsPoints(symbol) {
    const points = [];
    for (const row of mas?.observations ?? []) {
      if (!MarketCore.validDate(row.date) || !Array.isArray(row.issues) || !Array.isArray(row.prices)) continue;
      const index = row.issues.findIndex(issue => issue?.issue_code === symbol && issue.instrument_type === 'bond');
      const price = row.prices[index];
      if (Number.isFinite(price) && price > 0) points.push([row.date, price]);
    }
    return points;
  }

  function lastClose(item, saved) {
    const matches = MarketPrices.instruments().filter(ref => ref.currency === item.currency &&
      ['equity','etf','equity_etf','bond_etf'].includes(String(ref.asset_type).toLowerCase()) &&
      (ref.isin ? ref.isin === item.isin : saved?.source === 'Yahoo Finance' && ref.ticker === saved.ticker));
    if (matches.length !== 1) return null;
    const quote = MarketPrices.rawQuote(matches[0]);
    if (!quote || !MarketCore.validDate(quote.date) || !Number.isFinite(quote.close) || quote.close <= 0) return null;
    return { source:quote.sourceLabel, points:data.mergePoints(shareCloses.get(matches[0].id) ?? [], [[quote.date,quote.close]]) };
  }

  function renderGaps() {
    const dailySGS = mas?.observations?.at(-1);
    const latestSGS = new Set((dailySGS?.issues ?? []).flatMap((issue, index) => {
      const price = dailySGS.prices?.[index];
      return issue?.instrument_type === 'bond' && Number.isFinite(price) && price > 0 ? [issue.issue_code] : [];
    }));
    const missingBonds = [], missingShares = [], currencies = [];
    for (const item of instruments) {
      const saved = observed.get(item.key);
      if (item.group === 'Bonds' && bondFeedsChecked && !fedInvest?.series.has(item.key) &&
          ![...(marketBonds.get(item.key)?.rows.values() ?? [])].some(quote => quote.bid > 0) &&
          !(saved?.source === 'MAS' && latestSGS.has(saved.ticker))) missingBonds.push(item);
      if (item.group === 'Shares' && shareFeedChecked && !lastClose(item, saved)) missingShares.push(item);
      if (item.group === 'FX') currencies.push(item);
    }
    const groups = [
      ['Bonds without a matched daily price feed', missingBonds],
      ['Shares and ETFs without a matched daily close', missingShares],
      ['FX pairs on weekly H.10 updates', currencies]
    ];
    const entries = groups.filter(([, rows]) => rows.length).map(([label, rows]) => {
      const section = node('div');
      const list = node('ul');
      list.append(...rows.map(row => node('li', row.pair ?? row.name+' · '+row.currency)));
      section.append(node('strong', label+' · '+rows.length), list);
      return section;
    });
    $('history-gaps-list').replaceChildren(...entries);
    $('history-gaps').hidden = !checkedAt || !entries.length;
  }

  function seriesFor(item) {
    if (item.group === 'FX') {
      const fx = fed?.fx.find(row => row.key === item.key);
      return fx ? [{ source:'Federal Reserve H.10', basis:fx.basis, points:fx.points }] : [];
    }
    const saved = observed.get(item.key);
    const series = saved ? [saved] : [];
    if (item.group === 'Shares' && item.isin) {
      const close = lastClose(item, saved);
      if (close) {
        if (saved?.source === close.source) {
          const newer = close.points.filter(([date]) => date > saved.points.at(-1)[0]);
          series[0] = { ...saved, points:data.mergePoints(saved.points, newer) };
        } else series.push({ ...close, basis:'Exchange daily close' });
      }
    }
    if (item.group === 'Bonds') {
      const published = fedInvest?.series.get(item.key);
      if (published?.length) {
        const entry = { source:'FedInvest', basis:'TreasuryDirect end-of-day price', points:published };
        if (saved?.source === 'FedInvest') {
          series[0] = { ...entry, points:data.mergePoints(saved.points, published) };
        } else series.push(entry);
      }
      if (saved?.source === 'MAS' && saved.ticker) {
        const latest = saved.points.at(-1)[0];
        series[0] = { ...saved, points:data.mergePoints(saved.points, sgsPoints(saved.ticker).filter(([day]) => day > latest)) };
      }
      const bond = marketBonds.get(item.key);
      if (bond?.rows.size) {
        const points = data.mergePoints([], [...bond.rows].filter(([, quote]) => Number.isFinite(quote.bid) && quote.bid > 0)
          .map(([day, quote]) => [day, quote.bid]));
        if (points.length && saved?.source === bond.source) {
          const newer = points.filter(([date]) => date > saved.points.at(-1)[0]);
          series[0] = { ...saved, points:data.mergePoints(saved.points, newer) };
        } else if (points.length) series.push({ source:bond.source, basis:'Dated bid', points });
      }
      const strip = strips.get(item.key);
      const terms = treasury?.get(item.key);
      if (terms || strip) {
        if (!cache.has(item.key)) {
          const start = current.history?.start ?? '';
          const model = curves => terms ? data.treasuryPrices(terms, curves, start) : data.stripPrices(strip, curves, start);
          const fred = fed?.curves ?? [];
          const recent = supplemental.filter(([date]) => date > (fred.at(-1)?.[0] ?? ''));
          const basis = strip ? 'Estimated principal STRIP price' : 'Estimated clean price';
          cache.set(item.key, [
            { source:'FRED H.15', basis, points:model(fred), estimated:true },
            { source:'U.S. Treasury curve', basis, points:model(recent), estimated:true }
          ].filter(entry => entry.points.length));
        }
        series.push(...cache.get(item.key));
      }
    }
    return series;
  }

  function draw() {
    if (!chartDates.length || panel.hidden) return;
    const index = Number(cursor.value);
    const day = chartDates[index];
    const dateRows = chartDates.map(date => [date,date,date]);
    const indices = new Map(chartDates.map((date, i) => [date,i]));
    const span = (new Date(chartDates.at(-1)) - new Date(chartDates[0])) / 86400000;
    const lines = readings.map(({ points, ink, estimated }) => ({
      points:points.map(([quote, value]) => ({ quote, value, index:indices.get(quote) })),
      color:ink, dash:estimated ? [5,3] : undefined, maxGapDays:estimated ? 9 : 19
    }));
    plot = StocksBeta2Charts.drawPlot(canvas, lines, dateRows, {
      from:0, to:dateRows.length-1, cursor:index,
      axis:span < 55 ? 'days' : span < 731 ? 'quarter' : 'year'
    }, { isPrice:true, formatAxis:amount });
    const description = [formatDate(day)];
    for (const entry of readings) {
      const price = entry.points.find(([date]) => date === day);
      if (price) description.push(entry.source+' · '+entry.basis+' '+amount(price[1]));
    }
    $('history-reading').textContent = description.join('  |  ');
    cursor.setAttribute('aria-valuetext',description.join(', '));
  }

  function render() {
    const item = instruments[Number(select.value)];
    selectedKey = item?.key;
    const all = item ? seriesFor(item) : [];
    const end = all.map(entry => entry.points.at(-1)?.[0]).filter(Boolean).sort().at(-1);
    const start = end && DailyBondPrices.offsetMonth(new Date(end+'T00:00:00Z'), -Number(period.value)).toISOString().slice(0,10);
    readings = all.map((entry, index) => ({ ...entry, ink:entry.estimated ? color[1] : color[index ? 2 : 0],
      points:entry.points.filter(([day]) => day >= start) })).filter(entry => entry.points.length);
    chartDates = [...new Set(readings.flatMap(entry => entry.points.map(([day]) => day)))].sort();
    const hasChart = chartDates.length > 0;
    $('history-chart').hidden = !hasChart;
    $('history-empty').hidden = hasChart;
    $('history-empty').textContent = item ? 'No dated observations are available for this instrument and period.'
      : 'Open your watchlist to view price history.';
    $('history-unit').textContent = item?.group === 'Bonds' ? item.currency+' per 100 face value' :
      item?.group === 'FX' ? item.key.slice(4)+' per '+item.key.slice(0,3) : item?.currency ?? '';
    $('history-series').replaceChildren(...readings.map(entry => {
      const last = entry.points.at(-1);
      const summary = node('div', '', 'history-stat');
      summary.classList.toggle('estimated', !!entry.estimated);
      summary.append(node('span', entry.source+' · '+entry.basis), node('strong', amount(last[1])),
        node('small', formatDate(last[0])+' · '+entry.points.length.toLocaleString('en-GB')+' observations'));
      return summary;
    }));
    $('history-model-note').hidden = !readings.some(entry => entry.estimated);
    $('history-strip-note').hidden = !strips.has(item?.key);
    cursor.max = String(Math.max(0,chartDates.length-1));
    cursor.value = cursor.max;
    cursor.disabled = chartDates.length < 2;
    draw();
  }

  function open(row) {
    selectedKey = row.pair ?? data.quoteId(row);
    if (location.hash !== '#'+view) location.hash = view;
  }

  function show(list, visible) {
    panel.hidden = !visible;
    if (list !== current) {
      current = list;
      observed = new Map(list?.history?.observed.map(entry => [entry.key,entry]) ?? []);
      strips = new Map(list?.history?.strips?.map(entry => [entry.key,entry]) ?? []);
      cache = new Map();
      instruments = [];
      $('history-gaps').open = false;
      $('history-gaps').hidden = true;
      $('history-gaps-list').replaceChildren();
      const groups = [
        ['Bonds',list?.bonds ?? []], ['FX',list?.fx ?? []], ['Shares',list?.shares ?? []]
      ];
      select.replaceChildren(...groups.filter(([, rows]) => rows.length).map(([group, rows]) => {
        const options = node('optgroup');
        options.label = group;
        for (const row of rows) {
          const key = row.pair ?? data.quoteId(row) ?? group+instruments.length;
          const option = node('option', row.pair ?? row.name+' · '+row.currency);
          option.value = String(instruments.length);
          instruments.push({ ...row, group, key });
          options.append(option);
        }
        return options;
      }));
    }
    if (!visible && list) return;
    const wanted = instruments.findIndex(item => item.key === selectedKey);
    select.value = String(wanted >= 0 ? wanted : 0);
    select.disabled = !instruments.length;
    period.disabled = !instruments.length;
    $('history-refresh').disabled = !instruments.length || !!refreshing;
    render();
    renderGaps();
    refresh();
  }

  select.addEventListener('change', render);
  period.addEventListener('change', render);
  cursor.addEventListener('input', draw);
  $('history-refresh').addEventListener('click', () => refresh(true));
  canvas.addEventListener('click', event => {
    if (!plot || chartDates.length < 2) return;
    const origin = canvas.getBoundingClientRect().left;
    const position = event.clientX-origin;
    let closest = 0, distance = Infinity;
    for (let i = 0; i < chartDates.length; i++) {
      const diff = Math.abs(plot.forIndex(i)-position);
      if (diff < distance) { distance=diff; closest=i; }
    }
    cursor.value = String(closest);
    draw();
  });
  new ResizeObserver(draw).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !panel.hidden) refresh();
  });
  window.setInterval(() => {
    if (!document.hidden && !panel.hidden) refresh();
  }, checkInterval);
  window.WatchlistHistory = { show, open, latestFedInvest, refreshFedInvest };
})();
