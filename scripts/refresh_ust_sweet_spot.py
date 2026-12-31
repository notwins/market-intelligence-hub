"""Refresh a complete, dated 10–20 year nominal UST screen. Python 3.10+."""
import argparse
import calendar
import datetime as dt
import importlib.util
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = Path('site/data/ust-sweet-spot.json')
NY = ZoneInfo('America/New_York')
DAY = dt.timedelta(days=1)
date = dt.date.fromisoformat


def sibling(name):
    path = Path(__file__).with_name(name)
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


feed = sibling('Bond Prices - Type Script - 16-Nov-03.10.py')
catalogue = sibling('refresh_treasury_catalogue.py')


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def business(d):
    """Scheduled Reserve Bank closures. https://www.frbservices.org/about/holiday-schedules/"""
    if d.weekday() >= 5:
        return False
    fixed = [(1, 1), (6, 19), (7, 4), (11, 11), (12, 25)]
    for month, day in fixed:
        holiday = dt.date(d.year, month, day)
        if d == holiday + (DAY if holiday.weekday() == 6 else dt.timedelta(0)):
            return False
    # Third Mondays, last Monday of May, first and second Mondays, fourth Thursday.
    if d.weekday() == 0:
        return not ((d.month in (1, 2) and 15 <= d.day <= 21) or
                    (d.month == 5 and d.day >= 25) or (d.month == 9 and d.day <= 7) or
                    (d.month == 10 and 8 <= d.day <= 14))
    return not (d.weekday() == 3 and d.month == 11 and 22 <= d.day <= 28)


def after(d):
    d += DAY
    while not business(d):
        d += DAY
    return d


def shift(d, months):
    y, m = divmod(d.year * 12 + d.month - 1 + months, 12)
    end = calendar.monthrange(y, m + 1)[1]
    return dt.date(y, m + 1, min(end, d.day))


def risk(c, mat, settle, ask, published):
    """Treasury semiannual ACT/ACT. DV01 in USD per 100,000 face. Shocks in dirty-price %."""
    n = 1
    while shift(mat, -6*n) > settle:
        n += 1
    prev, nxt = shift(mat, -6*n), shift(mat, 6-6*n)
    elapsed = (settle-prev).days / (nxt-prev).days
    ai = c * elapsed / 2
    dirty = ask + ai

    def value(y):
        discount = 1 + y / 200
        return sum((c/2 + (100 if i == n else 0)) / discount**(i-elapsed)
                   for i in range(1, n+1))

    lo, hi = -10, 100
    for _ in range(60):
        mid = (lo + hi) / 2
        if value(mid) > dirty:
            lo = mid
        else:
            hi = mid
    yc = (lo + hi) / 2
    if abs(value(yc)-dirty) > 1e-8 or abs(yc-published) > 0.005:
        raise ValueError(f'Ask/YTM inconsistency at {mat}: {ask}, {published} vs {yc:.6f}')
    dv = (value(yc-.01)-value(yc+.01)) / 2

    def shock(delta):
        return 100 * (value(yc+delta)-dirty) / dirty

    return dict(yc=yc, ai=ai, dirty=dirty, dur=dv*10000/dirty, dv=dv*1000,
                yrs=(mat-settle).days/365.25, cur=c*100/ask,
                up=shock(.5), down=shock(-.5), up100=shock(1))


def terms(root, rows, trading):
    """Symmetric comparison prevents silently missing new issues or dropped quotes."""
    start, end = shift(trading, 120), shift(trading, 240)
    def eligible(m, c):
        return start <= m <= end and c > 4
    identities = {}
    source = read(root/'site/data/treasury-catalogue.json')
    if (trading-date(source['latest_auction_date'])).days > 35:
        raise ValueError('Treasury auction catalogue is over a month behind. Refresh before screening.')
    for isin, kind, c, issued, maturity, *_ in source['instruments']:
        mat = date(maturity)
        if kind != 'Bond' or date(issued) > trading or not eligible(mat, c):
            continue
        if catalogue.isin_for(isin[2:11]) != isin or (mat, c) in identities:
            raise ValueError(f'Ambiguous or invalid Treasury identity {isin}')
        identities[mat, c] = (isin, issued)
    if not identities or len({x[0] for x in identities.values()}) != len(identities):
        raise ValueError('Missing or duplicate Treasury identities')
    if rows is None:
        return identities
    seen = set()
    for row in rows:
        mat = dt.datetime.strptime(row['maturityDate'], '%m/%d/%Y').date()
        c = feed.number(row['coupon'], 0, 30)
        if eligible(mat, c):
            if (mat, c) in seen:
                raise ValueError(f'Duplicate WSJ quote {mat} {c}')
            seen.add((mat, c))
    if seen != identities.keys():
        raise ValueError(f'Refresh Treasury catalogue or quotes. Unknown WSJ terms: {seen-identities.keys()}. '
                         f'Missing WSJ terms: {identities.keys()-seen}. Last good snapshot retained.')
    return identities


