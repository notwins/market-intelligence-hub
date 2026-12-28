(() => {
  'use strict';
  const {snapshotSvg, rasterize} = window.AccumulatorBetaPdfGraphics;
  const profile = window.AccumulatorBetaProfile;
  const fmt = window.AccumulatorFormat;
  const symbol = profile?.symbol ?? 'NVDA';
  const alpha = Boolean(window.document?.body?.classList?.contains?.('sn-alpha'));
  const sharePrice = symbol === 'NVDA' && !alpha ? fmt.money : fmt.price;
  const editionLabel = profile?.edition ?? (alpha ? 'SN Alpha' : 'Beta 2');
  const byId = id => document.getElementById(id);
  const modal = byId('beta-quick-pdf');
  const form = modal.querySelector('form');
  const edition = byId('beta-quick-edition');
  const help = byId('beta-quick-help');
  const sectionControls = form.querySelector('fieldset');
  const whole = byId('beta-quick-all');
  const appendix = byId('beta-quick-appendix');
  const chinese = byId('beta-quick-chinese');
  const list = byId('beta-quick-sections');
  const status = byId('beta-quick-status');
  const open = byId('beta-quick-open');
  const close = byId('beta-quick-close');
  const download = byId('beta-quick-download');
  const selection = new Map();
  let sections = [];
  let busy = false;
  const editions = {
    client: {title:symbol + ' Accumulator - Client One-Pager', suffix:'Client-One-Pager',
      help:'Discount, cash needed, three outcomes and three years of ' + (profile?.symbol ?? 'NVIDIA') + ' prices.'},
    brief: {title:symbol + ' Accumulator ' + editionLabel + ' - Quick PDF', suffix:'',
      help:'Create a short client brief from the selected sections and current figures.'},
    equity: {title:'NVIDIA Equity Report', suffix:'NVIDIA-Equity-Report',
      help:'Review the business, customer revenue, export risks, reported results, valuation and downside.'},
    competitors: {title:'NVIDIA Competitor Analysis', suffix:'Competitor-Analysis',
      help:'Compare NVIDIA, AMD, Broadcom and Intel, with a look at cloud-designed chips.'},
    pack: {title:symbol + ' Accumulator - All-in-One Pack', suffix:'All-in-One-Pack',
      help:profile ? 'Include the client sheet, accumulator analysis, GLD price history and selected supporting tables.' : 'Include the client sheet, accumulator analysis, NVIDIA equity report and competitor analysis.'}
  };

  const skip = 'script, style, [hidden], [aria-hidden="true"], .accumulator-zh, dialog, nav, .report-actions, .heading > a, .quote-actions a, .cmp-tools a, [data-cmp-plot]';
  const inline = /^(A|ABBR|B|BR|BUTTON|CODE|EM|I|INPUT|OUTPUT|SELECT|SMALL|SPAN|STRONG|SUB|SUP|TIME)$/;
  const tidy = value => value.replace(/\s+/g, ' ').trim();
  const visible = node => !node.matches(skip) && getComputedStyle(node).display !== 'none';

  function controlValue(node) {
    if (node.tagName === 'SELECT') {
      return Array.from(node.selectedOptions, option => tidy(option.textContent)).join(', ');
    }
    if (node.type === 'checkbox' || node.type === 'radio') return node.checked ? 'Yes' : 'No';
    return node.value || '';
  }

  function textOf(node, table = false) {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE || !visible(node)) return '';
    if (node.tagName === 'BR') return ' ';
    if (node.tagName === 'IMG') return node.alt;
    if (node.tagName === 'SELECT' || node.tagName === 'INPUT') return ' ' + controlValue(node) + ' ';
    if (node.tagName === 'BUTTON' && !table && !node.classList.contains('cmp-picked')) return '';
    const text = Array.from(node.childNodes, child => textOf(child, table)).join('');
    const selected = table && node.tagName === 'BUTTON' && node.getAttribute('aria-pressed') === 'true';
    if (node.matches('small')) return ' ' + text + ' ';
    return selected ? text + ' [selected]' : text + (node.matches('li') ? ' ' : '');
  }

  function currentStyle() {
    return document.querySelector('.beta-styles [aria-pressed="true"]').textContent.trim();
  }

  function updateSelection() {
    const inputs = Array.from(list.querySelectorAll('input'));
    const count = inputs.filter(input => input.checked).length;
    whole.checked = count === inputs.length && count > 0;
    whole.indeterminate = count > 0 && count < inputs.length;
    const mode = edition.value;
    const priced = mode === 'client' || mode === 'pack';
    const needsInputs = priced && !window.AccumulatorMarket.getClientSelection();
    sectionControls.hidden = mode !== 'brief';
    byId('beta-quick-appendix-option').hidden = mode !== 'brief' && mode !== 'pack';
    help.textContent = needsInputs ? 'Enter a valid starting price and budget to export this version.' : editions[mode].help;
    download.disabled = busy || needsInputs || (mode === 'brief' && count === 0);
  }

  open.disabled = false;
  open.addEventListener('click', () => {
    sections = Array.from(document.querySelectorAll('[data-beta-panel]:not([data-full-page-form])'))
      .filter(panel => !panel.closest('[hidden]') && visible(panel))
      .map(panel => {
        const heading = panel.querySelector('h2, .walkthrough > summary');
        const title = panel.id === 'accumulator-guide' ? 'Step-by-step guide' :
          tidy(heading ? textOf(heading) : panel.getAttribute('aria-label') || '');
        return {panel, heading, title, key: panel.id || panel.getAttribute('aria-labelledby')};
      }).filter(section => section.title);
    list.replaceChildren(...sections.map(({title, key}) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = key;
      input.checked = selection.get(key) ?? true;
      label.append(input, title);
      return label;
    }));
    byId('beta-quick-style').textContent = currentStyle();
    status.textContent = '';
    updateSelection();
    modal.showModal();
    modal.scrollTop = 0;
  });

  modal.addEventListener('change', event => {
    if (event.target === edition) {
      status.textContent = '';
      updateSelection();
      return;
    }
    if (event.target === whole) {
      list.querySelectorAll('input').forEach(input => { input.checked = whole.checked; });
    }
    list.querySelectorAll('input').forEach(input => selection.set(input.value, input.checked));
    status.textContent = '';
    updateSelection();
  });
  close.addEventListener('click', () => modal.close());
  modal.addEventListener('cancel', event => { if (busy) event.preventDefault(); });

  function chartBlocks(frame) {
    const axis = frame.querySelector('.axis svg');
    const plot = frame.querySelector('#plot svg, #overviewPlot svg');
    if (!axis || !plot) return [];
    const left = snapshotSvg(axis);
    const chart = snapshotSvg(plot);
    const sliceCount = Math.ceil(chart.width / 1450);
    const step = chart.width / sliceCount;
    return Array.from({length: sliceCount}, (_, index) => {
      const start = Math.max(0, Math.floor(index * step) - 20);
      const end = Math.min(chart.width, Math.ceil((index + 1) * step) + 20);
      const width = left.width + end - start;
      chart.copy.setAttribute('x', left.width);
      chart.copy.setAttribute('width', end - start);
      chart.copy.setAttribute('viewBox', `${start} 0 ${end - start} ${chart.height}`);
      return {kind: 'image', svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${chart.height}">${left.copy.outerHTML}${chart.copy.outerHTML}</svg>`,
        label: sliceCount > 1 ? `Price chart • part ${index + 1} of ${sliceCount}` : ''};
    });
  }

  function snapshotTable(table) {
    const issuer = table.closest('.quote-issuer');
    const accent = issuer?.classList.contains('sn') ? 'secondary' : issuer?.classList.contains('si') ? 'tertiary' : null;
    const rows = Array.from(table.rows).filter(visible).map(row => ({
      header: row.parentElement.tagName === 'THEAD',
      cells: Array.from(row.cells).filter(visible).map(cell => {
        const style = getComputedStyle(cell);
        return {
          text: tidy(textOf(cell, true)), span: cell.colSpan,
          align: style.textAlign === 'center' ? 'center' : style.textAlign === 'right' ? 'right' : 'left',
          background: Array.from(style.backgroundColor.match(/\d+(?:\.\d+)?/g) || [], Number),
          tone: cell.dataset.betaHeat ? (cell.dataset.betaHeat.startsWith('loss') ? 'negative' :
            cell.dataset.betaHeat.startsWith('gain') ? 'positive' : 'ink') :
            cell.matches('.negative, .cmp-worst') || cell.querySelector('.negative') ? 'negative' :
            cell.matches('.refund-cell, .cmp-refund') ? 'refund' :
            cell.matches('.positive, .cmp-best') || cell.querySelector('.positive') ? 'positive' : 'ink'
        };
      })
    })).filter(row => row.cells.length);
    return {kind: 'table', label: table.getAttribute('aria-label') || table.closest('.tableScroll')?.getAttribute('aria-label'), rows, accent};
  }

  function collect(section, selected) {
    const content = [];
    let includeText = false;
    const pushText = (text, kind = 'text', logo, tone) => {
      if (text && includeText) content.push({kind, text, logo, tone});
    };
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        pushText(tidy(node.textContent));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || !visible(node)) return;
      const tag = node.tagName.toUpperCase();
      if (node.id === 'beta-overview-notes' && (selected.has('overview') || selected.has('ledger'))) {
        if (node.open) visit(node.querySelector('#nvda-overlay-details'));
        return;
      }
      if (node.classList.contains('delivery-sales') && section.key === 'overview') return;
      if (node.classList.contains('chartFrame')) {
        if (section.key !== 'overview' || !selected.has('chartTitle')) content.push(...chartBlocks(node));
        return;
      }
      if (node.classList.contains('beta-ko-summary')) {
        if (section.key !== 'overview' || !selected.has('chartTitle')) {
          content.push({kind: 'value', text: tidy(node.textContent), tone: 'refund'});
        }
        return;
      }
      if (tag === 'TABLE') {
        if (!node.closest('.beta-share-ledger') || !selected.has('ledger')) content.push(snapshotTable(node));
        return;
      }
      if (tag === 'SVG' || tag === 'CANVAS' || tag === 'IMG') {
        if (tag === 'SVG') content.push({kind: 'image', svg: snapshotSvg(node).copy.outerHTML, label: node.getAttribute('aria-label')});
        if (tag === 'CANVAS' && node.width && node.height) content.push({kind: 'image', url: node.toDataURL(), label: node.getAttribute('aria-label')});
        if (tag === 'IMG' && node.currentSrc) content.push({kind: 'image', url: node.currentSrc, label: node.alt});
        return;
      }
      if (tag === 'DETAILS' || node.id === 'nvda-beta-analysis') {
        if (tag === 'DETAILS' && !node.open) return;
        const previous = includeText;
        includeText = true;
        for (const child of node.children) visit(child);
        includeText = previous;
        return;
      }
      if (node === section.heading) return;
      if (tag === 'LABEL') {
        const control = node.control;
        if (control?.disabled && !control.value) return;
        const name = tidy(Array.from(node.childNodes, child =>
          child === control ? '' : textOf(child)).join(''));
        pushText(control ? [name, controlValue(control)].filter(Boolean).join('  |  ') : name, 'value');
        return;
      }
      if (/^H[2-6]$/.test(tag) || tag === 'SUMMARY' || tag === 'LEGEND') {
        const logo = node.id === 'snTitle' && profile ? 'JPM' : node.id === 'siTitle' ? 'O39.SI' : undefined;
        const tone = node.id === 'snTitle' ? 'secondary' : node.id === 'siTitle' ? 'tertiary' : 'accent';
        pushText(tidy(textOf(node)), 'heading', logo, tone);
        return;
      }
      if (inline.test(tag)) {
        pushText(tidy(textOf(node)));
        return;
      }
      if (node.matches('.legend, .nv-chart-key, .termstrip, .nvda-valuation-summary, .nvda-analysis-legend, #cmp-basket')) {
        pushText(Array.from(node.children).map(child => tidy(textOf(child))).filter(Boolean).join('  /  '), 'value');
        return;
      }
      // Keep inline text together while retaining the visible order of nested tables and figures.
      let run = '';
      function flush() {
        pushText(tidy(run), tag === 'DT' || tag === 'DD' ? 'value' : 'text');
        run = '';
      }
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE || inline.test(child.tagName || '')) {
          const value = textOf(child);
          run += child.tagName === 'SMALL' ? ' ' + value : value;
        } else {
          flush();
          visit(child);
        }
      }
      flush();
    }
    visit(section.panel);
    return {...section, content};
  }

  function themeColours() {
    const style = getComputedStyle(document.body);
    const tokens = {
      ink: '--ink', muted: '--muted', line: '--line', accent: '--teal', soft: '--soft',
      panel: '--beta-panel', hero: '--beta-hero', positive: '--beta-positive', negative: '--beta-negative',
      gain: '--beta-gain', loss: '--beta-loss',
      secondary: '--beta-secondary', secondaryLight: '--beta-secondary-light',
      tertiary: '--beta-tertiary', tertiaryLight: '--beta-tertiary-light',
      refund: '--beta-refund', refundLight: '--beta-refund-light', ko: '--lav'
    };
    return Object.fromEntries(Object.entries(tokens).map(([key, token]) => [key, style.getPropertyValue(token).trim()]));
  }

  // jsPDF's built-in Latin fonts retain selectable text and keep the download small.
  const printText = value => value
    .replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\u2009|\u202f/g, ' ')
    .replace(/\u2192/g, ' to ').replace(/\u2191/g, '+').replace(/\u2193/g, '-')
    .replace(/\u2265/g, '>=').replace(/\u2264/g, '<=')
    .replace(/\u2713/g, '[selected]').replace(/\u25b2/g, '+').replace(/\u25bc/g, '-');

  async function createPdf(mode, style, colour, view, snapshot, market, live, stress, generatedAt, bilingual) {
    if (!window.jspdf?.jsPDF) throw new Error('The PDF library could not load. Reload the page and try again.');
    const doc = new window.jspdf.jsPDF({format: 'a4', unit: 'mm', compress: true, putOnlyUsedFonts: true});
    const margin = 13;
    const pageWidth = doc.internal.pageSize.getWidth();
    const identity = symbol === 'NVDA' ? fmt.pdfIdentity([live],generatedAt,mode) : null;
    // Alpha quotes display cents. Keep the same levels in the running footer.
    if (alpha && identity && live?.simulation) {
      const exact = {Spot: live.spot, KO: live.simulation.ko, Strike: live.simulation.strike};
      identity.fields = identity.fields.map(([label, value, colour, portion]) =>
        [label, Number.isFinite(exact[label]) ? fmt.price(exact[label]) : value, colour, portion]);
    }
    const bottom = doc.internal.pageSize.getHeight() - (identity ? 21 : 15);
    const width = pageWidth - 2 * margin;
    const stamp = fmt.pdfTimestamp(generatedAt) + ' SGT';
    const needsResearch = !profile && ['equity', 'competitors', 'pack'].includes(mode);
    const [logos, images, research, drawBilingual] = await Promise.all([
      Promise.all([symbol, profile ? 'JPM' : 'O39.SI'].map(async name =>
        [name, await rasterize({url: profile && name === symbol ? profile.mark : '../assets/company-logos/' + name + '.webp'}).catch(() => null)])).then(Object.fromEntries),
      Promise.all(snapshot.flatMap(section => section.content).filter(block => block.kind === 'image')
        .map(async block => [block, await rasterize(block).catch(() => null)])).then(rows => new Map(rows)),
      needsResearch ? window.AccumulatorPdfResearch.load() : null,
      bilingual ? window.AccumulatorBetaChinese.pdfWriter(doc) : null
    ]);
    const missedFigures = Array.from(images.values()).filter(image => !image).length;
    let y = 0;

    function logo(name, x, top, size) {
      const image = logos[name];
      if (!image) return;
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({opacity: .15}));
      doc.addImage(image.data, 'PNG', x, top, size * Math.min(1, image.ratio), size / Math.max(1, image.ratio), name);
      doc.restoreGraphicsState();
    }

    function font(size, tone = 'ink', kind = 'normal', family = 'helvetica') {
      doc.setFont(family, kind);
      doc.setFontSize(size);
      doc.setTextColor(colour[tone]);
    }

    function page(title = 'Supporting detail') {
      doc.addPage();
      doc.setFillColor(colour.hero);
      doc.rect(0, 0, pageWidth, 15, 'F');
      let x = 0;
      for (const [tone, fraction] of [['accent', .5], ['secondary', .28], ['tertiary', .22]]) {
        const bandWidth = pageWidth * fraction;
        doc.setFillColor(colour[tone]);
        doc.rect(x, 0, bandWidth, 2.2, 'F');
        x += bandWidth;
      }
      logo(symbol, pageWidth - margin - 9, 3, 9);
      font(11, 'ink', 'bold', 'times');
      doc.text(title, margin, 10);
      y = 22;
    }

    function room(height) {
      if (y + height > bottom) page();
    }

    function paragraph(text, size = 9.5, tone = 'ink', kind = 'normal', family = 'helvetica') {
      font(size, tone, kind, family);
      const lines = doc.splitTextToSize(printText(text), width);
      const spacing = size * .43;
      if (lines.length * spacing < 36) room(lines.length * spacing + 2);
      for (const line of lines) {
        room(spacing);
        font(size, tone, kind, family);
        doc.text(line, margin, y + size * .32);
        y += spacing;
      }
      y += 1.4;
    }

    function heading(block) {
      room(17);
      if (block.logo) logo(block.logo, pageWidth - margin - 12, y - 1, 12);
      paragraph(block.text, 12, block.tone || 'accent', 'bold', 'times');
    }

    function drawTable(block) {
      if (!block.rows.length) return;
      const columns = Math.max(...block.rows.map(row => row.cells.reduce((count, cell) => count + cell.span, 0)));
      const fontSize = columns > 10 ? 7.2 : columns > 7 ? 8 : 8.7;
      const pad = columns > 10 ? 1.05 : 1.65;
      const firstWidth = columns > 3 ? width / columns * (columns > 10 ? 1.3 : 1.45) : width / columns;
      const remaining = columns > 1 ? (width - firstWidth) / (columns - 1) : 0;
      const layout = block.rows.map(row => {
        const merged = row.cells.length === 1 && columns > 1;
        let index = 0;
        const cells = row.cells.map(cell => {
          const cellWidth = index === 0 ? firstWidth + remaining * (cell.span - 1) : remaining * cell.span;
          index += cell.span;
          font(fontSize, cell.tone, row.header || merged ? 'bold' : 'normal');
          return {...cell, width: cellWidth, lines: doc.splitTextToSize(printText(cell.text), cellWidth - 2 * pad)};
        });
        return {...row, cells, merged, height: Math.max(1, ...cells.map(cell => cell.lines.length)) * fontSize * .42 + 2 * pad};
      });
      const headers = layout.filter(row => row.header);
      const body = layout.filter(row => !row.header);
      const headerHeight = headers.reduce((sum, row) => sum + row.height, 0);
      const headerFill = block.accent ? colour[block.accent + 'Light'] : colour.soft;
      room(headerHeight + (body[0]?.height || 0) + (block.label ? 7 : 2));
      if (block.label) paragraph(block.label, 9, 'muted', 'bold');
      function drawRow(row, index) {
        let x = margin;
        row.cells.forEach(cell => {
          const [r, g, b, a = 1] = cell.background;
          if (row.header || row.merged) doc.setFillColor(headerFill);
          else if (a > 0 && r !== undefined && (r < 250 || g < 250 || b < 250)) doc.setFillColor(r, g, b);
          else doc.setFillColor(index % 2 ? colour.panel : '#ffffff');
          doc.setDrawColor(colour.line);
          doc.setLineWidth(.15);
          doc.rect(x, y, cell.width, row.height, 'FD');
          const emphasized = row.header || row.merged;
          font(fontSize, emphasized && block.accent ? block.accent : cell.tone, emphasized ? 'bold' : 'normal');
          const offset = cell.align === 'right' ? cell.width - pad : cell.align === 'center' ? cell.width / 2 : pad;
          doc.text(cell.lines, x + offset, y + pad + fontSize * .29, {align: cell.align});
          x += cell.width;
        });
        y += row.height;
      }
      headers.forEach(drawRow);
      body.forEach((row, index) => {
        const groupHeight = row.merged ? body[index + 1]?.height || 0 : 0;
        if (y + row.height + groupHeight > bottom) {
          page();
          headers.forEach(drawRow);
        }
        drawRow(row, index);
      });
      y += 3.4;
    }

    const packBookmark = (title, pageNumber = doc.getNumberOfPages() + 1) => {
      if (mode === 'pack') doc.outline?.add(null, title, {pageNumber});
    };
    const writerOptions = {doc, colour, stamp, logo, printText, drawBilingual};
    const writer = window.AccumulatorPdfEditions.writer(writerOptions);
    packBookmark('Client one-pager', 1);
    if (mode === 'client' || mode === 'pack') window.AccumulatorPdfEditions.client(writer, live, market);
    if (mode === 'brief' || mode === 'pack') {
      packBookmark('Accumulator analysis');
      const brief = mode === 'pack' ? {...view, deal:false} : view;
      window.AccumulatorQuickBrief.render({...writerOptions, view:brief, style, append:mode === 'pack'});
    }
    if (needsResearch && (mode === 'equity' || mode === 'pack')) {
      packBookmark('NVIDIA equity report');
      window.AccumulatorPdfResearch.equity(writer, research, market, stress);
    }
    if (bilingual && mode === 'brief' && view.stress && window.AccumulatorNvdaFinancialData) {
      window.AccumulatorPdfResearch.statements(window.AccumulatorPdfEditions.writer({...writerOptions, append:true}));
    }
    // The section brief includes research only when the user selects NVIDIA fundamentals.
    if (!profile && (mode === 'equity' || mode === 'pack' || (mode === 'brief' && view.stress))) {
      window.AccumulatorCompanyPages.append(doc);
    }
    if (needsResearch && (mode === 'competitors' || mode === 'pack')) {
      packBookmark('Competitor analysis');
      window.AccumulatorPdfResearch.competitors(writer, research);
    }
    if (snapshot.length) {
      packBookmark('Supporting tables and notes');
      page();
    }
    snapshot.forEach(({title, content}) => {
      room(26);
      doc.setDrawColor(colour.accent);
      doc.setLineWidth(.35);
      doc.line(margin, y, pageWidth - margin, y);
      y += 2.4;
      paragraph(title, 17, 'ink', 'bold', 'times');
      for (const block of content) {
        if (block.kind === 'table') drawTable(block);
        else if (block.kind === 'heading') heading(block);
        else if (block.kind === 'image') {
          const image = images.get(block);
          if (!image) {
            paragraph((block.label || 'Figure') + ' (image unavailable)', 8.5, 'muted');
            continue;
          }
          const imageHeight = Math.min(105, width / image.ratio);
          room(imageHeight + (block.label ? 9 : 4));
          if (block.label) paragraph(block.label, 8.5, 'muted');
          doc.addImage(image.data, 'PNG', margin, y, imageHeight * image.ratio, imageHeight);
          y += imageHeight + 3.5;
        } else paragraph(block.text, 9.5, block.tone || 'ink', block.kind === 'value' ? 'bold' : 'normal');
      }
      y += 4;
    });

    if (view?.calculationNotes) {
      packBookmark('Exact overview calculations');
      page('Calculation notes');
      heading({text:'Exact overview calculations'});
      const {simulation: sim, spot} = view.live;
      const {exit} = sim;
      const {salePlan} = view;
      const cents = value => fmt.price(value / 100);
      if (identity && !alpha) paragraph('Share prices are rounded to whole dollars. Cash amounts use the exact trade prices.');
      paragraph(alpha ? 'USD throughout. The strike and knock-out match the selected illustration.' :
        'USD throughout. The overview uses whole dollars. The calculations below use exact cents.');
      paragraph('Starting price ' + sharePrice(spot) + ' · Strike ' + sharePrice(sim.strike) + ' · Knock-out level ' + sharePrice(sim.ko));
      paragraph('Cost value · ' + fmt.shares(exit.shares) + ' shares × ' + sharePrice(sim.strike) + ' = ' + fmt.price(exit.spent));
      for (const note of view.calculationNotes) paragraph(note);
      if (salePlan) {
        const {deliveries, proceedsCents, remainingShares, remainingValueCents, exitValueCents, pnlCents} = salePlan;
        if (deliveries.length) {
          heading({text:'Delivery sale proceeds'});
          for (const {month, quantity, priceCents} of deliveries) {
            paragraph('M' + month + ' · ' + fmt.shares(quantity) + ' shares × ' + sharePrice(priceCents/100) +
              ' = ' + cents(quantity * priceCents));
          }
        }
        heading({text:'Exit value and P&L'});
        paragraph('Remaining shares sold at exit · ' + fmt.shares(remainingShares) + ' × ' + sharePrice(exit.price) +
          ' = ' + cents(remainingValueCents));
        paragraph('Exit value · ' + cents(proceedsCents) + ' early proceeds + ' + cents(remainingValueCents) +
          ' at exit + ' + fmt.price(exit.refunded) + ' cash refunded = ' + cents(exitValueCents));
        paragraph('P&L · ' + cents(exitValueCents) + ' exit value − ' + fmt.price(sim.payment) +
          ' upfront payment = ' + cents(pnlCents), 10, pnlCents < 0 ? 'negative' : 'ink', 'bold');
      } else {
        paragraph('Exit value and P&L are unavailable. Enter a valid USD price for every selected delivery.');
      }
    }

    const pages = doc.getNumberOfPages();
    for (let number = 1; number <= pages; number++) {
      doc.setPage(number);
      if (identity) {
        fmt.pdfFooter(doc,identity,number,pages);
        continue;
      }
      doc.setDrawColor(colour.line);
      doc.line(margin, bottom + 4, pageWidth - margin, bottom + 4);
      font(8, 'muted');
      doc.text(`Market Intelligence Hub  /  ${style}`, margin, bottom + 9);
      doc.text(`Generated ${stamp}`, pageWidth / 2, bottom + 9, {align: 'center'});
      doc.text(`${number} / ${pages}`, pageWidth - margin, bottom + 9, {align: 'right'});
    }
    const version = editions[mode];
    doc.setProperties({title:version.title, subject:style + ' page style', author:identity?'':'Market Intelligence Hub'});
    const terms = mode === 'client' ? fmt.pdfTerms(live) : null;
    const pricing = ['client', 'brief', 'pack'].includes(mode);
    const fallback = [symbol + '-Accumulator-' + editionLabel.replace(' ', '-'), version.suffix, style, terms].filter(Boolean).join('-') + '.pdf';
    const filename = window.MarketIntelPdfNames?.filename({
      section: pricing ? 'Tools' : 'Shares', subsection: pricing ? 'Accumulators' : symbol,
      type: mode === 'client' ? 'One-Pager' : pricing ? 'Simulator' : 'Research',
      title: version.title, detail: [style, terms].filter(Boolean).join(' - '),
      edition: pricing ? live?.quote.asOf : undefined, editionType: 'Quote'
    }, generatedAt) ?? fallback;
    const downloadName = identity?.filename ?? filename;
    doc.save(bilingual ? downloadName.replace(/\.pdf$/i, ' - EN+CH.pdf') : downloadName);
    return Boolean(missedFigures || research?.partial);
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const mode = edition.value;
    const chosen = mode === 'pack' ? sections : sections.filter(section => selection.get(section.key) ?? true);
    const live = window.AccumulatorMarket.getClientSelection();
    if (busy || (mode === 'brief' && !chosen.length) || (['client', 'pack'].includes(mode) && !live)) return;
    busy = true;
    const generatedAt = new Date();
    const bilingual = Boolean(chinese?.checked);
    sectionControls.disabled = true;
    edition.disabled = true;
    appendix.disabled = true;
    if (chinese) chinese.disabled = true;
    close.disabled = true;
    updateSelection();
    status.textContent = 'Preparing PDF…';
    try {
      const style = currentStyle();
      const colours = themeColours();
      const reportWithSections = mode === 'brief' || mode === 'pack';
      const view = reportWithSections ? window.AccumulatorQuickBrief.capture(chosen) : null;
      const selected = new Set(chosen.map(section => section.key));
      const snapshot = reportWithSections && appendix.checked ?
        chosen.map(section => collect(section, selected)).filter(section => section.content.length) : [];
      const stress = mode === 'equity' || mode === 'pack' ? window.AccumulatorQuickBrief.captureStress() : null;
      const missed = await createPdf(mode, style, colours, view, snapshot, window.AccumulatorMarket.getState(), live, stress, generatedAt, bilingual);
      status.textContent = missed ? 'PDF downloaded. Some source data or figures were unavailable.' : 'PDF downloaded.';
    } catch (error) {
      status.textContent = error instanceof Error && /^(The PDF library|The Chinese PDF font)/.test(error.message) ?
        error.message : 'The PDF could not be created. Please try again.';
    } finally {
      busy = false;
      sectionControls.disabled = false;
      edition.disabled = false;
      appendix.disabled = false;
      if (chinese) chinese.disabled = false;
      close.disabled = false;
      updateSelection();
    }
  });
})();
