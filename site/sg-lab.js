import {scenario} from './sg-sim.js';
import {example} from './sg-examples.js';

const icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h7m5 0h4M4 17h2m6 0h8"/><circle cx="13.5" cy="7" r="2.5"/><circle cx="9" cy="17" r="2.5"/></svg>';
const $$ = (d,q) => d.querySelector(q);
const make = (d,n,style) => Object.assign(d.createElement(n), {className:style});
const value = (d,id) => d.getElementById(id)?.value;
const digits = a => Number(a.toFixed(6));
const marked = v => (v>0?'+':'') + v;
const snapshots=new WeakMap();
function context(d){
  const $ = id=>d.getElementById(id);
  if(!snapshots.has(d)) snapshots.set(d,JSON.parse($('snapshot').textContent));
  return {D:snapshots.get(d),var:$('var')?.value,metric:$('var')?.selectedOptions[0]?.textContent,
    country:$('country')?.value,start:$('start')?.value,end:$('end')?.value,quality:$('quality')?.value};
}
function matrixSelection(d,tab,c) {
  c.quality='all';
  if($$(d,'#completeOnly:checked')) c.dates=Array.from(d.querySelectorAll('#comparegrid tbody tr'),r=>r.cells[0]?.textContent);
  const shown = Array.from(d.querySelectorAll('#comparison [data-pick][aria-pressed=true]'),b=>b.dataset.pick);
  if(shown.length){
    const key=tab==='fx'?'var':'country';
    if(!shown.includes(c[key])){c[key]=shown[0];if(key==='var') c.metric=c[key];}
  }
  return c;
}
function budget(change=-5){
  const x=years[+document.getElementById('year').value];
  const r=x.tax*change/100;
  const num=v=>v.toLocaleString('en-SG',{minimumFractionDigits:2,maximumFractionDigits:2});
  const line=(k,v,d)=>[k,num(v),num(v+d),(d>0?'+':'')+num(d)];
  return {metric:'If tax receipts change',period:'Year to March '+x.year+' · S$bn',label:'Tax receipts',unit:'%',defaultValue:-5,step:1,min:-25,max:25,amount:change,
    rows:[line('Tax revenue',x.tax,r),line('Other receipts',x.other,0),line('NIRC',x.nirc,0),line('Combined receipts',x.total,r)],
    columns:['S$bn','Base','Simulated','Change'],note:'Only tax receipts move. Other operating revenue and NIRC stay fixed. Combined receipts exclude spending and transfers.'};
}
let reserves;
async function currency(){
  if(!reserves){
    const text=await (await fetch(new URL('./reserves.js',location.href))).text();
    // The published chart keeps the exact monthly pairs in a JSON array.
    const array=text.match(/const rows=(\[\[.*?\]\]),q=id/);
    if(!array)throw Error('Published reserve pairs unavailable');
    reserves=JSON.parse(array[1]);
  }
  const [date,s,u]=reserves[+value(document,'rEnd')];
  return (amount=-2)=>{
    const ratio=s/u, shift=amount/100;
    const row=(name,v,x,p=2)=>[name,v.toFixed(p),(v+x).toFixed(p),(x>0?'+':'')+x.toFixed(p)];
    return {metric:'Translating reserve balances',period:date+' · Month-end',label:'Change in S$ per US$1',unit:'%',defaultValue:-2,min:-10,max:10,step:.5,amount,
      columns:['Item','Base','Simulated','Change'],rows:[row('Implied S$ per US$1',ratio,ratio*shift,4),row('Reserves · US$bn',u,0),row('Reserves · S$bn',s,s*shift)],
      note:'Hold the reported USD balance fixed. A lower ratio means a stronger SGD. This conversion alone cannot measure MAS profit or intervention.'};
  };
}

