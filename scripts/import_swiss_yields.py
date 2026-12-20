"""Rebuild monthly Swiss government rates using SNB CSV and Federal Finance Administration XLSX.
Usage: python scripts/import_swiss_yields.py monthly.csv resultate-gmbf.xlsx
Requires openpyxl. Sources and field definitions are also written to the published JSON.
"""
import csv
import json
import sys
from datetime import date
from pathlib import Path
import openpyxl

SNB = 'https://data.snb.ch/api/cube/rendeiduebm/data/csv/en'
FFA = 'https://www.efv.admin.ch/en/data-publications'
TENORS = {'1J':'12M', '2J':'2Y', '5J':'5Y', '10J':'10Y'}


def collect(monthly, workbook, through=None):
    rows = {}
    with open(monthly, encoding='utf-8-sig') as file:
        for r in csv.reader(file, delimiter=';'):
            if len(r) != 4 or r[1] != 'CHF' or r[2] not in TENORS or not r[3]:
                continue
            row = rows.setdefault(r[0], {'month': r[0], '3M': None, '6M': None})
            row[TENORS[r[2]]] = float(r[3])
    months = sorted(m for m in rows if not through or m <= through)[-120:]
    if len(months) != 120:
        raise ValueError('Need ten years of SNB data')
    for i, month in enumerate(months):
        year, m = map(int, month.split('-'))
        if i and year*12+m != previous+1:
            raise ValueError('Missing SNB month')
        previous = year*12+m
        if not all(k in rows[month] and -10 < rows[month][k] < 20 for k in TENORS.values()):
            raise ValueError('Incomplete or invalid SNB data for '+month)
    book = openpyxl.load_workbook(workbook, read_only=True, data_only=True)
    for year in range(int(months[0][:4]), int(months[-1][:4])+2):
        if str(year) not in book.sheetnames:
            continue
        idx = None
        for r in book[str(year)].values:
            if r[0] == 'Auction':
                idx = r.index('Yield p.a.')
            if not isinstance(r[0], date) or not isinstance(r[3], int):
                continue
            day = r[0].isoformat()[:10]
            month = day[:7]
            if month not in months or not 80 <= r[3] <= 195:
                continue
            if idx is None:
                raise ValueError('FFA yield column missing')
            if r[idx] is None:
                continue
            key = '3M' if r[3] <= 100 else '6M'
            rate = r[idx]
            if isinstance(rate, str) and rate.endswith("%"):
                rate = float(rate[:-1]) / 100
            if (key == '6M' and r[3] < 170) or not -0.10 < rate < 0.20:
                raise ValueError('Unexpected auction data '+day)
            row = rows[month]
            if row.get(key+'Date','') < day:
                row[key] = round(rate*100, 6)
                row[key+'Date'] = day
                row[key+'Days'] = r[3]
    records = [rows[m] for m in months]
    if any(r['3M'] is None for r in records) or sum(r['6M'] is not None for r in records)<50:
        raise ValueError('Check bill auction coverage')
    return {'schemaVersion': 1, 'country': 'Switzerland', 'currency': 'CHF',
            'frequency': 'monthly', 'unit': 'percent per annum', 'from': months[0], 'through': months[-1],
            'sources': {'12M,2Y,5Y,10Y': {'provider':'Swiss National Bank', 'url': SNB,
                'basis':'rendeiduebm CHF Swiss Confederation spot rates, end of month'},
                '3M,6M': {'provider':'Swiss Federal Finance Administration', 'url': FFA,
                'basis':'Money market debt register claims, last auction in month by tenor. Yield p.a. multiplied by 100. Date and original tenor in days included.'}},
            'missing': 'No interpolation or carry forward. Null means no yield observed. No 1M government bill series in these sources. 3M is a separate tenor.',
            'rows':records}


def write_exports(result, target):
    target.with_suffix('.json').write_text(json.dumps(result, indent=2)+'\n')
    with target.with_suffix('.csv').open('w', newline='') as out:
        writer = csv.DictWriter(out, fieldnames=['month','3M','3MDate','3MDays','6M','6MDate','6MDays',*TENORS.values()],lineterminator='\n')
        writer.writeheader()
        writer.writerows(result['rows'])


if __name__ == '__main__':
    write_exports(collect(*sys.argv[1:]), Path('site/data/swiss-government-yields'))
