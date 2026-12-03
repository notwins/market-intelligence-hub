(() => {
  'use strict';

  const {price, shares, pdfTimestamp, pdfTerms} = AccumulatorFormat;

  function reportWriter(pdf, colour, stamp) {
    const clean = value => String(value ?? '').replace(/[·–—]/g, match => match === '·' ? '|' : '-');
    const text = (value, x, y, size = 10, options) => {
      pdf.setTextColor(colour.ink);
      pdf.setFontSize(size);
      pdf.text(clean(value), x, y, options);
    };
    function title(title, subtitle) {
      pdf.setFillColor(colour.soft);
      pdf.roundedRect(12, 12, 186, 24, 3, 3, 'F');
      text(title, 16, 22, 18);
      text(subtitle, 16, 30, 9);
      text(pdfTimestamp(stamp) + ' SGT', 195, 30, 8, {align: 'right'});
    }
    function table(y, titles, columns, rows, spacing = 5) {
      pdf.setFillColor(colour.soft);
      pdf.rect(12, y - 4, 186, 5.5, 'F');
      titles.forEach((value, i) => text(value, columns[i], y, 7.8));
      rows.forEach((row, index) => row.forEach((value, i) => text(value, columns[i], y + (index + 1) * spacing, 8)));
    }
    function chart(y, values, {stroke, marks = []} = {}) {
      const top = y + 2, bottom = y + 37, left = 26, right = 194;
      const spread = [...values, ...marks.map(mark => mark.price)];
      const min = Math.min(...spread);
      const max = Math.max(...spread);
      const pad = Math.max(.05, (max - min) * .085);
      const low = Math.max(0, min - pad);
      const high = max + pad;
      const scale = v => bottom - (bottom - top) * (v - low) / (high - low);
      const x = i => left + i * (right - left) / Math.max(1, values.length - 1);
      for (let i = 0; i < 4; i++) {
        const level = low + (high - low) * i / 3;
        const rowY = scale(level);
        pdf.setDrawColor(colour.line).setLineWidth(.18).line(left, rowY, right, rowY);
        text(price(level), left - 2, rowY + .5, 7, {align:'right'});
      }
      pdf.setDrawColor(stroke || colour.teal).setLineWidth(.45);
      values.forEach((v,i) => { if (i) pdf.line(x(i - 1), scale(values[i - 1]), x(i), scale(v)); });
      for (const mark of marks) {
        pdf.setDrawColor(mark.colour).setLineWidth(.27);
        pdf.setLineDashPattern([1.2, .9], 0).line(left, scale(mark.price), right, scale(mark.price)).setLineDashPattern([], 0);
      }
    }
    function note(value, y) {
      pdf.setTextColor(colour.ink).setFontSize(8);
      pdf.text(pdf.splitTextToSize(clean(value), 184), 13, y);
    }
    return {title, table, chart, note, text};
  }

  function download({pages, quote, edition, result, source, spotSource, values, market, trials, comparisons, theme}) {
    if (!window.jspdf?.jsPDF) throw Error('The PDF library is still loading.');
    const pdf = new window.jspdf.jsPDF({format:'a4', unit:'mm', compress:true, putOnlyUsedFonts:true});
    const css = getComputedStyle(document.body);
    const c = name => css.getPropertyValue(name).trim();
    const colour = {ink:c('--ink'), soft:c('--soft'), line:c('--line'), teal:c('--beta-secondary'), ko:c('--lav'), strike:c('--beta-tertiary')};
    const stamp = new Date();
    const {title, table, chart, note, text} = reportWriter(pdf, colour, stamp);
    const {strike, ko, sold, remaining, proceeds, marketDifference, holdDifference, koDay, exitDay, closes, rows} = result;
    const koNote = koDay ? 'KO observation day ' + koDay + ' at ' + price(closes[koDay - 1]) + ' | Exit day ' + exitDay : 'No KO through modelled maturity';
    title('NVDA Decumulator Beta 2', source + ' | ' + theme[0].toUpperCase() + theme.slice(1));
    text(quote.minimum + 'M guarantee | ' + quote.months + 'M tenor | ' + quote.days + ' days | ' + shares(values.sharesPerDay) + ' shares/day', 13, 44);
    text('Starting price ' + price(values.spot) + ' | Strike ' + quote.strike + '% (' + price(strike) + ') | KO ' + quote.ko + '% (' + price(ko) + ')', 13, 50);
    text(spotSource + ' | ' + (values.inclusive ? 'At or below KO' : 'Strictly below KO') + ' | ' + koNote, 13, 56, 8.5);
    table(67, ['SHARES SOLD', remaining < 0 ? 'SHARE SHORTFALL' : 'SHARES HELD', 'GROSS PROCEEDS', 'VS DAILY MARKET', 'VS HOLDING'], [14, 49, 85, 124, 163],
      [[shares(sold), shares(Math.abs(remaining)), price(proceeds), price(marketDifference), price(holdDifference)]], 6);
    text('Simulated NVDA closes in USD', 13, 85, 10);
    chart(89, [values.spot, ...closes], {marks:[{price:strike, colour:colour.strike}, {price:ko, colour:colour.ko}]});
    text('Start', 26, 132, 8);
    text('Final observation', 194, 132, 8, {align:'right'});
    text('Sell strike ' + price(strike) + ' | Downside KO ' + price(ko) + ' | Modelled exit price ' + price(result.exitPrice), 13, 139, 8);
    text('Accrued sale proceeds by settlement period', 13, 151, 10);
    const clipped = rows.length > 18;
    const shown = clipped ? [...rows.slice(0, 17), rows.at(-1)] : rows;
    table(160, ['MONTH', 'THROUGH DAY', 'SHARES SOLD', 'GROSS PROCEEDS', 'VS DAILY MARKET', 'SHARES HELD'], [14, 32, 62, 90, 126, 165],
      shown.map(row => [row.month + (row.ko ? ' (KO)' : ''), row.day, shares(row.sold), price(row.proceeds),
        price(row.marketDifference), shares(row.remaining)]), 5);
    if (clipped) text('First 17 periods and final period shown. See the site for the full ledger.', 13, 257, 8);
    note('Illustrative model. The final term sheet governs the observation schedule, minimum deliveries and settlement. Results exclude UF, other fees, funding, dividends, FX and taxes.', 13 + 254);

    if (pages === 2) {
      pdf.addPage();
      title('NVDA scenario comparison', 'Price history and alternative paths');
      if (market.length > 1) {
        const first = market[0][0];
        const last = market.at(-1)[0];
        text('Market Intel NVDA closing prices in USD', 13, 46, 11);
        chart(51, market.map(p => p[1]));
        text(first, 26, 95, 8);
        text(last, 194, 95, 8, {align:'right'});
      } else {
        text('Historical price series unavailable at export.', 13, 53);
      }
      text('Same quote across three illustrative paths', 13, 109, 11);
      table(119, ['PATH', 'KO DAY', 'SHARES SOLD', 'GROSS PROCEEDS', 'VS HOLDING'], [14, 51, 82, 119, 161],
        trials.map(({name, scenario:s}) => [name, s.koDay || 'No KO', shares(s.sold), price(s.proceeds), price(s.holdDifference)]), 6);
      if (comparisons.length) {
        text('Indicative structures on the selected path', 13, 152, 11);
        table(162, ['TENOR / GM', 'STRIKE', 'KO', 'KO DAY', 'SHARES SOLD', 'GROSS PROCEEDS'], [14, 49, 72, 93, 119, 158],
          comparisons.slice(0,15).map(({quote:q, scenario:s}) => [q.months + 'M / ' + q.minimum + 'M', q.strike + '%', q.ko + '%',
            s ? s.koDay || 'No KO' : '-', s ? shares(s.sold) : '-', s ? price(s.proceeds) : '-']), 5);
        if (comparisons.length > 15) text('First 15 comparisons shown. See the site for all selected quotes.', 13, 247, 8);
      }
      note('A rising price can make the agreed strike lower than market. A falling price can stop future sales and leave you holding shares. Confirm collateral and delivery requirements with the issuer.', 262);
    }

    const filename = MarketIntelPdfNames.filename({section:'Tools', subsection:'Decumulators', type:'Simulator',
      title:'NVDA Decumulator Beta 2', detail:pdfTerms({quote, spot:values.spot}), edition}, stamp);
    pdf.save(filename);
  }

  window.DecumulatorPdf = {download};
})();
