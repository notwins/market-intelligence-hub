"""Render the four daily SN and SI pricing PDFs to a private output directory."""

import argparse
from base64 import b64decode
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
from urllib.request import urlopen

from pypdf import PdfReader

SITE = "https://notwins.github.io/market-intelligence-hub/"
PRICES = "https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/"
DESIGNS = ("swiss-grid", "private-bank", "decision-brief", "mobile-ledger")
NODE = r"""
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL,fileURLToPath} = require('node:url');
const {site,tables,snapshot,styles,...inputs} = JSON.parse(fs.readFileSync(0,'utf8'));
const tool = name => path.join(site,'tools',name+'.js');
global.document = {currentScript:{src:pathToFileURL(tool('accumulator-full-pack-themes')).href}};
// The renderer uses its own installed font assets in the pinned checkout.
global.fetch = async url => {
  const fontDir = path.join(site,'assets','nvda-report');
  const file = fileURLToPath(url);
  if (path.dirname(file) !== fontDir) throw Error('Unexpected asset path');
  return new Response(fs.readFileSync(file));
};
global.AccumulatorFullPackThemes = require(tool('accumulator-full-pack-themes'));
const {jsPDF} = require(path.join(site,'vendor','jspdf-4.2.0.umd.min.js'));
const pricing = require(tool('accumulator-3d-pricing'));
const {render} = require(tool('accumulator-3d-pdf'));
const sources = pricing.pricingSources(tables,snapshot);
const counts = Object.fromEntries(sources.map(source=>[source.id,source.rows.filter(row=>row.cents!==null).length]));
Promise.all(styles.map(async style=>{
  const {filename,bytes,pages} = await render({...inputs,jsPDF,pricing,sources},style);
  return {filename,pages,pdf:Buffer.from(bytes).toString('base64')};
})).then(reports=>process.stdout.write(JSON.stringify({counts,reports}))).catch(error=>{
  console.error(error.message);
  process.exitCode=1;
});
"""


def read(url, limit=12_000_000):
    with urlopen(url, timeout=30) as response:
        blob = response.read(limit+1)
    if not blob or len(blob)>limit:
        raise ValueError("Missing or oversized input")
    return blob


def market_file(ref):
    path = ref["path"]
    if not re.fullmatch(r"[-\w/.]+", path, re.ASCII) or ".." in path or path.startswith("/"):
        raise ValueError("Invalid market file path")
    blob = read(PRICES+path)
    if sha256(blob).hexdigest()!=ref["sha256"]:
        raise ValueError("Market file digest differs from the manifest")
    return json.loads(blob)


def close_for(edition):
    manifest = json.loads(read(PRICES+"manifest.json"))
    if (manifest.get("public_display_approved") is not True
            or not manifest.get("public_display_basis")
            or manifest.get("schema_version")!=1 or manifest.get("mode")!="daily_close"):
        raise ValueError("Unapproved or unsupported closing-price feed")
    instrument, = [item for item in market_file(manifest["register"])["instruments"]
                   if item["ticker"]=="NVDA" and item["currency"]=="USD"]
    quote = market_file(manifest["latest"])["quotes"][instrument["id"]]
    as_of = date.fromisoformat(quote["date"])
    spot = Decimal(str(quote["close"])).quantize(Decimal(".01"),rounding=ROUND_HALF_UP)
    # At the 09:00 Singapore cutoff the US local close is from an earlier date.
    if not (0<spot<=100000 and as_of<edition):
        raise ValueError("NVDA close is ineligible for the morning edition")
    return float(spot), as_of.isoformat()


def quote_tables(edition):
    source = read(SITE+"tools/accumulator-quotes.js",200_000).decode("utf-8")
    parts = source.split("window.AccumulatorQuotes =",1)
    if len(parts)!=2:
        raise ValueError("Missing desk quotes")
    tables = json.loads(parts[1].strip().removesuffix(";"))
    if sorted(t["id"] for t in tables)!=["si","sn"] or any(date.fromisoformat(t["asOf"])>edition for t in tables):
        raise ValueError("Incomplete or future desk grids")
    return tables


def spread_snapshot(site, edition):
    source = (site / "tools" / "accumulator-spread-quotes.js").read_text(encoding="utf-8")
    snapshot = json.loads(source.split("window.AccumulatorSpreadQuotes =", 1)[1].strip().removesuffix(";"))
    if date.fromisoformat(snapshot["asOf"]) > edition:
        raise ValueError("Spread quote date is after the PDF edition")
    if snapshot.get("snDesk200") and date.fromisoformat(snapshot["snDesk200"]["asOf"]) > edition:
        snapshot.pop("snDesk200")
    return snapshot


def display_day(iso):
    stamp = date.fromisoformat(iso)
    return f"{stamp.day} {stamp.strftime('%b %Y')}"


