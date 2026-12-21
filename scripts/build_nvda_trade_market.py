"""Refresh only public NVDA observations used by the Full Page trade review."""
import datetime as dt
import http.client
import json
import math
from pathlib import Path
import urllib.request
from zoneinfo import ZoneInfo

OUTPUT = Path(__file__).resolve().parents[1] / 'site/tools/accumulator-trade-market.json'
LOOKBACK = dt.timedelta(days=1096)
PRICE_URL = 'https://api.stockanalysis.com/api/symbol/s/NVDA/history?range=5Y'
IV_URL = 'https://www.alphaquery.com/data/option-statistic-chart?ticker=NVDA&perType=30-Day&identifier=iv-mean'


def read(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'MarketIntel/1.0 (NVDA trade review)'})
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.load(response)


def rows(payload, kind, today):
    # Exclude the current New York date, including any provisional intraday bar.
    prices = kind == 'prices'
    result = {}
    for row in payload['data'] if prices else payload:
        day = dt.date.fromisoformat(row['t'] if prices else row['x'][:10])
        if day >= today or day < today - LOOKBACK:
            continue
        values = [row['o'], row['c']] if prices else [row['value']]
        if any(type(v) not in (float, int) or not math.isfinite(v) or v <= 0 for v in values):
            raise ValueError('Invalid observation')
        if day.weekday() >= 5 or day in result or (prices and not all(row['l'] <= v <= row['h'] for v in values)):
            raise ValueError('Inconsistent daily series')
        result[day] = values if prices else [round(values[0] * 100, 4)]
    if len(result) < 2:
        raise ValueError('Insufficient observations')
    return [[day.isoformat(), *result[day]] for day in sorted(result)]


def refresh(path=OUTPUT):
    today = dt.datetime.now(ZoneInfo('America/New_York')).date()
    data = json.loads(path.read_text()) if path.exists() else {'ticker': 'NVDA', 'currency': 'USD'}
    for kind, url in [('prices', PRICE_URL), ('iv30', IV_URL)]:
        try:
            fresh = rows(read(url), kind, today)
            old = data.get(kind, [])
            if old and fresh[-1][0] < old[-1][0]:
                raise ValueError('Older provider window')
            if kind == 'prices' and old:
                # The five-year endpoint sometimes returns just one year. Keep
                # earlier verified sessions within the existing three-year window.
                start, stop = (today - LOOKBACK).isoformat(), today.isoformat()
                sessions = {row[0]: row for row in old if start <= row[0] < stop}
                sessions.update((row[0], row) for row in fresh)
                fresh = [sessions[day] for day in sorted(sessions)]
            if kind == 'iv30':
                # Keep earlier dated IV observations as the source window rolls.
                series = dict(old)
                series.update(fresh)
                fresh = sorted(series.items())[-756:]
            data[kind] = fresh
            print(kind, len(fresh), fresh[-1][0])
        except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError) as error:
            if not data.get(kind):
                raise
            print(f'::warning::NVDA {kind} unavailable ({type(error).__name__}). Retained {data[kind][-1][0]}.')
    path.write_text(json.dumps(data, separators=(',', ':')).replace('],[', '],\n[') + '\n')


if __name__ == '__main__':
    refresh()
