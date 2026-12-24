"""Verify the public macro input contract before a Hub refresh."""
import datetime
import json
import math
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1] / 'site'
DATA = json.loads((ROOT / 'data/global-macro.json').read_text(encoding='utf-8'))


class GlobalMacro(unittest.TestCase):
    def test_calendar(self):
        days = DATA['quarters']
        self.assertEqual(len(days), 6)
        months = [int(day[:4]) * 12 + int(day[-2:]) for day in days]
        self.assertEqual(months, list(range(months[0], months[0]-18, -3)))
        for c in ('US', 'SG', 'CH', 'CN', 'AU'):
            obs = DATA['countries'][c]
            for field in ('gdp','policy','on','cpi','core','unemp','emp','jobs','reserves'):
                self.assertIn(field, obs)
            curve = DATA['curves'][c]
            self.assertLessEqual(curve['date'], DATA['checked'])
            self.assertTrue(math.isfinite(curve['values']['10Y']))
            for series in [curve, DATA['extras'][c], *obs.values()]:
                self.assertTrue(series['ref'])
                for key in series['ref']:
                    self.assertTrue(DATA['sources'][key].startswith('https://'))
            for key, series in obs.items():
                self.assertEqual(len(series['v']), 7)
                for i, pt in enumerate(series['v']):
                    if pt is None:
                        continue
                    when, value = pt
                    datetime.date.fromisoformat(when+'-01' if len(when)==7 else when)
                    self.assertLessEqual(when, DATA['checked'])
                    if i:
                        self.assertLessEqual(when[:7], days[i-1])
                        self.assertGreater(when[:7], days[i] if i < 6 else '1900-01')
                    if (c,key)==('SG','policy'):
                        self.assertIn(value, ('Hold','Tighten','Ease'))
                    else:
                        self.assertTrue(math.isfinite(value))
    def test_reference_rates(self):
        rates = DATA['fx']
        self.assertEqual(len(rates),5)
        for i,r in enumerate(rates):
            self.assertEqual(len(r),6)
            self.assertTrue(all(math.isfinite(n) and n > 0 for n in r[1:]))
            self.assertLessEqual(r[0],DATA['checked'])
            age = datetime.date.fromisoformat(rates[0][0])-datetime.date.fromisoformat(r[0])
            self.assertLess(abs(age.days-91*i),8)
    def test_routes(self):
        for f in [next(ROOT.glob('Primary Navigation*js')), ROOT/'quick-access.html']:
            self.assertIn('global-macro.html', f.read_text(encoding='utf-8'))


if __name__=='__main__':
    unittest.main()
