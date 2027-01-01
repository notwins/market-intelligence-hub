"""Synthetic, offline checks for edition source selection and integrity."""
from datetime import datetime, timedelta
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import depository_inputs as di

T=datetime(2026,1,12,9,tzinfo=di.SGT)
BEFORE=(T-timedelta(seconds=1)).isoformat()
AFTER=(T+timedelta(seconds=1)).isoformat()


class Inputs(unittest.TestCase):
    def test_publication_cutoff(self):
        def fixture(url):
            if 'commits?' in url:
                self.assertIn('until=2026-01-12T01%3A00%3A00',url)
                return json.dumps([{'sha':'c'*40}])
            if url.endswith('/statuses'):
                return json.dumps([dict(state='success',created_at=AFTER if '/2/' in url else BEFORE)])
            return json.dumps([dict(id=n,sha=str(n)*40,created_at=BEFORE) for n in (2,1)])
        with patch.object(di,'read',fixture):
            self.assertEqual(di.revision(T),{'site':'1'*40,'prices':'c'*40})

    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.local={d:self.root/d for d in ('site','prices')}
        for folder in self.local.values():
            folder.mkdir()
        clients=dict(schema=1,market=di.PRICE,support={},nvda=[])
        (self.local['site']/'data-depository.v1.json').write_text(json.dumps(dict(schema=1,sources=[],clients=clients)))
        self.doc=dict(schema_version=1,public_display_approved=True,public_display_basis='fixture',
                      mode='daily_close',generated_at=BEFORE,count=1)
        item=dict(id='nvda',ticker='NVDA',exchange='NasdaqGS',currency='USD',basis='source_close_not_total_return')
        quote=dict(status='provider_checked',date='2026-01-09',close=1)
        for name,obj in [('register',dict(instruments=[item])),('latest',dict(generated_at=BEFORE,quotes=dict(nvda=quote)))]:
            body=json.dumps(obj).encode()
            (self.local['prices']/name).write_bytes(body)
            self.doc[name]=dict(path=name,bytes=len(body),sha256=di.DIGEST(body))

    def edition(self):
        (self.local['prices']/'manifest.json').write_text(json.dumps(self.doc))
        return di.Edition(self.root/'cache',T,self.local)

    def test_renderer_must_use_the_pinned_spread_file(self):
        path='tools/accumulator-spread-quotes.js'
        body=b'fixture from the published edition'
        release=self.local['site']/path
        release.parent.mkdir()
        release.write_bytes(body)
        directory=self.local['site']/'data-depository.v1.json'
        cat=json.loads(directory.read_bytes())
        cat['clients'].update(nvda=['spreads'], support={
            'spreads':dict(path=path,bytes=len(body),sha256=di.DIGEST(body))})
        directory.write_text(json.dumps(cat))
        renderer=self.root/'renderer'
        wrong=renderer/'site'/path
        wrong.parent.mkdir(parents=True)
        wrong.write_bytes(b'other edition')
        runner=renderer/'scripts'/'render_daily_nvda_pricing.py'
        runner.parent.mkdir()
        runner.write_text('''from pathlib import Path
def spread_snapshot(site, edition):
    return (site/'tools/accumulator-spread-quotes.js').read_bytes()
def main():
    import sys
    result=spread_snapshot(Path(__file__).parents[1]/'site',sys.argv[2])
    (Path(sys.argv[-1])/'used').write_bytes(result)
''')
        edition=self.edition()
        output=self.root/'out'
        edition.run('nvda',renderer,output)
        self.assertEqual((output/'used').read_bytes(),body)
        self.assertEqual(wrong.read_bytes(),b'other edition')
        (edition.cache/'site'/path).write_bytes(b'tampered')
        with self.assertRaises(ValueError):
            edition.run('nvda',renderer,output)

    def test_legacy_desk_only_renderer(self):
        runner=self.root/'renderer/scripts/render_daily_nvda_pricing.py'
        runner.parent.mkdir(parents=True)
        runner.write_text('''from pathlib import Path
def main():
    import sys
    (Path(sys.argv[-1])/'used').write_bytes(read('https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/manifest.json'))
''')
        edition=self.edition()
        output=self.root/'out'
        edition.run('nvda',runner.parents[1],output)
        self.assertEqual((output/'used').read_bytes(),(self.local['prices']/'manifest.json').read_bytes())

    def test_reuse_and_integrity(self):
        self.edition().prepare('nvda')
        (self.local['prices']/'latest').unlink()
        self.edition().prepare('nvda')
        with self.assertRaises(ValueError):
            di.Edition(self.root/'cache',T+timedelta(days=1),self.local)
        (self.root/'cache/prices/latest').write_bytes(b'{}')
        with self.assertRaisesRegex(ValueError,'Unverified'):
            self.edition().prepare('nvda')

    def test_future(self):
        self.doc['generated_at']=AFTER
        with self.assertRaisesRegex(ValueError,'Ineligible'):
            self.edition().prepare('nvda')

    def test_private(self):
        self.doc['public_display_approved']=False
        with self.assertRaisesRegex(ValueError,'Ineligible'):
            self.edition().prepare('nvda')

    def test_paths(self):
        for name in ('../other','/other','https://example.org','x/../y'):
            with self.assertRaises(ValueError):
                di.safe(name)


if __name__=='__main__':
    unittest.main()
