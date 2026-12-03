"""Build the SG-STATS release from the research catalog and normalized CSVs."""

import argparse
import csv
import json
import re
from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
CSV_FIELDS = ['series_id', 'date', 'period', 'value', 'status', 'source_flag']
STATUSES = {
    'published', 'actual', 'revised_estimate', 'budget_estimate', 'original_budget', 'derived',
}
TOPICS = {
    'inflation': ['M213751', 'M213781', 'M213891'],
    'employment': [
        'M182841', 'M183891', 'MOM-EMP-CHG-Q', 'MOM-EMP-CHANGE-RES-A',
        'MOM-EMP-LEVEL-A', 'MOM-EMP-LEVEL-RES-A', 'MOM-EMP-LFS-A', 'M184101',
    ],
    'unemployment': [
        'M182332', 'M183401', 'MOM-UNEMP-M', 'MOM-UNEMP-HIST', 'MOM-UNEMP-OVERALL-A',
        'MOM-UNEMP-OVERALL-Q', 'MOM-UNEMP-RESIDENT-A', 'MOM-UNEMP-RESIDENT-Q',
        'MOM-UNEMP-CITIZEN-A', 'MOM-UNEMP-CITIZEN-Q',
    ],
    'labour': ['M184071', 'M183911', 'M181641'],
    'revenue': ['M130501', 'M130571', 'MOF-REVENUE'],
    'budget': ['AGD-AUDITED-OUTTURN', 'M130561', 'M130581', 'MOF-EXPENDITURE',
               'MOF-FISCAL', 'MOF-ORIGINAL-BUDGET', 'M130621', 'MOF-MANPOWER'],
    'gdp': ['M015911', 'M015661'],
    'activity': ['M602211', 'M602212', 'M355351', 'M602121', 'M602122'],
    'trade': ['NODX-PRODUCTS', 'M451001', 'M451002', 'M451301', 'NON-OIL-IMPORTS'],
    'banking': [
        'MAS-BANK-BALANCE-SHEET', 'MAS-RESIDENT-LOANS', 'MAS-MONEY-DBU', 'MAS-MONEY-DBU-ACU',
        'MAS-DEPOSITS-DBU', 'MAS-LOANS-DBU', 'MAS-LOANS-ACU', 'M701111',
    ],
    'rates': ['MAS-SGS-D', 'MAS-SGS-M', 'MAS-SORA-D', 'MAS-SORA-M'],
    'fx': ['M700851', 'M700051'],
    'reserves': ['MAS-RESERVES', 'M701211', 'MAS-RESERVES-HISTORICAL'],
    'institutions': ['GIC-REAL-RETURN'],
}
FEATURED = {
    'M213781-1': ('Headline inflation', 'cpi all items consumer price index yoy'),
    'MOM-EMP-LEVEL-A-TOTAL': ('Total employment at year-end', 'jobs employed including MDW'),
    'MOM-UNEMP-M-OVERALL-UNEMPLOYMENT-RATE': ('Overall unemployment rate', 'monthly jobless'),
    'M130501-1': ('Government operating revenue', 'total income monthly'),
    'MOF-FISCAL-OVERALL-FISCAL-POSITION': ('Overall fiscal position', 'budget balance deficit surplus'),
    'M213891-1.2': ('MAS core inflation', 'core cpi yoy'),
    'M213751-1': ('All-items consumer price index', 'headline cpi index 2024'),
    'MOM-EMP-CHG-Q-TOTAL-EXCL-MDW': (
        'Employment change excluding migrant domestic workers', 'jobs quarterly change MDW'),
    'MOM-UNEMP-OVERALL-Q-SEASONALLY-ADJUSTED-UNEMPLOYMENT-RATE': (
        'Overall unemployment rate', 'quarterly jobless'),
    'MOF-FISCAL-OPERATING-REVENUE': ('Government operating revenue', 'total income annual'),
    'MOF-FISCAL-TOTAL-EXPENDITURE': ('Total government expenditure', 'spending fiscal budget'),
    'MOF-FISCAL-NET-INVESTMENT-INCOME-RETURNS-CONTRIBUTION': (
        'Net Investment Returns Contribution', 'NIRC reserves budget'),
    'MOF-ORIGINAL-BUDGET-TOTAL-EXPENDITURE': ('Total expenditure, original Budget', 'spending'),
    'AGD-AUDITED-OUTTURN-FISCAL-POSITION': ('Overall fiscal position, audited', 'budget actuals'),
    'M184101-1': ('Mean monthly income of employed residents', 'wages earnings salary'),
    'M184071-1': ('Total job vacancies', 'job openings labour demand'),
    'M183911-1': ('Total retrenchments', 'layoffs redundancy'),
    'M181641-2': ('Job vacancies per unemployed person', 'seasonally adjusted labour tightness'),
    'M015911-1': ('Real GDP growth', 'gross domestic product real GDP year over year yoy'),
    'M015661-1': ('Real GDP', 'gross domestic product GDP level'),
    'M355351-1': ('Industrial production index', 'manufacturing output IIP'),
    'M602121-1': ('Retail sales index', 'total retail sales RSI'),
    'M602211-1': ('Food and beverage services sales index', 'total F&B activity sales'),
    'M451301-1': ('Non-oil domestic exports', 'NODX exports total'),
    'M451001-1': ('Total merchandise trade', 'imports and exports'),
    'MAS-RESIDENT-LOANS-TOTAL-LOANS-AND-ADVANCES-INCLUDING-BILLS-FINANCING': (
        'Total loans and advances to residents', 'resident bank credit'),
    'MAS-BANK-BALANCE-SHEET-TOTAL-ASSETS': ('Total banking system assets', 'banks balance sheet'),
    'M701111-1.1': ('M2 money supply', 'monetary aggregates broad money'),
    'MAS-SORA-D-SORA': ('Singapore Overnight Rate Average', 'SORA interest rate daily'),
    'MAS-SGS-D-10-YEAR-BOND-YIELD': ('10-year Singapore government bond yield', 'SGS sovereign rate'),
    'MAS-SGS-D-6-MONTH-T-BILL-YIELD': ('6-month Singapore Treasury bill yield', 'SGS T-bill rates'),
    'M700051-1': ('US dollar to Singapore dollar', 'USDSGD USD SGD monthly average'),
    'M700051-13': ('Euro to Singapore dollar', 'EURSGD FX'),
    'MAS-RESERVES-OFFICIAL-FOREIGN-RESERVES': ('Official foreign reserves', 'MAS reserves SGD'),
    'M701211-1': ('Official foreign reserves in US dollars', 'MAS reserves USD'),
    'GIC-REAL-RETURN-20Y': ('GIC annualised 20-year real return', 'sovereign wealth fund'),
}
AGENCIES = {
    'SINGAPORE DEPARTMENT OF STATISTICS': 'Singapore Department of Statistics',
    'MONETARY AUTHORITY OF SINGAPORE & SINGAPORE DEPARTMENT OF STATISTICS':
        'Monetary Authority of Singapore and Singapore Department of Statistics',
    'MINISTRY OF MANPOWER': 'Ministry of Manpower',
    'MINISTRY OF MANPOWER & SINGAPORE DEPARTMENT OF STATISTICS':
        'Ministry of Manpower and Singapore Department of Statistics',
    "ACCOUNTANT-GENERAL'S DEPARTMENT": 'Accountant-General’s Department',
    "ACCOUNTANT-GENERAL'S DEPARTMENT, MINISTRY OF FINANCE":
        'Accountant-General’s Department and Ministry of Finance',
    'MINISTRY OF FINANCE': 'Ministry of Finance',
    'ECONOMIC DEVELOPMENT BOARD': 'Economic Development Board',
    'ENTERPRISE SINGAPORE': 'Enterprise Singapore',
    'MONETARY AUTHORITY OF SINGAPORE': 'Monetary Authority of Singapore',
    'GIC': 'GIC',
}
MEASURES = {
    'M213751': 'CPI index · 2024 = 100',
    'M213781': 'CPI · year-over-year change',
    'MOM-EMP-CHANGE-RES-A': 'Annual employment change',
    'MOM-EMP-LEVEL-RES-A': 'Employment at year-end',
    'AGD-AUDITED-OUTTURN': 'Audited outturn',
    'MOF-ORIGINAL-BUDGET': 'Original Budget',
    'MOF-FISCAL': 'MOF fiscal release',
    'M015911': 'Year-over-year growth',
    'M015661': 'Chained 2015 SGD',
    'M130621': 'IMF reporting format',
    'MOF-MANPOWER': 'Government manpower establishment',
}
RISK_STARTS = {
    'M130621': '2015-04-01',
    'M184071': '2006-01-01',
    'M183911': '2006-01-01',
    'M451001': '2003-01-01',
    'M451002': '2003-01-01',
    'M451301': '2003-01-01',
    'NODX-PRODUCTS': '2003-01-01',
}
RATE_UNITS = {'Per Cent', 'Percent', 'Percent per annum', 'Share of GDP (decimal)', 'Ratio'}
EMPLOYMENT_CHANGES = {'M183891', 'MOM-EMP-CHG-Q', 'MOM-EMP-CHANGE-RES-A'}


