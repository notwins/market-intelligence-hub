(function () {
  'use strict';

  const model = window.SNStrikeModel;
  const panel = document.getElementById('sn-strike-calculator');
  if (!panel) return;
  const form = panel.querySelector('form');
  const fields = form.elements;
  const spot = document.getElementById('pricing-spot');
  const byId = id => document.getElementById('sn-strike-' + id);
  const reference = byId('reference');
  const status = byId('status');
  const dataStatus = byId('data-status');
  const storageKey = 'market-intel-sn-strike-references-v1';
  const dayLabel = new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeZone: 'UTC'});
  const digits = new Intl.NumberFormat('en-SG', {maximumFractionDigits: 2, minimumFractionDigits: 2});
  const pct = value => digits.format(value) + '%';
  const points = value => (value > .005 ? '+' : value < -.005 ? '−' : '') + digits.format(Math.abs(value)) + ' pp';
  const numberFields = ['iv', 'spread', 'ko', 'tenor', 'gm', 'rate', 'dividend', 'days', 'gmDays'];
  const key = quote => [quote.date, quote.iv, quote.spread, quote.ko, quote.tenor, quote.gm,
    quote.strike, quote.days, quote.gmDays].join('|');
  const sameTerms = (a, b) => ['iv', 'spread', 'ko', 'tenor', 'gm', 'days', 'gmDays'].every(field => a[field] === b[field]);

  const anchor17 = model.observed({
    date: '2026-12-17', iv: 56.9133, spread: 300, ko: 105, tenor: 12, gm: 1, strike: 91.60
  });
  const snapshot = window.AccumulatorSpreadQuotes;
  const published = snapshot?.asOf === anchor17.date ? model.published(snapshot, anchor17.iv) : [anchor17];
  let imported = [];
  let result = null;
  let timer;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) imported = JSON.parse(saved).map(model.observed);
  } catch {
    dataStatus.textContent = 'Saved quote data could not be read.';
  }

  function group(label, rows) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const quote of rows) {
      const text = [
        dayLabel.format(new Date(quote.date)), quote.tenor + 'm',
        'KO ' + quote.ko + '%', 'GM ' + quote.gm, quote.spread + ' bp', pct(quote.strike)
      ].join(' · ');
      group.append(new Option(text, key(quote)));
    }
    return group;
  }

  function listReferences(selected) {
    const groups = [group('17 Dec published SN quotes', published)];
    if (imported.length) groups.unshift(group('Saved quotes in this browser', imported));
    reference.replaceChildren(...groups);
    reference.value = selected;
    if (!reference.value) reference.value = key(anchor17);
    byId('export').disabled = !imported.length;
  }

  function scenario() {
    return Object.fromEntries(numberFields.map(name => {
      const value = fields[name].value;
      return [name, value === '' ? undefined : Number(value)];
    }));
  }

  function readUsd() {
    const price = spot.valueAsNumber;
    const usd = window.Accumulator3DDisplay.usd;
    byId('usd').textContent = result && Number.isFinite(price) && price > 0 ?
      usd(price * result.strike / 100) + ' per share at ' + usd(price) + ' fixing' : '';
  }

  function update() {
    clearTimeout(timer);
    timer = undefined;
    try {
      if (!form.checkValidity()) throw new Error('Check the highlighted scenario inputs.');
      const selected = [...published, ...imported].find(row => key(row) === reference.value);
      const {pricing, benchmark, correction, strike, change} = model.compare(scenario(), selected);
      if (strike <= 0) throw new Error('The quote adjustment is outside the model’s usable range here.');
      result = {strike};
      status.textContent = pricing.days + ' modeled sessions · ' + pricing.gmDays + ' guaranteed';
      byId('level').dataset.percentValue = strike;
      byId('raw').dataset.percentValue = pricing.strike;
      byId('discount').dataset.roundingIgnore = '';
      byId('level').textContent = pct(strike);
      byId('change').textContent = points(change);
      byId('change').dataset.direction = change > .005 ? 'up' : change < -.005 ? 'down' : '';
      byId('discount').textContent = window.Accumulator3DDisplay.percent(Math.abs(100 - strike)) +
        (strike <= 100 ? ' below fixing' : ' above fixing');
      byId('raw').textContent = pct(pricing.strike);
      byId('ref-level').textContent = pct(selected.strike);
      byId('ref-iv').textContent = pct(selected.iv) + ' reference IV';
      byId('expected').textContent = digits.format(pricing.expectedShares) + ' / ' + pricing.days;
      byId('ko-chance').textContent = pct(pricing.knockOut * 100) + ' modeled KO probability';
      byId('asset').textContent = digits.format(pricing.asset);
      byId('units').textContent = digits.format(pricing.units);
      byId('deduction').textContent = digits.format(pricing.spreadUnits);
      byId('raw-zero').textContent = pct(pricing.zeroSpreadStrike);
      byId('ref-raw').textContent = pct(benchmark.strike);
      byId('correction').textContent = points(correction);
      const matching = [...published, ...imported]
        .filter(quote => key(quote) !== key(selected) && sameTerms(pricing, quote))
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      byId('matched').textContent = matching ?
        'Matching saved quote · ' + dayLabel.format(new Date(matching.date)) + ' · ' + pct(matching.strike) +
          ' · estimate minus quote ' + points(strike - matching.strike) : '';
      readUsd();
    } catch (error) {
      result = null;
      status.textContent = error.message;
      for (const id of ['level', 'change', 'discount', 'raw', 'ref-level', 'ref-iv', 'expected',
        'ko-chance', 'asset', 'units', 'deduction', 'raw-zero', 'ref-raw', 'correction']) {
        byId(id).textContent = '—';
      }
      byId('change').dataset.direction = '';
      byId('matched').textContent = '';
      readUsd();
    }
    document.dispatchEvent(new Event('accumulator:sn-model'));
  }

  function schedule(event) {
    if (event.target.name === 'tenor') fields.days.value = '';
    if (['tenor', 'gm'].includes(event.target.name)) fields.gmDays.value = '';
    clearTimeout(timer);
    timer = setTimeout(update, 90);
  }

  function download(quotes, name) {
    const blob = new Blob([model.quoteCsv(quotes)], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  form.addEventListener('input', schedule);
  form.addEventListener('submit', event => { event.preventDefault(); update(); });
  reference.addEventListener('change', update);
  panel.addEventListener('click', event => {
    const preset = event.target.closest('[data-sn-model-iv]');
    if (preset) {
      fields.iv.value = preset.dataset.snModelIv;
      update();
    }
  });
  byId('load-reference').addEventListener('click', () => {
    const selected = [...published, ...imported].find(quote => key(quote) === reference.value);
    for (const name of ['iv', 'spread', 'ko', 'tenor', 'gm', 'days', 'gmDays']) fields[name].value = String(selected[name]);
    update();
  });
  byId('template').addEventListener('click', () => download([anchor17], 'nvda-sn-quotes-example.csv'));
  byId('export').addEventListener('click', () => download(imported, 'nvda-sn-saved-quotes.csv'));
  byId('import').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const quotes = model.parseQuotes(await file.text());
      const next = new Map(imported.map(quote => [key(quote), quote]));
      for (const quote of quotes) next.set(key(quote), quote);
      imported = [...next.values()];
      try {
        localStorage.setItem(storageKey, JSON.stringify(imported));
        dataStatus.textContent = imported.length + ' quote rows saved in this browser.';
      } catch {
        dataStatus.textContent = imported.length + ' quote rows loaded in this tab. CSV export is available.';
      }
      listReferences(reference.value);
      update();
    } catch (error) {
      dataStatus.textContent = error.message;
    } finally {
      event.target.value = '';
    }
  });
  document.addEventListener('accumulator:3d-spot', readUsd);
  document.addEventListener('accumulator:3d-display', () => {
    readUsd();
    if (result) byId('discount').textContent = window.Accumulator3DDisplay.percent(Math.abs(100 - result.strike)) +
      (result.strike <= 100 ? ' below fixing' : ' above fixing');
  });

  listReferences(key(anchor17));
  update();
})();
