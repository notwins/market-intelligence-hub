(function (root) {
  'use strict';

  const digits = places => new Intl.NumberFormat('en-US', {
    minimumFractionDigits: places, maximumFractionDigits: places
  });
  const one = digits(1), whole = digits(0), two = digits(2);
  const number = value => Number(value.replaceAll(',', ''));
  function compactText(text) {
    return text
      .replace(/(\$\s*)([\d,]+(?:\.\d+)?)/g, (_, prefix, value) => prefix + whole.format(number(value)))
      .replace(/([\d,]+(?:\.\d+)?)([ \u00a0]*(?:%|pp\b|(?:percentage )?points\b))/g, (_, value, unit) => one.format(number(value)) + unit);
  }
  if (typeof module !== 'undefined') {
    module.exports = {compactText};
    return;
  }

  const doc = root.document;
  const main = doc.getElementById('accumulator-3d');
  const toggle = doc.getElementById('pricing-display-rounding');
  const original = new WeakMap();
  const attributes = new WeakMap();
  const storageKey = 'mih-nvda-3d-display-rounding';
  const watched = ['aria-label', 'title'];
  const skipped = 'script, style, noscript, code, [data-rounding-ignore]';
  try { toggle.checked = root.localStorage.getItem(storageKey) !== 'off'; } catch {}

  const percent = value => (toggle.checked ? one : two).format(value) + '%';
  const usd = value => '$' + (toggle.checked ? whole : two).format(value);
  function textNode(node) {
    const parent = node.parentElement;
    if (!parent || parent.closest(skipped)) return;
    const previous = original.get(node);
    const raw = previous?.shown === node.data ? previous.raw : node.data;
    if (!/\d[ \u00a0]*(?:%|pp\b|(?:percentage )?points\b)|\$\s*\d/.test(raw) && !previous) return;
    let shown = raw;
    if (toggle.checked) {
      const {percentValue, usdValue} = parent.dataset ?? {};
      if (percentValue !== undefined) shown = percent(Number(percentValue));
      else if (usdValue !== undefined) shown = usd(Number(usdValue));
      else shown = compactText(raw);
    }
    original.set(node, {raw, shown});
    if (node.data !== shown) node.data = shown;
  }

  function tooltip(element, name) {
    const value = element.getAttribute(name);
    if (!value || element.closest(skipped)) return;
    const saved = attributes.get(element) || {};
    const raw = saved[name]?.shown === value ? saved[name].raw : value;
    const shown = toggle.checked ? compactText(raw) : raw;
    if (raw !== shown || saved[name]) {
      saved[name] = {raw, shown};
      attributes.set(element, saved);
    }
    if (value !== shown) element.setAttribute(name, shown);
  }

  function format(element) {
    if (element.nodeType === 3) return textNode(element);
    if (element.nodeType !== 1 || element.closest(skipped)) return;
    const walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) textNode(walker.currentNode);
    for (const target of [element, ...element.querySelectorAll('[aria-label], [title]')]) {
      for (const name of watched) tooltip(target, name);
    }
  }

  function inputs() {
    for (const input of main.querySelectorAll('input[data-round-format]')) {
      const value = input.valueAsNumber;
      const entry = input.parentElement;
      const label = entry.querySelector('[data-rounded-value]');
      const formatted = toggle.checked && Number.isFinite(value) && input.validity.valid;
      label.textContent = formatted ? (input.dataset.roundFormat === 'usd' ? whole : one).format(value) : '';
      entry.classList.toggle('show-rounded-input', formatted);
    }
  }

  const observer = new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'attributes') tooltip(change.target, change.attributeName);
      else if (change.type === 'characterData') textNode(change.target);
      else for (const node of change.addedNodes) format(node);
    }
  });
  observer.observe(main, {childList:true, characterData:true, subtree:true, attributes:true, attributeFilter:watched});
  toggle.addEventListener('change', () => {
    try { root.localStorage.setItem(storageKey, toggle.checked ? 'on' : 'off'); } catch {}
    format(main);
    inputs();
    doc.dispatchEvent(new Event('accumulator:3d-display'));
  });
  main.addEventListener('input', event => { if (event.target.dataset.roundFormat) inputs(); });
  doc.addEventListener('accumulator:3d-spot', inputs);
  doc.addEventListener('accumulator:sn-model', inputs);
  format(main);
  inputs();
  root.Accumulator3DDisplay = {percent, usd};
})(globalThis);
