# Global Macro — Rainmeter display contract (V2.0)
 
Use the same Market Intel public snapshot and V1.2 Merged colour standard, not separately scraped economic data. This is an implementation brief for the existing Rainmeter V9.0 and Wall skins; it is not a replacement skin or a new data feed.

## Shared endpoints
- Dashboard / open in browser: https://notwins.github.io/market-intelligence-hub/global-macro.html
- Public JSON (single source): https://notwins.github.io/market-intelligence-hub/data/global-macro.json
- Quick Access: https://notwins.github.io/market-intelligence-hub/quick-access.html

Fetch on load, on explicit Refresh, and periodically (e.g. 30–60 minutes). The data producer checks Monday and Thursday at 06:30 SGT; do not confuse the skin's polling time with a new observation or change the producer schedule. Store the last validated JSON atomically. Show the snapshot's `checked` date, local last successful download timestamp, dates for individual data observations, and a visible stale/offline indicator after failed download. Never replace a good snapshot with an error page, zeros, partial/malformed input or today's date. Do not forward-fill absent observations. No client inputs or credentials.

## Snapshot schema
- `checked`: latest source verification date.
- `quarters`: six YYYY-MM periods, descending, representing 3, 6, 9, 12, 15, 18 months by calendar quarter snapshot. Latest can match the first historical observation.
- `countries[US|SG|CH|CN|AU][key].v`: seven entries `[observation_date,value]` or null. Index 0 = latest, indices 1–6 = quarter snapshots. `ref` lists source IDs resolved against `sources`.
- Indicator keys: gdp (real GDP YoY), policy (Fed target midpoint / MAS exchange-rate-band decision / SNB policy / PBoC 7D repo / RBA cash target), on (SOFR/SORA/SARON/O/N reverse repo/overnight cash), cpi, core, pce, corepce, unemp, emp, jobs (thousands; monthly or quarterly per country), lpr1/lpr5 (China), reserves (USD bn). Only display present country-key series.
- SG policy is text: Hold / Tighten / Ease, not a percentage. Missing values remain dash.
- `fx`: five rows, first current, then 3M, 6M, 9M and 12M. Each is [ISO date, USD per EUR, SGD per EUR, CHF per EUR, CNY per EUR, AUD per EUR].
- `curves[country].values[tenor]`: annual %; `date` default curve date, `dates[tenor]` date overrides. Tenors: O/N from country's on series, 1M, 3M, 6M, 1Y, 2Y, 5Y, 10Y, 20Y, 30Y. AU curve indicative; Swiss overrides marked *. If absent use dash. Source refs in curves.
- `extras[country]`: PMI pair (manufacturing/services), reporting period, next meeting, source references.

## Numerical rules (UI only)
- Preserve raw numeric precision for comparisons, calculations and tooltips. Never parse back a formatted label.
- GDP, CPI/PCE, employment and unemployment: at most 2 decimals initially, trim redundant zeroes (3.80 → 3.8, 4.00 → 4).
- Jobs and reserves start at 1 decimal, trim unnecessary zeroes; jobs signed (+29.4k / −6k). Fed midpoint up to 3 decimals, SORA fixed 4 decimals. Yields fixed 2 decimals. Spot FX fixed 4 decimals (increase for material tiny nonzero values).
- Percentage returns signed, up to 2 decimals without trailing zeroes. For nonzero numbers that would appear as zero, increase precision up to 8 decimals; if still too small, show a threshold. Exact zero neutral (no signed minus zero). If distinct adjacent values format identically, increase the indicator's displayed precision until distinguished or show exact values on hover. Missing dash, never 0.
- FX pair B/Q: cross(h) = snapshot.fx[h][quoteIndex+1] / snapshot.fx[h][baseIndex+1]. Return(h) = 100 × (cross(0)/cross(h) − 1). Row = BASE, column = QUOTE, diagonal dash. Four 5×5 matrices with 80 off-diagonal values. Reverse pair uses reciprocal returns, never simply negate. Toggle return (%) / historical starting rate (quote per base); tap reveals starting + latest cross (4dp), exact raw calculated crosses, both dates and formula.
- Curve spread = (10Y−2Y)×100 bp only if both values present with identical dates. Financing spread = (country latest overnight − CHF latest SARON)×100 bp, dates shown for both; not a bank lending quote. Real policy = latest numeric policy − headline CPI (US PCE instead); SG/CN unavailable under the page convention. All bps use full precision then round for display.
- Employment jobs are thousands and may be MoM vs QoQ; label actual basis. No false cross-country equivalence.

