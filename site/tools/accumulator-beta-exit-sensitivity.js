(() => {
  'use strict';
  const {money, price: exact, shares, rate, returnMoney, quote: quotePercent} = window.AccumulatorFormat;
  const note = 'The table rounds prices and cash to whole dollars, rounds P&L down to whole dollars, and rounds returns to whole percentages.';
  const cents = value => Math.round((value + Number.EPSILON * Math.abs(value)) * 100);
  const cash = value => exact(value / 100);
  const wholeCash = value => money(value / 100);
  const step = (label, value) => ({label, value});
  const tone = value => value > 0 ? 'gain' : value < 0 ? 'loss' : '';
  const finance = window.AccumulatorNvdaFinancialData;
  const valuationNumber = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});
  const multiple = new Intl.NumberFormat('en-US', {maximumFractionDigits: 1});

  function priceLadder({spot, references, bosTarget}) {
    const closingHigh = references.find(({id}) => id === 'closing-high').price;
    const upper = Math.max(300, spot * 1.5, closingHigh * 1.2, (bosTarget || 0) * 1.2);
    const intervals = 12;
    const increment = Math.ceil(upper / intervals / 5) * 5;
    // A reference replaces a nearby rung when both would have the same dollar label.
    const referenceDollars = new Set(references.map(({price}) => Math.round(price)));
    if (!references.some(({price}) => price === 0)) referenceDollars.delete(0);
    const ladder = Array.from({length: intervals + 1}, (_, index) => ({price: index * increment}));
    return [...ladder.filter(({price}) => !referenceDollars.has(price)), ...references]
      .sort((a, b) => a.price - b.price);
  }

  function valuationFigures(sale) {
    const {earningsQuarters, income, balance, periodEnd} = finance;
    const {equity, sharesOutstanding, sharesOutstandingDate} = balance;
    const eps = income.trailingDilutedEps;
    const price = sale / 100;
    const cap = price * sharesOutstanding;
    const capDisplay = cap >= 1e6 ? '$' + valuationNumber.format(cap / 1e6) + 'T'
      : cap > 0 ? '$' + valuationNumber.format(cap / 1e3) + 'B' : '$0';
    const equityLabel = '$' + valuationNumber.format(equity) + ' million';
    const shareLabel = valuationNumber.format(sharesOutstanding) + ' million shares';
    const bookPerShare = equity / sharesOutstanding;
    const priceLabel = exact(price);
    return [
      {
        title: 'Implied market cap', value: capDisplay, valuation: 'market-cap',
        note: 'This estimate uses the same reported share count at every exit price.',
        steps: [
          step('Assumed NVDA exit price', priceLabel + ' per share'),
          step('Common shares outstanding', shareLabel + ' as of ' + sharesOutstandingDate),
          step('Company equity market value', priceLabel + ' × ' + shareLabel + ' = $' + valuationNumber.format(cap) + ' million')
        ]
      },
      {
        title: 'Trailing P/E', value: multiple.format(price / eps) + '×', valuation: 'pe',
        note: 'The denominator uses the last four reported quarters of GAAP diluted earnings per share.',
        steps: [
          step('Assumed NVDA exit price', priceLabel + ' per share'),
          step('Trailing diluted EPS through ' + periodEnd, earningsQuarters.map(q => exact(q.eps)).join(' + ') + ' = ' + exact(eps)),
          step('Price ÷ earnings per share', priceLabel + ' ÷ ' + exact(eps))
        ]
      },
      {
        title: 'Price-to-book (P/B)', value: multiple.format(price / bookPerShare) + '×', valuation: 'pb',
        note: 'The ratio uses unrounded book value per share.',
        steps: [
          step('Shareholders’ equity as of ' + periodEnd, equityLabel),
          step('Book value per share', equityLabel + ' ÷ ' + shareLabel + ' ≈ ' + exact(bookPerShare)),
          step('Price ÷ book value per share', priceLabel + ' ÷ (' + equityLabel + ' ÷ ' + shareLabel + ')')
        ]
      }
    ];
  }

  function returnFigure(title, numerator, denominator, numeratorLabel, denominatorLabel) {
    const percentage = denominator > 0 ? (numerator / denominator) * 100 : NaN;
    const value = (percentage >= .5 ? '+' : '') + rate(percentage);
    const formula = denominator > 0
      ? cash(numerator) + ' ÷ ' + cash(denominator) + ' × 100'
      : 'A positive cost is needed to calculate a return.';
    return {
      title, value, tone: tone(percentage), heat: [denominator > 0 ? numerator : NaN, denominator],
      steps: [
        step(numeratorLabel, cash(numerator)),
        step(denominatorLabel, cash(denominator)),
        step('Percentage calculation', formula)
      ]
    };
  }

  function figuresFor(outcome, {simulation: sim, salePlan, spot, quote}) {
    const {id, label, date, price} = outcome;
    const {remainingShares, soldShares, proceedsCents} = salePlan;
    const {exit} = sim;
    const sale = cents(price), strike = cents(sim.strike);
    const paid = cents(sim.payment), spent = cents(exit.spent), refund = cents(exit.refunded);
    const principal = cents(exit.principalRefund ?? exit.refunded);
    const market = remainingShares * sale;
    const allSales = market + proceedsCents;
    const profit = allSales - spent;
    const value = allSales + refund;
    const pnl = value - paid;
    const exitEvent = sim.koDay ? 'Knock-out on trading day ' + sim.koDay : 'Maturity on trading day ' + exit.day;
    const priceTitles = {
      entry: 'NVDA price at trade entry',
      strike: 'Fixed price paid for each share',
      'modeled-exit': exitEvent + ' · simulated close',
      'closing-high': 'Highest daily close in the 52-week window',
      'bos-target': 'BOS-distributed research target'
    };
    const basis = date ? cash(sale) + ' · ' + date : cash(sale);
    const strikeFormula = cash(cents(spot)) + ' × ' + quotePercent(quote.strike) + ' = ' + cash(strike) + ' per share';
    const saleBreakdown = soldShares
      ? [step('Total share sale proceeds', cash(market) + ' at exit + ' + cash(proceedsCents) + ' from earlier sales = ' + cash(allSales))]
      : [step('Share sale proceeds', cash(market) + ' from the exit sale')];
    const earlierSales = salePlan.deliveries.map(delivery =>
      step('Month ' + delivery.month + ' sale', shares(delivery.quantity) + ' shares × ' + cash(delivery.priceCents) +
        ' = ' + cash(delivery.quantity * delivery.priceCents)));
    const shareCost = shares(exit.shares) + ' shares × ' + cash(strike) + ' strike = ' + cash(spent);

    return [
      {title: label || 'NVDA sale price', value: money(price), steps: [
        step(priceTitles[id] || 'Hypothetical sale price per share', basis),
        ...(id === 'strike' ? [step('Strike calculation', strikeFormula)] : []),
        step('Applied to', 'The ' + shares(remainingShares) + ' shares held until exit.')
      ]},
      {title: 'Shares sold at exit', value: shares(remainingShares), steps: [
        step('Total shares bought', shares(exit.shares) + ' through ' + (sim.koDay ? 'knock-out' : 'maturity')),
        step('Shares already sold', shares(soldShares)),
        step('Shares left at exit', shares(exit.shares) + ' − ' + shares(soldShares) + ' = ' + shares(remainingShares))
      ]},
      {title: 'Market value at exit', value: wholeCash(market), steps: [
        step('Shares sold at exit', shares(remainingShares)),
        step('Sale price per share', cash(sale)),
        step('Exit sale proceeds', shares(remainingShares) + ' × ' + cash(sale) + ' = ' + cash(market))
      ]},
      {title: 'Earlier sale proceeds', value: wholeCash(proceedsCents), hidden: !soldShares, steps: [
        ...earlierSales,
        step('Cash from all earlier sales', cash(proceedsCents))
      ]},
      {title: 'Share profit / loss', value: returnMoney(profit / 100), tone: tone(profit), heat: [profit, paid], steps: [
        ...saleBreakdown,
        step('Cost of shares bought', shareCost),
        step('Share profit / loss', cash(allSales) + ' − ' + cash(spent) + ' = ' + cash(profit))
      ]},
      {title: 'Cash refunded', value: wholeCash(refund), tone: 'refund', refund: refund > 0, steps: [
        step('Original payment', cash(paid)),
        step('Cost of shares bought', shareCost),
        step('Unused principal returned', cash(paid) + ' − ' + cash(spent) + ' = ' + cash(principal)),
        ...(sim.sofr ? [step('Refund including SOFR', cash(principal) + ' principal + ' +
          cash(cents(sim.sofr.total)) + ' SOFR = ' + cash(refund))] : [])
      ]},
      {title: 'Total value', value: wholeCash(value), steps: [
        ...saleBreakdown,
        step('Cash refunded', cash(refund)),
        step('Total value at exit', cash(allSales) + ' + ' + cash(refund) + ' = ' + cash(value))
      ]},
      {title: 'Total P&L', value: returnMoney(pnl / 100), tone: tone(pnl), heat: [pnl, paid], steps: [
        step('Total value including refund', cash(value)),
        step('Original payment', cash(paid)),
        step('Total profit / loss', cash(value) + ' − ' + cash(paid) + ' = ' + cash(pnl))
      ]},
      returnFigure('Return on shares', profit, spent, 'Share profit / loss', 'Cost of shares bought, excluding refunded cash'),
      returnFigure('Return on total invested', pnl, paid, 'Total profit / loss', 'Full original payment, including cash later refunded'),
      ...valuationFigures(sale)
    ];
  }

  // Build whole-dollar PDF scenarios without changing the live ledger or its calculations.
  const pdfState = new WeakMap();
  function pdfRows(body) {
    const state = pdfState.get(body);
    if (!state) return null;
    const {spot,simulation:{ko,strike}} = state;
    const levels = window.AccumulatorFormat.priceLevels({spot,ko,strike},
      priceLadder(state).filter(r=>r.id!=='bos-target').map(r=>r.price));
    return levels.map(level=>{
      const figures = figuresFor(level,state);
      const refs = state.references.filter(r=>['modeled-exit','closing-high'].includes(r.id) &&
        Math.round(r.price)===level.price).map(r=>r.id==='modeled-exit'?'Exit':'52w high');
      const labels = [level.label,...refs].filter(Boolean);
      if (labels.length) figures[0].value += ' · '+labels.join(' / ');
      for (const figure of figures) {
        if (figure.heat) figure.heat = figure.heat[0]<0 ? 'loss' : figure.heat[0]>0 ? 'gain' : '';
      }
      return {figures,highlight:level.highlight};
    });
  }

  function render(body, state) {
    pdfState.set(body,state);
    const heat = window.AccumulatorBetaTable.heat;
    const outcomes = priceLadder(state);
    const rows = outcomes.map(outcome => figuresFor(outcome, state));
    const button = (figure, index) => '<button type="button" class="exit-figure" data-exit-figure="' + index +
      '" aria-haspopup="dialog">' + figure.value + '</button>';
    body.innerHTML = outcomes.map(({id,label}, index) => {
      const [price, ...figures] = rows[index];
      const reference = label ? ' <span class="exit-reference">· ' + label + '</span>' : '';
      const source = id === 'bos-target' && state.bosSource ? '<a data-bos-exit-source>' + reference + '</a>' : reference;
      const cells = figures.map((figure, column) => {
        if (figure.hidden) return '<td hidden></td>';
        const appearance = figure.refund ? ' class="refund-cell"' : figure.heat ? heat(...figure.heat) : '';
        const valuation = figure.valuation ? ' data-exit-valuation="' + figure.valuation + '"' : '';
        return '<td' + appearance + valuation + '>' + button(figure, column + 1) + '</td>';
      }).join('');
      return '<tr' + (id ? ' data-exit-reference="' + id + '"' : '') + '><th scope="row">' + button(price, 0) + source + '</th>' + cells + '</tr>';
    }).join('');
    for (const [index, row] of Array.from(body.rows).entries()) {
      const {label, date} = outcomes[index];
      const sale = rows[index][0].value;
      if (date) row.cells[0].title = date;
      for (const control of row.querySelectorAll('button[data-exit-figure]')) {
        const figure = rows[index][control.dataset.exitFigure];
        control.setAttribute('aria-label', figure.title + ', ' + figure.value + ' · ' + (label || sale + ' exit') + '. Show calculation');
      }
    }
    const sourceLink = body.querySelector('[data-bos-exit-source]');
    if (sourceLink) sourceLink.href = state.bosSource;
    body.onclick = event => {
      const control = event.target.closest('button[data-exit-figure]');
      if (!control) return;
      const row = rows[control.closest('tr').sectionRowIndex];
      const figure = row[control.dataset.exitFigure];
      const {title, value, tone, steps, valuation} = figure;
      const {simulation: sim} = state;
      const exit = sim.koDay ? 'KO on day ' + sim.koDay : 'Maturity';
      window.AccumulatorCalculationDialog.open({
        title, context: row[0].value + ' assumed exit · ' + exit + ' · USD', steps, note: figure.note ?? note,
        result: {value, tone: valuation || tone}, opener: control
      });
    };
  }

  window.AccumulatorBetaExitSensitivity = {render, pdfRows};
})();
