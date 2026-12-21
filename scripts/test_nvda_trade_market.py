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

    def test_shorter_price_download_preserves_history_for_earnings(self):
        prior = {'prices': [['2022-12-01', 10, 11], ['2024-07-22', 120, 123],
                            ['2026-12-17', 130, 136]], 'iv30': [['2026-12-17', 42]]}
        prices = {'data': [dict(t='2026-12-18', o=138, c=142, l=135, h=144),
                           dict(t='2026-12-17', o=130, c=137, l=129, h=138)]}
        with tempfile.TemporaryDirectory() as folder, patch('build_nvda_trade_market.dt.datetime') as clock:
            clock.now.return_value.date.return_value = dt.date(2026, 12, 21)
            file = Path(folder) / 'market.json'
            file.write_text(json.dumps(prior))
            with patch('build_nvda_trade_market.read', side_effect=[prices, OSError()]):
                refresh(file)
            saved = json.loads(file.read_text())
            self.assertEqual(saved['prices'], [['2024-07-22', 120, 123],
                                                ['2026-12-17', 130, 137],
                                                ['2026-12-18', 138, 142]])
            self.assertEqual(saved['iv30'], prior['iv30'])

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
