(() => {
  'use strict';
  const profile = window.AccumulatorBetaProfile;
  const symbol = profile?.symbol ?? 'NVDA';
  const alpha = Boolean(window.document?.body?.classList?.contains?.('sn-alpha'));
  const quoteLabel = quote => quote.product + (alpha && quote.upfrontBps ? ' ' + quote.upfrontBps + ' bp' : '');
  const edition = profile?.edition ?? (alpha ? 'SN Alpha' : 'Beta 2');
  const fmt = window.AccumulatorFormat;
  const sharePrice = symbol === 'NVDA' && !alpha ? fmt.money : fmt.price;
  const cash = value => symbol === 'NVDA' ? fmt.pdfAmount(value) : fmt.money(value);
  const profit = value => symbol === 'NVDA' ? fmt.pdfPnl(value) : fmt.returnMoney(value);
  const rate = value => symbol === 'NVDA' ? fmt.pdfReturn(value) : fmt.signedRate(value);
  const reportUrl = 'https://notwins.github.io/market-intelligence-hub/tools/' + (profile ? 'gld-accumulator-beta3.html' : alpha ? 'accumulator-alpha.html' : 'accumulator-beta');
  const read = selector => document.querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim() || '';
  const readPrices = selector => symbol === 'NVDA' && !alpha ? fmt.pdfPriceText(read(selector)) : read(selector);
  const date = value => value ? new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
  }).format(new Date(value + 'T00:00:00Z')) : '';
  const risk = 'The commitment to buy at strike can produce losses if ' + (profile?.symbol ?? 'NVIDIA') + ' falls. Issuer default can cause a total loss.';
  const timing = sim => sim.koDay ? 'Knock-out on day ' + sim.koDay : 'Maturity in month ' + sim.exit.month;

  function captureStress() {
    const input = document.getElementById('nv-stress-price');
    const price = input?.valueAsNumber;
    return {
      stressPrice: input?.checkValidity() && Number.isSafeInteger(Math.round(price * 100)) ? price : null,
      stressResult: readPrices('#nv-stress-result strong'),
      stressPayout: readPrices('#nv-stress-result .nv-work'),
      stressExample: readPrices('#nv-history-example'),
      stressPath: readPrices('#nvda-multiple-scenario')
    };
  }

  function capture(sections) {
    const selected = new Set(sections.map(section => section.key));
    const has = (...keys) => keys.some(key => selected.has(key));
    const live = window.AccumulatorMarket.getClientSelection();
    const view = {
      deal: has('setup', 'client-sheet'),
      chart: has('overview', 'chartTitle'),
      capital: has('overview', 'ledger'),
      overview: has('overview'),
      scenario: has('scenario-returns'),
      compare: has('compare'),
      library: has('library'),
      stress: has('nvda-stress-context'),
      guide: has('accumulator-guide'),
      archive: has('pricing-archive'),
      after: has('after'),
      notes: has('notes-and-terms'),
      live
    };
    if (view.deal) view.setupError = read('#setupError');
    if (view.library || view.compare) view.comparison = window.AccumulatorComparison?.getSnapshot();
    if (live && view.capital) {
      Object.assign(view, window.AccumulatorMonthlyCash.getOverview());
      if (view.overview && window.AccumulatorMarket.getChartHistory) {
        view.history = window.AccumulatorMarket.getChartHistory();
      } else if (view.overview && document.querySelector('#overview [data-nvda-overlay="prices"]')?.checked) {
        const {ordered, daily, latest} = window.AccumulatorMarket.getState();
        if (latest) {
          const cutoff = new Date(latest[0] + 'T00:00:00Z');
          cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
          const first = cutoff.toISOString().slice(0, 10);
          const firstDaily = daily[0]?.[0];
          view.history = ordered.filter(([day]) => day >= first && (!firstDaily || day < firstDaily))
            .concat(daily.filter(([day]) => day >= first));
        }
      }
      view.calculationNotes = ['monthly-cash-reconcile', 'monthly-cash-rounding', 'monthly-cash-timing', 'overviewHistoryNote']
        .filter(id => !document.getElementById(id).hidden).map(id => id==='overviewHistoryNote' ? readPrices('#'+id) : read('#' + id)).filter(Boolean);
    }
    if (view.stress) {
      Object.assign(view, captureStress());
      view.stressBasis = readPrices('#nv-history-frequency > p').split(' The note uses')[0];
      view.stressFrequency = Array.from(document.querySelectorAll('.nv-frequency-pair > :is(div, article)'), node => ({
        value: node.querySelector('strong').textContent.trim(),
        label: node.querySelector('span').textContent.trim()
      }));
      const fundamentals = document.querySelector('#nv-stress-fundamentals');
      const ratios = Array.from(fundamentals?.querySelectorAll('.nv-fundamentals-multiples > div') || [],
        node => [node.querySelector('dt').textContent, node.querySelector('dd').firstChild.textContent]);
      if (ratios.length) {
        view.stressFundamentals = {
          lead: readPrices('.nv-fundamentals-lead'),
          ratios,
          balance: read('[data-valuation-balance]'),
          earnings: read('[data-valuation-earnings]'),
          implications: read('.nv-fundamentals-implied > span'),
          sensitivity: Array.from(fundamentals.querySelectorAll('.nv-fundamentals-sensitivity table tr'), row => ({
            cells: Array.from(row.cells, cell => cell.textContent.trim()),
            benchmarkTones: Array.from(row.cells, cell => cell.dataset.benchmarkTone),
            aboveBenchmark: row.hasAttribute('data-above-benchmark'),
            crossover: row.hasAttribute('data-crossover'),
            custom: row.hasAttribute('data-custom-sensitivity')
          })),
          sensitivityBasis: readPrices('.nv-fundamentals-sensitivity-basis'),
          sensitivityComparison: readPrices('.nv-fundamentals-sensitivity-comparison'),
          customComparison: readPrices('.nv-fundamentals-custom-comparison')
        };
      }
      view.valuation = Array.from(document.querySelectorAll('.nvda-valuation-summary > *'), node => node.textContent.trim()).join('  /  ');
    }
    if (view.archive) view.archiveDate = read('#pricing-archive summary');
    return view;
  }

  function render({doc, colour, view, style, stamp, logo, printText, drawBilingual, append = false}) {
    const w = doc.internal.pageSize.getWidth();
    const margin = 15;
    const width = w - 2 * margin;
    const bottom = doc.internal.pageSize.getHeight() - 18;
    const {live} = view;
    const sim = live?.simulation;
    let y = 0;
    let first = true;

    function font(size, tone = 'ink', weight = 'normal', family = 'helvetica') {
      doc.setFont(family, weight);
      doc.setFontSize(size);
      doc.setTextColor(colour[tone]);
    }
    function fill(tone, x, top, span, height, radius = 0) {
      doc.setFillColor(colour[tone]);
      if (radius) doc.roundedRect(x, top, span, height, radius, radius, 'F');
      else doc.rect(x, top, span, height, 'F');
    }
    function rule(tone, x, top, end, yEnd = top, stroke = .25) {
      doc.setDrawColor(colour[tone]);
      doc.setLineWidth(stroke);
      doc.line(x, top, end, yEnd);
    }
    function text(value, x, baseline, size, tone, options = {}) {
      const {align = 'left', weight = 'normal', family = 'helvetica'} = options;
      font(size, tone, weight, family);
      doc.text(printText(String(value)), x, baseline, {align});
    }
    function fitted(value, x, baseline, span, size, tone = 'ink', family = 'helvetica', chinese) {
      font(size, tone, 'bold', family);
      const label = printText(String(value));
      if (drawBilingual?.(label, x, baseline, {size, span, chinese})) return;
      const adjusted = Math.min(size, size * span / Math.max(span, doc.getTextWidth(label)));
      doc.setFontSize(adjusted);
      doc.text(label, x, baseline);
    }
    function wrap(value, x, top, span, size = 10.5, tone = 'ink', weight = 'normal') {
      if (!value) return top;
      font(size, tone, weight);
      const lines = doc.splitTextToSize(printText(value), span);
      doc.text(lines, x, top + size * .31, {lineHeightFactor: 1.24});
      return top + lines.length * size * .44;
    }
    function page(title, subtitle) {
      if (!first || append) doc.addPage();
      append = false;
      fill('accent', 0, 0, w * .5, 2.2);
      fill('secondary', w * .5, 0, w * .28, 2.2);
      fill('tertiary', w * .78, 0, w * .22, 2.2);
      const panelHeight = first ? 42 : 31;
      fill('hero', 0, 2.2, w, panelHeight);
      fill('secondaryLight', w - 50, 2.2, 50, panelHeight);
      logo(symbol, w - 43, first ? 5.5 : 4, first ? 30 : 24);
      if (first) {
        fitted(symbol + ' ACCUMULATOR  /  ' + edition.toUpperCase(), margin, 11.5, width - 39, 8, 'accent', 'helvetica', '累计认购');
        fitted(title, margin, 26.5, width - 39, 28, 'ink', 'times');
        wrap(subtitle || (style + ' colour style  /  ' + stamp), margin, 32, width - 40, 9, 'muted');
      } else fitted(title, margin, 21, width - 39, 27, 'ink', 'times');
      y = first ? 53 : 43;
      first = false;
    }
    function space(height, continuation) {
      if (y + height > bottom) page(continuation);
    }
    function heading(title, description, height = 24) {
      space(height, title);
      fitted(title, margin, y + 5.5, width, 19, 'ink', 'times');
      y += 9;
      y = wrap(description, margin, y, width, 10, 'muted') + 4;
    }
    function cards(items) {
      const gap = 3;
      const span = (width - gap * (items.length - 1)) / items.length;
      const fills = ['soft', 'secondaryLight', 'tertiaryLight'];
      const accents = ['accent', 'secondary', 'tertiary'];
      items.forEach(([label, value, tone], index) => {
        const x = margin + index * (span + gap);
        fill(fills[index], x, y, span, 24, 2);
        fitted(label, x + 4, y + 6, span - 8, 9, 'muted');
        fitted(value, x + 4, y + 17.5, span - 8, 19, tone || accents[index], 'times');
      });
      y += 29;
    }
    function callout(label, body, tone = 'tertiary') {
      space(24, label);
      const height = 20;
      fill(tone + 'Light', margin, y, width, height, 2);
      fill(tone, margin, y, 1.1, height);
      fitted(label, margin + 5, y + 6.2, width - 10, 10, tone);
      wrap(body, margin + 5, y + 8.3, width - 10, 9, 'ink');
      y += height + 5;
    }

    function drawPricePath(left, top, span, height, compact = false) {
      const history = compact ? view.history || [] : [];
      const hasHistory = history.length > 1;
      const plotTop = top + (compact ? 13 : 6);
      const plotHeight = height - (compact ? 32 : 14);
      const plotLeft = left + (compact ? 16 : 20);
      const plotRight = left + span - 6;
      const start = hasHistory ? plotLeft + (plotRight - plotLeft) * .3 : plotLeft;
      const closes = [live.spot, ...sim.daily];
      const levels = [...closes, sim.strike, sim.ko, ...history.map(([, value]) => value)];
      const low = Math.min(...levels);
      const high = Math.max(...levels);
      const padding = Math.max(.01, (high - low) * .11);
      const floor = Math.max(0, low - padding);
      const ceiling = high + padding;
      const x = day => start + (plotRight - start) * day / sim.days;
      const v = price => plotTop + (ceiling - price) * plotHeight / (ceiling - floor);
      fill('panel', left, top, span, height, 2);
      if (compact) text(symbol + ' price path', left + 4, top + 7, 11, 'accent', {weight:'bold'});
      if (sim.koDay && sim.koDay < sim.days) fill('refundLight', x(sim.koDay), plotTop, plotRight - x(sim.koDay), plotHeight);
      for (let tick = 0; tick <= 4; tick++) {
        const value = floor + (ceiling - floor) * tick / 4;
        rule('line', plotLeft, v(value), plotRight);
        text(!compact && value < 10 ? sharePrice(value) : fmt.money(value), plotLeft - 2, v(value) + .9, compact ? 7 : 8, 'muted', {align:'right'});
      }
      if (hasHistory) {
        const first = Date.parse(history[0][0]);
        const days = Date.parse(history.at(-1)[0]) - first;
        const historyX = day => plotLeft + (start - plotLeft - 3) * (Date.parse(day) - first) / days;
        for (let index = 1; index < history.length; index++) {
          const [before, prior] = history[index - 1];
          const [day, price] = history[index];
          rule('secondary', historyX(before), v(prior), historyX(day), v(price), .45);
        }
        text(history[0][0].slice(0, 7), plotLeft, plotTop + plotHeight + 4.5, 7, 'muted');
      }
      doc.setLineDashPattern([1.7, 1.4], 0);
      rule('tertiary', start, v(sim.strike), plotRight, v(sim.strike), .45);
      rule('ko', start, v(sim.ko), plotRight, v(sim.ko), .45);
      doc.setLineDashPattern([], 0);
      const end = sim.koDay || sim.days;
      function drawCloseLine(from, to, tone, stroke) {
        const moves = closes.slice(from + 1, to + 1).map((price, index) => {
          const day = from + index;
          return [x(day + 1) - x(day), v(price) - v(closes[day])];
        });
        doc.setDrawColor(colour[tone]);
        doc.setLineWidth(stroke);
        doc.lines(moves, x(from), v(closes[from]), [1, 1], 'S');
      }
      drawCloseLine(0, end, 'accent', .65);
      if (end < sim.days) {
        doc.setLineDashPattern([1.4, 1.2], 0);
        drawCloseLine(end, sim.days, 'refund', .35);
      }
      doc.setLineDashPattern([], 0);
      doc.setFillColor(colour.accent);
      doc.circle(x(end), v(closes[end]), 1.5, 'F');
      const labels = [{day:0, name:'Start'}, ...sim.monthEnds.map((day, index) => ({day, name:'M' + (index + 1)}))];
      const tickStep = compact && labels.length > 9 ? 3 : 2;
      labels.filter((_, i) => sim.monthEnds.length <= 6 || i === labels.length - 1 ||
        (i % tickStep === 0 && (!compact || i < labels.length - 2))).forEach(({day, name}) =>
        text(name, x(day), plotTop + plotHeight + 4.5, compact ? 7 : 8, 'muted', {align:'center'}));
      const legend = [['accent','Modelled close'], ['tertiary','Strike'], ['ko','Knock-out']];
      if (hasHistory) legend.push(['secondary',symbol + ' history']);
      if (end < sim.days) legend.push(['refund','After knock-out']);
      const legendLeft = left + (compact ? 4 : 0);
      const legendTop = compact ? top + height - 10 : top + height + 4;
      const columns = compact ? 3 : legend.length;
      const gap = (span - (compact ? 8 : 0)) / columns;
      legend.forEach(([tone, label], index) => {
        const lineX = legendLeft + index % columns * gap;
        const lineY = legendTop + Math.floor(index / columns) * 4.7;
        if (tone !== 'accent' && tone !== 'secondary') doc.setLineDashPattern([1.7, 1.4], 0);
        rule(tone, lineX, lineY, lineX + 5, lineY, .6);
        doc.setLineDashPattern([], 0);
        text(label, lineX + 6.5, lineY + 1, compact ? 7 : 8, 'muted');
      });
    }

    function pricePath(showPathName) {
      heading(showPathName ? 'The price path' : 'Daily closes and deal levels', showPathName ? live.path : '', 98);
      drawPricePath(margin, y, width, 69);
      y += 82;
    }

    function capitalBar(left, top, span, height, fraction) {
      fill('refund', left, top, span, height, .6);
      if (fraction) fill('accent', left, top, span * fraction, height, .6);
    }

    function overview() {
      const topHeight = 71;
      const bottomHeight = 62;
      heading(view.deal ? 'Current overview' : 'Price path, share purchases & P&L',
        view.deal ? live.path : '', topHeight + bottomHeight + 28);
      const {exit, payment, maximum} = sim;
      const {tranches, salePlan} = view;
      const gap = 4;
      const chartWidth = 103;
      const capitalWidth = width - chartWidth - gap;
      const right = margin + chartWidth + gap;
      drawPricePath(margin, y, chartWidth, topHeight, true);
      fill('panel', right, y, capitalWidth, topHeight, 2);
      text('Where capital goes', right + 4, y + 7, 11, 'accent', {weight:'bold'});
      const innerWidth = capitalWidth - 8;
      capitalBar(right + 4, y + 10, innerWidth, 2, exit.spent / payment);
      const half = (innerWidth - 2) / 2;
      [['Shares at cost', exit.spent, 'accent', 'soft'], ['Cash returned', exit.refunded, 'refund', 'refundLight']].forEach(([label, amount, tone, background], index) => {
        const left = right + 4 + index * (half + 2);
        fill(background, left, y + 14, half, 12, 1);
        text(label, left + 2, y + 18.2, 7, 'muted');
        fitted(cash(amount), left + 2, y + 23.4, half - 4, 11.5, tone, 'times');
      });
      const tileWidth = (innerWidth - 4) / 3;
      tranches.forEach(({month, quantity, cashBack}, index) => {
        const left = right + 4 + index % 3 * (tileWidth + 2);
        const top = y + 28 + Math.floor(index / 3) * 10.15;
        fill(quantity ? 'soft' : 'refundLight', left, top, tileWidth, 9, 1);
        text('M' + month + (quantity ? '' : ' refund'), left + 1.4, top + 3.2, 6.7, 'muted');
        fitted(quantity ? fmt.shares(quantity) + ' shares' : cash(cashBack),
          left + 1.4, top + 6.7, tileWidth - 2.8, 7.8, quantity ? 'accent' : 'refund');
        capitalBar(left + 1.4, top + 7.5, tileWidth - 2.8, .65, quantity / maximum);
      });
      y += topHeight + gap;

      const cardWidth = (width - gap) / 2;
      fill('panel', margin, y, cardWidth, bottomHeight, 2);
      text('Exit summary', margin + 4, y + 7, 11, 'accent', {weight:'bold'});
      const tile = (cardWidth - 10) / 2;
      const pnl = salePlan?.pnlCents;
      const metrics = [
        ['Total shares bought', fmt.shares(exit.shares), 'accent'],
        ['Exit value', salePlan ? cash(salePlan.exitValueCents / 100) : 'Unavailable', 'secondary'],
        ['Cost value', cash(exit.spent), 'accent'],
        ['Cash refunded', cash(exit.refunded), 'refund'],
        ['P&L', salePlan ? profit(pnl / 100) : 'Unavailable',
          pnl < 0 ? 'negative' : pnl > 0 ? 'positive' : 'ink']
      ];
      metrics.forEach(([label, amount, tone], index) => {
        const span = index === 4 ? cardWidth - 8 : tile;
        const left = margin + 4 + index % 2 * (tile + 2);
        const top = y + 10 + Math.floor(index / 2) * 16;
        const background = {refund:'refundLight', secondary:'secondaryLight', positive:'gain', negative:'loss'}[tone] || 'soft';
        fill(background, left, top, span, 14, 1);
        text(label, left + 2.5, top + 4.6, 8, 'muted');
        fitted(amount, left + 2.5, top + 11.5, span - 5, 15, tone, 'times');
      });

      const salesLeft = margin + cardWidth + gap;
      fill('panel', salesLeft, y, cardWidth, bottomHeight, 2);
      text('Sell shares on delivery', salesLeft + 4, y + 7, 11, 'accent', {weight:'bold'});
      if (!salePlan?.soldShares) {
        wrap(salePlan ? 'No delivery sales selected. Shares are held until exit.' :
          'Check the selected delivery sale prices. Exit value and P&L are unavailable.',
          salesLeft + 4, y + 13, cardWidth - 8, 9, 'muted');
      } else {
        text(fmt.shares(salePlan.soldShares) + ' shares sold early', salesLeft + 4, y + 14, 9, 'muted');
        fitted(cash(salePlan.proceedsCents / 100) + ' proceeds', salesLeft + 4, y + 21, cardWidth - 8, 14, 'refund', 'times');
        const columns = [salesLeft + 5, salesLeft + 36, salesLeft + 58, salesLeft + cardWidth - 5];
        fill('refundLight', salesLeft + 3, y + 25, cardWidth - 6, 6, 1);
        ['Delivery', 'Shares', 'Sale price', 'Proceeds'].forEach((label, index) =>
          text(label, columns[index], y + 29.1, 7.6, 'refund', {align:index ? 'right' : 'left', weight:'bold'}));
        const shown = salePlan.deliveries.slice(0, 4);
        shown.forEach(({month, quantity, priceCents}, index) => {
          const baseline = y + 35 + index * 5.1;
          ['M' + month, fmt.shares(quantity), alpha ? fmt.price(priceCents / 100) : fmt.money(priceCents / 100), cash(quantity * priceCents / 100)]
            .forEach((label, column) => text(label, columns[column], baseline, 8, 'ink', {align:column ? 'right' : 'left'}));
        });
        if (salePlan.deliveries.length > shown.length) {
          text('All delivery sales are listed in the calculation notes.', salesLeft + 4, y + 57, 7.2, 'muted');
        }
      }
      y += bottomHeight + 7;
    }

    function capital() {
      const {exit, payment} = sim;
      heading('Where the payment goes', timing(sim), 58);
      const spentWidth = width * Math.min(1, Math.max(0, exit.spent / payment));
      fill('refundLight', margin, y, width, 8, 1.5);
      if (spentWidth) fill('tertiary', margin, y, spentWidth, 8);
      if (spentWidth < width) fill('refund', margin + spentWidth, y, width - spentWidth, 8);
      y += 12;
      text('Spent buying shares', margin, y + 2, 9, 'muted');
      text('Cash refunded', w - margin, y + 2, 9, 'muted', {align:'right'});
      fitted(cash(exit.spent), margin, y + 10, width / 2 - 3, 16, 'tertiary', 'times');
      text(cash(exit.refunded), w - margin, y + 10, 16, 'refund', {align:'right', weight:'bold', family:'times'});
      y += 16;
      const {salePlan} = view;
      const pnl = salePlan?.pnlCents;
      cards([
        ['SHARES ACQUIRED', fmt.shares(exit.shares)], ['VALUE AT EXIT', salePlan ? cash(salePlan.exitValueCents / 100) : 'Unavailable'],
        ['P&L ON PAYMENT', salePlan ? profit(pnl / 100) : 'Unavailable', pnl < 0 ? 'negative' : pnl > 0 ? 'positive' : 'ink']
      ]);
    }

    function scenarios() {
      const results = [...live.scenarioResults].sort((a, b) =>
        ['fall', 'recover', 'rally'].indexOf(a.s.id) - ['fall', 'recover', 'rally'].indexOf(b.s.id))
        .map(({s,m,outright})=>({s,m,sale:window.AccumulatorPdfEditions.scenarioSale(m,live.spot,outright)}));
      if (!results.length) return;
      heading('Three outcomes to compare', symbol==='NVDA' ?
        'Total P&L and return on capital use the sale price shown. Purchase timing uses the original path.' :
        'Gross return on payment. Straight ' + symbol + ' uses the same starting cash and assumed exit price.', 87);
      const maxRate = Math.max(1, ...results.map(({sale}) => Math.abs(sale.rate)));
      const left = margin + 54;
      const right = w - margin - 46;
      const zero = (left + right) / 2;
      rule('line', zero, y + 1, zero, y + results.length * 19 - 4, .35);
      results.forEach(({s,m,sale}) => {
        const tone = sale.rate < 0 ? 'negative' : 'positive';
        const extent = (right - zero) * Math.abs(sale.rate) / maxRate;
        const name = s.id === 'rally' ? 'Rally' : s.name;
        fitted(name, margin, y + 5, 51, 11, 'ink');
        text(sharePrice(sale.price) + ' sale  /  ' + (m.koDay ? 'KO day ' + m.koDay : 'Maturity'), margin, y + 10, 8.3, 'muted');
        if (extent) fill(tone, sale.rate < 0 ? zero - extent : zero, y + 2, extent, 5);
        text(rate(sale.rate) + '   ' + profit(sale.total), w - margin, y + 6, 11, tone, {weight:'bold', align:'right'});
        const outrightText = 'Straight ' + symbol + '  ' + profit(sale.outright);
        text(sale.sofr == null ? outrightText : 'SOFR ' + cash(sale.sofr) + '    /    ' + outrightText,
          w - margin, y + 11, 8.3, 'muted', {align:'right'});
        y += 19;
      });
      y += 4;
      const rally = results.find(({s}) => s.id === 'rally')?.m;
      if (rally?.koDay) {
        callout('A rally can end the purchases early', fmt.shares(rally.exit.shares) + ' shares acquired and ' +
          cash(rally.exit.refunded) + ' cash returned in this rally. The note stops buying at knock-out.', 'secondary');
      }
    }

    function comparison() {
      const notes = view.comparison?.notes ?? [];
      const active = view.compare ? view.comparison?.rows.find(row => row.id === view.comparison.active) : null;
      const byRate = view.comparison?.metric === 'rate';
      const quoteDate = [...new Set(notes.map(({quote}) => date(quote.asOf)).filter(Boolean))].join(' / ');
      const issuers = [...new Set(notes.map(({quote}) => quoteLabel(quote)))];
      const singleIssuer = issuers.length === 1 ? issuers[0] : '';
      const description = [singleIssuer, active?.name, quoteDate && 'Quotes ' + quoteDate].filter(Boolean).join('  /  ');
      heading('Selected quote structures', description, 20 + 8 * (notes.length + 1));
      if (!notes.length) {
        y = wrap('No quotes are available in the current comparison.', margin, y, width, 10.5, 'muted') + 6;
        return;
      }
      const headers = [...(singleIssuer ? [] : ['Issuer']), 'Tenor', 'Strike', 'KO', 'Guarantee'];
      const step = (active ? 142 : 170) / headers.length;
      const offsets = headers.map((_, i) => 5 + i * step);
      if (active) { headers.push(byRate ? 'Return' : 'P&L'); offsets.push(175); }
      const resultIndex = active ? headers.length - 1 : -1;
      fill('soft', margin, y, width, 8);
      headers.forEach((label, i) => text(label, margin + offsets[i], y + 5, 8.5, 'accent', {weight:'bold', align:i===resultIndex?'right':'left'}));
      y += 8;
      notes.forEach(({quote}, i) => {
        const val = active?.values[i];
        if (i % 2 === 0 || quote.id === live?.quote.id) fill(quote.id === live?.quote.id ? 'secondaryLight' : 'panel', margin, y, width, 8);
        const row = [...(singleIssuer ? [] : [quoteLabel(quote)]), quote.months + 'M', fmt.quote(quote.strike), fmt.quote(quote.ko), quote.minimum + 'M'];
        if (active) row.push(val ? (byRate ? rate(val.rate) : profit(val.pnl)) : '-');
        row.forEach((label, col) => text(label, margin + offsets[col], y + 4.9, 9,
          col === resultIndex && val ? (val.pnl < 0 ? 'negative' : 'positive') : 'ink', {align:col===resultIndex?'right':'left',weight:col===0?'bold':'normal'}));
        y += 8;
      });
      y += 7;
    }

    function reference(label, copy, anchor) {
      space(19, label);
      text(label, margin, y + 2.5, 10.5, 'secondary', {weight:'bold'});
      font(10.5, 'secondary', 'bold');
      doc.link(margin, y - 1, doc.getTextWidth(label), 5, {url:reportUrl + '#' + anchor});
      y = wrap(copy, margin, y + 5, width, 9.3, 'muted') + 5;
    }

    const deal = view.deal && sim;
    const path = view.chart && sim;
    const outcomes = sim && ((view.capital && !view.overview) || view.scenario);
    const evidence = view.compare || view.library || view.stress || view.archive || view.guide || view.after || view.notes;
    if (view.deal || path) {
      const quote = live?.quote;
      page(deal ? 'Buy ' + symbol + ' at ' + sharePrice(sim.strike) : path ? live.path : 'Pricing & capital',
        deal ? (window.AccumulatorAlphaView?.label(quote) || quote.product) + '  /  ' + quote.months + ' months  /  ' + quote.minimum + '-month guarantee  /  ' + style + ' colour style  /  ' + stamp : null);
      if (deal) {
        const gap = Math.round((live.spot - sim.strike) * 100) / 100;
        const entry = gap === 0 ? 'Equal to the starting price' :
          fmt.quote(Math.abs(gap / live.spot * 100)) + (gap > 0 ? ' below' : ' above') + ' the starting price';
        text(entry, margin, y + 7, 24, 'secondary', {family:'times', weight:'bold'});
        y += 14;
        cards([['STARTING PRICE', sharePrice(live.spot)], ['DAILY KNOCK-OUT', sharePrice(sim.ko)], ['CASH UPFRONT', cash(sim.payment)]]);
        y = wrap(fmt.shares(sim.maximum) + ' shares per ' + (sim.dailyShares ? 'trading day' : 'month') + '  /  ' + cash(live.capital) + ' target budget' +
          (quote.asOf ? '  /  Indicative quote ' + date(quote.asOf) : ''), margin, y - 2, width, 10, 'ink', 'bold') + 9;
      } else if (view.deal) {
        y = wrap(view.setupError || 'Enter a valid starting price and budget for a priced illustration.', margin, y, width) + 10;
      }
      if (path && view.overview) overview();
      else if (path) pricePath(Boolean(deal));
      if (deal || path) callout('Capital at risk', risk);
    }
    if (outcomes) {
      page('Follow the money');
      if (view.capital && !view.overview) capital();
      if (view.scenario) scenarios();
      if (!deal && !path) callout('Capital at risk', risk);
    }
    if (evidence) {
      page('Compare the terms and risks');
      if (view.library || view.compare) comparison();
      if (view.stress) {
        heading('Test the downside', view.stressResult || 'No stress result is displayed for the selected inputs.', 49);
        if (view.stressFrequency.length) {
          y = wrap(view.stressBasis && 'Historical comparison: ' + view.stressBasis, margin, y, width, 9.2, 'muted') + 3;
          cards(view.stressFrequency.map(({label,value}) => [label.replace(/^At the end of /,'End of ').replace(/^At any /,'Any '), value]));
        }
        for (const point of [view.stressExample, view.stressPath]) {
          if (!point) continue;
          space(19, 'Test the downside');
          y = wrap(point, margin, y, width, 9.2, 'muted') + 4;
        }
        if (view.valuation) y = wrap(view.valuation, margin, y, width, 8.8, 'muted') + 5;
        const fundamentals = view.stressFundamentals;
        if (fundamentals) {
          const title = 'NVIDIA at the test price';
          heading(title, fundamentals.lead, 55);
          cards(fundamentals.ratios.slice(0, 3));
          const [, book] = fundamentals.ratios[3];
          const balance = fundamentals.balance + (book === '—' ? '' : ' Price to book at the test price is ' + book + '.');
          const hasCrossover = fundamentals.sensitivity.some(row => row.crossover);
          for (const paragraph of [balance, fundamentals.earnings, hasCrossover ? '' : fundamentals.implications]) {
            if (!paragraph) continue;
            space(22, title);
            y = wrap(paragraph, margin, y, width, 9.6) + 4;
          }
          if (fundamentals.sensitivity.length) {
            const sensitivityTitle = 'If earnings and free cash flow fall';
            space(25 + 5 * fundamentals.sensitivity.length, sensitivityTitle);
            text(sensitivityTitle, margin, y + 4, 13, 'ink', {weight:'bold', family:'times'});
            y = wrap(fundamentals.sensitivityBasis, margin, y + 7, width, 9.3, 'muted') + 2;
            const rightEdges = [.44, .65, .81, 1];
            const benchmarkFills = {positive: 'gain', negative: 'loss', neutral: 'panel'};
            fundamentals.sensitivity.forEach(({cells, benchmarkTones, aboveBenchmark, crossover, custom}, index) => {
              const shade = index === 0 || custom ? 'soft' : crossover ? 'secondaryLight' : aboveBenchmark ? 'tertiaryLight' : null;
              if (shade) fill(shade, margin, y, width, 5);
              const weight = index === 0 || crossover || custom ? 'bold' : 'normal';
              const tone = crossover ? 'secondary' : 'ink';
              text(cells[0], margin + 2, y + 3.5, 9.3, tone, {weight});
              cells.slice(1).forEach((value, column) => {
                const benchmarkTone = benchmarkTones[column + 1];
                const right = margin + width * rightEdges[column];
                if (benchmarkTone) {
                  const left = margin + width * (rightEdges[column - 1] ?? 0);
                  fill(benchmarkFills[benchmarkTone], left, y, right - left, 5);
                }
                text(value, right - 2, y + 3.5, 9.3, benchmarkTone === 'neutral' ? 'ink' : benchmarkTone || tone,
                  {weight, align:'right'});
              });
              y += 5;
              rule('line', margin, y, w - margin);
            });
            y = wrap(fundamentals.sensitivityComparison, margin, y + 2, width, 9.3, 'muted') + 1;
            if (fundamentals.customComparison) {
              space(10, 'Custom cuts');
              y = wrap(fundamentals.customComparison, margin, y + 1, width, 9, 'ink') + 2;
            }
          }
        }
      }
      if (view.after) reference('After shares are delivered', 'Holding keeps the stock exposure. Covered calls or a decumulator add separate terms and trade-offs.', 'after');
      if (view.archive) reference('Earlier pricing', view.archiveDate || 'The archive lists prior indicative terms.', 'pricing-archive');
      if (view.guide) reference('Use the simulator', 'Change the price path to test a purchase schedule or a knock-out date.', 'accumulator-guide');
      if (view.notes) reference('Terms and assumptions', 'Illustrative gross results use the modelled closes. Review the issuer terms, observation schedule and sources.', 'notes-and-terms');
      if (!(deal || path || outcomes)) {
        if (view.stressFundamentals?.sensitivity.length && y + 24 > bottom) {
          space(5.5, 'Capital at risk');
          y = wrap('Capital at risk. ' + risk, margin, y, width, 8.5, 'tertiary', 'bold') + 1.5;
        } else callout('Capital at risk', risk);
      }
    }
    if (first) page(symbol + ' structured note');
  }

  window.AccumulatorQuickBrief = {capture, captureStress, render};
})();
