# Shared NVIDIA research pages

The dashboard, Accumulator and SI Company Details use the same page list and drawing functions in `site/company-research-pdf.js`. The research is a dated view of the [18 December 2026 edition](https://notwins.github.io/market-intelligence-content/research/standalone-nvda-sales-and-valuation-2026-12-18/index.html). Generating it requires neither a downloaded PDF nor access to the embedded article. A simulator price never changes this historical comparison.

The green bars show the two reporting dates. Gross, operating and net margins have distinct colours. The difference is after minus before, in percentage points for margins. The multiple is after divided by before. Use unrounded amounts for both calculations. Reconstruct trailing results from the preceding annual filing, adding current year-to-date figures and subtracting the prior-year period. This avoids rounding errors from adding four individual quarters.

## Add or revise a page

1. Add one renderer to the ordered `pages` list with a stable ID and short title. Keep the bottom 18 mm free for the host footer. Use the shared drawing functions in 800 by 1,132 coordinates so SVG previews and vector PDFs show the same values.
2. Use dated, verified inputs and add source URLs to `sources`. SI permits only registered source links in addition to its existing allowlist. The October 2026 quarter and the nine months ending that day have different revenue totals. The 2024 forward multiples use a different observation date from each share price.
3. For a new edition, update its research link and date, period inputs, chart series and interpretation together. The price arrays contain closing cents, grouped by month from the published chart. The initial partial month begins on 22 July 2024. The December comparison starts after ten earlier December sessions. Verify both closing dates, the peak, the number of observations and all thirteen rows against the new edition. Keep dated content in its owning repository.
4. Bump the shared script version in `nvda-history.html`, `tools/accumulator.html`, `tools/accumulator-beta.html` and `si-beta2.html`. The hosts derive page numbers from the shared list. Full Page appends the research so existing strategy references keep their numbers. The SI plan places it after the NVDA profile for each selected investment.

Run `node scripts/test_company_research_pdf.cjs`, `node scripts/test_accumulator_daily_schedule.cjs`, `node scripts/test_accumulator_trade_review.cjs` and `node scripts/test_si_beta2.cjs`. With Playwright and a served site, use `scripts/test_nvda_research_pdf_browser.cjs` to check real downloads, bookmarks and exclusions. Inspect a report in both Accumulator styles and the SI preview before release.
