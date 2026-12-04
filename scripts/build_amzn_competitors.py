"""Build sourced competitor snapshots for Amazon History."""

import argparse
import json
import re
from pathlib import Path

from pypdf import PdfReader

from build_amzn_history import local_path, number


SEC = "https://www.sec.gov/Archives/edgar/data/"
SOURCES = {
    "AMZN": ("1018724/000101872426000040/amzn-20260930.htm", "10-Q, Note 8"),
    "GOOGL": ("1652044/000165204426000080/googexhibit991q32026.htm", "8-K exhibit, Segment Results"),
    "MSFT": ("789019/000119312526436122/msft-ex99_1.htm", "8-K exhibit, Business Highlights"),
    "ORCL": ("1341439/000119312526389274/orcl-20260831.htm", "10-Q, Cloud and Software"),
    "BABA": ("1577552/000110465926130115/tm2630263d1_ex99-1.htm", "6-K exhibit, Segment Results"),
    "WMT": ("104169/000010416926000174/wmt-20261031.htm", "10-Q, Statements of Income"),
    "COST": ("909832/000090983226000084/costex9918-k92426.htm", "8-K exhibit, Statements of Income"),
    "SHOP": ("1594805/000159480526000068/shop-20260930.htm", "10-Q, Statements of Operations"),
    "EBAY": ("1065088/000106508826000212/ebay-20260930.htm", "10-Q, Results of Operations"),
    "META": ("1326801/000162828026066773/meta-20260930.htm", "10-Q, MD&A Revenue"),
}
COMPANIES = {
    "AMZN": ("Amazon", "Nasdaq common stock"),
    "GOOGL": ("Alphabet", "Nasdaq Class A"),
    "MSFT": ("Microsoft", "Nasdaq common stock"),
    "ORCL": ("Oracle", "NYSE common stock"),
    "BABA": ("Alibaba", "NYSE ADS, eight ordinary shares"),
    "WMT": ("Walmart", "Nasdaq common stock"),
    "COST": ("Costco", "Nasdaq common stock"),
    "SHOP": ("Shopify", "Nasdaq Class A subordinate voting shares"),
    "EBAY": ("eBay", "Nasdaq common stock"),
    "META": ("Meta", "Nasdaq Class A"),
}
BOS_PAGES = {"AMZN": 4, "GOOGL": 3, "MSFT": 12, "ORCL": 11, "BABA": 23, "WMT": 5, "COST": 5, "SHOP": 12, "META": 3}


def filing_row(symbol, line, sales, prior, reason, *, end="2026-09-30", profit=None, rmb=None, growth=None):
    path, locator = SOURCES[symbol]
    name, listing = COMPANIES[symbol]
    local_sales, local_prior = rmb or (sales, prior)
    if growth is None:
        growth = round(100 * (local_sales / local_prior - 1), 4)
    return {"symbol": symbol, "name": name, "listing": listing, "line": line, "end": end, "sales": sales,
            "priorUsd": prior, "growth": growth, "growthBasis": "CNY" if rmb else ("Reported" if prior is None else "USD"),
            "profit": profit, "reason": reason, "url": SEC + path, "locator": locator}


