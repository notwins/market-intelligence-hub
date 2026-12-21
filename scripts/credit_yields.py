"""Read only the selected issue facts. Never publish source documents."""

import datetime as dt
import importlib.util
import json
import re
import subprocess
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from collections import defaultdict

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "site/data"
OUT = DATA / "credit-yields.json"
BOS = "https://productgroup.bankofsingapore.com/fixed_income_research/Daily_Price/"
MAS = "https://eservices.mas.gov.sg/statistics/fdanet/"
WSJ = "https://www.wsj.com/market-data/bonds/treasuries"
SGT = dt.timezone(dt.timedelta(hours=8))
# Exact obligors, with group equity identifiers for navigation.
NAMES = {
    "AAPL": "Apple Inc",
    "GOOG": "Alphabet Inc",
    "MSFT": "Microsoft Corp",
    "AMZN": "Amazon.com Inc",
    "2222.SR": "Saudi Arabian Oil Co",
    "JNJ": "Johnson & Johnson",
    "XOM": "ExxonMobil Holdings Corp",
    "TCEHY": "Tencent Holdings Ltd",
    "KO": "Coca-Cola Co/The",
    "BABA": "Alibaba Group Holding Ltd",
    "BHP": "BHP Group Ltd",
    "RELIANCE.NS": "Reliance Industries Ltd",
    "PFE": "Pfizer Inc",
    "0883.HK": "CNOOC Ltd",
    "BP": "BP PLC",
    "1299.HK": "AIA Group Ltd",
    "PBR": "Petroleo Brasileiro SA - Petrobras",
    "WDS": "Woodside Energy Group Ltd",
    "VOD": "Vodafone Group PLC",
    "ALV.DE": "Allianz SE",
    "JPM": "JPMorgan Chase & Co",
    "BAC": "Bank of America Corp",
    "C": "Citigroup Inc",
    "GS": "Goldman Sachs Group Inc/The",
    "MS": "Morgan Stanley",
    "HSBC": "HSBC Holdings PLC",
    "BNP.PA": "BNP Paribas SA",
    "STAN.L": "Standard Chartered PLC",
    "BARC.L": "Barclays PLC",
    "ING": "ING Groep NV",
    "ACA.PA": "Credit Agricole SA",
    "U11.SI": "United Overseas Bank Ltd",
    "C38U.SI": "CapitaLand Integrated Commercial Trust",
    "A17U.SI": "CapitaLand Ascendas REIT",
    "N2IU.SI": "Mapletree Pan Asia Commercial Trust",
    "ME8U.SI": "Mapletree Industrial Trust",
    "K71U.SI": "Keppel REIT",
    "BUOU.SI": "Frasers Logistics & Commercial Trust",
    "J69U.SI": "Frasers Centrepoint Trust",
    "M44U.SI": "Mapletree Logistics Trust",
}
GROUPS = {
    "USD": [
        ("Large companies", list(NAMES)[:10]),
        ("Other companies", list(NAMES)[10:20]),
        ("Banks", list(NAMES)[20:25]),
        ("Bank perpetuals", list(NAMES)[25:30]),
    ],
    "SGD": [
        ("Banks", "HSBC BNP.PA ACA.PA STAN.L MS".split()),
        ("REITs", "C38U.SI A17U.SI N2IU.SI ME8U.SI K71U.SI BUOU.SI J69U.SI".split()),
        (
            "Perpetuals",
            "U11.SI HSBC BNP.PA BARC.L STAN.L A17U.SI ME8U.SI M44U.SI".split(),
        ),
    ],
}
FREQ = {"Annual": 1, "S/A": 2, "Qtrly": 4}