function openLab(calculate,trigger,caption='') {
  let box=document.getElementById('sg-model');
  if(!box){box=make(document,'dialog','sg-model');box.id='sg-model';document.body.append(box);}
  if(box.open)return;
  const initial=calculate();
  box.setAttribute('aria-labelledby','sg-model-h');
  box.innerHTML='<div class="sg-inside"><div class="sg-topline">What if · Illustration<button type="button" data-exit aria-label="Close simulation">Close ×</button></div><h2 id="sg-model-h"></h2><p class="sg-caption"></p>'+
    '<div class="sg-move"><div class="sg-field"><label for="sg-number"></label><div class="sg-entry"><input type="number" id="sg-number" aria-describedby="sg-unit sg-error"><b id="sg-unit"></b></div></div>'+
    '<input id="sg-range" type="range"><div class="sg-chips"></div><div class="sg-error" id="sg-error" role="alert" hidden></div></div>'+
    '<div class="sg-table" aria-live="polite" aria-atomic="true"></div><p class="sg-foot"></p><div class="sg-bottom"><span>Source figures and CSV exports stay unchanged.</span><button type="button" class="sg-done" data-exit>Done</button></div></div>';
  const find=q=>box.querySelector(q),{min,max,step,defaultValue:base}=initial;
  find('h2').textContent=initial.metric||'Simulation';
  const subtitle=find('.sg-caption');
  if(initial.periods?.length>1){
    const pick=make(document,'select','sg-period');
    pick.id='sg-period';
    const label=make(document,'label','');
    label.textContent=[initial.market,'Base period'].filter(Boolean).join(' · ');
    label.htmlFor=pick.id;
    subtitle.append(label,pick);
    for(const p of initial.periods)pick.add(new Option(p.label,p.date));
    pick.value=initial.date;
  }else subtitle.textContent=[caption,initial.market,initial.period].filter(Boolean).join(' · ');
  const input=find('#sg-number'),range=find('#sg-range'),pick=find('#sg-period');
  find('.sg-foot').textContent=initial.note;
  if(!initial.rows.length){
    find('.sg-move').hidden=true;find('.sg-table').hidden=true;
  }else{
    find('label[for="sg-number"]').textContent=initial.label;
    find('#sg-unit').textContent=initial.unit;
    range.setAttribute('aria-label',initial.label+' ('+initial.unit+')');
    for(const el of [input,range])Object.assign(el,{min,max,step:el===input?'any':step});
    const delta=min<0&&max>0;
    const jump=delta?Math.abs(base)||step*3:Math.min((max-min)/4,step*5);
    const choices=delta?[-jump,0,jump]:[base-jump,base,base+jump];
    for(const a of new Set(choices.map(v=>digits(Math.max(min,Math.min(max,v)))))){
      const button=make(document,'button','');
      button.type='button';button.dataset.change=a;
      button.textContent=(delta?marked(a):a)+(initial.unit==='%'?'%':['bp','pp'].includes(initial.unit)?' '+initial.unit:'');
      button.onclick=()=>paint(a);
      find('.sg-chips').append(button);
    }
    const reset=make(document,'button','');reset.textContent='Reset';reset.type='button';
    reset.onclick=()=>{if(pick){pick.value=initial.date;limits(initial);}paint(base);};
    find('.sg-chips').append(reset);
    function paint(a,typing=false) {
      const invalid=!Number.isFinite(a)||a<+input.min||a>+input.max;
      find('#sg-error').hidden=!invalid;
      input.setAttribute('aria-invalid',String(invalid));
      find('.sg-table').hidden=invalid;
      find('.sg-foot').hidden=invalid;
      if(invalid){find('#sg-error').textContent='Enter a value from '+input.min+' to '+input.max+'.';return;}
      const out=calculate(a,pick?.value);
      if(!typing)input.value=a;
      range.value=a;
      for(const b of box.querySelectorAll('[data-change]'))b.setAttribute('aria-pressed',String(+b.dataset.change===a));
      const table=make(document,'table','');
      table.setAttribute('aria-label',out.metric+' simulation');
      const head=table.createTHead().insertRow(),body=table.createTBody();
      for(const name of out.columns){const th=document.createElement('th');th.scope='col';th.textContent=name;head.append(th);}
      for(const cells of out.rows){
        const tr=body.insertRow();
        cells.forEach((v,i)=>{
          const td=i?tr.insertCell():document.createElement('th');
          if(!i){td.scope='row';tr.append(td);}
          if(i===3)td.className=/^[−-]/.test(v)?'sg-neg':/^\+/.test(v)?'sg-pos':'';
          td.textContent=v;
        });
      }
      find('.sg-table').replaceChildren(table);
      find('.sg-foot').textContent=out.note;
    }
    input.oninput=()=>paint(input.valueAsNumber,true);
    range.oninput=()=>paint(range.valueAsNumber);
    function limits({min,max}){
      for(const el of [input,range])Object.assign(el,{min,max});
      for(const b of box.querySelectorAll('[data-change]'))b.disabled=+b.dataset.change<min||+b.dataset.change>max;
    }
    if(pick)pick.onchange=()=>{limits(calculate(undefined,pick.value));paint(input.valueAsNumber,true);};
    paint(initial.amount);
  }
  box.onclick=e=>{if(e.target.closest('[data-exit]'))box.close();};
  box.onclose=()=>{if(trigger.isConnected)trigger.focus({preventScroll:true});};
  box.showModal();
  box.scrollTop=0;
}
function action(holder,k,click,text='Simulate',tip='Try a change without editing the reported figures'){
  if(!holder||holder.querySelector('[data-sg-action="'+k+'"]'))return;
  const b=make(holder.ownerDocument,'button','sg-control');
  b.type='button';b.dataset.sgAction=k;b.innerHTML=icon;b.append(text);b.title=tip;
  if(text==='Simulate')b.setAttribute('aria-haspopup','dialog');
  b.addEventListener('click',()=>click(b));
  holder.append(b);return b;
}
const relatable={
  1:['fiscal','combined'],4:['fiscal','nirc'],5:['fiscal','operating'],6:['fiscal','governmentTax'],7:['fiscal','cit'],8:['fiscal','vqp'],
  9:['fiscal','operating'],13:['fx','USD'],17:['fx','USD'],22:['macro','yoy'],27:['mas','masFx'],29:['mas','masFx'],30:['mas','masNet'],
  31:['mas','masFx'],33:['mas','masGain'],34:['mas','masNet'],37:['monthly','ofr'],38:['ofr','ofr'],41:['invest','gicReal'],42:['invest','gicUsd'],
  43:['invest','gicReal'],44:['invest','tem1']
};
export function wireTables(d){
  const tab=$$(d,'#tabs [aria-pressed=true]')?.dataset.tab;
  if(!tab)return;
  if(tab==='read'){
    const holder=d.getElementById('article'),p=Number($$(holder||d,' .eyebrow')?.textContent.match(/Page\s+(\d+)/)?.[1]);
    if(!p||holder.querySelector('.sg-reader-tools'))return;
    let model=example(p);
    if(!model&&!relatable[p])return;
    const target=$$(holder,'.intro')||$$(holder,'h2');
    if(!target)return;
    const tools=make(d,'div','sg-reader-tools');target.after(tools);
    let fn=a=>example(p,a);
    if(!model){
      const [t,k]=relatable[p],ctx={D:context(d).D,var:k,country:'SG'};
      fn=a=>scenario(t,ctx,a);
      model=fn();
    }
    action(tools,'reader',b=>openLab(fn,b,'Reader '+p));
    const hint=make(d,'small','');
    hint.textContent=(example(p)?'':'Related series · ')+model.metric;tools.append(hint);
    return;
  }
  if(tab==='audit'){
    const select=d.getElementById('auditLimit');
    const jump=action(d.getElementById('auditExport')?.parentElement,'flags',()=>{
      select.value=select.value==='flags'?'':'flags';select.dispatchEvent(new d.defaultView.Event('change',{bubbles:true}));
    },'Show gaps & thin months','Switch between flagged and all series');
    if(jump){
      function update(){jump.lastChild.textContent=select.value==='flags'?'Show all series':'Show gaps & thin months';}
      select.addEventListener('change',update);update();
    }
    return;
  }
  function simulate(button,area){
    const c=context(d);
    if(area==='matrix')matrixSelection(d,tab,c);
    if(area==='chart')c.quality='all';
    openLab((a,date)=>scenario(tab,date?{...c,start:date,end:date}:{...c,listPeriods:a===undefined},a),button,'Latest eligible value');
  }
  const append=(holder,area)=>{
    const b=action(holder,area,btn=>simulate(btn,area),'Simulate','Change the selected series at its latest eligible date');
    if(b&&area==='table')holder.insertBefore(b,d.getElementById('csv'));
  };
  append($$(d,'#main .panel:first-child .row .action'),'chart');
  append($$(d,'#comparison .inline-pick'),'matrix');
  append(d.getElementById('csv')?.parentElement,'table');
  // In a narrow single-series view, put the repeating labels above the grid.
  const grid=d.getElementById('grid');
  if(grid){
    const single=value(d,'scope')==='focus';
    grid.classList.toggle('sg-single',single);
    let name=d.getElementById('sg-series');
    if(!name){name=make(d,'div','');name.id='sg-series';grid.before(name);}
    const text=single?['country','var'].map(k=>d.getElementById(k)?.selectedOptions[0]?.textContent).filter(Boolean).join(' · '):'';
    if(name.textContent!==text)name.textContent=text;
  }
}
export function wireHome(){
  const q=s=>document.querySelector(s);
  if(typeof years!=='undefined')action(q('#home .hero .tools'),'budget',b=>openLab(budget,b));
  action(q('#reserves .shortcuts'),'currency',async b=>{
    try{openLab(await currency(),b);}
    catch{b.lastChild.textContent='Retry simulation';b.title='Reserve data could not load. Try again.';}
  });
  action(q('#payout .pay'),'contribution',b=>openLab(a=>example(35,a),b));
  const add=()=>{
    const n=Number(location.hash.split('-')[1]);
    const target=q('#study figcaption .tools');
    const p=[0,10,16,28,32,32,12,45,10,20,48][n];
    if(p&&target)action(target,'chapter',b=>openLab(a=>example(p,a),b,'Related example · Reader '+p));
  };
  add();window.addEventListener('hashchange',add);
}
