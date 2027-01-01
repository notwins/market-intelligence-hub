(async function () {
  'use strict';
  const $=id=>document.getElementById(id);
  const {price,grid,support}=window.SISurface;
  const pct=x=>Number(x.toFixed(2))+'%';
  const cols=['coupon','ko'];
  let book,groups,group,view='surface',c=6.5,k=100;
  function options(id,values,active,label=x=>x) {
    $(id).replaceChildren(...values.map(v=>new Option(label(v),v)));
    $(id).value=active;$(id).disabled=values.length===1;
  }
  function selectGroup(next,reset=false) {
    group=next;
    options('vol',book.volatilityPct,group.vol,pct);
    options('currency',book.currencies,group.ccy);
    options('tenor',book.months,group.months,m=>m+' months');
    $('ki').innerHTML=book.barrierPct.map(i=>'<button value="'+i+'" aria-pressed="'+(i===group.ki)+'">'+pct(i)+'</button>').join('');
    const {coupons,kos}=grid(group);
    if(reset){c=6.5;k=100;view='surface';window.SIPlot.reset();}
    $('identity').textContent='Initial level 100 · KO at month '+group.months/2;
    $('stamp').textContent='Illustration · '+group.ccy+' · '+group.months+'M · KI '+pct(group.ki)+' · Vol '+pct(group.vol);
    $('counts').textContent=$('stamp').textContent+' · '+group.points.length+' calculated points';
    $('terms').textContent='Fixed coupon per year · '+group.months+' months · Single KO check after '+group.months/2+' months · European KI at '+pct(group.ki)+'.';
    $('provenance').textContent='Generated in this browser from assumptions only. No market observation date applies. No basket prices are used.';
    [coupons,kos].forEach((axis,i)=>{
      const name=cols[i],lo=axis[0],hi=axis.at(-1);
      for(const field of [$(name),$(name+'-range')]) {
        field.min=lo;field.max=hi;field.disabled=lo===hi;
      }
      $(name+'-range').hidden=lo===hi;
      $(name+'-ends').innerHTML=lo===hi?'<span>Fixed in this example</span>':'<span>'+pct(lo)+'</span><span>'+pct(hi)+'</span>';
    });
    const {rows}=grid(group);
    $('matrix').innerHTML='<thead><tr><th scope="col">KO ↓<br>Coupon →</th>'+coupons.map(x=>'<th scope="col">'+pct(x)+'</th>').join('')+'</tr></thead><tbody>'+
      kos.map((v,j)=>'<tr><th scope="row">'+pct(v)+'</th>'+coupons.map((u,i)=>{
        const p=rows[i][j];
        if(!p)return '<td class="empty">—</td>';
        return '<td><button data-c="'+u+'" data-k="'+v+'" aria-label="Coupon '+pct(u)+', KO '+pct(v)+', model strike '+p.z.toFixed(2)+'%">'+p.z.toFixed(2)+'%</button></td>';
      }).join('')+'</tr>').join('')+'</tbody>';
    show();
  }
  function centerGrid() {
    const table=$('matrix'),frame=table.parentElement;
    const width=frame.clientWidth, count=grid(group).coupons.length;
    const visible=Math.max(1,Math.min(count,Math.floor((width-83)/(width<550?77:90))));
    const column=(width-83)/visible;
    table.style.width=(83+column*count)+'px';
    const current=table.querySelector('.supported');
    if(!current)return;
    const td=current.closest('td'), tr=td.parentElement;
    const rowHeight=tr.getBoundingClientRect().height;
    const lines=Math.floor((frame.clientHeight-table.tHead.offsetHeight)/rowHeight);
    frame.scrollTop=Math.max(0,tr.sectionRowIndex-Math.floor((lines-1)/2))*rowHeight;
    frame.scrollLeft=Math.max(0,td.cellIndex-1-Math.floor((visible-1)/2))*column;
  }

  function show(editing) {
    const z=price(group,c,k),nodes=support(group,c,k),direct=nodes.length===1;
    const is3d=view==='surface',byC=view==='coupon';
    const status=z===null?'Unavailable':direct?'Model point':'Interpolated';
    $('answer').textContent=z===null?'—':z.toFixed(2)+'%';
    $('badge').textContent=status;
    $('badge').className=direct?'direct':'';
    $('answer-detail').textContent=z===null?'Outside the model grid':direct?'Calculated · illustrative':nodes.length===4?'Illustrative · bicubic':'Illustrative · cubic curve';
    $('surface-title').textContent=is3d?'Nonlinear strike surface':byC?'Strike by coupon':'Strike by KO';
    $('views').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(view===b.dataset.view)));
    const crossSection=byC?grid(group).kos.includes(k):grid(group).coupons.includes(c);
    $('how').textContent=is3d?'Drag to rotate · Select a dot to inspect':crossSection?'Select a dot to inspect':'Interpolated cross-section';
    $('legend').innerHTML=is3d?'Strike &nbsp;45% <b></b> 110%':'<strong>Strike (%)</strong> · '+(byC?'KO '+(Number.isFinite(k)?pct(k):'—'):'Coupon '+(Number.isFinite(c)?pct(c):'—'));
    $('chart-description').textContent=is3d?'Dots show calculated strikes. The surface estimates strikes between them.':(crossSection?'Solid dots show model points. The line shows estimates between them.':'Open dots and the line show estimates at the selected level.');
    if(!is3d && !Number.isFinite(byC?k:c)) $('chart-description').textContent='Enter both targets to see this cross-section.';
    $('chart').setAttribute('aria-label',$('surface-title').textContent+'. '+$('stamp').textContent+'. '+status+' strike '+$('answer').textContent+'. Model points in the following table.');
    [c,k].forEach((v,i)=>{
      const name=cols[i];
      if(editing!==name) $(name).value=Number.isFinite(v)?v.toFixed(2):'';
      if(Number.isFinite(v)) $(name+'-range').value=v;
    });
    const pointButton=p=>'<button class="point" data-c="'+p.c+'" data-k="'+p.k+'"><span>'+pct(p.c)+' coupon · '+pct(p.k)+' KO</span><strong>'+p.z.toFixed(2)+'%</strong></button>';
    $('support').innerHTML='<div class="row"><h3>'+(direct?'Selected point':nodes.length?'Surrounding points':'No estimate')+'</h3><a href="#observations">Model grid ↓</a></div>'+
      (nodes.length?nodes.map(pointButton).join(''):'<p class="advice">Choose a model point or move the targets inside a complete part of the grid.</p>');
    $('matrix').querySelectorAll('button').forEach(b=>{
      const hit=nodes.some(p=>p.c===+b.dataset.c&&p.k===+b.dataset.k);
      b.classList.toggle('supported',hit);
      b.setAttribute('aria-pressed',String(direct&&hit));
    });
    if(editing!=='table') centerGrid();
    $('target-summary').textContent=Number.isFinite(c)&&Number.isFinite(k)?pct(c)+' coupon · '+pct(k)+' KO':'Set coupon and KO';
    window.SIPlot.show({group,c,k,z,view},pick);
  }
  function pick(x,y,from){c=x;k=y;show(from);}
  try {
    const response=await window.MarketData.request('si-surface-data.json?v=illustration1',
      {cache:'no-store',integrity:'sha256-zOxTT+Vwgv2VI2xTSvFpUXKzLOskJPKcXI0djpGwtLA='});
    if(!response.ok)throw Error('Illustration settings unavailable');
    book=await response.json();
    const initial=new URLSearchParams(location.search).get('ccy')==='SGD'?'SGD':'USD';
    function reset(){
      groups=window.SISurface.scenarios(book,initial);
      selectGroup(groups[0],true);
    }
    function choose(change){
      const {vol,months,ki,ccy}={...group,...change};
      if(ccy!==group.ccy)groups=window.SISurface.scenarios(book,ccy);
      selectGroup(groups.find(g=>g.vol===vol&&g.months===months&&g.ki===ki));
    }
    $('workspace').hidden=false;
    reset();
    $('loading').hidden=true;
    document.fonts.ready.then(centerGrid);
    new ResizeObserver(centerGrid).observe($('matrix').parentElement);
    $('reset').onclick=reset;
    $('vol').onchange=e=>choose({vol:+e.target.value});
    $('currency').onchange=e=>choose({ccy:e.target.value});
    $('tenor').onchange=e=>choose({months:+e.target.value});
    $('ki').onclick=e=>{
      if(!e.target.matches('button'))return;
      choose({ki:+e.target.value});
      $('ki').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    };
    $('views').onclick=e=>{if(e.target.dataset.view){view=e.target.dataset.view;show();}};
    for (const name of cols) {
      for (const input of [$(name),$(name+'-range')]) input.oninput=()=>{

        if(name==='coupon')c=input.valueAsNumber;else k=input.valueAsNumber;
        show(input.id);
      };
      $(name).onchange=()=>{
        const x=$(name).valueAsNumber;
        if(Number.isFinite(x)) {
          if (name==='coupon') c=+x.toFixed(2);else k=+x.toFixed(2);
          show();
        }
      };
    }
    for(const id of ['matrix','support']) $(id).onclick=e=>{
      const button=e.target.closest('button[data-c]');
      if(button) pick(Number(button.dataset.c),Number(button.dataset.k),id==='matrix'?'table':undefined);
    };
  } catch(error) {
    $('workspace').hidden=true;$('loading').hidden=false;
    $('loading').textContent='Illustration unavailable. The model settings could not be verified.';
    console.error(error);
  }
})();
