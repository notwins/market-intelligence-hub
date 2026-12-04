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

  async function save(ids) {
    const JsPDF = await load();
    const pdf = new JsPDF({ format: 'a4', unit: 'mm', compress: true });
    pdf.setProperties({ title: 'Alphabet in History', subject: 'Financial history, comparisons and dated sources' });
    const margin = 14, width = 182, bottom = 277;
    let y = 0;
    let title;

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

    function paragraph(value, size = 9, bold = false, href) {
      if (!value.trim()) return;
      const content = lines(value, size, bold);
      const step = size * .43;
      for (const line of content) {
        room(step);
        pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(href ? '#394ba3' : '#26283a');
        if (href) pdf.textWithLink(line, margin, y, { url: href });
        else pdf.text(line, margin, y);
        y += step;
      }
      y += 1.2;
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
      room(header.height + 12);
      draw(head, header);
      for (const row of Array.from(element.tBodies).flatMap(body => Array.from(body.rows))) {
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
        const height = Math.min(64, width * node.height / node.width);
        room(height + 9);
        const chartWidth = Math.min(width, height * node.width / node.height);
        pdf.addImage(node, 'PNG', margin, y, chartWidth, height);
        y += height + 5;
      } else if (node.matches('table')) {
        table(node);
      } else if (node.matches('h1,h2,h3,summary')) {
        room(20);
        paragraph(node.innerText, node.matches('h1,h2') ? 16 : 11, true);
      } else if (node.matches('p,li,dt,dd,.ah-kpis article,.ah-hero-meta,.ah-seg-detail,.ah-market-detail,[id$="-plot-values"]')) {
        paragraph(node.innerText);
        for (const a of node.querySelectorAll('a[href]')) if (/^https?:$/.test(new URL(a.href).protocol)) paragraph(a.innerText, 8, false, a.href);
      } else if (node.matches('a[href]')) {
        if (/^https?:$/.test(new URL(node.href).protocol)) paragraph(node.innerText, 9, false, node.href);
      } else {
        for (const child of node.children) write(child);
      }
    }

    for (const [index, id] of ids.entries()) {
      const section = document.getElementById(id);
      title = document.querySelector('.ah-jump a[href="#' + id + '"]').textContent.trim();
      if (index === 0 || y > 165) page(index === 0);
      else {
        y += 6;
        pdf.setDrawColor('#c5cbe7').line(margin, y - 5, margin + width, y - 5);
      }
      pdf.outline.add(null, title, { pageNumber: pdf.getNumberOfPages() });
      write(section);
      if (id === 'overview') write(document.querySelector('[data-print-section="overview"]'));
    }
    for (let i = 1; i <= pdf.getNumberOfPages(); i++) {
      pdf.setPage(i).setFontSize(8).setTextColor('#515775');
      pdf.text('Market Intelligence Hub', margin, 289);
      pdf.text(String(i), 196, 289, { align: 'right' });
    }
    pdf.save('Alphabet in History - ' + (ids.length === 1 ? title : 'Selected sections') + '.pdf');
  }
  window.AlphabetHistoryPdf = { save };
})();
