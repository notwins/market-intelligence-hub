"""Project primary statement figures from local public filings, with original source links."""

import argparse
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
import csv
from datetime import date
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from build_nvda_history import public_url
from alibaba_filing_reconciliations import reconcile_alibaba
from alphabet_filing_reconciliations import reconcile_alphabet


RELEASE_URL = ('https://nvidianews.nvidia.com/news/'
               'nvidia-announces-financial-results-for-third-quarter-fiscal-2027')
RELEASE_DATE = '2026-10-25'
SOURCE_SECTIONS = {
    'income_statement': 'income', 'balance_sheet': 'balance', 'cash_flow_statement': 'cash',
}
ANCHORS = {
    'income': (r'\b(revenues?|net sales|sales revenues|turnover|sales)\b',
               r'\b(net income|net loss|net \(loss\)|net \(income\)|profit for the (year|period)|net profit|profit.*attributable)\b',
               r'\b(earnings|income|loss|profit).*per (common |ordinary )?share\b|\bdiluted\b'),
    'balance': (r'^total assets$', r'^(total (current )?liabilities|shareholders[’\'] equity)',
                r'cash (and cash equivalents|and equivalents)|^cash and due from banks'),
    'cash': (r'cash.*(?:operating activities|from operations)', r'cash.*investing', r'cash.*financing'),
}
CURRENCIES = {'ASML': 'EUR', 'BABA': 'CNY', 'TSM': 'TWD', '005930': 'KRW', 'SKHY': 'KRW',
              '688256': 'CNY', '06082': 'CNY'}
ALIASES = {
    '005930': ['SMSN LI', '005930.KS'], 'SKHY': ['SKHY US', '000660.KS'],
    '06082': ['6082.HK', '06082.HK'], '688256': ['688256.SS'],
    'GOOGL': ['GOOG US', 'GOOG'], 'ASML': ['ASML NA', 'ASML.AS'],
    'BABA': ['9988 HK', '9988.HK', '09988.HK'], 'TSM': ['2330 TT', '2330.TW'],
}
SCALE = re.compile(r'\b(in|stated in|amounts in)\s*(?:(?:US|NT|HK)\s*\$\s*|USD\s+|RMB\s+|EUR\s+|€\s*|\$\s*)?(millions?|thousands?)\b', re.I)
NUMBER = re.compile(r'^(?:[+−-]?\(?\s*\d[\d,]*(?:\.\d+)?\s*\)?|[-–—−])$')
PER_SHARE = re.compile(r'per (?:common |ordinary |diluted )?share|per ads|\beps\b', re.I)
SHARES = re.compile(r'weighted.?average|shares used|share count|^shares outstanding', re.I)


def clean(value):
    return ' '.join(value.replace('\u200b', '').split())


