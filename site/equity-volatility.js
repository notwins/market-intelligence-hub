(function(){
  'use strict';
  const {plot,svg,number,short,fmt,esc,extremes,clamp}=window.EquityPlots;
  const D=window.EquityVolatilityData, E=window.CrossAssetEngine, prices=window.MarketPrices;
  const base=new URL('.',document.currentScript.src);
  const manifestUrl='https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/manifest.json';
  const nvdaIvUrl='https://www.alphaquery.com/stock/NVDA/volatility-option-statistics/30-day/iv-mean';
  const roster=[...E.roster,'GOOGL'];
  const reportRoster=E.roster.map(t=>t==='GOOG'?'GOOGL':t);
  const listings=new Map(roster.map(t=>[t,E.currencyFor(t)]));
  const groupApi=window.MarketIntelEquityGroups;
  const el=id=>document.getElementById('vol-'+id);
  const app=el('app'),stock=el('stock'),date=el('date'),status=el('status');
  const download=el('download'),downloadAll=el('download-all'),exportStatus=el('export-status'),importStatus=el('import-status');
  let selected=null,requestId=0,imported=new Map(),exportInProgress=false,ivRefresh=null;
  const state={period:'36',hilo:'12',mode:'iv',frequency:'annual',zoom:false,visible:[true,true,true]};
  const preferences={size:16,weight:400,width:3};
  const openSections=new Set();
  const defaults={...preferences}, key='market-intel-equity-view-1';
  const finite=Number.isFinite;
  const colors=['#135e9d','#0b806c','#b25c18'];
  const controlNames=['period','hilo','mode','frequency'];
  const resetTips=()=>{for(const box of app.querySelectorAll('.cursor,.tooltip'))box.hidden=true;};
  app.addEventListener('pointerdown',resetTips,true);
  const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
  const periodTitle=()=>state.period==='0'?'Full history':state.period<12?state.period+'M':Number(state.period)/12+'Y';
  const interval=()=>({0:'Off',12:'Yearly',6:'Half-yearly',3:'Quarterly'})[state.hilo];
  const clip=(series,from,end)=>series.filter(([d,n])=>d>=from&&d<=end&&finite(n));
  function multipleChart(f,k,i,start,end,points,empty){
    const series=clip(f[k],start,end);
    const estimate=k==='pe'&&window.EquityFundamentals.trailingEndpoint?.(f,points);
    if(estimate)series.push(estimate);
    return chart('multiple',f.ratioLabels[i],i?'Price / book value':'Price / earnings',
      estimate?'Last P/E estimated':f.source||'',series,i?'#167466':'#235896',empty);
  }
  function back(d,m){
    if(!+m)return '0000-01-01';
    const x=new Date(d),day=x.getUTCDate();
    x.setUTCDate(1);x.setUTCMonth(x.getUTCMonth()-m);
    x.setUTCDate(Math.min(day,new Date(Date.UTC(x.getUTCFullYear(),x.getUTCMonth()+1,0)).getUTCDate()));
    return x.toISOString().slice(0,10);
  }
  function prefs(){
    return {font:Math.max(12,preferences.size-3),weight:Math.min(750,preferences.weight+100),line:preferences.width,hilo:+state.hilo};
  }
  function readSettings(values){
    for(const k of Object.keys(preferences)){
      const input=el(k);
      input.value=finite(values[k])?values[k]:defaults[k];
      preferences[k]=input.valueAsNumber;
      el(k+'-value').value=input.value+(k==='weight'?'':' px');
    }
    app.style.setProperty('--size',preferences.size+'px');
    for(const [k,n] of [['weight',0],['medium',150],['strong',300]])app.style.setProperty('--'+k,Math.min(850,preferences.weight+n));
  }
  function settings(values){
    readSettings(values);
    try{localStorage.setItem(key,JSON.stringify(preferences));}catch{}
    redraw();
  }
  try{readSettings(JSON.parse(localStorage.getItem(key))||defaults);}catch{readSettings(defaults);}
  for(const k of Object.keys(preferences))el(k).oninput=()=>settings({...preferences,[k]:el(k).valueAsNumber});
  el('reset').onclick=()=>settings(defaults);
  el('settings').onclick=()=>{
    el('prefs').hidden=!el('prefs').hidden;
    el('settings').setAttribute('aria-expanded',String(!el('prefs').hidden));
  };
  const percent = v=>number(v,'vol');
  async function getJson(path) {
    const response = await (globalThis.MarketData?.request||fetch)(new URL(path, base), {cache: 'no-cache'});
    if (!response.ok) throw new Error('Data unavailable.');
    return response.json();
  }

  function loadOptions(){return Promise.allSettled([
    getJson('tools/accumulator-trade-market.json').then(report => {
      if (report.ticker !== 'NVDA' || report.currency !== 'USD' || !Array.isArray(report.iv30)) {
        throw new Error('Unexpected NVDA IV data.');
      }
      return D.optionsIndex({
        schema_version: 1,
        series: [{
          ticker: report.ticker,
          currency: report.currency,
          source: 'AlphaQuery mean options IV',
          source_url: nvdaIvUrl,
          rows: report.iv30.map(([session, value]) => [session, value, null, null])
        }]
      }, listings);
    }),
    getJson('data/nvda-reviewed-iv.json').then(data => D.optionsIndex(data, listings)),
    (globalThis.MarketData?.request||fetch)((window.MARKET_PRICE_BASE||'https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/')+'updates/equity-iv.json',
      {cache:'no-cache',signal:window.AbortSignal?.timeout?.(8000)}).then(async response=>{
        if(!response.ok)throw Error('Daily IV archive unavailable');
        const raw=await response.json(),index=D.optionsIndex(raw,listings);
        ivRefresh={checkedAt:raw.checked_at,checks:Array.isArray(raw.checks)?raw.checks:[]};
        return index;
      })
  ]);}
  let sources=loadOptions();

  function validate60(payload) {
    if(payload?.schema_version!==1||!Array.isArray(payload.series))throw Error('Unsupported 60-day options file');
    const histories=new Map();
    for(const entry of payload.series){
      const ticker=entry?.ticker;
      const expected='https://www.alphaquery.com/stock/'+ticker+'/volatility-option-statistics/60-day/iv-mean';
      if(!groupApi.priority.includes(ticker)||entry.currency!=='USD'||entry.days!==60||
         entry.source!=='AlphaQuery mean options IV'||entry.source_url!==expected||histories.has(ticker)||
         !Array.isArray(entry.rows)||!entry.rows.length)throw Error('Invalid exact 60-day IV identity');
      const series=new Map();
      for(const row of entry.rows){
        if(!Array.isArray(row)||row.length!==2||!D.validDate(row[0])||row[0]>today()||series.has(row[0])||
           !finite(row[1])||row[1]<=0)throw Error('Invalid 60-day IV observation');
        series.set(row[0],row[1]);
      }
      histories.set(ticker,series);
    }
    return histories;
  }
  let sixtySources;
  async function options60(ticker){
    const base60=window.MARKET_PRICE_BASE||'https://raw.githubusercontent.com/notwins/market-intelligence-hub/market-prices/';
    const sources60=sixtySources??=Promise.allSettled([
      (globalThis.MarketData?.request||fetch)(base60+'updates/equity-iv-60.json',{cache:'no-cache',signal:window.AbortSignal?.timeout?.(8000)})
        .then(r=>{if(!r.ok)throw Error('60-day live archive unavailable');return r.json();}).then(validate60),
      getJson('data/equity-iv-60.json').then(validate60)
    ]);
    const [live,seed]=await sources60;
    const dynamic=live.status==='fulfilled'?live.value.get(ticker):null;
    const fallback=seed.status==='fulfilled'?seed.value.get(ticker):null;
    const series=new Map(dynamic||fallback||[]);
    // Retain exact older seed observations, but do not blend conflicting values or bases.
    if(dynamic&&fallback&&![...fallback].some(([d,v])=>dynamic.has(d)&&dynamic.get(d)!==v))
      for(const [d,v] of fallback)if(!series.has(d))series.set(d,v);
    return [...series].sort(([a],[b])=>a.localeCompare(b));
  }

  async function loadHistory(ticker, extra) {
    const currency = listings.get(ticker);
    const identity = D.key(ticker, currency);
    const [observations, sourceResults] = await Promise.all([
      prices.series(ticker,{allowSaved:true}).catch(() => null),
      sources
    ]);
    const verified = observations?.item?.ticker === ticker && observations.item.currency === currency;
    const points = verified ? observations.daily : [];
    const [seed,reviewed,live] = sourceResults;
    const ordered = window.MarketData?.ivOrder(live,reviewed,seed) || [live,reviewed,seed];
    const options = ordered.filter(result => result.status === 'fulfilled')
      .map(result => result.value.get(identity));
    const rows = D.history(points, ...options, extra.get(identity));
    return {
      ticker, currency, rows,
      name: verified ? observations.item.name : ticker,
      closeUrl: verified ? D.safeSource(observations.item.history_url) || manifestUrl : '',
      closeQuote: verified ? observations.quote : null,
      hasCloses: points.length > 0, saved: !!observations?.saved,
      optionsSourceUnavailable: sourceResults[2]?.status==='rejected' || (ticker==='NVDA'&&sourceResults.some(result=>result.status==='rejected'))
    };
  }

  function cell(tag, content, className) {
    const node = document.createElement(tag);
    if (tag === 'th') node.scope = 'row';
    if (className) node.className = className;
    node.append(content);
    return node;
  }

  function levels(row) {
    const rows = D.horizons.map(({days}, index) => {
      const tr = document.createElement('tr');
      const observation = row.iv[index];
      let market = '—';
      if (observation) {
        market = document.createElement('a');
        market.href = observation.url;
        market.title = observation.source;
        market.textContent = percent(observation.value);
      }
      tr.append(cell('th', days + ' days'), cell('td', market, 'options'),
        cell('td', percent(row.rv[index]), 'estimate'));
      return tr;
    });
    el('levels').replaceChildren(...rows);
  }


  function tipText(model,date){
    const entries=model.series.flatMap(s=>{
      const p=s.index.get(date);
      if(!finite(p))return [];
      const val=model.bars?'USD '+fmt(p*model.scale,2):
        (model.kind==='price'?selected.currency+' ':'')+fmt(p,model.kind==='price'?4:6)+(model.kind==='vol'?'%':model.kind==='multiple'?'×':'');
      return [s.name+'   '+val];
    });
    return [model.bars?model.labels[date]+' · '+short(date):short(date),...entries].join('\n');
  }
  function draw(host,model){
    const width=Math.floor(host.clientWidth);
    if(!width)return;
    const h=(model.title==='All three tenors'?207:model.bars?186:model.kind==='price'?width>700?290:234:model.kind==='vol'?240:205)+Math.max(0,preferences.size-16)*7;
    const graph=plot(model,width,h,model.title==='All three tenors'?{...prefs(),hilo:0}:prefs());
    if(!graph)return;
    host.innerHTML=svg(graph,model.title+' · '+model.unit+' · '+model.range)+
      '<div class="cursor" hidden></div><div class="tooltip" hidden></div>';
    const cursor=host.querySelector('.cursor'),tip=host.querySelector('.tooltip');
    const dates=graph.dates,positions=dates.map(graph.x);
    let ix=dates.length-1;
    function inspect(i){
      ix=clamp(i,0,dates.length-1);
      const x=positions[ix];
      const text=tipText(model,dates[ix]);
      cursor.style.left=x+'px';cursor.hidden=false;
      tip.textContent=text;tip.hidden=false;
      const w=tip.offsetWidth;
      tip.style.left=clamp(x+w+14<width?x+10:x-w-10,0,width-w)+'px';
      host.setAttribute('aria-label',text.replaceAll('\n',' · '));
    }
    function hover(e){
      const pos=e.clientX-host.getBoundingClientRect().left;
      let a=0,b=dates.length-1;
      while(a<b){const m=(a+b)>>1;if(pos>(positions[m]+positions[m+1])/2)a=m+1;else b=m;}
      inspect(a);
    }
    function reset(){cursor.hidden=tip.hidden=true;}
    host.onpointerdown=hover;
    host.onpointermove=e=>{if(e.pointerType==='mouse'||e.buttons)hover(e);};
    host.onpointerleave=e=>{if(e.pointerType==='mouse')reset();};
    host.onblur=reset;
    host.onkeydown=e=>{
      const k=e.key;
      if(k==='Escape')reset();
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(k))return;
      e.preventDefault();inspect(k==='Home'?0:k==='End'?dates.length-1:ix+(k==='ArrowLeft'?-1:1));
    };
  }
  const models=new Map();
  function redraw(){
    for(const [host,m] of models)if(host.isConnected&&host.clientWidth)draw(host,m);
  }
  let nextFrame=0,lastWidth;
  new ResizeObserver(()=>{
    if(lastWidth===app.clientWidth)return;
    lastWidth=app.clientWidth;
    cancelAnimationFrame(nextFrame);nextFrame=requestAnimationFrame(redraw);
  }).observe(app);
  const rangeText=(a,b)=>a===b?short(a):short(a)+' – '+short(b);
  function describe(m){
    const all=m.series.flatMap(s=>s.points.map(p=>p[0])).sort();
    m.range=all.length?rangeText(all[0],all.at(-1)):'';
    const last=m.series[0]?.points.at(-1);
    m.value=last?number(last[1],m.formatKind||m.kind):'—';
    return m;
  }
  function drawBlock(container,m){
    const multi=m.kind==='vol';
    const all=m.series.flatMap(s=>s.points.map(p=>p[0])).sort();
    m.range=all.length?rangeText(all[0],all.at(-1)):'';
    for(const s of m.series)s.index=new Map(s.points);
    const last=m.series[0]?.points.at(-1),value=last?number(last[1],m.formatKind||m.kind):'—';
    m.value=value;
    const title=`<div class="ch-title"><${m.bars?'h3':'h2'}>${esc(m.title)}</${m.bars?'h3':'h2'}><small>${esc(m.unit)}</small></div>`;
    const change=m.returnText?`<span title="Price change, first to last close in view" class="return ${m.negative?'negative':''}">${esc(m.returnText)}</span>`:'';
    const head=multi?'':`<div class="metric">${title}<div class="readout"><strong>${value}</strong>${change}</div></div>`;
    if(!all.length){
      container.innerHTML=head+'<p class="empty">'+esc(m.empty||'No observations in this period.')+'</p>';return;
    }
    container.innerHTML=head+`<div class="plot" tabindex="0" aria-label="${esc(m.title)}. Use left and right arrows to read values."></div><div class="capline"><span>${esc(m.range)}</span><span>${esc(m.source)}</span></div>`;
    const host=container.querySelector('.plot');models.set(host,m);draw(host,m);
  }
  function chart(kind,title,unit,source,points,color,empty){
    return describe({kind,title,unit,source,empty,formatKind:kind==='multiple'&&title.includes('P/E')?'pe':kind,series:[{points,name:title,color,maxGap:kind==='multiple'?55:9}]});
  }
  function volSeries(rows,mode,zoom){
    const isIV=mode==='iv';
    const matched=rows.filter(r=>r.iv.every(Boolean));
    const active=zoom?matched:rows;
    const sources=new Set();
    const series=D.horizons.map(({days},i)=>{
      const breaks=new Set(),points=[];
      let gap=false;
      for(const r of active){
        const v=isIV?r.iv[i]?.value:r.rv[i];
        if(!finite(v)){gap=true;continue;}
        if(isIV)sources.add(r.iv[i].source);
        if(gap)breaks.add(r.date);
        points.push([r.date,v]);gap=false;
      }
      return {name:days+'D',color:colors[i],points,dash:['','8 5','2 5'][i],breaks,maxGap:8};
    });
    return {matched,active,series,source:isIV?([...sources].length===1?[...sources][0]:'Options archive & imports'):'21 / 63 / 126 trading sessions'};
  }
  function computeVolatility(rows){
    const isIV=state.mode==='iv',matched=rows.filter(r=>r.iv.every(Boolean));
    el('zoom').hidden=!isIV||matched.length<2||matched.length===rows.filter(r=>r.iv.some(Boolean)).length;
    if(el('zoom').hidden)state.zoom=false;
    el('zoom').textContent=state.zoom?'Show full period':'Zoom to shared dates';
    const {series,active,source}=volSeries(rows,state.mode,state.zoom);
    if(!series.some((s,i)=>state.visible[i]&&s.points.length))state.visible=[true,true,true];
    const title=isIV?'Implied volatility':'Realised volatility';
    el('chart-title').textContent=title;
    el('tenors').innerHTML=series.map((s,i)=>{
      const p=s.points.at(-1);
      return `<button type="button" style="--key:${s.color}" data-i="${i}" aria-pressed="${state.visible[i]}" ${p?'':'disabled'}><span><i></i>${s.name}</span><strong>${p?number(p[1],'vol'):'—'}</strong><small>${p?short(p[0]):'No readings'}</small></button>`;
    }).join('');
    const counts=series.map(s=>s.points.length);
    const availability=counts.some(Boolean)?(state.zoom?matched.length+' shared dates':`Observations · ${series.map((s,i)=>s.name+' '+counts[i]).join('  /  ')}`):'';
    const checkDate=ivRefresh?.checkedAt&&new Date(ivRefresh.checkedAt);
    const checks=ivRefresh?.checks?.filter(c=>c.ticker===selected?.ticker)||[];
    const checked=isIV&&checkDate&&Number.isFinite(+checkDate)?'Source checked '+checkDate.toLocaleString('en-SG',{timeZone:'Asia/Singapore',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' SGT':'';
    const gaps=isIV&&checks.some(c=>!['updated','matched_close'].includes(c.status))?'Some tenors retained or unavailable':'';
    el('coverage').textContent=[availability,checked,gaps].filter(Boolean).join(' · ');
    const model={title,kind:'vol',unit:'Annualised %',source,series:series.filter((s,i)=>state.visible[i]),
      empty:isIV?'No options IV for this period. Select Realised to see volatility from closing prices.':'Not enough daily closes for this period.'};
    const box=el('chart');
    const compare=isIV&&!state.zoom&&matched.length>1&&model.series.length===3&&
      Date.parse(matched.at(-1).date)-Date.parse(matched[0].date)<
      .28*(Date.parse(active.findLast(r=>r.iv.some(Boolean)).date)-Date.parse(active.find(r=>r.iv.some(Boolean)).date));
    box.classList.toggle('compare',compare);
    if(compare){
      box.innerHTML='<div class="full-view"></div><div class="shared-view"><h3>All three tenors</h3><div class="close-up"></div></div>';
      drawBlock(box.querySelector('.full-view'),model);
      model.detail={...model,title:'All three tenors',source:'',series:series.map((s,i)=>({...s,points:matched.map(r=>[r.date,r.iv[i].value])}))};
      drawBlock(box.querySelector('.close-up'),model.detail);
    }else drawBlock(box,model);
    return model;
  }
  function highLows(charts){
    const panels=[];
    for(const m of charts)for(const s of m.series){
      const rows=extremes(s.points,+state.hilo).reverse();
      if(!rows.length)continue;
      const caption=m.title+' '+(m.kind==='vol'?s.name:m.unit);
      const cell=p=>`<td>${number(p[1],m.formatKind||m.kind)}<small>${short(p[0])}</small></td>`;
      panels.push(`<table><caption>${esc(caption)}</caption><thead><tr><th>Period</th><th>High</th><th>Low</th></tr></thead><tbody>`+
        rows.map(r=>`<tr><th>${r.label}</th>${cell(r.hi)}${cell(r.lo)}</tr>`).join('')+'</tbody></table>');
    }
    el('extremes').hidden=!panels.length;
    el('extreme-label').textContent=interval()+' highs and lows in view';
    el('extreme-table').innerHTML=panels.join('');
  }
  const groups=[
    ['Income statement',[['revenue','Revenue','#0369a1'],['netIncome','Net income','#13765f']]],
    ['Balance sheet',[['assets','Total assets','#17698d'],['liabilities','Total liabilities','#8e3d49'],['equity','Net assets','#116e65']]],
    ['Cash flow',[['operatingCashFlow','Operating cash flow','#0369a1'],['freeCashFlow','Free cash flow','#13765f']]]
  ];
  function syncGroups(){
    const sections=[...el('groups').querySelectorAll('details')];
    const full=sections.every(x=>x.open);
    el('all').textContent=full?'Close all':'Open all';
    el('all').disabled=!sections.length;
    for(const d of sections){
      if(d.open)openSections.add(d.dataset.group);else openSections.delete(d.dataset.group);
    }
  }
  el('all').onclick=()=>{
    const sections=[...el('groups').querySelectorAll('details')];
    const next=sections.some(d=>!d.open);
    for(const d of sections)d.open=next;
    syncGroups();redraw();
  };
  function statementModels(f,end,frequency){
    const annual=frequency==='annual';
    const rows=f[frequency].filter(r=>r.date<=end).slice(annual?-10:-16),tables=[];
    for(const [group,items] of groups)for(const [k,title,color] of items){
      const obs=rows.filter(r=>finite(r[k]));
      if(!obs.length)continue;
      const max=Math.max(...obs.map(r=>Math.abs(r[k])));
      const scale=max>=1e9?1e9:1e6,unit=scale===1e9?'USD bn':'USD m';
      const m=chart('amount',title,unit,obs.at(-1).label,obs.map(r=>[r.date,r[k]/scale]),color);
      m.tags={};m.labels={};m.scale=scale;m.bars=true;m.group=group;
      for(const r of obs){
        m.labels[r.date]=r.label;
        m.tags[r.date]=annual?r.label.replace(/^FY\s*/,''):r.label.replace(/ (?:19|20)(\d\d)$/,' $1');
      }
      tables.push(m);
    }
    return {rows,tables};
  }
  function statements(f,end){
    const root=el('groups');root.replaceChildren();
    const {rows,tables}=statementModels(f,end,state.frequency);
    el('basis').textContent=rows.length?'USD · Fiscal period ends · '+rangeText(rows[0].date,rows.at(-1).date):'No matching statements for these dates.';
    for(const [group] of groups){
      const items=tables.filter(m=>m.group===group);
      if(!items.length)continue;
      const section=document.createElement('details');
      section.dataset.group=group;section.open=openSections.has(group);
      section.innerHTML='<summary>'+group+'<span>'+items.length+' charts</span></summary><div class="bars"></div>';
      root.append(section);
      section.ontoggle=()=>{if(section.isConnected){syncGroups();if(section.open)redraw();}};
      for(const m of items){
        const box=document.createElement('article');section.querySelector('.bars').append(box);
        drawBlock(box,m);
      }
    }
    syncGroups();
    return tables;
  }
  function links(f,rows,end){
    const refs=new Map();
    const add=(name,url)=>{if(url)refs.set(url,name);};
    add('Closing prices',selected.closeUrl||manifestUrl);
    add(f.source,f.sourceUrl);
    if(f.filingPE?.length&&window.MarketData)add('EPS disclosures',window.MarketData.url('eps'));
    for(const r of rows)for(const iv of r.iv)if(iv)add(iv.source+' · '+D.horizons[r.iv.indexOf(iv)].days+'D',iv.url);
    for(const s of f[state.frequency].findLast(r=>r.date<=end)?.sources||[])add(s.label,D.safeSource(s.url));
    el('links').innerHTML=Array.from(refs,([url,name])=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`).join('');
    el('sources').textContent=[f.method,'Highs and lows use available observations in each calendar period.'].filter(Boolean).join(' ');
    el('method').textContent='Annualised realised volatility uses 21, 63 and 126 daily log returns. Financials use fiscal period ends. Free cash flow is operating cash flow less capital spending.';
  }
  function render(){
    if(!selected)return;
    models.clear();
    const rows=selected.rows,f=selected.f,cut=date.value||today();
    const viewed=rows.findLast(r=>r.date<=cut);
    const end=cut,start=back(end,+state.period);
    const windowRows=rows.filter(r=>r.date>=start&&r.date<=end);
    const points=windowRows.filter(r=>finite(r.close)).map(r=>[r.date,r.close]);
    const last=points.at(-1);
    const q=selected.closeQuote,info=[];
    if(!selected.hasCloses)info.push('Daily closing prices unavailable');
    else if(!viewed)info.push('First saved date · '+short(rows[0].date));
    else if(last&&last[0]!==cut)info.push('Last close · '+short(last[0]));
    if(q&&last&&q.date===last[0]&&['source_unverified','basis_review','fetch_failed','provider_lag'].includes(q.status))info.push(prices.quoteStatus(q));
    if(selected.saved)info.push('Showing saved prices');
    if(selected.optionsSourceUnavailable)info.push('Part of the options archive is unavailable');
    if(f.partial)info.push('Some valuation or statement data could not load');
    status.textContent=info.join(' · ');
    const price=chart('price','Closing price',selected.currency,'Market Intel · Daily close',points,'#0e7490','No closing prices in this period.');
    if(points.length>=2){
      const change=(last[1]/points[0][1]-1)*100;
      price.returnText=(change>0?'+':'')+number(change,'change');price.negative=change<0;
    }
    drawBlock(el('price'),price);
    const list=[price];
    for(const [i,k] of ['pe','pb'].entries()){
      const m=multipleChart(f,k,i,start,end,points,
        f[k].length?'No observations in this period. Choose a longer range.':'No matched '+k.toUpperCase().split('').join('/')+' history for this listing.');
      drawBlock(el(k),m);list.push(m);
    }
    const vol=computeVolatility(windowRows);list.push(vol);
    el('readings').hidden=!viewed;
    if(viewed){el('level-date').textContent=short(viewed.date);levels(viewed);}
    highLows(list);
    const financial=statements(f,cut);
    links(f,windowRows,cut);
    el('pdf').disabled=!list.some(m=>m.range)&&!financial.length;
    window.EquityReportData=()=>({charts:list,financial:financial.filter(m=>openSections.has(m.group)),name:el('name').textContent,
      ticker:selected.ticker,asOf:cut,period:periodTitle(),interval:interval(),frequency:state.frequency,settings:prefs(),info:status.textContent});
    window.EquityQuickSimSource={ticker:selected.ticker,currency:selected.currency,asOf:cut,viewed,lastClose:last??null,fundamentals:f,frequency:state.frequency,charts:list,hilo:+state.hilo};
    try{window.EquityQuickSim?.update(window.EquityQuickSimSource);}catch(e){console.warn("Equity scenario controls could not update",e);}
  }
  async function showStock(){
    const id=++requestId,t=stock.value;
    selected=null;models.clear();window.EquityReportData=null;el('chart').classList.remove('compare');
    window.EquityQuickSimSource=null;try{window.EquityQuickSim?.update(null);}catch(e){console.warn("Equity scenario controls could not reset",e);}
    el('logo').src='assets/company-logos/'+encodeURIComponent(t==='GOOGL'?'GOOG':t)+'.webp';
    el('logo').hidden=false;el('logo').onerror=()=>{el('logo').hidden=true;};
    el('name').textContent=names[t]||t;
    el('listing').textContent=t+' · '+listings.get(t);
    status.textContent='Loading '+t+'…';
    for(const k of ['price','pe','pb','chart','tenors','groups','levels','coverage','links','method','sources','basis'])el(k).replaceChildren();
    for(const k of ['zoom','readings','extremes'])el(k).hidden=true;
    download.disabled=el('pdf').disabled=el('all').disabled=true;
    let history,f;
    try{
      [history,f]=await Promise.all([loadHistory(t,imported),window.EquityFundamentals.load(t,listings.get(t))]);
    }catch{
      if(id===requestId)status.textContent='Unable to load this listing. Select Latest to retry.';
      return;
    }
    if(id!==requestId)return;
    selected={...history,f};
    el('name').textContent=names[t]||selected.name;
    if(!date.value)date.value=history.rows.at(-1)?.date||today();
    download.disabled=!history.rows.length;
    downloadAll.disabled=exportInProgress;
    render();
  }
  for(const k of controlNames){
    const group=el(k);
    const paint=()=>{for(const b of group.children)b.setAttribute('aria-pressed',String(b.dataset.key===state[k]));};
    paint();
    group.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      state[k]=b.dataset.key;
      if(k==='mode'){state.visible=[true,true,true];state.zoom=false;}
      paint();render();
    };
  }
  el('tenors').onclick=e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    const i=+b.dataset.i;
    if(state.visible[i]&&![...el('tenors').children].some((n,j)=>j!==i&&!n.disabled&&state.visible[j]))return;
    state.visible[i]=!state.visible[i];render();el('tenors').children[i].focus({preventScroll:true});
  };
  el('zoom').onclick=()=>{state.zoom=!state.zoom;render();};
  const names={"GOOGL":"Alphabet Class A","AAPL": "Apple", "NVDA": "NVIDIA", "MSFT": "Microsoft", "GOOG": "Alphabet", "AMZN": "Amazon", "TSM": "TSMC", "2222.SR": "Saudi Aramco", "SPCX": "SpaceX", "META": "Meta Platforms", "AVGO": "Broadcom", "TSLA": "Tesla", "BRK-B": "Berkshire Hathaway", "LLY": "Eli Lilly", "WMT": "Walmart", "005930.KS": "Samsung", "JPM": "JPMorgan Chase", "V": "Visa", "MU": "Micron Technology", "XOM": "Exxon Mobil", "AMD": "AMD", "JNJ": "Johnson & Johnson", "000660.KS": "SK Hynix", "MA": "Mastercard", "ASML": "ASML", "ABBV": "AbbVie", "TCEHY": "Tencent", "COST": "Costco", "601939.SS": "China Construction Bank", "688825.SS": "CXMT", "CVX": "Chevron"};
  for(const t of roster)stock.add(new Option(t+' · '+names[t],t));
  const preferred=new URL(location.href).searchParams.get('ticker');
  stock.value=listings.has(preferred)?preferred:'NVDA';
  let pinned=false;
  stock.onchange=()=>{
    state.zoom=false;state.visible=[true,true,true];
    const url=new URL(location.href);url.searchParams.set('ticker',stock.value);
    window.history.replaceState(null,'',url);if(!pinned)date.value='';showStock();
  };
  date.max=today();
  date.onchange=()=>{
    if(date.value>today())date.value=today();
    pinned=!!date.value;if(!pinned)date.value=selected?.rows.at(-1)?.date||'';
    render();
  };
  el('latest').onclick=()=>{pinned=false;date.value='';ivRefresh=null;sixtySources=null;sources=loadOptions();prices.refresh(true);showStock();};
  function save(datasets, fileName) {
    const blob = new Blob(['\ufeff', D.csv(datasets)], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  download.addEventListener('click', () => {
    if (selected?.rows.length) save([selected], selected.ticker + '-volatility-history.csv');
  });
  downloadAll.addEventListener('click', async () => {
    exportInProgress = true;
    downloadAll.disabled = true;
    exportStatus.textContent = 'Collecting the 30 listing histories…';
    try {
      const datasets = await Promise.all(E.roster.map(ticker => loadHistory(ticker, imported)));
      const available = datasets.filter(value => value.rows.length);
      const missing = datasets.filter(value => !value.hasCloses).map(value => value.ticker);
      if (available.length) save(available, 'market-intel-top-30-volatility-history.csv');
      exportStatus.textContent = available.length ?
        'Exported ' + available.length + ' of ' + E.roster.length + ' listings.' +
        (missing.length ? ' No close history for ' + missing.join(', ') + '.' : '') :
        'Volatility history is unavailable.';
    } catch {
      exportStatus.textContent = 'Could not prepare the Top 30 CSV. Try again.';
    } finally {
      exportInProgress = false;
      downloadAll.disabled = false;
    }
  });
  el('import').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      imported = D.optionsIndex(JSON.parse(await file.text()), listings);
      importStatus.textContent = 'Loaded options IV for ' + imported.size + ' listings in this tab.';
      await showStock();
    } catch (error) {
      importStatus.textContent = error.message;
    } finally {
      event.target.value = '';
    }
  });
  // The batch renderer never changes the visible ticker, controls or URL.
  async function reportFor(ticker,selection,config){
    const [h,f]=await Promise.all([loadHistory(ticker,selection),window.EquityFundamentals.load(ticker,listings.get(ticker))]);
    const end=config.date || h.rows.at(-1)?.date || today(),start=back(end,+config.period);
    const windowRows=h.rows.filter(r=>r.date>=start&&r.date<=end);
    const points=windowRows.filter(r=>finite(r.close)).map(r=>[r.date,r.close]);
    const price=chart('price','Closing price',h.currency,'Market Intel · Daily close',points,'#0e7490','No closing prices in this period.');
    if(points.length>=2){
      const change=(points.at(-1)[1]/points[0][1]-1)*100;
      price.returnText=(change>0?'+':'')+number(change,'change');price.negative=change<0;
    }
    const ratios=['pe','pb'].map((k,i)=>multipleChart(f,k,i,start,end,points,
      'No matched '+k.toUpperCase().split('').join('/')+' history for these dates.'));
    const {series,matched,active,source}=volSeries(windowRows,'iv',false);
    // All three options horizons are always included in group PDFs, independent of tab visibility.
    const vol=describe({title:'Implied volatility',kind:'vol',unit:'Annualised %',source,series,
      empty:'No dated options IV for this listing and period.'});
    const first=active.find(r=>r.iv.some(Boolean)),last=active.findLast(r=>r.iv.some(Boolean));
    if(matched.length>1&&first&&last&&Date.parse(matched.at(-1).date)-Date.parse(matched[0].date)<.28*(Date.parse(last.date)-Date.parse(first.date))){
      vol.detail=describe({...vol,title:'All three tenors',source:'',series:series.map((s,i)=>({...s,points:matched.map(r=>[r.date,r.iv[i].value])}))});
    }
    const financial=statementModels(f,end,config.frequency).tables;
    const info=[points.length?'Last close · '+short(points.at(-1)[0]):'No matched closing prices',
      h.saved?'Saved price history':'',h.optionsSourceUnavailable?'IV archive refresh unavailable':'',f.partial?'Partial fundamentals':''].filter(Boolean).join(' · ');
    return {name:names[ticker]||h.name,ticker,asOf:end,charts:[price,...ratios,vol],financial,
      period:config.periodTitle,interval:config.interval,frequency:config.frequency,settings:config.settings,info};
  }
  let reportGroups=groupApi.groups(reportRoster,{},listings),chosen=new Set([1]),batchBusy=false,rankNote='Market-cap ranking: archived roster order until dated caps load.';
  function paintGroups(){
    el('pdf-groups').innerHTML=reportGroups.map(g=>'<label class="pdf-group'+(chosen.has(g.id)?' checked':'')+'"><input type="checkbox" data-group="'+g.id+'" '+(chosen.has(g.id)?'checked ':'')+(!g.tickers.length||batchBusy?'disabled':'')+'><span><strong>Group '+g.id+' · '+esc(g.label)+'</strong><small>'+g.tickers.map(esc).join(' · ')+'</small><b>'+g.tickers.length+' shares</b></span></label>').join('');
    const count=reportGroups.filter(g=>chosen.has(g.id)).reduce((a,g)=>a+g.tickers.length,0);
    el('group-summary').textContent=count+' shares · '+(count*2)+' full pages / '+(count*3)+' detailed pages';
    el('rank-basis').textContent=rankNote;
    el('priority').disabled=batchBusy;
    el('batch-standard').disabled=el('batch-detailed').disabled=batchBusy||!count;
    if(el('batch-cover'))el('batch-cover').disabled=batchBusy;
  }
  el('priority').onclick=()=>{chosen=new Set([1]);paintGroups();};
  el('pdf-groups').onchange=e=>{
    const id=+e.target.dataset.group;
    if(!id)return;
    if(e.target.checked)chosen.add(id);else chosen.delete(id);
    paintGroups();
  };
  paintGroups();
  groupApi.ranking(reportRoster,listings).then(({caps,dates})=>{
    reportGroups=groupApi.groups(reportRoster,caps,listings);
    const dated=Object.values(dates).sort(),missing=reportGroups.slice(1).flatMap(g=>g.tickers).filter(t=>!finite(caps[t]));
    rankNote=dated.length?'Groups 2–4: dated USD market caps through '+short(dated.at(-1))+(missing.length?' · '+missing.length+' without a matched cap, ranked last.':'.'):'Groups 2–4: archived market-cap roster order · no dated caps available.';
    if(!batchBusy)paintGroups();
  });
  window.EquityBatch={
    tickers:()=>reportGroups.filter(g=>chosen.has(g.id)).flatMap(g=>g.tickers),
    config:()=>({date:pinned?date.value:'',period:state.period,periodTitle:periodTitle(),interval:interval(),frequency:state.frequency,settings:prefs()}),
    load:(ticker,config)=>reportFor(ticker,imported,config),
    async matrix(ticker){
      if(!groupApi.priority.includes(ticker)||listings.get(ticker)!=='USD')throw Error('Unknown Group 1 listing');
      const [history,ratios,iv60] = await Promise.all([
        loadHistory(ticker,imported),
        window.EquityFundamentals.matrixRatios(ticker,listings.get(ticker))
          .catch(()=>({trailing:[],forward:[]})),
        options60(ticker).catch(()=>[])
      ]);
      return {ticker,history,trailing:ratios.trailing,filingPE:ratios.filingPE,forward:ratios.forward,iv60};
    },
    busy(value){batchBusy=value;paintGroups();}
  };
  // The batch controls expand while the price and statement histories load.
  // Restore an explicit arrival once, without moving users on later filter changes.
  const targetSection = location.hash;
  const arrival = showStock();
  if (['#vol-chart-title','#vol-finances'].includes(targetSection)) {
    let moved = false;
    const cancel = () => { moved = true; };
    const events = ['wheel','touchstart','pointerdown','keydown'];
    for (const type of events) window.addEventListener(type,cancel,{once:true,passive:true});
    Promise.allSettled([arrival,document.fonts.ready]).then(()=>requestAnimationFrame(()=>{
      for (const type of events) window.removeEventListener(type,cancel);
      if (!moved && location.hash===targetSection) document.querySelector(targetSection)?.scrollIntoView({block:'center'});
    }));
  }

})();

