"""Append dated AlphaQuery mean IV to the existing market-prices updates branch."""
import datetime as dt
import json
import math
from pathlib import Path
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

from build_nvda_trade_market import rows
from share_prices import BASELINE_BASIS, SGT, UTC, dumps, load, read_ref

# US-listed options only. Do not substitute another listing for an OTC or overseas share.
SYMBOLS = 'NVDA GOOGL AVGO TSM MSFT AAPL GOOG AMZN META AMD MU TSLA ASML SPCX BRK-B LLY WMT JPM V XOM JNJ MA ABBV COST CVX'.split()
DAYS = (30, 90, 180)
SOURCE = 'AlphaQuery mean options IV'
NY = ZoneInfo('America/New_York')
FILE = 'updates/equity-iv.json'
FILE60 = 'updates/equity-iv-60.json'
PRIORITY = 'NVDA AVGO TSM ASML GOOGL AAPL AMZN MSFT META'.split()


def provider(ticker):
    return 'BRK.B' if ticker == 'BRK-B' else ticker


def link(ticker, days):
    return f'https://www.alphaquery.com/stock/{provider(ticker)}/volatility-option-statistics/{days}-day/iv-mean'


def fetch(ticker, days):
    query = urllib.parse.urlencode({'ticker': provider(ticker), 'perType': f'{days}-Day', 'identifier': 'iv-mean'})
    url = 'https://www.alphaquery.com/data/option-statistic-chart?' + query
    request = urllib.request.Request(url, headers={'User-Agent': 'MarketIntel/1.0 (daily options history)'})
    with urllib.request.urlopen(request, timeout=5) as response:
        if response.geturl() != url:
            raise ValueError('Unexpected provider redirect')
        return json.loads(response.read(1_000_000))


def sessions(root, now, symbols=SYMBOLS):
    """Use the verified close calendar of each exact listing, never a provisional session."""
    manifest = load(root / 'manifest.json')
    instruments = read_ref(root, manifest['register'])['instruments']
    latest = read_ref(root, manifest['latest'])['quotes']
    chunks = [read_ref(root, ref)['series'] for ref in manifest['months'].values()]
    local = now.astimezone(NY)
    cutoff = local.date() - dt.timedelta(days=int(local.hour < 18))
    accepted = {}
    for ticker in symbols:
        match = [r for r in instruments if r['ticker'] == ticker and r['currency'] == 'USD'
                 and r.get('exchange') in ('NasdaqGS', 'NYSE') and r.get('asset_type') == 'equity'
                 and r.get('basis') == BASELINE_BASIS]
        if len(match) != 1:
            continue
        item = match[0]
        if ticker == 'BRK-B' and 'BRK.B' not in item.get('aliases', []):
            continue
        quote = latest[item['id']]
        if quote.get('status') in ('source_unverified', 'basis_review'):
            continue
        dates = dict(read_ref(root, item['history'])['daily'])
        for chunk in chunks:
            dates.update(chunk.get(item['id'], []))
        end = min(cutoff.isoformat(), quote['date'])
        closed = {date for date in dates if date <= end}
        if closed:
            accepted[ticker] = closed
    return accepted


def unpack(doc, today):
    """Reject modified, ambiguous or duplicate series before promoting a replacement."""
    if doc.get('schema_version') != 1 or not isinstance(doc.get('series'), list):
        raise ValueError('Invalid IV feed')
    saved = {}
    for entry in doc['series']:
        key = (entry['ticker'], entry['days'])
        ticker, tenor = key
        if (ticker not in SYMBOLS or tenor not in DAYS or key in saved
                or entry['currency'] != 'USD' or entry['source'] != SOURCE
                or entry['source_url'] != link(ticker, tenor) or not entry['rows']):
            raise ValueError('IV identity mismatch')
        series = saved[key] = {}
        for date, *values in entry['rows']:
            session = dt.date.fromisoformat(date)
            value = values[DAYS.index(tenor)]
            if (session.isoformat() != date or session > today or session.weekday() >= 5 or date in series
                    or len(values) != 3 or sum(x is not None for x in values) != 1
                    or type(value) not in (float, int) or not math.isfinite(value) or value <= 0):
                raise ValueError('Invalid saved options observation')
            series[date] = value
    return saved


