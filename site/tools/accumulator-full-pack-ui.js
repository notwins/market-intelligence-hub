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
  const budgetHelp = document.getElementById('full-page-budget-help');
  const budgetNote = document.getElementById('full-page-budget-note');
  const oneShare = document.getElementById('full-page-one-share');
  const thousands = document.getElementById('full-page-thousands');
  const interest = document.getElementById('full-page-interest');
  const themes = window.AccumulatorFullPackThemes;
  const pdfBuilder = window.AccumulatorFullPackPdf;
  const storage = window.AccumulatorBetaStorage;
  const styles = document.querySelectorAll('.pack-styles input');
  const sheetStatus = document.getElementById('sheet-full-status');
  const previewButton = document.getElementById('full-page-preview');
  const preview = document.getElementById('nvda-pack-report');
  const view = document.getElementById('nvda-pack-view');
  const feedback = document.getElementById('nvda-pack-feedback');
  const stamp = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Singapore'});
  const url = new URL(location.href);
  // Charts above the form expand as data arrives. Keep a fresh deep link
  // in view on browsers without scroll anchoring until the reader interacts.
  if (url.hash === '#full-page-pdf' && performance.getEntriesByType('navigation')[0]?.type === 'navigate') {
    const target = document.getElementById('full-page-pdf');
    const pending = new AbortController();
    const observer = new ResizeObserver(() => target.scrollIntoView({block:'start'}));
    const stop = () => {
      observer.disconnect();
      pending.abort();
    };
    for (const event of ['pointerdown', 'keydown', 'wheel', 'hashchange', 'pagehide']) {
      window.addEventListener(event, stop, {passive:true, signal:pending.signal});
    }
    observer.observe(target.closest('main'));
    setTimeout(stop, 10000);
  }
  let style = themes.get(url.searchParams.get('reportStyle') || storage.read('nvdaReportStyle', 'classic-ivory'));
  let recent, previewPack, viewer;
  let previewVersion = 0;
  const format = new Intl.NumberFormat('en-US', {maximumFractionDigits: 6});
  const money = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 2});
  let linked;
  let linkedValues;
  let dirty = false;
  let busy = false;
  let waitingForPrices = Boolean(market.historyReady);

  function setStyle() {
    styles.forEach(input => { input.checked = input.value === style.id; });
    submit.textContent = 'Download PDF — ' + style.label;
    submit.dataset.pdfStyle = preview.dataset.pdfStyle = style.id;
    currentButton.setAttribute('aria-label', 'Full Page (17-page PDF) — ' + style.label);
    currentButton.title = 'Download Full Page PDF — ' + style.label;
  }

  // Keep the price series, option values and model output together for both designs.
  async function prepare(selection, rate) {
    const now = new Date();
    const key = JSON.stringify([selection, rate, market.getState().latest, stamp.format(now)]);
    if (previewPack?.key === key) return previewPack;
    if (recent?.key === key) return recent;
    const report = model.build(selection, rate);
    const sources = await window.AccumulatorFullPackMarket.load(market);
    recent = {key, snapshot: pdfBuilder.prepare(report, sources, now), pdfs:new Map()};
    return recent;
  }

  function documentFor(pack, theme) {
    if (!pack.pdfs.has(theme.id)) {
      const result = pdfBuilder.render(pack.snapshot, theme).catch(error => {
        pack.pdfs.delete(theme.id);
        throw error;
      });
      pack.pdfs.set(theme.id, result);
    }
    return pack.pdfs.get(theme.id);
  }

  function closePreview() {
    previewVersion++;
    preview.hidden = true;
    previewPack = undefined;
    previewButton.setAttribute('aria-expanded', 'false');
    previewButton.textContent = 'Preview PDF';
    viewer?.clear();
  }

  async function showPreview(pack) {
    const version = ++previewVersion;
    const theme = style;
    previewPack = pack;
    preview.hidden = false;
    previewButton.setAttribute('aria-expanded', 'true');
    previewButton.textContent = 'Hide preview';
    document.getElementById('nvda-pack-edition').textContent = pack.snapshot.report.type + ' · ' + theme.label;
    viewer?.clear();
    feedback.textContent = 'Loading report preview…';
    try {
      const [module, pdf] = await Promise.all([
        import('./accumulator-full-pack-preview.mjs?v=20261215-styles'), documentFor(pack, theme)
      ]);
      if (version !== previewVersion) return;
      viewer ??= module.createPreview({view, feedback, picker:document.getElementById('nvda-pack-page'),
        previous:document.getElementById('nvda-pack-prev'), next:document.getElementById('nvda-pack-next')});
      await viewer.load(pdf.output('arraybuffer'));
    } catch (error) {
      if (version === previewVersion) feedback.textContent = error.message || 'Preview unavailable. Try the PDF download.';
    }
  }

  styles.forEach(input => input.addEventListener('change', () => {
    style = themes.get(input.value);
    setStyle();
    const saved = storage.write('nvdaReportStyle', style.id);
    if (url.searchParams.has('reportStyle')) {
      const current = new URL(location.href);
      current.searchParams.delete('reportStyle');
      history.replaceState(history.state, '', current);
    }
    if (!busy && !waitingForPrices && !saved) status.textContent = sheetStatus.textContent = 'This browser could not remember the PDF style.';
    if (previewPack) showPreview(previewPack);
  }));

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

  function showBudgetHelp(amount) {
    const target = fields.capital.valueAsNumber;
    const interval = fields.sizing.value === 'daily' ? 'trading day' : 'month';
    const message = money.format(target) + ' is the total budget. One share per ' + interval +
      ' over the full term requires ' + money.format(amount) + '.';
    budgetHelp.hidden = false;
    budgetNote.textContent = message;
    fields.capital.setCustomValidity(message);
    oneShare.value = amount;
    oneShare.textContent = 'Use ' + money.format(amount);
    const scaled = Math.round(target * 1000);
    thousands.hidden = scaled <= amount || scaled > Number(fields.capital.max);
    thousands.value = scaled;
    thousands.textContent = 'Use $' + format.format(scaled) + ' (×1,000)';
  }

  for (const button of [oneShare, thousands]) {
    button.addEventListener('click', () => {
      fields.capital.value = button.value;
      fields.capital.dispatchEvent(new Event('input', {bubbles:true}));
      submit.focus({preventScroll:true});
    });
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
    budgetHelp.hidden = true;
    budgetNote.textContent = '';
    fields.capital.setCustomValidity('');
    if (!form.checkValidity()) return;
    try {
      const selection = manualSelection();
      const {quote, simulation} = selection;
      const {funded, reserve, aboveTarget} = model.funding(selection);
      const terms = [
        ['Strike', '$' + format.format(simulation.strike)],
        ['Daily KO', '$' + format.format(simulation.ko)],
        ['Allocation', format.format(simulation.maximum) + (simulation.maximum === 1 ? ' share / ' : ' shares / ') + (simulation.dailyShares ? 'day' : 'month')],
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
      if (error.oneShareBudget) return showBudgetHelp(error.oneShareBudget);
      status.textContent = error.message;
    }
  }

  function loadCurrent(explicit = false) {
    const selection = market.getClientSelection();
    if (!selection) return;
    if (explicit || (previewPack && JSON.stringify(selection) !== JSON.stringify(linked))) closePreview();
    if (explicit) recent = undefined;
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
    if (busy || waitingForPrices) return;
    if (!selection) {
      feedback.textContent = 'Enter valid pricing terms to prepare the full report.';
      return;
    }
    const theme = style;
    const previewOnly = button === previewButton;
    busy = true;
    const panel = button === currentButton ? currentButton.closest('aside') : form;
    panel.setAttribute('aria-busy', 'true');
    currentButton.setAttribute('aria-busy', 'true');
    currentButton.disabled = submit.disabled = previewButton.disabled = true;
    feedback.textContent = 'Preparing ' + theme.label + '…';
    try {
      const version = previewVersion;
      // An open preview is the authority for its download. Editing any input
      // or picking new current terms invalidates it in the listeners below.
      const pack = button === submit && previewPack ? previewPack : await prepare(selection, rate);
      const {report, sources, now} = pack.snapshot;
      if (previewOnly) {
        if (version !== previewVersion) return;
        await showPreview(pack);
        if (previewPack !== pack) return;
      } else {
        const pdf = await documentFor(pack, theme);
        pdf.save(['NVDA', report.type, 'Accumulator', 'Full-Page', theme.filename, stamp.format(now)].join('-') + '.pdf');
      }
      feedback.textContent = [
        previewOnly ? '' : '17-page PDF downloaded · ' + theme.label + '.',
        sources.prices.fallback ? 'Using saved Hub closes dated ' + sources.prices.daily.at(-1)[0] + '.' : '',
        sources.financials ? '' : 'NVIDIA filings were unavailable for page 2.'
      ].filter(Boolean).join(' ');
    } catch (error) {
      feedback.textContent = error.message || 'Could not generate the full PDF. Try again.';
    } finally {
      busy = false;
      panel.removeAttribute('aria-busy');
      currentButton.removeAttribute('aria-busy');
      currentButton.disabled = !market.getClientSelection();
      submit.disabled = previewButton.disabled = false;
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
    if (event.target.name === 'packStyle') return;
    closePreview();
    if (event.target !== fields.rate) dirty = true;
    status.textContent = '';
    render();
  });
  function useForm(button) {
    if (busy || !form.reportValidity()) return;
    try {
      download(previewPack?.snapshot.report.selection ?? manualSelection(), fields.rate.valueAsNumber, button, status);
    } catch (error) {
      status.textContent = error.message;
    }
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    useForm(submit);
  });
  previewButton.addEventListener('click', () => preview.hidden ? useForm(previewButton) : closePreview());
  currentButton.addEventListener('click', () => download(market.getClientSelection(), model.SOFR, currentButton, sheetStatus));
  document.addEventListener('accumulator:chart-selection', () => {
    if (!dirty && !busy) queueMicrotask(() => loadCurrent());
  });
  setStyle();
  loadCurrent();
  // Current pricing starts with the saved series. Let the existing initial
  // refresh settle before capturing the first report, with a bounded offline wait.
  if (waitingForPrices) {
    currentButton.setAttribute('aria-busy', 'true');
    currentButton.disabled = submit.disabled = previewButton.disabled = true;
    const message = 'Loading current pricing…';
    status.textContent = sheetStatus.textContent = message;
    Promise.race([market.historyReady, new Promise(resolve => setTimeout(resolve, 10000))]).finally(() => {
      waitingForPrices = false;
      currentButton.removeAttribute('aria-busy');
      currentButton.disabled = !market.getClientSelection();
      submit.disabled = previewButton.disabled = false;
      if (status.textContent === message) status.textContent = '';
      if (sheetStatus.textContent === message) sheetStatus.textContent = '';
    });
  }
})();
