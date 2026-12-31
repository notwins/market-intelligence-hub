/* Scroll-aware, page-only grayscale reading mode. Does not change observations. */
(() => {
  'use strict';
  const app = document.getElementById('vol-app');
  const actions = app?.querySelector('.mast .actions');
  if (!actions || app.dataset.focusReady) return;
  app.dataset.focusReady = 'true';
  const key = 'market-intel.equity.grayscale-focus.v1';
  const maxMarks = 4;
  let enabled = false, frame = 0, current = null, marks = new Map();
  try { enabled = localStorage.getItem(key) === 'on'; } catch {}

  const makeToggle = (id, floating = false) => {
    const b = document.createElement('button');
    b.type = 'button'; b.id = id;
    b.className = 'equity-focus-toggle' + (floating ? ' equity-focus-float' : '');
    b.setAttribute('aria-label', 'Grayscale Focus');
    b.setAttribute('aria-pressed', 'false');
    b.title = 'Grayscale Focus: colour only the key readings and actions near your current scroll position.';
    b.textContent = floating ? 'Focus' : 'Grayscale Focus';
    b.addEventListener('click', () => setEnabled(!enabled));
    return b;
  };
  const toggle = makeToggle('vol-focus'), floating = makeToggle('vol-focus-floating', true);
  actions.prepend(toggle);
  floating.hidden = true;
  app.append(floating);

  function rectInView(el) {
    if (!el || el.hidden || !el.getClientRects().length) return null;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return null;
    return r;
  }

  function regions() {
    const list = [], add = (selector, kind) => {
      for (const node of app.querySelectorAll(selector)) list.push({node, kind});
    };
    add('.mast', 'mast');
    add('#vol-prefs', 'settings');
    add('#vol-batch', 'batch');
    add('.main-card .company-row', 'company');
    add('.main-card .filters', 'filters');
    add('#vol-price', 'price');
    add('#vol-pe, #vol-pb', 'valuation');
    const iv = app.querySelector('#vol-chart-title')?.closest('section');
    if (iv) list.push({node: iv, kind:'iv'});
    add('#vol-readings[open], #vol-readings:not([open]) > summary', 'readings');
    add('#vol-extremes', 'extremes');
    add('#vol-extreme-table table', 'extreme-table');
    add('#vol-finances', 'finances');
    add('#vol-groups > details > summary', 'financial-heading');
    add('#vol-groups .bars article', 'financial');
    add('#vol-data', 'sources');
    add('[data-focus-region], .equity-sim', 'simulation');
    return list;
  }

  function chooseRegion() {
    const band = Math.min(320, Math.max(90, innerHeight * .36));
    const activeElement = document.activeElement;
    const keyboardFocus = activeElement?.matches?.(':focus-visible') && !activeElement.closest('.equity-focus-toggle');
    const visible = regions().flatMap(r => {
      const rect = rectInView(r.node);
      if (!rect) return [];
      const distance = Math.max(0, rect.top - band, band - rect.bottom);
      let depth = 0; for (let n = r.node; n !== app && n; n = n.parentElement) depth++;
      return [{...r, rect, distance, depth,
        hasKeyboard: keyboardFocus && rectInView(activeElement) && r.node.contains(activeElement)}];
    });
    visible.sort((a,b) =>
      Number(b.hasKeyboard) - Number(a.hasKeyboard) ||
      a.distance - b.distance ||
      (a.distance === 0 ? b.depth - a.depth : 0) ||
      Math.abs(a.rect.top + a.rect.height / 2 - band) - Math.abs(b.rect.top + b.rect.height / 2 - band));
    return visible[0] || null;
  }

  function cluster(region) {
    const picked = new Map();
    if (!region) return picked;
    const {node,kind} = region;
    const put = (el, type) => {
      if (picked.size >= maxMarks || !rectInView(el) || el.disabled || el.getAttribute('aria-disabled') === 'true' ||
          el === toggle || el === floating || picked.has(el) ||
          [...picked.keys()].some(other => el.contains(other) || other.contains(el))) return false;
      if (type === 'key' && !el.textContent.trim().replace(/[—–\-\s]/g, '')) return false;
      picked.set(el,type); return true;
    };
    const take = (sel,type='key',limit=1,scope=node) => {
      for (const el of scope.querySelectorAll(sel)) if (put(el,type) && --limit <= 0) break;
    };
    const hooks = () => {
      const active = document.activeElement;
      if (active?.closest?.('.equity-sim') === node && active.matches('button[data-focus-action]')) put(active,'action');
      if (!picked.size) take('[data-focus-action]','action',1);
      const outputs = [...node.querySelectorAll('dd[data-focus-key]')];
      const hypothetical = outputs.filter(el=>/^(hypothetical|gap to|.*spread$)/i.test(el.previousElementSibling?.textContent || ''));
      let n = 0;
      for (const el of [...hypothetical,...outputs]) if (n < 2 && put(el,'key')) n++;
      if (n === 0) take('h3[data-focus-key],p[data-focus-key]','key',1);
      take('[data-focus-input]','input',1);
    };
    if (kind === 'simulation') hooks();
    else {
      // Prefer a genuinely editable scenario action only if this active section exposes one.
      take('[data-focus-action]','action',1);
      switch (kind) {
        case 'mast':
          take('#vol-pdf','action'); take('.headline h1'); break;
        case 'settings':
          take('output','key',2); take('#vol-reset','action'); break;
        case 'batch':
          take('#vol-group-summary'); take('.pdf-group.checked b'); take('.pdf-group.checked input','input'); take('#vol-batch-standard','action');
          take('#vol-batch-cover','action'); break;
        case 'company':
          take('#vol-name'); take('#vol-listing'); take('#vol-latest','action'); break;
        case 'filters':
          take('.segments button[aria-pressed="true"]','action',2);
          take('.control > span','key',1); break;
        case 'price':
          take('.readout strong'); take('.return'); take('.ch-title h2'); break;
        case 'valuation':
          take('.readout strong'); take('.ch-title h2');
          // Two side-by-side multiples constitute one comparison; never activate a distant card.
          { const peer = node.id==='vol-pe' ? app.querySelector('#vol-pb') : app.querySelector('#vol-pe');
            const a=rectInView(node), b=rectInView(peer);
            if(a&&b&&Math.abs(a.top-b.top)<30) take('.readout strong','key',1,peer); }
          break;
        case 'iv':
          take('#vol-mode button[aria-pressed="true"]','action');
          take('#vol-tenors button[aria-pressed="true"] strong','key',2);
          take('#vol-coverage'); break;
        case 'readings':
          // Latest dated IV/RV comparison: highlight the largest observed absolute gap,
          // only when both entries are numeric; missing entries are never replaced.
          {const rows=[...node.querySelectorAll('tbody tr')].map(tr=>{
            const cells=[...tr.querySelectorAll('td')];
            const values=cells.slice(-2).map(c=>Number(c.textContent.trim().replace(/[%×,]/g,'')));
            return {cells:cells.slice(-2),values};
          }).filter(r=>r.cells.length===2&&r.cells.every(c=>/\d/.test(c.textContent))&&r.values.every(Number.isFinite))
            .sort((a,b)=>Math.abs(b.values[0]-b.values[1])-Math.abs(a.values[0]-a.values[1]));
            for(const c of rows[0]?.cells||[]) put(c,'key');
            if(!rows.length) take('tbody tr:first-child td','key',2);
            take('#vol-level-date'); if(node.tagName==='SUMMARY') put(node,'key');}
          break;
        case 'extremes':
          take('summary'); break;
        case 'extreme-table':
          take('tbody tr:first-child td','key',2); take('caption'); break;
        case 'finances':
          take('#vol-basis'); take('#vol-frequency button[aria-pressed="true"]','action'); take('#vol-all','action'); break;
        case 'financial-heading':
          put(node,'key'); break;
        case 'financial':
          take('.readout strong'); take('.ch-title h3'); break;
        case 'sources':
          take('#vol-sources'); take('#vol-download','action'); break;
      }
      if(picked.size<maxMarks) take('[data-focus-key]','key',1);
    }
    // Visible context is preferable to a stale off-screen highlight.
    if(!picked.size) take('h1, h2, h3, summary, .capline span','key',1);
    return picked;
  }

  function applyMarks(next) {
    for (const el of marks.keys()) if (!next.has(el)) el.removeAttribute('data-focus-lit');
    for (const [el,type] of next) if (marks.get(el)!==type) el.setAttribute('data-focus-lit',type);
    marks = next;
  }

  function update() {
    frame = 0;
    // Compact persistent toggle is reachable even far below the page heading.
    floating.hidden = !!rectInView(toggle);
    if (!enabled) return;
    const region = chooseRegion();
    if (current !== region?.node) {
      current?.removeAttribute('data-focus-current');
      current = region?.node || null;
      current?.setAttribute('data-focus-current','');
    }
    applyMarks(cluster(region));
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  function setEnabled(value) {
    enabled = !!value;
    app.classList.toggle('equity-focus-mode', enabled);
    document.body.classList.toggle('equity-focus-body', enabled);
    for(const b of [toggle,floating]) b.setAttribute('aria-pressed',String(enabled));
    floating.textContent = enabled ? 'Focus: On' : 'Focus';
    try { localStorage.setItem(key,enabled?'on':'off'); } catch {}
    if (!enabled) {
      applyMarks(new Map());
      current?.removeAttribute('data-focus-current'); current = null;
    }
    schedule();
  }
  addEventListener('scroll',schedule,{passive:true,capture:true});
  addEventListener('resize',schedule,{passive:true});
  app.addEventListener('focusin',schedule);
  app.addEventListener('focusout',schedule);
  app.addEventListener('toggle',schedule,true);
  if(typeof MutationObserver!=='undefined') new MutationObserver(() => {if(enabled) schedule();})
    .observe(app,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open','disabled','aria-pressed']});
  document.addEventListener('keydown',e=>{
    if(!enabled||e.key!=='Escape'||e.defaultPrevented||
       document.activeElement?.closest('input,select,textarea,.plot,.equity-sim,[role="dialog"]')||app.querySelector('dialog[open]')) return;
    setEnabled(false);
  });
  setEnabled(enabled);
})();
