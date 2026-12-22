/* Vector charts and text for the NVDA accumulator report. */
(() => {
  'use strict';

  const format = window.AccumulatorFormat ?? require('./accumulator-format.js');
  const M = window.AccumulatorFullPackModel;
  const market = window.AccumulatorFullPackMarket;
  const themes = window.AccumulatorFullPackThemes ?? require('./accumulator-full-pack-themes.js');
  const count = n => n.toLocaleString('en-US', {maximumFractionDigits: 0});
  const shareCount = n => count(n) + (n === 1 ? ' share' : ' shares');
  const fixed = (n, max = 2, min = 0) => n.toLocaleString('en-US', {minimumFractionDigits:min, maximumFractionDigits:max});
  const usd = (n, max = 0, min = 0) => (n < 0 ? '-$' : '$') + fixed(Math.abs(n), max, min);
  const sharePrice = n => usd(n,2);
  const {pdfStrikePrice:strikePrice, pdfKoPrice:koPrice} = format;
  const earningsPrice = n => usd(n,2,2);
  const total = format.money;
  function reportNumber(n) {
    const tenths = Math.round(Math.abs(n)*10);
    const digit = tenths%10;
    const display = digit <= 2 ? Math.floor(tenths/10) : digit >= 8 ? Math.ceil(tenths/10) : tenths/10;
    return fixed(n < 0 && display > 0 ? -display : display,1);
  }
  const percent = n => reportNumber(n) + '%';
  const tenDollars = n => usd(Math.round(n/10)*10);
  const priceRange = (low, high) => tenDollars(low)+' to '+tenDollars(high);
  const roundNote = 'Prices are rounded for display. Calculations use full precision.';
  const pnl = format.signedMoney;
  const signedPct = format.pdfReturn;
  const multiple = n => Number.isFinite(n) ? (n > 0 && reportNumber(n) === '0' ? '<1x' : reportNumber(n)+'x') : 'Unavailable';
  const billions = n => Number.isFinite(n) ? '$' + reportNumber(n / 1e9) + 'B' : 'Unavailable';
  const marketCap = n => n >= 1e12 ? '$'+reportNumber(n/1e12)+'T' : billions(n);
  const date = market.dateLabel;
  const shortDate = value => new Intl.DateTimeFormat('en-GB', {
    month:'short',year:'2-digit',timeZone:'UTC'
  }).format(new Date(M.day(value)));
  const clean = s => String(s).replace(/[\u2010-\u2015\u2212]/g, '-');
  const isOutcomePnl = s => /^[+-]\$/.test(s);
  const outName = (run, label = 'No KO') => run.koDay ? 'KO day ' + run.koDay + ' / M' + run.koMonth : label;
  const valueAt = (item, sale, strike) => item.shares * (sale - strike);
  const asReturn = (pnl, report) => signedPct(100 * pnl / report.basis);

  const shortReview = r => r.review && (r.review.koDate || r.review.missing || !r.review.checked);
  const corePages = report => report.review?.koDate ? 5 : shortReview(report) ? 3 : 17;
  // Full Page already renders valuation and the terms-specific volatility cone.
  // The trade review has implied volatility and uses the appendix for the historical cone.
  const coveredResearch = report => report.review ? ['earnings-book'] : ['earnings-book','volatility'];
  const pageCount = (report = {}) => corePages(report) + window.AccumulatorCompanyPages.selected(coveredResearch(report)).length + 1;

  function writer(doc, report, identity, theme) {
    const C = theme.colors;
    const x = 13, width = 210 - 2*x;
    let measuring = false, fittedHeight;
    // Measure flowing text with the actual font before adding a page. This
    // covers different tenors, optional columns and wrapped SOFR disclosures.
    function fit(draw, ...args) {
      measuring = true;
      const end = draw(api, ...args);
      measuring = false;
      fittedHeight = Math.ceil(end+17);
      draw(api, ...args);
      fittedHeight = undefined;
    }
    function text(value, x, y, {size = 10, bold = false, face = theme.font, weight = bold ? 'bold' : 'normal', color = C.ink, align = 'left', max = width} = {}) {
      if (measuring) return;
      doc.setFont(face, weight);
      doc.setFontSize(size);
      doc.setTextColor(color);
      const content = clean(value);
      const measured = doc.getTextWidth(content);
      if (measured > max) doc.setFontSize(size * max / measured);
      doc.text(content, x, y, {align});
    }
    function paragraph(value, y, {left = x, max = width, size = 14.5, bold = false, color = C.muted} = {}) {
      doc.setFont(theme.font, bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      if (!measuring) doc.setTextColor(color);
      const lines = doc.splitTextToSize(clean(value), max);
      if (!measuring) doc.text(lines, left, y, {lineHeightFactor:1.24});
      return y + lines.length * size * .4375;
    }
    function line(x1, y1, x2, y2, color = C.line, thickness = .24, dash = []) {
      if (measuring) return;
      doc.setDrawColor(color);
      doc.setLineWidth(thickness);
      doc.setLineDashPattern(dash, 0);
      doc.line(x1, y1, x2, y2);
      doc.setLineDashPattern([], 0);
    }
    function rect(left, top, w, h, color, radius = 0) {
      if (measuring) return;
      if (w <= 0 || h <= 0) return;
      doc.setFillColor(color);
      if (radius) doc.roundedRect(left, top, w, h, radius, radius, 'F');
      else doc.rect(left, top, w, h, 'F');
    }
    function trace(points, stroke, weight = .5, dash = [], fill) {
      if (measuring) return;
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
      if (measuring) return;
      doc.setFillColor(color);
      doc.circle(xx, yy, radius, 'F');
    }
    // Use a common portrait width. The height follows the content of each section
    // so a fit-to-width viewer never has to shrink a table to landscape width.
    function begin(n, label, title, detail, height = 297) {
      if (measuring) return;
      doc.addPage([210, (fittedHeight ?? height) + 5], 'portrait');
      if (n === 1) doc.deletePage(1); // Replace jsPDF's initial page with this section's size.
      doc.outline.add(null, n + ' | ' + label, {pageNumber:n});
      const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
      rect(0, 0, W, H, C.paper);
      if (theme.id === 'swiss-grid') rect(0,0,W,1.6,C.teal);
      if (theme.id === 'decision-brief') rect(0,0,W,40,C.termsWash);
      text('NVDA', x, 11, {size:17, color:C.nvda, bold:true});
      text('/ ' + report.type + ' ACCUMULATOR', x+21, 11, {size:11.5, bold:true});
      text(label.toUpperCase(), W-x, 11, {size:11, color:C.muted, align:'right', max:87});
      line(x, 15, W-x, 15,C.ruleStrong ?? C.line);
      text(title, x, 28, {size:29, face:theme.titleFont, weight:theme.titleWeight});
      if (C.accent) line(x, 30.5, x+width*.12, 30.5, C.accent, .5);
      paragraph(detail, 37);
      footer(n);
    }
    function footer(n) {
      let section = '';
      if (report.review && n <= corePages(report)) {
        section = report.review.koDate ? (n <= 2 ? 'TRADE REVIEW' : 'MARKET BACKGROUND')
          : n === 4 ? 'TRADED / ' + date(report.selection.startDate) : n > 4 ? 'ILLUSTRATIVE SCENARIOS' : '';
      }
      format.pdfFooter(doc, identity, n, pageCount(report), section, x);
    }
    function researchLink(y) {
      const first = corePages(report) + 1;
      const last = pageCount(report)-1;
      const label = first === last ? 'Page ' + first : 'Pages ' + first + '-' + last;
      rect(x, y, width, 11, C.tealWash, 1.8);
      text('Customer revenue and earnings  /  '+label, x+width/2, y+7, {size:13, color:C.teal, bold:true, align:'center'});
      doc.link(x, y, width, 11, {pageNumber:first});
    }
    function heading(value, y, left = x, max = width) {
      text(value, left, y, {size:18, bold:true, max});
    }
    function notesLink(y) {
      text('Terms and calculation notes',x,y,{size:12,bold:true,color:C.teal});
      if (!measuring) doc.link(x,y-4,58,6,{pageNumber:pageCount(report)});
      return y+2;
    }
    function metricStrip(items, y, h = 32, left = x, span = width) {
      const gap = 3;
      const w = (span - gap * (items.length-1)) / items.length;
      items.forEach(([label,value,detail,color = C.ink,highlight], i) => {
        const leftX = left + i * (w+gap);
        const background = color === C.nvda ? C.violet : color === C.teal ? C.tealWash :
          color === C.strike ? C.riskWash : color === C.ko ? C.positiveWash : C.wash;
        if (C.accent && color === C.nvda) {
          color = C.figure;
          highlight = undefined;
        }
        rect(leftX, y, w, h, highlight ? color : report.review?.koDate ? C.white : background, 2);
        text(label, leftX+3, y+6, {size:13, bold:true, color:highlight ?? C.muted, max:w-6});
        text(value, leftX+3, y+h*.61, {size:27, bold:true, color:highlight ?? (color === C.ink ? C.figure : color), max:w-6});
        text(detail, leftX+3, y+h-3.5, {size:13, color:highlight ?? C.muted, max:w-6});
      });
    }
    function callout(title, detail, y, {color = C.teal, left = x, max = width, size = 14.5} = {}) {
      doc.setFont(theme.font, 'normal');
      doc.setFontSize(size);
      const rows = doc.splitTextToSize(clean(detail), max-9).length;
      const h = 14 + rows * size * .44;
      line(left,y,left+max,y,C.line);
      text(title, left+4.5, y+7.3, {size:16, bold:true, color, max:max-9});
      paragraph(detail, y+14.2, {left:left+4.5, max:max-9, size, color:C.ink});
      return y+h;
    }
    function table(y, columns, rows, {left = x, max = width, row = 9, font = 15, emphasis = 0, highlight = -1} = {}) {
      if (measuring) return y+(rows.length+1)*row;
      const totalWidth = columns.reduce((sum, c) => sum + c[1], 0);
      let colX = left;
      const cells = columns.map(([label, frac], i) => {
        const w = max * frac / totalWidth;
        const result = {label, w, cx: i ? colX + w-2.2 : colX+2.2, align:i ? 'right' : 'left'};
        colX += w;
        return result;
      });
      rect(left, y, max, row, C.wash);
      cells.forEach(({label,w,cx,align}) => text(label, cx, y+row*.68, {size:font*.85,bold:true,color:C.muted,align,max:w-4.4}));
      rows.forEach((data,i) => {
        const yy = y+(i+1)*row;
        if (i === highlight) rect(left, yy, max, row, C.tealWash);
        else if (i%2 === 0) rect(left, yy, max, row, C.white);
        line(left, yy+row, left+max, yy+row, C.line, .2);
        data.forEach((v,j) => {
          const {w,cx,align} = cells[j];
          const color = isOutcomePnl(v) ? v[0] === '-' ? C.strike : C.ko : C.ink;
          text(v, cx, yy+row*.7, {size:font,color,align,max:w-4.4,bold:j===emphasis || i===highlight});
        });
      });
      return y + (rows.length+1)*row;
    }
    // Fit a whole legend at a consistent size rather than clipping the last item.
    function rowSize(items, size, space) {
      doc.setFont(theme.font, 'normal');
      doc.setFontSize(size);
      const sum = items.reduce((n,[label]) => n+doc.getTextWidth(clean(label)),0);
      return size * Math.min(1,space/(sum || 1));
    }
    function links(items, y) {
      if (measuring) return;
      let left = x;
      doc.setFontSize(rowSize(items, 11.5, width-6*(items.length-1)));
      doc.setTextColor(C.teal);
      for (const [label,url] of items) {
        doc.textWithLink(label, left, y, {url});
        left += doc.getTextWidth(label) + 6;
      }
    }
    function key(items, y, left = x, max = x+width-left) {
      if (measuring) return;
      const size = rowSize(items, 12, max-13*items.length+5);
      items.forEach(([label,color,dash]) => {
        line(left, y-1.4, left+6, y-1.4, color, .8, dash);
        text(label, left+8, y, {size, color:C.muted});
        left += 13 + doc.getTextWidth(clean(label));
      });
    }
    const api = {
      sharePrice, strikePrice, koPrice, reportNumber, roundNote, marketCards, fit, begin, footer, researchLink, notesLink, text, paragraph, line, rect, trace, dot, heading, metricStrip, callout, table, links, key, x, colors:C, theme,
      width
    };
    return api;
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
    const spacing = span / (data.intervals || 4);
    const step = 10 ** Math.floor(Math.log10(spacing));
    const tick = data.majorTick ?? Math.max(data.minTick ?? 1, [1,2,2.5,5,10].map(v => v*step).find(v => v >= spacing) || step);
    if (data.minorTick) {
      const minor = data.minorTick;
      for (let v = Math.ceil(min/minor)*minor; v <= top; v += minor) {
        if (v%tick !== 0) w.line(x,py(v),x+width,py(v),C.line,.14,[.6,1.1]);
      }
    }
    for (let v = Math.ceil(min/tick)*tick; v <= top+tick*1e-8; v += tick) {
      w.line(x, py(v), x+width, py(v), Math.abs(v)<1e-8 ? C.grey : C.line, Math.abs(v)<1e-8 ? .32 : .2);
      w.text(unit(Math.abs(v)<1e-8 ? 0 : v), x-2, py(v)+1.3, {size:fast ? 9 : 12, color:C.muted, align:'right', max:16});
    }
    for (const [v,label] of xticks) {
      if (!fast) w.line(px(v), y, px(v), y+height, C.line, .2, [1.4,1.3]);
      w.text(label, px(v), y+height+(fast?4:6), {size:fast ? 9 : 12, color:C.muted, align:'center', max:14});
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
    const steps = Math.min(6, rows.length-1);
    for (let i=0; i<=steps; i++) {
      const d = rows[Math.round(i*(rows.length-1)/steps)][0];
      // Irregular trading weeks can bunch date labels even with few ticks.
      const t = M.day(d);
      if (ticks.length && (t-ticks.at(-1)[0])*box.width < 19*(last-first)) continue;
      if (i !== steps && (last-t)*box.width < 19*(last-first)) continue;
      ticks.push([t,date(d)]);
    }
    const boundary = Math.max(first,Math.min(last,trade));
    const xx = box.x + box.width*(boundary-first)/(last-first);
    if (trade <= last) w.rect(xx,box.y,box.x+box.width-xx,box.height,C.violet);
    const g = grid(w,box,{first,last,...range(values),xticks:ticks,minTick:iv ? .1 : 1,unit:iv ? percent : usd});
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
      const align = xx > box.x + box.width/2 ? 'right' : 'left';
      w.text('TRADE  /  '+date(start)+(iv ? '' : '  /  '+sharePrice(r.spot)),xx,box.y-2,
        {size:12,bold:true,color:C.teal,align,max:box.width/2+5});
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

  function pairedMetrics(w, items, top) {
    w.metricStrip(items.slice(0,2),top,32);
    w.metricStrip(items.slice(2),top+35,32);
  }

  function historyTicks(first,last) {
    const ticks = quarterTicks(first,last);
    const step = Math.max(1, Math.ceil(ticks.length/6));
    return ticks.filter((_,i) => i%step===0);
  }

  // The line pattern and large price share a column, so the chart levels
  // remain identifiable even in a grayscale printout.
  function marketCards(w, daily, target) {
    const {high} = market.sixMonthExtrema(daily);
    return [
      ['6-MONTH CLOSING HIGH',sharePrice(high[1]),date(high[0]),w.colors.teal],
      ['BOS CALL TARGET',target ? usd(target.value) : 'Unavailable',
        target?.reference ? 'Fixed reference' : target ? target.provider+' via BOS' : 'No target available',w.colors.teal]
    ];
  }

  function priceLevels(w,r,top) {
    const C = w.colors;
    const width = (w.width-6)/3;
    [['Strike',r.strike,C.strike,[1,1]],['KO level',r.ko,C.ko,[2,1]],['Spot',r.spot,C.grey,[3,1]]]
      .forEach(([label,value,color,dash],i) => {
        const left = w.x+i*(width+3);
        w.line(left,top+3,left+10,top+3,color,.7,dash);
        w.text(label,left+12,top+4.5,{size:13,bold:true,color,max:width-12});
        const amount = [strikePrice,koPrice,sharePrice][i](value);
        w.text(amount,left,top+15,{size:22,bold:true,color:i===2 ? C.ink : color,max:width});
      });
  }

  function reviewPage(w,r,prices,target) {
    const C = w.colors, v = r.review, s = r.selection;
    const sim = s.simulation;
    const title = v.koDate ? 'KO triggered on '+date(v.koDate)+' at '+sharePrice(v.koPrice) :
      v.missing ? 'KO unconfirmed / missing close on '+date(v.missing) :
      !v.checked ? 'Awaiting the first observation' : v.status+' through '+date(v.end);
    w.begin(1,'Trade review',title,
      'Traded '+date(s.startDate)+'   /   '+v.calendarDays+' calendar days since trade   /   '+v.sessions+
      ' trading sessions through '+date(v.asOf)+'   /   '+v.checked+' closes checked   /   '+r.months+'M tenor, '+s.quote.minimum+'M guarantee',423);
    pairedMetrics(w,[
      ['EXECUTED SPOT',sharePrice(r.spot),s.usedOpen ? 'NVDA regular-session open' : 'Manual fill'+(s.opening ? ' / open '+sharePrice(s.opening) : ''),C.nvda,C.white],
      [s.quote.fundingMode === 'booked' ? 'BOOKED AMOUNT' : 'INVESTED CAPITAL',total(r.funded),
        s.quote.fundingMode === 'booked' ? 'Share commitment '+total(sim.committed) : count(sim.dailyShares)+' per day x '+r.days+' days'],
      ['LATEST CLOSE',sharePrice(v.mark),date(v.asOf)+' / '+signedPct(100*(v.mark/r.spot-1))+' since entry',C.teal],
      [v.koDate ? 'SHARES DUE AT KO' : v.missing ? 'SHARES BEFORE GAP' : 'SHARES ACCUMULATED',count(v.shares),
        v.eligible+(v.eligible===1?' day x ':' days x ')+count(sim.dailyShares)+(v.extra ? ' + '+count(v.extra)+' guaranteed' : ' shares per day'),C.nvda]
    ],56);
    const index = prices.daily.findIndex(([d]) => d >= s.startDate);
    const before = Math.max(12,Math.min(65,Math.ceil((prices.daily.length-index)/3)));
    const rows = prices.daily.slice(Math.max(0,index-before));
    if (rows.length > 1) {
      w.key([['Prior closes',C.grey],['Closes from trade',C.nvda],['Execution '+sharePrice(r.spot),C.teal]],132);
      tradeChart(w,plotBox(32,145,159,69),rows,r);
    } else {
      w.callout('Price history unavailable','There are too few dated closing prices to plot a trade history.',140);
    }
    w.key([['Strike '+strikePrice(r.strike),C.strike,[1,1]],['KO level '+koPrice(r.ko),C.ko,[2,1]]],230);
    pairedMetrics(w,[
      ['SHARE COST',total(v.cost),shareCount(v.shares)+' at '+strikePrice(r.strike)],
      ['VALUE IF HELD',total(v.value),v.koDate ? 'At KO close '+total(v.koValue) : 'Marked at '+sharePrice(v.mark)],
      ['SHARE P&L',total(v.pnl),'Before costs and interest',v.pnl<0 ? C.strike : C.teal],
      [v.koDate ? 'PRINCIPAL REFUND' : 'UNALLOCATED CAPITAL',total(v.principal),
        r.withSofr ? 'Plus '+total(v.interest)+' est. SOFR at '+percent(r.rate) : 'Invested capital less share cost']
    ],237);
    const high = Math.max(...v.closes);
    const peak = sim.observations[v.closes.indexOf(high)];
    const basis = v.missing ? 'Only observations through '+date(v.end)+' count. A missing close prevents confirmation of the outcome.' :
      v.koDate ? 'Day '+v.checked+' closed at or above '+koPrice(r.ko)+'. No ordinary purchase on the KO day. Estimated release on '+date(v.release)+
        ' with '+total(v.principal+(v.interest ?? 0))+' cash.' :
      !v.checked ? 'First observation on '+date(sim.observations[0])+'. No post-trade close is available yet.' :
      'From '+date(sim.observations[0])+', the highest eligible close was '+sharePrice(high)+' on '+date(peak)+', below the '+koPrice(r.ko)+' KO barrier.';
    w.callout('Estimated delivery   /   '+shareCount(v.delivered)+' by '+date(v.asOf)+'   /   '+shareCount(v.shares-v.delivered)+' pending',
      basis+' Confirm settlement with the issuer.',310,{size:14,color:v.missing ? C.strike : C.teal});
    w.metricStrip(marketCards(w,prices.daily,target),349);
    w.text(roundNote,w.x,390,{size:13,color:C.muted});
    const links = prices.url === market.openUrl ? [['Stock Analysis / NVDA opens and closes',market.openUrl]] :
      [[prices.label,prices.url],['NVDA opening prices',market.openUrl]];
    if (target?.source) links.push(['Target source',target.source]);
    w.links(links,401);
  }

  function ivPage(w,r,prices,s) {
    const C = w.colors;
    const rows = prices.iv ?? [];
    const start = r.selection.startDate;
    const open = rows.find(([d])=>d===start);
    const latest = rows.at(-1);
    const v = r.review;
    const checks = v.koDate ? v.closes.slice(-8) : [];
    const base = rows.length > 1 ? 292 : 150;
    const extra = checks.length ? 30 + (checks.length+1)*9 : 0;
    w.begin(r.review.koDate ? 4 : 2,'Historical IV','NVDA historical implied volatility',
      '30-day mean implied volatility from NVDA options / Trade date '+date(start)+
      (latest ? ' / Available from '+date(rows[0][0])+' to '+date(latest[0]) : ''),base+22+extra);
    if (rows.length>1) {
      pairedMetrics(w,[
        ['TRADE DATE IV',open ? percent(open[1]) : 'Unavailable',date(start)],
        ['LATEST IV',percent(latest[1]),date(latest[0]),C.nvda,C.white],
        ['CHANGE SINCE TRADE',open ? reportNumber(latest[1]-open[1])+' pts' : 'Unavailable','Percentage points'],
        ['OBSERVED RANGE',percent(Math.min(...rows.map(p=>p[1])))+' to '+percent(Math.max(...rows.map(p=>p[1]))),count(rows.length)+' observations',C.teal]
      ],52);
      w.key([['Before trade',C.grey],['From trade',C.nvda],...(open ? [['Trade date',C.teal]] : [])],128);
      tradeChart(w,plotBox(32,141,159,87),rows,r,true);
    } else {
      w.callout('IV history unavailable','The source returned too few dated NVDA option observations to plot this series.',55);
    }
    w.callout('Implied and realised volatility',
      'Implied volatility reflects the size of moves priced into options. It does not predict direction.'+
      (s ? ' For comparison, annualised realised volatility was '+percent(s.annual*100)+' from daily close returns over the available two-year window through '+date(s.end)+'.' : ''),rows.length>1 ? 243 : 96,{size:14});
    if (checks.length) {
      const first = v.checked-checks.length;
      w.heading(first ? 'Last 8 daily KO checks' : 'Daily KO checks', base+2);
      const atKO = rows.find(([d])=>d===v.koDate);
      if (atKO) w.text('IV at KO   /   '+percent(atKO[1]),w.x+w.width,base+2,{align:'right',size:14,bold:true,color:C.teal,max:78});
      w.table(base+8,[['Observation',1.1],['Close',.8],['Close less KO',1],['Event',.85]],
        checks.map((price,i)=>{
          const d = r.selection.simulation.observations[first+i];
          const diff = Number((price-r.ko).toFixed(6));
          const hit = d===v.koDate;
          return [date(d),sharePrice(price),
            diff && Math.abs(diff)<1 ? (diff>0?'+':'-')+'<$1' : (diff>0?'+':'')+usd(diff),hit?'KO':'Below KO'];
        }),{row:9,font:14});
    }
    w.links([['AlphaQuery / NVDA 30-day mean IV',market.ivUrl],[prices.label,prices.url]],base+extra);
  }

  function resultsTable(w, results, top) {
    const C = w.colors;
    const left = w.x+3, width = w.width-6, labelWidth = 29, rowHeight = 8;
    const column = (width-labelWidth)/results.length;
    const closes = results.map(row=>row.close).filter(Number.isFinite);
    const low = Math.min(...closes), high = Math.max(...closes);
    const tones = ['#AC2929','#9C471B','#735B20','#3D5968','#246947','#006044'];
    const closeColor = value => Number.isFinite(value) && high>low
      ? tones[Math.round((value-low)/(high-low)*(tones.length-1))] : C.ink;
    const ratio = value => Number.isFinite(value) ? multiple(value) : '-';
    const fields = [
      ['Results date',row=>date(row.date)],
      ['Diluted EPS',row=>Number.isFinite(row.eps) ? earningsPrice(row.eps) : '-'],
      ['Close',row=>Number.isFinite(row.close) ? sharePrice(row.close) : '-'],
      ['P/E (TTM)',row=>ratio(row.pe)],
      ['Forward P/E',row=>ratio(row.forward)]
    ];
    fields.forEach(([label,value],index)=>{
      const y = top+index*rowHeight;
      if (index%2===0) w.rect(left,y,width,rowHeight,C.wash);
      w.text(label,left+2,y+5.5,{size:12,bold:true,max:labelWidth-3});
      results.forEach((row,i)=>{
        w.text(value(row),left+labelWidth+(i+1)*column-1.5,y+5.5,{size:12,max:column-2.8,align:'right',
          bold:index===0 || index===2,color:index===2 ? closeColor(row.close) : C.ink});
      });
    });
    const note = top+fields.length*rowHeight;
    w.text('Trailing P/E = results-day close / last four reported diluted EPS.',left+2,note+7,{size:11.5,max:width-4,color:C.muted});
    w.text('Forward P/E = results-day close / implied forward EPS from the dated BOS estimate.',left+2,note+14,{size:11.5,max:width-4,color:C.muted});
    if (results.some(row=>!Number.isFinite(row.forward))) {
      w.text('Dash means the dated close or a matching BOS estimate was unavailable.',left+2,note+21,{size:11.5,max:width-4,color:C.muted});
    }
  }

  function pricePage(w, r, prices, fairValue, comparison, earnings) {
    const C = w.colors;
    const review = r.review;
    const plan = review?.plan;
    const daily = prices.daily;
    const points = daily.filter(([d]) => d >= '2024-01-01');
    const shown = points.length > 1 ? points : daily;
    const [first] = shown;
    const last = shown.at(-1);
    const {high,low} = market.sixMonthExtrema(shown);
    const fair = fairValue?.reference || (fairValue?.date >= first[0] && fairValue.date <= last[0] &&
      Number.isFinite(fairValue.value) && fairValue.value > 0) ? fairValue : null;
    const results = earnings.filter(row=>row.date>=first[0] && row.date<=last[0]).slice(-8);
    const resultsSpace = results.length ? (results.some(row=>!Number.isFinite(row.forward)) ? 77 : 70) : 0;
    const historyColor = C.blue;
    w.begin(plan ? 3 : 1,'Price history','NVDA price history and accumulator levels',
      date(first[0]) + ' to ' + date(last[0]) + ' / ' + count(shown.length) + ' split-adjusted daily closes / USD per share',
      (plan ? 413 : 358)+resultsSpace);
    pairedMetrics(w,[
      ['REGULAR CLOSE',sharePrice(last[1]),date(last[0])],
      ['6-MONTH CLOSING LOW',sharePrice(low[1]),date(low[0]),C.paid],
      ...marketCards(w, shown, fairValue)
    ],50);
    const firm = comparison.latest;
    const quarter = firm.quarter ? '12M to '+date(firm.quarter) : 'Latest four quarters';
    const right = w.x+w.width;
    w.line(w.x,123,right,123);
    w.line(w.x,123,w.x,282+resultsSpace);
    w.line(right,123,right,282+resultsSpace);
    w.line(w.x,282+resultsSpace,right,282+resultsSpace);
    w.metricStrip([
      ['MARKET CAP',marketCap(firm.marketCap),'Est. / Latest close'],
      ['REVENUE',billions(firm.sales12),quarter],
      ['NET INCOME',billions(firm.net12),quarter],
      ['FORWARD P/E',multiple(firm.forward),'BOS consensus']
    ],127,28,w.x+3,w.width-6);
    w.key([['NVDA daily close',historyColor],
      ...(fair ? [['BOS target',C.target,[4,2]]] : []),
      ...(results.length ? [['Results date',C.paid,[1,1]]] : [])],165,w.x+3);
    const box = plotBox(32,176,159,97);
    const series = shown.map(([d,p])=>[M.day(d),p]);
    const limits = range(shown.map(p=>p[1]).concat(r.strike,r.ko,r.spot,
      plan ? [plan.sale,review.koPrice] : [],fair ? [fair.value] : []));
    const majorTick = Math.max(50,Math.ceil((limits.max-limits.min)/500)*50);
    const g = grid(w,box,{first:M.day(first[0]),last:M.day(last[0]),...limits,
      majorTick, minorTick:majorTick/2, area:{points:series,fill:C.priceArea}, xticks:historyTicks(first[0],last[0])});
    g.level(r.ko,C.ko,[2,1]);
    g.level(r.strike,C.strike,[1.1,1.1]);
    g.level(r.spot,C.grey,[3,1]);
    if (plan) g.level(plan.sale,C.paid,[4,1,1,1]);
    g.plot(series,historyColor,.7);
    for (const row of results) {
      if (!Number.isFinite(row.close)) continue;
      const x = g.px(M.day(row.date)), y = g.py(row.close);
      w.line(x,y,x,box.y+box.height,C.grey,.25,[1,1.8]);
      w.dot(x,y,C.paper,1.6);
      w.dot(x,y,C.paid,1.05);
    }
    if (fair) {
      const y = g.py(fair.value);
      w.line(box.x,y,box.x+box.width,y,C.target,.85,[4,2]);
      w.text('BOS '+usd(fair.value),box.x+box.width,y-2,{size:12,bold:true,color:C.target,align:'right'});
    }
    for (const [point,label,color] of [[high,'High',C.ko],[low,'Low',C.paid]]) {
      const x = g.px(M.day(point[0])), y = g.py(point[1]);
      const nearEdge = x > box.x+box.width/2;
      w.dot(x,y,C.paper,2.05);
      w.dot(x,y,color,1.5);
      const baseline = Math.min(box.y+box.height-2,y+5);
      w.text(label+' '+sharePrice(point[1]),x+(nearEdge?-3:3),baseline,
        {size:12,bold:true,color,align:nearEdge?'right':'left'});
    }
    const strikeY = g.py(r.strike), koY = g.py(r.ko);
    const labelWidth = 34;
    // Use different horizontal positions when the two levels are close.
    const koLeft = box.x+2+(Math.abs(koY-strikeY)<6 ? labelWidth+2 : 0);
    for (const [name,price,left,y,color] of [
      ['Strike',r.strike,box.x+2,strikeY,C.strike],
      ['KO',r.ko,koLeft,koY,C.ko]
    ]) {
      w.rect(left,y-2.8,labelWidth,5.6,C.paper,.7);
      w.text(name+' '+(name==='KO' ? koPrice(price) : strikePrice(price)),left+2,y+1.35,{size:12,bold:true,color,max:labelWidth-4});
    }
    w.dot(g.px(M.day(last[0])),g.py(last[1]),historyColor,1.4);
    if (results.length) resultsTable(w,results,287);
    priceLevels(w,r,287+resultsSpace);
    w.line(w.x,309+resultsSpace,w.x+w.width,309+resultsSpace);
    if (plan) {
      if (review.koDate >= first[0] && review.koDate <= last[0]) {
        const x = g.px(M.day(review.koDate)), y = g.py(review.koPrice);
        w.dot(x,y,C.white,2.5);
        w.dot(x,y,C.ko,1.8);
      }
      w.metricStrip([
        ['KO CLOSE',sharePrice(review.koPrice),date(review.koDate),C.ko],
        ['ILLUSTRATIVE SALE',total(plan.sale),percent(plan.salePct)+' above KO level',C.paid]
      ],315+resultsSpace,31);
      w.line(w.x+w.width-14,320+resultsSpace,w.x+w.width-4,320+resultsSpace,C.paid,.6,[4,1,1,1]);
      w.paragraph('Only observations after the trade date count. Earlier crossings had no effect on this note. The illustrative sale uses the contractual KO level.',359+resultsSpace,{size:14,color:C.ink});
      const links = [[prices.label,prices.url],['Hub history',market.historyUrl],['BOS valuation',market.bosHistoryUrl]];
      if (fair?.source && /^https:\/\//.test(fair.source)) links.push(['Analyst report',fair.source]);
      w.links(links,390+resultsSpace);
      return;
    }
    w.paragraph(roundNote,319+resultsSpace);
    const links = [[prices.label,prices.url],['Hub financials',market.historyUrl],['BOS valuation',market.bosHistoryUrl]];
    if (fairValue?.source) links.push(['Target source',fairValue.source]);
    w.links(links,337+resultsSpace);
  }

  function valuationPage(w, v, prices, traded = false, page = 3) {
    const C = w.colors;
    const top = traded ? 57 : 50;
    const hasRatios = Boolean(v?.pe && v?.pb);
    const height = !v?.quarters.length ? 212 : top+(hasRatios ? 375 : 282);
    if (traded) w.begin(page,'Company profile','NVIDIA Corporation / Company profile',
      'Nasdaq / NVDA   /   Semiconductors   /   NVIDIA designs accelerated computing platforms for data centres, gaming, professional graphics and automotive applications.',height);
    else w.begin(2,'Earnings and valuation','NVDA earnings, book and valuation',
      'Quarterly NVIDIA filings and daily Hub closing prices.',height);
    const latest = v?.daily.at(-1);
    if (!v?.quarters.length) {
      w.callout('Financial data unavailable','The financial statement feed could not be read for this report.',top);
      w.researchLink(top+47);
      w.links([['Hub statements',market.historyUrl],['NVIDIA filings',market.secUrl]],top+62);
      return;
    }
    pairedMetrics(w,[
      ['REGULAR CLOSE',sharePrice(prices.daily.at(-1)[1]),date(prices.daily.at(-1)[0]),C.nvda],
      ['TRAILING DILUTED EPS',latest ? earningsPrice(latest.eps) : 'Unavailable','Sum of latest four reported quarters'],
      ['BOOK VALUE / SHARE',latest ? usd(latest.bvps) : 'Unavailable',latest ? 'Quarter ended '+date(latest.bookPeriod) : 'Reported common equity / shares',C.teal],
      ['TRAILING P/E AND P/B',latest ? multiple(latest.pe)+' / '+multiple(latest.pb) : 'Unavailable',latest ? date(latest.date) : 'Daily prices use published closes']
    ],top);
    w.heading('Quarterly assets, liabilities, revenue and profit',top+78);
    const quarters = v.quarters.filter(q => [q.assets,q.liabilities,q.equity,q.revenue,q.profit].every(Number.isFinite));
    const max = Math.max(1,...quarters.flatMap(q => [q.assets,q.revenue])) / 1e9;
    const g = grid(w,plotBox(32,top+85,159,52),{first:0,last:quarters.length,min:0,max:max*1.12,unit:n=>fixed(n,0)});
    quarters.forEach((q,i)=>{
      const bar = (offset,first,second, colors) => {
        const left=g.px(i+offset), bottom=g.py(0), middle=g.py(first/1e9), top=g.py((first+second)/1e9);
        w.rect(left,middle,6,bottom-middle,colors[0]);
        w.rect(left,top,6,middle-top,colors[1]);
      };
      bar(.13,q.equity,q.liabilities,[C.equity,C.liabilities]);
      bar(.47,q.profit,q.revenue-q.profit,[C.profit,C.costs]);
      w.text(q.label,g.px(i+.45),top+143,{size:11,color:C.muted,align:'center',max:18});
    });
    w.key([['Book equity',C.equity],['Liabilities',C.liabilities],['Net profit',C.profit],['Revenue less net profit',C.costs]],top+152);
    const q=quarters.at(-1);
    if (q) {
      w.heading(q.label+' / USD billions',top+163);
      w.table(top+167,[['Assets',1],['Liabilities',1],['Book equity',1],['Revenue',1],['Net profit',1]],
        [[q.assets,q.liabilities,q.equity,q.revenue,q.profit].map(billions)],{row:10,font:15});
    }
    function ratio(series,title,y,color) {
      const {points,bands,first,last,change,z}=series;
      const box=plotBox(32,y+7,159,34);
      w.text(title+'   '+multiple(first)+' to '+multiple(last)+'  ('+signedPct(change)+', '+reportNumber(z)+' SD)',
        w.x,y,{size:16,bold:true,max:w.width,color});
      const p=grid(w,box,{first:points[0][0],last:points.at(-1)[0],...range([...points.map(row=>row[1]),...bands]),
        xticks:historyTicks(M.iso(points[0][0]),M.iso(points.at(-1)[0])),unit:n=>percent(n)});
      bands.forEach((n,i)=>p.level(n,i===2?C.grey:C.line,i===2?[2,1]:[1,1]));
      p.plot(points,color,.62);
      w.dot(p.px(points.at(-1)[0]),p.py(points.at(-1)[1]),color,1.1);
    }
    if (hasRatios) {
      ratio(v.pe,'P/E',top+198,C.pe);
      ratio(v.pb,'P/B',top+254,C.pb);
    } else {
      w.paragraph('A full daily P/E and P/B comparison needs four published quarterly EPS figures and a dated period-end share count.',top+198);
    }
    const annual=v.annual? ' ' + v.annual.label+' reported '+billions(v.annual.revenue)+' revenue and '+billions(v.annual.profit)+' net profit.' : '';
    const note = hasRatios ? 'Daily valuations use data available at each session. Dashed bands show the mean and +/-1 and +/-2 standard deviations.' : '';
    w.paragraph((note+annual).trim(),height-64,{size:13.5});
    w.researchLink(height-45);
    w.links([['Hub statements',market.historyUrl],['NVIDIA filings',market.secUrl],['Latest share count filing',market.lastShareFiling]],height-28);
    w.links([[prices.label,prices.url]],height-21);
  }

  function volatilityPage(w,r,prices,s) {
    const C = w.colors;
    const daily = prices.daily;
    const latest = daily.at(-1)[0];
    w.begin(3,'Volatility','Two-year NVDA history and volatility',
      'Daily USD closes through '+date(latest)+' / Forward ranges from the latest close',s ? 369 : 212);
    if (!s) {
      w.callout('Volatility unavailable','The daily feed did not supply enough adjacent sessions to estimate volatility.',51);
      return;
    }
    const known = s.points;
    const cone = s.cone;
    const box = plotBox(32,134,159,78);
    pairedMetrics(w,[
      ['DAILY CLOSES',count(known.length),date(known[0][0])+' to '+date(s.end)],
      ['ANNUALISED VOLATILITY',percent(100*s.annual),'Daily log-return SD '+percent(100*s.sigma),C.nvda],
      ['MOVES AT LEAST 2 SD',count(s.two),count(s.returns.length)+' valid daily returns',C.teal],
      ['MISSING SESSIONS',count(s.missing.length),'Gaps excluded from return sample']
    ],50);
    w.key([['Past close',C.nvda],['1 SD range',C.innerKey],['2 SD range',C.outerKey]],127);
    const points = known.map(([d,p])=>[M.day(d),p]);
    const last = cone.at(-1);
    const upper = k => cone.map(v=>[M.day(v.date),v['upper'+k]]);
    const lower = k => cone.map(v=>[M.day(v.date),v['lower'+k]]).reverse();
    const g=grid(w,box,{first:points[0][0],last:M.day(last.date),
      ...range(known.map(p=>p[1]).concat(last.upper2,last.lower2,r.ko,r.strike,r.spot)),
      xticks:historyTicks(known[0][0],last.date)});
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
    priceLevels(w,r,226);
    w.heading('Forward price ranges / USD per share',255);
    w.table(261,[['Sessions',.6],['1 SD range',1],['2 SD range',1]],
      s.endpoints.map(p=>[count(p.n),priceRange(p.lower1,p.upper1),priceRange(p.lower2,p.upper2)]),{row:10,font:15});
    w.paragraph('Sample daily log-return SD x sqrt(252). Ranges start at the latest close, with zero drift and constant volatility. Range endpoints are rounded to the nearest $10. A KO can occur before the endpoint.',321,{size:14});
    w.links([[prices.label,prices.url]],348);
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
      ['SPOT',sharePrice(spot),q.traded?'Executed spot':s.usingDatedSpot?'Hub regular-session close':'Entered reference price',C.nvda],
      ['STRIKE',strikePrice(strike),percent(strikePercent)+' of spot',C.strike],
      ['KNOCK-OUT',koPrice(ko),percent(koPercent)+' of spot',C.ko]
    ],47);
    w.metricStrip([
      [discountLabel.toUpperCase(),percent(Math.abs(discount)),sharePrice(Math.abs(spot-strike))+' per share'],
      ['GUARANTEE',count(sim.guaranteeDay)+' sessions','Minimum accumulation window',C.teal],
      [withSofr?'SOFR ASSUMPTION':'FULL ACCUMULATION',
        withSofr?percent(rate)+' p.a.':shareCount(r.outcomes.at(-1).shares),
        withSofr?'Simple ACT/360 on eligible cash':'If no daily close triggers KO',withSofr?C.teal:C.ink]
    ],82);
    w.heading('Funding and delivery',127);
    w.table(132,[['Input or calculation',1],['Amount',.73]],[
      [q.fundingMode === 'booked' ? 'Booked amount' : 'Target budget',total(s.capital)],['Actual modelled funding',total(funded)],
      ['Maximum share purchase cost',total(sim.committed)],['Modelled observation count',count(sim.days)],
      ['Full allocation',qty],['Cash outside the structure',total(reserve)],
      ['Portfolio cash basis for returns',total(basis)]
    ],{row:10,font:15.5,emphasis:1});
    const pricing = s.manual ? 'Manually entered terms' :
      [q.template ? 'Loaded trade template' : q.manualStrike ? 'Hub structure with manual strike' : 'Selected Hub pricing',q.asOf&&date(q.asOf)].filter(Boolean).join(' / ');
    let y=w.paragraph(pricing+'. '+(r.aboveTarget>0?'Modelled funding exceeds the target by '+total(r.aboveTarget)+'. ':'')+
      (q.fundingMode === 'booked' ? (q.dailyShares ? 'Daily quantity entered from the trade terms.' : 'Daily quantity estimated within the booking. Confirm against the trade terms.') :
        q.traded?'Daily shares round up. Invested capital equals daily shares x observation days x strike.':q.quantityWithinBudget?'Daily allocation is rounded down to whole shares.':'Sizing and payment rounding follow the simulator.'),221,{size:13.5})+3;
    const chosen=r.selectedFlow;
    const simEvent=outName(sim,'Maturity');
    const exitPrice = sim.koDay || sim.exit.price === spot ? sim.exit.price : format.pdfScenarioPrice(sim.exit.price);
    const selText=s.path+'. '+simEvent+' / '+shareCount(chosen.shares)+' / sale price '+sharePrice(exitPrice)+
      ' / share P&L '+pnl(valueAt(chosen,exitPrice,strike))+' / cash refunded '+total(chosen.refunded)+
      (withSofr?' incl. '+total(chosen.sofr)+' SOFR':'')+'.';
    if (r.review) {
      const v = r.review;
      y=w.callout('Trade review through '+date(v.end),v.checked+' observations / '+shareCount(v.shares)+' accumulated / '+total(v.value)+' at the latest close. Pages 5-17 illustrate scenarios from inception.',y);
    } else y=w.callout('Selected price path',selText,y);
    return w.notesLink(y+8);
  }

  const uniqueSorted = a => [...new Set(a)].sort((a,b)=>a-b);

  // Both decisions use the same sale price and the unrounded contract strike.
  function outcomeRows(r,item) {
    const base = Math.max(r.ko,r.spot);
    const examples = [
      ...[1.04,1.09,1.17,1.24,1.32,1.45,1.6].map(x=>base*x),
      ...[.64,.72,.8,.88,1.2,1.4].map(x=>r.spot*x)
    ];
    return format.priceLevels(r,examples).map(level=>{
      const raw = valueAt(item,level.price,r.strike);
      const sell = raw + (item.sofr ?? 0);
      return {...level, raw, sell, hold:sell+item.fd};
    });
  }

  function outcomeMetrics(w,items,top,{fill=false,term=false} = {}) {
    const {x,width,colors:C} = w;
    const span = width/items.length;
    const height = items.some(([, , ,note])=>note) ? 23 : 18;
    if (fill) w.rect(x,top,width,18,C.termsWash ?? C.violet,1.6);
    items.forEach(([label,value,color=C.ink,note],index)=>{
      const left = x+span*index;
      if (index) w.line(left,top+3,left,top+height-3);
      const inset = index || fill ? 3 : 0;
      w.text(label,left+inset,top+5.5,{size:11,bold:true,color:C.muted,max:span-6});
      const serif = term && w.theme.id==='private-bank';
      w.text(value,left+inset,top+14.5,{size:term?22:19,color,bold:true,max:span-6,
        face:serif?w.theme.titleFont:w.theme.font,weight:serif?w.theme.titleWeight:'bold'});
      if (note) w.text(note,left+inset,top+20,{size:10,color:C.muted,max:span-6});
    });
    return top+height;
  }

  function outcomeSummary(w,r,next,top) {
    const {x,width,colors:C,theme} = w;
    const cards = theme.id==='decision-brief';
    const bank = theme.id==='private-bank';
    const summary = [['A  Sell',next.sell,C.sell ?? C.teal],['B  Hold',next.hold,C.hold ?? C.blue]];
    if (bank) w.line(x,top,x+width,top,C.ruleStrong ?? C.line);
    w.text(usd(next.price),x,top+9,{size:bank?28:23,bold:true,color:C.ko,max:44,
      face:bank?theme.titleFont:theme.font,weight:bank?theme.titleWeight:'bold'});
    w.text('First scenario above KO',x,top+14.5,{size:11,bold:true,color:C.muted,max:43});
    const start = cards ? x : x+49;
    const span = (width-(start-x)-4)/2;
    const y = top+(cards?17:2);
    summary.forEach(([label,value,color],i)=>{
      const left = start+i*(span+4);
      const ink = cards ? C.white : C.ink;
      if (cards) w.rect(left,y,span,23,color,2);
      else w.line(left,y,left,y+17,color,.55);
      w.text(label,left+3,y+5,{size:11.5,bold:true,color:cards?C.white:color,max:span-6});
      w.text(pnl(value)+'  '+asReturn(value,r),left+3,y+12.8,{size:20,bold:true,color:ink,max:span-6,
        face:bank?theme.titleFont:theme.font,weight:bank?theme.titleWeight:'bold'});
      w.text(total(r.basis+value)+' incl. principal',left+3,y+18.5,{size:11,color:cards?C.white:C.muted,max:span-6});
    });
    if (bank) w.line(x,top+23,x+width,top+23,C.ruleStrong ?? C.line);
    return top+(cards?42:24);
  }

  function rowLabel(w,price,label,highlight,left,span,y,height,stacked) {
    const C = w.colors;
    const right = left+span;
    w.text(usd(price),left+2,y+(stacked?4.4:5.5),{size:18,bold:true,max:!stacked && label ? 14 : span-4,
      color:highlight?(C.focusInk ?? C.ko):C.ink});
    if (!label) return;
    const tags = label.split(' / ');
    const color = highlight ? (C.focusInk ?? C.ko) : label.includes('BOS') || label.includes('Spot') ? C.nvda :
      label.includes('Strike') ? C.strike : C.ko;
    if (stacked) {
      w.text(label,left+2,y+8.3,{size:10.2,bold:true,color,max:span-4});
    } else {
      const size = tags.length===1?10.6:8.6;
      tags.forEach((tag,index)=>{
        w.text(tag,right-1.8,y+height/2+1.2+(index-(tags.length-1)/2)*3,{
          size,bold:true,color,max:span-20,align:'right'
        });
      });
    }
  }

  function outcomeTable(w,r,item,rows,top) {
    const {x,width,colors:C,theme} = w;
    const stacked = theme.id==='mobile-ledger';
    const shadeGroups = theme.id==='decision-brief';
    const cols = stacked ? [38,42,52,52] : r.withSofr ? [35,31,18,31,18,31,20] : [40,34,33,22,33,22];
    const shared = stacked ? 2 : r.withSofr ? 3 : 2;
    const edge = [x];
    cols.forEach(n=>edge.push(edge.at(-1)+n));
    const head = stacked ? ['Sale price','Share P&L','A  Sell','B  Hold'] :
      ['Sale price','Share P&L',...(r.withSofr?['SOFR']:[]),'Total P&L','Return','Total P&L','Return'];
    const height = stacked ? 10.8 : 8;
    const headerHeight = stacked ? 8.5 : 15;
    const sellColor = C.sell ?? C.teal;
    const holdColor = C.hold ?? C.blue;
    w.line(x,top,x+width,top,C.ruleStrong ?? C.line);
    if (stacked) {
      w.rect(x,top,width,headerHeight,C.termsWash ?? C.violet,1);
    } else {
      [[0,shared,'Shared inputs',C.muted],[shared,shared+2,'A  Sell',sellColor],[shared+2,cols.length,'B  Hold',holdColor]]
        .forEach(([first,last,label,color])=>{
          const span=edge[last]-edge[first];
          if (shadeGroups && first) w.rect(edge[first],top,span,7.5,first===shared?C.termsWash:C.tealWash);
          w.text(label,first?(edge[first]+edge[last])/2:x+2,top+5.2,{
            size:12.2,bold:true,color,align:first?'center':'left',max:span-4
          });
        });
      w.line(x,top+7.5,x+width,top+7.5);
    }
    head.forEach((label,j)=>{
      const left = stacked || j===0;
      w.text(label,left?edge[j]+2:edge[j+1]-2,top+(stacked?5.8:12.9),{
        size:12,bold:true,color:stacked && j>1 ? (j===2?sellColor:holdColor):C.muted,align:left?'left':'right',max:cols[j]-4
      });
    });
    w.line(x,top+headerHeight,x+width,top+headerHeight);
    rows.forEach(({price,label,highlight,raw,sell,hold},i)=>{
      const y = top+headerHeight+i*height;
      if (highlight) {
        w.rect(x,y,width,height,C.focus ?? C.positiveWash);
        w.rect(x,y,.85,height,C.focusInk ?? C.ko);
      } else if (label.includes('BOS')) w.rect(x,y,width,height,C.violet);
      w.line(x,y+height,x+width,y+height,C.line,.18);
      rowLabel(w,price,label,highlight,x,cols[0],y,height,stacked);
      const color = value => value<0 ? C.strike : C.ko;
      if (stacked) {
        [[raw,C.muted,r.withSofr?'SOFR '+total(item.sofr):''],
          [sell,color(sell),asReturn(sell,r)],[hold,color(hold),asReturn(hold,r)]]
          .forEach(([value,secondary,sub],idx)=>{
            const left=edge[idx+1]+2;
            w.text(pnl(value),left,y+4.4,{size:idx?17:15.5,bold:true,color:color(value),max:cols[idx+1]-4});
            if (sub) w.text(sub,left,y+8.7,{size:11.2,bold:idx>0,color:secondary,max:cols[idx+1]-4});
          });
      } else {
        const values = [[pnl(raw),color(raw)],...(r.withSofr?[[total(item.sofr),C.teal]]:[]),
          [pnl(sell),color(sell)],[asReturn(sell,r),color(sell)],[pnl(hold),color(hold)],[asReturn(hold,r),color(hold)]];
        values.forEach(([value,fill],idx)=>{
          const j=idx+1;
          w.text(value,edge[j+1]-2,y+5.5,{
            size:j>=shared && (j-shared)%2===1?14.5:16.5,bold:highlight||j>=shared,color:fill,align:'right',max:cols[j]-3
          });
        });
      }
    });
    if (!stacked && theme.id!=='private-bank') [shared,shared+2].forEach(idx=>w.line(edge[idx],top,edge[idx],top+headerHeight+rows.length*height));
    return top+headerHeight+rows.length*height;
  }

  function outcome(w,r,item,index) {
    const {colors:C,theme,x,width} = w;
    const {run,shares,sofr,fd} = item;
    const {strike,ko,spot,withSofr,months,selection} = r;
    const title = run.koDay ? 'Month '+run.koMonth+' knock-out' : 'No KO through maturity';
    const detail = [run.koDay?'Trading day '+run.koDay:'Full tenor',months+'-month tenor',selection.quote.minimum+'-month guarantee'].join('  /  ');
    w.begin(5+index,'Outcome 0'+(index+1),title,detail);
    let y = outcomeMetrics(w,[
      ['Spot',sharePrice(spot),C.nvda],['Strike',strikePrice(strike),C.strike],
      ['Knock-out',koPrice(ko),C.ko],['BOS Price Target',usd(format.bosTarget),C.nvda]
    ],42,{term:true,fill:theme.id==='mobile-ledger'});
    w.line(x,y+1,x+width,y+1);
    y = outcomeMetrics(w,[
      ['Invested',total(r.basis)],['Delivered',shareCount(shares)],
      ['Cash refund',total(item.refunded),C.ink,'Placed into time deposit'],
      ...(withSofr?[['SOFR',total(sofr),C.teal]]:[]),['FD interest',total(fd),C.teal]
    ],y+4);
    const rows = outcomeRows(r,item);
    const next = rows.find(row=>row.highlight);
    const summaryAfter = theme.id==='swiss-grid'||theme.id==='classic-ivory';
    if (!summaryAfter) y=outcomeSummary(w,r,next,y+3);
    w.heading('Sell or hold',y+7);
    w.text('USD  /  Return on capital',x+width,y+7,{size:11,color:C.muted,align:'right'});
    y=outcomeTable(w,r,item,rows,y+11);
    if (summaryAfter) y=outcomeSummary(w,r,next,y+4);
    return y+2;
  }

  function cash(w,r) {
    const C = w.colors;
    w.begin(10,r.withSofr?'Cash and SOFR':'Cash and redeployment','Where the capital goes',
      'Five outcomes on '+total(r.basis)+' of portfolio capital. B Hold puts the full cash refund into a fixed deposit.');
    w.heading('Capital deployed and released',57);
    r.outcomes.forEach((item,i)=>{
      const y=69+i*21;
      w.text(item.label+' / '+shareCount(item.shares),13,y,{size:15,bold:true,max:95});
      w.text('Released '+total(item.unused),197,y,{size:15,bold:true,color:C.teal,align:'right',max:86});
      const cost=w.width*item.shareCost/r.basis;
      const release=w.width*item.unused/r.basis;
      const reserve=w.width*r.reserve/r.basis;
      w.rect(13,y+3,cost,7,C.accent ? C.muted : C.nvda);
      w.rect(13+cost,y+3,release,7,C.teal);
      w.rect(13+cost+release,y+3,reserve,7,C.reserve);
    });
    w.key([['Share cost',C.accent ? C.muted : C.nvda],['Released principal',C.teal],['Outside cash',C.reserve]],174);
    w.heading('Cash and interest by outcome',189);
    w.table(195,[['Outcome',1.15],...(r.withSofr?[['Unused principal',1.03],['SOFR',.78]]:[]),
      ['Full refund / FD basis',1.22],['FD interest',.92],['FD days',.7]],
      r.outcomes.map(o=>[o.label,...(r.withSofr?[total(o.unused),total(o.sofr)]:[]),total(o.refunded),total(o.fd),count(o.fdDays)]),
      {row:10,font:r.withSofr?13.5:15.5,emphasis:1});
    return w.notesLink(265);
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
    let sale = quiet === spot ? spot : format.pdfScenarioPrice(quiet);
    if (sale >= ko && quiet !== spot) sale -= sale > 200 ? 25 : 10;
    const early=[[0,spot],[eventMonth(first.run,first.run.koDay),trigger],[months,sale]];
    const noKO=Array(months+1).fill(sale);
    noKO[0]=spot;
    const sameShares = first.shares === last.shares;
    w.begin(11,'Price paths',sameShares ? 'The guarantee protects the share count' : 'Same ending price. Different holdings.',
      'Two illustrative paths share a final sale price of '+sharePrice(sale)+'. '+
      (sameShares ? 'Each path delivers '+shareCount(last.shares)+' under the guarantee.' : 'A prior KO changes the share count.'),305);
    pathBox(w,r,noKO,plotBox(30,55,165,60),[{points:early,color:C.teal,dash:[2,1]}]);
    w.key([['No KO',C.nvda],['Early KO then reversal',C.teal,[2,1]],['KO '+koPrice(ko),C.ko,[2,1]],['Strike '+strikePrice(strike),C.strike,[1,1]]],129);
    w.metricStrip([
      ['EARLY KO',shareCount(first.shares),'Share P&L '+pnl(valueAt(first,sale,strike)),C.teal],
      ['NO KO',shareCount(last.shares),'Share P&L '+pnl(valueAt(last,sale,strike)),C.nvda]
    ],136);
    const sel=r.selection.simulation;
    w.heading(r.review ? 'Illustrative path from inception' : 'Selected path from the pricing setup',182);
    const points = [spot,...sel.rows.map(row=>row.price)];
    const observations = (sel.daily ?? []).map((price,i)=>[eventMonth(sel,i+1),price]);
    const g=pathBox(w,r,points,plotBox(30,191,165,52),[],false,
      observations.length ? [[0,spot],...observations] : null);
    if(sel.koDay) {
      w.dot(g.px(eventMonth(sel,sel.koDay)),g.py(sel.exit.price),C.teal,1.25);
    }
    const salePrice = sel.koDay || sel.exit.price === spot ? sel.exit.price : format.pdfScenarioPrice(sel.exit.price);
    w.paragraph(r.selection.path+' / '+outName(sel,'Maturity')+' / '+shareCount(sel.exit.shares)+' / sale '+sharePrice(salePrice)+' / share P&L '+
      pnl(valueAt(r.selectedFlow,salePrice,r.strike))+'.',259,{size:15,bold:true,color:C.ink});
    w.paragraph('Unrounded daily closes determine the modeled KO. The sale scenario uses a rounded price and the contract strike. Delivered shares remain exposed to a reversal.',274,{size:14});
  }

  function eventMonth(sim, day) {
    const index = sim.monthEnds.findIndex(end=>end>=day);
    const previous = sim.monthEnds[index-1] || 0;
    return index + (day-previous) / (sim.monthEnds[index]-previous);
  }

  function profitPage(w,r) {
    const C = w.colors;
    const outcomeColors = [C.teal, C.blue, C.nvda, C.paid, C.maturity];
    const end=Math.max(format.bosTarget,format.aboveKo(Math.max(r.spot*1.6,r.ko*1.12,r.strike*1.1)));
    const start=format.pdfScenarioPrice(Math.min(r.spot*.5,r.strike*.7));
    const values = r.outcomes.flatMap(item=>[valueAt(item,start,r.strike),valueAt(item,end,r.strike)]);
    w.begin(12,'Share profit chart','More shares, larger gains or losses',
      'Gross share P&L = delivered shares x (sale price minus strike). Cash interest is excluded.',305);
    const g=grid(w,plotBox(32,56,164,83),{first:start,last:end,...range(values.concat(0)),
      unit:n=>Math.abs(n)>=1000?usd(n/1000,0)+'k':usd(n,0),
      xticks:uniqueSorted(Array.from({length:6},(_,i)=>format.pdfScenarioPrice(start+(end-start)*i/5))).map(n=>[n,usd(n)])});
    w.line(g.px(r.ko),56,g.px(r.ko),139,C.ko,.35,[2,1]);
    r.outcomes.forEach((item,i)=>g.plot([[start,valueAt(item,start,r.strike)],[end,valueAt(item,end,r.strike)]],outcomeColors[i],.64,[i+1,i*.36]));
    w.heading('Sensitivity per US$10 move in NVDA',158);
    w.table(163,[['Delivery outcome',1.4],['Shares',1],['P&L change',1],['Loss at zero',1.05]],
      r.outcomes.map(item=>[item.label,count(item.shares),pnl(item.shares*10),pnl(-item.shareCost)]),{row:10,font:15,emphasis:2});
    r.outcomes.forEach((item,i)=>{
      const left=13+(i%3)*62;
      const y=233+Math.floor(i/3)*8;
      w.key([[item.label,outcomeColors[i],[i+1,i*.36]]],y,left,59);
    });
    w.callout('Full delivery carries the most downside',
      'At a zero sale price, loss on the shares can reach '+total(r.outcomes.at(-1).shareCost)+
      '. Prices at or above the KO level can be future sale prices even for a completed no-KO holding.',251,{color:C.strike});
  }

  function strategies(w,r) {
    const C = w.colors;
    const {type,withSofr,spot,strike,flat,flatFlow}=r;
    w.begin(13,'Strategy and risks','How the accumulator compares',
      'The strike fixes the purchase price. The price path controls how many shares can be delivered.');
    const list=[
      [type+' accumulator',shareCount(flatFlow.shares)+' on the flat test at '+sharePrice(spot)+
        ' / '+outName(flat,'No KO')+' / share P&L '+pnl(flat.exit.profit)+
        (withSofr?' / estimated SOFR '+total(flatFlow.sofr):'')+'.'],
      ['Cash-secured short put','Premium lowers the effective purchase price if assigned. A put can expire without delivering shares. Cash is reserved for each contract.'],
      ['Covered call','Buy shares first and receive option premium. Assignment caps gains on covered shares at the call strike. Stock downside remains.'],
      ['Outright buy and hold','Whole shares participate from day one. Immediate downside and upside both apply to those shares.'],
      ['Dollar-cost averaging','Buy whole shares at the scheduled market price. A decline can make later purchases cheaper than the fixed strike.']
    ];
    let y=51;
    list.forEach(([title,body],i)=>{ y=w.callout(title,body,y,{size:16.5,color:i===0?C.nvda:C.teal})+5; });
    y=w.callout('Check the full purchase obligation','Below '+strikePrice(strike)+', delivered shares may be worth less than their cost. Check the maximum share commitment, issuer credit, early-exit costs and contractual settlement timing.',y,{color:C.strike});
    return w.paragraph('Theoretical option premiums are shown on page 17. Income, fees, financing, taxes and FX can change the comparison.',y+9,{size:13.5});
  }

  function executive(w,r) {
    const C = w.colors;
    const {withSofr,spot,strike,ko,flat,flatFlow}=r;
    w.begin(14,'Executive summary','Where the accumulator is strongest',
      'For an investor prepared to own and fund the maximum share allocation.');
    w.metricStrip([
      ['REFERENCE',sharePrice(spot),'Initial spot',C.nvda],
      ['STRIKE',strikePrice(strike),'Purchase price',C.strike],
      ['KNOCK-OUT',koPrice(ko),'Daily close threshold',C.ko]
    ],46);
    const flatPnl=flat.exit.profit;
    const flatTotal=flatPnl+(flatFlow.sofr??0);
    const flatEnd=w.callout('Flat NVDA at '+sharePrice(spot)+' / '+outName(flat,'No KO'),
      shareCount(flatFlow.shares)+' delivered / '+pnl(flatPnl)+' share P&L'+
      (withSofr?' / '+total(flatFlow.sofr)+' SOFR':'')+' / '+pnl(flatTotal)+' total P&L / '+asReturn(flatTotal,r)+' return on capital.',84,{color:C.nvda,size:16});
    w.heading('When the comparison can change',flatEnd+13);
    const notes=[
      ['Price stays between strike and KO','The model can accumulate at the fixed strike while spot remains above it. Track the eligible daily close and remaining funding.'],
      ['Price hits KO then reverses','New purchases stop subject to the guarantee. Reassess the cost and current value of the received shares before choosing whether to sell or hold.'],
      ['Price falls and stays below strike','Delivered shares can lose value even if purchases continue. Compare the remaining commitment with the capital earmarked for it.']
    ];
    let y=flatEnd+19;
    notes.forEach(([title,body],i)=>{ y=w.callout(title,body,y,{size:16,color:i===2?C.strike:C.teal})+5; });
    return w.paragraph('See the five payout outcomes on pages 5-9, the six matched price paths on page 15 and the option comparison on page 17.',y+5,{size:13.5});
  }

  function compare(w,r,options) {
    const C = w.colors;
    const title=options?'Add options to the comparison':'The path changes the result';
    w.begin(options?17:15,options?'Options / six price paths':'Six price paths',title,
      'Same '+total(r.basis)+' starting capital and '+r.months+'-month endpoint. Gross P&L excludes cash interest and fees.');
    if(options) {
      const {putPremium, callPremium, callMonths} = options;
      w.metricStrip([
        [percent(90)+' SHORT PUT / 1 MONTH',sharePrice(putPremium)+' / share','First strike '+strikePrice(r.spot*.9)],
        [percent(115)+' COVERED CALL / '+callMonths+' MONTHS',sharePrice(callPremium)+' / share','First strike '+strikePrice(r.spot*1.15)]
      ],50);
    }
    const top=options?99:62;
    w.key([['Illustrated price',C.nvda],['Daily KO threshold',C.ko,[2,1]],['Purchase strike',C.strike,[1,1]]],top-6);
    const step=options?57:51;
    r.paths.forEach((p,i)=>{
      const y=top+i*step;
      w.rect(w.x,y,w.width,step-3,C.white,2);
      w.text((i+1)+'  '+p.name,w.x+3,y+7,{size:16,bold:true,max:89});
      w.text('Ends '+sharePrice(p.end)+' / '+outName(p.result),w.x+w.width-3,y+7,{size:13,color:C.muted,align:'right',max:87});
      pathBox(w,r,p.anchors,plotBox(w.x+16,y+13,68,22),[],true);
      const opts = options?.paths[i];
      const choices=options ? [[r.type+' accu',p.accu],['Short put',opts.put],['Covered call',opts.call]]:
        [[r.type+' accu',p.accu],['Outright',p.outright],['DCA',p.dca]];
      choices.forEach(([key,value],j)=>{
        const line=y+16+j*8;
        w.text(key,w.x+94,line,{size:14,color:C.muted,max:39});
        w.text(pnl(value),w.x+w.width-3,line,{size:17,bold:true,align:'right',
          color:value < 0 ? C.strike : value > 0 ? C.ko : C.ink,max:46});
      });
      const topValue=Math.max(...choices.map(([,n])=>n));
      const winners=choices.filter(([,n])=>n===topValue).map(([key])=>key).join(' / ');
      w.text('Highest P&L  '+winners,w.x+94,y+41,{size:12.5,bold:true,max:87});
      if(opts) w.text('Premiums  Put '+total(opts.putPremium)+' / Call '+total(opts.callPremium),
        w.x+3,y+49,{size:12.5,color:C.muted,max:w.width-6});
    });
    const end=top+step*r.paths.length+5;
    if(options) {
      const y=w.paragraph('Theoretical '+M.OPTION_STEPS+'-step American CRR, 50% first IV, 40% later IV, 4% rate and zero dividend. Monthly puts use one funded 100-share lot per sleeve. Assigned shares are held. Calls renew every four months while held and spot is at least entry. Residual shares stay invested.',end,{size:13});
      return w.paragraph('Expiry-only exercise for simulated payoffs. No live premiums are used. Small budgets can leave a sleeve without a contract.',y+3,{size:13});
    }
    return w.paragraph('NVDA shares are valued at each path endpoint, including after KO. Unused cash remains in the same budget. DCA uses one equal cash sleeve per month and retains any residual cash.',end,{size:14});
  }

  function workings(w,r) {
    const C = w.colors;
    const {withSofr}=r;
    const first=r.outcomes[0],last=r.outcomes.at(-1);
    w.begin(16,'Risk and calculation basis','Know the commitment',
      'Gross share value depends on the shares delivered and their sale price.');
    const stressPrice = format.pdfScenarioPrice(r.spot*.72);
    let y=w.callout('Full-tenor downside','At zero, full accumulation loses '+total(last.shareCost)+' on shares. At '+usd(stressPrice)+' the share P&L would be '+pnl(valueAt(last,stressPrice,r.strike))+'. KO can end future purchases while existing holdings remain exposed.',46,{color:C.strike});
    y=w.callout('Cash after early KO',shareCount(first.shares)+(first.shares===1?' costs ':' cost ')+total(first.shareCost)+'. Released principal '+total(first.unused)+
      ' / outside cash '+total(r.reserve)+(withSofr?' / cash refunded '+total(first.refunded)+' incl. '+total(first.sofr)+' SOFR':'')+
      ' / B Hold FD interest '+total(first.fd)+'.',y+5);
    w.heading('Monthly price paths / USD per share',y+12);
    // Months run down the page. All six paths stay side by side for every tenor.
    const columns=[['Month',.85],...r.paths.map((_,i)=>['Path '+(i+1),1])];
    const prices=Array.from({length:r.months+1},(_,m)=>['M'+m,...r.paths.map(p=>usd(p.anchors[m]))]);
    y=w.table(y+17,columns,prices,{row:9.5,font:14.5});
    return w.notesLink(y+9);
  }

  function calculationNotes(w,r) {
    w.begin(pageCount(r),'Appendix','Terms and calculation notes',
      'Settlement, interest and return assumptions for this report.');
    const withOutcomes = !shortReview(r);
    const sections = [];
    if (withOutcomes) {
      sections.push(['Sell and hold',
        'A sells delivered shares at the scenario price. A total P&L includes the share gain or loss'+
        (r.withSofr?' and SOFR earned before release.':'.')+
        ' B keeps the NVDA shares until maturity and places the full cash refund'+
        (r.withSofr?', including SOFR,':'')+
        ' into a fixed deposit (FD). B total P&L adds FD interest. Return on capital divides total P&L by unrounded invested capital.']);
      sections.push(['Cash refund and fixed deposit',
        'The full refund consists of unused principal'+(r.withSofr?' plus accrued SOFR.':'.')+
        ' FD interest = full refund x '+format.quote(r.deposit)+' p.a. x actual days from estimated release to maturity / 365. '+
        'An outcome with cash released at maturity earns zero FD interest. Cash outside the structure and share sale proceeds are excluded from the FD balance.']);
    }
    if (r.withSofr || r.review?.interest != null) {
      sections.push(['SOFR on eligible cash',
        'The report uses '+format.quote(r.rate)+' p.a. simple ACT/360 on eligible funded cash. '+
        'Monthly share settlements reduce the balance. SOFR accrues to KO or maturity and is included in the modeled cash refund. Actual cash crediting can differ.']);
    }
    sections.push(['Price levels and display rounding',
      'Spot, strike and KO are shown to the nearest dollar. Cash flow uses the exact trade terms. Scenario sale prices use $10 steps below $200 and $25 steps from $200. '+
      'Returns show one decimal below 10% and whole percentages from 10%. Cash amounts over $10,000 are displayed to the nearest $100. Calculations use unrounded cash amounts.']);
    sections.push(['Settlement and capital at risk',
      'A daily close at or above KO stops eligible purchases subject to the guarantee. The structure can continue buying shares above market if NVDA trades below the strike. '+
      'Release dates are model estimates. Confirm the executed quote, observation dates, settlement cycle and fees. Illustrations exclude fees, tax, financing, FX and dividends.']);
    let y=48;
    for (const [heading,detail] of sections) {
      w.line(w.x,y,w.x+w.width,y);
      w.heading(heading,y+8);
      y=w.paragraph(detail,y+16,{size:14,color:w.colors.ink})+8;
    }
    if (r.withSofr || r.review?.interest != null) {
      w.links([['New York Fed SOFR benchmark methodology','https://www.newyorkfed.org/markets/reference-rates/sofr']],y);
      y+=5;
    }
    return y;
  }

  function prepare(report, sources, now) {
    const {spot, strike, ko} = report;
    const comparison = market.comparisonData(sources.prices,sources.financials,sources.bos);
    const earnings = sources.earnings ?? market.earningsRows(sources.prices,sources.bos);
    let volatility;
    try {
      volatility = window.NvdaSigmaChart.analyse(sources.prices.daily, {reference:spot,strikePrice:strike,koPrice:ko});
    } catch { /* The report displays the existing unavailable state for page 3. */ }
    if (shortReview(report)) return {report, sources, now, comparison, earnings, volatility};
    const {tree} = window.OptionsMath;
    const callMonths = Math.min(4, report.months);
    const premium = (type, level, months) => tree(spot, level, months/12, .04, 0, .5, type, true, M.OPTION_STEPS);
    const options = {callMonths, putPremium:premium('put', spot*.9, 1), callPremium:premium('call', spot*1.15, callMonths),
      paths:report.paths.map(path => M.optionComparison(report, path))};
    return {report, sources, now, comparison, earnings, volatility, options};
  }

  function newDocument() {
    return new window.jspdf.jsPDF({orientation:'portrait',format:'a4',unit:'mm',compress:true,putOnlyUsedFonts:true});
  }

  function compose(pdf, snapshot, theme) {
    const {report, sources, now, comparison, earnings, volatility, options} = snapshot;
    const target = sources.fairValue?.value === format.bosTarget ? sources.fairValue :
      {value:format.bosTarget,reference:true};
    const identity = format.pdfIdentity([report.selection],now,'full-page');
    pdf.accumulatorFilename = themes.select(theme.id).id === theme.id
      ? identity.filename.replace(/\.pdf$/,' '+theme.id+'.pdf') : identity.filename;
    pdf.setProperties({title:pdf.accumulatorFilename,subject:report.review?'Trade Review':'Full Page'});
    const w=writer(pdf,report,identity,theme);
    if (report.review?.koDate) {
      window.AccumulatorKoPages.summary(w,report,sources.prices,target);
      window.AccumulatorKoPages.plan(w,report);
      pricePage(w,report,sources.prices,target,comparison,earnings);
      ivPage(w,report,sources.prices,volatility);
      valuationPage(w,sources.financials,sources.prices,true,5);
    } else if (report.review) {
      reviewPage(w,report,sources.prices,target);
      ivPage(w,report,sources.prices,volatility);
      valuationPage(w,sources.financials,sources.prices,true);
    } else {
      pricePage(w,report,sources.prices,target,comparison,earnings);
      valuationPage(w,sources.financials,sources.prices);
      volatilityPage(w,report,sources.prices,volatility);
    }
    if (!shortReview(report)) {
      w.fit(overview,report);
      report.outcomes.forEach((item,index)=>w.fit(outcome,report,item,index));
      w.fit(cash,report);
      pathPage(w,report);
      profitPage(w,report);
      w.fit(strategies,report);
      w.fit(executive,report);
      w.fit(compare,report,null);
      w.fit(workings,report);
      w.fit(compare,report,options);
    }
    // Keep all existing strategy page references stable, including the option comparison on p.17.
    window.AccumulatorCompanyPages.append(pdf, w.footer, coveredResearch(report), {accumulator:true, comparison, number:reportNumber, date});
    w.fit(calculationNotes,report);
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
