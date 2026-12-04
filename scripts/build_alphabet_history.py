"""Build Alphabet's compact public history data from SEC and approved Hub sources."""

import argparse
import hashlib
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

from bs4 import BeautifulSoup
from alphabet_filing_reconciliations import COMPARISON_FACTS, Q4_2025


ROOT = Path(__file__).resolve().parents[1] / 'site' / 'data'
FEED = 'https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/'
CLASSES = ('GOOGL', 'GOOG')
BOS_SYMBOLS = (*CLASSES, 'MSFT', 'AMZN', 'META', 'ORCL', 'AAPL')
SYMBOLS = (*BOS_SYMBOLS, '^GSPC')
PRODUCTS = {
    'google search & other': 'search', 'youtube ads': 'youtube',
    'google network': 'network', "google network members' properties": 'network',
    'google subscriptions, platforms, and devices': 'subscriptions', 'google other': 'subscriptions',
    'google services total': 'services', 'google cloud': 'cloud',
    'other bets': 'other', 'other bets revenues': 'other',
    'hedging gains (losses)': 'hedging', 'hedging gains': 'hedging', 'hedging losses': 'hedging',
    'total revenues': 'total',
}


def read_feed(path, checksum=None):
    with urlopen(FEED + path, timeout=30) as response:
        data = response.read()
    if checksum and hashlib.sha256(data).hexdigest() != checksum:
        raise ValueError(f'Feed integrity mismatch: {path}')
    return json.loads(data)


def read_ref(ref):
    return read_feed(ref['path'], ref['sha256'])


def table_rows(table):
    for row in table.find_all('tr'):
        cells = [' '.join(' '.join(td.stripped_strings).split())
                 for td in row.find_all(['td', 'th'], recursive=False)]
        cells = [cell for cell in cells if cell not in ('', '$', '%')]
        if cells:
            yield [cells[0], *re.sub(r'\s*\)', ')', ' '.join(cells[1:])).replace('( ', '(').split()]


def amount(cell):
    if cell in ('—', '–', '-'): return 0
    cell = cell.replace(',', '')
    return -int(cell[1:-1]) if cell.startswith('(') else int(cell)


def parse_products(path):
    soup = BeautifulSoup(path.read_bytes(), 'html.parser')
    candidates = []
    for table in soup.find_all('table'):
        if 'Google Search & other' not in table.get_text():
            continue
        rows = list(table_rows(table))
        products = {}
        for heading, *values in rows:
            key = PRODUCTS.get(re.sub(r' \(\d+\)$', '', heading.lower()))
            if key and values:
                try:
                    products[key] = [amount(value) for value in values]
                except ValueError:
                    continue
        if all(key in products for key in ('search', 'youtube', 'network', 'subscriptions', 'cloud', 'other', 'total')):
            candidates.append(products)
    return max(candidates, key=lambda product: (len(product['total']), len(product)), default={})


