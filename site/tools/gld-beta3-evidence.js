(() => {
  'use strict';
  const root = document.getElementById('nvda-stress-context');
  const fmt = window.AccumulatorFormat;
  root.innerHTML = `<div class="heading"><div><h2 id="gld-beta3-evidence-title">GLD at a lower sale price</h2>
    <p>Test a sale price against your selected GLD quote and compare the size of the move with past GLD declines.</p></div></div>
    <label class="editor">Test sale price · USD<input id="nv-stress-price" type="number" min="0" max="1000000" step="0.01" required></label>
    <div class="gld-beta3-evidence" id="nv-stress-result" aria-live="polite"></div>
    <div id="nv-history-frequency" class="gld-beta3-evidence"></div><p id="nv-history-example" class="small"></p>
    <p class="small"><a href="gold-charts.html">Gold History</a> · <a href="../data/metals/gld.csv" download>Download GLD daily closes</a></p>`;
  const input = root.querySelector('#nv-stress-price');
  const outcome = root.querySelector('#nv-stress-result');
  const frequency = root.querySelector('#nv-history-frequency');
  const coverage = root.querySelector('#nv-history-example');
  let manual = false;

  function render() {
    const selection = window.AccumulatorMarket?.getClientSelection();
    const market = window.AccumulatorMarket?.getState();
    if (!selection || !market?.latest) return;
    const context = window.AccumulatorMarket.getStressContext();
    if (!manual) input.value = (context?.exitPrice ?? market.latest[1] * .75).toFixed(2);
    const price = input.valueAsNumber;
    frequency.replaceChildren();
    coverage.textContent = '';
    if (!input.checkValidity() || !Number.isFinite(price)) {
      outcome.textContent = 'Enter a valid GLD sale price.';
      return;
    }
    const {simulation, quote} = selection;
    const fullShares = simulation.dailyShares * simulation.days;
    if (price >= simulation.ko) {
      outcome.textContent = `This price reaches the ${fmt.price(simulation.ko)} knock-out. Use the price path to test when buying stops.`;
    } else {
      const profit = (Math.round(price * 100) - Math.round(simulation.strike * 100)) * fullShares / 100;
      outcome.innerHTML = `<strong class="${profit < 0 ? 'negative' : 'positive'}">${fmt.returnMoney(profit)} P&L</strong>
        <p class="nv-work small">Assuming no knock-out, ${fmt.shares(fullShares)} GLD shares are acquired at ${fmt.price(simulation.strike)} and sold at ${fmt.price(price)}. The quote runs for ${quote.months} months.</p>`;
    }
    const report = AccumulatorHistoryRisk.analyze(market.ordered, market.latest[0], market.latest[1], price);
    if (!report) {
      coverage.textContent = 'Choose a price below the latest GLD close to see past declines of that size.';
      return;
    }
    const summary = document.createElement('p');
    summary.className = 'small';
    summary.textContent = `${fmt.price(price)} is ${report.declinePct.toFixed(2)}% below the GLD close on ${market.latest[0]}.`;
    frequency.append(summary);
    const rows = report.rows.filter(row => row.total && row.months === quote.months);
    for (const row of rows) {
      const pair = document.createElement('div');
      pair.className = 'metrics nv-frequency-pair';
      for (const [count, label] of [[row.endHits, 'Ended down this much'], [row.touchHits, 'A month closed down this much']]) {
        const card = document.createElement('article');
        const value = document.createElement('strong');
        const text = document.createElement('span');
        value.textContent = `${count} of ${row.total}`;
        text.textContent = `${row.months}M windows · ${label}`;
        card.append(value, text);
        pair.append(card);
      }
      frequency.append(pair);
    }
    coverage.textContent = `Completed monthly GLD closes from ${report.startMonth} to ${report.endMonth}. Windows overlap. Counts describe past closes.`;
  }

  input.addEventListener('input', () => { manual = true; render(); });
  document.addEventListener('accumulator:stress-context', render);
  render();
})();
