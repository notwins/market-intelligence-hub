import {wireHome,wireTables} from './sg-lab.js';
const $=(s,d=document)=>d.querySelector(s);
const all=(s,d=document)=>Array.from(d.querySelectorAll(s));
const key='mih.sg-finance.focus.1';
const frame=$('#frame'),mast=$('#mast');
const root=document.documentElement;
const standalone=!mast&&$('#snapshot');
const connected=new WeakSet();
let active=false,pending=0;
const sheet=new URL('./sg-focus.css',import.meta.url).href;
function styles(d){
  if(d.getElementById('sg-sheet'))return;
  const s=d.createElement('link');
  Object.assign(s,{id:'sg-sheet',rel:'stylesheet',href:sheet});
  s.onload=()=>{fit();schedule();};
  d.head.append(s);
}
function fit(){
  if(mast)root.style.setProperty('--nav-height',mast.getBoundingClientRect().height+'px');
}
const toggle=document.createElement('button');
toggle.type='button';
toggle.id='sg-toggle';
toggle.className='sg-control sg-toggle';
toggle.title='Follow key figures, sentences and controls as you scroll';
toggle.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path fill="currentColor" stroke="none" d="M12 3a9 9 0 000 18z"/></svg>Greyscale Focus<span class="sg-switch" aria-hidden="true"></span>';
const veil=document.createElement('div'),ink=document.createElement('div');
veil.id='sg-veil';ink.id='sg-ink';
for(const el of [veil,ink]){el.setAttribute('aria-hidden','true');el.hidden=true;}
function switchMode(on){
  active=on;
  root.classList.toggle('sg-reading',on);
  frame?.contentDocument?.documentElement.classList.toggle('sg-reading',on);
  toggle.setAttribute('aria-pressed',String(on));
  toggle.title=on?'Turn off focus and restore every colour':'Highlight key figures, sentences and controls as you scroll';
  try{localStorage.setItem(key,on?'1':'0');}catch{}
  veil.hidden=ink.hidden=!on;
  if(!on){ink.replaceChildren();veil.style.clipPath='none';}
  schedule();
}
function schedule(){
  if(active&&!pending)pending=requestAnimationFrame(paint);
}
const box=r=>({l:r.left,r:r.right,t:r.top,b:r.bottom});
const cut=(a,b)=>({l:Math.max(a.l,b.l),r:Math.min(a.r,b.r),t:Math.max(a.t,b.t),b:Math.min(a.b,b.b)});
function inside(a,b){
  return a.r-a.l>4 && a.b-a.t>3 && a.r>b.l+4 && a.l<b.r-4 && a.b>b.t+4 && a.t<b.b-4;
}
const targetText='#opening,#income .big,.tracenum strong,#r-pair strong,#r-finding,#r-break b,#c-finding strong,.timeline b,.twoflows strong,.episodes h3,.scope h3,.refs li p,.note p,.lead,.books article p,.call b,#stats strong,.callouts strong,.intro,.audit-intro,.notice,.item b,#article h2,#article h3,#article .source b,#article figcaption,.panel>h2,.panel h3,.panel summary,#comparison h3,#tally b,.proofcard figcaption b,#r-how,.fxdetails summary,#c-limit,.sourcebar #r-limit,#librarylist li a,#home .explainer h2,#study #article h1';
const targetAction='[data-sg-action],#home .tools a,#rDecade,#rMonth,#home .episode[aria-current],#article .btn,#article [data-volume],#article [data-read]:last-child,#books [data-pdf],#books [data-volume],#auditExport,#auditGrid [data-to],#comparison #comparecsv,#main [data-jump],#main #heat,#main #next,#main #csv,#main #exportRead,#main #restore,#method summary,#rExport,#data #reset,#article [data-zoom]:not(.openpage),#article .refs a,.scope a';
function sentence(el,bounds,center){
  // Use the original text nodes, including inline links. No wrappers or changes to the article.
  const d=el.ownerDocument,text=el.textContent.trim();
  if(!text)return [];
  const walker=d.createTreeWalker(el,4),nodes=[];
  let n,pos=0;
  while((n=walker.nextNode())){nodes.push({n,from:pos,to:pos+n.length});pos+=n.length;}
  if(!nodes.length)return [];
  const lines=el.textContent.matchAll(/(?:[^.!?]|\.(?!\s|$))+[.!?]?/g);
  let best=[],weight=Infinity;
  for(const m of lines){
    const content=m[0].trim();if(!content)continue;
    const a=m.index+m[0].indexOf(content),b=a+content.length;
    const lo=nodes.find(x=>x.to>a),hi=nodes.find(x=>x.to>=b);
    if(!lo||!hi)continue;
    const range=d.createRange();range.setStart(lo.n,a-lo.from);range.setEnd(hi.n,b-hi.from);
    let rects=Array.from(range.getClientRects(),box).filter(r=>inside(r,bounds)).map(r=>cut(r,bounds));
    if(!rects.length)continue;
    const score=Math.abs((rects[0].t+rects.at(-1).b)/2-center)-(/\d/.test(content)?55:0);
    if(score<weight){weight=score;best=rects;}
  }
  const merged=[];
  for(const r of best.sort((a,b)=>a.t-b.t||a.l-b.l)){
    const prev=merged.find(p=>Math.abs(r.t-p.t)<6);
    if(prev){prev.l=Math.min(prev.l,r.l);prev.r=Math.max(prev.r,r.r);prev.b=Math.max(prev.b,r.b);}
    else merged.push(r);
  }
  return merged;
}
function cells(d,bounds,mid){
  let best=null;
  for(const scroller of all('.scroll',d)){
    const rect=cut(box(scroller.getBoundingClientRect()),bounds);
    if(rect.b-rect.t<30||rect.r-rect.l<35)continue;
    const table=$('table',scroller);if(!table)continue;
    const head=$('thead',table);
    if(head)rect.t=Math.max(rect.t,head.getBoundingClientRect().bottom);
    const valueCol=$('[data-sort="value"]',table)?.closest('th').cellIndex;
    const audit=!!table.closest('#auditGrid');
    const first=table.tBodies[0];
    if(!first)continue;
    let choice,dist=Infinity;
    for(const row of first.rows){
      if(row.classList.contains('group'))continue;
      const r=box(row.getBoundingClientRect());
      if(!inside(r,rect)||r.b-rect.t<16||rect.b-r.t<16)continue;
      const dy=Math.abs((r.t+r.b)/2-mid)-(row.classList.contains('focus')?35:0);
      if(dy<dist){dist=dy;choice=row;}
    }
    if(!choice)continue;
    const pick=[];
    for(const cell of choice.cells){
      if(!cell.cellIndex||cell.classList.contains('text')||!/\d/.test(cell.textContent))continue;
      const range=d.createRange();range.selectNodeContents(cell);
      const text=box(range.getBoundingClientRect());
      if(!inside(text,rect)||text.l<rect.l-1||text.r>rect.r+1)continue;
      const hit=d.elementFromPoint((text.l+text.r)/2,(text.t+text.b)/2);
      if(!hit||!cell.contains(hit))continue;
      const rank=cell.cellIndex===valueCol?100:audit&&cell.classList.contains('miss')?80:
        cell.classList.contains('seen')?50:cell.classList.contains('hm')?20:0;
      pick.push({rank:rank+cell.cellIndex,r:cut(text,rect)});
    }
    if(!pick.length)continue;
    pick.sort((a,b)=>b.rank-a.rank);
    if(!best||dist<best.score)best={score:dist,items:pick.slice(0,2).map(p=>p.r),visible:rect.b-rect.t};
  }
  return best;
}
function paint(){
  pending=0;
  if(!active)return;
  const width=root.clientWidth,height=innerHeight;
  let bounds={l:0,r:width,t:0,b:height};
  const primary=$('.bottom-nav.hub-primary');
  if(primary){
    const r=primary.getBoundingClientRect();
    if(r.top<=2)bounds.t=Math.max(0,r.bottom);
    else if(r.bottom>=height-2)bounds.b=Math.min(height,r.top);
  }
  const bar=mast?.getBoundingClientRect();
  if(bar&&bar.top<=bounds.t+4)bounds.t=Math.max(bounds.t,bar.bottom);
  const zones=[];
  const zone=(r,kind,dx=0,dy=0)=>{
    const p=kind==='sg-ring'?2:kind==='sg-stat'?4:1;
    const a={l:Math.max(0,Math.floor(r.l+dx)-p),r:Math.min(width,Math.ceil(r.r+dx)+p),
      t:Math.max(0,Math.floor(r.t+dy)-p),b:Math.min(height,Math.ceil(r.b+dy)+p)};
    if(a.b>a.t&&a.r>a.l)zones.push({...a,kind});
  };
  const buttonBox=box(toggle.getBoundingClientRect());
  if(buttonBox.b>0)zone(buttonBox,'');
  let d=document,dx=0,dy=0;
  if(frame&&frame.getBoundingClientRect().height>0&&frame.contentDocument?.body){
    const r=frame.getBoundingClientRect();dx=r.left;dy=r.top;
    const visible=cut(bounds,box(r));d=frame.contentDocument;
    bounds={l:visible.l-dx,r:Math.min(visible.r-dx,d.documentElement.clientWidth),t:visible.t-dy,b:visible.b-dy};
  }
  const mid=bounds.t+(bounds.b-bounds.t)*.45;
  const table=d===document&&!standalone?null:cells(d,bounds,mid);
  function closest(selector,action){
    let score=Infinity,best;
    for(const el of all(selector,d)){
      if(el.disabled||el.closest('[hidden]'))continue;
      const r=box(el.getBoundingClientRect());
      if(!inside(r,bounds)||action&&(r.t<bounds.t-2||r.b>bounds.b+2))continue;
      const vis=cut(r,bounds);
      const weight=action?(el.hasAttribute('data-sg-action')?120:el.classList.contains('btn')?65:0):
        (el.matches('#opening,.big,#c-finding strong,#r-finding,.intro,.call b')?55:el.matches('strong,b')?38:0);
      const cost=Math.abs(mid-(vis.t+vis.b)/2)-weight;
      if(cost>=score)continue;
      const hit=d.elementFromPoint((vis.l+vis.r)/2,(vis.t+vis.b)/2);
      if(!hit||!el.contains(hit))continue;
      score=cost;best={el,r:vis,score};
    }
    return best;
  }
  const prose=closest(targetText,false);
  const year=$('#year');
  const headline=d===document&&year&&year.selectedIndex===year.options.length-1&&
    width>=980&&window.scrollY<110&&closest('#opening',false);
  if(headline){
    for(const r of sentence(headline.el,bounds,headline.r.t))zone(r,'sg-mark');
    const figure=closest('#metric-translation strong',false);
    if(figure)zone(figure.r,'sg-stat');
  }else if(table&&(!prose||table.score<prose.score+85||(table.visible>105&&prose.el.closest('#tally')))){
    for(const r of table.items)zone(r,'sg-stat',dx,dy);
  }else if(prose){
    const kind=prose.el.matches('strong,b')&&/\d/.test(prose.el.textContent)&&prose.el.textContent.length<32?'sg-stat':'sg-mark';
    for(const r of sentence(prose.el,bounds,mid))zone(r,kind,dx,dy);
  }
  const next=closest('button:focus-visible,a:focus-visible,select:focus-visible,input:focus-visible',true)||closest(targetAction,true);
  if(next)zone(next.r,'sg-ring',dx,dy);
  const shapes=zones.map(({l,r,t,b})=>'M'+l+' '+t+'H'+r+'V'+b+'H'+l+'Z').join(' ');
  veil.style.clipPath='path(evenodd, "M0 0H'+width+'V'+height+'H0Z '+shapes+'")';
  ink.replaceChildren(...zones.filter(z=>z.kind).map(z=>{
    const i=document.createElement('i');i.className=z.kind;
    Object.assign(i.style,{left:z.l+'px',top:z.t+'px',width:z.r-z.l+'px',height:z.b-z.t+'px'});return i;
  }));
}
function watch(d,child=false){
  if(!d?.body||connected.has(d))return;
  connected.add(d);
  d.addEventListener('scroll',schedule,{capture:true,passive:true});
  for(const type of ['change','click','focusin','toggle','load','transitionend'])d.addEventListener(type,schedule,true);
  d.defaultView.addEventListener('resize',schedule,{passive:true});
  if(child){d.documentElement.classList.toggle('sg-reading',active);styles(d);wireTables(d);}
  const observer=new MutationObserver(records=>{
    if(!child&&records.every(e=>e.target===ink||e.target.closest?.('#sg-model')))return;
    if(child)wireTables(d);
    schedule();
  });
  observer.observe(child?d.getElementById('main'):d.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open']});
  schedule();
}
export function startFocus(){
  if((!mast&&!standalone)||$('#sg-toggle'))return;
  styles(document);
  if(mast){
    const util=document.createElement('div');util.className='sg-utility';
    const stamp=$('.stamp',mast);stamp.replaceWith(util);util.append(stamp,toggle);
    wireHome();new ResizeObserver(fit).observe(mast);
  }else $('header',document).prepend(toggle);
  document.body.append(veil,ink);
  watch(document,!!standalone);
  if(frame){
    function register(){const d=frame.contentDocument;if(d?.getElementById('snapshot'))watch(d,true);}
    frame.addEventListener('load',register);register();
  }
  toggle.onclick=()=>switchMode(!active);
  window.addEventListener('hashchange',schedule);
  window.addEventListener('pageshow',schedule);
  let saved=false;
  try{saved=localStorage.getItem(key)==='1';}catch{}
  switchMode(saved);
}
