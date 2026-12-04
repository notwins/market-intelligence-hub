(() => {
  'use strict';

  const panel = document.getElementById('nvda-option-chain');
  if (!panel) return;
  const elem = id => document.getElementById(id);
  const model = window.NvdaPutModel;
  const form = elem('oc-controls');
  const spotInput = elem('oc-spot');
  const results = elem('oc-results');
  const error = elem('oc-error');
  const table = elem('oc-prices');
  const dialog = elem('oc-detail');
  const defaults = [[10, 'days'], [20, 'days'], [1, 'months'], [2, 'months'], [3, 'months']];
  const amountFormat = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});
  const usd = new Intl.NumberFormat('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const fullDate = new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'});
  const dateText = iso => fullDate.format(new Date(iso + 'T00:00:00Z'));
  const valueText = n => n > 0 && n < 0.005 ? '&lt;0.01' : usd.format(n);

  function showError(message) {
    results.hidden = true;
    error.textContent = message;
    error.hidden = false;
  }
  if (!model) {
    showError('The pricing model could not load. Refresh to retry.');
    return;
  }
  const rows = model.snapshot;
  let columns = [];
  let prices = [];

  const inputs = defaults.map(([amount, unit], index) => {
    const slot = document.createElement('div');
    const id = 'oc-horizon-' + (index + 1);
    slot.className = 'oc-slot';
    slot.innerHTML = '<label for="' + id + '">Horizon ' + (index + 1) + '</label>' +
      '<div><input id="' + id + '" type="number" min="0" step="1" inputmode="numeric" required>' +
      '<select aria-label="Time unit for horizon ' + (index + 1) + '"><option value="days">Days</option>' +
      '<option value="months">Months</option></select></div>';
    const input = slot.querySelector('input');
    const select = slot.querySelector('select');
    input.defaultValue = String(amount);
    select.querySelector('[value="' + unit + '"]').defaultSelected = true;
    elem('oc-horizons').append(slot);
    return {input, select};
  });

  function readColumns(spot) {
    const fixed = [
      {label: 'Snapshot', date: model.baseDate, spot: model.baseSpot, observed: true},
      {label: 'Immediately', date: model.baseDate, spot}
    ];
    return fixed.concat(inputs.map(({input, select}) => {
      const amount = input.valueAsNumber;
      const unit = select.value;
      const labelUnit = amount === 1 ? unit.slice(0, -1) : unit;
      return {label: '+' + amount + ' ' + labelUnit, date: model.dateAfter(amount, unit), spot};
    }));
  }

  function fillTable(totals) {
    const header = col => '<th scope="col">' + col.label + '<small>' + dateText(col.date) + '</small></th>';
    table.tHead.innerHTML = '<tr><th scope="col">Tenor<small>Listed expiry</small></th>' + columns.map(header).join('') + '</tr>';
    table.tBodies[0].innerHTML = rows.map((row, ri) => {
      const cells = prices[ri].map((n, ci) => {
        if (n === null) return '<td><span class="oc-expired">Expired</span></td>';
        const spokenPrice = n > 0 && n < 0.005 ? 'below 0.01' : usd.format(n);
        const label = row.tenor + 'M, ' + columns[ci].label + ', ' + spokenPrice + ' US dollars per share';
        return '<td><button class="oc-price" type="button" data-row="' + ri + '" data-col="' + ci +
          '" aria-label="' + label + '">' + valueText(n) + '</button></td>';
      });
      return '<tr><th scope="row">' + row.tenor + 'M<small>' + dateText(row.expiry) + '</small></th>' + cells.join('') + '</tr>';
    }).join('');
    const rowOf = (label, values) => '<tr><th scope="row">' + label + '</th>' +
      values.map(n => '<td>' + valueText(n) + '</td>').join('') + '</tr>';
    table.tFoot.innerHTML = rowOf('Sum', totals) + rowOf('Average ÷ 12', totals.map(total => total / rows.length));
  }

  function render() {
    const spot = spotInput.valueAsNumber;
    if (!spotInput.validity.valid || !Number.isFinite(spot)) {
      showError('Enter a share price of zero or more to calculate the scenario.');
      return;
    }
    for (const [i, {input, select}] of inputs.entries()) {
      const max = select.value === 'months' ? 1200 : 36525;
      input.max = String(max);
      if (!input.validity.valid || !Number.isSafeInteger(input.valueAsNumber)) {
        showError('Horizon ' + (i + 1) + ' needs a whole number from 0 to ' + max + ' ' + select.value + '.');
        return;
      }
    }
    columns = readColumns(spot);
    const unique = new Map();
    prices = rows.map(row => {
      if (!unique.has(row.expiry)) {
        const dates = new Map();
        unique.set(row.expiry, columns.map(col => {
          if (col.observed) return row.quote;
          if (!dates.has(col.date)) dates.set(col.date, model.priceAt(row, spot, col.date));
          return dates.get(col.date);
        }));
      }
      return unique.get(row.expiry);
    });
    const totals = columns.map((_, ci) => prices.reduce((sum, row) => sum + (row[ci] ?? 0), 0));
    const averages = totals.map(sum => sum / rows.length);
    const peak = Math.max(...averages);
    elem('oc-averages').innerHTML = columns.map((col, ci) =>
      '<div class="oc-average' + (ci === 0 ? ' oc-snapshot' : '') + '">' +
      '<span>' + col.label + '</span><strong>' + (averages[ci] > 0 && averages[ci] < 0.005 ? '&lt;$0.01' : '$' + usd.format(averages[ci])) + '</strong>' +
      '<div class="oc-track" aria-hidden="true"><i style="width:' + (100 * averages[ci] / peak) + '%"></i></div></div>'
    ).join('');
    const diff = averages[1] - averages[0];
    const change = Math.abs(diff) < 0.005 ? 'matches the snapshot average to the cent' :
      'is US$' + usd.format(Math.abs(diff)) + (diff < 0 ? ' lower' : ' higher') + ' than the snapshot average';
    elem('oc-takeaway').textContent = 'At a share price of US$' + amountFormat.format(spot) +
      ', the immediate put value ' + change + ' per share. All seven columns use the original 12 tenor weights.';
    fillTable(totals);
    error.hidden = true;
    results.hidden = false;
  }

  table.addEventListener('click', event => {
    const button = event.target.closest('button.oc-price');
    if (!button) return;
    const row = rows[Number(button.dataset.row)];
    const col = columns[Number(button.dataset.col)];
    const value = prices[Number(button.dataset.row)][Number(button.dataset.col)];
    const days = (Date.parse(row.expiry) - Date.parse(col.date)) / 86400000;
    elem('oc-detail-title').textContent = row.tenor + 'M put · ' + col.label;
    elem('oc-detail-price').textContent = (value > 0 && value < 0.005 ? 'Below US$0.01' : 'US$' + usd.format(value)) + ' per share';
    const description = col.observed ? 'Original screenshot premium.' :
      days === 0 ? 'Expiry payoff equals the greater of the strike less the scenario share price or zero.' :
      'The model keeps this expiry’s implied volatility fixed at its snapshot level.';
    elem('oc-detail-description').textContent = description + ' On ' + dateText(col.date) + ', NVDA is US$' +
      amountFormat.format(col.spot) + ' against a US$140 strike. Listed expiry is ' + dateText(row.expiry) +
      ' (' + days + ' calendar days remaining). Fitted implied volatility is ' + usd.format(row.iv * 100) + '%.';
    dialog.showModal();
  });
  form.addEventListener('submit', event => { event.preventDefault(); render(); });
  form.addEventListener('input', render);
  form.addEventListener('change', event => {
    event.stopPropagation(); // The parent Game Plan form has its own strategy-wide change handler.
    render();
  });
  elem('oc-reset').addEventListener('click', () => { form.reset(); render(); });
  render();
})();
