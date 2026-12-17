(() => {
  'use strict';
  const uploads = window.myCallsUploads;
  if (!uploads?.length) return;
  const get = id => document.getElementById(id);
  const create = (name, text, cls) => {
    const el = document.createElement(name);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  const groups = {
    'My Calls': row => Boolean(row.note),
    'Buy puts': row => row.group === 'Options' && row.tags.includes('buy put'),
    'Sell puts': row => row.group === 'Options' && row.tags.includes('sell put'),
    'Sell calls': row => row.group === 'Options' && row.tags.includes('sell call'),
    'Shares': row => row.group === 'Shares',
    'Portfolio': row => row.group === 'Portfolio',
    'Strategy studies': row => row.group === 'Studies',
    'All uploads': () => true
  };
  const dateFormat = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'Asia/Singapore'});
  const params = new URLSearchParams(location.search);
  let active = Object.hasOwn(groups, params.get('show')) ? params.get('show') : 'My Calls';
  const query = get('query'), order = get('order');
  const buttons = Object.keys(groups).map(label => {
    const button = create('button', label);
    button.addEventListener('click', () => {
      active = label;
      query.value = '';
      render();
    });
    get('filters').append(button);
    return button;
  });
  function render() {
    const words = query.value.toLowerCase().trim().split(/\s+/);
    const rows = uploads.filter(groups[active]).filter(row => {
      const haystack = [row.title,row.kind,row.tags,row.note,row.review,dateFormat.format(new Date(row.uploaded))].join(' ').toLowerCase();
      return words.every(word => haystack.includes(word));
    });
    rows.sort((a,b) => (order.value === 'asc' ? 1 : -1) * a.uploaded.localeCompare(b.uploaded));
    buttons.forEach(button => button.setAttribute('aria-pressed', button.textContent === active));
    get('count').textContent = active + ' · ' + rows.length + (rows.length === 1 ? ' upload' : ' uploads') +
      (active === 'My Calls' ? ' · Choose All uploads to include supporting material and revised editions.' : '');
    get('reset').hidden = rows.length > 0;
    const list = document.createDocumentFragment();
    for (const row of rows) {
      const article = create('article', '', 'upload');
      article.dataset.group = row.group;
      const time = create('time', dateFormat.format(new Date(row.uploaded)));
      time.dateTime = row.uploaded;
      time.append(create('small',row.uploaded.slice(11,16) + ' SGT'));
      const body = create('div');
      const h = create('h3'), link = create('a', row.title + ' →');
      link.href = row.href;
      h.append(link);
      const meta = create('div','','meta');
      meta.append(create('span',row.kind));
      if (row.review) meta.append(create('small', 'Dated ' + row.review));
      body.append(meta,h);
      if (row.note) body.append(create('p',row.note));
      if (row.id === 'credit') body.append(create('small','Moved to the research archive on 2 Dec. The link opens that edition.'));
      article.append(time,body);
      list.append(article);
    }
    if (!rows.length) list.append(create('p','No matches in this selection. Try a different ticker or topic.'));
    get('entries').replaceChildren(list);
    const url = new URL(location.href);
    if (active === 'My Calls') url.searchParams.delete('show');
    else url.searchParams.set('show',active);
    if (location.href !== url.href) history.replaceState(null,'',url);
  }
  query.addEventListener('input',render);
  order.addEventListener('change',render);
  get('reset').addEventListener('click',() => {buttons.at(-1).click(); query.focus();});
  function printOnly(id) {
    document.body.dataset.print = id;
    window.print();
  }
  get('print').addEventListener('click',() => printOnly('timeline'));
  get('print-client').addEventListener('click',() => printOnly('clients'));
  window.addEventListener('afterprint', () => delete document.body.dataset.print);
  render();
})();