def official_url(value):
    url = urlsplit(value)
    host = url.hostname or ''
    if url.scheme != 'https' or not (host.endswith('.gov.sg') or host == 'www.gic.com.sg'):
        raise ValueError(f'Expected an official source, got {value!r}')
    return value


OPEN_DATA_LICENSES = {
    'tablebuilder.singstat.gov.sg': 'https://data.gov.sg/open-data-licence',
    'data.gov.sg': 'https://data.gov.sg/open-data-licence',
}
MAS_TERMS = 'https://www.mas.gov.sg/terms-of-use'
MAS_OPEN_DATASETS = {
    'https://www.mas.gov.sg/statistics/monthly-statistical-bulletin/msb-historical-summary',
    'https://eservices.mas.gov.sg/statistics/fdanet/BenchmarkPricesAndYields.aspx',
    'https://eservices.mas.gov.sg/Statistics/dir/DomesticInterestRates.aspx',
}


def publication_license(source_url):
    # Verified official statistical datasets only. A public PDF or web page on
    # another gov.sg domain does not by itself grant dataset redistribution.
    if source_url in MAS_OPEN_DATASETS:
        return MAS_TERMS
    return OPEN_DATA_LICENSES.get(urlsplit(source_url).hostname)


def publisher_date(value):
    if '/' in value:
        return datetime.strptime(value, '%d/%m/%Y').date().isoformat()
    return date.fromisoformat(value).isoformat() if value else None