class Tables(HTMLParser):
    """Collect top-level cells in each table, keeping its preceding unit caption."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables = []
        self.stack = []
        self.recent = ''
        self.ignored = 0

    def handle_starttag(self, tag, attrs):
        if tag in {'script', 'style', 'ix:header'}:
            self.ignored += 1
        if self.ignored:
            return
        if tag == 'table':
            self.stack.append({'caption': self.recent[-700:], 'rows': [], 'row': None, 'cell': None})
        elif self.stack:
            state = self.stack[-1]
            if tag == 'tr':
                state['row'] = []
            elif tag in {'td', 'th'} and state['row'] is not None:
                state['cell'] = []
            elif tag == 'br' and state['cell'] is not None:
                state['cell'].append(' ')

    def handle_endtag(self, tag):
        if tag in {'script', 'style', 'ix:header'}:
            self.ignored = max(0, self.ignored - 1)
        if self.ignored or not self.stack:
            return
        state = self.stack[-1]
        if tag in {'td', 'th'} and state['cell'] is not None:
            state['row'].append(clean(''.join(state['cell'])))
            state['cell'] = None
        elif tag == 'tr' and state['row'] is not None:
            state['rows'].append(state['row'])
            state['row'] = None
        elif tag == 'table':
            self.tables.append((state['caption'], state['rows']))
            self.stack.pop()

    def handle_data(self, value):
        if self.ignored:
            return
        if self.stack:
            cell = self.stack[-1]['cell']
            if cell is not None:
                cell.append(value)
        else:
            self.recent = (self.recent + ' ' + value)[-1200:]


def number(text):
    text = text.strip().replace('−', '-').replace(',', '').replace(' ', '')
    if text in {'-', '–', '—'}:
        return 0
    if text.startswith('(') or text.endswith(')'):
        return -float(text.strip('()'))
    return float(text)


def row_key(label, group):
    name = re.sub(r'[^\w]+', ' ', label.lower()).strip()
    return f'{group}/{name}'


def group_rows(kind, rows):
    """Attach detail rows to the subtotals present on the issuer's own statement."""
    result, group, subhead = [], '', ''
    for label, values, unit in rows:
        low = label.lower().rstrip(':')
        if not values:
            heading = next((name for name, pattern in {
                'Operating activities': r'^(?:cash flows from )?(?:operating activit|operations)$|operating activities$',
                'Investing activities': r'^investing$|^(?:cash flows from )?investing activities$',
                'Financing activities': r'^financing$|^(?:cash flows from )?financing activities$',
                'Working capital': r'^changes in .*(?:assets|liabilities|capital)',
                'Reconciliation adjustments': r'^adjustments to reconcile',
                'Assets': r'^assets$', 'Liabilities': r'^liabilities(?: and .*(?:equity|deficit))?$',
                'Current assets': r'^current assets$', 'Non-current assets': r'^(?:non.?current|long.term) assets$',
                'Current liabilities': r'^current liabilities$', 'Non-current liabilities': r'^(?:non.?current|long.term) liabilities$',
                'Equity': r'^(?:(?:total )?(?:shareholders|stockholders)[’\']? )?equity$',
                'Weighted average shares': r'weighted.?average|shares used',
                'Earnings per share': r'per (?:common |ordinary )?share|earnings per (?:ads|adr)',
                'Supplemental disclosures': r'^supplement(?:al|ary)',
                'Operating expenses': r'^operating expenses',
            }.items() if re.search(pattern, low)), None)
            if heading:
                if heading in {'Working capital', 'Reconciliation adjustments'} and group == 'Operating activities':
                    subhead = heading
                else:
                    group, subhead = heading, ''
            continue

        if kind == 'balance':
            if low == 'total assets':
                group, subhead = 'Assets', ''
            elif low.startswith(('total liabilities and ', 'total liabilities &')):
                group, subhead = '', ''
            elif low == 'total liabilities':
                group, subhead = 'Liabilities', ''
            elif low == 'total current assets':
                group, subhead = 'Current assets', ''
            elif low == 'total current liabilities':
                group, subhead = 'Current liabilities', ''
            elif re.match(r'^total (?:non.?current|long.term) (assets|liabilities)', low):
                group, subhead = ('Non-current assets' if 'assets' in low else 'Non-current liabilities'), ''
            elif low.startswith(('total ', 'shareholders', 'stockholders')) and ('equity' in low or 'deficit' in low):
                group, subhead = 'Equity', ''

        if kind == 'cash':
            activity = next((name for name in ('Operating', 'Investing', 'Financing')
                             if re.search(r'^(?:net )?cash.*' + (r'(?:operating activities|from operations)'
                                          if name == 'Operating' else name.lower()), low)
                             and 'discontinued operations' not in low), None)
            if activity:
                group, subhead = activity + ' activities', ''
            elif re.search(r'(?:beginning|end) of (?:period|year)|(?:increase|decrease|change) in cash|exchange rate', low):
                group, subhead = 'Cash reconciliation', ''

        if kind == 'income' and re.match(r'^(?:revenue|income|profit|loss|net income|net loss|operating income|operating profit|other income|interest|provision for income|gross profit)', low):
            group, subhead = '', ''
        if label.lower() in {'basic', 'diluted'}:
            if unit in {'shares', 'per share'}:
                group = 'Weighted average shares' if unit == 'shares' else 'Earnings per share'
                label = f'{group} – {label}'
        parent = group + ('/' + subhead if subhead else '')
        result.append((parent, label, values, unit))

        if kind == 'balance' and low == 'total current assets':
            group = 'Non-current assets'
        elif kind == 'balance' and low == 'total current liabilities':
            group = 'Non-current liabilities'
    return result