def segment_history(filings, statements):
    annual, quarterly = {}, {}
    with ThreadPoolExecutor(max_workers=5) as pool:
        paths = sorted(path for path in filings.glob('*.htm') if re.match(r'^\d{4}-\d\d-\d\d - 10-[KQ] - ', path.name))
        for path, product in zip(paths, pool.map(parse_products, paths)):
            if not product:
                continue
            end, _, filed, accession = path.stem.split(' - ')
            info = {'filed': filed.removeprefix('filed '),
                    'url': f'https://www.sec.gov/Archives/edgar/data/1652044/{accession.replace("-", "")}/' +
                    next((p['url'].rsplit('/', 1)[-1] for mode in statements.values() if isinstance(mode, dict)
                          for p in mode['income'] if p['end'] == end), f'goog-{end.replace("-", "")}.htm')}
            length = len(product['total'])
            if ' - 10-K - ' in path.name:
                for index in range(length):
                    date = f'{int(end[:4]) - length + 1 + index}-12-31'
                    annual[date] = {**info, **{key: values[index] for key, values in product.items() if len(values) == length}}
            else:
                prior = f'{int(end[:4]) - 1}{end[4:]}'
                quarterly.setdefault(prior, {**info, **{key: values[0] for key, values in product.items() if len(values) == length}})
                quarterly[end] = {**info, **{key: values[1] for key, values in product.items() if len(values) == length}}
    for period, table in (('annual', annual), ('quarterly', quarterly)):
        totals = {p['end']: next((r[2] / 1e6 for r in p['rows'] if r[1] == 'Revenue'), None)
                  for p in statements[period]['income']}
        for end, values in table.items():
            if values['total'] != totals[end]:
                raise ValueError(f'Segment revenue does not reconcile against filing statements: {end}')
            subtotal = sum(values[k] for k in ('search', 'youtube', 'network', 'subscriptions', 'cloud', 'other'))
            if abs(values['total'] - subtotal - values.get('hedging', 0)) > 2:
                raise ValueError(f'Segment revenue mix does not reconcile: {end}')
    for end, total in annual.items():
        first_three = [quarterly.get(end[:4] + suffix) for suffix in ('-03-31', '-06-30', '-09-30')]
        if all(first_three):
            quarterly[end] = {key: value - sum(q[key] for q in first_three) for key, value in total.items()
                              if isinstance(value, int) and all(key in q for q in first_three)}
            quarterly[end].update(filed=total['filed'], url=total['url'], derived=True)
    if quarterly.get('2025-12-31', {}).get('total') == 113828:
        quarterly['2025-12-31'].update(filed='2026-02-04', url=Q4_2025, derived=False)
    return {'annual': dict(sorted(annual.items())), 'quarterly': dict(sorted(quarterly.items()))}


def market_data():
    manifest = read_feed('manifest.json')
    if not manifest.get('public_display_approved') or not manifest.get('public_display_basis'):
        raise ValueError('The market feed needs public display approval.')
    register = read_ref(manifest['register'])['instruments']
    items = {item['ticker']: item for item in register if item['ticker'] in SYMBOLS}
    if set(items) != set(SYMBOLS):
        raise ValueError('An exact market listing is missing.')
    with ThreadPoolExecutor(max_workers=10) as pool:
        archive = pool.submit(read_feed, 'nvda-history/2026-11-27/monthly.json')
        histories = dict(zip(items, pool.map(read_ref, (item['history'] for item in items.values()))))
        month_refs = [ref for month, ref in manifest['months'].items() if month >= '2026-10']
        chunks = list(pool.map(read_ref, month_refs))
        latest = read_ref(manifest['latest'])['quotes']
        selected = archive.result()
    index = selected['tickers'].index('GOOGL')
    market_fields = ('Close Date', 'Split-adjusted Close', 'P/E TTM x', 'P/B Latest Filed x',
                     'Cash Dividend Yield TTM %', 'Cash Dividend per Share TTM (Split-Adjusted)',
                     'Estimated or Observed Market Cap USD bn', 'Earnings Disclosure Date', 'Earnings Basis',
                     'Market Cap Basis', 'Shares Source Date', 'TTM Net Income Period End',
                     'Book Equity Period End', 'Book Equity Disclosure Date')
    metrics = [[month, *(fields.get(key, [None] * len(selected['tickers']))[index] for key in market_fields)]
               for month, fields in sorted(selected['months'].items())]
    current_month = max(q['date'] for q in latest.values())[:7]
    series = {}
    for symbol, item in items.items():
        history = histories[symbol]
        if history['id'] != item['id'] or history['basis'] != item['basis']:
            raise ValueError(f'Market listing mismatch: {symbol}')
        points = dict(history['monthly'] + history['weekly'] + history['daily'])
        daily = dict(history['daily'])
        for chunk in chunks:
            daily.update(chunk['series'].get(item['id'], []))
        quote = latest[item['id']]
        points.update(daily)
        points[quote['date']] = quote['close']
        month_end = {}
        for day, price in sorted(points.items()):
            if day >= '2016-12-01':
                month_end[day[:7]] = [day, price]
        if symbol == 'GOOGL':
            for month, day, close, *_ in metrics:
                if day and close and month < selected['asOf'][:7]:
                    month_end[month] = [day, close]
        completed_months = [point for month, point in sorted(month_end.items()) if month < current_month]
        if symbol in CLASSES and any(not 0.4 < b[1] / a[1] < 2.5 for a, b in zip(completed_months, completed_months[1:])):
            raise ValueError(f'Check share class split adjustment: {symbol}')
        series[symbol] = {'monthly': completed_months, 'close': [quote['date'], quote['close']],
                          'url': item['history_url']}
        if symbol in CLASSES:
            series[symbol]['daily'] = sorted(daily.items())
    return series, metrics


