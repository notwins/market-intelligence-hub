"""Build a public-content catalogue, never inspect private files or external pages."""
import json,re,hashlib,subprocess
from html import unescape
from pathlib import Path
from public_display_text import public_display_payload
from html.parser import HTMLParser
from datetime import datetime,timezone
from urllib.parse import urlsplit,unquote,quote
ROOT=Path(__file__).resolve().parents[1]/'site'
def read(path):return json.loads((ROOT/path).read_text())

def master_record_target(record):
 identity=record.get('id')
 if not isinstance(identity,str) or not identity.strip():return None
 return 'v4.html?security='+quote(identity,safe='')+'#master/explore'
def strings(x):
 if isinstance(x,str):return x
 if isinstance(x,list):return ' '.join(strings(v) for v in x)
 if isinstance(x,dict):return ' '.join(strings(v) for k,v in x.items() if k not in ['source_file','sha256','raw','url','source_url','source_sheet','source_path','original_url','conversation_id','thread_id'])
 return ''
def market_history_entries(coverage):
 # Use the actual weekly observation dates, including the late start of SGD.
 # The search index never needs the daily time series themselves.
 for family in ['fx','yields']:
  for name,detail in coverage['families'][family]['series'].items():
   target='fred-feed.html?series='+quote(name,safe='')
   category='Foreign exchange FX' if family=='fx' else 'US Treasury yield'
   basis=detail['basis']
   code=basis if re.fullmatch(r'D[A-Z0-9]+',basis) else None
   yield dict(kind='Historical series',title=name,
              text=strings([category,'FRED weekly',basis,name.replace('/','')]),
              href=target,date=detail['last'],
              source='https://fred.stlouisfed.org/series/'+code if code else None,
              status='Friday-ending weeks · '+detail['first']+' to '+detail['last']+' · '+coverage['retrieval_route'],
              location={'label':'Treasury and FX history → '+name,'href':target,'exact':True})

def watchlist_report_target(root,edition,ticker):
 # Never send an archived search result to whichever edition happens to be latest.
 from urllib.parse import quote
 eid=edition.get('id','')
 if not re.fullmatch(r'watchlist-\d{8}T\d{6}Z(?:-r[1-9][0-9]*)?',eid):return None
 if not re.fullmatch(r'[A-Z][A-Z0-9.-]{0,11}',ticker or ''):return None
 try:
  reports=json.loads((root/'data/watchlist/report-index.json').read_text()).get('reports',[])
  expected='data/watchlist/reports/'+eid+'.html'
  matches=[r for r in reports if r.get('edition_id')==eid and r.get('path')==expected and r.get('as_of')==edition.get('as_of')]
  if len(matches)!=1:return None
  content=(root/expected).read_bytes()
  if hashlib.sha256(content).hexdigest()!=matches[0].get('sha256'):return None
  if ('id="'+ticker+'"').encode() not in content:return None
  # The reader renders this exact saved edition; the original receipt stays authoritative.
  if (root/'watchlist-report.html').is_file():
   return 'watchlist-report.html?edition='+quote(eid,safe='')+'#'+quote(ticker,safe='')
  return expected+'#'+quote(ticker,safe='')
 except (OSError,ValueError,TypeError):return None

LOCATIONS={
 'Headline':('Reuters coverage · daily headlines and saved archives','headlines'),
 'Hourly edition':('Hourly news · scan history','hourly'),
 'Hourly story':('Hourly news · saved story version','hourly'),
 'Report':('Scheduled reports and archive','reports'),
 'Research edition':('Scheduled reports · imported edition history','reports'),
 'Research library':('Research library','research'),
 'Earnings card':('US earnings','earnings'),
 'Watchlist research':('Watchlist · dated full report','watchlist'),
 'Public diary':('Calls and full reports','calls'),
 'Stock directory':('Watchlist – equities','watchlist'),
 'Bond directory':('Watchlist – bonds','watchlist'),
 'Security master':('Security master','master'),
 'UST reference':('UST selection desk','ust'),
 'Historical series':('Yields and FX history','history'),
 'External research PDF':('Research library · external PDF reference','research')
}
def restricted_source(url):
 if not isinstance(url,str):return False
 try:
  parsed=urlsplit(url)
  return parsed.hostname in ['chatgpt.com','chat.openai.com'] and re.match(r'^/(?:c|g)(?:/|$)',unquote(parsed.path)) is not None
 except ValueError:return True

