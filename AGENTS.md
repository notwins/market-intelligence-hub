# Market Intelligence Hub UI ownership

New research reports and hourly Reuters editions publish in the independent
`notwins/market-intelligence-content` repository. Read
`docs/independent-content-deployment.md`. Do not write new reports, feed records,
or hourly editions into this UI repository. Existing report bytes and URLs are
frozen here; no migration is authorized.

UI changes own the Hub pages, styles and browser scripts. Preserve the fixed
content-source reader contract, schema 1 and current card design. Test using
`node scripts/test_content_delivery.cjs` and the complete Pages artifact suite.
A rollback restores explicit UI paths on current main and retains the independent
reader; never redeploy an artifact from before the separation release.

Content builds and UI builds do not check out, build, trigger or deploy one another.
The existing unrelated market-data schedules remain unchanged. Do not change
credentials, permissions, source schedules or hosting during ordinary UI work.
Private inputs and review receipts never enter either public repository.

For a public NVDA Decumulator pricing update, use
`node scripts/add_decumulator_pricing.cjs <pricing.json>` to add the new sheet
and preserve previous editions. The page shows the last published edition
as current.

# Market Intel visual standards

Apply the non-negotiable defaults to every new or revised Market Intel chart, table, page or report. Apply the conditional rules when they fit the requested change and format.

## Non-negotiable defaults

- **Chart.** Choose the chart that answers the question. Show units, dates, readable labels and scales. Make exact source values available on hover or in a nearby table. Preserve the approved series identities, fills and reference lines.
- **Table.** Label periods, currency and units. Right-align numeric values. Use thousands separators and round for display by field and magnitude. Preserve meaningful price, FX and rate precision. Sort and calculate from exact values.
- **Layout.** Keep primary actions and links visible. Use compact spacing, concise labels and readable type. Reflow for phones and check the affected displays for clipping on desktop and mobile.
- **Presentation.** Use the approved Japanese theme for presentation surfaces and the Colour & Tagging master for canonical names, aliases and semantic font colours. Preserve approved company identity colours. Use Poppins for interface labels and figures and Lora for titles and narrative. Make signs, labels and contrast carry meaning alongside colour.
- **Data/Source.** Start from the last approved version and the current authoritative source. Preserve source dates, time zones, units, figures, definitions and calculations. Link the specific source beside the relevant result. Apply the requested change directly and verify the affected output.

## Conditional rules

- **Chart.** Use lines for price or FX over time, label the quoted pair direction, and show the latest observation. Use zero-based magnitude bars, stacks for components of a total, a 100% stack for mix, pie or donut for a few parts of one whole, and waterfall for a reconciled bridge. Use comparable scales and a numeric legend for heatmaps.
- **Table and layout.** Keep financial statement order and subtotals. Emphasise the requested rows and shade the specified cell more strongly. Use font-only heat colours when requested. Make Sort & Filter discoverable and show the active state and reset. Use sticky headers, contained scrolling and expand controls where they help.
- **Presentation.** Add approved logos where they help identify instruments or companies. Use signs, light-to-dark shading or patterns for grayscale. For a meaningful open visual choice, show three comparable colour, chart or layout options on the same data, dates, units and scale.
- **Data and output.** Keep the data and calculation basis consistent across web, print and slides. Label estimates or simulations at the point of use. Check the print or export layout when delivering it.
- **Quote refresh.** Use the approved Market Intel feed for FX and listed shares. Match the FX pair direction or the exact ticker and exchange. Check bond quotes individually on Bondsupermart at `https://www.bondsupermart.com/bsm/bond-factsheet/{ISIN}`. Keep the indicative bid and ask, currency and provider's as-of time distinct from the check time. Retain the last verified observation and label it when a newer eligible quote is unavailable.

[Colour & Tagging master](https://notwins.github.io/market-intelligence-hub/colour-templates-v3/#tagging) · [Japanese colour library](https://notwins.github.io/market-intelligence-hub/tools/japanese-colors.html#wada-03)
