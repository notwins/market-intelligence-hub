(function(root){
  'use strict';
  const C=()=>root.SITrackerCore;
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const valid=x=>typeof x==='number'&&Number.isFinite(x);
  const fmt=(x,d=2)=>valid(x)?x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
  const usd=x=>valid(x)?'US$'+fmt(x):'—';
  const gapUSD=x=>valid(x)?'US$'+(x!==0&&Math.abs(x)<.005?fmt(x,Math.min(8,Math.ceil(-Math.log10(Math.abs(x)))+1)):fmt(x)):'—';
  const signed=(x,suffix='',digits=2)=>valid(x)?(x>0?'+':'')+fmt(x,digits)+suffix:'—';
  const precise=(x,suffix='')=>valid(x)?fmt(x,x!==0&&Math.abs(x)<.005?Math.min(8,Math.ceil(-Math.log10(Math.abs(x)))+1):2)+suffix:'—';
  const date=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')?new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}):'Not supplied';
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const tone=x=>valid(x)?x<0?'neg':'pos':'';
  const percent=n=>valid(n)?fmt(n,Number.isInteger(n)?0:2)+'%':'—';
  const gap=(b,label)=>!valid(b?.gapUSD)?label+' unavailable':b.gapUSD===0?'At '+label:
    `${gapUSD(Math.abs(b.gapUSD))} ${b.gapUSD>0?'above':'below'} ${label}`;
  function bar(leg,row,m){
    // One scale across the basket. Keep text separate from close or coincident ticks.
    const points=[
      ['ki','KI',row.ki,leg.ki?.price],['strike','Strike',row.strike,leg.strike?.price],
      ['ref','Trade',100,leg.reference?.value],['ko','KO',m.currentKO,leg.ko?.price]
    ].filter(p=>valid(p[2]));
    const levels=points.map(p=>p[2]).concat(m.legs.map(l=>l.level).filter(valid));
    const low=Math.floor(Math.min(...levels)/5)*5-5, high=Math.ceil(Math.max(...levels)/5)*5+5;
    const x=v=>100*(v-low)/(high-low), now=valid(leg.level)?x(leg.level):null;
    const label=points.map(([,k,p])=>k+' '+percent(p)).join(', ');
    return `<div class="si-axis" role="img" aria-label="${esc(leg.ticker)} from ${low}% to ${high}% of trade price. ${label}. Current level ${percent(leg.level)}.">
      <div class="si-track" style="--ki-stop:${x(row.ki)}%;--strike-stop:${x(row.strike)}%">
        ${points.map(([key,,v])=>`<i class="mark-${key}" style="left:${x(v)}%"></i>`).join('')}
        ${now===null?'':`<span class="si-pointer" style="left:${now}%"><b style="transform:translateX(-${now}%)">Now ${fmt(leg.level)}%</b></span>`}
      </div><div class="si-ends"><span>${low}%</span><span>${high}%</span></div>
    </div>
    <div class="si-key">${points.map(([key,k,v,price])=>`<div class="mark-${key}"><small>${k} ${percent(v)}</small><b>${usd(price)}</b></div>`).join('')}</div>`;
  }
  function legCard(l,row,m){
    const ko=l.ko, hasGap=valid(ko?.gapUSD);
    const detail=hasGap?(ko.gapUSD<0?precise(ko.moveToPct,'%')+' rise needed':
      precise(ko.gapPP,' pp')+' vs KO level'):'';
    const logo=['NVDA','AVGO','TSM'].includes(l.ticker)?`<img alt="" width="30" height="30" src="assets/company-logos/${l.ticker}.webp">`:'';
    return `<section class="tracker-leg" aria-label="${esc(l.ticker)} current barriers">
      <div class="si-leg-heading">
        <h4>${logo}${esc(l.ticker)}</h4>
        <div><b class="si-price">${usd(l.latest?.value)}</b>
        <small class="${tone(l.dayMovePct)}">${signed(l.dayMovePct,'%')} day</small></div>
      </div>
      <div class="si-leg-meta"><span>${l.latest?date(l.latest.date)+' close':'Close unavailable'}</span>
        <span>Since trade <b class="${tone(l.tradeMovePct)}">${signed(l.tradeMovePct,'%')}</b></span>
      </div>
      ${bar(l,row,m)}
      <div class="si-gap"><div><b class="${tone(l.strike?.gapUSD)}">${gap(l.strike,'strike')}</b><small>${signed(l.strike?.abovePct,'%')} vs strike</small></div>
        ${valid(m.currentKO)?`<div><b class="${tone(ko?.gapUSD)}">${gap(ko,'KO')}</b><small>${detail}</small></div>`:''}
      </div>
    </section>`;
  }
  function summaryCard(data,row,w,m,i){
    const next=m.nextObservation, low=m.worstLevel;
    const weakest=valid(low)?m.legs.filter(l=>l.level===low).map(l=>l.ticker).join(' / '):'';
    const hit=valid(low)&&valid(m.currentKO)?m.legs.filter(l=>l.level>=m.currentKO).length:null;
    const count=hit===null?'':`${hit} of ${m.legs.length} at or above KO`;
    const dates=`Trade ${date(w.trade)} · Start ${date(m.start)} · Expiry ${date(m.expiry)}`;
    const refs=m.legs.map(l=>`<p><b>${esc(l.ticker)}</b> · ${usd(l.reference?.value)} on ${date(l.reference?.date)} · ${esc(l.reference?.basis||'Reference unavailable')}. Day change ${signed(l.dayMoveUSD,' USD')}, since trade ${signed(l.tradeMoveUSD,' USD')}. ${valid(l.ko?.gapPP)?'Gap to KO (current level minus KO) '+signed(l.ko.gapPP,' pp')+'.':''}</p>`).join('');
    const warning=m.warnings.filter(s=>!/^(Later observation dates|KO memory mechanics|Closing-price fallback)/.test(s));
    const fallback=m.legs.filter(l=>l.reference?.isFallback).map(l=>l.ticker);
    const fact=(label,value,note)=>`<div><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
    return `<article class="watch" data-tracker-rfq="${esc(w.id)}">
      <div class="si-heading">
        <div><h3>${row.basket.map(esc).join(' + ')}</h3><span>RFQ ${esc(w.id)} · ${row.months} months · ${esc(row.currency||'Currency unavailable')}</span></div>
        <span class="tracker-status ${m.statusCode==='active'?'is-active':''}">${esc(m.status)}</span>
      </div>
      <div class="si-stats">
        ${fact(next?'Next KO · M'+next.i:'Next KO',next?percent(m.currentKO):'—',next?date(next.date)+(next.confirmedDate?'':' · draft'):m.officialKO?'KO on '+date(m.officialKO.date):'None scheduled')}
        ${fact('Lowest level',valid(low)?fmt(low)+'%':'—',weakest?esc(weakest)+' · '+date(m.commonDate):'No comparable close')}
        ${fact('Coupon',percent(row.coupon),m.memory.enabled?'With KO memory':'No KO memory')}
        ${fact('Strike / European KI',percent(row.strike)+' / '+percent(row.ki),'Of trade reference')}
      </div>
      ${warning.length?`<p class="tracker-help">${warning.map(esc).join(' ')}</p>`:''}
      <div class="si-condition">${count?`<b>${count}.</b> `:''}${m.officialKO?'Issuer confirmation recorded on '+date(m.officialKO.date)+'.':m.ki.due?esc(m.ki.status):'KO depends on observation fixings. European KI applies at final valuation.'}
      ${fallback.length?`<span>${fallback.map(esc).join(', ')} · Opening price unavailable. Indicative barriers use the trade-date close.</span>`:''}
      </div>
      <div class="tracker-legs">${m.legs.map(l=>legCard(l,row,m)).join('')}</div>
      <p class="si-caption">The arrow shows the close relative to the trade reference (100%). ${m.memory.provisional?'KO memory rules await confirmation.':''}</p>
      <details class="tracker-section" data-section="months"><summary>Monthly KO schedule <small>${row.months} months · ${fmt(row.step,row.step%1?2:0)} pp step-down</small></summary>${monthly(row,w,m,i)}</details>
      <details class="tracker-section" data-section="history"><summary>Daily price history <small>Up to 15 sessions</small></summary>${history(data,row,w,m)}</details>
      ${settings(row,w,m,i,dates,refs)}
    </article>`;
  }
  function monthly(row,watch,m,index){
    return `<section>
      <p class="muted">KO thresholds use each share’s trade reference. Draft dates may change after business-day adjustments.</p>
      <div class="scroll" tabindex="0" aria-label="Monthly knock-out observations">
        <table class="si-schedule"><thead><tr><th>Observation</th><th>KO</th>
        ${row.basket.map(t=>`<th>${esc(t)} · KO price</th>`).join('')}<th>Result &amp; fixings</th></tr></thead>
        <tbody>${m.observations.map(o=>{
          const obs=watch.observations?.[o.i]||{},draft=!o.confirmedDate;
          const prices=row.basket.map(t=>{
            const ref=m.legs.find(l=>l.ticker===t)?.reference?.value;
            const fixing=o.fixings.find(f=>f.ticker===t);
            const value=fixing?.value??fixing?.price;
            return `<td class="si-threshold" data-label="${esc(t)} KO">
              <b>${usd(valid(ref)?ref*o.ko/100:null)}</b>
              ${valid(value)?`<small>Fixing ${usd(value)} ${valid(ref)?' · '+fmt(value/ref*100)+'%':''}</small>`:''}
            </td>`;
          }).join('');
          const inputs=row.basket.map(t=>`<label>${esc(t)} fixing · USD
             <input id="obp-${index}-${o.i}-${esc(t)}" type="number" min="0" step="any" placeholder="Actual close" data-ob-price="${o.i}" data-t="${esc(t)}" data-i="${index}" value="${esc(obs.prices?.[t]??'')}">
            </label>`).join('');
          return `<tr class="${m.nextObservation?.i===o.i?'obs-next':''}">
            <td><b>M${o.i} · ${date(o.date)}</b><small>${draft?'Draft':'Confirmed date'}${o.weekend?' · weekend':''}</small></td>
            <td class="si-ko-cell"><b>${percent(o.ko)}</b></td>${prices}
            <td class="si-ob-control"><span class="obs-state">${esc(o.status)}</span>
              ${o.memoryQualified?.length?'<small>Provisional memory · '+o.memoryQualified.map(esc).join(', ')+'</small>':''}
              <details><summary aria-label="Edit date and fixings for month ${o.i}">Edit</summary>
                <div class="formgrid"><label>Observation date
                  <input id="ob-${index}-${o.i}" type="date" data-ob-date="${o.i}" data-i="${index}" value="${esc(o.date)}"></label>
                  <label class="tracker-check"><input type="checkbox" data-ob-confirm="${o.i}" data-i="${index}" ${o.confirmedDate?'checked':''}>Contractual date confirmed</label>
                  ${inputs}
                </div>
              </details>
            </td></tr>`;
        }).join('')}</tbody></table>
      </div>
      <p class="muted">First observation · ${date(watch.firstObservation||m.observations[0]?.date)}. Expiry · ${date(m.expiry)}.
      ${m.memory.provisional?'Cumulative per-share qualification is provisional until the memory rule is confirmed.':''}</p>
    </section>`;
  }
  function history(data,row,watch,m){
    const all=[...new Set(row.basket.flatMap(t=>(data.prices[t]||[]).filter(p=>p.date>=watch.trade&&p.date<=m.asOf&&valid(p.close)).map(p=>p.date)))].sort().reverse().slice(0,15);
    return `<section><p class="muted">Latest 15 recorded sessions since trade. Each percentage is the change from that share’s trade-date reference. These are underlying-share movements, not the SI’s valuation or return.</p><div class="scroll" tabindex="0" aria-label="Share price history"><table class="tracker-history"><thead><tr><th>Market date</th>${row.basket.map(t=>`<th>${esc(t)} close · change since trade</th>`).join('')}<th>Contract stage on that date</th></tr></thead><tbody>${all.map(d=>`<tr><td><b>${date(d)}</b></td>${row.basket.map(t=>{const q=(data.prices[t]||[]).find(p=>p.date===d),ref=m.legs.find(l=>l.ticker===t)?.reference,move=valid(q?.close)&&q.close>0&&ref?100*(q.close/ref.value-1):null;return `<td class="si-threshold" data-label="${esc(t)}">${usd(q?.close)} <b class="${tone(move)}">${signed(move,'%')}</b></td>`;}).join('')}<td class="si-stage">${m.officialKO?.date&&m.officialKO.date<=d?'Issuer KO recorded':d<watch.start?'Before start':d<(watch.firstObservation||m.observations[0]?.date)?'Awaiting first observation':'Observation schedule applies'}</td></tr>`).join('')||'<tr><td colspan="5">No dated price history available.</td></tr>'}</tbody></table></div></section>`;
  }
  function settings(row,w,m,i,dates,refs){
    return `<details class="tracker-section" data-section="settings"><summary>Trade details &amp; calculations <small>References, dates &amp; CSV</small></summary><p>${dates}</p>${refs}<div class="formgrid tracker-inputs"><label>Trade date<input type="date" data-field="trade" data-i="${i}" value="${esc(w.trade||'')}"></label><label>Start date<input type="date" data-field="start" data-i="${i}" value="${esc(w.start||'')}"></label><label>First confirmed observation<input type="date" data-field="firstObservation" data-i="${i}" value="${esc(w.firstObservation||'')}"></label><label>Settlement days<input type="number" min="0" step="1" data-field="settleDays" data-i="${i}" value="${esc(w.settleDays??14)}"></label><label>Issuer-confirmed KO date<input type="date" data-field="officialKO" data-i="${i}" value="${esc(m.officialKORecorded||'')}"></label></div><p class="muted">Edits stay in this browser. Changing the trade date clears its reference prices, observations and confirmed KO. Settlement conventions require issuer confirmation. The scheduled summary uses the published list.</p><div class="formgrid tracker-inputs">${m.legs.map(l=>`<label>${esc(l.ticker)} manual reference · USD<input type="number" min="0" step="any" data-ref="${esc(l.ticker)}" data-i="${i}" value="${esc(w.fixings?.[l.ticker]?.value??'')}" placeholder="Automatic exact-date reference"><select data-ref-basis="${esc(l.ticker)}" data-i="${i}"><option value="Issuer fixing" ${w.fixings?.[l.ticker]?.basis==='Issuer fixing'?'selected':''}>Issuer fixing</option><option value="Manual open" ${w.fixings?.[l.ticker]?.basis==='Manual open'?'selected':''}>Manual open</option><option value="Manual close" ${w.fixings?.[l.ticker]?.basis==='Manual close'?'selected':''}>Manual close</option></select><span>Using ${usd(l.reference?.value)} · ${esc(l.reference?.basis||'unavailable')}</span></label>`).join('')}</div><div class="formula-grid"><div><b>Move since trade</b><br>(Latest ÷ trade reference − 1) × 100%</div><div><b>Distance above strike</b><br>Latest − strike price; % = (Latest ÷ strike price − 1) × 100%</div><div><b>KO gap in percentage points</b><br>KO level − current level. Both levels use trade reference = 100%.</div><div><b>Rise required to reach KO</b><br>(KO price ÷ latest − 1) × 100%. Negative means price is already above that barrier.</div></div><p class="tracker-method">Source precision is retained in calculations. Display rounding never determines whether a barrier was met. European KI is tested only at the contractual final valuation; an interim price below KI is a monitoring signal. Coupon cashflows and SI market value are not inferred from share prices.</p><div class="tracker-toolbar"><button data-export-summary="${i}">Download daily summary CSV</button><button data-remove-watch="${i}" class="danger">Remove from this browser’s Watch List 2</button></div></details>`;
  }
  function render(data,options){
    const host=options.host;if(!host)return;host.classList.add('si-tracker');
    const asOf=options.asOf||today();
    if(!C()){host.innerHTML='<p class="tracker-help">Tracker calculation module could not be loaded. Refresh this page.</p>';return;}
    const list=(data.watch||[]).map((w,i)=>({w,i,row:data.rows.find(r=>r.id===w.id)})).filter(x=>x.row);
    const expanded=new Set();
    // Preserve the reader's position through the five-minute price refresh and edits.
    const key=el=>el.closest('[data-tracker-rfq]')?.dataset.trackerRfq+':'+(el.dataset.section||el.querySelector('input')?.id);
    host.querySelectorAll('details[open]').forEach(el=>expanded.add(key(el)));
    host.innerHTML=list.length?list.map(({w,i,row})=>summaryCard(data,row,w,C().compute(data,row,w,{asOf}),i)).join(''):
      '<p class="tracker-help">No SIs here yet. Open Pricing Lab and add a quote to Watch List 2.</p>';
    host.querySelectorAll('details').forEach(el=>{if(expanded.has(key(el)))el.open=true;});
    host.querySelectorAll('.si-leg-heading img').forEach(img=>img.onerror=()=>img.hidden=true);
    const saveRender=()=>{options.save?.();render(data,options);options.onUpdate?.();};
    host.querySelectorAll('[data-field]').forEach(el=>el.onchange=()=>{const w=data.watch[+el.dataset.i],k=el.dataset.field;if(k==='trade'&&w.trade!==el.value){w.fixings={};w.observations={};w.officialKO='';}w[k]=k==='settleDays'?(el.value===''?14:Number(el.value)):el.value;saveRender();});
    host.querySelectorAll('[data-ref]').forEach(el=>el.onchange=()=>{const w=data.watch[+el.dataset.i],t=el.dataset.ref;w.fixings??={};if(Number(el.value)>0&&w.trade)w.fixings[t]={value:Number(el.value),basis:w.fixings[t]?.basis||'Issuer fixing',date:w.trade};else delete w.fixings[t];saveRender();});
    host.querySelectorAll('[data-ref-basis]').forEach(el=>el.onchange=()=>{const w=data.watch[+el.dataset.i],t=el.dataset.refBasis;if(w.fixings?.[t])w.fixings[t].basis=el.value;saveRender();});
    host.querySelectorAll('[data-ob-date],[data-ob-confirm],[data-ob-price]').forEach(el=>el.onchange=()=>{const w=data.watch[+el.dataset.i],key=el.dataset.obDate||el.dataset.obConfirm||el.dataset.obPrice;w.observations??={};w.observations[key]??={prices:{}};const o=w.observations[key];if(el.dataset.obDate){o.date=el.value;o.confirmedDate=false;o.prices={};}else if(el.dataset.obConfirm){o.confirmedDate=el.checked;if(!o.date){const r=data.rows.find(r=>r.id===w.id);o.date=C().scheduleFor(r,w).find(a=>String(a.i)===key)?.date;}}else{ o.prices??={};if(Number(el.value)>0)o.prices[el.dataset.t]=Number(el.value);else delete o.prices[el.dataset.t];}saveRender();});
    host.querySelectorAll('[data-remove-watch]').forEach(el=>el.onclick=()=>{if(root.confirm('Remove this RFQ from this browser’s Watch List 2?')){data.watch.splice(+el.dataset.removeWatch,1);saveRender();}});
    host.querySelectorAll('[data-export-summary]').forEach(el=>el.onclick=()=>{const w=data.watch[+el.dataset.exportSummary],r=data.rows.find(r=>r.id===w.id),m=C().compute(data,r,w,{asOf});const lines=[['RFQ','Ticker','Price date','Latest close USD','Reference date','Reference price USD','Reference basis','Since trade %','Strike USD','Above strike USD','Above strike %','KI USD','Next KO date','Next KO %','Next KO USD','KO gap pp below','Status']];m.legs.forEach(l=>lines.push([w.id,l.ticker,l.latest?.date,l.latest?.value,w.trade,l.reference?.value,l.reference?.basis,l.tradeMovePct,l.strike?.price,l.strike?.gapUSD,l.strike?.abovePct,l.ki?.price,m.nextObservation?.date,m.currentKO,l.ko?.price,valid(l.ko?.gapPP)?-l.ko.gapPP:null,m.status]));const a=document.createElement('a'),url=URL.createObjectURL(new Blob([lines.map(x=>x.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\n')],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='SI-Watch-List-2-'+w.id+'-'+asOf+'.csv';a.click();URL.revokeObjectURL(url);});
  }
  root.SITrackerUI={render,bar};
})(typeof window!=='undefined'?window:globalThis);
