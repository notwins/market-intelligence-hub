// NVDA model inputs remain separate from the live quote picker and archive.
(function (root) {
  'use strict';
  const levels = [130, 125, 120, 115, 110, 105];
  // SI sheet supplied on 11 Dec and again on 16 Dec 2026. No quote timestamp.
  // A partially visible cell and rows outside the supplied grid stay unpriced.
  const si = [
    [12,251,3, [86.85,88.54,90.35], [85.99,88.41,90.66], [86.33,89.71,92.31], [90.11,93.88,96.16]],
    [9,187,3, [89.51,91.37,93.33], [88.59,91.24,null]],
    [6,124,2, [92.83,95.06], [91.97,94.94], [92.06,95.8], [94.95,98.27]],
    [3,60,1, [97.79], [97.11], [97.11], [98.76]]
  ].map(([months,days,n,...prices]) => ({
    months,days,ends:[19,41,60].slice(0,n),
    rows:levels.map((ko,i)=>({ko,strikes:prices[i-2] || Array(n).fill(null)}))
  }));
  function catalog(tables) {
    const sn = tables?.find(t=>t.id==='sn');
    const entries = new Map();
    for (const term of si) {
      for (const type of ['si','sn','model']) {
        const fromSN = type==='sn';
        const rows = fromSN ? (sn?.rows||[]).filter(row=>row.months===term.months) : term.rows;
        for (const row of rows) {
          row.strikes.forEach((strike,i)=>{
            const minimum = fromSN ? (row.guarantees||sn.guarantees)[i] : i+1;
            const key = [type,term.months,row.ko,minimum].join('-');
            const days = fromSN ? row.days : term.days;
            const ends = fromSN ? [] : term.ends.slice();
            entries.set(key,{key, type, minimum, months:term.months, days, ko:row.ko, strike,
              knownMonthEnds:ends, product:type==='si'?'SI':'SN'});
          });
        }
      }
    }
    return {entries,snDate:sn?.asOf};
  }

  function scenario(row) {
    if (!row || !Number.isFinite(row.strike)) throw Error('Enter a strike for this combination.');
    return {id:'reference-'+row.key, product:row.product, minimum:row.minimum, months:row.months,
      days:row.days, strike:row.strike, ko:row.ko, knownMonthEnds:row.knownMonthEnds.slice(),
      guaranteedDays:row.type==='si' ? row.knownMonthEnds[row.minimum-1] : null,
      template:true, precisePrices:true};
  }

  function manual({product, months, minimum, strike, ko}, inputs) {
    if (!['SI','SN'].includes(product) || !Number.isInteger(months) || months<1 || months>12 ||
        !Number.isInteger(minimum) || minimum<0 || minimum>months ||
        ![strike,ko].every(n=>Number.isFinite(n) && n>=.01 && n<=1000 && Number(n.toFixed(2))===n)) {
      throw Error('Use 1–12 whole months, GM from 0 to tenor and positive percentages with up to two decimals.');
    }
    const {quote} = root.AccumulatorFullPackModel.manualSelection({
      ...inputs, type:product, months, minimum, strike, ko, strikeBasis:'percent', koBasis:'percent', sizing:'monthly'
    });
    return {id:'manual-'+product.toLowerCase()+'-'+months,product,months,minimum,strike,ko,
      days:quote.days,knownMonthEnds:quote.knownMonthEnds,template:true,precisePrices:true};
  }

  if (typeof module==='object' && module.exports) {
    module.exports={si,catalog,scenario,manual};
    return;
  }
  root.AccumulatorModelPricing = {si};
  const panel=document.getElementById('sn-model-pricing');
  const form=document.getElementById('manual-terms');
  if (!panel && !form) return;
  const {entries,snDate}=catalog(root.AccumulatorQuotes);
  const date=snDate ? new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(snDate+'T12:00:00Z')) : '';
  const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
  const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:4});
  const pct=n=>number.format(n)+'%';
  const anchor=form?'#manual-terms':'accumulator-beta.html#manual-terms';
  const title={si:'SI · Structured investment',sn:'SN · Structured note',model:'SN model · Same SI strikes'};
  let filter=12;
  const ref=document.getElementById('spot');
  function table(term,type) {
    const fromSN=type==='sn';
    const n=term.ends.length;
    const prefix=type+'-'+term.months+'-';
    const rows=levels.map(ko=>Array.from({length:n},(_,i)=>entries.get(prefix+ko+'-'+(i+1))));
    const days=rows.flat().find(r=>r?.days)?.days;
    const columns=term.ends.map((d,i)=>'<th scope="col">'+(i+1)+' GM'+(fromSN?'':'<small>'+d+' days</small>')+'</th>').join('');
    const body=rows.map((group,i)=>{
      const cells=group.map((r,j)=>{
        if (!r) return '<td>—</td>';
        const label=r.product+' '+r.months+'M, KO '+pct(r.ko)+', '+r.minimum+' GM, ';
        const empty=r.strike==null;
        const text=empty?'No quote':pct(r.strike);
        const url=(form?'':'accumulator-beta.html')+'#terms-'+r.key;
        return '<td><a href="'+url+'" data-model-key="'+r.key+'" class="'+(empty?'unpriced':'priced')+
          '" aria-label="'+label+(empty?'enter a strike manually':'model strike '+text)+'">'+text+
          (empty?'':'<small data-level="'+r.strike+'"></small>')+'</a></td>';
      }).join('');
      return '<tr><th scope="row">'+pct(levels[i])+'<small data-level="'+levels[i]+'"></small></th>'+cells+'</tr>';
    }).join('');
    const basis=type==='si'?'T+14 · Supplied 11 Dec 2026 · Quote date unavailable':
      type==='model'?'Illustration only · SI levels and days, without SI interest':'Indicative reference · '+date;
    return '<section class="mp-card"><h3>'+title[type]+'</h3><p>'+basis+'</p>'+
      '<table><caption>'+term.months+' months'+(days?' · '+days+' trading days':'')+'</caption>'+
      '<thead><tr><th scope="col">KO</th>'+columns+'</tr></thead><tbody>'+body+'</tbody></table></section>';
  }
  function amounts() {
    const s=ref?.valueAsNumber;
    for (const cell of panel.querySelectorAll('[data-level]')) {
      cell.textContent = s>0 && ref.validity.valid ? usd.format(s*Number(cell.dataset.level)/100) : '';
    }
    panel.querySelector('[data-mp-spot]').textContent=s>0 && ref.validity.valid?'USD levels use '+usd.format(s)+' spot.':'';
  }
  function draw() {
    panel.querySelectorAll('[data-tenor]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.tenor===filter)));
    const type=panel.querySelector('[data-mirror]').checked?'model':'sn';
    panel.querySelector('.mp-tables').innerHTML=si.filter(t=>!filter||t.months===filter)
      .map(t=>table(t,'si')+table(t,type)).join('');
    amounts();
  }
  if (panel) {
    panel.innerHTML='<div class="mp-heading"><h2 id="mp-title">SN Model Pricing</h2><a href="'+anchor+'">Manual SI / SN terms ↗</a></div>'+
      '<p><strong>NVDA accumulator · Normal · Monthly settlement</strong></p>'+
      '<p>Choose a strike to model it. Select “No quote” to enter your own strike. KO and strikes are percentages of spot. GM means guaranteed months. <span data-mp-spot></span></p>'+
      '<div class="mp-controls"><div role="group" aria-label="Model pricing tenor">'+[12,9,6,3,0].map(n=>'<button type="button" data-tenor="'+n+'">'+(n?n+'M':'All tenors')+'</button>').join('')+'</div>'+
      '<label><input type="checkbox" data-mirror> Model the SI strikes as SN</label></div>'+
      '<div class="mp-tables"></div><p class="mp-note">The SI and SN sources have different dates. A separate SN quote for the SI terms is unavailable. A model uses the same strike and schedule for comparison only. Confirm current terms before trading.</p>';
    panel.querySelector('[data-mirror]').addEventListener('change',draw);
    panel.addEventListener('click',e=>{
      const b=e.target.closest('[data-tenor]');
      if (b) {filter=Number(b.dataset.tenor);draw();}
      const a=e.target.closest('[data-model-key]');
      if (a && form && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        openRow(entries.get(a.dataset.modelKey));
      }
    });
    draw();
    ref?.addEventListener('input',amounts);
    document.addEventListener('accumulator:chart-selection',amounts);
  }
  if (!form) return;

  const fields=form.elements, status=form.querySelector('[role="status"]');
  const previewBox=form.querySelector('[data-preview]');
  const base=[ref,document.getElementById('capital'),document.getElementById('startDate')];
  const names=['product','months','minimum','strike','ko'];
  const values=()=>Object.fromEntries(names.map(k=>[k, k==='product'?fields[k].value:fields[k].valueAsNumber]));
  const price=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',
    minimumFractionDigits:1,maximumFractionDigits:1});
  const current=()=>root.AccumulatorMarket.getClientSelection();
  let reference=null, selectedId=null, editing=false, applying=false, pending;

  function preview(selection) {
    fields.minimum.max=fields.months.value||'12';
    const terms=values();
    const spot=ref.valueAsNumber;
    const strike=selection?.simulation.strike??spot*terms.strike/100;
    const ko=selection?.simulation.ko??spot*terms.ko/100;
    previewBox.textContent=ref.validity.valid && form.checkValidity()
      ? 'Strike '+price.format(strike)+' · KO '+price.format(ko)+' · '+
        (terms.product==='SI'?'Estimated SOFR 4.25% p.a.':'No SOFR')
      : '';
  }
  function fill(quote) {
    for (const key of names) fields[key].value=key==='product'?(root.AccumulatorModel.isSI(quote)?'SI':'SN'):
      quote[key]==null?'':Number(quote[key].toFixed(2));
    fields.minimum.max=fields.months.value||'12';
  }
  function cancelPending() {
    clearTimeout(pending);
    pending=undefined;
  }
  function sync() {
    if (applying) return;
    const selection=current();
    if (!selection) return;
    if (selection.quote.id!==selectedId) {
      cancelPending();
      selectedId=selection.quote.id;
      editing=false;
      const original=selection.quote.originalId||'';
      reference=original.startsWith('reference-')?entries.get(original.slice(10)):null;
      fill(selection.quote);
      status.textContent='';
    }
    preview(editing?null:selection);
  }
  function apply() {
    cancelPending();
    if (!form.checkValidity()) {
      status.textContent=fields.minimum.validity.rangeOverflow?'GM cannot exceed tenor.':
        'Enter valid values for all terms.';
      return;
    }
    if (!base.every(field=>field.checkValidity())) {
      status.textContent='Check the starting price, budget and date.';
      return;
    }
    applying=true;
    try {
      const terms=values();
      const exact=reference && names.every(k=>reference[k]===terms[k]) ? reference : null;
      const quote=exact?scenario(exact):manual(terms,{
        spot:ref.valueAsNumber,capital:base[1].valueAsNumber,startDate:base[2].value
      });
      const source=exact ? (exact.type==='model'?'SN illustration using SI inputs':
        exact.type==='si'?'SI reference scenario':'SN reference scenario') : 'Manual '+quote.product+' scenario';
      root.AccumulatorBetaScenario.applyModelTerms(quote,source);
      reference=exact;
      editing=false;
      const selection=current();
      selectedId=selection.quote.id;
      preview(selection);
      status.textContent=selection.simulation.days+' trading days · '+selection.simulation.guaranteeDay+
        ' guaranteed days'+(exact && exact.type!=='sn'?'':' (estimated)');
    } catch (error) {
      status.textContent=error.message;
    } finally {
      applying=false;
    }
  }
  function openRow(row) {
    if (!row) return;
    cancelPending();
    reference=row;
    editing=true;
    fill(row);
    if (row.strike==null) {
      preview();
      status.textContent='Enter a strike percentage to model these terms.';
      fields.strike.focus({preventScroll:true});
    } else apply();
    form.scrollIntoView({block:'start'});
  }
  function queueApply() {
    cancelPending();
    preview();
    pending=setTimeout(apply,140);
  }
  form.addEventListener('input',()=>{editing=true;queueApply();});
  form.addEventListener('change',()=>{if (editing) apply();});
  form.addEventListener('submit',event=>{event.preventDefault();if (editing) apply();});
  document.addEventListener('accumulator:chart-selection',sync);
  for (const field of base) field.addEventListener('input',()=>{
    if (editing) queueApply();
    else preview(current());
  });
  function loadLink() {
    if (location.hash.startsWith('#terms-')) openRow(entries.get(location.hash.slice(7)));
  }
  sync();
  loadLink();
  window.addEventListener('hashchange',loadLink);
})(globalThis);
