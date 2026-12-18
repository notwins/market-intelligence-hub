// All NVDA accumulator exports use the same site research, with each report's own footer.
(() => {
  'use strict';
  const research = window.CompanyResearchPdf;
  const pages = research?.pagesFor('NVDA') ?? [];

  function append(doc, footer) {
    if (!pages.length) throw Error('NVIDIA research did not load. Reload the page and try again.');
    for (const entry of pages) {
      doc.addPage('a4', 'portrait');
      const pageNumber = doc.getNumberOfPages();
      doc.outline.add(null, pageNumber + ' | ' + entry.title, {pageNumber});
      research.draw(doc, entry);
      footer?.(pageNumber);
    }
  }

  window.AccumulatorCompanyPages = {count:pages.length, append};
})();
