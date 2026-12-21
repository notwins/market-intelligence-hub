(() => {
  'use strict';

  const storage = window.AccumulatorBetaStorage;
  const model = window.AccumulatorModel;
  const byId = id => document.getElementById(id);
  const list = byId('accu-trades');
  const heading = byId('accu-head');
  const count = byId('accu-count');
  const empty = byId('accu-empty');
  const importer = byId('accu-import');
  const input = byId('accu-file');
  const status = byId('accu-feedback');
  const number = new Intl.NumberFormat('en-SG', {maximumFractionDigits: 1});
  const dollars = new Intl.NumberFormat('en-SG', {maximumFractionDigits: 0});
  const dates = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC'
  });
  const columns = [
    ['product', 'Type'], ['term', 'GM–Tenor'], ['shares', 'Shares / day'],
    ['strike', 'Strike'], ['ko', 'KO'], ['spot', 'Spot (USD)'],
    ['date', 'Trade date'], ['nominal', 'Nominal (USD)']
  ];
  const node = (tag, text = '', className = '') => {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  };
  const format = (formatter, value, suffix = '') =>
    Number.isFinite(value) ? formatter.format(value) + suffix : '—';

  function tradeTerms({setup}) {
    const {quote, spot, strikeOverride, startDate, payment} = setup;
    const strike = strikeOverride?.basis === 'percent' ? strikeOverride.value : quote.strike;
    const strikePrice = strikeOverride?.basis === 'usd' ? strikeOverride.value
      : strikeOverride ? undefined : quote.strikePrice;
    const percent = (price, quoted) => price === undefined ? quoted : price / spot * 100;
    let shares;
    try {
      const terms = model.terms({...quote, strike, strikePrice}, spot, setup.capital);
      shares = terms.dailyShares ?? terms.maximum * quote.months / terms.days;
    } catch {
      // Keep an older setup visible even if its share allocation cannot be recovered.
    }
    const date = Date.parse(startDate);
    return {
      product: model.isSI(quote) ? 'SI' : 'SN',
      term: quote.minimum + 'M–' + quote.months + 'M',
      shares: format(number, shares),
      strike: format(number, percent(strikePrice, strike), '%'),
      ko: format(number, percent(quote.koPrice, quote.ko), '%'),
      spot: format(number, spot),
      date: Number.isFinite(date) ? dates.format(date) : '—',
      nominal: format(dollars, payment)
    };
  }

  function title(terms) {
    return [
      terms.product, terms.term, terms.shares + ' shares/day', terms.strike + ' strike', terms.ko + ' KO',
      'USD ' + terms.spot + ' spot', terms.date, 'USD ' + terms.nominal + ' nominal'
    ].join(' · ');
  }

  function row(record) {
    const terms = tradeTerms(record);
    const link = node('a', '', 'accu-trade');
    link.href = 'tools/accumulator-beta.html#saved-setup=' + encodeURIComponent(record.id);
    link.setAttribute('aria-label', title(terms));
    for (const [key, label] of columns) {
      const field = node('span', '', key);
      if (key === 'product' && terms.product === 'SI') field.classList.add('si');
      field.append(node('small', label), node('b', terms[key]));
      link.append(field);
    }
    const arrow = node('span', '→', 'open');
    arrow.setAttribute('aria-hidden', 'true');
    link.append(arrow);
    const item = node('li');
    item.append(link);
    return item;
  }

  function defaultRecords(pack) {
    const templates = window.AccumulatorBetaTradeTemplates.readPrivatePack(pack);
    return templates.map((trade, index) => {
      const {date, entry, budget, tenor, guarantee, tradingDays, dailyShares, strike, ko, strikePrice, koPrice} = trade;
      if (dailyShares === undefined) throw Error('Trade ' + (index + 1) + ' needs a booked shares-per-day quantity.');
      const registerKey = [date, entry, budget, tenor, guarantee, tradingDays, dailyShares, strike, ko, strikePrice, koPrice].join('|');
      const quote = {
        id: 'booked-' + trade.id,
        product: 'SN', template: true, precisePrices: true, traded: true, sizing: 'daily', fundingMode: 'booked',
        months: tenor, minimum: guarantee, days: tradingDays, dailyShares, knownMonthEnds: [],
        strike, ko, strikePrice, koPrice
      };
      let payment;
      try {
        payment = model.terms(quote, entry, budget).payment;
      } catch (error) {
        throw Error('Trade ' + (index + 1) + '. ' + error.message);
      }
      const scenario = model.defaultScenario;
      const setup = {
        quote, startDate: date, spot: entry, capital: budget, payment,
        ratios: scenario.prices.slice(), preset: scenario.id, pathLabel: scenario.name
      };
      return {
        setup, registerKey, description: title(tradeTerms({setup})),
        register: {dateLabel: trade.dateLabel, inferredSpot: trade.inferred.includes('entry')}
      };
    });
  }

  function showRegisterNotes(records) {
    const notes = [];
    if (records.some(record => record.register?.dateLabel === 'Order date')) {
      notes.push('Some trade dates come from order references.');
    }
    for (const record of records.filter(item => item.register?.inferredSpot)) {
      notes.push('The starting spot for ' + tradeTerms(record).date + ' was inferred.');
    }
    if (records.some(record => record.registerKey)) {
      notes.push('The calculator projects the observation dates and simulates the price path.');
    }
    byId('accu-note-list').replaceChildren(...notes.map(note => node('li', note)));
    byId('accu-register-notes').hidden = !notes.length;
  }

  let request = 0;
  async function refresh() {
    const revision = ++request;
    const saved = await storage.list();
    if (revision !== request) return;
    if (saved === null) {
      count.textContent = 'Saved trades could not be opened in this browser.';
      return;
    }
    saved.sort((a, b) => String(b.setup.startDate ?? '').localeCompare(String(a.setup.startDate ?? '')) ||
      Date.parse(b.date) - Date.parse(a.date));
    list.replaceChildren(...saved.map(row));
    count.textContent = saved.length + (saved.length === 1 ? ' trade' : ' trades') + ' · Saved in this browser';
    heading.hidden = !saved.length;
    empty.hidden = !!saved.length;
    showRegisterNotes(saved);
  }

  function feedback(message, error = false) {
    status.hidden = false;
    status.textContent = message;
    status.toggleAttribute('data-error', error);
  }

  heading.append(...columns.map(([, label]) => node('span', label)), node('span'));
  importer.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    importer.disabled = true;
    try {
      if (file.size > 128 * 1024) throw Error('Choose an NVDA trade register JSON file under 128 KB.');
      let pack;
      try { pack = JSON.parse(await file.text()); }
      catch { throw Error('The selected file is not valid JSON.'); }
      const added = await storage.addDefaults(defaultRecords(pack));
      if (added === null) throw Error('This browser could not save the trade register.');
      await refresh();
      feedback(added ? 'Added ' + added + (added === 1 ? ' saved trade.' : ' saved trades.') : 'This register is already saved.');
    } catch (error) {
      feedback(error.message, true);
    } finally {
      importer.disabled = false;
    }
  });
  window.addEventListener('storage', event => {
    if (storage.historyChanged(event.key)) refresh();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh();
  });
  refresh();
})();
