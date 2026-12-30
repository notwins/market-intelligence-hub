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
  const frequent = Array.from(document.querySelectorAll('#main.qa .shortcuts > a:not([data-ui-version])'));
  const block = finder.parentElement.querySelector('.qa-recent');
  const grid = document.getElementById('qa-new');
  const more = document.getElementById('qa-more');
  const frequentTitle = document.querySelector('.frequent-title');
  let links=frequent, expanded=false;
  const group = link => {
    if(link.dataset.kind==='si')return 'si';
    const url = link.getAttribute('href');
    if (/^(si-beta2|v4\.html#history\/si|tools\/accumulator-|nvda-accu-logs)/.test(url)) return 'si';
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
    links = recent.concat(frequent);
    const searching=query.value.trim() || selection!=='all';
    for (const link of links) {
      const words = (link.textContent + ' ' + (link.dataset.terms||'') + ' ' + link.getAttribute('href')).toLowerCase();
      link.hidden = !matches(link, selection) || !tokens.every(token => words.includes(token));
      if (!link.hidden && link.dataset.kind) {
        if (shown>=3 && !expanded && !searching) link.hidden=true;
        else shown++;
      }
      if (!link.hidden) count++;
    }
    if (block) {
      block.hidden=!shown;
      more.hidden=Boolean(searching)||recent.length<=3;
      more.setAttribute('aria-expanded',String(expanded));
      more.textContent=expanded?'Show 3':'Show '+recent.length;
      frequentTitle.hidden=count===shown;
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
    const live=async()=>{
      const local=await fetch('data/research-feed.json',{cache:'no-cache',signal:AbortSignal.timeout(10000)});
      if(!local.ok)throw Error('Unavailable baseline');
      const feed=await window.ContentDelivery.research(await local.json());
      const key=r=>r.id.replace(/-\d{4}-\d\d-\d\d(?:-r\d+)?$/,'');
      const records=feed.records.filter(r=>r.delivery_base&&r.id.startsWith('standalone-')).sort((a,b)=>
        b.cutoff_sgt.localeCompare(a.cutoff_sgt) || b.id.localeCompare(a.id,'en',{numeric:true}));
      const seen=new Set();
      const latest=records.filter(r=>!seen.has(key(r)) && seen.add(key(r))).slice(0,6);
      if(!latest.length)throw Error('Empty list');
      const templates=Array.from(grid.children);
      const tiles=latest.map(r=>{
        const specific=templates.find(el=>new URL(el.href).pathname.split('/').at(-2)===r.id);
        const card=(specific||templates[1]).cloneNode(true);
        if(!specific){
          card.dataset.kind=/-(si|sn)-/.test(r.id)?'si':'research';
          card.querySelector('strong').textContent=r.title.split(/\s+\|\s+/)[0];
          card.querySelector('small').textContent=r.category;
          card.dataset.terms=r.tags.map(tag=>feed.tags[tag].label).join(' ');
        }
        const when=card.querySelector('time');
        when.dateTime=r.verified_at_sgt;
        when.textContent=stamp.format(new Date(r.verified_at_sgt));
        card.href=window.ResearchFeed.destination(r,r.full_report_url)+'?mih-view=original';
        card.title=r.title;
        return card;
      });
      grid.replaceChildren(...tiles);
      filter();
    };
    if (!window.QuickAccessBundle && location.protocol!=='file:') live().catch(()=>{
      state.hidden=false;
      state.textContent='Showing saved shortcuts. The latest reports could not be checked.';
    });
  }

  finder.hidden = false;
  filter();
})();
