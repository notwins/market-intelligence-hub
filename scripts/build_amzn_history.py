"""Build the Amazon dashboard snapshot from the local equity research archive.

Pass the Raw - Shares Price MOA dividend Yield directory. Only selected numeric
observations and public filing locators go into the browser payload.
"""

import argparse
from bisect import bisect_left
import csv
import json
import math
import os
import re
from pathlib import Path

from bs4 import BeautifulSoup
from pypdf import PdfReader
import xlrd


AMAZON = "Amazon (AMZN)"
PEERS = (AMAZON, "Alphabet (GOOGL)", "Microsoft (MSFT)", "Oracle (ORCL)", "Alibaba Group (BABA)")
AMAZON_SEGMENTS = {"North America": "na", "International": "intl", "AWS": "aws", "Consolidated": "total"}
REVENUE_LINES = {
    "Online stores": "online", "Physical stores": "physical", "Third-party seller services": "sellers",
    "Subscription services": "subscriptions", "Advertising services": "ads", "Other": "other",
}
FINANCIAL = {
    "revenue": "USD comparison / Revenue (USD million)",
    "grossProfit": "USD comparison / Gross profit (USD million)",
    "opIncome": "USD comparison / Operating income (USD million)",
    "netIncome": "USD comparison / Net income to parent (USD million)",
    "ocf": "USD comparison / Operating cash flow (USD million)",
    "capex": "USD comparison / Capital expenditures (USD million)",
    "fcf": "USD comparison / Free cash flow (USD million)",
    "cash": "USD comparison / Cash and cash equivalents (USD million)",
    "shortInvestments": "Balance sheet / Short-term investments (million in reporting currency)",
    "assets": "USD comparison / Total assets (USD million)",
    "debt": "USD comparison / Total debt (USD million)",
    "equity": "USD comparison / Total equity (USD million)",
    "currentAssets": "Balance sheet / Total current assets (million in reporting currency)",
    "currentLiabilities": "Balance sheet / Total current liabilities (million in reporting currency)",
    "grossMargin": "Ratios and growth / Gross margin %",
    "opMargin": "Ratios and growth / Operating margin %",
    "netMargin": "Ratios and growth / Net margin %",
}
MARKET = {
    "close": "Split-adjusted Close", "traded": "Close As Traded", "trailingPe": "P/E TTM x",
    "book": "P/B Latest Filed x", "marketCap": "Estimated or Observed Market Cap USD bn",
    "yield": "Cash Dividend Yield TTM %",
}
PEER_METRICS = ("revenue", "opIncome", "netIncome", "ocf", "capex", "cash", "assets", "debt", "equity")
PEER_LISTINGS = {
    "AMZN": ("Nasdaq common stock", "Subject company"),
    "GOOGL": ("Nasdaq Class A common stock", "Google Cloud and digital advertising"),
    "MSFT": ("Nasdaq common stock", "Azure and enterprise cloud"),
    "ORCL": ("NYSE common stock", "Oracle Cloud Infrastructure"),
    "BABA": ("NYSE ADS, representing eight ordinary shares", "Cloud and online marketplaces"),
}
# Alibaba’s September-quarter Form 6-K, Exhibit 99.1. Figures use the issuer’s
# USD translations. Debt sums the five borrowings and notes on pages 32–33.
BABA_USD_MILLIONS = {"revenue": 40498, "opIncome": 4343, "netIncome": 9626, "ocf": 2340,
                     "capex": 7529, "cash": 28659, "assets": 318754, "equity": 183619,
                     "debt": 3468 + 9880 + 17089 + 8099 + 1319}
NOTES_TERM_SHEET = "https://www.sec.gov/Archives/edgar/data/1018724/000110465926106322/tm2624614d4_fwp.htm"


def local_path(path):
    absolute = str(path.resolve())
    return Path("\\\\?\\" + absolute) if os.name == "nt" else Path(absolute)


def number(value):
    if value is None or value == "":
        return None
    result = float(value)
    if not math.isfinite(result):
        raise ValueError(f"Invalid numeric observation {value!r}")
    return int(result) if result.is_integer() else result


