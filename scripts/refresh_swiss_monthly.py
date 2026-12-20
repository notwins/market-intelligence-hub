"""Publish completed months only, retrying delayed Swiss releases on subsequent daily runs."""
from datetime import datetime, timedelta, timezone
import hashlib
import json
from html.parser import HTMLParser
from pathlib import Path
import tempfile
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

from import_swiss_yields import collect, write_exports, FFA, SNB
from update_fed_history import atomic_json, read_json, DATA

BASE = 'swiss-government-yields'
STATUS = BASE+'-status.json'


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        if tag != 'a':
            return
        attr = dict(attrs)
        url = urljoin(FFA, attr.get('href') or '')
        parts = urlsplit(url)
        if parts.scheme == 'https' and parts.netloc in {'www.efv.admin.ch','backend.efv.admin.ch'} and (
                parts.path.lower().endswith('/resultate-gmbf.xlsx') or
                (attr.get('download') or '').lower() == 'resultate-gmbf.xlsx'):
            self.urls.append(url)


def get(url):
    req = Request(url, headers={'User-Agent':'MarketIntel/1.0 (+https://notwins.github.io/market-intelligence-hub/)'})
    with urlopen(req, timeout=55) as r:
        data = r.read(20_000_001)
    if len(data) > 20_000_000 or not data:
        raise ValueError('Invalid Swiss download size')
    return data


def combined(old, candidate, through):
    if candidate['through'] > through:
        raise ValueError('Open Swiss month')
    if not old:
        return candidate
    if candidate['through'] < old['through']:
        raise ValueError('Older SNB release')
    rows = {r['month']: r for r in old['rows']}
    for row in candidate['rows']:
        month = row['month']
        if rows.get(month,{}).get('6M') is not None and row['6M'] is None:
            raise ValueError('Lost 6M auction for '+month)
        for tenor in ['3M','6M']:
            if rows.get(month,{}).get(tenor+'Date','') > row.get(tenor+'Date',''):
                raise ValueError('Regressed '+tenor+' auction date for '+month)
        rows[month] = row
    ordered = sorted(rows)
    for a,b in zip(ordered, ordered[1:]):
        if (datetime.fromisoformat(a+'-01')+timedelta(days=32)).strftime('%Y-%m') != b:
            raise ValueError('Month missing between Swiss releases')
    return {**candidate, 'from':ordered[0], 'rows':[rows[m] for m in ordered]}


def refresh(root=DATA, now=None, fetch=get, force=False):
    root = Path(root)
    root.mkdir(exist_ok=True,parents=True)
    now = now or datetime.now(timezone.utc)
    stamp = now.isoformat()
    through = (now.date().replace(day=1)-timedelta(days=1)).isoformat()[:7]
    previous = read_json(root / STATUS,{})
    old = read_json(root / (BASE+'.json'))
    if not force and old and old['through'] == previous.get('through') == through and previous.get('status') == 'ok':
        return previous
    status = {**previous,'last_attempt':stamp, 'target_month':through,
              'schedule':'Monthly, after month-end. Daily retries until the release is available.'}
    try:
        with tempfile.TemporaryDirectory(dir=root.parent) as temp:
            temp = Path(temp)
            links = Links()
            links.feed(fetch(FFA).decode('utf-8'))
            if not links.urls:
                raise ValueError('Swiss Confederation bill workbook not found')
            url = links.urls[0]
            month_data, bills = fetch(SNB+'?fromDate=2016-12'), fetch(url)
            (temp/'monthly.csv').write_bytes(month_data)
            (temp/'auctions.xlsx').write_bytes(bills)
            candidate = collect(temp/'monthly.csv', temp/'auctions.xlsx', through)
            result = combined(old, candidate, through)
            write_exports(result, temp/BASE)
            checked = read_json(temp/(BASE+'.json'))
            if checked != result:
                raise ValueError('Swiss export readback failure')
            for ext in ['.csv','.json']:
                (temp/(BASE+ext)).replace(root/(BASE+ext))
            status.update(status='ok' if result['through']==through else 'awaiting_release',
                          last_success=stamp, through=result['through'], months=len(result['rows']),
                          snb_sha256=hashlib.sha256(month_data).hexdigest(),
                          auction_url=url, auction_sha256=hashlib.sha256(bills).hexdigest())
            status.pop('error',None)
            atomic_json(root / STATUS, status)
            return status
    except Exception as error:
        atomic_json(root / STATUS, {**status,'status':'failed','error':type(error).__name__})
        raise


if __name__ == '__main__':
    print(json.dumps(refresh()))
