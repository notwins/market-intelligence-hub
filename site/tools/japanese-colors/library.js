(() => {
  'use strict';
  const $ = selector => document.querySelector('.iro ' + selector);
  const panels = [...document.querySelectorAll('.iro [data-set]')];
  const query = $('#tag-query'), kind = $('#tag-kind'), guides = $('.guides');
  const status = $('#load-status');
  const hexPattern = /^#[0-9A-F]{6}$/i;
  const roles = {
    canvas: 'Page', card: 'Card', panel: 'Soft panel', focusPanel: 'Focus panel',
    border: 'Border', ink: 'Main text', secondaryInk: 'Secondary text',
    chartOriginal: 'Original chart', chartRecommended: 'Chart on canvas'
  };
  const shades = ['Light', 'Original', 'Dark'];
  const normal = s => s.trim().toLowerCase();
  const esc = text => String(text).replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[c]));
  let data, pending, matches, shown;
  const byId = id => data.themes.find(t => t.id === id);
  const copyHex = (hex, label) =>
    `<button type="button" data-copy="${hex}" aria-label="Copy ${esc(label)} ${hex}"><i style="background:${hex}"></i><code>${hex}</code></button>`;

  // Keep the original three templates independent of the larger public reference.
  async function load() {
    const res = await fetch('../data/colour-templates-v3.json');
    if (!res.ok) throw new Error('Colour reference unavailable');
    const d = await res.json();
    const valid = values => values.every(v => hexPattern.test(v));
    if (d.version !== '3.0' || d.semanticVersion !== '1.2 Merged' ||
        d.themes.length !== 10 || d.tags.length !== 437 || d.semanticPalettes.length !== 31 ||
        !d.themes.every(t => /^\d\d$/.test(t.id) && valid(Object.keys(roles).map(k => t.tokens[k])) &&
          d.swatches.filter(s => s.themeId === t.id).length === 15) ||
        !d.swatches.every(s => hexPattern.test(s.hex)) ||
        !d.tags.every(t => valid([t.light, t.dark, t.lightChip, t.darkChip]))) {
      throw new Error('Unexpected colour reference');
    }
    d.palettes = d.semanticPalettes.map(p => ({
      label:p['Colour name'], category:'Named palette', aliases:[], light:p['Light text'],
      dark:p['Dark text'], lightChip:p['Light chip'], darkChip:p['Dark chip']
    }));
    if (!d.palettes.every(t => valid([t.light, t.dark, t.lightChip, t.darkChip]))) throw new Error('Invalid palette');
    const companies = new Map(d.companies.map(c => [c.id, c]));
    for (const row of [...d.tags, ...d.palettes]) {
      const c = companies.get(row.id);
      row.terms = [row.label, ...row.aliases, row.colourName, row.light, row.dark, row.lightChip,
        row.darkChip, row.id, c?.name, c?.listings, ...(c?.aliases || [])].filter(Boolean).map(normal);
    }
    for (const group of new Set(d.tags.map(t => t.category))) kind.add(new Option(group, group));
    $('.theme-list').innerHTML = d.themes.map(t => {
      const band = d.swatches.filter(s => s.themeId === t.id && s.shade === 'Original');
      return `<a href="#wada-${t.id}"><span>${t.id}</span> ${esc(t.name)}
        <div aria-hidden="true">${band.map(s=>`<i style="background:${s.hex}"></i>`).join('')}</div></a>`;
    }).join('');
    data = d;
  }

  function showTheme(t) {
    const colors = t.tokens;
    const swatches = data.swatches.filter(s => s.themeId === t.id);
    const cells = [1,2,3,4,5].map(n => `<div class="tone"><span>0${n}</span>${shades.map(shade => {
      const s = swatches.find(s => s.core === n && s.shade === shade);
      return copyHex(s.hex, 'Core ' + n + ' ' + shade);
    }).join('')}</div>`).join('');
    const properties = Object.entries(colors).map(([k,v]) => [k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),v]);
    for (const s of swatches) properties.push(['core-'+s.core+'-'+s.shade.toLowerCase(),s.hex]);
    const button = $('#wada-css');
    button.dataset.css = '/* Wada V3 · '+t.name+' */\n:root {\n' +
      properties.map(([k,v]) => '  --wada-'+k+': '+v+';').join('\n')+'\n}';
    button.dataset.name = t.name;
    button.setAttribute('aria-label','Copy CSS for '+t.name);
    $('.theme-list').querySelectorAll('a').forEach(a => a.setAttribute('aria-current',String(a.hash === '#wada-'+t.id)));
    $('#theme-detail').innerHTML = `
      <div class="theme-heading" style="background:${colors.panel};color:${colors.ink}">
        <div><div class="eyebrow">Wada ${t.id} &nbsp; / &nbsp; ${esc(t.primaryUse)}</div>
        <h2>${esc(t.name)}</h2><p>${esc(t.useCases)}</p></div>
        <a href="../colour-templates-v3/?theme=${t.id}#themes">Full theme guide ↗</a>
      </div>
      <div class="theme-body">
        <div><h3>15 swatches</h3>
          <div class="tone column-head"><span>Core</span><span>Light</span><span>Original</span><span>Dark</span></div>
          ${cells}
        </div>
        <div><h3>Page and chart colours</h3>
          <div class="role-list">${Object.entries(roles).map(([k,label]) =>
            `<div><span>${label}</span>${copyHex(colors[k],label)}</div>`).join('')}</div>
        </div>
      </div>
      <p class="usage">Tap any code to copy it. Use the soft tints for large areas and keep vivid colours for small marks. Check contrast against the final background.</p>`;
  }

  function tagCard(t) {
    const theme = byId(t.themeId);
    const tile = (mode, title) => `<div class="tag-tile" style="background:${t[mode+'Chip']};color:${t[mode]}">
      <b>${title}</b>
      <div>Text ${copyHex(t[mode], t.label+' '+title+' text')}</div>
      <div>Fill ${copyHex(t[mode+'Chip'], t.label+' '+title+' fill')}</div>
    </div>`;
    return `<article class="tag-card">
      <div class="tag-type">${esc(t.category)}${t.colourName ? ' · '+esc(t.colourName) : ''}</div>
      <h3>${esc(t.label)}</h3>
      <div class="tag-pair">${tile('light','Light')}${tile('dark','Dark')}</div>
      ${theme ? `<a href="#wada-${theme.id}">Wada ${theme.id} · ${esc(theme.name)} →</a>` : ''}
      </article>`;
  }
  function page(append) {
    const results = $('#tag-results');
    if (!append) { results.replaceChildren(); shown = 0; }
    const batch = matches.slice(shown,shown+12);
    results.insertAdjacentHTML('beforeend',batch.map(tagCard).join(''));
    shown += batch.length;
    $('#tag-count').textContent = shown + ' of ' + matches.length + (kind.value === 'palettes' ? ' palettes' : ' tags');
    $('#more-tags').hidden = shown >= matches.length;
    if (append) {
      const first = results.children[shown-batch.length];
      first.querySelector('button').focus({preventScroll:true});
      first.scrollIntoView({block:'center'});
    }
  }

  function search(save) {
    const q = normal(query.value), group = kind.value;
    const list = group === 'palettes' ? data.palettes : data.tags.filter(t=>!group || t.category === group);
    // A lookup returns possible identities. It never automatically assigns a tag.
    const exact = list.filter(t=>t.terms.includes(q));
    const guard = data.aliasGuards.find(g=>normal(g['Alias / phrase']) === q);
    const note = $('#tag-note');
    if (!q) {
      matches = list;
      if (!group) {
        const first = [...$('.quick').querySelectorAll('button:not(#reset-tags)')].map(b=>normal(b.textContent));
        const top = first.map(term=>list.find(t=>t.terms.includes(term))).filter(Boolean);
        matches = [...new Set([...top,...list])];
      }
    } else {
      matches = exact.length ? exact : list.filter(t=>t.terms.some(a=>a.includes(q)));
    }
    let message = '';
    if (!matches.length) message = 'No match. Try a full name, another spelling or a different category.';
    else if (guard && group !== 'palettes') message = guard['Required handling'];
    else if (q && !exact.length) message = 'Partial matches only. Confirm the full name before choosing a colour.';
    note.hidden = !message;
    note.textContent = message;
    page(false);
    if (save) {
      const params = new URLSearchParams();
      if (query.value) params.set('q',query.value);
      if (group) params.set('group',group);
      const url = '#tags'+(params.size ? '?'+params : '');
      history.replaceState(history.state,'',url);
      $('[data-set="tags"]').setAttribute('href',url);
    }
  }

  async function selectView() {
    const [key,args] = location.hash.slice(1).split('?');
    const view = key === 'tags' ? 'tags' : /^wada(?:-\d\d)?$/.test(key) ? 'wada' : 'classic';
    for (const link of panels) {
      if (link.dataset.set === view) {
        link.setAttribute('aria-current','page');
        if (view !== 'classic' || ['sumi','sakura','indigo'].includes(key)) link.setAttribute('href',location.hash);
      } else link.removeAttribute('aria-current');
      $('#'+link.dataset.set+'-panel').hidden = view !== link.dataset.set || (view !== 'classic' && !data);
    }
    status.hidden = true;
    if (view === 'classic') return;
    if (!data) {
      status.hidden = false;
      status.textContent = 'Loading colours…';
      if (!pending) pending = load();
      try { await pending; }
      catch {
        pending = null;
        status.innerHTML = 'Could not load the colour directory. <button type="button">Try again</button> or <a href="../colour-templates-v3/">open the full reference</a>.';
        status.querySelector('button').onclick = selectView;
        return;
      }
      return selectView();
    }
    if (view === 'wada') showTheme(byId(key.slice(5)) || data.themes[0]);
    else {
      const params = new URLSearchParams(args);
      query.value = params.get('q') || '';
      kind.value = params.get('group') || '';
      if (kind.selectedIndex < 0) kind.selectedIndex = 0;
      search(false);
    }
  }
  window.addEventListener('hashchange',selectView);
  query.addEventListener('input',()=>search(true));
  kind.addEventListener('change',()=>search(true));
  $('.quick').addEventListener('click',e=>{
    const b = e.target.closest('button');
    if (!b) return;
    kind.value = '';
    query.value = b.id === 'reset-tags' ? '' : b.textContent;
    search(true);
  });
  $('#more-tags').addEventListener('click',()=>page(true));
  document.addEventListener('click',e=>{
    if (!guides.contains(e.target) || e.target.closest('a')) guides.open = false;
    if (e.target.closest('.tag-card a,.comparison a')) $('.collections').scrollIntoView({block:'start'});
  });
  document.addEventListener('keydown',e=>{
    if (e.key === 'Escape' && guides.open) {
      guides.open = false;
      guides.querySelector('summary').focus();
    }
  });
  selectView();
})();