def filings(amazon):
    quarters = {r["end"]: r for r in amazon["financial"]["quarterly"]}
    current, prior = (quarters[d] for d in ("2026-09-30", "2025-09-30"))
    return [
        {"id": "cloud", "title": "Cloud and AI infrastructure",
         "summary": "Compare AWS with cloud infrastructure providers and broader cloud businesses.",
         "basis": "Google Cloud includes Workspace. Oracle is OCI only. Alibaba uses issuer-translated USD revenue and CNY growth. Microsoft discloses Azure growth in this release. The profit column uses operating income for the named business where it is disclosed.",
         "rows": [
             filing_row("AMZN", "AWS segment", current["awsSales"], prior["awsSales"], "Amazon’s cloud and AI infrastructure business.", profit=current["awsProfit"]),
             filing_row("GOOGL", "Google Cloud segment", 30709, 15157, "Google Cloud Platform and Workspace compete for enterprise IT workloads.", profit=11121),
             filing_row("MSFT", "Azure and other cloud services", None, None, "Azure competes with AWS for infrastructure, AI and enterprise workloads.", growth=48),
             filing_row("ORCL", "Cloud infrastructure (OCI)", 7388, 3347, "OCI competes for cloud infrastructure and AI capacity.", end="2026-08-31"),
             filing_row("BABA", "AI Cloud and Compute Services", 9094, None, "Alibaba competes for cloud and AI workloads, particularly in China.", rmb=(60973, 39914)),
         ]},
        {"id": "retail", "title": "Retail and fulfilment",
         "summary": "Compare merchandise sales with two major store and distribution networks.",
         "basis": "Amazon combines online and physical store sales. Walmart and Costco report consolidated net sales. Membership and seller-service fees sit outside these lines. Costco reports a 16-week quarter. The periods differ and the sales bars show scale without a duration adjustment.",
         "rows": [
             filing_row("AMZN", "Online and physical stores combined", current["online"] + current["physical"],
                        prior["online"] + prior["physical"], "Amazon competes through selection, delivery and physical stores."),
             filing_row("WMT", "Consolidated net sales", 186757, 177769, "Walmart combines stores, grocery, pickup and delivery.", end="2026-10-31"),
             filing_row("COST", "Consolidated net sales · 16 weeks", 93873, 84432, "Costco competes in grocery and general merchandise through its warehouse network.", end="2026-08-30"),
         ]},
        {"id": "marketplaces", "title": "Marketplaces and merchant services",
         "summary": "Compare the ways platforms earn revenue from third-party commerce.",
         "basis": "Each row measures a different way of monetising sellers. Amazon includes fulfilment fees, Shopify includes payments, eBay reports company-wide net revenues, and Alibaba includes merchant marketing and commissions. Revenue is separate from merchandise volume. Alibaba uses its reported USD translation and CNY growth.",
         "rows": [
             filing_row("AMZN", "Third-party seller services", current["sellers"], prior["sellers"], "Amazon earns fees from sellers and offers fulfilment services."),
             filing_row("BABA", "China E-commerce customer management", 11191, None, "Taobao and Tmall monetise merchants through marketing and other seller services.", rmb=(75033, 78855)),
             filing_row("SHOP", "Merchant solutions", 2906, 2145, "Shopify helps merchants sell directly and monetises payments and services."),
             filing_row("EBAY", "Consolidated net revenues", 3206, 2820, "eBay provides a marketplace comparison focused on third-party commerce."),
         ]},
        {"id": "ads", "title": "Advertising",
         "summary": "Compare Amazon’s retail media business with search, video and social advertising platforms.",
         "basis": "The rows show reported advertising sales across different channels. Platform-wide operating profit has a broader scope than these advertising revenue lines.",
         "rows": [
             filing_row("AMZN", "Advertising services", current["ads"], prior["ads"], "Amazon sells ads close to the shopping decision."),
             filing_row("GOOGL", "Google advertising", 82012, 74182, "Google competes for search, video and display budgets."),
             filing_row("META", "Advertising revenue", 63061, 50082, "Meta competes for performance and brand advertising across its apps."),
         ]},
    ]


def coverage(raw):
    report = "2026-11-20_equity_coverage_universe.pdf"
    doc = PdfReader(raw / "BOS Equity Research 2026-11-03" / report)
    pages = {p: doc.pages[p - 1].extract_text() for p in set(BOS_PAGES.values())}
    quotes = {}
    for ticker, page in BOS_PAGES.items():
        body = pages[page]
        match = re.search(rf"\b{ticker} US\s+[\d,.]+\s+(Buy|Hold|Sell|Restricted)\s+USD"
                          r"\s+([\d,.]+)\s+(Restricted|[\d,.]+)\s+(?:NA|[-\d]+)\s+[\d.]+\s+([\d.]+)", body)
        if not match or "19-Nov" not in body:
            raise ValueError(f"Missing exact USD quote for {ticker} on BOS page {page}")
        rating, price, fair, pe = match.groups()
        quotes[ticker] = {"rating": rating, "price": number(price.replace(",", "")), "fair": number(fair.replace(",", "")) if fair != "Restricted" else None,
                          "pe": number(pe), "url": f"https://productgroup.bankofsingapore.com/equities_research/{report}#page={page}", "page": page}
    return {"report": "2026-11-20", "quoteDate": "2026-11-19", "quotes": quotes}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw_directory", type=Path)
    args = parser.parse_args()
    snapshot = json.loads(Path("site/data/amzn-history.json").read_bytes())
    result = {"schema": 1, "groups": filings(snapshot), "bos": coverage(local_path(args.raw_directory))}
    Path("site/data/amzn-competitors.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
