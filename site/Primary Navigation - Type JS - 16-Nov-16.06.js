/* Shared UI navigation. URLs remain native links, including Back/Forward. */
(() => {
  'use strict';
  if (document.documentElement.classList.contains('hub-primary-ready')) return;
  const root = document.documentElement;
  let syncNavOrder;
  const preferences = [
    {
      key: 'market-hub-navigation-style',
      attribute: 'data-nav-style',
      options: ['professional', 'sections'],
      labels: {
        en: ['Navigation style', 'Professional', 'Section colours'],
        'zh-Hans': ['导航样式', '专业', '按栏目配色'],
        'zh-Hant': ['導覽樣式', '專業', '按欄目配色']
      }
    },
    {
      key: 'market-hub-navigation-size',
      attribute: 'data-nav-size',
      options: ['standard', 'compact'],
      labels: {
        en: ['Navigation size', 'Standard', 'Compact'],
        'zh-Hans': ['导航大小', '标准', '紧凑'],
        'zh-Hant': ['導覽大小', '標準', '緊湊']
      }
    },
    {
      key: 'market-hub-navigation-order',
      attribute: 'data-nav-order',
      options: ['recommended', 'alpha'],
      labels: {
        en: ['Within groups', 'Recommended', 'A to Z'],
        'zh-Hans': ['组内顺序', '推荐', '字母顺序'],
        'zh-Hant': ['組內順序', '推薦', '字母順序']
      }
    }
  ];

  function applyPreference({attribute, options}, value) {
    const selected = options.includes(value) ? value : options[0];
    root.setAttribute(attribute, selected);
    if (attribute === 'data-nav-order') syncNavOrder?.();
    for (const picker of document.querySelectorAll(`[${attribute}-picker]`)) picker.value = selected;
    return selected;
  }

  function savePreference(preference, value) {
    const selected = applyPreference(preference, value);
    try { localStorage.setItem(preference.key, selected); } catch { /* The setting still works on this page. */ }
  }

  for (const preference of preferences) {
    let saved;
    try { saved = localStorage.getItem(preference.key); } catch { /* Use the default when storage is unavailable. */ }
    applyPreference(preference, saved);
  }
  window.addEventListener('storage', event => {
    for (const preference of preferences) {
      if (event.key === preference.key || event.key === null) applyPreference(preference, event.newValue);
    }
  });
  document.addEventListener('click', event => {
    if (event.target.closest('#display-settings [data-display-reset]')) {
      resetRail?.(); moveSidebar('left');
      for (const preference of preferences) savePreference(preference, preference.options[0]);
    }
  }, true);

  window.HubNavigationStyle = {
    mountSettings(dialog) {
      if (dialog.querySelector('.hub-navigation-preferences')) return;
      const section = document.createElement('section');
      section.className = 'display-section hub-navigation-preferences';
      for (const preference of preferences) {
        const {attribute, options, labels} = preference;
        const [title, ...optionLabels] = labels[root.lang] ?? labels.en;
        const label = document.createElement('label');
        const picker = document.createElement('select');
        picker.setAttribute(attribute + '-picker', '');
        options.forEach((value, index) => picker.add(new Option(optionLabels[index], value)));
        picker.value = root.getAttribute(attribute);
        picker.addEventListener('change', () => savePreference(preference, picker.value));
        label.append(document.createTextNode(title), picker);
        section.append(label);
      }
      const anchor = dialog.querySelector('.display-intro, header');
      if (anchor) anchor.after(section);
      else dialog.prepend(section);
    }
  };

  const base = new URL('./', document.currentScript.src);
  const archivePage = document.currentScript.hasAttribute('data-archive-navigation');
  const pagePath = location.pathname.startsWith(base.pathname) ? location.pathname.slice(base.pathname.length) : '';
  if (archivePage) root.classList.add('hub-archive-page');
  const onDesk = pagePath === 'desk.html';
  const mobileDock = matchMedia('(max-width:760px)');
  const credit = ['Bonds & credit', 'v4.html#credit'];
  const treasury = ['UST selection desk', 'v4.html#ust'];
  const filingsLink = ['Shares Beta 3 · 10-K filings', 'stocks-beta3.html'];
  const nvidiaHistory = ['NVIDIA Historical', 'nvda-history.html'];
  const amazonHistory = ['Amazon Historical', 'amzn-history.html'];
  const appleHistory = ['Apple History', 'aapl-history.html'];
  const tsmcHistory = ['TSMC in History', 'tsmc-history.html'];
  const microsoftHistory = ['Microsoft History', 'msft-history.html'];
  const alphabetHistory = ['Alphabet Historical', 'alphabet-history.html'];
  const alibabaHistory = ['Alibaba Historical', 'baba-history.html'];
  const companyHistoryTickers = new Map([
    [nvidiaHistory[1], 'NVDA'],
    [microsoftHistory[1], 'MSFT'],
    [alphabetHistory[1], 'GOOG'],
    [alibabaHistory[1], 'BABA'],
    [tsmcHistory[1], 'TSM'],
    [amazonHistory[1], 'AMZN'],
    [appleHistory[1], 'AAPL']
  ]);
  const siPrivateLink = ['SI Private', 'https://si-private.winstonnggw.chatgpt.site/'];
  const nvdaAccumulator = ['NVDA Accumulator', 'tools/accumulator.html'];
  const accumulatorAlpha = ['SN Alpha · NVDA & 3D', 'tools/accumulator-alpha.html', {src:'tools/accumulator-beta-icon.svg'}];
  const accumulatorBeta = ['NVDA Accumulator Beta 2', 'tools/accumulator-beta.html', {src:'tools/accumulator-beta-icon.svg'}];
  const nvdaOptions = ['NVDA OPTIONS', 'tools/nvda-options.html'];
  const gldAccumulatorBeta = ['GLD ETF Accumulator Beta 2', 'tools/gld-accumulator-beta.html', {src:'tools/gld-accumulator-beta-icon.svg'}];
  const gldAccumulatorBeta3 = ['GLD ETF Accumulator Beta 3', 'tools/gld-accumulator-beta3.html', {src:'tools/gld-accumulator-beta3-icon.svg'}];
  const xauCoupon = ['XAU fixed coupon note', 'tools/xau-fcn.html'];
  const optionsTools = [
    ['Options Lab', 'tools/options-lab/'],
    ['Theta Surface', 'tools/theta-surface/']
  ];
  const pdfConvert = ['PDF to Office', 'tools/pdf-convert/'];
  const pdfReduce = ['Reduce PDF size', 'tools/pdf-convert/#compress'];
  const pdfMerge = ['PDF Merge', 'tools/pdf-merge/'];
  const japaneseColors = ['Japanese Color Templates', 'tools/japanese-colors.html'];
  const nvidiaGoldSection = 'NVIDIA & Gold';
  const nvidiaGoldRoute = 'v4.html#nvidia-gold';
  const nvidiaGoldShortcuts = [
    nvdaOptions,
    accumulatorAlpha,
    accumulatorBeta,
    ['NVDA History', nvidiaHistory[1]],
    ['MSFT History', microsoftHistory[1]],
    gldAccumulatorBeta3,
    gldAccumulatorBeta,
    ['GLD ETF accumulator', 'tools/gld-accumulator.html'],
    ['Gold in History · XAU', 'xau-history.html']
  ];
  const nvidiaGoldLinks = [
    ...nvidiaGoldShortcuts,
    xauCoupon,
    nvdaAccumulator,
    ['NVDA Decumulator Beta 2', 'tools/decumulator-beta.html'],
    ['NVDA Accumulator 3D pricing', 'tools/accumulator-3d.html'],
    ['NVDA Normal accumulator capital', 'tools/accumulator-capital.html'],
    ['NVDA SI Capital Flow & SOFR', 'tools/accumulator-si-flow.html']
  ];
  const highlightedToolRoutes = new Set([pdfMerge, pdfConvert, pdfReduce, ...nvidiaGoldShortcuts].map(([, href]) => href));
  const financeToolLinks = [
    ['Mortgage Amortisation', 'tools/mortgage.html'],
    ['Single Bond Cashflow', 'bond-cashflow.html'],
    ['Single Bond Heat Map', 'bond-cashflow.html#bond-heat-maps'],
    ['Yield History', 'v4.html#history/yield']
  ];
  const toolMetals = new Map([
    [gldAccumulatorBeta3[1], 'gld'],
    [gldAccumulatorBeta[1], 'gld'],
    ['tools/gld-accumulator.html', 'gld'],
    ['xau-history.html', 'xau'],
    [xauCoupon[1], 'xau']
  ]);
  const watchlist = ['Bonds & shares watchlist', 'v4.html#watchlist'];
  const bondShortcuts = [
    ['UST sweet spot · Daily', 'ust-sweet-spot.html'],
    ['My Watchlist', 'quick-access.html#holdings'],
    ['Temasek & UST', 'quick-access.html#watchlist'],
    ['SGD bonds', 'quick-access.html#sgd'],
    ['USD bonds', 'quick-access.html#usd']
  ];
  const crossAssetReturns = ['Cross-Asset Returns', 'cross-asset-returns.html'];
  const equityVolatility = ['Share IV & valuation', 'equity-volatility.html'];
  const creditSimulator = 'https://notwins.github.io/market-intelligence-content/research/standalone-credit-spread-top-ten-2026-12-30-r3/index.html';
  const borrowingCosts = 'https://notwins.github.io/market-intelligence-content/research/standalone-corporate-bond-issuance-2026-12-31/index.html?mih-view=original';
  const singaporeFinance = 'https://notwins.github.io/market-intelligence-content/research/standalone-singapore-finance-2026-12-30/index.html?mih-view=original';
  const siSurface = ['SI 3D pricing', 'si-surface.html'];
  const quickAccessLinks = [
    ['Refresh market data', 'tools/market-data-refresh.html'], ['Data Depository', 'data-depository.html'],
    ['My HTML reports', 'desk.html#my-reports'], ['YouTube videos', 'desk.html#youtube'],
    ['Recently added', 'quick-access.html#recently-added'],
    ['Singapore revenue & SGD', singaporeFinance],
    ['Corporate borrowing costs', borrowingCosts],
    ['Credit spread simulator', creditSimulator],
    ['SI · FCN watchlist', 'si-beta2.html#watchlist'], accumulatorAlpha,
    ['SI pricing history', 'si-beta2.html#pricing-history'], siSurface, ['Past trades', 'si-beta2.html#past-trades'],
    ['Create SI PDF', 'si-beta2.html#preview-title'], ['SI Pricing', 'v4.html#history/si'],
    pdfMerge, pdfConvert, pdfReduce,
    ['Review UI changes', 'ui-review.html'],
    ['Daily PDFs', 'daily-pdfs.html'],
    ['Global Macro Dashboard', 'global-macro.html'],
    crossAssetReturns, equityVolatility,
    ['USD/CHF Carry Trade', 'carry-trade.html'],
    ['My Calls', 'my-calls.html'],
    ['Credit & Yields', 'credit-yields.html'],
    ['NVDA Historical', nvidiaHistory[1]],
    ['NVDA Peer Charts', 'nvda-peer-charts.html'],
    ['NVDA Option', nvdaOptions[1]],
    ['NVDA Accumulator', accumulatorBeta[1]],
    ['NVDA Accu PDF', 'tools/accumulator-beta.html#full-page-pdf'],
    ['NVDA Accu Logs', 'nvda-accu-logs.html'],
    ['Shares SI Beta 2', 'si-beta2.html#si-library'],
    ...bondShortcuts
  ];
  // On narrow phones the options tables can grow after the browser's first
  // fragment scroll. Restore the pricing heading once, only on a fresh visit.
  if (pagePath + location.hash === 'tools/nvda-options.html#nvda-sn-pricing' &&
      performance.getEntriesByType('navigation')[0]?.type === 'navigate') {
    const pending = new AbortController();
    const cancel = () => pending.abort();
    for (const event of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'hashchange']) {
      window.addEventListener(event, cancel, {passive:true, signal:pending.signal});
    }
    window.addEventListener('load', () => requestAnimationFrame(() => {
      if (pending.signal.aborted) return;
      cancel();
      const target = document.getElementById('nvda-sn-pricing');
      if (target && target.getBoundingClientRect().top > innerHeight / 2) target.scrollIntoView({block:'start'});
    }), {once:true, signal:pending.signal});
  }
  const historicalRoute = /^(?:cross-market-history(?:-beta2)?|usd-sgd-history)\.html(?:#|$)/;
  const newsLinks = [
    ['Daily briefing', 'v4.html#overview'],
    ['US earnings', 'v4.html#earnings'],
    credit,
    ['Central Banks / US Admin', 'v4.html#policy'],
    ['Calls', 'v4.html#calls']
  ];
  const sections = [
    ['Home', 'desk.html', 'home', 'blue'],
    ['Quick Access', onDesk || pagePath==='v4.html' ? 'quick-access.html#morning-trading-desk' : 'quick-access.html', 'quick-access', 'blue'],
    ['Tools', 'v4.html#tools', 'tools', 'blue'],
    [nvidiaGoldSection, nvidiaGoldRoute, 'gold', 'green'],
    ['News', 'v4.html#overview', 'news', 'orange'],
    ['Shares', 'stocks-beta.html', 'shares', 'green'],
    ['BONDS LIVE', 'bonds-beta.html', 'bonds', 'maroon'],
    ['FRED', 'fred/', 'fred', 'purple'],
    ['Master Pivot', 'v4.html#master/pivot', 'pivot', 'blue'],
    ['Historical charts', 'cross-market-history.html', 'history', 'rose'],
    ['My Blog', 'market-understanding/', 'book', 'orange'],
    ['Markets', 'desk.html#markets', 'markets', 'blue']
  ];
  const moreLinks = [
    ['Quick Access', quickAccessLinks, 'blue', 'quick-access'],
    ['Tools', [...optionsTools, pdfMerge, pdfConvert, pdfReduce, japaneseColors, siPrivateLink, ...financeToolLinks], 'blue', 'tools'],
    ['News and research', [
      ...newsLinks, ['Hourly news', 'v4.html#hourly'], ['Research archive', 'archive.html'],
      ['Research editions', 'research-editions.html'], ['Search library', 'search.html']
    ], 'orange', 'news'],
    ['Stocks, bonds and pricing', [
      filingsLink, ['BOS monthly archive', 'bos-monthly.html'], ['Bond Cashflow Studio', 'bond-cashflow.html'], watchlist,
      treasury, ['SI pricing', 'v4.html#history/si'], siSurface, ['SI BETA 2', 'si-beta2.html'],
      ['Security master', 'v4.html#master/explore'], ['Saved securities', 'saved-securities.html']
    ], 'green', 'shares'],
    [nvidiaGoldSection, [[nvidiaGoldSection, nvidiaGoldRoute], ...nvidiaGoldLinks], 'green', 'gold'],
    ['Historical charts', [
      ['Cross-market history', 'cross-market-history.html'], ['Cross-Market History Beta 2', 'cross-market-history-beta2.html'],
      ['USD/SGD & Singapore reserves', 'usd-sgd-history.html'],
      ['Gold charts', 'tools/gold-charts.html'],
      ['SI pricing data', 'v4.html#history/si'], ['SI 2 data', 'si-beta2.html#si-library'],
      ['Yield history', 'v4.html#history/yield'], ['Historical curves', 'v4.html#history/curves'],
      ['FX history', 'v4.html#history/fx'], ['Share prices', 'v4.html#history/shares'], nvidiaHistory, microsoftHistory, alphabetHistory, alibabaHistory, tsmcHistory, amazonHistory, appleHistory,
      ['Event studies', 'v4.html#history/beta2-shares'], ['History pivot', 'v4.html#history/beta4-shares'],
      ['SPX index', 'v4.html#history/spx'], ['Historical FRED', 'historical-fred.html']
    ], 'rose', 'history'],
    ['FRED and rates', [
      ['Historical FRED and Prices', 'historical-fred.html'], ['Fred-1 · Event Replay', 'fred-1.html'],
      ['Fred-2 · Response Matrix', 'fred-2.html'], ['Fred-3 · Transmission Desk', 'fred-3.html'],
      ['V1 Market Desk', 'fred/market-desk.html'], ['V2 Risk Observatory', 'fred/risk-observatory.html'],
      ['V3 Signal Review', 'fred/signal-review.html'], ['V4 Cross-Market Replay', 'fred/cross-market-replay.html'],
      ['Raw FRED data & citations', 'fred/data.html'], ['SG-STATS', 'sg-stats/']
    ], 'purple', 'fred'],
    ['Site', [['Site map', 'site-map.html'], ['External sources', 'external-sources.html'], ['Site tags', 'tag-map.html']], 'blue', 'map']
  ];
  const jumpGroups = new Map(moreLinks);
  const subsections = new Map([
    ['Quick Access', quickAccessLinks],
    ['Home', [['Daily desk', 'desk.html#daily'], ['Daily automation reports', 'desk.html#daily-dashboards'], ['Daily publication status', 'automation-dashboard.html'], ['Watchlist news', 'desk.html#watchlist-end-day'], ['Article archive', 'desk.html#archive']]],
    ['Tools', [crossAssetReturns, ...optionsTools, pdfMerge, pdfConvert, pdfReduce, japaneseColors, ...financeToolLinks]],
    [nvidiaGoldSection, nvidiaGoldLinks],
    ['News', newsLinks],
    ['Shares', [
      ['Stocks BETA', 'stocks-beta.html'],
      ['Stocks BETA 2', 'stocks-beta2.html'],
      filingsLink, nvidiaHistory, microsoftHistory, alphabetHistory, alibabaHistory, tsmcHistory, amazonHistory, appleHistory,
      ['SI pricing', 'v4.html#history/si'], siSurface,
      ['SI beta 2', 'si-beta2.html#si-library']
    ]],
    ['BONDS LIVE', [...bondShortcuts, ['IPO BONDS', 'bond-ipo.html'], ['Bond history cards', 'bonds-beta.html#bb-cards'], ['Bond Cashflow Studio', 'bond-cashflow.html'], credit, treasury, watchlist]],
    ['FRED', jumpGroups.get('FRED and rates')],
    ['Master Pivot', [
      ['Explore securities', 'v4.html#master/explore'], ['Master Pivot', 'v4.html#master/pivot'],
      ['Watchlists', 'v4.html#master/watchlists'], ['Screens', 'v4.html#master/screens'], ['Review', 'v4.html#master/review']
    ]],
    ['Historical charts', jumpGroups.get('Historical charts')],
    ['My Blog', [['My HTML reports', 'desk.html#my-reports'], ['YouTube videos', 'desk.html#youtube'], ['Latest research', 'market-understanding/#main-published-research'], ['Research explained', 'market-understanding/#research-readings'], ['My research', 'market-understanding/#my-research']]],
    ['Markets', [['Stock moves', 'desk.html#stock-moves'], ['Rates and FX', 'desk.html#market-rates'], ['Bond yields', 'desk.html#market-bonds']]]
  ]);
  const additionalSubsections = [
    ["Home", [
      ["Company news", "desk.html#reading"],
      ["Version 2", "v2.html"],
    ]],
    ["News", [
      ["Scheduled reports", "v4.html#reports"],
      ["Reuters coverage", "v4.html#headlines"],
      ["White Papers & Research Papers", "v4.html#research"],
      ["Hourly news", "v4.html#hourly"],
      ["Research archive", "archive.html"],
      ["Revisions and Part 2 companions", "research-editions.html"],
      ["Search articles & tags", "search.html"],
    ]],
    ["BONDS LIVE", [
      ["BONDS LIVE", "bonds-beta.html"],
    ]],
    ["Shares", [
      ["BOS monthly archive", "bos-monthly.html"],
      ["SI BETA 2", "si-beta2.html"],
      ["Saved securities", "saved-securities.html"],
    ]],
    ["Master Pivot", [
      ["Security master", "v4.html#master"],
    ]],
    ["Historical charts", [
      ["Full history desk", "desk.html#full-history"],
      ["Historical charts", "v4.html#history"],
    ]],
    ["My Blog", [
      ["Gold buyers, forecasts & SGD returns", "research/xau-gold-outlook-2026-11-06/"],
      ["Alphabet company research", "research/googl/"],
      ["Wealth inequality", "research/wealth-inequality-2026-11-04/"],
      ["Sharpe, portfolios & leverage", "research/wealth-inequality-2026-11-04/sharpe.html"],
      ["CPF OA vs Temasek 2070", "research/cpf-oa-temasek-2070-2026-11-04/"],
      ["CPF LIFE after 55", "research/cpf-life-after-55-2026-11-04/"],
    ]],
  ];
  for (const [name, links] of additionalSubsections) subsections.set(name, [...subsections.get(name), ...links]);

  // Complete Jump to from the same subsection lists as the header.
  const jumpSections = [
    ['Daily desk', ['Home', 'Markets'], 'blue', 'home'],
    ['Tools', ['Tools'], 'blue', 'tools'],
    ['Stocks, bonds and pricing', ['Shares', 'BONDS LIVE', 'Master Pivot'], 'green', 'shares'],
    ['News and research', ['News'], 'orange', 'news'],
    ['Historical charts', ['Historical charts'], 'rose', 'history'],
    ['My Blog', ['My Blog'], 'orange', 'pen']
  ];
  const listed = new Set(moreLinks.flatMap(([, links]) => links.map(([, href]) => href)));
  for (const [title, names, tone, art] of jumpSections) {
    const group = moreLinks.find(([label]) => label === title);
    const links = group ? [...group[1]] : [];
    for (const name of names) {
      for (const item of subsections.get(name)) {
        if (listed.has(item[1])) continue;
        links.push(item);
        listed.add(item[1]);
      }
    }
    if (group) group[1] = links;
    else if (links.length) moreLinks.push([title, links, tone, art]);
  }
  const routeTones = [
    [/^quick-access\.html#(?:holdings|watchlist|sgd|usd)$/, 'maroon'],
    [/^tools\/nvda-options\.html(?:#|$)/, 'green'],
    [/^tools\/accumulator(?:-beta|-capital|-3d|-si-flow)?\.html$/, 'green'],
    [/^(?:alphabet|msft)-history\.html/, 'blue'],
    [/^(?:stocks-beta[23]?\.html|bos-monthly\.html|si-(?:beta2|surface)\.html|nvda-history\.html|baba-history\.html|desk\.html#(?:stock-moves|main-company-cards)|v4\.html#history\/(?:shares|si|spx|beta[24]-shares))/, 'green'],
    [/^(?:bonds-beta\.html|ust-sweet-spot\.html|bond-cashflow\.html|bond-ipo\.html|desk\.html#(?:market-bonds|yield-curves)|v4\.html#(?:credit|ust|history\/(?:yield|curves)))/, 'maroon'],
    [/^(?:fred\/|(?:historical-fred|fred-[123]|fred-feed)\.html)/, 'purple'],
    [historicalRoute, 'rose'],
    [/^(?:desk\.html#full-history|v4\.html#history$)/, 'rose'],
    [/^(?:v4\.html#(?:overview|earnings|policy|calls|hourly|headlines|reports|research)|market-understanding\/|archive\.html|research-editions\.html)/, 'orange'],
    [/^(?:v4\.html#(?:master|tools|watchlist|history\/fx)|desk\.html#market-rates|saved-securities\.html)/, 'blue']
  ];
  const toneFor = (href, fallback) => routeTones.find(([pattern]) => pattern.test(href))?.[1] ?? fallback;
  function controlRoute(control) {
    if (control.dataset.view) return 'v4.html#' + control.dataset.view;
    const href = control.getAttribute('href');
    if (!href) return '';
    const url = new URL(href, location.href);
    return url.origin === base.origin && url.pathname.startsWith(base.pathname)
      ? url.pathname.slice(base.pathname.length) + url.hash : url.href;
  }

  const destinationArt = {
    "credit-yields.html": "matrix",
    "ui-review.html": "papers",
    "daily-pdfs.html": "folio",
    "global-macro.html": "chart",
    "cross-asset-returns.html": "chart",
    "equity-volatility.html": "chart",
    "my-calls.html": "calls",
    "carry-trade.html": "bonds",
    "quick-access.html": "quick-access",
    "quick-access.html#morning-trading-desk": "quick-access",
    "quick-access.html#recently-added": "papers",
    "https://notwins.github.io/market-intelligence-content/research/standalone-credit-spread-top-ten-2026-12-30-r3/index.html": "credit",
    "https://notwins.github.io/market-intelligence-content/research/standalone-singapore-finance-2026-12-30/index.html?mih-view=original": "fx",
    "https://notwins.github.io/market-intelligence-content/research/standalone-corporate-bond-issuance-2026-12-31/index.html?mih-view=original": "credit",
    "quick-access.html#holdings": "watch",
    "quick-access.html#watchlist": "watch",
    "quick-access.html#sgd": "bonds",
    "quick-access.html#usd": "bonds",
    "tools/nvda-options.html": "strategy",
    "tools/nvda-options.html#nvda-sn-pricing": "pricing",
    "https://portfolio-simulation-winst.winstonnggw.chatgpt.site/v6.5/": "folio",
    "https://portfolio-simulation-winst.winstonnggw.chatgpt.site/v6.6/": "review",
    "https://portfolio-simulation-winst.winstonnggw.chatgpt.site/new/": "compare",
    "https://portfolio-simulation-winst.winstonnggw.chatgpt.site/v6.6/#heat": "matrix",
    "https://bond-loan-simulator-winston.winstonnggw.chatgpt.site/": "calc",
    "https://bond-cashflow-studio-winst.winstonnggw.chatgpt.site/": "cashflow",
    "tools/options-lab/": "strategy",
    "tools/theta-surface/": "cube",
    "https://clubs.winstonnggw.chatgpt.site/": "layers",

    "fred/": "fred",
    "fred/market-desk.html": "monitor",
    "fred/risk-observatory.html": "radar",
    "fred/signal-review.html": "signal",
    "fred/cross-market-replay.html": "replay",
    "fred/data.html": "database",
    "desk.html": "home",
    "desk.html#daily": "sunrise",
    "desk.html#daily-dashboards": "dashboard", "automation-dashboard.html": "calendar",
    "desk.html#reading": "buildings",
    "desk.html#watchlist-end-day": "closebell",
    "desk.html#archive": "library",
    "desk.html#my-reports": "notebook", "desk.html#youtube": "replay",
    "desk.html#markets": "markets",
    "desk.html#stock-moves": "movers",
    "desk.html#market-rates": "quotes",
    "desk.html#market-bonds": "maturity",
    "desk.html#full-history": "chronicle",
    "market-understanding/": "pen",
    "market-understanding/#main-published-research": "journal",
    "market-understanding/#research-readings": "book",
    "market-understanding/#my-research": "notebook",
    "data-depository.html": "database",
    "v4.html#history": "history",
    "v4.html#calls": "calls",
    "v4.html#master": "catalog",
    "v4.html#master/explore": "security",
    "v4.html#master/pivot": "pivot",
    "v4.html#master/watchlists": "watch",
    "v4.html#master/screens": "screen",
    "v4.html#master/review": "review",
    "v4.html#history/yield": "yield",
    "v4.html#history/shares": "ticker",
    "v4.html#history/beta2-shares": "event",
    "v4.html#history/beta4-shares": "layers",
    "v4.html#history/fx": "fx",
    "v4.html#history/curves": "curves",
    "v4.html#history/spx": "index",
    "v4.html#history/si": "pricing",
    "historical-fred.html": "timeline",
    "fred-1.html": "rewind",
    "fred-2.html": "matrix",
    "fred-3.html": "network",
    "v4.html#ust": "treasury",
    "v4.html#watchlist": "bookmark",
    "v4.html#overview": "briefing",
    "v4.html#earnings": "earnings",
    "v4.html#credit": "credit",
    "v4.html#policy": "policy",
    "v4.html#reports": "calendar",
    "v4.html#hourly": "hourly",
    "v4.html#headlines": "wire",
    "v4.html#research": "papers",
    "research/xau-gold-outlook-2026-11-06/": "prospect",
    "research-editions.html": "editions",
    "research/googl/": "browser",
    "research/wealth-inequality-2026-11-04/": "scales",
    "research/wealth-inequality-2026-11-04/sharpe.html": "strategy",
    "research/cpf-oa-temasek-2070-2026-11-04/": "balance",
    "research/cpf-life-after-55-2026-11-04/": "retire",
    "tools/cpf-life-ra.html": "calc",
    "tools/mortgage.html": "calc",
    "tools/pdf-merge/": "folio",
    "tools/pdf-convert/": "matrix",
    "tools/pdf-convert/#compress": "folio",
    "tools/japanese-colors.html": "palette",
    "v4.html#tools": "tools",
    "v4.html#nvidia-gold": "gold",
    "tag-map.html": "tags",
    "colour-templates-v3/": "palette",
    "colour-reference.html": "swatch",
    "search.html": "search",
    "external-sources.html": "source",
    "v4.html#feeds": "upload",
    "archive.html": "archive",
    "saved-securities.html": "saved",
    "v2.html": "legacy",
    "stocks-beta.html": "shares",
    "stocks-beta2.html": "compare",
    "stocks-beta3.html": "filing",
    "nvda-history.html": "chip",
    "nvda-peer-charts.html": "chip",
    "amzn-history.html": "shares",
    "aapl-history.html": "shares",
    "tsmc-history.html": "chip",
    "msft-history.html": "shares",
    "alphabet-history.html": "filing",
    "baba-history.html": "shares",
    "xau-history.html": "gold",
    "si-beta2.html#watchlist": "cabinet",
    "si-beta2.html": "vault",
    "si-surface.html": "cube",
    "si-beta2.html#si-library": "cabinet",
    "bonds-beta.html": "bonds-live",
    "ust-sweet-spot.html": "treasury",
    "bond-ipo.html": "bonds",
    "bonds-beta.html#bb-cards": "certificates",
    "bond-cashflow.html": "cashflow",
    "bond-cashflow.html#bond-heat-maps": "matrix",
    "bos-monthly.html": "folio",
    "tools/accumulator-alpha.html": "accumulator-beta",
    "tools/accumulator-beta.html": "accumulator-beta",
    "tools/accumulator-beta.html#full-page-pdf": "folio",
    "tools/accumulator-capital.html": "capital",
    "tools/accumulator-si-flow.html": "flow",
    "tools/accumulator-3d.html": "cube",
    "tools/accumulator.html": "ladder",
    "tools/xau-fcn.html": "coupon",
    "tools/gld-accumulator.html": "etf",
    "tools/gld-accumulator-beta.html": "gld-accumulator-beta",
    "tools/gld-accumulator-beta3.html": "gld-accumulator-beta3",
    "tools/gold-charts.html": "gold",
    "cross-market-history.html": "cross",
    "cross-market-history-beta2.html": "exchange",
    "usd-sgd-history.html": "fx",
    "site-map.html": "map",
    "blueprint.html": "blueprint",
    "v4.html#home": "home",
    "v4.html#tags": "tags",
    "v4.html#sources": "source",
    "v4.html#bonds": "bonds",
    "v4.html#markets": "markets",
    "v4.html#search": "search",
    "desk.html#main-company-cards": "buildings",
    "desk.html#main-news": "news",
    "desk.html#market-highlights": "movers",
    "desk.html#featured": "pen",
    "desk.html#calls": "calls",
    "desk.html#bonds": "bonds",
    "desk.html#fred-observatory": "fred",
    "desk.html#pulse": "treasury",
    "desk.html#yields": "yield",
    "desk.html#chart-shortcuts": "history",
    "desk.html#yield-curves": "curves",
    "desk.html#briefing": "briefing",
    "desk.html#market-history": "history",
    "desk.html#historical-charts": "history",
    "desk.html#reports": "calendar",
    "desk.html#hourly-briefings": "hourly"
  };
  const routeArtwork = [
    [/^desk\.html#(?:markets|stock-moves|main-company-cards|market-rates)/, 'markets'],
    [/^desk\.html#(?:archive|watchlist-end-day)|^(?:archive|research-editions|bos-monthly)\.html/, 'archive'],
    [/^desk\.html#(?:daily|main-news)|^v4\.html#(?:overview|hourly|headlines|reports|earnings)/, 'news'],
    [/^(?:search|external-sources)\.html/, 'search'],
    [/^(?:site-map|tag-map|blueprint)\.html/, 'map'],
    [/^https:\/\/si-private\./, 'lock'],
    [/^tools\/(?:gold-charts|gld-accumulator|xau-fcn)\.html/, 'gold'],
    [/^tools\/|^v4\.html#tools/, 'tools'],
    [/^v4\.html#master(?:\/|$)|^saved-securities\.html/, 'pivot'],
    [/^market-understanding\/|^v4\.html#(?:calls|research)/, 'book'],
    [/^(?:fred\/|historical-fred\.html|fred-[123]\.html|fred-feed\.html)|^v4\.html#policy/, 'fred'],
    [/^(?:bonds-beta|bond-cashflow|bond-ipo)\.html|^desk\.html#market-bonds|^v4\.html#(?:credit|ust|history\/(?:yield|curves))/, 'bonds'],
    [/^(?:stocks-beta[23]?|nvda-history|msft-history|alphabet-history|baba-history|si-beta2)\.html|^v4\.html#history\/(?:si|shares|spx|beta[24]-shares)/, 'shares'],
    [/^cross-market-history|^usd-sgd-history|^desk\.html#full-history|^v4\.html#history/, 'history'],
    [/^desk\.html$/, 'home']
  ];
  const artFor = (href, fallback = 'chart') => destinationArt[href] ?? routeArtwork.find(([pattern]) => pattern.test(href))?.[1] ?? fallback;
  function navigationIcon(key) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 32 32');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.classList.add('hub-nav-icon');
    const picture = document.createElementNS(ns, 'use');
    picture.setAttribute('href', new URL('assets/navigation-atlas.svg?v=menu-art3#' + key, base).href);
    svg.append(picture);
    return svg;
  }
  const betaIcons = {'accumulator-beta': accumulatorBeta[2], 'gld-accumulator-beta': gldAccumulatorBeta[2], 'gld-accumulator-beta3': gldAccumulatorBeta3[2]};
  function destinationPicture(key, brandedIcon = betaIcons[key]) {
    if (!brandedIcon?.src) return navigationIcon(key);
    const image = document.createElement('img');
    image.className = 'accumulator-beta-icon';
    image.src = new URL(brandedIcon.src, base);
    image.alt = '';
    image.width = image.height = 24;
    return image;
  }
  function companyNavigationIcon(ticker) {
    const badge = document.createElement('span');
    badge.className = 'hub-nav-icon hub-nav-company-icon';
    badge.setAttribute('aria-hidden', 'true');
    const image = document.createElement('img');
    image.alt = '';
    image.addEventListener('error', () => { badge.textContent = ticker; }, {once:true});
    badge.append(image);
    image.src = new URL('assets/company-logos/' + ticker + '.webp', base).href;
    return badge;
  }
  function addIcon(control, key, brandedIcon, ticker) {
    if (control.querySelector(':scope > .hub-nav-icon, :scope > .accumulator-beta-icon')) return;
    control.dataset.navArt = key;
    control.prepend(ticker ? companyNavigationIcon(ticker) : destinationPicture(key, brandedIcon));
  }
  function link(label, href, {art = artFor(href), tone, brandedIcon, toolMenu = false} = {}) {
    const a = document.createElement('a');
    a.href = new URL(href, base);
    if (tone) a.dataset.navTone = tone;
    if (href === 'bonds-beta.html') a.classList.add('hub-bonds-live');
    if (href === equityVolatility[1] || (toolMenu && highlightedToolRoutes.has(href))) a.classList.add('hub-tool-shortcut');
    if (toolMenu) {
      const metal = toolMetals.get(href);
      if (metal) a.dataset.toolMetal = metal;
    }
    const ticker = companyHistoryTickers.get(href);
    if (ticker) a.dataset.navCompany = ticker;
    addIcon(a, art, brandedIcon, ticker);
    a.append(document.createTextNode(label));
    return a;
  }
  const chapterArt = {
    'mu-starting-point': 'book', 'mu-singapore-growth': 'index', 'mu-inflation-sgd': 'fx',
    'mu-ai-financing': 'chip', 'mu-equity-concentration': 'shares', 'mu-bond-duration': 'maturity',
    'mu-credit-spread': 'credit', 'mu-fx-return': 'quotes', 'mu-public-finances': 'balance',
    'mu-mas-accounts': 'policy', 'mu-gic-temasek': 'buildings', 'mu-temasek-bonds': 'bonds',
    'mu-alternatives-liquidity': 'vault', 'mu-private-credit': 'cashflow', 'mu-portfolio-actions': 'strategy',
    'mu-audit': 'review', 'mu-glossary': 'library', 'mu-sources': 'source', 'mu-disclosures': 'papers'
  };
  function decorateSideMenus() {
    const railLabels = {
      'rail-group-1': 'news', 'rail-group-2': 'editions', 'rail-group-3': 'book',
      'rail-group-history': 'history', 'rail-group-0': 'pivot',
      'rail-group-securities': 'security', 'rail-group-fred': 'fred'
    };
    const blueprintViews = {overview: 'blueprint', pages: 'map', flows: 'flow', changes: 'history', software: 'tools'};
    function useSideArt(control, key) {
      const existing = control.querySelector(':scope > svg.history-nav-icon use');
      if (existing) {
        control.dataset.navArt = existing.getAttribute('href').split('#').at(-1);
      } else {
        addIcon(control, key);
      }
      control.classList.add('hub-side-item');
    }
    function clearLegacyGlyph(control) {
      control.querySelector(':scope > .nav-glyph')?.remove();
      const first = control.firstChild;
      // Some legacy controls put a bare symbol directly before their label.
      if (first?.nodeType === 3 && /^\s*[^\p{Letter}\p{Number}\s]{1,3}\s*$/u.test(first.textContent)) first.remove();
    }
    for (const rail of document.querySelectorAll('.rail > nav:not(#section-jump)')) {
      rail.classList.add('hub-side-menu');
      for (const heading of rail.querySelectorAll('.rail-group-label')) {
        const key = railLabels[heading.id] || 'map';
        heading.dataset.navArt = key;
        useSideArt(heading.querySelector('a') || heading, key);
      }
      for (const control of rail.querySelectorAll('a,button,summary')) {
        if (control.classList.contains('hub-side-item') || control.closest('#section-jump')) continue;
        clearLegacyGlyph(control);
        const route = controlRoute(control);
        const tone = toneFor(route);
        if (tone) control.dataset.navTone = tone;
        useSideArt(control, artFor(route, 'map'));
      }
      const syncCurrent = () => {
        for (const button of rail.querySelectorAll('button[data-view]')) {
          if (button.classList.contains('active')) button.setAttribute('aria-current', 'page');
          else button.removeAttribute('aria-current');
        }
      };
      syncCurrent();
      new MutationObserver(syncCurrent).observe(rail, {subtree:true, attributes:true, attributeFilter:['class']});
    }

    const directory = document.querySelector('.desk-directory');
    if (directory) {
      directory.classList.add('hub-side-directory');
      useSideArt(directory.querySelector('summary'), 'map');
      for (const heading of directory.querySelectorAll('[data-side-heading]')) useSideArt(heading, heading.dataset.sideHeading);
      for (const control of directory.querySelectorAll('a[data-desk-nav]')) useSideArt(control, artFor(controlRoute(control), 'map'));
    }

    for (const side of document.querySelectorAll('.mu-nav,.readside')) {
      const research = side.classList.contains('mu-nav');
      side.classList.add('hub-side-reading');
      useSideArt(side.querySelector('h2'), research ? 'book' : 'library');
      const localLinks = [...side.querySelectorAll('a[href^="#"]')];
      for (const link of side.querySelectorAll('a[href]')) {
        if (research) link.querySelector(':scope > span')?.setAttribute('aria-hidden', 'true');
        const fragment = link.hash.slice(1);
        const key = chapterArt[fragment] || (/bond/.test(fragment) ? 'bonds' : /shares|equity/.test(fragment) ? 'shares'
          : /privacy|account|consent/.test(fragment) ? 'lock' : /sources?|dates?|verif/.test(fragment) ? 'source'
            : /risk/.test(fragment) ? 'radar' : 'papers');
        useSideArt(link, link.getAttribute('href').startsWith('#') ? key : artFor(controlRoute(link), 'library'));
      }
      const syncChapter = () => {
        for (const link of localLinks) {
          if (link.hash === location.hash) link.setAttribute('aria-current', 'location');
          else link.removeAttribute('aria-current');
        }
      };
      syncChapter();
      window.addEventListener('hashchange', syncChapter);
    }

    for (const button of document.querySelectorAll('.atlas-sidebar #views button[data-view]')) {
      clearLegacyGlyph(button);
      useSideArt(button, blueprintViews[button.dataset.view] || 'blueprint');
    }
    for (const [selector, key] of [['.attention-panel .rail-heading h2', 'radar'], ['.series-panel .rail-heading h2', 'database']]) {
      const heading = document.querySelector('.monitor-rail ' + selector);
      if (heading) useSideArt(heading, key);
    }
  }
  decorateSideMenus();

  const old = archivePage ? null : document.querySelector('.bottom-nav');
  const workspaceDock = old?.hasAttribute('data-workspace-dock');
  const bar = old || document.createElement('nav');
  const more = old?.querySelector('button#more-btn') || document.createElement('button');
  bar.className = 'bottom-nav hub-primary'; bar.setAttribute('aria-label', 'Main sections');
  const scroll = document.createElement('div'); scroll.className = 'hub-primary-scroll';
  const primaryLinks = new Map();
  let openMenu;

  function closeMenu() {
    if (!openMenu) return;
    if (openMenu.panel.hasAttribute('popover')) openMenu.panel.hidePopover?.();
    openMenu.panel.hidden = true;
    openMenu.button.setAttribute('aria-expanded', 'false');
    openMenu = undefined;
  }

  function positionMenu() {
    if (!openMenu) return;
    const {group, panel} = openMenu;
    const anchor = group.getBoundingClientRect(), viewport = scroll.getBoundingClientRect();
    if (anchor.right <= viewport.left || anchor.left >= viewport.right) {
      closeMenu();
      return;
    }
    const docked = mobileDock.matches;
    panel.style.top = docked ? 'auto' : anchor.bottom + 'px';
    panel.style.bottom = docked ? window.innerHeight - anchor.top + 'px' : 'auto';
    panel.style.left = Math.max(8, Math.min(anchor.left, document.documentElement.clientWidth - panel.offsetWidth - 8)) + 'px';
  }

  sections.forEach(([name, href, art, tone], index) => {
    const mainLink = link(name, href);
    mainLink.classList.add('hub-primary-link');
    primaryLinks.set(name, mainLink);
    const links = subsections.get(name);
    if (!links?.length) {
      mainLink.dataset.navTone = tone;
      scroll.append(mainLink);
      return;
    }
    const group = document.createElement('div'); group.className = 'hub-primary-group';
    group.dataset.navTone = tone;
    group.dataset.navArt = mainLink.dataset.navArt;
    const button = document.createElement('button'); button.className = 'hub-primary-toggle';
    const panel = document.createElement('div'); panel.className = 'hub-primary-dropdown';
    panel.id = 'hub-primary-subsections-' + index;
    panel.hidden = true;
    panel.append(...links.map(([label, route, brandedIcon]) =>
      link(label, route, {art: artFor(route, art), tone: toneFor(route, tone), brandedIcon, toolMenu: name === 'Tools' || name === nvidiaGoldSection})));
    button.type = 'button';
    button.setAttribute('aria-label', name + ' subsections');
    button.setAttribute('aria-controls', panel.id);
    button.setAttribute('aria-expanded', 'false');
    group.append(mainLink, button, panel);
    scroll.append(group);

    let hoverTimer;
    function open(pinned) {
      clearTimeout(hoverTimer);
      if (openMenu?.group !== group) closeMenu();
      openMenu = {group, panel, button, pinned};
      panel.hidden = false;
      if (mobileDock.matches) {
        panel.setAttribute('popover', 'manual');
        panel.showPopover?.();
      } else {
        panel.removeAttribute('popover');
      }
      button.setAttribute('aria-expanded', 'true');
      positionMenu();
    }
    group.addEventListener('pointerenter', e => {
      clearTimeout(hoverTimer);
      if (e.pointerType !== 'mouse' || openMenu?.group === group || openMenu?.pinned || mobileDock.matches) return;
      hoverTimer = setTimeout(() => {
        if (!openMenu?.pinned && group.matches(':hover') && !document.querySelector('dialog[open]')) open(false);
      }, 145);
    });
    group.addEventListener('pointerleave', e => {
      clearTimeout(hoverTimer);
      if (e.pointerType !== 'mouse' || openMenu?.group !== group || openMenu.pinned) return;
      hoverTimer = setTimeout(() => {
        if (openMenu?.group === group && !openMenu.pinned && !panel.contains(document.activeElement)) closeMenu();
      }, 190);
    });
    button.addEventListener('click', () => {
      if (openMenu?.group === group && openMenu.pinned) closeMenu();
      else open(true);
    });
    group.addEventListener('keydown', event => {
      const sideways = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      if (sideways && !panel.contains(event.target)) {
        const entries = [...scroll.querySelectorAll('.hub-primary-link')];
        const k = entries.indexOf(mainLink) + (event.key === 'ArrowLeft' ? -1 : 1);
        event.preventDefault();
        entries[(k+entries.length)%entries.length].focus();
        return;
      }
      const launched = event.target === mainLink || event.target === button;
      if (!['ArrowDown','ArrowUp','Home','End'].includes(event.key) ||
          (launched && ['Home','End'].includes(event.key))) return;
      event.preventDefault();
      if (launched) open(true);
      const links = [...panel.querySelectorAll('a[href]')];
      const i = links.indexOf(event.target);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? links.length-1 :
        event.key === 'ArrowUp' ? (i > 0 ? i-1 : links.length-1) : (i+1)%links.length;
      links[next]?.focus();
    });
    group.addEventListener('focusout', e => {
      if (openMenu?.group === group && !group.contains(e.relatedTarget)) closeMenu();
    });
    group.addEventListener('click', e => {
      if (openMenu?.group === group && e.target.closest('a')) closeMenu();
    });
  });
  document.addEventListener('pointerdown', e => {
    if (openMenu && !openMenu.group.contains(e.target)) closeMenu();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !openMenu) return;
    const {panel, button} = openMenu;
    if (panel.contains(document.activeElement)) button.focus({preventScroll: true});
    closeMenu();
    e.preventDefault();
  });
  scroll.addEventListener('scroll', positionMenu, {passive: true});
  if (onDesk) root.classList.add('hub-desk-nav');

  function scrollPosition() {
    // Clamp Safari's overscroll so a bounce does not count as a reversal.
    const limit = Math.max(0, root.scrollHeight - root.clientHeight);
    return Math.min(limit, Math.max(0, window.scrollY));
  }

  const scrollThreshold = 8;
  let lastY = scrollPosition();
  let lowestY = lastY, highestY = lastY;
  let previousScrollTime = -Infinity;
  let upwardScrolls = 0;
  let countedThisScroll = false;
  let navigationHidden = false;

  function endScroll() {
    countedThisScroll = false;
    lowestY = highestY = lastY;
  }

  function setNavigationHidden(hidden) {
    // A long history page can keep the phone dock visible while tables and charts reposition.
    if (hidden && mobileDock.matches && document.body.hasAttribute('data-hub-mobile-pinned')) return;
    if (navigationHidden === hidden) return;
    navigationHidden = hidden;
    upwardScrolls = 0;
    if (hidden) closeMenu();
    root.classList.toggle('hub-primary-hidden', hidden);
  }

  function showNavigation() {
    setNavigationHidden(false);
    lastY = scrollPosition();
    endScroll();
  }

  function updateScrollDirection(event) {
    const y = scrollPosition();
    if (y === lastY) return;
    if (initialArchiveHash || automaticSectionJump) {
      lastY = y;
      endScroll();
      return;
    }
    // Track one upward movement per gesture, including its momentum.
    if (!('onscrollend' in document) && event.timeStamp - previousScrollTime > 140) endScroll();
    previousScrollTime = event.timeStamp;
    lastY = y;
    if (y === 0) showNavigation();
    else if (y - lowestY >= scrollThreshold) {
      upwardScrolls = 0;
      endScroll();
      if (!bar.querySelector(':focus-visible')) setNavigationHidden(true);
    } else if (navigationHidden && !countedThisScroll && highestY - y >= scrollThreshold) {
      countedThisScroll = true;
      if (++upwardScrolls === 2) showNavigation();
    }
    lowestY = Math.min(lowestY, y);
    highestY = Math.max(highestY, y);
    positionMenu();
  }

  // A fragment can scroll the document as a chart, table or preview becomes
  // ready. Keep Quick Access available until the reader actually scrolls.
  let automaticSectionJump = Boolean(!archivePage && location.hash && (
    document.querySelector('script[src*="ui-version.js"]') ||
    (pagePath==='carry-trade.html' && ['#funding-check','#funding-results'].includes(location.hash))
  ));
  if (automaticSectionJump) {
    const cancel = new AbortController();
    const resume = () => { automaticSectionJump = false; cancel.abort(); };
    for (const name of ['wheel','touchmove','keydown','pointerdown']) {
      window.addEventListener(name, resume, {once:true,passive:true,signal:cancel.signal});
    }
  }
  let initialArchiveHash = archivePage ? location.hash : '';
  if (initialArchiveHash) {
    const cancelInitialArchiveScroll = () => { initialArchiveHash = ''; };
    for (const type of ['wheel', 'pointerdown', 'touchstart', 'keydown']) {
      window.addEventListener(type, cancelInitialArchiveScroll, {once: true, passive: true});
    }
    const alignInitialAnchor = () => requestAnimationFrame(() => {
      const hash = initialArchiveHash;
      initialArchiveHash = '';
      if (!hash || hash !== location.hash) return;
      let id;
      try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
      const anchor = document.getElementById(id);
      if (anchor) anchor.scrollIntoView({block: 'start', behavior: 'instant'});
      showNavigation();
    });
    if (document.readyState === 'complete') alignInitialAnchor();
    else window.addEventListener('load', alignInitialAnchor, {once: true});
  }
  window.addEventListener('scroll', updateScrollDirection, {passive: true});
  document.addEventListener('scrollend', endScroll);
  window.addEventListener('touchstart', endScroll, {passive: true});
  window.addEventListener('wheel', event => {
    const distance = Math.abs(event.deltaY);
    if (event.ctrlKey || distance <= Math.abs(event.deltaX)) return;
    // Two mouse wheel detents can arrive before the browser emits scrollend.
    if (event.deltaMode !== 0 || (distance >= 100 && distance % 100 === 0)) endScroll();
  }, {passive: true});
  window.addEventListener('hashchange', showNavigation);
  window.addEventListener('hub-desk-route', showNavigation);
  window.addEventListener('hub-v4-route', () => requestAnimationFrame(showNavigation));
  window.addEventListener('pageshow', event => { if (event.persisted) showNavigation(); });
  mobileDock.addEventListener('change', () => { closeMenu(); showNavigation(); });
  bar.addEventListener('focusin', event => {
    if (event.target.matches(':focus-visible')) showNavigation();
  });
  more.type = 'button'; more.classList.add('hub-primary-more'); more.textContent = 'Jump to';
  addIcon(more, 'jump');
  more.setAttribute('aria-haspopup', 'dialog');
  let menu = document.querySelector('dialog#more:has(.more-grid)');
  if (!menu) {
    menu = document.createElement('dialog'); menu.id = 'hub-sections';
    menu.innerHTML = '<div class="dialog-head"><h2 id="hub-sections-title">Explore Market Intel</h2><button type="button" aria-label="Close menu">×</button></div><div class="more-grid"></div>';
    menu.setAttribute('aria-labelledby', 'hub-sections-title'); document.body.append(menu);
    menu.querySelector('button').addEventListener('click', () => menu.close());
    more.addEventListener('click', () => menu.showModal());
  }
  more.setAttribute('aria-controls', menu.id);
  menu.classList.add('hub-sections-menu');
  const menuHeading = menu.querySelector('.dialog-head h2');
  if (menuHeading) addIcon(menuHeading, 'jump');
  const main = document.createElement('div'); main.className = 'hub-menu-main';
  sections.forEach(([name, href, art, tone]) => main.append(link(name, href, {tone})));
  const grid = menu.querySelector('.more-grid');
  const destinations = document.createDocumentFragment();
  destinations.append(main);
  moreLinks.forEach(([title, links, tone, art]) => {
    const group = document.createElement('section');
    group.className = 'hub-menu-group';
    group.dataset.navTone = tone;
    const heading = document.createElement('h3');
    heading.className = 'more-group-title';
    heading.textContent = title;
    addIcon(heading, art);
    const items = document.createElement('div');
    items.className = 'hub-menu-items';
    items.append(...links.map(([name, href, brandedIcon]) =>
      link(name, href, {art: artFor(href, art), tone: toneFor(href, tone), brandedIcon, toolMenu: title === 'Tools' || title === nvidiaGoldSection})));
    group.append(heading, items);
    destinations.append(group);
  });
  if (old) {
    const label = document.createElement('h3');
    label.className = 'more-group-title';
    label.textContent = 'Full workspace shortcuts';
    addIcon(label, 'pivot');
    destinations.append(label);
  }
  grid.prepend(destinations);
  function decorateJumpShortcuts() {
    for (const control of grid.querySelectorAll(':scope > a, :scope > button')) {
      const route = controlRoute(control);
      control.dataset.navTone = toneFor(route, 'blue');
      addIcon(control, control.matches('[data-site-settings-open], [data-display-open], #display-settings-open') ? 'settings' : artFor(route));
    }
  }
  decorateJumpShortcuts();
  new MutationObserver(decorateJumpShortcuts).observe(grid, {childList:true});
  for (const control of document.querySelectorAll('.dashboard-links > a:not(.history-featured), .tool-links > a.tool-link')) {
    const route = onDesk && control.id && destinationArt['desk.html#' + control.id]
      ? 'desk.html#' + control.id : controlRoute(control);
    const tone = toneFor(route);
    if (tone) control.dataset.navTone = tone;
    const label = control.matches('.tool-link') ? control.querySelector('strong') || control : control;
    addIcon(label, artFor(route, control.closest('.dashboard-links') ? 'report' : 'map'));
  }
  const sectionTabs = document.querySelector('.top-subsections');
  if (sectionTabs) {
    function decorateSubsections() {
      if (sectionTabs.classList.contains('history-menu-toolbar')) return;
      for (const tab of sectionTabs.querySelectorAll(':scope > [data-tab]')) {
        addIcon(tab, destinationArt['v4.html#master/' + tab.dataset.tab] || 'pivot');
      }
    }
    decorateSubsections();
    new MutationObserver(decorateSubsections).observe(sectionTabs, {childList:true});
  }
  const reportTabArt = {0: 'pivot', 10: 'chart', 11: 'bonds', 12: 'fx', 13: 'notebook', 14: 'database'};
  for (const tab of document.querySelectorAll('.report-tabs > [role=tab]')) {
    addIcon(tab, tab.id === 'compareTab' ? 'compare' : reportTabArt[tab.dataset.page] || 'chart');
  }
  for (const tab of document.querySelectorAll('.record-tabs > [role=tab]')) {
    addIcon(tab, tab.id === 'native-tab' ? 'database' : 'chart');
  }
  menu.addEventListener('click', e => { if (e.target.closest('a[href]')) menu.close(); });
  menu.addEventListener('close', () => more.focus({preventScroll: true}));
  const back = document.createElement('a');
  back.className = 'hub-last-section';
  back.setAttribute('aria-label', 'Back to Last Section');
  back.textContent = 'Back';
  back.title = 'Back to Last Section';

  const returnKey = 'mih-section-return';
  const sectionHistoryKey = 'mih-section-history';
  const contentPath = new URL('../market-intelligence-content/', base).pathname;
  const cataloguePath = new URL('market-understanding/', base).pathname;

  function archiveURL(url) {
    if (url.origin !== base.origin || !/(?:\/|\.html)$/i.test(url.pathname)) return false;
    const relative = url.pathname.slice(base.pathname.length);
    return url.pathname.startsWith(contentPath) ||
      (url.pathname.startsWith(base.pathname) &&
       /^(?:data|research|market-understanding)\//.test(relative) &&
       ![cataloguePath, cataloguePath + 'index.html'].includes(url.pathname));
  }

  function sectionURL(value) {
    if (!value) return null;
    try {
      const url = new URL(value, base);
      if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) ||
          !/(?:\/|\.html)$/i.test(url.pathname) || archiveURL(url)) return null;
      url.username = '';
      url.password = '';
      for (const key of [...url.searchParams.keys()]) {
        if (!['day', 'directory', 'research', 'view', 'tab', 'month'].includes(key)) url.searchParams.delete(key);
      }
      return url.href;
    } catch { return null; }
  }

  const referrer = sectionURL(document.referrer);
  const passedSection = archivePage && sectionURL(new URL(location.href).searchParams.get(returnKey));

  function priorSection() {
    const navigation = window.navigation;
    const entry = navigation?.currentEntry;
    return sectionURL(entry
      ? navigation.entries()[entry.index - 1]?.url
      : workspaceDock && window.history.state?.mihV4Previous);
  }

  function updateReturn() {
    let history;
    try { history = JSON.parse(sessionStorage.getItem(sectionHistoryKey)) || {}; }
    catch { history = {}; }
    const here = archivePage ? null : sectionURL(location.href);
    let current = sectionURL(history.current);
    let previous = sectionURL(history.previous);
    if (here && current !== here) {
      previous = current || (referrer !== here ? referrer : null);
      current = here;
      try { sessionStorage.setItem(sectionHistoryKey, JSON.stringify({current, previous})); }
      catch { /* The referrer and archive defaults still work. */ }
    }
    const fallback = /\/data\/watchlist\//.test(location.pathname) ? 'v4.html#watchlist'
      : /\/research\/calls\//.test(location.pathname) ? 'v4.html#calls'
      : location.pathname.includes('/read-ups/') ? 'v4.html#hourly'
      : archivePage || (onDesk && location.hash !== '#archive') ? 'desk.html#archive' : 'desk.html';
    const prior = workspaceDock ? priorSection() : null;
    back.href = new URL((archivePage ? passedSection || current || referrer : (prior !== here && prior) || previous) || fallback, base);
  }
  updateReturn();
  window.addEventListener('pageshow', updateReturn);
  window.addEventListener('hashchange', updateReturn);
  window.addEventListener('popstate', updateReturn);
  window.addEventListener('hub-desk-route', updateReturn);
  window.addEventListener('hub-v4-route', updateReturn);
  window.navigation?.addEventListener('currententrychange', updateReturn);

  back.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (priorSection() !== back.href) return;
    event.preventDefault();
    window.history.back();
  });

  function passSectionToNewTab(event) {
    const anchor = event.target.closest('a[href]');
    if (archivePage || !(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute('download')) return;
    if (anchor.target !== '_blank' && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.button !== 1) return;
    const url = new URL(anchor.href);
    const section = sectionURL(location.href);
    if (!section || !archiveURL(url)) return;
    url.searchParams.set(returnKey, section.slice(base.origin.length));
    const originalHref = anchor.getAttribute('href');
    anchor.href = url.href;
    // Keep the ordinary link canonical for later visits and copying.
    setTimeout(() => {
      if (anchor.href === url.href) anchor.setAttribute('href', originalHref);
    }, 0);
  }
  document.addEventListener('click', passSectionToNewTab, true);
  document.addEventListener('auxclick', passSectionToNewTab, true);
  bar.replaceChildren(back, scroll, more);
  // Group existing anchors without changing their URLs, icons or browser behavior.
  const navFamilies = [
    ['Workspace', ['Home', 'Quick Access', 'Tools']],
    ['Markets & securities', ['Markets', 'Shares', nvidiaGoldSection, 'BONDS LIVE']],
    ['Data & charts', ['Historical charts', 'FRED', 'Master Pivot']],
    ['Reading', ['News', 'My Blog']]
  ];
  const navCollator = new Intl.Collator('en', {numeric:true, sensitivity:'base'});
  const families = navFamilies.map(([title,names]) => {
    const heading = document.createElement('h3');
    heading.className = 'hub-menu-caption';
    heading.textContent = title;
    return {heading, members:names.map(name => {
      const primary = primaryLinks.get(name);
      const mainEntry = [...main.children].find(a => a.href === primary.href);
      return {name, primary:primary.closest('.hub-primary-group') || primary, mainEntry};
    })};
  });
  const labelOf = a => a.textContent.trim();
  function groupLabel(title, a) {
    const path = a.getAttribute('href').replace(base.href, '');
    const name = labelOf(a);
    const company = /^(?:aapl|alphabet|amzn|baba|msft|nvda|tsmc)-history\.html/.test(path);
    const pricing = /(?:si-beta2|si-surface|accumulator|\/sn-|history\/si|nvda-options|decumulator|nvda-accu)/.test(path);
    const metal = /(?:gld|xau|gold)/i.test(path + ' ' + name);
    if (title === nvidiaGoldSection) return metal ? 'Gold' : company ? 'Company charts' : 'NVIDIA pricing';
    if (title === 'Quick Access') {
      if (path === 'desk.html#my-reports' || path === 'desk.html#youtube') return 'Research';
      if (path === 'quick-access.html#recently-added' || path === borrowingCosts || path === singaporeFinance || path === creditSimulator) return 'Research';
      if (/^si-(?:beta2|surface)|^v4\.html#history\/si|accumulator-alpha/.test(path)) return 'SI & SN';
      if (pricing || /NVDA/i.test(name)) return 'NVIDIA';
      if (/^PDF|^Reduce PDF|Daily PDFs|^Review UI changes$/i.test(name)) return 'PDF tools';
      if (/Watchlist|bonds?|UST|[Yy]ields/.test(name)) return 'Watchlists & bonds';
      return 'Markets';
    }
    if (title === 'Tools') return /pdf/i.test(name) ? 'Documents' :
      /mortgage|bond|yield/i.test(name) ? 'Financing & fixed income' : 'Analysis';
    if (title === 'Shares') return company ? 'Company charts' : pricing ? 'Pricing' : 'Share tools';
    if (title === 'Historical charts') {
      if (company) return 'Company charts';
      if (pricing) return 'SI pricing';
      return /(?:yield|curves|fx|usd-sgd|xau|gold)/i.test(path) ? 'Rates, currencies & gold' : 'Markets & events';
    }
    if (title === 'FRED') return /^Fred-[123]/i.test(name) ? 'Event tools' : /^V[1-4]/.test(name) ? 'Research views' : 'Sources & history';
    if (title === 'BONDS LIVE') return /cashflow|selection|credit/i.test(name) ? 'Analysis' : 'Prices & yields';
    if (title === 'Stocks, bonds and pricing') return company ? 'Company charts' : pricing ? 'Pricing' :
      /bonds?|ust|yields|credit/i.test(name) ? 'Bonds' : 'Shares & screens';
    return '';
  }
  const orderedPanels = [];
  function indexPanel(title, panel) {
    if (!panel) return;
    const buckets = new Map();
    for (const anchor of panel.querySelectorAll(':scope > a:not([data-ui-version])')) {
      const label = groupLabel(title, anchor);
      if (!buckets.has(label)) {
        const heading = document.createElement('div');
        heading.className = 'hub-menu-caption';
        heading.textContent = label;
        buckets.set(label, {label,heading,links:[]});
      }
      buckets.get(label).links.push(anchor);
    }
    orderedPanels.push({panel,buckets});
  }
  for (const [name, primary] of primaryLinks) indexPanel(name, primary.parentElement.querySelector('.hub-primary-dropdown'));
  for (const group of grid.querySelectorAll('.hub-menu-group')) {
    indexPanel(labelOf(group.querySelector('.more-group-title')),group.querySelector('.hub-menu-items'));
  }
  function reorderNavigation() {
    const sorted = root.dataset.navOrder === 'alpha';
    for (const {heading, members} of families) {
      const ordered = [...members];
      if (sorted) ordered.sort((a,b)=>navCollator.compare(a.name,b.name));
      main.append(heading);
      ordered.forEach(({primary,mainEntry},index) => {
        primary.toggleAttribute('data-group-start', !index);
        scroll.append(primary);
        if (mainEntry) main.append(mainEntry);
      });
    }
    for (const {panel,buckets} of orderedPanels) {
      for (const {label,heading,links} of buckets.values()) {
        const items = [...links];
        if (sorted) items.sort((a,b)=>navCollator.compare(labelOf(a),labelOf(b)));
        if (label) panel.append(heading);
        panel.append(...items);
      }
    }
  }
  syncNavOrder = reorderNavigation;
  reorderNavigation();
  // Share V4's existing text and width settings. Never copy or replace its other preferences.
  const displayKey = 'market-hub-display-v4';
  const sideKey = 'market-hub-v4-sidebar';
  const sideChoices = ['left','right','hidden'];
  const widthChoices = ['compact','standard','wide'];
  const readingPage = !archivePage && document.querySelector('body > main, .shell > main');
  const isWorkspace = !!document.querySelector('body > aside.rail');
  const advanced = () => document.querySelector('#display-settings-open, [data-site-settings-open]');
  let volatile = false;
  function readDisplay() {
    try {
      const data = JSON.parse(localStorage.getItem(displayKey) || localStorage.getItem('market-hub-display-v1') || '{}');
      if (data && typeof data === 'object' && !Array.isArray(data)) return data;
    } catch { volatile = true; }
    return {};
  }
  function readSide() {
    try { return localStorage.getItem(sideKey); } catch { volatile = true; return null; }
  }
  const initial = readDisplay();
  const initialSide = readSide();
  let side = sideChoices.includes(initialSide) ? initialSide : 'left';
  let width = widthChoices.includes(initial.width) ? initial.width : 'wide';
  let scale = typeof initial.scale === 'number' ? Math.min(200, Math.max(70, Math.round(initial.scale*20)*5)) : 100;
  let resetRail, layoutFrame;
  const notifyLayout = () => {
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(() => {
      window.MarketLayout?.update();
      window.dispatchEvent(new Event('resize'));
    });
  };
  function applyReading() {
    root.dataset.hubSide = side;
    root.dataset.hubWidth = width;
    if (readingPage && !isWorkspace && !window.MarketDisplay) {
      readingPage.classList.add('hub-reading-page');
      readingPage.style.setProperty('--hub-reading-scale', String(scale/100));
    }
    for (const b of optionsDialog.querySelectorAll('[data-reading]')) {
      b.setAttribute('aria-pressed', String(b.dataset.value === (b.dataset.reading === 'side' ? side : width)));
    }
    optionsDialog.querySelector('output').textContent = scale+'%';
    optionsDialog.querySelector('[data-step="-5"]').disabled = scale <= 70;
    optionsDialog.querySelector('[data-step="5"]').disabled = scale >= 200;
    optionsDialog.querySelector('[role=status]').textContent = volatile
      ? 'Storage unavailable. Changes apply on this page.'
      : 'Saved in this browser. On phones, use Menu to open the sidebar.';
  }
  function updateReading() {
    const patch = {scale:scale/100, width};
    if (window.MarketDisplay?.setReading) {
      if (!window.MarketDisplay.setReading(patch)) volatile = true;
    } else {
      const current = readDisplay();
      if (!volatile) {
        try { localStorage.setItem(displayKey, JSON.stringify({...current,...patch})); }
        catch { volatile = true; }
      }
    }
    applyReading();
    notifyLayout();
  }
  function moveSidebar(value) {
    side = value;
    try { localStorage.setItem(sideKey,side); } catch { volatile=true; }
    applyReading();
    notifyLayout();
  }
  const navSettings = document.createElement('button');
  navSettings.className = 'hub-nav-settings';
  navSettings.type = 'button';
  navSettings.title = 'Settings';
  navSettings.setAttribute('aria-label',navSettings.title);
  navSettings.setAttribute('aria-haspopup','dialog');
  navSettings.setAttribute('aria-controls','hub-nav-options');
  const settingsLabel = document.createElement('span');
  settingsLabel.textContent = 'Settings';
  navSettings.append(navigationIcon('settings'),settingsLabel);
  const optionsDialog = document.createElement('dialog');
  optionsDialog.id = 'hub-nav-options';
  optionsDialog.setAttribute('aria-labelledby','hub-nav-options-title');
  function choices(name,title,values) {
    return '<fieldset><legend>'+title+'</legend><div class="hub-choice-row">' +
      values.map(v=>'<button type="button" data-reading="'+name+'" data-value="'+v+'">'+v[0].toUpperCase()+v.slice(1)+'</button>').join('') +
      '</div></fieldset>';
  }
  optionsDialog.innerHTML = '<div class="dialog-head"><h2 id="hub-nav-options-title">Settings</h2>' +
    '<button type="button" data-finish aria-label="Close settings" autofocus>×</button></div>' +
    '<fieldset><legend>Text size</legend><div class="hub-choice-row">' +
    '<button type="button" data-step="-5" aria-label="Smaller text">A−</button><output aria-live="polite"></output>' +
    '<button type="button" data-step="5" aria-label="Larger text">A+</button></div></fieldset>' +
    choices('width','Page width',widthChoices) + choices('side','V4 sidebar',sideChoices) +
    '<p role="status"></p><details><summary>Navigation options</summary></details>' +
    '<button type="button" data-advanced hidden>More display and site tools</button>' +
    '<div class="hub-nav-choices"><button type="button" data-restore>Reset</button><button type="button" data-finish>Done</button></div>';
  document.body.append(optionsDialog);
  window.HubNavigationStyle.mountSettings(optionsDialog);
  optionsDialog.querySelector('details').append(optionsDialog.querySelector('.hub-navigation-preferences'));
  const extra = optionsDialog.querySelector('[data-advanced]');
  navSettings.addEventListener('click', () => {
    closeMenu();
    const current=window.MarketDisplay?.reading?.();
    if (current) { scale=Math.round(current.scale*100); width=current.width; }
    applyReading();
    extra.hidden = !advanced();
    optionsDialog.showModal();
    optionsDialog.scrollTop = 0;
  });
  extra.addEventListener('click', () => {
    const trigger = advanced();
    if (!trigger) return;
    optionsDialog.close();
    trigger.click();
    document.querySelector('#display-settings[open], #hub-site-settings[open]')?.addEventListener('close',
      ()=>navSettings.focus({preventScroll:true}),{once:true});
  });
  optionsDialog.addEventListener('close',()=>{
    if (!document.querySelector('dialog[open]')) navSettings.focus({preventScroll:true});
  });
  optionsDialog.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-finish')) optionsDialog.close();
    else if (b.dataset.step) {
      scale = Math.max(70,Math.min(200,scale+Number(b.dataset.step)));
      updateReading();
      if (b.disabled) optionsDialog.querySelector('[data-step]:enabled').focus();
    } else if (b.dataset.reading === 'width') {
      width = b.dataset.value;
      updateReading();
    } else if (b.dataset.reading === 'side') moveSidebar(b.dataset.value);
    else if (b.hasAttribute('data-restore')) {
      for (const preference of preferences) savePreference(preference, preference.options[0]);
      resetRail?.();
      moveSidebar('left');
      width = 'wide';
      scale = 100;
      updateReading();
    }
  });
  window.addEventListener('storage', event=>{
    if (event.key === sideKey || event.key === null) {
      side = sideChoices.includes(event.newValue) ? event.newValue : 'left';
      applyReading(); notifyLayout();
    }
    if (event.key === displayKey || event.key === null) {
      const next=readDisplay();
      scale=typeof next.scale==='number'? Math.max(70,Math.min(200,Math.round(next.scale*20)*5)):100;
      width=widthChoices.includes(next.width)?next.width:'wide';
      window.MarketDisplay?.setReading?.({scale:scale/100,width},false);
      applyReading(); notifyLayout();
    }
  });
  window.addEventListener('market-display-change',()=>{
    const current=window.MarketDisplay?.reading?.();
    if (current) { width=current.width; scale=Math.round(current.scale*100); applyReading(); }
  });
  applyReading();
  bar.append(navSettings);
  const searchBar = document.createElement('div');
  searchBar.className = 'hub-menu-search';
  const findLink = document.createElement('input');
  findLink.type = 'search';
  findLink.placeholder = 'Find a page or tool';
  findLink.setAttribute('aria-label','Find a page or tool');
  const tally = document.createElement('span');
  tally.setAttribute('role','status');
  searchBar.append(findLink,tally);
  grid.before(searchBar);
  function searchDestinations() {
    const words = findLink.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const visible = new Set();
    for (const a of grid.querySelectorAll('a[href],button[data-view]')) {
      const group = a.closest('.hub-menu-group');
      const match = [a.textContent,a.getAttribute('aria-label'),group?.querySelector('h3')?.textContent,
        (a.hasAttribute('data-ui-version') ? '' : a.getAttribute('href')?.replace(base.href,'')),a.dataset.view].join(' ').toLowerCase();
      const key = a.href || a.dataset.view;
      const hide = words.length && (visible.has(key) || !words.every(t=>match.includes(t)));
      a.toggleAttribute('data-search-hidden', Boolean(hide));
      if (!hide) visible.add(key);
    }
    for (const group of grid.querySelectorAll('.hub-menu-group,.hub-menu-main')) {
      group.toggleAttribute('data-search-hidden',!group.querySelector('a:not([data-search-hidden])'));
    }
    for (const label of grid.querySelectorAll('.hub-menu-caption,.more-grid > .more-group-title')) {
      let next = label.nextElementSibling;
      while (next && !next.matches('.hub-menu-caption,.more-group-title') && next.hasAttribute('data-search-hidden')) {
        next = next.nextElementSibling;
      }
      label.toggleAttribute('data-search-hidden',Boolean(words.length && (!next || next.matches('.hub-menu-caption,.more-group-title'))));
    }
    tally.textContent = !words.length ? '' : !visible.size ? 'No matches' : visible.size+' '+(visible.size===1?'match':'matches');
  }
  findLink.addEventListener('input',searchDestinations);
  findLink.addEventListener('keydown',e=>{
    if (e.key !== 'Enter' && e.key !== 'ArrowDown') return;
    const choice = grid.querySelector('a[href]:not([data-search-hidden]),button[data-view]:not([data-search-hidden])');
    if (!choice) return;
    e.preventDefault();
    if (e.key === 'Enter' && findLink.value.trim()) choice.click();
    else choice.focus();
  });
  menu.addEventListener('close',()=>{findLink.value='';searchDestinations();menu.scrollTop=0;});
  more.addEventListener('click',()=>requestAnimationFrame(()=>{
    if (menu.open && !mobileDock.matches) findLink.focus({preventScroll:true});
  }));

  const skip = document.querySelector('body > .skip, body > .skip-link');
  if (skip) skip.after(bar);
  else document.body.prepend(bar);
  if (archivePage) {
    const spacer = document.createElement('div');
    spacer.className = 'hub-archive-spacer';
    spacer.setAttribute('aria-hidden', 'true');
    bar.after(spacer);
  }
  document.documentElement.classList.add('hub-primary-ready');
  function installCollapsibleMenu() {
    const rail = document.querySelector('aside.rail:has(.hub-side-menu)');
    const directory = document.querySelector('.desk-directory.hub-side-directory');
    const panel = rail || directory?.querySelector(':scope > div');
    if (!panel || typeof HTMLDialogElement === 'undefined') return;
    const parent = panel.parentNode;
    const placeholder = document.createComment('Side menu location');
    parent.insertBefore(placeholder, panel);
    if (rail) {
      root.classList.add('hub-has-workspace-rail');
      rail.id ||= 'hub-workspace-rail';
      const collapse = document.createElement('button');
      collapse.type = 'button';
      collapse.className = 'hub-rail-collapse';
      collapse.setAttribute('data-no-translate', '');
      collapse.setAttribute('aria-controls', rail.id);
      collapse.setAttribute('aria-label', 'Icon-only side menu');
      rail.prepend(collapse);
      const preference = 'market-hub-side-menu';
      let collapsed = false;
      try { collapsed = localStorage.getItem(preference) === 'collapsed'; } catch {}
      for (const item of rail.querySelectorAll('.hub-side-item')) {
        const label = item.textContent.replace(/\s+/g, ' ').trim();
        if (item.matches('a,button,summary')) item.title ||= label;
        for (const child of [...item.childNodes]) {
          if (child.nodeType !== Node.TEXT_NODE || !child.textContent.trim()) continue;
          const text = document.createElement('span');
          text.className = 'hub-rail-label';
          text.textContent = child.textContent;
          child.replaceWith(text);
        }
      }
      function updateCollapse() {
        root.classList.toggle('hub-rail-collapsed', collapsed);
        const label = collapsed ? 'Expand side menu' : 'Collapse side menu';
        collapse.replaceChildren(navigationIcon(collapsed ? 'rail-expand' : 'rail-collapse'));
        collapse.title = label;
        collapse.setAttribute('aria-label',label);
        collapse.setAttribute('aria-pressed', String(collapsed));
        if (!collapsed) collapse.append(document.createTextNode('Collapse menu'));
      }
      resetRail = () => {
        collapsed = false;
        updateCollapse();
        try { localStorage.removeItem(preference); } catch { volatile = true; }
      };
      new ResizeObserver(() => {
        if (!mobileDock.matches && rail.offsetWidth) {
          root.style.setProperty('--hub-rail-width',rail.offsetWidth+'px');
          notifyLayout();
        }
      }).observe(rail);
      updateCollapse();
      collapse.addEventListener('click', () => {
        collapsed = !collapsed;
        updateCollapse();
        try { localStorage.setItem(preference, collapsed ? 'collapsed' : 'expanded'); } catch {}
      });
    }

    const opener = document.createElement('button');
    opener.type = 'button';
    opener.className = 'hub-mobile-menu';
    opener.setAttribute('data-no-translate', '');
    opener.dataset.navArt = 'map';
    opener.setAttribute('aria-haspopup', 'dialog');
    opener.setAttribute('aria-controls', 'hub-side-drawer');
    opener.setAttribute('aria-expanded', 'false');
    opener.append(navigationIcon('menu-drawer'), document.createTextNode('Menu'));
    if (directory) {
      root.classList.add('hub-desk-has-drawer');
      directory.before(opener);
    } else bar.prepend(opener);
    const drawer = document.createElement('dialog');
    drawer.id = 'hub-side-drawer';
    drawer.className = 'hub-side-drawer';
    drawer.setAttribute('aria-labelledby', 'hub-side-drawer-title');
    drawer.innerHTML = '<header data-no-translate><h2 id="hub-side-drawer-title">Menu</h2><button type="button" aria-label="Close menu" autofocus>Close</button></header>';
    document.body.append(drawer);
    if (directory) drawer.classList.add('hub-drawer-directory');
    const close = () => drawer.close();
    opener.addEventListener('click', () => {
      if (!mobileDock.matches || drawer.open) return;
      opener.focus({preventScroll: true});
      if (directory) directory.open = false;
      drawer.append(panel);
      drawer.showModal();
      opener.setAttribute('aria-expanded', 'true');
    });
    drawer.querySelector('button').addEventListener('click', close);
    drawer.addEventListener('click', event => {
      if (event.target === drawer || event.target.closest('a[href],button[data-view]')) close();
    });
    drawer.addEventListener('close', () => {
      placeholder.after(panel);
      opener.setAttribute('aria-expanded', 'false');
      if (mobileDock.matches) opener.focus({preventScroll:true});
    });
    mobileDock.addEventListener('change', () => {
      if (!mobileDock.matches && drawer.open) close();
    });
  }
  installCollapsibleMenu();
  if (document.querySelector('#featured-cards,[data-feed-cards],#dashboard-report-cards,script[src*="hourly-news.js"]')) {
    const artwork = document.createElement('script');
    artwork.src = new URL('card-artwork.js?v=rotation1', base);
    document.head.append(artwork);
  }
  const workspaceToolbar = document.querySelector('.topbar');
  function active() {
    const relative = pagePath;
    const route = location.hash || '#overview';
    const deskMode = onDesk ? document.querySelector('.modebar [aria-selected=true]')?.dataset.mode : null;
    const onWorkspace = relative === 'v4.html';
    const shares = ['stocks-beta.html', 'stocks-beta2.html', 'stocks-beta3.html', 'bos-monthly.html', 'si-beta2.html', siSurface[1], 'alphabet-history.html', 'msft-history.html', 'baba-history.html', 'amzn-history.html', 'aapl-history.html'].includes(relative)
      || (onWorkspace && route === '#history/si');
    const nvidiaGold = nvidiaGoldLinks.some(([, href]) => href === relative) || relative + route === nvidiaGoldRoute;
    const tools = relative.startsWith('tools/') || (onWorkspace && route === '#tools');
    const key = archivePage ? (/\/(?:watchlist|calls|read-ups)\//.test(location.pathname) ? 'News' : 'My Blog')
      : ['quick-access.html', 'data-depository.html', 'carry-trade.html', 'ui-review.html', 'daily-pdfs.html', 'global-macro.html', 'cross-asset-returns.html', equityVolatility[1], 'my-calls.html', 'nvda-accu-logs.html', 'nvda-peer-charts.html'].includes(relative) ? 'Quick Access'
      : nvidiaGold ? nvidiaGoldSection : tools ? 'Tools' : shares ? 'Shares'
      : relative.startsWith('fred/') || /^(?:historical-fred|fred-[123]|fred-feed)\.html$/.test(relative) ? 'FRED' : relative.startsWith('market-understanding/') ? 'My Blog'
      : ['bonds-beta.html','ust-sweet-spot.html','bond-cashflow.html','bond-ipo.html'].includes(relative) || (onWorkspace && ['#credit', '#ust'].includes(route)) ? 'BONDS LIVE'
      : /#master(?:\/|$)/.test(location.hash) ? 'Master Pivot' : /#history(?:\/|$)/.test(location.hash) || historicalRoute.test(relative) ? 'Historical charts'
      : onWorkspace && (route === '#hourly' || newsLinks.some(([, href]) => href === 'v4.html' + route)) ? 'News'
      : deskMode === 'my-reports' ? 'My Blog' : deskMode === 'markets' ? 'Markets' : deskMode === 'full-history' ? 'Historical charts' : onDesk || relative === '' ? 'Home' : '';
    if (onWorkspace && workspaceToolbar) workspaceToolbar.dataset.navTone = toneFor(relative + route, 'blue');
    primaryLinks.forEach((a, name) => {
      if (name === key) {
        a.setAttribute('aria-current', 'page');
        const item = a.parentElement === scroll ? a : a.parentElement;
        const bounds = item.getBoundingClientRect(), viewport = scroll.getBoundingClientRect();
        if (bounds.left < viewport.left) scroll.scrollLeft += bounds.left - viewport.left;
        else if (bounds.right > viewport.right) scroll.scrollLeft += bounds.right - viewport.right;
      }
      else a.removeAttribute('aria-current');
    });
    positionMenu();
  }
  new ResizeObserver(() => {
    root.style.setProperty('--hub-primary-size', bar.getBoundingClientRect().height + 'px');
    positionMenu();
  }).observe(bar);
  if (onDesk) new MutationObserver(active).observe(document.querySelector('.modebar'), {
    subtree: true, attributes: true, attributeFilter: ['aria-selected']
  });
  window.addEventListener('hashchange', active);
  window.addEventListener('hub-v4-route', active);
  window.addEventListener('resize', active);
  requestAnimationFrame(active);

  const page = pagePath.replace(/^(fred|market-understanding|colour-templates-v3)\/index\.html$/, '$1/');
  const standalone = /^(?:stocks-beta[23]?|nvda-history|alphabet-history|msft-history|baba-history|si-beta2|bos-monthly|bonds-beta|bond-cashflow|bond-ipo|saved-securities|historical-fred|fred-[123]|fred-feed|cross-market-history(?:-beta2)?|archive|research-editions|search|tag-map|colour-reference|external-sources|desk|v4)\.html$/;
  if (standalone.test(page) || page.startsWith('fred/') || page.startsWith('tools/') ||
      page === 'market-understanding/' || page === 'colour-templates-v3/') {
    const content = page === 'v4.html' ? document.getElementById('view')
      : page === 'desk.html' ? document.getElementById('main') : document.body;
    if (content) import(new URL('workspace-icons.js?v=3', base).href).then(({mountWorkspaceIcons}) => {
      mountWorkspaceIcons({root: content, page, destinationArt, chapterArt, controlRoute, navigationIcon: destinationPicture});
    });
  }
})();