def reading_sections(record,kind):
 # Display-only structure from explicit public saved fields. Never synthesize facts.
 fields={'Hourly story':[('What happened','body'),('Saved analysis','analysis'),('What to watch','watch_next'),('Earlier version','earlier')],
         'Research library':[('Saved summary','summary'),('Saved analysis','implication')]}.get(kind,[])
 return [dict(label=label,text=re.sub(r'https?://\S+','',record[key]).strip()) for label,key in fields if isinstance(record.get(key),str) and record[key].strip()]

class NavigationPage(HTMLParser):
 """Read labelled navigation links and their real destinations from public HTML."""
 def __init__(self, path):
  super().__init__()
  self.links = []
  self.ids = set()
  self.description = ''
  self._section_nav = False
  self._link = None
  self._field = None
  self.feed(path.read_text(encoding='utf-8'))

 def handle_starttag(self, tag, attrs):
  attrs = dict(attrs)
  if attrs.get('id'):
   self.ids.add(attrs['id'])
  if tag == 'meta' and attrs.get('name') == 'description':
   self.description = attrs.get('content', '')
  if tag == 'nav':
   self._section_nav = attrs.get('aria-label', '').lower().endswith('sections')
  if tag == 'a':
   href = attrs.get('href', '')
   is_map_link = 'map-link' in attrs.get('class', '').split()
   if is_map_link or (self._section_nav and href.startswith('#')):
    self._link = {'href': href, 'title': '', 'description': ''}
    self._field = None if is_map_link else 'title'
  if tag == 'span' and self._link and not self._section_nav:
   self._field = {'map-title': 'title', 'map-description': 'description'}.get(attrs.get('class'))

 def handle_endtag(self, tag):
  if tag == 'a' and self._link:
   if self._link['title'].strip():
    self.links.append(self._link)
   self._link = self._field = None
  if tag == 'span' and not self._section_nav:
   self._field = None
  if tag == 'nav':
   self._section_nav = False

 def handle_data(self, text):
  if self._link and self._field:
   self._link[self._field] += text

