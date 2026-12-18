"""Build a compact, date-stamped research-curve snapshot for the zero-coupon view."""
from datetime import date
from pathlib import Path
import csv
import hashlib
import io
import json
import sys
import urllib.request

SOURCE = 'https://www.federalreserve.gov/data/yield-curve-tables/feds200628.csv'
NODES = [4, 5, 9, 10, 14, 15, 19, 20, 24, 25]


def snapshot(data):
    text = data.decode('utf-8-sig')
    if 'Zero-coupon yield,Continuously Compounded,SVENYXX' not in text:
        raise ValueError('Unexpected Fed compounding convention')
    rows = []
    for row in csv.DictReader(io.StringIO(text[text.index('Date,BETA0,'):])):
        d = date.fromisoformat(row['Date'])
        if d.year < 2022 or all(row[f'SVENY{n:02d}'] == 'NA' for n in NODES):
            continue
        nodes = [float(row[f'SVENY{n:02d}']) for n in NODES]
        if not all(-5 < v < 40 for v in nodes) or rows and rows[-1][0] >= d.isoformat():
            raise ValueError(f'Unexpected quote or time order at {d}')
        rows.append([d.isoformat(), *nodes])
    if len(rows) < 500:
        raise ValueError('Short curve file')
    return {'source': SOURCE, 'sha256': hashlib.sha256(data).hexdigest(), 'nodes': NODES,
            'unit': 'SVENY, percent per year, continuous compounding', 'levels': rows[-1040:]}


if __name__ == '__main__':
    if len(sys.argv) > 1:
        raw = Path(sys.argv[1]).read_bytes()
    else:
        with urllib.request.urlopen(SOURCE, timeout=90) as response:
            raw = response.read()
    result = snapshot(raw)
    out = Path(__file__).resolve().parents[1] / 'site/data/cross-asset-zero-curve.json'
    if out.exists() and json.loads(out.read_text())['levels'][-1][0] > result['levels'][-1][0]:
        raise ValueError('Cannot replace with older observations')
    out.write_bytes((json.dumps(result, separators=(',', ':')) + '\n').encode())
    print(result['levels'][0][0], result['levels'][-1][0], len(result['levels']))
