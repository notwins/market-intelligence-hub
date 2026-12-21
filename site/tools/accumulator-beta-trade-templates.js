(() => {
  'use strict';

  const number = new Intl.NumberFormat('en-SG', {maximumFractionDigits: 6});
  const usd = value => 'USD ' + number.format(value);
  const pct = value => number.format(value) + '%';
  const daysByTenor = {3:61, 6:124, 9:186, 12:251};
  const privateTemplates = new Map();
  const quantity = (amount, unit) => amount + ' ' + unit + (amount === 1 ? '' : 's');
  const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  const integer = (value, min, max) => Number.isInteger(value) && within(value, min, max);
  const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    date >= '0001-01-01' && date <= '9997-12-31' && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;

  function readPrivatePack(pack) {
    if (pack?.schema !== 'nvda-accumulator-templates-v1' || !Array.isArray(pack.templates) ||
        !integer(pack.templates.length, 1, 50)) throw Error('Choose an NVDA accumulator template JSON file.');
    return pack.templates.map((record, index) => {
      const {date, dateLabel, entry, budget, tenor, guarantee, tradingDays, strike, strikePrice, ko, koPrice,
        guaranteeDays, dailyShares, inferred = []} = record ?? {};
      const allowedInferences = ['entry', 'guarantee', 'tradingDays', 'dailyShares'];
      const valid = validDate(date) && ['Trade date', 'Execution date', 'Order date'].includes(dateLabel) &&
        within(entry, .01, 100000) && within(budget, .01, 1000000000) && integer(tenor, 1, 12) &&
        integer(guarantee, 0, tenor) && integer(tradingDays, tenor, 366) &&
        within(strike, .01, 1000) && within(ko, .01, 1000) &&
        within(strikePrice, .01, 100000) && within(koPrice, .01, 100000) &&
        (guaranteeDays === undefined || integer(guaranteeDays, 1, tradingDays)) &&
        (dailyShares === undefined || integer(dailyShares, 1, 10000000)) &&
        Array.isArray(inferred) && inferred.every(field => allowedInferences.includes(field));
      if (!valid) throw Error('Trade template ' + (index + 1) + ' has invalid or incomplete terms.');
      return {
        id:'trade-template-' + date + '-' + (index + 1),
        label:date + ' · JPM · ' + tenor + 'M · ' + pct(ko) + ' KO',
        date, dateLabel, entry, budget, tenor, guarantee, tradingDays, strike, strikePrice,
        ko, koPrice, guaranteeDays, dailyShares, inferred
      };
    });
  }

  window.AccumulatorBetaTradeTemplates = {readPrivatePack};

  const byId = id => document.getElementById(id);
  const picker = byId('saved-trade-sample');
  if (!picker) return;
  const terms = byId('saved-trade-sample-terms');
  const note = byId('trade-template-note');
  const load = byId('load-trade-template');
  const importButton = byId('import-trade-templates');
  const input = byId('trade-template-file');
  const status = byId('trade-template-status');

  function selected() {
    const option = picker.selectedOptions[0];
    if (!option?.value) return null;
    if (privateTemplates.has(option.value)) return privateTemplates.get(option.value);
    const {entry, strike, ko, tenor, guarantee, strikePrice, koPrice} = option.dataset;
    return {
      id:'trade-sample-' + option.value, label:'Sample ' + option.value,
      entry:Number(entry), strike:Number(strike), ko:Number(ko), tenor:Number(tenor),
      guarantee:Number(guarantee), tradingDays:daysByTenor[tenor],
      strikePrice:strikePrice === undefined ? undefined : Number(strikePrice),
      koPrice:koPrice === undefined ? undefined : Number(koPrice),
      inferred:strikePrice === undefined ? ['tradingDays'] : ['entry','guarantee','tradingDays']
    };
  }

  function showTemplate() {
    const trade = selected();
    load.disabled = terms.hidden = note.hidden = !trade;
    terms.replaceChildren();
    if (!trade) return;
    const estimate = field => trade.inferred.includes(field) ? ' (inferred)' : '';
    const barrier = (price, rate) => price === undefined ? pct(rate) : usd(price) + ' (' + pct(rate) + ')';
    const fields = [
      ...(trade.date ? [[trade.dateLabel, trade.date], ['Recorded notional', usd(trade.budget)]] : []),
      ['Starting price' + estimate('entry'), usd(trade.entry)],
      ['Strike', barrier(trade.strikePrice, trade.strike)],
      ['Knock-out', barrier(trade.koPrice, trade.ko)],
      ['Tenor', quantity(trade.tenor, 'month')],
      ['Guarantee' + estimate('guarantee'), quantity(trade.guarantee, 'month') +
        (trade.guaranteeDays ? ' · ' + quantity(trade.guaranteeDays, 'trading day') : '')],
      ['Trading days' + estimate('tradingDays'), trade.tradingDays]
    ];
    if (trade.dailyShares !== undefined) fields.push(['Shares per day' + estimate('dailyShares'), trade.dailyShares]);
    for (const [label, value] of fields) {
      const term = document.createElement('span');
      const amount = document.createElement('b');
      amount.textContent = value;
      term.append(label + ' ', amount);
      terms.append(term);
    }
    note.textContent = (trade.date ? 'The selected record date anchors the scenario. ' :
      'This sample uses your current start date and target budget. ') +
      'The calculator uses monthly sizing and rounds prices to cents.';
  }

  picker.addEventListener('change', () => { status.textContent = ''; showTemplate(); });
  window.addEventListener('pageshow', showTemplate);
  showTemplate();

  load.addEventListener('click', () => {
    const trade = selected();
    if (!trade) return;
    try {
      window.AccumulatorBetaScenario.loadTradeTemplate(trade);
      status.textContent = 'Loaded ' + trade.label + '.';
    } catch (error) {
      status.textContent = error.message;
    }
  });

  importButton.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    importButton.disabled = true;
    try {
      if (file.size > 128 * 1024) throw Error('Choose a template JSON file under 128 KB.');
      let pack;
      try { pack = JSON.parse(await file.text()); }
      catch { throw Error('The selected file is not valid JSON.'); }
      const templates = readPrivatePack(pack);
      picker.querySelector('optgroup[data-private]')?.remove();
      privateTemplates.clear();
      const group = document.createElement('optgroup');
      group.label = 'Private trade templates';
      group.dataset.private = '';
      for (const template of templates) {
        privateTemplates.set(template.id, template);
        group.append(new Option(template.label, template.id));
      }
      picker.append(group);
      picker.value = templates[0].id;
      showTemplate();
      status.textContent = quantity(templates.length, 'private template') + ' available in this tab.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      importButton.disabled = false;
    }
  });
})();