def csv_dicts(path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def numeric_fields(row, fields):
    return {key: number(row.get(label)) for key, label in fields.items()}


def accounts(folder):
    index = {company: {} for company in PEERS}
    rows = csv_dicts(folder / "NVIDIA and 30 Peers - Financial Growth QoQ YoY - Nov-2026.csv")
    for row in rows:
        period, _, field = row["Item"].partition(" / ")
        if re.fullmatch(r"(?:Annual \d{4}|Quarterly \d{4}-Q[1-4])", period):
            for company in PEERS:
                index[company].setdefault(period, {})[field] = row[company]
    return index


def amount_cells(cells):
    values = []
    negative = False
    for cell in cells:
        value = re.sub(r"[\s,]", "", cell)
        if value == "(":
            negative = True
            continue
        if value == ")":
            negative = False
            continue
        if value in {"—", "–", "-"}:
            values.append(0)
        elif re.fullmatch(r"\(?-?\d+(?:\.\d+)?\)?", value):
            values.append(number(value.strip("()")) * (-1 if negative or value.startswith("(") else 1))
    return values


def filing_tables(path):
    soup = BeautifulSoup(path.read_bytes(), "html.parser")
    for table in soup.find_all("table"):
        rows = []
        for row in table.find_all("tr"):
            cells = [" ".join(cell.stripped_strings) for cell in row.find_all(["td", "th"])]
            cells = [value for value in cells if value and value not in {"$", "%"}]
            if cells:
                rows.append(cells)
        yield rows


def extract_filing(path, date, annual):
    segments, products, earnings, cash = {}, {}, {}, {}
    for table in filing_tables(path):
        labels = [row[0] for row in table]
        cash_row = {}
        for i, cells in enumerate(table):
            label, *values = cells
            key = re.sub(r"\s*\(\d+\)$", "", label)
            if key in REVENUE_LINES or label == "AWS" and values and any(
                re.match(r"(?:Online stores|Retail products)\b", row[0]) for row in table
            ):
                figures = amount_cells(values)
                if len(figures) >= (1 if annual else 2):
                    metric = REVENUE_LINES.get(key, "aws")
                    products[metric] = figures[-1 if annual else 1]
                    if not annual and date[5:] == "09-30" and len(figures) == 4:
                        products[metric + "Ytd"] = figures[-1]
            if label in AMAZON_SEGMENTS and not values and i + 1 < len(table) and table[i + 1][0].lower() == "net sales":
                segment = AMAZON_SEGMENTS[label]
                for entry, *columns in table[i + 1:]:
                    if entry in AMAZON_SEGMENTS:
                        break
                    if re.fullmatch(r"(?i)net sales|operating (?:income(?: \(loss\))?|loss(?: \(income\))?|\(loss\) income)", entry):
                        figures = amount_cells(columns)
                        if len(figures) >= (1 if annual else 2):
                            metric = "Sales" if entry.lower() == "net sales" else "Profit"
                            segments[segment + metric] = figures[-1 if annual else 1]
                            if not annual and date[5:] == "09-30" and len(figures) == 4:
                                segments[segment + metric + "Ytd"] = figures[-1]
            if re.fullmatch(r"(?i)diluted (?:earnings|income|loss|\(loss\) income|earnings \(loss\)|income \(loss\)|net income \(loss\)|net income) per share", label) and "Net service sales" in labels:
                figures = amount_cells(values)
                if len(figures) >= (1 if annual else 2):
                    earnings["eps"] = figures[-1 if annual else 1]
            if label.startswith("Purchases of property and equipment"):
                cash_row["netCapex" if "net" in label.lower() else "grossCapex"] = amount_cells(values)
            if label.startswith(("Proceeds from property and equipment sales", "Proceeds from property and equipment incentives")):
                cash_row["proceeds"] = amount_cells(values)
            if label.startswith("Net cash provided by") and label.endswith("operating activities"):
                cash_row["operating"] = amount_cells(values)
        main_cash_statement = "OPERATING ACTIVITIES:" in labels and any(
            label.casefold().startswith(("cash, cash equivalents", "cash and cash equivalents")) for label in labels
        )
        spend = cash_row.get("netCapex")
        if spend is None and cash_row.get("grossCapex") and cash_row.get("proceeds"):
            spend = [purchase + sale for purchase, sale in zip(cash_row["grossCapex"], cash_row["proceeds"], strict=True)]
        if spend and annual and (main_cash_statement or "Free cash flow" in labels):
            cash["netCapex"] = -spend[-1]
        if spend and main_cash_statement and not annual:
            headers = table[0]
            ytd = {"03-31": "Three Months", "06-30": "Six Months", "09-30": "Nine Months"}[date[5:]]
            for column, heading in enumerate(headers):
                index = column * 2 + 1
                if index < len(spend) and heading.startswith(ytd):
                    cash["netCapexYtd"] = -spend[index]
                if index < len(spend) and heading.startswith("Three Months"):
                    cash["netCapex"] = -spend[index]
        if not annual and spend and len(spend) == 6 and len(cash_row.get("operating", [])) == 6:
            cash["issuerFcfTtm"] = cash_row["operating"][-1] + spend[-1]
    return {**earnings, **segments, **products, **cash}


def add_segment_history(raw):
    folder = raw / "NVDA/10-K, 10-Q and Equivalent Filings - Nov-2026/AMZN - Amazon"
    annual, quarters, documents = {}, {}, []
    for path in sorted(folder.glob("*.htm")):
        date, form, filed, accession = path.stem.split(" - ")
        is_annual = form == "10-K"
        target = annual if is_annual else quarters
        target[date] = extract_filing(path, date, is_annual)
        documents.append({"end": date, "form": form, "filed": filed.removeprefix("filed "),
                          "url": f"https://www.sec.gov/Archives/edgar/data/1018724/{accession}-index.htm"})
    for date, quarter in quarters.items():
        previous_month = {"06-30": "03-31", "09-30": "06-30"}.get(date[5:])
        previous = quarters.get(date[:4] + "-" + previous_month, {}) if previous_month else {}
        if "netCapex" not in quarter and "netCapexYtd" in quarter and "netCapexYtd" in previous:
            quarter["netCapex"] = quarter["netCapexYtd"] - previous["netCapexYtd"]
    for date, full in annual.items():
        september = quarters.get(date[:4] + "-09-30", {})
        if september:
            quarters[date] = {key: full[key] - september[key + "Ytd"] for key in full if key + "Ytd" in september}
    return annual, quarters, documents


def company_history(accounts_by_period, annual, quarters):
    history = {"annual": [], "quarterly": []}
    for period, row in sorted(accounts_by_period.items()):
        date = row.get("Period ending")
        if not date:
            continue
        is_annual = period.startswith("Annual")
        extra = (annual if is_annual else quarters).get(date, {})
        fields = numeric_fields(row, FINANCIAL)
        figures = {**fields, **{key: value for key, value in extra.items() if not key.endswith("Ytd")}}
        for segment in AMAZON_SEGMENTS.values():
            sales, profit = figures.get(segment + "Sales"), figures.get(segment + "Profit")
            if sales and profit is not None:
                figures[segment + "Margin"] = round(100 * profit / sales, 2)
        if figures.get("totalSales") is not None and abs(figures["revenue"] - figures["totalSales"]) > 1:
            raise ValueError(f"Segment and consolidated sales do not reconcile for {period}")
        if figures.get("awsSales") and fields["revenue"]:
            figures["awsShare"] = round(100 * figures["awsSales"] / fields["revenue"], 2)
        if fields["cash"] is not None and fields["shortInvestments"] is not None:
            figures["liquid"] = fields["cash"] + fields["shortInvestments"]
        if fields["currentAssets"] is not None and fields["currentLiabilities"]:
            figures["currentRatio"] = round(fields["currentAssets"] / fields["currentLiabilities"], 2)
        if fields["ocf"] is not None and figures.get("netCapex") is not None:
            figures["issuerFcf"] = fields["ocf"] - figures["netCapex"]
        history["annual" if is_annual else "quarterly"].append({
            "end": date, "filed": row["Filing or release date"], "url": row["Source document"],
            "label": date[:4] if is_annual else f"Q{period[-1]} {period[10:14]}", **figures,
        })
    return history


def research_history(raw):
    rows = csv_dicts(raw / "BOS Equity Research 2026-11-03/history/by-ticker/AMZN-US.csv")
    corporate_action = json.loads((raw / "Beta 2 Shares Event Study/audit/AMZN.json").read_text("utf-8"))["splits"][0]
    history = []
    for row in rows:
        if not row["price_as_of"] or row["quote_currency"] != "USD":
            continue
        price, value, pe = map(number, (row["price"], row["fair_value_or_target_price"], row["forward_pe"]))
        scale = corporate_action["factor"] if row["price_as_of"] < corporate_action["date"] else 1
        history.append({"end": row["coverage_report_date"], "quoteDate": row["price_as_of"],
                        "close": round(price / scale, 4) if price is not None else None,
                        "value": round(value / scale, 4) if value is not None else None,
                        "forwardPe": pe, "impliedEps": round(price / scale / pe, 4) if price is not None and pe else None,
                        "rating": row["bos_rating"], "page": number(row["source_page"])})
    return history


def recent_coverage(raw):
    reports = (
        ("2026-11-03", "2026-11-02", raw / "2026-11-03_equity_coverage_universe.pdf"),
        ("2026-11-13", "2026-11-12", raw / "2026-11-13_equity_coverage_universe.pdf"),
        ("2026-11-20", "2026-11-19", raw / "BOS Equity Research 2026-11-03/2026-11-20_equity_coverage_universe.pdf"),
    )
    coverage = []
    for date, quote_date, path in reports:
        page = PdfReader(path).pages[3].extract_text()
        if not re.search(rf"\b{int(quote_date[-2:])}-Nov\b", page):
            raise ValueError(f"Quote date missing from BOS coverage table {date}")
        row = re.search(r"AMZN US\s+[\d,.]+\s+(Buy|Hold|Sell)\s+USD\s+([\d.]+)\s+([\d.]+)\s+[-\d]+\s+[\d.]+\s+([\d.]+)", page)
        if not row:
            raise ValueError(f"AMZN row missing from coverage report {date}")
        rating, price, value, pe = row.groups()
        coverage.append({"end": date, "quoteDate": quote_date, "close": number(price), "value": number(value),
                         "forwardPe": number(pe), "impliedEps": round(number(price) / number(pe), 4), "rating": rating,
                         "page": 4, "url": f"https://productgroup.bankofsingapore.com/equities_research/{date}_equity_coverage_universe.pdf#page=4"})
    return coverage


def morningstar_fair_value(raw):
    folder = raw / "BOS Equity Research 2026-11-03"
    pages = [PdfReader(next(folder.glob(pattern))).pages[0].extract_text()
             for pattern in ("pdfs/AMZN*.pdf", "updated-pdfs/AMZN*.pdf")]
    values = [number(re.search(r"Fair Value Estimate\s+([\d.]+) USD", page)[1]) for page in pages]
    if values != [280, 280] or any("Fair Value as of 30 Oct 2026" not in page for page in pages):
        raise ValueError("Unexpected Morningstar fair-value reference")
    return {"value": values[0], "asOf": "2026-10-30"}


def provider_check(raw, history):
    annual = raw / "Morningstar BETA 2 2026-11-21 SGT/AMZN-US"
    quarterly = raw / "Morningstar BETA 2 Quarterly 2026-11-22 SGT"
    checks = (("Income Statement", "Total Revenue", "revenue"), ("Balance Sheet", "Total Assets", "assets"),
              ("Cash Flow", "Cash Flow from Operating Activities, Indirect", "ocf"))
    for statement, label, metric in checks:
        name = statement.lower().replace(" ", "-")
        workbook = xlrd.open_workbook(annual / (name + "_annual_as-originally-reported.xls")).sheet_by_index(0)
        with (quarterly / f"AMZN-US - {statement} - Quarterly - 2026-11-22.csv").open(encoding="utf-8-sig", newline="") as handle:
            quarterly_rows = list(csv.reader(handle))
        sheets = {"annual": [workbook.row_values(i) for i in range(workbook.nrows)], "quarterly": quarterly_rows}
        for basis, table in sheets.items():
            values = next(row[1:] for row in table[1:] if row[0].strip() == label)
            observations = dict(zip(table[0][1:], values, strict=True))
            compared = 0
            for row in history[basis]:
                actual = number(observations.get(row["label"]))
                if actual is None:
                    continue
                if row[metric] is None or abs(actual / 1_000_000 - row[metric]) > 1:
                    raise ValueError(f"Morningstar cross-check failed for {row['label']} {metric}: {actual}")
                compared += 1
            if not compared:
                raise ValueError(f"No overlapping Morningstar observations for {basis} {metric}")
    with (annual / "valuation.csv").open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.reader(handle))
    calendar = next(row for row in rows if row and row[0] == "Calendar")
    metrics = {row[0]: row[1:] for row in rows if row and row[0].startswith("Price/")}
    return [{"end": f"{year}-12-31", "trailingPe": number(metrics["Price/Earnings"][i]),
             "book": number(metrics["Price/Book"][i]), "sales": number(metrics["Price/Sales"][i])}
            for i, year in enumerate(calendar[1:]) if year.isdigit()]


