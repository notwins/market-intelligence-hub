(function () {
  'use strict';
  const E=window.CrossAssetEngine, $=id=>document.getElementById(id);
  const M=window.MarketComparisons, V=window.CrossAssetValuations;
  const G=window.CrossAssetGrid;
  const board=window.CrossAssetBoard.mount((ticker,dates)=>{
    state.previous=null;
    state.wanted=[ticker,'^GSPC'];
    state.basis='price';
    for(const button of $('basis').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.value==='price'));
    $('group').value='selected';
    $('calendar').value='us';
    setDates(false,{from:dates[0],to:dates.at(-1),month:dates.at(-1)});
    $('performance-controls').scrollIntoView();
  });
  const valuationChart=V.mount($('valuations')), companyBondChart=M.mountIssues($('company-bonds'),E.roster);
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const format=(n,k=2)=>Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:k,maximumFractionDigits:k}):'—';
  const pct=(v,signed=true)=>Number.isFinite(v)?(signed&&v>0?'+':'')+format(v*100)+'%':'—';
  const date=(d,short=false)=>E.dateOK(d)?new Date(d+'T12:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short',...short?{}:{year:'numeric'}}):'—';
  const monthLabel=d=>new Date(d+'T12:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',month:'short',year:'numeric'});
  const link=(url,txt)=>/^(https:\/\/|(?:\.\/)?(?:data\/|assets\/|[\w-]+\.html))/.test(url)?
    `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(txt)} ↗</a>`:esc(txt);
  const tag=(txt,cls='')=>`<span class="badge ${cls}">${esc(txt)}</span>`;
  const tone=x=>x>0?'gain':x<0?'loss':'';
  const short=r=>({'^GSPC':'S&P 500','^SP500TR':'S&P TR','^NDX':'NDX','^XNDX':'XNDX','^STI':'STI'})[r.ticker]||r.ticker;
  const palette=['#007190','#6D28D9','#9A3412','#166534','#1D4ED8','#86198F','#45535A','#B91C1C','#18776C','#874410'];
  const colors=Array.from({length:38},(_,i)=>palette[i%palette.length]);
  function logo(r) {
    if(r.kind==='bond'||r.kind==='index') return `<svg class="icon ${r.kind}" aria-hidden="true" viewBox="0 0 24 24"><path d="${r.kind==='bond'?'M2 8L12 3L22 8ZM3 20H21M6 10V18M12 10V18M18 10V18':'M3 3V21H22M6 16L11 10L15 13L21 5'}"/></svg>`;
    return E.roster.includes(r.ticker)?`<img class="icon" src="assets/company-logos/${encodeURIComponent(r.ticker)}.webp" alt="" width="22" height="22">`:'';
  }
  document.addEventListener('error',e=>{if(e.target.matches?.('.ca img.icon'))e.target.hidden=true;},true);
  const ident=r=>`<span class="identity" title="${esc(r.name)}">${logo(r)}<b>${esc(short(r))}</b></span>`;
  const opt=(v,s)=>`<option value="${esc(v)}">${esc(s)}</option>`;
  const panel=(html,label,css='')=>`<div tabindex="0" class="scroller ${css}" role="region" aria-label="${esc(label)}">${html}</div>`;
  const empty=s=>`<p class="empty">${esc(s)}</p>`;
  const state={basis:'price',dates:[],picked:[],list:[],financials:[],bonds:{observed:[],modeled:[]},fx:{},loaded:false,
    wanted:['NVDA','AAPL','MSFT','^GSPC'],zeros:[...E.groups[0].members]};
  const selection=()=>state.basis==='model'?'zeros':'wanted';
  const otc=()=>$('calendar').value==='otc'&&state.basis!=='model';
  const weekly=()=>$('calendar').value==='fx'&&state.basis!=='model';
  const years=(r,d)=>E.dateOK(r.maturity)?format((Date.parse(r.maturity)-Date.parse(d))/(365.2425*86400000),2)+'y':null;
  const rangeDates=()=>state.dates.filter(d=>d>=$('from').value&&d<=$('to').value);
  const monthDates=()=>state.dates.slice(0,state.dates.indexOf($('month').value)+1).slice(-2);
  const json=async url=>{const r=await (globalThis.MarketData?.request||fetch)(url,{cache:'no-cache',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error(url);return r.json();};
  function bonds(basis) {
    const model=basis==='model';
    const rows=(model?state.bonds.modeled:state.bonds.observed)||[];
    if(!rows.length)return [5,10,15,20,25].map(n=>({kind:'bond',basis,name:'US Treasury',ticker:'UST '+n+'Y',values:new Map(),reason:'Treasury feed unavailable'}));
    return rows.map(r=>{
      const points=(basis==='price'?r.priceSeries:r.series)||[];
      const values=new Map(points.filter(p=>E.dateOK(p.date)&&p.date<=state.cut&&E.good(p.value)).map(p=>[p.date,p.value]));
      return {...r,kind:'bond',basis,currency:'USD',values,latest:[...values.keys()].sort().at(-1),
        exchange:r.exchange||(model?'Fed Board':'US OTC'),status:model?'Modeled':'Dated quotes',
        reason:r.reason||(!values.size?'No comparable prices':'')};
    });
  }
  function universe() {
    const basis=state.basis;
    if(basis==='model')return bonds(basis);
    const listed=(basis==='total'?state.adjusted:state.list).filter(r=>r.kind==='equity'||r.basis===basis||r.ticker==='^STI');
    return [...listed,...bonds(basis)];
  }
  async function load(force) {
    const companyBonds=M.load().catch(()=>null);
    const market=window.MarketPrices,bos=window.BOSEquity;
    await Promise.all([market.refresh(force),bos.refresh(force)]);
    const session=E.completed(), priceVersion=market.version(), bosVersion=bos.version();
    const showBonds=async()=>companyBondChart.update(await companyBonds,
      Object.fromEntries((state.prices||[]).filter(r=>r.name!==r.ticker).map(r=>[r.ticker,r.name])));
    if(!force&&state.loaded&&priceVersion===state.priceVersion&&bosVersion===state.bosVersion&&session===state.session) {
      await showBonds();
      return;
    }
    const restore=state.loaded?Object.fromEntries(['from','to','month'].map(k=>[k,$(k).value])):null;
    if(restore)for(const id of ['to','month'])if(restore[id]===state.dates.at(-1))delete restore[id];
    const getFinancials=window.CrossAssetFinancials.load().then(rows=>{state.financials=rows;})
      .catch(()=>{$('finDates').textContent='Financial statements unavailable. Refresh to retry.';});
    const prices=E.roster.map(ticker=>V.readPrice(ticker,market,bos,session));
    const priceByTicker=new Map(prices.map(price=>[price.ticker,price]));
    const showSources=Promise.all([
      json('data/fred-daily.json').catch(()=>null),json('data/fred-weekly-fx.json').catch(()=>null),
      Promise.resolve().then(()=>window.CrossAssetTreasuries.load()).catch(()=>null),
      json('data/cross-asset-adjustments.json?v=2').catch(()=>null),
    ]);
    const series=Promise.all([...E.roster,...E.indices].map(async ticker=>{
      let raw;
      try { raw=await market.series(ticker); } catch { raw=null; }
      const price=priceByTicker.get(ticker);
      if(price?.coverage)price.anchorClose=raw?.daily.findLast(([d])=>d===price.coverage.row.priceAsOf)?.[1];
      return [ticker,raw];
    }));
    state.prices=prices;
    const bondsReady=showBonds();
    const [sources,histories]=await Promise.all([showSources,series]);
    const [daily,weeklyData,treasury,factors]=sources.map((value,i)=>value??state.sources?.[i]);
    state.sources=[daily,weeklyData,treasury,factors];
    const fx=E.rates(daily,weeklyData);
    const list=histories.map(([ticker,raw])=>E.listing(ticker,raw,fx,session));
    const {cut}=G.priceWindows(list,session);
    const adjusted=list.map(r=>E.adjusted(r,factors,cut));
    state.adjustedCut=adjusted.filter(r=>r.kind==='equity'&&r.values.size).map(r=>r.latest).sort().at(-1);
    Object.assign(state,{list,cut,session,priceVersion,bosVersion,fx,adjusted,bonds:treasury||{observed:[],modeled:[]},loaded:true});
    const count=list.filter(r=>r.latest&&r.latest>=session).length,stale=list.filter(r=>r.latest&&r.latest<session).length;
    const lag=list.filter(r=>r.status==='provider_lag').length;
    state.fxCut=Object.values(fx).map(f=>f.latest).filter(Boolean).sort()[0];
    const problem=priceVersion.split('|')[3];
    $('fresh').innerHTML=tag('Daily closes')+tag('Latest US close in feed · '+date(cut),cut<session?'warn':'good')+
      (cut<session?tag('Awaiting '+date(session)+' feed','warn'):'')+
      tag(count+'/'+list.length+' local closes on date')+tag(stale+' behind',stale?'warn':'')+
      tag('FX · '+date(state.fxCut),state.fxCut<cut?'warn':'')+
      tag('Adjusted · '+date(state.adjustedCut),state.adjustedCut===cut?'':'warn')+
      tag('Provider lag · '+lag)+(problem?tag('Refresh failed · check sources','warn'):'')+
      (list.length-count-stale?tag((list.length-count-stale)+' unavailable','warn'):'')+
      '<a href="#coverage">Check dates ↓</a>';
    $('results').hidden=false;
    // Only initialise deep links once. A feed refresh must preserve the chosen filters.
    const target=!restore && new URLSearchParams(location.search).get('view');
    if (target==='strips'||target==='treasuries') {
      const model=target==='strips';
      state.basis=model?'model':'price';
      if(!model)state.wanted=[...E.groups[0].members];
      $('group').value=model?'all':'bond';
      $('calendar').value=model?'us':'otc';
      for(const button of $('basis').querySelectorAll('button'))
        button.setAttribute('aria-pressed',String(button.value===state.basis));
    }
    setDates(false,restore);
    if ((target==='strips'||target==='treasuries')&&location.hash==='#performance-controls') {
      requestAnimationFrame(()=>$('performance-controls').scrollIntoView());
    }
    await getFinancials;
    drawFinancials();
    const valuations=valuationChart.update(prices,state.financials,list);
    board.update(list,state.financials,valuations,session);
    await bondsReady;
  }
  function setDates(preferAdjusted=false,restore=null) {
    const model=state.basis==='model';
    const calendar=$('calendar');
    if(state.basis==='total'&&state.adjustedCut&&state.adjustedCut<state.cut){
      let option=calendar.querySelector('[value=adjusted]');
      if(!option){option=new Option('','adjusted');calendar.add(option);}
      option.text='Adjusted · '+date(state.adjustedCut);
      if(preferAdjusted&&calendar.value==='us')calendar.value='adjusted';
    }else{
      if(calendar.value==='adjusted')calendar.value='us';
      calendar.querySelector('[value=adjusted]')?.remove();
    }
    $('group').disabled=$('calendar').disabled=model;
    const last=model?bonds('model').map(r=>r.latest).filter(Boolean).sort().at(-1):weekly()?state.fxCut:calendar.value==='adjusted'?state.adjustedCut:null;
    const cut=last&&last<state.cut?last:state.cut;
    let ds=E.boundaries(cut,weekly());
    if(otc()){
      const issues=bonds('price').filter(r=>r.values.size&&!r.reason);
      const common=[...issues[0]?.values.keys()||[]].filter(d=>issues.every(r=>r.values.has(d))&&E.session(d)).sort();
      // The latest joint mark within four days of the boundary is a new,
      // explicitly labeled date for EVERY series. Never fill the US close.
      ds=ds.map(d=>common.findLast(k=>k<=d&&k>=E.shift(d,-4)&&E.month(k)===E.month(d))||d);
    }
    state.dates=ds;
    const label=d=>monthLabel(d)+(d===ds.at(-1)&&E.end(E.month(d),weekly())>d?' · MTD':'');
    $('month').innerHTML=ds.slice(1).reverse().map(d=>opt(d,label(d))).join('');
    $('from').innerHTML=ds.slice(0,-1).reverse().map(d=>opt(d,date(d))).join('');
    $('to').innerHTML=ds.slice(1).reverse().map(d=>opt(d,date(d))).join('');
    $('from').value=ds.at((otc()||(!model&&$('group').value==='bond'))?-2:-13);
    if(restore)for(const k of ['from','to','month'])if(ds.includes(restore[k]))$(k).value=restore[k];
    draw();
  }
  function basisNote() {
    const model=state.basis==='model',calendar=$('calendar');
    $('basisNote').innerHTML=(model?
      '<strong>Modeled USD zero-coupon returns.</strong> Fed curve estimates only. The dates and ranks are independent of observed markets.':
      state.basis==='price'?'<strong>USD price change.</strong> Equities and price indices exclude dividends. Treasury clean prices exclude interest.':
      '<strong>USD total return.</strong> Shares use matched adjustment factors through '+date(state.adjustedCut)+'. Indices include reinvestment and Treasury returns include accrued interest and coupons.')+
      (weekly()?' All assets use the same Friday-week dates.':otc()?' Using common dated marks for every asset.':model?'':calendar.value==='adjusted'?' Switch to Price only for newer share closes.':'')+' <a href="#method">Method ↓</a>';
    const treasury = !model && $('group').value==='bond';
    if (model || treasury) {
      const records=bonds(state.basis);
      const available=records.filter(row=>row.values.size);
      const common=available.length?[...available[0].values.keys()].filter(d=>available.every(r=>r.values.has(d))).sort():[];
      const stamp=d=>d.slice(8)+'-'+new Date(d+'T12:00:00Z').toLocaleString('en-GB',{month:'short',timeZone:'UTC'})+'-'+d.slice(2,4);
      const span=common.length?stamp(common[0])+' to '+stamp(common.at(-1)):'No common observations';
      const missing=records.find(row=>row.years===5 && !row.values.size);
      const summary=document.createElement('span');
      summary.id='treasury-coverage';
      summary.textContent=' '+(model?'Simulated STRIPS · no traded STRIPS prices. ':
        'Indicative midpoints, not executable prices. ')+(missing?'5Y history unavailable. ':'')+
        available.length+' of 5 '+(model?'model series':'fixed issues')+' · '+span+'. ';
      const link=document.createElement('a');
      link.href=model?'data/cross-asset-zero-curve.json':'data/Bond%20Prices%20-%20Type%20JSON%20-%2016-Nov-03.10.json';
      link.textContent=model?'Fed curve data':'Dated quotes';
      summary.append(link);
      $('basisNote').append(summary);
    }
    if(!model&&!treasury)$('basisNote').insertAdjacentHTML('beforeend',' <a href="#adrReview">TSM · price only, ADR dividends under review</a>');
  }
  function draw() {
    if(!state.loaded)return;
    basisNote();
    const rows=universe(),wanted=state[selection()],scope=$('group').value;
    const one=monthDates(),range=rangeDates();
    const rank=ds=>E.rank(rows,state.dates,ds,state.basis,weekly());
    const a=state.monthly=rank(one),b=state.cumulative=rank(range);
    const include=({row:r})=>state.basis==='model'||scope==='all'||(scope==='selected'?wanted.includes(E.key(r)):r.kind===scope);
    state.monthRanks=a.filter(include);
    state.rangeRanks=b.filter(include);
    drawBars('monthBars',state.monthRanks,one);drawBars('rangeBars',state.rangeRanks,range);
    $('riskNote').textContent=$('risk').checked?'Annualised volatility = sample standard deviation of monthly returns × √12. The count (n) covers up to 12 consecutive completed months through each end date. A dash means fewer than six.':'';
    const eligible=new Map(b.filter(v=>v.ret!==null).map(v=>[E.key(v.row),v.row.ticker]));
    state.picked=wanted.map(t=>eligible.get(t)).filter(Boolean);
    drawGroups(eligible);
    drawLines(); drawAudit(); drawFinancials();
  }
  function drawGroups(eligible) {
    const selected=state[selection()],model=state.basis==='model';
    const buttons=$('groups');
    if(!buttons.children.length)E.groups.forEach(({title},i)=>{
      const button=document.createElement('button');
      button.type='button';button.value=i;button.append(title,document.createElement('span'));
      buttons.append(button);
    });
    E.groups.forEach(({title,members},i)=>{
      const button=buttons.children[i],count=members.filter(t=>selected.includes(t)).length;
      const shown=members.filter(t=>selected.includes(t)&&eligible.has(t)).length;
      const ready=members.filter(t=>eligible.has(t)).length;
      button.disabled=model&&i>0;
      button.setAttribute('aria-pressed',count===members.length?'true':count?'mixed':'false');
      const useMarks=!model&&!i&&!count&&!ready&&!otc()&&state.bonds.observed?.some(b=>b.series?.length);
      button.querySelector('span').textContent=button.disabled?'Model only':useMarks?'Use Treasury dates':count?shown+' shown · '+count+' selected':ready+' of '+members.length+' available';
      const action=count===members.length?'Remove':'Add';
      button.title=action+' '+title+' · '+members.join(', ');
      button.setAttribute('aria-label',action+' '+title+(useMarks?' using common Treasury dates':', '+shown+' shown, '+ready+' of '+members.length+' available'));
    });
    const missed=selected.length-state.picked.length;
    $('clearLines').disabled=!selected.length;
    $('allLines').disabled=selected.length===(model?5:38);
    $('groupState').textContent=state.picked.length+' lines shown'+(missed?' · '+missed+' without matched dates or basis':'')+
      (state.previous?' · Using Treasury mark dates for all lines. Remove UST to restore dates.':model?' · Model only':$('group').value==='bond'?' · Indicative Treasury marks':' · Companies follow the Top 30 directory.');
  }
  function choose(next) {
    const bonds=E.groups[0].members;
    const adding=next.some(t=>bonds.includes(t)&&!state[selection()].includes(t));
    state[selection()]=next;
    if(state.basis!=='model'&&adding&&!otc()&&!state.cumulative.some(v=>v.row.kind==='bond'&&v.ret!==null)){
      state.previous=Object.fromEntries(['calendar','from','to','month'].map(k=>[k,$(k).value]));
      $('calendar').value='otc';setDates();return;
    }
    if(state.previous&&!next.some(t=>bonds.includes(t))){
      const old=state.previous;state.previous=null;
      $('calendar').value=old.calendar;setDates(false,old);return;
    }
    draw();
  }
  $('groups').onclick=e=>{
    const button=e.target.closest('button');if(!button||button.disabled)return;
    choose(E.toggleGroup(state[selection()],E.groups[+button.value].members));
  };
  $('allLines').onclick=()=>choose(state.basis==='model'?[...E.groups[0].members]:E.groups.flatMap(g=>g.members));
  $('clearLines').onclick=()=>choose([]);
  function drawBars(id,rank,dates) {
    const valid=rank.filter(x=>x.ret!==null),n=valid.length,risk=$('risk').checked;
    const returns=G.ranks(valid.map(x=>x.ret)),vols=G.ranks(valid.map(x=>x.risk.value));
    const samples=G.ranks(valid.map(x=>x.risk.n));
    const best=valid[0],worst=valid.at(-1);
    const head=`<div class="period"><span>${date(dates[0])} – ${date(dates.at(-1))}</span><a href="#coverage">${n} of ${rank.length} ranked</a></div>`;
    if(!n){$(id).innerHTML=head+empty('No comparable pair of closes. Try an earlier month or another date range.');return;}
    const max=Math.max(.000001,...valid.map(x=>x.ret)),min=Math.min(0,...valid.map(x=>x.ret));
    const x=v=>100*(v-min)/(max-min),zero=x(0);
    const extreme=(r,label)=>`<div><small>${label}</small>${ident(r.row)}<strong class="${tone(r.ret)}">${pct(r.ret)}</strong></div>`;
    const summary=n>1?`<div class="extremes">${extreme(best,'Highest')}${extreme(worst,'Lowest')}</div>`:'';
    const body=valid.map(({row:r,ret,risk:v},i)=>`<tr class="${i===0?'best':i===n-1?'worst':''}">
      <td>${i+1}</td><th scope="row"><button type="button" value="${esc(r.ticker)}" aria-label="Details for ${esc(r.ticker)}">${ident(r)}</button></th>
      <td class="bar" aria-hidden="true"><div><i style="left:${zero}%"></i><span class="${tone(ret)}" style="left:${Math.min(x(ret),zero)}%;width:${Math.abs(x(ret)-zero)}%"></span></div></td>
      <td>${G.paint(returns.get(ret),pct(ret))}</td>
      ${risk?`<td class="ca-vol">${G.paint(vols.get(v.value),pct(v.value,false))} <small>${G.paint(samples.get(v.n),v.n)}</small></td>`:''}</tr>`).join('');
    $(id).innerHTML=head+summary+panel(`<table class="ranking"><thead><tr><th>#</th><th>Asset</th><th aria-label="Return bar">0 axis</th><th>Return</th>${risk?'<th>Vol · n</th>':''}</tr></thead><tbody>${body}</tbody></table>`,'USD returns ranked highest to lowest','bars');
  }
  function drawLines() {
    const eligible=state.cumulative.filter(v=>v.ret!==null);
    const selected=state.picked.map(t=>eligible.find(v=>v.row.ticker===t)).filter(Boolean);
    const dates=rangeDates(),first=dates[0],last=dates.at(-1);
    $('available').innerHTML=eligible.slice().sort((a,b)=>a.row.ticker.localeCompare(b.row.ticker)).map(({row:r})=>{
      const yes=state.picked.includes(r.ticker);
      return `<label><input type="checkbox" value="${esc(E.key(r))}" ${yes?'checked':''}>${ident(r)}</label>`;
    }).join('');
    $('picks').innerHTML=selected.map(({row:r},i)=>`<button value="${esc(E.key(r))}" data-series="${i}" aria-label="Remove ${esc(r.ticker)}" type="button" style="--series:${colors[i]}">${ident(r)} ×</button>`).join('');
    $('picker').hidden=!eligible.length;
    $('lines').onpointerdown=null;
    $('lineReadout').innerHTML='';
    $('perfFoot').textContent='';
    $('lines').classList.remove('isolating');
    $('lines').style.width=selected.length?(100*Number($('wide').value))+'%':'100%';
    if(!selected.length){$('lines').innerHTML=empty(state[selection()].length?'No selected lines match these dates. Change the period or check Sources.':'Add a group above or choose an individual line.');return;}
    const w=Math.max(220,Math.floor($('lines').clientWidth)),small=w<620;
    const step=small?42:30,h=Math.ceil(Math.max(small?320:350,step*selected.length+70)*Number($('tall').value));
    const left=small?36:56,right=w-(small?105:194),top=22,bottom=h-40;
    $('lines').classList.toggle('compact',small);
    const x=d=>left+(Date.parse(d)-Date.parse(first))/(Date.parse(last)-Date.parse(first))*(right-left);
    const lines=selected.map(({row:r,ret},i)=>{
      const points=[...r.values].filter(([d])=>d>=first&&d<=last).sort(([a],[b])=>a.localeCompare(b)).map(([d,p])=>[d,p/r.values.get(first)*100]);
      return {r,ret,i,points};
    });
    const levels=lines.flatMap(l=>l.points.map(p=>p[1]));
    const lo=Math.min(...levels),hi=Math.max(...levels),pad=(hi-lo||1)*.09;
    const y=v=>bottom-(v-lo+pad)/(hi-lo+2*pad)*(bottom-top);
    const atEnd=lines.slice().sort((a,b)=>b.ret-a.ret);
    let lastY=top-step;
    atEnd.forEach((a,i)=>{
      a.py=y(a.points.at(-1)[1]);
      a.cy=lastY=Math.max(lastY+step,Math.min(a.py,bottom-(atEnd.length-i-1)*step));
    });
    const axis=[0,.25,.5,.75,1].map(t=>{
      const v=lo-pad+t*(hi-lo+2*pad);
      return `<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left-6}" y="${y(v)+4}" text-anchor="end">${format(v,hi-lo<5?1:0)}</text>`;
    }).join('');
    let ticks=dates.filter((d,i)=>i===0||i===dates.length-1||(!small&&i%Math.ceil(dates.length/6)===0&&x(last)-x(d)>88&&x(d)-x(first)>88));
    const tickLabels=ticks.map(d=>`<text x="${x(d)}" y="${h-10}" text-anchor="${d===first?'start':d===last?'end':'middle'}">${small?(first.slice(0,4)===last.slice(0,4)?date(d,true):monthLabel(d)):date(d)}</text>`).join('');
    const paths=lines.map(({r,i,points})=>{
      const path=points.map(([d,v],j)=>(!j||Date.parse(d)-Date.parse(points[j-1][0])>8*86400000?'M':'L')+x(d).toFixed(2)+' '+y(v).toFixed(2)).join(' ');
      const dash=['none','7 3','2 3','10 3 2 3'][Math.floor(i/palette.length)];
      return `<g class="series" data-series="${i}"><path d="${path}" stroke="${colors[i]}" stroke-width="${lines.length>12?1.5:2}" stroke-dasharray="${dash}" fill="none" stroke-linejoin="round"><title>${esc(r.name)}</title></path>`+
        dates.map(d=>`<circle cx="${x(d)}" cy="${y(100*r.values.get(d)/r.values.get(first))}" r="${lines.length>12?1.6:2.5}" fill="${colors[i]}"/>`).join('')+'</g>';
    }).join('');
    const ends=atEnd.map(a=>`<path d="M${right} ${a.py} L${right+14} ${a.cy}" fill="none" stroke="${colors[a.i]}"/><circle cx="${right}" cy="${a.py}" r="3.5" fill="${colors[a.i]}"/>`).join('');
    const labels=atEnd.map(a=>`<span class="endpoint series" tabindex="0" data-series="${a.i}" style="left:${right+16}px;top:${a.cy}px;color:${colors[a.i]}">${ident(a.r)}<b>${pct(a.ret)}</b></span>`).join('');
    $('lines').innerHTML=`<svg width="${w}" height="${h}" role="img" aria-label="${esc('Growth of USD 100 from '+date(first)+' through '+date(last)+'. '+lines.map(a=>a.r.name+' '+pct(a.ret)).join(', '))}"><g class="axes">${axis}${tickLabels}</g><line x1="${left}" x2="${right}" y1="${y(100)}" y2="${y(100)}" stroke="#45535A" stroke-dasharray="4 4"/>${paths}${ends}<line id="cursor" stroke="#45535A" stroke-dasharray="2 4" y1="${top}" y2="${bottom}"/></svg>${labels}`;
    $('lineReadout').innerHTML=`<label>Inspect close <input aria-label="Inspect common close" type="range" min="0" max="${dates.length-1}" value="${dates.length-1}"></label><output></output>`;
    const input=$('lineReadout').querySelector('input');
    const inspect=i=>{
      const d=dates[i];input.value=i;input.setAttribute('aria-valuetext',date(d));
      $('cursor').setAttribute('x1',x(d));$('cursor').setAttribute('x2',x(d));
      $('lineReadout').querySelector('output').innerHTML=`<b>${date(d)}</b>`+lines.map(a=>`<span style="color:${colors[a.i]}">${esc(short(a.r))} <b>${format(100*a.r.values.get(d)/a.r.values.get(first))}</b></span>`).join('');
    };
    input.oninput=()=>inspect(+input.value);inspect(dates.length-1);
    $('lines').onpointerdown=e=>{
      const pos=e.clientX-$('lines').getBoundingClientRect().left;
      inspect(dates.reduce((best,d,i)=>Math.abs(x(d)-pos)<Math.abs(x(dates[best])-pos)?i:best,0));
    };
    $('perfFoot').textContent='End labels show cumulative change. Focus on a ticker to highlight its line. Use the slider to inspect common dates.';
  }
  function drawAudit() {
    const term=$('find').value.trim().toLowerCase();
    const range=rangeDates(),one=monthDates(),a=state.monthly,b=state.cumulative;
    const byRow=new Map(b.map(x=>[x.row,x]));
    const heatA=G.ranks(a.map(x=>x.ret)),heatB=G.ranks(b.map(x=>x.ret));
    const result=(x,heat)=>x.ret===null?tag(x.why,'warn'):G.paint(heat.get(x.ret),pct(x.ret));
    const rows=a.map(x=>{
      const r=x.row,y=byRow.get(r);
      const maturity=r.maturity?`<small>${esc(r.isin||r.cusip)} · Due ${date(r.maturity)}<br>Start · ${years(r,one[0])} month / ${years(r,range[0])} range</small>`:'';
      const fx=r.fx?`${link(r.fx.url,r.fx.id)}<small>Through ${date(r.fx.latest)}</small>`:r.currency==='USD'?'':'No matched FX';
      const age=r.latest?tag(r.latest<state.session?'Behind':'On date',r.latest<state.session?'warn':'good'):tag('No close','warn');
      const status=(r.status||'Unavailable').replaceAll('_',' ');
      const content=`<th scope="row">${ident(r)}<small>${esc(r.name)}</small>${maturity}</th>
        <td>${esc(r.exchange||'—')}<small>${link(r.url,r.source||'Source')}</small></td>
        <td>${date(r.latest)}<small>${age}</small></td><td>${esc(status)}</td>
        <td>${esc(r.currency||'—')}<small>${fx}</small></td><td>${result(x,heatA)}</td><td>${result(y,heatB)}</td>`;
      return !term||content.replace(/<[^>]+>/g,' ').toLowerCase().includes(term)?'<tr>'+content+'</tr>':'';
    }).join('');
    $('counts').textContent='Monthly · '+date(one[0])+' to '+date(one.at(-1))+'   /   Range · '+date(range[0])+' to '+date(range.at(-1))+'. Age is relative to the latest US session.';
    $('audit').innerHTML=panel(`<table class="evidence"><thead><tr><th>Listing</th><th>Market &amp; source</th><th>Last date</th><th>Provider status</th><th>Currency / FX</th><th>Monthly</th><th>Cumulative</th></tr></thead><tbody>${rows||'<tr><td colspan="7">No sources match.</td></tr>'}</tbody></table>`,'Source details and exclusions');
  }
  function drawFinancials() {
    board.selection(state.wanted);
    if(state.loaded)window.dispatchEvent(new CustomEvent('cross-asset-companies',{detail:state.wanted}));
    if(!state.financials.length)return;
    const key=$('finOrder').value;
    const all=state.financials.filter(r=>E.roster.includes(r.ticker));
    const rows=all.filter(r=>$('finFilter').value==='all'||state.picked.includes(r.ticker))
      .sort((a,b)=>(key==='ticker'?0:(b[key]??-Infinity)-(a[key]??-Infinity))||a.ticker.localeCompare(b.ticker));
    const pairs=rows.map(E.decompose),parts=pairs.flat().filter(Boolean);
    const lo=Math.min(0,...parts.map(p=>p.lo)),hi=Math.max(1,...parts.map(p=>p.hi));
    const x=v=>100*(v-lo)/(hi-lo);
    const fmt=v=>format(v,Math.abs(v)<1?3:1);
    const segment=(v,start,cls)=>`<i class="${cls} ${v<0?'negative':''}" style="left:${x(start+Math.min(v,0))}%;width:${Math.abs(x(v)-x(0))}%"></i>`;
    const track=(p,i)=>p?`<div class="track" aria-hidden="true">${segment(p.a,0,i?'liab':'ni')}${segment(p.b,p.a*p.b>0?p.a:0,i?'eq':'rem')}<u style="left:${x(0)}%"></u><s style="left:${x(p.total)}%"></s></div>`:'<div class="track gap">No comparable pair</div>';
    const ticks=[0,.25,.5,.75,1].map(t=>`<span>${format(lo+(hi-lo)*t,0)}</span>`).join('');
    const head=`<thead><tr><th>Company</th><th>USD billions<div class="ticks">${ticks}</div></th><th>Revenue</th><th>Net income</th><th>Assets</th><th>Liabilities</th><th>Equity</th></tr></thead>`;
    const fields=['revenue','income','assets','liabilities','equity'];
    const heat=G.heat(rows,fields);
    const body=rows.map((r,i)=>`<tr><th scope="row">${ident(r)}</th><td><div class="trackRow"><span>Revenue</span>${track(pairs[i][0],0)}</div><div class="trackRow"><span>Assets</span>${track(pairs[i][1],1)}</div></td>${fields.map(k=>`<td>${G.paint(heat(r,k),fmt(r[k]))}</td>`).join('')}</tr>`).join('');
    $('finDates').textContent=pairs.filter(p=>p.every(Boolean)).length+' of '+rows.length+' with both bars · Four reported quarters of revenue and net income · Latest reported quarter-end balance sheet · USD billions. Scroll across for all five figures.';
    $('financialChart').innerHTML=rows.length?panel(`<table class="financial">${head}<tbody>${body}</tbody></table>`,'Company size and figures in USD billions','companyScroll'):empty('No companies selected in the performance chart.');
    $('filingTable').innerHTML=panel(`<table class="evidence"><thead><tr><th>Company</th><th>Flow period</th><th>Balance date</th><th>Currency &amp; USD basis</th><th>Filing evidence</th></tr></thead><tbody>${rows.map(r=>`<tr><th scope="row">${ident(r)}<small>${esc(r.name)}</small></th><td>${esc(r.period||'—')}</td><td>${esc(r.balanceDate||'—')}</td><td>${esc(r.currency||'—')}<small>${esc(r.fxNote)}</small></td><td>${(r.sources||[]).map(x=>link(x.url,x.label)).join(' · ')}<small>${esc(r.reason)}</small></td></tr>`).join('')}</tbody></table>`,'Original financial sources');
  }
  $('basis').onclick=e=>{
    const btn=e.target.closest('button');if(!btn||!state.loaded||btn.value===state.basis)return;
    state.previous=null;
    state.basis=btn.value;
    for(const item of $('basis').querySelectorAll('button'))item.setAttribute('aria-pressed',String(btn===item));
    if(state.basis==='model'){$('group').value='all';$('calendar').value='us';}
    setDates(true);
  };
  $('calendar').onchange=()=>{state.previous=null;if(state.loaded)setDates();};
  $('group').onchange=()=>{
    if(!state.loaded)return;
    if($('group').value==='bond'&&!otc()&&!bonds(state.basis).some(r=>!E.issue(r,rangeDates(),state.basis))) {
      $('calendar').value='otc';setDates();return;
    }
    draw();
  };
  $('month').onchange=$('risk').onchange=()=>draw();
  for(const id of ['from','to'])$(id).onchange=()=>{
    state.previous=null;
    const ds=state.dates;
    if($('from').value>=$('to').value){
      if(id==='from')$('to').value=ds[ds.indexOf($('from').value)+1];
      else $('from').value=ds[ds.indexOf($('to').value)-1];
    }
    draw();
  };
  $('find').oninput=()=>{if(state.loaded)drawAudit();};
  $('picks').onclick=e=>{
    const b=e.target.closest('button');
    if(b)choose(state[selection()].filter(t=>t!==b.value));
  };
  $('available').onchange=e=>{
    const t=e.target.value;
    choose(E.toggleGroup(state[selection()],[t]));
    const match=[...$('available').querySelectorAll('input')].find(n=>n.value===t);
    if(match&&!match.disabled)match.focus({preventScroll:true});else $('picker').querySelector('summary').focus();
  };
  document.addEventListener('click',e=>{if(!$('picker').contains(e.target))$('picker').open=false;});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')$('picker').open=false;});
  $('finOrder').onchange=$('finFilter').onchange=drawFinancials;
  function highlight(i){
    $('lines').classList.toggle('isolating',i!==undefined);
    for(const node of $('lines').querySelectorAll('.series'))node.classList.toggle('active',node.dataset.series===i);
  }
  for(const spot of [$('picks'),$('lines')]){
    spot.onpointerover=spot.onfocusin=e=>highlight(e.target.closest('[data-series]')?.dataset.series);
    spot.onpointerleave=spot.onfocusout=()=>highlight();
  }
  $('wide').oninput=$('tall').oninput=()=>drawLines();
  $('fit').onclick=()=>{$('wide').value=$('tall').value=1;drawLines();};
  let oldWidth=0;
  new ResizeObserver(()=>{
    const w=$('stretch').clientWidth;
    if(state.cumulative&&w&&w!==oldWidth){oldWidth=w;drawLines();}
  }).observe($('stretch'));
  $('bondNote').innerHTML='<p><a href="data/Bond%20Prices%20-%20Type%20JSON%20-%2016-Nov-03.10.json">WSJ daily bid/ask midpoints</a> have dates only. They are indicative OTC marks with no exchange closing timestamp. Each <a href="data/treasury-catalogue.json">issue</a> stays fixed. Dirty price adds actual/actual accrued interest at the mark. Coupon cash reinvests at the next available dirty mark on or after its due date. No spread or fees.</p><p>Treasury dates use the last common mark up to four days before each US boundary within the month. Where unavailable, the regular boundary stays in place and unquoted issues are blank. All assets use the displayed dates. No matched <a href="https://www.treasurydirect.gov/marketable-securities/strips/">STRIPS</a> quotes are available.</p><p>The separate <a href="https://www.federalreserve.gov/data/nominal-yield-curve.htm">Fed zero curve</a> view models 5, 10, 15, 20 and 25 years. Each interval ages the same zero by elapsed days / 365.2425, interpolates log discount factors between annual continuous zero yields and reinvests at the target tenor. Gaps over four days reset the model. <a href="data/cross-asset-zero-curve.json">Curve snapshot</a>. No sale costs are assumed.</p>';
  let loading;
  function refresh(force=false){
    if(loading)return;
    $('reload').disabled=true;
    loading=load(force).catch(()=>{
      $('fresh').innerHTML=tag('Could not load all sources. Refresh to retry.','warn');
      if(!$('caBoard').children.length)$('caSummary').textContent='Company comparisons unavailable. Refresh to retry.';
    })
      .finally(()=>{loading=null;$('reload').disabled=false;});
  }
  $('reload').onclick=()=>refresh(true);
  const refreshVisible=()=>{if(!document.hidden)refresh();};
  document.addEventListener('visibilitychange',refreshVisible);
  window.setInterval(refreshVisible,300000);
  $('ranks').onclick=e=>{
    const button=e.target.closest('button');
    if(!button)return;
    const x=state.monthly.find(x=>x.row.ticker===button.value);
    const r=x.row,y=state.cumulative.find(y=>y.row===r),f=state.financials.find(f=>f.ticker===r.ticker);
    const pair=(name,value)=>'<dt>'+esc(name)+'</dt><dd>'+esc(value)+'</dd>';
    const block=(title,dates,result)=>'<h3>'+title+'</h3><p>'+date(dates[0])+' – '+date(dates.at(-1))+'</p><dl>'+
      pair('USD return',result.why||pct(result.ret))+pair('Volatility · n = '+result.risk.n,pct(result.risk.value,false))+
      (r.maturity?pair('Years at start',years(r,dates[0])):'')+'</dl>';
    $('detailBody').innerHTML='<h2 id="detailTitle">'+ident(r)+'</h2><p>'+esc(r.name)+'</p><p class="note">'+
      esc(r.exchange)+' · '+date(r.latest)+' · '+link(r.url,r.source)+'</p>'+
      (E.holds[r.ticker]?'<p class="badge warn">'+esc(E.holds[r.ticker])+'</p>':'')+
      block('Month',monthDates(),x)+block('Selected period',rangeDates(),y)+
      (f?'<h3>Company size · USD billions</h3><p>'+esc(f.period)+'</p><dl>'+pair('Revenue',format(f.revenue))+
       pair('Net income',format(f.income))+pair('Assets',format(f.assets))+pair('Liabilities',format(f.liabilities))+
       pair('Equity',format(f.equity))+'</dl><p>Balance sheet · '+date(f.balanceDate)+'</p>'+
       (f.sources||[]).map(s=>link(s.url,s.label)).join(' · '):'');
    $('detail').showModal();
  };
  $('download').onclick=()=>{
    const rows=[['Listing','Asset','Basis','Currency','Month start','Month end','Monthly return (%)','Volatility annualised (%)','Months','Range start','Range end','Cumulative return (%)','Volatility annualised (%)','Months','Latest','Market','Source','Exclusions']];
    const percent=v=>Number.isFinite(v)?100*v:'';
    for(const x of state.monthRanks){
      const r=x.row,y=state.rangeRanks.find(a=>a.row===r),ds=rangeDates();
      rows.push([r.ticker,r.name,state.basis,'USD',...monthDates(),percent(x.ret),percent(x.risk.value),x.risk.n,
        ds[0],ds.at(-1),percent(y.ret),percent(y.risk.value),y.risk.n,r.latest,r.exchange,r.url,[x.why,y.why].filter(Boolean).join(' / ')]);
    }
    const field=x=>'"'+(typeof x==='string'&&/^\s*[=+@-]/.test(x)?"'":"")+String(x??'').replaceAll('"','""')+'"';
    const csv=rows.map(r=>r.map(field).join(',')).join('\r\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
    a.download='Cross-Asset-Returns-'+state.basis+'-'+$('to').value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  };
  refresh(true);
})();
