/* Same-document controls only. The original selectors remain the source of available options. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  function make(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function button(text, fn, cls = '') {
    const el = make('button', ('hd-button ' + cls).trim(), text);
    el.type = 'button';
    el.addEventListener('click', fn);
    return el;
  }
  function group(label, cls = '') {
    const el = make('div', ('hd-group ' + cls).trim());
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', label);
    return el;
  }
  function set(control, value) {
    if (!control || control.matches(':disabled')) return false;
    const opt = Array.from(control.options).find(item => item.value === value);
    if (!opt || opt.hidden || opt.matches(':disabled')) return false;
    if (control.value !== value) {
      control.value = value;
      control.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  }
  function choices(field, label, items, ref) {
    const control = typeof field === 'string' ? byId(field) : field;
    const source = control?.closest('label');
    if (!source || source.classList.contains('hd-source')) return;
    const row = group(label, 'hd-choices');
    row.dataset.shareFor = ref || control.id;
    const caption = make('span', 'hd-label', label);
    const options = group(label);
    row.append(caption, options);
    const controls = items.map(([value, text]) => {
      const el = button(text, () => set(control, value));
      el.dataset.shareOption = value;
      if (control.id) el.setAttribute('aria-controls', control.id);
      options.append(el);
      return el;
    });
    const sync = () => {
      const allowed = Array.from(control.options).filter(opt => !opt.hidden && !opt.matches(':disabled'));
      const complete = allowed.every(opt => controls.some(el => el.dataset.shareOption === opt.value));
      for (const el of controls) {
        const opt = allowed.find(opt => el.dataset.shareOption === opt.value);
        el.hidden = !opt;
        el.disabled = control.matches(':disabled');
        el.setAttribute('aria-pressed', String(control.value === el.dataset.shareOption));
        if (opt) {
          el.title = opt.textContent.trim();
          el.setAttribute('aria-label', opt.textContent.trim());
        }
      }
      const mirror = allowed.length > 0 && complete;
      row.hidden = !mirror || source.hidden || control.hidden;
      source.classList.toggle('hd-source', mirror);
    };
    source.after(row);
    new MutationObserver(sync).observe(source, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'selected']
    });
    control.addEventListener('change', sync);
    control.form?.addEventListener('reset', () => queueMicrotask(sync));
    sync();
    return sync;
  }
  function directory(nav, title, actions, extra = []) {
    const id = 'hd-directory';
    const dialog = make('dialog', 'hd-directory');
    dialog.id = id;
    const label = make('h2', '', title);
    label.id = id + '-heading';
    dialog.setAttribute('aria-labelledby', label.id);
    const head = make('div', 'hd-dialog-head');
    const close = button('Close', () => dialog.close());
    head.append(label, close);
    const links = make('div', 'hd-directory-links');
    dialog.append(head, links);
    document.body.append(dialog);
    const open = button('Sections', () => {
      links.replaceChildren();
      const seen = new Set();
      function append(hash, text, priority) {
        if (!hash || hash[0] !== '#' || seen.has(hash)) return;
        const target = byId(hash.slice(1));
        if (!target || target.closest('[hidden],[inert]')) return;
        const a = make('a', 'hd-button' + (priority ? ' hd-important' : ''), text);
        a.href = hash;
        seen.add(hash);
        links.append(a);
      }
      for (const [id, name] of extra) append('#' + id, name, true);
      for (const a of nav.querySelectorAll('a[href^="#"]')) {
        if (!a.closest('[hidden],[inert]') && a.getClientRects().length) append(a.hash, a.textContent.trim(), false);
      }
      dialog.showModal();
      dialog.scrollTop = 0;
    });
    open.setAttribute('aria-haspopup', 'dialog');
    open.setAttribute('aria-controls', id);
    actions.append(open);
    links.addEventListener('click', e => {
      if (e.target.closest('a[href]')) dialog.close();
    });
  }
  function sticky(nav) {
    nav.classList.add('hd-sticky');
    nav.firstElementChild.classList.add('hd-scroll');
    const actions = make('div', 'hd-actions');
    nav.append(actions);
    return actions;
  }
  window.HubHistoryUI = { make, byId, button, group, set, choices, directory, sticky };
})();
