# Market Intel rates and currency history

Open [Treasury and FX history](https://notwins.github.io/market-intelligence-hub/fred-feed.html) from Quick Access. The chart defaults to weekly observations. Choose daily or a completed monthly average, set the dates, then download the selection as CSV. The full weekly files are available below the chart. Search results for historical Treasury or FX series open the selected chart. For example, [CHF/SGD](https://notwins.github.io/market-intelligence-hub/fred-feed.html?series=CHF%2FSGD) and [AUD/SGD](https://notwins.github.io/market-intelligence-hub/fred-feed.html?series=AUD%2FSGD) link directly to their histories.

## Retrieval and publication

[Data & uploads](https://notwins.github.io/market-intelligence-hub/v4.html#feeds) shows the daily US and MAS schedules, the Swiss monthly check and the latest saved dates. Each source card links to its charts. The dates for UST 10Y and USD/SGD refer to daily observations. The last check can be later than the last published observation.

The existing Pages publisher checks the US feeds every day at 00:00 UTC (08:00 Singapore time). Scheduled starts can be delayed. The existing midweek check and manual refresh path use the same importer. In the existing publisher, choose only the `history_only` input to refresh these files without updating bond prices, MAS or news. The isolated 19:00 Singapore MAS run stays separate.

The site publisher and FRED Observatory share a single publishing queue. They run one at a time. GitHub can retain up to 100 pending runs, so a new site push no longer replaces a waiting MAS, US or Swiss check. A queued job checks out the latest main branch when it starts. Check the saved observation date and source status after a delayed run.

A `prices_only` request checks the shared daily data and publishes weekly observations and completed monthly averages from that download. The older [native monthly archive](https://notwins.github.io/market-intelligence-hub/data/history-fed-status.json) keeps its separate Saturday 06:17 UTC check and full manual refresh. It also supplies the USREC recession indicator. If the archive is missing, the publisher can still initialise it. Failures on a requested source are reported after publication, with the prior observations retained.

The first choice is the St. Louis Fed's [FRED CSV service](https://fred.stlouisfed.org/). The source observations come from the Board of Governors. If FRED is unavailable or the response fails validation, the importer reads both [H.10](https://www.federalreserve.gov/releases/h10/) and [H.15](https://www.federalreserve.gov/releases/h15/) directly from the Board. The first successful FRED download and any recovery from a Board delivery request the full history. Routine FRED checks request a 90-day overlap from the oldest latest direct observation and keep the earlier verified history. The Board publishes bulk packages, which are checked in full when needed. The status and receipt files identify the route and the source checksums. The series IDs and source links point to FRED on either route. Cite the Federal Reserve Board and the actual delivery service.

H.10 provides New York noon reference exchange rates. Daily observations are usually released together on Monday at 16:15 US Eastern. H.15 publishes Treasury yields on US business days, subject to release delays. An observation date, a week-ending date and a successful retrieval time can all differ. A daily check does not guarantee a new observation.

## Files under site/data

| File | Purpose |
| --- | --- |
| `fred-weekly-fx.csv`, `fred-weekly-fx.json` | 23 USD exchange rates and 24 same-date currency crosses |
| `fred-weekly-yields.csv`, `fred-weekly-yields.json` | 11 nominal and 5 inflation-indexed Treasury constant maturities |
| `fred-daily.json` | Common daily history with units, source identifiers and gaps |
| `fred-latest.json` | Latest dated observations and their units |
| `fed-monthly.json` | Means of published daily values in each completed month |
| `fed-history-coverage.json` | Actual retrieval route, last check, hashes, first and last dates, counts and formulas by series |
| `fred-daily-status.json` | Last check, last success, revisions and observation dates |
| `market.json` | Last 30 complete 2Y, 5Y, 10Y and 30Y observations for older dashboard readers |
| `swiss-government-yields.json`, `swiss-government-yields.csv` | Reusable Swiss month-end yields and dated bill auctions |
| `swiss-government-yields-status.json` | Target month, published month, source hashes and refresh outcome |

The initial 50-year window starts on 20 December 1976. The lower bound stays fixed as new dates arrive. Each Friday-ending row uses the last available observation on a common day for that family. DGS10 determines the Treasury date. DEXSIUS determines the currency date from 2 January 1981 forward. Before DEXSIUS begins, DEXSZUS supplies only the observation calendar. No Singapore rates are inferred from it. Friday holidays and delayed Friday releases can lead to an earlier observation date. Unavailable observations stay blank. The 20-year nominal series has a long gap. The Bonds Beta pricing model separately excludes the 30-year issuance hiatus from 2002 to 2006 while the archive preserves the published H.15 series. A first observation can be much later than 1976.

Monthly averages begin in January 1977, the first full month. The publisher waits until a later month is observed to confirm completion. The monthly stamp is the first of the month. Each cross is calculated daily before averaging. Month-end comparisons take the last dated observation within a month separately.

### Singapore crosses

USD/SGD (DEXSIUS) is SGD per US dollar. Both legs must exist on the same date. Calculations use unrounded inputs. Neither missing legs nor market holidays generate zero values or forward fills.

| Cross | Same-date formula |
| --- | --- |
| CHF/SGD | DEXSIUS ÷ DEXSZUS |
| AUD/SGD | DEXUSAL × DEXSIUS |
| EUR/SGD | DEXUSEU × DEXSIUS |
| GBP/SGD | DEXUSUK × DEXSIUS |
| JPY/SGD | DEXSIUS ÷ DEXJPUS |
| SGD/JPY | DEXJPUS ÷ DEXSIUS |

For other currencies, multiply a USD-per-currency rate by DEXSIUS or divide DEXSIUS by the currency-per-USD rate. The two older SGD/JPY and SGD/MYR orientations are preserved. Consult the series notes for denominations, particularly the Venezuelan bolívar.

Nominal yields use DGS1MO, DGS3MO, DGS6MO, DGS1, DGS2, DGS3, DGS5, DGS7, DGS10, DGS20 and DGS30. Real yields use DFII5, DFII7, DFII10, DFII20 and DFII30. Values are percent per annum.

## Where the charts read their history

| Active views | History used |
| --- | --- |
| V4 historical yields and FX, Bonds Beta, Bond Cash Flow, Cross-Market History, dashboard FX, Quick Access and statement conversion | Friday-ending tables and actual observation dates |
| V4 daily Treasury curves, Market Snapshot, USD/SGD History, daily desk, matched SGS/UST observations, FX for settlement and the carry experiment | Daily source observations underlying those tables. The carry experiment selects the last available observation of each month. |
| Historical FRED, Market Desk, Risk Observatory, alerts and dataset charts | Shared direct Treasury and FX points. Native records, raw downloads, other series and older pre-window observations stay archived. |
| Monthly comparisons, gold studies and SGD gold conversion | Monthly averages or exact-date USD/SGD joins as labelled. The legacy metals CSV and gold conversions are projected from the daily data. |

If a weekly Treasury or FX file is unavailable, the Bond Cash Flow report can load the completed monthly averages instead. It labels the frequency and retains the underlying DEXSIUS, DGS10, DGS20 and DGS30 identifiers. The historical event charts also identify the monthly method and original series.

WSJ asked yields describe individual securities. MAS closing levels, source-specific workbooks, dated research and native provider archives remain separate. A manually selected workbook or an offline fallback preserves its source vintage. The original monthly FRED release archive also retains its independent recession context and its historical ratio-of-monthly-averages convention.

## Swiss releases

The daily publisher checks whether a new completed month is due. After a successful release the job skips further downloads for that month. A pending or failed release is checked again on subsequent runs. The [SNB](https://data.snb.ch/api/cube/rendeiduebm/data/csv/en) supplies 12M, 2Y, 5Y and 10Y Swiss Confederation spot rates. The [Federal Finance Administration](https://www.efv.admin.ch/en/data-publications) supplies the last 3M and 6M bill auctions in each month. Actual auction dates and original days to maturity are retained. Months without a 6M auction remain empty. The carry simulator labels the 3M comparison as a proxy for the missing 1M series. New months are appended to the accumulated archive and the simulator shows the latest ten years.

## Maintenance

```sh
python scripts/refresh_market_history.py
python scripts/refresh_swiss_monthly.py
python scripts/update_fred_daily.py --saved --series USD/SGD --series CHF/SGD --series "UST 10Y" --start 2020-01-01 --csv history.csv
python -m unittest discover -s scripts -p test_market_refresh.py
node scripts/test_fred_daily.cjs
```

The importer prepares the related files together, checks for missing series or lost observations, and compares every weekly cell to the common daily source before replacing files. If both delivery routes fail, financial values and last-success times remain available. Each changed publication is retained in Git. The earlier daily snapshot archive remains readable. After a scheduled refresh, `scripts/verify_market_history.py` reads back all 13 core data and status files and compares their hashes with the validated revision. The page reload control only reloads the published files.
