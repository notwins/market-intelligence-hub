"""Exercise the optional Treasury screen without network requests or live writes."""
import datetime as dt
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

SPEC = importlib.util.spec_from_file_location(
    'bond_refresh', Path(__file__).with_name('Bond Prices - Type Script - 16-Nov-03.10.py'))
B = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(B)
NOW = dt.datetime(2026, 12, 31, tzinfo=B.UTC)
DAY = '2026-12-30'


def quote(maturity, coupon, **changes):
    return dict({'maturityDate': dt.date.fromisoformat(maturity).strftime('%m/%d/%Y'),
                 'coupon': str(coupon), 'bid': '96.2320', 'ask': '96.2520',
                 'askYield': '5.050'}, **changes)


class SweetSpotTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / B.WSJ_CURVE.name
        self.catalogue = self.path.with_name('treasury-catalogue.json')
        self.path.write_text(json.dumps({'as_of': '2026-12-28', 'quotes': [
            {'kind': 'note', 'maturity': '2033-11-15', 'coupon_percent': 4.5,
             'asked_yield_percent': 4.95}]}), encoding='utf-8')
        self.terms = [
            ['US912810PT97', 'Bond', 4.75, '2006-12-30', '2036-12-30', 360],
            ['US912810UV88', 'Bond', 5, '2026-12-30', '2046-12-30', 240],
            ['US912810PX00', 'Bond', 4.5, '2006-12-29', '2036-12-29', 360],
            ['US912810UL07', 'Bond', 5, '2016-12-31', '2046-12-31', 360],
            ['US912810TM09', 'Bond', 4, '2022-11-30', '2042-11-15', 240],
            ['US912810QE10', 'Note', 4.625, '2010-02-16', '2040-02-15', 360],
            ['US912810UZ92', 'Bond', 5.375, '2026-12-31', '2046-11-15', 240],
        ]
        self.catalogue.write_text(json.dumps({'instruments': self.terms}), encoding='utf-8')
        self.rows = [quote(t[4], t[2]) for t in self.terms]

    def refresh(self, day=DAY, rows=None):
        rows = self.rows if rows is None else rows
        notes = (day, rows + [quote('2033-11-15', 4.5)]) if day else None
        B.update_wsj_curve(self.path, b'no bills', NOW, notes)
        return json.loads(self.path.read_text(encoding='utf-8'))

    def test_calendar_boundaries_nominal_bonds_and_decimal_quotes(self):
        result = self.refresh()
        self.assertEqual(result['sweet_spot'], {'date': DAY, 'quotes': {
            'US912810PT97': [96.7265625, 96.7890625, 5.05],
            'US912810UV88': [96.7265625, 96.7890625, 5.05]}})
        self.assertEqual(result['quotes'][0]['quote_date'], DAY)
        self.assertEqual(result['quotes'][0]['ask_price'], 96.7890625)
        self.assertEqual(self.refresh(), result)

    def test_bad_catalogue_does_not_block_regular_dashboard(self):
        self.catalogue.unlink()
        result = self.refresh('2026-12-29')
        self.assertNotIn('sweet_spot', result)
        self.assertEqual(result['as_of'], '2026-12-29')
        self.catalogue.write_text('not JSON', encoding='utf-8')
        result = self.refresh()
        self.assertNotIn('sweet_spot', result)
        self.assertEqual(result['as_of'], DAY)

    def test_ambiguous_crossed_and_unmatched_quotes_are_excluded(self):
        rows = [self.rows[0], self.rows[0], quote('2046-12-30', 4.875),
                quote('2046-12-30', 5, bid='99.3040')]
        self.assertNotIn('sweet_spot', self.refresh(rows=rows))
        rows = [self.rows[0], quote('2046-12-30', 5, askYield='NaN')]
        self.assertEqual(list(self.refresh(rows=rows)['sweet_spot']['quotes']), ['US912810PT97'])

    def test_stale_missing_and_partial_refresh_keep_dates_honest(self):
        initial = self.refresh()
        self.assertEqual(self.refresh('2026-12-29'), initial)
        self.assertEqual(self.refresh(None), initial)
        self.assertEqual(self.refresh(rows=[self.rows[0]]), initial)
        no_quotes = self.refresh('2026-12-31', [])
        self.assertEqual(no_quotes['sweet_spot'], initial['sweet_spot'])
        self.assertEqual(no_quotes['as_of'], '2026-12-31')
        later = self.refresh('2026-12-31', [self.rows[1]])
        self.assertEqual(later['sweet_spot']['date'], '2026-12-31')
        self.assertEqual(list(later['sweet_spot']['quotes']), ['US912810UV88'])


if __name__ == '__main__':
    unittest.main()
