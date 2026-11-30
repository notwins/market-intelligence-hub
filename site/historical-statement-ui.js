/* Enhancements for the historical grids and their ratio explanations. */
import {
  amountText, changeFor, cumulative, exactAmount, metricFor, metrics, periodRank,
  periodText, ratioPeriods, ratioResults, ratioText, ratioUses, relevantExample,
  signedAmount, signedPercent, unitFor
} from './historical-statement-analysis.js?v=1';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const validLink = value => /^https:\/\//i.test(value || '');
const subheading = (label, text) => '<p class="fund-detail-subtitle"><strong>' + esc(label) + '</strong> ' + esc(text) + '</p>';
const icon = (shape, className = '') => '<span class="fund-history-icon ' + className + '" aria-hidden="true">' + shape + '</span>';
const formatUnit = (unit, currency) => unit === 'per share' && currency ? currency + ' per share' : unit;
const prefix = input => !['shares', 'reported units', 'per share'].includes(input.unit) ? input.unit + ' ' : '';
const exactInput = input => prefix(input) + exactAmount(input.value) + (input.unit === 'shares' ? ' shares' : '');
const amountInput = input => prefix(input) + amountText(input.value, input.unit);
const statementNames = { income: 'Income statement', balance: 'Balance sheet', cash: 'Cash flow' };
const sourceLink = filing => validLink(filing?.url)
  ? '<a class="fund-detail-link" href="' + esc(filing.url) + '" target="_blank" rel="noopener noreferrer">Open ' + esc(filing.form) + '</a>' : '';
const definitionLink = 'https://www.cfainstitute.org/sites/default/files/-/media/documents/support/programs/cfa/cfa_program_level_ii_financial_ratio_list.pdf';

function describePeriod(label, filing, kind, frequency) {
  if (label === 'TTM') return kind === 'balance'
    ? 'Trailing twelve months. A balance sheet is measured at a point in time.'
    : 'Trailing twelve months. It summarizes a full year of activity ending at the latest available quarter in this series.';
  const timing = kind === 'balance' ? 'Balances at the period end.' : cumulative(filing) ?
    'Activity from the start of the fiscal year through this period end.' :
    frequency === 'annual' ? 'Activity over the full fiscal year.' :
      frequency === 'interim' ? 'Activity reported for this half-year.' : 'Activity reported for this fiscal quarter.';
  return periodText(label) + '. ' + timing;
}

function ratioExample(result) {
  if (result.value === null) return '<p class="fund-ratio-missing">Needs comparable inputs and a positive denominator.</p>';
  const equation = result.inputs.map(input =>
    '<span title="' + esc(exactInput(input)) + '">' + esc(amountInput(input)) + '</span>').join(' <span aria-hidden="true">÷</span> ');
  return '<p class="fund-example-equation">' + equation + ' <span aria-hidden="true">=</span> <strong>' + esc(ratioText(result)) + '</strong></p>';
}

function inputDetails(inputs, exact = false) {
  return '<ul class="fund-ratio-inputs">' + inputs.map(input => {
    if (!input) return '';
    const details = input.inputs ? inputDetails(input.inputs, exact) : '';
    const label = input.statement ? statementNames[input.statement] + ' · ' + input.period : 'Calculated input';
    return '<li><span>' + esc(input.label) + '</span><strong title="' + esc(exactInput(input)) + '">'
      + esc(exact ? exactInput(input) : amountInput(input)) + '</strong><small>' + esc(label) + (input.filing?.end ? ' · ' + esc(input.filing.end) : '')
      + '</small>' + details + '</li>';
  }).join('') + '</ul>';
}