def apply_ar(bonds, master):
    targets = {b['isin']: b for b in bonds}
    matched = set()
    for r in master['records']:
        isin = r.get('isin')
        if isin not in targets or r.get('ar') is None:
            continue
        b = targets[isin]
        if isin in matched or r['coupon'] != b['coupon'] or r['currency'] != 'USD':
            raise ValueError(f'Ambiguous or mismatched master entry {isin}')
        matched.add(isin)
        b.update(ar=feed.number(r['ar'], 0, 100), est=False)
    for b in bonds:
        if b['isin'] in matched:
            continue
        def distance(other):
            t = (date(other['mat'])-date(b['mat'])).days/365.25
            return math.hypot(t, other['coupon']-b['coupon']), other['isin']
        # Always use two independently sourced ARs. Never chain estimates.
        pair = sorted((targets[i] for i in matched), key=distance)[:2]
        if len(pair) != 2:
            raise ValueError('Fewer than two observed ARs in the screened universe')
        b.update(ar=math.floor(sum(x['ar'] for x in pair)/2 + .5), est=True,
                 arPeers=[x['isin'] for x in pair])


def build(root, raw, now, previous=None, *, cached=False):
    if cached:
        source = json.loads(raw)
        day = source['sweet_spot']['date']
        if day != source['as_of'] or source['source_url'] != feed.WSJ:
            raise ValueError('WSJ dashboard and individual bond screen do not agree on source or date')
        quotes = source['sweet_spot']['quotes']
        rows = None
    else:
        day, rows = feed.parse_wsj(raw, now)
    local = now.astimezone(NY)
    trading = date(day)
    if trading > local.date() or not business(trading):
        raise ValueError(f'Invalid New York observation day {day}')
    settle = after(trading)
    if local.date() > settle or (local.date() == settle and local.hour >= 19):
        raise ValueError(f'Stale WSJ observation {day}. Last good snapshot retained.')
    if previous and day < previous['date']:
        raise ValueError('Older quote date. Last good snapshot retained.')
    universe = terms(root, rows, trading)
    if cached and set(quotes) != {x[0] for x in universe.values()}:
        raise ValueError('Incomplete or unknown local Treasury issues. Check catalogue and WSJ source.')
    watch = root/'site/data/default-bond-watchlist.json'
    watched = {x['isin'] for x in read(watch)['rows'] if x['issuerType'] == 'ust'} if watch.exists() else set()
    prior = {b['isin']: b for b in (previous or {}).get('bonds', [])}
    bonds = []
    for (m, c), (isin, issued) in sorted(universe.items()):
        identity = dict(maturity=m.isoformat(), coupon=c)
        if cached:
            bid, ask, y = quotes[isin]
            q = dict(bid=feed.number(bid, .001, 250), ask=feed.number(ask, .001, 250),
                     yield_pct=feed.number(y, -10, 100))
            if q['bid'] > q['ask']:
                raise ValueError(f'Crossed WSJ price for {isin}')
        else:
            q = feed.wsj_quote(identity, day, rows, raw, now)
        stats = risk(c, m, settle, q['ask'], q['yield_pct'])
        url = prior.get(isin, {}).get('link', '')
        if not url.startswith('https://www.treasurydirect.gov/'):
            url = catalogue.SOURCE
        bonds.append(dict(isin=isin, short=isin[8:11], mat=m.isoformat(), coupon=c,
                          issue=issued, link=url, bid=q['bid'], ask=q['ask'], y=q['yield_pct'],
                          mid=isin in watched, **stats))
    master = read(root/'site/data/master-v3.json')
    apply_ar(bonds, master)
    return dict(date=day, settle=settle.isoformat(), checkedSGT=now.astimezone(feed.SGT).isoformat(timespec='seconds'),
                source=feed.WSJ, source_sha256=feed.digest(raw), bonds=bonds,
                sourceFile=str(feed.WSJ_CURVE) if cached else feed.WSJ,
                arDate=master['snapshot']['filenameDate'])


