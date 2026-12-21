// Brand appearances are a display layer over the historical V1.2 source.
const marketIntelBrandColours = (() => {
  let request;
  return () => request ||= fetch('japanese-colors/brand-colours.json?v=20261222c')
    .then(async response => {
      if (!response.ok) throw new Error('Brand colours unavailable');
      const spec = await response.json();
      for (const value of [spec.ai, ...Object.values(spec.brands)]) {
        if (!['accent','light','dark','lightChip','darkChip'].every(k=>/^#[0-9A-F]{6}$/i.test(value[k])))
          throw new Error('Invalid brand colours');
      }
      return spec;
    }).catch(err => { request = null; throw err; });
})();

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
  const flagCodes = {
    'geo.singapore':'sg',
    'geo.united_states':'us',
    'geo.switzerland':'ch',
    'geo.euro_area_eu':'eu',
    'geo.united_kingdom':'gb',
    'geo.japan':'jp',
    'geo.mainland_china':'cn',
    'geo.hong_kong':'hk',
    'geo.south_korea':'kr',
    'geo.india':'in',
    'geo.indonesia':'id',
    'geo.malaysia':'my',
    'geo.vietnam':'vn',
    'geo.australia':'au',
    'geo.new_zealand':'nz',
    'geo.canada':'ca',
    'institution.monetary_authority_of_singapore':'sg',
    'institution.federal_reserve':'us',
    'institution.swiss_national_bank':'ch',
    'institution.european_central_bank':'eu',
    'institution.bank_of_england':'gb',
    'institution.bank_of_japan':'jp',
    'institution.people_s_bank_of_china':'cn',
    'institution.hong_kong_monetary_authority':'hk',
    'institution.bank_of_korea':'kr',
    'institution.reserve_bank_of_india':'in',
    'institution.bank_indonesia':'id',
    'institution.reserve_bank_of_australia':'au',
    'institution.reserve_bank_of_new_zealand':'nz',
    'institution.bank_of_canada':'ca',
    'geo.taiwan':'tw',
    'geo.france':'fr',
    'geo.germany':'de',
    'geo.brazil':'br',
    'institution.fomc':'us'
  };
  const logoPath = ticker => ticker === '9CI' ? 'japanese-colors/9CI.webp' :
    '../assets/company-logos/' + encodeURIComponent(ticker) + '.webp';
  function identityIcon(id, ticker) {
    const flag = flagCodes[id];
    if (!flag && !ticker) return '';
    const src = flag ? '../assets/news-flags/' + flag + '.svg' : logoPath(ticker);
    const variant = flag ? ' flag-icon' : ticker === '9CI' ? ' wide-logo' : '';
    return `<img class="identity-icon${variant}" alt="" width="30" height="30" src="${esc(src)}">`;
  }
  let data, pending, matches, shown;
  const byId = id => data.themes.find(t => t.id === id);
  const copyHex = (hex, label) =>
    `<button type="button" data-copy="${hex}" aria-label="Copy ${esc(label)} ${hex}"><i style="background:${hex}"></i><code>${hex}</code></button>`;

  // Keep the original three templates independent of the larger public reference.
  async function load() {
    const res = await fetch('../data/colour-templates-v3.json');
    if (!res.ok) throw new Error('Colour reference unavailable');
    const [d, spec] = await Promise.all([res.json(),marketIntelBrandColours()]);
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
    // Resolve by canonical ID. Unrelated tags sharing an old HEX keep their own values.
    for (const row of d.tags) {
      const ticker = spec.tickers[row.id];
      row.icon = identityIcon(row.id, ticker);
      const brand = spec.brands[ticker];
      if (brand) Object.assign(row,brand);
      else if (row.colourName === 'AI Violet') Object.assign(row,spec.ai);
    }
    const ai = d.palettes.find(p=>p.label === 'AI Violet');
    if (ai) Object.assign(ai,spec.ai,{label:spec.ai.colourName});
    $('.brand-keys').innerHTML = [
      ['AI','AI navy',spec.ai], ['NVDA','NVIDIA',spec.brands.NVDA],
      ['AVGO','Broadcom',spec.brands.AVGO], ['GOOGL','Alphabet',spec.brands.GOOG]
    ].map(([query,label,colours])=>
      `<div><a href="#tags?q=${query}" style="color:${colours.light}">${identityIcon('', {NVDA:'NVDA',AVGO:'AVGO',GOOGL:'GOOG'}[query])}${label}</a>${copyHex(colours.accent,label+' accent')}</div>`
    ).join('');
    const companies = new Map(d.companies.map(c => [c.id, c]));
    for (const row of [...d.tags, ...d.palettes]) {
      const c = companies.get(row.id);
      row.terms = [row.label, ...row.aliases, row.colourName, row.accent, row.light, row.dark, row.lightChip,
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
      <h3 style="color:${t.light}">${t.icon || ''}${esc(t.label)}</h3>
      ${t.accent ? `<div class="brand-copy">Accent ${copyHex(t.accent, t.label+' accent')}</div>` : ''}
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
    if (!exact.length && !group && ['pe','trailingpe','netincome','pb','evebitda'].includes(gridTerm(q))) {
      note.hidden = false;
      const link = document.createElement('a');
      link.href = '#grid';
      link.textContent = 'See local Shares Beta 3 colours in the quick grid.';
      link.addEventListener('click',()=>{ gridKind.value=''; gridQuery.value=query.value; });
      note.replaceChildren('No fixed V1.2 tag. ',link);
    }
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

  // Display labels share existing canonical IDs. The grid never adds aliases to tag matching.
  const gridSections = [
    ["Companies", [
      ["ticker.amd", "AMD"],
      ["company.baba", "Alibaba"],
      ["ticker.alphabet_googl", "Alphabet"],
      ["ticker.amazon_amzn", "Amazon"],
      ["ticker.apple_aapl", "Apple"],
      ["company.asml", "ASML"],
      ["ticker.berkshire_hathaway_brk", "Berkshire Hathaway"],
      ["ticker.blackrock_blk", "BlackRock"],
      ["ticker.broadcom_avgo", "Broadcom"],
      ["ticker.capitaland_investment_9ci", "CapitaLand Investment"],
      ["ticker.dbs_d05", "DBS"],
      ["ticker.grab_grab", "Grab"],
      ["ticker.hsbc", "HSBC"],
      ["ticker.intel_intc", "Intel"],
      ["ticker.jpmorgan_jpm", "JPMorgan"],
      ["ticker.meta_meta", "Meta"],
      ["ticker.micron_mu", "Micron"],
      ["ticker.microsoft_msft", "Microsoft"],
      ["ticker.nvidia_nvda", "NVIDIA"],
      ["ticker.ocbc_o39", "OCBC"],
      ["ticker.oracle_orcl", "Oracle"],
      ["ticker.palantir_pltr", "Palantir"],
      ["company.005930_ks", "Samsung Electronics"],
      ["ticker.sea_limited_se", "Sea Limited"],
      ["ticker.singapore_airlines_c6l", "Singapore Airlines"],
      ["ticker.singtel_z74", "Singtel"],
      ["company.tcehy", "Tencent"],
      ["ticker.tesla_tsla", "Tesla"],
      ["ticker.tsmc_tsm", "TSMC"],
      ["ticker.uob_u11", "UOB"]
    ]],
    ["Financial metrics", [
      ["macro.corporate_earnings_metrics", "Revenue"],
      ["income", "Net income"],
      ["macro.corporate_earnings_metrics", "EPS"],
      ["macro.corporate_earnings_metrics", "EBITDA"],
      ["macro.corporate_earnings_metrics", "Free cash flow"],
      ["macro.corporate_earnings_metrics", "Capex"],
      ["valuation", "Trailing P/E"],
      ["valuation", "P/B"],
      ["valuation", "EV / EBITDA"],
      ["event.buybacks_dividends", "Dividend"],
      ["event.buybacks_dividends", "Share repurchase"],
      ["extra.013", "Sharpe ratio"],
      ["extra.014", "Margin of safety"],
      ["extra.002", "Bond coupon"],
      ["macro.treasury_yields_rates", "Yield to maturity"],
      ["extra.024", "Real yield"],
      ["extra.003", "Modified duration"],
      ["extra.004", "Convexity"],
      ["macro.ig_hy_credit_spreads", "Credit spread (OAS)"],
      ["extra.010", "Loan-to-value"],
      ["extra.011", "Haircut"],
      ["extra.012", "Liquidity buffer"],
      ["macro.delinquencies_arrears", "Delinquencies"],
      ["macro.defaults_npls", "NPL ratio"],
      ["extra.015", "FX translation"],
      ["extra.016", "Hedging cost"],
      ["extra.019", "Delta"],
      ["extra.020", "Gamma"],
      ["extra.021", "Theta"],
      ["extra.022", "Vega"]
    ]],
    ["Institutions & instruments", [
      ["institution.temasek", "Temasek"],
      ["institution.gic", "GIC"],
      ["institution.cpf_board_cpf_life", "CPF Board / CPF LIFE"],
      ["institution.singapore_ministry_of_finance", "Singapore MOF"],
      ["institution.sgx", "SGX"],
      ["institution.us_treasury_department", "US Treasury Dept."],
      ["institution.imf", "IMF"],
      ["institution.world_bank", "World Bank"],
      ["institution.bis", "BIS"],
      ["institution.fitch_ratings", "Fitch Ratings"],
      ["institution.moody_s_ratings", "Moody’s Ratings"],
      ["institution.s_p_global_ratings", "S&P Global Ratings"],
      ["asset.fixed_income_bonds", "Bonds / fixed income"],
      ["asset.us_treasuries", "US Treasuries"],
      ["asset.treasury_strips", "Treasury STRIPS"],
      ["asset.singapore_government_securities", "SGS"],
      ["asset.singapore_savings_bonds", "Singapore Savings Bonds"],
      ["asset.investment_grade_credit", "Investment-grade credit"],
      ["asset.high_yield_credit", "High-yield credit"],
      ["asset.private_credit", "Private credit"],
      ["asset.mortgages_mbs", "Mortgages / MBS"],
      ["asset.exchange_traded_funds", "ETFs"],
      ["asset.equities_shares", "Equities"],
      ["asset.reits", "REITs"],
      ["asset.options_derivatives", "Options / derivatives"],
      ["asset.cash_deposits", "Cash / deposits"],
      ["asset.chf_financing", "CHF financing"],
      ["asset.usd_sgd", "USD/SGD"],
      ["asset.chf_sgd", "CHF/SGD"],
      ["asset.gold", "Gold (XAU)"]
    ]],
    ["Countries & central banks", [
      ["geo.singapore", "Singapore"],
      ["geo.united_states", "United States"],
      ["geo.switzerland", "Switzerland"],
      ["geo.euro_area_eu", "Euro area / EU"],
      ["geo.united_kingdom", "United Kingdom"],
      ["geo.japan", "Japan"],
      ["geo.mainland_china", "Mainland China"],
      ["geo.hong_kong", "Hong Kong"],
      ["geo.south_korea", "South Korea"],
      ["geo.india", "India"],
      ["geo.indonesia", "Indonesia"],
      ["geo.malaysia", "Malaysia"],
      ["geo.vietnam", "Vietnam"],
      ["geo.australia", "Australia"],
      ["geo.new_zealand", "New Zealand"],
      ["geo.canada", "Canada"],
      ["institution.monetary_authority_of_singapore", "MAS (Singapore)"],
      ["institution.federal_reserve", "Federal Reserve"],
      ["institution.swiss_national_bank", "Swiss National Bank"],
      ["institution.european_central_bank", "ECB (euro area)"],
      ["institution.bank_of_england", "Bank of England"],
      ["institution.bank_of_japan", "Bank of Japan"],
      ["institution.people_s_bank_of_china", "People’s Bank of China"],
      ["institution.hong_kong_monetary_authority", "HKMA (Hong Kong)"],
      ["institution.bank_of_korea", "Bank of Korea"],
      ["institution.reserve_bank_of_india", "Reserve Bank of India"],
      ["institution.bank_indonesia", "Bank Indonesia"],
      ["institution.reserve_bank_of_australia", "RBA (Australia)"],
      ["institution.reserve_bank_of_new_zealand", "RBNZ (New Zealand)"],
      ["institution.bank_of_canada", "Bank of Canada"]
    ]],
    ["Economic terms", [
      ["macro.gdp_economic_growth", "GDP growth"],
      ["macro.pmi_ism", "PMI / ISM"],
      ["macro.retail_sales", "Retail sales"],
      ["macro.consumer_confidence", "Consumer confidence"],
      ["macro.housing_data", "Housing data"],
      ["macro.trade_data", "Trade balance"],
      ["macro.consumer_price_index_cpi", "CPI"],
      ["macro.core_cpi", "Core CPI"],
      ["macro.pce_inflation", "PCE inflation"],
      ["macro.core_pce", "Core PCE"],
      ["macro.producer_price_index_ppi", "Producer prices (PPI)"],
      ["macro.inflation_expectations", "Inflation expectations"],
      ["macro.nonfarm_payrolls_nfp", "Nonfarm payrolls"],
      ["macro.job_openings_jolts", "Job openings (JOLTS)"],
      ["macro.unemployment_rate", "Unemployment rate"],
      ["macro.jobless_claims", "Jobless claims"],
      ["macro.wages_average_hourly_earnings", "Average hourly earnings"],
      ["macro.fed_funds_rate", "Fed funds rate"],
      ["macro.sofr_sora", "SOFR / SORA"],
      ["macro.yield_curve_term_spread", "Yield curve"],
      ["macro.mortgage_rates", "Mortgage rates"],
      ["macro.money_supply_liquidity", "Money supply"],
      ["macro.fx_reserves", "FX reserves"],
      ["macro.snb_sight_deposits", "SNB sight deposits"],
      ["macro.government_deficits_debt", "Fiscal deficit"],
      ["macro.debt_issuance_supply", "Debt issuance"],
      ["event.tariffs_trade_restrictions", "Tariffs"],
      ["extra.028", "Policy surprise"],
      ["extra.023", "Stagflation"],
      ["event.recession_hard_landing", "Recession"]
    ]]
  ];
  // Local headings from stocks-beta3-quarterly-charts.css. No dark-mode value is defined.
  const chartHeadings = new Map([
    ['income', { colourName:'Income card', light:'#454975', lightChip:'#F0F0F8' }],
    ['valuation', { colourName:'Valuation card', light:'#714C35', lightChip:'#F7F0E8' }]
  ]);
  const gridKind = $('#grid-kind'), gridQuery = $('#grid-query');
  for (const [name] of gridSections) gridKind.add(new Option(name,name));
  const gridTerm = value => normal(value).replace(/[^a-z0-9#]/g,'');
  function showGrid() {
    const tags = new Map(data.tags.map(t=>[t.id,t]));
    let total = 0;
    const typed = gridTerm(gridQuery.value);
    const term = typed === 'pe' ? 'trailingpe' : typed;
    const aiQuery = ['ai','artificialintelligence','ainavy'].includes(typed);
    if (aiQuery && !gridKind.value) {
      const ai = data.tags.find(t=>t.id === 'sector.artificial_intelligence');
      $('#grid-results').innerHTML = tagCard(ai);
      $('#grid-count').textContent = 'AI topic colour';
      return;
    }
    const exactLabel = term && gridSections.some(([section,items]) =>
      (!gridKind.value || gridKind.value === section) && items.some(([,label])=>gridTerm(label) === term));
    const html = [];
    for (const [name,entries] of gridSections) {
      if (gridKind.value && name !== gridKind.value) continue;
      const rows = [];
      for (const [id,label] of entries) {
        const local = chartHeadings.has(id);
        const row = local ? chartHeadings.get(id) : tags.get(id);
        if (!row) continue;
        const words = [label,row.colourName,row.light,row.dark,...(row.terms || [])].filter(Boolean);
        if (exactLabel && gridTerm(label) !== term) continue;
        if (term && !words.some(w=>gridTerm(w).includes(term))) continue;
        const href = local ? '../stocks-beta3.html#quarterly-dashboard' : '#tags?q='+encodeURIComponent(row.label);
        const code = mode => row[mode] ?
          `<td><button type="button" style="color:${row[mode]};background:${row[mode+'Chip']}" data-copy="${row[mode]}" aria-label="Copy ${esc(label)} ${mode} ${row[mode]}">${row[mode]}</button></td>` :
          '<td class="grid-na">—</td>';
        const swatch = row.accent ?
          `<button class="brand-code" type="button" data-copy="${row.accent}" aria-label="Copy ${esc(label)} accent ${row.accent}"><i style="background:${row.accent}"></i>${row.accent}</button>` : '';
        rows.push(`<tr><th scope="row"><a href="${esc(href)}" style="color:${row.light}">${row.icon || ''}${esc(label)}${local?' *':''}</a><small>${esc(row.colourName)} ${swatch}</small></th>${code('light')}${code('dark')}</tr>`);
      }
      if (!rows.length) continue;
      total += rows.length;
      html.push(`<table><caption>${esc(name)} · ${rows.length}</caption><thead><tr><th>Label / colour</th><th>Light</th><th>Dark</th></tr></thead><tbody>${rows.join('')}</tbody></table>`);
    }
    $('#grid-results').innerHTML = html.join('');
    $('#grid-count').textContent = total ? total+' of 150 entries' : 'No match in this selection.';
  }
  gridQuery.addEventListener('input',showGrid);
  gridKind.addEventListener('change',showGrid);

  async function selectView() {
    const [key,args] = location.hash.slice(1).split('?');
    const view = key === 'grid' ? 'grid' : key === 'tags' ? 'tags' : /^wada(?:-\d\d)?$/.test(key) ? 'wada' : 'classic';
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
    if (view === 'grid') showGrid();
    else if (view === 'wada') showTheme(byId(key.slice(5)) || data.themes[0]);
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
      link.href = r.ticker === '9CI' ? 'japanese-colors/9CI.webp' : base + encodeURIComponent(r.file);
      const icon = document.createElement('img');
      icon.loading = 'lazy';
      icon.alt = '';
      icon.src = link.href;
      const text = document.createElement('span');
      text.textContent = r.name;
      if (r.ink) text.style.color = r.ink;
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
      const [data, spec] = await Promise.all([response.json(),marketIntelBrandColours()]);
      const aliases = Object.entries(data.aliases || {});
      const extra = {ticker:'9CI',name:'CapitaLand Investment',aliases:['9CI.SI']};
      const companies = data.companies.some(r=>r.ticker === extra.ticker) ? data.companies : [...data.companies, extra];
      records = companies.map(r => ({
        ...r, ink:spec.brands[r.ticker]?.light, terms: [r.name, r.ticker, ...(r.names || []), ...(r.aliases || []),
          ...aliases.filter(([, ticker]) => ticker === r.ticker).map(([label]) => label)].join(' ').toLowerCase()
      })).sort((a,b) => a.name.localeCompare(b.name,'en'));
      show();
    } catch {
      records = null;
      count.textContent = 'Logos unavailable. Reopen this panel to retry.';
    } finally { busy = false; }
  });
})();

