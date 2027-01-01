# Market Intel Data Depository v1

Start at Quick Access → Data Depository. The page combines the deployment manifest with runtime metadata from the independently published prices and content services. No observations are copied into the catalogue. Counts refer to the named metric and source. The latest date across a group does not apply to every security. Open the row for its individual dates.

## Reader contract

Load `market-data.js` before the existing readers. Use `MarketData.observe({metric:'close',ticker:'NVDA',exchange:'NasdaqGS',currency:'USD',date:'2026-12-17'})` for one closing session. The same key supports `ttm_eps`, `trailing_pe` and `iv` with an explicit numeric tenor in calendar days. For `rate` use the quoted pair or exact series ID. For `bid`, `ask` and `yield_pct` pass ISIN and currency. An unknown metric is an input error. No observation returns a null value with a reason. Transport errors reject and must leave the previous verified display and date intact.

* The record carries schema, source, path, ID, metric, observation date, value, unit, basis and reason. Provider, release, underlying period, currency and provenance are metric specific. Preserve numeric precision until display.
* X/Y means Y units per X. Do not mix daily, last weekly observation, completed month average and native monthly. Match both legs before calculating crosses.
* The register ID identifies the listed instrument. Explicit ticker, exchange, currency and basis must agree. Alias ambiguity yields no match. Company identity never substitutes an ADR, share class or venue. Close and total return, a selected research quote and exchange history have different bases.
* `MarketData.read(key)` reads an existing named document. `request` adapts legacy public GETs without global fetch interception. Concurrent equivalent reads share a response with independent bodies and timeouts. No-store stays explicit. Prior validators and application-specific offline modes retain control. MarketPrices continues to verify the manifest and immutable shards with SHA-256.
* For chart batches use MarketPrices.series and MarketData.events / valuation / options. A quarter is linked only where the direct line is missing and the event identifies the exact quarter, publication date and source. Amounts retain their split basis. A later missing TTM event cancels earlier availability. A filing with an unknown time is usable strictly after the filing date. The issuer period end is never its release date. Group 1 gives the dated monthly source first priority, then marks a positive exact-session filing-derived multiple with ~. Forward estimates never fill trailing cells.
* Options precedence is current archive, reviewed observation, then seed, by session and tenor. Actual 60-day data is independent. Realised volatility is a return statistic. There is no synthetic IV or skew fill.
* Freshness thresholds on the page are review prompts. The manifest exposes the actual observation or labelled check date, count unit, owner, rights indicator, cadence, path and file hash. An archive, historical reference or model is never promoted to a live quote.

## Migration matrix

| Area | Owning producer and authority | Reader and status |
|---|---|---|
| Listed closes, indices, ETFs, dated earnings | share-prices workflow, market-prices manifest → register, history, updates, latest and events | MarketPrices, charts, NVDA, MSFT, peers, Desk, SI, V4, Cross-Asset, watchlist. Existing exact history and display selection preserved. |
| Apple, Amazon, Alibaba, Alphabet, TSMC | Same register, US listings only | Daily USD session reader in the market section. Original monthly, return, local-market and simulation exhibits keep their cutoffs. |
| IV and earnings | market-prices updates, reviewed IV, FCN filing events, historical statements | Historical IV, SN, FCN, Group 1. Realised series retain window and gap rules. |
| Statements and estimates | Issuer filings and historical-statements index, valuation archive, BOS report editions | Statement readers, SI Beta 2 and equity matrix. BOS estimates stay separate. |
| Reference terms | Existing public SI references and Beta 2 snapshot | SI FCN and Beta 2. Local accounts, requests, imported holdings and private files remain isolated. |
| Master and fund reference | master-v3, local override, separate ISIN price feed | Master Pivot, Quick Access and Watchlist. Undated records cannot serve dated NAV. |
| Bonds, STRIPS, SGS and credit | Bond Prices, FedInvest, MAS, Treasury curves, credit tables | Bonds Beta, cash flow, saved lists and history. Keep bid and ask and provider basis. Modelled STRIPS never enter actual history. |
| FX, rates and macro | refresh_market_history, daily and verified projections, FRED catalogue, SG statistics and macro publisher | Direct adapters and existing weekly and monthly readers. Observatory failures retain prior dates. |
| Gold and benchmarks | Metals CSV, SPX history, exchange register | Provider cutoffs remain distinct. Keep ^GSPC separate from total return and gold spot separate from the manual register series. |
| Research and news | Independent content repository | Existing schema 1 delivery unchanged. Catalogue reads metadata only. No cross-build or frozen edition rewrite. |
| PDF and desktop | Group 1 uses the browser reader. Cross-Asset, Bond Prices and NVDA pricing use the edition reader. Desktop reads the catalogue, price register and linked domain files. | Renderer assets, local overrides, private caches and delivery stay outside the public site. |

### Edition inputs

The catalogue's versioned `clients` section identifies existing source files for each consumer. The standalone `scripts/depository_inputs.py` reader takes `cross`, `bonds` or `nvda`, a verified `--renderer` directory, `--date YYYY-MM-DD`, a shared private `--cache` for that edition and an individual `--output-dir`. Use `desktop` without a renderer for a read-only snapshot check. Never include cache or rendered files in the Pages artifact.