def metadata(row, dataset_id, topic):
    series_id, name = row['series_id'], row['name']
    if not re.fullmatch(r'[A-Z0-9.-]+', series_id):
        raise ValueError(f'Invalid series ID: {series_id!r}')
    featured = FEATURED.get(series_id)
    if dataset_id in ('AGD-AUDITED-OUTTURN', 'M130561', 'MOF-FISCAL', 'MOF-ORIGINAL-BUDGET'):
        if re.match(r'(?:government )?operating revenue|taxes and fees', name, re.I):
            topic = 'revenue'
    if dataset_id == 'M181641' and 'Unemployed Persons' in name:
        topic = 'unemployment'
    if row['unit'] in RATE_UNITS or dataset_id in EMPLOYMENT_CHANGES:
        risk_mode = 'level'
    elif (topic in ('revenue', 'budget') and dataset_id != 'MOF-MANPOWER'
          or dataset_id in ('M183911', 'MAS-BANK-BALANCE-SHEET', 'MAS-DEPOSITS-DBU')):
        # Native differences allow these series to contain zeroes or negative amounts.
        risk_mode = 'year_change'
    else:
        risk_mode = 'yoy'
    result = {
        'id': series_id,
        'name': featured[0] if featured else name,
        'aliases': ' '.join(part for part in (name, featured[1] if featured else '') if part),
        'topic': topic,
        'dataset': dataset_id,
        'frequency': row['frequency'],
        'unit': row['unit'],
        'adjustment': 'SA' if series_id in ('M181641-1', 'M181641-2') else row['seasonal_adjustment'],
        'firstDate': row['first_date'],
        'lastDate': row['last_date'],
        'firstPeriod': row['first_period'],
        'lastPeriod': row['last_period'],
        'observations': row['observations'],
        'gaps': row['interior_gaps'],
        'notes': row['notes'],
        'riskMode': risk_mode,
    }
    if dataset_id in RISK_STARTS:
        result['riskStart'] = RISK_STARTS[dataset_id]
    if dataset_id == 'GIC-REAL-RETURN':
        result['riskExclusion'] = 'Successive 20-year returns share 19 years of results.'
    return result


