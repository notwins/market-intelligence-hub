(async function () {
  'use strict';
  const $=id=>document.getElementById(id);
  const {price,grid,support}=window.SISurface;
  const brands={NVDA:'#426100',TSM:'#ab202b',BABA:'#a53a00',GOOGL:'#455e98',AMZN:'#8f4a00',MSFT:'#005a9e'};
  const date=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const unique=array=>[...new Set(array)];
  const shares=g=>g.basket.join(' / ');
  const snap=g=>g.time+' · '+g.days+'d';
  const pct=x=>Number(x.toFixed(2))+'%';
  const cols=['coupon','ko'];
  let book,groups,group,view='surface',c=12.5,k=98,adjusted=false;
  function options(id,values,active,label=x=>x) {
    $(id).replaceChildren(...values.map(v=>new Option(label(v),v)));
    $(id).value=active;$(id).disabled=values.length===1;
  }
  function selectGroup(next,reset=false) {
    group=next;
    const basket=groups.filter(g=>shares(g)===shares(group));
    const currency=basket.filter(g=>g.ccy===group.ccy);
    const period=currency.filter(g=>snap(group)===snap(g));
    options('basket',unique(groups.map(shares)),shares(group));
    options('currency',unique(basket.map(g=>g.ccy)),group.ccy);
    options('snapshot',unique(currency.map(snap)),snap(group),v=>{
      const set=currency.filter(g=>snap(g)===v);
      const shape=set.some(g=>grid(g).cells.length)?'3D':set.some(g=>g.points.length>1)?'Curve':'Point';
      return v+' · '+shape;
    });
    $('ki').innerHTML=period.map(g=>'<button value="'+g.ki+'" aria-pressed="'+(g===group)+'">'+pct(g.ki)+'</button>').join('');
    const {coupons,kos,cells}=grid(group);
    const single=group.points.length===1;
    if(reset){c=12.5;k=98;view='surface';window.SIPlot.reset();}
    if (!cells.length) view='ko';
    else if (reset || $('views').hidden) view='surface';
    $('views').hidden=!cells.length;
    adjusted=price(group,c,k)===null;
    if (adjusted) {
      const distance=([x,y])=>Math.abs(x-(Number.isFinite(c)?c:12.5))+Math.abs(y-(Number.isFinite(k)?k:98));
      [c,k]=[...group.points].sort((a,b)=>distance(a)-distance(b))[0];
    }
    $('identity').innerHTML=group.basket.map(t=>'<span style="color:'+brands[t]+'"><img alt="" src="assets/company-logos/'+(t==='GOOGL'?'GOOG':t)+'.webp">'+t+'</span>').join('');
    $('stamp').textContent=date(book.date)+' · '+group.time+' · '+group.ccy+' · '+book.months+'M '+book.product+' · KI '+pct(group.ki);
    $('counts').textContent=date(book.date)+' · '+group.time+' · '+group.ccy+' · KI '+pct(group.ki)+' · '+group.points.length+' distinct '+(single?'point':'points')+' from '+group.rfqs+' '+(group.rfqs===1?'RFQ':'RFQs');
    $('terms').textContent=group.ccy+' '+book.product+' · '+book.months+' months · '+book.couponFrequency.toLowerCase()+' coupon · '+book.koFrequency.toLowerCase()+' KO with memory · '+book.kiType+' KI at '+pct(group.ki)+' · stepdown '+pct(group.step)+' · upfront '+pct(group.upfront)+'. Settlement '+date(group.settlement)+' ('+group.days+' days), expiry '+date(group.expiry)+', maturity '+date(group.maturity)+'.';
    $('provenance').textContent='SI indicative pricing · '+date(book.date)+' · Indicative and Model sheets. '+groups.reduce((n,g)=>n+g.rfqs,0).toLocaleString('en-GB')+' RFQs across '+unique(groups.map(shares)).length+' baskets. Times are as recorded, with no time zone supplied.';
    [coupons,kos].forEach((axis,i)=>{
      const name=cols[i],lo=axis[0],hi=axis.at(-1);
      for(const field of [$(name),$(name+'-range')]) {
        field.min=lo;field.max=hi;field.disabled=lo===hi;
      }
      $(name+'-range').hidden=lo===hi;
      $(name+'-ends').innerHTML=lo===hi?'<span>Fixed in this snapshot</span>':'<span>'+pct(lo)+'</span><span>'+pct(hi)+'</span>';
    });
    const {rows}=grid(group);
    $('matrix').innerHTML='<thead><tr><th scope="col">KO ↓<br>Coupon →</th>'+coupons.map(x=>'<th scope="col">'+pct(x)+'</th>').join('')+'</tr></thead><tbody>'+
      kos.map((v,j)=>'<tr><th scope="row">'+pct(v)+'</th>'+coupons.map((u,i)=>{
        const p=rows[i][j];
        if(!p)return '<td class="empty">—</td>';
        return '<td><button data-c="'+u+'" data-k="'+v+'" aria-label="Coupon '+pct(u)+', KO '+pct(v)+', quoted strike '+p.z.toFixed(2)+'%">'+p.z.toFixed(2)+'%</button></td>';
      }).join('')+'</tr>').join('')+'</tbody>';
    show();
  }
  function centerQuotes() {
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
    const z=price(group,c,k),nodes=support(group,c,k),actual=nodes.length===1;
    const original=nodes.length===2&&(nodes[0].k===nodes[1].k?group.couponCurves.includes(k):group.koCurves.includes(c));
    const single=group.points.length===1;
    const is3d=view==='surface',byC=view==='coupon';
    const status=z===null?'Unavailable':actual?'Quoted':'Estimated';
    $('answer').textContent=z===null?'—':z.toFixed(2)+'%';
    $('badge').textContent=status;
    $('badge').className=actual?'quoted':'';
    $('answer-detail').textContent=z===null?'Outside the supported grid':actual?'Indicative · '+date(book.date):original?'Workbook curve · PCHIP':nodes.length===4?'Two-input model · bicubic':'Model curve · local interpolation';
    $('surface-title').textContent=single?'Indicative strike':is3d?'Nonlinear strike surface':byC?'Strike by coupon':'Strike by KO';
    $('views').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(view===b.dataset.view)));
    const crossSection=byC?grid(group).kos.includes(k):grid(group).coupons.includes(c);
    $('how').textContent=single?'One distinct quote':is3d?'Drag to rotate · Select a dot to inspect':crossSection?'Select a dot to inspect':'Interpolated cross-section';
    $('legend').innerHTML=is3d?'Strike &nbsp;45% <b></b> 110%':'<strong>Strike (%)</strong> · '+(byC?'KO '+(Number.isFinite(k)?pct(k):'—'):'Coupon '+(Number.isFinite(c)?pct(c):'—'));
    $('chart-description').textContent=single?'One price is available for these terms. No curve can be fitted.':is3d?'Dots show indicative quotes. The surface estimates strikes between them.':(crossSection?'Solid dots show quotes. The line shows estimates between them.':'Open dots and the line show estimates at the selected level.');
    if(!is3d && !single && !Number.isFinite(byC?k:c)) $('chart-description').textContent='Enter both targets to see this cross-section.';
    $('chart').setAttribute('aria-label',$('surface-title').textContent+' for '+shares(group)+'. '+$('stamp').textContent+'. '+status+' strike '+$('answer').textContent+'. Exact quotes in the following table.');
    [c,k].forEach((v,i)=>{
      const name=cols[i];
      if(editing!==name) $(name).value=Number.isFinite(v)?v.toFixed(2):'';
      if(Number.isFinite(v)) $(name+'-range').value=v;
    });
    const pointButton=p=>'<button class="point" data-c="'+p.c+'" data-k="'+p.k+'"><span>'+pct(p.c)+' coupon · '+pct(p.k)+' KO</span><strong>'+p.z.toFixed(2)+'%</strong></button>';
    $('support').innerHTML='<div class="row"><h3>'+(actual?'Selected quote':nodes.length?'Surrounding quotes':'No estimate')+'</h3><a href="#observations">Quote grid ↓</a></div>'+
      (nodes.length?nodes.map(pointButton).join(''):'<p class="advice">Choose a quoted point or move the targets inside a complete part of the grid.</p>');
    const reversal=nodes.some(a=>nodes.some(b=>(a.k===b.k&&a.c<b.c&&a.z>b.z)||(a.c===b.c&&a.k<b.k&&a.z<b.z)));
    $('warning').hidden=!reversal&&!adjusted;
    $('warning').textContent=reversal?'These quotes reverse the usual local direction. Check the original levels before using this estimate.':adjusted?'The previous targets were unavailable. The controls now show a nearby quote.':'';
    $('matrix').querySelectorAll('button').forEach(b=>{
      const hit=nodes.some(p=>p.c===+b.dataset.c&&p.k===+b.dataset.k);
      b.classList.toggle('supported',hit);
      b.setAttribute('aria-pressed',String(actual&&hit));
    });
    if(editing!=='table') centerQuotes();
    $('target-summary').textContent=Number.isFinite(c)&&Number.isFinite(k)?pct(c)+' coupon · '+pct(k)+' KO':'Set coupon and KO';
    window.SIPlot.show({group,c,k,z,view},pick);
  }
  function pick(x,y,from){adjusted=false;c=x;k=y;show(from);}
  function prefer(list) {
    return list.find(g=>grid(g).cells.length)||list.find(g=>g.points.length>1)||list[0];
  }
  function onChange(id,callback){$(id).addEventListener('change',e=>callback(e.target.value));}
  try {
    const response=await fetch('si-surface-data.json?v=20261231.1');
    if(!response.ok)throw Error('Pricing data unavailable');
    book=await response.json();groups=book.groups;
    $('workspace').hidden=false;
    // Match the same published basket across the two currency shortcuts.
    const ccy=new URLSearchParams(location.search).get('ccy');
    const requested=['USD','SGD'].includes(ccy);
    const candidates=requested?groups.filter(g=>g.ccy===ccy&&shares(g)==='NVDA / TSM / BABA'):[];
    if(requested&&!candidates.length){
      $('workspace').hidden=true;
      $('loading').textContent=ccy+' basket unavailable for this snapshot. Open the FCN desk to review other baskets.';
      return;
    }
    selectGroup(requested?prefer(candidates):groups[0],true);
    $('loading').hidden=true;
    document.fonts.ready.then(centerQuotes);
    new ResizeObserver(centerQuotes).observe($('matrix').parentElement);
    $('reset').onclick=()=>selectGroup(groups[0],true);
    onChange('basket',v=>{view='surface';selectGroup(prefer(groups.filter(g=>shares(g)===v)));});
    onChange('currency',v=>selectGroup(prefer(groups.filter(g=>shares(g)===shares(group)&&g.ccy===v))));
    onChange('snapshot',v=>{
      const set=groups.filter(g=>shares(g)===shares(group)&&g.ccy===group.ccy&&snap(g)===v);
      selectGroup(set.find(g=>g.ki===group.ki)||prefer(set));
    });
    $('ki').onclick=e=>{
      if(!e.target.matches('button'))return;
      selectGroup(groups.find(g=>shares(g)===shares(group)&&g.ccy===group.ccy&&snap(g)===snap(group)&&g.ki===Number(e.target.value)));
      $('ki').querySelector('[aria-pressed=true]').focus({preventScroll:true});
    };
    $('views').onclick=e=>{if(e.target.dataset.view){view=e.target.dataset.view;show();}};
    for (const name of cols) {
      for (const input of [$(name),$(name+'-range')]) input.oninput=()=>{
        adjusted=false;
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
    $('loading').textContent='The pricing model could not load. Refresh this page to try again.';
    console.error(error);
  }
})();
