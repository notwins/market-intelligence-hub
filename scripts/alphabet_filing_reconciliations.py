"""Reconciliations checked against Alphabet's standalone earnings exhibits."""

SEC = 'https://www.sec.gov/Archives/edgar/data/1652044/'
Q3_2024 = SEC + '000165204424000115/googexhibit991q32024.htm'
Q2_2024_10Q = SEC + '000165204424000079/goog-20240630.htm'
Q4_2025 = SEC + '000165204426000012/googexhibit991q42025.htm'
Q3_2026 = SEC + '000165204426000080/googexhibit991q32026.htm'

CASH_Q3_2024 = {
    'Net income': 26301, 'Depreciation of property and equipment': 3985,
    'Stock-based compensation expense': 5846, 'Deferred income taxes': -1071,
    'Loss (gain) on debt and equity securities, net': -1981, 'Other': 1407,
    'Accounts receivable, net': -1431, 'Income taxes, net': -1908, 'Other assets': -802,
    'Accounts payable': 521, 'Accrued expenses and other liabilities': -1190,
    'Accrued revenue share': 381, 'Deferred revenue': 640,
    'Net cash provided by operating activities': 30698, 'Purchases of property and equipment': -13061,
    'Purchases of marketable securities': -22023, 'Maturities and sales of marketable securities': 23202,
    'Purchases of non-marketable securities': -1035, 'Maturities and sales of non-marketable securities': 127,
    'Acquisitions, net of cash acquired, and purchases of intangible assets': -2753,
    'Other investing activities': -2468, 'Net cash used in investing activities': -18011,
    'Net payments related to stock-based award activities': -3003, 'Repurchases of stock': -15291,
    'Dividend payments': -2455, 'Proceeds from issuance of debt, net of costs': 3819,
    'Repayments of debt': -3449, 'Proceeds from sale of interest in consolidated entities, net': 285,
    'Net cash used in financing activities': -20094, 'Effect of exchange rate changes on cash and cash equivalents': 141,
    'Net increase (decrease) in cash and cash equivalents': -7266,
    'Cash and cash equivalents at beginning of period': 27225, 'Cash and cash equivalents at end of period': 19959,
}


def reconcile_alphabet(company):
    for point in company.get('quarterly', {}).get('cash', []):
        if point['end'] == '2024-09-30':
            groups = {name: group for group, name, *_ in point['rows']}
            point['rows'] = [[groups.get(name, ''), name, value * 1_000_000, 'USD']
                             for name, value in CASH_Q3_2024.items()]
            point['basis'] = 'Standalone quarter checked against the issuer exhibit and current-year 10-Q cash flows'
            point['references'] = [['Q3 2024 earnings exhibit · consolidated cash flows', Q3_2024],
                                   ['Q2 2024 10-Q · consolidated cash flows', Q2_2024_10Q]]
        if point['end'] == '2026-09-30':
            name = 'Cash dividends paid on preferred and common stock'
            if not any(row[1] == name for row in point['rows']):
                point['rows'].append(['Financing activities', name, 2_936_000_000, 'USD'])
            point['references'] = [['Q3 2026 earnings exhibit · consolidated cash flows, p. 6', Q3_2026]]
    for point in company.get('quarterly', {}).get('income', []):
        if point['end'] != '2025-12-31':
            continue
        reported = {'Revenue': 113_828_000_000, 'Cost of revenue': 45_766_000_000}
        point['rows'] = [[group, name, reported.get(name, value), unit] for group, name, value, unit in point['rows']]
        point.update(filed='2026-02-04', form='8-K earnings exhibit', url=Q4_2025,
                     basis='Standalone quarter from issuer exhibit. Full year less the earlier nine-month filings yields revenue $1m higher.')
