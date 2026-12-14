(() => {
  'use strict';
  const market = window.AccumulatorMarket;
  const model = window.AccumulatorFullPackModel;
  const form = document.getElementById('full-page-form');
  const fields = form.elements;
  const currentButton = document.getElementById('sheet-full');
  const submit = document.getElementById('full-page-download');
  const simulate = document.getElementById('full-page-simulate');
  const copy = document.getElementById('full-page-copy');
  const status = document.getElementById('full-page-status');
  const summary = document.getElementById('full-page-summary');
  const interest = document.getElementById('full-page-interest');
  const format = new Intl.NumberFormat('en-US', {maximumFractionDigits: 6});
  const money = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 2});
  let linked;
  let linkedValues;
  let dirty = false;
  let busy = false;

  function formInput() {
    const values = Object.fromEntries(new FormData(form));
    const input = {type: values.product, startDate: values.startDate, sizing: values.sizing,
      strikeBasis: values.strikeBasis, koBasis: values.koBasis};
    for (const key of ['spot', 'capital', 'strike', 'ko', 'months', 'minimum']) input[key] = fields[key].valueAsNumber;
    return input;
  }

  function manualSelection() {
    const input = formInput();
    return linked && JSON.stringify(input) === linkedValues ? linked : model.manualSelection(input, linked);
  }

  function render() {
    const si = fields.product.value === 'SI';
    simulate.hidden = !si || fields.months.valueAsNumber > 12 || fields.sizing.value !== 'monthly';
    document.getElementById('full-page-rate-field').hidden = !si;
    fields.rate.disabled = !si;
    interest.value = 'With SOFR · ' + (si ? 'Yes' : 'No');
    interest.dataset.enabled = String(si);
    for (const key of ['strike', 'ko']) {
      const usd = fields[key + 'Basis'].value === 'usd';
      fields[key].step = usd ? '0.0001' : '0.01';
      fields[key].max = usd ? '100000' : '1000';
    }
    fields.minimum.max = fields.months.value || '24';
    fields.minimum.setCustomValidity(fields.minimum.valueAsNumber > fields.months.valueAsNumber
      ? 'Guaranteed months must be within the total tenor.' : '');
    summary.hidden = true;
    if (!form.checkValidity()) return;
    try {
      const selection = manualSelection();
      const {quote, simulation} = selection;
      const {funded, reserve, aboveTarget} = model.funding(selection);
      const terms = [
        ['Strike', '$' + format.format(simulation.strike)],
        ['Daily KO', '$' + format.format(simulation.ko)],
        ['Allocation', format.format(simulation.maximum) + ' shares / ' + (simulation.dailyShares ? 'day' : 'month')],
        ['Funded', money.format(funded)]
      ];
      if (quote.quantityWithinBudget) terms.push(['Outside cash', money.format(reserve)]);
      if (aboveTarget > 0) terms.push(['Above target', money.format(aboveTarget)]);
      summary.replaceChildren(...terms.map(([label, value]) => {
        const span = document.createElement('span');
        const strong = document.createElement('b');
        strong.textContent = value;
        span.append(label + ' ', strong);
        return span;
      }));
      summary.hidden = false;
    } catch (error) {
      status.textContent = error.message;
    }
  }

  function loadCurrent(explicit = false) {
    const selection = market.getClientSelection();
    if (!selection) return;
    linked = selection;
    const {quote, spot, capital, startDate} = selection;
    fields.product.value = model.product(quote);
    fields.spot.value = spot;
    fields.capital.value = capital;
    fields.startDate.value = startDate;
    fields.minimum.value = quote.minimum;
    fields.months.value = quote.months;
    fields.sizing.value = quote.sizing === 'daily' ? 'daily' : 'monthly';
    for (const key of ['strike', 'ko']) {
      const usd = quote[key + 'Price'];
      fields[key + 'Basis'].value = usd === undefined ? 'percent' : 'usd';
      fields[key].value = usd ?? quote[key];
    }
    linkedValues = JSON.stringify(formInput());
    dirty = false;
    if (explicit) status.textContent = 'Current pricing loaded.';
    render();
  }

  async function download(selection, rate, button, feedback) {
    if (busy) return;
    if (!selection) {
      feedback.textContent = 'Enter valid pricing terms to prepare the full report.';
      return;
    }
    busy = true;
    const panel = button === currentButton ? currentButton.closest('aside') : form;
    panel.setAttribute('aria-busy', 'true');
    currentButton.setAttribute('aria-busy', 'true');
    currentButton.disabled = submit.disabled = true;
    feedback.textContent = 'Preparing the 17-page PDF…';
    try {
      const report = model.build(selection, rate);
      const sources = await window.AccumulatorFullPackMarket.load(market);
      const now = new Date();
      const pdf = window.AccumulatorFullPackPdf.create(report, sources, now);
      const stamp = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Singapore'}).format(now);
      pdf.save(['NVDA', report.type, 'Accumulator', 'Full-Page', stamp].join('-') + '.pdf');
      const message = sources.prices.fallback
        ? 'PDF downloaded using the saved Hub closes dated ' + sources.prices.daily.at(-1)[0] + '.'
        : '17-page PDF downloaded.';
      feedback.textContent = message + (sources.financials ? '' : ' NVIDIA filings were unavailable for page 2.');
    } catch (error) {
      feedback.textContent = error.message || 'Could not generate the full PDF. Try again.';
    } finally {
      busy = false;
      panel.removeAttribute('aria-busy');
      currentButton.removeAttribute('aria-busy');
      currentButton.disabled = !market.getClientSelection();
      submit.disabled = false;
    }
  }

  copy.addEventListener('click', () => loadCurrent(true));
  simulate.addEventListener('click', () => {
    if (!form.reportValidity()) return;
    try {
      const selection = manualSelection();
      if (selection.manual) window.AccumulatorBetaScenario.loadManualSI(selection);
      else document.getElementById('overview').scrollIntoView({block:'start'});
    } catch (error) {
      status.textContent = error.message;
    }
  });
  form.addEventListener('input', event => {
    if (event.target !== fields.rate) dirty = true;
    status.textContent = '';
    render();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (busy || !form.reportValidity()) return;
    try {
      download(manualSelection(), fields.rate.valueAsNumber, submit, status);
    } catch (error) {
      status.textContent = error.message;
    }
  });
  currentButton.addEventListener('click', () => download(market.getClientSelection(), model.SOFR, currentButton,
    document.getElementById('sheet-full-status')));
  document.addEventListener('accumulator:chart-selection', () => {
    if (!dirty && !busy) queueMicrotask(() => loadCurrent());
  });
  loadCurrent();
})();