# Exact obligors on the FCY list. Retain the legal issuer for the issue chart.
COMPARISON_ISSUERS = {
    **{NAMES[t]: t for t in "AAPL GOOG MSFT AMZN 2222.SR JNJ XOM TCEHY JPM".split()},
    "NVIDIA Corp": "NVDA",
    "Taiwan Semiconductor Manufacturing Co Ltd": "TSM",
    "Space Exploration Technologies Corp": "SPCX",
    "Meta Platforms Inc": "META",
    "Broadcom Inc": "AVGO",
    "Tesla Inc": "TSLA",
    "Berkshire Hathaway Inc": "BRK-B",
    "Eli Lilly & Co": "LLY",
    "Walmart Inc": "WMT",
    "Samsung Electronics Co Ltd": "005930.KS",
    "Visa Inc": "V",
    "Micron Technology Inc": "MU",
    "Exxon Mobil Corp": "XOM",
    "Advanced Micro Devices Inc": "AMD",
    "SK Hynix Inc": "000660.KS",
    "Mastercard Inc": "MA",
    "ASML Holding NV": "ASML",
    "AbbVie Inc": "ABBV",
    "Costco Wholesale Corp": "COST",
    "China Construction Bank Corp": "601939.SS",
    "ChangXin Memory Technologies Inc": "688825.SS",
    "Chevron Corp": "CVX",
}
COMPARISON_CURRENCIES = set("AUD CAD CHF CNY EUR GBP HKD IDR JPY NZD PHP SGD THB TRY USD".split())
FREQUENCY_COLUMN = re.compile(r" (S/A|Annual|Qtrly|#N/A Field) ")


def read(url):
    req = urllib.request.Request(
        url, headers={"User-Agent": "MarketIntelligenceHub/1.0"}
    )
    with urllib.request.urlopen(req, timeout=35) as res:
        raw = res.read(16000001)
        if len(raw) > 16000000 or res.url != url:
            raise ValueError("unexpected response")
        return raw


def valid_isin(s):
    if not re.fullmatch("[A-Z]{2}[A-Z0-9]{9}[0-9]", s):
        return False
    digits = "".join(str(int(c, 36)) for c in s)[::-1]
    return (
        sum(sum(map(int, str(int(c) * (1 + i % 2)))) for i, c in enumerate(digits)) % 10
        == 0
    )


def iso(s, fmt):
    return dt.datetime.strptime(s, fmt).date().isoformat()


def bond(ticker, isin, coupon, end, price, yield_pct, freq=2, call=None, code=None):
    if not (
        valid_isin(isin)
        and 0 <= coupon <= 100
        and 0 < price < 1000
        and -10 < yield_pct < 100
    ):
        raise ValueError("invalid issue or quote")
    return dict(
        ticker=ticker,
        isin=isin,
        coupon=coupon,
        end=end,
        price=price,
        rate=yield_pct,
        freq=freq,
        call=call,
        code=code,
    )


