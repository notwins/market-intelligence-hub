/* The chart owns its series, selection, axes and print rendering. */
(() => {
  'use strict';
  function mount(container, canvas, chart) {
    if (!container.id || !document.querySelector('main')?.contains(container) ||
        container.closest('dialog,[data-print-only]') || container.matches('.nv-market-subchart')) return;
    const controls = document.createElement('div');
    controls.className = 'share-chart-actions';
    controls.setAttribute('role', 'group');
    function group(name) {
      const row = document.createElement('div');
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', name);
      controls.append(row);
      return row;
    }
    const periods = group('Review observations');
    const sizes = group('Chart height');
    function button(row, label, title, action, fn) {
      const el = document.createElement('button');
      el.type = 'button';
      el.dataset.chartAction = action;
      el.title = title;
      el.textContent = label;
      el.setAttribute('aria-label', title);
      el.setAttribute('aria-controls', container.id);
      el.addEventListener('click', () => {
        if (el.getAttribute('aria-disabled') !== 'true') fn();
      });
      row.append(el);
      return el;
    }
    const back = button(periods, '‹ Prev', 'Previous observation', 'prev', () => chart.step(-1));
    const next = button(periods, 'Next ›', 'Next observation', 'next', () => chart.step(1));
    button(periods, 'Latest', 'Latest available observation', 'latest', chart.latest);
    const hold = button(periods, 'Hold', 'Hold the value while moving the pointer. Click or tap to select a new date.', 'hold', () => {
      const active = hold.getAttribute('aria-pressed') !== 'true';
      hold.setAttribute('aria-pressed', String(active));
      hold.textContent = active ? 'Held' : 'Hold';
    });
    hold.setAttribute('aria-pressed', 'false');
    const label = document.createElement('span');
    label.textContent = 'Height';
    sizes.append(label);
    for (const height of ['Small', 'Auto', 'Large']) {
      const option = button(sizes, height, height + ' chart height', height.toLowerCase(), () => {
        for (const el of sizes.querySelectorAll('button')) el.setAttribute('aria-pressed', String(el === option));
        if (height === 'Auto') delete container.dataset.plotSize;
        else container.dataset.plotSize = height.toLowerCase();
        requestAnimationFrame(chart.resize);
      });
      option.setAttribute('aria-pressed', String(height === 'Auto'));
    }
    container.append(controls);
    return {
      get held() { return hold.getAttribute('aria-pressed') === 'true'; },
      setModel(title, available) {
        controls.hidden = !available;
        controls.setAttribute('aria-label', (title || 'Chart') + ' controls');
      },
      sync(index, count) {
        back.setAttribute('aria-disabled', String(index <= 0));
        next.setAttribute('aria-disabled', String(index >= count - 1));
      },
    };
  }
  window.HubChartActions = { mount };
})();
