"""One validated H.10/H.15 observation set, published at daily and weekly frequencies.

The existing Pages publisher checks daily. FRED CSV is primary. During a delivery
outage the identical Board releases can be retrieved directly, with a distinct
receipt. There is no interpolation, forward fill or synthetic pre-series data.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
import hashlib
import math
from pathlib import Path
import shutil
import sys
import tempfile

import board_releases
from update_fed_history import atomic_json, read_json, download_group, months
import update_fred_daily as daily
import update_metals
import update_fred_weekly as weekly

DATA = daily.DATA
OPTIONAL = ['feeds-v3.json','metals/dexsius.csv','metals/xau-spot.csv']
FILES = ['market.json', 'fed-monthly.json', 'fred-daily.json', 'fred-latest.json', 'fred-daily-status.json',
         'fred-weekly-yields.csv', 'fred-weekly-yields.json', 'fred-weekly-fx.csv', 'fred-weekly-fx.json']
STATUS = 'fed-history-coverage.json'
SCHEDULE = 'Daily at 00:00 UTC (08:00 Singapore), subject to GitHub scheduling delays'
CODES = [*weekly.FX_PAIRS.values(), *daily.YIELDS.values(), *weekly.TIPS.values()]


def from_fred(now, fetch=download_group, *, prior=None):
    # Request a complete history on first use and after an official fallback.
    # Regular daily FRED runs recheck the last 90 days, preserving older data.
    since = None
    if prior and prior.get('retrieval_route') == 'FRED':
        latest = min(s['latest_observation'] for s in prior['series'] if not s['derived'])
        since = (date.fromisoformat(latest) - timedelta(days=90)).isoformat()
    def request(group):
        return fetch(group,start=since) if since else fetch(group)

    groups = [CODES[i:i+5] for i in range(0, len(CODES), 5)]
    raw, receipts = {}, []
    # Check one group before issuing parallel requests during outages.
    def accept(group, payload):
        raw.update(daily.parse_group(payload, group, now.date(), fx_codes=weekly.FX_PAIRS.values()))
        receipts.append({'series': group, 'sha256': hashlib.sha256(payload.encode('utf8')).hexdigest()})
    accept(groups[0], request(groups[0]))
    with ThreadPoolExecutor(max_workers=3) as pool:
        for group, payload in zip(groups[1:], pool.map(request, groups[1:])):
            accept(group, payload)
    if since:
        # The overlapping part is entirely from the new download, including
        # declared gaps. The normal regression checks still apply to all dates.
        for entry in prior['series']:
            if entry['derived']:
                continue
            code = entry['provider_series']
            older = {d:v for d,v in entry['points'] if d<since}
            older.update({d:None for d in entry.get('missing_periods',[]) if d<since})
            recent = {d:v for d,v in raw[code].items() if d>=since}
            if not any(d<=entry['latest_observation'] and v is not None for d,v in recent.items()):
                raise ValueError('No overlapping FRED observations for '+code)
            raw[code] = {**older,**recent}
        for receipt in receipts:
            receipt.update(overlap_from=since,base_dataset=prior['id'])
    return raw, receipts, 'FRED'


def from_board(now, fetch=board_releases.download):
    raw, receipts = {}, []
    for rel in ('H10','H15'):
        series, receipt = board_releases.extract(rel, daily.START, now.date(), fetch)
        raw.update(series)
        receipts.append(receipt)
    return raw, receipts, 'Federal Reserve Board H.10/H.15'


def monthly_projection(data, now):
    # The December 1976 start is a partial month. The current provider
    # month can also be partial, especially when H.10 has not caught up.
    first = daily.START[:7] if daily.START.endswith('-01') else '1977-01'
    output = []
    for entry in data['series']:
        stop = min(now.date().isoformat(), entry['latest_observation'])[:7]
        buckets = {}
        for day, value in entry['points']:
            if first <= day[:7] < stop:
                buckets.setdefault(day[:7]+'-01', []).append(value)
        points = [[day, math.fsum(group) / len(group)] for day, group in sorted(buckets.items())]
        start, last = points[0][0], points[-1][0]
        output.append({**entry, 'frequency':'monthly', 'points':points,
           'aggregation':('Average of same-date daily cross rates' if entry['derived'] else
                          'Average of published daily observations'),
           'missing_periods':[d for d in months(start,last) if d not in buckets],
           'latest_observation':last})
    return {'schemaVersion':1, 'id':'monthly-'+data['id'], 'source_file':data['source_file'],
            'status':'provider_snapshot', 'verified_provider_refresh':True,
            'frequency':'monthly','archive_path':'fed-monthly.json', 'daily_dataset_id':data['id'],
            'retrieved_at':data['retrieved_at'],'retrieval_route':data['retrieval_route'],
            'period_label':'Completed calendar months, labelled by their first day',
            'series':output}


def coverage(root, now, route):
    out = {'schema_version':1,'status':'ok' if route=='FRED' else 'official_fallback',
           'last_attempt':now.isoformat(), 'last_success':now.isoformat(),
           'retrieval_route':route, 'schedule':SCHEDULE, 'history_start':daily.START,
           'method':'Last available observation in each Friday-ending week on one shared source date. Earlier unavailable observations remain blank.',
           'families':{}}
    for family in ('fx','yields'):
        saved = read_json(root / f'fred-weekly-{family}.json')
        rows = saved['observations']
        series = {}
        for i, col in enumerate(saved['columns']):
            days = [r['date'] for r in rows if r['values'][i] is not None]
            series[col['id']] = {'first':days[0], 'last':days[-1], 'count':len(days),
                                'basis':col.get('formula') or col['provider_series']}
        out['families'][family] = {'first_week':rows[0]['week_ending'],'last_week':rows[-1]['week_ending'],
               'observation_date':rows[-1]['date'], 'weeks':len(rows), 'series':series}
    return out


def project_consumers(root, data, result):
    # Compact legacy view used by desk-data.json, V2 and V4. One complete
    # 2/5/10/30-year curve per observation date, newest 30 dates.
    lookup = {s['id']:s['points'] for s in data['series']}
    labels = ['2Y','5Y','10Y','30Y']
    rates = [dict(lookup['UST '+term]) for term in labels]
    days = sorted(set.intersection(*(set(r) for r in rates)))[-30:]
    rows = [{'date':day, 'values':[r[day] for r in rates]} for day in days]
    prior = read_json(root / 'market.json', {})
    if len(rows)!=30 or days[-1]<prior.get('as_of',''):
        raise ValueError('Incomplete short Treasury history')
    atomic_json(root / 'market.json', {'status':'ok','as_of':days[-1],'labels':labels,
        'values':rows[-1]['values'], 'history':rows, 'checked_at':data['retrieved_at'],
        'source':'Federal Reserve H.15 · '+data['retrieval_route'],
        'source_url':'https://fred.stlouisfed.org/series/DGS10','daily_dataset_id':data['id']})
    connector = read_json(root / 'feeds-v3.json')
    if connector:
        for row in connector['connections']:
            family = {'treasury-history':'yields','fed-fx-history':'fx'}.get(row['id'])
            if not family:
                continue
            row.update(target=f'fred-weekly-{family}.observations',dataset=f'data/fred-weekly-{family}.json',
                       status_url='data/fed-history-coverage.json',last_verified_success=result['last_success'],
                       latest_observation_period=result['families'][family]['observation_date'],
                       frequency='weekly',refresh_frequency='daily',provider=data['retrieval_route'],
                       observation_convention='Last available observation for each Friday-ending week',
                       note='Checked daily at 08:00 Singapore time. This is a dated reference, not a live feed.')
        atomic_json(root / 'feeds-v3.json',connector)
    # The gold dashboard and FCN tool consume joined CSVs. Only rejoin the
    # same-date SGD columns. Preserve every original USD price and source.
    if (root/'metals/xau-spot.csv').exists() and (root/'metals/dexsius.csv').exists():
        update_metals.project_currency(root/'metals',data)


def stage(root, now, prepared):
    raw, _, route = prepared
    if set(raw) != set(CODES):
        raise ValueError('Unexpected release series')
    for code in ('DGS10','DGS2','DEXSZUS','DEXUSAL','DEXSIUS'):
        dates = [d for d,v in raw[code].items() if v is not None]
        if not dates or min(dates) > ('1981-01-02' if code=='DEXSIUS' else '1976-12-31'):
            raise ValueError('Incomplete backfill: '+code)
    for family in ('fx','yields'):
        weekly.refresh(family, root, now.date(), prepared=prepared)
    data = daily.refresh(root, now=now, prepared=prepared)
    # Check every overlapping observation, including all SGD crosses.
    for family in ('fx','yields'):
        saved = read_json(root / f'fred-weekly-{family}.json')
        indices = {c['id']:i for i,c in enumerate(saved['columns'])}
        for entry in data['series']:
            if entry['id'] not in indices:
                continue
            daily_values = dict(entry['points'])
            i = indices[entry['id']]
            if any(r['values'][i] != daily_values.get(r['date']) for r in saved['observations']):
                raise ValueError('Daily and weekly inputs disagree for '+entry['id'])
    atomic_json(root / 'fed-monthly.json', monthly_projection(data, now))
    result = coverage(root, now, route)
    result['daily_dataset_id'] = data['id']
    result['receipts'] = data['raw_downloads']
    project_consumers(root, data, result)
    atomic_json(root / STATUS, result)
    return result


def refresh(output=DATA, now=None, primary=from_fred, fallback=from_board):
    now = now or datetime.now(timezone.utc)
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    errors = []
    for source in (primary, fallback):
        try:
            if source is from_fred:
                prepared = source(now, prior=read_json(output/'fred-daily.json'))
            else:
                prepared = source(now)
            with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
                tmp = Path(tmp)
                names = FILES + [name for name in OPTIONAL if (output/name).is_file()]
                for name in names:
                    (tmp / name).parent.mkdir(parents=True,exist_ok=True)
                    if (output / name).exists():
                        shutil.copyfile(output / name, tmp / name)
                result = stage(tmp, now, prepared)
                if errors:
                    result['primary_error'] = errors[0]
                    atomic_json(tmp / STATUS, result)
                for name in [*names, STATUS]:
                    (tmp / name).replace(output / name)
                return result
        except Exception as exc:
            print('Provider validation failed:',type(exc).__name__,str(exc)[:250],file=sys.stderr)
            errors.append(type(exc).__name__)
    # Do not replace financial data with partial downloads, even if one
    # country's file or only one tenor is missing.
    if (output/'market.json').exists():
        atomic_json(output/'market.json', {**read_json(output/'market.json'), 'status':'error',
            'last_attempt':now.isoformat(), 'message':'Last verified Treasury observations retained.'})
    for filename in [STATUS, 'fred-daily-status.json']:
        atomic_json(output / filename, {**read_json(output / filename,{}),
            'status':'failed', 'last_attempt':now.isoformat(), 'errors':errors,
            'message':'Refresh failed. Last verified observations retained.'})
    raise RuntimeError('FRED and direct Board refreshes unavailable')


if __name__ == '__main__':
    result = refresh()
    print('US & FX history:', result['status'], result['retrieval_route'])