def statement_rows(table, kind, currency):
    caption, raw = table
    header = ' '.join(' '.join(row) for row in raw[:9])
    scales = SCALE.findall(header)
    if not scales:
        scales = SCALE.findall(caption)
    if not scales:
        return []
    scale = 1_000_000 if scales[-1][1].lower().startswith('million') else 1_000
    share_heading = ''
    result = []
    for original in raw:
        start = next((i for i, cell in enumerate(original) if cell), len(original))
        row = original[start:]
        if not row or not re.search(r'[^\W\d_]', row[0]):
            continue
        label = re.sub(r'\s*\([0-9]{1,2}\)\s*$', '', row[0])
        if len(label) > 155:
            continue
        numeric = [cell.strip('$€¥₩£ ') for cell in row[1:]]
        values = [number(cell) for cell in numeric if NUMBER.fullmatch(cell)]
        low = label.lower()
        if not values:
            if kind == 'income' and not low.startswith('('):
                if SHARES.search(low):
                    share_heading = 'shares'
                elif PER_SHARE.search(low):
                    share_heading = 'per share'
            result.append((label, [], currency))
            continue
        if re.match(r'^(?:fiscal |year ended|quarter ended|years ended|as of|three months|nine months|six months|months ended|\d)', low):
            continue
        unit = ('per share' if PER_SHARE.search(low) else 'shares' if SHARES.search(low)
                else share_heading if low in {'basic', 'diluted'} and share_heading else currency)
        factor = 1 if unit == 'per share' else scale
        result.append((label, [round(value * factor, 7) for value in values], unit))
    return result


def extract_html(path, row):
    parser = Tables()
    parser.feed(path.read_text(encoding='utf-8-sig', errors='replace'))
    currency = CURRENCIES.get(row['ticker'], 'USD')
    candidates = {}
    for kind, patterns in ANCHORS.items():
        options = []
        for table in parser.tables:
            if not 10 <= len(table[1]) <= 100:
                continue
            # Require the core rows to occur in the same table.
            labels = [next((value.lower().rstrip(':') for value in row if value), '') for row in table[1]]
            if not all(any(re.search(pattern, label) for label in labels) for pattern in patterns):
                continue
            figures = statement_rows(table, kind, currency)
            if not all(any(values and re.search(pattern, label.lower().rstrip(':'))
                           for label, values, _ in figures) for pattern in patterns):
                continue
            title = ' '.join(' '.join(r) for r in table[1][:5])
            explicit = re.search({
                'income': r'consolidated (?:statements? of )?(?:income|operations|profit)',
                'balance': r'consolidated balance sheets?',
                'cash': r'consolidated (?:statements? of )?cash flows?',
            }[kind], title, re.I)
            if row['form'] == 'Issuer earnings release' and not explicit:
                continue
            if re.search(r'segment results|non-gaap|summary results', title, re.I) and not explicit:
                continue
            options.append((bool(explicit), group_rows(kind, figures)))
        if options:
            candidates[kind] = max(options, key=lambda choice: choice[0])[1]
    return candidates


def valid_link(value):
    return bool(public_url(value))


