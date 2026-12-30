/* Personal HTML library. Project the desk's published reports without changing
   the feed, archive order, publication dates, permissions or browser storage. */
(function (root) {
  'use strict';
  const content = 'https://notwins.github.io/market-intelligence-content/';
  const daily = /^(?:research-)?(?:central-banks-policy|us-earnings|bond-credit)-full-\d{4}-\d{2}-\d{2}(?:-r\d+)?$/;
  const family = id => id.replace(/(\d{4}-\d{2}-\d{2})-r\d+$/, '$1');
  const version = id => Number(id.match(/-r(\d+)$/)?.[1] || 1);
  const fold = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const imageRoot = 'assets/';
  // IDs taken from links in the corresponding published HTML. A passing
  // mention of YouTube (e.g. Alphabet's ad business) is not source evidence.
  const videos = new Map([
    ['standalone-us-credit-stress-2026-12-29', ['Py1wm4mjdkM', 'Casual Finance']],
    ['standalone-rba-gold-aud-selloff-2026-12-24', ['1EiqObF70bo']],
    ['standalone-us-cre-refinancing-2026-12-21', ['dWdhu3_OI2A', 'Casual Finance']],
    ['standalone-debt-under-pressure-2026-12-21', ['0wA1HRAcdLU', 'Casual Finance']],
    ['standalone-warren-buffett-berkshire-alpha-2026-12-06', ['7mD_ZMv9TZQ', 'Patrick Boyle']],
    ['standalone-global-government-bond-stress-2026-12-05', ['p5bC9gIP3hQ', 'Xiao Lin Shuo']],
    ['standalone-peter-lynch-growth-valuation-2026-12-04', ['MkRzqcbaisc', 'Investor Center', 'YIlurDigZcY', 'The Compound']],
    ['standalone-berkshire-buffett-succession-2026-12-02', ['vn8Q9A5f00o', '60 Minutes']],
    ['standalone-wang-fuk-court-fire-2026-12-02', ['cedNZ55hiU8', 'South China Morning Post']],
    ['standalone-ram-memory-shortage-2026-12-02', ['-DVeZyKWxZE', 'Silicon Money']],
    ['standalone-nvidia-after-jensen-2026-11-18', ['6dOFQHTVzEg', 'Patrick Boyle']],
    ['research-ai-circular-financing-2026-11-10', ['YUyoWFlaOKg', 'Casual Finance']],
    ['pending-us-cre-remake', ['dWdhu3_OI2A', 'Casual Finance']],
    ['research-diversification-made-simple-2026-11-06', ['9HD6xo2iO1g', 'Wall Street Quants']],
    ['research-anthropic-ipo-2026-11-05', ['Ic1Jf7VlXRM', 'Patrick Boyle', 'cd1xrO2q9HU', 'Aswath Damodaran']]
  ]);
  function sourceVideo(r) {
    if (videos.has(r.id)) return videos.get(r.id);
    // New editions can declare their source through existing public metadata.
    // Keep only canonical video IDs. Never open or embed arbitrary feed URLs.
    const meta = [r.kind,r.title,r.summary].join(' ');
    const links = meta.matchAll(/https:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})(?![\w-])/gi);
    const ids = [...new Set(Array.from(links,m=>m[1]))];
    if (ids.length) return [ids[0],null,ids[1],ids[1]?'Second source':null];
    const declared = [r.kind,...(Array.isArray(r.tags)?r.tags:[])].some(s=>/^youtube(?: videos?| research)?$/.test(fold(s)));
    if (declared || /\b(?:based on|review of|source)\s*:?\s*(?:an? |the )?youtube video\b/i.test(meta)) return [];
    return null;
  }
  function sourceWords(r, item = sourceVideo(r)) {
    return item ? ['YouTube video',...item,item[1]==='Xiao Lin Shuo'?'小Lin说':''].join(' ') : '';
  }
  // The publisher forwards five early editions to revised versions by
  // default. The documented view parameter preserves the selected edition.
  const views = new Map([
    ['standalone-nvda-sn-pricing-2026-12-29','original'],
    ['standalone-nvda-accumulator-in-plain-english-2026-12-03','original'],
    ['standalone-nvda-accumulator-in-plain-english-2026-12-03-r2','original'],
    ['standalone-why-hold-usd-2026-12-03','original'],
    ['standalone-nvda-earnings-quality-risk-2026-11-30','technical']
  ]);
  function publication(r) {
    if (!r || typeof r.id!=='string' || !/^[a-z0-9][a-z0-9-]*$/.test(r.id) || typeof r.title !== 'string' ||
        !r.title.trim() || daily.test(r.id) || r.full_edition?.completeness_verified ||
        typeof r.href !== 'string') return '';
    if (r.independent) {
      if (r.href !== content + 'research/' + r.id + '/index.html') return '';
      return views.has(r.id) ? r.href + '?view=' + views.get(r.id) : r.href;
    }
    return /^(?:research|market-understanding)\/(?:[\w-]+\/)+(?:[\w-]+\.html)?$/.test(r.href) ? r.href : '';
  }

  // Subject comes from the title and publisher tags. An incidental mention
  // in the body never replaces the subject of a cross-market comparison.
  const flags = {
    us:'United States', sg:'Singapore', hk:'Hong Kong', au:'Australia', gb:'United Kingdom',
    ch:'Switzerland', jp:'Japan', cn:'China', tw:'Taiwan', ca:'Canada', de:'Germany',
    eu:'European Union', fr:'France', in:'India', id:'Indonesia', kr:'South Korea',
    br:'Brazil', my:'Malaysia', mx:'Mexico', th:'Thailand', nz:'New Zealand', vn:'Vietnam',
    nl:'Netherlands', es:'Spain', it:'Italy', ph:'Philippines', sa:'Saudi Arabia', za:'South Africa',
    ar:'Argentina', ly:'Libya', pl:'Poland', se:'Sweden'
  };
  const countryRules = [
    ['au',/\b(?:australia|australian|rba|aud)\b/], ['hk',/\b(?:hong kong|hk|wang fuk court)\b/],
    ['sg',/\b(?:singapore|sg|sgd|mas|hdb|cpf|temasek|sti|sgs)\b/],
    ['ch',/\b(?:swiss|switzerland|snb|chf)\b/], ['jp',/\b(?:japan|japanese|boj|jpy)\b/],
    ['cn',/\b(?:china|chinese|cny|renminbi)\b/], ['gb',/\b(?:united kingdom|uk|british|gbp)\b/],
    ['us',/\b(?:us|u s|united states|usd|american|federal reserve|fed|fred|ust|treasur(?:y|ies)|spx|spy|qqq|nasdaq|s p 500)\b/]
  ];
  const countryNames = Object.entries(flags).map(([code,label])=>[code,fold(label)]);
  function countries(title, tags) {
    const hits = [];
    for (const [code,label] of countryNames) {
      const index = (' '+title+' ').indexOf(' '+label+' ');
      if (index>=0) hits.push([index,code]);
    }
    for (const [code,re] of countryRules) {
      const index = title.search(re);
      if (index>=0) hits.push([index,code]);
    }
    const first = hits.sort((a,b)=>a[0]-b[0]).map(([,code])=>code);
    for (const tag of tags) {
      const name = fold(tag).replace(/^geo /,'');
      const found = countryNames.find(([,country])=>country===name)?.[0];
      if (found) first.push(found);
    }
    return Array.from(new Set(first));
  }
  const flag = code => ({code,label:flags[code],kind:'flag',file:'news-flags/'+code+'.svg'});
  const graphic = (code,label) => ({code,label,kind:'symbol'});
  const topicRules = [
    ['yields','Yields',/\b(?:yields?|interest rates?|treasury rates?|bond rates?|rate cuts?|zero coupon|t(?:reasury|reasuries) strips|borrowing costs?|credit spreads?|sgs)\b/],
    ['credit','Credit',/\b(?:credits?|ccc|investment grade|defaults?|debt|creditworthiness|credit spreads?|bond spreads?|refinancing)\b/],
    ['bonds','Bonds',/\b(?:bonds?|debt|fixed income|treasur(?:y|ies)|strips|ust|temasek|sgs)\b/],
    ['gold','Gold',/\b(?:xau|gold|gld|bullion)\b/],
    ['fx','FX',/\b(?:fx|forex|foreign exchange|currenc(?:y|ies)|usd|sgd|chf|aud|dollar|exchange rates?)\b/],
    ['notes','Structures',/\b(?:accumulators?|sn|fcn|clci|structured|collars?|knock out|floor[s]? and cap[s]?|options?|derivatives?)\b/],
    ['housing','Property',/\b(?:property|cre|home loans?|real estate|hdb|court fire|housing)\b/],
    ['rates','Banks',/\b(?:banks?|banking|mas|rba|snb|monetary policy|federal reserve|boj|ocbc|dbs)\b/],
    ['cpf','Retirement',/\b(?:cpf|pensions?|retirement|retirees?)\b/],
    ['chip','Technology',/\b(?:nvda|nvidia|alphabet|googl|goog|tsmc?|ai|chips?|semiconductors?|tech|technology|ram|memory|data centres?|anthropic)\b/],
    ['stocks','Equities',/\b(?:equities|equity|stocks?|shares?|etfs?|ipo|spx|spy|qqq|earnings|valuation|berkshire|buffett|peter lynch)\b/],
    ['portfolio','Portfolio',/\b(?:portfolio|strategies|strategy|diversification|sharpe|fund flows?|wealth|leverage|hedg(?:e|ing)|allocation|watchlist)\b/]
  ];
  const symbols = {
    globe:'M29 16a13 13 0 1 1-26 0 13 13 0 1 1 26 0M3 16h26M5 9h22M5 23h22M16 3c-8 6-8 20 0 26 8-6 8-20 0-26Z',
    yields:'M4 4v23h24M7 22C11 11 16 8 28 6M8 26v2m9-2v2m9-2v2',
    credit:'M16 3 27 7v8c0 6-5 10-11 14C10 25 5 21 5 15V7zM10 15l4 4 8-8',
    bonds:'M4 5h24v20h-6m-12 0H4ZM9 10h14M9 14h9M20 21a4 4 0 1 1-8 0 4 4 0 1 1 8 0M13 24v5l3-2 3 2v-5',
    gold:'M11 6h10l2 8H9ZM5 18h9l2 8H3ZM18 18h9l2 8H16Z',
    fx:'M4 9h23l-6-5m6 5-6 5M28 23H5l6-5m-6 5 6 5',
    notes:'M4 27h24M4 5v22M6 21h7l9-11h6M7 8h3m4 0h3m4 0h3',
    housing:'M3 15 16 4l13 11M7 12v15h18V12M13 27v-9h6v9',
    rates:'M3 11 16 4l13 7H3ZM7 15v9m6-9v9m6-9v9m6-9v9M3 28h26',
    cpf:'M6 22h20M3 27h26M9 21a7 7 0 1 1 14 0M16 3v4M5 8l3 3m19-3-3 3M3 16h3m20 0h3',
    chip:'M7 7h18v18H7ZM12 12h8v8h-8ZM11 3v4m5-4v4m5-4v4m-10 18v4m5-4v4m5-4v4M3 11h4m-4 5h4m-4 5h4m18-10h4m-4 5h4m-4 5h4',
    stocks:'M4 27h24M7 22v-5m7 5V12m7 10V9M4 13l7-5 6 1 9-6m-5 0h5v5',
    portfolio:'M14 4a12 12 0 1 0 14 14H14ZM18 3v11h11A12 12 0 0 0 18 3Z',
    read:'M4 16h23m-9-9 9 9-9 9', play:'M8 4v24l19-12Z'
  };
  function topics(lead, tags, summary) {
    const found = new Set();
    for (const text of [lead, tags, summary]) {
      for (const [key,label,re] of topicRules) if (re.test(text)) found.add(label);
    }
    if (!found.size) found.add('Markets');
    return Array.from(found, label=>graphic(topicRules.find(t=>t[1]===label)?.[0]||'globe',label));
  }

  const companyIndex=new WeakMap();
  function names(logos) {
    if (!companyIndex.has(logos)) {
      const list=[];
      for (const item of logos.companies) {
        for (const term of item.names||[]) {
          const normalized=fold(term);
          if (normalized.length>=4 || item.ticker==='ARM') list.push([' '+normalized+' ',item.ticker]);
        }
      }
      companyIndex.set(logos,list);
    }
    return companyIndex.get(logos);
  }
  function subject(r, modes, logos, api) {
    const title = fold(r.title);
    const key = family(r.id).replace(/-\d{4}-\d\d-\d\d$/,'');
    const places = countries(title,r.tags || []);
    const firms = [];
    function add(ticker) {
      if (!logos || !api || firms.some(mark=>mark.code===ticker)) return;
      const item = api.resolve(ticker,logos);
      if (item && /^[a-z0-9.-]+\.webp$/i.test(item.file) && !item.file.includes('..')) {
        firms.push({kind:'company',code:item.ticker,label:item.name,file:'company-logos/'+item.file});
      }
    }
    const nvda = /(?:^|-)(?:nvda|nvidia)(?:-|$)/.test(key) || /\b(?:nvidia|nvda)\b/.test(title);
    if (nvda) add('NVDA');
    if (/\b(?:berkshire|buffett)\b/.test(title+' '+fold(key))) add('BRK-B');
    if (/\banthropic\b/.test(title)) add('ANT');
    if (/\bocbc\b/.test(title)) add('O39.SI');
    if (/\btsm[c]?\b/.test(title)) add('TSM');
    // Only company names in the heading lead the card. An example ticker
    // on a macro or investor profile is a supporting mark, not the subject.
    if (logos && api) {
      const heading = ' '+title.replace(/ market intel(?:ligence hub)?$/,'')+' ';
      for (const [name,ticker] of names(logos)) {
        if (heading.includes(name)) add(ticker);
      }
    }
    const lead = firms[0];
    if (/sti-banks/.test(key)) ['D05.SI','O39.SI','U11.SI'].forEach(add);
    if (logos && api) for (const tag of r.tags) {
      const value=logos.tag_map[tag] || logos.label_map[tag.toLowerCase()] || tag;
      add(value);
    }
    // Fixed geography where a title gives only a desk label or a shorthand.
    if (/(?:corporate-bond-issuance|credit-spread-top-ten|capital-markets-us-hk-sg|treasury-strips-cpf|us-credit-stress|us-cre|spx-|fred-sigma|peter-lynch|why-hold-usd|us-earnings|credit-stress-my-calls)/.test(key)) places.unshift('us');
    if (/(?:sti-banks|hdb-|cpf-life|cpf-oa-|mas-snb|cpf-temasek|cpf-source)/.test(key)) places.unshift('sg');
    if (/snb-mas/.test(key)) places.unshift('ch');
    const regions = Array.from(new Set(places),flag);
    const global = /(?:global-fund-flows|debt-under-pressure|global-government-bond-stress|bonds-credit-30-day|global-credit|watchlist-end-day|company-filings|daily-market-prices)/.test(key);
    const basket = /(?:sti-banks|corporate-bond-issuance|credit-spread-top-ten|capital-markets-us-hk-sg|peter-lynch|us-earnings|ram-memory-shortage)/.test(key);
    const primary = (global ? graphic('globe','Global') : basket ? regions[0] : lead || regions[0] || firms[0]) ||
      (modes[0].code==='gold' ? graphic('gold','Gold') : graphic('globe','Markets'));
    const supporting = [...firms,...regions].filter(x=>x.code!==primary.code);
    return {primary,supporting};
  }
  const dateFormat = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Singapore'});
  function catalogue(rows, logos, api) {
    const seen = new Set(), entries = [];
    for (const item of rows) {
      const href = publication(item);
      const unique = href.replace(/\/index\.html$/,'/');
      if (!href || seen.has(unique)) continue;
      seen.add(unique);
      const r = {...item, tags:Array.isArray(item.tags) ? item.tags.filter(t=>typeof t==='string') : []};
      const rawDate = r.research_date || r.recorded_publication_date || r.added_at;
      const when = Date.parse(rawDate);
      const date = Number.isFinite(when) ? dateFormat.format(when) : '';
      const added = !r.research_date && !r.recorded_publication_date;
      const label = date ? (added?'Added ':'') + date : 'Undated';
      const video = sourceVideo(r);
      const themes = topics(fold(r.title),fold([r.kind,...r.tags].join(' ')),fold(r.summary));
      const {primary,supporting} = subject(r,themes,logos,api);
      const search = fold([r.title,r.summary,r.kind,r.edition,r.id,rawDate,date,sourceWords(r,video),...r.tags,
        ...[primary,...supporting,...themes].flatMap(m=>[m.label,m.code])].join(' '));
      entries.push({id:r.id,key:family(r.id),number:version(r.id),title:r.title,brief:r.summary||'',
        href,search,themes,primary,supporting,label,date,when,video,shelf:video?'youtube':'research'});
    }
    return entries;
  }
  function select(rows, {shelf,query='',topic='',order='newest'}) {
    const words = fold(query).split(' ').filter(Boolean);
    const groups = new Map();
    for (const row of rows) {
      if (row.shelf!==shelf) continue;
      if (topic && !row.themes.some(t=>t.label===topic)) continue;
      if (!groups.has(row.key)) groups.set(row.key,[]);
      groups.get(row.key).push(row);
    }
    // An edition may have a different title. Open the newest matching edition
    // directly and keep the other versions of that title within the same tab.
    const results = [];
    let matched = 0;
    for (const group of groups.values()) {
      group.sort((a,b)=>b.number-a.number);
      const index=group.findIndex(row=>words.every(word=>row.search.includes(word)));
      if (index<0) continue;
      if (index>0) group.unshift(group.splice(index,1)[0]);
      results.push(group);
      matched+=group.length;
    }
    results.sort(([a],[b])=>{
      const alpha = a.title.localeCompare(b.title,'en',{numeric:true}) || a.id.localeCompare(b.id);
      if (order==='title') return alpha;
      if (!Number.isFinite(a.when)) return Number.isFinite(b.when) ? 1 : alpha;
      if (!Number.isFinite(b.when)) return -1;
      return (order==='oldest' ? a.when-b.when : b.when-a.when) || alpha;
    });
    return {results,matched};
  }
  const api = {catalogue,select,publication,sourceWords};
  if (typeof module==='object' && module.exports) module.exports=api;
  if (!root.document) return;
  const doc=root.document, host=doc.getElementById('my-reports');
  if (!host) return;
  const el=id=>doc.getElementById(id);
  const node=(name,cls,text)=>{
    const tag=doc.createElement(name);
    if (cls) tag.className=cls;
    if (text) tag.textContent=text;
    return tag;
  };
  function icon(id) {
    const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 32 32');
    svg.setAttribute('aria-hidden','true');
    const path=doc.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',symbols[id]||symbols.globe);
    svg.append(path);
    return svg;
  }
  function art(mark,main=false) {
    const box=node('span',(main?'rh-mark':'rh-mini')+' rh-'+mark.kind);
    box.title=mark.label;
    if (main) box.setAttribute('aria-hidden','true');
    else {
      box.setAttribute('role','img');
      box.setAttribute('aria-label',mark.label);
    }
    if (mark.file) {
      const img=node('img');
      img.alt='';img.loading='lazy';img.decoding='async';
      img.addEventListener('error',()=>{
        if (main) box.replaceChildren(icon('globe'));
        else box.replaceWith(node('span','rh-fallback',mark.code.toUpperCase()));
      },{once:true});
      img.src=imageRoot+mark.file;
      box.append(img);
    } else box.append(icon(mark.code));
    return box;
  }
  function anchor(text,cls,href,label) {
    const link=node('a',cls,text);
    link.href=href;
    link.target='_blank';
    link.rel='noopener noreferrer';
    link.setAttribute('aria-label',label+' (new tab)');
    return link;
  }
  function videoLink(row,idx=0) {
    const label=idx ? row.video[3] : row.video[1] || 'YouTube';
    const watch=anchor(idx?'2':row.video[2]?'Watch 1':'Watch','rh-watch',
      'https://www.youtube.com/watch?v='+row.video[idx], 'Watch '+label+' · '+row.title);
    watch.prepend(icon('play'));
    watch.title=label;
    return watch;
  }
  function card(group) {
    const [row,...older]=group;
    const box=node('article','rh-card');
    box.dataset.companyLogoManual='';
    box.dataset.edition=row.id;
    const header=node('div','rh-identity');
    const top=node('div','rh-meta');
    const tag=node('span','rh-byline',row.primary.label);
    const date=node('span','rh-date',row.label);
    top.append(tag,date);
    const title=node('h2','rh-title');
    const link=anchor(row.title,'rh-open',row.href,'Read HTML · '+row.title);
    title.append(link);
    header.append(top,title,art(row.primary,true));
    box.append(header);
    if (row.brief) box.append(node('p','rh-brief',row.brief));
    const marks=node('div','rh-marks');
    for (const item of row.supporting.slice(0,3)) marks.append(art(item));
    const themes=row.themes.filter(m=>m.code!==row.primary.code);
    for (const t of themes.slice(0,2)) {
      const mini=node('span','rh-topic',t.label);
      mini.prepend(icon(t.code));
      marks.append(mini);
    }
    if (marks.childElementCount) box.append(marks);
    const foot=node('div','rh-actions');
    if (row.video?.[0]) {
      foot.append(videoLink(row));
      if (row.video[2]) foot.append(videoLink(row,2));
      if (row.video[1]) foot.append(node('span','rh-channel',row.video[1]));
    }
    if (older.length) {
      const versions=node('details','rh-versions');
      const toggle=node('summary','',group.length+' versions');
      toggle.setAttribute('aria-label','Show versions of '+row.title);
      const list=node('div','rh-version-list');
      for (const v of [...group].sort((a,b)=>b.number-a.number)) {
        const item=anchor(v.title,'',v.href,'Version '+v.number+' · '+v.title);
        item.prepend(node('span','','V'+v.number));
        list.append(item);
      }
      versions.append(toggle,list);
      versions.addEventListener('toggle',()=>{
        if (!versions.open || !versions.isConnected) return;
        const top=doc.querySelector('.modebar')?.getBoundingClientRect().bottom || 0;
        if (list.getBoundingClientRect().top<top+10) {
          list.scrollIntoView({block:'center',behavior:'instant'});
        }
      });
      foot.append(versions);
    } else if (row.number>1) foot.append(node('span','rh-channel','Version '+row.number));
    const read=node('span','rh-go','Read HTML');
    read.setAttribute('aria-hidden','true');
    read.append(icon('read'));
    foot.append(read);
    box.append(foot);
    return box;
  }

  const tabs=[...host.querySelectorAll('[data-shelf]')], fields={
    query:el('report-query'),topic:el('report-topic'),order:el('report-sort')
  };
  const grid=el('report-list'), tally=el('report-tally'), message=el('report-availability');
  const fresh=()=>({query:'',topic:'',order:'newest',limit:12});
  const state={research:fresh(),youtube:fresh()};
  let active='research',status='loading',source=[],rows=[],logos,loadingLogos,dirty=true;
  function build() {
    if (!dirty) return;
    rows=catalogue(source,logos,root.CompanyLogos);
    dirty=false;
  }
  function render(enter=false) {
    if (host.hidden) return;
    build();
    const opt=state[active];
    for (const tab of tabs) {
      const here=tab.dataset.shelf===active;
      tab.setAttribute('aria-selected',String(here));
      tab.tabIndex=here?0:-1;
      tab.querySelector('[data-total]').textContent=rows.length ? rows.filter(r=>r.shelf===tab.dataset.shelf).length : '';
      if (here) el('report-results').setAttribute('aria-labelledby',tab.id);
    }
    if (enter) {
      const choices=new Set(rows.filter(r=>r.shelf===active).flatMap(r=>r.themes.map(t=>t.label)));
      if (!choices.has(opt.topic)) opt.topic='';
      fields.topic.replaceChildren(new Option('All topics',''),...[...choices].sort().map(t=>new Option(t,t)));
      for (const [key,field] of Object.entries(fields)) field.value=opt[key];
    }
    const {results,matched}=select(rows,{...opt,shelf:active});
    const count=results.length<=18 ? results.length : Math.min(results.length,opt.limit);
    el('report-clear').hidden=!(opt.query||opt.topic||opt.order!=='newest');
    el('report-more').hidden=el('report-all').hidden=count===results.length;
    el('report-more').textContent='Show '+Math.min(12,results.length-count)+' more';
    el('report-all').textContent='Show all '+results.length;
    el('report-back').hidden=count<=6;
    el('report-back').href=active==='research'?'#my-reports':'#youtube';
    message.hidden=status==='ready' || status==='loading' && !rows.length;
    message.textContent=status==='error' ? 'The report library could not load.' :
      status==='unavailable' ? 'The live research feed is unavailable. Only the older local collection is shown.' :
      status==='loading' ? 'Checking the latest publications…' : '';
    if (status==='error' || status==='unavailable') {
      const retry=node('button','rh-quiet','Retry');
      retry.type='button';
      retry.addEventListener('click',()=>root.location.reload());
      message.append(' ',retry);
    }
    tally.textContent=!rows.length && status==='loading' ? 'Loading published reports…' :
      !matched ? (rows.length?'No matching reports':'No reports available') :
      (count===results.length ? '' : count+' of ')+results.length+(results.length===1?' title':' titles')+
      (matched!==results.length?' · '+matched+' HTML files':'');
    const current=doc.activeElement;
    const previousCard=current?.closest?.('.rh-card');
    const list=doc.createDocumentFragment();
    for (const group of results.slice(0,count)) list.append(card(group));
    if (!matched && rows.length) {
      list.append(node('p','rh-empty',opt.query||opt.topic ? 'Try another search or reset the filters.' : 'No reports in this collection yet.'));
    }
    grid.replaceChildren(list);
    if (previousCard && current) {
      const same=[...grid.children].find(b=>b.dataset.edition===previousCard.dataset.edition);
      const replacement=same && [...same.querySelectorAll('a,summary')].find(a=>a.getAttribute('aria-label')===current.getAttribute('aria-label'));
      if (replacement) {
        if (replacement.closest('.rh-version-list')) replacement.closest('details').open=true;
        replacement.focus({preventScroll:true});
      } else fields.query.focus({preventScroll:true});
    }
  }
  function update(reports,phase) {
    source=reports;
    dirty=true;
    status=phase;
    render(true);
  }
  function open(shelf) {
    active=shelf;
    render(true);
    if (loadingLogos || !root.CompanyLogos) return;
    loadingLogos=root.fetch('assets/company-logos/company-logos.json').then(res=>res.ok?res.json():null)
      .then(data=>{
        if (!data || data.schema_version!==1 || !Array.isArray(data.companies) || !data.tag_map ||
            !data.label_map || !data.aliases) return;
        logos=data;dirty=true;render();
      }).catch(()=>{ /* Optional decoration must never block the local catalogue. */ });
  }
  function choose(tab) {
    if (tab.dataset.shelf!==active) {
      const hash=tab.dataset.shelf==='youtube'?'#youtube':'#my-reports';
      history.replaceState(history.state,'',hash);
      open(tab.dataset.shelf);
      root.dispatchEvent(new Event('hub-desk-route'));
    }
    tab.focus({preventScroll:true});
  }
  for (const [i,tab] of tabs.entries()) {
    tab.addEventListener('click',()=>choose(tab));
    tab.addEventListener('keydown',e=>{
      const j={ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
      if (typeof j==='number') {e.preventDefault();choose(tabs[j]);}
    });
  }
  for (const [key,field] of Object.entries(fields)) {
    field.addEventListener(key==='query'?'input':'change',()=>{
      state[active][key]=field.value;
      state[active].limit=12;
      render();
    });
  }
  fields.query.addEventListener('keydown',e=>{
    if (e.key==='Enter' && !e.isComposing) {
      e.preventDefault();
      const links=grid.querySelectorAll('.rh-open');
      if (links.length===1) links[0].click(); else links[0]?.focus();
    }
  });
  el('report-clear').addEventListener('click',()=>{
    state[active]=fresh();render(true);fields.query.focus({preventScroll:true});
  });
  el('report-compact').addEventListener('click',e=>{
    const on=host.classList.toggle('rh-compact');
    e.currentTarget.setAttribute('aria-pressed',String(on));
  });
  for (const id of ['report-more','report-all']) el(id).addEventListener('click',()=>{
    const before=grid.children.length;
    state[active].limit=id==='report-more'?before+12:rows.length;
    render();
    const next=grid.children[before];
    next?.scrollIntoView({block:'start',behavior:'instant'});
    next?.querySelector('.rh-open')?.focus({preventScroll:true});
  });
  el('report-back').addEventListener('click',e=>{
    e.preventDefault();
    host.scrollIntoView({block:'start',behavior:'instant'});
    tabs.find(t=>t.dataset.shelf===active).focus({preventScroll:true});
  });
  host.addEventListener('keydown',e=>{
    if (e.key==='Escape') {
      const box=host.querySelector('.rh-versions[open]');
      if (box) {e.preventDefault();box.open=false;box.querySelector('summary').focus();}
    }
  });
  doc.addEventListener('click',e=>{
    if (host.hidden) return;
    for (const panel of host.querySelectorAll('.rh-versions[open]')) {
      if (!panel.contains(e.target) || e.target.closest('a')) panel.open=false;
    }
  });
  root.ReportShelf={open,update,sourceWords};
})(typeof window==='undefined'?globalThis:window);