def pack(key, series):
    ticker, tenor = key
    return {'ticker': ticker, 'currency': 'USD', 'days': tenor, 'source': SOURCE, 'source_url': link(ticker, tenor),
            'rows': [[date, *(value if n == tenor else None for n in DAYS)] for date, value in sorted(series.items())]}


def refresh(root, now, get=fetch, pause=time.sleep):
    path = root / FILE
    saved = {}
    if path.exists():
        doc = load(path)
        saved = unpack(doc, now.astimezone(NY).date())
        checked = dt.datetime.fromisoformat(doc['checked_at'])
        if checked.tzinfo is None or checked > now:
            raise ValueError('Invalid previous refresh date')
        # Both existing daily price runs share one SGT-day IV request budget.
        if checked.astimezone(SGT).date() == now.astimezone(SGT).date():
            return doc
    active = sessions(root, now)
    checks = []
    stop = None
    deadline = time.monotonic() + 105
    next_request = 0
    for ticker in SYMBOLS:
        calendar = active.get(ticker)
        last_close = max(calendar) if calendar else None
        for days in DAYS:
            key = ticker, days
            series = saved.setdefault(key, {})
            last = max(series, default=None)
            if not calendar:
                status = 'unverified_listing'
            elif last and last >= last_close:
                status = 'matched_close' if last == last_close else 'price_lag'
            elif stop or time.monotonic() >= deadline:
                status = stop or 'time_limit'
            else:
                try:
                    pause(max(0, next_request - time.monotonic()))
                    next_request = time.monotonic() + 1
                    payload = get(ticker, days)
                    if not isinstance(payload, list):
                        raise ValueError('Expected dated IV series')
                    # Reuse the trade-review units and validation. A null tenor is a gap.
                    cutoff = dt.date.fromisoformat(last_close) + dt.timedelta(days=1)
                    valid = rows([r for r in payload if r['value'] is not None], 'iv' + str(days), cutoff)
                    recent = {date: value for date, value in valid if date in calendar and value > 0}
                    if not recent or (last and max(recent) < last):
                        status = 'provider_lag'
                    elif last and (last not in recent or any(series[d] != recent[d] for d in series.keys() & recent.keys())):
                        status = 'basis_review'
                    else:
                        series.update(recent)
                        status = 'updated' if max(recent) == last_close else 'provider_lag'
                except urllib.error.HTTPError as error:
                    status = 'fetch_failed'
                    if error.code in (401, 403, 429):
                        stop = status = 'access_limited'
                except Exception:
                    status = 'fetch_failed'
            checks.append({'ticker': ticker, 'days': days, 'status': status, 'last_date': max(series, default=None)})
    result = {'schema_version': 1, 'checked_at': now.astimezone(UTC).isoformat(), 'checks': checks,
              'series': [pack(key, values) for key, values in saved.items() if values]}
    unpack(result, now.astimezone(NY).date())
    path.parent.mkdir(exist_ok=True, parents=True)
    temp = root / '.equity-iv.tmp'
    temp.write_text(dumps(result) + '\n', encoding='utf-8')
    temp.replace(path)
    return result


def unpack60(doc, today):
    """Separate optional 60-day sidecar; existing 30/90/180 payload remains unchanged."""
    if doc.get('schema_version') != 1 or not isinstance(doc.get('series'), list):
        raise ValueError('Invalid 60-day IV archive')
    saved = {}
    for entry in doc['series']:
        ticker = entry.get('ticker')
        if (ticker not in PRIORITY or ticker in saved or entry.get('days') != 60
                or entry.get('currency') != 'USD' or entry.get('source') != SOURCE
                or entry.get('source_url') != link(ticker, 60) or not entry.get('rows')):
            raise ValueError('60-day IV identity mismatch')
        series = saved[ticker] = {}
        for date, value in entry['rows']:
            session = dt.date.fromisoformat(date)
            if (session.isoformat() != date or session > today or session.weekday() >= 5 or date in series
                    or type(value) not in (float, int) or not math.isfinite(value) or value <= 0):
                raise ValueError('Invalid saved 60-day IV observation')
            series[date] = value
    return saved