export function createExplorer(kind, report, state) {
  const coverage = report.filings?.map((value, index) => value ? index : -1).filter(index => index >= 0);
  const latest = coverage?.[0] ?? report.periods.reduce((best, label, index, periods) =>
    !Number.isFinite(periodRank(periods[best])) || periodRank(label) > periodRank(periods[best]) ? index : best, 0);
  const rows = report.rows.map(([, name], index) => ({ id: metricFor(kind, name), unit: unitFor(report, index) }));
  const isKey = index => !!metrics[rows[index].id]?.change;

  function valueLabel(row, column) {
    return 'Explain ' + report.rows[row][1] + ' · ' + report.periods[column];
  }
  return {
    head(label, column) {
      if (column == null) return '<button type="button" data-fund-explain="line-head" class="fund-head-button">Line item '
        + icon('i', 'fund-info-icon') + '</button>';
      const filing = report.filings?.[column];
      const marker = label === 'TTM' ? icon('◷') : column === latest ? icon('◆') : '';
      return '<button type="button" class="fund-head-button" data-fund-explain="period" data-column="' + column
        + '"' + (column === latest ? ' data-fund-latest' : '') + ' aria-label="' + esc(label + (column === latest ? ' · Latest period' : '') + ' · Explain column')
        + '">' + marker + '<span>' + esc(label) + '</span>' + (filing?.end
          ? '<small class="fund-filing-date">' + esc(filing.end) + '</small>' : '') + '</button>';
    },
    rowAttributes(index, expandable) {
      return (expandable ? ' data-fund-section' : '') + (isKey(index) ? ' data-fund-highlight' : '');
    },
    name(label, row) {
      if (!isKey(row)) return esc(label);
      const values = report.rows[row][2];
      const column = report.periods.reduce((best, period, index) => {
        if (!Number.isFinite(values[index]) || !Number.isFinite(periodRank(period))) return best;
        return best < 0 || periodRank(period) > periodRank(report.periods[best]) ? index : best;
      }, -1);
      const title = icon('◆', 'fund-key-icon') + '<strong>' + esc(label) + '</strong>';
      if (column < 0) return title;
      return '<button type="button" class="fund-row-help" data-fund-explain="value" data-row="' + row
        + '" data-column="' + column + '" aria-label="' + esc('Explain line item ' + label) + '">' + title + '</button>';
    },
    cell(value, row, column) {
      if (!Number.isFinite(value)) return '<span aria-hidden="true">—</span>';
      const change = state.frequency === 'quarterly' ? changeFor(kind, report, row, column) : null;
      return '<button type="button" class="fund-value-button" data-fund-explain="value" data-row="' + row
        + '" data-column="' + column + '" aria-label="' + esc(valueLabel(row, column)) + '">'
        + '<span data-fund-amount>' + esc(amountText(value, rows[row].unit, state.format)) + '</span></button>'
        + (change ? '<small class="fund-qoq" data-trend="' + Math.sign(change.delta) + '" title="Change from '
          + esc(change.period) + '">' + esc(changeLabel(change, rows[row].unit, state.format)) + '</small>' : '');
    },
    updateFormat(view) {
      for (const button of view.querySelectorAll('.fund-value-button')) {
        const row = Number(button.dataset.row), column = Number(button.dataset.column);
        const value = report.rows[row][2][column];
        const unit = rows[row].unit;
        button.querySelector('[data-fund-amount]').textContent = amountText(value, unit, state.format);
        if (button.nextElementSibling?.matches('.fund-qoq')) {
          button.nextElementSibling.textContent = changeLabel(changeFor(kind, report, row, column), unit, state.format);
        }
      }
    },
    explain(button, reports) {
      const column = Number(button.dataset.column);
      const label = report.periods[column];
      const filing = report.filings?.[column];
      if (button.dataset.fundExplain === 'line-head') {
        return { title: 'Reading this statement', html: '<p>Expand a group to see its component lines. A diamond marks a figure worth reviewing first. Select a value for its definition, reported amount and any related ratio.</p>'
          + '<p>Compact amounts use T for trillions, B for billions, M for millions and K for thousands. Calculations use the underlying amounts.</p>' };
      }
      if (button.dataset.fundExplain === 'period') {
        const available = Number.isFinite(periodRank(label));
        const examples = available ? ratioResults(reports, {label, filing}).filter(result => result.value !== null)
          .slice(0, 2).map(result => '<p>' + esc(result.name) + ' · ' + esc(result.formula) + '</p>' + ratioExample(result)).join('') : '';
        return { title: label, period: available ? label : '', html: '<p>' + esc(describePeriod(label, filing, kind, state.frequency)) + '</p>'
          + (filing?.end ? subheading('Period end', filing.end) : '')
          + (filing?.filed ? subheading('Filed or released', filing.filed) : '')
          + (filing?.basis ? subheading('Reporting basis', filing.basis) : '')
          + (examples ? '<h3>Ratios for this period</h3>' + examples : '')
          + sourceLink(filing) };
      }
      const row = Number(button.dataset.row);
      const [depth, name, values] = report.rows[row];
      const {id, unit} = rows[row];
      const value = values[column];
      const change = state.frequency === 'quarterly' ? changeFor(kind, report, row, column) : null;
      const description = metrics[id]?.meaning || unknownMeaning(name, depth, report, row);
      const available = Number.isFinite(periodRank(label));
      const example = id && available ? relevantExample(reports, {label, filing}, id, value) : null;
      const used = id ? ratioUses(id).map(result => result.name) : [];
      const country = unit === 'per share' && /^[A-Z]{3}$/.test(report.currency) ? report.currency : '';
      const units = formatUnit(unit, country);
      const related = example ? '<h3>How it enters ' + esc(example.name.toLowerCase()) + '</h3><p>' + esc(example.formula)
        + '</p>' + ratioExample(example) + inputDetails(example.inputs, true)
        : used.length ? subheading('Used in', used.join(', ')) : '';
      return {title: name, period: available && used.length ? label : '', html: '<p class="fund-dialog-kicker">'
        + esc(statementNames[kind] + ' · ' + label) + '</p><p class="fund-inspected-value">' + esc(exactAmount(value))
        + ' <small>' + esc(units) + '</small></p><p>' + esc(description) + '</p>'
        + (change ? subheading('Change from ' + change.period, changeLabel(change, unit, state.format)
          + ' · prior value ' + exactAmount(change.prior) + ' ' + units) : '')
        + (filing?.basis ? subheading('Reporting basis', filing.basis) : '') + related + sourceLink(filing) };
    }
  };
}

