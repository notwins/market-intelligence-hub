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
    'published', 'actual', 'revised_estimate', 'budget_estimate', 'original_budget',
}
TOPICS = {
    'inflation': ['M213751', 'M213781', 'M213891'],
    'employment': [
        'M182841', 'M183891', 'MOM-EMP-CHG-Q', 'MOM-EMP-CHANGE-RES-A',
        'MOM-EMP-LEVEL-A', 'MOM-EMP-LEVEL-RES-A', 'MOM-EMP-LFS-A',
    ],
    'unemployment': [
        'M182332', 'M183401', 'MOM-UNEMP-M', 'MOM-UNEMP-HIST', 'MOM-UNEMP-OVERALL-A',
        'MOM-UNEMP-OVERALL-Q', 'MOM-UNEMP-RESIDENT-A', 'MOM-UNEMP-RESIDENT-Q',
        'MOM-UNEMP-CITIZEN-A', 'MOM-UNEMP-CITIZEN-Q',
    ],
    'revenue': ['M130501', 'M130571', 'MOF-REVENUE'],
    'budget': ['AGD-AUDITED-OUTTURN', 'M130561', 'M130581', 'MOF-EXPENDITURE',
               'MOF-FISCAL', 'MOF-ORIGINAL-BUDGET'],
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
}
MEASURES = {
    'M213751': 'CPI index · 2024 = 100',
    'M213781': 'CPI · year-over-year change',
    'MOM-EMP-CHANGE-RES-A': 'Annual employment change',
    'MOM-EMP-LEVEL-RES-A': 'Employment at year-end',
    'AGD-AUDITED-OUTTURN': 'Audited outturn',
    'MOF-ORIGINAL-BUDGET': 'Original Budget',
    'MOF-FISCAL': 'MOF fiscal release',
}


def official_url(value):
    url = urlsplit(value)
    if url.scheme != 'https' or not (url.hostname or '').endswith('.gov.sg'):
        raise ValueError(f'Expected an official government source, got {value!r}')
    return value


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
    return {
        'id': series_id,
        'name': featured[0] if featured else name,
        'aliases': ' '.join(part for part in (name, featured[1] if featured else '') if part),
        'topic': topic,
        'dataset': dataset_id,
        'frequency': row['frequency'],
        'unit': row['unit'],
        'adjustment': row['seasonal_adjustment'],
        'firstDate': row['first_date'],
        'lastDate': row['last_date'],
        'firstPeriod': row['first_period'],
        'lastPeriod': row['last_period'],
        'observations': row['observations'],
        'gaps': row['interior_gaps'],
        'notes': row['notes'],
    }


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
    datasets, series, files = {}, [], {}
    for topic, dataset_ids in TOPICS.items():
        for dataset_id in dataset_ids:
            source_dataset = original_datasets[dataset_id]
            datasets[dataset_id] = {
                'title': source_dataset['title'],
                'measure': MEASURES.get(dataset_id, ''),
                'publisher': AGENCIES[source_dataset['agency'].upper()],
                'sourceUrl': official_url(source_dataset['source_url']),
                'updatedOn': publisher_date(source_dataset['agency_updated']),
                'notes': source_dataset['notes'],
            }
            if dataset_id == 'AGD-AUDITED-OUTTURN':
                datasets[dataset_id]['documentUrl'] = official_url(source_dataset['download_url']) + '#page=17'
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
    if len(series_ids) != len(series) or not FEATURED.keys() <= series_ids:
        raise ValueError('Duplicate series IDs or missing featured series')
    files['catalog.json'] = {
        'schemaVersion': 1,
        'retrievedOn': date.fromisoformat(original['retrieved_on']).isoformat(),
        'featured': list(FEATURED),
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
    for name, value in files.items():
        (destination / name).write_bytes(
            (json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n').encode('utf-8')
        )
    print(f"SG-STATS: {len(files['catalog.json']['series'])} series across {len(files) - 1} data files")


if __name__ == '__main__':
    main()
