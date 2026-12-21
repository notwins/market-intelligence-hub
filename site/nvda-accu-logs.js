(() => {
  'use strict';

  const storage = window.AccumulatorBetaStorage;
  const {terms: tradeTerms, title} = window.AccumulatorBetaTradeName;
  const byId = id => document.getElementById(id);
  const list = byId('accu-trades');
  const heading = byId('accu-head');
  const count = byId('accu-count');
  const empty = byId('accu-empty');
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
  function row(record) {
    const terms = tradeTerms(record.setup);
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

  function showRegisterNotes(records) {
    const notes = [];
    if (records.some(record => record.register?.dateLabel === 'Order date')) {
      notes.push('Some trade dates come from order references.');
    }
    for (const record of records.filter(item => item.register?.inferredSpot)) {
      notes.push('The starting spot for ' + tradeTerms(record.setup).date + ' was inferred.');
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

  heading.append(...columns.map(([, label]) => node('span', label)), node('span'));
  window.addEventListener('storage', event => {
    if (storage.historyChanged(event.key)) refresh();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh();
  });
  refresh();
})();
