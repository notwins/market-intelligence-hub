"""Publish dated end-of-day security prices from TreasuryDirect FedInvest."""

import argparse
import json
import math
import re
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from http.cookiejar import CookieJar
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import HTTPCookieProcessor, Request, build_opener

from refresh_treasury_catalogue import isin_for

BASE = 'https://www.treasurydirect.gov/GA-FI/FedInvest/'
TODAY_URL = BASE + 'todaySecurityPriceDate.htm'
DATE_URL = BASE + 'selectSecurityPriceDate'
DESTINATION = Path(__file__).resolve().parents[1] / 'site/data/fedinvest-eod.json'
COLUMNS = ['CUSIP', 'SECURITY TYPE', 'RATE', 'MATURITY DATE', 'CALL DATE', 'BUY', 'SELL', 'END OF DAY']
RETENTION_DAYS = 180


class PricePage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.day = None
        self.rows = []
        self.table = False
        self.row = None
        self.fragments = None

    def handle_starttag(self, tag, attrs):
        if tag == 'table':
            self.table = 'data1' in dict(attrs).get('class', '').split()
        elif self.table and tag == 'tr':
            self.row = []
        if tag == 'h2' or (tag in ('th', 'td') and self.row is not None):
            self.fragments = []

    def handle_data(self, text):
        if self.fragments is not None:
            self.fragments.append(text)

    def handle_endtag(self, tag):
        if self.fragments is not None and tag in ('h2', 'th', 'td'):
            value = ' '.join(''.join(self.fragments).split())
            if tag == 'h2' and value.startswith('Prices For:'):
                self.day = datetime.strptime(value.removeprefix('Prices For:').strip(), '%B %d, %Y').date()
            elif self.row is not None:
                self.row.append(value)
            self.fragments = None
        if tag == 'tr' and self.row is not None:
            self.rows.append(self.row)
            self.row = None
        elif tag == 'table':
            self.table = False


class DateForm(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_form = False
        self.token = None

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == 'form':
            self.in_form = (fields.get('id') == 'fromToDate'
                            and fields.get('action') == '/GA-FI/FedInvest/selectSecurityPriceDate'
                            and fields.get('method', '').lower() == 'post')
        if self.in_form and tag == 'input' and fields.get('name') == '_csrf':
            self.token = fields.get('value')

    def handle_endtag(self, tag):
        if tag == 'form':
            self.in_form = False


def parse_prices(html, today, requested=None):
    page = PricePage()
    page.feed(html)
    if page.day is None or page.day > today or (requested is not None and page.day != requested):
        raise ValueError('FedInvest did not return the expected price date')
    if not page.rows or page.rows[0] != COLUMNS:
        raise ValueError('FedInvest price columns changed')
    prices = {}
    for row in page.rows[1:]:
        if len(row) != len(COLUMNS):
            raise ValueError('Unexpected FedInvest price row')
        cusip, _, _, maturity, _, _, _, end_of_day = row
        if not cusip.startswith('912') or not end_of_day:
            continue
        price = float(end_of_day)
        if not math.isfinite(price) or price < 0:
            raise ValueError('Invalid FedInvest price')
        if price == 0 or datetime.strptime(maturity, '%m/%d/%Y').date() < page.day:
            continue
        isin = isin_for(cusip)
        if isin in prices:
            raise ValueError('Duplicate FedInvest security on price date')
        prices[isin] = price
    return page.day, {'date': page.day.isoformat(), 'prices': sorted(prices.items())}


def download(opener, url, fields=None):
    headers = {'Accept': 'text/html', 'User-Agent': 'Market-Intelligence-Hub/1.0'}
    if fields is not None:
        headers['Referer'] = DATE_URL
    request = Request(url, data=urlencode(fields).encode('ascii') if fields is not None else None, headers=headers)
    with opener.open(request, timeout=15) as response:
        body = response.read(2_000_001)
    if len(body) > 2_000_000:
        raise ValueError('FedInvest response exceeded the size limit')
    return body.decode('utf-8')


def historical_prices(opener, requested, today):
    form = DateForm()
    form.feed(download(opener, DATE_URL))
    if not form.token:
        raise ValueError('FedInvest historical date form changed')
    html = download(opener, DATE_URL, {'priceDate': requested.isoformat(), 'submit': 'Show Prices', '_csrf': form.token})
    return parse_prices(html, today, requested)[1]


def refresh(destination, today, requested=None):
    previous = json.loads(destination.read_text(encoding='utf-8')) if destination.exists() else None
    saved = previous['observations'] if previous else []
    latest = date.fromisoformat(saved[-1]['date']) if saved else date.min
    opener = build_opener(HTTPCookieProcessor(CookieJar()))
    if requested is not None:
        if requested > today:
            raise ValueError('FedInvest price date cannot be in the future')
        observation = historical_prices(opener, requested, today)
    else:
        reported, observation = parse_prices(download(opener, TODAY_URL), today)
        # Today's form can show the next session or an empty holiday before a close is posted.
        if not observation['prices']:
            for offset in range(1, 5):
                prior = reported - timedelta(days=offset)
                if prior <= latest:
                    break
                if prior.weekday() >= 5:
                    continue
                try:
                    observation = historical_prices(opener, prior, today)
                except ValueError:
                    # Dates without a published price page can occur on market holidays.
                    continue
                if observation['prices']:
                    break

    if not observation['prices'] or (requested is None and observation['date'] < latest.isoformat()):
        if not saved:
            raise ValueError('No FedInvest closing prices available')
        print(f'No new FedInvest close available. Retained {latest.isoformat()}.')
        return
    # A partial correction to the same session must not remove a previously published mark.
    prior = next((record for record in saved if record['date'] == observation['date']), None)
    prices = dict(prior['prices']) if prior else {}
    prices.update(observation['prices'])
    observation['prices'] = [list(pair) for pair in sorted(prices.items())]
    by_date = {record['date']: record for record in saved}
    by_date[observation['date']] = observation
    cutoff = (date.fromisoformat(max(by_date)) - timedelta(days=RETENTION_DAYS)).isoformat()
    snapshot = {
        'schema_version': 1,
        'source_url': TODAY_URL,
        'observations': [by_date[day] for day in sorted(by_date) if day >= cutoff],
    }
    if snapshot != previous:
        candidate = destination.with_suffix('.tmp')
        try:
            candidate.write_text(json.dumps(snapshot, separators=(',', ':')) + '\n', encoding='utf-8')
            candidate.replace(destination)
        finally:
            candidate.unlink(missing_ok=True)
    print(f"FedInvest end-of-day prices for {observation['date']}: {len(prices)} securities.")


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--date', type=date.fromisoformat, help='Retrieve an official past close (YYYY-MM-DD).')
    refresh(DESTINATION, datetime.now(timezone.utc).date(), cli.parse_args().date)