## Colours and font
V1.2 Merged exact light-mode hex and Rainmeter RGB:
| Meaning | HEX | RGB |
|---|---|---|
| USA | #1D4ED8 | 29,78,216 |
| Singapore | #047857 | 4,120,87 |
| Switzerland / CHF financing | #9D174D | 157,23,77 |
| China | #B91C1C | 185,28,28 |
| Australia | #0369A1 | 3,105,161 |
| Improving | #166534 | 22,101,52 |
| Weakening | #B91C1C | 185,28,28 |
| Yields / policy movement | #1E40AF | 30,64,175 |
| FX pair / section | #6D28D9 | 109,40,217 |
| FX appreciation | #1E40AF | 30,64,175 |
| FX depreciation | #9A3412 | 154,52,18 |
| Unchanged / unverified | #475569 | 71,85,105 |
| Text | #172A42 | 23,42,66 |
| Background | #F1F5F9 | 241,245,249 |

Historical economic heat = font colours (neutral backgrounds). Compare with nearest earlier distinct observation. Growth and employment: positive change = improving; unemployment: negative change = improving; policy direction (↑ tighter / ↓ easier) blue, MAS Hold neutral. Inflation compare absolute distance from reference: US 2% (Fed targets PCE, CPI proxy), CH 0–2%, AU 2–3%; SG/CN neutral. Mark ▲ or ▼ in latest column; historical glyphs in grayscale. Font weight 500/600/750 relative to the largest absolute comparable change in that row (below 34%, 34–<67%, ≥67%); not across incompatible indicators. If no comparison, neutral.
FX background interpolation: blend positive #93C5FD or negative #FDBA74 toward white by min(82%, 82%×abs(return)/15); same magnitude scale across all periods, 0 neutral. Keep signed text and labelled legend (−15%,−5%,0,+5%,+15%). Do not color yield as investment quality. Use country tags for identity, not returns.

Use Segoe UI (system) or Poppins when installed, tabular/monospaced-aligned numeric cells; no decorative numbering. Headers bold, latest values bold, history regular or weighted, dates muted. A visible sign/action label must accompany colours. Flag icons or country names; fonts without flag emoji fall back to names.

## Rainmeter V9 integration
- Add a Macro tab/Page without changing existing share, bond or ETF pages. Include quick-access URL launcher. Compact default for a narrow dock, Full default for Wall.
- Economics: five collapsible country groups in stable order US, SG, CH, CN, AU. Full columns Measure | Latest | As of | 3M | 6M | 9M | 12M | 15M | 18M, each showing actual period. Compact shows Latest, As of, 3M, 12M; Full restores all. Indicator click/hover opens detail with exact values, date, unit, source link. Keep entire economic table horizontally scrollable or show one group at a time, rather than shrinking font.
- FX: four heatmaps in 2×2 on Wall, vertically stacked or horizon tabs on narrow dock. Persistent Return/Rate toggle, click currency cell to show pair, start/end rates, dates, formula. All row and column headers visible; diagonals dash. Shared heat scale.
- Yields: table O/N, 1M, 3M, 6M, 1Y, 2Y, 5Y, 10Y, 20Y, 30Y plus 10Y−2Y. Highlight 10Y in rates blue; include date row, AU indicative †, tenor override *, O/N date in detail. Optional 10Y horizontal bars; baseline zero and raw values labelled.
- Financing: USD−CHF and SGD−CHF fixing spread in bp with both dates, real policy, reserves and PMI, next meeting; compare only like-for-like.
- Settings: Font Small/Standard/Large, Compact/Full, Return/Rate, vertical/horizontal, hide/show/collapse groups and optionally refresh interval. Keep per-skin layout and persist local settings separately for V9 normal and Wall. Keep both text and icon clickable; launch public source or dashboard only on deliberate action.
- One-page print is the website's canonical A3 landscape colour/gray view, not a screenshot of the Rainmeter skin. The website's Print buttons always use all six quarters and FX return matrices independent of screen settings. Daily PDF uses the colour view by default, same data and edition cutoff.

## QA acceptance
Verify 5 country groups, 6 historical snapshots plus latest, four 5×5 FX tables and 80 non-diagonal values; reciprocal pair identity (1+r_BQ)(1+r_QB)=1 (r in decimals); exact zero, negative/near-zero, null, text policy; source dates and missing data; current/FX rate toggles and saved UI preferences; no clipped labels on 100%, 125%, 150% Windows scaling, standard 1920 px/secondary-screen width and narrow skin; full output A3 portrait is not intended (landscape). Cross-check displayed numbers against the same eligible JSON, not data from different refreshes.
