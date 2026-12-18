/* Vector charts and text for the NVDA accumulator report. */
(() => {
  'use strict';

  const M = window.AccumulatorFullPackModel;
  const market = window.AccumulatorFullPackMarket;
  const themes = window.AccumulatorFullPackThemes ?? require('./accumulator-full-pack-themes.js');
  const count = n => n.toLocaleString('en-US', {maximumFractionDigits: 0});
  const shareCount = n => count(n) + (n === 1 ? ' share' : ' shares');
  const fixed = (n, max = 2, min = 0) => n.toLocaleString('en-US', {minimumFractionDigits:min, maximumFractionDigits:max});
  const usd = (n, max = 2, min = 0) => (n < 0 ? '-$' : '$') + fixed(Math.abs(n), max, min);
  const exact = n => usd(n, 6, 2);
  const total = n => usd(n, 2, 2);
  const pnl = n => (n > 0 ? '+' : '') + usd(n, 0);
  const percent = (n, max = 2) => fixed(n, max) + '%';
  const signedPct = n => (n > 0 ? '+' : '') + percent(n);
  const multiple = n => Number.isFinite(n) ? fixed(n, 2, 2) + 'x' : 'Unavailable';
  const billions = n => Number.isFinite(n) ? '$' + fixed(n / 1e9, 2) + 'B' : 'Unavailable';
  const date = value => new Intl.DateTimeFormat('en-GB', {
    day:'numeric',month:'short',year:'numeric',timeZone:'UTC'
  }).format(new Date(M.day(value)));
  const shortDate = value => new Intl.DateTimeFormat('en-GB', {
    month:'short',year:'2-digit',timeZone:'UTC'
  }).format(new Date(M.day(value)));
  const clean = s => String(s).replace(/[\u2010-\u2015\u2212]/g, '-');
  const isOutcomePnl = s => /^[+-]\$/.test(s);
  const outName = (run, label = 'No KO') => run.koDay ? 'KO day ' + run.koDay + ' / M' + run.koMonth : label;
  const valueAt = (item, sale, strike) => item.shares * (sale - strike);
  const asReturn = (pnl, report) => signedPct(100 * pnl / report.basis);

  const shortReview = r => r.review && (r.review.koDate || r.review.missing || !r.review.checked);
  const corePages = report => shortReview(report) ? 3 : 17;
  const pageCount = (report = {}) => corePages(report) + window.AccumulatorCompanyPages.count;

  function writer(doc, report, stamp, theme) {
    const C = theme.colors;
    let W, H, width;
    const x = 13;
    function text(value, x, y, {size = 10, bold = false, face = theme.font, weight = bold ? 'bold' : 'normal', color = C.ink, align = 'left', max = width} = {}) {
      doc.setFont(face, weight);
      doc.setFontSize(size);
      doc.setTextColor(color);
      const content = clean(value);
      const measured = doc.getTextWidth(content);
      if (measured > max) doc.setFontSize(size * max / measured);
      doc.text(content, x, y, {align});
    }
    function paragraph(value, y, {left = x, max = width, size = 10, bold = false, color = C.muted} = {}) {
      doc.setFont(theme.font, bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      doc.setTextColor(color);
      const lines = doc.splitTextToSize(clean(value), max);
      doc.text(lines, left, y, {lineHeightFactor:1.24});
      return y + lines.length * size * .4375;
    }
    function line(x1, y1, x2, y2, color = C.line, thickness = .24, dash = []) {
      doc.setDrawColor(color);
      doc.setLineWidth(thickness);
      doc.setLineDashPattern(dash, 0);
      doc.line(x1, y1, x2, y2);
      doc.setLineDashPattern([], 0);
    }
    function rect(left, top, w, h, color, radius = 0) {
      if (w <= 0 || h <= 0) return;
      doc.setFillColor(color);
      if (radius) doc.roundedRect(left, top, w, h, radius, radius, 'F');
      else doc.rect(left, top, w, h, 'F');
    }
    function trace(points, stroke, weight = .5, dash = [], fill) {
      if (points.length < 2) return;
      doc.setDrawColor(stroke);
      doc.setLineWidth(weight);
      doc.setLineDashPattern(dash, 0);
      if (fill) doc.setFillColor(fill);
      const [first, ...rest] = points;
      const moves = rest.map(([x, y], i) => [x - points[i][0], y - points[i][1]]);
      doc.lines(moves, ...first, [1,1], fill ? 'F' : 'S', Boolean(fill));
      doc.setLineDashPattern([], 0);
    }
    function dot(xx, yy, color, radius = 1) {
      doc.setFillColor(color);
      doc.circle(xx, yy, radius, 'F');
    }
    function begin(n, label, title, detail, landscape = false) {
      if (n > 1) doc.addPage('a4', landscape ? 'landscape' : 'portrait');
      doc.outline.add(null, n + ' | ' + label, {pageNumber: n});
      W = doc.internal.pageSize.getWidth();
      H = doc.internal.pageSize.getHeight();
      width = W - 2*x;
      rect(0, 0, W, H, C.paper);
      text('NVDA', x, 12, {size:13, color:C.nvda, bold:true});
      text('/ ' + report.type + ' ACCUMULATOR', x+16, 12, {size:8.8, bold:true});
      text(label.toUpperCase(), W-x, 12, {size:8.4, color:C.muted, align:'right', max:87});
      line(x, 16, W-x, 16);
      text(title, x, 31, {size:24, face:theme.titleFont, weight:theme.titleWeight});
      if (C.accent) line(x, 33.5, x+width*.33, 33.5, C.accent, .5);
      paragraph(detail, 39, {size:10.3});
      footer(n);
    }
    function footer(n) {
      const W = doc.internal.pageSize.getWidth();
      const H = doc.internal.pageSize.getHeight();
      line(x, H-15, W-x, H-15);
      text('Market Intelligence Hub  /  USD  /  ' + stamp + ' SGT', x, H-9, {size:8, color:C.muted});
      if (report.review && n >= 4 && n <= corePages(report)) text(n === 4 ? 'TRADED / '+date(report.selection.startDate) : 'ILLUSTRATIVE SCENARIOS', W-38, H-9, {size:8,color:C.teal,align:'right',max:65});
      text(n + ' / ' + pageCount(report), W-x, H-9, {size:8, color:C.muted, align:'right', max:20});
    }
    function researchLink() {
      const first = corePages(report) + 1;
      const last = pageCount(report);
      const label = first === last ? 'Page ' + first : 'Pages ' + first + '-' + last;
      const left = W-x-77;
      rect(left, 22, 77, 11, C.tealWash, 1.8);
      text('Customer revenue and earnings  /  '+label, left+38.5, 28.7, {size:9.5, color:C.teal, bold:true, align:'center', max:72});
      doc.link(left, 22, 77, 11, {pageNumber:first});
    }
    function heading(value, y, left = x, max = width) {
      text(value, left, y, {size:13, bold:true, max});
    }
    function metricStrip(items, y, h = 21, left = x, span = width) {
      const gap = 3;
      const w = (span - gap * (items.length-1)) / items.length;
      const small = h <= 15;
      const compact = h <= 18;
      const valueBaseline = small ? 9.2 : compact ? 10.7 : 12.4;
      const valueSize = small ? 11.5 : compact ? 14 : 16;
      items.forEach(([label,value,detail,color = C.ink,highlight], i) => {
        const leftX = left + i * (w+gap);
        const background = color === C.nvda ? C.violet : color === C.teal ? C.tealWash : C.wash;
        rect(leftX, y, w, h, highlight ? color : background, 1.8);
        text(label, leftX+3, y+(small ? 3.5 : 4.2), {size:small ? 7.2 : 8.2, bold:true, color:highlight ?? C.muted, max:w-6});
        text(value, leftX+3, y+valueBaseline, {size:valueSize, bold:true, color:highlight ?? (color === C.ink ? C.figure : color), max:w-6});
        text(detail, leftX+3, y+h-(small ? 1.6 : 2.5), {size:small ? 7.2 : 8, color:highlight ?? C.muted, max:w-6});
      });
    }
    function callout(title, detail, y, {color = C.teal, left = x, max = width, size = 10} = {}) {
      doc.setFont(theme.font, 'normal');
      doc.setFontSize(size);
      const rows = doc.splitTextToSize(clean(detail), max-9).length;
      const h = 10 + rows * size * .44;
      const background = color === C.strike ? C.riskWash : color === C.ko ? C.positiveWash : C.wash;
      rect(left, y, max, h, color === C.accent ? C.violet : background, 1.8);
      rect(left, y, 1, h, color);
      text(title, left+4, y+5.2, {size:10, bold:true, color, max:max-8});
      paragraph(detail, y+10, {left:left+4, max:max-8, size, color:C.ink});
      return y+h;
    }
    function table(y, columns, rows, {left = x, max = width, row = 6, font = 9} = {}) {
      const totalWidth = columns.reduce((sum, c) => sum + c[1], 0);
      let colX = left;
      const cells = columns.map(([label, frac], i) => {
        const w = max * frac / totalWidth;
        const result = {label, w, cx: i ? colX + w-2.2 : colX+2.2, align:i ? 'right' : 'left'};
        colX += w;
        return result;
      });
      rect(left, y, max, row, C.wash);
      cells.forEach(({label,w,cx,align}) => text(label, cx, y+row*.68, {size:font-.4,bold:true,color:C.muted,align,max:w-4.4}));
      rows.forEach((data,i) => {
        const yy = y+(i+1)*row;
        if (i%2 === 0) rect(left, yy, max, row, C.white);
        data.forEach((v,j) => {
          const {w,cx,align} = cells[j];
          const color = isOutcomePnl(v) ? v[0] === '-' ? C.strike : C.ko : C.ink;
          text(v, cx, yy+row*.68, {size:font,color,align,max:w-4.4,bold:j===0});
        });
      });
      return y + (rows.length+1)*row;
    }
    function links(items, y) {
      let left = x;
      for (const [label,url] of items) {
        doc.setFont(theme.font, 'normal');
        doc.setFontSize(8.4);
        doc.setTextColor(C.teal);
        doc.textWithLink(label, left, y, {url});
        left += doc.getTextWidth(label) + 6;
      }
    }
    function key(items, y, left = x) {
      items.forEach(([label,color,dash]) => {
        line(left, y-1, left+6, y-1, color, .65, dash);
        text(label, left+8, y, {size:8.3, color:C.muted, max:85});
        left += 13 + doc.getTextWidth(clean(label));
      });
    }
    return {
      begin, footer, researchLink, text, paragraph, line, rect, trace, dot, heading, metricStrip, callout, table, links, key, x, colors:C,
      get width() { return width; }
    };
  }

  function grid(w, box, data) {
    const C = w.colors;
    const {x,y,width,height} = box;
    const {first,last,min,max,xticks = [], unit = n => usd(n,0), fast = false} = data;
    const px = n => x + (n-first)/(last-first || 1)*width;
    const top = max > min ? max : min+1;
    const span = top-min;
    const py = n => y+height-(n-min)/span*height;
    if (data.area) {
      const {points,fill} = data.area;
      w.trace([[x,y+height], ...points.map(([a,b]) => [px(a),py(b)]), [x+width,y+height]], fill, .1, [], fill);
    }
    const step = 10 ** Math.floor(Math.log10(span / 4));
    const tick = [1,2,2.5,5,10].map(v => v*step).find(v => v >= span/4) || step;
    for (let v = Math.ceil(min/tick)*tick; v <= top+tick*1e-8; v += tick) {
      w.line(x, py(v), x+width, py(v), Math.abs(v)<1e-8 ? C.grey : C.line, Math.abs(v)<1e-8 ? .32 : .2);
      w.text(unit(Math.abs(v)<1e-8 ? 0 : v), x-2, py(v)+.8, {size:fast ? 6.5 : 8, color:C.muted, align:'right', max:16});
    }
    for (const [v,label] of xticks) {
      if (!fast) w.line(px(v), y, px(v), y+height, C.line, .2, [1.4,1.3]);
      w.text(label, px(v), y+height+4, {size:fast ? 6.4 : 7.7, color:C.muted, align:'center', max:14});
    }
    const plot = (points,color,weight,dash,fill) => w.trace(points.map(([a,b]) => [px(a),py(b)]),color,weight,dash,fill);
    const level = (n,color,dash) => w.line(x,py(n),x+width,py(n),color,.43,dash);
    return {px,py,plot,level};
  }

  const plotBox = (x,y,width,height) => ({x,y,width,height});
  const range = values => {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = Math.max((max-min)*.07, Math.abs(max)*.025, .0001);
    return {min:min < 0 ? min-pad : Math.max(0,min-pad), max:max+pad};
  };
  const quarterTicks = (first,last) => window.NvdaSigmaChart.quarterTicks(first,last).map(d => [M.day(d),shortDate(d)]);

  function tradeChart(w, box, rows, r, iv = false) {
    const C = w.colors;
    const start = r.selection.startDate;
    const points = rows.map(([d,p]) => [M.day(d),p]);
    const first = points[0][0], last = points.at(-1)[0], trade = M.day(start);
    const values = rows.map(row => row[1]);
    if (!iv) values.push(r.ko,r.strike,r.spot);
    const ticks = [];
    const steps = Math.min(7, rows.length-1);
    for (let i=0; i<=steps; i++) {
      const d = rows[Math.round(i*(rows.length-1)/steps)][0];
      ticks.push([M.day(d),date(d).split(' ').slice(0,2).join(' ')]);
    }
    const boundary = Math.max(first,Math.min(last,trade));
    const xx = box.x + box.width*(boundary-first)/(last-first);
    if (trade <= last) w.rect(xx,box.y,box.x+box.width-xx,box.height,C.violet);
    const g = grid(w,box,{first,last,...range(values),xticks:ticks,unit:n=>iv ? percent(n,1) : usd(n)});
    if (!iv) {
      g.level(r.ko,C.ko,[2,1]);
      g.level(r.strike,C.strike,[1,1]);
      g.level(r.spot,C.grey,[3,1]);
    }
    // A gap is not a straight-line price move, particularly around a barrier.
    for (let i=1; i<rows.length; i++) {
      const active = rows[i-1][0] >= start;
      if (window.NvdaSigmaChart.nextSession(rows[i-1][0]) === rows[i][0]) {
        g.plot([points[i-1],points[i]],active ? C.nvda : C.grey,active ? .85 : .4);
      }
    }
    if (trade >= first && trade <= last) {
      w.line(xx,box.y,xx,box.y+box.height,C.teal,.65);
      const align = xx > box.x + box.width*.75 ? 'right' : 'left';
      w.text('TRADE  /  '+date(start)+(iv ? '' : '  /  '+exact(r.spot)),xx,box.y-2,
        {size:8.4,bold:true,color:C.teal,align});
      const fixing = iv ? rows.find(([d]) => d === start)?.[1] : r.spot;
      if (fixing !== undefined) {
        w.dot(xx,g.py(fixing),C.white,2.5);
        w.dot(xx,g.py(fixing),C.teal,1.8);
      }
    }
    const end = points.at(-1);
    if (!iv || last !== trade) w.dot(g.px(last),g.py(end[1]),C.nvda,1.25);
    if (!iv && r.review.koDate) {
      const x = g.px(M.day(r.review.koDate));
      w.dot(x,g.py(r.review.koPrice),C.white,2.6);
      w.dot(x,g.py(r.review.koPrice),C.ko,1.8);
    }
  }

  function reviewPage(w,r,prices) {
    const C = w.colors, v = r.review, s = r.selection;
    const sim = s.simulation;
    const title = v.koDate ? 'KO triggered on '+date(v.koDate)+' at '+exact(v.koPrice) :
      v.missing ? 'KO unconfirmed / missing close on '+date(v.missing) :
      !v.checked ? 'Awaiting the first observation' : v.status+' through '+date(v.end);
    w.begin(1,'Trade review',title,
      'Traded '+date(s.startDate)+'   /   '+v.calendarDays+' calendar days since trade   /   '+v.sessions+
      ' trading sessions through '+date(v.asOf)+'   /   '+v.checked+' closes checked   /   '+r.months+'M tenor, '+s.quote.minimum+'M guarantee',true);
    w.metricStrip([
      ['EXECUTED SPOT',exact(r.spot),s.usedOpen ? 'NVDA regular-session open' : 'Manual fill'+(s.opening ? ' / open '+exact(s.opening) : ''),C.nvda,C.white],
      ['INVESTED CAPITAL',total(r.funded),count(sim.dailyShares)+' per day x '+r.days+' days x '+exact(r.strike)],
      ['LATEST CLOSE',exact(v.mark),date(v.asOf)+' / '+signedPct(100*(v.mark/r.spot-1))+' since entry',C.teal],
      [v.koDate ? 'SHARES DUE AT KO' : v.missing ? 'SHARES BEFORE GAP' : 'SHARES ACCUMULATED',count(v.shares),
        v.eligible+(v.eligible===1?' day x ':' days x ')+count(sim.dailyShares)+(v.extra ? ' + '+count(v.extra)+' guaranteed' : ' shares per day'),C.nvda]
    ],45,18);
    const index = prices.daily.findIndex(([d]) => d >= s.startDate);
    const before = Math.max(12,Math.min(65,Math.ceil((prices.daily.length-index)/3)));
    const rows = prices.daily.slice(Math.max(0,index-before));
    if (rows.length > 1) tradeChart(w,plotBox(29,72,247,53),rows,r);
    else w.callout('Price history unavailable','There are too few dated closing prices to plot a trade history.',76);
    w.key([['Prior closes',C.grey],['Closes from trade',C.nvda],['Execution '+exact(r.spot),C.teal],
      ['Strike '+exact(r.strike),C.strike,[1,1]],['KO '+exact(r.ko),C.ko,[2,1]]],136);
    w.metricStrip([
      ['SHARE COST',total(v.cost),shareCount(v.shares)+' at '+exact(r.strike)],
      ['VALUE IF HELD',total(v.value),v.koDate ? 'At KO close '+total(v.koValue) : 'Marked at '+exact(v.mark)],
      ['SHARE P&L',total(v.pnl),'Before costs and interest',v.pnl<0 ? C.strike : C.teal],
      [v.koDate ? 'PRINCIPAL REFUND' : 'UNALLOCATED CAPITAL',total(v.principal),
        r.withSofr ? 'Plus '+total(v.interest)+' est. SOFR at '+percent(r.rate) : 'Invested capital less share cost']
    ],141,18);
    const high = Math.max(...v.closes);
    const peak = sim.observations[v.closes.indexOf(high)];
    const basis = v.missing ? 'Only observations through '+date(v.end)+' count. A missing close prevents confirmation of the outcome.' :
      v.koDate ? 'Day '+v.checked+' closed at or above '+exact(r.ko)+'. No ordinary purchase on the KO day. Estimated release on '+date(v.release)+
        ' with '+total(v.principal+(v.interest ?? 0))+' cash.' :
      !v.checked ? 'First observation on '+date(sim.observations[0])+'. No post-trade close is available yet.' :
      'From '+date(sim.observations[0])+', the highest eligible close was '+exact(high)+' on '+date(peak)+', below the '+exact(r.ko)+' KO barrier.';
    w.callout('Estimated delivery   /   '+shareCount(v.delivered)+' by '+date(v.asOf)+'   /   '+shareCount(v.shares-v.delivered)+' pending',
      basis+' Confirm settlement with the issuer.',163,{size:9,color:v.missing ? C.strike : C.teal});
    w.links(prices.url === market.openUrl ? [['Stock Analysis / NVDA opens and closes',market.openUrl]] :
      [[prices.label,prices.url],['NVDA opening prices',market.openUrl]],189);
  }

  function ivPage(w,r,prices,s) {
    const C = w.colors;
    const rows = prices.iv ?? [];
    const start = r.selection.startDate;
    const open = rows.find(([d])=>d===start);
    const latest = rows.at(-1);
    w.begin(2,'Historical IV','NVDA historical implied volatility',
      '30-day mean implied volatility from NVDA options / Trade date '+date(start)+
      (latest ? ' / Available from '+date(rows[0][0])+' to '+date(latest[0]) : ''),true);
    if (rows.length>1) {
      w.metricStrip([
        ['TRADE DATE IV',open ? percent(open[1]) : 'Unavailable',date(start)],
        ['LATEST IV',percent(latest[1]),date(latest[0]),C.nvda,C.white],
        ['CHANGE SINCE TRADE',open ? fixed(latest[1]-open[1])+' pts' : 'Unavailable','Percentage points'],
        ['OBSERVED RANGE',percent(Math.min(...rows.map(p=>p[1])))+' to '+percent(Math.max(...rows.map(p=>p[1]))),count(rows.length)+' observations',C.teal]
      ],47,20);
      tradeChart(w,plotBox(29,78,247,61),rows,r,true);
      w.key([['Before trade',C.grey],['From trade',C.nvda],...(open ? [['Trade date',C.teal]] : [])],150);
    } else {
      w.callout('IV history unavailable','The source returned too few dated NVDA option observations to plot this series.',51);
    }
    w.callout('Implied and realised volatility',
      'Implied volatility reflects the size of moves priced into options. It does not predict direction.'+
      (s ? ' For comparison, annualised realised volatility was '+percent(s.annual*100)+' from daily close returns over the available two-year window through '+date(s.end)+'.' : ''),158,{size:9.5});
    w.links([['AlphaQuery / NVDA 30-day mean IV',market.ivUrl],[prices.label,prices.url]],188);
  }

  function pricePage(w, r, prices) {
    const C = w.colors;
    const daily = prices.daily;
    const points = daily.filter(([d]) => d >= '2024-01-01');
    const shown = points.length > 1 ? points : daily;
    const [first] = shown;
    const last = shown.at(-1);
    const high = shown.reduce((a,b) => a[1] >= b[1] ? a : b);
    const low = shown.reduce((a,b) => a[1] <= b[1] ? a : b);
    w.begin(1,'Price history','NVDA price history and accumulator levels',
      date(first[0]) + ' to ' + date(last[0]) + ' / ' + count(shown.length) + ' split-adjusted daily closes / USD per share', true);
    w.metricStrip([
      ['REGULAR CLOSE',usd(last[1]),date(last[0]),C.nvda,C.closeText],
      ['PERIOD HIGH',usd(high[1]),date(high[0]),C.teal],
      ['PERIOD LOW',usd(low[1]),date(low[0])],
      ['TRADE REFERENCE',exact(r.spot),'Selected for this report']
    ],48,20);
    const box = plotBox(29,83,247,75);
    const series = shown.map(([d,p])=>[M.day(d),p]);
    const g = grid(w,box,{first:M.day(first[0]),last:M.day(last[0]),
      area:C.priceFill && {points:series,fill:C.priceFill},
      ...range(shown.map(p=>p[1]).concat(r.strike,r.ko,r.spot)),xticks:quarterTicks(first[0],last[0])});
    g.level(r.ko,C.ko,[2,1]);
    g.level(r.strike,C.strike,[1.1,1.1]);
    g.level(r.spot,C.grey,[3,1]);
    g.plot(series,C.nvda,.51);
    for (const point of [high,low,last]) w.dot(g.px(M.day(point[0])),g.py(point[1]),C.nvda,1);
    w.key([['NVDA daily close',C.nvda],['Strike '+exact(r.strike),C.strike,[1.1,1.1]],
      ['KO '+exact(r.ko),C.ko,[2,1]],['Spot '+exact(r.spot),C.grey,[3,1]]],171);
    w.paragraph('The three horizontal levels are this report\'s trade inputs. The violet line shows published historical closes.',178,{size:9});
    w.links([[prices.label,prices.url],['Hub financials and history',market.historyUrl]],187);
  }

  function valuationPage(w, v, prices, traded = false) {
    const C = w.colors;
    if (traded) w.begin(3,'Company profile','NVIDIA Corporation / Company profile',
      'Nasdaq / NVDA   /   Semiconductors   /   NVIDIA designs accelerated computing platforms for data centres, gaming, professional graphics and automotive applications.',true);
    else w.begin(2,'Earnings and valuation','NVDA earnings, book and valuation',
      'Quarterly NVIDIA filings and daily Hub closing prices.', true);
    w.researchLink();
    const latest = v?.daily.at(-1);
    if (!v?.quarters.length) {
      w.callout('Financial data unavailable','The Market Intel statement feed could not be read for this report.',52);
      return;
    }
    w.metricStrip([
      ['REGULAR CLOSE',usd(prices.daily.at(-1)[1]),date(prices.daily.at(-1)[0]),C.nvda],
      ['TRAILING DILUTED EPS',latest ? exact(latest.eps) : 'Unavailable','Sum of latest four reported quarters'],
      ['BOOK VALUE / SHARE',latest ? usd(latest.bvps,4,4) : 'Unavailable',latest ? 'Quarter ended '+date(latest.bookPeriod) : 'Reported common equity / shares',C.teal],
      ['TRAILING P/E AND P/B',latest ? multiple(latest.pe)+' / '+multiple(latest.pb) : 'Unavailable',latest ? date(latest.date) : 'Daily prices use published closes']
    ],48,18);
    w.heading('Quarterly assets, liabilities, revenue and profit',74);
    const quarters = v.quarters.filter(q => [q.assets,q.liabilities,q.equity,q.revenue,q.profit].every(Number.isFinite));
    const max = Math.max(1,...quarters.flatMap(q => [q.assets,q.revenue])) / 1e9;
    const g = grid(w,plotBox(29,80,171,32),{first:0,last:quarters.length,min:0,max:max*1.12,unit:n=>fixed(n,0)});
    quarters.forEach((q,i)=>{
      const bar = (offset,first,second, colors) => {
        const left=g.px(i+offset), bottom=g.py(0), middle=g.py(first/1e9), top=g.py((first+second)/1e9);
        w.rect(left,middle,6,bottom-middle,colors[0]);
        w.rect(left,top,6,middle-top,colors[1]);
      };
      bar(.13,q.equity,q.liabilities,[C.equity,C.liabilities]);
      bar(.47,q.profit,q.revenue-q.profit,[C.profit,C.costs]);
      w.text(q.label,g.px(i+.44),117,{size:7.4,color:C.muted,align:'center',max:20});
    });
    const q=quarters.at(-1);
    if(q) {
      w.heading(q.label+' / USD billions',82,210,73);
      w.table(85,[['Latest quarter',1.35],['Reported',1]],[['Assets',billions(q.assets)],['Liabilities',billions(q.liabilities)],
        ['Book equity',billions(q.equity)],['Revenue',billions(q.revenue)],['Net profit',billions(q.profit)]],
        {left:210,max:73,row:5,font:8.1});
    }
    w.key([['Book equity',C.equity],['Liabilities',C.liabilities],['Net profit',C.profit],['Revenue less net profit',C.costs]],124);
    function ratio(series,title,left,color) {
      if (!series) return;
      const {points,bands,first,last,change,z}=series;
      const box=plotBox(left+17,140,111,27);
      w.text(title+'   '+multiple(first)+' to '+multiple(last)+'  ('+signedPct(change)+', '+fixed(z,2)+' SD)',
        left,133,{size:9,bold:true,max:128,color:C.accent ? color : C.ink});
      const p=grid(w,box,{first:points[0][0],last:points.at(-1)[0],...range([...points.map(row=>row[1]),...bands]),
        xticks:quarterTicks(M.iso(points[0][0]),M.iso(points.at(-1)[0])).filter((_,i)=>i%2===0),
        unit:n=>percent(n,0)});
      bands.forEach((n,i)=>p.level(n,i===2?C.grey:C.line,i===2?[2,1]:[1,1]));
      p.plot(points,color,.56);
      w.dot(p.px(points.at(-1)[0]),p.py(points.at(-1)[1]),color,.95);
    }
    if(v.pe && v.pb) {
      ratio(v.pe,'P/E',13,C.pe);
      ratio(v.pb,'P/B',153,C.pb);
    } else {
      w.paragraph('A full daily P/E and P/B comparison needs four published quarterly EPS figures and a dated period-end share count.',139);
    }
    const annual=v.annual? ' ' + v.annual.label+' reported '+billions(v.annual.revenue)+' revenue and '+billions(v.annual.profit)+' net profit.' : '';
    w.paragraph('Daily valuation uses information available by the session. Dashed bands show the sample mean and +/-1 and +/-2 standard deviations.'+annual,178,{size:8.5});
    w.links([['Hub statements',market.historyUrl],['NVIDIA filings',market.secUrl],['Latest share count filing',market.lastShareFiling],[prices.label,prices.url]],188);
  }

  function volatilityPage(w,r,prices,s) {
    const C = w.colors;
    const daily = prices.daily;
    const latest = daily.at(-1)[0];
    w.begin(3,'Volatility','Two-year NVDA history and volatility',
      'Daily USD closes through '+date(latest)+' / Forward ranges from the latest close', true);
    if (!s) {
      w.callout('Volatility unavailable','The daily feed did not supply enough adjacent sessions to estimate volatility.',51);
      return;
    }
    const known = s.points;
    const cone = s.cone;
    const box = plotBox(29,64,246,75);
    w.metricStrip([
      ['DAILY CLOSES',count(known.length),date(known[0][0])+' to '+date(s.end)],
      ['ANNUALISED VOLATILITY',percent(100*s.annual),'Daily log-return SD '+percent(100*s.sigma),C.nvda],
      ['MOVES AT LEAST 2 SD',count(s.two),count(s.returns.length)+' valid daily returns',C.teal],
      ['MISSING SESSIONS',count(s.missing.length),'Gaps excluded from return sample']
    ],47,15);
    const points = known.map(([d,p])=>[M.day(d),p]);
    const last = cone.at(-1);
    const upper = k => cone.map(v=>[M.day(v.date),v['upper'+k]]);
    const lower = k => cone.map(v=>[M.day(v.date),v['lower'+k]]).reverse();
    const g=grid(w,box,{first:points[0][0],last:M.day(last.date),
      ...range(known.map(p=>p[1]).concat(last.upper2,last.lower2,r.ko,r.strike,r.spot)),
      xticks:quarterTicks(known[0][0],last.date)});
    g.plot([...upper(2),...lower(2)],C.outerBand,.1,[],C.outerBand);
    g.plot([...upper(1),...lower(1)],C.innerBand,.1,[],C.innerBand);
    g.level(r.ko,C.ko,[2,1]);
    g.level(r.strike,C.strike,[1,1]);
    g.level(r.spot,C.grey,[3,1]);
    let segment = [];
    const breaks = new Set(s.breaks.map(p=>M.day(p.to)));
    for (const point of points) {
      if (breaks.has(point[0])) {
        g.plot(segment,C.nvda,.55);
        segment = [];
      }
      segment.push(point);
    }
    g.plot(segment,C.nvda,.55);
    w.line(g.px(M.day(s.end)),box.y,g.px(M.day(s.end)),box.y+box.height,C.grey,.35,[1,1]);
    w.key([['Past close',C.nvda],['1 SD range',C.innerKey],['2 SD range',C.outerKey],
      ['Strike '+exact(r.strike),C.strike,[1,1]],['KO '+exact(r.ko),C.ko,[2,1]],
      ['Spot '+exact(r.spot),C.grey,[3,1]]],149);
    w.table(154,[['Trading sessions',1],['Lower 1 SD',1],['Upper 1 SD',1],['Lower 2 SD',1],['Upper 2 SD',1]],
      s.endpoints.map(p=>[count(p.n),usd(p.lower1),usd(p.upper1),usd(p.lower2),usd(p.upper2)]),{row:4.6,font:8.2});
    w.paragraph('Sample daily log-return SD x sqrt(252). Ranges start at the latest close, with zero drift and constant volatility. The bands estimate endpoint ranges. A KO can occur before the endpoint.',181,{size:8.4});
    w.links([[prices.label,prices.url]],190);
  }

  function overview(w,r) {
    const C = w.colors;
    const {selection:s,spot,strike,ko,months,type,withSofr,rate,funded,basis,reserve}=r;
    const {simulation:sim,quote:q}=s;
    const qty = sim.dailyShares
      ? shareCount(sim.dailyShares)+' per day'
      : shareCount(sim.maximum)+' per full month';
    const discount = 100*(1-strike/spot);
    const discountLabel = discount < 0 ? 'Premium to spot' : 'Discount to spot';
    w.begin(4,'Product overview','Your NVDA accumulator terms',
      'Normal '+type+' / '+months+(months===1?' month':' months')+' / '+q.minimum+(q.minimum===1?' guaranteed month':' guaranteed months')+' / Start '+date(s.startDate));
    const strikePercent = q.strikePrice === undefined ? q.strike : 100*strike/spot;
    const koPercent = q.koPrice === undefined ? q.ko : 100*ko/spot;
    w.metricStrip([
      ['SPOT',exact(spot),q.traded?'Executed spot':s.usingDatedSpot?'Hub regular-session close':'Entered reference price',C.nvda],
      ['STRIKE',exact(strike),percent(strikePercent,4)+' of spot',C.strike],
      ['KNOCK-OUT',exact(ko),percent(koPercent,4)+' of spot',C.ko]
    ],50,24);
    w.metricStrip([
      [discountLabel.toUpperCase(),percent(Math.abs(discount)),usd(Math.abs(spot-strike),6)+' per share'],
      ['GUARANTEE',count(sim.guaranteeDay)+' sessions','Minimum accumulation window',C.teal],
      [withSofr?'SOFR ASSUMPTION':'FULL ACCUMULATION',
        withSofr?percent(rate)+' p.a.':shareCount(r.outcomes.at(-1).shares),
        withSofr?'Simple ACT/360 on eligible cash':'If no daily close triggers KO',withSofr?C.teal:C.ink]
    ],78,24);
    w.heading('Funding and delivery',115);
    w.table(121,[['Input or calculation',1],['Amount',.72]],[
      ['Target budget',total(s.capital)],['Actual modelled funding',total(funded)],
      ['Maximum share purchase cost',total(sim.committed)],['Modelled observation count',count(sim.days)],
      ['Full allocation',qty],['Cash outside the structure',total(reserve)],
      ['Portfolio cash basis for returns',total(basis)]
    ],{row:6.1});
    const pricing = s.manual ? 'Manually entered terms' :
      [q.template ? 'Loaded trade template' : q.manualStrike ? 'Hub structure with manual strike' : 'Selected Hub pricing',q.asOf&&date(q.asOf)].filter(Boolean).join(' / ');
    w.paragraph(pricing+'. '+(r.aboveTarget>0?'Modelled funding exceeds the target by '+total(r.aboveTarget)+'. ':'')+
      (q.traded?'Daily shares round up. Invested capital equals daily shares x observation days x strike.':q.quantityWithinBudget?'Daily allocation is rounded down to whole shares.':'Sizing and payment rounding follow the simulator.'),174);
    const chosen=r.selectedFlow;
    const simEvent=outName(sim,'Maturity');
    const selText=s.path+'. '+simEvent+' / '+shareCount(chosen.shares)+' / exit mark '+usd(sim.exit.price)+
      ' / share P&L '+pnl(valueAt(chosen,sim.exit.price,strike))+' / cash refunded '+total(chosen.refunded)+
      (withSofr?' incl. '+total(chosen.sofr)+' SOFR':'')+'.';
    if (r.review) {
      const v = r.review;
      w.callout('Trade review through '+date(v.end),v.checked+' observations / '+shareCount(v.shares)+' accumulated / '+total(v.value)+' at the latest close. Pages 5-17 illustrate scenarios from inception.',191);
    } else w.callout('Selected price path',selText,191);
    w.callout('Capital at risk',
      'A daily close at or above KO stops eligible future purchases, subject to the guarantee. Share purchases can continue above market when NVDA falls below the strike.',226,{color:C.strike});
    w.paragraph('Illustration before fees, tax, financing, FX and dividends. Confirm the final quote, trading dates and settlement terms.',258,{size:9});
  }

  const atPrice = (spot, multipliers) => multipliers.map(x=>Math.round(spot*x*100)/100);
  const uniqueSorted = a => [...new Set(a)].sort((a,b)=>a-b);

  function outcome(w,r,item,index) {
    const C = w.colors;
    const {run, shares, shareCost, unused, sofr, fd, fdDays} = item;
    const {strike,ko,spot,withSofr}=r;
    const number='0'+(index+1);
    const immediate = run.koDay ? r.trigger : spot;
    const label = run.koDay ? 'KO in month '+run.koMonth+' / day '+run.koDay : 'No KO through maturity';
    w.begin(5+index,'Outcome '+number,label,exact(spot)+' reference / '+exact(strike)+' strike / '+exact(ko)+' KO');
    w.metricStrip([
      ['SHARES RECEIVED',count(shares),run.koDay?'Subject to guarantee':'Full scheduled allocation',C.nvda],
      ['SHARE PURCHASE COST',total(shareCost),count(shares)+' x '+exact(strike)]
    ],48,18);
    w.metricStrip([
      ['UNUSED FUNDED PRINCIPAL',total(unused),'Estimated release '+date(item.release),C.teal],
      withSofr?['CASH REFUNDED',total(item.refunded),total(sofr)+' SOFR / '+item.interestDays+' days',C.teal]:
        ['CASH AFTER RELEASE',total(unused+r.reserve),'Includes cash outside the structure',C.teal]
    ],69,18);
    w.heading(run.koDay?'A  Sell after knock-out':'A  Sell at maturity',97);
    const aPrices = atPrice(immediate,[1,1.04,1.09,1.17,1.24,1.32,1.45,1.6]);
    const a = uniqueSorted([immediate,...aPrices]).slice(0,8);
    const b = uniqueSorted([...atPrice(spot,[.64,.72,.8,.88,1,1.2,1.4,1.6]),strike,ko]);
    const gain = price => valueAt(item,price,strike);
    w.table(101,[['NVDA sale',1],['Share P&L',1],...(withSofr?[['Incl. SOFR',1]]:[]),['Return on capital',1]], a.map(price=>{
      const raw = gain(price);
      return [exact(price),pnl(raw),...(withSofr?[pnl(raw+sofr)]:[]),asReturn(raw+(sofr ?? 0),r)];
    }),{row:4.6,font:8.55});
    const at = gain(immediate);
    w.paragraph('At '+exact(immediate)+', ending value including principal is '+total(r.basis+at+(sofr??0))+
      '. Return uses '+total(r.basis)+' as the cash basis.',147,{size:9});
    w.heading('B  Hold shares to the end of the tenor',162);
    w.paragraph('Optional '+percent(r.deposit)+' FD on released principal for '+fdDays+' days adds '+total(fd)+'.',169,{size:8.8});
    const end=w.table(174,[['End NVDA price',1],['Share P&L',1],...(withSofr?[['Incl. SOFR',1]]:[]),
      [withSofr?'Incl. SOFR + FD':'Incl. optional FD',1.13]],b.map(price=>{
      const raw=gain(price);
      return [exact(price),pnl(raw),...(withSofr?[pnl(raw+sofr)]:[]),pnl(raw+(sofr??0)+fd)];
    }),{row:5.1,font:8.55});
    w.callout('Your choice after release',
      'Sell or hold delivered shares. Future execution prices and deposit rates may differ.'+
      (withSofr?' Estimated SOFR accrual ends at knock-out or maturity.':''),
      end+5,{size:8.6});
    w.paragraph('Effective KO uses the first eligible daily close at or above the barrier. Sale prices above KO may occur after purchases stop.',266,{size:8.5});
  }

  function cash(w,r) {
    const C = w.colors;
    w.begin(10,r.withSofr?'Cash and SOFR':'Cash and redeployment','Where the capital goes',
      'Five outcomes on '+total(r.basis)+' of portfolio capital. Released principal can be redeployed or placed in a deposit.');
    w.heading('Capital deployed and released',54);
    r.outcomes.forEach((item,i)=>{
      const y=61+i*17;
      w.text(item.label+' / '+shareCount(item.shares),13,y,{size:9,bold:true,max:85});
      w.text('Released '+total(item.unused),197,y,{size:9,color:C.teal,align:'right',max:75});
      const cost=w.width*item.shareCost/r.basis;
      const release=w.width*item.unused/r.basis;
      const reserve=w.width*r.reserve/r.basis;
      w.rect(13,y+2,cost,5,C.nvda);
      w.rect(13+cost,y+2,release,5,C.teal);
      w.rect(13+cost+release,y+2,reserve,5,C.reserve);
    });
    w.key([['Share cost',C.nvda],['Released principal',C.teal],['Outside cash',C.reserve]],149);
    w.heading('Cash and interest by outcome',162);
    w.table(167,[['Outcome',1.15],['Unused principal',1.03],...(r.withSofr?[['SOFR estimate',1],['Cash refunded',1.05]]:[]),['Optional FD',.9],['FD days',.7]],
      r.outcomes.map(o=>[o.label,total(o.unused),...(r.withSofr?[total(o.sofr),total(o.refunded)]:[]),total(o.fd),count(o.fdDays)]),
      {row:7,font:9});
    let y=218;
    if(r.withSofr) {
      y=w.paragraph('SOFR uses '+percent(r.rate)+' p.a. simple ACT/360 on funded principal. Cash is debited at each completed monthly share settlement. SOFR accrues to KO or maturity and is included in the refund. Actual crediting and settlement dates may differ.',y,{size:9.4})+5;
      w.links([['New York Fed benchmark methodology','https://www.newyorkfed.org/markets/reference-rates/sofr']],y);
      y+=7;
    }
    w.paragraph('Optional FD uses '+percent(r.deposit)+' p.a. simple ACT/365 on released principal until the final modelled observation. Outside cash, share-sale proceeds and interest earned are excluded from this estimate.',y,{size:9.4});
  }

  function pathBox(w,r,anchors,box,extra = [],small = false,daily = null) {
    const C = w.colors;
    const {months,strike,ko}=r;
    const xticks=uniqueSorted([0,Math.floor(months/2),months]).map(n=>[n,'M'+n]);
    const points=daily ?? anchors.map((p,i)=>[i,p]);
    const g=grid(w,box,{first:0,last:months,
      ...range(points.map(p=>p[1]).concat(extra.flatMap(item=>item.points.map(p=>p[1])),strike,ko)),xticks,fast:small});
    g.level(strike,C.strike,[1,1]);
    g.level(ko,C.ko,[2,1]);
    g.plot(points,C.nvda,small ? .53 : .72);
    extra.forEach(item=>g.plot(item.points,item.color,.59,item.dash));
    return g;
  }

  function pathPage(w,r) {
    const C = w.colors;
    const {months,strike,ko,spot,quiet,trigger}=r;
    const first=r.outcomes[0],last=r.outcomes.at(-1);
    const early=[[0,spot],[eventMonth(first.run,first.run.koDay),trigger],[months,quiet]];
    const noKO=Array(months+1).fill(quiet);
    noKO[0]=spot;
    const sameShares = first.shares === last.shares;
    w.begin(11,'Price paths',sameShares ? 'The guarantee protects the share count' : 'Same ending price. Different holdings.',
      'Two illustrative paths share a final sale price of '+exact(quiet)+'. '+
      (sameShares ? 'Each path delivers '+shareCount(last.shares)+' under the guarantee.' : 'A prior KO changes the share count.'));
    pathBox(w,r,noKO,plotBox(30,55,165,60),[{points:early,color:C.teal,dash:[2,1]}]);
    w.key([['No KO',C.nvda],['Early KO then reversal',C.teal,[2,1]],['KO '+exact(ko),C.ko,[2,1]],['Strike '+exact(strike),C.strike,[1,1]]],129);
    w.metricStrip([
      ['EARLY KO',shareCount(first.shares),'Share P&L '+pnl(valueAt(first,quiet,strike)),C.teal],
      ['NO KO',shareCount(last.shares),'Share P&L '+pnl(valueAt(last,quiet,strike)),C.nvda]
    ],138);
    const sel=r.selection.simulation;
    w.heading(r.review ? 'Illustrative path from inception' : 'Selected path from the pricing setup',175);
    const points = [spot,...sel.rows.map(row=>row.price)];
    const observations = (sel.daily ?? []).map((price,i)=>[eventMonth(sel,i+1),price]);
    const g=pathBox(w,r,points,plotBox(30,183,165,49),[],false,
      observations.length ? [[0,spot],...observations] : null);
    if(sel.koDay) {
      w.dot(g.px(eventMonth(sel,sel.koDay)),g.py(sel.exit.price),C.teal,1.25);
    }
    w.paragraph(r.selection.path+' / '+outName(sel,'Maturity')+' / '+shareCount(sel.exit.shares)+' / share P&L '+
      pnl(valueAt(r.selectedFlow,sel.exit.price,r.strike))+'.',244,{size:9.5});
    w.paragraph('The selected path includes modelled daily closes. A close at or above KO triggers the barrier. A later reversal leaves delivered shares exposed.',258,{size:9});
  }

  function eventMonth(sim, day) {
    const index = sim.monthEnds.findIndex(end=>end>=day);
    const previous = sim.monthEnds[index-1] || 0;
    return index + (day-previous) / (sim.monthEnds[index]-previous);
  }

  function profitPage(w,r) {
    const C = w.colors;
    const outcomeColors = [C.teal, C.blue, C.nvda, C.paid, C.maturity];
    const end=Math.max(r.spot*1.6, r.ko*1.12, r.strike*1.1);
    const start=Math.max(0,Math.min(r.spot*.5,r.strike*.7));
    const values = r.outcomes.flatMap(item=>[valueAt(item,start,r.strike),valueAt(item,end,r.strike)]);
    w.begin(12,'Share profit chart','More shares, larger gains or losses',
      'Gross share P&L = delivered shares x (sale price minus strike). Cash interest is excluded.');
    const g=grid(w,plotBox(32,56,164,83),{first:start,last:end,...range(values.concat(0)),
      unit:n=>Math.abs(n)>=1000?usd(n/1000,0)+'k':usd(n,0),
      xticks:Array.from({length:6},(_,i)=>[start+(end-start)*i/5,usd(start+(end-start)*i/5,0)])});
    w.line(g.px(r.ko),56,g.px(r.ko),139,C.ko,.35,[2,1]);
    r.outcomes.forEach((item,i)=>g.plot([[start,valueAt(item,start,r.strike)],[end,valueAt(item,end,r.strike)]],outcomeColors[i],.64,[i+1,i*.36]));
    w.heading('Sensitivity per US$10 move in NVDA',158);
    w.table(163,[['Delivery outcome',1.4],['Shares',1],['P&L change',1],['Loss at zero',1.05]],
      r.outcomes.map(item=>[item.label,count(item.shares),pnl(item.shares*10),pnl(-item.shareCost)]),{row:6.5});
    r.outcomes.forEach((item,i)=>{
      const left=13+(i%3)*62;
      const y=211+Math.floor(i/3)*6;
      w.key([[item.label,outcomeColors[i],[i+1,i*.36]]],y,left);
    });
    w.callout('Full delivery carries the most downside',
      'At a zero sale price, loss on the shares can reach '+total(r.outcomes.at(-1).shareCost)+
      '. Prices at or above the KO level can be future sale prices even for a completed no-KO holding.',229,{color:C.strike});
  }

  function strategies(w,r) {
    const C = w.colors;
    const {type,withSofr,spot,strike,flat,flatFlow}=r;
    w.begin(13,'Strategy and risks','How the accumulator compares',
      'The strike fixes the purchase price. The price path controls how many shares can be delivered.');
    const list=[
      [type+' accumulator',shareCount(flatFlow.shares)+' on the flat test at '+exact(spot)+
        ' / '+outName(flat,'No KO')+' / share P&L '+pnl(flat.exit.profit)+
        (withSofr?' / estimated SOFR '+total(flatFlow.sofr):'')+'.'],
      ['Cash-secured short put','Premium lowers the effective purchase price if assigned. A put can expire without delivering shares. Cash is reserved for each contract.'],
      ['Covered call','Buy shares first and receive option premium. Assignment caps gains on covered shares at the call strike. Stock downside remains.'],
      ['Outright buy and hold','Whole shares participate from day one. Immediate downside and upside both apply to those shares.'],
      ['Dollar-cost averaging','Buy whole shares at the scheduled market price. A decline can make later purchases cheaper than the fixed strike.']
    ];
    list.forEach(([title,body],i)=>w.callout(title,body,49+i*32,{size:10.2,color:i===0?C.nvda:C.teal}));
    w.callout('Check the full purchase obligation','Below '+exact(strike)+', delivered shares may be worth less than their cost. Check the maximum share commitment, issuer credit, early-exit costs and contractual settlement timing.',215,{color:C.strike});
    w.paragraph('Theoretical option premiums are shown on page 17. Income, fees, financing, taxes and FX can change the comparison.',256,{size:9});
  }

  function executive(w,r) {
    const C = w.colors;
    const {withSofr,spot,strike,ko,flat,flatFlow}=r;
    w.begin(14,'Executive summary','Where the accumulator is strongest',
      'For an investor prepared to own and fund the maximum share allocation.');
    w.metricStrip([
      ['REFERENCE',exact(spot),'Initial spot',C.nvda],
      ['STRIKE',exact(strike),'Purchase price',C.strike],
      ['KNOCK-OUT',exact(ko),'Daily close threshold',C.ko]
    ],52,24);
    const flatPnl=flat.exit.profit;
    w.callout('Flat NVDA at '+exact(spot)+' / '+outName(flat,'No KO'),
      shareCount(flatFlow.shares)+' delivered / '+pnl(flatPnl)+' gross share P&L ('+asReturn(flatPnl,r)+')'+
      (withSofr?' / '+total(flatFlow.sofr)+' estimated SOFR / '+pnl(flatPnl+flatFlow.sofr)+' combined before costs':'')+'.',88,{color:C.nvda});
    w.heading('When the comparison can change',126);
    const notes=[
      ['Price stays between strike and KO','The model can accumulate at the fixed strike while spot remains above it. Track the eligible daily close and remaining funding.'],
      ['Price hits KO then reverses','New purchases stop subject to the guarantee. Reassess the cost and current value of the received shares before choosing whether to sell or hold.'],
      ['Price falls and stays below strike','Delivered shares can lose value even if purchases continue. Compare the remaining commitment with the capital earmarked for it.']
    ];
    notes.forEach(([title,body],i)=>w.callout(title,body,134+i*32,{color:i===2?C.strike:C.teal}));
    w.paragraph('See the five payout outcomes on pages 5-9, the six matched price paths on page 15 and the option comparison on page 17.',251,{size:9.5});
  }

  function compare(w,r,options) {
    const C = w.colors;
    const title=options?'Add options to the comparison':'The path changes the result';
    w.begin(options?17:15,options?'Options / six price paths':'Six price paths',title,
      'Same '+total(r.basis)+' starting capital and '+r.months+'-month endpoint. Gross P&L excludes cash interest and fees.');
    if(options) {
      const {putPremium, callPremium, callMonths} = options;
      w.metricStrip([
        ['90% SHORT PUT / 1 MONTH',usd(putPremium)+' / share','First strike '+exact(r.spot*.9)],
        ['115% COVERED CALL / '+callMonths+' MONTHS',usd(callPremium)+' / share','First strike '+exact(r.spot*1.15)]
      ],46,15);
    }
    const top=options?66:53;
    const step=options?57:61;
    const width=(w.width-4)/2;
    r.paths.forEach((p,i)=>{
      const left=13+i%2*(width+4);
      const y=top+Math.floor(i/2)*step;
      w.rect(left,y,width,step-3,C.white,2.2);
      w.text((i+1)+'  '+p.name,left+3,y+5,{size:10,bold:true,max:width-6});
      w.text('Ends '+usd(p.end)+' / '+outName(p.result),left+3,y+10,{size:8,color:C.muted,max:width-6});
      pathBox(w,r,p.anchors,plotBox(left+13,y+14,width-17,17),[],true);
      const opts = options?.paths[i];
      const choices=options ? [[r.type+' accu',p.accu],['Short put',opts.put],['Covered call',opts.call]]:
        [[r.type+' accu',p.accu],['Outright',p.outright],['DCA',p.dca]];
      choices.forEach(([key,value],j)=>{
        const col=left+3+j*(width-6)/3;
        w.text(key,col,y+40,{size:7.6,color:C.muted,max:(width-6)/3-1});
        w.text(pnl(value),col,y+45,{size:9.2,bold:true,color:value < 0 ? C.strike : value > 0 ? C.ko : C.ink,max:(width-6)/3-1});
      });
      const topValue=Math.max(...choices.map(([,n])=>n));
      const winners=choices.filter(([,n])=>n===topValue).map(([key])=>key).join(' / ');
      w.text('Highest P&L  '+winners,left+3,y+50,{size:7.7,bold:true,max:width-6});
      if(opts) w.text('Premiums  Put '+usd(opts.putPremium,0)+' / Call '+usd(opts.callPremium,0),
        left+3,y+53,{size:6.4,color:C.muted,max:width-6});
    });
    if(options) {
      w.paragraph('Theoretical '+M.OPTION_STEPS+'-step American CRR, 50% first IV, 40% later IV, 4% rate and zero dividend. Monthly puts use one funded 100-share lot per sleeve. Assigned shares are held. Calls renew every four months while held and spot is at least entry. Residual shares stay invested.',241,{size:8.5});
      w.paragraph('Expiry-only exercise for simulated payoffs. No live premiums are used. Small budgets can leave a sleeve without a contract.',259,{size:8.5});
    } else {
      w.key([['Illustrated price',C.nvda],['Daily KO threshold',C.ko,[2,1]],['Purchase strike',C.strike,[1,1]]],241);
      w.paragraph('NVDA shares are valued at each path endpoint, including after KO. Unused cash remains in the same budget. DCA uses one equal cash sleeve per month and retains any residual cash.',252,{size:9.2});
    }
  }

  function workings(w,r) {
    const C = w.colors;
    const {selection:s,withSofr}=r;
    const first=r.outcomes[0],last=r.outcomes.at(-1);
    w.begin(16,'Risk and calculation basis','Know the commitment',
      'Gross share value depends on the shares delivered and their sale price.');
    w.callout('Full-tenor downside','At zero, full accumulation loses '+total(last.shareCost)+' on shares. At '+usd(r.spot*.72)+' the share P&L would be '+pnl(valueAt(last,r.spot*.72,r.strike))+'. KO can end future purchases while existing holdings remain exposed.',50,{color:C.strike});
    w.callout('Cash after early KO',shareCount(first.shares)+(first.shares===1?' costs ':' cost ')+total(first.shareCost)+'. Released principal '+total(first.unused)+
      ' / outside cash '+total(r.reserve)+(withSofr?' / cash refunded '+total(first.refunded)+' incl. '+total(first.sofr)+' SOFR':'')+
      ' / optional FD '+total(first.fd)+'.',76);
    w.heading('Exact monthly price-path inputs / USD per share',111);
    const prices=r.paths.map((p,i)=>[String(i+1),...p.anchors.map(n=>fixed(n,2,2))]);
    const columns=Array.from({length:r.months+1},(_,i)=>['M'+i,1]);
    for(let i=0;i<columns.length;i+=13){
      w.table(116+(i/13)*38,[['Path',.85],...columns.slice(i,i+13)],prices.map(p=>[p[0],...p.slice(i+1,i+14)]),{row:4.5,font:7.8});
    }
    const y=columns.length>13?197:160;
    const qty=s.simulation.dailyShares?'fixed whole shares per day':'whole monthly shares apportioned across eligible observations';
    w.paragraph('Path inputs scale with the entered spot and are interpolated to daily closes using the Hub model. Allocations use '+qty+'. KO uses the first close at or above the barrier. The trigger day is excluded unless guaranteed or explicitly included by the selected Hub scenario.',y,{size:9.5});
    w.paragraph('Release dates are calendar estimates from the modelled trade start and purchase schedule. Exact monthly settlement, any KO+1 cycle, trade-start lag and fees follow the issued terms.',y+23,{size:9.5});
    if(withSofr) w.paragraph('SOFR uses constant simple ACT/360 on a declining eligible balance. FD uses simple ACT/365 after release. Only the FD estimate depends on redepositing cash.',y+46,{size:9.5});
    else w.paragraph('The optional FD estimate uses released principal and simple ACT/365 from modelled release to the final observation.',y+46,{size:9.5});
  }

  function prepare(report, sources, now) {
    const {spot, strike, ko} = report;
    let volatility;
    try {
      volatility = window.NvdaSigmaChart.analyse(sources.prices.daily, {reference:spot,strikePrice:strike,koPrice:ko});
    } catch { /* The report displays the existing unavailable state for page 3. */ }
    if (shortReview(report)) return {report, sources, now, volatility};
    const {tree} = window.OptionsMath;
    const callMonths = Math.min(4, report.months);
    const premium = (type, level, months) => tree(spot, level, months/12, .04, 0, .5, type, true, M.OPTION_STEPS);
    const options = {callMonths, putPremium:premium('put', spot*.9, 1), callPremium:premium('call', spot*1.15, callMonths),
      paths:report.paths.map(path => M.optionComparison(report, path))};
    return {report, sources, now, volatility, options};
  }

  function newDocument() {
    return new window.jspdf.jsPDF({orientation:'landscape',format:'a4',unit:'mm',compress:true,putOnlyUsedFonts:true});
  }

  function compose(pdf, snapshot, theme) {
    const {report, sources, now, volatility, options} = snapshot;
    pdf.setProperties({title:'NVDA '+report.type+' Accumulator | '+(report.review?'Trade Review':'Full Page'),author:'Market Intelligence Hub'});
    const stamp = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Singapore',day:'numeric',month:'short',year:'numeric'}).format(now);
    const w=writer(pdf,report,stamp,theme);
    if (report.review) {
      reviewPage(w,report,sources.prices);
      ivPage(w,report,sources.prices,volatility);
      valuationPage(w,sources.financials,sources.prices,true);
    } else {
      pricePage(w,report,sources.prices);
      valuationPage(w,sources.financials,sources.prices);
      volatilityPage(w,report,sources.prices,volatility);
    }
    if (!shortReview(report)) {
      overview(w,report);
      report.outcomes.forEach((item,index)=>outcome(w,report,item,index));
      cash(w,report);
      pathPage(w,report);
      profitPage(w,report);
      strategies(w,report);
      executive(w,report);
      compare(w,report,null);
      workings(w,report);
      compare(w,report,options);
    }
    // Keep all existing strategy page references stable, including the option comparison on p.17.
    window.AccumulatorCompanyPages.append(pdf, w.footer);
    return pdf;
  }

  function create(report, sources, now) {
    return compose(newDocument(), prepare(report, sources, now), themes.get('classic-ivory'));
  }

  async function render(snapshot, style) {
    const theme = themes.get(style?.id ?? style);
    const pdf = newDocument();
    await themes.installFonts(pdf, theme);
    return compose(pdf, snapshot, theme);
  }

  window.AccumulatorFullPackPdf = {prepare, create, render, pageCount};
})();
