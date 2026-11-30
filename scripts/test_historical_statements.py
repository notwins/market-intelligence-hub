"""Check the financial figures and provenance shipped to the statement browser."""

import json
from pathlib import Path
import unittest


DATA = Path(__file__).resolve().parents[1] / 'site/data/historical-statements'


class HistoricalStatementsTests(unittest.TestCase):
    def test_nvidia_release_columns_and_filing_basis(self):
        records = json.loads((DATA / 'nvda.json').read_text(encoding='utf-8'))
        for name, metric, amount in (
            ('income', 'Revenue', 115_844_000_000),
            ('balance', 'Total assets', 372_188_000_000),
            ('cash', 'Net cash provided by operating activities', 48_253_000_000),
        ):
            latest = records['quarterly'][name][0]
            with self.subTest(name=name):
                self.assertEqual((latest['label'], latest['end']), ('Q3 2027', '2026-10-25'))
                self.assertIn('earnings release', latest['form'].lower())
                self.assertIn((metric, amount, 'USD'), [(label, value, unit) for _, label, value, unit in latest['rows']])
                self.assertGreaterEqual(len(records['annual'][name]), 10)
        cash = next(period for period in records['quarterly']['cash'] if period['label'] == 'Q2 2027')
        self.assertIn('year-to-date filings', cash['basis'])
        self.assertIn(24_077_000_000, [value for _, label, value, _ in cash['rows']
                                      if label == 'Net cash provided by operating activities'])

    def test_listing_aliases_resolve_to_one_issuer(self):
        index = json.loads((DATA / 'index.json').read_text(encoding='utf-8'))['listings']
        self.assertEqual(index['GOOGL US'], index['GOOG US'])
        self.assertEqual(index['ASML US'], index['ASML NA'])
        self.assertEqual(index['06082.HK'], index['6082.HK'])
        biren = json.loads((DATA / (index['6082.HK'] + '.json')).read_text(encoding='utf-8'))
        self.assertEqual(biren['interim']['income'][0]['label'], '2026-H1')
        self.assertEqual(biren['interim']['income'][0]['rows'][0][3], 'CNY')
        for file in DATA.glob('*.json'):
            self.assertNotIn('relative_path', file.read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()
