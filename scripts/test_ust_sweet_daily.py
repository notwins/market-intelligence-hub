"""Offline coverage for the daily UST ranking and its downloadable sheet."""
import hashlib
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from refresh_ust_sweet_spot import OUTPUT, ROOT, picks, publish, risk, date, shift


class DailyScreenTests(unittest.TestCase):
    def test_dynamic_and_inclusive(self):
        rows = [dict(isin=tag, mat=mat, y=y, dur=dur)
                for tag, mat, y, dur in [('A','2043-12-31',5.45,11.2),
                                         ('B','2044-01-01',5.47,11.1),
                                         ('C','2045-02-15',5.50,11.6)]]
        d = dict(settle='2026-12-31', bonds=rows)
        self.assertEqual(picks(d), dict(primary='B',highest='C',earlier='A'))
        rows[0]['y'] = 5.55
        self.assertEqual(picks(d), dict(primary='A',highest='A',earlier='A'))
        rows[0]['mat'] = '2044-01-02'
        self.assertIsNone(picks(d)['earlier'])

    def test_saved_output(self):
        d = json.loads((ROOT / OUTPUT).read_text())
        body = (ROOT / OUTPUT.with_suffix('.pdf')).read_bytes()
        self.assertEqual(d['pdfSHA256'],hashlib.sha256(body).hexdigest())
        self.assertTrue(body.startswith(b'%PDF-') and body.rstrip().endswith(b'%%EOF'))
        self.assertEqual(d['picks'],picks(d))
        self.assertEqual(len(d['curves']),6)
        self.assertEqual(len(d['histDates']),241)
        self.assertEqual(len(d['bonds']),len({r['isin'] for r in d['bonds']}))
        day = date(d['date'])
        for r in d['bonds']:
            self.assertTrue(shift(day,120)<=date(r['mat'])<=shift(day,240))
            self.assertTrue(r['coupon']>4 and 0<r['bid']<=r['ask'])
            calc=risk(r['coupon'],date(r['mat']),date(d['settle']),r['ask'],r['y'])
            self.assertAlmostEqual(calc['dur'],r['dur'])
            self.assertEqual([len(r[k]) for k in ('vals','yy','hist')],[6,6,241])
            if r['est']:
                self.assertEqual(len(set(r['arPeers'])),2)
                self.assertEqual(r['ar'],round(r['ar']))

    def test_reject_incomplete_pdf(self):
        d=json.loads((ROOT / OUTPUT).read_text())
        with TemporaryDirectory() as tmp:
            path=Path(tmp)/OUTPUT
            path.parent.mkdir(parents=True)
            path.write_bytes(b'saved')
            path.with_suffix('.pdf').write_bytes(b'previous')
            with patch('ust_sweet_pdf.render',return_value=b'%PDF-broken'):
                with self.assertRaises(ValueError):
                    publish(d,Path(tmp),b'saved')
            self.assertEqual(path.read_bytes(),b'saved')
            self.assertEqual(path.with_suffix('.pdf').read_bytes(),b'previous')
