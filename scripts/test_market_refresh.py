"""Offline checks for the live data routes, coverage, clocks and safe failures."""
from datetime import datetime, timezone
import csv
from io import BytesIO
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

import board_releases
import verify_market_history
import refresh_market_history as market
import refresh_swiss_monthly as swiss
from update_fed_history import atomic_json, read_json

NOW = datetime(2026, 12, 20, tzinfo=timezone.utc)
DATA = Path(__file__).resolve().parents[1]/'site'/'data'


class SharedMarketTests(unittest.TestCase):
    def test_queued_market_refresh_survives_a_later_site_push(self):
        workflows = DATA.parents[1]/'.github'/'workflows'
        members = []
        for path in workflows.glob('*.yml'):
            text = path.read_text(encoding='utf-8')
            if 'group: market-hub-publish' not in text:
                continue
            members.append(path.name)
            group = text.split('\nconcurrency:\n', 1)[1].split('\njobs:', 1)[0]
            self.assertIn('  queue: max', group.splitlines(), path.name)
            self.assertIn('  cancel-in-progress: false', group.splitlines(), path.name)
        self.assertIn('publish.yml', members)

    def test_publisher_daily_and_monthly_routes_stay_isolated(self):
        text = (DATA.parents[1]/'.github'/'workflows'/'publish.yml').read_text()
        steps = text.split('      - name: ')
        for path in ['refresh_market_history.py','refresh_swiss_monthly.py']:
            step=next(s for s in steps if 'scripts/'+path in s)
            self.assertIn("github.event.schedule == '0 0 * * *'",step)
            self.assertIn("steps.sgs_mode.outputs.enabled != 'true'",step)
            self.assertNotIn('!inputs.history_only',step)
            self.assertNotIn('!inputs.prices_only',step)
            self.assertIn("github.event_name == 'workflow_dispatch'",step)
        archive=next(s for s in steps if 'scripts/update_fed_history.py --monthly-only' in s)
        self.assertIn("(github.event_name == 'workflow_dispatch' && !inputs.prices_only)",archive)
        self.assertIn("github.event.schedule == '17 6 * * 6'",archive)
        self.assertIn("hashFiles('site/data/history-fed.json') == ''",archive)
        self.assertIn("needs.build.outputs.history_outcome == 'failure'",text)
        self.assertIn("needs.build.outputs.weekly_outcome == 'failure'",text)
        self.assertIn("steps.sgs_mode.outputs.enabled == 'true' || inputs.prices_only",text)
        for path in ['update_news.py','credit_yields.py','update_fed_history.py','refresh_treasury_catalogue.py']:
            self.assertIn('!inputs.history_only',next(s for s in steps if 'scripts/'+path in s))
        self.assertIn("cron: '0 11 * * *'",text)
        self.assertIn('scripts/verify_market_history.py --base-url',text)

    def test_all_39_codes_use_fred_csv_directly_when_available(self):
        def mock_csv(codes):
            return ('observation_date,'+','.join(codes)+'\n2026-12-11,'+
                    ','.join('1.2345' for _ in codes)+'\n')
        raw, receipts, route = market.from_fred(NOW, mock_csv)
        self.assertEqual(route,'FRED')
        self.assertEqual(set(raw),set(board_releases.MAPPING.values()))
        self.assertEqual(len(raw),39)
        self.assertEqual([s for group in receipts for s in group['series']],market.CODES)
        self.assertTrue(all(r=={'2026-12-11':1.2345} for r in raw.values()))

    def test_incremental_fred_preserves_early_history_and_rechecks_overlap(self):
        old={'retrieval_route':'FRED','id':'saved-series','series':[
            {'provider_series':code,'derived':False,'latest_observation':'2026-12-11',
             'points':[['1981-01-02',1.02],['2026-12-11',1.21]],
             'missing_periods':['1990-01-01']} for code in market.CODES]}
        def response(codes,start=None):
            self.assertEqual(start,'2026-09-12')
            return ('observation_date,'+','.join(codes)+'\n2026-12-11,'+
                    ','.join(['1.24']*len(codes))+'\n2026-12-14,'+','.join(['1.26']*len(codes))+'\n')
        raw,receipts,_=market.from_fred(NOW,response,prior=old)
        self.assertEqual(raw['DEXSIUS'],{'1981-01-02':1.02,'1990-01-01':None,
                                         '2026-12-11':1.24,'2026-12-14':1.26})
        self.assertEqual(receipts[0]['base_dataset'],old['id'])
        with self.assertRaises(ValueError):
            market.from_fred(NOW,lambda codes,start:response(codes,start).replace(
                '2026-12-11','2026-12-13'),prior=old)

    def test_live_verifier_rejects_stale_files(self):
        def fetch(path):
            return (DATA.parent/path).read_bytes()
        self.assertEqual(verify_market_history.verify(fetch)['verified_files'],13)
        with self.assertRaisesRegex(ValueError,'fred-weekly-fx.csv'):
            verify_market_history.verify(lambda path: b'old' if path.endswith('fred-weekly-fx.csv') else fetch(path))

    def test_official_fallback_maps_sdmx_and_preserves_gaps(self):
        def package(name, value='1.29'):
            buf=BytesIO()
            with ZipFile(buf,'w') as folder:
                folder.writestr('H10_data.xml',f"""<Root xmlns="urn:sdmx">
                <Series SERIES_NAME="{name}" FREQ="9">
                  <Obs TIME_PERIOD="2026-12-10" OBS_STATUS="A" OBS_VALUE="{value}"/>
                  <Obs TIME_PERIOD="2026-12-11" OBS_STATUS="ND" OBS_VALUE="0"/>
                  <Obs TIME_PERIOD="2027-01-21" OBS_STATUS="A" OBS_VALUE="1"/>
                </Series></Root>""")
            return buf.getvalue()
        def extract(name,value):
            return board_releases.extract('H10','1976-12-20',NOW.date(),lambda rel:package(name,value))
        raw,receipt=extract('RXI_N.B.SI','1.29')
        self.assertEqual(raw,{'DEXSIUS':{'2026-12-10':1.29,'2026-12-11':None}})
        self.assertEqual(len(receipt['sha256']),64)
        self.assertIn('DEXUSAL',extract('RXI$US_N.B.AL','0.68')[0])
        for bad in ['0','-1','nan','inf']:
            with self.assertRaises(ValueError):
                extract('RXI_N.B.SZ',bad)

    def test_double_failure_preserves_previous_financial_files_and_success_time(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            for name in market.FILES:
                (root/name).write_text('{}\n')
            atomic_json(root/'market.json',{'history':[{'date':'2026-11-10','values':[1,2,3,4]}]})
            for name in [market.STATUS,'fred-daily-status.json']:
                atomic_json(root/name,{'last_success':'last-good'})
            prior={name:(root/name).read_bytes() for name in market.FILES if 'status' not in name and name != 'market.json'}
            def failed(now): raise OSError('Offline')
            def incomplete(now): return ({},[], 'Incomplete')
            with self.assertRaises(RuntimeError):
                market.refresh(root,NOW,primary=failed,fallback=incomplete)
            self.assertEqual({k:(root/k).read_bytes() for k in prior},prior)
            self.assertEqual(read_json(root/'market.json')['history'][0]['values'],[1,2,3,4])
            for name in [market.STATUS,'fred-daily-status.json']:
                status=read_json(root/name)
                self.assertEqual(status['status'],'failed')
                self.assertEqual(status['last_success'],'last-good')

    def test_search_series_use_shared_observation_dates_and_exact_links(self):
        from urllib.parse import parse_qs, urlsplit
        from build_site_search import market_history_entries
        entries=list(market_history_entries(read_json(DATA/'fed-history-coverage.json')))
        expected={}
        for family in ['fx','yields']:
            history=read_json(DATA/f'fred-weekly-{family}.json')
            for i,series in enumerate(history['columns']):
                expected[series['id']]=next(row['date'] for row in reversed(history['observations'])
                                            if row['values'][i] is not None)
        self.assertEqual({row['title']:row['date'] for row in entries},expected)
        for row in entries:
            dest=urlsplit(row['href'])
            self.assertEqual(dest.path,'fred-feed.html')
            self.assertEqual(parse_qs(dest.query),{'series':[row['title']]})
            self.assertEqual(row['location']['href'],row['href'])
            self.assertTrue(row['location']['exact'])
            self.assertIn(row['date'],row['status'])

    def test_weekly_daily_latest_monthly_and_consumers_agree(self):
        d=read_json(DATA/'fred-daily.json')
        weekly={name:read_json(DATA/f'fred-weekly-{name}.json') for name in ['fx','yields']}
        status=read_json(DATA/market.STATUS)
        self.assertEqual(d['id'],status['daily_dataset_id'])
        self.assertEqual(len(d['series']),63)
        self.assertEqual(d['retrieval_route'],status['retrieval_route'])
        self.assertEqual(read_json(DATA/'fred-latest.json')['id'],d['id'])
        monthly=read_json(DATA/'fed-monthly.json')
        self.assertEqual(monthly,market.monthly_projection(d,datetime.fromisoformat(d['retrieved_at'])))
        self.assertEqual(min(s['points'][0][0] for s in monthly['series']),'1977-01-01')
        daily={s['id']:dict(s['points']) for s in d['series']}
        self.assertEqual(min(daily['USD/SGD']),'1981-01-02')
        self.assertEqual(min(daily['UST 10Y']),'1976-12-20')
        self.assertEqual(min(daily['UST 1M']),'2001-07-31')
        for family,file in weekly.items():
            self.assertEqual(file['retrieval_route'],d['retrieval_route'])
            info=status['families'][family]
            self.assertEqual(info['weeks'],len(file['observations']))
            self.assertEqual(info['first_week'],'1976-12-24')
            self.assertEqual(info['observation_date'],file['observations'][-1]['date'])
            keys=[c['id'] for c in file['columns']]
            for row in file['observations']:
                self.assertEqual(row['values'],[daily[k].get(row['date']) for k in keys])
        desk=read_json(DATA/'market.json')
        self.assertEqual(desk['daily_dataset_id'],d['id'])
        self.assertEqual(len(desk['history']),30)
        for row in desk['history']:
            self.assertEqual(row['values'],[daily['UST '+key][row['date']] for key in desk['labels']])
        with (DATA/'metals/dexsius.csv').open() as handle:
            self.assertEqual({r['date']:float(r['sgd_per_usd']) for r in csv.DictReader(handle)},daily['USD/SGD'])
        with (DATA/'metals/xau-spot.csv').open() as handle:
            for row in csv.DictReader(handle):
                self.assertEqual(float(row['sgd_per_usd']) if row['sgd_per_usd'] else None,daily['USD/SGD'].get(row['date']))

    def test_monthly_average_excludes_open_and_unconfirmed_months(self):
        data={'id':'test','source_file':'file','retrieval_route':'test','retrieved_at':NOW.isoformat(),
              'series':[{'id':'CHF/SGD','derived':True,'latest_observation':'2026-11-27',
                         'points':[['1976-12-22',1.2],['2026-10-02',1.2],['2026-10-30',1.4],['2026-11-27',1.6]]}]}
        result=market.monthly_projection(data,NOW)['series'][0]
        self.assertEqual(len(result['points']),1)
        self.assertEqual(result['points'][0][0],'2026-10-01')
        self.assertAlmostEqual(result['points'][0][1],1.3)
        self.assertIn('same-date',result['aggregation'])


class SwissMonthlyTests(unittest.TestCase):
    def test_closed_month_retries_and_preserves_prior_months(self):
        def row(month, six=0.07):
            return {'month':month,'3M':-0.05,'6M':six,'12M':0.15,'2Y':0.22,'5Y':0.3,'10Y':0.51}
        old={'from':'2026-08','through':'2026-10','rows':[row('2026-08'),row('2026-09'),row('2026-10')]}
        new={'from':'2026-09','through':'2026-11','rows':[row('2026-09'),row('2026-10'),row('2026-11',None)]}
        def source(url):
            if url==swiss.FFA:
                return b'<a href="https://bad.example/resultate-gmbf.xlsx"></a><a href="https://www.efv.admin.ch/official/resultate-gmbf.xlsx"></a>'
            self.assertNotIn('bad.example',url)
            return b'test'
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            path=root/(swiss.BASE+'.json')
            atomic_json(path,old)
            with patch.object(swiss,'collect',side_effect=[old,new]) as get:
                self.assertEqual(swiss.refresh(root,NOW,source)['status'],'awaiting_release')
                self.assertEqual(swiss.refresh(root,NOW,source)['status'],'ok')
                self.assertEqual(get.call_args.args[-1],'2026-11')
                self.assertEqual(read_json(path)['rows'],old['rows']+[row('2026-11',None)])
                self.assertEqual(swiss.refresh(root,NOW,lambda url:self.fail('Month already loaded'))['months'],4)
            before=path.read_bytes()
            with self.assertRaises(ValueError):
                swiss.refresh(root,datetime(2027,1,1,tzinfo=timezone.utc),lambda url:b'blank')
            self.assertEqual(path.read_bytes(),before)
            self.assertEqual(read_json(root/swiss.STATUS)['status'],'failed')
        with self.assertRaises(ValueError):
            swiss.combined(old,new,'2026-10')
        with self.assertRaises(ValueError):
            swiss.combined(old,{**new,'rows':[row('2026-10',None)]},'2026-11')

    def test_swiss_health_tracks_latest_closed_month(self):
        details=read_json(DATA/swiss.STATUS)
        saved=read_json(DATA/(swiss.BASE+'.json'))
        self.assertEqual(details['through'],saved['through'])
        self.assertEqual(details['months'],len(saved['rows']))
        self.assertLess(saved['through'],details['last_attempt'][:7])
        self.assertTrue(details['auction_url'].startswith('https://'))
        self.assertNotIn('1M',saved['rows'][0])


if __name__=='__main__':
    unittest.main()
