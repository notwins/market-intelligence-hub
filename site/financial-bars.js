(function(root){
  'use strict';
  const H=root.FinancialHistory,E=root.CrossAssetEngine,doc=root.document;
  const by=id=>doc.getElementById(id),box=by('financial-history');
  if(!box)return;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const valid=Number.isFinite;
  const numbers=Array.from({length:6},(_,maximumFractionDigits)=>new Intl.NumberFormat('en-US',{maximumFractionDigits}));
  const dates=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const fmt=(v,d=2)=>valid(v)?numbers[Math.abs(v)<.01&&v!==0?5:d].format(v):'—';
  const when=d=>E.dateOK(d)?dates.format(new Date(d+'T12:00Z')):'—';
  const icon=t=>'<img src="assets/company-logos/'+encodeURIComponent(t)+'.webp" alt="" width="20" height="20">';
  const pick=t=>'<span class="fh-ident">'+icon(t)+esc(t)+'</span>';
  const opt=(v,t)=>'<option value="'+v+'">'+esc(t)+'</option>';
  const state={kind:'quarter',horizontal:false,follow:true,chosen:['NVDA','AAPL','MSFT'],chart:['NVDA','AAPL','MSFT'],data:[],periods:[],cells:[]};
  // Ten completed calendar years and the 40 completed calendar quarters at
  // the December 2026 filing review. Keep later filings in the latest view.
  const decadeBounds=()=>state.kind==='year'?[2016,2025]:[2016*4+3,2026*4+2];
  const label=slot=>state.kind==='year'?'FY '+slot:'Q'+(slot%4+1)+' '+Math.floor(slot/4);
  const groups=[0,10,20].map(i=>E.roster.slice(i,i+10));
  const defs=[
    {title:'Revenue and net income',a:'Net costs',b:'Net income',total:'Revenue',keys:['remainder','income','revenue'],color:'profit',
     note:'Net costs are revenue less net income. They include tax and other gains or expenses.'},
    {title:'Assets and liabilities',a:'Liabilities',b:'Net assets',total:'Assets',keys:['liabilities','equity','assets'],color:'balance',
     note:'Net assets are assets less liabilities, including outside interests where reported.'}
  ];
  box.innerHTML='<div class="fh-heading"><div><p class="kicker">Company comparison &nbsp; / &nbsp; USD billions</p><h2>Financial history</h2></div>'+
    '<div class="fh-presets" role="group" aria-label="Statement frequency"><button data-kind="quarter" aria-pressed="true">Quarterly</button><button data-kind="year" aria-pressed="false">Yearly</button></div></div>'+
    '<div id="fhStatus" role="status">Reading company filings…</div>'+
    '<div id="fhContent" hidden><div class="fh-controls">'+
    '<label>Show<select id="fhCount"></select></label><label>From<select id="fhFrom"></select></label><label>Through<select id="fhTo"></select></label>'+
    '<label>Direction<select id="fhDirection"><option value="up">Upward ↑</option><option value="right">Time on Y →</option></select></label>'+
    '<button id="fhDecade" aria-pressed="false">10 years</button>'+
    '<label class="fh-sync"><input type="checkbox" id="fhFollow" checked> Follow performance selection</label></div>'+
    '<div class="fh-actions"><div id="fhPicks"></div><details id="fhChoose"><summary>Choose companies</summary><div class="fh-list">'+
    '<div id="fhGroups">'+groups.map((g,i)=>'<button data-set="'+i+'">Companies '+(i*10+1)+'–'+(i*10+10)+'</button>').join('')+
    '<button data-set="all">All 30</button><button data-set="clear">Clear</button></div><div id="fhOptions"></div></div></details></div>'+
    '<p class="note" id="fhBasis"></p><details id="fhGaps" hidden><summary id="fhGapTitle"></summary><div id="fhMissing"></div></details><div id="fhCharts"></div>'+
    '<details id="fhEvidence"><summary>Figures, fiscal dates and source filings</summary><div id="fhTable"></div></details></div>'+
    '<dialog id="fhDialog" aria-labelledby="fhTitle"><form method="dialog"><button>Close</button></form><div id="fhInspect"></div></dialog>';
  box.addEventListener('error',e=>{if(e.target.tagName==='IMG')e.target.hidden=true;},true);
  const data=t=>state.data.find(x=>x.ticker===t);
  function pickers(){
    by('fhFollow').checked=state.follow;
    by('fhPicks').innerHTML=state.chosen.map(t=>'<button data-remove="'+t+'" aria-label="Remove '+t+' from financial history">'+pick(t)+' ×</button>').join('')||'Choose companies to compare.';
    for(const b of by('fhGroups').querySelectorAll('button[data-set]')){
      const g=groups[+b.dataset.set];if(!g)continue;
      const n=g.filter(t=>state.chosen.includes(t)).length;
      b.setAttribute('aria-pressed',n===g.length?'true':n?'mixed':'false');
    }
    if(!by('fhOptions').childElementCount)by('fhOptions').innerHTML=E.roster.map(t=>'<label title="'+esc(data(t)?.name)+'"><input type="checkbox" value="'+t+'">'+pick(t)+'</label>').join('');
    for(const input of by('fhOptions').querySelectorAll('input'))input.checked=state.chosen.includes(input.value);
  }
  function choose(values,follow=false){
    state.follow=follow;state.chosen=[...new Set(values.filter(t=>E.roster.includes(t)))];
    if(!state.data.length)return;
    pickers();periods(false);
  }
  // Line eligibility depends on prices and FX. An issuer can still have filings
  // when its price is missing or its ADR dividend is being checked.
  root.addEventListener('cross-asset-companies',event=>{
    const list=event.detail.filter(t=>E.roster.includes(t));
    if(list.join('|')===state.chart.join('|'))return;
    state.chart=list;
    if(state.follow)choose(list,true);
  });
  by('fhFollow').onchange=e=>choose(e.target.checked?state.chart:state.chosen,e.target.checked);
  by('fhOptions').onchange=e=>choose(e.target.checked?[...state.chosen,e.target.value]:state.chosen.filter(t=>t!==e.target.value));
  by('fhPicks').onclick=e=>{
    const b=e.target.closest('[data-remove]');if(b)choose(state.chosen.filter(t=>t!==b.dataset.remove));
  };
  by('fhGroups').onclick=e=>{
    const b=e.target.closest('[data-set]');if(!b)return;
    const key=b.dataset.set,g=groups[+key];
    if(!g){choose(key==='all'?E.roster:[]);return;}
    choose(g.every(t=>state.chosen.includes(t))?state.chosen.filter(t=>!g.includes(t)):[...state.chosen,...g]);
  };
  function periods(reset){
    const yearly=state.kind==='year',rows=state.chosen.flatMap(t=>data(t)?.rows||[]).filter(r=>r.kind===state.kind);
    const keys=rows.map(x=>x.slot),low=Math.min(...keys,...decadeBounds()),high=Math.max(...keys,...decadeBounds());
    const slots=state.periods=keys.length?Array.from({length:high-low+1},(_,i)=>low+i):[];
    if(reset){
      const decade=by('fhCount').value==='decade';
      by('fhCount').innerHTML=(yearly?[3,5,10]:[4,8,12]).map(n=>opt(n,'Last '+n+(yearly?' years':' quarters'))).join('')+
        opt('decade',yearly?'FY 2016–2025':'40 quarters')+opt('all','All periods')+opt('custom','Custom');
      if(decade)by('fhCount').value='decade';
    }
    const options=slots.map(k=>opt(k,label(k))).join('');
    for(const id of ['fhFrom','fhTo']){
      const prior=Number(by(id).value);by(id).innerHTML=options;
      by(id).disabled=!slots.length;
      if(!reset&&slots.includes(prior))by(id).value=prior;else by(id).value=id==='fhFrom'?low:high;
    }
    preset();
  }
  function preset(){
    const span=by('fhCount').value,slots=state.periods;
    if(span==='decade'&&slots.length){
      const bounds=decadeBounds();
      by('fhFrom').value=bounds[0];by('fhTo').value=bounds[1];
    }else if(span!=='custom'&&slots.length){
      by('fhTo').value=slots.at(-1);
      by('fhFrom').value=span==='all'?slots[0]:slots.at(-Number(span))??slots[0];
    }
    render();
  }
  box.querySelector('.fh-presets').onclick=e=>{
    const b=e.target.closest('[data-kind]');if(!b||b.dataset.kind===state.kind)return;
    state.kind=b.dataset.kind;
    for(const x of box.querySelectorAll('[data-kind]'))x.setAttribute('aria-pressed',x===b?'true':'false');
    periods(true);
  };
  by('fhCount').onchange=preset;
  by('fhDecade').onclick=()=>{by('fhCount').value=by('fhCount').value==='decade'?by('fhCount').options[0].value:'decade';preset();};
  for(const id of ['fhFrom','fhTo'])by(id).onchange=()=>{
    by('fhCount').value='custom';
    if(+by('fhFrom').value>+by('fhTo').value)by(id==='fhFrom'?'fhTo':'fhFrom').value=by(id).value;
    render();
  };
  by('fhDirection').onchange=()=>{state.horizontal=by('fhDirection').value==='right';render();};
  function shape(row,def){
    const [a,b,total]=def.keys.map(k=>row?.[k]);
    if(![a,b,total].every(valid))return null;
    return {a,b,total,lo:Math.min(0,a)+Math.min(0,b),hi:Math.max(0,a)+Math.max(0,b)};
  }
  function scale(parts) {
    const hi=Math.max(0,...parts.map(p=>p.hi)),lo=Math.min(0,...parts.map(p=>p.lo));
    const rough=(hi-lo||1)/5,unit=10**Math.floor(Math.log10(rough));
    const step=[1,1.5,2,2.5,3,4,5,6,8,10].find(s=>unit*s>=rough)*unit;
    const first=Math.floor(lo/step),last=Math.max(first+1,Math.ceil(hi/step));
    const pct=n=>100*(n/step-first)/(last-first);
    const ticks=Array.from({length:last-first+1},(_,i)=>(first+i)*step);
    return {pct,ticks};
  }
  const num=v=>fmt(v,Math.abs(v)<1?2:1);
  const line=(cell,i)=>{
    const def=defs[i],p=shape(cell.row,def);
    return cell.ticker+' · '+label(cell.slot)+(cell.row?' · '+when(cell.row.end):'')+' · '+
      (p?def.total+' '+fmt(p.total)+' · '+def.a+' '+fmt(p.a)+' · '+def.b+' '+fmt(p.b)+' · USD billions':
        i===1&&valid(cell.row?.equity)?'Net assets only · '+fmt(cell.row.equity)+' USD billion · Balance sheet incomplete':'No reported pair');
  };
  function chart(i,slots){
    const def=defs[i],side=state.horizontal;
    const parts=state.cells.map(c=>shape(c.row,def)).filter(Boolean);
    const {ticks,pct}=scale(parts);
    const axis=ticks.map(t=>'<span style="--p:'+pct(t)+'%">'+fmt(t,3)+'</span>').join('');
    const grid=ticks.map(t=>'<i class="fh-rule '+(t===0?'base':'')+'" style="--p:'+pct(t)+'%"></i>').join('');
    const segment=(value,start,part)=>'<i class="fh-part '+part+(value<0?' negative':'')+'" style="--p:'+pct(start+Math.min(0,value))+'%;--length:'+Math.abs(pct(value)-pct(0))+'%">'+
      (num(value).length<=6?'<span>'+num(value)+'</span>':'')+'</i>';
    const bar=cell=>{
      const p=shape(cell.row,def);
      const drawing=p?segment(p.a,0,'first')+segment(p.b,p.a*p.b>0?p.a:0,'second')+
        '<i class="fh-mark" style="--p:'+pct(p.total)+'%"></i>'+
        '<b class="fh-total" style="--p:'+pct(p.hi)+'%">'+num(p.total)+'</b>':
        '<span class="fh-na" style="--p:'+pct(0)+'%">'+
        (i===1&&valid(cell.row?.equity)?'Net '+num(cell.row.equity):'—')+'</span>';
      const desc=esc(line(cell,i));
      return '<button class="fh-bar" data-cell="'+cell.id+'" data-plot="'+i+'" aria-label="'+desc+'" title="'+desc+'">'+
        '<span class="fh-stick">'+drawing+'</span><span class="fh-name">'+icon(cell.ticker)+'<span>'+esc(cell.ticker)+'</span></span></button>';
    };
    const blocks=slots.map(s=>'<div class="fh-period"><div class="fh-lanes">'+state.cells.filter(c=>c.slot===s).map(bar).join('')+
      '</div><strong class="fh-time"><span>'+label(s)+'</span></strong></div>').join('');
    const key='<div class="fh-key"><span class="first">'+def.a+'</span><span class="second">'+def.b+'</span><span class="negative">Negative</span><span class="fh-tick">'+def.total+'</span></div>';
    const area='<div class="fh-frame '+(side?'across':'up')+'"><div class="fh-scale" aria-hidden="true">'+axis+'</div>'+
      '<div class="fh-pane" role="region" tabindex="0" aria-label="'+def.title+' grouped by period, USD billions">'+
      '<div class="fh-stage"><div class="fh-grid" aria-hidden="true">'+grid+'</div>'+blocks+'</div></div></div>';
    return '<section class="fh-plot '+def.color+'"><div class="fh-heading"><h3>'+def.title+'</h3><span class="fh-units">USD billions</span></div>'+
      key+(parts.length?area:'<p class="empty">No verified pairs in these periods.</p>')+
      '<div class="fh-read" id="fhRead'+i+'">'+esc(def.note)+'</div></section>';
  }
  function links(r){
    return (r?.sources||[]).map(s=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(s.url)+'">'+esc(s.label)+' ↗</a>').join(' · ');
  }
  const fields=['revenue','remainder','income','assets','liabilities','equity'];
  const titles=['Revenue','Net costs','Net income','Assets','Liabilities','Net assets'];
  const reason=(ticker,slot)=>{
    const dates=data(ticker)?.rows.filter(r=>r.kind===state.kind).map(r=>r.slot)||[];
    if(!dates.length)return 'No statements available for this frequency.';
    if(slot<Math.min(...dates))return 'The verified series starts in '+label(Math.min(...dates))+'.';
    if(slot>Math.max(...dates))return 'Latest verified period is '+label(Math.max(...dates))+'.';
    return 'No verified statement for this period.';
  };
  function gaps(){
    const descriptions=[];
    for(const ticker of state.chosen){
      const cells=state.cells.filter(c=>c.ticker===ticker),notes=[];
      for(const [i,d] of defs.entries()){
        const missing=cells.filter(c=>!shape(c.row,d)).map(c=>c.slot);
        if(!missing.length)continue;
        const ranges=[];
        for(const slot of missing){
          if(ranges.length&&ranges.at(-1)[1]===slot-1)ranges.at(-1)[1]=slot;
          else ranges.push([slot,slot]);
        }
        notes.push((i?'Balance sheet':'Income statement')+' · '+ranges.map(([a,b])=>a===b?label(a):label(a)+' – '+label(b)).join(', '));
      }
      if(notes.length)descriptions.push('<div>'+pick(ticker)+'<span>'+esc(notes.join(' / '))+'</span></div>');
    }
    by('fhGaps').hidden=!descriptions.length;
    by('fhGapTitle').textContent='Missing figures · '+descriptions.length+(descriptions.length===1?' company':' companies');
    by('fhMissing').innerHTML=descriptions.join('');
  }
  function evidence(){
    const G=root.CrossAssetGrid;
    const heat=G?.heat(state.cells.map(c=>c.row).filter(Boolean),fields);
    return '<div role="region" class="scroller" tabindex="0" aria-label="Historical statements"><table class="fh-table"><caption>USD billions · original reporting periods</caption><thead><tr><th>Period</th><th>Company</th><th>Issuer period</th><th>End</th>'+
      titles.map(t=>'<th>'+t+'</th>').join('')+'<th>Currency and source</th></tr></thead><tbody>'+
      state.cells.map(({ticker,slot,row:r})=>'<tr><th scope="row">'+label(slot)+'</th><td>'+esc(ticker)+'</td><td>'+esc(r?.label||'—')+'</td><td>'+when(r?.end)+'</td>'+
        fields.map(k=>'<td class="'+(r?.[k]<0?'loss':'')+'">'+(heat&&r?G.paint(heat(r,k),fmt(r[k],3)):fmt(r?.[k],3))+'</td>').join('')+
        '<td>'+(r?esc(r.currency)+' · '+links(r)+'<small>'+esc(r.fxNote)+' '+esc(r.note)+'</small>':esc(reason(ticker,slot)))+'</td></tr>').join('')+'</tbody></table></div>';
  }
  function render(){
    const slots=state.periods.filter(k=>k>=+by('fhFrom').value&&k<=+by('fhTo').value);
    state.cells=[];
    const yearly=state.kind==='year';
    for(const slot of slots)for(const ticker of state.chosen){
      const rows=data(ticker)?.rows.filter(r=>r.kind===state.kind&&r.slot===slot)||[];
      state.cells.push({ticker,slot,row:rows.length===1?rows[0]:null,id:state.cells.length});
    }
    const complete=state.cells.filter(x=>shape(x.row,defs[0])&&shape(x.row,defs[1])).length;
    by('fhStatus').textContent=state.chosen.length+(state.chosen.length===1?' company':' companies')+' · '+slots.length+(slots.length===1?' period':' periods')+' · Both charts available for '+fmt(complete,0)+' of '+fmt(state.cells.length,0);
    by('fhDecade').setAttribute('aria-pressed',String(by('fhCount').value==='decade'));
    gaps();
    by('fhBasis').textContent=(yearly?'Full years grouped by the company’s fiscal year.':'Standalone quarters grouped by nearest calendar quarter-end.'+
      (state.chosen.includes('COST')?' Costco follows its fiscal sequence, with February in Q1 and May in Q2.':''))+
      ' Same company order in both charts. Select a bar for figures and filings. A dash means unavailable.'+
      (state.cells.some(c=>valid(c.row?.equity)&&!shape(c.row,defs[1]))?' “Net” alone shows net assets when the full balance sheet is unavailable.':'');
    by('fhTable').innerHTML='';
    by('fhEvidence').hidden=!state.cells.length;
    if(!state.cells.length){
      by('fhCharts').innerHTML='<p class="empty">'+(state.chosen.length?'No available reports. Try another frequency.':'Choose a company to begin.')+'</p>';return;
    }
    by('fhCharts').innerHTML=defs.map((_,i)=>chart(i,slots)).join('');
    const panes=[...box.querySelectorAll('.fh-pane')];
    const scroll=state.horizontal?'scrollTop':'scrollLeft';
    for(const pane of panes){
      pane.parentElement.style.setProperty('--gutter',(pane.offsetWidth-pane.clientWidth)+'px');
      pane[scroll]=state.horizontal?pane.scrollHeight:pane.scrollWidth;
      pane.onscroll=()=>{for(const other of panes)if(other!==pane&&Math.abs(other[scroll]-pane[scroll])>1)other[scroll]=pane[scroll];};
    }
    if(by('fhEvidence').open)by('fhTable').innerHTML=evidence();
  }
  by('fhEvidence').ontoggle=()=>{if(by('fhEvidence').open)by('fhTable').innerHTML=evidence();};
  const charts=by('fhCharts');
  charts.onfocusin=charts.onpointerover=e=>{
    const button=e.target.closest('[data-cell]');if(!button)return;
    box.querySelectorAll('.fh-bar.focused').forEach(b=>b.classList.remove('focused'));
    box.querySelectorAll('[data-cell="'+button.dataset.cell+'"]').forEach(b=>b.classList.add('focused'));
    defs.forEach((_,i)=>by('fhRead'+i).textContent=line(state.cells[+button.dataset.cell],i));
  };
  charts.onpointerleave=charts.onfocusout=()=>{
    box.querySelectorAll('.fh-bar.focused').forEach(b=>b.classList.remove('focused'));
    defs.forEach((d,i)=>{if(by('fhRead'+i))by('fhRead'+i).textContent=d.note;});
  };
  charts.onclick=e=>{
    const button=e.target.closest('[data-cell]');if(!button)return;
    const {row:r,ticker:t,slot}=state.cells[+button.dataset.cell];
    by('fhInspect').innerHTML='<h2 id="fhTitle">'+pick(t)+'</h2><p>'+esc(data(t)?.name)+' · '+label(slot)+'</p>'+
      (r?'<p class="note">'+esc(r.label)+' · '+(r.start?when(r.start)+' – ':'Ended ')+when(r.end)+'</p><strong>USD billions</strong><dl>'+
        fields.map((k,i)=>'<dt>'+titles[i]+'</dt><dd class="'+(r[k]<0?'loss':'')+'">'+fmt(r[k],3)+'</dd>').join('')+
        '</dl><p class="note">'+esc(defs[0].note)+' '+esc(r.note)+'</p><p>'+esc(r.currency)+' · '+esc(r.fxNote)+'</p><p>'+links(r)+'</p>':
        '<p class="note">'+esc(reason(t,slot))+'</p>');
    by('fhDialog').showModal();
  };
  async function start(){
    try{
      const read=async name=>{
        const r=await fetch('data/'+name+'.json',{cache:'no-cache',signal:AbortSignal.timeout(20000)});
        if(!r.ok)throw Error('Unavailable statement');
        return r.json();
      };
      state.data=box.dataset.snapshot?await read(box.dataset.snapshot):await H.load(read);
      if(!state.data.some(d=>d.rows.length))throw Error('No filings');
      by('fhContent').hidden=false;pickers();periods(true);
    }catch{by('fhStatus').textContent='Statement history unavailable. Reload to try again.';}
  }
  start();
})(window);