def bos_history_inputs():
    data = json.loads((ROOT / 'bos-monthly-history.json').read_text(encoding='utf-8'))
    detail = json.loads((ROOT / 'stocks-beta2-monthly-history.json').read_text(encoding='utf-8'))
    if detail['months'] != data['months']:
        raise ValueError('The BOS projections use different archive calendars.')
    return data, detail


def bos_archive():
    data, detail = bos_history_inputs()
    result = {}
    for symbol in CLASSES:
        _, _, rows, _ = next(row for row in data['listings'] if row[0] == symbol + ' US')
        metrics = {row[0]: row for row in next(item['observations'] for item in detail['securities']
                                             if item['ticker'] == symbol + ' US')}
        result[symbol] = [[*data['months'][index], price, round(price / eps, 1), eps, call,
                           target if isinstance(target, (int, float)) else None,
                           *(metrics[index][position] for position in (5, 3, 2))]
                          for index, price, eps, call, target, _, _ in rows]
    return result


def bos_peer_history():
    data, detail = bos_history_inputs()
    histories = {}
    for symbol in BOS_SYMBOLS:
        listing = symbol + ' US'
        _, currency, rows, _ = next(item for item in data['listings'] if item[0] == listing)
        security = next(item for item in detail['securities'] if item['ticker'] == listing)
        if currency != 'USD' or security['currency'] != 'USD':
            raise ValueError(f'BOS listing currency does not match: {listing}')
        metrics = {row[0]: row for row in security['observations']}
        histories[symbol] = []
        for index, price, _, rating, target, _, _ in rows:
            record = metrics.get(index)
            if record is None or record[1] != price:
                raise ValueError(f'BOS quote does not match the published metrics: {listing}, {data["months"][index]}')
            histories[symbol].append([index, price, record[4], record[5], record[3],
                                      target if isinstance(target, (int, float)) else None, rating])
    return {'periods': data['months'], 'rows': histories}


def latest_bos():
    manifest = read_feed('bos/manifest.json')
    if not manifest.get('publicDisplayApproved'):
        raise ValueError('The BOS coverage feed needs public display approval.')
    ref = manifest['latest']
    edition = read_feed('bos/' + ref['path'], ref['sha256'])
    records = {}
    for symbol in BOS_SYMBOLS:
        record = next(row for row in edition['records'] if row['instrumentId'] == symbol + ' US' and row['ticker'] == symbol + ' US'
                      and row['currency'] == 'USD' and row['instrumentType'] == 'equity')
        if record['priceAsOf'] != edition['priceAsOf']:
            raise ValueError(f'BOS quote date does not match the edition: {symbol}')
        records[symbol] = {key: record.get(key) for key in ('price', 'priceAsOf', 'pe', 'pb', 'rating',
                                                           'fairValueOrTargetPrice', 'sourcePage', 'dividendYieldPct')}
    return {'reportDate': edition['reportDate'], 'priceAsOf': edition['priceAsOf'], 'sourceUrl': edition['sourceUrl'],
            'records': {symbol: records[symbol] for symbol in CLASSES}, 'peerRecords': records}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('filings', type=Path, help='Directory of downloaded Alphabet SEC filing HTML')
    args = parser.parse_args()
    statements = json.loads((ROOT / 'historical-statements' / 'googl.json').read_text(encoding='utf-8'))
    with ThreadPoolExecutor(max_workers=3) as pool:
        segments = pool.submit(segment_history, args.filings, statements)
        market = pool.submit(market_data)
        bos = pool.submit(latest_bos)
        market_series, valuation = market.result()
        payload = {'version': 1, 'segments': segments.result(), 'market': market_series, 'valuation': valuation,
                   'bos': bos_archive(), 'latestBos': bos.result(), 'bosPeers': bos_peer_history(),
                   'comparisonFacts': COMPARISON_FACTS}
    (ROOT / 'alphabet-history.json').write_text(json.dumps(payload, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
