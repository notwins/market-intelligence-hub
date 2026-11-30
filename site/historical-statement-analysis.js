/* Match explicit statement labels and calculate with unrounded source amounts. */
const metric = (statement, patterns, meaning, change = false) => ({ statement, patterns, meaning, change });
export const metrics = {
  revenue: metric('income', [/^(?:total )?(?:net )?(?:revenue[s]?|sales|turnover)$/], 'Sales earned from goods or services during the period. Revenue is the denominator in profit and operating cash flow margins.', true),
  cost: metric('income', [/^(?:total )?(?:cost of (?:revenue|sales|goods sold)|cost of revenues)$/], 'Direct costs of making or delivering the goods and services sold. Revenue less these costs is gross profit.'),
  gross: metric('income', [/^gross profit$/, /^gross profit loss$/], 'Revenue left after direct costs, before operating expenses, interest and income taxes.', true),
  opex: metric('income', [/^total operating expenses$/, /^operating expenses$/], 'Operating costs such as research, selling and administration. These generally follow gross profit in the income statement.'),
  operating: metric('income', [/^(?:total )?(?:operating (?:income|profit)(?: loss)?|income from operations|profit from operations)$/], 'Profit from the company’s operations after direct costs and operating expenses. Interest and income taxes generally appear below this line.', true),
  pretax: metric('income', [/^(?:income|profit|earnings) before (?:income )?tax(?:es)?$/], 'Profit before the income tax charge for the reporting period.'),
  tax: metric('income', [/^(?:income tax expense|provision for income tax(?:es)?|income taxes)$/], 'Income tax expense or benefit recognized in this period. Cash taxes paid can differ.'),
  interest: metric('income', [/^interest expense(?:s)?$/], 'Interest charged on borrowings during the period. Interest coverage compares it with operating profit.'),
  net: metric('income', [/^consolidated net income$/, /^(?:total )?net income(?: loss| from continuing operations)?$/, /^net (?:income after non controlling minority interests|income attributable to parent|profit)$/], 'Profit remaining after operating costs, other income and expenses, and taxes. The filing indicates whether this amount includes noncontrolling interests.', true),
  eps: metric('income', [/^(?:diluted earnings per share|diluted eps|earnings per share diluted|diluted net income per share)$/], 'Earnings per share after potential dilution from instruments such as options and convertible securities.'),
  cash: metric('balance', [/^cash and cash equivalents$/], 'Cash and highly liquid short-term investments that meet the company’s cash-equivalent policy.', true),
  receivables: metric('balance', [/^(?:net )?(?:accounts|trade)(?: and other)? receivables?(?: net| current)?$/], 'Amounts customers or other counterparties owe the company, generally shown net of allowances.'),
  inventory: metric('balance', [/^inventor(?:y|ies)(?: net)?$/], 'Goods, materials and work in progress held for production or sale.'),
  currentAssets: metric('balance', [/^total current assets$/, /^current assets$/], 'Assets expected to turn into cash or be used within the operating cycle or within a year. Compare this total with current liabilities for short-term liquidity.', true),
  assets: metric('balance', [/^total assets$/], 'The resources the company controls at the period end, measured using the accounting basis in the filing.', true),
  currentLiabilities: metric('balance', [/^total current liabilities$/, /^current liabilities$/], 'Obligations due within the operating cycle or within a year. These are the denominator of the current ratio.', true),
  liabilities: metric('balance', [/^total liabilities$/], 'All recognized obligations to third parties, including debt and operating items such as payables.', true),
  equity: metric('balance', [/^total equity$/, /^(?:total )?(?:shareholders|stockholders|shareholders s|stockholders s) equity$/], 'The residual interest in the company’s assets after liabilities. The filing indicates the treatment of any noncontrolling interests.', true),
  debt: metric('balance', [/^total (?:interest bearing |financial )?debt$/], 'The reported total of debt outstanding. Definitions can vary by source, including the treatment of leases.', true),
  shortDebt: metric('balance', [/^(?:total current debt|current debt|short term debt|short term borrowings)$/], 'Borrowings classified as current under the company’s reporting policy.'),
  longDebt: metric('balance', [/^(?:total non current debt|non current debt|long term debt|long term debt non current|long term debt net of current portion)$/], 'Borrowings classified as non-current under the company’s reporting policy.'),
  ocf: metric('cash', [/^(?:total )?(?:net )?cash (?:flow(?:s)? from(?: used in)? operating activities(?: indirect| direct)?|(?:provided by|used in|generated from|from) operating activities|from operations)$/, /^(?:net )?operating cash flow$/], 'Cash produced or used by the company’s operating activities. It reflects differences between accounting profit and cash receipts or payments.', true),
  icf: metric('cash', [/^(?:total )?(?:net )?cash (?:flow(?:s)? from(?: used in)? investing activities|(?:provided by|used in|generated from|from) investing(?: activities)?)$/, /^investing cash flow$/], 'Net cash spent on or received from investments, long-lived assets and business acquisitions or disposals.'),
  financing: metric('cash', [/^(?:total )?(?:net )?cash (?:flow(?:s)? from(?: used in)? financing activities|(?:provided by|used in|generated from|from) financing(?: activities)?)$/, /^financing cash flow$/], 'Net cash from financing activities, such as borrowing, debt repayments, dividends and share buybacks.'),
  capex: metric('cash', [/^(?:capital expenditures|(?:purchases?|payments for (?:the )?purchase) of property plant and equipment|purchases related to property and equipment and intangible assets)$/], 'Cash spent to acquire long-lived operating assets. The reported label shows whether the line also includes intangible assets.', true),
  endCash: metric('cash', [/^(?:total )?cash(?: and cash equivalents)?(?: at|,)? end of (?:the )?(?:period|year)$/], 'Closing cash on the cash flow statement. The filing may include restricted cash or other reconciling components.', true)
};

