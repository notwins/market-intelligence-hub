"""Daily US Treasury screen history. Numeric rates and yields are percentages.

Read the local Market Intel Treasury series first, then fill holes from FRED
and Treasury. Only a date-matched FedInvest BUY price is eligible for vals.
The simulation uses par yields as YTM proxies, never as traded prices.
"""
import calendar
import csv
import http.cookiejar
import io
import json
import logging
import math
import re
from time import monotonic
from datetime import date, datetime, timedelta
from functools import lru_cache
from http.client import HTTPException
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import HTTPCookieProcessor, Request, build_opener, urlopen

TENORS = ('1', '2', '3', '5', '7', '10', '20', '30')
LAGS = (0, 1, 3, 6, 9, 12)
FRED = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + ','.join('DGS' + k for k in TENORS)
TREASURY = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/'
FEDINVEST = 'https://www.treasurydirect.gov/GA-FI/FedInvest/selectSecurityPriceDate'
ERRORS = (ValueError, KeyError, TypeError, OSError, HTTPException, csv.Error)
LOG = logging.getLogger(__name__)


def _back(d, months):
    year, month = divmod(d.year * 12 + d.month - 1 - months, 12)
    return date(year, month + 1, min(d.day, calendar.monthrange(year, month + 1)[1]))


@lru_cache(maxsize=20000)
def _period(mat, d):
    """Number of remaining payments and fraction to next coupon. Actual/Actual."""
    months = (mat.year - d.year) * 12 + mat.month - d.month
    n = (months + 5 + (mat.day > d.day)) // 6
    prev, nxt = _back(mat, 6*n), _back(mat, 6*n - 6)
    if not prev <= d < nxt or n < 1:
        raise ValueError('Unsupported coupon period')
    return n, (nxt - d).days / (nxt - prev).days


def _clean(c, mat, d, y):
    n, w = _period(mat, d)
    q = 1 + y/200
    annuity = n if q == 1 else (1 - q**-n) / (q - 1)
    return (100*q**-n + c/2*annuity) * q**(1-w) - c/2*(1-w)


def _yield(c, mat, d, p):
    lo, hi = -5., 50.
    if not _clean(c, mat, d, hi) <= p <= _clean(c, mat, d, lo):
        return None
    for _ in range(52):
        mid = (lo + hi) / 2
        if _clean(c, mat, d, mid) > p:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def _fetch(url, opener=urlopen, body=None, *, deadline):
    left = deadline - monotonic()
    if left < 1:
        raise TimeoutError('History time budget reached')
    req = Request(url, data=body)
    if body:
        req.add_header('Referer', FEDINVEST)
    with opener(req, timeout=min(10, left)) as response:
        raw = response.read(1_200_001)
    if len(raw) > 1_200_000:
        raise ValueError('Unexpected response size')
    return raw.decode('utf-8-sig', errors='replace')


def _checked(values):
    try:
        rates = {k: float(values[k]) for k in TENORS}
    except (ValueError, TypeError, KeyError):
        return None
    if all(-5 <= y <= 40 and math.isfinite(y) for y in rates.values()):
        return rates


def _market_intel(folder, start, close):
    curves = {}
    manifest = folder / 'ust-curves-daily.json'
    if manifest.is_file():
        try:
            labels = [str(t['years']) for t in json.loads(manifest.read_bytes())['tenors']]
            for year in range(start.year, close.year + 1):
                path = folder / 'ust-curves-history' / f'{year}.json'
                if path.is_file():
                    for row in json.loads(path.read_bytes())['observations']:
                        d = date.fromisoformat(row['date'])
                        v = _checked(dict(zip(labels, row['values'])))
                        if v and start <= d <= close:
                            curves[d] = v
        except ERRORS as exc:
            LOG.warning('Market Intel historical curves: %s', type(exc).__name__)
    current = folder / 'treasury-curve-latest.json'
    if current.is_file():
        try:
            data = json.loads(current.read_bytes())
            labels = list(map(str, data['tenors']))
            for row in data['observations']:
                d = date.fromisoformat(row['date'])
                v = _checked(dict(zip(labels, row['values'])))
                if v and start <= d <= close:
                    curves[d] = v
        except ERRORS as exc:
            LOG.warning('Market Intel recent curves: %s', type(exc).__name__)
    return curves


def _curves(folder, close, deadline):
    start = _back(close, 240).replace(day=1)
    rates = _market_intel(folder, start, close)
    origins = {d: 'Market Intel / US Treasury' for d in rates}
    # One bounded download supplies all eight series and backs up sparse checkouts.
    try:
        text = _fetch(f'{FRED}&cosd={start}&coed={close}', deadline=deadline)
        for row in csv.DictReader(io.StringIO(text)):
            d = date.fromisoformat(row['observation_date'])
            if start <= d <= close:
                v = _checked({k: row['DGS'+k] for k in TENORS})
                if v:
                    rates[d], origins[d] = v, 'FRED'
    except ERRORS as exc:
        LOG.warning('DGS history unavailable: %s', type(exc).__name__)
    # H.15 typically trails the Treasury. Never relabel yesterday as the close.
    if close not in rates or any(_back(close, k) not in rates for k in LAGS[1:] if _back(close, k).year == close.year):
        link = (TREASURY + f'daily-treasury-rates.csv/{close.year}/all?'
                f'type=daily_treasury_yield_curve&field_tdr_date_value={close.year}&page&_format=csv')
        try:
            for row in csv.DictReader(io.StringIO(_fetch(link, deadline=deadline))):
                d = datetime.strptime(row['Date'], '%m/%d/%Y').date()
                v = _checked({k: row[k+' Yr'] for k in TENORS})
                if v and d <= close and d not in rates:
                    rates[d], origins[d] = v, 'US Treasury'
        except ERRORS as exc:
            LOG.warning('Treasury daily file unavailable: %s', type(exc).__name__)
    return rates, origins