* Run once per applicable profile. The first invocation pins the last successful Pages revision and the eligible market-prices revision at 09:00 Singapore time. Later profiles reuse those revisions. Keep the renderer-specific cutoff checks and release requirements. A rebuilt Pages digest is eligible only for the same file at the pinned revision.
* `--preview SITE PRICES` uses local trees in an isolated cache for today's preview. It cannot populate a scheduled edition. Check the contract offline with `python scripts/test_depository_inputs.py`.
* Keep a missing indicative quote blank even if `MarketData.observe` returns `treasury_eod` for that USD ISIN on that date. Par yields, model prices and desk sides have separate bases. The Observatory preserves native dates and checks a verified daily series for coverage before using it on a chart.
* [ExxonMobil's Q3 disclosure](https://www.sec.gov/Archives/edgar/data/2115436/000211543626000020/xom-20260930.htm) documents the one-for-one reorganisation. Estimate trailing diluted EPS from [FY 2025](https://www.sec.gov/Archives/edgar/data/34088/000003408826000045/xom-20251231.htm) plus current less prior comparable nine months. Use the new figure after 2 November 2026.

## Release and intake

### Filing coverage and date changes

The FCN quarter reader keeps TSM on NYSE in USD per ADR and 2330 on TWSE in TWD per ordinary share. Each period retains its own listing, currency, share basis, source and availability date. The local rows in the EPS archive point to the same issuer releases. The separate statement column shows a later confirmation only when the TWD amount and fiscal period agree. The [Q3 announcement](https://pr.tsmc.com/english/news/3346) illustrates both measures. Only the four issuer-reported USD figures enter ADR trailing EPS. The SI Beta 2 native statement table retains its own TWD calculation.

FCN exports preserve the existing ADR columns and append the TTM unit, ordinary listing, EPS, unit, period, disclosure date and source plus the separate statement date and source. A disclosure first enters the dated CSV after its public date.

The EPS event archive owns the disclosure rows, source URLs and `coverage[ticker]`. Each review names the register ID, currency, venue, most recent known filing, corresponding fiscal period and last checked session (`through`). The original `as_of` still describes the legacy release. A new archive date cannot renew other listings. On each reviewed update, check fiscal comparisons, corporate actions, prior annual and interim EPS, known availability and identity against the same listing. Advance only the affected review. Record a newer incompatible disclosure with a null TTM or a pending review. Do not move the previous filing forward. Use `MarketData.assessment` for the reason when a value is missing. Only a strictly earlier release is eligible.

* [C](https://www.sec.gov/Archives/edgar/data/831001/000083100126000056/c-20260930.htm), [GD](https://www.sec.gov/Archives/edgar/data/40533/000004053326000038/gd-20261004.htm) and [NEE](https://www.sec.gov/Archives/edgar/data/753308/000075330826000081/nee-20260930.htm) use 10-Q filing dates for the interim additions. The estimate adds current diluted fiscal YTD to prior annual EPS and subtracts comparative YTD from that same 10-Q. Rounded quarter sums can differ because of diluted share counts and rounding. GD spans 53 weeks through 4 October. NEE uses parent consolidated common earnings. The subsidiary and adjusted results are excluded.
* TSM uses four consecutive [issuer releases](https://pr.tsmc.com/english/news/3346) in USD per NYSE ADR. The four source links travel with the observation. TWD ordinary-share accounts cannot fill this series. A different register history digest needs review before deriving another ADR multiple.
* SI FCN, the Historical IV chart and the Group 1 PDF buttons use this reader. The two longer exports may add one labelled trailing estimate for a later month at the last displayed close. Existing monthly observations keep priority. The matrix continues to match each missing cell separately. Forward multiples keep their original source. An unavailable filing source leaves the original charts intact.
* Desktop clients must resolve the published price manifest and its latest and monthly references together. Compare dates and hashes on each client. Preserve a verified earlier price on conflicts. ECB reference FX, official Treasury par yields and optional intraday quotes have independent bases. A direct download file is insufficient evidence of what a skin currently displays.

The architecture build calls `scripts/build_depository.py` on the checked-out public site. Rebuild the index after source changes. The independent price and content jobs remain the only writers in their domains. No bridge job, automatic publication or additional data collection is required.

A private generation must have a release ID, immutable base and delta checksums, file manifest, coverage, licence and documented identity mapping. Validate membership, unique code and day, exact units, corporate actions, availability dates and null reasons in private staging. Preserve the previous generation on any failure. Only explicitly cleared fields can pass a separate publication review. A public URL or an existing display alone does not establish reuse rights.

Run `node scripts/test_depository.cjs`, `node scripts/test_content_delivery.cjs`, build the Pages candidate outside the checkout and run the complete final artifact suite. Exercise the root, Quick Access, coverage filters, group cover and an exact session on the published site. To reverse the change, revert only the reviewed UI commit on current main and rebuild. Leave all feeds, prior reports and schedules intact.
