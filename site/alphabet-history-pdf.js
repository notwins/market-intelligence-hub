(() => {
  'use strict';
  let library;
  const normalize = value => value.trim().replace(/\s+/g, ' ').replace(/−/g, '-').replace(/—/g, '–').replace(/×/g, 'x');

  function load() {
    return library ??= new Promise((resolve, reject) => {
      if (window.jspdf?.jsPDF) return resolve(window.jspdf.jsPDF);
      const script = document.createElement('script');
      script.src = 'vendor/jspdf-4.2.0.umd.min.js';
      script.onload = () => window.jspdf?.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error('PDF library unavailable'));
      script.onerror = () => { script.remove(); reject(new Error('PDF library could not load')); };
      document.head.append(script);
    }).catch(error => { library = undefined; throw error; });
  }

  async function save(ids, preset) {
    const JsPDF = await load();
    const pdf = new JsPDF({ format: 'a4', unit: 'mm', compress: true });
    pdf.setProperties({ title: 'Alphabet in History', subject: 'Financial history, comparisons and dated sources' });
    const margin = 14, width = 182, bottom = 277;
    let y = 0;
    const sections = ids.map(id => ({
      id, node: document.getElementById(id),
      title: document.querySelector('.ah-jump a[href="#' + id + '"]').textContent.trim(),
    }));

    function page(first = false) {
      if (!first) pdf.addPage();
      pdf.setFillColor('#eef0fc');
      pdf.rect(0, 0, 210, 18, 'F');
      pdf.setFont('helvetica', 'bold').setFontSize(10).setTextColor('#262155');
      pdf.text('ALPHABET IN HISTORY  /  MARKET INTELLIGENCE HUB', margin, 11);
      y = 27;
    }

    function room(height) {
      if (y + height > bottom) page();
    }

    function lines(value, size, bold, available = width) {
      pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size);
      return pdf.splitTextToSize(normalize(value), available);
    }

    function paragraph(value, size = 9, bold = false, href, inlineLinks = []) {
      if (!value.trim()) return;
      const text = normalize(value);
      const content = lines(text, size, bold);
      const step = size * .43;
      let offset = 0;
      room(content.length * step + 1.2);
      for (const line of content) {
        room(step);
        pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(href ? '#394ba3' : '#26283a');
        if (href) pdf.textWithLink(line, margin, y, { url: href });
        else {
          const start = inlineLinks.length ? text.indexOf(line, offset) : -1;
          const end = start + line.length;
          if (start < 0) pdf.text(line, margin, y);
          else {
            let drawn = start;
            const x = position => margin + pdf.getTextWidth(text.slice(start, position));
            for (const link of inlineLinks) {
              const from = Math.max(start, link.start), to = Math.min(end, link.end);
              if (from >= to) continue;
              if (from > drawn) pdf.setTextColor('#26283a').text(text.slice(drawn, from), x(drawn), y);
              pdf.setTextColor('#394ba3').textWithLink(text.slice(from, to), x(from), y, { url: link.url });
              drawn = to;
            }
            if (drawn < end) pdf.setTextColor('#26283a').text(text.slice(drawn, end), x(drawn), y);
            offset = end;
          }
        }
        y += step;
      }
      y += 1.2;
    }

    function linkedParagraph(node) {
      const text = normalize(node.innerText);
      let offset = 0;
      const links = [];
      for (const anchor of node.querySelectorAll('a[href]')) {
        const label = normalize(anchor.innerText);
        const start = text.indexOf(label, offset);
        if (!label || start < 0 || !/^https?:$/.test(new URL(anchor.href).protocol)) continue;
        offset = start + label.length;
        links.push({ start, end: offset, url: anchor.href });
      }
      paragraph(text, 9, false, undefined, links);
    }

    function chartReadout(node) {
      let x = margin;
      pdf.setFont('helvetica', 'normal').setFontSize(8);
      room(12);
      for (const item of node.children) {
        const color = item.querySelector('i')?.style.getPropertyValue('--series-color');
        const label = normalize(item.textContent);
        const length = pdf.getTextWidth(label) + (color ? 4 : 0);
        if (x + length > margin + width && x > margin) { y += 5; x = margin; }
        if (color) pdf.setFillColor(color).circle(x + 1, y - 1, 1, 'F');
        pdf.setTextColor('#26283a').text(label, x + (color ? 4 : 0), y);
        x += length + 5;
      }
      y += 6;
    }

    function table(element) {
      const head = element.tHead?.rows[0];
      if (!head) return;
      const count = head.cells.length;
      const column = width / count;
      function layout(row) {
        const cells = Array.from(row.cells).map(cell => lines(cell.innerText, 8, row === head, column * cell.colSpan - 4));
        return { cells, height: Math.max(...cells.map(c => c.length)) * 3.7 + 3 };
      }
      function draw(row, { cells, height }) {
        if (row === head) {
          pdf.setFillColor('#eef0fc');
          pdf.rect(margin, y - 3, width, height, 'F');
        }
        pdf.setTextColor('#26283a').setFont('helvetica', row === head ? 'bold' : 'normal').setFontSize(8);
        let x = margin + 2;
        cells.forEach((cell, i) => {
          pdf.text(cell, x, y, { lineHeightFactor: 1.3 });
          const source = row.cells[i].querySelector('a[href]');
          if (source) pdf.link(x, y - 3, column * row.cells[i].colSpan - 4, height, { url: source.href });
          x += column * row.cells[i].colSpan;
        });
        y += height;
        pdf.setDrawColor('#e1e4ef').line(margin, y - 3, margin + width, y - 3);
      }
      const header = layout(head);
      const rows = Array.from(element.tBodies).flatMap(body => Array.from(body.rows));
      room(header.height + (rows.length ? layout(rows[0]).height : 0));
      draw(head, header);
      for (const row of rows) {
        const entry = layout(row);
        if (y + entry.height > bottom) {
          page();
          draw(head, header);
        }
        draw(row, entry);
      }
      y += 4;
    }

    function write(node) {
      if (node.matches('details:not([open])')) return;
      if (node.hidden || node.matches('button, select, input, nav, .ah-controls, .ah-actions, .ah-peer-list, .ah-hero-art, .ah-monogram')) {
        if (node.matches('.ah-research-feature .ah-actions')) for (const a of node.querySelectorAll('a[href]')) paragraph(a.innerText, 9, false, a.href);
        if (node.matches('.ah-events .ah-controls')) for (const heading of node.querySelectorAll('h3')) write(heading);
        return;
      }
      if (node.matches('canvas') && node.width && node.height) {
        const figure = window.NvidiaCharts.printChart(node.parentElement, { width: 820, height: 290 });
        if (figure) {
          const height = width * 290 / 820;
          room(height + 18);
          if (!window.NvidiaCharts.drawPdfChart?.(pdf, figure.image, margin, y, width, height)) {
            pdf.addImage(figure.image.src, 'PNG', margin, y, width, height);
          }
          y += height + 5;
        }
      } else if (node.matches('table')) {
        table(node);
      } else if (node.matches('h1,h2,h3,summary')) {
        room(20);
        paragraph(node.innerText, node.matches('h1,h2') ? 16 : 11, true);
      } else if (node.matches('.nv-chart-values')) {
        chartReadout(node);
      } else if (node.matches('p,li,dt,dd,.ah-kpis article,.ah-hero-meta,.ah-seg-detail,.ah-market-detail')) {
        linkedParagraph(node);
      } else if (node.matches('a[href]')) {
        if (/^https?:$/.test(new URL(node.href).protocol)) paragraph(node.innerText, 9, false, node.href);
      } else {
        for (const child of node.children) write(child);
      }
    }

    page(true);
    const contentsY = y;
    if (sections.length > 1) y += 15 + sections.length * 5;
    for (const [index, section] of sections.entries()) {
      const threshold = section.node.matches('#research, #sources') ? 95 : 145;
      if (index && y > threshold) page();
      else if (index) {
        y += 6;
        pdf.setDrawColor('#c5cbe7').line(margin, y - 5, margin + width, y - 5);
      }
      section.pageNumber = pdf.getNumberOfPages();
      section.top = y - 5;
      pdf.outline.add(null, section.title, { pageNumber: section.pageNumber });
      write(section.node);
      if (section.id === 'overview') write(document.querySelector('[data-print-section="overview"]'));
    }
    if (sections.length > 1) {
      pdf.setPage(1).setFont('helvetica', 'bold').setFontSize(13).setTextColor('#262155');
      pdf.text('Contents', margin, contentsY);
      pdf.setFont('helvetica', 'normal').setFontSize(9).setTextColor('#394ba3');
      sections.forEach(({ title, pageNumber, top }, index) => {
        const at = contentsY + 7 + index * 5;
        pdf.textWithLink(title, margin, at, { pageNumber, top, magFactor: 'XYZ' });
        pdf.text(String(pageNumber), 196, at, { align: 'right' });
      });
    }
    for (let i = 1; i <= pdf.getNumberOfPages(); i++) {
      pdf.setPage(i).setFontSize(8).setTextColor('#515775');
      pdf.text('Market Intelligence Hub', margin, 289);
      pdf.text(String(i), 196, 289, { align: 'right' });
    }
    const name = preset || (sections.length === 1 ? sections[0].title : 'Selected sections');
    pdf.save('Alphabet in History - ' + name + '.pdf');
  }
  window.AlphabetHistoryPdf = { save };
})();