def read_points(source, relative_path, series):
    relative = Path(relative_path)
    if relative.parent != Path('Series') or relative.suffix != '.csv':
        raise ValueError(f'Expected a normalized Series CSV, got {relative_path!r}')
    with (source / relative).open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames != CSV_FIELDS:
            raise ValueError(f'Unexpected columns in {relative}')
        for row in reader:
            series_id, field_date, period, value, status, flag = (row[field] for field in CSV_FIELDS)
            if series_id not in series:
                raise ValueError(f'Unexpected series {series_id} in {relative}')
            if date.fromisoformat(field_date).isoformat() != field_date or status not in STATUSES:
                raise ValueError(f'Invalid date or status for {series_id} on {field_date}')
            if value and not Decimal(value).is_finite():
                raise ValueError(f'Invalid value for {series_id} on {field_date}')
            series[series_id].append([field_date, period, value, status, flag])


def release_files(source):
    original = json.loads((source / 'sg-stats-catalog.json').read_text(encoding='utf-8-sig'))
    if original['section'] != 'SG-STATS':
        raise ValueError('Expected an SG-STATS research catalog')
    by_dataset = defaultdict(list)
    for row in original['series']:
        by_dataset[row['dataset_id']].append(row)
    original_datasets = {row['dataset_id']: row for row in original['datasets']}
    grouped = [dataset_id for dataset_ids in TOPICS.values() for dataset_id in dataset_ids]
    if len(set(grouped)) != len(grouped) or set(grouped) != set(original_datasets):
        raise ValueError('Every source dataset must belong to exactly one group')
    datasets, series, files = {}, [], {}
    accessed_on = date.fromisoformat(original['retrieved_on']).isoformat()
    for topic, dataset_ids in TOPICS.items():
        for dataset_id in dataset_ids:
            source_dataset = original_datasets[dataset_id]
            source_url = official_url(source_dataset['source_url'])
            license_url = publication_license(source_url)
            if not license_url:
                continue
            datasets[dataset_id] = {
                'title': source_dataset['title'],
                'measure': MEASURES.get(dataset_id, ''),
                'publisher': AGENCIES[source_dataset['agency'].upper()],
                'sourceUrl': source_url,
                'licenseUrl': license_url,
                'accessedOn': accessed_on,
                'updatedOn': publisher_date(source_dataset['agency_updated']),
                'notes': source_dataset['notes'],
            }
            rows = [metadata(row, dataset_id, topic) for row in by_dataset[dataset_id]]
            points = {row['id']: [] for row in rows}
            read_points(source, source_dataset['data_file'], points)
            for row in rows:
                records = sorted(points[row['id']])
                dates = [record[0] for record in records]
                numeric_dates = [record[0] for record in records if record[2] != '']
                if (len(numeric_dates) != row['observations'] or not numeric_dates or
                        len(set(dates)) != len(dates) or numeric_dates[0] != row['firstDate'] or
                        numeric_dates[-1] != row['lastDate']):
                    raise ValueError(f"Coverage does not reconcile for {row['id']}")
                row['recordStart'], row['recordEnd'] = dates[0], dates[-1]
                points[row['id']] = records
            # Keep only a small observation bundle on the initial page load.
            for index in range(0, len(rows), 32):
                group = rows[index:index + 32]
                filename = f'{dataset_id.lower()}-{index // 32 + 1}.json'
                files[filename] = {row['id']: points[row['id']] for row in group}
                for row in group:
                    row['file'] = filename
            series.extend(rows)
    series_ids = set(row['id'] for row in series)
    if not series or len(series_ids) != len(series):
        raise ValueError('Empty public series or duplicate series IDs')
    files['catalog.json'] = {
        'schemaVersion': 1,
        'retrievedOn': accessed_on,
        'featured': [series_id for series_id in FEATURED if series_id in series_ids],
        'datasets': datasets,
        'series': series,
    }
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True, help='Folder containing the research catalog and Series/')
    args = parser.parse_args()
    files = release_files(args.source)
    destination = ROOT / 'site' / 'data' / 'sg-stats'
    destination.mkdir(parents=True, exist_ok=True)
    # A later rebuild must not leave held observation bundles in the public directory.
    stale = {p.name for p in destination.glob('*.json')} - set(files)
    stale.difference_update({'risk-5.json', 'risk-10.json', 'risk-15.json', 'risk-20.json'})
    if stale:
        raise ValueError('Remove and review stale public observation bundles: ' + ', '.join(sorted(stale)))
    for name, value in files.items():
        (destination / name).write_bytes(
            (json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8')
        )
    print(f"SG-STATS: {len(files['catalog.json']['series'])} series across {len(files) - 1} data files")


if __name__ == '__main__':
    main()
