import datetime as dt
import io
import json
import tempfile
import unittest
from unittest.mock import patch
import share_prices
import equity_iv
from pathlib import Path
from share_prices import write_snapshot, publish_manifest, load, merge, read_ref, validate_feed, upload, update, yahoo, import_events, UnverifiedProviderIdentity


class DailySessionTests(unittest.TestCase):
    # Offline fixtures. No market request, option mark or product fixing.
    old = '2026-12-31T14:30:00Z'
    regular = '2027-01-04T14:30:00Z'
    overnight = '2027-01-04T02:05:00Z'
    cutoff = '2027-01-04T22:00:00Z'
    saved = [['2026-12-31', 100]]

    def fetch(self, now, bars, flags=None, meta=None, exchange='NasdaqGS'):
        def timestamp(iso):
            return int(dt.datetime.fromisoformat(iso.replace('Z', '+00:00')).timestamp())

        item = {'ticker': 'TEST', 'currency': 'USD', 'exchange': exchange, 'asset_type': 'equity'}
        source = {'symbol': 'TEST', 'currency': 'USD', 'exchangeTimezoneName': 'America/New_York',
                  'dataGranularity': '1d', 'currentTradingPeriod': {'regular': {
                      'start': timestamp(self.regular), 'end': timestamp('2027-01-04T21:00:00Z')}}}
        source.update(meta or {})
        points = [(self.old, 100)] + bars
        bar = {'meta': source, 'timestamp': [timestamp(k) for k, _ in points],
               'indicators': {'quote': [{'close': [v for _, v in points]}]}, **(flags or {})}
        data = {'chart': {'result': [bar]}}
        with patch('share_prices.urllib.request.urlopen', return_value=io.BytesIO(json.dumps(data).encode())):
            return yahoo(item, '2026-12-31', dt.datetime.fromtimestamp(timestamp(now), dt.timezone.utc))[0]

    def test_holiday_overnight_and_feed_cutoff(self):
        # Singapore 10:00 overnight reopening, 22:30 regular open, then 05:00 close, 06:00 feed.
        bars = [('2027-01-01T14:30:00Z', 101), ('2027-01-02T14:30:00Z', 102),
                ('2027-01-04T01:59:00Z', 103), (self.overnight, 104),
                ('2027-01-04T13:30:00Z', 105), (self.regular, 106), ('2027-01-04T21:01:00Z', 107)]
        for now in ['2027-01-02T19:00:00Z', '2027-01-04T01:59:00Z', self.overnight, self.regular,
                    '2027-01-04T21:00:00Z', '2027-01-04T21:59:59Z']:
            with self.subTest(now=now):
                self.assertEqual(self.fetch(now, bars), self.saved)
        expected = self.saved + [['2027-01-04', 106]]
        self.assertEqual(self.fetch(self.cutoff, bars), expected)
        self.assertEqual(self.fetch('2027-01-05T06:00:00Z', bars), expected)
        self.assertEqual(self.fetch(self.cutoff, [(self.overnight, 108)]), self.saved)

    def test_stale_or_absent_session_metadata(self):
        for info in [None, {}, {'regular': {'end': 1798750800}}, {'regular': {'end': 1}}]:
            with self.subTest(period=info):
                for now in ['2027-01-04T15:00:00Z', self.cutoff]:
                    self.assertEqual(self.fetch(now, [(self.regular, 101)],
                                                meta={'currentTradingPeriod': info}), self.saved)
        for info in [{'session': 'overnight'}, {'sessionType': None}, {'isTest': True},
                     {'dataGranularity': None}, {'dataGranularity': '5m'}, {'exchangeTimezoneName': 'UTC'}]:
            with self.subTest(meta=info), self.assertRaises(ValueError):
                self.fetch(self.cutoff, [(self.regular, 101)], meta=info)
        with self.assertRaises(ValueError):
            self.fetch(self.cutoff, [(self.regular, 101)], flags={'test': True})
        with self.assertRaises(ValueError):
            self.fetch(self.cutoff, [(self.regular, 101), ('2027-01-04T21:00:00Z', 102)])

    def test_usd_singapore_listing_keeps_its_market_hours(self):
        meta = {'exchangeTimezoneName': 'Asia/Singapore', 'currentTradingPeriod': {}}
        bars = [('2027-01-04T01:00:00Z', 101)]
        self.assertEqual(self.fetch(self.cutoff, bars, meta=meta, exchange='SES'), self.saved + [['2027-01-04', 101]])
        with self.assertRaises(ValueError):
            self.fetch(self.cutoff, bars, flags={'test': True}, meta=meta, exchange='SES')

    def test_short_day_and_daylight_saving(self):
        zone = share_prices.ZoneInfo('America/New_York')
        for date, hour in [('2026-12-24', 13), ('2027-07-06', 16), ('2027-11-26', 13)]:
            with self.subTest(date=date):
                end = dt.datetime.fromisoformat(date).replace(tzinfo=zone, hour=hour)
                now = end.replace(hour=17)
                period = {'end': end.timestamp()}
                self.assertFalse(share_prices.us_daily_bar(end, now-dt.timedelta(seconds=1), period))
                self.assertTrue(share_prices.us_daily_bar(end, now, period))
                self.assertFalse(share_prices.us_daily_bar(end+dt.timedelta(seconds=1), now, period))


class PriceFeedTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.now = dt.datetime(2026, 11, 14, 1, tzinfo=dt.timezone.utc)
        history = {'schema_version': 1, 'id': 'a', 'basis': 'source_close_not_total_return', 'daily': [['2026-11-12', 100]], 'weekly': [], 'monthly': []}
        record = {'id': 'a', 'ticker': 'TEST', 'currency': 'USD', 'basis': history['basis'], 'history': write_snapshot(self.root, 'history/a', 'History', history, self.now)}
        register = write_snapshot(self.root, 'register', 'Instruments', {'instruments': [record]}, self.now)
        latest = write_snapshot(self.root, 'latest', 'Shares_Latest', {'quotes': {'a': {'date': '2026-11-12', 'close': 100, 'status': 'imported_close'}}}, self.now)
        publish_manifest(self.root, {'schema_version': 1, 'count': 1, 'generated_at': self.now.isoformat(), 'register': register, 'latest': latest, 'months': {}})

    def tearDown(self):
        self.temp.cleanup()

    def test_supplement_keeps_distinct_listings_and_currencies(self):
        meta = {'instrumentType': 'EQUITY', 'exchangeTimezoneName': 'UTC'}
        with patch.object(share_prices, 'SUPPLEMENTS', [('ASML', 'ASML', 'ASML')]), \
             patch.object(share_prices, 'LOCAL_SUPPLEMENTS', [('ASML.AS', 'ASML', 'ASML', 'EUR')]), \
             patch.object(share_prices, 'yahoo', return_value=([['2026-11-12', 100]], meta)) as source:
            self.assertEqual(share_prices.supplement(self.root, self.now)['added'], 2)
            self.assertEqual(share_prices.supplement(self.root, self.now)['added'], 0)
            self.assertEqual(source.call_count, 2)
        manifest = validate_feed(self.root)
        entries = read_ref(self.root, manifest['register'])['instruments']
        self.assertEqual([(r['id'], r['ticker'], r['currency']) for r in entries[1:]], [
            ('asml', 'ASML', 'USD'), ('asml-as', 'ASML.AS', 'EUR')])
        self.assertEqual(entries[2]['unit'], 'EUR per share')

    def test_append_rerun_and_failed_fetch_preserve_date(self):
        result = merge(self.root, {'a': [['2026-11-12', 100], ['2026-11-13', 95]]}, {'a': 'provider_checked'}, self.now)
        self.assertEqual(result['inserted'], 1)
        result = merge(self.root, {'a': [['2026-11-13', 95]]}, {'a': 'provider_checked'}, self.now)
        self.assertEqual(result['inserted'], 0)
        merge(self.root, {}, {'a': 'fetch_failed'}, self.now)
        quote = read_ref(self.root, load(self.root/'manifest.json')['latest'])['quotes']['a']
        self.assertEqual(quote, {'date': '2026-11-13', 'close': 95, 'status': 'fetch_failed'})

    def test_changed_basis_quarantines_entire_series(self):
        result = merge(self.root, {'a': [['2026-11-12', 50], ['2026-11-13', 51]]}, {'a': 'provider_checked'}, self.now)
        self.assertEqual(result['inserted'], 0)
        self.assertEqual(result['statuses'], {'basis_review': 1})

    def test_reviewed_yahoo_overlap_keeps_archive_and_appends_new_date(self):
        with patch.dict('share_prices.REVIEWED_OVERLAPS', {('a', '2026-11-12'): (100, 100.01)}):
            result = merge(self.root, {'a': [['2026-11-12', 100.01], ['2026-11-13', 103]]},
                           {'a': 'provider_checked'}, self.now)
            self.assertEqual(result['inserted'], 1)
            refused = merge(self.root, {'a': [['2026-11-12', 100.02]]}, {'a': 'provider_checked'}, self.now)
            self.assertEqual(refused['statuses'], {'basis_review': 1})
        manifest = validate_feed(self.root)
        original = read_ref(self.root, read_ref(self.root, manifest['register'])['instruments'][0]['history'])
        self.assertEqual(original['daily'], [['2026-11-12', 100]])

    def test_move_requires_an_ice_index_identity(self):
        item = {'id': 'move', 'ticker': '^MOVE', 'currency': ''}
        meta = {'symbol': '^MOVE', 'currency': 'USD', 'instrumentType': 'INDEX', 'exchangeTimezoneName': 'UTC'}
        series = {'meta': meta, 'timestamp': [int((self.now-dt.timedelta(days=1)).timestamp())],
                  'indicators': {'quote': [{'close': [100]}]}}
        payload = {'chart': {'result': [series]}}
        with patch('share_prices.urllib.request.urlopen', side_effect=lambda *a, **k: io.BytesIO(json.dumps(payload).encode())):
            meta['longName'] = 'Northern Trust iBoxx 5-Year Tar'
            with self.assertRaises(UnverifiedProviderIdentity):
                yahoo(item, '2026-11-12', self.now)
            meta['longName'] = 'ICE BofA MOVE Index'
            self.assertEqual(yahoo(item, '2026-11-12', self.now)[0], [['2026-11-13', 100]])

    def test_future_and_duplicate_rejected_before_manifest_promotion(self):
        original = (self.root/'manifest.json').read_bytes()
        for points in [[['2026-11-15', 102]], [['2026-11-13', 102], ['2026-11-13', 103]]]:
            with self.assertRaises(ValueError):
                merge(self.root, {'a': points}, {'a': 'uploaded_close'}, self.now)
            self.assertEqual(original, (self.root/'manifest.json').read_bytes())

    def test_corruption_and_currency_mismatch(self):
        file = self.root/'prices.csv'
        file.write_text('ticker,date,close,currency,basis\nTEST,2026-11-13,105,SGD,source_close_not_total_return\n')
        with self.assertRaises(ValueError):
            upload(self.root, file, self.now)
        manifest = load(self.root/'manifest.json')
        (self.root/manifest['latest']['path']).write_text('{}')
        with self.assertRaises(ValueError):
            validate_feed(self.root)

    def test_same_day_revision_retains_old_snapshot(self):
        a = write_snapshot(self.root, 'test', 'Prices', {'price': 100}, self.now)
        b = write_snapshot(self.root, 'test', 'Prices', {'price': 101}, self.now)
        self.assertNotEqual(a['path'], b['path'])
        self.assertTrue(b['path'].endswith('_r02_14-Nov.json'))
        self.assertEqual(read_ref(self.root, a)['price'], 100)

    def test_public_distribution_fails_closed(self):
        with self.assertRaisesRegex(ValueError, 'Public price distribution'):
            validate_feed(self.root, public=True)

    def test_earnings_import_excludes_review_metadata_and_is_repeatable(self):
        event = {'ticker': 'TEST', 'date': '2026-11-12', 'label': 'Q3 results',
                 'source_url': 'https://issuer.example/results', 'source_title': 'Issuer results',
                 'timing': 'date_only', 'evidence': 'issuer_release', 'private_note': 'review only'}
        file = self.root / 'review.json'
        file.write_text(json.dumps({'schema_version': 1, 'events': [event], 'gaps': ['review only']}))
        self.assertEqual(import_events(self.root, file, self.now)['events'], 1)
        ref = load(self.root/'manifest.json')['events']
        self.assertNotIn('review only', (self.root/ref['path']).read_text())
        import_events(self.root, file, self.now)
        self.assertEqual(ref, load(self.root/'manifest.json')['events'])
        for key, bad in [('date', '2026-11-15'), ('ticker', 'WRONG'), ('source_url', 'javascript:alert(1)')]:
            file.write_text(json.dumps({'events': [{**event, key: bad}]}))
            with self.assertRaises(ValueError):
                import_events(self.root, file, self.now)
            self.assertEqual(ref, load(self.root/'manifest.json')['events'])

    def test_latest_must_match_history(self):
        manifest = load(self.root/'manifest.json')
        snapshot = read_ref(self.root, manifest['latest'])
        snapshot['quotes']['a']['close'] = 999
        manifest['latest'] = write_snapshot(self.root, 'latest', 'Shares_Latest', snapshot, self.now)
        with self.assertRaisesRegex(ValueError, 'reconcile'):
            publish_manifest(self.root, manifest)

    def test_partial_upload_preserves_other_refresh_status(self):
        merge(self.root, {}, {'a': 'fetch_failed'}, self.now)
        merge(self.root, {}, {}, self.now)
        quote = read_ref(self.root, load(self.root/'manifest.json')['latest'])['quotes']['a']
        self.assertEqual(quote['status'], 'fetch_failed')

    def test_verified_csv_upload_is_idempotent(self):
        file = self.root/'prices.csv'
        file.write_text('ticker,date,close,currency,basis\nTEST,2026-11-13,105,USD,source_close_not_total_return\n')
        self.assertEqual(upload(self.root, file, self.now)['inserted'], 1)
        self.assertEqual(upload(self.root, file, self.now)['inserted'], 0)
        self.assertEqual(read_ref(self.root, load(self.root/'manifest.json')['latest'])['quotes']['a']['close'], 105)

    def test_missing_provider_overlap_is_held(self):
        manifest = load(self.root/'manifest.json')
        registry = read_ref(self.root, manifest['register'])
        registry['instruments'][0]['automatic'] = True
        manifest['register'] = write_snapshot(self.root, 'register', 'Instruments', registry, self.now)
        publish_manifest(self.root, manifest)
        with patch('share_prices.yahoo', return_value=([['2026-11-13', 105]], {})):
            result = update(self.root, self.now)
        self.assertEqual(result['inserted'], 0)
        self.assertEqual(result['statuses'], {'basis_review': 1})

    def test_older_provider_window_retains_newer_accepted_close(self):
        manifest = load(self.root/'manifest.json')
        registry = read_ref(self.root, manifest['register'])
        registry['instruments'][0]['automatic'] = True
        manifest['register'] = write_snapshot(self.root, 'register', 'Instruments', registry, self.now)
        publish_manifest(self.root, manifest)
        merge(self.root, {'a': [['2026-11-13', 105]]}, {'a': 'provider_checked'}, self.now)
        with patch('share_prices.yahoo', return_value=([['2026-11-12', 100]], {})):
            self.assertEqual(update(self.root, self.now)['statuses'], {'provider_lag': 1})
        quote = read_ref(self.root, validate_feed(self.root)['latest'])['quotes']['a']
        self.assertEqual(quote['date'], '2026-11-13')
        with patch('share_prices.yahoo', return_value=([['2026-11-11', 100]], {})):
            self.assertEqual(update(self.root, self.now)['statuses'], {'basis_review': 1})

    def test_current_session_waits_for_close_and_buffer(self):
        item = {'ticker': 'TEST', 'currency': 'USD'}
        timestamps = [int((self.now-dt.timedelta(days=1)).timestamp()), int(self.now.timestamp())]
        payload = {'chart': {'result': [{'meta': {'symbol': 'TEST', 'currency': 'USD', 'exchangeTimezoneName': 'UTC',
                    'currentTradingPeriod': {'regular': {'end': int((self.now+dt.timedelta(hours=1)).timestamp())}}},
                    'timestamp': timestamps, 'indicators': {'quote': [{'close': [100, 105]}]}}]}}
        with patch('share_prices.urllib.request.urlopen', side_effect=lambda *a, **k: io.BytesIO(json.dumps(payload).encode())):
            points, _ = yahoo(item, '2026-11-12', self.now)
            self.assertEqual(points, [['2026-11-13', 100]])
            points, _ = yahoo(item, '2026-11-12', self.now+dt.timedelta(hours=3))
            self.assertEqual(points, [['2026-11-13', 100], ['2026-11-14', 105]])


class OptionsArchiveTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        # After the US close. Two editions in one Singapore day must not refetch.
        self.now = dt.datetime(2026, 12, 23, 0, 30, tzinfo=dt.timezone.utc)
        self.calendar = {'2026-12-18', '2026-12-21', '2026-12-22'}
        calendar = patch('equity_iv.sessions', return_value={'NVDA': self.calendar, 'GOOGL': self.calendar})
        calendar.start()
        self.addCleanup(calendar.stop)

    @staticmethod
    def sample(ticker, days):
        return [dict(x='2026-12-' + str(n) + 'T00:00:00Z', value=v)
                for n, v in [(18, .345678), (21, .45), (22, .42), (23, .6)]]

    def run_feed(self, advance=0, get=None):
        return equity_iv.refresh(self.root, self.now + dt.timedelta(days=advance),
                                 get=get or self.sample, pause=lambda seconds: None)

    def test_exact_dates_tenors_and_retention(self):
        report = self.run_feed()
        self.assertEqual(len(report['series']), 6)
        for entry in report['series']:
            self.assertIn(entry['ticker'], ('NVDA', 'GOOGL'))
            self.assertIn('/' + entry['ticker'] + '/', entry['source_url'])
            self.assertIn('/' + str(entry['days']) + '-day/', entry['source_url'])
            col = equity_iv.DAYS.index(entry['days']) + 1
            self.assertEqual(entry['rows'][0][col], 34.5678)
            self.assertEqual(entry['rows'][-1][0], '2026-12-22')
            self.assertEqual(entry['rows'][-1][col], 42)
            self.assertEqual(entry['rows'][-1].count(None), 2)
        with patch('equity_iv.sessions', side_effect=AssertionError('repeated request')):
            self.assertEqual(self.run_feed(), report)
        self.calendar.add('2026-12-23')
        def outage(*args):
            raise OSError()
        failed = self.run_feed(1, outage)
        self.assertEqual(failed['series'], report['series'])
        self.assertEqual(failed['checks'][0]['last_date'], '2026-12-22')
        self.assertEqual(failed['checks'][0]['status'], 'fetch_failed')
        updated = self.run_feed(2)
        self.assertEqual(updated['series'][0]['rows'][-1][0], '2026-12-23')
        self.assertEqual(updated['checks'][0]['status'], 'updated')

    def test_priority_60_sidecar_identity_and_retention(self):
        old = self.run_feed()
        side = equity_iv.refresh60(self.root, self.now, get=self.sample, pause=lambda seconds: None)
        self.assertEqual(equity_iv.load(self.root / equity_iv.FILE), old)
        self.assertEqual([entry['ticker'] for entry in side['series']], ['NVDA', 'GOOGL'])
        self.assertTrue(all(entry['days'] == 60 for entry in side['series']))
        self.assertEqual(side['series'][0]['rows'][0], ['2026-12-18', 34.5678])
        self.assertEqual(side['series'][0]['rows'][-1], ['2026-12-22', 42])
        with patch('equity_iv.sessions', side_effect=AssertionError('repeated request')):
            self.assertEqual(equity_iv.refresh60(self.root, self.now, get=self.sample), side)
        self.calendar.add('2026-12-23')
        def unavailable(*args):
            raise OSError()
        next_day = self.now + dt.timedelta(days=1)
        retained = equity_iv.refresh60(self.root, next_day, get=unavailable, pause=lambda seconds: None)
        self.assertEqual(retained['series'], side['series'])
        self.assertEqual(retained['checks'][0]['status'], 'fetch_failed')
        retained['series'][0]['days'] = 180
        with self.assertRaises(ValueError):
            equity_iv.unpack60(retained, next_day.date())

    def test_bad_series_and_access_limit(self):
        def damaged(ticker, days):
            items = self.sample(ticker, days)
            if days == 30:
                items[0]['value'] = -1
            if days == 90:
                items.append(items[0])
            if days == 180:
                items[0]['value'] = None
            return items
        report = self.run_feed(get=damaged)
        self.assertEqual([e['days'] for e in report['series']], [180, 180])
        calls = []
        def limited(ticker, days):
            calls.append((ticker, days))
            raise equity_iv.urllib.error.HTTPError('https://www.alphaquery.com', 429, '', {}, None)
        self.assertEqual(self.run_feed(1, limited)['series'], report['series'])
        self.assertEqual(calls, [('NVDA', 30)])

    def test_changed_overlap_and_bad_archive(self):
        original = self.run_feed()
        self.calendar.add('2026-12-23')
        def conflict(ticker, days):
            items = self.sample(ticker, days)
            items[1]['value'] = .99
            return items
        updated = self.run_feed(1, conflict)
        self.assertEqual(updated['series'], original['series'])
        self.assertEqual(updated['checks'][0]['status'], 'basis_review')
        updated['series'][0]['currency'] = 'EUR'
        with self.assertRaises(ValueError):
            equity_iv.unpack(updated, self.now.date())


if __name__ == '__main__':
    unittest.main()