def snapshot(root=ROOT, now=None, *, direct=False, get=feed.fetch):
    """No writes. Default is network-free. Hash covers the exact file identified by sourceFile."""
    root = Path(root)
    path = root / OUTPUT
    previous = read(path) if path.exists() else None
    raw = get(feed.WSJ) if direct else (root / feed.WSJ_CURVE).read_bytes()
    return build(root, raw, now or dt.datetime.now(feed.UTC), previous, cached=not direct)


def picks(data):
    """Rank comparable asks, allowing 3 bp for lower rate sensitivity."""
    rows = data['bonds']
    def highest(b):
        return (-b['y'], b['dur'], b['mat'], b['isin'])
    best = min(rows, key=highest)
    primary = min((b for b in rows if 100 * (best['y'] - b['y']) <= 3 + 1e-8),
                  key=lambda b: (b['dur'], *highest(b)))
    cutoff = shift(date(data['settle']), 17*12)
    early = min((b for b in rows if date(b['mat']) <= cutoff), key=highest, default={})
    return dict(primary=primary['isin'], highest=best['isin'], earlier=early.get('isin'))


def publish(data, root, before):
    """Replace the calculator's downloadable sheet and values only after both validate."""
    from ust_sweet_pdf import render
    path = root / OUTPUT
    pdf = path.with_suffix('.pdf')
    data['picks'] = picks(data)
    document = render(data, root)
    if not document.startswith(b'%PDF-') or not document.rstrip().endswith(b'%%EOF') or len(document) >= 3000000:
        raise ValueError('Invalid or oversized daily sheet')
    data['pdfSHA256'] = hashlib.sha256(document).hexdigest()
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + '\n'
    with TemporaryDirectory(dir=root) as workspace:
        staged = Path(workspace)
        (staged / pdf.name).write_bytes(document)
        (staged / path.name).write_text(payload, encoding='utf-8')
        if (path.read_bytes() if path.exists() else None) != before:
            raise ValueError('Concurrent update. Retaining last successful snapshot.')
        if pdf.exists():
            (staged / 'previous').write_bytes(pdf.read_bytes())
        (staged / pdf.name).replace(pdf)
        try:
            (staged / path.name).replace(path)
        except Exception:
            if (staged / 'previous').exists():
                (staged / 'previous').replace(pdf)
            else:
                pdf.unlink(missing_ok=True)
            raise
    print(f"UST screen + PDF | {data['date']} | {len(data['bonds'])} lines | "
          f"{data['picks']} | history {data['historyStatus']['status']}")
    return data


def refresh(root=ROOT, now=None, *, direct=False, get=feed.fetch):
    from ust_sweet_history import enrich
    path = root / OUTPUT
    before = path.read_bytes() if path.exists() else None
    try:
        data = snapshot(root, now, direct=direct, get=get)
    except ValueError as err:
        # A newly auctioned issue may have appeared between pricing and catalogue refreshes.
        if direct or 'Incomplete or unknown local Treasury issues' not in str(err):
            raise
        data = snapshot(root, now, direct=True, get=get)
        if data['date'] != read(root / feed.WSJ_CURVE)['as_of']:
            raise ValueError('Direct and dashboard observation dates must agree')
    enrich(data, root)
    # Keep already-verified same-date fields through temporary history outages.
    if before and data['historyStatus']['status'] != 'complete':
        prev = json.loads(before)
        if (prev['date'] == data['date'] and prev['settle'] == data['settle']
                and prev['historyStatus']['status'] == 'complete'
                and [(r['isin'],r['coupon'],r['mat'],r['issue']) for r in data['bonds']] ==
                    [(r['isin'],r['coupon'],r['mat'],r['issue']) for r in prev['bonds']]):
            for key in ['historyStatus','histDates','curves','historySources']:
                data[key] = prev[key]
            for old, new in zip(prev['bonds'],data['bonds']):
                for key in ['vals','yy','hist']:
                    new[key] = old[key]
    return publish(data, root, before)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--direct', action='store_true', help='Use the full WSJ source')
    refresh(direct=parser.parse_args().direct)
