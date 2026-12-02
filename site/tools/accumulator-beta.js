(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const sales = byId('delivery-sales-rows');
  const editor = byId('delivery-sale-editor');
  const [spentBand, refundBand] = document.querySelector('.monthly-cash-bar').children;
  const {shares, money, price} = window.AccumulatorFormat;
  const toCents = amount => Math.round(amount * 100);
  const choices = new Map();
  let quoteId;
  let simulation;
  let onSaleChange;
  let capitalTranches;
  let salePlan;
  let deliveries = [];

  function monthlyLedger(deliverySales, soldBeforeExit) {
    const {exit, payment, rows} = simulation;
    let sharesSoldToDate = 0;
    let cashReceivedToDate = 0;
    return rows.slice(0, exit.month).map(row => {
      const atExit = row.month === exit.month;
      const sale = atExit
        ? {quantity: exit.shares - soldBeforeExit, priceCents: toCents(exit.price)}
        : deliverySales.get(row.month);
      const openingShares = row.shares - row.bought - sharesSoldToDate;
      const sharesSold = sale?.quantity ?? 0;
      const salePriceCents = sale?.priceCents ?? 0;
      const cashReceivedCents = sharesSold * salePriceCents;
      sharesSoldToDate += sharesSold;
      cashReceivedToDate += cashReceivedCents;
      const sharesHeld = row.shares - sharesSoldToDate;
      const holdingsCents = sharesHeld * toCents(row.price);
      const valueCents = holdingsCents + cashReceivedToDate + toCents(row.refunded) + toCents(row.remaining);
      return {openingShares, sharesSold, cashReceivedCents, sharesHeld, salePriceCents,
        holdingsCents, cashReceivedToDate, valueCents, pnlCents: valueCents - toCents(payment)};
    });
  }

  function renderCapital() {
    const {maximum, dailyShares, monthEnds, strike, rows, exit, payment, roundingCash} = simulation;
    const strikeCents = toCents(strike);
    const tranches = rows.map(({month}, index) => {
      const fundedShares = dailyShares ? dailyShares * (monthEnds[index] - (monthEnds[index - 1] ?? 0)) : maximum;
      return {month, fundedShares, quantity:0, delivery:0};
    });
    for (const {month, bought} of rows) {
      let remaining = bought;
      // A KO guarantee top-up can bring forward later tranches to the KO delivery.
      for (let index = month - 1; remaining > 0 && index < tranches.length; index++) {
        const tranche = tranches[index];
        const quantity = Math.min(tranche.fundedShares - tranche.quantity, remaining);
        tranche.quantity += quantity;
        tranche.delivery = month;
        remaining -= quantity;
      }
    }

    byId('monthly-cash-spent').textContent = money(exit.spent);
    byId('monthly-cash-refund').textContent = money(exit.refunded);
    spentBand.style.flexBasis = (100 * exit.spent / payment) + '%';
    refundBand.style.flexBasis = (100 * exit.refunded / payment) + '%';
    capitalTranches = tranches.map(tranche => ({
      ...tranche,
      cashBack: (tranche.fundedShares - tranche.quantity) * strikeCents / 100
    }));
    byId('monthly-cash-tranches').innerHTML = capitalTranches.map(({month, fundedShares, quantity, cashBack}) => {
      const refunded = !quantity ? ' cash-tranche--refunded' : '';
      const returned = money(cashBack);
      return `<article class="cash-tranche${refunded}">
        <span class="cash-tranche-month">M${month}${quantity ? '' : ' · Refund'}</span>
        <strong>${quantity ? shares(quantity) + ' shares' : returned}</strong>
        ${quantity && cashBack >= .5 ? '<span class="cash-tranche-return">' + returned + ' back</span>' : ''}
        <div class="cash-tranche-bar" aria-hidden="true"><span style="width:${100 * quantity / fundedShares}%"></span></div>
      </article>`;
    }).join('');
    byId('monthly-cash-reconcile').textContent = 'Principal check · ' + price(exit.spent) + ' + ' + price(exit.refunded) + ' = ' + price(payment) + '.';
    const rounding = byId('monthly-cash-rounding');
    rounding.hidden = !roundingCash;
    rounding.textContent = 'Cash returned includes ' + price(roundingCash) + ' from rounding the initial payment.';
    const timing = byId('monthly-cash-timing');
    const advanced = tranches.filter(({month, quantity, delivery}) => quantity && delivery < month);
    timing.hidden = !advanced.length;
    timing.textContent = 'Guarantee deliveries brought forward: ' +
      advanced.map(({month, quantity, delivery}) => 'M' + month + ' (' + shares(quantity) + ' shares in M' + delivery + ')').join(', ') + '.';
  }

  function updateSalePlan() {
    const status = byId('delivery-sales-status');
    const scope = byId('delivery-sales-scope');
    const deliverySales = new Map();
    let soldShares = 0;
    let proceedsCents = 0;
    let valid = true;
    for (const delivery of deliveries) {
      const choice = choices.get(delivery.month);
      if (!choice?.sell) continue;
      const quantity = editor ? choice.quantity ?? delivery.bought : delivery.bought;
      const entered = choice.enteredPrice ?? delivery.price.toFixed(2);
      const salePrice = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(entered) ? Number(entered) : NaN;
      const priceCents = toCents(salePrice);
      if (quantity<1 || quantity>delivery.bought || !Number.isFinite(salePrice) ||
          salePrice<0 || salePrice>1000000 || Math.abs(salePrice*100-priceCents)>1e-7) {
        valid = false;
        continue;
      }
      deliverySales.set(delivery.month, {quantity, priceCents});
      soldShares += quantity;
      proceedsCents += quantity * priceCents;
    }

    if (!valid || !Number.isSafeInteger(proceedsCents)) {
      status.textContent = 'Enter a valid price in USD cents for each selected delivery.';
      scope.hidden = true;
      salePlan = null;
      onSaleChange(salePlan);
      return;
    }

    const {exit} = simulation;
    const ledger = monthlyLedger(deliverySales, soldShares);
    const {valueCents: exitValueCents, pnlCents} = ledger.at(-1);
    const remainingShares = exit.shares - soldShares;
    const remainingValueCents = remainingShares * toCents(exit.price);
    scope.hidden = !soldShares;
    status.textContent = soldShares
      ? shares(soldShares) + ' sold early · ' + money(proceedsCents / 100) + ' proceeds'
      : '';
    const transactions = Array.from(deliverySales, ([month, sale]) => ({month, ...sale}));
    salePlan = {deliveries:transactions, soldShares, proceedsCents, remainingShares, remainingValueCents, exitValueCents, pnlCents, ledger};
    onSaleChange(salePlan);
  }

  function render(next, activeQuoteId, saleChange) {
    simulation = next;
    onSaleChange = saleChange;
    const quoteChanged = activeQuoteId !== quoteId;
    if (quoteChanged) choices.clear();
    quoteId = activeQuoteId;

    renderCapital();
    deliveries = simulation.rows.filter(row => row.month < simulation.exit.month && row.bought > 0);
    const eligible = new Set(deliveries.map(row => row.month));
    for (const month of choices.keys()) if (!eligible.has(month)) choices.delete(month);
    if (editor) {
      for (const {month, bought} of deliveries) {
        const choice = choices.get(month);
        if (choice?.quantity > bought) choice.quantity = bought;
      }
      if (editor.open && (quoteChanged || !eligible.has(Number(editor.dataset.month)))) editor.close();
    }
    if (sales) renderLegacySales();
    updateSalePlan();
  }

  function syncLegacyRow(row, delivery) {
    const [sell, salePrice] = row.querySelectorAll('input');
    const preview = salePrice.previousElementSibling;
    salePrice.disabled = !sell.checked;
    salePrice.hidden = !sell.checked;
    preview.hidden = sell.checked;
    preview.textContent = money(Number.isFinite(salePrice.valueAsNumber) ? salePrice.valueAsNumber : delivery.price);
  }

  function renderLegacySales() {
    sales.replaceChildren(...deliveries.map(row => {
      const choice = choices.get(row.month);
      const tr = document.createElement('tr');
      tr.dataset.delivery = row.month;
      tr.innerHTML = `<th scope="row">Month ${row.month}</th><td>${shares(row.bought)}</td>
        <td><label><input type="checkbox" ${choice?.sell ? 'checked' : ''} aria-label="Sell month ${row.month} delivery"></label></td>
        <td><span class="delivery-price-preview"></span><input type="number" aria-label="Month ${row.month} sale price in USD" min="0" max="1000000" step="0.01" required></td>`;
      tr.querySelector('input[type=number]').value = choice?.enteredPrice ?? row.price.toFixed(2);
      syncLegacyRow(tr,row);
      return tr;
    }));
    const empty = byId('delivery-sales-empty');
    empty.hidden = Boolean(deliveries.length);
    empty.textContent = simulation.koDay
      ? 'This path has no delivery before knock-out.'
      : 'This path has no delivery before maturity.';
    byId('delivery-sales-table').hidden = !deliveries.length;
  }

  sales?.addEventListener('input', event => {
    const input = event.target;
    const row = input.closest('tr');
    const month = Number(row.dataset.delivery);
    const choice = choices.get(month) ?? {};
    if (input.type === 'checkbox') choice.sell = input.checked;
    else choice.enteredPrice = input.value;
    choices.set(month, choice);
    syncLegacyRow(row,simulation.rows[month-1]);
    updateSalePlan();
  });

  if (editor) {
    const form = editor.querySelector('form');
    const quantity = form.elements.quantity;
    const salePrice = form.elements.price;
    const priceLabel = salePrice.parentElement;
    const ledger = byId('overviewRows');
    let editedPrice = false;
    const togglePrice = () => {
      const show = quantity.valueAsNumber>0 && quantity.validity.valid;
      priceLabel.hidden = !show;
      salePrice.disabled = !show;
    };
    ledger.addEventListener('click', event => {
      const button = event.target.closest('[data-ledger-sale]');
      if (!button) return;
      const month = Number(button.dataset.ledgerSale);
      const delivery = deliveries.find(row => row.month===month);
      if (!delivery) return;
      const choice = choices.get(month);
      editor.dataset.month = month;
      byId('delivery-sale-title').textContent = 'Sell shares from M'+month;
      byId('delivery-sale-limit').textContent = shares(delivery.bought)+' shares delivered. The price defaults to this month’s modeled close. Enter 0 to clear a sale.';
      quantity.max = delivery.bought;
      quantity.value = choice?.sell ? choice.quantity ?? delivery.bought : '';
      salePrice.value = choice?.enteredPrice ?? delivery.price.toFixed(2);
      editedPrice = choice?.enteredPrice !== undefined;
      togglePrice();
      editor.showModal();
      quantity.focus();
      quantity.select();
    });
    quantity.addEventListener('input',togglePrice);
    salePrice.addEventListener('input',()=>{editedPrice=true;});
    form.addEventListener('submit', event => {
      event.preventDefault();
      const month = Number(editor.dataset.month);
      const delivery = deliveries.find(row => row.month===month);
      if (!delivery) return;
      quantity.max = delivery.bought;
      if (!form.reportValidity()) return;
      const units = quantity.valueAsNumber;
      if (units) choices.set(month,{sell:true,quantity:units,enteredPrice:editedPrice?salePrice.value:undefined});
      else choices.delete(month);
      editor.close();
      updateSalePlan();
    });
    editor.querySelector('[data-cancel-sale]').addEventListener('click',()=>editor.close());
    editor.addEventListener('close', () => {
      ledger.querySelector('[data-ledger-sale="'+editor.dataset.month+'"]')?.focus({preventScroll:true});
    });
  }

  function restoreChoices(activeQuoteId, saved) {
    quoteId = activeQuoteId;
    choices.clear();
    if (!Array.isArray(saved)) return;
    for (const entry of saved) {
      if (!Array.isArray(entry)) continue;
      const [month, choice] = entry;
      if (!Number.isInteger(month) || month < 1 || month > 12 || !choice) continue;
      const price = choice.enteredPrice;
      const units = choice.quantity;
      const quantity = editor && Number.isSafeInteger(units) && units>0 ? units : undefined;
      choices.set(month, {sell:choice.sell===true, quantity, enteredPrice:typeof price==='string'&&price.length<32?price:undefined});
    }
  }
  window.AccumulatorMonthlyCash = {
    render, restoreChoices,
    getOverview: () => ({tranches: capitalTranches, salePlan}),
    captureChoices: () => deliveries.map(({month, price:defaultPrice}) => {
      const {sell=false, quantity, enteredPrice} = choices.get(month) ?? {};
      return [month,{sell, quantity, enteredPrice:enteredPrice ?? (sell ? defaultPrice.toFixed(2) : undefined)}];
    })
  };
})();
