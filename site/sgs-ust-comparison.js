(() => {
  'use strict';

  const day = 86400000;
  const tenors = ['1Y', '10Y'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hubData = new URL('https://notwins.github.io/market-intelligence-hub/data/');
  const masHistory = 'https://data.gov.sg/datasets/d_5fe5a4bb4a1ecc4d8a56a095832e2b24/view';
  const masDaily = 'https://eservices.mas.gov.sg/statistics/fdanet/SgsBenchmarkIssuePrices.aspx';
  const treasury = 'https://www.federalreserve.gov/releases/h15/';
  const defaultFx = 'USD/SGD';
  const historyApi = 'https://data.gov.sg/api/action/datastore_search?resource_id=d_5fe5a4bb4a1ecc4d8a56a095832e2b24&limit=20';
  const events = [
    ['2008-11-25', 'Fed QE1', 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20081125b.htm'],
    ['2010-11-03', 'Fed QE2', 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20101103a.htm'],
    ['2012-09-13', 'Fed QE3', 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20120913a.htm'],
    ['2015-01-15', 'SNB floor ends', 'https://www.snb.ch/en/mmr/reference/pre_20150115/source/pre_20150115.en.pdf'],
    ['2018-07-06', 'U.S.–China tariffs', 'https://ustr.gov/about-us/policy-offices/press-office/press-releases/2018/june/ustr-issues-tariffs-chinese-products'],
    ['2020-03-15', 'Fed pandemic response', 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20200315a.htm'],
    ['2022-03-16', 'Fed hikes begin', 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20220316a.htm'],
    ['2024-09-18', 'Fed cuts 50 bp', 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20240918a.htm'],
    ['2025-12-10', 'Fed cuts 25 bp', 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20251210a.htm'],
    ['2026-04-14', 'MAS tightens', 'https://www.mas.gov.sg/monetary-policy/past-monetary-policy-decisions'],
    ['2026-07-27', 'MAS tightens', 'https://www.mas.gov.sg/news/monetary-policy-statements/2026/mas-monetary-policy-statement-27jul26']
  ];
  const valid = Number.isFinite;
  const iso = timestamp => new Date(timestamp).toISOString().slice(0, 10);
  const periodEnd = period => {
    const [year, month] = period.split('-').map(Number);
    return iso(Date.UTC(year,month,0));
  };
  const signed = value => (value > 0 ? '+' : '') + String(Math.round(value));
  const dateFormat = new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
  const monthFormat = new Intl.DateTimeFormat('en-GB', {month:'short', year:'numeric', timeZone:'UTC'});
  const displayDate = value => dateFormat.format(Date.parse(value));
  const displayMonth = value => monthFormat.format(Date.parse(value));

  function loadMonthly(payload, tenor) {
    const label = tenor === '1Y' ? 'Government Securities - 1-Year Treasury Bills Yield' : 'Government Securities - 10-Year Bond Yield';
    const record = payload?.result?.records?.find?.(row => row.DataSeries === label);
    const result = new Map();
    for (const [key, value] of Object.entries(record || {})) {
      const match = /^(\d{4})([A-Z][a-z]{2})$/.exec(key);
      if (!match || value === '' || value == null || !valid(Number(value))) continue;
      const month = months.indexOf(match[2]);
      if (month >= 0) result.set(match[1] + '-' + String(month + 1).padStart(2, '0'), Number(value));
    }
    return result;
  }

  const isDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && valid(Date.parse(date));
  const latestPoint = entries => {
    let last;
    for (const [date, value] of entries) {
      if (!last || date > last.date) last = {date, value};
    }
    return last;
  };

  // Published daily series can arrive at different times. The compact feed also
  // supplies the latest quotes while the full histories are downloading.
  function fredPoints(id, fed, latest, allow = valid) {
    const series = fed?.series?.find(s => s.id === id);
    const quote = latest?.series?.find(s => s.id === id);
    const points = new Map((series?.points || []).filter(([date,value]) => allow(value) && isDate(date)));
    if (allow(quote?.value) && isDate(quote.date) && !points.has(quote.date)) points.set(quote.date, quote.value);
    return points;
  }

  function monthEnds(points) {
    const result = new Map();
    for (const [date, value] of points) {
      const period = date.slice(0, 7);
      if (Date.parse(periodEnd(period)) - Date.parse(date) > 5 * day) continue;
      if (!result.has(period) || date > result.get(period).date) result.set(period, {date, value});
    }
    return result;
  }

  function fxRates(id, fed, latest) {
    const points = fredPoints(id, fed, latest, value => valid(value) && value > 0);
    const series = (fed || latest)?.series?.find(s => s.id === id);
    return {latest:latestPoint(points), months:monthEnds(points), derived:!!series?.derived};
  }

  function compare(masMonth, masCloses, fed, saved, latest) {
    return Object.fromEntries(tenors.map(tenor => {
      const treasuryByDate = fredPoints('UST ' + tenor, fed, latest);
      const usEnds = monthEnds(treasuryByDate);
      const monthly = loadMonthly(fed && masMonth, tenor);
      const paired = Array.from(monthly, ([period, sgs]) => {
        const us = usEnds.get(period);
        return us && {date:periodEnd(period), usDate:us.date, ust:us.value, sgs};
      }).filter(Boolean).sort((a,b) => a.date.localeCompare(b.date));
      const backup = (saved?.[tenor]?.history || []).flatMap(row => {
        if (!fed) return [row];
        const us = usEnds.get(row.date.slice(0,7));
        return us ? [{...row, usDate:us.date, ust:us.value}] : [];
      });
      const savedHistory = !paired.length || paired.at(-1).date < backup.at(-1)?.date;
      const history = savedHistory ? backup : paired;
      const index = masCloses?.tenors?.findIndex(item => item.label === tenor);
      const closes = new Map();
      let daily;
      for (const {date, values} of masCloses?.observations || []) {
        if (!valid(values?.[index]) || !isDate(date)) continue;
        closes.set(date, values[index]);
        if (treasuryByDate.has(date) && (!daily || date > daily.date)) {
          daily = {date, ust:treasuryByDate.get(date), sgs:values[index]};
        }
      }
      return [tenor, {history, savedHistory, daily, ust:latestPoint(treasuryByDate), sgs:latestPoint(closes)}];
    }));
  }

  function axis(values, spread = false) {
    const min = Math.min(...values, ...(spread ? [0] : []));
    const max = Math.max(...values, ...(spread ? [0] : []));
    const padding = Math.max((max - min) * .035, spread ? 2 : .03);
    const target = (max - min + 2 * padding) / 4;
    const base = 10 ** Math.floor(Math.log10(target));
    const step = Math.max(spread ? 1 : .05, [1, 2, 2.5, 5, 10].find(value => value * base >= target) * base);
    const low = Math.floor((min >= 0 && min < padding ? 0 : min - padding) / step);
    const high = Math.ceil((max + padding) / step);
    return Array.from({length:high - low + 1}, (_, index) => Number(((low + index) * step).toFixed(6)));
  }

  const spreadOf = point => (point.ust - point.sgs) * 100;

  function dateTicks(start, end, width) {
    const span = (end - start) / day;
    const slots = width < 400 ? 3 : width < 560 ? 4 : 7;
    const dataStart = new Date(start);
    const firstMonth = dataStart.getUTCFullYear() * 12 + dataStart.getUTCMonth();
    const step = [1, 2, 3, 6, 12, 24, 36, 60, 120].find(n => n >= span / 30.4375 / slots) || 120;
    const ticks = [];
    for (let index = Math.ceil(firstMonth / step) * step; ; index += step) {
      const value = Date.UTC(Math.floor(index / 12), index % 12, 1);
      if (value > end) break;
      if (value >= start) ticks.push({
        value, label:step >= 12 ? String(new Date(value).getUTCFullYear()) : displayMonth(iso(value))
      });
    }
    return ticks;
  }

  function pathSegments(points, x, y, value) {
    let path = '';
    let prior;
    for (const point of points) {
      const stamp = Date.parse(point.date);
      const consecutive = prior != null && (stamp - prior) / day <= 35;
      path += (consecutive ? ' L' : ' M') + x(stamp).toFixed(1) + ' ' + y(value(point)).toFixed(1);
      prior = stamp;
    }
    return path;
  }

  function eventStamps(marks, x, left, right, wide) {
    const laneEnds = [];
    const markerLayouts = marks.map(([date,label], index) => {
      const px = x(Date.parse(date));
      const name = wide ? label : String(index + 1);
      const size = wide ? name.length * 6.8 + 14 : 22;
      const box = Math.max(left, Math.min(px - size / 2, right - size));
      const available = laneEnds.findIndex(edge => edge + 8 < box);
      const lane = available < 0 ? laneEnds.length : available;
      laneEnds[lane] = box + size;
      const row = lane * 25 + 2;
      return {date,label,name,px,box,size,row};
    });
    const markup = bottom => markerLayouts.map(({date,label,name,px,box,size,row}) => '<g class="sgsc-event"><title>' + label + ' · ' + displayDate(date) + '</title>' +
        '<line x1="' + px + '" x2="' + px + '" y1="' + (row + 20) + '" y2="' + bottom + '"/>' +
        '<rect x="' + box + '" y="' + row + '" width="' + size + '" height="20" rx="5"/>' +
        '<text x="' + (box + size / 2) + '" y="' + (row + 14) + '" text-anchor="middle">' + name + '</text></g>').join('');
    return { markup, top: Math.max(12, laneEnds.length * 25 + 9) };
  }

  function legacyEvents(first, last, left, right) {
    const marks = events.filter(([date]) => Date.parse(date) >= first && Date.parse(date) <= last);
    const x = stamp => left + (stamp - first) / (last - first || 1) * (right - left);
    const {markup,top} = eventStamps(marks,x,left,right,true);
    const labels = bottom => dateTicks(first,last,right-left).map(({value,label}) => '<text class="sgsc-tick" x="' + x(value) + '" y="' + (bottom + 21) + '" text-anchor="middle">' + label + '</text>').join('');
    return { markup:bottom => markup(bottom) + labels(bottom), top };
  }

  function chart(points, start, end, marks, width, spread = false) {
    const traces = spread ? [['spread', spreadOf]] : [['ust', point => point.ust], ['sgs', point => point.sgs]];
    const ticks = axis(points.flatMap(point => traces.map(([,read]) => read(point))), spread);
    const left = 54, right = width - 22;
    const x = stamp => left + (stamp - start) / (end - start) * (right - left);
    const plotHeight = spread ? 106 : width < 480 ? 156 : 200;
    const {markup,top} = eventStamps(marks,x,left,right,width >= 680);
    const bottom = top + plotHeight;
    const height = bottom + 31;
    const y = value => bottom - (value - ticks[0]) / (ticks.at(-1) - ticks[0]) * (bottom - top);
    const dates = dateTicks(start, end, width);
    const percent = value => value + '%';
    const grids = ticks.map(value => '<line class="sgsc-grid' + (spread && value === 0 ? ' sgsc-zero' : '') +
      '" x1="' + left + '" x2="' + right + '" y1="' + y(value) + '" y2="' + y(value) + '"/>' +
      '<text class="sgsc-tick" x="' + (left - 7) + '" y="' + (y(value) + 4) + '" text-anchor="end">' +
      (spread ? value + ' bp' : percent(value)) + '</text>').join('');
    const labels = dates.map(({value,label}) => {
      const px = x(value);
      const labelX = Math.max(30,Math.min(width - 30,px));
      return '<line class="sgsc-grid sgsc-date-grid" x1="' + px + '" x2="' + px + '" y1="' + top + '" y2="' + bottom + '"/>' +
        '<text class="sgsc-tick" x="' + labelX + '" y="' + (bottom + 20) + '" text-anchor="middle">' + label + '</text>';
    }).join('');
    const paths = traces.map(([name, read]) => {
      const last = points.at(-1);
      return '<path class="sgsc-' + name + '" d="' + pathSegments(points,x,y,read) + '"/>' +
        '<circle class="sgsc-end sgsc-' + name + '" cx="' + x(Date.parse(last.date)) + '" cy="' + y(read(last)) + '" r="3"/>';
    }).join('');
    return '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" data-year-subject="history" aria-label="' +
      (spread ? 'Month-end UST minus SGS spread in basis points' : 'Month-end U.S. Treasury and SGS yields in percent') +
      '">' + grids + labels + markup(bottom) + paths + '</svg>';
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {compare, fxRates, axis, dateTicks, pathSegments, spreadOf};
    return;
  }

  window.SgsUstChartTools = {axis, legacyEvents};
  const scriptUrl = document.currentScript?.src;
  const assetBase = new URL('.', scriptUrl || location.href);
  const marketBase = assetBase.hostname === hubData.hostname || ['localhost','127.0.0.1'].includes(assetBase.hostname)
    ? new URL('data/', assetBase) : hubData;
  const getJson = async url => {
    const response = await (globalThis.MarketData?.request||fetch)(url, {cache:'no-cache', signal:globalThis.AbortSignal?.timeout?.(45000)});
    if (!response.ok) throw new Error('Market data request failed');
    return response.json();
  };

  // The host can recreate the component during navigation. Share in-flight
  // requests, but revalidate the feeds on later visits to this view.
  let requests;
  function refresh() {
    if (requests && Date.now() - requests.started < 300000) return requests;
    const state = {started:Date.now(), pending:new Set(), listeners:new Set()};
    requests = state;
    function load(key, promise) {
      state.pending.add(key);
      promise.then(data => { state[key] = data; }, () => {}).finally(() => {
        state.pending.delete(key);
        for (const listener of state.listeners) listener();
      });
    }
    load('saved', window.SgsUstComparisonSnapshot ? Promise.resolve(window.SgsUstComparisonSnapshot) :
      getJson(new URL('sgs-ust-comparison-snapshot.json', assetBase)));
    if (location.protocol !== 'file:') {
      load('latest', getJson(new URL('fred-latest.json', marketBase)));
      load('closes', getJson(new URL('sgs-daily-snapshot.json', marketBase)));
      load('fed', getJson(new URL('fred-daily.json', marketBase)));
      load('month', getJson(historyApi));
    }
    return state;
  }

  customElements.define('sgs-ust-comparison', class extends HTMLElement {
    connectedCallback() {
      if (!this.initialized) {
        this.initialized = true;
        this.innerHTML = '<section class="sgsc-card" aria-label="SGS and U.S. Treasury yield comparison">' +
          '<h3>Compare SGS &amp; U.S. Treasury yields with FX</h3>' +
          '<div class="sgsc-controls"><div class="sgsc-tenors" role="group" aria-label="Bond maturity">' +
          '<button type="button" data-tenor="1Y" aria-pressed="false">Compare 1Y</button>' +
          '<button type="button" data-tenor="10Y" aria-pressed="true">Compare 10Y</button></div>' +
          '<label>History window <select data-window><option value="1">Last 1 year</option><option value="5">Last 5 years</option>' +
          '<option value="10" selected>Last 10 years</option><option value="0">All available</option></select></label>' +
          '<label>FX pair <select data-fx><option>USD/SGD</option></select></label>' +
          '<label><input type="checkbox" data-spread checked> Show spread chart</label>' +
          '<label><input type="checkbox" data-events checked> Show events</label></div>' +
          '<p class="sgsc-status" role="status">Loading SGS and U.S. Treasury observations…</p>' +
          '<div class="sgsc-summary" aria-live="polite"></div><p class="sgsc-basis"></p>' +
          '<p class="sgsc-warning" role="status" hidden></p><div class="sgsc-plots"></div>' +
          '<div class="sgsc-event-list"></div><details class="sgsc-data"><summary>Month-end observations</summary><div></div></details>' +
          '<p class="sgsc-sources">Monthly SGS yields are official end-of-period figures. UST and FX each use the last observation within five days of month-end. ' +
          'The spread uses the latest day with both yields. A positive spread means UST yields more. FX shows units of the second currency per unit of the first. ' +
          '<a href="' + masHistory + '" target="_blank" rel="noopener">MAS month-end</a> · ' +
          '<a href="' + masDaily + '" target="_blank" rel="noopener">MAS daily</a> · ' +
          '<a href="' + treasury + '" target="_blank" rel="noopener">Federal Reserve H.15</a> · ' +
          '<a href="https://www.federalreserve.gov/releases/h10/" target="_blank" rel="noopener">Fed H.10</a> · ' +
          '<a href="https://notwins.github.io/market-intelligence-hub/fred-feed.html" target="_blank" rel="noopener">FRED yields &amp; FX</a></p></section>';
        this.tenor = '10Y';
        this.addEventListener('click', event => {
          const button = event.target.closest('button[data-tenor]');
          if (!button) return;
          this.tenor = button.dataset.tenor;
          this.querySelectorAll('button[data-tenor]').forEach(item => item.setAttribute('aria-pressed', item === button));
          this.render();
        });
        this.addEventListener('change', () => this.render());
      }
      const start = () => {
        this.observer?.disconnect();
        if (typeof ResizeObserver === 'function') {
          this.resize = new ResizeObserver(() => this.draw());
          this.resize.observe(this.querySelector('.sgsc-plots'));
        }
        this.feeds = refresh();
        this.update = () => {
          const {month, closes, fed, saved, latest} = this.feeds;
          this.data = compare(month, closes, fed, saved, latest);
          const picker = this.querySelector('[data-fx]');
          const pairs = (fed?.series || latest?.series || []).filter(s =>
            s.family === 'fx' && /^[A-Z]{3}\/[A-Z]{3}$/.test(s.id)).map(s => s.id);
          for (const pair of pairs) {
            if (![...picker.options].some(option => option.value === pair)) picker.add(new Option(pair, pair));
          }
          this.render();
        };
        this.feeds.listeners.add(this.update);
        this.update();
      };
      if (typeof IntersectionObserver === 'function') {
        this.observer = new IntersectionObserver(entries => {
          if (entries.some(entry => entry.isIntersecting)) start();
        }, {rootMargin:'250px'});
        this.observer.observe(this);
      } else start();
    }

    disconnectedCallback() {
      this.observer?.disconnect();
      this.resize?.disconnect();
      this.feeds?.listeners.delete(this.update);
    }

    render() {
      if (!this.data) return;
      const {daily, history, sgs, ust, savedHistory} = this.data[this.tenor];
      const {fed, latest, pending} = this.feeds;
      const pair = this.querySelector('[data-fx]').value;
      const fx = fxRates(pair, fed, latest);
      const years = Number(this.querySelector('[data-window]').value);
      const last = history.at(-1);
      const waitingFred = pending.has('fed') || pending.has('latest');
      const card = (label, value, date, waiting) =>
        '<p><strong>' + label + '</strong><b>' + (value || '—') + '</b><small>' +
        (date ? displayDate(date) : waiting ? 'Loading…' : 'Unavailable') + '</small></p>';
      this.querySelector('.sgsc-status').textContent = this.tenor === '1Y' ?
        '1-year U.S. Treasury vs. 1-year Singapore Treasury bill' : '10-year U.S. Treasury vs. 10-year Singapore Government bond';
      this.querySelector('.sgsc-summary').innerHTML =
        card('UST ' + this.tenor + ' · FRED', ust && ust.value.toFixed(2) + '%', ust?.date, waitingFred) +
        card('SGS ' + this.tenor + ' · MAS', sgs && sgs.value.toFixed(2) + '%', sgs?.date, pending.has('closes')) +
        card('UST − SGS', daily && signed(spreadOf(daily)) + ' bp', daily?.date, waitingFred || pending.has('closes')) +
        card(pair + (fx.derived ? ' · Cross' : ' · FRED'), fx.latest?.value.toFixed(4), fx.latest?.date, waitingFred);
      this.querySelector('.sgsc-basis').textContent = (daily ?
        'Spread on ' + displayDate(daily.date) + ' uses ' + daily.ust.toFixed(2) + '% UST and ' + daily.sgs.toFixed(2) + '% SGS. ' : '') +
        'The Fed publishes daily FX rates weekly.' + (fx.derived ? ' This cross uses same-day FRED rates.' : '');
      const notices = [];
      if (savedHistory && last) notices.push((pending.has('month') || pending.has('fed') ?
        'Checking for updates. Saved history through ' : 'Showing saved month-end history through ') + displayMonth(last.date) + '.');
      if (!pending.has('fed') && !fed) notices.push('Daily FRED history unavailable. Dashes indicate unavailable observations.');
      if (!pending.has('closes') && !sgs) notices.push('MAS daily yields unavailable.');
      if (!pending.size && sgs && ust && !daily) notices.push('No shared trading date for the spread.');
      const warning = this.querySelector('.sgsc-warning');
      warning.hidden = !notices.length;
      warning.textContent = notices.join(' ');
      const details = this.querySelector('.sgsc-data');
      details.hidden = !last;
      if (!last) {
        this.points = this.drawnPoints = null;
        this.querySelector('.sgsc-event-list').replaceChildren();
        details.querySelector('div').replaceChildren();
        this.querySelector('.sgsc-plots').textContent = pending.size ? 'Loading monthly observations…' : 'Monthly observations unavailable. Reload to retry.';
        return;
      }
      const end = Date.parse(last.date);
      const firstYear = Number(last.date.slice(0,4)) - years;
      const cutoff = Date.UTC(firstYear, Number(last.date.slice(5,7)), 1);
      const points = years ? history.filter(point => Date.parse(point.date) >= cutoff) : history;
      const fullStart = Date.parse(history[0].date.slice(0,7) + '-01');
      const start = years ? Math.max(cutoff, fullStart) : fullStart;
      this.points = points;
      this.extent = [start,end];
      this.marks = this.querySelector('[data-events]').checked ?
        events.filter(([date]) => Date.parse(date) >= start && Date.parse(date) <= end) : [];
      this.showSpread = this.querySelector('[data-spread]').checked;
      this.querySelector('.sgsc-event-list').innerHTML = this.marks.length ?
        '<ul aria-label="Historical events">' + this.marks.map(([date,label,url], index) =>
          '<li><a href="' + url + '" target="_blank" rel="noopener"><span>' + (index + 1) +
          '</span> ' + label + ' · ' + displayDate(date) + '</a></li>').join('') + '</ul>' :
        (this.querySelector('[data-events]').checked ? '<p>No selected events in this history window.</p>' : '');
      details.querySelector('summary').textContent = 'Month-end observations · ' + pair + ' · through ' + displayMonth(last.date);
      details.querySelector('div').innerHTML = '<div class="sgsc-observations" role="table" aria-label="Month-end yields and FX">' +
        '<div role="row">' + ['Month','UST date','UST','SGS','<span class="sgsc-wide">UST − SGS</span><span class="sgsc-narrow">Spread</span>',pair,'FX date'].map(label => '<strong role="columnheader">' + label + '</strong>').join('') + '</div>' +
        [...points].reverse().map(point => {
          const rate = fx.months.get(point.date.slice(0,7));
          return '<div role="row"><strong role="rowheader">' + displayMonth(point.date) + '</strong>' +
            [displayDate(point.usDate), point.ust.toFixed(2) + '%', point.sgs.toFixed(2) + '%', signed(spreadOf(point)) + ' bp',
              rate ? rate.value.toFixed(4) : '—', rate ? displayDate(rate.date) : '—']
              .map(value => '<span role="cell">' + value + '</span>').join('') + '</div>';
        }).join('') + '</div>';
      this.draw();
    }

    draw() {
      if (!this.points) return;
      const plots = this.querySelector('.sgsc-plots');
      const width = Math.max(240, Math.floor(plots.getBoundingClientRect().width));
      const drawKey = [width, this.tenor, this.extent.join(','), this.marks.length, this.showSpread];
      if (this.drawKey === drawKey.join('|') && this.drawnPoints === this.points) return;
      this.drawKey = drawKey.join('|');
      this.drawnPoints = this.points;
      const [start,end] = this.extent;
      plots.innerHTML = '<h4>Month-end yields</h4><div class="sgsc-legend"><span>UST ' + this.tenor +
        '</span><span>SGS ' + this.tenor + '</span></div>' +
        chart(this.points,start,end,this.marks,width) +
        (this.showSpread ? '<h4>UST − SGS spread</h4>' + chart(this.points,start,end,[],width,true) : '');
    }
  });
})();