def filing_record(row, label, report, column=0, basis=''):
    return {
        'label': label, 'end': row['period_end'], 'filed': row['filing_date'],
        'form': row['form'], 'url': row['source_url'], 'basis': basis,
        'rows': [[g, name, values[column], unit] for g, name, values, unit in report if len(values) > column],
    }


def month_difference(start, end):
    return (end.year - start.year) * 12 + end.month - start.month


def fiscal_label(end, ends, ticker, form):
    day = date.fromisoformat(end)
    if form in {'10-K', '20-F'} or form.startswith('Annual'):
        return str(day.year)
    if ticker == 'NVDA':
        offset = (day.month - 1) % 12
        return f'Q{round(offset / 3)} {day.year + 1}'
    prior = next((d for d in reversed(ends) if d < day and month_difference(d, day) <= 11), None)
    if not prior:
        following = next((d for d in ends if d > day and month_difference(day, d) <= 11), None)
        if not following:
            return end
        return f'Q{4 - round(month_difference(day, following) / 3)} {following.year}'
    quarter = round(month_difference(prior, day) / 3)
    if not 1 <= quarter <= 3:
        return end
    year = prior.year + 1
    return f'Q{quarter} {year}'


def quarter_record(row, label, kind, rows, previous):
    record = filing_record(row, label, rows)
    if kind != 'cash' or not re.match(r'^Q[23] ', label):
        return record
    prev_rows = {row_key(name, g): (values[0], unit) for g, name, values, unit in previous or [] if values}
    standalone = []
    for group, name, amount, unit in record['rows']:
        prior = prev_rows.get(row_key(name, group))
        if re.search(r'(?:end|beginning) of (?:period|year)', name, re.I):
            if 'beginning' in name.lower():
                end_cash = next((value for key, (value, u) in prev_rows.items()
                                 if re.search(r'\bend of (?:period|year)', key) and unit == u), None)
                if end_cash is None:
                    continue
                amount = end_cash
        elif prior and prior[1] == unit:
            amount -= prior[0]
        else:
            continue
        standalone.append([group, name, round(amount, 7), unit])
    if len(standalone) >= 6:
        record.update(rows=standalone, basis='Quarter derived from successive year-to-date filings')
        return record
    return None


def read_archive_reports(root, release):
    with (root / 'Filing Index.csv').open(encoding='utf-8-sig', newline='') as stream:
        filings = list(csv.DictReader(stream))
    filings.append(dict(ticker='NVDA', company='NVIDIA', form='Issuer earnings release',
                        period_end=RELEASE_DATE, filing_date='2026-11-17', source_url=RELEASE_URL,
                        relative_path=str(release)))
    by_ticker = defaultdict(list)
    for row in filings:
        by_ticker[row['ticker']].append(row)
    jobs = [(root, ticker, sources) for ticker, sources in by_ticker.items()]
    with ProcessPoolExecutor(max_workers=4) as workers:
        return dict(workers.map(archive_company, jobs))


def archive_company(job):
    root, ticker, sources = job
    company = dict(name=sources[0]['company'], quarterly={}, annual={})
    annual = sorted(date.fromisoformat(row['period_end']) for row in sources
                    if row['form'] in {'10-K', '20-F'} or row['form'].startswith('Annual'))
    previous = {}
    for row in sorted(sources, key=lambda row: row['period_end']):
        path = root / row['relative_path']
        if path.suffix.lower() not in {'.htm', '.html'} or not valid_link(row['source_url']):
            continue
        reports = extract_html(path, row)
        label = fiscal_label(row['period_end'], annual, ticker, row['form'])
        is_annual = label.isdigit() and len(label) == 4
        for kind, rows in reports.items():
            if is_annual:
                record = filing_record(row, 'FY ' + label, rows)
                company['annual'].setdefault(kind, {})[row['period_end']] = record
                if kind == 'balance':
                    company['quarterly'].setdefault(kind, {})[row['period_end']] = {
                        **record, 'label': 'Q4 ' + label}
                continue
            if kind == 'cash' and row['form'] == 'Issuer earnings release':
                record = filing_record(row, label, rows, basis='Standalone quarter from issuer earnings release')
            else:
                record = quarter_record(row, label, kind, rows, previous.get((label[1:2], label[-4:])))
            if kind == 'cash' and re.match(r'^Q[12] ', label):
                previous[(str(int(label[1]) + 1), label[-4:])] = rows
            if record:
                company['quarterly'].setdefault(kind, {})[row['period_end']] = record
    print(ticker, *(f'{freq} ' + '/'.join(str(len(company[freq].get(k, {}))) for k in ANCHORS)
                    for freq in ('annual', 'quarterly')), flush=True)
    return ticker, company


