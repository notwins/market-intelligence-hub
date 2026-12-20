"""Read back the published Federal Reserve and Swiss files from the deployed Hub."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
FILES = ('fed-history-coverage.json', 'fred-daily-status.json', 'fred-latest.json',
         'fred-weekly-fx.json', 'fred-weekly-fx.csv', 'fred-weekly-yields.json',
         'fred-weekly-yields.csv', 'fred-daily.json', 'fed-monthly.json', 'market.json',
         'swiss-government-yields-status.json', 'swiss-government-yields.json',
         'swiss-government-yields.csv')


def verify(fetch, directory=ROOT/'site/data'):
    def compare(name):
        expected = hashlib.sha256((directory/name).read_bytes()).digest()
        actual = hashlib.sha256(fetch('data/'+name)).digest()
        if expected != actual:
            raise ValueError('Published file differs from validated history: '+name)

    # Check the small receipts before fetching the larger histories.
    compare(FILES[0])
    compare('swiss-government-yields-status.json')
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(compare, [n for n in FILES[1:] if n!='swiss-government-yields-status.json']))
    latest = json.loads((directory/FILES[0]).read_bytes())
    swiss = json.loads((directory/'swiss-government-yields-status.json').read_bytes())
    return {'result':'passed','verified_files':len(FILES), 'source':latest['retrieval_route'],
            'observation_dates':{k:v['observation_date'] for k,v in latest['families'].items()},
            'swiss_through':swiss['through']}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base-url',required=True)
    args=parser.parse_args()
    base=args.base_url.rstrip('/')+'/'
    if urlsplit(base).scheme!='https' or not urlsplit(base).hostname:
        parser.error('An HTTPS deployment URL is required')
    for attempt in range(5):
        def fetch(name):
            key=os.environ.get('GITHUB_RUN_ID','manual')+'-'+str(time.time_ns())
            req=Request(base+name+'?history-verify='+key,
                        headers={'Cache-Control':'no-cache','User-Agent':'MarketIntel public data verification'})
            with urlopen(req,timeout=45) as response:
                if response.status!=200:
                    raise ValueError('Unavailable: '+name)
                return response.read(40_000_001)
        try:
            print(json.dumps(verify(fetch)))
            return
        except (ValueError,OSError) as exc:
            if attempt==4:
                raise
            print('Waiting for Pages propagation:',str(exc)[:160])
            time.sleep(10)


if __name__=='__main__':
    main()
