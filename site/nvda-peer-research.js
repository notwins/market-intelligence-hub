import {icon} from './research-cover.js?v=1';
import {presentNvidiaArticle, presentNvidiaHistory} from './nvda-presentation.js?v=2';

const hub = new URL('./', import.meta.url);
const content = new URL('../market-intelligence-content/research/', hub);
const history = new URL('nvda-history.html', hub);
const groups = [
  ['Direct chip competitors', 'NVDA · AMD · INTC', 'chip', 'standalone-nvda-direct-chip-competitors-2026-11-30-r2'],
  ['Custom AI silicon', 'NVDA · AVGO · MRVL · GOOGL', 'layers', 'standalone-nvda-peer-group-02-custom-ai-silicon-2026-12-01'],
  ['Semiconductor manufacturing', 'NVDA · TSM · ASML · AMAT', 'blueprint', 'standalone-nvda-peer-group-3-manufacturing-2026-11-30'],
  ['AI memory and HBM', 'NVDA · MU · SK hynix · Samsung Electronics', 'database', 'standalone-nvda-ai-memory-hbm-2026-11-30-r2'],
  ['AI networking', 'NVDA · ANET · AVGO · MRVL', 'network', 'standalone-nvda-peer-group-5-ai-networking-2026-11-30-r2'],
  ['Hyperscalers and AI monetisation', 'NVDA · MSFT · GOOGL · AMZN · META', 'buildings', 'standalone-nvda-peer-group-6-2026-12-01'],
  ['AI servers and hardware', 'NVDA · DELL · HPE · SMCI', 'cube', 'standalone-nvda-peer-group-7-2026-12-01'],
  ['AI cloud and circular financing', 'NVDA · ORCL · CRWV · NBIS', 'flow', 'standalone-nvda-peer-group-8-2026-11-30-r3'],
  ['Edge AI and chip architecture', 'NVDA · ARM · QCOM · AAPL', 'screen', null],
  ['AI software and applications', 'NVDA · PLTR · NOW · CRM', 'dashboard', 'standalone-nvda-peer-group-10-ai-software-2026-11-30-r2']
].map(([title, companies, mark, edition], index) => ({
  number: index + 1, title, companies, mark, edition,
  report: edition ? new URL(edition + '/index.html', content) : new URL('#g9-visual-overview', history)
}));

const topicMarks = [
  ['globe', /countr|geograph|export|polic/i],
  ['cashflow', /cash|collections|earnings quality/i],
  ['credit', /financ|credit|guarantee|commitment|dilution/i],
  ['balance', /assets|liabilit|liquidity|solvency|debt|balance sheet/i],
  ['pricing', /valuat|price|pricing|multiple/i],
  ['filing', /filings|exact data|sources/i],
  ['compare', /why |\bvs\b|alternativ/i],
  ['chart', /revenue|margin|market share|growth|histor|profit|trend/i],
  ['strategy', /risk|decision|scenario|strateg|thesis/i]
];

const companyMarks = {
  NVDA: 'NVIDIA', AMD: 'AMD', INTC: 'Intel', AVGO: 'Broadcom', MRVL: 'Marvell', GOOGL: 'Alphabet|Google',
  TSM: 'TSMC', ASML: 'ASML', AMAT: 'Applied Materials', MU: 'Micron', 'SK hynix': 'SK hynix', 'Samsung Electronics': 'Samsung',
  ANET: 'Arista', MSFT: 'Microsoft', AMZN: 'Amazon', META: 'Meta', DELL: 'Dell', HPE: 'Hewlett Packard Enterprise',
  SMCI: 'Super Micro|Supermicro', ORCL: 'Oracle', CRWV: 'CoreWeave', NBIS: 'Nebius', ARM: 'Arm',
  QCOM: 'Qualcomm', AAPL: 'Apple', PLTR: 'Palantir', NOW: 'ServiceNow', CRM: 'Salesforce'
};
const logoFiles = {
  GOOGL: 'GOOG', 'SK hynix': '000660.KS', 'Samsung Electronics': '005930.KS'
};

function companyLogos(companies, title = '') {
  const tickers = companies.split(' · ');
  const named = tickers.filter(ticker =>
    new RegExp('\\b' + ticker + '\\b').test(title) ||
    new RegExp('\\b(?:' + companyMarks[ticker] + ')\\b', ticker === 'ARM' ? '' : 'i').test(title)
  );
  const shown = named.length > 1 ? named : named.length === 1 && named[0] !== 'NVDA' ? ['NVDA', ...named] : tickers;
  const row = labelNode('span', 'mih-company-logos nv-peer-company-logos', '');
  for (const ticker of shown) {
    const mark = labelNode('span', 'mih-company-logo', '');
    mark.title = ticker;
    const img = document.createElement('img');
    const directory = ticker === 'HPE' ? 'shares-beta3-logos' : 'company-logos';
    img.src = new URL('assets/' + directory + '/' + (logoFiles[ticker] || ticker) + '.webp', hub);
    img.alt = ticker;
    img.width = img.height = 64;
    img.loading = 'lazy';
    img.decoding = 'async';
    mark.append(img);
    row.append(mark);
  }
  return row;
}

