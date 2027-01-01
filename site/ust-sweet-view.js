/* View for the Market Intel UST calculator. Source observations stay immutable. */
(async function () {
'use strict';
const $=id=>document.getElementById(id), set=(id,text)=>$(id).textContent=text;
const num=Number.isFinite, fmt=(n,p=2)=>num(n)?n.toLocaleString('en-US',{maximumFractionDigits:p}):'—';
const pct=(n,p=2)=>num(n)?fmt(n,p)+'%':'—', usd=n=>num(n)?(n<0?'−':'')+'$'+fmt(Math.abs(n),0):'—';
const date=d=>d?new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'—';
const name=b=>pct(b.coupon,3)+' · '+date(b.maturity);
const months=['Latest','1M','3M','6M','9M','12M'], tenors=['1Y','2Y','3Y','5Y','7Y','10Y','20Y','30Y'];
const code={W:'WSJ ask',F:'FedInvest BUY'};
const stats=items=>'<div class="stats">'+items.map(([label,v,cls=''])=>'<span>'+label+'<b class="'+cls+'">'+v+'</b></span>').join('')+'</div>';
function tabs(id,key,fn){
 $(id).onclick=e=>{const x=e.target.closest('button'); if(!x)return;
  for(const b of $(id).children)b.setAttribute('aria-pressed',b===x);
  fn(x.dataset[key]);
 };
}
$('print').onclick=()=>window.print();
try{
 const {rows,asof,settle,curves,arDate,picks,checkedSGT,pdfSHA256,historyStatus}=await window.USTScreen.load();
 if(!rows.length)throw Error('No matching bonds');
 const bonds=new Map(rows.map(r=>[r.isin,r])), overrides=new Map(), key=id=>'MI.ustAR.'+id;
 for(const r of rows)try{const v=localStorage.getItem(key(r.isin));if(v!==null&&v!==''&&+v>=0&&+v<=100)overrides.set(r.isin,+v)}catch{}
 const ar=r=>overrides.get(r.isin)??r.ar, arLabel=r=>pct(ar(r))+(overrides.has(r.isin)?'*':r.derived?'^':'');
 const asks=rows.filter(r=>r.source==='W'&&r.date===asof&&num(r.yield)).sort((a,b)=>b.yield-a.yield||a.dur-b.dur||a.years-b.years);
 const best=asks[0], early=bonds.get(picks.earlier), peers=rows.filter(b=>b.maturity.startsWith('2043-'));
 const localDay=new Date(Date.now()+28800000).toISOString().slice(0,10);
 const previous=new Date(Date.now()+28800000-86400000).toISOString().slice(0,10);
 const checked=checkedSGT.slice(0,10), stale=checked<localDay, carried=asof<previous;
 $('download').href='data/ust-sweet-spot.pdf?v='+pdfSHA256.slice(0,16);
 $('download').download='UST-Sweet-Spot-'+asof+'.pdf';
 $('fresh').textContent=(stale?'Awaiting daily check · ':carried?'Prior US close · ':'')+
   'Checked '+date(checked)+' at '+checkedSGT.slice(11,16)+' SGT · Daily from 07:00'+
   (historyStatus.status==='complete'?'':' · Partial history');
 if(stale||carried)$('fresh').classList.add('risk');
 let highlight=false,printView=false,active,pick,mode='now',sort='years',desc=false,range=0,start=0;
 $('content').hidden=false;
 $('stamp').innerHTML='<b>US market · '+date(asof)+'</b> Indicative snapshot · Refresh the dealer offer before trading';
 set('count',rows.length+' issues  /  '+asks.length+' same-date asks');
 set('key','W = Market Intel / WSJ indicative ask. F = TreasuryDirect FedInvest BUY reference treated as clean, with same-day implied yield. Past views compare F with F. Pre-issue and unavailable cells stay blank. Only W enters the shortlist.');
 set('arKey','AR = advance rate. Market Intel fixed ARs have '+(arDate?'a file date of '+date(arDate):'no verified effective date')+'. ^ averages two observed rates for nearby maturities and coupons. The file date does not confirm the effective date. Confirm current lending terms separately.');
 set('sourceText','Market Intel WSJ quoted offer yields drive the shortlist. Screenshot unavailable for daily offers and reference data. Open the sources below to verify the date and basis. Other observed prices use calculated yields. The default settlement is '+date(settle)+', an estimated next business day. Check holidays and change the date in the simulator.');
 $('links').innerHTML='<a href="v4.html">Market Intel</a> · <a href="https://www.wsj.com/market-data/bonds/treasuries">WSJ Treasuries</a> · <a href="https://www.treasurydirect.gov/GA-FI/FedInvest/selectSecurityPriceDate.htm">TreasuryDirect FedInvest</a> · <a href="https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve">US Treasury par curve</a> · <a href="https://fred.stlouisfed.org/series/DGS20">FRED DGS20</a> · <a href="data/ust-sweet-spot.json">Calculation inputs</a>';
 $('choose').replaceChildren(...rows.map(r=>new Option(name(r)+' · '+r.isin,r.isin)));
 function rank(){
  const tol=+$('tolerance').value;
  set('bps',tol+' bp');
  if(!best){
   set('summary','No same-date WSJ offers. The table contains references only.');
   set('rankRule','Request dealer offers before comparing yields.');return;
  }
  pick=asks.filter(r=>(best.yield-r.yield)*100<=tol+1e-8).sort((a,b)=>a.dur-b.dur||b.yield-a.yield||a.years-b.years)[0];
  if(tol===3 && pick.isin!==picks.primary)throw Error('Daily ranking mismatch.');
  const gapText=(a,b)=>{const diff=100*(a.yield-b.yield);return Math.abs(diff)<.0001?'Same YTM as':fmt(Math.abs(diff),1)+' bp '+(diff>0?'above':'below')};
  $('earlier').innerHTML='<p class="eyebrow">Earlier maturity · Highest YTM up to 17Y</p>'+(early?
    '<h3>'+name(early)+'</h3><span class="note">'+early.isin+' · '+fmt(early.years,1)+' years left · AR '+arLabel(early)+'</span>'+
    stats([['Ask YTM',pct(early.yield,3),'rate'],['Clean ask',fmt(early.price,3)],['Mod. duration',fmt(early.dur)+'Y']])+
    '<span class="note">'+(early===pick?'Also the first quote.':gapText(early,pick)+' the first quote.')+' A 50 bp rise costs about '+usd(-early.dirty*10*early.shock)+' per $100K face.</span><button id="earlyTest">Simulate earlier bond →</button>':'No qualifying asks.');
  if(early)$('earlyTest').onclick=()=>select(early,true);
  $('peers').innerHTML='<p class="eyebrow">2043 watch · Same-date offers</p>'+peers.map(b=>'<button data-bond="'+b.isin+'" class="'+(b===early?'early':'')+'"><span>'+pct(b.coupon,3)+' · '+date(b.maturity).slice(3)+'<small>'+b.isin+'</small></span><span>'+fmt(b.price,3)+'<small>Clean ask</small></span><span>'+pct(b.yield,3)+'<small>Ask YTM</small></span></button>').join('')+
    '<p class="note">'+(peers.length===2?'November · '+gapText(peers[1],peers[0])+' August. Current yield is '+pct(peers[1].cur)+' vs '+pct(peers[0].cur)+'. Compare both dealer offers.':peers.length?'Tap to compare the available issue.':'No eligible 2043 issues.')+'</p>';
  $('peers').onclick=e=>{const b=e.target.closest('[data-bond]');if(b)select(bonds.get(b.dataset.bond),true)};
  const gap=100*(best.yield-pick.yield);
  $('summary').innerHTML='<p class="eyebrow">'+(tol===3?'First quote to request':'Custom screen · PDF keeps 3 bp')+'</p><h2>'+name(pick)+'</h2><span class="note">'+pick.isin+' · '+fmt(pick.years,1)+' years left</span>'+
   stats([['Ask YTM',pct(pick.yield,3),'rate'],['Clean ask',fmt(pick.price,3)],['AR',arLabel(pick)],['+50 bp',pct(pick.shock,1),'risk']])+
   '<button class="primary" id="test">Simulate this bond →</button><p>'+(pick===best?'This bond also has the highest quoted yield.':'You give up <b>'+fmt(gap,1)+' bp</b> for <b>'+fmt(best.dur-pick.dur)+' years less modified duration</b> than the highest-yielding offer.')+'</p>';
  $('test').onclick=()=>select(pick,true);
  set('rankRule','Lowest modified duration within '+tol+' bp of the top same-date WSJ ask yield. The daily PDF uses 3 bp. Your adjustments stay in this view.');
  const other=pick===best?asks.find(r=>r!==pick):best;
  if(other){
   $('comp').innerHTML='<button><span>'+(pick===best?'Next highest':'Highest YTM')+' · '+name(other)+'</span><span>'+pct(other.yield,3)+' YTM · '+pct(other.shock,1)+' at +50 bp →</span></button>';
   $('comp').firstElementChild.onclick=()=>select(other,true);
  }
 }
 // Each heatmap uses one fixed range over every issue and displayed date.
 const colors=['#f4f5f1','#d8e9ee','#a4abae','#45535a','#222d31'];
 const bands=(lo,hi)=>colors.map((_,i)=>Math.round((lo+i*(hi-lo)/5)*1000)/1000);
 const color=(v,lo,hi)=>{
  if(!num(v))return '';
  const i=hi>lo?bands(lo,hi).filter(n=>Math.round(v*1000)/1000>=n).length-1:0;
  return 'background:'+colors[i]+';color:'+(i>2?'white':'#222d31');
 };
 function grid(){
  const history=mode!=='now', attr=mode==='price'?'price':'yield';
  const columns=[['maturity','Bond · ISIN'],['years','Years'],['ar','AR']];
  if(history){
   columns.push([attr,'Latest F'],...months.slice(1).map((m,i)=>['h'+i,m+' ago']));
  }else columns.push(['price','Clean'],['yield','YTM'],['source','Basis'],['bid','Bid'],['dur','Mod. dur.'],['shock','+50 bp']);
  const value=(r,k)=>history&&k===attr?r.currentRef?.[attr]:k==='ar'?ar(r):k[0]==='h'?r.history[+k[1]]?.[attr]:r[k];
  const marks=rows.flatMap(r=>[value(r,attr),...history?r.history.map(h=>h?.[attr]):[]]).filter(num);
  const lo=marks.length?Math.min(...marks):0,hi=marks.length?Math.max(...marks):0,label=n=>attr==='yield'?pct(n,3):fmt(n,3);
  $('heat').innerHTML=!marks.length?'No same-basis history available.':(attr==='yield'?'YTM':'Price')+' · higher is darker '+colors.map((c,i)=>'<span style="background:'+c+';color:'+(i>2?'white':'#222d31')+'">'+(i?'≥ ':'')+label(bands(lo,hi)[i])+'</span>').join('')+' to '+label(hi)+' · — unavailable';
  const ordered=[...rows].sort((a,b)=>{
   const x=value(a,sort),y=value(b,sort);
   if(x==null||y==null)return (x==null)-(y==null);
   return (desc?-1:1)*(x>y?1:x<y?-1:0);
  });
  const head=columns.map(([k,t])=>'<th scope="col" aria-sort="'+(sort===k?desc?'descending':'ascending':'none')+'"><button data-sort="'+k+'">'+t+(sort===k?desc?' ↓':' ↑':' ↕')+(history&&(k===attr||k[0]==='h')?'<small>'+date(k===attr?asof:curves[1+ +k[1]].date)+'</small>':'')+'</button></th>').join('');
  const body=ordered.map(r=>'<tr data-id="'+r.isin+'" class="'+(r===active?'picked ':'')+(r===pick||r===early?'ranked':'')+'">'+columns.map(([k])=>{
   const v=value(r,k), h=k[0]==='h', rec=h?r.history[+k[1]]:history?r.currentRef:r;
   if(k==='maturity')return '<th scope="row"><button>'+name(r)+'<small>'+r.isin+(r===pick?' · Pick':'')+(r===early?' · Earlier':'')+'</small></button></th>';
   if(k===attr||h)return '<td class="chip" style="'+color(v,lo,hi)+'" title="'+date(rec?.date)+' · '+(code[rec?.source]||'Missing')+' · '+fmt(v,6)+'">'+(attr==='yield'?pct(v,3):fmt(v,3))+(history?' '+(rec?.source||''):'')+(history&&rec?.date&&rec.date!==(h?curves[1+ +k[1]].date:asof)?'<small>'+date(rec.date)+'</small>':'')+'</td>';
   if(k==='source')return '<td title="'+code[v]+'">'+v+(r.date===asof?'':'<small>'+date(r.date)+'</small>')+'</td>';
   return '<td class="'+(k==='shock'?'risk':'')+'">'+(k==='ar'?arLabel(r):k==='shock'?pct(v,1):fmt(v,k==='years'?1:k==='dur'?2:3))+'</td>';
  }).join('')+'</tr>').join('');
  $('grid').innerHTML='<table aria-label="Treasuries by maturity"><thead><tr>'+head+'</tr></thead><tbody>'+body+'</tbody></table>';
 }
 $('grid').onclick=e=>{
  const b=e.target.closest('[data-sort]'),r=e.target.closest('[data-id]');
  if(b){const s=b.dataset.sort;desc=sort===s?!desc:!['maturity','years','source','price'].includes(s);sort=s;grid();$('grid').scrollTop=0;$('grid').querySelector('[data-sort='+s+']').focus({preventScroll:true});}
  else if(r)select(bonds.get(r.dataset.id),true);
 };
 tabs('mode','mode',m=>{mode=m;sort='years';desc=false;grid();$('grid').scrollTo(0,0)});
 $('tolerance').oninput=()=>{rank();grid()};
 function update(){
  const input=id=>$(id).valueAsNumber, s=$('settle').value, p=input('price'), face=input('face'),bp=input('shock');
  for(const b of $('shocks').children)b.setAttribute('aria-pressed',bp===+b.dataset.bp);
  if(!s||s>=active.maturity||s<active.issue||['price','face','shock'].some(k=>!num(input(k))||!$(k).checkValidity())){
   set('results','Use a positive whole-dollar face value, a clean price between 0.01 and 500, a shock within ±500 bp and settlement between issue and maturity.');return;
  }
  try{
   const v=window.USTScreen.sim(active,s,p,bp), units=face/100;
   $('results').innerHTML='<p class="eyebrow">Illustration · USD · '+date(s)+'</p>'+stats([
    ['Calculated YTM',pct(v.yield,3),'rate'],['Cash to settle',usd(v.dirty*units)],['Accrued per 100',fmt(v.ai,4)],['Dirty per 100',fmt(v.dirty,4)],
    ['Annual coupon',usd(active.coupon*units),'bond'],['DV01',usd(v.dv01*units)],['Modified duration',fmt(v.dur)+' yr'],['Shocked YTM',pct(v.yield+bp/100,3),'rate'],
    ['Shocked clean price',fmt(v.newPrice,3)],['Value change · '+pct(v.shock,1),usd((v.newPrice-p)*units),bp>0?'risk':'']
   ]);
  }catch(err){set('results',err.message)}
 }
 function reset(){
  $('price').value=active.price;$('settle').value=settle;$('shock').value=50;update();
 }
 function select(r,go=false){
  active=r;
  $('choose').value=r.isin;set('selected',name(r));set('chartName',pct(r.coupon,3)+' due '+date(r.maturity));
  set('quote',r.isin+' · '+code[r.source]+' on '+date(r.date)+' · '+fmt(r.price,6)+' at '+pct(r.yield,3)+'. Dealer yield may differ on settlement or rounding.');
  $('settle').min=r.issue;$('settle').max=r.maturity;
  $('ar').value=overrides.get(r.isin)??'';$('ar').placeholder=pct(r.ar);
  set('arSource',r.derived?'Estimated '+pct(r.ar)+'^ from '+r.peers.map(id=>id+' ('+pct(bonds.get(id)?.ar)+')').join(' and ')+'. The simple average is rounded to a whole percent. Neighbour distance treats a year like one coupon percentage point.':'Market Intel ACE fixed AR · '+pct(r.ar)+'. Reconfirm before financing.');
  set('arStatus','Overrides stay in this browser by ISIN.');
  reset();grid();priceChart();
  if(go)$('deal').scrollIntoView({block:'start'});
 }
 $('choose').onchange=()=>select(bonds.get($('choose').value));
 $('reset').onclick=reset;
 for(const k of ['price','face','shock','settle'])$(k).oninput=update;
 $('shocks').onclick=e=>{if(e.target.dataset.bp){$('shock').value=e.target.dataset.bp;update()}};
 $('ar').oninput=()=>{
  const id=active.isin,v=$('ar').valueAsNumber;
  if(!$('ar').checkValidity())return set('arStatus','Choose an AR from 0% to 100%.');
  if(num(v))overrides.set(id,v);else overrides.delete(id);
  try{
   if(num(v))localStorage.setItem(key(id),v);else localStorage.removeItem(key(id));
   set('arStatus',num(v)?'Saved in this browser for '+id+'.':'Override removed for '+id+'.');
  }catch{set('arStatus','Browser storage unavailable. Changes apply to this tab only.')}
  rank();grid();
 };
 $('clear').onclick=()=>{$('ar').value='';$('ar').oninput()};
 $('export').onclick=()=>{
  const csv=[['ISIN','coupon_pct','maturity','years','reference_date','basis','bid','clean','ytm_pct','AR_pct','AR_basis','mod_duration','shock_50bp_pct','settlement','AI','dirty',...months.slice(1).flatMap(m=>['date','basis','price','ytm_pct'].map(k=>m+'_'+k))],
   ...rows.map(r=>[r.isin,r.coupon,r.maturity,r.years,r.date,r.source,r.bid,r.price,r.yield,ar(r),overrides.has(r.isin)?'override*':r.derived?'derived^':'ACE',r.dur,r.shock,settle,r.ai,r.dirty,...r.history.flatMap(h=>[h?.date,h?.source,h?.price,h?.yield])])];
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv.map(row=>row.join(',')).join('\r\n')],{type:'text/csv'}));
  a.download='Treasuries-'+asof+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
 };
 const inks=['#1e40af','#007190','#6b7140','#bb7125','#34454c','#7a4918'], dashes=['','10 4','3 4','11 3 2 3','6 3 2 3','2 5'];
 const visible=new Set(curves.map((c,i)=>i));
 function draw(kind,points,lines,read,description){
  const el=$(kind+'Chart'), width=printView?705:Math.max(300,el.clientWidth), small=width<560,height=small?255:305, price=kind==='price';
  const left=price?46:52,right=24,top=24,bottom=height-35, labels=points.length, last=labels-1;
  if(last<1){el.textContent='No observations for this period.';return}
  const values=lines.flatMap(l=>l.v).filter(num);
  if(!values.length){el.textContent='Missing curve observations.';return}
  const min=Math.min(...values),max=Math.max(...values), unit=(max-min||1)/4;
  const pow=10**Math.floor(Math.log10(unit)), tick=pow*[1,1.5,2,2.5,3,4,5,7.5,10].find(t=>t>=unit/pow);
  const lo=Math.floor(min/tick)*tick,hi=Math.ceil(max/tick)*tick+(max===min?tick:0);
  const x=i=>left+(width-left-right)*(points[i].x-points[0].x)/(points[last].x-points[0].x);
  const y=v=>bottom-(bottom-top)*(v-lo)/(hi-lo);
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" aria-label="'+description+'" role="img" tabindex="0">';
  for(let j=0;j<=Math.round((hi-lo)/tick);j++){
   const v=lo+j*tick,py=y(v);
   svg+='<path d="M'+left+' '+py+'H'+(width-right)+'" stroke="#d8e9ee"/><text x="'+(left-8)+'" y="'+(py+4)+'" font-size="12" text-anchor="end" fill="#45535a">'+(price?fmt(v):pct(v))+'</text>';
  }
  const count=price?Math.min(last,small?3:range===5?5:8):last;
  for(let j=0;j<=count;j++){
   const i=Math.round(j*last/count);
   if(!price&&small&&count>6&&![0,1,2,3,4,5,6,7].includes(j))continue;
   svg+='<text x="'+x(i)+'" y="'+(bottom+23)+'" fill="#45535a" text-anchor="middle" font-size="12">'+points[i].text+'</text>';
  }
  for(const line of lines){
   let path='',markers='',pen=false;
   line.v.forEach((v,i)=>{
    if(!num(v)){pen=false;return}
    const px=x(i).toFixed(1),py=y(v).toFixed(1);
    path+=(pen?'L':'M')+px+' '+py;pen=true;
    if(!price||i===last)markers+='<circle cx="'+px+'" cy="'+py+'" r="'+(line.primary?3.9:2.9)+'" fill="'+line.color+'" stroke="white"/>';
   });
   svg+='<path stroke="'+line.color+'" stroke-width="'+(line.primary?3.4:2.1)+'" fill="none" stroke-linejoin="round" stroke-dasharray="'+(line.dash||'none')+'" d="'+path+'"/>'+markers;
  }
  if(price&&highlight){
   const locate=value=>lines.find(l=>l.v.includes(value)).v.indexOf(value);
   for(const value of [min,max]){
    const i=locate(value),px=x(i),py=y(value),isHigh=value===max;
    const txt=(isHigh?'High ':'Low ')+fmt(value);
    const posX=Math.min(width-96,Math.max(left,px-42)),posY=isHigh?py-23:py+5;
    svg+='<circle cx="'+px+'" cy="'+py+'" r="4" fill="#00495e" stroke="#fff"/><rect x="'+posX+'" y="'+posY+'" width="85" height="18" fill="#00495e" rx="3"/><text text-anchor="middle" x="'+(posX+42.5)+'" y="'+(posY+13)+'" font-size="12" fill="#fff">'+txt+'</text>';
   }
  }
  el.innerHTML=svg+'<line stroke="#45535a" stroke-dasharray="2 4" y1="'+top+'" y2="'+bottom+'"/></svg>';
  const cursor=el.querySelector('line');let index=last;
  function probe(i){
   index=Math.min(last,Math.max(0,i));cursor.setAttribute('x1',x(index));cursor.setAttribute('x2',x(index));
   set(kind+'Read',read(index));
  }
  el.onpointermove=el.onpointerdown=e=>{
   const box=el.firstChild.getBoundingClientRect(),target=(e.clientX-box.left)*width/box.width;
   let i=0;while(i<last&&target>(x(i)+x(i+1))/2)i++;probe(i);
  };
  el.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();probe(index+(e.key==='ArrowLeft'?-1:1))}};
  probe(last);
 }
 function priceChart(){
  const data=active.chart.slice(range?-12*range-1:0);
  const values=data.map(r=>r.price).filter(num);
  if(!values.length){set('priceChart','No model prices available.');set('priceRead','');set('priceNote','');return}
  const points=data.map((r,i)=>({x:i,text:!r.date?'—':range===1?date(r.date).split(' ')[1]+' ’'+r.date.slice(2,4):r.date.slice(0,4)}));
  draw('price',points,[
   {v:data.map(p=>p.aging),color:'#45535a',dash:'7 5'},
   {v:data.map(p=>p.price),color:'#007190',primary:true}
  ],i=>date(data[i].date)+' · Fixed tenor '+fmt(data[i].price,2)+' · Ageing '+fmt(data[i].aging,2)+(printView?'':' · Tap or use arrow keys to inspect'),'Simulated monthly Treasury prices');
  set('priceNote','Solid line · Tenor fixed at '+date(settle)+' settlement, range '+fmt(Math.min(...values))+'–'+fmt(Math.max(...values))+'. Dashed line · Remaining maturity on each date since issue on '+date(active.issue)+'. Monthly FRED and Treasury yields are interpolated across 10Y, 20Y and 30Y. Both lines are hypothetical prices. Gaps indicate missing data.');
 }
 function curveChart(){
  const subset=curves.map((c,i)=>({...c,i})).filter(c=>visible.has(c.i));
  draw('curve',tenors.slice(start).map((text,x)=>({text,x})),[...subset].reverse().map(c=>({v:c.values.slice(start),color:inks[c.i],dash:dashes[c.i],primary:c.i===0})),
   i=>tenors[i+start]+' · '+subset.map(c=>months[c.i]+' '+pct(c.values[i+start])).join('  /  '),'Treasury par yields by tenor · '+subset.map(c=>c.date).join(', '));
 }
 function curvesTable(){
  const spread=c=>num(c.values[5])&&num(c.values[6])?100*(c.values[6]-c.values[5]):null;
  set('steep',!num(spread(curves[0]))?'Current curve unavailable.':'The 20Y yielded '+fmt(Math.abs(spread(curves[0])),1)+' bp '+(spread(curves[0])>=0?'more':'less')+' than the 10Y on '+date(asof)+'. One year earlier, the spread was '+fmt(spread(curves[5]),1)+' bp.');
  $('legend').innerHTML=curves.map((c,i)=>'<button aria-pressed="true" data-index="'+i+'"><svg width="34" height="8" aria-hidden="true"><path d="M0 4H34" stroke="'+inks[i]+'" stroke-width="3" stroke-dasharray="'+(dashes[i]||'none')+'"/></svg>'+months[i]+' · '+date(c.date)+'</button>').join('');
  $('legend').onclick=e=>{
   const b=e.target.closest('button');if(!b)return;
   const i=+b.dataset.index;
   if(visible.has(i)&&visible.size===1)return;
   if(visible.has(i))visible.delete(i);else visible.add(i);
   b.setAttribute('aria-pressed',visible.has(i));curveChart();
  };
  $('curveGrid').innerHTML='<table aria-label="All benchmark dates"><thead><tr><th>Observation</th>'+tenors.map(t=>'<th>'+t+'</th>').join('')+'<th>20Y − 10Y</th></tr></thead><tbody>'+curves.map((c,i)=>'<tr><th>'+months[i]+' · '+date(c.date)+'</th>'+c.values.map((v,j)=>'<td'+(j===5||j===6?' class="rate"':'')+'>'+pct(v)+'</td>').join('')+'<td><b>'+fmt(spread(c),1)+' bp</b></td></tr>').join('')+'</tbody></table>';
  curveChart();
 }
 $('extremes').onclick=()=>{highlight=!highlight;$('extremes').setAttribute('aria-pressed',highlight);priceChart()};
 tabs('range','range',x=>{range=+x;priceChart()});
 tabs('zoom','start',x=>{start=+x;curveChart()});
 rank();select(pick||rows[0]);curvesTable();
 // The chart and issue list are hidden during the initial snapshot request.
 const section=location.hash.slice(1);
 if(['decision','list','deal','curves'].includes(section))requestAnimationFrame(()=>$(section)?.scrollIntoView({block:'start'}));
 window.addEventListener('beforeprint',()=>{printView=true;priceChart();curveChart()});
 window.addEventListener('afterprint',()=>{printView=false;priceChart();curveChart()});
 let pending;
 window.addEventListener('resize',()=>{clearTimeout(pending);pending=setTimeout(()=>{priceChart();curveChart()},100)});
}catch(error){
 $('content').hidden=true;
 set('stamp','Market Intel data unavailable. '+error.message+' Please reload.');
 console.error(error);
}
})();
