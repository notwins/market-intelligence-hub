(() => {
  'use strict';

  const registry = new Map();
  let sequence = 0;
  let focused;
  const dialog = document.getElementById('decu-figure-dialog');
  const $ = id => document.getElementById(id);
  const {price, shares} = AccumulatorFormat;
  const usd = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD', maximumFractionDigits:0});
  const percentage = new Intl.NumberFormat('en-US', {maximumFractionDigits:4});
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));

  function wholeMoney(value) {
    if (value !== 0 && Math.abs(value) < .5) return value < 0 ? '−<$1' : '<$1';
    return usd.format(value);
  }

  function amount(title, value, note, calculation = '', tone = 'money') {
    return {title, exact:price(value), display:wholeMoney(value), note, calculation, tone, key:value};
  }

  function units(title, value, unit, note, calculation = '', tone = 'quantity') {
    return {title, exact:shares(value) + ' ' + unit, display:shares(value), note, calculation, tone, key:value};
  }

  function percent(title, value, note, calculation = '', tone = 'strike') {
    return {title, exact:value + '%', display:percentage.format(+value) + '%', note, calculation, tone, key:+value};
  }

  function label(title, display, note, calculation = '', tone = 'quantity') {
    return {title, display, exact:display, note, calculation, tone, key:display};
  }

  function show(figure, opener) {
    if (dialog.open) return;
    focused = opener;
    $('decu-figure-title').textContent = figure.title;
    $('decu-figure-value').textContent = figure.exact;
    $('decu-figure-value').dataset.tone = figure.tone;
    $('decu-figure-description').textContent = figure.note;
    const calculation = typeof figure.calculation === 'function' ? figure.calculation() : figure.calculation;
    $('decu-figure-calculation').textContent = calculation;
    $('decu-figure-calculation').hidden = !calculation;
    dialog.showModal();
  }

  function button(figure, repeat = false) {
    const id = ++sequence;
    registry.set(id, figure);
    const label = (repeat ? 'Same as previous row. ' : '') + figure.title + ', ' + figure.exact + '. View explanation.';
    const type = repeat ? ' decu-repeat' : '';
    return `<button type="button" aria-haspopup="dialog" class="decu-figure${type}" data-figure="${id}"
      data-tone="${escape(figure.tone)}" aria-label="${escape(label)}">${repeat ? '=' : escape(figure.display)}</button>`;
  }

  function cells(figures, previous = []) {
    return figures.map((figure, index) => {
      if (typeof figure === 'string') return '<td>' + figure + '</td>';
      return '<td>' + button(figure, previous[index]?.key === figure.key) + '</td>';
    }).join('');
  }

  function collect() {
    const inPage = new Set([...document.querySelectorAll('[data-figure]')].map(button => +button.dataset.figure));
    for (const id of registry.keys()) if (!inPage.has(id)) registry.delete(id);
  }

  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-figure]');
    const figure = trigger && registry.get(+trigger.dataset.figure);
    if (figure) show(figure, trigger);
  });
  dialog.addEventListener('close', () => focused?.focus({preventScroll:true}));

  window.DecumulatorFigures = {amount, units, percent, label, wholeMoney, show, button, cells, collect};
})();