PEER_SECTIONS = {'Income statement': 'income', 'Balance sheet': 'balance', 'Cash flow': 'cash'}
CHECK_ROWS = {
    'income': {
        'Revenue': r'^(?:(?:total )?(?:net )?(?:revenue[s]?|sales)|turnover)$',
        'Gross profit': r'^gross (?:profit|margin)$',
        'Operating income': r'^(?:operating (?:income|profit)|income from operations)$',
        'Consolidated net income': r'^net income$',
    },
    'balance': {'Total assets': r'^total assets$', 'Total current assets': r'^total current assets$'},
    'cash': {'Operating cash flow': r'^net cash .*?(?:operating activities|from operations)$'},
}
HISTORY_GROUPS = {
    'income': {
        'Operating expenses': r'research and development|administrative|marketing|operating expenses',
        'Per-share and share data': r'(?:EPS|weighted.average shares)',
    },
    'balance': {
        'Current assets': r'cash and cash|short-term investments|receivables|inventories|^total current assets$',
        'Non-current assets': r'property, plant|goodwill|intangibles',
        'Assets': r'^total assets$',
        'Current liabilities': r'accounts payable|current debt|deferred revenue|^total current liabilities$',
        'Non-current liabilities': r'long-term debt',
        'Liabilities': r'^total liabilities$',
        'Equity': r'equity|retained earnings|common shares',
    },
    'cash': {
        'Operating activities': r'^operating cash flow$|depreciation|stock-based compensation',
        'Investing activities': r'^investing cash flow$|capital expenditures|business acquisitions',
        'Financing activities': r'^financing cash flow$|dividends paid|repurchases|debt issuance|debt repayments',
        'Cash reconciliation': r'^change in cash',
    },
}


def series_value(period, field, index):
    series = period.get(field, [])
    return series[index] if index < len(series) else None


