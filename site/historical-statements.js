/* Reuse the share-card statement grid for historical filing columns. */
const base = new URL('./data/historical-statements/', import.meta.url);
const types = { income: 'Income statement', balance: 'Balance sheet', cash: 'Cash flow' };
const requests = new Map();

function load(path) {
  if (!requests.has(path)) {
    requests.set(path, fetch(new URL(path, base), { signal: AbortSignal.timeout(12000) })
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
    + '<label>Periods <select data-history-frequency><option value="quarterly">Quarterly</option>'
    + '<option value="annual">Annual</option>'
    + (issuer?.interim ? '<option value="interim">Half-year</option>' : '') + '</select></label>'
    + '<label>Source <select data-history-source><option value="filings">Company filings</option>'
    + '<option value="archive">Historical market data</option></select></label></div>'
    + '<p class="fund-note" data-history-note role="status"></p><div data-history-view></div>';

  const tabs = body.querySelector('.fund-history-tabs');
  for (const [key, name] of Object.entries(types)) {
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
  let preferredSource;
  let request = 0;
  const filed = () => issuer?.[frequency.value]?.[kind] || [];
  if (!filed().length && !match) {
    if (issuer?.interim?.income?.length) frequency.value = 'interim';
    else if (issuer?.annual?.income?.length) frequency.value = 'annual';
  }

  async function paint() {
    const revision = ++request;
    const periods = filed();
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
    view.replaceChildren();

    let report;
    if (source.value === 'filings' && periods.length) {
      report = filingTable(kind, periods, frequency.value);
      const notes = [
        issuer.name,
        report.currency && report.currency + ' in millions',
        'Period end dates and original sources appear in the table.',
        periods.some(period => period.basis?.startsWith('Year-to-date')) && 'Some cash flow columns show year-to-date amounts as marked.',
        report.periods.includes('TTM') && 'TTM sums four consecutive fiscal quarters for comparable flow items.',
        'Per-share figures use the share basis reported for each period.'
      ];
      note.textContent = notes.filter(Boolean).join(' · ');
    } else if (source.value === 'archive' && match) {
      note.textContent = 'Loading historical market data…';
      try {
        const archive = await services.readPublic();
        if (revision !== request) return;
        const company = archive.companies[match[0]];
        const quarterly = frequency.value === 'quarterly';
        const original = (quarterly ? company?.quarterly : company?.statements)?.[kind];
        if (original) {
          report = { ...original, historical: true, currency: '' };
          const captured = quarterly ? company.quarterlyCapturedAt : company.capturedAt.slice(0, 10);
          note.textContent = 'Morningstar historical snapshot · ' + match[0] + ' · Captured ' + captured
            + ' · Amounts in millions of reported units, except per-share data.';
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
      note.textContent = 'No verified ' + frequency.value + ' ' + types[kind].toLowerCase() + ' history is available for ' + ticker + '.';
    }
    if (!report) return;
    view.innerHTML = '<label class="fund-history-search">Find a line item <input type="search" data-fund-search></label>'
      + '<p class="fund-note" data-fund-search-empty hidden>No matching line items.</p>'
      + services.table(report, null, true)
      + '<p class="fund-note">Scroll horizontally for older periods. A dash marks an unavailable figure.</p>';
    services.bindTableControls(view);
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