def long_price_history(raw, market):
    source = json.loads((raw / "Top 110 Browser Price History - 2026-11-20.json").read_text("utf-8-sig"))
    daily = next(row["closes"] for row in source["listings"] if row["listing"] == "AMZN US")
    months = {}
    for date, price in daily:
        month = date[:7]
        if month >= market[0]["label"]:
            break
        months[month] = {"end": date, "label": month, "close": round(price, 6),
                         "traded": round(price * 20, 2)}
    event_source = json.loads((raw / "Beta 2 Shares Event Study/event-study-with-valuations.json").read_text("utf-8-sig"))
    dates = [date for date, _ in daily]
    events = []
    for row in event_source["events"]:
        first = bisect_left(dates, row["date"])
        if first == 0 or first + 4 >= len(dates):
            continue
        prior = daily[first - 1][1]
        events.append({"end": row["date"], "name": row["label"], "url": row["url"],
                       "priorDate": dates[first - 1], "firstDate": dates[first], "fifthDate": dates[first + 4],
                       "firstReturn": round(100 * (daily[first][1] / prior - 1), 4),
                       "fifthReturn": round(100 * (daily[first + 4][1] / prior - 1), 4)})
    return list(months.values()) + market, events


def peer_history(index):
    history = {"annual": {}, "quarterly": {}}
    for company, observations in index.items():
        name, symbol = company.rstrip(")").rsplit(" (", 1)
        listing, comparison = PEER_LISTINGS[symbol]
        for period, row in observations.items():
            end = row.get("Period ending")
            start = row.get("Period starting (filing date range or inferred)")
            url = row.get("Source document", "")
            if not end or not start or not url.startswith("https://"):
                continue
            annual = period.startswith("Annual ")
            mode = "annual" if annual else "quarterly"
            # Group by calendar period end and retain the issuer's actual dates.
            key = end[:4] if annual else f"{end[:4]}-Q{(int(end[5:7]) - 1) // 3 + 1}"
            figures = numeric_fields(row, {metric: FINANCIAL[metric] for metric in PEER_METRICS})
            if symbol == "BABA" and end == "2026-09-30" and not annual:
                figures.update(BABA_USD_MILLIONS)
            if symbol == "ORCL" and end == "2026-08-31" and not annual:
                # Oracle Form 10-Q Part I, Item 1, balance sheet. Excludes leases.
                figures["debt"] = 7625 + 117712
            ocf, capex = figures["ocf"], figures["capex"]
            revenue, operating = (number(row.get("Income statement / " + item + " (million in reporting currency)"))
                                  for item in ("Revenue", "Operating income"))
            entry = {"name": name, "symbol": symbol, "start": start, "end": end,
                     "filed": row.get("Filing or release date"), "url": url,
                     "listing": listing, "comparison": comparison, **figures,
                     "fcf": ocf - capex if ocf is not None and capex is not None else None,
                     "opMargin": round(100 * operating / revenue, 2) if revenue and operating is not None else None,
                     "growth": number(row.get("YoY / Revenue growth (%)"))}
            cohort = history[mode].setdefault(key, {})
            if symbol in cohort:
                raise ValueError(f"More than one filing period for {symbol} in {mode} {key}")
            cohort[symbol] = entry
    return {mode: {key: list(rows.values()) for key, rows in sorted(cohorts.items()) if "AMZN" in rows}
            for mode, cohorts in history.items()}


