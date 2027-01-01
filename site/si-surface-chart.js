/* Orthographic surface and its two cross-sections, including sparse snapshots. */
(function () {
  'use strict';
  const {grid,price,patch}=window.SISurface;
  const canvas=document.getElementById('chart'), tip=document.getElementById('tip');
  const context=canvas.getContext('2d');
  const ink='#00495e', rule='#c7dadd', ochre='#a65316';
  const pct=x=>Number(x.toFixed(2))+'%';
  const limit=(v,a,b)=>Math.max(a,Math.min(b,v));
  const span=(x,a,b)=>a===b?.5:(x-a)/(b-a);
  const ramp=[[0,109,140],[115,185,197],[228,226,194],[229,174,97],[164,78,27]];
  const scale=z=>Math.round(limit((z-45)/65,0,1)*1024);
  const shades=Array.from({length:1025},(_,j)=>{
    const t=j/256, i=Math.min(3,Math.floor(t));
    return 'rgb('+ramp[i].map((v,k)=>Math.round(v+(t-i)*(ramp[i+1][k]-v))).join(',')+')';
  });
  let state, W,H,small,angle=.66,tilt=.47,hot=[],drag,queued,trace;
  function line(points,colour=rule,weight=1,dash=[]) {
    const ctx=context;
    ctx.beginPath();ctx.setLineDash(dash);
    points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.strokeStyle=colour;ctx.lineWidth=weight;ctx.stroke();
    ctx.setLineDash([]);
  }
  function text(label,x,y,align='center',bold=false,colour='#45535a',rotation=0) {
    const ctx=context;
    ctx.save();ctx.translate(x,y);ctx.rotate(rotation);
    ctx.textBaseline='middle';ctx.textAlign=align;ctx.fillStyle=colour;
    ctx.font=(bold?'700 ':'400 ')+(small?10.5:12)+'px Poppins, Arial';
    ctx.fillText(label,0,0);ctx.restore();
  }
  function dot([x,y],fill,edge,r,w=1) {
    const ctx=context;
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=edge;ctx.lineWidth=w;ctx.stroke();
  }
  function markPoint(p,c,k,z) {
    dot(p,'#143c49','#ffffff',small?2.1:2.7,1);
    hot.push({p,c,k,z});
  }
  function supportCount(){return window.SISurface.support(state.group,state.c,state.k).length;}
  function selected(p,z,base) {
    const [x,y]=p;
    if(base) line([p,base],ochre,1.4,[4,4]);
    dot(p,ochre,'white',6,2);dot(p,'#ffffff','white',1.4,1);
    const label=(supportCount()===1?'':'Est. ')+z.toFixed(2)+'%';
    const size=label.startsWith('Est.')?49:36;
    const a=limit(x+((x>W*.65)?-62:62),size+3,W-size-3), b=limit(y-33,16,H-17);
    line([p,[a,b]],ochre,1.1);
    context.fillStyle='#7a4918';context.beginPath();context.roundRect(a-size,b-13,size*2,26,6);context.fill();
    text(label,a,b,'center',true,'#fff');
  }
  function ticks(min,max,n) {
    if(min===max) return [min];
    const step=Math.ceil((max-min)/(n-1)), result=[min];
    for(let v=min+step;v<=max-step*.6;v+=step) result.push(v);
    result.push(max);
    return result;
  }

  // Sample each bounded patch once. Sorting by ground depth is sufficient
  // for a single-valued height field, including when the viewer rotates.
  const meshes=new WeakMap();
  function mesh(group) {
    if (meshes.has(group)) return meshes.get(group);
    const {cells,rows}=grid(group), tiles=[],edges=[];
    const n=5;
    for (const points of cells) {
      const [a,b,d]=points;
      const node=(i,j)=>[a.c+(b.c-a.c)*i/n,a.k+(d.k-a.k)*j/n,patch(points,i/n,j/n)];
      const m=Array.from({length:n+1},(_,i)=>Array.from({length:n+1},(_,j)=>node(i,j)));
      for(let i=0;i<n;i++) for(let j=0;j<n;j++) {
        const tile=[m[i][j],m[i+1][j],m[i+1][j+1],m[i][j+1]];
        tiles.push({tile,fill:shades[scale(tile.reduce((s,t)=>s+t[2],0)/4)]});
      }
    }
    rows.forEach((r,i)=>r.forEach((p,j)=>{
      if(!p)return;
      for(const q of [r[j+1],rows[i+1]?.[j]]) {
        if(!q)continue;
        const edge=[];
        for(let t=0;t<=n;t++){
          const c=p.c+(q.c-p.c)*t/n,k=p.k+(q.k-p.k)*t/n;
          edge.push([c,k,price(group,c,k)]);
        }
        edges.push(edge);
      }
    }));
    const out={tiles,edges};
    meshes.set(group,out);return out;
  }

  function surface({group,c,k,z}) {
    const {coupons,kos}=grid(group);
    const c0=coupons[0],c1=coupons.at(-1),k0=kos[0],k1=kos.at(-1);
    const ca=Math.cos(angle),sa=Math.sin(angle);
    const caSign=ca>0?1:0,saSign=sa>0?1:0;
    const left=small?47:68,right=small?28:53,top=small?33:34,bottom=small?55:58;
    const w=W-left-right,h=H-top-bottom;
    const extent=Math.abs(ca)+Math.abs(sa), sx=w/extent;
    const depth=tilt*h/extent, height=h*(1-tilt);
    function proj(x,y,t) {
      return [left+w/2+((x-.5)*ca+(y-.5)*sa)*sx,
        top+h/2+((y-.5)*ca-(x-.5)*sa)*depth+(.5-t)*height,
        y*ca-x*sa];
    }
    const project=(u,v,s)=>proj(span(u,c0,c1),span(v,k0,k1),(s-45)/65);
    const cx=1-saSign,cy=caSign; // nearest corner
    const zx=1-caSign,zy=1-saSign; // leftmost corner
    const [ox,oy]=proj(zx,zy,0);
    const xt=ticks(c0,c1,small?4:6),yt=ticks(k0,k1,small?4:7);
    for(const u of xt) {
      const x=span(u,c0,c1);
      line([proj(x,cy,0),proj(x,1-cy,0),proj(x,1-cy,1)],'#d2e1e4',.8);
    }
    for(const v of yt) {
      const y=span(v,k0,k1);
      line([proj(cx,y,0),proj(1-cx,y,0),proj(1-cx,y,1)],'#d2e1e4',.8);
    }
    for(const val of [45,55,65,75,85,95,105,110]) {
      const t=(val-45)/65;
      if(height<195 && [55,75,95,105].includes(val))continue;
      line([proj(1-cx,cy,t),proj(1-cx,1-cy,t),proj(cx,1-cy,t)],'#c2d8dd',.85);
      text(val+'%',ox-7,oy-t*height,'right');
    }
    line([proj(zx,zy,1),[ox,oy],proj(cx,cy,0),proj(1-zx,1-zy,0)],'#96b1b7',1.1);
    text('Strike',ox-3,oy-height-20,'center',true,ink);
    const {tiles,edges}=mesh(group);
    const draw=tiles.map(({tile,fill})=>{
      const pts=tile.map(p=>project(...p));return {pts,fill,depth:pts[0][2]+pts[2][2]};
    }).sort((a,b)=>a.depth-b.depth);
    const ctx=context;
    for (const {pts,fill} of draw) {
      ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
      ctx.fillStyle=fill;ctx.fill();ctx.lineWidth=.85;ctx.strokeStyle=fill;ctx.stroke();
    }
    for(const edge of edges) line(edge.map(p=>project(...p)),'#154a5766',.9);
    // Split the two numbers sharing the front corner and thin crowded ticks.
    const [fx,fy]=proj(cx,cy,0), dir=ca*(1-2*cx)>0?1:-1;
    const occupied=[];
    function axisTick(value,[x,y],side,corner=false) {
      const px=limit(x+(corner?side*21:0),19,W-19),py=y+15;
      if(occupied.some(([a,b])=>Math.abs(px-a)<33&&Math.abs(py-b)<15))return;
      occupied.push([px,py]);text(pct(value),px,py);
    }
    axisTick(cx?c1:c0,[fx,fy],dir,true);
    axisTick(cy?k1:k0,[fx,fy],-dir,true);
    for(const u of cx?xt:xt.slice().reverse()) {
      if(u!==(cx?c1:c0))axisTick(u,proj(span(u,c0,c1),cy,0),dir);
    }
    for(const v of cy?yt:yt.slice().reverse()) {
      if(v!==(cy?k1:k0))axisTick(v,proj(cx,span(v,k0,k1),0),-dir);
    }
    const [ax]=proj(.5,cy,0),[bx]=proj(cx,.5,0);
    text('Coupon (%)',limit(ax,46,W-46),H-15,'center',true,ink);
    text('KO (%)',limit(bx,36,W-36),H-15,'center',true,ink);
    if (z!==null) {
      for(const dir of ['coupon','ko']) {
        const a=dir==='coupon'?coupons:kos;
        for(let i=1;i<a.length;i++) {
          const path=[];
          for(let t=0;t<=7;t++) {
            const v=a[i-1]+(a[i]-a[i-1])*t/7;
            const x=dir==='coupon'?v:c, y=dir==='ko'?v:k;
            const s=price(group,x,y);
            if(s!==null)path.push(project(x,y,s));
          }
          if (path.length===8) {line(path,'#ffffffbb',3.7);line(path,'#7a4918',1.8);}
        }
      }
    }
    group.points.forEach(([u,v,s])=>markPoint(project(u,v,s),u,v,s));
    if (z!==null) selected(project(c,k,z),z,project(c,k,55));
  }

  function section({group,c,k,z,view}) {
    const coupon=view==='coupon';
    const {coupons,kos}=grid(group);
    const levels=coupon?coupons:kos;
    const a=levels[0],b=levels.at(-1);
    const map=x=>coupon?[x,k]:[c,x];
    const xPos=x=>52+(W-82)*span(x,a,b),yPos=y=>H-57-(H-94)*(y-45)/65;
    for(const val of [45,55,65,75,85,95,105,110]) {
      if(val===105 && small)continue;
      line([[52,yPos(val)],[W-30,yPos(val)]]);
      text(val+'%',43,yPos(val),'right');
    }
    text('Strike (%)',52,16,'left',true,ink);
    for(const x of ticks(a,b,small?5:10)) text(pct(x),xPos(x),H-39);
    text(coupon?'Coupon (%)':'KO (%)',W/2,H-15,'center',true,ink);
    let any=false;
    for(let i=1;i<levels.length;i++) {
      const pts=[];
      for(let t=0;t<=30;t++) {
        const x=levels[i-1]+(levels[i]-levels[i-1])*t/30;
        const val=price(group,...map(x));
        if(val!==null)pts.push([xPos(x),yPos(val)]);
      }
      if(pts.length===31){line(pts,'#007190',3);any=true;}
    }
    for (const val of levels) {
      const [u,v]=map(val),s=price(group,u,v);
      if(s===null)continue;
      const p=[xPos(val),yPos(s)];
      if (group.points.some(([a,b])=>a===u && b===v)) markPoint(p,u,v,s);
      else dot(p,'white',ink,3.5,1.5);
      any=true;
    }
    if (!any) text('No support at this setting',W/2,H/2,'center',true,ink);
    if (z!==null) {
      const x=xPos(coupon?c:k);
      selected([x,yPos(z)],z,[x,H-57]);
    }
  }
  function draw() {
    queued=null;
    if(!state)return;
    W=canvas.clientWidth;H=canvas.clientHeight;small=W<500;
    if (!W||!H)return;
    const dpr=window.matchMedia('print').matches?2:Math.min(2.5,window.devicePixelRatio||1);
    canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
    context.scale(dpr,dpr);context.lineJoin='round';context.lineCap='round';hot=[];
    if(state.view==='surface')surface(state);
    else section(state);
  }
  function paint() {
    tip.hidden=true;
    if(!queued)queued=requestAnimationFrame(draw);
  }
  function reset(){angle=.66;tilt=.47;paint();}
  function nearest(event) {
    const rect=canvas.getBoundingClientRect();
    const x=event.clientX-rect.left,y=event.clientY-rect.top;
    let best,dist=event.pointerType==='touch'?18:11;
    for(const node of hot) {
      const d=Math.hypot(x-node.p[0],y-node.p[1]);
      if(d<dist){best=node;dist=d;}
    }
    return best;
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!state||!e.isPrimary)return;
    drag={x:e.clientX,y:e.clientY,angle,tilt,moved:false};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(!e.isPrimary)return;
    if(drag) {
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(Math.hypot(dx,dy)>4)drag.moved=true;
      if(state.view==='surface' && drag.moved) {
        angle=drag.angle+dx*.009;tilt=limit(drag.tilt+dy*.0035,.24,.68);paint();
      }
      return;
    }
    const hit=nearest(e);
    tip.hidden=!hit;
    if(!hit)return;
    tip.innerHTML='<b>Model strike '+hit.z.toFixed(2)+'%</b><br>Coupon '+pct(hit.c)+' · KO '+pct(hit.k);
    tip.style.left=limit(hit.p[0]+12,3,W-tip.offsetWidth-4)+'px';
    tip.style.top=limit(hit.p[1]-tip.offsetHeight-6,3,H-tip.offsetHeight-3)+'px';
  });
  canvas.addEventListener('pointerup',e=>{
    if(!drag||!e.isPrimary)return;
    const hit=!drag.moved&&nearest(e);drag=null;
    if(hit)trace(hit.c,hit.k);
  });
  canvas.addEventListener('pointercancel',()=>{drag=null;});
  canvas.addEventListener('pointerleave',()=>{tip.hidden=true;});
  canvas.addEventListener('keydown',e=>{
    if(state.view!=='surface'||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home'].includes(e.key))return;
    e.preventDefault();
    if(e.key==='Home')return reset();
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')angle+=e.key==='ArrowLeft'?-.12:.12;
    else tilt=limit(tilt+(e.key==='ArrowUp'?-.05:.05),.24,.68);
    paint();
  });
  document.getElementById('home').addEventListener('click',reset);
  window.addEventListener('beforeprint',draw);
  window.addEventListener('afterprint',paint);
  new ResizeObserver(paint).observe(canvas);
  document.fonts.ready.then(paint);
  window.SIPlot={reset,show(next,onPoint){
    state=next;trace=onPoint;canvas.classList.toggle('rotatable',state.view==='surface');
    document.getElementById('home').hidden=state.view!=='surface';paint();
  }};
})();
