(async function(){
'use strict';
const $=id=>document.getElementById(id), codes=['US','SG','CH','CN','AU'], ccy=['USD','SGD','CHF','CNY','AUD'], countries=['United States','Singapore','Switzerland','China','Australia'];
const money=c=>ccy[codes.indexOf(c)],label=c=>countries[codes.indexOf(c)], dash='—';
const fmt=(n,d=2,s=false)=>!Number.isFinite(n)?dash: (s&&n>0?'+':'')+n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}).replace('-','−');
const date=(t,year=false)=>t?new Date(t.slice(0,10)+(t.length==7?'-01':'')+'T00:00Z').toLocaleDateString('en-GB',{month:'short',day:t.length>7?'numeric':undefined,year:year?'2-digit':undefined,timeZone:'UTC'}):dash;
const names={gdp:'Real GDP · YoY',cpi:'Headline CPI',core:'Core CPI',pce:'PCE prices',corepce:'Core PCE',emp:'Employment rate',unemp:'Unemployment',jobs:'Net jobs · k',policy:'Policy rate',on:'Overnight',lpr1:'1Y LPR',lpr5:'5Y LPR',reserves:'Reserve assets'};
const rename={US:{policy:'Fed midpoint',on:'SOFR',jobs:'Payrolls · k MoM'},CH:{policy:'SNB policy',on:'SARON',core:'Core CPI 1',jobs:'Employment · k QoQ'},SG:{policy:'MAS S$NEER',core:'MAS core',on:'SORA',emp:'Resident emp. % · yr',jobs:'Employment · k QoQ'},CN:{policy:'PBoC 7D repo',unemp:'Urban jobless',on:'O/N reverse repo'},AU:{policy:'RBA cash target',on:'Overnight cash',core:'Trimmed mean',jobs:'Employment · k MoM'}};
const keyName=(c,k)=>rename[c][k]||names[k];
const explain={gdp:'Real output compared with the same quarter a year ago. OECD series use adjusted data. Singapore uses chained 2015 dollars.',cpi:'Annual change in consumer prices. The Swiss price stability range is 0 to below 2%.',core:'Annual underlying inflation. The US and China exclude food and energy. MAS excludes accommodation and private transport. Swiss core 1 uses the month before quarter-end. Australia uses quarterly trimmed mean inflation.',pce:'Annual change in the US personal consumption expenditures price index, the Fed’s inflation target measure.',corepce:'Annual US PCE inflation excluding food and energy.',unemp:'Share of the labour force without work. China uses its surveyed urban rate. Switzerland uses the quarterly labour force survey.',emp:'Employment as a share of working-age population. Singapore covers residents aged 15 and older in June. China has no verified comparable observations here.',jobs:'Change in thousands. US nonfarm payrolls and Australian employment are monthly. Singapore and Switzerland show quarterly changes. China’s gross new urban jobs are not a net change.',policy:'A rise in a policy rate indicates tightening and a cut indicates easing. The US uses the target midpoint. Singapore manages the slope, centre and width of an exchange-rate band. MAS labels describe the last decision in each quarter.',on:'Overnight rates have different collateral and market conventions. The Chinese rate is an overnight central-bank operation. The Singapore rate is not a policy target.',lpr1:'One-year loan prime rate, a lending benchmark.',lpr5:'Over-five-year loan prime rate, a mortgage reference.',reserves:'Official reserve assets in billions of US dollars. Includes gold at market value in the IMF series.'};
const seq=['gdp','policy','lpr1','lpr5','on','cpi','core','pce','corepce','unemp','emp','jobs'];
try{
 const d=window.MACRO_SNAPSHOT||await fetch('data/global-macro.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()});
 const row=(c,k)=>d.countries[c][k], last=(c,k)=>row(c,k)?.v[0]?.[1], y=(c,t)=>d.curves[c].values[t], yd=(c,t)=>d.curves[c].dates?.[t]||d.curves[c].date;
 const val=(c,k,n)=>typeof n==='string'?n:fmt(n,k==='jobs'||k==='reserves'?1:k==='on'&&c==='SG'?4:k==='policy'&&c==='US'?3:2,k==='jobs');
 const title=(id,name,hint)=>`<div class="stitle"><h2><span>${id}</span> ${name}</h2><small>${hint}</small></div>`;
 const style=(c,k,p,prev)=>{
   if(!p||!prev||p[0]===prev[0]||p[1]===prev[1])return ['',''];
   const a=p[1],b=prev[1];if(!Number.isFinite(a)||!Number.isFinite(b))return ['',''];
   if(['policy','lpr1','lpr5'].includes(k))return ['move',a>b?'↑':'↓'];
   if(k==='on')return ['',''];
   let better=a-b;
   if(k==='unemp')better=-better;
   if(['cpi','core','pce','corepce'].includes(k)){
     if(!['US','CH','AU'].includes(c))return ['',''];
     const distance=x=>c==='AU'?Math.max(0,2-x,x-3):c==='CH'?Math.max(0,-x,x-2):Math.abs(x-2);
     better=distance(b)-distance(a);
   }
   return [better>0?'up':better<0?'down':'',''];
 };
 function country(c){
   return `<section class="nation ${c}"><div class="country"><h3>${label(c)} <b>${money(c)}</b></h3><small>${c==='SG'?'Exchange-rate band':c==='CN'?'Last verified seven-day operation':c==='US'?'Fed target midpoint':c==='CH'?'Quarterly labour survey':'RBA cash target'}</small></div><div class="scroll" tabindex="0"><table class="history"><thead><tr><th scope="col">Measure</th><th>Latest</th><th>As of</th>${d.quarters.map(t=>`<th>${date(t,true)}</th>`).join('')}</tr></thead><tbody>${seq.filter(k=>row(c,k)).map(k=>{
     const values=row(c,k).v;
     return `<tr><th scope="row"><button class="measure" data-country="${c}" data-key="${k}">${keyName(c,k)}</button></th>${values.map((p,i)=>{
       const [cls,arrow]=style(c,k,p,values.slice(i+1).find(v=>v&&p&&v[0]<p[0]));
       return `<td class="${cls}${!i?' latest':''}" title="${p?p[0]:'Unverified'}${arrow==='↑'?' · tightening':arrow?' · easing':''}">${arrow}${p?val(c,k,p[1]):dash}</td>`+(i?'':`<td class="asof">${p?date(p[0],p[0].slice(0,4)!==d.checked.slice(0,4)):dash}</td>`);
     }).join('')}</tr>`;
   }).join('')}</tbody></table></div></section>`;
 }
 const fx=(b,q,h)=>100*(d.fx[0][q+1]/d.fx[0][b+1]*d.fx[h][b+1]/d.fx[h][q+1]-1);
 const maps=d.fx.slice(1).map((r,i)=>`<section class="matrix"><div><h3>${(i+1)*3} months</h3><small>${date(r[0],true)} – ${date(d.fx[0][0],true)}</small></div><table><thead><tr><th>↓ / →</th>${ccy.map(m=>`<th>${m}</th>`).join('')}</tr></thead><tbody>${ccy.map((m,b)=>`<tr><th scope="row">${m}</th>${ccy.map((n,q)=>{
   const v=fx(b,q,i+1);return b===q?'<td class="diag">—</td>':`<td class="${v>0?'gain':'loss'}" style="--heat:${Math.min(82,9+Math.abs(v)*5)}%" title="${m}/${n} ${fmt(v,2,true)}%">${fmt(v,2,true)}</td>`;
 }).join('')}</tr>`).join('')}</tbody></table></section>`).join('');
 const ranking=codes.filter(c=>Number.isFinite(y(c,'10Y'))).sort((a,b)=>y(b,'10Y')-y(a,'10Y'));
 const head=()=>`<thead><tr><th>Measure</th>${codes.map(c=>`<th class="${c}">${c}</th>`).join('')}</tr></thead>`;
 const line=(l,fn,cl='')=>`<tr class="${cl}"><th scope="row">${l}</th>${codes.map(c=>`<td>${fn(c)}</td>`).join('')}</tr>`;
 const curve=['1M','3M','6M','1Y','2Y','5Y','10Y','20Y','30Y'].map(t=>line(t,c=>fmt(y(c,t))+(d.curves[c].dates?.[t]?'*':''),t==='10Y'?'highlight':'')).join('');
 const spread=c=>yd(c,'10Y')===yd(c,'2Y')?fmt((y(c,'10Y')-y(c,'2Y'))*100,0,true):dash;
 const diff=c=>fmt((last(c,'on')-last('CH','on'))*100,0,true);
 const real=c=>c==='SG'||c==='CN'?dash:fmt(last(c,'policy')-last(c,c==='US'?'pce':'cpi'),2,true);
 const strength=ccy.map((m,b)=>[m,ccy.reduce((s,n,q)=>s+fx(b,q,1),0)/4]).sort((a,b)=>b[1]-a[1])[0];
 const asof=new URLSearchParams(location.search).get('edition');
 const edition=asof&&/^\d{4}-\d\d-\d\d (09|13|19):00$/.test(asof)?asof+' SGT · ':'';
 $('checked').textContent=edition+'Data checked '+date(d.checked,true);
 $('content').innerHTML=`<div class="layout">
 <article id="fund">${title('01','Economic fundamentals','% unless noted · inflation YoY')}
 <div class="guide">Latest + six quarter-ends <span class="up">Improving</span> <span class="down">Weakening</span> <span class="move">↑ Tighter &nbsp; ↓ Easier</span></div>
 ${codes.map(country).join('')}
 <p class="caption">Latest can match a quarter-end. Swiss core CPI uses the prior month. Select a measure for exact dates.</p></article>
 <div class="right"><article id="fx">${title('02','Currency strength','ECB reference rates · change in %')}
 <p class="insight"><strong>${strength[0]}</strong> led over three months, averaging ${fmt(strength[1],2,true)}% against the other four currencies.</p>
 <div class="maps">${maps}</div>
 <p class="caption">Read across a row. CHF against SGD shows how the SGD value of one franc changed. <b class="gain">Blue is a gain</b> and <b class="loss">orange is a loss</b>. Reference rates are indicative.</p></article>
 <article id="rates">${title('03','Government yields','Annual % · spread in basis points')}
 <div class="splits"><div><table class="curve">${head()}<tbody>${line('As of',c=>date(d.curves[c].date),'muted')}${line('O/N¹',c=>fmt(last(c,'on')))}${curve}${line('10Y − 2Y',spread,'highlight')}</tbody></table></div>
 <div class="bars"><h3>10-year yield</h3>${ranking.map(c=>`<div class="bar ${c}"><b>${c}</b><i><em style="width:${Math.max(0,100*y(c,'10Y')/y(ranking[0],'10Y'))}%"></em></i><strong>${fmt(y(c,'10Y'))}%</strong></div>`).join('')}
 <p>${ranking[0]} yields ${fmt((y(ranking[0],'10Y')-y(ranking.at(-1),'10Y'))*100,0)} bp more than ${ranking.at(-1)} before FX and financing costs.</p></div></div>
 <p class="caption">¹ Overnight rates use the dates on the left. * Swiss 10Y is ${date(yd('CH','10Y'))}. Spreads require matching dates. US Treasury, MAS, SNB, ChinaBond and indicative Australian quotes use different methods.</p></article>
 <article id="context">${title('04','Financing and policy','Overnight rate minus SARON')}
 <div class="diffs">${['US','SG'].map(c=>`<div><b>${money(c)} − CHF</b> <strong>${diff(c)} bp</strong></div>`).join('')}<small>Latest fixings, before lending margins</small></div>
 <table class="extra">${head()}<tbody>${line('Real policy, %',real)}${line('Reserves, US$bn',c=>fmt(last(c,'reserves'),1))}${line('Reserve date',c=>date(row(c,'reserves').v[0]?.[0]),'muted')}${line('PMI, mfg / services',c=>d.extras[c].pmi.map(n=>fmt(n,1)).join(' / '))}${line('Next meeting',c=>{let t=d.extras[c].meeting;return t&&t>=d.checked?date(t,true):dash})}</tbody></table>
 <p class="caption">Real policy subtracts headline inflation (US PCE). Singapore targets the exchange rate. China’s repo observation predates CPI. PMI above 50 suggests expansion. Meeting dates show the first day.</p></article></div></div>`;
 $('foot').innerHTML=`<a href="https://notwins.github.io/market-intelligence-hub/global-macro.html">Market Intel / Global Macro</a><span>OECD, BIS, BLS, BEA, SingStat, NBS, IMF, central banks, ISM and ECB · PMI ${date(d.extras.US.period,true)} · ${dash} unavailable</span><span>Checks Mon & Thu · SGT</span>`;
 const links=refs=>[...new Set(refs.map(k=>d.sources[k]))].filter(u=>u?.startsWith('https://')).map(u=>`<li><a target="_blank" rel="noopener noreferrer" href="${encodeURI(decodeURI(u)).replace(/"/g,'%22')}">${new URL(u).hostname.replace(/^www\./,'')} / ${new URL(u).pathname.split('/').filter(Boolean).at(-1)||'Home'}</a></li>`).join('');
 const show=(heading,content)=>{$('note-content').innerHTML=`<h2 id="note-title">${heading}</h2>${content}`;$('notes').showModal();$('notes').scrollTop=0};
 $('content').addEventListener('click',e=>{let b=e.target.closest('.measure');if(!b)return;let {country:c,key:k}=b.dataset,series=row(c,k);show(`${label(c)} · ${keyName(c,k)}`,`<p>${explain[k]}</p><table>${series.v.map((p,i)=>`<tr><th>${i?date(d.quarters[i-1],true):'Latest'}</th><td>${p?.[0]||dash}</td><td>${p?val(c,k,p[1]):dash}</td></tr>`).join('')}</table><h3>Release sources</h3><ul>${links(series.ref)}</ul>`)});
 $('sources').onclick=()=>show('Sources and methods',`<p>Checked ${d.checked}. Each table uses the latest verified observation and six quarter-end snapshots. Current data may be revised. Select any indicator to inspect its individual dates.</p>
 <p>Green means faster growth, higher employment, lower joblessness or inflation closer to the comparison range. Red means the reverse. US inflation uses a 2% reference, Australia 2–3% and Switzerland 0–2%. These are guides for underlying measures. Singapore and China inflation stay neutral. Policy arrows compare adjacent observations.</p>
 <h3>Exchange rates</h3><p>Divide the quote currency per euro by the base currency per euro on both dates, then compute percentage change. Use the preceding ECB business day when necessary. The leader uses the arithmetic mean against four peers.</p><ul>${links(['fx'])}</ul>
 <h3>Yields and financing</h3><p>1 bp equals 0.01 percentage point. Overnight fixings need not have the same date or collateral. US, Singapore, Swiss and Chinese yields use published curves. Australia uses indicative market quotes dated ${d.curves.AU.date}. The RBA provides a separate official series. Yields are not currency-hedged returns.</p>
 <p>MAS SGS data accessed ${d.checked} under MAS dataset terms. MAS does not endorse this page. Singapore decisions are sourced from CNA reporting of MAS statements. China’s latest verified seven-day operation is distinct from its overnight repo.</p>
 ${codes.map(c=>`<h3>${label(c)}</h3><p>${d.extras[c].meeting||'Next meeting unverified'} · PMI ${date(d.extras[c].period,true)} · reserves include monetary gold where reported.</p><ul>${links([...d.curves[c].ref,...d.extras[c].ref,...row(c,'reserves').ref,...row(c,'policy').ref])}</ul>`).join('')}`);
 $('print').disabled=false;$('print').onclick=()=>window.print();document.documentElement.dataset.ready='true';
}catch(err){$('content').textContent='Data could not be loaded. Please reload the page.';console.error(err)}
})();