const normalize = label => label.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function metricFor(kind, label) {
  const key = normalize(label);
  return Object.keys(metrics).find(id => metrics[id].statement === kind && metrics[id].patterns.some(pattern => pattern.test(key)));
}

const quarter = /^Q([1-4]) (\d{4})$/;
const year = /^(?:FY )?(\d{4})$/;
const half = /^(\d{4})-H([12])$/;
export const periodRank = label => {
  const q = quarter.exec(label);
  if (q) return Number(q[2]) * 4 + Number(q[1]);
  const h = half.exec(label);
  if (h) return Number(h[1]) * 2 + Number(h[2]);
  const y = year.exec(label);
  return y ? Number(y[1]) : NaN;
};
export function periodText(label) {
  const q = quarter.exec(label);
  if (q) return 'Fiscal quarter ' + q[1] + ' of ' + q[2];
  const h = half.exec(label);
  if (h) return 'Fiscal half ' + h[2] + ' of ' + h[1];
  const y = year.exec(label);
  return y ? 'Fiscal year ' + y[1] : label;
}
export const cumulative = filing => /year.to.date/i.test(filing?.basis ?? '') && !/derived from/i.test(filing.basis);
const asOf = period => period?.filing?.end;
function sameEnd(first, second) {
  return !asOf(first) || !asOf(second) || asOf(first) === asOf(second);
}

const compactScales = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K'], [1, '']];
const digits = Array.from({length: 9}, (_, maximumFractionDigits) => new Intl.NumberFormat('en-GB', { maximumFractionDigits }));
const number = (value, places) => digits[places].format(value);
export const exactAmount = value => Number.isFinite(value) ? number(value, 8) : '—';

export function amountText(value, unit, style = 'compact') {
  if (!Number.isFinite(value)) return '—';
  if (unit === 'per share') {
    const digits = !value || Math.abs(value) >= 1 ? 2 : Math.min(8, Math.max(2, Math.ceil(-Math.log10(Math.abs(value))) + 1));
    return number(value, digits);
  }
  if (style === 'millions') {
    const scaled = value / 1e6;
    return scaled && Math.abs(scaled) < 0.005 ? (scaled < 0 ? '−<0.01' : '<0.01') : number(scaled, 2);
  }
  let index = compactScales.findIndex(([factor]) => Math.abs(value) >= factor);
  if (index < 0) index = compactScales.length - 1;
  let [factor, suffix] = compactScales[index];
  let scaled = value / factor;
  let digits = Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2;
  if (index > 0 && Math.abs(scaled) >= 1000 - 0.5 / 10 ** digits) {
    [factor, suffix] = compactScales[index - 1];
    scaled = value / factor;
    digits = 2;
  }
  return (scaled && Math.abs(scaled) < 0.005 ? (scaled < 0 ? '−<0.01' : '<0.01') : number(scaled, digits)) + suffix;
}
export function ratioText(result) {
  return result.unit === '%' ? number(result.value * 100, 1) + '%' : number(result.value, 2) + '×';
}
export const signedAmount = (value, unit, style) =>
  (value > 0 ? '+' : value < 0 ? '−' : '') + amountText(Math.abs(value), unit, style);
export const signedPercent = value =>
  (value > 0 ? '+' : value < 0 ? '−' : '') + number(Math.abs(value), 1) + '%';