def navigation_entries(root):
 # Use the same directory as the History rail so new company dashboards are found on the next build.
 history = json.loads(subprocess.check_output([
  'node', '-e', 'console.log(JSON.stringify(require(process.argv[1]).groups))',
  str(root / 'history-navigation.js')
 ], text=True, encoding='utf-8'))
 history_groups = {group['id']: group['items'] for group in history}
 dashboards = {
  'desk.html': ('Market Intelligence Hub · Market Desk', 'Main page and daily briefing dashboard'),
  'v4.html#overview': ('Daily briefing · V4 workspace', 'Market Intelligence Hub workspace dashboard'),
  'fred/': ('Federal Reserve Economic Data · FRED dashboard', 'Macro data, rates, credit and banks'),
  'desk.html#markets': ('Markets · Prices & yields', 'Stock moves, company prices, rates and bonds'),
  'desk.html#full-history': ('Full History', 'Cross-market charts for UST, SGS, FRED and SPX'),
  'automation-dashboard.html': ('Daily Automations', 'Daily publishing flags, market-data checks and delivery history'),
  'stocks-beta.html': ('Shares · Stocks BETA', ''),
  'stocks-beta2.html': ('Stocks BETA 2', ''),
  'stocks-beta3.html': ('Shares Beta 3 · 10-K filings', ''),
  'bonds-beta.html': ('Bonds BETA', ''),
  'si-beta2.html': ('SI BETA 2', 'Structured investment pricing and references'),
  'si-surface.html': ('SI 3D pricing', 'Nonlinear FCN strike estimates by coupon and initial knock-out level (KO)'),
  'global-macro.html': ('Global Macro Dashboard', 'GDP, inflation, employment, FX heatmaps and sovereign yield curves for the US, Singapore, Switzerland, China and Australia'),
  'cross-asset-returns.html': ('Cross-Asset Returns', 'Monthly and cumulative USD returns, volatility, company size, equities, indices and Treasuries'),
  'cross-market-history.html': ('Cross-Market History', 'UST, SGS and stock market history'),
  'cross-market-history-beta2.html': ('Cross-Market History Beta 2', ''),
  'usd-sgd-history.html': ('USD/SGD History & Singapore reserves', 'USD SGD exchange rates and reserve history'),
  'tools/gold-charts.html': ('Gold charts', 'XAU and GLD price history'),
 }
 companies = [item for item in history_groups['shares'] if len(item) == 4 and item[0].endswith('-history')]
 for _, label, _, href in companies:
  dashboards[href] = (unescape(label), '')
 for _, label, _, href in history_groups['fred']:
  if href not in ('fred/', 'fred/data.html'):
   dashboards[href] = (unescape(label), 'FRED Federal Reserve Economic Data')

 pages = {}
 def page(href):
  path = urlsplit(href).path
  if path not in pages:
   pages[path] = NavigationPage(root / (path + 'index.html' if path.endswith('/') else path))
  return pages[path]

 def row(kind, title, description, href, parent=None):
  return {'kind': kind, 'title': title, 'text': description, 'href': href, 'status': 'Navigation',
          'location': {'label': parent or title, 'href': href, 'exact': True}}

 routes = {}
 for href, (title, description) in dashboards.items():
  # For tabs on a shared page, search the tab description instead of the entire page's metadata.
  details = description if '#' in href else ' · '.join(x for x in (description, page(href).description) if x)
  routes[href] = row('Dashboard', title, details, href)

 sections = {
  'watchlist': '12-name watchlist', 'calls': 'Calls and full reports', 'headlines': 'Reuters coverage',
  'hourly': 'Hourly news', 'earnings': 'US earnings', 'credit': 'Bonds and credit',
  'policy': 'Central Banks and US Administration', 'reports': 'Scheduled reports and archive',
  'research': 'Research papers & white papers', 'master': 'Security master',
  'history': 'Historical charts · Yields & FX', 'ust': 'UST selection desk',
  'feeds': 'Data and uploads', 'tools': 'Tools and simulators',
 }
 for route, title in sections.items():
  href = 'v4.html#' + route
  routes[href] = row('Section', title, title, href, 'V4 workspace')

 for href, title, description in [
  ('market-understanding/', 'My Blog · Research Explained', 'Published market research, learning chapters and articles'),
  ('market-understanding/#my-research', 'My research · published and pending', 'Dated original research editions, revisions, add-ons and publication status'),
  ('tag-map.html', 'Tag and event tree map', 'Country, sector, policy, ticker and historical event taxonomy'),
  ('colour-reference.html', 'Colour and tag reference', 'Search headline tags, companies and canonical palette mappings'),
  ('fred/data.html', 'FRED data archive', 'Raw FRED datasets, tables and citations'),
 ]:
  routes[href] = row('Section', title, description, href)

 # Use the Home jump links before the site map, so shared destinations keep their visible Home labels.
 for link in page('desk.html').links:
  anchor = link['href']
  href = 'desk.html' + anchor
  if href not in routes and anchor[1:] in page(href).ids:
   routes[href] = row('Section', link['title'], '', href, 'Market Desk')

 # Index public, named site-map sections. V4 subroutes are validated against the workspace controls.
 section_parents = {'desk.html': 'Market Desk', 'v4.html': 'V4 workspace',
                    'market-understanding/': 'My Blog · Research Explained',
                    'si-beta2.html': 'SI BETA 2', 'bonds-beta.html': 'Bonds BETA'}
 for link in page('site-map.html').links:
  href = link['href']
  path, _, fragment = href.partition('#')
  if href in routes or path not in section_parents or not fragment:
   continue
  if path != 'v4.html' and fragment not in page(href).ids:
   continue
  parent = section_parents[path]
  is_subsection = path == 'v4.html' and '/' in fragment
  if is_subsection:
   parent += ' → ' + sections.get(fragment.split('/')[0], link['title'])
  title = 'Explore securities' if fragment == 'master/explore' and path == 'v4.html' else link['title']
  routes[href] = row('Subsection' if is_subsection else 'Section', title,
                    link['description'], href, parent)

 # Company pages own their jump labels and anchor IDs; search links follow those live sections.
 for _, _, _, href in companies:
  title = dashboards[href][0]
  for link in page(href).links:
   anchor = link['href']
   target = href + anchor
   if anchor in ('#main', '#overview') or anchor[1:] not in page(href).ids or target in routes:
    continue
   routes[target] = row('Subsection', title + ' · ' + link['title'], '', target, title)
 return list(routes.values())