def peer_market(market_rows):
    prices = {company.rsplit(" (", 1)[1][:-1]: [] for company in PEERS}
    for row in market_rows:
        symbol = row["Ticker"]
        if symbol not in prices or row["Price Symbol"] != symbol or row["Price Currency"] != "USD":
            continue
        close = number(row["Split-adjusted Close"])
        if row["Close Date"] and close is not None and close > 0:
            prices[symbol].append([row["Close Date"], close])
    for symbol, rows in prices.items():
        if len(rows) != 120 or rows != sorted(rows) or len({day[:7] for day, _ in rows}) != len(rows):
            raise ValueError(f"Incomplete, unsorted or duplicate comparison prices for {symbol}")
    return prices


def peer_bos_snapshot(raw, market_rows):
    report = "2026-11-20"
    quote = "2026-11-19"
    path = raw / f"BOS Equity Research 2026-11-03/{report}_equity_coverage_universe.pdf"
    pdf = PdfReader(path)
    publisher = f"https://productgroup.bankofsingapore.com/equities_research/{path.name}"
    symbols = {company.rsplit(" (", 1)[1][:-1] for company in PEERS}
    results = []
    for row in market_rows:
        ticker = row["Ticker"]
        if ticker not in symbols or row["BOS Report Date"] != report:
            continue
        page = int(row["BOS Source Page"])
        content = pdf.pages[page - 1].extract_text()
        found = re.search(rf"\b{ticker} US\s+[\d,.]+\s+(Buy|Hold|Sell|Restricted)\s+USD"
                          r"\s+([\d.]+)\s+(Restricted|[\d.]+)\s+(?:NA|[-\d]+)\s+[\d.]+\s+([\d.]+)", content)
        if not found or row["BOS Listing"] != ticker + " US" or row["BOS Quote Date"] != quote or "19-Nov" not in content:
            raise ValueError(f"BOS peer row or quote date not verified for {ticker}")
        rating, price, value, forward_pe = found.groups()
        if (number(price), number(forward_pe)) != (number(row["BOS Price"]), number(row["BOS Consensus Forward P/E x"])):
            raise ValueError(f"BOS peer cross-check failed for {ticker}")
        results.append({"symbol": ticker, "rating": rating, "price": number(price), "page": page,
                        "value": None if value == "Restricted" else number(value), "forwardPe": number(forward_pe),
                        "url": publisher + f"#page={page}"})
    if len(results) != len(symbols) or {row["symbol"] for row in results} != symbols:
        raise ValueError("BOS comparison requires one row per listing")
    return {"end": report, "quoteDate": quote, "rows": results}