def parse_bos(text, day, local, company_bonds=None):
    first = " ".join(text[:6000].split())
    if not re.search(
        r"(?<!\d)0?" + day.strftime("%d %b %Y").lstrip("0") + r"\b", first
    ) or not all(
        x in first
        for x in [
            "ISIN",
            "Bid Ask YTM YTC",
            "OCBC Credit Research List" if local else "Fixed Income Coverage Universe",
        ]
    ):
        raise ValueError("BOS date or columns changed")
    master = (
        {
            x["isin"]
            for x in json.loads((DATA / "master-v3.json").read_text())["records"]
            if x["currency"] == "SGD"
        }
        if local
        else set()
    )
    rows = {"USD": {}, "SGD": {}}
    lines = text.splitlines()
    for i, line in enumerate(lines):
        line = " ".join(line.split())
        match = re.search(r"\b([A-Z]{2}[A-Z0-9]{9}\d) (.+)", line)
        if not match:
            continue
        isin, rest = match.groups()
        # On some FCY pages a neighbouring wrapped column pushes the frequency
        # and the rest of the issue onto the next line.
        if not local and rest.endswith(" Not") and i + 1 < len(lines):
            continuation = " ".join(lines[i + 1].split())
            if FREQUENCY_COLUMN.match(" " + continuation):
                rest = rest[:-4] + " " + continuation
        if local:
            if isin not in master or not rest.startswith("Singapore "):
                continue
            rest = rest[10:]
        else:
            if " (click for report) " not in rest:
                continue
            issuer, rest = rest.split(" (click for report) ", 1)
        try:
            left, frequency, right = FREQUENCY_COLUMN.split(rest)
            name, r1, r2, coupon = left.rsplit(" ", 3) if local else ("", *left.split())
            ticker = next(
                (
                    k
                    for k, n in NAMES.items()
                    if (name == n if local else issuer.endswith(" " + n))
                ),
                None,
            )
            legal_issuer, company_ticker = next(
                (
                    (issuer[-len(legal):], symbol)
                    for legal, symbol in COMPARISON_ISSUERS.items()
                    if company_bonds is not None and not local and issuer.casefold().endswith(" " + legal.casefold())
                ),
                (None, None),
            )
            if not (ticker or company_ticker):
                continue
            parts = right.split()
            date = parts.pop(0)
            perp = date == "Perpetual"
            if not local:
                parts.pop(0)  # remaining years
            call, bid, ask, ytm, ytc, duration = parts[:6]
            ccy = "SGD" if local else parts[6]
            in_grid = frequency in FREQ and ccy in GROUPS and any(
                ticker in symbols and ("perpetual" in title.lower()) == perp
                for title, symbols in GROUPS[ccy]
            )
            in_comparison = company_ticker and ccy in COMPARISON_CURRENCIES
            if not (in_grid or in_comparison):
                continue
            fmt = "%d-%b-%y" if local else "%d/%m/%Y"
            call = None if call == "-" else iso(call, fmt)
            end = call if perp else iso(date, fmt)
            if not end or end <= day.isoformat() or float(bid) > float(ask):
                continue
            issue = bond(
                ticker or company_ticker,
                isin,
                float(coupon),
                end,
                float(ask),
                float(ytc if perp else ytm),
                FREQ.get(frequency),
                call,
            )
            issue["perp"] = perp
        except (ValueError, IndexError):
            continue
        if in_grid:
            if isin in rows[ccy] and rows[ccy][isin] != issue:
                raise ValueError("conflicting issue")
            rows[ccy][isin] = issue
        if in_comparison:
            item = dict(issue, ticker=company_ticker, issuer=legal_issuer, currency=ccy)
            if isin in company_bonds and company_bonds[isin] != item:
                raise ValueError("conflicting company bond")
            company_bonds[isin] = item
    return {k: list(v.values()) for k, v in rows.items()}


def bos(day):
    for _ in range(6):
        if day.weekday() < 5:
            suffix = day.strftime("-%d_%b_%Y.pdf")
            urls = [BOS + p + suffix for p in ("Bond_List", "BOS-OCBC%20bond%20list")]
            try:
                parts = []
                company_bonds = {}
                previous = day - dt.timedelta(days=1)
                while previous.weekday() >= 5:
                    previous -= dt.timedelta(days=1)
                price_dates = []
                for i, url in enumerate(urls):
                    pdf = read(url)
                    if not pdf.startswith(b"%PDF"):
                        raise ValueError("not PDF")
                    text = subprocess.run(
                        ["pdftotext", "-layout", "-", "-"],
                        input=pdf,
                        capture_output=True,
                        timeout=50,
                        check=True,
                    ).stdout.decode()
                    prior_close = "previous business day closing price" in " ".join(text[:10000].lower().split())
                    price_dates.append(previous.isoformat() if prior_close else None)
                    parts.append(parse_bos(text, day, i == 1, company_bonds if i == 0 else None))
                out = {}
                for c, groups in GROUPS.items():
                    rows = parts[0][c] + parts[1][c]
                    if not all(
                        any(
                            b["ticker"] == t and b["perp"] == ("perpetual" in g.lower())
                            for b in rows
                        )
                        for g, ts in groups
                        for t in ts
                    ):
                        raise ValueError("missing issuer group " + c)
                    out[c] = dict(
                        date=day.isoformat(),
                        priceDate=price_dates[0] if c == "USD" or price_dates[0] == price_dates[1] else None,
                        urls=urls[:1] if c == "USD" else urls,
                        rows=rows,
                    )
                if not company_bonds:
                    raise ValueError("missing FCY company bonds")
                out["FCY"] = dict(date=day.isoformat(), priceDate=price_dates[0], urls=urls[:1],
                                  rows=sorted(company_bonds.values(), key=lambda b: (b["ticker"], b["currency"], b["end"], b["isin"])))
                return out
            except urllib.error.HTTPError as e:
                if e.code not in (404, 410):
                    raise
            except ValueError as e:
                print(day, e)
        day -= dt.timedelta(days=1)
    raise ValueError("no complete BOS edition")


