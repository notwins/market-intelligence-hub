'use strict';
const assert = require('node:assert/strict');
const { jsPDF } = require('../site/vendor/jspdf-4.2.0.umd.min.js');
const research = require('../site/company-research-pdf.js');
const pages = research.pagesFor('NVDA');
assert.equal(research.edition, '18 Dec 2026');
assert(research.isSource('https://notwins.github.io/market-intelligence-content/research/standalone-nvda-sales-and-valuation-2026-12-18/index.html'));
assert.equal(new Set(pages.map(page => page.id)).size, pages.length);
for (const symbol of ['AMD','GLD','NVDA.MX','NVDL','']) assert.deepEqual(research.pagesFor(symbol), []);

const checks = {
  buyers: ['$293.68B','$212.24B','72.27%','$81.44B','27.73%','$35.95B','12.24%',
    '$155.43B','$56.81B','$41.32B','$12.47B','$23.48B','$4.17B','79%','82%',
    '$6.93B','$17.32B','$34.64B','$2.35B','$5.87B','$11.74B','$9.28B','$23.19B','$46.38B'],
  'july-2024': ['Nearly unchanged','$123.54 to $123.28','4.45×','4.39×','5.44×','5.31×',
    '78.35%','74.82%','+1.99 pp','-0.78 pp','$77.07B','$27.93B','$79.77B','$42.60B',
    '$1.71','72.25×','38.52×','28 Jul 2024','4.54×'],
  'december-2024': ['$132.00 to $123.28','6.6% lower','3.30×','3.38×','3.68×',
    '$35.08B','$19.31B','$96.01B','$30.11B','$113.27B','$63.07B','$2.53','52.17×','41.66×','27 Oct 2024'],
  'earnings-book': ['$137.77','$9.31','$11.0820','51.31× to 14.80×','48.49× to 12.43×','-2.41 SD','-2.19 SD',
    '$372.19B','$105.52B','$266.67B','$115.84B','$65.29B'],
  volatility: ['501','500 daily returns','51.44%','3.24%','15','$137.77','$118.76 to $159.83','$49.24 to $385.48']
};
for (const [id, expected] of Object.entries(checks)) {
  const entry = pages.find(page => page.id === id);
  assert(entry, id);
  const links = [];
  const svg = research.svg(entry,{number:5,total:10,links});
  assert(svg.includes('5 OF 10'));
  if (id === 'buyers') {
    assert.equal((svg.match(/<image\b/g) || []).length,15);
    for (const partner of ['Anthropic','Nebius (Netherlands)','Foxconn','Quanta Cloud (QCT)']) assert(svg.includes(partner));
  }
  const comparison = id === 'july-2024' || id === 'december-2024';
  if (comparison) {
    for (const tone of ['#643C97','#08796C','#7050A2']) assert(svg.includes(tone));
    expected.push('Quarterly margins','2026 / 2024','Difference');
    assert(!svg.includes('<polyline') && !svg.includes('Nasdaq closes    /'));
  }
  assert(links.length >= (comparison || id === 'buyers' ? 6 : 3) && links.every(link => research.isSource(link.url)));
  const doc = new jsPDF({unit:'mm',format:'a4'});
  const labels = [], text = doc.text;
  doc.text = function(label,x,y,options) {
    labels.push(label);
    const width = doc.getTextWidth(label);
    const left = x - (options.align === 'right' ? width : options.align === 'center' ? width / 2 : 0);
    assert(left > 6 && left + width < 204 && y < 279, 'Outside page or footer: '+label);
    return text.apply(doc,arguments);
  };
  research.draw(doc,entry);
  assert.equal(doc.getNumberOfPages(),1);
  assert.deepEqual(doc.internal.getPageInfo(1).pageContext.annotations.map(a=>a.options.url),links.map(a=>a.url));
  if (comparison) expected.push('$115.84B','$65.29B','$372.19B','$105.52B','$361.81B','$226.26B','$9.31','13.24×','8.55×');
  for (const term of expected) assert(svg.includes(term) && labels.some(label=>label.includes(term)), id+' missing '+term);
}
console.log('PASS shared company research values, page dimensions, links and listing scope');