def supplement_peer_history(result, path):
    """Fill gaps from the Hub's dated, public filing-derived peer history."""
    snapshot = json.loads(path.read_text(encoding='utf-8-sig'))
    ends = defaultdict(list)
    for period, values in snapshot['periods'].items():
        if period.startswith('Annual '):
            for i, company in enumerate(snapshot['companies']):
                end = series_value(values, 'Period ending', i)
                if end:
                    ends[company['ticker']].append(date.fromisoformat(end))
    for label, period in reversed(list(snapshot['periods'].items())):
        if label.startswith('Latest '):
            continue
        frequency = 'annual' if label.startswith('Annual ') else 'interim' if label.startswith('Half-year ') else 'quarterly'
        for i, issuer in enumerate(snapshot['companies']):
            end = series_value(period, 'Period ending', i)
            if not end:
                continue
            url = series_value(period, 'Source document', i)
            if not url or not valid_link(url):
                continue
            ticker = issuer['ticker']
            form = series_value(period, 'Form or source type', i)
            currency = series_value(period, 'Reporting currency', i)
            if not form or not currency:
                continue
            company = result[ticker]
            if frequency == 'annual':
                fiscal = 'FY ' + end[:4]
            elif frequency == 'interim':
                fiscal = label.replace('Half-year ', '')
            elif date.fromisoformat(end) in ends[ticker]:
                fiscal = 'Q4 ' + end[:4]
            else:
                fiscal = fiscal_label(end, sorted(ends[ticker]), ticker, 'Interim')
            rows = defaultdict(list)
            for key, series in period.items():
                section, separator, field = key.partition(' / ')
                if not separator or section not in PEER_SECTIONS or i >= len(series) or series[i] is None:
                    continue
                kind = PEER_SECTIONS[section]
                name, unit = field.split(' (', 1)
                unit = 'per share' if unit.startswith('reporting currency per') else 'shares' if unit.startswith('million shares') else currency
                group = next((g for g, pattern in HISTORY_GROUPS[kind].items() if re.search(pattern, name, re.I)), '')
                value = round(series[i] * (1 if unit == 'per share' else 1_000_000), 6)
                rows[kind].append([group, name, value, unit])
            for kind, values in rows.items():
                target = company.setdefault(frequency, {}).setdefault(kind, {})
                primary = target.get(end)
                checks = {name: amount for _, name, amount, unit in values if unit == currency}
                if primary:
                    # Exact same-basis headline totals catch shifted table columns and wrong scales.
                    agreement = [
                        abs(amount - checks[headline]) <= max(1500, abs(checks[headline]) * .002)
                        for headline, regex in CHECK_ROWS[kind].items() if headline in checks
                        for _, name, amount, unit in primary['rows'] if re.fullmatch(regex, name, re.I) and unit == currency
                    ]
                    if all(agreement):
                        continue
                    print(f'{ticker} {end} {kind}: using reconciled peer snapshot', flush=True)
                basis = 'Selected figures from the linked filing'
                if frequency == 'quarterly' and fiscal.startswith('Q4 ') and form in {'10-K', '20-F', 'Annual Report', 'Annual Business Report'} and kind != 'balance':
                    basis = 'Fourth quarter reconciled from annual and interim figures'
                target[end] = dict(label=fiscal, end=end, filed=series_value(period, 'Filing or release date', i),
                                   form=form, url=url, basis=basis, rows=values)


def top_quarter_reports(root, result, listings):
    with (root / 'Top 110 Quarterly Filing Index.csv').open(encoding='utf-8-sig', newline='') as stream:
        filing_rows = list(csv.DictReader(stream))
    known = {key for key, *_ in listings}
    filings = {row['accession']: row for row in filing_rows if row['accession']}
    periods = defaultdict(lambda: defaultdict(dict))
    with (root / 'Quarterly Statement and Note Facts.csv').open(encoding='utf-8-sig', newline='') as stream:
        for fact in csv.DictReader(stream):
            section, accession = fact['section'], fact['accession']
            if section not in SOURCE_SECTIONS or accession not in filings:
                continue
            if not fact['value_numeric'] or not fact['source_label'] or fact['dimensions_json'] != '[]':
                continue
            unit = fact['unit']
            if unit.startswith('iso4217:'):
                unit = 'per share' if '/xbrli:shares' in unit else unit.split(':')[1]
            elif unit == 'xbrli:shares':
                unit = 'shares'
            else:
                continue
            basis = fact['period_relation']
            if basis not in {'current_quarter', 'prior_year_quarter', 'current_quarter_close', 'current_ytd', 'prior_year_ytd', 'prior_fy_close'}:
                continue
            kind = SOURCE_SECTIONS[section]
            label = clean(fact['source_label'])
            if len(label) > 155:
                continue
            target = periods[accession][kind].setdefault(basis, {})
            value = float(fact['value_numeric'])
            displayed = fact['displayed_value'].strip('$€¥£ ')
            if value and NUMBER.fullmatch(displayed) and number(displayed) < 0:
                value = -abs(value)
            if value == value and abs(value) < 1e16:
                target.setdefault((label, unit), value)

    for filing in filing_rows:
        key = filing['listing']
        if key not in known or not valid_link(filing['source_url']):
            continue
        if not filing['fiscal_year'].isdigit():
            continue
        ticker = key.split()[0] if key.endswith(' US') else key
        alias = next((ticker for ticker, names in ALIASES.items() if key in names), ticker)
        report_set = periods.get(filing['accession'])
        if not report_set:
            continue
        company = result.setdefault(alias, dict(name=filing['name'], quarterly={}, annual={}))
        row = dict(period_end=filing['period_end'], form=filing['form'],
                   filing_date=filing['filed_date'], source_url=filing['source_url'])
        for kind, observations in report_set.items():
            shared = company['quarterly'].setdefault(kind, {})
            for role, end, label, note in (
                ('current_quarter', row['period_end'], f"{filing['fiscal_period']} {filing['fiscal_year']}", 'Tagged values from the filing'),
                ('prior_year_quarter', filing['prior_year_quarter_end'],
                 f"{filing['fiscal_period']} {int(filing['fiscal_year']) - 1}", 'Prior-year comparison in linked filing'),
                ('current_quarter_close', row['period_end'], f"{filing['fiscal_period']} {filing['fiscal_year']}", 'Tagged values from the filing'),
                ('current_ytd', row['period_end'], f"{filing['fiscal_period']} {filing['fiscal_year']}",
                 'Year-to-date cash flow as filed'),
            ):
                if kind != 'cash' and role == 'current_ytd':
                    continue
                facts = observations.get(role)
                if not facts or not end or end in shared:
                    continue
                rows = group_rows(kind, [(label, [value], unit) for (label, unit), value in facts.items()])
                shared[end] = filing_record({**row, 'period_end': end}, label, rows, basis=note)
    return result