def snapshot(raw):
    folder = raw / "NVDA"
    index = accounts(folder)
    annual, quarters, filings = add_segment_history(raw)
    financial = company_history(index[AMAZON], annual, quarters)
    valuation = provider_check(raw, financial)
    market_rows = csv_dicts(folder / "NVIDIA and 30 Peers - Monthly Prices Dividends and Valuation - Nov-2026.csv")
    market = [
        {"end": row["Close Date"], "label": row["Month"], "earningsEnd": row["TTM Net Income Period End"],
         "disclosed": row["Earnings Disclosure Date"], "bookEnd": row["Book Equity Period End"],
         "bookDisclosed": row["Book Equity Disclosure Date"], "sharesDate": row["Shares Source Date"],
         "capBasis": row["Market Cap Basis"], **numeric_fields(row, MARKET)}
        for row in market_rows
        if row["Ticker"] == "AMZN" and row["Close Date"]
    ]
    credit = [{"agency": row["Agency"], "rating": row["Rating"],
               "url": NOTES_TERM_SHEET, "scope": "September 2026 sterling note issue", "evidence": "2026-09-09"}
              for row in csv_dicts(folder / "NVIDIA and 30 Peers - Three Agency Credit Checks - Nov-2026.csv")
              if row["Ticker"] == "AMZN" and row["Rating"] and row["Evidence status"] == "Public evidence found"]
    assert len(filings) == 40 and len(market) == 120
    for row in market:
        for metric, disclosed in (("trailingPe", "disclosed"), ("book", "bookDisclosed")):
            if row[metric] is not None and not (row[disclosed] and row[disclosed] <= row["end"]):
                row[metric] = None
    prices, events = long_price_history(raw, market)
    latest = financial["quarterly"][-1]
    assert (latest["revenue"], latest["awsSales"], latest["awsProfit"], latest["ads"]) == (201944, 45984, 17773, 19637)
    assert (latest["issuerFcf"], latest["issuerFcfTtm"], latest["eps"]) == (-33456, -42357, 1.89)
    # Q4 EPS is separately disclosed in the FY2025 release; annual minus YTD EPS
    # can differ because each period has its own diluted share denominator.
    financial["quarterly"][-4]["eps"] = 1.95
    return {"schema": 2, "financial": financial, "market": market, "prices": prices, "events": events,
            "bos": research_history(raw) + recent_coverage(raw), "valuation": valuation,
            "peers": peer_history(index), "peerPrices": peer_market(market_rows), "peerBos": peer_bos_snapshot(raw, market_rows),
            "credit": credit, "filings": filings, "fairValue": morningstar_fair_value(raw)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw_directory", type=Path)
    parser.add_argument("--output", type=Path, default=Path("site/data/amzn-history.json"))
    args = parser.parse_args()
    payload = snapshot(local_path(args.raw_directory))
    args.output.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
