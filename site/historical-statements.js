/* Reuse the share-card statement grid for historical filing columns. */
import { addDialog, createExplorer, enhanceGrid, showRatios } from './historical-statement-ui.js?v=1';
const base = new URL('./data/historical-statements/', import.meta.url);
const types = { income: 'Income statement', balance: 'Balance sheet', cash: 'Cash flow' };
const requests = new Map();

function load(path) {
  if (!requests.has(path)) {
    requests.set(path, (globalThis.MarketData?.request||fetch)(new URL(path, base), { signal: AbortSignal.timeout(12000) })
      .then(response => {
        if (!response.ok) throw Error('Filing history unavailable');
        return response.json();
      }).catch(error => {
        requests.delete(path);
        throw error;
      }));
  }
  return requests.get(path);
}

const totals = {
  Assets: /^total assets$/i,
  'Current assets': /^total current assets$/i,
  'Non-current assets': /^total (?:non.?current|long.term) assets$/i,
  Liabilities: /^total liabilities$/i,
  'Current liabilities': /^total current liabilities$/i,
  'Non-current liabilities': /^total (?:non.?current|long.term) liabilities$/i,
  Equity: /^total .*?(?:equity|deficit)$/i,
  'Operating activities': /^(?:net cash.*(?:operating activities|from operations)|operating cash flow)$/i,
  'Investing activities': /^(?:net cash.*investing(?: activities)?|investing cash flow)$/i,
  'Financing activities': /^(?:net cash.*financing(?: activities)?|financing cash flow)$/i,
  'Operating expenses': /^total operating expenses/i,
  'Cash reconciliation': /cash.*(?:end of (?:period|year)|at end)/i
};

const sectionParent = {
  'Current assets': 'Assets', 'Non-current assets': 'Assets',
  'Current liabilities': 'Liabilities', 'Non-current liabilities': 'Liabilities'
};

const rowKey = name => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const rounded = n => Math.round(n * 1e6) / 1e6;
const rank = label => {
  const match = /^Q([1-4]) (\d{4})$/.exec(label);
  return match ? 4 * Number(match[2]) + Number(match[1]) : NaN;
};

function trailingFour(kind, periods) {
  if (kind === 'balance' || periods.length < 4) return false;
  const latest = rank(periods[0].label);
  return periods.slice(0, 4).every((period, index) =>
    rank(period.label) === latest - index && !period.basis?.startsWith('Year-to-date'));
}

function filingTable(kind, periods, frequency) {
  const root = { children: new Map() };
  const units = new Set();
  periods.forEach((period, index) => {
    const seen = new Map();
    for (const [path, label, amount, unit] of period.rows) {
      const pieces = path ? path.split('/') : [];
      if (sectionParent[pieces[0]]) pieces.unshift(sectionParent[pieces[0]]);
      let group = root;
      for (const name of pieces) {
        if (!group.children.has(name)) group.children.set(name, { label: name, children: new Map(), values: [] });
        group = group.children.get(name);
      }
      const signature = rowKey(label) + ':' + unit;
      const scoped = path + ':' + signature;
      const count = (seen.get(scoped) || 0) + 1;
      seen.set(scoped, count);
      const key = signature + ':' + count;
      let item = group;
      if (group === root || !totals[group.label]?.test(label) || (group.unit && group.unit !== unit)) {
        if (!group.children.has(key)) group.children.set(key, { label, unit, values: [] });
        item = group.children.get(key);
      } else {
        group.totalLabel ??= label;
      }
      item.unit = unit;
      item.values[index] = amount;
      if (!['per share', 'shares'].includes(unit)) units.add(unit);
    }
  });
  const ttm = frequency === 'quarterly' && trailingFour(kind, periods);
  const rows = [], rowUnits = [];
  function append(items, depth) {
    for (const item of items.values()) {
      const values = periods.map((_, index) => item.values[index] ?? null);
      if (ttm) {
        const latest = values.slice(0, 4);
        values.unshift(item.unit && !['per share', 'shares'].includes(item.unit)
          && !/beginning|(?:at )?end of (?:year|period)/i.test(item.totalLabel || item.label)
          && latest.every(Number.isFinite) ? rounded(latest.reduce((sum, n) => sum + n, 0)) : null);
      }
      rows.push([depth, item.totalLabel || item.label, values]);
      rowUnits.push(item.unit || null);
      if (item.children) append(item.children, depth + 1);
    }
  }
  append(root.children, 0);
  return {
    historical: true, rows, units: rowUnits, currency: [...units].join(' / '),
    periods: [...(ttm ? ['TTM'] : []), ...periods.map(period => period.label)],
    filings: [...(ttm ? [null] : []), ...periods]
  };
}


