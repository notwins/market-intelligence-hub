(function(root){'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const FX=['USD/SGD','CHF/SGD','AUD/SGD','EUR/SGD','GBP/SGD','NZD/SGD','CNY/SGD','HKD/SGD','JPY/SGD','MYR/SGD','USD/CHF','USD/JPY','SGD/JPY','SGD/MYR'];
function validate(d,frequency='daily'){if(d?.schemaVersion!==1||(frequency==='daily'?d.contractVersion!=='fred-daily/1.0.0':frequency!=='monthly'||!d.daily_dataset_id)||!Array.isArray(d.series)||!d.series.length)throw Error('Invalid daily feed');const ids=new Set();for(const s of d.series){if(ids.has(s.id)||!['fx','ust','tips'].includes(s.family)||s.frequency!==frequency||!Array.isArray(s.points)||!s.points.length)throw Error('Invalid series');ids.add(s.id);let last='';for(const p of s.points){if(!/^\d{4}-\d{2}-\d{2}$/.test(p[0])||p[0]<=last||!Number.isFinite(p[1])||(s.family==='fx'&&p[1]<=0))throw Error('Invalid dated value');last=p[0];}}return d;}
function selected(s,start,end){return s.points.filter(p=>p[0]>=start&&p[0]<=end);}
function csv(s,start,end,retrieved){
 // Weekly FX and yields are independent files. A missing source time stays blank.
 const stamp=(s.frequency==='weekly'?s.retrieved_at:retrieved)??'';
 return 'series,observation_date,value,unit,derived,retrieved_at\r\n'+selected(s,start,end).map(p=>
  [s.id,p[0],p[1],s.unit,!!s.derived,stamp].map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')
 ).join('\r\n')+'\r\n';
}
function weeklySource(label,data){
 const d=new Date(data.retrieved_at);
 const zone='Asia/Singapore';
 const when=data.retrieved_at&&Number.isFinite(+d)
  ? d.toLocaleDateString('en-GB',{timeZone:zone,day:'2-digit',month:'short',year:'2-digit'}).replaceAll(' ','-')+
    ' '+d.toLocaleTimeString('en-GB',{timeZone:zone,hourCycle:'h23'})+' SGT'
  : 'time unavailable';
 return [label,data.retrieval_route,'retrieved '+when].filter(Boolean).join(' · ');
}
const formatValue=(s,value)=>value.toLocaleString('en-US',{minimumFractionDigits:s.family==='fx'?4:2,maximumFractionDigits:s.family==='fx'?6:3})+(s.family==='fx'?'':'%');
// Use actual endpoints in the selected window. A relative exchange-rate
// move and a basis-point change in a yield have different meanings.
function rangeSummary(s,points){
 if(points.length<2)return '';
 const first=points[0][1],last=points.at(-1)[1],fx=s.family==='fx';
 const [base,quote]=s.id.split('/');
 if(fx&&[base,quote].includes('VES')){
  return 'Venezuelan bolívar denominations changed over time. Check the series notes before comparing levels.';
 }
 const delta=fx?(last/first-1)*100:(last-first)*100;
 const size=Math.abs(delta);
 const magnitude=size>0&&size<.005?size.toPrecision(2):size.toLocaleString('en-US',{maximumFractionDigits:2});
 const unit=fx?'%':Number(magnitude)===1?' basis point':' basis points';
 const change=first===last?'started and ended at '+formatValue(s,first):
  (last>first?'rose ':'fell ')+magnitude+unit+', from '+formatValue(s,first)+' to '+formatValue(s,last);
 const reading=fx?'A higher rate means one '+base+' buys more '+quote+'.':
  (s.family==='tips'?'The line shows the inflation-adjusted annual yield.':'The line shows the annual Treasury yield at this maturity.');
 return s.id+' '+change+'. '+reading;
}
function chartScale(s,lo,hi){
 const curves=typeof module!=='undefined'&&module.exports?require('./ust-curves.js'):root.USTCurves;
 const flat=lo===hi;
 const edge=flat?Math.max(Math.abs(lo)*.02,s.family==='fx'?Number.EPSILON:.02):0;
 const low=lo-edge,high=hi+edge;
 // Reuse the curve view's tick spacing. Keep nonnegative series above zero.
 if(curves?.niceScale)return curves.niceScale(low,high,5,.035);
 const min=low>=0?Math.max(0,low-(high-low)*.05):low-(high-low)*.05;
 const max=high+(high-low)*.05,step=(max-min)/4;
 return {min,max,step,ticks:[0,1,2,3,4].map(i=>min+i*step)};
}
function chart(s,start,end,compact=false){
 const p=selected(s,start,end);
 if(p.length<2)return '<p>Choose a date range with at least two observations.</p>';
 const W=compact?390:1080,H=compact?250:300,L=compact?73:78,R=16,T=16,B=34;
 const vals=p.map(p=>p[1]),lo=Math.min(...vals),hi=Math.max(...vals);
 const {min,max,ticks,step}=chartScale(s,lo,hi);
 const first=Date.parse(p[0][0]),last=Date.parse(p.at(-1)[0]);
 const x=d=>(L+(Date.parse(d)-first)/(last-first)*(W-L-R)).toFixed(2);
 const y=v=>(H-B-(v-min)/(max-min)*(H-T-B)).toFixed(2);
 const missing=s.missing_periods||[];
 let gap=0,segments=[],part=[],previous='';
 for(const point of p){
  while(gap<missing.length&&missing[gap]<=previous)gap++;
  if(previous&&missing[gap]<point[0]){
   if(part.length)segments.push(part);
   part=[];
  }
  part.push(point);
  previous=point[0];
 }
 if(part.length)segments.push(part);
 const short=last-first<180*864e5;
 const count=compact?(short?1:3):Math.min(6,Math.max(1,Math.floor((last-first)/864e5)));
 const axis=Array.from({length:count+1},(_,i)=>{
  const tick=first+(last-first)*i/count;
  const date=new Date(tick).toISOString().slice(0,(last-first)>6*365*864e5?4:(last-first)>180*864e5?7:10);
  return `<text x="${L+(W-L-R)*i/count}" y="${H-9}" text-anchor="${!i?'start':i===count?'end':'middle'}">${date}</text>`;
 }).join('');
 return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="slider" tabindex="0" aria-label="${esc(s.id)} observations from ${esc(p[0][0])} to ${esc(p.at(-1)[0])}" aria-valuemin="0" aria-valuemax="${p.length-1}" aria-valuenow="${p.length-1}" aria-valuetext="${p.at(-1)[0]} · ${formatValue(s,p.at(-1)[1])}" data-left="${L}" data-right="${W-R}" data-low="${min}" data-high="${max}">
 <defs><linearGradient id="fred-area" x2="0" y2="1"><stop stop-color="#128574" stop-opacity=".20"/><stop offset="1" stop-color="#128574" stop-opacity=".02"/></linearGradient></defs>
 ${ticks.map(v=>{
  const digits=Math.max(s.family==='fx'?0:2,Math.min(8,-Math.floor(Math.log10(step))));
  const label=(digits>6&&v!==0?v.toExponential(2):v.toFixed(digits))+(s.family==='fx'?'':'%');
  return `<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="#dce6ea"/><text x="${L-8}" y="${+y(v)+4}" text-anchor="end">${label}</text>`;
 }).join('')}
 ${segments.map(a=>`<path d="M ${x(a[0][0])} ${H-B} L ${a.map(p=>x(p[0])+' '+y(p[1])).join(' L ')} L ${x(a.at(-1)[0])} ${H-B} Z" fill="url(#fred-area)"/><polyline points="${a.map(p=>x(p[0])+','+y(p[1])).join(' ')}" fill="none" stroke="#08766a" stroke-width="${compact?1.2:1.8}"/>`).join('')}
 ${axis}<line data-guide y1="${T}" y2="${H-B}" stroke="#315e58" stroke-dasharray="4 3" x1="${W-R}" x2="${W-R}"/>
 <circle data-dot cx="${W-R}" cy="${y(p.at(-1)[1])}" r="4" fill="#08766a" stroke="white" stroke-width="1.5"/></svg>`;
}
function inspect(svg,series,points){
 const dates=points.map(([d])=>Date.parse(d));
 const L=+svg.dataset.left,R=+svg.dataset.right,lo=+svg.dataset.low,hi=+svg.dataset.high;
 const dot=svg.querySelector('[data-dot]'),guide=svg.querySelector('[data-guide]');
 let index=points.length-1;
 function move(i){
  index=Math.max(0,Math.min(points.length-1,i));
  const [day,value]=points[index],label=day+' · '+formatValue(series,value);
  const x=L+(R-L)*(dates[index]-dates[0])/(dates.at(-1)-dates[0]);
  const bottom=+guide.getAttribute('y2'),top=+guide.getAttribute('y1');
  dot.setAttribute('cx',x);
  dot.setAttribute('cy',bottom-(bottom-top)*(value-lo)/(hi-lo));
  guide.setAttribute('x1',x);guide.setAttribute('x2',x);
  svg.setAttribute('aria-valuenow',index);svg.setAttribute('aria-valuetext',label);
  $('reading').textContent=label;
 }
 function pointer(event){
  const transform=svg.getScreenCTM();
  if(!transform)return;
  const x=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse()).x;
  const when=dates[0]+(dates.at(-1)-dates[0])*(x-L)/(R-L);
  let a=0,b=dates.length-1;
  while(a<b){const mid=(a+b)>>1;if(dates[mid]<when)a=mid+1;else b=mid;}
  move(a>0&&when-dates[a-1]<dates[a]-when?a-1:a);
 }
 svg.addEventListener('pointermove',pointer);
 svg.addEventListener('pointerdown',pointer);
 svg.addEventListener('keydown',event=>{
  const keys={Home:0,End:points.length-1,ArrowLeft:index-1,ArrowDown:index-1,ArrowRight:index+1,ArrowUp:index+1};
  if(Object.hasOwn(keys,event.key)){event.preventDefault();move(keys[event.key]);}
 });
}
function seriesHref(id,frequency){
 return 'fred-feed.html?series='+encodeURIComponent(id)+(['daily','monthly'].includes(frequency)?'&frequency='+frequency:'');
}
if(typeof module!=='undefined')module.exports={validate,selected,csv,chart,rangeSummary,chartScale,seriesHref};
if(!root.document)return;
const $=id=>document.getElementById(id);let data=null,requestId=0,rangeYears=0;
const initial=new URLSearchParams(root.location.search);
if(['daily','monthly'].includes(initial.get('frequency')))$('frequency').value=initial.get('frequency');
function rememberChart(){
 const url=new URL(root.location.href);
 if(!data||!['https:','http:'].includes(url.protocol))return;
 url.searchParams.set('series',$('series').value);
 if(data.frequency==='weekly')url.searchParams.delete('frequency');
 else url.searchParams.set('frequency',data.frequency);
 root.history.replaceState(root.history.state,'',url);
}
const compact=window.matchMedia('(max-width:600px)');
compact.addEventListener('change',()=>render());
function render(){
 if(!data)return;
 const s=data.series.find(s=>s.id===$('series').value);
 if(!s)return;
 const end=$('end').value||s.latest_observation,start=$('start').value||'1976-12-20';
 const points=selected(s,start,end),last=points.at(-1);
 const dateRange=points.length?points[0][0]+' to '+last[0]+' · '+points.length.toLocaleString('en-US')+' observations':'No observations in this range';
 const basis=(data.frequency==='monthly'?s.aggregation:s.basis).replace(/\.$/,'');
 $('history').innerHTML=`<div class="plot-title"><h2>${esc(s.id)} · ${esc(s.unit)}</h2><strong id="reading">${last?last[0]+' · '+formatValue(s,last[1]):'—'}</strong></div>
 <div class="ranges"><span class="fine">${dateRange}</span><div role="group" aria-label="Historical range">
 ${[1,5,10,20,0].map(n=>`<button type="button" data-years="${n}" aria-pressed="${rangeYears===n}">${n?n+'Y':'All'}</button>`).join('')}</div></div>
 ${chart(s,start,end,compact.matches)}
 ${points.length>1?'<p class="range-summary">'+esc(rangeSummary(s,points))+'</p>':''}
 <p class="fine">${s.derived?esc(s.formula)+' · ':''}${esc(basis)}. ${s.note?esc(s.note)+' ':''}${(s.source_urls||[s.source_url]).map(u=>`<a href="${esc(u)}">${esc(u.split('/').at(-1))} ↗</a>`).join(' · ')}</p>`;
 $('download').disabled=!points.length;
 const svg=$('history').querySelector('svg.chart');
 if(svg)inspect(svg,s,points);
}
function syncRange(){
 if(rangeYears===null||!data)return;
 const s=data.series.find(s=>s.id===$('series').value),years=rangeYears;
 if(!s)return;
 const date=new Date(s.latest_observation+'T00:00:00Z');
 date.setUTCFullYear(date.getUTCFullYear()-years);
 $('start').value=years?date.toISOString().slice(0,10):s.points[0][0];
 $('end').value=s.latest_observation;
}
$('history').addEventListener('click',e=>{
 const button=e.target.closest('[data-years]');
 if(!button)return;
 rangeYears=Number(button.dataset.years);
 syncRange();
 render();
 $('history').querySelector('[data-years="'+rangeYears+'"]')?.focus({preventScroll:true});
});
async function load(event){
 const id=++requestId;
 const button=$('reload');
 const frequency=$('frequency').value;
 button.disabled=true;
 try{
  let next,status;
  const coverage = (globalThis.MarketData?.request||fetch)('data/fed-history-coverage.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null);
  if(frequency==='weekly'){
   const parts=await Promise.all(['fx','yields'].map(family=>FredWeekly.load(family,event?.type==='click')));
   next={series:parts.flatMap(p=>p.series),frequency,
    delivery:weeklySource('Weekly FX',parts[0].data)+' · '+weeklySource('Weekly yields',parts[1].data)};
  }else{
   const read=async path=>{
    const response=await (globalThis.MarketData?.request||fetch)(path,{cache:'no-cache',signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error('Feed unavailable');
    return response.json();
   };
   const results=await Promise.all([read(frequency==='monthly'?'data/fed-monthly.json':'data/fred-daily.json'),read('data/fred-daily-status.json').catch(()=>null)]);
   if(frequency==='monthly'&&!results[0]?.daily_dataset_id)throw Error('Missing source history');
   next={...validate(results[0],frequency),frequency};
   status=results[1];
  }
  const health=await coverage;
  if(id!==requestId)return;
  $('delivery').textContent=next.delivery||(health
    ? (health.status==='failed'?'Latest check failed. Showing retained history. ':'')+
      (health.status==='official_fallback'?'FRED delivery unavailable. ':'')+
      'Downloaded from '+health.retrieval_route+' · Last successful check '+new Date(health.last_success).toLocaleString('en-SG',{timeZone:'Asia/Singapore'})+' SGT'
    : 'Check the coverage file for the latest retrieval status.');
  const choice=data?$('series').value:initial.get('series');
  data=next;
  const ids=new Set(data.series.map(s=>s.id));
  $('series').innerHTML=[...FX.filter(id=>ids.has(id)),...[...ids].filter(id=>!FX.includes(id))]
    .map(id=>`<option>${esc(id)}</option>`).join('');
  if(ids.has(choice))$('series').value=choice;
  syncRange();
  $('status').textContent=(status?.status==='failed'||health?.status==='failed'?'Latest provider request failed. Saved data is shown. ':'')+
    (frequency==='weekly'?'Friday-ending weeks. Dates show actual observations. ':frequency==='monthly'?'Completed monthly averages, labelled by the first of each month. ':'Daily observations. ')+
    'FX through '+data.series.find(s=>s.id==='USD/SGD').latest_observation+
    '. US yields through '+data.series.find(s=>s.id==='UST 10Y').latest_observation+'.';
  $('latest').innerHTML=data.series.map(s=>{
   const sources=s.source_url?[s.source_url]:s.source_urls;
   const value=s.points.at(-1)[1].toLocaleString('en-US',{maximumFractionDigits:s.family==='fx'?6:3});
   const definitions=sources.map(u=>`<a href="${esc(u)}">${esc(u.split('/').at(-1))}</a>`).join(' · ');
   const chartLink=`<a href="${esc(seriesHref(s.id,frequency))}" data-series="${esc(s.id)}">${esc(s.id)}</a>`;
   return `<tr><td>${chartLink}</td><td>${value}</td><td>${esc(s.points[0][0])}</td><td>${esc(s.latest_observation)}</td><td>${esc(s.unit)} · ${s.derived?esc(s.formula)+' · ':''}${definitions}</td></tr>`;
  }).join('');
  render();
  if(event?.type==='change')rememberChart();
 }catch{
  if(id!==requestId)return;
  if(data)$('frequency').value=data.frequency;
  $('status').textContent='Published feed could not be reloaded. '+(data?'The last loaded observations are shown.':'No observations are available.');
 }finally{
  if(id===requestId)button.disabled=false;
 }
}
$('frequency').addEventListener('change',load);
$('series').addEventListener('change',()=>{syncRange();render();rememberChart();});
$('latest').addEventListener('click',event=>{
 const link=event.target.closest('a[data-series]');
 if(!link||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
 event.preventDefault();
 $('series').value=link.dataset.series;
 rangeYears=0;
 syncRange();
 render();
 rememberChart();
 $('series').focus({preventScroll:true});
 $('series').scrollIntoView({block:'center'});
});
for(const id of ['start','end'])$(id).addEventListener('change',()=>{rangeYears=null;render();});
$('reload').addEventListener('click',load);$('download').addEventListener('click',()=>{const s=data?.series.find(s=>s.id===$('series').value);if(!s)return;const blob=new Blob([csv(s,$('start').value||'1976-12-20',$('end').value||s.latest_observation,data.retrieved_at)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=s.id.replace(/\W/g,'-')+'-'+data.frequency+'-history.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});load();
})(typeof window!=='undefined'?window:globalThis);