function addStyles() {
  if (document.getElementById('nvda-peer-research-styles')) return;
  const sheet = document.createElement('link');
  sheet.id = 'nvda-peer-research-styles';
  sheet.rel = 'stylesheet';
  sheet.href = new URL('nvda-peer-research.css?v=1', hub);
  document.head.append(sheet);
}

function labelNode(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function mountPeerGroups(host) {
  addStyles();
  const list = document.createElement('ul');
  list.className = 'nv-peer-list';
  for (const group of groups) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'nv-peer-entry';
    link.href = group.report;
    const copy = document.createElement('span');
    copy.append(
      labelNode('span', 'nv-peer-number', 'Group ' + String(group.number).padStart(2, '0')),
      labelNode('strong', 'nv-peer-name', group.title),
      labelNode('span', 'nv-peer-companies', group.companies),
      companyLogos(group.companies)
    );
    if (group.number === 9) {
      copy.append(labelNode('span', 'nv-peer-companies', 'Visual brief and ten articles'));
    }
    link.append(icon(group.mark, 'nv-peer-icon'), copy);
    item.append(link);
    list.append(item);
  }
  host.replaceChildren(list);
}

export function isPeerThoughtEdition(id) {
  return id === 'nvda-peer-group-02-custom-ai-silicon-2026-11-30' ||
    /^standalone-nvda-peer-group-(?:02-custom-ai-silicon|6)-2026-(?:11-30|12-01)(?:-r\d+)?$/.test(id) ||
    groups.some(group => group.edition === id);
}

export function stylePeerArticle() {
  const path = location.pathname;
  const edition = path.startsWith(content.pathname) ? path.slice(content.pathname.length).split('/')[0] : '';
  const group = path === new URL('nvda-peer-group-04-hbm.html', hub).pathname ? groups[3] :
    edition.startsWith('standalone-nvda-group-09-') ? groups[8] : groups.find(item => item.edition === edition);
  if (!group || new URLSearchParams(location.search).get('mih-view') === 'original') return;

  const title = document.querySelector('main h1, body > header h1');
  const hero = title?.closest('header, section.hero');
  if (!hero) return;

  addStyles();
  document.documentElement.classList.add('nv-peer-article');
  document.documentElement.dataset.nvPeerGroup = group.number;
  hero.classList.add('nv-peer-article-hero');
  title.classList.add('nv-peer-article-title');

  const context = document.createElement('nav');
  context.className = 'nv-peer-article-nav';
  context.setAttribute('aria-label', 'NVIDIA peer research');
  const groupLink = document.createElement('a');
  groupLink.href = new URL('#nv-peer-report-group-' + group.number, history);
  const number = 'Group ' + String(group.number).padStart(2, '0');
  groupLink.setAttribute('aria-label', number + ' overview · ' + group.title);
  groupLink.append(icon(group.mark, 'nv-peer-icon'), number + ' overview');
  const thoughts = document.createElement('a');
  thoughts.href = new URL('market-understanding/#my-thoughts', hub);
  thoughts.textContent = 'My thoughts';
  context.append(groupLink, thoughts);
  title.before(context);
  const presentation = document.createElement('link');
  presentation.rel = 'stylesheet';
  presentation.href = new URL('nvda-presentation.css?v=3', hub);
  document.head.append(presentation);
  presentNvidiaArticle(hero);
}

if (location.pathname === new URL('nvda-peer-group-04-hbm.html', hub).pathname) stylePeerArticle();

const historyIndex = document.getElementById('nv-peer-thoughts-list');
if (historyIndex) {
  mountPeerGroups(historyIndex);
  for (const group of groups) {
    const selector = '#nv-peer-report-group-' + group.number;
    const block = document.querySelector(selector);
    const heading = block.querySelector('.nv-alt-band-head h4');
    heading.classList.add('nv-peer-group-title');
    heading.prepend(icon(group.mark, 'nv-peer-icon'));
    const indexLink = document.querySelector('.nv-alt-index-card[href="' + selector + '"]');
    indexLink.querySelector('.nv-alt-index-arrow').replaceWith(icon(group.mark, 'nv-peer-icon'));
    indexLink.append(companyLogos(group.companies));
    block.querySelector('.nv-alt-tickers, .nv-alt-period')?.after(companyLogos(group.companies));
    const primary = [...block.querySelectorAll('.nv-alt-band-head a')].find(link => link.href === group.report.href);
    primary?.classList.add('nv-peer-primary');
    block.querySelectorAll('.nv-alt-topic-rail h5').forEach(title => {
      const text = title.textContent.trim();
      const mark = topicMarks.find(([, match]) => match.test(text))?.[0] || 'report';
      (title.querySelector('a') || title).prepend(icon(mark, 'nv-peer-topic-icon'));
      title.closest('article').prepend(companyLogos(group.companies, text));
    });
  }
  presentNvidiaHistory(document.getElementById('main'));
}
