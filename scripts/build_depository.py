"""Rebuild the UI catalogue with the architecture map. No API calls, source rows or private inputs."""
from pathlib import Path
from hashlib import sha256
import json, csv, re
from collections import Counter

def build(site):
    site=Path(site)
    def read(name):
        return json.loads((site/'data'/(name+'.json')).read_bytes())
    rows=[]
    public='Public • cite source'
    review='Reuse unverified'
    reference='Reference only'
    def add(key,title,path,count,unit,date,owner,cadence,definition,consumers,rights=review,status='Dated',age=0,checked=None,kind='Observation',detail=None):
        if path and not path.startswith(('https:','market-prices/','content/')):
            path=path if path=='si-surface-data.json' else 'data/'+path
            digest=sha256((site/path).read_bytes()).hexdigest()
        else: digest=None
        rows.append(dict(key=key,title=title,path=path,count=count,unit=unit,date=date,owner=owner,cadence=cadence,
                         definition=definition,consumers=consumers,rights=rights,status=status,age=age,checked=checked,
                         kind=kind,sha256=digest,detail=detail or []))
    fed=read('fred-daily')
    latest=read('fred-latest')
    valid=latest['id']==fed['id'] and fed['verified_provider_refresh'] and latest['verified_provider_refresh']
    for key,label in [('fx','FX • H.10'),('ust','US Treasury yields'),('tips','Real yields • TIPS')]:
        series=[s for s in fed['series'] if s['family']==key]
        last={s['id']:(s['date'],s['value']) for s in latest['series']}
        exact=valid and all(tuple(s['points'][-1])==last.get(s['id']) for s in series)
        details=[dict(id=s['id'],unit=s['unit'],date=s['latest_observation'],count=len(s['points']),
                      basis=s.get('formula') or s.get('provider_series') or s['basis']) for s in series]
        add(key,label,'fred-daily.json',len(series),'series',max(s['latest_observation'] for s in series),
            'Federal Reserve via FRED','Daily 08:00 SGT + Wed 07:30',
            ('Second currency per first. Crosses require both legs on the same date.' if key=='fx' else 'Constant maturity, percent per year. Match maturity and series type.')+
            ' Latest projection in fred-latest.json. '+format(sum(x['count'] for x in details),',')+' observations.',
            'FRED • History • Master Pivot • Watchlist • Cross-Asset',public,'Matched' if exact else 'Check projection',12 if key=='fx' else 6,fed['retrieved_at'],detail=details)
    for file,title in [('fred-weekly-fx','FX'),('fred-weekly-yields','Yields')]:
        data=read(file)
        add(file,title+' • weekly',file+'.json',len(data['observations']),'weeks',data['observations'][-1]['date'],
            'Federal Reserve via FRED','Weekly sample','The date is the source session. Week ending is a period label. Missing values stay blank.',
            'Booked FX • Bonds • Financial statements',public,age=15,checked=data['retrieved_at'])
    monthly=read('fed-monthly')
    add('monthly','FX & yields • monthly','fed-monthly.json',len(monthly['series']),'series',max(s['latest_observation'] for s in monthly['series']),
        'Federal Reserve via FRED','Completed months','Daily observations averaged over available days. First day labels the completed month. Native monthly releases remain separate.',
        'History • Macro',public,'Matched' if monthly['daily_dataset_id']==fed['id'] else 'Check projection',75,monthly['retrieved_at'],'Period')
    for key,file,title,owner,desc,uses,period in [
        ('sgs','sgs-daily-snapshot','Singapore government bonds','MAS','Match the issue code on that date. Yield in %, clean price in SGD per 100 where supplied.','SGS • Watchlist • Bonds','Daily 19:00 SGT'),
        ('treasury','fedinvest-eod','Treasuries • actual prices','TreasuryDirect','FedInvest end-of-day prices. Match ISIN in USD. These observations are separate from fitted zero curves.','Watchlist • Price History','Daily'),
        ('curve','treasury-curve-latest','Treasury par curve','US Treasury','Tenor yields in percent. A model input, never a traded bond price.','Bonds • STRIPS • SI','Daily')]:
        d=read(file);obs=d['observations'];last=obs[-1]
        add(key,title,file+'.json',len(last.get('prices',[]) if key=='treasury' else d['tenors']),'prices' if key=='treasury' else 'tenors',last['date'],owner,period,
            desc+' '+str(len(obs))+' dated snapshots.',uses,reference,age=6,checked=d.get('checked_at'))
    add('strips','STRIPS • simulated prices',None,None,'',None,'WatchlistHistoryData.stripPrices','On demand',
        'Derived from same-day Treasury yields and time to maturity. Simulated values never populate observed price fields.',
        'Watchlist • Price History',reference,'Model',kind='Model')
    bonds='Bond Prices - Type JSON - 16-Nov-03.10'
    b=read(bonds);quotes=b['latest']
    eod=read('fedinvest-eod')['observations']
    official={isin:row['date'] for row in sorted(eod,key=lambda r:r['date'])
              for isin,value in row['prices'] if isinstance(value,(float,int)) and value>0}
    bond_details=[]
    for issue in b['instruments']:
        isin,ccy=issue['isin'],issue['currency']
        q=quotes.get(issue['id'],{})
        sides=' / '.join(side for side in ('bid','ask') if q.get(side) is not None)
        basis=issue['source']+' · '+(sides or 'quote unavailable')
        if ccy=='USD' and isin in official:
            basis+=' · separate FedInvest EOD '+official[isin]
        bond_details.append(dict(id=isin,unit=ccy+' per 100',basis=basis,date=q.get('date')))
    add('bonds','Bonds • indicative quotes',bonds+'.json',len(quotes),'of '+str(len(b['instruments']))+' listings',max(q['date'] for q in quotes.values()),
        'Bond price publisher','Daily 07:00 SGT','ISIN and currency. Bid and ask per 100, yield % with provider basis. Source observation time differs from retrieval. Revisions stay in history.',
        'Master Pivot • Quick Access • Watchlist • Bonds',review,'Partial' if b['status']=='partial' else 'Dated',6,b['checked_at'],detail=bond_details)
    credit=read('credit-yields')
    for ccy in ('USD','SGD'):
        table=credit['feeds'][ccy]
        add('credit'+ccy,'Credit yields • '+ccy,'credit-yields.json',len(table['rows']),'rows',table.get('priceDate'),
            'Credit & Yields publisher','Daily','Price date shown. Report dated '+table['date']+'. Compare ask yields on the same basis only.','Credit & Yields • PDFs',age=6)
    terms=read('treasury-catalogue')
    add('terms','Treasury terms','treasury-catalogue.json',len(terms['instruments']),'securities',terms['latest_auction_date'],
        'TreasuryDirect','Daily','Auction date, coupon, maturity and identifiers. No price inference.','Bonds • Cash flow',reference,kind='Auction')
    ch=read('swiss-government-yields')
    add('swiss','Swiss government yields','swiss-government-yields.json',len(ch['rows']),'months',ch['through'],'Swiss rates publisher','Monthly','CHF % per year. No interpolation.','Carry Trade • Yields',reference,kind='Period')
    d=read('spx/history')
    add('spx','S&P 500 • price index','spx/history.json',len(d['points']),'sessions',d['last_date'],'S&P history publisher','Tue–Sat 07:15 SGT',
        'Long history in index points. Same ^GSPC close on overlap. Total-return indices retain separate IDs.','Historical FRED • Equity charts',age=6,checked=d['retrieved_at'])
    for file,title in [('xau-spot','Gold spot • XAU/USD'),('xau-index','Gold miners • XAU index'),('gld','GLD • ETF')]:
        with (site/'data/metals'/(file+'.csv')).open(encoding='utf-8-sig') as f:
            dates=[r[0] for r in csv.reader(f) if r and re.fullmatch(r'\d{4}-\d\d-\d\d',r[0])]
        add(file,title,'metals/'+file+'.csv',len(dates),'sessions',max(dates),'Metals publisher','Daily',
            'Provider-specific close. Spot, index points and ETF shares have distinct units and cutoffs. Do not splice with the register’s manual gold series.','Metals • Gold history',age=6)
    eps=read('fcn-research-eps-events')
    coverage=eps['coverage']
    if set(coverage)!=set(eps['series']):
        raise ValueError('Each EPS series needs a listing review')
    details=[]
    for ticker,history in sorted(eps['series'].items()):
        listing=coverage[ticker]
        latest=history[-1]
        through=listing['through']
        if latest[0]>through or listing['filed']>through or listing['end']>listing['filed']:
            raise ValueError('Review does not cover the disclosure for '+ticker)
        status='Estimated TTM' if latest[4].startswith('Estimated') else 'Reported annual EPS'
        if latest[2] is None:
            status='Unavailable · no comparable TTM'
        elif latest[2]<=0:
            status+=' · P/E unavailable for non-positive earnings'
        if latest[0]<listing['filed'] or latest[1]<listing['end']:
            status='Stale · newer disclosure pending'
        ref=next((latest[k] for k in (8,6,7) if isinstance(latest[k],int) and
                  (k!=6 or latest[5]==latest[1])),None)
        source=eps['sources'][ref] if ref is not None and latest[0]==listing['filed'] else None
        details.append(dict(id=ticker,unit=listing['exchange']+' · '+listing.get('unit','USD per share'),
                            count=len(history),date=listing['filed'],through=through,source=source,
                            basis=f"{status} · period ended {listing['end']} · reviewed through {through}"))
    add('eps','EPS & trailing P/E','fcn-research-eps-events.json',len(eps['series']),'symbols',eps['as_of'],'Filing event archive','Reviewed release',
        f"{sum(map(len,eps['series'].values())):,} events. Check each listing’s review date. Use disclosures only from the following session. Estimated TTM uses comparable fiscal periods or four directly reported USD per ADR quarters. Missing TTM resets availability. P/E needs positive TTM and the same session’s close.",
        'SI FCN • Historical IV • Group 1 PDFs',reference,'Partial',kind='Archive date',detail=details)
    idx=read('historical-statements/index')
    issuers={i:read('historical-statements/'+i) for i in idx['issuers']}
    filed=[r.get('filed') for doc in issuers.values() for period in doc.values() if isinstance(period,dict) for table in period.values() if isinstance(table,list) for r in table if isinstance(r,dict) and r.get('filed')]
    directory=read('company-filings')['companies']
    statement_details=[]
    for issuer,doc in sorted(issuers.items()):
        listings=[s for s,i in idx['listings'].items() if i==issuer]
        gaps=[k for k in ['income','balance','cash'] if not doc.get('quarterly',{}).get(k)]
        quarter='Quarterly · '+('missing '+', '.join(gaps) if gaps else 'three tables')
        if doc.get('interim') and len(gaps)==3:quarter='Interim and annual reporting'
        events=[r['filed'] for freq in ['quarterly','annual','interim'] for table in doc.get(freq,{}).values()
                for r in table if isinstance(r,dict) and r.get('filed')]
        filings=[r for co in directory if co['issuer']==issuer or set(co['listings']).intersection(
                 {s+'-US' for s in listings}) for r in co['filings'].get('Quarterly',[]) if r.get('filing_date')]
        filing=max(filings,key=lambda r:r['filing_date'],default={})
        statement_details.append(dict(id=' / '.join(listings) or issuer,unit=doc['name'],basis=quarter,
                                      date=max(events,default=None),source=filing.get('filing_url')))
    add('statements','Three statements','historical-statements/index.json',len(idx['issuers']),'issuers',max(filed,default=None),'Issuer filing archive','As filed',
        str(len(idx['listings']))+' listing mappings. '+str(sum('three tables' in d['basis'] for d in statement_details))+
        ' issuers have all three quarterly tables. Dates show the most recent indexed filing per issuer. Reporting periods can differ by statement. Where a quarterly table is missing, Company statement history can show selected 10-Q lines from the shared quarterly reader. Two companion tables must match the SEC filing and fiscal period. Selected lines do not count as complete statements.',
        'Stocks • SI Beta 2 • Cross-Asset • Valuation',reference,'Partial',kind='Filing',detail=statement_details)
    d=read('company-filings')
    add('filings','Company filing index','company-filings.json',len(d['companies']),'companies',d['checked'],'Company filings','Reviewed release','Check date only. Individual documents carry filing and fiscal dates.','Company research',reference,kind='Check')
    d=read('stocks-beta2-monthly-history')
    add('forward','Forward P/E • monthly','stocks-beta2-monthly-history.json',len(d['securities']),'securities',max(r[1] for r in d['months']),
        'BOS dated archive','Monthly archive','Report dates and quote dates differ. Forward estimates stay separate from trailing earnings and actual filings.','Stocks Beta 2 • Equity volatility',review,'Archive',kind='Report')
    d=read('master-v3')
    mapped={(row['isin'],row['currency']) for row in d['records']}
    mapped_bonds=[row for row in bond_details if (row['id'],row['unit'].split()[0]) in mapped]
    fund_count=sum(x['category']=='Funds' and (x.get('lastPrice') or 0)>0 for x in d['records'])
    for key,label,rows_count in [('master','Master Pivot',len(d['records'])),('funds','Fund reference',sum(x['category']=='Funds' for x in d['records']))]:
        add(key,label,'master-v3.json',rows_count,'records',None,'Reference directory','Snapshot',
            ('Separate bond matches by ISIN and currency · '+str(len(mapped_bonds))+' listings. Original reference values remain undated.'
              if key=='master' else f'{fund_count:,} positive undated last prices. {rows_count-fund_count:,} unavailable. No verified NAV timestamp. Require exact ISIN, class, currency and provider date.'),
            'Master Pivot • Quick Access',review,'Undated',kind='Reference',detail=mapped_bonds if key=='master' else [])
    add('siModel','SI 3D • strike illustration','si-surface-data.json',1,'model',None,
        'SI surface','On model release','Hypothetical single asset. No market observations, price date or issuer terms. Historical inputs are excluded pending redistribution review.',
        'SI 3D • Morning Trading Desk','Public • assumptions only','Illustration',kind='Model',
        detail=[dict(id='Reference level',unit='% of initial level',basis='The model balances expected coupon and principal loss at zero rates. Currency labels share the same assumptions.')])
    si=read('si-pricing-reference')
    add('si','SI • rounded references','si-pricing-reference.json',len(si['rows']),'references',si['source_date_range'][-1],
        'SI reference publisher','Reviewed release','Rounded historical indications. Tenor and coupon conventions require confirmation. No executable quotes or private trade history.','SI FCN • SI Beta 2 • V4',reference,'Archive')
    si=read('si-beta2-watchlist2')
    add('siBeta','SI Beta 2 • reference','si-beta2-watchlist2.json',len(si['rows']),'references',si['quoteDate'],'SI reference publisher','Reviewed release',
        'Use the reference date, tenor and product terms. Keep live underlying prices separate.','SI Beta 2 • SI FCN',reference,'Archive')
    d=read('fred/catalog')
    direct={i['provider_series']:i for i in fed['series'] if not i['derived'] and i['frequency']=='daily'} if valid else {}
    history=[]
    for record in d['datasets']:
        symbol=record['id']
        shared=direct.get(symbol)
        native=record['refresh_status']
        label='Native retained' if native=='failed' else 'Native checked'
        if shared and record['frequency'].lower().startswith('daily') and shared['points'][-1][0]>=(record.get('last') or ''):
            label+=' · daily chart '+shared['id']+' through '+shared['points'][-1][0]
        elif symbol=='GS10':
            label+=' · monthly DGS10 mean is a separate calculation'
        history.append(dict(id=symbol,unit=record['name'],basis=label,date=record.get('last')))
    overlay=sum('Native retained' in h['basis'] and 'daily chart' in h['basis'] for h in history)
    add('fred','FRED Observatory','fred/catalog.json',d['dataset_count'],'datasets',d['snapshot'],'Observatory publisher','Wed 09:17 SGT',
        f"{d['record_count']:,} records. {d['refresh']['checked_count']} checked, {d['refresh']['failed_count']} native checks failed. {overlay} retained series also have a matched daily chart. Dates in the last column refer to native history.",
        'FRED Observatory • Macro','Series specific','Partial' if d['refresh']['failed_count'] else 'Dated',10,d['checked_at'],'Snapshot',history)
    for key,label,file,field,unit,date in [('macro','Global macro','global-macro','countries','economies','checked'),('sgStats','Singapore statistics','sg-stats/catalog','series','series','retrievedOn')]:
        j=read(file)
        add(key,label,file+'.json',len(j[field]),unit,j[date],label+' publisher','As released',
            'Retrieval date shown. Reference periods, units and publication lags vary by series.','Macro • Research','Series specific',kind='Check')
    # Never embed sensitive paths, values, report text or source rows in the presentation manifest.
    assert len({r['key'] for r in rows})==len(rows)
    # Additional public inputs used by the existing readers, never another copy of the observations.
    support={
        'proxy':'data/temasek-2070-treasury-history.json',
        'adjustments':'data/cross-asset-adjustments.json','zero':'data/cross-asset-zero-curve.json',
        'peers':'data/nvda-peer-latest.json','accounts':'data/cross-asset-filings.json',
        'grids':'tools/accumulator-quotes.js','spreads':'tools/accumulator-spread-quotes.js'}
    clients={'schema':1,'market':'https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/',
             'support':{key:{'path':path,'sha256':sha256((site/path).read_bytes()).hexdigest()}
                        for key,path in support.items()},
             'bonds':['treasury','sgs','bonds','fred-weekly-yields','proxy'],
             'cross':['fx','fred-weekly-fx','adjustments','bonds','terms','zero','creditUSD','peers','accounts','statements'],
             'nvda':['grids','spreads'],'desktop':['sgs','treasury','bonds','curve','fx']}
    (site/'data-depository.v1.json').write_text(json.dumps({'schema':1,'sources':rows,'clients':clients},ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
if __name__=='__main__':build(Path(__file__).resolve().parents[1]/'site')
