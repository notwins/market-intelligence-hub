(async function(){
'use strict';
const $=id=>document.getElementById(id), codes=['US','SG','CH','CN','AU'], ccy=['USD','SGD','CHF','CNY','AUD'], countries=['United States','Singapore','Switzerland','China','Australia'];
const flags=['🇺🇸','🇸🇬','🇨🇭','🇨🇳','🇦🇺'];
const money=c=>ccy[codes.indexOf(c)],label=c=>countries[codes.indexOf(c)], dash='—';
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
// Calculation precision is untouched. Display only: trim trailing zeroes except fixed spot/yields;
// increase precision for nonzero values that would otherwise appear as zero.
const fmt=(n,d=2,sign=false,fixed=false)=>{
 if(!Number.isFinite(n))return dash;
 const a=Math.abs(n), prefix=n<0?'−':sign&&n>0?'+':'';
 let places=d;while(a>0&&a<.5*10**(-places)&&places<8)places++;
 if(a>0&&a<.5*10**(-places))return (n<0?'−':'')+'<0.00000001';
 return prefix+a.toLocaleString('en-US',{minimumFractionDigits:fixed?places:0,maximumFractionDigits:places});
};
const exact=n=>typeof n==='string'?esc(n):Number.isFinite(n)?String(n).replace('-', '−'):dash;
const date=(t,year=false)=>t?new Date(t.slice(0,10)+(t.length==7?'-01':'')+'T00:00Z').toLocaleDateString('en-GB',{month:'short',day:t.length>7?'numeric':undefined,year:year?'2-digit':undefined,timeZone:'UTC'}):dash;
const names={gdp:'Real GDP · YoY',cpi:'Headline CPI',core:'Core CPI',pce:'PCE prices',corepce:'Core PCE',emp:'Employment rate',unemp:'Unemployment',jobs:'Net jobs · k',policy:'Policy rate',on:'Overnight',lpr1:'1Y LPR',lpr5:'5Y LPR',reserves:'Reserve assets'};
const rename={US:{policy:'Fed midpoint',on:'SOFR',jobs:'Payrolls · k MoM'},CH:{policy:'SNB policy',on:'SARON',core:'Core CPI 1',jobs:'Employment · k QoQ'},SG:{policy:'MAS S$NEER',core:'MAS core',on:'SORA',emp:'Resident emp. % · yr',jobs:'Employment · k QoQ'},CN:{policy:'PBoC 7D repo',unemp:'Urban jobless',on:'O/N reverse repo'},AU:{policy:'RBA cash target',on:'Overnight cash',core:'Trimmed mean',jobs:'Employment · k MoM'}};
const keyName=(c,k)=>rename[c][k]||names[k];
const explain={gdp:'Real output compared with the same quarter a year ago. OECD series use adjusted data. Singapore uses chained 2015 dollars.',cpi:'Annual change in consumer prices. The Swiss price stability range is 0 to below 2%.',core:'Annual underlying inflation. The US and China exclude food and energy. MAS excludes accommodation and private transport. Swiss core 1 uses the month before quarter-end. Australia uses quarterly trimmed mean inflation.',pce:'Annual change in the US personal consumption expenditures price index, the Fed’s inflation target measure.',corepce:'Annual US PCE inflation excluding food and energy.',unemp:'Share of the labour force without work. China uses its surveyed urban rate. Switzerland uses the quarterly labour force survey.',emp:'Employment as a share of working-age population. Singapore covers residents aged 15 and older in June. China has no verified comparable observations here.',jobs:'Change in thousands. US nonfarm payrolls and Australian employment are monthly. Singapore and Switzerland show quarterly changes. China’s gross new urban jobs are not a net change.',policy:'A rise in a policy rate indicates tightening and a cut indicates easing. The US uses the target midpoint. Singapore manages the slope, centre and width of an exchange-rate band. MAS labels describe the last decision in each quarter.',on:'Overnight rates have different collateral and market conventions. The Chinese rate is an overnight central-bank operation. The Singapore rate is not a policy target.',lpr1:'One-year loan prime rate, a lending benchmark.',lpr5:'Over-five-year loan prime rate, a mortgage reference.',reserves:'Official reserve assets in billions of US dollars. Includes gold at market value in the IMF series.'};
const seq=['gdp','policy','lpr1','lpr5','on','cpi','core','pce','corepce','unemp','emp','jobs'];
try{
 const d=window.MACRO_SNAPSHOT||await fetch('data/global-macro.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()});
 const root=document.documentElement;
 const row=(c,k)=>d.countries[c][k], last=(c,k)=>row(c,k)?.v[0]?.[1], obs=(c,k)=>row(c,k)?.v[0]?.[0], y=(c,t)=>d.curves[c].values[t], yd=(c,t)=>d.curves[c].dates?.[t]||d.curves[c].date;
 const policyKeys=['policy','lpr1','lpr5'], inflationKeys=['cpi','core','pce','corepce'];
 const defaultDigits=(c,k)=>k==='jobs'||k==='reserves'?1:k==='on'&&c==='SG'?4:k==='policy'&&c==='US'?3:2;
 const val=(c,k,n,places=defaultDigits(c,k))=>typeof n==='string'?esc(n):fmt(n,places,k==='jobs',k==='on'&&c==='SG');
 const title=(name,hint)=>`<div class="stitle"><h2>${name}</h2><small>${hint}</small></div>`;
 const prior=(values,i)=>values.slice(i+1).find(v=>v&&values[i]&&v[0]<values[i][0]);
 const distance=(c,x)=>c==='AU'?Math.max(0,2-x,x-3):c==='CH'?Math.max(0,-x,x-2):Math.abs(x-2);
 const improvement=(c,k,p,prev)=>{
   if(!p||!prev||p[0]===prev[0]||!Number.isFinite(p[1])||!Number.isFinite(prev[1]))return null;
   if(k==='on'||policyKeys.includes(k))return null;
   if(inflationKeys.includes(k))return ['US','CH','AU'].includes(c)?distance(c,prev[1])-distance(c,p[1]):null;
   return (p[1]-prev[1])*(k==='unemp'?-1:1);
 };
 function style(c,k,p,prev,scale){
   if(!p)return {cls:'missing',mark:'',meaning:'Unavailable'};
   const a=p[1],b=prev?.[1];
   if(c==='SG'&&k==='policy'){
     if(a==='Tighten'||a==='Ease')return {cls:'move',mark:a==='Tighten'?'↑':'↓',meaning:a==='Tighten'?'Tighter':'Easier'};
     return {cls:'flat',mark:'',meaning:'Hold'};
   }
   if(!prev||p[0]===prev[0]||a===b)return {cls:'flat',mark:'',meaning:prev?'Unchanged':'No earlier observation'};
   if(policyKeys.includes(k)&&Number.isFinite(a)&&Number.isFinite(b))return {cls:'move',mark:a>b?'↑':'↓',meaning:a>b?'Tighter':'Easier'};
   const v=improvement(c,k,p,prev);
   if(v===null||Math.abs(v)<1e-12)return {cls:'flat',mark:'',meaning:v===null?'No directional assessment':'Unchanged'};
   // Weight the movement relative to this indicator's own history.
   const level=Math.abs(v)/Math.max(scale,Math.abs(v)); 
   return {cls:(v>0?'up':'down')+' heat-'+(level>=.67?'high':level>=.34?'mid':'low'),mark:v>0?'▲':'▼',meaning:v>0?'Improving':'Weakening'};
 }
 const horizonClass=i=>i===0?'latest':'hist-col history-'+i+([1,4].includes(i)?' compact-keep':'');
 const periodName=i=>i===0?'Latest':`${i*3}M · ${date(d.quarters[i-1],true)}`;
 function country(c){
  return `<section class="nation ${c}"><div class="country"><h3><span aria-hidden="true" class="flag">${flags[codes.indexOf(c)]}</span> ${label(c)} <b>${money(c)}</b></h3><small>${c==='SG'?'Exchange-rate band':c==='CN'?'Last verified 7-day operation':c==='US'?'Fed target midpoint':c==='CH'?'Quarterly labour survey':'RBA cash target'}</small></div>
   <div class="scroll" tabindex="0" role="region" aria-label="${label(c)} historical data"><table class="history"><thead><tr><th scope="col">Measure</th><th scope="col">Latest</th><th scope="col" class="asof">As of</th>${d.quarters.map((t,i)=>`<th scope="col" class="${horizonClass(i+1)}"><span class="horizon">${(i+1)*3}M</span><span class="quarter">${date(t,true)}</span></th>`).join('')}</tr></thead><tbody>${seq.filter(k=>row(c,k)).map(k=>{
    const values=row(c,k).v;
    const scale=Math.max(0,...values.map((p,i)=>Math.abs(improvement(c,k,p,prior(values,i))||0)));
    let places=defaultDigits(c,k);
    while(places<8&&values.some((p,i)=>{const q=prior(values,i);return p&&q&&Number.isFinite(p[1])&&Number.isFinite(q[1])&&p[1]!==q[1]&&val(c,k,p[1],places)===val(c,k,q[1],places)}))places++;
    return `<tr><th scope="row"><button class="measure" data-country="${c}" data-key="${k}" title="View exact observations and sources">${keyName(c,k)}</button></th>${values.map((p,i)=>{
     const prev=prior(values,i), st=style(c,k,p,prev,scale);
     const shown=p?val(c,k,p[1],places):dash, info=p?`${p[0]} · exact ${exact(p[1])} · ${st.meaning}${prev?' · prior '+prev[0]+': '+exact(prev[1]):''}`:'Unverified';
     const mark=st.mark?`<span class="trend-mark" aria-hidden="true">${st.mark}</span><span class="sr-only">${st.meaning} </span>`:'';
     return `<td class="${horizonClass(i)} ${st.cls}" title="${esc(info)}"><button class="datum" data-country="${c}" data-key="${k}" data-index="${i}" aria-label="${esc(keyName(c,k)+' '+periodName(i)+' '+info)}">${mark}${shown}</button></td>`+(i?'':`<td class="asof">${p?date(p[0],p[0].slice(0,4)!==d.checked.slice(0,4)):dash}</td>`);
    }).join('')}</tr>`;
   }).join('')}</tbody></table></div></section>`;
 }
 // The source array stores currency units per EUR; one unit of base buys quote/base.
 const cross=(b,q,h)=>d.fx[h][q+1]/d.fx[h][b+1];
 const fx=(b,q,h)=>100*(cross(b,q,0)/cross(b,q,h)-1);
 const fxHeat=v=>Math.min(82,Math.abs(v)/15*82);
 const maps=d.fx.slice(1).map((r,i)=>`<section class="matrix"><div><h3>${(i+1)*3} months</h3><small class="return-label">${date(r[0],true)} – ${date(d.fx[0][0],true)}</small><small class="rate-label">As of ${date(r[0],true)} · quote per base</small></div><table aria-label="${(i+1)*3} month currency comparison"><thead><tr><th scope="col" class="axis"><span>Base ↓</span><span>Quote →</span></th>${ccy.map(m=>`<th scope="col">${m}</th>`).join('')}</tr></thead><tbody>${ccy.map((m,b)=>`<tr><th scope="row">${m}</th>${ccy.map((n,q)=>{
   if(b===q)return '<td class="diag">—</td>';
   const v=fx(b,q,i+1), cls=Math.abs(v)<1e-12?'flat':v>0?'gain':'loss', rv=fmt(Math.abs(v)<1e-12?0:v,2,true);
   return `<td class="${cls} fx-cell" style="--heat:${fxHeat(v)}%"><button class="fx-value" data-b="${b}" data-q="${q}" data-h="${i+1}" aria-label="${m}/${n}, ${(i+1)*3} months, ${rv}%, starting rate ${fmt(cross(b,q,i+1),4,false,true)}, latest ${fmt(cross(b,q,0),4,false,true)}"><span class="fx-return">${rv}</span><span class="fx-rate">${fmt(cross(b,q,i+1),4,false,true)}</span></button></td>`;
 }).join('')}</tr>`).join('')}</tbody></table></section>`).join('');
 const ranking=codes.filter(c=>Number.isFinite(y(c,'10Y'))).sort((a,b)=>y(b,'10Y')-y(a,'10Y'));
 const head=(yieldHead=false)=>`<thead><tr><th scope="col">Measure</th>${codes.map(c=>`<th scope="col" class="${c}">${c}${yieldHead&&c==='AU'?'†':''}</th>`).join('')}</tr></thead>`;
 const line=(l,fn,cl='')=>`<tr class="${cl}"><th scope="row">${l}</th>${codes.map(c=>`<td>${fn(c)}</td>`).join('')}</tr>`;
 const yieldButton=(c,t)=>{
  const n=t==='ON'?last(c,'on'):y(c,t), when=t==='ON'?obs(c,'on'):yd(c,t);
  if(!Number.isFinite(n))return dash;
  const text=fmt(n,2,false,true)+(t!=='ON'&&d.curves[c].dates?.[t]?'*':'');
  return `<button class="yield-value" data-c="${c}" data-t="${t}" title="${esc(when+' · exact '+n+'%'+(c==='AU'&&t!=='ON'?' · indicative':''))}">${text}</button>`;
 };
 const curve=['1M','3M','6M','1Y','2Y','5Y','10Y','20Y','30Y'].map(t=>line(t,c=>yieldButton(c,t),t==='10Y'?'highlight':'')).join('');
 const spread=c=>Number.isFinite(y(c,'10Y'))&&Number.isFinite(y(c,'2Y'))&&yd(c,'10Y')===yd(c,'2Y')?fmt((y(c,'10Y')-y(c,'2Y'))*100,0,true):dash;
 const diff=c=>Number.isFinite(last(c,'on'))&&Number.isFinite(last('CH','on'))?(last(c,'on')-last('CH','on'))*100:null;
 const real=c=>c==='SG'||c==='CN'?dash:fmt(last(c,'policy')-last(c,c==='US'?'pce':'cpi'),2,true);
 const strength=ccy.map((m,b)=>[m,ccy.reduce((s,n,q)=>s+fx(b,q,1),0)/4]).sort((a,b)=>b[1]-a[1])[0];
 const params=new URLSearchParams(location.search), asof=params.get('edition');
 const edition=asof&&/^\d{4}-\d\d-\d\d (09|13|19):00$/.test(asof)?asof+' SGT · ':'';
 $('checked').textContent=edition+'Data checked '+date(d.checked,true);
 $('content').innerHTML=`<div class="layout">
 <article id="fund">${title('Economic fundamentals','% unless noted · inflation YoY')}
 <div class="guide">Latest + six quarter-ends <span class="up">▲ Improving</span> <span class="down">▼ Weakening</span> <span class="move">↑ Tighter &nbsp; ↓ Easier</span><span class="flat">— Unavailable</span></div>
 <p class="swipe-hint">Swipe each full table sideways to view all six quarters.</p>
 ${codes.map(country).join('')}
 <p class="caption">Latest can match a quarter-end; 3–18M labels denote calendar quarter snapshots. Swiss core CPI uses the prior month. Tap figures for exact dates and values.</p></article>
 <div class="right"><article id="fx">${title('Currency strength','ECB reference cross rates')}
 <p class="insight"><strong>${strength[0]}</strong> led over three months, averaging ${fmt(strength[1],2,true)}% against the other four currencies.</p>
 <div class="fx-toolbar"><fieldset><legend>Currency view</legend><button type="button" id="fx-return" aria-pressed="true">Change (%)</button><button type="button" id="fx-rate" aria-pressed="false">FX rates</button></fieldset><small>Latest reference: ${date(d.fx[0][0],true)}</small></div>
 <div class="maps">${maps}</div>
 <div class="fx-scale"><span class="loss">−15% or less</span><span>−5%</span><span class="flat">0%</span><span>+5%</span><span class="gain">+15% or more</span></div>
 <p class="caption">Base = row, quote = column. CHF/SGD is SGD per franc. <b class="gain">Blue + gain</b>, <b class="loss">orange − loss</b>; scale shared by all periods. FX rates show starting crosses; tap for latest and calculation. Reference rates are indicative.</p></article>
 <article id="rates">${title('Government yields','Annual % · spread in basis points')}
 <div class="splits"><div><table class="curve">${head(true)}<tbody>${line('As of',c=>date(d.curves[c].date),'muted')}${line('O/N¹',c=>yieldButton(c,'ON'))}${curve}${line('10Y − 2Y',spread,'highlight')}</tbody></table></div>
 <div class="bars"><h3>10-year yield</h3>${ranking.map(c=>`<div class="bar ${c}"><b>${c}${c==='AU'?'†':''}</b><i><em style="width:${Math.max(0,100*y(c,'10Y')/y(ranking[0],'10Y'))}%"></em></i><strong>${fmt(y(c,'10Y'),2,false,true)}%</strong></div>`).join('')}
 <p>${ranking[0]} yields ${fmt((y(ranking[0],'10Y')-y(ranking.at(-1),'10Y'))*100,0)} bp more than ${ranking.at(-1)} before FX and financing costs.</p></div></div>
 <p class="caption">¹ Overnight fixings have their own dates (tap). * Swiss 10Y: ${date(yd('CH','10Y'))}. † AU indicative. Other curves: US Treasury, MAS, SNB, ChinaBond. Spreads require matching dates; methodologies differ.</p></article>
 <article id="context">${title('Financing and policy','Overnight rate minus SARON')}
 <div class="diffs">${['US','SG'].map(c=>`<div title="${esc(money(c)+' '+obs(c,'on')+' vs CHF '+obs('CH','on'))}"><b>${money(c)} − CHF</b> <strong>${fmt(diff(c),0,true)} bp</strong><small class="fixing-dates">${date(obs(c,'on'))} / ${date(obs('CH','on'))}</small></div>`).join('')}<small>Latest fixings, before lending margins</small></div>
 <table class="extra">${head()}<tbody>${line('Real policy, %',real)}${line('Reserves, US$bn',c=>fmt(last(c,'reserves'),1))}${line('Reserve date',c=>date(obs(c,'reserves')),'muted')}${line('PMI, mfg / services',c=>d.extras[c].pmi.map(n=>fmt(n,1)).join(' / '))}${line('Next meeting',c=>{let t=d.extras[c].meeting;return t&&t>=d.checked?date(t,true):dash})}</tbody></table>
 <p class="caption">Real policy subtracts latest headline inflation (US PCE). Fixing and CPI dates may differ. Singapore targets an exchange rate. China repo predates CPI. PMI above 50 suggests expansion; meetings show first day.</p></article></div></div>`;
 $('foot').innerHTML=`<a href="https://notwins.github.io/market-intelligence-hub/global-macro.html">Market Intel / Global Macro</a><span>OECD, BIS, BLS, BEA, SingStat, NBS, IMF, central banks, ISM, ECB · PMI ${date(d.extras.US.period,true)} · ${dash} unavailable</span><span>Checks Mon & Thu · SGT</span>`;
 const links=refs=>[...new Set(refs.map(k=>d.sources[k]))].filter(u=>u?.startsWith('https://')).map(u=>`<li><a target="_blank" rel="noopener noreferrer" href="${esc(u)}">${esc(new URL(u).hostname.replace(/^www\./,'')+' / '+(new URL(u).pathname.split('/').filter(Boolean).at(-1)||'Home'))}</a></li>`).join('');
 let opener=null;
 const show=(heading,content,from)=>{opener=from||document.activeElement;$('note-content').innerHTML=`<h2 id="note-title">${esc(heading)}</h2>${content}`;$('notes').showModal();$('notes').scrollTop=0};
 $('notes').addEventListener('close',()=>{opener?.focus?.();opener=null});
 function measure(c,k,index,from){
   const series=row(c,k);
   show(`${label(c)} · ${keyName(c,k)}`,`<p>${explain[k]}</p><table><thead><tr><th>Snapshot</th><th>Observed</th><th>Exact source value</th></tr></thead><tbody>${series.v.map((p,i)=>`<tr class="${i===index?'selected-detail':''}"><th scope="row">${periodName(i)}</th><td>${p?.[0]||dash}</td><td>${p?exact(p[1]):dash}</td></tr>`).join('')}</tbody></table><h3>Release sources</h3><ul>${links(series.ref)}</ul>`,from);
 }
 function fxDetail(b,q,h,from){
  const start=cross(b,q,h), end=cross(b,q,0), ret=fx(b,q,h);
  show(`${ccy[b]}/${ccy[q]} · ${h*3} months`,`<p>One ${ccy[b]} (base) buys ${ccy[q]} (quote). Reference rates are not executable quotes.</p><table><tbody><tr><th>Start · ${d.fx[h][0]}</th><td>${fmt(start,4,false,true)}</td></tr><tr><th>Latest · ${d.fx[0][0]}</th><td>${fmt(end,4,false,true)}</td></tr><tr><th>Change</th><td>${fmt(ret,2,true)}%</td></tr></tbody></table><p class="formula">Exact calculated cross: ${exact(start)} → ${exact(end)}<br>Change = (latest ÷ start − 1) × 100; calculated before display rounding.</p><h3>Source</h3><ul>${links(['fx'])}</ul>`,from);
 }
 $('content').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.matches('.measure,.datum'))return measure(b.dataset.country,b.dataset.key,b.dataset.index===undefined?0:Number(b.dataset.index),b);
  if(b.matches('.fx-value'))return fxDetail(Number(b.dataset.b),Number(b.dataset.q),Number(b.dataset.h),b);
  if(b.matches('.yield-value')){
   const {c,t}=b.dataset,overnight=t==='ON',n=overnight?last(c,'on'):y(c,t),when=overnight?obs(c,'on'):yd(c,t),refs=overnight?row(c,'on').ref:d.curves[c].ref;
   show(`${label(c)} · ${overnight?keyName(c,'on'):t+' government yield'}`,`<p>Observation: <b>${esc(when)} · ${exact(n)}%</b></p><p>${overnight?'Overnight benchmark; collateral and fixing conventions differ.':c==='AU'?'Indicative market quote; not an official RBA curve.':'Published government curve. Definitions may vary between countries.'} Not a guaranteed or hedged return.</p><h3>Sources</h3><ul>${links(refs)}</ul>`,b);
  }
 });
 $('sources').onclick=()=>show('Sources and methods',`<p>Checked ${d.checked}. Latest verified observation plus six calendar quarter-end snapshots. Select any indicator or yield for its source and exact date.</p>
 <p>Green ▲ means improving; red ▼ means weakening relative to the preceding distinct observation, not an absolute level. US inflation uses a 2% reference (the Fed targets PCE, not CPI), Australia 2–3% and Switzerland 0–2% as guides. Singapore and China inflation remain neutral. Blue policy arrows show direction, not good/bad. Font weight shows relative movement within that indicator. Exact source values remain unchanged.</p>
 <h3>Exchange rates</h3><p>Divide quote currency per euro by base currency per euro on both dates, then compute percentage change. Use the preceding ECB business day when necessary. The leader is the arithmetic mean against four peers. Display rates rounded to four decimals, yields to two, other numbers trim redundant zeroes. Nonzero small changes retain sufficient precision.</p><ul>${links(['fx'])}</ul>
 <h3>Yields and financing</h3><p>1 bp equals 0.01 percentage point. Overnight fixings need not have the same date or collateral. US, Singapore, Swiss and Chinese yields use published curves. Australia uses indicative market quotes dated ${d.curves.AU.date}; RBA provides a separate official series. Yields are not currency-hedged returns.</p>
 <p>MAS SGS data accessed ${d.checked} under MAS dataset terms. MAS does not endorse this page. Singapore decisions are sourced from CNA reporting of MAS statements. China’s latest verified seven-day operation is distinct from its overnight repo.</p>
 ${codes.map(c=>`<h3>${label(c)}</h3><p>${d.extras[c].meeting||'Next meeting unverified'} · PMI ${date(d.extras[c].period,true)} · reserves include monetary gold where reported.</p><ul>${links([...d.curves[c].ref,...d.extras[c].ref,...row(c,'reserves').ref,...row(c,'policy').ref])}</ul>`).join('')}`,$('sources'));
 // On narrow screens default to compact but preserve the full history and print view.
 const pref=(k,fallback)=>{try{return localStorage.getItem('global-macro-'+k)||fallback}catch{return fallback}};
 const save=(k,v)=>{try{localStorage.setItem('global-macro-'+k,v)}catch{}};
 const setHistory=(v,remember=false)=>{root.dataset.history=v;$('full').setAttribute('aria-pressed',String(v==='full'));$('compact').setAttribute('aria-pressed',String(v==='compact'));if(remember)save('history',v)};
 const setFont=(v,remember=false)=>{if(!['small','normal','large'].includes(v))v='normal';root.dataset.font=v;$('font-size').value=v;if(remember)save('font',v)};
 const setFx=(v,remember=false)=>{root.dataset.fx=v;$('fx-return').setAttribute('aria-pressed',String(v==='return'));$('fx-rate').setAttribute('aria-pressed',String(v==='rate'));if(remember)save('fx',v)};
 const adaptive=()=>matchMedia('(max-width:760px)').matches?'compact':'full';
 const saved=pref('history','auto');
 setHistory(['compact','full'].includes(saved)?saved:adaptive());
 matchMedia('(max-width:760px)').addEventListener('change',()=>{if(pref('history','auto')==='auto')setHistory(adaptive())});
 setFont(pref('font','normal'));setFx(pref('fx','return')==='rate'?'rate':'return');
 $('full').onclick=()=>setHistory('full',true);$('compact').onclick=()=>setHistory('compact',true);
 $('font-size').onchange=e=>setFont(e.target.value,true);$('fx-return').onclick=()=>setFx('return',true);$('fx-rate').onclick=()=>setFx('rate',true);
 root.dataset.print=params.get('print')==='gray'?'gray':'colour';
 function print(mode){root.dataset.print=mode;window.print()}
 $('print').disabled=false;$('print').onclick=()=>print('colour');
 $('print-gray').disabled=false;$('print-gray').onclick=()=>print('gray');
 root.dataset.ready='true';
}catch(err){$('content').textContent='Data could not be loaded. Please reload the page.';console.error(err)}
})();
