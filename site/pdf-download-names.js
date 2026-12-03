/* Shared names for Market Intel PDF downloads and print dialogs. */
(() => {
  'use strict';
  if (globalThis.MarketIntelPdfNames) return;

  const separator = ' - ';
  const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Singapore', day: '2-digit', month: 'short', year: '2-digit',
    hour12: true, hour: 'numeric', minute: '2-digit'
  });
  const editionClock = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', day: '2-digit', month: 'short', year: '2-digit'
  });
  const datePattern = /\d{4}-\d{2}-\d{2}/;
  const sites = /^\/market-intelligence-(?:hub|content)\//;
  const encoder = new TextEncoder();

  function clean(value) {
    return String(value ?? '').normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, ' ')
      .replace(/\s+/g, ' ').trim().replace(/^[. ]+|[. ]+$/g, '');
  }

  function editionLabel(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
    const date = new Date(value + 'T00:00:00Z');
    if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value) return '';
    const parts = Object.fromEntries(editionClock.formatToParts(date).map(({type, value}) => [type, value]));
    return [parts.day, parts.month.slice(0, 3), parts.year].join('-');
  }

  function filename({section, subsection, type, title, detail, edition, editionType = 'Edition'}, at = new Date()) {
    const {day, month, year, hour, minute, dayPeriod} = Object.fromEntries(
      clock.formatToParts(at).map(({type, value}) => [type, value])
    );
    const stampDate = [day, month, year].join('-');
    const stampTime = hour + '.' + minute + ' ' + dayPeriod.toLowerCase() + ' SGT';
    const publication = editionLabel(edition);
    const prefix = [section, subsection, type].map(clean).filter(Boolean).join(separator);
    const suffix = [clean(detail), publication && clean(editionType) + ' ' + publication, stampDate, stampTime]
      .filter(Boolean).join(separator);
    const subject = clean(String(title ?? '').replace(/(?:\.pdf)+$/i, '')) || 'Document';
    // Keep the timestamp and selected terms intact when a long title needs trimming.
    const budget = 240 - encoder.encode([prefix, '', suffix].join(separator) + '.pdf').length;
    let shortTitle = '';
    let bytes = 0;
    for (const character of subject) {
      bytes += encoder.encode(character).length;
      if (bytes > budget) break;
      shortTitle += character;
    }
    return [prefix, shortTitle.trim(), suffix].filter(Boolean).join(separator) + '.pdf';
  }

  const companyCodes = {
    nvda: 'NVDA', nvidia: 'NVDA', aapl: 'AAPL', apple: 'AAPL', msft: 'MSFT', microsoft: 'MSFT',
    alphabet: 'GOOGL', baba: 'BABA', alibaba: 'BABA', tsm: 'TSM', tsmc: 'TSM', amzn: 'AMZN', amazon: 'AMZN'
  };

  function category(path) {
    const slug = path.toLowerCase();
    const equity = slug.match(/(?:^|[/-])(nvda|nvidia|aapl|apple|msft|microsoft|alphabet|baba|alibaba|tsm|tsmc|amzn|amazon)(?=[/.-]|$)/);
    if (slug.includes('accumulator')) return {section:'Tools', subsection:'Accumulators', type:'Simulator'};
    if (slug.includes('pdf-merge')) return {section:'Tools', subsection:'PDF Merge', type:'Utility'};
    if (slug.includes('bond-cashflow')) return {section:'Bonds', subsection:'Cashflow', type:'Simulator'};
    if (slug.includes('si-beta2') || slug.includes('structured-investment')) {
      return {section:'Tools', subsection:'Structured Investments', type:'Simulator'};
    }
    if (slug.startsWith('tools/')) return {section:'Tools', subsection:slug.includes('cpf') ? 'CPF' : 'Calculators', type:'Simulator'};
    if (slug.includes('colour-templates')) return {section:'Site', subsection:'Colour Standards', type:'Guide'};
    if (slug.includes('daily-market') || slug.includes('desk.html')) return {section:'Markets', subsection:'Daily Desk', type:'Dashboard'};
    if (slug.includes('watchlist')) return {section:'News', subsection:'Watchlist', type:'Briefing'};
    if (slug.includes('/calls/')) return {section:'News', subsection:'Calls', type:'Research'};
    if (slug.includes('us-earnings')) return {section:'News', subsection:'US Earnings', type:'Research'};
    if (slug.includes('hdb-bond') || slug.includes('bond-ipo')) return {section:'Bonds', subsection:'IPO Bonds', type:'Research'};
    if (/(?:bonds?|creditworthiness|credit|rates-wayne)/.test(slug)) return {section:'Bonds', subsection:'Credit and Rates', type:'Research'};
    if (equity) return {section:'Shares', subsection:companyCodes[equity[1]], type:/-history(?:-snapshot-[\d-]+)?\.html$/.test(slug) ? 'Dashboard' : 'Research'};
    if (slug.startsWith('sg-stats/')) return {section:'FRED', subsection:'Singapore Statistics', type:'Dashboard'};
    if (/^(?:fred\/|fred-|historical-fred)/.test(slug)) return {section:'FRED', subsection:'Economic Data', type:'Dashboard'};
    if (/cross-market-history|xau-history|usd-sgd-history/.test(slug)) return {section:'Historical Charts', subsection:slug.includes('xau') ? 'Gold' : slug.includes('usd-sgd') ? 'FX' : 'Cross-Market', type:'Dashboard'};
    const subsection = /cpf/.test(slug) ? 'CPF' :
      /gold|xau/.test(slug) ? 'Gold' :
      /why-hold-usd|\bfx\b|currency/.test(slug) ? 'FX' :
      /\bmas\b|\bsnb\b|\bpolicy\b|central-bank/.test(slug) ? 'Central Banks' :
      /\bai\b|anthropic/.test(slug) ? 'AI and Technology' :
      /wealth|diversif/.test(slug) ? 'Portfolio Strategy' : 'Research';
    return {section:'My Blog', subsection, type:slug.startsWith('market-understanding/') || slug.includes('why-hold-usd') ? 'Article' : 'Research'};
  }

  function labelFromPath(value) {
    const text = value.replace(/(?:\.pdf|\.html)$/i, '').replace(/^standalone-/, '')
      .replace(datePattern, '').replace(/[_-]+/g, ' ').trim();
    return text.replace(/\b[a-z][a-z0-9]*\b/gi, word => {
      const upper = word.toUpperCase();
      return /^(AI|BIS|CPF|EPS|FX|GLD|HDB|IPO|MAS|NVDA|OA|PDF|PIMCO|RA|SGD|SNB|SPX|USD|XAU)$/.test(upper)
        ? upper : word[0].toUpperCase() + word.slice(1);
    });
  }

  function metadata(href, printTitle, downloadLabel) {
    const url = new URL(href);
    const relative = url.pathname.replace(sites, '').replace(/^\//, '');
    const path = relative.split('/').map(part => {
      try { return decodeURIComponent(part); } catch { return part; }
    }).join('/');
    const parts = path.split('/');
    const leaf = parts.at(-1);
    const topic = parts.find(part => datePattern.test(part));
    const names = category(path);
    const report = /^(?:plain[-_ ]english|one[-_ ]pager|report|summary|brief|download)\.(?:html|pdf)$/i.test(leaf);
    const title = printTitle || (report && topic ? labelFromPath(topic) : labelFromPath(leaf || parts.at(-2)));
    const hint = [leaf, downloadLabel].join(' ').replace(/_/g, ' ');
    const type = /one[-_ ]page(?:r)?\b|plain[-_ ]english|quick[-_ ]read/i.test(hint) ? 'One-Pager' :
      /speaker[-_ ]notes/i.test(hint) ? 'Speaker Notes' : names.type;
    return {...names, type, title: title || 'Market Intel',
      detail: report && /plain[-_]english/i.test(leaf) ? 'Plain English' : '',
      edition: topic?.match(datePattern)?.[0]};
  }

  globalThis.MarketIntelPdfNames = Object.freeze({filename, metadata});

  if (typeof document === 'undefined') return;
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !sites.test(url.pathname) || !/\.pdf$/i.test(url.pathname)) return;
    // Page-reference links remain viewer links. Explicit Download links still get named.
    if (/^#page=/i.test(url.hash) && !link.hasAttribute('download')) return;
    link.download = filename(metadata(url, undefined, link.textContent));
  }, true);

  let regularTitle;
  globalThis.addEventListener('beforeprint', () => {
    if (regularTitle !== undefined) return;
    regularTitle = document.title;
    const source = new URL(location.href);
    const embeddedArticle = document.querySelector('iframe.reader-frame')?.src;
    const article = embeddedArticle && new URL(embeddedArticle, source);
    const printing = article && article.origin === source.origin && sites.test(article.pathname) ? article : source;
    const title = regularTitle.replace(/\s*[|·]\s*Market Intelligence Hub.*$/i, '').trim();
    document.title = filename(metadata(printing, title)).slice(0, -4);
  });
  globalThis.addEventListener('afterprint', () => {
    if (regularTitle === undefined) return;
    document.title = regularTitle;
    regularTitle = undefined;
  });
})();