def _parse_buy(text, d, bonds):
    stamp = re.search(r'<h2>\s*Prices For:\s*([^<]+)</h2>', text, re.I)
    if not stamp or datetime.strptime(stamp[1].strip(), '%B %d, %Y').date() != d:
        raise ValueError('Missing or mismatched FedInvest date')
    fields = [x.strip().upper() for x in re.findall(r'<th\b[^>]*>(.*?)</th>', text, re.S | re.I)]
    if fields[:6] != ['CUSIP','SECURITY TYPE','RATE','MATURITY DATE','CALL DATE','BUY']:
        raise ValueError('Unrecognised FedInvest columns')
    out = {}
    for tr in re.findall(r'<tr\b[^>]*>(.*?)</tr>', text, re.S | re.I):
        row = [v.strip() for v in re.findall(r'<td\b[^>]*>(.*?)</td>', tr, re.S | re.I)]
        if len(row) < 6 or row[0] not in bonds:
            continue
        b = bonds[row[0]]
        if (row[1] not in ('MARKET BASED BOND', 'MARKET BASED NOTE') or row[4]
                or datetime.strptime(row[3], '%m/%d/%Y').date().isoformat() != b['mat']
                or float(row[2].rstrip('%')) != b['coupon'] or row[0] in out):
            raise ValueError('Unexpected security terms')
        if row[5] not in ('', '-', 'N/A') and 0 < float(row[5]) < 500:
            out[row[0]] = float(row[5])
    return out


def _prices(dates, bonds, deadline):
    session = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
    found = {}
    token = None
    for d in dates:
        if d is None:
            continue
        try:
            if not token:
                form = _fetch(FEDINVEST, session.open, deadline=deadline)
                field = re.search(r'name="_csrf"\s+value="([^"]+)"', form)
                if not field:
                    raise ValueError('Unknown TreasuryDirect form')
                token = field[1]
            body = urlencode({'priceDate': str(d), 'submit': 'Show Prices', '_csrf': token}).encode()
            found[d] = _parse_buy(_fetch(FEDINVEST, session.open, body, deadline=deadline), d, bonds)
        except ERRORS as exc:
            LOG.warning('FedInvest unavailable on %s: %s', d, type(exc).__name__)
            token = None
    return found


def _simulation(c, mat, issue, years, settle, d, row):
    if d is None:
        return [None, None]
    y10, y20, y30 = row['10'], row['20'], row['30']
    fixed = y10 + (y20-y10) * (years-10)/10
    aging = None
    if issue and d >= issue:
        t = min(30, max(10, (mat - d).days/365.25))
        y = y10 + (y20-y10)*(t-10)/10 if t <= 20 else y20 + (y30-y20)*(t-20)/10
        aging = round(_clean(c, mat, d, y), 4)
    return [round(_clean(c, mat, settle, fixed), 4), aging]


def enrich(data, root):
    """Enrich in place. Missing observations remain null. All dates use US time."""
    close, settle = map(date.fromisoformat, (data['date'], data['settle']))
    deadline = monotonic() + 61
    rates, origins = _curves(Path(root) / 'site/data', close, deadline)
    def asof(target, tolerance):
        for offset in range(tolerance + 1):
            d = target - timedelta(days=offset)
            if d in rates:
                return d
        return None
    dates = [asof(_back(close, lag), 5 if lag else 0) for lag in LAGS]
    # Last observation of each completed month, followed by the exact dated close.
    monthly = [asof(_back(close.replace(day=1), i-1)-timedelta(days=1), 5)
               for i in range(240, 0, -1)] + [dates[0]]
    data['curves'] = [{'date': d.isoformat() if d else None, **rates.get(d, dict.fromkeys(TENORS))}
                      for d in dates]
    data['histDates'] = [str(d) if d else None for d in monthly]
    bonds = {b['isin'][2:11]: b for b in data['bonds']}
    prices = _prices(dates, bonds, deadline)
    expected = actual = 0
    for cusip, b in bonds.items():
        mat, c = date.fromisoformat(b['mat']), b['coupon']
        issue = date.fromisoformat(b['issue']) if b.get('issue') else None
        vals, yields = [], []
        for d in dates:
            available = d and (not issue or d >= issue)
            p = prices.get(d, {}).get(cusip) if available else None
            expected += int(bool(available))
            y = _yield(c, mat, d, p) if p else None
            actual += int(y is not None)
            vals.append(p)
            yields.append(y)
        b['vals'], b['yy'] = vals, yields
        b['hist'] = [_simulation(c, mat, issue, b['yrs'], settle, d, rates.get(d)) for d in monthly]
    data['historySources'] = {
        'curves': [origins.get(d) for d in dates],
        'monthly': sorted({origins[d] for d in monthly if d}),
        'fedInvest': FEDINVEST + '.htm', 'fred': FRED,
        'treasury': TREASURY + 'TextView?type=daily_treasury_yield_curve',
    }
    complete = all(dates) and all(monthly) and actual == expected
    data['historyStatus'] = {
        'status': 'complete' if complete else 'partial',
        'priceDates': [str(d) if prices.get(d) else None for d in dates],
        'priceCount': actual, 'priceExpected': expected, 'monthCount': sum(map(bool, monthly)),
        'basis': 'FedInvest BUY references for special securities, treated as clean. Same-day implied yields. Missing or pre-issue observations left blank.',
    }
    return data
