const chartSize = { width: 1180, height: 224, scale: 1 };
let pdfLibrary;

function loadPdfLibrary() {
  if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  pdfLibrary ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('./vendor/jspdf-4.2.0.umd.min.js', import.meta.url).href;
    script.onload = () => {
      if (window.jspdf?.jsPDF) resolve(window.jspdf.jsPDF);
      else reject(new Error('PDF library unavailable'));
    };
    script.onerror = () => reject(new Error('PDF library unavailable'));
    document.head.append(script);
  }).catch(error => {
    pdfLibrary = undefined;
    throw error;
  });
  return pdfLibrary;
}

function captureChart(figure, drawChart) {
  const canvas = document.createElement('canvas');
  const field = figure.querySelector('[data-plot]').dataset.plot;
  const hasData = drawChart(canvas, field, chartSize);
  const context = canvas.getContext('2d');
  const keys = hasData ? Array.from(figure.querySelectorAll('.bb-series-key > span:not([hidden])'), key => {
    context.fillStyle = getComputedStyle(key).color;
    return { label: key.textContent.replace(/^[▲▼◆]\s*/, '').trim(), color: context.fillStyle };
  }) : [];
  if (hasData) {
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  return {
    title: figure.querySelector('figcaption').textContent,
    keys,
    image: hasData ? canvas.toDataURL('image/jpeg', .7) : null,
    empty: figure.querySelector('.bb-no-data').textContent
  };
}

function writeTables(pdf, tables, title, margin, width, height) {
  let y;
  const rowHeight = 15;
  const headingHeight = 17;
  const addPage = () => {
    pdf.addPage();
    pdf.setTextColor('#203943').setFont('helvetica', 'bold').setFontSize(14);
    const lines = pdf.splitTextToSize(title, width);
    pdf.text(lines, margin, 40);
    y = 39 + lines.length * 17;
  };
  addPage();
  for (const { title: caption, headers, rows } of tables) {
    const widths = (headers.length === 4 ? [.09, .36, .275, .275] : [.11, .2, .2, .16, .16, .17])
      .map(fraction => fraction * width);
    const writeRow = (cells, heading = false) => {
      if (heading) pdf.setFillColor('#eef3f4').rect(margin, y, width, rowHeight, 'F');
      pdf.setTextColor('#203943').setFont('helvetica', heading ? 'bold' : 'normal').setFontSize(9);
      let x = margin;
      cells.forEach((cell, index) => {
        const leftAligned = index === 0 || (headers.length === 4 && index === 1);
        pdf.text(cell, leftAligned ? x + 6 : x + widths[index] - 6, y + 10.5, { align: leftAligned ? 'left' : 'right' });
        x += widths[index];
      });
      pdf.setDrawColor('#e0e8ea').setLineWidth(.5).line(margin, y + rowHeight, margin + width, y + rowHeight);
      y += rowHeight;
    };
    const writeHeading = () => {
      pdf.setTextColor('#203943').setFont('helvetica', 'bold').setFontSize(11).text(caption, margin, y + 12);
      y += headingHeight;
      writeRow(headers, true);
    };
    if (y + headingHeight + 2 * rowHeight > height - margin) addPage();
    writeHeading();
    for (const row of rows) {
      if (y + rowHeight > height - margin) {
        addPage();
        writeHeading();
      }
      writeRow(row);
    }
    y += 13;
  }
}

export async function downloadBondCard(card, drawChart, filename) {
  const text = selector => card.querySelector(selector).textContent.trim();
  const title = text('h2');
  const id = text('.bb-id');
  const mainValues = Array.from(card.querySelectorAll('.bb-values > div:not([hidden])'), item =>
    `${item.firstElementChild.textContent} ${item.lastElementChild.textContent}`).join('   |   ');
  const point = text('.bb-point');
  const comparison = card.querySelector('.bb-legend:not([hidden])')?.textContent.trim();
  const quote = card.querySelector('.bb-wsj:not([hidden])');
  const quoteDetails = quote ? [text('.bb-wsj-date'), ...Array.from(quote.querySelectorAll('dl:not([hidden]) > div'), item =>
    `${item.firstElementChild.textContent} ${item.lastElementChild.textContent}`)].join('   |   ') : '';
  const charts = Array.from(card.querySelectorAll('.bb-figure'), figure => captureChart(figure, drawChart));
  const tables = Array.from(card.querySelectorAll('details.bb-returns[open]:not([hidden])'), details => {
    const table = details.querySelector('table');
    return {
      title: details.querySelector('summary').textContent,
      headers: Array.from(table.tHead.rows[0].cells, cell => cell.textContent),
      rows: Array.from(table.tBodies[0].rows, row => Array.from(row.cells, cell =>
        cell.querySelector('small') ? `${cell.querySelector('strong').textContent}   (${cell.querySelector('small').textContent})` : cell.textContent))
    };
  }).filter(table => table.rows.length);

  const JsPdf = await loadPdfLibrary();
  const pdf = new JsPdf({ orientation: 'landscape', format: 'a4', unit: 'pt', compress: true, putOnlyUsedFonts: true, floatPrecision: 4 });
  pdf.setProperties({ title: `${title} | Bond Card`, creator: 'Market Intelligence Hub' });
  const margin = 28;
  const height = pdf.internal.pageSize.getHeight();
  const width = pdf.internal.pageSize.getWidth() - 2 * margin;
  let y = 35;
  const write = (value, size, weight = 'normal', color = '#203943', gap = 0) => {
    pdf.setFont('helvetica', weight).setFontSize(size).setTextColor(color);
    const lines = pdf.splitTextToSize(value, width);
    pdf.text(lines, margin, y + size);
    y += lines.length * size * 1.18 + gap;
  };

  write(title, 19, 'bold', '#203943', 3);
  write(id, 9, 'normal', '#4c636c', 9);
  if (quoteDetails) write(`Latest WSJ quote  |  ${quoteDetails}`, 10, 'normal', '#203943', 4);
  write(mainValues, 10, 'bold', '#203943', 2);
  write(point, 9, 'normal', '#4c636c', 3);
  if (comparison) write(`Comparison: ${comparison}`, 9, 'normal', '#805510', 3);

  for (const chart of charts) {
    y += 9;
    pdf.setDrawColor('#d6e1e3').setLineWidth(.6).line(margin, y, margin + width, y);
    y += 3;
    write(chart.title, 11, 'bold', '#203943', 2);
    if (chart.keys.length) {
      let x = margin;
      pdf.setFont('helvetica', 'normal').setFontSize(8);
      for (const { label, color } of chart.keys) {
        pdf.setTextColor(color).text(label, x, y + 8);
        x += pdf.getTextWidth(label) + 14;
      }
      y += 10;
    }
    if (chart.image) {
      const chartHeight = width * chartSize.height / chartSize.width;
      pdf.addImage(chart.image, 'JPEG', margin, y, width, chartHeight);
      y += chartHeight;
    } else write(chart.empty, 9, 'normal', '#4c636c', 6);
  }

  if (tables.length) writeTables(pdf, tables, title, margin, width, height - 14);
  const pageCount = pdf.getNumberOfPages();
  for (let page = 1; page <= pageCount; page++) {
    pdf.setPage(page).setTextColor('#4c636c').setFont('helvetica', 'normal').setFontSize(8);
    pdf.text('Market Intelligence Hub  |  Bonds Live', margin, height - 20);
    if (pageCount > 1) pdf.text(`${page} / ${pageCount}`, margin + width, height - 20, { align: 'right' });
  }
  pdf.save(filename);
}
