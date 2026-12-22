// All NVDA accumulator exports use the same site research, with each report's own footer.
(() => {
  'use strict';
  const research = window.CompanyResearchPdf;
  const pages = research?.pagesFor('NVDA') ?? [];

  function selected(exclude = [], options = {}) {
    const entries = options.comparison ? research.pagesFor('NVDA',{comparison:true}) : pages;
    return entries.filter(entry => !exclude.includes(entry.id));
  }

  function append(doc, footer, exclude, options) {
    if (!pages.length) throw Error('NVIDIA research did not load. Reload the page and try again.');
    for (const entry of selected(exclude, options)) {
      doc.addPage('a4', 'portrait');
      const pageNumber = doc.getNumberOfPages();
      doc.outline.add(null, pageNumber + ' | ' + entry.title, {pageNumber});
      research.draw(doc, entry, {...options, hideBrand:true});
      footer?.(pageNumber);
    }
  }

  window.AccumulatorCompanyPages = {count:pages.length, selected, append};
})();