// Use the existing local brand register only when the reader opens the guide.
(() => {
  const guide = document.getElementById('font-guide');
  if (!guide) return;
  const query = document.getElementById('brand-query');
  const count = document.getElementById('brand-count');
  const grid = document.getElementById('brand-grid');
  const base = '../assets/company-logos/';
  let records, busy = false;
  function show() {
    if (!records) return;
    const q = query.value.trim().toLowerCase();
    const found = records.filter(r => r.terms.includes(q));
    count.textContent = found.length + ' of ' + records.length + ' logos';
    const list = document.createDocumentFragment();
    for (const r of found) {
      const link = document.createElement('a');
      link.href = base + encodeURIComponent(r.file);
      const icon = document.createElement('img');
      icon.loading = 'lazy';
      icon.alt = '';
      icon.src = link.href;
      const text = document.createElement('span');
      text.textContent = r.name;
      const ticker = document.createElement('small');
      ticker.textContent = r.ticker;
      text.append(ticker);
      link.append(icon, text);
      list.append(link);
    }
    grid.replaceChildren(list);
  }
  query.addEventListener('input', show);
  guide.addEventListener('toggle', async () => {
    if (!guide.open || records || busy) return;
    busy = true;
    count.textContent = 'Loading logos…';
    try {
      const response = await fetch(base + 'company-logos.json');
      if (!response.ok) throw new Error('Logo register unavailable');
      const data = await response.json();
      const aliases = Object.entries(data.aliases || {});
      records = data.companies.map(r => ({
        ...r, terms: [r.name, r.ticker, ...(r.names || []), ...(r.aliases || []),
          ...aliases.filter(([, ticker]) => ticker === r.ticker).map(([label]) => label)].join(' ').toLowerCase()
      })).sort((a,b) => a.name.localeCompare(b.name,'en'));
      show();
    } catch {
      records = null;
      count.textContent = 'Logos unavailable. Reopen this panel to retry.';
    } finally { busy = false; }
  });
})();

