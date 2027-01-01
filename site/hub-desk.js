/* Navigation and local filters only. No changes to feeds, saved lists or permissions. */
(() => {
  'use strict';
  const shortcuts = document.querySelector('#main.content > .hub-daily');
  if (shortcuts) {
    function showShortcuts() {
      const route = location.hash.slice(1).split('?')[0] || 'overview';
      shortcuts.hidden = !['overview', 'tools', 'nvidia-gold'].includes(route);
      shortcuts.parentElement.classList.toggle('hub-landing', !shortcuts.hidden);
    }
    ['hashchange', 'pageshow', 'hub-v4-route'].forEach(type => window.addEventListener(type, showShortcuts));
    showShortcuts();
  }
  const finder = document.querySelector('#main.qa > .hub-finder');
  if (!finder) return;
  const query = finder.querySelector('input');
  const choices = Array.from(finder.querySelectorAll('button'));
  const info = finder.querySelector('output');
  const collections = Array.from(document.querySelectorAll('#main.qa .qa-reports > a'));
  const frequent = Array.from(document.querySelectorAll('#main.qa .shortcuts > a:not([data-ui-version])'));
  const block = finder.parentElement.querySelector('.qa-recent');
  const grid = document.getElementById('qa-new');
  const more = document.getElementById('qa-more');
  const simulator = document.querySelector('[data-credit-shortcut]');
  const borrowing = document.querySelector('[data-borrowing-shortcut]');
  const morning = document.getElementById('morning-trading-desk');
  const desk = morning ? Array.from(morning.querySelectorAll('[data-desk]')) : [];
  const frequentTitle = document.querySelector('.frequent-title');
  let links=frequent, expanded=false;
  const group = link => {
    if(link.dataset.kind==='si')return 'si';
    const url = link.getAttribute('href');
    if (/^(si-beta2|si-surface|v4\.html#history\/si|tools\/accumulator-|nvda-accu-logs)/.test(url)) return 'si';
    if (url.startsWith('tools/pdf-') || url === 'daily-pdfs.html') return 'pdf';
    return 'market';
  };
  function matches(link, selection) {
    if (selection === 'all' || selection === group(link)) return true;
    return selection === 'pdf' && /pdf/i.test(link.textContent);
  }
  function filter() {
    const tokens = query.value.trim().toLowerCase().split(/\s+/);
    const selection = choices.find(button => button.getAttribute('aria-pressed') === 'true').dataset.category;
    let count = 0,shown = 0;
    const recent = grid ? Array.from(grid.children) : [];
    const collapsedCount = 3 + recent.filter(link => link.hasAttribute('data-recent-pin')).length;
    links = collections.concat(recent,frequent);
    const searching=query.value.trim() || selection!=='all';
    for (const link of links) {
      const collection = link.closest('.qa-reports')?.getAttribute('aria-label') || '';
      const words = [link.textContent, collection, link.dataset.terms || '', link.getAttribute('href')].join(' ').toLowerCase();
      link.hidden = !matches(link, selection) || !tokens.every(token => words.includes(token));
      // Keep both credit tools available when they leave the visible recent list.
      if (link===simulator && grid?.querySelector('[data-kind="credit"]:not([hidden])')) link.hidden=true;
      if (link===borrowing && grid?.querySelector('[data-kind="curve"]:not([hidden])')) link.hidden=true;
      if (!link.hidden && link.dataset.kind) {
        if (shown>=collapsedCount && !expanded && !searching) link.hidden=true;
        else shown++;
      }
      if (!link.hidden) count++;
    }
    for (const item of desk) {
      const words = ['morning trading desk',item.textContent,item.dataset.terms].join(' ').toLowerCase();
      const relevant = selection==='all' || selection===item.dataset.desk || (selection==='pdf' && /pdf|one-pager/.test(words));
      item.hidden = !relevant || !tokens.every(token=>words.includes(token));
      if(!item.hidden)count+=item.querySelectorAll('a').length;
    }
    if(morning){
      morning.hidden=!desk.some(item=>!item.hidden);
      for(const group of morning.querySelectorAll('.morning-grid,.morning-more')){
        group.hidden=![...group.children].some(item=>!item.hidden);
      }
    }
    if (block) {
      block.hidden=!shown;
      more.hidden=Boolean(searching)||recent.length<=collapsedCount;
      more.setAttribute('aria-expanded',String(expanded));
      more.textContent=expanded?'Show '+collapsedCount:'Show '+recent.length;
      frequentTitle.hidden=!frequent.some(link => !link.hidden);
    }
    info.textContent = count ? count + (count === 1 ? ' shortcut' : ' shortcuts') : 'No matches. Clear search or select All.';
  }
  function select(choice) {
    for (const button of choices) button.setAttribute('aria-pressed', String(choice === button));
    filter();
  }
  choices.forEach(button => button.addEventListener('click', () => select(button)));
  query.addEventListener('input', filter);
  query.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      query.value = '';
      select(choices[0]);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const visible = links.filter(link => !link.hidden);
      if (visible.length === 1) visible[0].click();
      else visible[0]?.focus();
    }
  });
  // Only validated public reports enter the shortcut list. Keep the dated HTML links when offline.
  if (block && grid && more) {
    more.addEventListener('click',()=>{expanded=!expanded;filter()});
    const state=document.getElementById('qa-recent-state');
    const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Singapore',day:'numeric',month:'short',year:'numeric'});
    const templates=Array.from(grid.children);
    const generic=templates.find(el=>el.dataset.kind==='si') || templates.find(el=>el.dataset.kind!=='credit' && el.querySelector('svg'));
    const family=id=>id.replace(/-r\d+$/,'');
    const revision=id=>Number(id.match(/-r(\d+)$/)?.[1] || 1);
    const isBorrowing=id=>/^standalone-corporate-bond-issuance-\d{4}-\d{2}-\d{2}(?:-r\d+)?$/.test(id);
    const curve=templates.find(el=>el.dataset.kind==='curve');
    const retry=document.getElementById('qa-retry');
    const live=async()=>{
      const local=await fetch('data/research-feed.json',{cache:'no-cache',signal:AbortSignal.timeout(10000)});
      if(!local.ok)throw Error('Unavailable baseline');
      const feed=await window.ContentDelivery.research(await local.json());
      const byDate=new Map();
      for(const r of feed.records){
        if(!r.delivery_base || !r.id.startsWith('standalone-'))continue;
        const key=family(r.id), prior=byDate.get(key);
        if(!prior || revision(r.id)>revision(prior.id))byDate.set(key,r);
      }
      const editions=Array.from(byDate.values()).sort((a,b)=>
        b.cutoff_sgt.localeCompare(a.cutoff_sgt) || b.verified_at_sgt.localeCompare(a.verified_at_sgt) || b.id.localeCompare(a.id));
      // Show this living dashboard once. All dated editions stay in Research Library.
      const newest=editions.find(r=>isBorrowing(r.id));
      if (newest && curve && newest.cutoff_sgt<curve.querySelector('time').dateTime) throw Error('Older feed');
      // Curated shortcuts stay visible after the validated feed replaces the saved tiles.
      const pins = templates.filter(template => template.hasAttribute('data-recent-pin'));
      const pinnedEditions = pins.map(template => editions.find(edition => family(edition.id) === template.dataset.recentPin));
      if (pinnedEditions.some(edition => !edition)) throw Error('Pinned report unavailable');
      const recentEditions = editions.filter(edition =>
        !pinnedEditions.includes(edition) && (edition === newest || !isBorrowing(edition.id)));
      const latest = [...pinnedEditions, ...recentEditions].slice(0, 6);
      if(!latest.length)throw Error('Empty list');
      const tiles=latest.map(r=>{
        const specific=r===newest?curve:templates.find(el=>family(el.pathname.split('/').at(-2))===family(r.id));
        if(specific && revision(specific.pathname.split('/').at(-2))>revision(r.id))throw Error('Older feed');
        const card=(specific||generic).cloneNode(true);
        const tag=feed.tags[r.tags[0]];
        card.dataset.mihTag=r.tags[0];
        card.style.setProperty('--tag-text',tag.text);
        card.style.setProperty('--tag-bg',tag.background);
        if(!specific){
          card.dataset.kind=/-(si|sn)-/.test(r.id)?'si':'research';
          card.querySelector('strong').textContent=r.title.split(/\s+\|\s+/)[0];
          card.querySelector('small').textContent=r.category;
          card.dataset.terms='';
        }
        card.dataset.terms+=' '+[r.title,r.category,...r.tags.map(id=>feed.tags[id].label)].join(' ');
        const when=card.querySelector('time');
        when.dateTime=r.cutoff_sgt;
        when.textContent=stamp.format(new Date(r.cutoff_sgt))+' · '+r.cutoff_sgt.slice(11,16)+' SGT';
        when.title='Research cutoff · Verified '+r.verified_at_sgt.replace('T',' ').replace('+08:00',' SGT');
        card.href=window.ResearchFeed.destination(r,r.full_report_url)+(card.dataset.kind==='credit'?'':'?mih-view=original');
        card.title=r.title;
        return card;
      });
      if (newest && borrowing) borrowing.href=window.ResearchFeed.destination(newest,newest.full_report_url)+'?mih-view=original';
      grid.replaceChildren(...tiles);
      filter();
    };
    if (!window.QuickAccessBundle && location.protocol!=='file:') {
      const refresh=async()=>{
        if(retry.disabled)return;
        retry.disabled=true;
        try {await live();state.hidden=true;}
        catch {state.hidden=false;}
        finally {retry.disabled=false;}
      };
      retry.addEventListener('click',refresh);
      window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
      refresh();
    }
  }

  finder.hidden = false;
  filter();
})();
