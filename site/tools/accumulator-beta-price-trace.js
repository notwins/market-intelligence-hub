(() => {
  'use strict';
  const plan = document.getElementById('nvda-game-plan');
  const chart = plan?.querySelector('[data-roll-price-trace]');
  if (!chart) return;

  const svgNS = 'http://www.w3.org/2000/svg';
  const money = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2});
  function node(tag, attributes, text) {
    const element = document.createElementNS(svgNS, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    if (text !== undefined) element.textContent = text;
    return element;
  }
  const caption = document.createElement('div');
  caption.className = 'gp-trace-caption';
  const label = document.createElement('strong');
  label.textContent = 'NVDA price path';
  const mark = document.createElement('span');
  caption.append(label, mark);
  const svg = node('svg', {role: 'slider', tabindex: 0, 'aria-label': 'Price chart, select comparison month',
    'aria-description': 'Use the arrow keys to move one month, or select a point on the chart.', 'aria-valuemin': 1});
  chart.append(caption, svg);
  let state;
  let width = 0;
  let left = 0;
  const right = 13;

  function draw() {
    if (!state || width < 100) return;
    const {prices, month, daily} = state;
    const last = prices.length - 1;
    const low = Math.min(...prices), high = Math.max(...prices);
    const top = 12, bottom = 82;
    left = Math.max(money.format(low).length, money.format(high).length) * 7.8 + 8;
    const x = i => left + i / last * (width - left - right);
    const y = price => high === low ? (bottom + top) / 2 : bottom - (price - low) / (high - low) * (bottom - top);
    let path = 'M' + x(0) + ' ' + y(prices[0]);
    for (let i = 1; i <= last; i++) {
      path += daily ? ' L' + x(i) + ' ' + y(prices[i]) : ' H' + x(i) + ' V' + y(prices[i]);
    }
    svg.setAttribute('viewBox', '0 0 ' + width + ' 108');
    const children = [node('title', {}, 'Select a point to compare that month')];
    for (const price of new Set([low, high])) {
      children.push(node('line', {x1: left, y1: y(price), x2: x(last), y2: y(price), class: 'gp-trace-grid'}));
      children.push(node('text', {x: left - 6, y: y(price) + 4, 'text-anchor': 'end'}, money.format(price)));
    }
    children.push(
      node('path', {d: path, class: 'gp-trace-line'}),
      node('line', {x1: x(month), x2: x(month), y1: top, y2: bottom + 4, class: 'gp-trace-cursor'}),
      node('circle', {cx: x(month), cy: y(prices[month]), r: 5, class: 'gp-trace-dot'}),
      node('text', {x: left, y: 103}, 'Start'),
      node('text', {x: x(last), y: 103, 'text-anchor': 'end'}, 'Month ' + last)
    );
    svg.replaceChildren(...children);
  }

  function select(month) {
    if (!state) return;
    const next = Math.max(1, Math.min(state.prices.length - 1, month));
    if (next !== state.month) plan.dispatchEvent(new CustomEvent('nvda-checkpoint-pick', {detail: {month: next}}));
  }
  svg.addEventListener('click', event => {
    if (!state || width <= left + right) return;
    const position = event.clientX - svg.getBoundingClientRect().left;
    select(Math.round((position - left) / (width - left - right) * (state.prices.length - 1)));
  });
  svg.addEventListener('keydown', event => {
    if (!state) return;
    const keys = {ArrowLeft: state.month - 1, ArrowDown: state.month - 1, ArrowRight: state.month + 1,
      ArrowUp: state.month + 1, Home: 1, End: state.prices.length - 1};
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    select(keys[event.key]);
  });
  plan.addEventListener('nvda-checkpoint-view', ({detail}) => {
    state = detail;
    const text = 'Month ' + detail.month + ' · ' + money.format(detail.prices[detail.month]);
    mark.textContent = text;
    svg.setAttribute('aria-valuemax', detail.prices.length - 1);
    svg.setAttribute('aria-valuenow', detail.month);
    svg.setAttribute('aria-valuetext', text);
    width = svg.getBoundingClientRect().width;
    draw();
  });
  new ResizeObserver(() => {
    const measured = svg.getBoundingClientRect().width;
    if (width === measured) return;
    width = measured;
    draw();
  }).observe(chart);
})();