export function unitFor(report, row) {
  const label = report.rows[row][1];
  if (/weighted.average|shares outstanding|shares used/i.test(label)) return 'shares';
  if (/per share|per ads|\b(?:eps|dps)\b/i.test(label)) return 'per share';
  return report.units?.[row] || report.currency || 'reported units';
}

export function changeFor(kind, report, row, column) {
  const label = report.periods[column];
  const name = report.rows[row][1];
  const key = metricFor(kind, name);
  if (!quarter.test(label) || !metrics[key]?.change || (kind === 'cash' && !report.filings)) return null;
  const priorColumns = report.periods.flatMap((candidate, index) =>
    quarter.test(candidate) && periodRank(candidate) === periodRank(label) - 1 ? [index] : []);
  if (priorColumns.length !== 1) return null;
  const [priorIndex] = priorColumns;
  if (kind === 'cash' && [column, priorIndex].some(index => cumulative(report.filings?.[index]))) return null;
  const [, , values] = report.rows[row];
  const value = values[column], prior = values[priorIndex];
  if (![value, prior].every(Number.isFinite)) return null;
  const delta = value - prior;
  return { delta, percent: prior > 0 ? delta / prior * 100 : null, prior, period: report.periods[priorIndex] };
}

const ratio = (group, name, formula, meaning, numerator, denominator, unit = '%') =>
  ({ group, name, formula, meaning, numerator, denominator, unit });
const ratios = [
  ratio('Profitability', 'Gross margin', 'Gross profit ÷ Revenue', 'The share of revenue left after direct costs.', 'gross', 'revenue'),
  ratio('Profitability', 'Operating margin', 'Operating income ÷ Revenue', 'The share of revenue left after direct costs and operating expenses.', 'operating', 'revenue'),
  ratio('Profitability', 'Net margin', 'Net income ÷ Revenue', 'The share of revenue left as profit after expenses and tax.', 'net', 'revenue'),
  ratio('Profitability', 'Return on assets', 'Net income ÷ Average total assets', 'Profit earned relative to the average asset base over the selected period.', 'net', 'averageAssets'),
  ratio('Profitability', 'Return on equity', 'Net income ÷ Average total equity', 'Profit earned relative to the average equity base over the selected period.', 'net', 'averageEquity'),
  ratio('Liquidity', 'Current ratio', 'Current assets ÷ Current liabilities', 'The amount of current assets for each unit of current liabilities.', 'currentAssets', 'currentLiabilities', '×'),
  ratio('Financing', 'Liabilities to assets', 'Total liabilities ÷ Total assets', 'The share of assets funded by all liabilities, including operating obligations.', 'liabilities', 'assets'),
  ratio('Financing', 'Debt to equity', 'Reported total debt ÷ Total equity', 'The amount of reported debt for each unit of equity.', 'debt', 'equity', '×'),
  ratio('Financing', 'Interest coverage', 'Operating income ÷ Interest expense', 'The number of times operating profit covers interest expense.', 'operating', 'interest', '×'),
  ratio('Cash flow', 'Operating cash flow margin', 'Operating cash flow ÷ Revenue', 'Operating cash generated for each unit of revenue over the same period.', 'ocf', 'revenue'),
  ratio('Cash flow', 'Free cash flow margin', '(Operating cash flow − Capital spending) ÷ Revenue', 'Operating cash remaining after the capital spending identified below, relative to revenue.', 'freeCash', 'revenue')
];

const averageMetrics = { averageAssets: 'assets', averageEquity: 'equity' };
const financial = unit => !['shares', 'per share'].includes(unit);
const cell = (report, row, column, id) => ({
  id, label: report.rows[row][1], value: report.rows[row][2][column], unit: unitFor(report, row),
  period: report.periods[column], filing: report.filings?.[column], statement: metrics[id].statement, basisCurrency: report.dataCurrency
});

function findMetric(reports, id, period) {
  const detail = metrics[id];
  const report = reports[detail.statement];
  if (!report) return null;
  const exact = report.periods.flatMap((label, index) => periodRank(label) === periodRank(period.label) ? [index] : []);
  if (exact.length !== 1) return null;
  const [column] = exact;
  if (detail.statement === 'cash' && quarter.test(period.label) && (!report.filings || cumulative(report.filings[column]))) return null;
  if (!sameEnd(period, { filing: report.filings?.[column] })) return null;
  for (const pattern of detail.patterns) {
    const matches = report.rows.flatMap(([, label, amounts], row) =>
      Number.isFinite(amounts[column]) && pattern.test(normalize(label)) ? [cell(report, row, column, id)] : []);
    if (!matches.length) continue;
    return matches.every(item => item.value === matches[0].value && item.unit === matches[0].unit) ? matches[0] : null;
  }
  return null;
}