def write_bundle(result, listings, destination):
    destination.mkdir(parents=True, exist_ok=True)
    directory, index = {}, {}
    known = {key for key, *_ in listings}
    for ticker, company in sorted(result.items()):
        if not any(reports for frequency in ('quarterly', 'annual', 'interim') for reports in company.get(frequency, {}).values()):
            continue
        slug = re.sub(r'[^a-z0-9]+', '-', ticker.lower())
        for freq in (key for key in ('quarterly', 'annual', 'interim') if key in company):
            company[freq] = {kind: sorted(periods.values(), key=lambda period: period['end'], reverse=True)
                             for kind, periods in company[freq].items() if periods}
        if ticker == 'GOOGL':
            reconcile_alphabet(company)
        if ticker == 'BABA':
            reconcile_alibaba(company)
        (destination / f'{slug}.json').write_text(json.dumps(company, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + '\n',
                                                  encoding='utf-8')
        names = [ticker, ticker + ' US', *ALIASES.get(ticker, [])] if ' ' not in ticker else [ticker]
        for name in names:
            if ' ' not in name or name in known:
                index[name] = slug
                if name.endswith(' US') and '/' in name:
                    index[name.split()[0].replace('/', '.')] = slug
        directory[slug] = company['name']
    (destination / 'index.json').write_text(json.dumps({'listings': index, 'issuers': directory}, ensure_ascii=False,
                                                       separators=(',', ':'), allow_nan=False) + '\n', encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('peer_archive', type=Path)
    parser.add_argument('quarter_archive', type=Path)
    parser.add_argument('nvidia_release', type=Path)
    parser.add_argument('reviewed_peer_history', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    directory = Path(__file__).resolve().parents[1] / 'site/data/company-fundamentals-listings.json'
    listings = json.loads(directory.read_text(encoding='utf-8'))
    companies = read_archive_reports(args.peer_archive, args.nvidia_release.resolve())
    supplement_peer_history(companies, args.reviewed_peer_history)
    write_bundle(top_quarter_reports(args.quarter_archive, companies, listings), listings, args.destination)


if __name__ == '__main__':
    main()
