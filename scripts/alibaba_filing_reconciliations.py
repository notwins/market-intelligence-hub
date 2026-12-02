"""Reviewed Alibaba statement figures from the issuer exhibits and annual filing."""

SEC = 'https://www.sec.gov/Archives/edgar/data/1577552/'
MARCH_2017 = '2017-03-31'
SEPT_2026 = '2026-09-30'
Q4_EXHIBIT = SEC + '000110465917033787/a17-13821_1ex99d1.htm'
INTERIM_REPORT = SEC + '000110465926133074/tm2630976d1_ex99-1.pdf#page=49'


def cny(group, name, millions):
    return [group, name, millions * 1_000_000, 'CNY']


def upsert_period(periods, record):
    for index, period in enumerate(periods):
        if period['end'] == record['end']:
            periods[index] = record
            return
    periods.append(record)
    periods.sort(key=lambda period: period['end'], reverse=True)


def reconcile_alibaba(company):
    quarter = company['quarterly']
    # The archive has the annual filing for March 2017. Add the separate Q4 flows.
    source = dict(label='Q4 2017', end=MARCH_2017, filed='2017-05-18',
                  form='6-K Quarterly Financial Results', url=Q4_EXHIBIT)
    upsert_period(quarter.setdefault('income', []), {
        **source, 'basis': 'Standalone quarter in the earnings exhibit, p. 29',
        'rows': [cny('', name, amount) for name, amount in (
            ('Revenue', 38579), ('Cost of revenue', 15490), ('Operating income', 9532),
            ('Net income to parent', 10647), ('Consolidated net income', 9852),
        )] + [['', 'Basic EPS', 4.24, 'per share'], ['', 'Diluted EPS', 4.12, 'per share']],
    })
    upsert_period(quarter.setdefault('cash', []), {
        **source, 'basis': 'Standalone quarter in the earnings exhibit, pp. 35 and 39',
        'rows': [cny(group, name, amount) for group, name, amount in (
            ('Operating activities', 'Operating cash flow', 10746),
            ('Investing activities', 'Investing cash flow', -3035),
            ('Financing activities', 'Financing cash flow', 2482),
            ('Investing activities', 'Property and equipment and intangible purchases, FCF basis', 2832),
            ('Cash reconciliation', 'Change in cash and cash equivalents', 9747),
            ('Non-GAAP cash flow', 'Company-defined free cash flow', 7980),
        )],
    })

    annual_balance = next((p for p in company['annual'].get('balance', []) if p['end'] == MARCH_2017), None)
    if annual_balance:
        # A multi-year summary was read from its first column instead of FY2017.
        upsert_period(quarter.setdefault('balance', []), {
            **annual_balance, 'label': 'Q4 2017',
            'basis': 'Fiscal year-end consolidated balance sheet, pp. F-5–F-6',
        })

    for point in quarter.get('cash', []):
        if point['end'] == SEPT_2026:
            # The earnings release uses 50.477bn in its cash-flow discussion.
            for row in point['rows']:
                if row[1] == 'Capital expenditures':
                    row[2] = 50_477_000_000

    for point in quarter.get('balance', []):
        if point['end'] != SEPT_2026:
            continue
        point.update(filed='2026-12-01', form='6-K Interim Report', url=INTERIM_REPORT,
                     basis='US GAAP consolidated balance sheet, pp. F-4–F-5')
        additions = [cny('Equity', 'Mezzanine equity', 7643),
                     cny('Equity', 'Noncontrolling interests', 56101),
                     cny('Equity', "Parent shareholders' equity", 1174971),
                     ['Equity', 'Common shares outstanding', 19_367_598_362, 'shares']]
        names = {row[1] for row in additions}
        point['rows'] = [row for row in point['rows'] if row[1] not in names] + additions