function findOperand(reports, key, period) {
  if (key === 'debt') {
    const total = findMetric(reports, key, period);
    if (total) return total;
    const current = findMetric(reports, 'shortDebt', period);
    const longTerm = findMetric(reports, 'longDebt', period);
    // A direct statement split can establish that both balances are separate debt buckets.
    const dereference = input => input?.filing?.rows.some(([path, label]) =>
      label === input.label && path === (input.id === 'longDebt' ? 'Non-current liabilities' : 'Current liabilities'));
    if (!dereference(current) || !dereference(longTerm) || current.unit !== longTerm.unit ||
        normalize(current.label) !== 'total current debt' && current.filing.rows.some(([path, label]) =>
          path === 'Current liabilities' && label !== current.label && /debt|borrowings/i.test(label))) return null;
    return { label: 'Current and non-current debt', value: current.value + longTerm.value,
      unit: current.unit, basisCurrency: current.basisCurrency, inputs: [current, longTerm] };
  }
  if (key === 'freeCash') {
    const operating = findMetric(reports, 'ocf', period);
    const spending = findMetric(reports, 'capex', period);
    if (!operating || !spending || operating.unit !== spending.unit) return null;
    return { label: 'Calculated free cash flow', value: operating.value - Math.abs(spending.value),
      unit: operating.unit, basisCurrency: operating.basisCurrency, inputs: [operating, spending] };
  }
  const averageMetric = averageMetrics[key];
  if (!averageMetric) return findMetric(reports, key, period);
  const current = findMetric(reports, averageMetric, period);
  const previousLabel = reports.balance?.periods.find(label => periodRank(label) === periodRank(period.label) - 1);
  const previous = previousLabel ? findMetric(reports, averageMetric, { label: previousLabel }) : null;
  if (!current || !previous || previous.unit !== current.unit) return null;
  if (asOf({ filing: current.filing }) && previous.filing?.end) {
    const days = (Date.parse(current.filing.end) - Date.parse(previous.filing.end)) / 86400000;
    const [min, max] = quarter.test(period.label) ? [75, 110] : half.test(period.label) ? [155, 215] : [330, 400];
    if (days < min || days > max) return null;
  }
  return {
    label: key === 'averageAssets' ? 'Average total assets' : 'Average total equity',
    value: (current.value + previous.value) / 2, unit: current.unit, basisCurrency: current.basisCurrency, inputs: [previous, current]
  };
}

export function ratioPeriods(reports) {
  const slots = new Map();
  for (const report of Object.values(reports)) {
    report.periods.forEach((label, index) => {
      const rank = periodRank(label);
      if (Number.isFinite(rank) && !slots.has(rank)) slots.set(rank, { label, filing: report.filings?.[index] });
    });
  }
  return [...slots.values()].sort((a, b) => periodRank(b.label) - periodRank(a.label));
}

export function ratioResults(reports, period) {
  return ratios.map(definition => {
    const top = findOperand(reports, definition.numerator, period);
    const bottom = findOperand(reports, definition.denominator, period);
    let value = null;
    const inputs = [top, bottom];
    if (top && bottom && financial(top.unit) && top.unit === bottom.unit && top.basisCurrency === bottom.basisCurrency && sameEnd(top, bottom)) {
      const divisor = definition.denominator === 'interest' ? Math.abs(bottom.value) : bottom.value;
      if (divisor > 0 && Number.isFinite(top.value / divisor)) value = top.value / divisor;
    }
    const formula = top?.inputs && definition.numerator === 'debt' ? '(Current debt + Non-current debt) ÷ Total equity' : definition.formula;
    return { ...definition, value, inputs, formula };
  });
}

const components = { debt: ['shortDebt', 'longDebt'], freeCash: ['ocf', 'capex'] };
const uses = (ratio, id) => [ratio.numerator, ratio.denominator].some(key =>
  key === id || averageMetrics[key] === id || components[key]?.includes(id));
export const ratioUses = id => ratios.filter(ratio => uses(ratio, id));
export function relevantExample(reports, period, id, amount) {
  return ratioResults(reports, period).find(result =>
    uses(result, id) && result.value !== null && result.inputs.flatMap(input => input.inputs || [input])
      .some(input => input.id === id && input.value === amount && periodRank(input.period) === periodRank(period.label)));
}