function changeLabel(change, unit, style) {
  return signedAmount(change.delta, unit, style) + (change.percent === null ? '' : ' · ' + signedPercent(change.percent));
}

function unknownMeaning(name, depth, report, row) {
  if (/^other\b/i.test(name)) return 'This line combines items the issuer presents together. The filing notes may provide a breakdown.';
  if (/^total\b/i.test(name) || report.rows[row + 1]?.[0] > depth) {
    return 'This subtotal combines related statement lines. Expand the group to see the breakdown where the source provides it.';
  }
  if (/^depreciation|^amortization/i.test(name)) return 'Allocation of the cost of long-lived assets over time. On the cash flow statement it can appear as an adjustment to earnings.';
  if (/stock.based compensation/i.test(name)) return 'Compensation linked to equity awards. It generally appears as a non-cash adjustment in operating cash flow.';
  if (/dividend/i.test(name)) return 'A distribution to shareholders. The statement label indicates whether this is cash paid or a per-share amount.';
  if (/repurchase/i.test(name)) return 'The issuer’s purchase of its own shares. On the cash flow statement this is generally a financing outflow.';
  return 'The issuer reports this line under the displayed statement and period. The filing gives the issuer’s accounting definition and any breakdown.';
}

export function addDialog(body, goToRatios) {
  const dialog = document.createElement('dialog');
  dialog.className = 'fund-history-dialog';
  dialog.setAttribute('aria-label', 'Statement explanation');
  dialog.innerHTML = '<div class="fund-dialog-shell"><header><h2></h2><form method="dialog"><button>Close</button></form></header>'
    + '<div data-fund-detail></div><button type="button" class="fund-open-ratios" hidden>View financial ratios</button></div>';
  body.append(dialog);
  const close = dialog.querySelector('form button');
  const jump = dialog.querySelector('.fund-open-ratios');
  jump.addEventListener('click', () => {
    dialog.close();
    goToRatios(jump.dataset.period);
  });
  return ({title, html, period}) => {
    dialog.querySelector('h2').textContent = title;
    dialog.setAttribute('aria-label', title);
    dialog.querySelector('[data-fund-detail]').innerHTML = html;
    jump.hidden = !period;
    jump.dataset.period = period || '';
    dialog.showModal();
    close.focus();
  };
}

export function showRatios(view, reports, state, showDetail) {
  const periods = ratioPeriods(reports);
  if (!periods.length) {
    view.innerHTML = '<p class="fund-note">No comparable reporting periods are available for financial ratios.</p>';
    return;
  }
  const balanceNote = state.frequency === 'quarterly' ? 'Quarterly returns use quarterly income and opening and closing balances. Returns are shown for the quarter.' :
    'Returns use income and opening and closing balances for the selected reporting period.';
  view.innerHTML = '<div class="fund-ratio-bar"><label>Ratio period <select aria-label="Ratio period">'
    + periods.map(period => '<option value="' + esc(period.label) + '">' + esc(period.label)
      + (period.filing?.end ? ' · ' + esc(period.filing.end) : '') + '</option>').join('')
    + '</select></label><p class="fund-note">' + esc(balanceNote) + '</p></div><div data-fund-ratios></div>'
    + '<p class="fund-note"><a class="fund-detail-link" href="' + definitionLink + '" target="_blank" rel="noopener noreferrer">CFA Institute ratio definitions</a></p>';
  const select = view.querySelector('select');
  if (periods.some(period => period.label === state.ratioPeriod)) select.value = state.ratioPeriod;
  const target = view.querySelector('[data-fund-ratios]');
  function paint() {
    const period = periods.find(period => period.label === select.value);
    state.ratioPeriod = period.label;
    const results = ratioResults(reports, period);
    const groups = new Map();
    results.forEach(result => {
      if (!groups.has(result.group)) groups.set(result.group, []);
      groups.get(result.group).push(result);
    });
    target.innerHTML = [...groups].map(([group, entries]) =>
      '<section class="fund-ratio-group"><h3>' + esc(group) + '</h3><div class="fund-ratio-grid">'
      + entries.map(result => '<article><button type="button" data-fund-ratio="' + results.indexOf(result) + '">'
        + icon('i', 'fund-info-icon') + '<span>' + esc(result.name) + '</span><strong>'
        + (result.value === null ? '—' : esc(ratioText(result))) + '</strong></button><p>' + esc(result.formula) + '</p>'
        + ratioExample(result) + (result.inputs.some(Boolean) ? inputDetails(result.inputs) : '') + '</article>').join('') + '</div></section>'
    ).join('');
    target.onclick = event => {
      const button = event.target.closest('[data-fund-ratio]');
      if (!button) return;
      const result = results[Number(button.dataset.fundRatio)];
      showDetail({title: result.name, html: '<p class="fund-dialog-kicker">' + esc(period.label) + '</p><p>'
        + esc(result.meaning) + '</p><h3>Calculation</h3><p>' + esc(result.formula) + '</p>' + ratioExample(result)
        + inputDetails(result.inputs, true)});
    };
  }
  select.addEventListener('change', paint);
  paint();
}

