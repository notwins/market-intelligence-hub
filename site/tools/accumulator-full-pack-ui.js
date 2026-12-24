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
  const modeHint = document.getElementById('full-page-mode');
  const standardHint = 'Build the ' + fullPageLength + 'NVDA report with company research. Turn on Traded to review an executed accumulator.';
  modeHint.textContent = standardHint;
  const storage = window.AccumulatorBetaStorage;
  const styles = document.querySelectorAll('.pack-styles input');
  const sheetStatus = document.getElementById('sheet-full-status');
  const previewButton = document.getElementById('full-page-preview');
  const preview = document.getElementById('nvda-pack-report');
  const view = document.getElementById('nvda-pack-view');
  const feedback = document.getElementById('nvda-pack-feedback');
  const url = new URL(location.href);
  const linkPanel = document.getElementById('accumulator-links');
  const linkOutput = document.getElementById('accumulator-share-url');
  const linkKeys = ['product', 'spot', 'capital', 'startDate', 'strike', 'strikeBasis', 'ko', 'koBasis',
    'minimum', 'months', 'sizing', 'modelShares', 'rate', 'packStyle', 'tradeDate', 'executedSpot',
    'fundingMode', 'dailyShares', 'salePct', 'rollover', 'settledShares', 'refund', 'settlementDate'];
  let openSharedPdf = false;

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
  let style = themes.select(url.searchParams.get('reportStyle') || storage.read('nvdaReportStyle', 'swiss-grid'));
  let recent, previewPack, viewer;
  let previewVersion = 0;
  const format = new Intl.NumberFormat('en-US', {maximumFractionDigits: 6});
  const money = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 2});
  let linked;
  let linkedValues;
  let sharedPath;
  let dirty = false;
  let busy = false;
  let waitingForPrices = Boolean(market.historyReady);
  let hubRefreshPending = waitingForPrices;
  let pendingHubHash = "";

  const tradeFields = document.getElementById('trade-fields');
  const tradeSource = document.getElementById('trade-source');
  const tradeResult = document.getElementById('trade-result');
  const tradeDetails = document.getElementById('trade-plan-details');
  const settledFields = ['settledShares', 'refund', 'settlementDate'];
  const bookedOnly = ['dailyShares', ...settledFields];
  const optionalNumbers = ['dailyShares', 'settledShares', 'refund', 'salePct', 'rollover'];
  const isBooked = () => fields.traded.checked && fields.fundingMode.value === 'booked';
  function fundingControls() {
    const booked = isBooked();
    for (const key of bookedOnly) fields[key].disabled = !booked;
    fields.dailyShares.closest('label').hidden = !booked;
    document.getElementById('trade-settlement').hidden = !booked;
    document.getElementById('full-page-capital-label').textContent = booked ? 'Booked amount · USD' : 'Target budget · USD';
    document.getElementById('trade-basis-note').textContent = booked
      ? 'Uses the full booking. Enter daily shares from the confirmation or we estimate whole shares within the amount.'
      : 'Rounds daily shares up to meet a target. Modelled funding can exceed your budget.';
    tradeDetails.querySelector('summary').textContent = booked
      ? 'Daily shares, KO plan and issuer settlement' : 'Sale and rollover plan';
  }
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
    fundingControls();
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
      for (const key of [...bookedOnly, 'rollover']) fields[key].value = '';
      fields.salePct.value = fields.salePct.defaultValue;
      fields.fundingMode.value = 'booked';
      tradeDetails.open = false;
      tradeResult.replaceChildren();
      recent = undefined;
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
    const pages = pdfBuilder.pageCount({review:v});
    modeHint.textContent = v.koDate
      ? 'KO review · ' + pages + ' pages. Trade and return plan, price history, volatility, company profile and customer revenue.'
      : 'Trade review · ' + pages + ' pages. ' + (v.missing || !v.checked ? 'Waiting for complete price observations.' : 'Includes current results, scenarios and company research.');
    const title = document.createElement('strong');
    title.textContent = v.status + (v.koDate ? ' on ' + v.koDate + ' at ' + money.format(v.koPrice) :
      v.missing ? ' · missing close on ' + v.missing : v.checked ? ' through ' + v.end : ' on ' + sim.observations[0]);
    const lines = [
      v.calendarDays + ' calendar days since trade · ' + v.sessions + ' trading sessions through ' + v.asOf +
        ' · ' + v.checked + ' closes checked',
      format.format(sim.dailyShares) + ' shares × ' + sim.days + ' days × $' + format.format(sim.strike) +
        ' = ' + money.format(sim.committed) + ' full purchase commitment',
      v.eligible + (v.eligible === 1 ? ' eligible day × ' : ' eligible days × ') + format.format(sim.dailyShares) + (v.extra ? ' + ' + format.format(v.extra) + ' guaranteed' : '') +
        ' = ' + format.format(v.shares) + ' shares' + (v.missing ? ' before gap' : '') +
        ' · Cost ' + money.format(v.cost) + ' · Value ' + money.format(v.value) + ' at the ' + money.format(v.mark) + ' close' +
        ' · Share P&L ' + money.format(v.pnl),
      (v.koDate ? 'Estimated refund ' : 'Unallocated principal ') + money.format(v.principal) +
        (v.interest !== null ? ' · Estimated SOFR ' + money.format(v.interest) : '') +
        ' · Estimated delivered shares ' + format.format(v.delivered) + '. Check actual settlement with the issuer.'
    ];
    if (v.plan) {
      const p = v.plan;
      const signed = x => (x > 0 ? '+' : '') + money.format(x);
      const rate = x => (x > 0 ? '+' : '') + x.toFixed(2) + '%';
      const figures = document.createElement('div');
      figures.className = 'ko-figures';
      const items = [
        [p.confirmed ? 'Confirmed refund' : 'Estimated refund', money.format(p.refund)],
        [p.confirmed ? 'Confirmed shares' : 'Estimated shares', format.format(p.shares)],
        ['Paper P&L at KO', signed(p.koGain)],
        ['On capital at KO', rate(p.koCapitalReturn)]
      ];
      for (const [label, value] of items) {
        const entry = document.createElement('div');
        const amount = document.createElement('b');
        amount.textContent = value;
        entry.append(label, amount);
        figures.append(entry);
      }
      lines.splice(1, lines.length - 1,
        (p.confirmed ? 'Issuer settlement · ' + p.settlementDate : 'Modelled release · ' + v.release + '. Confirm shares, cash and timing with the issuer.') +
        ' Principal excludes interest.' + (v.interest !== null ? ' Estimated SOFR ' + money.format(v.interest) + '.' : ''),
        'Share cost ' + money.format(p.cost) + ' · Latest value ' + money.format(v.value) + ' at ' + money.format(v.mark) +
        ' · Latest paper P&L ' + signed(p.currentGain) + '.',
        'Illustration · ' + (p.shares ? 'Sell at ' + money.format(p.sale) + ' (' + rate(p.salePct) + ' above KO) for ' +
        signed(p.gain) + ' before costs. ' : '') + 'Review a rollover near ' + money.format(p.rollover) + '.');
      if (selection.quote.fundingMode === 'target' && sim.committed > selection.capital) {
        lines.unshift('Target sizing increased modelled funding by ' + money.format(sim.committed-selection.capital) +
          '. Use Booked amount to review an existing investment.');
      }
      tradeResult.replaceChildren(title, figures);
    } else {
      tradeResult.replaceChildren(title);
    }
    tradeResult.append(...lines.map(line => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }));
    tradeResult.dataset.warning = String(Boolean(v.missing || !v.checked || (selection.quote.fundingMode === 'target' && sim.committed > selection.capital)));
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
        const showQuantity = !v.plan?.confirmed;
        for (const label of ['Date', 'Close', 'Event', ...(showQuantity ? ['New shares', 'Total shares'] : [])]) {
          const th = document.createElement('th');
          th.textContent = label;
          head.append(th);
        }
        const body = table.createTBody();
        v.closes.forEach((price,i) => {
          const row = body.insertRow();
          const ko = sim.observations[i] === v.koDate;
          const values = [sim.observations[i], money.format(price), ko ? 'KO' : showQuantity ? 'Buy' : 'Below KO'];
          if (showQuantity) values.push(format.format(ko ? v.extra : sim.dailyShares), format.format(ko ? v.shares : (i+1)*sim.dailyShares));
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
    submit.textContent = (fields.traded.checked ? 'Download Trade Review · ' : 'Download Full Page PDF · ') + style.label;
    currentButton.textContent = 'Full Page · ' + style.label;
    submit.dataset.pdfStyle = preview.dataset.pdfStyle = currentButton.dataset.pdfStyle = style.id;
    currentButton.title = (fields.traded.checked ? 'Download Trade Review — ' : 'Download ' + fullPageLength + 'Full Page PDF — ') + style.label;
    currentButton.setAttribute('aria-label', currentButton.title);
  }

  // Each design renders the same dated inputs and scenario calculations.
  async function prepare(selection, rate) {
    const now = new Date();
    const key = JSON.stringify([selection, rate, market.getState().latest, window.MarketPrices?.version?.(), Math.floor(now.getTime() / 60000)]);
    if (previewPack?.key === key) return previewPack;
    if (recent?.key === key) return recent;
    const report = model.build(selection, rate);
    const sources = await window.AccumulatorFullPackMarket.load(market, selection.quote.traded ? tradePrices : undefined);
    if (selection.quote.traded) report.review = model.review(selection, sources.prices.daily, rate);
    // Reuse the dated price-chart overlay and freeze it with the preview.
    if (market.getBosTarget) {
      const fair = await Promise.race([market.getBosTarget().catch(() => null),
        new Promise(resolve => setTimeout(resolve, 2500))]);
      if (fair?.value > 0 && fair.date <= (report.review?.asOf ?? sources.prices.daily.at(-1)?.[0])) sources.fairValue = {...fair};
    }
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

  async function showPreview(pack, page = 1) {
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
        import('./accumulator-full-pack-preview.mjs?v=20261223-report-designs'), documentFor(pack, theme)
      ]);
      if (version !== previewVersion) return;
      viewer ??= module.createPreview({view, feedback, picker:document.getElementById('nvda-pack-page'),
        previous:document.getElementById('nvda-pack-prev'), next:document.getElementById('nvda-pack-next')});
      await viewer.load(pdf.output('arraybuffer'), page);
    } catch (error) {
      if (version === previewVersion) feedback.textContent = error.message || 'Preview unavailable. Try the PDF download.';
    }
  }

  styles.forEach(input => input.addEventListener('change', () => {
    style = themes.select(input.value);
    setStyle();
    const saved = storage.write('nvdaReportStyle', style.id);
    if (url.searchParams.has('reportStyle')) {
      const current = new URL(location.href);
      current.searchParams.delete('reportStyle');
      history.replaceState(history.state, '', current);
    }
    if (!busy && !waitingForPrices && !saved) status.textContent = sheetStatus.textContent = 'This browser could not remember the PDF style.';
    if (previewPack) showPreview(previewPack, Number(document.getElementById('nvda-pack-page').value) || 1);
  }));

  function formInput() {
    const values = Object.fromEntries(new FormData(form));
    const input = {type: values.product, startDate: values.startDate, sizing: values.sizing,
      strikeBasis: values.strikeBasis, koBasis: values.koBasis};
    for (const key of ['spot', 'capital', 'strike', 'ko', 'months', 'minimum']) input[key] = fields[key].valueAsNumber;
    if (!fields.traded.checked && values.modelShares) input.modelShares = fields.modelShares.valueAsNumber;
    if (fields.traded.checked) {
      if (!tradePrices) throw Error('Wait for NVDA closing prices before preparing the review.');
      Object.assign(input, {traded:true, startDate:values.tradeDate, spot:fields.executedSpot.valueAsNumber,
        opening:opening(), usedOpen, sizing:'daily', includeSofr:fields.tradeSofr.checked,
        fundingMode:values.fundingMode, settlementDate:values.settlementDate || undefined});
      for (const key of optionalNumbers) {
        if (values[key]) input[key] = fields[key].valueAsNumber;
      }
    }
    return input;
  }

  function manualSelection() {
    const input = formInput();
    return linked && JSON.stringify(input) === linkedValues ? linked : model.manualSelection(input, linked, sharedPath);
  }

  function showBudgetHelp(amount) {
    const target = fields.capital.valueAsNumber;
    const interval = fields.traded.checked || fields.sizing.value === 'daily' ? 'trading day' : 'month';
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
    modeHint.textContent = fields.traded.checked ? 'Enter the executed terms to check for a KO and prepare a trade review.' : standardHint;
    tradeResult.hidden = true;
    simulate.hidden = fields.traded.checked || fields.months.valueAsNumber > 12;
    simulate.textContent = 'Run simulation';
    const customShares = !fields.traded.checked && fields.sizing.value === 'daily';
    fields.modelShares.disabled = fields.modelShares.closest('label').hidden = !customShares;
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
        [isBooked() ? 'Booked amount' : quote.traded ? 'Modelled funding' : 'Funded', money.format(funded)]
      ];
      if (quote.quantityWithinBudget && !isBooked()) terms.push(['Outside cash', money.format(reserve)]);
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
    sharedPath = undefined;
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
    fields.modelShares.value = quote.dailyShares ?? '';
    fields.modelShares.disabled = fields.sizing.value !== 'daily';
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
      const {report, sources} = pack.snapshot;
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
        pdf.save(pdf.accumulatorFilename);
      }
      feedback.textContent = [
        previewOnly ? '' : pageCount + '-page PDF downloaded · ' + theme.label + '.',
        sources.prices.fallback ? 'Using saved closes dated ' + sources.prices.daily.at(-1)[0] + '.' : '',
        sources.financials ? '' : 'NVIDIA filings were unavailable for page ' + (report.review?.koDate ? 5 : report.review ? 3 : 2) + '.'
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
      if (selection.manual) window.AccumulatorBetaScenario.loadManualTerms(selection, formInput(), fields.rate.valueAsNumber, sharedPath);
      else document.getElementById('overview').scrollIntoView({block:'start'});
    } catch (error) {
      status.textContent = error.message;
    }
  });
  form.addEventListener('input', event => {
    if (event.target.name === 'packStyle') return;
    linkOutput.hidden = true;
    openSharedPdf = false;
    closePreview();
    if (event.target !== fields.rate) {
      dirty = true;
      sharedPath = undefined;
    }
    if (event.target === fields.traded) toggleTrade();
    if (event.target === fields.fundingMode) fundingControls();
    if (fields.traded.checked && ['tradeDate', 'product'].includes(event.target.name)) {
      for (const key of [...bookedOnly, 'rollover']) fields[key].value = '';
    }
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
  async function copyShareLink(action, output, feedback, anchor) {
    if (!form.reportValidity()) return;
    try {
      const selection = manualSelection();
      const {quote, spot, capital, startDate, simulation} = selection;
      const input = formInput();
      const terms = new URLSearchParams({
        v: '2', p: model.product(quote), d: startDate,
        m: quote.months, g: quote.minimum, k: input.strike, ko: input.ko
      });
      if (input.strikeBasis === 'usd') terms.set('ku', 'usd');
      if (input.koBasis === 'usd') terms.set('bu', 'usd');
      terms.set('s', spot);
      const shares = quote.dailyShares ?? (quote.traded ? simulation.dailyShares : undefined);
      if (shares) terms.set('q', shares);
      else terms.set('a', capital);
      if (quote.sizing !== 'daily') terms.set('z', 'monthly');
      if (model.product(quote) === 'SI' && fields.rate.valueAsNumber !== model.SOFR && !fields.rate.disabled) {
        terms.set('r', fields.rate.value);
      }
      const scenarioMonth = /^KO at month (\d+)$/.exec(selection.path || '')?.[1];
      if (scenarioMonth && simulation.koDay === simulation.monthEnds[Number(scenarioMonth) - 1]) {
        terms.set('km', scenarioMonth);
      }
      if (action === 'pdf') terms.set('pdf', '1');
      else if (anchor === 'report') terms.set('report', '1');
      const target = new URL(location.pathname, location.origin);
      target.hash = terms;
      output.value = target.href;
      output.hidden = false;
      output.select();
      try {
        await navigator.clipboard.writeText(target.href);
        feedback.textContent = action === 'pdf' ? 'PDF preview link copied.' : 'Simulation link copied.';
      } catch {
        feedback.textContent = 'Select and copy the link above.';
      }
    } catch (error) {
      feedback.textContent = error.message;
    }
  }

  linkPanel.addEventListener('click', event => {
    const action = event.target.dataset.accumulatorLink;
    if (action) copyShareLink(action, linkOutput, status, 'report');
  });

  for (const button of document.querySelectorAll('[data-current-accumulator-link]')) {
    button.addEventListener('click', () => {
      const feedback = document.getElementById('accumulator-setup-link-status');
      const selection = market.getClientSelection();
      if (!selection) {
        feedback.textContent = 'Enter valid pricing before creating a link.';
        return;
      }
      loadCurrent(true);
      fields.rate.value = selection.quote.sofrRate ?? model.SOFR;
      copyShareLink(button.dataset.currentAccumulatorLink,
        document.getElementById('accumulator-current-share-url'), feedback, 'simulator');
    });
  }

  function restoreCompactTerms(fragment, hubSpot) {
    const read = key => fragment.get(key) ?? '';
    const product = read('p');
    const sizing = read('z') === 'monthly' ? 'monthly' : 'daily';
    const shares = read('q') ? Number(read('q')) : null;
    const amount = Number(read('a'));
    const spot = usesHubSpot(fragment) ? hubSpot : Number(read('s'));
    const date = read('d');
    const parsedDate = new Date(date + 'T00:00:00Z');
    if (!['SN', 'SI'].includes(product) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(+parsedDate) || parsedDate.toISOString().slice(0, 10) !== date ||
        date < '0001-01-01' || date > '9997-12-31' || !Number.isFinite(spot) || spot <= 0 ||
        (shares !== null ? (!Number.isSafeInteger(shares) || shares < 1 || sizing !== 'daily')
          : (!Number.isFinite(amount) || amount <= 0))) {
      throw Error('Check the link for a trade date, valid terms and an amount or shares per day.');
    }

    dirty = true;
    linked = null;
    linkedValues = null;
    if (fields.traded.checked) {
      fields.traded.checked = false;
      toggleTrade();
    }
    const values = {
      product, spot, startDate: date, strike: read('k'), ko: read('ko'),
      strikeBasis: read('ku') === 'usd' ? 'usd' : 'percent',
      koBasis: read('bu') === 'usd' ? 'usd' : 'percent',
      months: read('m'), minimum: read('g'), sizing,
      rate: product === 'SI' && read('r') ? read('r') : model.SOFR,
      capital: shares !== null ? 1 : amount,
      modelShares: sizing === 'daily' ? (shares ?? 1) : ''
    };
    for (const [key, value] of Object.entries(values)) fields[key].value = value;
    fields.modelShares.disabled = sizing !== 'daily';
    if (sizing === 'daily') {
      const oneOrMore = model.manualSelection(formInput());
      if (shares !== null) {
        fields.capital.value = oneOrMore.simulation.committed.toFixed(2);
      } else {
        fields.modelShares.value = Math.ceil(amount / oneOrMore.simulation.committed - 1e-10);
      }
    }
    render();
    if (!form.checkValidity()) throw Error('The linked values are outside the supported range.');
    const koMonth = read('km') ? Number(read('km')) : null;
    if (koMonth !== null) {
      const {simulation} = manualSelection();
      const triggerDay = simulation.monthEnds[koMonth - 1];
      if (!Number.isInteger(koMonth) || koMonth < 1 || !triggerDay) {
        throw Error('The linked KO month must be within the tenor.');
      }
      const triggerPrice = (Math.floor(simulation.ko * 100 + 1e-8) + 1) / 100;
      const belowKO = Math.max(0, Math.min(spot, (Math.ceil(simulation.ko * 100 - 1e-8) - 1) / 100));
      const daily = Array.from({length: simulation.days}, (_, i) => i + 1 >= triggerDay ? triggerPrice : belowKO);
      sharedPath = {daily, label: 'KO at month ' + koMonth, month: koMonth};
    }
    const selection = manualSelection();
    openSharedPdf = read('pdf') === '1';
    if (!openSharedPdf && read('report') !== '1' && selection.quote.months <= 12) {
      window.AccumulatorBetaScenario.loadManualTerms(selection, formInput(), fields.rate.valueAsNumber, sharedPath);
      if (koMonth === null) document.getElementById('setup').scrollIntoView({block:'start'});
      document.getElementById('accumulator-setup-link-status').textContent =
        koMonth === null ? 'Linked terms loaded.' : 'Linked KO scenario · month ' + koMonth + '.';
    } else {
      document.getElementById('full-page-pdf').scrollIntoView({block:'start'});
      status.textContent = 'Linked terms loaded.';
    }
  }

  function usesHubSpot(fragment) {
    return fragment.get('spot') === 'hub' || (fragment.get('v') === '2' && !fragment.has('s'));
  }

  function restoreSharedLink() {
    const fragment = new URLSearchParams(location.hash.slice(1));
    const shared = fragment.get('accu');
    const compact = fragment.get('v') === '2';
    if (!shared && !compact) return;
    const useHubSpot = usesHubSpot(fragment);
    if (useHubSpot && (waitingForPrices || hubRefreshPending)) {
      pendingHubHash = location.hash;
      return;
    }
    const hubState = useHubSpot ? market.getState() : undefined;
    const latest = hubState?.latest;
    const hubSpot = Array.isArray(latest) && typeof latest[0] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(latest[0])
      && Number.isFinite(latest[1]) && latest[1] > 0 ? Number(latest[1].toFixed(2)) : undefined;
    closePreview();
    openSharedPdf = false;
    sharedPath = undefined;
    try {
      if (compact) {
        restoreCompactTerms(fragment, hubSpot);
        if (useHubSpot) describeLinkedHubSpot(hubState);
        return;
      }
      if (shared.length > 28000) throw Error('Invalid accumulator link.');
      const saved = JSON.parse(shared);
      if (saved?.version !== 1 || !saved.values || !['SI', 'SN'].includes(saved.values.product)) {
        throw Error('Unsupported accumulator link.');
      }
      dirty = true;
      linked = null;
      linkedValues = null;
      if (fields.traded.checked && saved.traded !== true) {
        fields.traded.checked = false;
        toggleTrade();
      }
      for (const key of linkKeys) {
        if (key !== 'packStyle' && typeof saved.values[key] === 'string' && saved.values[key].length <= 48) {
          fields[key].value = saved.values[key];
        }
      }
      if (saved.traded === true) {
        const capital = fields.capital.value;
        fields.traded.checked = true;
        toggleTrade();
        fields.capital.value = capital;
        fields.tradeSofr.checked = saved.tradeSofr === true;
      }
      if (useHubSpot && saved.traded !== true) {
        if (!Number.isFinite(hubSpot) || hubSpot <= 0) throw Error('Hub spot is unavailable.');
        fields.spot.value = hubSpot;
        fields.modelShares.value = '';
      }
      const schedule = saved.schedule;
      const months = fields.months.valueAsNumber;
      if (!saved.traded && validSchedule(schedule, months)) {
        linked = {quote: {product:fields.product.value, months}, startDate:fields.startDate.value, simulation:schedule};
      }
      if (useHubSpot && linked && fields.sizing.value === 'daily' && fields.strikeBasis.value === 'percent') {
        const fullCostPerDailyShare = hubSpot * fields.strike.valueAsNumber / 100 * schedule.days;
        if (fullCostPerDailyShare > 0 && fields.capital.valueAsNumber > 0) {
          fields.modelShares.value = Math.ceil(fields.capital.valueAsNumber / fullCostPerDailyShare - 1e-10);
        }
      }
      if (!useHubSpot && linked && Array.isArray(saved.path?.daily) && saved.path.daily.length === schedule.days &&
          saved.path.daily.every(price => Number.isFinite(price) && price >= 0 && price <= 1000000)) {
        sharedPath = {daily:saved.path.daily, label:typeof saved.path.label === 'string' ? saved.path.label.slice(0, 180) : undefined};
      }
      if (typeof saved.values.packStyle === 'string') style = themes.select(saved.values.packStyle);
      setStyle();
      render();
      openSharedPdf = fragment.get('view') === 'pdf';
      if (!openSharedPdf && fragment.get('anchor') === 'simulator' &&
          !fields.traded.checked && months <= 12 && form.checkValidity()) {
        window.AccumulatorBetaScenario.loadManualTerms(manualSelection(), formInput(), fields.rate.valueAsNumber, sharedPath);
        document.getElementById('setup').scrollIntoView({block:'start'});
        document.getElementById('accumulator-setup-link-status').textContent = 'Linked terms loaded.';
      } else {
        document.getElementById('full-page-pdf').scrollIntoView({block:'start'});
        status.textContent = 'Linked terms loaded.';
      }
      if (useHubSpot && saved.traded !== true) describeLinkedHubSpot(hubState);
    } catch {
      loadCurrent(true);
      status.textContent = 'This accumulator link could not be loaded.';
    }
  }

  function describeLinkedHubSpot(state) {
    if (!state?.latest) return;
    const source = state.source === 'Hub feed' ? 'Hub close' : 'Saved Hub close (refresh unavailable)';
    const note = source + ' · ' + state.latest[0] + ' · $' + Number(state.latest[1]).toFixed(2);
    const setupStatus = document.getElementById('accumulator-setup-link-status');
    setupStatus.textContent = note;
    status.textContent = note;
    if (state.source !== 'Hub feed') openSharedPdf = false;
  }

  function validSchedule(schedule, months) {
    const validDate = (date, i, dates) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number.isFinite(Date.parse(date)) && date > (dates[i-1] || fields.startDate.value);
    return Number.isInteger(schedule?.days) && schedule.days >= months && schedule.days <= 750 &&
      Array.isArray(schedule.monthEnds) && schedule.monthEnds.length === months && schedule.monthEnds.at(-1) === schedule.days &&
      schedule.monthEnds.every((day, i, ends) => Number.isInteger(day) && day > (ends[i-1] || 0)) &&
      Array.isArray(schedule.observations) && schedule.observations.length === schedule.days && schedule.observations.every(validDate);
  }

  async function openLinkedReport() {
    if (!openSharedPdf) return;
    if (loadingTrade) await loadingTrade;
    if (!openSharedPdf) return;
    openSharedPdf = false;
    if (form.checkValidity()) useForm(previewButton);
    else status.textContent = 'Check the linked inputs, then select Preview PDF.';
  }

  function cancelPendingHubLink() {
    if (!pendingHubHash) return;
    pendingHubHash = '';
    const note = 'Linked Hub refresh cancelled by your edit. Reopen the link to load current pricing.';
    status.textContent = document.getElementById('accumulator-setup-link-status').textContent = note;
  }
  // Do not let a delayed feed overwrite user-entered values or a different link.
  for (const type of ['input', 'change']) {
    document.addEventListener(type, event => {
      if (event.isTrusted && (event.target instanceof HTMLInputElement ||
          event.target instanceof HTMLSelectElement)) cancelPendingHubLink();
    }, true);
  }
  copy.addEventListener('click', cancelPendingHubLink);
  simulate.addEventListener('click', cancelPendingHubLink);
  setStyle();
  loadCurrent();
  restoreSharedLink();
  window.addEventListener('hashchange', () => {
    pendingHubHash = '';
    restoreSharedLink();
    if (!waitingForPrices) openLinkedReport();
  });
  // Current pricing starts with the saved series. Let the existing initial
  // refresh settle before capturing the first report, with a bounded offline wait.
  if (waitingForPrices) {
    currentButton.setAttribute('aria-busy', 'true');
    currentButton.disabled = submit.disabled = previewButton.disabled = true;
    const message = 'Loading current pricing…';
    status.textContent = sheetStatus.textContent = message;
    const refresh = Promise.resolve(market.historyReady).catch(() => {}).then(() => {
      hubRefreshPending = false;
      if (!waitingForPrices && pendingHubHash === location.hash && pendingHubHash) {
        pendingHubHash = '';
        restoreSharedLink();
        openLinkedReport();
      }
    });
    Promise.race([refresh, new Promise(resolve => setTimeout(resolve, 10000))]).finally(() => {
      waitingForPrices = false;
      currentButton.removeAttribute('aria-busy');
      currentButton.disabled = !market.getClientSelection();
      submit.disabled = previewButton.disabled = false;
      if (status.textContent === message) status.textContent = '';
      if (sheetStatus.textContent === message) sheetStatus.textContent = '';
      if (pendingHubHash && pendingHubHash === location.hash) {
        if (hubRefreshPending) {
          const note = 'Linked Hub price still loading. No linked terms applied yet; you can enter a fixed price.';
          status.textContent = document.getElementById('accumulator-setup-link-status').textContent = note;
        } else {
          pendingHubHash = '';
          restoreSharedLink();
        }
      }
      openLinkedReport();
    });
  } else openLinkedReport();
})();


