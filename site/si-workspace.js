/* FCN workspace. Source selections are transient. Only the existing creator and
   tracker own their storage. A tracker entry needs a trade date to be a trade. */
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const {escape:E, displayDate:date, fmt} = root.SIBetaCore;
  const trackerKey = 'si-beta2-pricing-lab-v1';
  const max = 30;
  const validDate = text => /^\d{4}-\d{2}-\d{2}$/.test(text) &&
    Number.isFinite(Date.parse(text)) && new Date(text).toISOString().slice(0,10) === text;
  const today = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Singapore'}).format(new Date());
  const unique = rows => [...new Map(rows.map(r => [r.reference, r])).values()];

  // Read the already-published 22 Dec tables, keeping the eight authored
  // one-pagers authoritative where the RFQs overlap.
  function decemberRows(authored) {
    const rows = [];
    for (const basket of document.querySelectorAll('#dated-watchlist .watch-basket')) {
      const shares = [...basket.querySelectorAll('.watch-company')].map(el => el.textContent.trim());
      const currency = basket.querySelector('.watch-currency')?.textContent.trim();
      for (const tr of basket.querySelectorAll('tbody tr')) {
        const [rfq,...cells] = [...tr.cells].map(td => td.textContent.trim());
        if (!/^\d+$/.test(rfq) || cells.length !== 4 || !cells.every(x => /^\d+(\.\d+)?%$/.test(x))) continue;
        const [coupon_pct,ki_pct,strike_pct,ko_pct] = cells.map(x => Number(x.slice(0,-1)));
        rows.push({reference:'SIQ-'+rfq, shares, currency, source_date:'2026-12-22',
          source_kind:'indicative_pricing', coupon_basis:'unconfirmed', tenor_source_value:11,
          settlement_date:'2026-12-29', settlement_days:7, step_down_pp:3, coupon_pct, ki_pct, strike_pct, ko_pct,
          terms_note:'22 Dec quote. Monthly KO with memory. Settle 29 Dec 2026. Expire 29 Nov 2027. Mature 6 Dec 2027. First step and coupon basis unconfirmed.'});
      }
    }
    return unique([...rows, ...authored]);
  }
  function labRows(seed) {
    if (!validDate(seed?.quoteDate) || !Array.isArray(seed.rows)) return [];
    return seed.rows.filter(row => /^\d+$/.test(row.id) && Array.isArray(row.basket) &&
      row.basket.every(symbol => /^[A-Z0-9.-]{1,15}$/.test(symbol)) &&
      ['months','coupon','ki','ko','strike','step'].every(field => Number.isFinite(row[field]))).map(r => ({
        reference:'SIQ-'+r.id, source_date:seed.quoteDate, shares:r.basket, currency:r.currency,
        tenor_source_value:r.months, coupon_basis:'unconfirmed', source_kind:'indicative_pricing',
        coupon_pct:r.coupon, ki_pct:r.ki, ko_pct:r.ko, step_down_pp:r.step, strike_pct:r.strike,
        settlement_days:r.settleDays, settlement_date:r.start,
        terms_note:[date(seed.quoteDate)+' quote',r.memory && 'Monthly KO with memory',r.start && 'Start '+date(r.start),
          r.expiry && 'Expiry '+date(r.expiry),r.maturity && 'Maturity '+date(r.maturity)].filter(Boolean).join('. ')+'.'
      }));
  }
  function tracker(seed) {
    try {
      const saved = JSON.parse(localStorage.getItem(trackerKey));
      if (saved?.version === 1 && Array.isArray(saved.rows) && Array.isArray(saved.watch)) return saved;
    } catch { /* The dated public baseline stays available if storage is off. */ }
    return seed;
  }
  function tradeRecords(seed) {
    const source = tracker(seed);
    if (!source) return;
    const rows = new Map(source.rows.filter(r => r && /^\d+$/.test(r.id)).map(r => [r.id,r]));
    const records = source.watch.filter(w => w && rows.has(w.id) && validDate(w.trade) && w.trade <= today())
      .sort((a,b) => b.trade.localeCompare(a.trade));
    $('desk-trade-count').textContent = records.length;
    $('tracker-count').textContent = source.watch.length;
    const percent = value => Number.isFinite(value) ? fmt(value,2)+'%' : '—';
    $('trade-records').innerHTML = records.map(w => {
      const r = rows.get(w.id);
      const fields = [['Trade date',date(w.trade)],['Start',validDate(w.start)?date(w.start):'—'],
        ['Tenor',Number.isInteger(r.months)?r.months+'m':'—'],['Coupon',percent(r.coupon)],
        ['Strike',percent(r.strike)],['Initial KO',percent(r.ko)],['KI',percent(r.ki)],
        ['Step',Number.isFinite(r.step)?fmt(r.step,2)+' pp':'—']];
      return `<article class="fcn-trade"><div><h3>${E(Array.isArray(r.basket)?r.basket.join(' + '):'Basket unavailable')}</h3>
        <small>${E(r.currency||'—')} · RFQ ${E(w.id)}</small></div>
        <dl>${fields.map(([label,text])=>`<div><dt>${label}</dt><dd>${E(text)}</dd></div>`).join('')}</dl>
        <button type="button" data-trade="${E(w.id)}">View trade →</button></article>`;
    }).join('') || '<p class="fcn-empty">No trade dates recorded yet. Set the trade date in the tracker when a quote has traded.</p>';
  }

  function install(api) {
    const tabs = [...document.querySelectorAll('[data-desk]')];
    const picks = new Set();
    const panels = ['desk-list','past-trades','desk-drafts','desk-archive-panel'];
    const hashes = {saved:'watchlist',tracker:'watchlist-2',trades:'past-trades',pricing:'pricing-history',
      photo:'quotes-28dec',dec22:'quotes-22dec',lab:'quotes-9dec',all:'si-library',creator:'preview-title',
      edit:'editor-title',latest:'latest-si-combo',sweet:'sweet-spot-one-pagers',dated:'dated-watchlist'};
    const aliases = {watch:'saved',archive:'latest'};
    const pane = key => ['saved','tracker'].includes(key)?'watch':['latest','sweet','dated'].includes(key)?'archive':
      ['edit','creator'].includes(key)?'creator':key==='trades'?'trades':'pricing';
    let mode, seed, lastPricing = 'pricing', selectedTrade = '', busy = false, dirty = false;
    const frame = $('si-watchlist-frame');
    const jumpToTrade = () => {
      if (!selectedTrade || mode !== 'tracker') return;
      const record = frame.contentDocument?.querySelector(`[data-tracker-rfq="${selectedTrade}"]`);
      if (record) {
        record.scrollIntoView({block:'start'});
        selectedTrade = '';
      }
    };
    frame.addEventListener('load', () => { tradeRecords(seed); jumpToTrade(); });
    root.addEventListener('storage', e => { if (e.key===trackerKey) tradeRecords(seed); });
    const latest = document.querySelector('#latest-si-combo .actions a');
    if (latest) {
      $('desk-latest').href = latest.href;
      $('desk-latest').textContent = 'Latest PDF · '+api.latestCount+' SIs';
      $('desk-latest').title = $('latest-si-title').textContent;
    } else $('desk-latest').hidden = true;
    $('fcn-download').append($('export-progress'),$('pdf-ready'));
    function open(key, write=true, scroll=true) {
      key = aliases[key] || key;
      if (!Object.hasOwn(hashes,key)) key = 'saved';
      mode = key;
      $('fcn-edit-alert').hidden=!dirty||pane(mode)==='creator';
      const page = pane(key), control = $('desk-'+page);
      const target = control.getAttribute('aria-controls');
      tabs.forEach(tab => {
        tab.setAttribute('aria-selected',String(tab===control));
        tab.tabIndex = tab===control ? 0 : -1;
      });
      for (const panel of panels) $(panel).hidden = panel!==target;
      $(target).setAttribute('aria-labelledby',control.id);
      $('watchlist-views').hidden = page!=='watch';
      $('pricing-views').hidden = page!=='pricing';
      $('watch-monitor').setAttribute('aria-pressed',String(key==='tracker'));
      $('watchlist-2').hidden = key!=='tracker';
      for (const node of document.querySelectorAll('#desk-list > :is(#si-library,.si-collection-actions,.fcn-legend),#fcn-picks')) {
        node.hidden = key==='tracker';
      }
      if (page==='watch' || page==='trades') tradeRecords(seed);
      if (key==='tracker') {
        document.querySelector('[data-list="saved"]').setAttribute('aria-pressed','false');
        if (!frame.hasAttribute('src')) frame.src = frame.dataset.src;
        else requestAnimationFrame(jumpToTrade);
      } else if (target==='desk-list') {
        if (page==='pricing') lastPricing=key;
        api.setView(key);
      }
      if (page==='archive') {
        for (const button of document.querySelectorAll('[data-edition-view]')) {
          const active = button.dataset.editionView===key;
          button.setAttribute('aria-pressed',String(active));
          $(hashes[button.dataset.editionView]).hidden=!active;
        }
      }
      if (write && location.hash!=='#'+hashes[key]) {
        const url=new URL(location.href);
        url.searchParams.delete('reference');
        url.searchParams.delete('pricing');
        url.hash=hashes[key];
        history.pushState(null,'',url);
      }
      if(scroll) {
        if(key==='creator' && window.innerWidth<1180)document.querySelector('.preview-section').scrollIntoView({block:'start',behavior:'instant'});
        else window.scrollTo({top:0,behavior:'instant'});
      }
    }
    function route(first=false) {
      const hash=location.hash.slice(1), params=new URLSearchParams(location.search);
      const direct = Object.keys(hashes).find(key => hashes[key]===hash);
      let key=direct||'saved';
      if (/^watch-22dec-/.test(hash)) key='dated';
      if (hash==='si-form') key='edit';
      if (['preview','pdf-selection','equity-preview','page-tabs'].includes(hash)) key='creator';
      if (!hash || hash==='si-library') {
        if (params.get('pricing')==='28dec') key='photo';
        else if (params.get('pricing')==='indicative') key='pricing';
        else if (params.has('company')) key='all';
      }
      if (first && params.has('reference')) key='creator';
      open(key,false,!first);
      if (hash.startsWith('watch-22dec-') || ['pdf-selection','equity-preview'].includes(hash)) {
        requestAnimationFrame(()=>$(hash)?.scrollIntoView({block:'start'}));
      } else if (first && hash) requestAnimationFrame(()=>{
        if(key==='creator'&&innerWidth<1180)document.querySelector('.preview-section').scrollIntoView({block:'start',behavior:'instant'});
        else window.scrollTo({top:0,behavior:'instant'});
      });
    }
    // A link to the editor or to the preview should reveal the correct pane
    // even when that link's fragment is already in the address bar.
    document.addEventListener('click', event => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const button = event.target.closest('[data-desk],[data-open-desk],[data-edition-view],[data-trade]');
      if (button) {
        if (button.dataset.trade) { selectedTrade=button.dataset.trade; open('tracker'); }
        else {
          const key=button.dataset.desk||button.dataset.openDesk||button.dataset.editionView;
          open(key==='pricing'?lastPricing:key);
        }
        return;
      }
      const link = event.target.closest('a[href^="#"]');
      if (!link) return;
      const key=Object.keys(hashes).find(k=>hashes[k]===link.hash.slice(1));
      if (key) { event.preventDefault(); open(key); }
    });
    root.addEventListener('hashchange',()=>route());
    document.querySelector('.fcn-tabs').addEventListener('keydown', e=>{
      const pos=tabs.indexOf(e.target);
      if (pos===-1 || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      e.preventDefault();
      const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:
        (pos+tabs.length+(e.key==='ArrowRight'?1:-1))%tabs.length;
      tabs[next].focus();tabs[next].click();
    });
    $('desk-new').onclick=()=>{open('edit');$('new-page').click();};
    $('toggle-filters').onclick=()=>{
      const controls=$('fcn-filters');
      controls.hidden=!controls.hidden;
      $('toggle-filters').setAttribute('aria-expanded',String(!controls.hidden));
    };
    $('fcn-reset').onclick=()=>api.reset();

    const visible = () => [...$('library-rows').querySelectorAll('tr:not(.tc-filtered):not([hidden]) [data-pick]')].map(el=>el.dataset.pick);
    const chosen = () => picks.size?[...picks]:visible();
    function syncPicks() {
      const shown=visible(), count=picks.size||shown.length;
      const hidden=picks.size-shown.filter(ref=>picks.has(ref)).length;
      $('pick-count').textContent=picks.size?`${picks.size} selected${hidden?' · '+hidden+' outside view':''}`:
        shown.length>max?'Select up to '+max:'';
      $('pick-pdf').textContent=(count===1?'Download PDF':'Combined PDF')+(count&&count<=max?' · '+count:'');
      $('pick-pdf').disabled=busy||dirty||!count||count>max;
      $('pick-clear').hidden=!picks.size;
      $('pick-clear').disabled=busy;
      $('pick-shown').disabled=busy||!shown.length||new Set([...picks,...shown]).size>max;
      $('pick-shown').title=shown.length>max?'Filter to 30 quotes or fewer to select all visible rows':'Include all visible references';
      $('pick-pdf').title=picks.size?'Export the selected source references':'Export all visible source references';
      for (const checkbox of $('library-rows').querySelectorAll('[data-pick]')) {
        checkbox.checked=picks.has(checkbox.dataset.pick);
        checkbox.disabled=busy||(!checkbox.checked&&picks.size>=max);
      }
      for (const button of $('library-rows').querySelectorAll('[data-source-pdf]')) button.disabled=busy||dirty;
    }
    const body=$('library-rows');
    // Column menus apply their own filters after the application renders.
    new MutationObserver(changes=>{
      if (changes.some(e=>e.target.tagName==='TR')) syncPicks();
    }).observe(body,{subtree:true,attributes:true,attributeFilter:['class','hidden']});
    body.addEventListener('change', e=>{
      const key=e.target.dataset.pick;
      if (!key) return;
      if (e.target.checked && picks.size<max) picks.add(key);
      else picks.delete(key);
      syncPicks();
    });
    body.addEventListener('click',e=>{
      const button=e.target.closest('[data-source-pdf]');
      if (button) api.pdf([button.dataset.sourcePdf]);
    });
    $('pick-clear').onclick=()=>{picks.clear();syncPicks();};
    $('pick-shown').onclick=()=>{
      const all=new Set([...picks,...visible()]);
      if (all.size<=max) all.forEach(ref=>picks.add(ref));
      syncPicks();
    };
    $('pick-pdf').onclick=()=>api.pdf(chosen());
    $('desk-list').addEventListener('keydown',e=>{
      if (e.key==='Escape' && e.target===$('library-search')) $('fcn-reset').click();
    });
    function refresh(view,count) {
      $('desk-saved-count').textContent=count;
      const labels=['','','Date','Currency','Tenor','Coupon','Initial KO','Step / month','KI','Strike'];
      for(const row of body.rows) {
        for(let index=2;index<labels.length;index++) {
          if(row.cells[index])row.cells[index].dataset.fcnLabel=labels[index];
        }
      }
      $('library-title').textContent=({saved:'Saved SIs',pricing:'Indicative quotes',all:'Historical references',
        photo:'28 Dec 2026',dec22:'22 Dec 2026',lab:'9 Dec 2026'})[view];
      syncPicks();
    }
    $('trade-records').textContent='Reading the tracker…';
    (globalThis.MarketData?.request||fetch)('data/si-beta2-watchlist2.json',{signal:AbortSignal.timeout(12000)}).then(r=>{
      if (!r.ok) throw Error('Pricing snapshot unavailable');
      return r.json();
    }).then(data=>{
      seed=data;
      tradeRecords(seed);
      api.addLab(labRows(seed));
    }).catch(()=>{
      if (tracker()) tradeRecords();
      else $('trade-records').textContent='Tracker unavailable. Open the tracker to try again.';
      api.addLab(null);
    });
    return {open,refresh,start:()=>route(true),selection:(ref)=>picks.has(ref),
      state(progress,changed,pages) {
        $('desk-page-count').textContent=pages;
        $('fcn-edit-alert').hidden=!changed||pane(mode)==='creator';
        if (busy!==progress||dirty!==changed) { busy=progress;dirty=changed;syncPicks(); }
      }};
  }
  root.SIWorkspace={install,decemberRows};
})(window);