export function enhanceGrid(view, state, explorer) {
  const tableScroll = view.querySelector('.fund-table-wrap');
  const frame = document.createElement('div');
  frame.className = 'fund-scroll-frame';
  tableScroll.before(frame);
  frame.append(tableScroll);

  const navigator = view.querySelector('[data-fund-navigator]');
  view.querySelector('.fund-table-controls').append(navigator);
  const newer = view.querySelector('[data-fund-page="newer"]');
  const older = view.querySelector('[data-fund-page="older"]');
  const prefersMotion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const thead = tableScroll.querySelector('thead');
  const groups = [...tableScroll.querySelectorAll('tr[data-fund-section]:not([data-fund-parent])')];
  const group = navigator.querySelector('[data-fund-section-name]');
  let frameRequest;

  function sync() {
    frameRequest = undefined;
    const width = Math.max(0, tableScroll.scrollWidth - tableScroll.clientWidth);
    const offset = tableScroll.scrollLeft;
    newer.disabled = offset <= 1;
    older.disabled = offset >= width - 1;
    frame.toggleAttribute('data-fund-scrolled-x', !newer.disabled);
    frame.toggleAttribute('data-fund-more-x', !older.disabled);
    frame.toggleAttribute('data-fund-scrolled-y', tableScroll.scrollTop > 1);
    frame.style.setProperty('--fund-scroll-progress', width ? 100 * offset / width + '%' : '0%');
    const top = thead.getBoundingClientRect().bottom + 2;
    const current = groups.findLast(row => !row.hidden && row.getBoundingClientRect().top <= top);
    const text = tableScroll.scrollTop > 1 ? current?.querySelector('th').textContent.trim() || '' : '';
    if (group.textContent !== text) group.textContent = text;
  }
  function schedule() {
    if (frameRequest === undefined) frameRequest = requestAnimationFrame(sync);
  }
  const move = sign => tableScroll.scrollBy({
    left: sign * Math.max(96, tableScroll.clientWidth - tableScroll.querySelector('thead th').offsetWidth - 8),
    behavior: prefersMotion ? 'smooth' : 'instant'
  });
  newer.onclick = () => move(-1);
  older.onclick = () => move(1);
  tableScroll.addEventListener('scroll', schedule, {passive:true});
  tableScroll.addEventListener('keydown', event => {
    if (event.target !== tableScroll || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  });
  const resize = new ResizeObserver(schedule);
  resize.observe(tableScroll);
  view.querySelector('[data-fund-amount-style]').addEventListener('change', event => {
    state.format = event.target.value;
    explorer.updateFormat(view);
    schedule();
  });
  const toggle = view.querySelector('[data-fund-qoq]');
  toggle.hidden = !view.querySelector('.fund-qoq');
  toggle.setAttribute('aria-pressed', String(state.change));
  toggle.addEventListener('click', () => {
    state.change = !state.change;
    toggle.setAttribute('aria-pressed', String(state.change));
    view.toggleAttribute('data-fund-show-change', state.change);
    schedule();
  });
  view.toggleAttribute('data-fund-show-change', state.change);
  sync();
  return () => {
    resize.disconnect();
    if (frameRequest !== undefined) cancelAnimationFrame(frameRequest);
  };
}
