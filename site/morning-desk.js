/* Read existing public snapshots. No dealer data, client records, storage or schedule. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const market = window.MarketData;
  const date = iso => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
    const d = new Date(iso+'T00:00:00Z');
    if (!Number.isFinite(d.getTime()) || iso !== d.toISOString().slice(0,10) || d > Date.now()) return '';
    return iso.slice(8)+'-'+d.toLocaleString('en-US',{month:'short',timeZone:'UTC'})+'-'+iso.slice(2,4);
  };
  const fmt = (x,n) => x.toLocaleString('en-SG',{maximumFractionDigits:n,minimumFractionDigits:n});
  const snapshot = market?.read('latest').catch(()=>null) || Promise.resolve(null);
  function observation(book,id,unit) {
    if (book?.contractVersion !== 'fred-daily/1.0.0' || book.verified_provider_refresh !== true || !Array.isArray(book.series)) return null;
    const rows = book.series.filter(r=>r.id===id);
    const r = rows[0];
    return rows.length===1 && r.unit===unit && date(r.date) && r.date===r.latest_observation &&
      Number.isFinite(r.value) && (r.family!=='fx'||r.value>0) ? r : null;
  }
  async function published(path) {
    const response = await market.request(path,{cache:'no-cache'});
    if (!response.ok) throw Error('Missing source');
    return response.json();
  }
  function stamp(el,iso,prefix='') {
    if (!date(iso)) return;
    el.dateTime=iso;
    el.textContent=prefix+date(iso);
  }
  if (byId('morning-trading-desk')) {
    published('data/ust-sweet-spot.json').then(data=>{
      if (data.bonds?.length) stamp(document.querySelector('[data-stamp="ust"]'),data.date);
    }).catch(()=>{});
    published('si-surface-data.json?v=20261231.1').then(book=>{
      if (book.groups?.some(g=>g.ccy==='USD'&&g.points?.length) && Number.isInteger(book.months))
        stamp(byId('morning-fcn'),book.date,book.months+'M · ');
    }).catch(()=>{});
    const a=window.AccumulatorQuotes?.find(q=>q.id==='sn'&&q.upfrontBps===300);
    const b=window.AccumulatorSpreadQuotes?.snDesk200;
    if (a && b?.upfrontBps===200 && a.asOf===b.asOf) stamp(byId('morning-sn'),a.asOf);
    snapshot.then(book=>{
      const usd=observation(book,'USD/SGD','SGD per USD'),chf=observation(book,'USD/CHF','CHF per USD'),
        cross=observation(book,'CHF/SGD','SGD per CHF');
      if (usd && chf && cross && usd.date===chf.date && chf.date===cross.date &&
          Math.abs(cross.value-usd.value/chf.value)<1e-9) stamp(byId('morning-fx-date'),usd.date);
    });
  }

  const form=byId('funding-form');
  if (!form) return;
  const control = name=>byId('funding-'+name);
  const value = name=>control(name).valueAsNumber;
  const pair = ()=>control('unit').value;
  let book, reference;
  function render() {
    const base=value('base'),margin=value('margin'),usd=value('return'),entry=value('entry'),move=value('move');
    const funding=base+margin/100;
    const valid=Number.isFinite(funding)&&funding > -100 && usd > -100;
    const exit=entry>0 && move > -100 ? entry*(1+move/100) : null;
    const breakeven=valid && entry>0 ? entry*(1+funding/100)/(1+usd/100) : null;
    const result=valid && exit>0 ? 100+usd-(100+funding)*entry/exit : null;
    const fields=[
      ['Funding incl. margin',funding > -100 ? funding : null,3,'%'],
      ['Net carry at flat FX',valid ? usd-funding : null,2,'%',true],
      ['Break-even '+pair()+'/USD',breakeven,5,''],
      ['Stressed '+pair()+'/USD',exit,5,''],
      ['P&L per USD 100',result,2,' USD',true]
    ];
    control('results').replaceChildren(...fields.map(([label,n,digits,unit,heat])=>{
      const box=document.createElement('div'),number=document.createElement('strong');
      number.textContent=Number.isFinite(n)?(heat&&n>0?'+':'')+fmt(n,digits)+unit:'—';
      if(Number.isFinite(n))number.title=String(n)+unit;
      if(heat && Number.isFinite(n) && n!==0)number.className=n>0?'gain':'loss';
      box.append(label,number);
      return box;
    }));
  }
  function refreshPair() {
    const id='USD/'+pair(), unit=pair()+' per USD';
    reference=observation(book,id,unit);
    const yield10=observation(book,'UST 10Y','% p.a.');
    control('source').href='fred-feed.html?frequency=daily&series='+encodeURIComponent(id);
    control('pair').textContent=unit+' at entry';
    control('reference').disabled=!reference;
    control('dates').textContent='Federal Reserve via FRED · '+
      (reference?id+' '+fmt(reference.value,5)+' on '+date(reference.date):id+' unavailable')+' · '+
      (yield10?'10Y UST '+fmt(yield10.value,2)+'% on '+date(yield10.date):'10Y UST unavailable')+
      '. Reference levels only. A bond yield does not determine the one-year return.';
    render();
  }
  function reveal() {
    if (!['#funding-check','#funding-results'].includes(location.hash)) return;
    control('check').open=true;
    requestAnimationFrame(()=>control('check').scrollIntoView({block:'start'}));
  }
  if (new URLSearchParams(location.search).get('funding')==='SGD') control('unit').value='SGD';
  form.addEventListener('submit',event=>event.preventDefault());
  form.addEventListener('input',render);
  form.addEventListener('reset',()=>requestAnimationFrame(refreshPair));
  control('unit').addEventListener('change',()=>{
    for (const id of ['base','margin','entry']) control(id).value='';
    refreshPair();
  });
  control('reference').onclick=()=>{
    if(reference)control('entry').value=reference.value;
    render();
  };
  window.addEventListener('hashchange',reveal);
  reveal(); render();
  snapshot.then(data=>{book=data;refreshPair();});
})();