def pack60(ticker, series):
    return {'ticker': ticker, 'currency': 'USD', 'days': 60, 'source': SOURCE,
            'source_url': link(ticker, 60), 'rows': [[date, value] for date, value in sorted(series.items())]}


def refresh60(root, now, get=fetch, pause=time.sleep):
    path = root / FILE60
    saved = {}
    if path.exists():
        doc = load(path)
        saved = unpack60(doc, now.astimezone(NY).date())
        checked = dt.datetime.fromisoformat(doc['checked_at'])
        if checked.tzinfo is None or checked > now:
            raise ValueError('Invalid previous 60-day IV refresh date')
        if checked.astimezone(SGT).date() == now.astimezone(SGT).date():
            return doc
    active = sessions(root, now, PRIORITY)
    checks = []
    stop = None
    deadline = time.monotonic() + 55
    next_request = 0
    for ticker in PRIORITY:
        calendar = active.get(ticker)
        last_close = max(calendar) if calendar else None
        series = saved.setdefault(ticker, {})
        last = max(series, default=None)
        if not calendar:
            status = 'unverified_listing'
        elif last and last >= last_close:
            status = 'matched_close' if last == last_close else 'price_lag'
        elif stop or time.monotonic() >= deadline:
            status = stop or 'time_limit'
        else:
            try:
                pause(max(0, next_request - time.monotonic()))
                next_request = time.monotonic() + 1
                payload = get(ticker, 60)
                if not isinstance(payload, list):
                    raise ValueError('Expected dated 60-day IV series')
                cutoff = dt.date.fromisoformat(last_close) + dt.timedelta(days=1)
                valid = rows([r for r in payload if r['value'] is not None], 'iv60', cutoff)
                recent = {date: value for date, value in valid if date in calendar and value > 0}
                if not recent or (last and max(recent) < last):
                    status = 'provider_lag'
                elif last and (last not in recent or any(series[d] != recent[d] for d in series.keys() & recent.keys())):
                    status = 'basis_review'
                else:
                    series.update(recent)
                    status = 'updated' if max(recent) == last_close else 'provider_lag'
            except urllib.error.HTTPError as error:
                status = 'fetch_failed'
                if error.code in (401, 403, 429):
                    stop = status = 'access_limited'
            except Exception:
                status = 'fetch_failed'
        checks.append({'ticker': ticker, 'days': 60, 'status': status, 'last_date': max(series, default=None)})
    result = {'schema_version': 1, 'checked_at': now.astimezone(UTC).isoformat(), 'checks': checks,
              'series': [pack60(ticker, values) for ticker, values in saved.items() if values]}
    unpack60(result, now.astimezone(NY).date())
    path.parent.mkdir(exist_ok=True, parents=True)
    temp = root / '.equity-iv-60.tmp'
    temp.write_text(dumps(result) + '\n', encoding='utf-8')
    temp.replace(path)
    return result


if __name__ == '__main__':
    report = refresh(Path(sys.argv[1]), dt.datetime.now(UTC))
    missing = [f"{check['ticker']}/{check['days']}D {check['status']}" for check in report['checks']
               if check['status'] not in ('updated', 'matched_close')]
    print('Options IV archive:', len(report['series']), 'series, checked', report['checked_at'])
    if missing:
        print('::warning::Options IV gaps or retained dates: ' + ', '.join(missing))
    if not any(c['status'] == 'access_limited' for c in report['checks']):
        # Keep at least one second between the legacy phase and the sidecar's first request.
        time.sleep(1)
        extra = refresh60(Path(sys.argv[1]), dt.datetime.now(UTC))
        missing60 = [f"{c['ticker']}: {c['status']}" for c in extra['checks']
                     if c['status'] not in ('updated', 'matched_close')]
        print('Group 1 60-day IV archive:', len(extra['series']), 'series, checked', extra['checked_at'])
        if missing60:
            print('::warning::60-day IV gaps or retained dates: ' + ', '.join(missing60))
    else:
        print('::warning::60-day IV refresh skipped after provider access limit; retained existing observations.')

