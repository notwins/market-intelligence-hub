"""Refresh SN Alpha's public HTML after editing the Beta template.

Run from a source checkout. Shared scripts, feeds, models, reports and storage
stay in their original files. Only the page chrome and Alpha adapter differ.
"""
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1] / 'site' / 'tools'


def build():
    html = (TOOLS / 'accumulator-beta.html').read_text(encoding='utf-8')

    def change(original, replacement):
        nonlocal html
        if html.count(original) != 1:
            raise ValueError('Check the updated Beta template at ' + original[:45])
        html = html.replace(original, replacement)

    change('NVDA Accumulator Beta 2 |', 'SN Alpha · NVDA Accumulator |')
    html = html.replace('assets/page-icons/accumulator-beta-', 'assets/page-icons/accumulator-alpha-')
    change('</head>', '<link rel="stylesheet" href="accumulator-alpha.css?v=1">\n</head>')
    change('class="accumulator-beta">', 'class="accumulator-beta sn-alpha">')
    change('<b aria-current="page">Beta 2</b>', '<a href="accumulator-beta.html">SN Beta</a>')
    change('<a href="accumulator-alpha.html">SN Alpha</a>', '<b aria-current="page">SN Alpha</b>')
    start = html.index('<header class="hero tool-cover">')
    end = html.index('</header>', start) + len('</header>')
    navigation = html[html.index('<nav class="section-links"', start):html.index('</nav>', start) + 6]
    change(html[start:end], '''<header class="alpha-head">
  <div class="alpha-title"><img src="accumulator-beta-icon.svg" width="36" height="36" alt="">
    <h1>SN Alpha</h1><span>NVDA accumulator <small>· USD</small></span></div>
  <div class="alpha-links"><a href="accumulator-beta.html">SN Beta</a><a href="accumulator-3d.html">Full 3D pricing</a>
    <a href="accumulator-capital.html">Size capital</a><details id="alpha-links"><summary>All tools</summary>''' + navigation + '''</details></div>
</header>''')
    change('<div class="beta-styles"', '''<nav class="alpha-tabs" aria-label="SN Alpha views">
    <a data-alpha-tab="pricing" href="#setup">Pricing &amp; 3D</a>
    <a data-alpha-tab="compare" href="#library">Compare</a>
    <a data-alpha-tab="scenarios" href="#overview">Scenarios</a>
    <a data-alpha-tab="plan" href="#nvda-game-plan">Game plans</a>
    <a data-alpha-tab="pdf" href="#full-page-pdf">Reports</a>
    <a data-alpha-tab="notes" href="#pricing-archive">History &amp; notes</a>
  </nav>
  <div class="beta-styles"''')
    change('<a href="#accumulator-guide">How to use</a>', '<a href="#alpha-explorer">Strike grid ↓</a>')
    change('<form id="manual-terms"', '<details id="alpha-manual"><summary>Manual SI / SN terms</summary>\n<form id="manual-terms"')
    change('<p id="beta-setup-loaded"', '</details>\n<p id="beta-setup-loaded"')
    change('<section class="panel" id="overview"', '''<section id="alpha-explorer" aria-labelledby="alpha-heading">
  <div class="alpha-row"><h2 id="alpha-heading">Indicative strikes</h2><span id="alpha-asof"></span></div>
  <div class="alpha-row alpha-picks">
    <div class="alpha-segments" role="group" aria-label="Quote source" id="alpha-source"></div>
    <div class="alpha-segments" role="group" aria-label="Tenor" id="alpha-tenor"></div>
  </div>
  <div id="alpha-preview" aria-label="Strike preview"></div>
  <div class="alpha-surface">
    <div class="alpha-plot">
      <svg id="alpha-chart" viewBox="0 0 460 350" role="group" aria-label="Strike by knock-out and guaranteed months"></svg>
      <div class="alpha-view" role="group" aria-label="Chart camera">
        <button type="button" data-angle="-25" aria-label="Rotate left" title="Rotate left">↶</button>
        <button type="button" data-axis="">3D</button>
        <button type="button" data-axis="ko" title="Strike by knock-out">By KO</button>
        <button type="button" data-axis="gm" title="Strike by guaranteed months">By GM</button>
        <button type="button" data-angle="25" aria-label="Rotate right" title="Rotate right">↷</button>
      </div>
    </div>
    <div class="alpha-grid">
      <table aria-label="Strikes by knock-out and guaranteed months">
        <thead><tr><th scope="col">KO</th><th scope="col">1 GM</th><th scope="col">2 GM</th><th scope="col">3 GM</th></tr></thead>
        <tbody id="alpha-rows"></tbody>
      </table>
    </div>
  </div>
  <div id="alpha-selection" role="status"></div>
  <p class="alpha-help">Hover or focus to preview. Select a point or cell to apply the quote. A dash means no quoted strike.</p>
  <nav class="alpha-shortcuts" aria-label="Explore this setup">
    <a href="#setup">Inputs</a><a href="#chartTitle">Edit price path</a><a href="#sn-model-pricing">Strike model</a>
    <a href="#client-sheet">Client sheet</a><a href="#full-page-pdf">Full PDF</a>
  </nav>
</section>
<section class="panel" id="overview"''')
    change('value="client">Client one-pager', 'value="client" selected>Client one-pager')
    change('value="brief" selected>Section brief', 'value="brief">Section brief')
    # Reuse Beta's exact conversion, quote IDs and model for the separately quoted grid.
    change('<script id="accumulator-model">', '<script src="accumulator-spread-quotes.js?v=20261228-sn"></script><script id="accumulator-model">')
    change('const tableQuotes = pricingTables.flatMap', """const additionalGrid = {...window.AccumulatorSpreadQuotes.snDesk200, id:'sn200'};
  const tableQuotes = pricingTables.concat(additionalGrid).flatMap""")
    change('return {quotes,earlierQuotes,pricingTables,', 'return {quotes,earlierQuotes,additionalGrid,pricingTables,')
    change("el('overviewPaths').innerHTML=el('quickPaths').innerHTML", """const lowerGrid=A.additionalGrid;
  const label='<h3>SN · '+lowerGrid.upfrontBps+' bp upfront · '+lowerGrid.asOf+'</h3>';
  el('snQuotes').insertAdjacentHTML('beforeend',label+pricingTableMarkup(lowerGrid,false));
  el('quote-picker-grids').querySelector('.sn').insertAdjacentHTML('beforeend',label+pricingTableMarkup(lowerGrid,true));
  el('overviewPaths').innerHTML=el('quickPaths').innerHTML""")
    change("+' · SN 300 bp upfront';", "+' · SN 300 bp / 200 bp upfront';")
    change('</body>', '''<script src="accumulator-3d-pricing.js?v=20261228-sn&amp;ui=alpha" defer></script>
<script src="accumulator-quote-plot.js?v=20261228.1" defer></script>
<script src="accumulator-alpha.js?v=1" defer></script>
</body>''')
    change('accumulator-beta-comparison.js?v=20261223-return-grid', 'accumulator-beta-comparison.js?v=20261228.alpha')
    change('accumulator-beta-pdf-editions.js?v=20261227-bilingual', 'accumulator-beta-pdf-editions.js?v=20261228.alpha')
    for name in ('quick-brief', 'quick-pdf'):
        change(f'accumulator-beta-{name}.js?v=20261227-bilingual', f'accumulator-beta-{name}.js?v=20261228.alpha')
    return html


if __name__ == '__main__':
    (TOOLS / 'accumulator-alpha.html').write_text(build(), encoding='utf-8', newline='\n')
