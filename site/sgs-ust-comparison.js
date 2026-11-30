(() => {
  'use strict';

  const day = 86400000;
  const tenors = ['1Y', '10Y'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hubData = new URL('https://notwins.github.io/market-intelligence-hub/data/');
  const masHistory = 'https://data.gov.sg/datasets/d_5fe5a4bb4a1ecc4d8a56a095832e2b24/view';
  const masDaily = 'https://eservices.mas.gov.sg/statistics/fdanet/SgsBenchmarkIssuePrices.aspx';
  const treasury = 'https://www.federalreserve.gov/releases/h15/';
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
    const record = payload.result?.records.find(row => row.DataSeries === label);
    if (!record) throw new Error('Missing MAS benchmark series');
    const result = new Map();
    for (const [key, value] of Object.entries(record)) {
      const match = /^(\d{4})([A-Z][a-z]{2})$/.exec(key);
      if (!match || value === '' || value == null || !valid(Number(value))) continue;
      const month = months.indexOf(match[2]);
      if (month >= 0) result.set(match[1] + '-' + String(month + 1).padStart(2, '0'), Number(value));
    }
    return result;
  }

  function compare(masMonth, masCloses, fed) {
    return Object.fromEntries(tenors.map(tenor => {
      const monthly = loadMonthly(masMonth, tenor);
      const points = fed.series.find(series => series.id === 'UST ' + tenor)?.points || [];
      const treasuryByDate = new Map(points.filter(([,value]) => valid(value)));
      const latestByMonth = new Map();
      for (const [date, value] of treasuryByDate) {
        const period = date.slice(0, 7);
        if (Date.parse(periodEnd(period)) - Date.parse(date) > 5 * day) continue;
        const prior = latestByMonth.get(period);
        if (!prior || date > prior[0]) latestByMonth.set(period, [date,value]);
      }
      const history = Array.from(monthly, ([period, sgs]) => {
        const us = latestByMonth.get(period);
        return us && {date:periodEnd(period), usDate:us[0], ust:us[1], sgs};
      }).filter(Boolean).sort((a,b) => a.date.localeCompare(b.date));
      const index = masCloses.tenors.findIndex(item => item.label === tenor);
      const daily = masCloses.observations.filter(({date, values}) => valid(values[index]) && treasuryByDate.has(date))
        .map(({date,values}) => ({date, ust:treasuryByDate.get(date), sgs:values[index]}))
        .sort((a,b) => a.date.localeCompare(b.date)).at(-1);
      if (!history.length) throw new Error('No paired month-end observations');
      return [tenor, {history, daily}];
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
    module.exports = {compare, axis, dateTicks, pathSegments, spreadOf};
    return;
  }

  window.SgsUstChartTools = {axis, legacyEvents};
  const scriptUrl = document.currentScript?.src;
  const assetBase = new URL('.', scriptUrl || location.href);
  const marketBase = assetBase.hostname === hubData.hostname ? new URL('data/', assetBase) : hubData;
  const getJson = async url => {
    const response = await fetch(url, {signal:globalThis.AbortSignal?.timeout?.(12000)});
    if (!response.ok) throw new Error('Market data request failed');
    return response.json();
  };
  const snapshot = () => window.SgsUstComparisonSnapshot ? Promise.resolve(window.SgsUstComparisonSnapshot) :
    getJson(new URL('sgs-ust-comparison-snapshot.json', assetBase));
  let initialData;
  let updatedData;
  function refresh() {
    if (location.protocol === 'file:') return snapshot();
    if (!updatedData) {
      const month = getJson(historyApi);
      const closes = getJson(new URL('sgs-daily-snapshot.json', marketBase));
      const fed = getJson(new URL('fred-daily.json', marketBase));
      updatedData = Promise.all([month,closes,fed]).then(data => compare(...data));
      updatedData.catch(() => { updatedData = undefined; });
    }
    return updatedData;
  }

  customElements.define('sgs-ust-comparison', class extends HTMLElement {
    connectedCallback() {
      if (!this.initialized) {
        this.initialized = true;
        this.innerHTML = '<section class="sgsc-card" aria-label="SGS and U.S. Treasury yield comparison">' +
          '<h3>Compare SGS &amp; U.S. Treasury yields</h3>' +
          '<div class="sgsc-controls"><div class="sgsc-tenors" role="group" aria-label="Bond maturity">' +
          '<button type="button" data-tenor="1Y" aria-pressed="false">Compare 1Y</button>' +
          '<button type="button" data-tenor="10Y" aria-pressed="true">Compare 10Y</button></div>' +
          '<label>History window <select><option value="1">Last 1 year</option><option value="5">Last 5 years</option>' +
          '<option value="10" selected>Last 10 years</option><option value="0">All available</option></select></label>' +
          '<label><input type="checkbox" data-spread checked> Show spread chart</label>' +
          '<label><input type="checkbox" data-events checked> Show events</label></div>' +
          '<p class="sgsc-status" role="status">Loading SGS and U.S. Treasury observations…</p>' +
          '<div class="sgsc-summary" aria-live="polite"></div><div class="sgsc-plots"></div>' +
          '<div class="sgsc-event-list"></div><details class="sgsc-data"><summary>Month-end observations</summary><div></div></details>' +
          '<p class="sgsc-sources">Monthly SGS values are official end-of-period yields. UST uses the last available H.15 reading within five days of month-end. ' +
          'The daily spread uses the latest date published by both markets. Positive spreads mean UST yields more than SGS. ' +
          '<a href="' + masHistory + '" target="_blank" rel="noopener">MAS month-end</a> · ' +
          '<a href="' + masDaily + '" target="_blank" rel="noopener">MAS daily</a> · ' +
          '<a href="' + treasury + '" target="_blank" rel="noopener">Federal Reserve H.15</a></p></section>';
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
        const show = data => {
          if (!this.isConnected || this.data === data) return;
          this.data = data;
          this.render();
        };
        const latest = refresh();
        initialData ||= snapshot();
        Promise.any([initialData, latest]).then(show).catch(() => {
          this.querySelector('.sgsc-status').textContent = 'Yield history is temporarily unavailable. Reload to try again.';
        });
        latest.then(show).catch(() => {});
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
    }

    render() {
      if (!this.data) return;
      const {daily, history} = this.data[this.tenor];
      const years = Number(this.querySelector('select').value);
      const last = history.at(-1);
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
      this.querySelector('.sgsc-status').textContent = this.tenor === '1Y' ?
        '1-year U.S. Treasury vs. 1-year Singapore Treasury bill' : '10-year U.S. Treasury vs. 10-year Singapore Government bond';
      const quote = daily || last;
      this.querySelector('.sgsc-summary').innerHTML =
        '<p><strong>UST ' + this.tenor + '</strong><b>' + quote.ust.toFixed(2) + '%</b></p>' +
        '<p><strong>SGS ' + this.tenor + '</strong><b>' + quote.sgs.toFixed(2) + '%</b></p>' +
        '<p><strong>UST − SGS</strong><b>' + signed(spreadOf(quote)) + ' bp</b></p>' +
        '<small>' + (daily ? 'Latest shared trading date · ' + displayDate(quote.date) :
          'Latest shared month · ' + displayMonth(quote.date)) + '</small>';
      this.querySelector('.sgsc-event-list').innerHTML = this.marks.length ?
        '<ul aria-label="Historical events">' + this.marks.map(([date,label,url], index) =>
          '<li><a href="' + url + '" target="_blank" rel="noopener"><span>' + (index + 1) +
          '</span> ' + label + ' · ' + displayDate(date) + '</a></li>').join('') + '</ul>' :
        (this.querySelector('[data-events]').checked ? '<p>No selected events in this history window.</p>' : '');
      this.querySelector('.sgsc-data > div').innerHTML = '<div class="sgsc-observations" role="table" aria-label="Month-end observations">' +
        '<div role="row">' + ['Month','UST date','UST','SGS','UST − SGS'].map(label => '<strong role="columnheader">' + label + '</strong>').join('') + '</div>' +
        [...points].reverse().map(point => '<div role="row">' +
          '<strong role="rowheader">' + displayMonth(point.date) + '</strong>' +
          [displayDate(point.usDate), point.ust.toFixed(2) + '%', point.sgs.toFixed(2) + '%', signed(spreadOf(point)) + ' bp']
            .map(value => '<span role="cell">' + value + '</span>').join('') + '</div>').join('') + '</div>';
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
