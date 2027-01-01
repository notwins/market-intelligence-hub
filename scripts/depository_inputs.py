"""Resolve the published Data Depository for one edition. No publisher, storage service or delivery calls."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone, timedelta
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

SGT = timezone(timedelta(hours=8))
API = 'https://api.github.com/repos/notwins/market-intelligence-hub/'
RAW = 'https://raw.githubusercontent.com/notwins/market-intelligence-hub/'
PAGE = 'https://notwins.github.io/market-intelligence-hub/'
PRICE = RAW + 'market-prices/'
DIGEST = lambda b: hashlib.sha256(b).hexdigest()


def require(test, message):
    if not test:
        raise ValueError(message)


def instant(value):
    result = datetime.fromisoformat(value.replace('Z', '+00:00'))
    require(result.tzinfo, 'Missing time zone')
    return result


def safe(name):
    require(bool(re.fullmatch(r'[a-zA-Z0-9_./^ -]+', name)) and
            not name.startswith('/') and '..' not in name and str(PurePosixPath(name)) == name,
            'Invalid data path')
    return name


def read(url):
    require(url.startswith((RAW, API)) or url==PAGE+'data-depository.v1.json', 'Unsupported source')
    req = Request(url, headers={'User-Agent': 'MarketIntel-Depository/1', 'Cache-Control': 'no-cache'})
    for retry in (False, True):
        try:
            with urlopen(req, timeout=50) as r:
                body = r.read(64_000_001)
            require(0 < len(body) <= 64_000_000, 'Empty or oversized input')
            return body
        except OSError:
            if retry:
                raise


def revision(cutoff):
    # An unpublished main commit is ineligible, even when committed before the cutoff.
    releases = json.loads(read(API + 'deployments?environment=github-pages&per_page=30'))
    for release in releases:
        if instant(release['created_at']) > cutoff:
            continue
        statuses = json.loads(read(API + 'deployments/' + str(int(release['id'])) + '/statuses'))
        if any(s['state']=='success' and instant(s['created_at']) <= cutoff for s in statuses):
            hub = release['sha']
            break
    else:
        raise ValueError('No eligible Pages release')
    params = urlencode(dict(sha='market-prices', until=cutoff.astimezone(timezone.utc).isoformat(), per_page=1))
    prices = json.loads(read(API + 'commits?' + params))[0]['sha']
    require(all(re.fullmatch('[a-f0-9]{40}', s) for s in (hub, prices)), 'Invalid source revision')
    return {'site':hub, 'prices':prices}


class Edition:
    def __init__(self, cache, cutoff, local=None):
        self.cache, self.cutoff, self.local = cache, cutoff, local
        cache.mkdir(parents=True, exist_ok=True)
        lock = cache/'edition.json'
        if not lock.exists():
            pin = dict(schema=1, cutoff=cutoff.isoformat(), preview=bool(local),
                       revisions=revision(cutoff) if not local else {})
            with lock.open('x', encoding='utf8') as f:
                json.dump(pin, f)
        self.pin = json.loads(lock.read_bytes())
        require(self.pin['schema']==1 and self.pin['cutoff']==cutoff.isoformat() and self.pin['preview']==bool(local),
                'Use a fresh directory for another date or mode')
        self.catalog = json.loads(self.get('site','data-depository.v1.json'))
        self.clients = self.catalog['clients']
        require(self.catalog['schema']==self.clients['schema']==1 and self.clients['market']==PRICE, 'Unknown catalogue')
        self.refs = {r['key']:r for r in self.catalog['sources']}
        self.refs.update(self.clients['support'])

    def get(self, domain, name, ref=None):
        safe(name)
        target = self.cache/domain/name
        if target.is_file():
            body = target.read_bytes()
        else:
            if self.local:
                body = (self.local[domain]/name).read_bytes()
            else:
                sha = self.pin['revisions'][domain]
                require(re.fullmatch('[a-f0-9]{40}', sha), 'Invalid revision')
                body = read(RAW + sha + ('/site/' if domain=='site' else '/') + quote(name))
        if ref:
            require(ref.get('bytes', len(body)) == len(body) and ref['sha256']==DIGEST(body),
                    'Unverified reference '+name)
        if not target.exists():
            target.parent.mkdir(parents=True,exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as f:
                f.write(body)
            os.replace(f.name, target)
        return body

    def source(self, key):
        ref=self.refs[key]
        try:
            return self.get('site',ref['path'],ref)
        except ValueError:
            # A producer may commit data and let the Pages build regenerate the catalogue.
            # Accept a rebuilt digest only for the same path and bytes at the pinned revision.
            if self.local:
                raise
            live=self.cache/'published-directory.json'
            if not live.exists():
                body=read(PAGE+'data-depository.v1.json')
                with tempfile.NamedTemporaryFile(dir=self.cache, delete=False) as f:
                    f.write(body)
                os.replace(f.name,live)
            catalog=json.loads(live.read_bytes())
            require(catalog['schema']==catalog['clients']['schema']==1, 'Unknown deployed catalogue')
            entries={r['key']:r for r in catalog['sources']}
            entries.update(catalog['clients']['support'])
            current=entries[key]
            require(current['path']==ref['path'], 'Source path changed')
            return self.get('site',ref['path'],current)

    def market(self):
        doc=json.loads(self.get('prices','manifest.json'))
        require(doc.get('public_display_approved') is True and doc.get('public_display_basis') and
                doc.get('mode')=='daily_close' and doc.get('schema_version')==1 and
                instant(doc['generated_at'])<=self.cutoff, 'Ineligible market generation')
        def linked(ref):
            return json.loads(self.get('prices',ref['path'],ref))
        items=linked(doc['register'])['instruments']
        quote=linked(doc['latest'])
        require(quote['generated_at']==doc['generated_at'] and
                set(quote['quotes']).issubset({x['id'] for x in items}) and
                len({x['id'] for x in items})==len(items)==doc['count'], 'Mixed price generations')
        return doc,items,quote['quotes']

    def prepare(self, profile):
        with ThreadPoolExecutor(6) as pool:
            list(pool.map(self.source,self.clients[profile]))
        if profile=='bonds':
            return
        doc,items,quotes=self.market()
        if profile=='nvda':
            item,=[i for i in items if (i['ticker'],i['exchange'],i['currency'],i['basis'])==
                   ('NVDA','NasdaqGS','USD','source_close_not_total_return')]
            value=quotes[item['id']]
            require(value['status']=='provider_checked' and value['close']>0 and
                    date.fromisoformat(value['date']) < self.cutoff.date(),'Unreviewed NVDA close')
        if profile=='cross':
            daily=json.loads(self.source('fx'))
            require(daily['contractVersion']=='fred-daily/1.0.0' and daily['verified_provider_refresh'] is True
                    and instant(daily['retrieved_at'])<=self.cutoff,'Ineligible daily FX')
        if profile=='desktop':
            for month,ref in doc['months'].items():
                require(json.loads(self.get('prices',ref['path'],ref))['month']==month, 'Wrong month')

    def run(self, profile, renderer, output):
        self.prepare(profile)
        output.mkdir(exist_ok=True,parents=True)
        edition=self.cutoff.date().isoformat()
        if profile=='desktop':
            return
        if profile=='bonds':
            subprocess.run([sys.executable,'-B',str(renderer/'run.py'),'--date',edition,
                            '--output-dir',str(output),'--feeds-dir',str(self.cache/'site/data')],check=True)
        elif profile=='nvda':
            # The verified renderer owns rounding, model inputs, layout and PDF checks.
            path=renderer/'scripts/render_daily_nvda_pricing.py'
            spec=importlib.util.spec_from_file_location('pricing',path)
            mod=importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            def bound(url,limit=12_000_000):
                if url.startswith(PRICE):
                    body=self.get('prices',url[len(PRICE):])
                elif url==PAGE+self.refs['grids']['path']:
                    body=self.source('grids')
                else:
                    raise ValueError('Unrecognized pricing source')
                require(len(body)<=limit, 'Oversized input')
                return body
            # Both pricing files belong to the same pinned Hub revision. Even a
            # verified renderer can carry a different local spread edition.
            # The earlier desk-only renderer has no spread reader.
            if hasattr(mod,'spread_snapshot'):
                read_spreads=mod.spread_snapshot
                def pinned_spreads(_renderer_site, day):
                    ref=self.refs['spreads']
                    require(ref['path']=='tools/accumulator-spread-quotes.js','Unknown spread path')
                    self.source('spreads')  # recheck the digest on reuse
                    return read_spreads(self.cache/'site', day)
                mod.spread_snapshot=pinned_spreads
            mod.read=bound
            old=sys.argv
            try:
                sys.argv=[str(path),'--edition',edition,'--out-dir',str(output)]
                mod.main()
            finally:
                sys.argv=old
        elif profile=='cross':
            # Scope the URL adapter to this private child only. No renderer files are edited.
            plugin=self.cache/'input-reader.cjs'
            plugin.write_text(READER,encoding='utf8')
            env=dict(os.environ,NODE_OPTIONS='--require '+json.dumps(plugin.as_posix()))
            cmd=[sys.executable,'-B',str(renderer/'run.py'),'--output-dir',str(output)]
            if self.local or self.cutoff.hour!=9:
                cmd+=['--preview']
            else:
                cmd+=['--date',edition]
            subprocess.run(cmd,env=env,check=True)


READER=r"""
'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const raw='https://raw.githubusercontent.com/notwins/market-intelligence-hub/';
const page='https://notwins.github.io/market-intelligence-hub/';
const pin=require('./edition.json'), root=pin.revisions, native=global.fetch;
const contract=require('./site/data-depository.v1.json'), market=contract.clients.market;
const prices=require('./prices/manifest.json');
const refs=[prices.latest,prices.register,...Object.values(prices.months)];
const reg=require('./prices/'+prices.register.path);
for(const i of reg.instruments) refs.push(i.history);
const cache=new Map();
async function bytes(domain,name){
  if(!/^[a-z0-9_./^ -]+$/i.test(name)||name.includes('..')||name.startsWith('/'))throw Error('Unexpected path');
  const file=path.join(__dirname,domain,name);
  const fromDisk=fs.existsSync(file);
  let body;
  if(fromDisk)body=fs.readFileSync(file);
  else if(pin.preview){
    const folders=require('./local.json');
    const source=path.join(folders[domain],name);
    if(!fs.existsSync(source))return null;
    body=fs.readFileSync(source);
  }else{
    const url=raw+root[domain]+(domain==='site'?'/site/':'/')+name.split('/').map(encodeURIComponent).join('/');
    const response=await native(url,{signal:AbortSignal.timeout(45000)});
    if(response.status===404)return null;
    if(!response.ok)throw Error('Unavailable published source '+response.status);
    body=Buffer.from(await response.arrayBuffer());
  }
  const ref=domain==='prices'&&refs.find(x=>x.path===name);
  if(ref&&(body.length!==ref.bytes||crypto.createHash('sha256').update(body).digest('hex')!==ref.sha256))
    throw Error('Unverified price file');
  if(!fromDisk){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,body);}
  return body;
}
global.fetch=async url=>{
  const s=String(url),domain=s.startsWith(page)?'site':s.startsWith(market)?'prices':null;
  if(!domain)throw Error('Outside the edition');
  const key=decodeURIComponent(s.slice((domain==='site'?page:market).length));
  if(!cache.has(s))cache.set(s,bytes(domain,key).catch(e=>{cache.delete(s);throw e;}));
  const body=await cache.get(s);
  return new Response(body,{status:body?200:404});
};
"""


def main():
    p=argparse.ArgumentParser()
    p.add_argument('profile',choices=('cross','bonds','nvda','desktop'))
    p.add_argument('--date',type=date.fromisoformat,required=True)
    p.add_argument('--cache',type=Path,required=True)
    p.add_argument('--renderer',type=Path)
    p.add_argument('--output-dir',type=Path,required=True)
    p.add_argument('--preview',nargs=2,type=Path,metavar=('SITE','PRICES'))
    args=p.parse_args()
    now=datetime.now(SGT)
    cutoff=datetime.combine(args.date,datetime.min.time(),SGT).replace(hour=9)
    local=None
    if args.preview:
        require(args.date==now.date(),'Preview uses today’s date')
        state=args.cache/'edition.json'
        cutoff=instant(json.loads(state.read_bytes())['cutoff']) if state.exists() else now
        require(cutoff.date()==now.date() and cutoff<=now,'Stale preview')
        local=dict(zip(('site','prices'),(x.resolve() for x in args.preview)))
    else:
        require(cutoff<=now,'Edition cutoff is in the future')
    ed=Edition(args.cache.resolve(),cutoff,local)
    if local:
        (ed.cache/'local.json').write_text(json.dumps({k:str(v) for k,v in local.items()}),encoding='utf8')
    if args.profile!='desktop':
        require(args.renderer and args.renderer.is_dir(),'Verified renderer directory required')
    ed.run(args.profile,args.renderer.resolve() if args.renderer else None,args.output_dir.resolve())
    print(json.dumps({'profile':args.profile,**ed.pin,'catalogue':DIGEST(ed.get('site','data-depository.v1.json'))}))


if __name__=='__main__':
    main()