def mas(day):
    urls = [MAS + "BondPricesAndYields.aspx"] + [
        MAS + "BondOriginalMaturities.aspx?type=" + t
        for t in ("N5", "NX", "NY", "NZ", "NANBNC")
    ]
    with ThreadPoolExecutor(4) as pool:
        catalog, *tables = [x.decode() for x in pool.map(read, urls)]
    ids = dict(
        re.findall(
            r'class="issue-code"><b>(\w+)</b></td><td class="isin-code">(\w+)</td>',
            catalog,
        )
    )
    dates = set()
    rows = []
    for table in tables:
        terms = re.findall(
            r'class="orig-maturity" colspan="2"><b>(\w+)</b><br/>([\d.]+)%<br/>(\d+ \w+ \d{4})',
            table,
        )
        terms = list(dict.fromkeys(terms))
        data = re.findall(
            r'<td>(\d+ \w{3} \d{4})</td>((?:<td nowrap="nowrap">[^<]*</td>)+)', table
        )
        date, values = max(
            (iso(d, "%d %b %Y"), re.findall(">([^<]*)</td>", v)) for d, v in data
        )
        dates.add(date)
        if (
            '<th class="yield">Yield</th><th class="price">Price</th>' not in table
            or len(values) != 2 * len(terms)
            or date > day.isoformat()
        ):
            raise ValueError("MAS header or date")
        for i, (code, coupon, end) in enumerate(terms):
            maturity = iso(end, "%d %b %Y")
            if maturity > day.isoformat():
                rows.append(
                    bond(
                        "SIGB",
                        ids[code],
                        float(coupon),
                        maturity,
                        float(values[2 * i + 1]),
                        float(values[2 * i]),
                        code=code,
                    )
                )
    if len(dates) != 1 or len(rows) < 20:
        raise ValueError("MAS incomplete")
    return {"SIGB": dict(date=dates.pop(), urls=urls, rows=rows)}


def treasuries(day):
    spec = importlib.util.spec_from_file_location(
        "watch", next((ROOT / "scripts").glob("Bond Prices - Type Script*.py"))
    )
    watch = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(watch)
    terms = defaultdict(list)
    for isin, kind, coupon, start, end, months in json.loads(
        (DATA / "treasury-catalogue.json").read_text()
    )["instruments"]:
        if end > day.isoformat():
            terms[coupon, end].append(isin)
    quotes = defaultdict(dict)

    def add(d, c, m, p, y):
        ids = terms[c, m]
        if d <= day.isoformat() and len(ids) == 1:
            quotes[d][ids[0]] = bond("UST", ids[0], c, m, p, y)

    now = dt.datetime.now(SGT)
    try:
        date, table = watch.parse_wsj(watch.fetch(WSJ), now)
        for q in table:
            try:
                end = iso(q["maturityDate"], "%m/%d/%Y")
                price = watch.treasury_price(q["ask"])
                if price >= watch.treasury_price(q["bid"]):
                    add(date, float(q["coupon"]), end, price, float(q["askYield"]))
            except (ValueError, TypeError, KeyError):
                continue
        if len(quotes[date]) >= 100:
            return {
                "UST": dict(
                    date=date,
                    urls=[WSJ],
                    rows=list(quotes[date].values()),
                    coverage="Full table matches",
                )
            }
        quotes.clear()
    except Exception as e:
        print("WSJ live table unavailable", type(e).__name__)
    saved = json.loads(next(DATA.glob("Bond Prices*.json")).read_text())
    for b in saved["instruments"]:
        q = saved["latest"].get(b["isin"])
        if (
            q
            and q["source"] == "WSJ"
            and b["isin"] in terms[b["coupon"], b["maturity"]]
        ):
            add(q["date"], b["coupon"], b["maturity"], q["ask"], q["yield_pct"])
    for q in json.loads((DATA / "wsj-treasury-dashboard.json").read_text())["quotes"]:
        if "ask_price" in q:
            add(
                q["quote_date"],
                q["coupon_percent"],
                q["maturity"],
                q["ask_price"],
                q["asked_yield_percent"],
            )
    date = max(d for d in quotes if len(quotes[d]) >= 15)
    return {
        "UST": dict(
            date=date,
            urls=[WSJ],
            rows=list(quotes[date].values()),
            coverage="Saved WSJ shortlist",
        )
    }


