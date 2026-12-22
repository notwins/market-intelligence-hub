import json
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from refresh_fedinvest_prices import COLUMNS, parse_prices, refresh


def price_page(day, closing_price):
    header = ''.join(f'<th>{label}</th>' for label in COLUMNS)
    cells = ['912797WG8', 'MARKET BASED BILL', '0.000%', '12/22/2026', '', '99.98', '99.99', closing_price]
    body = ''.join(f'<td>{value}</td>' for value in cells)
    return f'<h2>Prices For: December {day}, 2026</h2><table class="data1"><tr>{header}</tr><tr>{body}</tr></table>'


class FedInvestPricesTest(unittest.TestCase):
    def test_only_published_close_on_requested_date(self):
        today = date(2026, 12, 22)
        day, closing = parse_prices(price_page(21, '99.987654'), today, date(2026, 12, 21))
        self.assertEqual(day, date(2026, 12, 21))
        self.assertEqual(closing['prices'], [('US912797WG82', 99.987654)])
        self.assertEqual(parse_prices(price_page(22, '0.000000'), today)[1]['prices'], [])
        with self.assertRaisesRegex(ValueError, 'expected price date'):
            parse_prices(price_page(21, '99.987654'), today, today)

    def test_preclose_and_repeated_downloads_retain_last_snapshot(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'fedinvest-eod.json'
            with patch('refresh_fedinvest_prices.download', return_value=price_page(21, '99.987654')):
                refresh(path, date(2026, 12, 21))
                original = path.read_bytes()
                saved = path.stat().st_mtime_ns
                refresh(path, date(2026, 12, 21))
            self.assertEqual(path.stat().st_mtime_ns, saved)
            with patch('refresh_fedinvest_prices.download', return_value=price_page(22, '0.000000')):
                refresh(path, date(2026, 12, 22))
            self.assertEqual(path.read_bytes(), original)
            self.assertEqual(json.loads(original)['observations'][-1]['date'], '2026-12-21')
