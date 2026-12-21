/* Shared two-year NVDA price and historical-volatility chart. No model prices are observations. */
(function (root) {
  'use strict';
  const DAY = 86400000;
  const C = {ink:'#222D31',muted:'#45535A',grid:'#D8E9EE',paper:'#FEFDFB',panel:'#F4F5F1',nvda:'#6D28D9',derivative:'#86198F',ko:'#166534',strike:'#B91C1C'};
  const iso = d => new Date(d).toISOString().slice(0,10);
  const time = d => Date.parse(d+'T12:00:00Z');
  const addDays = (d,n) => iso(time(d)+n*DAY);
  const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(time(d)) && iso(time(d))===d;
  const E = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = n => '$'+Number(n).toLocaleString('en-US',{maximumFractionDigits:0});
  const exact = n => '$'+Number(n).toLocaleString('en-US',{maximumFractionDigits:6});
  const quoteMoney = n => '$'+Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
  const percent = n => (n>0?'+':'')+(n*100).toLocaleString('en-US',{maximumFractionDigits:2})+'%';
  const dateLabel = d => new Date(time(d)).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const quarterLabel = d => new Date(time(d)).toLocaleDateString('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'}).replace(' ','-');
  const holidayCache = new Map();
  function nthWeekday(y,m,w,n) { const d=new Date(Date.UTC(y,m,1,12)); return iso(+d+((w-d.getUTCDay()+7)%7+(n-1)*7)*DAY); }
  function observed(d) {const w=new Date(time(d)).getUTCDay();return w===6?addDays(d,-1):w===0?addDays(d,1):d;}
  function holidays(y) {
    if(holidayCache.has(y))return holidayCache.get(y);
    const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),em=Math.floor((h+l-7*m+114)/31),ed=(h+l-7*m+114)%31+1;
    const easter=iso(Date.UTC(y,em-1,ed,12));
    const lastMay=new Date(Date.UTC(y,5,0,12));
    const set=new Set([observed(y+'-01-01'),nthWeekday(y,0,1,3),nthWeekday(y,1,1,3),addDays(easter,-2),iso(+lastMay-((lastMay.getUTCDay()+6)%7)*DAY),observed(y+'-06-19'),observed(y+'-07-04'),nthWeekday(y,8,1,1),nthWeekday(y,10,4,4),observed(y+'-12-25')]);
    // U.S. equity exchanges do not close on the preceding Friday when New Year is Saturday.
    if(new Date(time(y+'-01-01')).getUTCDay()===6)set.delete(observed(y+'-01-01'));
    if(y===2025)set.add('2025-01-09'); // National Day of Mourning: President Carter.
    holidayCache.set(y,set);return set;
  }
  function session(d) {const w=new Date(time(d)).getUTCDay();return w>0&&w<6&&!holidays(Number(d.slice(0,4))).has(d);}
  function nextSession(d) {let n=addDays(d,1);while(!session(n))n=addDays(n,1);return n;}
  function projectedSessions(start,count) {const out=[];let d=start;while(out.length<count){d=nextSession(d);out.push(d);}return out;}
  function quarterTicks(start,end) {const out=[];const d=new Date(time(start));d.setUTCDate(1);d.setUTCMonth(Math.floor(d.getUTCMonth()/3)*3);while(iso(d)<=end){const q=iso(d);if(q>=start)out.push(q);d.setUTCMonth(d.getUTCMonth()+3);}return out;}
  function analyse(raw,options={}) {
    const clean=new Map();for(const row of raw||[]){if(Array.isArray(row)&&validDate(row[0])&&Number.isFinite(row[1])&&row[1]>0)clean.set(row[0],row[1]);}
    const all=[...clean].sort((a,b)=>a[0].localeCompare(b[0]));
    if(all.length<3)throw Error('At least three dated daily closes are required.');
    const end=all.at(-1)[0],startDate=new Date(time(end));startDate.setUTCFullYear(startDate.getUTCFullYear()-2);
    const cutoff=addDays(iso(startDate),1),points=all.filter(p=>p[0]>=cutoff);
    const observedSet=new Set(points.map(p=>p[0])),missing=[];
    for(let d=cutoff;d<=end;d=addDays(d,1))if(session(d)&&!observedSet.has(d))missing.push(d);
    const returns=[];const breaks=[];
    for(let i=1;i<points.length;i++) {
      const prev=points[i-1],row=points[i];
      if(nextSession(prev[0])!==row[0]){breaks.push({from:prev[0],to:row[0]});continue;}
      returns.push({date:row[0],close:row[1],previous:prev[1],log:Math.log(row[1]/prev[1]),simple:row[1]/prev[1]-1});
    }
    if(returns.length<2)throw Error('Not enough consecutive daily closes to estimate historical volatility.');
    const mean=returns.reduce((s,r)=>s+r.log,0)/returns.length;
    const sigma=Math.sqrt(returns.reduce((s,r)=>s+(r.log-mean)**2,0)/(returns.length-1));
    for(const r of returns){r.z=sigma?(r.log-mean)/sigma:0;r.category=Math.abs(r.z)>=2?2:Math.abs(r.z)>=1?1:0;}
    const horizon=[21,63,126,252].includes(Number(options.horizon))?Number(options.horizon):252;
    const future=projectedSessions(end,horizon),anchor=points.at(-1)[1];
    const cone=[{date:end,n:0,lower1:anchor,upper1:anchor,lower2:anchor,upper2:anchor},...future.map((date,i)=>{const n=i+1,v=sigma*Math.sqrt(n);return {date,n,lower1:anchor*Math.exp(-v),upper1:anchor*Math.exp(v),lower2:anchor*Math.exp(-2*v),upper2:anchor*Math.exp(2*v)};})];
    const reference=Number(options.reference??135),strikePct=Number(options.strikePct??79.52),koPct=Number(options.koPct??110);
    if(![reference,strikePct,koPct].every(v=>Number.isFinite(v)&&v>0))throw Error('Reference, strike and knock-out inputs must be positive numbers.');
    const strike=Number.isFinite(options.strikePrice)?options.strikePrice:reference*strikePct/100;
    const ko=Number.isFinite(options.koPrice)?options.koPrice:reference*koPct/100;
    return {points,returns,missing,breaks,cutoff,end,anchor,mean,sigma,annual:sigma*Math.sqrt(252),horizon,cone,reference,strikePct,koPct,strike,ko,
      high:points.reduce((a,b)=>b[1]>a[1]?b:a),low:points.reduce((a,b)=>b[1]<a[1]?b:a),
      one:returns.filter(r=>r.category===1).length,two:returns.filter(r=>r.category===2).length,
      endpoints:cone.filter(p=>[21,63,126,252].includes(p.n)),complete:points.length>=400&&missing.length===0};
  }
  // Quote terms retain their supplied precision. The ledger's cent-rounded results
  // must not be divided back into percentages or used to reconstruct the quote.
  function selectionTerms(selection) {
    if(!selection?.simulation||!selection.quote)return null;
    const reference=selection.spot,quote=selection.quote;
    const strikePrice=quote.strikePrice===undefined?reference*quote.strike/100:quote.strikePrice;
    const koPrice=quote.koPrice===undefined?reference*quote.ko/100:quote.koPrice;
    const strikePct=quote.strikePrice===undefined?quote.strike:strikePrice/reference*100;
    const koPct=quote.koPrice===undefined?quote.ko:koPrice/reference*100;
    return [reference,strikePct,koPct,strikePrice,koPrice].every(n=>Number.isFinite(n)&&n>0)
      ?{reference,strikePct,koPct,strikePrice,koPrice}:null;
  }
  function niceStep(span) {const raw=span/6,p=10**Math.floor(Math.log10(raw));return ([1,2,5,10].find(v=>v*p>=raw)||10)*p;}
  function chart(model,options={}) {
    const compact = options.compact === true;
    const annotations = root.NvdaChartOverlay, overlay = options.overlay;
    const extra = annotations?.height(overlay) || 0;
    const ticker = options.ticker || 'NVDA', currency = options.currency || 'USD';
    const hasCone = Boolean(model.cone?.length);
    const W = 1200, L = 74, R = hasCone ? 1108 : 1176;
    const T = (compact ? 38 : 50) + extra, B = (compact ? 278 : 405) + extra;
    const H = (hasCone ? (compact ? 440 : 620) : 445) + extra;
    const stripTop = (compact ? 335 : 466) + extra, stripBottom = (compact ? 398 : 578) + extra;
    const start = model.cutoff, end = hasCone ? model.cone.at(-1).date : model.end;
    const x = d => L + (time(d) - time(start)) / (time(end) - time(start) || DAY) * (R - L);
    const values = hasCone ? model.points.map(p => p[1]).concat(
      model.cone.flatMap(p => [p.lower2, p.upper2]), [model.reference, model.strike, model.ko])
      : model.points.map(p => p[1]);
    const step = niceStep(Math.max(...values) * 1.04 - Math.min(...values) * .92);
    const lo = Math.max(0, Math.floor(Math.min(...values) * .9 / step) * step);
    const hi = Math.ceil(Math.max(...values) * 1.04 / step) * step;
    const y = v => B - (v - lo) / (hi - lo) * (B - T), originX = x(model.end);
    const heatRange = {low:model.low[1], high:model.high[1]};
    const labelStroke = 'paint-order="stroke" stroke="'+C.paper+'" stroke-width="3" stroke-linejoin="round"';
    const heat = price => annotations?.priceHeat(price, heatRange.low, heatRange.high) || C.ink;
    const axisPrice = v => (currency === 'USD' ? '$' : '') + v.toLocaleString('en-US', {
      maximumFractionDigits: step < 1 ? 2 : 0,
    });
    const notedPrice = v => hasCone ? money(v) : v.toLocaleString('en-US', {
      maximumFractionDigits: currency === 'KRW' ? 0 : 2,
    });
    const text=(xx,yy,s,attrs='')=>'<text x="'+xx+'" y="'+yy+'" '+attrs+'>'+E(s)+'</text>';
    const line=(x1,y1,x2,y2,attrs='')=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" '+attrs+'/>';
    const area=k=>model.cone.map((p,i)=>(i?'L':'M')+x(p.date)+','+y(p['upper'+k])).join(' ')+model.cone.slice().reverse().map(p=>'L'+x(p.date)+','+y(p['lower'+k])).join(' ')+'Z';
    let svg='<svg viewBox="0 0 '+W+' '+H+'" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+E(ticker+' daily closes and quarterly gridlines'+(hasCone?', strike and knock-out lines and volatility cones':'')+(extra?' with historical data on the chart':''))+'"><rect width="1200" height="'+H+'" fill="'+C.paper+'"/><g font-family="NvdaPoppins,Poppins,Arial,sans-serif" font-size="12" fill="'+C.ink+'">';
    svg += text(L,22,ticker+' · '+currency+' per share','font-size="14" font-weight="700"');
    if (hasCone) {
      svg += text(R,22,'HISTORICAL-VOLATILITY CONE','font-size="11" text-anchor="end" fill="'+C.muted+'"');
      svg += '<rect x="'+originX+'" y="'+T+'" width="'+(R-originX)+'" height="'+(B-T)+'" fill="#F5F3FF"/>';
    }
    if (extra) svg += annotations.svg(overlay,{left:L,right:R,top:29,currency,...heatRange});
    for (let i = 0; i <= Math.round((hi-lo)/step); i++) {
      const v = lo + i * step;
      svg += line(L,y(v),R,y(v),'stroke="'+C.grid+'"')+text(L-10,y(v)+4,axisPrice(v),'text-anchor="end"');
    }
    const quarters = quarterTicks(start,end);
    for (const d of quarters) svg += line(x(d),T,x(d),B,'stroke="#B8C7CC" stroke-width="1.2"')
      + text(x(d),B+26,quarterLabel(d),'text-anchor="middle" font-weight="700"');
    if (!quarters.length) svg += text(L,B+26,dateLabel(start))+text(R,B+26,dateLabel(end),'text-anchor="end"');
    if (hasCone) {
      svg+='<path d="'+area(2)+'" fill="'+C.nvda+'" fill-opacity=".08"/><path d="'+area(1)+'" fill="'+C.nvda+'" fill-opacity=".17"/>';
      for(const k of [1,2])for(const side of ['lower','upper'])svg+='<path d="'+model.cone.map((p,i)=>(i?'L':'M')+x(p.date)+','+y(p[side+k])).join(' ')+'" fill="none" stroke="'+C.nvda+'" stroke-opacity="'+(k===1?'.65':'.4')+'" stroke-width="1.2"/>';
      svg+=line(originX,T,originX,B,'stroke="'+C.ink+'" stroke-dasharray="3 4"')+line(originX,y(model.anchor),R,y(model.anchor),'stroke="'+C.nvda+'" stroke-dasharray="2 4" stroke-opacity=".65"');
      const levels=[{value:model.strike,label:'STRIKE',dash:'9 4',color:C.strike},{value:model.ko,label:'KO',dash:'3 4',color:C.ko},{value:model.reference,label:'REFERENCE',dash:'1 5',color:C.muted}];
      for(const level of levels){svg+=line(L,y(level.value),R,y(level.value),'stroke="'+level.color+'" stroke-dasharray="'+level.dash+'" stroke-width="1.6"');}
      const labels=levels.map(p=>({...p,pos:y(p.value)})).sort((a,b)=>a.pos-b.pos);for(let i=1;i<labels.length;i++)labels[i].pos=Math.max(labels[i].pos,labels[i-1].pos+29);for(const p of labels)svg+=line(R,y(p.value),R+10,p.pos,'stroke="'+p.color+'"')+text(R+13,p.pos-2,p.label,'font-size="10" font-weight="700" fill="'+p.color+'"')+text(R+13,p.pos+12,money(p.value),'font-size="12" font-weight="700" fill="'+p.color+'"');
      const last=model.cone.at(-1);for(const [k,side]of [[2,'upper'],[1,'upper'],[1,'lower'],[2,'lower']])svg+=text(R-7,y(last[side+k])+(side==='upper'?-6:14),(side==='upper'?'+':'−')+k+'σ '+money(last[side+k]),'text-anchor="end" font-size="11" fill="'+C.nvda+'"');
    }
    const gaps = new Set(model.breaks?.map(point => point.to));
    const path = model.points.map(([date, price], i) => (i && !gaps.has(date) ? 'L' : 'M')
      + x(date).toFixed(2) + ',' + y(price).toFixed(2)).join(' ');
    svg += '<path d="'+path+'" fill="none" stroke="'+C.nvda+'" stroke-width="2.4" stroke-linejoin="round"/>';
    if (extra) svg += annotations.markers(overlay,{x,y,top:T,bottom:B,currency,...heatRange});
    for (const [label,p,dy] of [['HIGH',model.high,-16],['LOW',model.low,21]]) {
      if (!hasCone && p[0] === model.end) continue;
      const px = x(p[0]), py = y(p[1]), lx = Math.max(L+96,Math.min(originX-96,px));
      svg += '<circle cx="'+px+'" cy="'+py+'" r="3.4" fill="'+C.nvda+'"/>'
        + text(lx,Math.max(T+13,Math.min(B-5,py+dy)),label+' '+notedPrice(p[1])+' · '+dateLabel(p[0]),
          'text-anchor="middle" font-size="11" font-weight="700" fill="'+heat(p[1])+'" '+labelStroke);
    }
    svg += '<circle cx="'+originX+'" cy="'+y(model.anchor)+'" r="4.5" fill="'+C.nvda+'"/>'
      + text(originX-10,Math.max(T+13,Math.min(B-5,y(model.anchor)+17)),'LAST '+notedPrice(model.anchor),
        'text-anchor="end" font-weight="700" fill="'+heat(model.anchor)+'" '+labelStroke);
    if (hasCone) {
      svg+=text(L,(compact?321:451)+extra,'WHEN THE DAILY MOVES OCCURRED · return standard deviations (z)','font-size="12" font-weight="700"');
      const zmax=Math.max(3,...model.returns.map(r=>Math.ceil(Math.abs(r.z))));
      const zy=z=>(stripTop+stripBottom)/2-z/zmax*(stripBottom-stripTop)/2;
      for(const z of [-2,-1,0,1,2])svg+=line(L,zy(z),originX,zy(z),'stroke="'+(z===0?'#9CAAB1':C.nvda)+'" stroke-opacity="'+(z===0?'.6':'.2')+'" stroke-dasharray="'+(z===0?'none':'3 3')+'"')+((compact?[0]:[0,-2,2]).includes(z)?text(L-10,zy(z)+3,(z>0?'+':'')+z+'σ','font-size="9" text-anchor="end"'):'');
      for(const z of [-zmax,zmax])svg+=text(L-10,zy(z)+3,(z>0?'+':'')+z+'σ','font-size="9" text-anchor="end"');
      for(const r of model.returns){const px=x(r.date),py=zy(r.z);svg+=line(px,zy(0),px,py,'stroke="'+(r.category===2?C.derivative:C.nvda)+'" stroke-opacity="'+(r.category===0?'.15':r.category===1?'.45':'.9')+'" stroke-width="'+(r.category===2?2:1)+'"');if(r.category)svg+='<circle cx="'+px+'" cy="'+py+'" r="'+(r.category===2?3:1.8)+'" fill="'+(r.category===2?C.derivative:C.nvda)+'"><title>'+E(dateLabel(r.date)+' · '+percent(r.simple)+' · '+r.z.toFixed(2)+'σ')+'</title></circle>';}
      if(R-originX>=250)svg+=text(originX+18,stripTop+12,'Historical daily returns','font-weight="700"')+text(originX+18,stripTop+34,model.one+' days at 1σ to <2σ')+text(originX+18,stripTop+54,model.two+' days at ≥2σ')+text(originX+18,stripTop+76,'Hover or tap for dates and exact values','font-size="10" fill="'+C.muted+'"');
      svg+=text(L,H-18,'Quarterly lines · Jan / Apr / Jul / Oct · whole USD'+(R-originX<250?' · '+model.one+' days at 1σ–<2σ; '+model.two+' days at ≥2σ. Hover/tap for dates.':''),'font-size="10" fill="'+C.muted+'"');
    }
    return {svg:svg+'</g></svg>',x,originX,left:L,right:R,top:T,bottom:B,svgWidth:W,start,end};
  }
  function historyWindow(daily, asOf) {
    const end = asOf ?? daily.at(-1)?.[0];
    if (!validDate(end)) return null;
    const date = new Date(time(end));
    date.setUTCFullYear(date.getUTCFullYear() - 2);
    const points = daily.filter(([day]) => day > iso(date) && day <= end);
    if (points.length < 2) return null;
    const breaks = points.slice(1).filter(([day], i) => time(day) - time(points[i][0]) > 9 * DAY)
      .map(([to]) => ({to}));
    return {
      points, breaks, cutoff:points[0][0], end:points.at(-1)[0], anchor:points.at(-1)[1],
      high:points.reduce((a,b) => b[1] > a[1] ? b : a), low:points.reduce((a,b) => b[1] < a[1] ? b : a),
    };
  }

  let serial=0;
  function mount(container) {
    if(container.dataset.sigmaMounted)return;container.dataset.sigmaMounted='true';
    const id='nv-sigma-'+(++serial),script=root.document.querySelector('script[src*="nvda-sigma-chart.js"]'),base=new URL('.',script?.src||root.location.href);
    let daily,feed,model,plot,earnings,estimates,activeOverlay,selectionMode=!!root.AccumulatorMarket,selectedOverrides=null;
    const query=new URLSearchParams(root.location.search),input=(key,fallback)=>{const n=Number(query.get(key));return query.has(key)&&Number.isFinite(n)&&n>0?n:fallback;};
    const initial={reference:input('reference',135),strikePct:input('strike',79.52),koPct:input('ko',110),horizon:input('days',252)};
    container.classList.add('nv-sigma');
    container.innerHTML='<header class="nvs-heading"><div><p class="nvs-eyebrow">NVIDIA · PRICE & HISTORICAL VOLATILITY</p><h2>Two years of moves. One view of the barriers.</h2><p data-nvs-stamp>Loading verified daily closing prices…</p></div><div class="nvs-actions"><button type="button" data-nvs-overlay-toggle aria-pressed="true" disabled>Earnings overlay</button><button type="button" data-nvs-refresh>Refresh</button><button type="button" data-nvs-print disabled>Print / Save PDF</button></div></header><div class="nvs-controls"><label for="'+id+'-reference">Reference price · USD<input id="'+id+'-reference" data-nvs-input="reference" type="number" min="0.01" max="1000000" step="any" value="'+initial.reference+'"></label><label for="'+id+'-strike">Strike · % of reference<input id="'+id+'-strike" data-nvs-input="strikePct" type="number" min="0.01" max="1000" step="any" value="'+initial.strikePct+'"></label><label for="'+id+'-ko">KO · % of reference<input id="'+id+'-ko" data-nvs-input="koPct" type="number" min="0.01" max="1000" step="any" value="'+initial.koPct+'"></label><label for="'+id+'-horizon">Cone horizon<select id="'+id+'-horizon" data-nvs-input="horizon"><option value="21">21 trading days · ~1 month</option><option value="63">63 trading days · ~3 months</option><option value="126">126 trading days · ~6 months</option><option value="252" selected>252 trading days · ~12 months</option></select></label></div><p class="nvs-selection" data-nvs-selection></p><div class="nvs-actions nvs-link-actions"><button type="button" data-nvs-sync '+(selectionMode?'':'hidden')+'>Use current accumulator terms</button><button type="button" data-nvs-example>Use illustrated example</button><a data-nvs-standalone target="_blank" rel="noopener">Open landscape chart ↗</a><a href="'+new URL('nvda-peer-charts.html',base).href+'">NVDA peer charts →</a></div><p class="nvs-error" data-nvs-error role="status" hidden></p><div class="nvs-kpis" data-nvs-kpis></div><div class="nvs-legend"><span class="nvs-price">NVDA daily close</span><span class="nvs-band1">±1σ cone</span><span class="nvs-band2">±2σ cone</span><span class="nvs-strike">Strike</span><span class="nvs-ko">KO</span><span class="nvs-results" data-nvs-results hidden>Results dates</span></div><div class="nvs-chart-wrap"><div class="nvs-chart" data-nvs-chart tabindex="0" aria-label="NVDA price chart; hover or tap for exact dates and prices"></div><div class="nvs-tooltip" data-nvs-tooltip role="status" hidden></div></div><details class="nvs-overlay-records" data-nvs-overlay-records hidden><summary>Earnings data and sources</summary><p>Close uses the release date’s trading session. Trailing P/E uses four consecutive quarters of diluted EPS. Forward P/E uses the last eligible BOS implied forward EPS. Higher P/E is redder. Higher prices in the chart window are greener. — means unavailable.</p><div data-nvs-records></div></details><p class="nvs-takeaway" data-nvs-takeaway></p><div class="nvs-table-wrap" data-nvs-table></div><footer class="nvs-notes"><p data-nvs-source></p><p><strong>Method:</strong> σ is the sample standard deviation of consecutive daily log returns, measured over two calendar years. The cone starts at the last actual close: price × exp(±kσ√n), with zero log drift and n trading days. Historical z = (log return − sample mean) / σ.</p><p><strong>Limits:</strong> These are illustrative price ranges, not forecasts, capital protection or the probability of touching KO. Fixed historical volatility can miss gaps and changing regimes. Strike and KO are reference lines; actual trade terms govern observation, guarantees and settlement. Display rounding does not change inputs.</p></footer>';
    const q=s=>container.querySelector(s),get=key=>q('[data-nvs-input="'+key+'"]'),params=()=>Object.fromEntries(['reference','strikePct','koPct','horizon'].map(k=>[k,Number(get(k).value)]));
    const overlayToggle=q('[data-nvs-overlay-toggle]');
    const annotations=root.NvdaChartOverlay;

    function renderOverlay(){
      const available=earnings && annotations?.results(earnings,daily,estimates,model.cutoff,model.end);
      overlayToggle.disabled=!available?.rows.length;
      activeOverlay=overlayToggle.getAttribute('aria-pressed')==='true' ? available : null;
      plot=chart(model,{overlay:activeOverlay});
      q('[data-nvs-chart]').innerHTML=plot.svg;
      q('[data-nvs-results]').hidden=!activeOverlay?.rows.length;
      q('[data-nvs-overlay-records]').hidden=!available?.rows.length;
      q('[data-nvs-records]').innerHTML=available ? annotations.recordsTable(available,{
        currency:'USD',low:model.low[1],high:model.high[1],
      }) : '';
    }

    overlayToggle.onclick=()=>{
      overlayToggle.setAttribute('aria-pressed',String(overlayToggle.getAttribute('aria-pressed')!=='true'));
      renderOverlay();
    };

    if(root.SIEarnings && annotations){
      Promise.all([root.SIEarnings.load('NVDA US','USD'),root.SIEarnings.loadForward('NVDA US','USD')]).then(([rows,snapshots])=>{
        earnings=rows;
        estimates=snapshots;
        if(model && q('[data-nvs-chart] svg'))renderOverlay();
      });
    }
    get('horizon').value=String([21,63,126,252].includes(initial.horizon)?initial.horizon:252);
    function syncSelection(){const terms=selectionTerms(root.AccumulatorMarket?.getClientSelection?.());if(!terms)return false;get('reference').value=terms.reference;get('strikePct').value=terms.strikePct;get('koPct').value=terms.koPct;selectedOverrides={strikePrice:terms.strikePrice,koPrice:terms.koPrice};return true;}
    function render(){
      if(!daily)return;
      try{
        if(selectionMode&&!syncSelection())throw Error('Current accumulator terms are unavailable. Enter valid simulator inputs or choose Use illustrated example.');
        model=analyse(daily,{...params(),...selectedOverrides});
        const staleDays=Math.floor((Date.now()-time(model.end))/DAY);
        const selectionText=selectionMode?'Current accumulator quote · before currency rounding':'Illustrative terms · editable · reference is separate from the last actual close';
        q('[data-nvs-selection]').innerHTML='<strong>'+selectionText+'</strong> · Reference '+exact(model.reference)+' · <span class="nvs-strike-value">Strike '+exact(model.strike)+' ('+model.strikePct.toLocaleString('en-US',{maximumFractionDigits:6})+'%)</span> · <span class="nvs-ko-value">KO '+exact(model.ko)+' ('+model.koPct.toLocaleString('en-US',{maximumFractionDigits:6})+'%)</span>.';
        q('[data-nvs-stamp]').textContent=dateLabel(model.points[0][0])+' – '+dateLabel(model.end)+' · '+model.points.length+' daily closes · '+model.returns.length+' valid daily returns · '+(model.missing.length?model.missing.length+' missing sessions':'no missing sessions');
        const warns=[];if(model.missing.length)warns.push('Missing session data: '+model.missing.join(', ')+'. The price line breaks at gaps; returns across gaps are excluded from σ.');if(staleDays>4)warns.push('The latest saved close is '+dateLabel(model.end)+'. Check data freshness before using these levels.');
        q('[data-nvs-error]').textContent=warns.join(' ');q('[data-nvs-error]').hidden=!warns.length;
        q('[data-nvs-kpis]').innerHTML=[['Last close',money(model.anchor),dateLabel(model.end)],['Historical volatility',(model.annual*100).toFixed(1)+'%','annualised · daily σ '+(model.sigma*100).toFixed(2)+'%'],['Two-year closing high',money(model.high[1]),dateLabel(model.high[0])],['Two-year closing low',money(model.low[1]),dateLabel(model.low[0])]].map(([a,b,c])=>'<div><span>'+E(a)+'</span><strong>'+E(b)+'</strong><small>'+E(c)+'</small></div>').join('');
        renderOverlay();
        q('[data-nvs-table]').innerHTML='<table><caption>Forward ranges from '+quoteMoney(model.anchor)+' · fixed historical volatility · USD per share</caption><thead><tr><th scope="col">Horizon</th><th scope="col">Projected session date</th><th scope="col">−1σ to +1σ</th><th scope="col">−2σ to +2σ</th></tr></thead><tbody>'+model.endpoints.map(p=>'<tr><th scope="row">'+p.n+' trading days</th><td>'+dateLabel(p.date)+'</td><td title="'+exact(p.lower1)+' – '+exact(p.upper1)+'">'+money(p.lower1)+' – '+money(p.upper1)+'</td><td title="'+exact(p.lower2)+' – '+exact(p.upper2)+'">'+money(p.lower2)+' – '+money(p.upper2)+'</td></tr>').join('')+'</tbody></table>';
        q('[data-nvs-takeaway]').innerHTML='<strong>'+model.two+' of '+model.returns.length+' daily returns were at least 2σ from the sample mean.</strong> The shaded ranges widen with time; the '+model.horizon+'-session 2σ range is '+money(model.cone.at(-1).lower2)+' – '+money(model.cone.at(-1).upper2)+'.';
        const source=feed?.item?.history_url||'https://finance.yahoo.com/quote/NVDA/history/';
        q('[data-nvs-source]').innerHTML='<strong>Source:</strong> <a href="'+E(source)+'" target="_blank" rel="noopener">Yahoo Finance historical Close</a> via Market Intel’s shared closing-price feed. Split-adjusted price; dividends excluded. Actual data through '+dateLabel(model.end)+'. Calendar dates use U.S. exchange sessions; future dates are provisional. Colour & Tagging Standard V1.2 Merged.';
        const url=new URL('tools/nvda-two-year-chart.html',base);for(const[k,v]of Object.entries({reference:model.reference,strike:model.strikePct,ko:model.koPct,days:model.horizon}))url.searchParams.set(k,v);q('[data-nvs-standalone]').href=url.href;
        q('[data-nvs-print]').disabled=false;
        container.dispatchEvent(new CustomEvent('nvda-sigma:rendered',{detail:{model},bubbles:true}));
      }catch(error){q('[data-nvs-chart]').innerHTML='';overlayToggle.disabled=true;q('[data-nvs-overlay-records]').hidden=true;q('[data-nvs-results]').hidden=true;q('[data-nvs-kpis]').innerHTML='';q('[data-nvs-table]').innerHTML='';q('[data-nvs-takeaway]').textContent='';q('[data-nvs-selection]').textContent=selectionMode?'Current accumulator terms unavailable.':'';q('[data-nvs-error]').textContent=error.message;q('[data-nvs-error]').hidden=false;q('[data-nvs-print]').disabled=true;}
    }
    async function load(force=false){q('[data-nvs-refresh]').disabled=true;try{if(!root.MarketPrices)throw Error('The shared market-price reader is unavailable.');if(force)await root.MarketPrices.refresh(true);feed=await root.MarketPrices.series('NVDA');if(feed.item.ticker!=='NVDA'||feed.item.currency!=='USD')throw Error('The feed is not the NVDA USD listing.');daily=feed.daily;if(selectionMode)syncSelection();render();}catch(e){q('[data-nvs-error]').textContent=e.message+' No prices have been estimated.';q('[data-nvs-error]').hidden=false;}finally{q('[data-nvs-refresh]').disabled=false;}}
    function tooltip(event){if(event.target.closest('[data-nvs-overlay]')||!model||!plot||!q('[data-nvs-chart] svg'))return;const box=q('[data-nvs-chart] svg').getBoundingClientRect(),xx=(event.clientX-box.left)/box.width*plot.svgWidth;const target=time(plot.start)+(xx-plot.left)/(plot.right-plot.left)*(time(plot.end)-time(plot.start));let message;if(xx<=plot.originX){const p=model.points.reduce((a,b)=>Math.abs(time(b[0])-target)<Math.abs(time(a[0])-target)?b:a),r=model.returns.find(v=>v.date===p[0]);message=dateLabel(p[0])+' · Close '+quoteMoney(p[1])+(r?' · Daily move '+percent(r.simple)+' · '+r.z.toFixed(3)+'σ':' · No valid adjacent daily return');}else{const p=model.cone.reduce((a,b)=>Math.abs(time(b.date)-target)<Math.abs(time(a.date)-target)?b:a);message=dateLabel(p.date)+' · '+p.n+' trading days · 1σ '+exact(p.lower1)+'–'+exact(p.upper1)+' · 2σ '+exact(p.lower2)+'–'+exact(p.upper2);}q('[data-nvs-tooltip]').textContent=message;q('[data-nvs-tooltip]').hidden=false;}
    q('[data-nvs-chart]').addEventListener('pointermove',tooltip);q('[data-nvs-chart]').addEventListener('pointerdown',tooltip);
    for(const input of container.querySelectorAll('[data-nvs-input]'))input.addEventListener('change',()=>{if(input.dataset.nvsInput!=='horizon'){selectionMode=false;selectedOverrides=null;}render();});
    q('[data-nvs-refresh]').addEventListener('click',()=>load(true));
    q('[data-nvs-sync]').addEventListener('click',()=>{selectionMode=syncSelection();render();});
    q('[data-nvs-example]').addEventListener('click',()=>{selectionMode=false;selectedOverrides=null;for(const[k,v]of Object.entries({reference:135,strikePct:79.52,koPct:110,horizon:252}))get(k).value=v;render();});
    q('[data-nvs-print]').addEventListener('click',()=>{const win=root.open('','_blank');if(!win){q('[data-nvs-error]').textContent='Allow the print window, or open the landscape chart and use your browser’s Print menu.';q('[data-nvs-error]').hidden=false;return;}const copy=container.cloneNode(true);copy.querySelector('[data-nvs-chart]').innerHTML=chart(model,{compact:true,overlay:activeOverlay}).svg;copy.querySelectorAll('.nvs-controls,.nvs-actions,.nvs-tooltip,.nvs-overlay-records').forEach(n=>n.remove());win.document.open();win.onload=()=>win.document.fonts.ready.then(()=>win.print());win.document.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>NVDA two-year chart</title><link rel="stylesheet" href="'+new URL('nvda-sigma-chart.css?v=20261222.earnings',base).href+'"></head><body class="nvda-sigma-print">'+copy.outerHTML+'</body></html>');win.document.close();});
    if(selectionMode)root.document.addEventListener('accumulator:chart-selection',()=>{if(selectionMode)root.setTimeout(()=>{syncSelection();render();},0);});
    root.document.addEventListener('change',event=>{if(selectionMode&&['spot','capital','quote','startDate','strikeBasis','strikeLevel'].includes(event.target.id))root.setTimeout(render,0);});
    root.addEventListener?.('beforeprint',()=>{if(model)q('[data-nvs-chart]').innerHTML=chart(model,{compact:true,overlay:activeOverlay}).svg;});
    root.addEventListener?.('afterprint',()=>{if(model)q('[data-nvs-chart]').innerHTML=chart(model,{overlay:activeOverlay}).svg;});
    root.document.addEventListener('market-prices-updated',()=>load());
    load();return {getModel:()=>model,refresh:load};
  }
  const api={analyse,chart,historyWindow,selectionTerms,session,nextSession,projectedSessions,quarterTicks,mount};root.NvdaSigmaChart=api;if(typeof module!=='undefined')module.exports=api;
  if(root.document){const init=()=>root.document.querySelectorAll('[data-nvda-sigma]').forEach(mount);if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',init);else init();}
})(typeof window!=='undefined'?window:globalThis);