export async function mount(body, listing, services) {
  const ticker = String(listing || '').trim().toUpperCase();
  const index = await load('index.json');
  const directory = await services.directory();
  const match = directory.find(([id]) => id === ticker);
  const slug = index.listings[ticker];
  const issuer = slug ? await load(slug + '.json') : null;
  body.innerHTML = '<div class="fund-history-tools">'
    + '<div class="fund-history-tabs" role="group" aria-label="Statement type"></div>'
    + '<label>Periods <select aria-label="Periods" data-history-frequency><option value="quarterly">Quarterly</option>'
    + '<option value="annual">Annual</option>'
    + (issuer?.interim ? '<option value="interim">Half-year</option>' : '') + '</select></label>'
    + '<label>Source <select aria-label="Source" data-history-source><option value="filings">Company filings</option>'
    + '<option value="archive">Historical market data</option></select></label></div>'
    + '<details data-selected-filing hidden></details>'
    + '<p class="fund-note" data-history-note role="status"></p><div data-history-view></div>';

  const tabs = body.querySelector('.fund-history-tabs');
  for (const [key, name] of Object.entries({...types, ratios: 'Financial ratios'})) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.historyType = key;
    button.textContent = name;
    tabs.append(button);
  }
  const frequency = body.querySelector('[data-history-frequency]');
  const source = body.querySelector('[data-history-source]');
  const view = body.querySelector('[data-history-view]');
  const note = body.querySelector('[data-history-note]');
  let kind = 'income';
  let reports = {};
  let explorer, disposeGrid;
  const state = { frequency: 'quarterly', format: 'compact', change: false, ratioPeriod: '' };
  const showDetail = addDialog(body, period => {
    state.ratioPeriod = period;
    kind = 'ratios';
    paint().then(() => tabs.querySelector('[data-history-type="ratios"]').focus());
  });
  view.addEventListener('click', event => {
    const trigger = event.target.closest('[data-fund-explain]');
    if (trigger && explorer) showDetail(explorer.explain(trigger, reports));
  });
  let preferredSource;
  let request = 0;
  const filed = () => issuer?.[frequency.value]?.[kind] ||
    (kind === 'ratios' ? Object.values(issuer?.[frequency.value] || {}).sort((a, b) => b.length - a.length)[0] : []) || [];
  const filingReports = new Map();
  const reportsFromFilings = value => {
    if (!filingReports.has(value)) {
      const statements = Object.entries(issuer?.[value] || {}).filter(([, periods]) => periods.length);
      filingReports.set(value, Object.fromEntries(statements.map(([type, periods]) => [type, filingTable(type, periods, value)])));
    }
    return filingReports.get(value);
  };
  if (!filed().length && !match) {
    if (issuer?.interim?.income?.length) frequency.value = 'interim';
    else if (issuer?.annual?.income?.length) frequency.value = 'annual';
  }

  const selected=body.querySelector('[data-selected-filing]');
  async function selectedFacts(revision) {
    selected.hidden=true;
    selected.replaceChildren();
    const core=globalThis.SharesQuarterlyCore, quarter=issuer?.quarterly;
    const section=kind;
    if(frequency.value!=='quarterly'||!quarter||!['income','balance'].includes(section)||
       quarter[section]?.length||!quarter.cash?.length||!core?.selectedFiling)return;
    let bundle;
    try { bundle=core.data||await core.load(); } catch { return; }
    if(request!==revision||!body.isConnected)return;
    const current=core.selectedFiling(bundle,ticker,quarter,section);
    if(!current)return;
    const stamp=d=>d.slice(8)+'-'+new Date(d+'T12:00:00Z').toLocaleString('en-US',{month:'short',timeZone:'UTC'})+'-'+d.slice(2,4);
    const caption=document.createElement('summary');
    caption.textContent=current.period+' · '+types[section]+' · '+current.items.length+' selected 10-Q lines';
    const desc=document.createElement('p');
    desc.className='fund-note';
    desc.textContent='Period ended '+stamp(current.end)+' · Filed '+stamp(current.filed)+'. Selected SEC figures only. Historical tables and calculated ratios are unchanged.';
    const table=document.createElement('table');
    table.setAttribute('aria-label',caption.textContent);
    const head=table.createTHead().insertRow();
    for(const name of ['SEC filing line','Unit',current.period]){
      const th=document.createElement('th');
      th.scope='col';th.textContent=name;head.append(th);
    }
    const rows=table.createTBody();
    for(const line of current.items){
      const row=rows.insertRow(),link=document.createElement('a');
      link.href=line.ref;link.textContent=line.label;
      const name=document.createElement('th');
      name.scope='row';name.append(link);row.append(name);
      row.insertCell().textContent=line.unit;
      const figure=row.insertCell();
      figure.textContent=line.value.toLocaleString('en-US',{maximumFractionDigits:line.unit==='USD/share'?2:6});
      figure.title=String(line.value)+' '+line.unit;
    }
    selected.append(caption,desc,table);
    selected.hidden=false;
  }
  async function paint() {
    const revision = ++request;
    void selectedFacts(revision);
    const periods = filed();
    state.frequency = frequency.value;
    disposeGrid?.();
    disposeGrid = null;
    explorer = null;
    reports = {};
    for (const button of tabs.children) {
      button.setAttribute('aria-pressed', String(button.dataset.historyType === kind));
    }
    source.options[0].disabled = periods.length === 0;
    source.options[1].disabled = !match || frequency.value === 'interim';
    const defaultSource = periods.length >= 4 || source.options[1].disabled ? 'filings' : 'archive';
    source.value = preferredSource || defaultSource;
    if (source.selectedOptions[0]?.disabled) {
      source.value = source.options[0].disabled ? 'archive' : 'filings';
    }
    source.disabled = [...source.options].every(option => option.disabled);
    view.replaceChildren();

    if (source.value === 'filings' && periods.length) {
      reports = reportsFromFilings(frequency.value);
      const report = reports[kind];
      const currencies = [...new Set(Object.values(reports).map(item => item.currency).filter(Boolean))];
      const notes = [
        issuer.name,
        (report?.currency || currencies.join(' / ')) && 'Reporting currency ' + (report?.currency || currencies.join(' / ')),
        kind === 'cash' && periods.some(period => period.basis?.startsWith('Year-to-date')) && 'Year-to-date cash flow periods are marked in their source details.'
      ];
      note.textContent = notes.filter(Boolean).join(' · ');
    } else if (source.value === 'archive' && match) {
      note.textContent = 'Loading historical market data…';
      try {
        const archive = await services.readPublic();
        if (revision !== request) return;
        const company = archive.companies[match[0]];
        const quarterly = frequency.value === 'quarterly';
        const available = quarterly ? company?.quarterly : company?.statements;
        reports = Object.fromEntries(Object.entries(available || {}).filter(([, item]) => item)
          .map(([type, item]) => [type, {...item, dataCurrency: item.currency, historical: true, currency: ''}]));
        if (reports[kind] || (kind === 'ratios' && Object.keys(reports).length)) {
          const captured = quarterly ? company.quarterlyCapturedAt : company.capturedAt.slice(0, 10);
          note.textContent = 'Morningstar historical snapshot · ' + match[0] + ' · Captured ' + captured + ' · Figures use reported units.';
        } else if (periods.length) {
          source.value = 'filings';
          preferredSource = 'filings';
          return paint();
        } else {
          note.textContent = 'This statement has no ' + frequency.value + ' figures in the public history.';
        }
      } catch {
        if (revision !== request) return;
        note.textContent = 'Historical market data could not load.';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Retry';
        retry.addEventListener('click', paint);
        view.replaceChildren(retry);
      }
    } else {
      note.textContent = 'No verified ' + frequency.value + ' ' + (types[kind] || 'statement').toLowerCase() + ' history is available for ' + ticker + '.';
    }
    if (!Object.keys(reports).length) return;
    if (kind === 'ratios') {
      showRatios(view, reports, state, showDetail);
      return;
    }
    const report = reports[kind];
    if (!report) return;
    explorer = createExplorer(kind, report, state);
    view.innerHTML = '<div class="fund-history-options"><label class="fund-history-search">Find a line item <input type="search" data-fund-search></label>'
      + '<label>Amounts <select aria-label="Amounts" data-fund-amount-style><option value="compact">Compact</option><option value="millions">Millions</option></select></label>'
      + '<button type="button" data-fund-qoq title="Shows a percentage when the prior value is positive">Change from last quarter</button></div>'
      + '<div class="fund-navigator" data-fund-navigator aria-label="Scroll reporting periods">'
      + '<span data-fund-section-name aria-hidden="true"></span><div><button type="button" data-fund-page="newer">Newer</button>'
      + '<button type="button" data-fund-page="older">Older</button></div></div>'
      + '<p class="fund-note" data-fund-search-empty hidden>No matching line items.</p>'
      + services.table(report, null, true, false, explorer)
      + '<p class="fund-note">Select a value or column heading to see its explanation. ◆ marks key figures. Per-share amounts stay in per-share units.</p>';
    view.querySelector('[data-fund-amount-style]').value = state.format;
    services.bindTableControls(view);
    disposeGrid = enhanceGrid(view, state, explorer);
  }

  tabs.addEventListener('click', event => {
    const button = event.target.closest('[data-history-type]');
    if (!button || button.dataset.historyType === kind) return;
    kind = button.dataset.historyType;
    paint();
  });
  frequency.addEventListener('change', paint);
  source.addEventListener('change', () => {
    preferredSource = source.value;
    paint();
  });
  await paint();
}
