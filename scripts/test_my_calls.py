"""Check public Calls coverage and uploaded dates in the navigation index."""
import json
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit

SITE = Path(__file__).resolve().parents[1] / 'site'


class MyCalls(unittest.TestCase):
    def setUp(self):
        data = (SITE / 'my-calls-data.js').read_text(encoding='utf-8')
        self.rows = json.loads(data.split('window.myCallsUploads = ', 1)[1].strip().rstrip(';'))

    def test_public_coverage(self):
        public_calls = json.loads((SITE / 'data/watchlist/calls.json').read_text())['calls']
        indexed = {row['href'] for row in self.rows if row['note']}
        for item in public_calls:
            if item.get('public_approval'):
                self.assertIn(item['report']['html_path'], indexed)
        for path in ('research/googl/index.html', 'research/tsm-2026-11-05/index.html',
                     'research/nvda-2026-11-05/index.html', 'v4.html#calls'):
            self.assertIn(path, indexed)
        self.assertTrue(any('credit-stress-my-calls' in url for url in indexed))
        self.assertTrue(all(not r['note'] for r in self.rows if r['group'] == 'Studies'))

    def test_unique_public_destinations_and_sgt(self):
        for key in ('id', 'href'):
            self.assertEqual(len(self.rows), len({r[key] for r in self.rows}))
        for row in self.rows:
            stamp = datetime.fromisoformat(row['uploaded'])
            self.assertEqual(stamp.utcoffset(), timedelta(hours=8))
            url = urlsplit(row['href'])
            if url.netloc or url.scheme:
                self.assertTrue(row['href'].startswith(
                    'https://notwins.github.io/market-intelligence-content/research/'))
            else:
                path = (SITE / url.path).resolve()
                self.assertTrue(path.is_relative_to(SITE) and path.is_file(), url.path)
        qqq = next(r for r in self.rows if r['id'] == 'qqq')
        self.assertEqual(qqq['review'], '31 Oct')
        self.assertEqual(qqq['uploaded'][:10], '2026-11-05')

    def test_quick_access_and_client_sections(self):
        self.assertIn('href="my-calls.html"', (SITE / 'quick-access.html').read_text())
        nav = next(SITE.glob('Primary Navigation*js')).read_text()
        self.assertIn("['My Calls', 'my-calls.html']", nav.split('const quickAccessLinks = [')[1].split('];')[0])
        page = (SITE / 'my-calls.html').read_text()
        for section in ('fx','strips','temasek','usd','nirc','carry','cre'):
            self.assertIn(f'<article id="{section}">', page)
        self.assertNotRegex(page.lower(), r'youtu(be\.com|\.be)|<iframe')