def build():
 from research_feed import build as build_feed
 feed=build_feed(ROOT)
 subprocess.run(['node',str(ROOT.parent/'scripts/build_research_feed.cjs'),str(ROOT)],check=True)
 rows=[];seen=set()
 def add(kind,title,text,href,date=None,source=None,status='Dated saved content',tags=None,location=None,reading=None):
  key=(kind,title,href,str(date),str(text))
  if key in seen:return
  seen.add(key)
  restricted=restricted_source(source) or restricted_source(href)
  if restricted_source(source):source=None
  if restricted_source(href):href=None
  if location and restricted_source(location.get('href')):location={**location,'href':None}
  if location is None:
   label,section=LOCATIONS.get(kind,(title,None))
   exact=kind in ['Page','Learning chapter','Tag catalogue','Section'] or (kind=='Watchlist research' and href is not None)
   location={'label':('V4 → '+label if section else label),'href':href if exact else ('v4.html#'+section if section else href),'exact':exact}
  clean_tags=sorted(set(str(t).strip() for t in (tags or []) if t is not None and str(t).strip()))
  rows.append(dict(id=hashlib.sha256(repr(key).encode()).hexdigest()[:16],kind=kind,title=str(title),text=re.sub(r'\s+',' ',re.sub(r'https?://\S+','',str(text))).strip(),href=href,date=date,source=source,status=status,tags=clean_tags,location=location,source_access='restricted' if restricted else 'public',reading=reading or []))
 nav = navigation_entries(ROOT)
 for entry in nav:
  add(**entry)
 # A standalone dashboard or section already has its exact canonical destination.
 navigation_pages = {urlsplit(e['href']).path for e in nav if '#' not in e['href']}
 navigation_pages = {p + 'index.html' if p.endswith('/') else p for p in navigation_pages} | {'v4.html'}
 for file in [ROOT/'data/news.json',*sorted((ROOT/'data/archive').glob('*.json'))]:
  d=json.loads(file.read_text())
  for x in d.get('items',[]):add('Headline',x.get('title','Untitled'),strings([x.get('category'),x.get('tickers')]),x.get('url') or 'v4.html#headlines',x.get('published_at'),x.get('url'),'Saved Reuters-attributed headline metadata; article body not indexed',tags=[x.get('category'),*(x.get('tickers') or [])],location={'label':'V4 → Reuters coverage' if file.name=='news.json' else 'V4 → Scheduled reports → Daily archive → '+file.stem,'href':'v4.html#headlines' if file.name=='news.json' else 'archive.html?day='+file.stem+'#archive-snapshot','exact':file.name!='news.json'})
 for file in [ROOT/'data/hourly-news.json',*sorted((ROOT/'data/hourly-archive').glob('*.json'))]:
  d=json.loads(file.read_text())
  for edition in d.get('editions',[d] if 'stories' in d else []):
   add('Hourly edition',edition.get('summary') or edition.get('id','Hourly edition'),strings(edition.get('limitations',[])),'v4.html#hourly',edition.get('cutoff'),edition.get('original_url'),edition.get('coverage','Unspecified coverage'))
   for x in edition.get('stories',[]):add('Hourly story',x.get('title',x.get('headline','Hourly story')),strings(x),'v4.html#hourly',x.get('published_at') or edition.get('cutoff'),x.get('url') or next(iter(x.get('source_urls',[])),None),x.get('status','Saved report'),tags=[x.get('topic'),*(x.get('tickers') or [])],reading=reading_sections(x,'Hourly story'))
 for x in read('data/reports.json').get('reports',[]):
  target='archive.html?report='+quote(x['id'],safe='')+'#report-'+quote(x['id'],safe='')
  add('Report',x.get('title',x['id']),strings(x),target,x.get('date'),None,x.get('status','Saved edition'),location={'label':'Research archive → '+str(x.get('date','Unknown edition')),'href':target,'exact':True})
 # Index source metadata, not the large historical observation arrays.
 if (ROOT/'data/fred/catalog.json').is_file():
  for x in read('data/fred/catalog.json').get('datasets',[]):
   add('Macro dataset',x['id']+' · '+x['title'],strings([x['provider'],x['group'],x['unit'],x['frequency']]),'fred/data.html#'+quote(x['id'],safe=''),x['last'],x['source_url'],'Saved macro archive · '+x['first']+' to '+x['last'],tags=[x['group'],x['provider']])
 # Parse the public JSON payload, never index executable JavaScript text.
 legacy=json.loads((ROOT/'v2-data.js').read_text().split('=',1)[1].strip().rstrip(';'))
 for x in legacy.get('reports',[]):add('Research edition',x.get('title',x.get('id','Research edition')),strings(x),'v4.html#reports',x.get('date'),None,'Original imported edition; not refreshed by search')
 for x in legacy.get('research',[]):add('White Papers & Research Papers',x.get('title',x.get('name','Research reference')),strings(x),'v4.html#research',x.get('date'),None,'Saved research reference',reading=reading_sections(x,'White Papers & Research Papers'))
 for c in read('data/earnings-history.json').get('companies',[]):
  add('Earnings card',c['ticker']+' – '+c['name'],strings(c),'v4.html#earnings',c['history'][0].get('report_date'),None,'Selected issuer-reported actuals; partial history',tags=[c['ticker']])
 for x in legacy.get('earnings',[]):add('Earnings card',x.get('company',x.get('ticker',x.get('title','Earnings'))),strings(x),'v4.html#earnings',x.get('date'),None,'Saved dated earnings card')

 for file in sorted((ROOT/'data/watchlist/archive').glob('*.json')):
  d=json.loads(file.read_text())
  for x in d.get('rows',[]):
   target=watchlist_report_target(ROOT,d,x.get('ticker',''))
   add('Watchlist research',x.get('ticker','')+' · '+x.get('name',''),strings([x.get('research'),x.get('gaps')]),target,d.get('as_of'),(x.get('sources') or [{}])[0].get('url'),'Watch only; dated research, not an executed trade'+('' if target else '; matching dated report unavailable — no redirect to latest'),tags=[x.get('ticker')],location={'label':'V4 → Watchlist → '+str(d.get('as_of','Unknown edition'))+' → '+x.get('ticker',''),'href':target,'exact':bool(target)})
 for x in read('data/watchlist/calls.json').get('calls',[]):
  if x.get('public_approval') is not True:continue
  r=x.get('report',{});target='v4.html#calls'
  if x.get('schema_version')==2:
   path=r.get('html_path','');expected='research/calls/'+str(x.get('id',''))+'/index.html'
   if re.fullmatch(r'call-[a-z0-9-]+',x.get('id','')) and path==expected:
    report=ROOT/path
    if report.is_file() and hashlib.sha256(report.read_bytes()).hexdigest()==r.get('sha256'):target=path
  add('Public diary',r.get('title',x.get('title',x.get('ticker','Public entry'))),strings(x),target,x.get('review_date',x.get('called_at',x.get('date'))),None,x.get('call_type','Public saved entry'))
 d=read('data/securities.json')
 for x in d.get('stocks',[]):add('Stock directory',x['ticker']+' · '+x['name'],strings([x.get('sector'),x.get('exchange')]),x['url'],None,x['url'],'User-supplied reference link; not a current quote',tags=[x.get('ticker'),x.get('sector')])
 for x in d.get('bonds',[]):add('Bond directory',x['name'],strings([x.get('id'),x.get('issuer'),x.get('currency'),x.get('kind'),x.get('maturity')]),x['url'],None,x['url'],'User-supplied reference; terms not independently reverified',tags=[x.get('currency'),x.get('kind')])
 d=read('data/master-v3.json')
 for x in d.get('records',[]):
  target=master_record_target(x)
  add('Security master',x.get('name',x.get('id','Security')),strings([x.get('isin'),x.get('securityNo'),x.get('currency'),x.get('category'),x.get('vendorType')]),target or 'v4.html#master',None,None,'Imported reference; no live prices or AR verification implied',tags=[x.get('currency'),x.get('category')],location={'label':'V4 → Security master','href':target or 'v4.html#master','exact':bool(target)})
 d=read('data/ust-v3.json')
 for x in d.get('rows',[]):add('UST reference',x['name'],strings([x.get('currency'),x.get('maturity'),x.get('instrumentType')]),'v4.html#ust',d.get('quote_date'),None,'Quote date not established; candidate identifiers excluded')
 for market_row in market_history_entries(read('data/fed-history-coverage.json')):
  add(**market_row)
 for x in read('data/history-v3.json').get('series',[]):
  if x.get('family')=='sgs':
   add('Historical series',x['id'],strings([x.get('family'),x.get('unit'),x.get('frequency')]),'v4.html#history',(x.get('points') or [[None]])[-1][0],None,'Historical saved series; gaps retained')
 d=read('market-understanding/market-content.json')
 for x in d.get('chapters',[]):add('Learning chapter',x['title'],strings(x),'market-understanding/#mu-'+x['id'],d.get('reviewed_at'),None,'Historical educational snapshot')
 class Text(HTMLParser):
  def __init__(self):super().__init__();self.skip=0;self.out=[]
  def handle_starttag(self,t,a):
   if t in ['script','style']:self.skip+=1
  def handle_endtag(self,t):
   if t in ['script','style']:self.skip=max(0,self.skip-1)
  def handle_data(self,d):
   if not self.skip:self.out.append(d)
 # Catalogues all public HTML pages, excludes code and transient UI preferences.
 research_metadata={r['href']+'index.html' if r['href'].endswith('/') else r['href']:r for r in read('data/research-register.json')['entries'] if r.get('href') and r.get('state')=='published'}
 automated_pages=set()
 for record in feed['records']:
  report=record['full_report_url'];parsed=Text();parsed.feed((ROOT/report).read_text(encoding='utf-8'))
  add('Research edition',record['title'],record['summary']+' '+' '.join(parsed.out),report,record['cutoff_sgt'],None,'Verified complete dated research',
      [feed['tags'][t]['label'] for t in record['tags']],{'label':'Research Explained → '+record['title'],'href':report,'exact':True})
  rows[-1]['display_date']=record['cutoff_sgt'];rows[-1]['date_label']='Research cutoff (SGT)'
  automated_pages.update('research/'+record['id']+'/'+name for name in record['assets'] if name.endswith('.html'))
 registered_pages={r['href']+'index.html' if r['href'].endswith('/') else r['href'] for r in read('data/research-register.json')['entries'] if r.get('href') and r.get('state')=='published'}
 for file in sorted(ROOT.rglob('*.html')):
  relative_path = file.relative_to(ROOT).as_posix()
  if relative_path in automated_pages or relative_path in navigation_pages or file.name=='research-feed.html':continue
  if file.name in ['search.html','tag-map.html','index.html','v1.html','v3.html','v3-backup.html','v3-settings-preview.html','saved-securities.html'] and file.relative_to(ROOT).as_posix() not in registered_pages and file.relative_to(ROOT).as_posix() not in ['market-understanding/us-earnings-cash-flow-2026-11-06/index.html','market-understanding/bond-research-review-2026-11-06/index.html','market-understanding/ai-selloff-2026-11-06/index.html','market-understanding/treasuries-chf-gold-2026-11-06/index.html','market-understanding/mas-snb-2026-11-05/index.html','market-understanding/ai-tech-2026-11-05/index.html','market-understanding/ai-data-centres-2026-11-05/index.html','market-understanding/structured-investment-hypothetical/index.html','market-understanding/spx-floor-cap-2026-11-05/index.html','research/nvda-2026-11-05/index.html','research/tsm-2026-11-05/index.html','research/diversification-made-simple-2026-11-06/index.html','research/sti-banks-2026-11-06/index.html','market-understanding/spx-collars-2026-11-06/index.html','market-understanding/creditworthiness-2026-11-06-v2/index.html','research/cpf-life-explained-2026-11-06-v2/index.html','research/sti-banks-part2-2026-11-06/index.html','market-understanding/howard-marks-2026-11-06-v2/index.html','research/anthropic-ipo-2026-11-05/index.html','research/jpm-price-growth-2026-11-05/index.html','research/xau-central-banks-2026-11-05/index.html','research/xau-gold-outlook-2026-11-06/index.html','research/xau-gold-outlook-2026-11-06-v2/index.html','research/historical-market-events-2026-11-05/index.html','research/cpf-life-yield-2026-11-05/index.html','research/pimco-income-bonds-2026-11-06/index.html','research/electricity-infrastructure-2026-11-05/index.html','research/oaktree-rates-wayne-dahl-2026-11-05/index.html','research/snb-mas-policy-2026-11-05/index.html']:continue
  p=Text();p.feed(file.read_text());title=re.search(r'<title>(.*?)</title>',file.read_text(),re.S)
  add('Page',re.sub('<[^>]+>','',title.group(1)) if title else file.stem,' '.join(p.out),file.relative_to(ROOT).as_posix(),None,None,'Public page text; JavaScript-only content indexed separately where supported')
  # Display the registered report date without changing the existing date/ranking key.
  metadata=research_metadata.get(file.relative_to(ROOT).as_posix())
  if metadata:
   rows[-1]['display_date']=metadata.get('date')
   rows[-1]['date_label']=metadata.get('date_label') or 'Report date'
 taxonomy_html=(ROOT/'tag-map.html').read_text()
 taxonomy=json.loads(re.search(r'<script type="application/json" id="taxonomy">(.*?)</script>',taxonomy_html,re.S)[1])
 def tags(nodes,path=''):
  from urllib.parse import quote
  for node in nodes:
   trail=(path+' → ' if path else '')+node['label']
   add('Tag catalogue',trail,node.get('description',''),'tag-map.html?q='+quote(node['label']),None,node.get('source_url'),'Recommended vocabulary, not an event claim')
   tags(node.get('children',[]),trail)
 tags(taxonomy)
 # Only the explicit link metadata is indexed; never fetch or copy the PDFs.
 source_text=(ROOT/'bos-resources.js').read_text()
 bos=json.loads(re.search(r'const sources=(\[.*?\]);',source_text,re.S)[1])
 for item in bos:add('External research PDF',item['title'],item['scope'],item['url'],item['date'],item['url'],'Dated link only; indicative previous-business-day prices, not live or automatic')
 for row in rows:
  if row['kind']=='Hourly story':row['date_label']='Saved story / edition cutoff'
 counts={k:sum(x['kind']==k for x in rows) for k in sorted({x['kind'] for x in rows})}
 payload={'schema_version':2,'built_at':datetime.now(timezone.utc).isoformat(),'counts':counts,'limits':'Public saved content only. No external article bodies, private chats, linked PDFs, tool outputs or local-browser imports. All saved daily headlines and archived snapshots are included, not just the first 80 displayed. Directory dates can be unknown. Search does not refresh financial data. Some JavaScript-only views are represented by section entries rather than every displayed sentence.','entries':rows}
 payload=public_display_payload(payload)
 (ROOT/'data/site-search.json').write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':')))
 return payload
if __name__=='__main__':
 d=build();print(json.dumps({'count':len(d['entries']),'counts':d['counts']}))