def verify(report, counts, payload, name):
    if report["filename"]!=name:
        raise ValueError("Unexpected attachment name")
    blob = b64decode(report["pdf"],validate=True)
    pdf = PdfReader(BytesIO(blob))
    pages = report["pages"]
    sources = ["sn", "si", "sn-300", "si-300", "sn-200", "si-200", "sn-100", "si-100"]
    if not (0<len(blob)<3_000_000 and len(pdf.pages)==len(pdf.outline)==len(pages)>=2+len(sources)):
        raise ValueError("Invalid PDF size, page count or bookmarks")
    if list(counts) != sources or min(counts.values()) < 1:
        raise ValueError("Incomplete SN or SI pricing coverage")
    desk_dates = {item["id"]: display_day(item["asOf"]) for item in payload["tables"]}
    spread_date = display_day(payload["snapshot"]["asOf"])
    sn_200 = payload["snapshot"].get("snDesk200")
    sn_300 = next(item for item in payload["tables"] if item["id"] == "sn")
    spot = Decimal(str(payload["spot"])).quantize(Decimal(".01"),rounding=ROUND_HALF_UP)
    totals = dict.fromkeys(sources, 0)
    last = -1
    for i, (page,meta) in enumerate(zip(pdf.pages,pages)):
        text = " ".join(page.extract_text().split())
        title = " ".join(meta["title"].split())
        source_id = meta["sourceId"]
        if title not in text or payload["edition"] not in text:
            raise ValueError(f"Missing heading or edition date on page {i+1}")
        if i<2:
            headings = ["Desk", "300 bps", "200 bps", "100 bps"]
            if i == 0 and sn_300.get("upfrontBps"):
                headings[0] = f'Desk {sn_300["upfrontBps"]}'
            if i == 0 and sn_200:
                headings[1:3] = ["200 bps", "300 bps"]
            if (source_id != sources[i] or title != source_id.upper()+" | Strike summary"
                    or desk_dates[source_id] not in text or spread_date not in text
                    or text.count(" ".join(headings)) != 3):
                raise ValueError("Incomplete SN or SI strike summary")
            summary = text.split("TENOR",1)[1].split("The spread columns",1)[0]
            if re.findall(r"\b\d+(?:\.\d+)?%",summary)!=meta["values"]:
                raise ValueError("Strike summary cells do not reconcile")
        else:
            section = sources.index(source_id)
            product, _, spread = source_id.partition("-")
            label = product.upper() + (f" {spread} bps" if spread else " desk")
            quote_date = spread_date if spread else desk_dates[product]
            if source_id == "sn-200" and sn_200:
                quote_date = display_day(sn_200["asOf"])
            if section < last or not title.startswith(label+" | Pricing & sizing") or quote_date not in text:
                raise ValueError("Incorrect pricing section or quote date")
            last = section
            if (f"NVDA ${spot:,.2f}" not in text or "Close "+display_day(payload["closeDate"]) not in text
                    or "Target $300,000" not in text):
                raise ValueError("Missing NVDA close or sizing amount")
            for row in meta["values"]:
                if len(row)!=12 or " ".join(row) not in text:
                    raise ValueError(f"Missing pricing or sizing cell on page {i+1}")
            totals[source_id]+=len(meta["values"])
    if totals!=counts:
        raise ValueError("Pricing rows do not reconcile to the quote grids")
    return blob


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--edition", type=date.fromisoformat, required=True, help="scheduled 09:00 SGT edition date")
    parser.add_argument("--out-dir", type=Path, required=True)
    args = parser.parse_args()
    site = Path(__file__).resolve().parents[1]/"site"
    spot, as_of = close_for(args.edition)
    edition = args.edition.isoformat()
    payload = dict(site=str(site),tables=quote_tables(args.edition),snapshot=spread_snapshot(site, args.edition),styles=DESIGNS,
                   spot=spot,target=300000,closeDate=as_of,edition=edition)
    done = subprocess.run(["node","-e",NODE],input=json.dumps(payload),text=True,
                          capture_output=True,check=True,timeout=60)
    result = json.loads(done.stdout)
    reports = result["reports"]
    if len(reports)!=len(DESIGNS):
        raise ValueError("Missing pricing design")
    verified = []
    for style, report in zip(DESIGNS,reports):
        name = f"nvda {edition} pricing {style}.pdf"
        blob = verify(report,result["counts"],payload,name)
        verified.append((name,blob,len(report["pages"])))
    args.out_dir.mkdir(parents=True,exist_ok=True)
    for name,blob,pages in verified:
        out = args.out_dir/name
        pending = out.with_suffix(".pdf.tmp")
        pending.write_bytes(blob)
        pending.replace(out)
        print(f"{name} | {pages} pages | {len(blob):,} bytes | close {as_of} | USD {spot:.2f}")


if __name__=="__main__":
    main()
