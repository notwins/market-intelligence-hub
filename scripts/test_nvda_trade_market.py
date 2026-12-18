import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from build_nvda_trade_market import refresh, rows, OUTPUT


class TradeMarket(unittest.TestCase):
    def test_completed_session_only(self):
        prices = {'data': [dict(t=f'2026-12-{day}', o=120.35, c=120, l=119, h=121) for day in (17, 16, 15)]}
        today = dt.date(2026, 12, 17)
        self.assertEqual(rows(prices, 'prices', today), [['2026-12-15', 120.35, 120], ['2026-12-16', 120.35, 120]])
        iv = [dict(x=row['t'] + 'T00:00:00Z', value=.425) for row in prices['data']]
        self.assertEqual(rows(iv, 'iv30', today)[-1], ['2026-12-16', 42.5])
        prices['data'][1]['o'] = 500
        with self.assertRaises(ValueError):
            rows(prices, 'prices', today)

    def test_saved_series_and_failure(self):
        data = json.loads(OUTPUT.read_text())
        self.assertEqual((data['ticker'], data['currency']), ('NVDA', 'USD'))
        for name in ('prices', 'iv30'):
            dates = [row[0] for row in data[name]]
            self.assertEqual(dates, sorted(set(dates)))
            self.assertTrue(all(value > 0 for row in data[name] for value in row[1:]))
        with tempfile.TemporaryDirectory() as folder, patch('build_nvda_trade_market.read', side_effect=OSError):
            file = Path(folder) / 'test.json'
            file.write_text(json.dumps(data))
            refresh(file)
            self.assertEqual(json.loads(file.read_text()), data)
