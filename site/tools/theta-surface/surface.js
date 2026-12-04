import {cash,strikeLabel} from './model.js';

export class Surface {
  constructor(canvas, tooltip, select) {
    this.canvas=canvas;
    this.tip=tooltip;
    this.context=canvas.getContext('2d');
    this.select=select;
    this.reset();
    new ResizeObserver(() => this.draw()).observe(canvas);
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      this.drag={x:e.offsetX,y:e.offsetY,yaw:this.yaw,pitch:this.pitch,moved:false};
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      if (this.drag) {
        const dx=e.offsetX-this.drag.x, dy=e.offsetY-this.drag.y;
        if (Math.abs(dx)+Math.abs(dy)>4) this.drag.moved=true;
        if (this.drag.moved) {
          this.yaw=this.drag.yaw+dx*.009;
          this.pitch=Math.max(.17,Math.min(1.25,this.drag.pitch+dy*.008));
          this.tip.hidden=true;
          this.draw();
        }
      } else this.hover(e);
    });
    canvas.addEventListener('pointerup', e => {
      if (this.drag && !this.drag.moved) {
        const point=this.nearest(e.offsetX,e.offsetY);
        if (point) this.select(point.row);
      }
      this.drag=null;
    });
    canvas.addEventListener('pointercancel', () => { this.drag=null; this.tip.hidden=true; });
    canvas.addEventListener('pointerleave', () => {this.tip.hidden=true;});
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      this.zoom=Math.max(.66,Math.min(2,this.zoom*Math.exp(-e.deltaY*.001)));
      this.tip.hidden=true;
      this.draw();
    },{passive:false});
  }

  reset() {
    this.yaw=-.58;
    this.pitch=.52;
    this.zoom=1;
    this.draw();
  }

  set(rows, field, selected) {
    this.rows=rows.filter(row=>Number.isFinite(row[field]));
    this.field=field;
    this.selected=selected;
    this.tip.hidden=true;
    this.draw();
  }

  nearest(x,y) {
    let bestDistance=20**2, best;
    for (const point of this.points ?? []) {
      const distance=(point.x-x)**2+(point.y-y)**2;
      if (distance < bestDistance) {bestDistance=distance; best=point;}
    }
    return best;
  }

  hover(event) {
    const point=this.nearest(event.offsetX,event.offsetY);
    this.tip.hidden=!point;
    if (!point) return;
    this.tip.textContent=strikeLabel(point.row.strike)+' strike · '+Math.ceil(point.row.days)+' DTE · '+cash(point.row[this.field]);
    const x=Math.min(this.canvas.clientWidth-165,event.offsetX+12);
    this.tip.style.left=Math.max(5,x)+'px';
    this.tip.style.top=Math.max(6,event.offsetY-35)+'px';
  }

  draw() {
    const {canvas,context:c}=this;
    if (!c || !canvas.clientWidth) return;
    const w=canvas.clientWidth, h=canvas.clientHeight, ratio=Math.min(2,devicePixelRatio || 1);
    if (canvas.width!==Math.round(w*ratio) || canvas.height!==Math.round(h*ratio)) {
      canvas.width=Math.round(w*ratio);
      canvas.height=Math.round(h*ratio);
    }
    c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    c.clearRect(0,0,w,h);
    this.points=[];
    c.font='12px system-ui';
    if (!this.rows?.length) {
      c.textAlign='center'; c.fillStyle='#a7bfd3'; c.fillText('No premiums available for this selection',w/2,h/2);
      return;
    }
    const strikes=[...new Set(this.rows.map(r=>r.strike))].sort((a,b)=>a-b);
    const dates=[...new Set(this.rows.map(r=>r.expiration))].sort();
    const days=new Map(this.rows.map(r=>[r.expiration,r.days]));
    const minD=Math.min(...days.values()), maxD=Math.max(...days.values());
    const max=Math.max(.01,...this.rows.map(r=>r[this.field]));
    const scale=Math.min(w/3.6,h/2.65)*this.zoom;
    const rotate=(x,y,z) => {
      const fx=x*Math.cos(this.yaw)-y*Math.sin(this.yaw);
      const fy=x*Math.sin(this.yaw)+y*Math.cos(this.yaw);
      return {x:w*.5+fx*scale,y:h*.65-(fy*Math.sin(this.pitch)+z*Math.cos(this.pitch))*scale,depth:fy*Math.cos(this.pitch)-z*Math.sin(this.pitch)};
    };
    const px=k=>strikes.length===1 ? 0 : -1.23+2.46*(k-strikes[0])/(strikes.at(-1)-strikes[0]);
    const py=d=>maxD===minD ? 0 : -.92+1.84*(d-minD)/(maxD-minD);
    const pz=z=>z/max*1.48;
    const line=(a,b,color,width=1) => {
      c.strokeStyle=color; c.lineWidth=width; c.beginPath(); c.moveTo(a.x,a.y); c.lineTo(b.x,b.y); c.stroke();
    };
    const label=(value,p,dx=0,dy=0,align='center',color='#a4b9cb') => {
      c.textAlign=align; c.fillStyle=color; c.fillText(value,p.x+dx,p.y+dy);
    };
    const x0=-1.23,x1=1.23,y0=-.92,y1=.92;
    for (let i=0;i<=6;i++) {
      const x=x0+(x1-x0)*i/6;
      line(rotate(x,y0,0),rotate(x,y1,0),'#30465e');
    }
    for (let i=0;i<=5;i++) {
      const y=y0+(y1-y0)*i/5;
      line(rotate(x0,y,0),rotate(x1,y,0),'#30465e');
    }
    for (let i=1;i<=4;i++) {
      const z=1.48*i/4;
      line(rotate(x0,y0,z),rotate(x0,y1,z),'#263b51');
      line(rotate(x0,y1,z),rotate(x1,y1,z),'#263b51');
    }
    const coords=new Map();
    for (const row of this.rows) {
      const point={...rotate(px(row.strike),py(row.days),pz(row[this.field])),row,height:row[this.field]/max};
      coords.set(row.expiration+':'+row.strike,point);
      this.points.push(point);
    }
    const cells=[];
    for (let j=1;j<dates.length;j++) {
      for (let i=1;i<strikes.length;i++) {
        const a=coords.get(dates[j-1]+':'+strikes[i-1]),b=coords.get(dates[j-1]+':'+strikes[i]);
        const d=coords.get(dates[j]+':'+strikes[i-1]),e=coords.get(dates[j]+':'+strikes[i]);
        if (a&&b&&d&&e) {
          const p=[a,b,e,d];
          cells.push({p,depth:p.reduce((n,v)=>n+v.depth,0)/4,height:p.reduce((n,v)=>n+v.height,0)/4});
        }
      }
    }
    for (const {p,height} of cells.sort((a,b)=>b.depth-a.depth)) {
      const t=Math.max(0,Math.min(1,height));
      const color=t<.52 ? [34+22*t,80+135*t,132+44*t] : [45+(t-.52)*252,150+(t-.52)*200,157+(t-.52)*92];
      c.fillStyle='rgb('+color.map(Math.round).join(',')+')';
      c.strokeStyle='rgba(149,235,219,.48)'; c.lineWidth=.75;
      c.beginPath(); c.moveTo(p[0].x,p[0].y);
      for (const v of p.slice(1)) c.lineTo(v.x,v.y);
      c.closePath(); c.fill(); c.stroke();
    }
    if (!cells.length) {
      for (const point of this.points) {
        c.fillStyle='#56e3bc'; c.beginPath(); c.arc(point.x,point.y,3,0,2*Math.PI); c.fill();
      }
    }
    line(rotate(x0,y0,0),rotate(x1,y0,0),'#7c9cb2',1.2);
    line(rotate(x1,y0,0),rotate(x1,y1,0),'#7c9cb2',1.2);
    line(rotate(x0,y0,0),rotate(x0,y0,1.48),'#7c9cb2',1.2);
    const ticks=(list,count) => [...new Set(Array.from({length:Math.min(list.length,count)},(_,i)=>list[Math.round(i*(list.length-1)/Math.max(1,Math.min(list.length,count)-1))]))];
    c.font=(w<390?'10px':'11px')+' system-ui';
    for (const k of ticks(strikes,w<500?4:6)) label(strikeLabel(k),rotate(px(k),y0,0),0,15);
    for (const d of ticks([...days.values()].sort((a,b)=>a-b),w<480?3:5)) label(String(Math.ceil(d)),rotate(x1,py(d),0),9,4,'left');
    for (let i=1;i<=4;i++) label(cash(max*i/4,max<4?2:0),rotate(x0,y0,1.48*i/4),-7,4,'right');
    c.font='600 '+(w<390?'10px':'12px')+' system-ui';
    label('Strike ($)',rotate(0,y0,0),0,33,'center','#cee1ed');
    label('Days to expiry',rotate(x1,y1,0),w<440?9:20,-12,'center','#cee1ed');
    label('Premium ($/share)',rotate(x0,y0,1.48),-7,-11,'left','#cee1ed');
    const selected=this.points.find(p=>p.row.id===this.selected);
    if (selected) {
      const {row}=selected;
      line(rotate(px(row.strike),py(row.days),0),selected,'#ffde9e',1.25);
      c.beginPath(); c.arc(selected.x,selected.y,5.5,0,2*Math.PI);
      c.fillStyle='#121d28'; c.fill(); c.lineWidth=2.2; c.strokeStyle='#ffda99'; c.stroke();
    }
  }
}
