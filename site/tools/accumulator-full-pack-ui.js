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
  const fullPageLength = pdfBuilder.pageCount() + '-page ';
  document.getElementById('full-page-length').textContent = fullPageLength;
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

  const tradeFields = document.getElementById('trade-fields');
  const tradeSource = document.getElementById('trade-source');
  const tradeResult = document.getElementById('trade-result');
  const resetSpot = document.getElementById('trade-reset');
  let tradePrices, loadingTrade, usedOpen = false;
  let normalCapital;
  const opening = () => tradePrices?.opens.get(fields.tradeDate.value);

  function describeSpot() {
    const date = fields.tradeDate.value;
    const open = opening();
    resetSpot.disabled = !open;
    fields.tradeDate.setCustomValidity('');
    if (!tradePrices) {
      tradeSource.textContent = 'Loading NVDA sessions…';
      return;
    }
    const latest = tradePrices.daily.at(-1)[0];
    if (!date) {
      tradeSource.textContent = 'Choose a trading day through ' + latest + ' to load the opening price.';
    } else if (date > latest || !window.NvdaSigmaChart.session(date)) {
      const error = 'Select a trading day on or before ' + latest + '.';
      fields.tradeDate.setCustomValidity(error);
      tradeSource.textContent = error;
    } else {
      tradeSource.textContent = (open ? 'Stock Analysis open $' + format.format(open) +
        (usedOpen ? ' · Edit if your fill differed.' : ' · Using your execution price.') :
        'Open unavailable for this date. Enter your execution price.') + ' Closes through ' + latest + '.';
    }
  }

  function fillOpen() {
    usedOpen = Boolean(opening());
    fields.executedSpot.value = opening() ?? '';
    describeSpot();
  }

  function toggleTrade() {
    const active = fields.traded.checked;
    tradeFields.hidden = tradeFields.disabled = !active;
    for (const key of ['spot','startDate','sizing']) {
      fields[key].disabled = fields[key].closest('label').hidden = active;
    }
    if (active) {
      fields.tradeSofr.checked = fields.product.value === 'SI';
      normalCapital = fields.capital.value;
      if (fields.product.value === 'SN' && fields.capital.value === String(linked?.capital)) fields.capital.value = 300000;
      fields.tradeDate.focus({preventScroll:true});
      describeSpot();
      if (!tradePrices && !loadingTrade) {
        loadingTrade = window.AccumulatorFullPackMarket.tradeData(market).then(prices => {
          tradePrices = prices;
          fields.tradeDate.max = prices.daily.at(-1)[0];
          if (!fields.traded.checked) return;
          if (!fields.executedSpot.value) fillOpen();
          else describeSpot();
          render();
        }).catch(error => {
          loadingTrade = null;
          tradeSource.textContent = error.message + ' Switch Traded off and on to retry.';
        });
      }
    } else {
      fields.capital.value = normalCapital;
      fields.tradeDate.value = fields.executedSpot.value = '';
      usedOpen = false;
    }
    copy.textContent = active ? 'Exit review and use current pricing' : 'Use current pricing';
    setStyle();
  }

  document.getElementById('trade-edit').addEventListener('click', () => {
    fields.executedSpot.focus();
    fields.executedSpot.select();
  });
  resetSpot.addEventListener('click', () => {
    closePreview();
    fillOpen();
    status.textContent = '';
    render();
  });

  function showReview(selection) {
    const v = model.review(selection, tradePrices.daily, fields.rate.valueAsNumber);
    const sim = selection.simulation;
    const title = document.createElement('strong');
    title.textContent = v.status + (v.koDate ? ' on ' + v.koDate + ' at ' + money.format(v.koPrice) :
      v.missing ? ' · missing close on ' + v.missing : v.checked ? ' through ' + v.end : ' on ' + sim.observations[0]);
    const lines = [
      v.calendarDays + ' calendar days since trade · ' + v.sessions + ' trading sessions through ' + v.asOf +
        ' · ' + v.checked + ' closes checked',
      format.format(sim.dailyShares) + ' shares × ' + sim.days + ' days × $' + format.format(sim.strike) +
        ' = ' + money.format(sim.committed) + ' invested',
      v.eligible + (v.eligible === 1 ? ' eligible day × ' : ' eligible days × ') + format.format(sim.dailyShares) + (v.extra ? ' + ' + format.format(v.extra) + ' guaranteed' : '') +
        ' = ' + format.format(v.shares) + ' shares' + (v.missing ? ' before gap' : '') +
        ' · Cost ' + money.format(v.cost) + ' · Value ' + money.format(v.value) + ' at the ' + money.format(v.mark) + ' close' +
        ' · Share P&L ' + money.format(v.pnl),
      (v.koDate ? 'Estimated refund ' : 'Unallocated principal ') + money.format(v.principal) +
        (v.interest !== null ? ' · Estimated SOFR ' + money.format(v.interest) : '') +
        ' · Estimated delivered shares ' + format.format(v.delivered) + '. Check actual settlement with the issuer.'
    ];
    if (v.koDate) lines.push('At KO the shares were worth ' + money.format(v.koValue) +
      '. Estimated release on ' + v.release + ' with ' + money.format(v.principal + (v.interest ?? 0)) + ' total cash.');
    tradeResult.replaceChildren(title, ...lines.map(line => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }));
    tradeResult.dataset.warning = String(Boolean(v.missing || v.koDate || !v.checked));
    if (v.checked) {
      const ledger = document.createElement('details');
      const heading = document.createElement('summary');
      const high = Math.max(...v.closes);
      heading.textContent = 'Review daily closes · Highest ' + money.format(high) + ' on ' +
        sim.observations[v.closes.indexOf(high)] + ' · KO $' + format.format(sim.ko);
      ledger.append(heading);
      ledger.addEventListener('toggle', () => {
        if (!ledger.open || ledger.querySelector('table')) return;
        const table = document.createElement('table');
        const head = table.createTHead().insertRow();
        for (const label of ['Date', 'Close', 'Event', 'New shares', 'Total shares']) {
          const th = document.createElement('th');
          th.textContent = label;
          head.append(th);
        }
        const body = table.createTBody();
        v.closes.forEach((price,i) => {
          const row = body.insertRow();
          const ko = sim.observations[i] === v.koDate;
          const values = [sim.observations[i], money.format(price), ko ? 'KO' : 'Buy',
            format.format(ko ? v.extra : sim.dailyShares), format.format(ko ? v.shares : (i+1)*sim.dailyShares)];
          for (const value of values) row.insertCell().textContent = value;
        });
        const scroll = document.createElement('div');
        scroll.className = 'tableScroll';
        scroll.tabIndex = 0;
        scroll.append(table);
        ledger.append(scroll);
      });
      tradeResult.append(ledger);
    }
    tradeResult.hidden = false;
  }

  function setStyle() {
    styles.forEach(input => { input.checked = input.value === style.id; });
    submit.textContent = (fields.traded.checked ? 'Download Trade Review — ' : 'Download PDF — ') + style.label;
    submit.dataset.pdfStyle = preview.dataset.pdfStyle = style.id;
    currentButton.title = (fields.traded.checked ? 'Download Trade Review — ' : 'Download ' + fullPageLength + 'Full Page PDF — ') + style.label;
    currentButton.setAttribute('aria-label', currentButton.title);
  }

  // Keep the price series, option values and model output together for both designs.
  async function prepare(selection, rate) {
    const now = new Date();
    const key = JSON.stringify([selection, rate, market.getState().latest, stamp.format(now)]);
    if (previewPack?.key === key) return previewPack;
    if (recent?.key === key) return recent;
    const report = model.build(selection, rate);
    const sources = await window.AccumulatorFullPackMarket.load(market, selection.quote.traded ? tradePrices : undefined);
    if (selection.quote.traded) report.review = model.review(selection, sources.prices.daily, rate);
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
        import('./accumulator-full-pack-preview.mjs?v=20261218-traded'), documentFor(pack, theme)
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
    if (fields.traded.checked) {
      if (!tradePrices) throw Error('Wait for NVDA closing prices before preparing the review.');
      Object.assign(input, {traded:true, startDate:values.tradeDate, spot:fields.executedSpot.valueAsNumber,
        opening:opening(), usedOpen, sizing:'daily', includeSofr:fields.tradeSofr.checked});
    }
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
    tradeResult.hidden = true;
    simulate.hidden = fields.traded.checked || !si || fields.months.valueAsNumber > 12 || fields.sizing.value !== 'monthly';
    const withSofr = fields.traded.checked ? fields.tradeSofr.checked : si;
    document.getElementById('trade-sofr').hidden = !fields.traded.checked;
    interest.hidden = fields.traded.checked;
    document.getElementById('full-page-rate-field').hidden = !withSofr;
    fields.rate.disabled = !withSofr;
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
        [quote.traded ? 'Invested capital' : 'Funded', money.format(funded)]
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
      if (quote.traded) showReview(selection);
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
    if (fields.traded.checked) {
      fields.traded.checked = false;
      toggleTrade();
    }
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
    let pageCount;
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
        if (window.matchMedia('(max-width: 580px)').matches && view.querySelector('canvas')) {
          preview.scrollIntoView({block:'start', behavior:'instant'});
        }
      } else {
        const pdf = await documentFor(pack, theme);
        if (button === submit && version !== previewVersion) {
          feedback.textContent = 'Inputs changed during export. Review your terms and download again.';
          return;
        }
        pageCount = pdf.getNumberOfPages();
        const edition = report.review ? 'Trade-Review-' + report.selection.startDate : 'Full-Page';
        pdf.save(['NVDA', report.type, 'Accumulator', edition, theme.filename, stamp.format(now)].join('-') + '.pdf');
      }
      feedback.textContent = [
        previewOnly ? '' : pageCount + '-page PDF downloaded · ' + theme.label + '.',
        sources.prices.fallback ? 'Using saved closes dated ' + sources.prices.daily.at(-1)[0] + '.' : '',
        sources.financials ? '' : 'NVIDIA filings were unavailable for page ' + (report.review ? 3 : 2) + '.'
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
    if (event.target === fields.traded) toggleTrade();
    if (event.target.name === 'product') fields.tradeSofr.checked = fields.product.value === 'SI';
    if (event.target === fields.tradeDate) fillOpen();
    if (event.target === fields.executedSpot) {
      usedOpen = false;
      describeSpot();
    }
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
  currentButton.addEventListener('click', () => {
    if (fields.traded.checked) useForm(submit);
    else download(market.getClientSelection(), model.SOFR, currentButton, sheetStatus);
  });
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