def refresh():
    now = dt.datetime.now(SGT)
    previous = json.loads(OUT.read_text()) if OUT.exists() else {}
    feeds = previous.get("feeds", {})
    company_bonds = previous.get("companyBonds")
    with ThreadPoolExecutor(3) as pool:
        jobs = {
            pool.submit(fn, now.date()): keys
            for fn, keys in [
                (bos, ["USD", "SGD"]),
                (mas, ["SIGB"]),
                (treasuries, ["UST"]),
            ]
        }
        for job, keys in jobs.items():
            try:
                result = job.result()
                for k in keys:
                    new = result[k]
                    old = feeds.get(k)
                    if len({b["isin"] for b in new["rows"]}) != len(new["rows"]) or (
                        old
                        and (
                            new["date"] < old["date"]
                            or (
                                new["date"] == old["date"]
                                and len(new["rows"]) < len(old["rows"])
                            )
                            or (
                                k != "UST" and len(new["rows"]) < len(old["rows"]) * 0.8
                            )
                        )
                    ):
                        raise ValueError("duplicate, regression or incomplete feed")
                if "FCY" in result:
                    latest = result.pop("FCY")
                    if company_bonds and (
                        latest["date"] < company_bonds["date"]
                        or len(latest["rows"]) < len(company_bonds["rows"]) * 0.8
                    ):
                        raise ValueError("incomplete FCY company feed")
                    company_bonds = latest
                feeds.update(result)
            except Exception as e:
                print(keys, type(e).__name__, str(e)[:120])
                for k in keys:
                    if k not in feeds:
                        raise
                    feeds[k]["retained"] = True
                if "USD" in keys and company_bonds:
                    company_bonds["retained"] = True
    result = dict(
        checked=now.isoformat(timespec="seconds"),
        groups=GROUPS,
        names=NAMES,
        feeds=feeds,
    )
    if company_bonds:
        result["companyBonds"] = company_bonds
        # Keep one dated predecessor for a same-session spread when the
        # government source is still on the preceding set of closes.
        earlier = previous.get("companyBonds")
        prior = previous.get("priorBonds")
        if earlier and earlier["date"] < company_bonds["date"]:
            prior = dict(companyBonds=earlier, feeds={c: previous["feeds"][c] for c in ("USD", "SGD")})
        if prior and (dt.date.fromisoformat(company_bonds["date"]) -
                      dt.date.fromisoformat(prior["companyBonds"]["date"])).days in range(1, 8):
            result["priorBonds"] = prior
    OUT.write_text(json.dumps(result, separators=(",", ":")) + "\n")
    for key, f in feeds.items():
        print(
            key,
            f["date"],
            len(f["rows"]),
            f.get("coverage", ""),
            f.get("retained", False),
        )


if __name__ == "__main__":
    refresh()
