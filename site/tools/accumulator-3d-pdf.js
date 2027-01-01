// Shared vector report for the browser and the regular market edition.
(function (root) {
  'use strict';
  const heat = [
    ['#14623e', '#e0f2e6'], ['#3d632a', '#e9f2df'], ['#74560e', '#f7eed2'],
    ['#924818', '#f9e8da'], ['#a1263a', '#f7e1e7']
  ];
  const link = 'https://notwins.github.io/market-intelligence-hub/tools/accumulator-3d.html';
  const count = n => n.toLocaleString('en-US');
  const usd = n => n.toLocaleString('en-US', {style: 'currency', currency: 'USD'});
  const day = iso => new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
  }).format(new Date(iso + 'T12:00:00Z'));
  const products = {sn:'SN | Structured Note', si:'SI | OCBC Structured Investment'};
  const within = (value, maximum) => Number.isFinite(value) && value > 0 && value <= maximum;

  function newDocument(jsPDF) {
    return new jsPDF({unit:'pt', format:'a4', orientation:'portrait', compress:true, putOnlyUsedFonts:true, floatPrecision:3});
  }

  function build({jsPDF, pricing, sources, edition, closeDate, spot, target, summaryOnly = false, doc = newDocument(jsPDF), theme}) {
    if (!summaryOnly && (!within(spot, 100000) || !within(target, 1e9))) throw Error('Invalid trade inputs');
    const expected = ['sn', 'si', ...pricing.summarySpreads.flatMap(bps => ['sn-' + bps, 'si-' + bps])];
    if (sources.map(s => s.id).join('/') !== expected.join('/')) throw Error('Invalid pricing sources');
    if (sources.some(source => !source.rows.some(row => Number.isInteger(row.cents)))) throw Error('Empty pricing grid');
    const C = theme?.colors;
    const ink=C?.ink ?? '#172e43', blue=C?.blue ?? '#25496e', muted=C?.muted ?? '#46596b', teal=C?.teal ?? '#1c5c4d';
    const line=C?.line ?? '#d3dfe5', lilac=C?.violet ?? '#eae4f3', plum=C?.nvda ?? '#3f285b', cool=C?.wash ?? '#eaf1f7';
    const stacked = theme?.id==='mobile-ledger';
    const width = doc.internal.pageSize.getWidth();
    const left = 26, right = width - left, span = right - left;
    const pages = [];
    const format = root.AccumulatorFormat ?? require('./accumulator-format.js');
    const filename = 'nvda '+edition+(summaryOnly ? ' strike summary' : ' pricing')+(theme?' '+theme.id:'')+'.pdf';
    const footers = [];
    const colour = cents => heat[pricing.heatBand(cents)];
    doc.setProperties({title:'NVDA Accumulator | ' + day(edition), subject:'Strike pricing and trade sizing'+(theme?' | '+theme.label:'')});
    function text(value, x, y, size = 9, fg = ink, bold = false, align = 'left', max = span, title = false) {
      doc.setFont((title?theme?.titleFont:theme?.font) ?? 'helvetica',
        title?(theme?.titleWeight ?? 'bold'):bold?'bold':'normal').setFontSize(size).setTextColor(fg);
      const str = String(value);
      const length = doc.getTextWidth(str);
      if (length > max) doc.setFontSize(size * max / length);
      doc.text(str, x, y, {align});
    }
    function rect(x, y, w, h, bg) {
      doc.setFillColor(bg).rect(x, y, w, h, 'F');
    }
    function header(title, subtitle, tag, sourceId) {
      if (pages.length) doc.addPage();
      doc.outline.add(null, title, {pageNumber:pages.length + 1});
      const page = {title, sourceId, values:[]};
      pages.push(page);
      if (C) rect(0,0,width,doc.internal.pageSize.getHeight(),C.paper);
      if (theme?.id==='decision-brief') rect(0,0,width,86,C.termsWash);
      if (theme?.id==='private-bank') rect(left,37,span,1,C.ruleStrong);
      else rect(0,0,width,theme?.id==='swiss-grid'?3:5,teal);
      text('NVDA ACCUMULATOR', left, 28, 9, teal, true);
      text('Generated ' + day(edition) + '   |   SGT', right, 28, 9, muted, true, 'right');
      text(title, left, 62, theme?.id==='private-bank'?25:21, ink, true, 'left', span, true);
      text(subtitle, left, 78, 10, blue, true);
      text(tag, right, 78, 9, muted, false, 'right');
      return page;
    }
    function footer(notes, summary) {
      rect(left, 745, span, .75, line);
      notes.forEach((note, i) => text(note, left, 755 + 9 * i, 8.25, muted));
      const label = summary ? 'Open interactive strike summaries' : 'Open pricing and sizing tables';
      text(label, left, 784, 8.5, teal, true);
      doc.link(left, 776, 145, 10, {url:link + (summary ? '#strike-summary' : '#pricing-tables')});
      text('Indicative levels only. Confirm terms with the desk.', width / 2, 784, 8, muted, false, 'center');
    }
    function summary(source) {
      const productSources = pricing.summarySourceOrder(sources.filter(s => s.issuer === source.issuer));
      const archive = productSources.find(item => item.spreadBps !== null && !item.upfrontBps);
      const exact200 = productSources.find(item => item.upfrontBps === 200);
      const grids = productSources.map(s => s.rows);
      const sections = pricing.summaryRows(grids);
      const reference = Number.isFinite(spot) ? spot : null;
      const available = grids.flat().filter(row=>Number.isFinite(row.cents));
      footers.push(format.pdfFields(reference ? available.map(row=>({
        spot:reference, ko:reference*row.ko/100, strike:reference*row.cents/10000
      })) : []));
      const page = header(source.id.toUpperCase() + '  |  Strike summary', products[source.id],
        'Desk ' + day(source.asOf) + '  /  Archive ' + day(archive.asOf), source.id);
      text('KO = knock-out     /     GM = guaranteed months     /     Pricing spreads in bps', left, 99, 8.7, muted);
      text('Lower', right - 88, 99, 8.2, heat[0][0], true, 'right');
      heat.forEach(([fg], i) => rect(right - 82 + i * 9, 92, 8, 7, fg));
      text('Higher', right, 99, 8.2, heat[4][0], true, 'right');
      const koWidth = 46, cell = (span - koWidth) / 12;
      const labels = productSources.map(item => item.spreadBps === null ?
        (item.upfrontBps ? 'Desk ' + item.upfrontBps : 'Desk') : item.spreadBps + ' bps');
      let y = 110;
      rect(left, y, koWidth - 1, 35, cool);
      text('KO', left + koWidth - 6, y + 21, 9.2, blue, true, 'right');
      for (let g = 0; g < 3; g++) {
        const start = left + koWidth + g * 4 * cell;
        rect(start, y, 4 * cell - 1.4, 17, lilac);
        text('GM ' + (g + 1), start + 2 * cell, y + 12, 9.8, plum, true, 'center');
        labels.forEach((label, i) => {
          const x = start + i * cell;
          rect(x, y + 18, cell - 1, 17, i ? '#f4f0f8' : cool);
          text(label, x + cell / 2, y + 29.5, 8.4, i ? plum : blue, true, 'center');
        });
      }
      y += 36;
      const n = sections.reduce((sum, s) => sum + s.rows.length, 0);
      const rh = Math.min(22, (740 - y - sections.length * 17) / n);
      if (rh < 13) throw Error('Too many rows for one legible summary');
      for (const section of sections) {
        rect(left, y, span, 16, '#edf0f4');
        text(section.tenor + 'M TENOR', left + 6, y + 11.5, 8.8, blue, true);
        y += 17;
        for (const row of section.rows) {
          const base = y + rh / 2 + 2.8;
          rect(left, y, koWidth - 1, rh - 1, cool);
          text(row.ko + '%', left + koWidth - 6, base, 9.3, blue, true, 'right');
          page.values.push(row.ko + '%');
          row.cells.forEach(({cents}, i) => {
            const x = left + koWidth + i * cell;
            const [fg, bg] = cents == null ? ['#667789', '#f5f6f8'] : colour(cents);
            const label = cents == null ? '-' : pricing.summaryStrike(cents);
            if (cents != null) page.values.push(label);
            rect(x, y, cell - (i % 4 === 3 ? 1.9 : .8), rh - 1, bg);
            text(label, x + cell - 5.5, base, 9.3, fg, cents != null, 'right');
          });
          y += rh;
        }
      }
      footer([
        exact200 ? 'The spread columns include SN 300 bp upfront (' + day(source.asOf) +
          ') and 200 bp upfront (' + day(exact200.asOf) + ').' :
          'The spread columns show supplied ' + source.id.toUpperCase() + ' strikes for ' + day(archive.asOf) + '.',
        '300 bps = 3%, 200 bps = 2%, 100 bps = 1%. A dash marks an unavailable strike.',
        (closeDate ? 'Illustrative amounts at the ' + day(closeDate) + ' close.' : 'Illustrative amounts at the selected price.') +
          ' Match quote dates, tenor, KO and GM before comparing.'
      ], true);
    }

    function exposureChart(rows, y) {
      const maximum = Math.max(...rows.map(row => row.nominal));
      text('Minimum and full-tenor purchase costs', left, y, 13, ink, true);
      rect(left, y + 13, 10, 8, teal);
      text('Minimum cost', left + 15, y + 20, 8.8, teal, true);
      rect(left + 96, y + 13, 10, 8, '#b6cedf');
      text('Remaining cost if there is no early KO', left + 111, y + 20, 8.8, blue);
      text('Min / full USD', right, y + 20, 8.8, muted, true, 'right');
      const bar = span - 232;
      rows.forEach((row, i) => {
        const base = y + 45 + i * 24;
        const terms = row.tenor + 'M   /   KO ' + row.ko + '%   /   GM ' + row.g;
        text(terms, left, base, 8.9, muted);
        rect(left + 118, base - 9, bar * row.nominal / maximum, 11, '#b6cedf');
        rect(left + 118, base - 9, bar * row.minCost / maximum, 11, teal);
        text(format.pdfAmount(row.minCost) + ' / ' + format.pdfAmount(row.nominal), right, base, 9, ink, true, 'right', 106);
      });
    }

    function details(source, rows, part) {
      const desk = source.spreadBps === null;
      const name = source.label + '  |  Pricing & sizing';
      footers.push(format.pdfFields(rows.map(row => ({
        spot, ko:row.koPrice, strike:row.strikePrice, invested:row.nominal, daily:row.dailyShares, monthly:row.fullShares/row.tenor,
        monthlyAverage:true, total:row.fullShares, days:row.days
      }))));
      const page = header(name + part, products[source.issuer],
        (source.upfrontBps ? source.upfrontBps + ' bp upfront · ' : desk ? 'Desk quotes ' : 'Spread quotes ') + day(source.asOf), source.id);
      const brief = theme?.id==='decision-brief';
      const fill = C?.termsWash ?? '#edf4f1';
      if (brief) {
        rect(left,89,span/2-3,30,C.sell);
        rect(left+span/2+3,89,span/2-3,30,C.hold);
      } else rect(left,89,span,30,fill);
      text('NVDA  ' + usd(spot), left + 8, 108, 10.4, brief?C.white:teal, true, 'left', 128);
      text(closeDate ? 'Close ' + day(closeDate) + ' / illustration' : 'Custom price / illustration', left + 124, 108, 9.2, brief?C.white:muted);
      text('Target  ' + format.pdfAmount(target), right - 8, 108, 10.4, brief?C.white:teal, true, 'right', 190);
      const estimated = rows.some(row => row.estimated);
      const columns = [
        ['KO', '%', 35], ['KO', 'USD', 48], ['GM', 'mo', 26], ['Strike', '%', 45],
        ['Strike', 'USD', 48], ['Discount', '%', 45], ['GM', estimated ? 'days*' : 'days', 33], ['Shares', '/ day', 39],
        [estimated ? 'Min*' : 'Min', 'shares', 45], ['Full', 'shares', 48], [estimated ? 'Min cost*' : 'Min cost', 'USD', 50], ['Nominal', 'USD', 53]
      ];
      const scale = span / columns.reduce((n, col) => n + col[2], 0);
      let x = left, y = 129;
      const bounds = columns.map(([a, b, weight], i) => {
        const w = stacked?span/6:weight*scale;
        const top = y+(stacked && i>=6?18:0);
        if (stacked && i===6) x=left;
        rect(x,top,w-.5,stacked?17:26,i<3?cool:i<6?lilac:i<10?(C?.tealWash ?? '#e0eee9'):cool);
        const fg = i < 3 || i >= 10 ? blue : i < 6 ? plum : teal;
        if (stacked) text(a+' '+b,x+w-5,top+11.7,9,fg,true,'right',w-9);
        else {
          text(a,x+w-4,top+10.5,8.1,fg,true,'right',w-6);
          text(b,x+w-4,top+21,8,fg,false,'right');
        }
        x += w;
        return [x - w, w];
      });
      y += stacked?37:27;
      const tenors = [...new Set(rows.map(row => row.tenor))];
      const rh = Math.min(stacked?33:25, (740 - y - 16 * tenors.length) / rows.length);
      const size = stacked?11.4:Math.min(9.3,rh*.79);
      for (const tenor of tenors) {
        const group = rows.filter(row => row.tenor === tenor);
        rect(left, y, span, 15, '#e8eef2');
        text(tenor + 'M TENOR    /    ' + group[0].days + ' trading days', left + 5, y + 10.8, 8.5, blue, true);
        y += 16;
        group.forEach((row, i) => {
          const [fg, bg] = colour(row.cents);
          const values = [
            row.ko + '%', usd(row.koPrice), row.g, (row.cents / 100).toFixed(2) + '%',
            usd(row.strikePrice), row.discount.toFixed(2) + '%', row.guaranteeDays, count(row.dailyShares),
            count(row.minShares), count(row.fullShares), format.pdfAmount(row.minCost), format.pdfAmount(row.nominal)
          ];
          if (i % 2 === 1 || stacked) rect(left,y,span,rh,C?.wash ?? '#f5f7f8');
          const sub = stacked?rh/2:rh;
          values.forEach((value, j) => {
            const [start, w] = bounds[j];
            const highlight = j === 3 || j === 4;
            const top = y+(stacked && j>=6?sub:0);
            if (highlight) rect(start,top,w,sub-.5,bg);
            const color = highlight ? fg : j < 2 ? blue : [7, 8].includes(j) ? teal : ink;
            text(value, start + w - 4, top + sub / 2 + size * .31, size, color,
              highlight || j === 7 || j === 8 || j === 11, 'right', w - 6.5);
          });
          if (stacked) rect(left,y+rh-1,span,1,C.line);
          page.values.push(values.map(String));
          y += rh;
        });
      }
      if (y + rows.length * 24 + 78 < 740) exposureChart(rows, y + 34);
      const schedule = estimated
        ? '* Estimated GM days = trading days x GM / tenor, rounded to whole days. Minimum shares and costs are estimates.'
        : 'GM days use the supplied guarantee schedule. Minimum shares = daily shares x GM days.';
      footer([
        schedule,
        'Daily shares round up using the unrounded strike. Full shares and nominal assume no early knock-out. Amounts above $10K round to $100.',
        'GM = guaranteed months. Discount is relative to NVDA spot. Rows show supplied strike percentages.'
      ], false);
    }

    sources.slice(0, 2).forEach(summary);
    if (!summaryOnly) for (const source of sources) {
      const rows = source.rows.filter(row => row.cents != null)
        .map(row => pricing.amounts(row, spot, target))
        .sort((a, b) => b.tenor - a.tenor || b.ko - a.ko || a.g - b.g);
      if (rows.some(row => !(row.days > 0 && row.guaranteeDays > 0 && row.guaranteeDays <= row.days &&
          Number.isSafeInteger(row.fullShares) && Number.isSafeInteger(row.minShares)))) throw Error('Missing sizing schedule');
      // Split any larger future grids without shrinking the schedule to unreadable text.
      const parts = Math.ceil(rows.length / (stacked?20:50)), length = Math.ceil(rows.length / parts);
      for (let i = 0; i < parts; i++) {
        details(source, rows.slice(i * length, (i + 1) * length), parts > 1 ? '  (' + (i + 1) + '/' + parts + ')' : '');
      }
    }
    pages.forEach((page, i) => {
      doc.setPage(i + 1);
      format.pdfFooter(doc,{date:edition,fields:footers[i]},i+1,pages.length,theme?.label ?? '',left*25.4/72);
    });
    return {filename,bytes:new Uint8Array(doc.output('arraybuffer')), pages};
  }

  async function render(options, style) {
    const themes = root.AccumulatorFullPackThemes ?? require('./accumulator-full-pack-themes.js');
    const theme = themes.select(style);
    const doc = newDocument(options.jsPDF);
    await themes.installFonts(doc,theme);
    return build({...options,doc,theme});
  }

  if (typeof module === 'object' && module.exports) module.exports = {build,render};
  else root.Accumulator3DPdf = {build,render};
})(globalThis);
