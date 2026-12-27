(function(){
  'use strict';
  // The on-screen and PDF renderers share coordinates, ticks, labels and gaps.
  const finite=Number.isFinite, day=86400000, time=Date.parse;
  const fmt=(n,d=2)=>finite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—';
  const short=(d,year=true)=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:year?'numeric':undefined,timeZone:'UTC'});
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const significant=n=>Math.max(0,Math.min(12,1-Math.floor(Math.log10(Math.abs(n)||1))));
  function number(n,kind='price',condensed=false){
    if(!finite(n))return '—';
    const v=Math.abs(n);
    const digits=kind==='price'?(v>=10000?0:v>=20?1:v>=1?2:4):kind==='pe'||kind==='change'?1:(v>=1000?1:2);
    const d=condensed?(kind==='price'&&v>=100?0:kind==='amount'&&v>=100?0:digits):digits;
    const s=fmt(n,Math.max(significant(n),d));
    return (n!==0&&Number(s)===0? n.toExponential(2):s)+(['multiple','pe'].includes(kind)?'×':['vol','change'].includes(kind)?'%':'');
  }
  function extremes(points,months){
    if(!months)return [];
    const periods=new Map();
    for(const p of points){
      const date=p[0],n=1+Math.floor((+date.slice(5,7)-1)/months);
      const label=date.slice(0,4)+(months===3?' Q'+n:months===6?' H'+n:'');
      if(!periods.has(label))periods.set(label,{label,lo:p,hi:p});
      const r=periods.get(label);
      if(p[1]>r.hi[1])r.hi=p;
      if(p[1]<r.lo[1])r.lo=p;
    }
    return Array.from(periods.values());
  }
  function ticks(lo,hi,n,bars){
    if(bars){lo=Math.min(0,lo);hi=Math.max(0,hi);}
    if(lo===hi){const pad=Math.abs(lo)*.04||1;hi+=pad;lo=bars?0:lo-pad;}
    const range=hi-lo;
    const target=range/n,scale=10**Math.floor(Math.log10(target));
    const step=[1,1.5,2,2.5,3,4,5,6,8,10].map(x=>x*scale).find(x=>x>=target*.92)||10*scale;
    const a=Math.floor(lo/step+1e-9),b=Math.ceil(hi/step-1e-9);
    return Array.from({length:b-a+1},(_,i)=>Number(((a+i)*step).toPrecision(12)));
  }
  const ctx=document.createElement('canvas').getContext('2d');
  function measure(s,size,weight=600){
    ctx.font=weight+' '+size+'px system-ui,sans-serif';
    return ctx.measureText(s).width;
  }
  function plot(model,width,height,prefs){
    const {series,kind,bars=false}=model;
    const list=series.flatMap(s=>s.points);
    if(!list.length)return null;
    const values=list.map(p=>p[1]),dates=[...new Set(list.map(p=>p[0]))].sort();
    const start=time(dates[0]),end=time(dates.at(-1)),span=(end-start)/day;
    const compact=width<480,F=prefs.font,weight=prefs.weight, ink='#405a6c',edge='#dbe5ea';
    const cmds=[],grid=(x,y,u,v,c=edge,w=1,dash='')=>cmds.push(['line',x,y,u,v,c,w,dash]);
    const label=(x,y,s,c=ink,align='middle',b=weight,size=F)=>cmds.push(['text',x,y,s,c,align,b,size]);
    const rect=(x,y,w,h,c,r=0)=>cmds.push(['rect',x,y,w,h,c,r]);
    const dot=(x,y,r,c,bg='#ffffff',w=1.2)=>cmds.push(['circle',x,y,r,c,bg,w]);
    const hi=Math.max(...values),lo=Math.min(...values);
    const tick=ticks(lo,hi,Math.max(2,Math.min(6,Math.floor((height-46)/(F*2.6)))),bars);
    const step=tick[1]-tick[0];
    const axisScale=Math.max(Math.abs(tick[0]),Math.abs(tick.at(-1)))>=10000&&step>=100?1000:1;
    let digits=0;
    while(digits<10&&Math.abs(step/axisScale*10**digits-Math.round(step/axisScale*10**digits))>1e-6)digits++;
    const axis=v=>fmt(v/axisScale,digits)+(axisScale===1000?'k':'')+(kind==='vol'?'%':kind==='multiple'?'×':'');
    const left=Math.ceil(Math.max(...tick.map(t=>measure(axis(t),F,weight))))+12;
    const labelSpace=!bars&&prefs.hilo;
    const right=width-9,top=bars?F+9:labelSpace?F+14:F+4;
    const bottom=height-(bars&&lo<0?F*3+10:labelSpace?F*2+18:F*2+9);
    const y=v=>bottom-(v-tick[0])/(tick.at(-1)-tick[0])*(bottom-top);
    const band=(right-left)/dates.length;
    const x=d=>bars?left+(dates.indexOf(d)+.5)*band:(start===end?(left+right)/2:left+(time(d)-start)/(end-start)*(right-left));
    for(const v of tick){
      grid(left,y(v),right,y(v),v===0?'#a4b6c2':edge,v===0?1.25:.8);
      label(left-9,y(v)+F*.34,axis(v),ink,'end');
    }
    const month=(d,mode)=>new Date(d).toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'})+
      (mode==='2-digit'?" '"+d.slice(2,4):' '+d.slice(0,4));
    const dateLabel=d=>span<=130?short(d,false):span>1300?month(d,'2-digit'):month(d,compact?'2-digit':'numeric');
    const barLabel=d=>model.tags?.[d]||d.slice(0,4);
    const maxW=bars?Math.max(...dates.map(d=>measure(barLabel(d),F,weight))):measure(span<=130?'30 Sept':compact||span>1300?"Sept '24":'Sept 2026',F,weight);
    const count=Math.min(dates.length,Math.max(2,Math.floor((right-left)/(maxW+17))+(compact?0:1)));
    const display=new Set();
    for(let i=0;i<count;i++){
      const p=i/Math.max(count-1,1),target=start+p*(end-start);
      const ix=dates.findIndex(d=>time(d)>=target);
      const date=dates[(bars||count===dates.length)?Math.round(p*(dates.length-1)):ix<0?dates.length-1:ix];
      display.add(date);
    }
    let prevEnd=-Infinity;
    const final=dates.at(-1),lastText=bars?barLabel(final):dateLabel(final);
    const finalWidth=measure(lastText,F,weight);
    const finalStart=Math.min(x(final)-finalWidth/2,width-finalWidth-2);
    for(const d of display){
      const s=bars?barLabel(d):dateLabel(d),w=measure(s,F,weight);
      const px=clamp(x(d),left+w/2-5,width-w/2-2);
      if(px-w/2<prevEnd+6||(d!==final&&px+w/2>finalStart-6))continue;
      if(!bars&&x(d)>left+2&&x(d)<right-2)grid(x(d),top,x(d),bottom,'#e2eaee',.8,'3 5');
      label(px,height-5,s);
      prevEnd=px+w/2;
    }
    const occupied=[];
    const linePaths=[];
    function collides(cx,cy,w,h){
      const x0=cx-w/2-2,x1=cx+w/2+2,y0=cy-h/2-2,y1=cy+h/2+2;
      return linePaths.some(run=>run.some(([x,y],i)=>{
        const [a,b]=run[i-1]||run[i];
        if(a>x1||x<x0)return false;
        const at=u=>a===x?y:b+(y-b)*clamp((u-a)/(x-a),0,1);
        const left=at(x0),right=at(x1);
        return Math.min(left,right)<=y1&&Math.max(left,right)>=y0;
      }));
    }
    const mark=(px,py,s,above,color)=>{
      const w=measure(s,F,700)+10,h=F+6;
      if(w>right-left)return;
      const cx=clamp(px,left+w/2,right-w/2),cy=py+(above?-1:1)*(h/2+6);
      if(cy-h/2<0||cy+h/2>height-F-9||occupied.some(([a,b,u])=>Math.abs(cx-a)<(w+u)/2+2&&Math.abs(cy-b)<h+2))return;
      if(collides(cx,cy,w,h))return;
      occupied.push([cx,cy,w]);
      rect(cx-w/2,cy-h/2,w,h,'#ffffff',4);
      label(cx,cy+.34*F,s,color,'middle',700);
    };
    for(const s of series){
      if(!s.points.length)continue;
      const color=s.color;
      if(bars){
        const bw=Math.min(55,band*.64);
        for(const [d,v] of s.points){
          const c=v<0?'#b44539':color;
          rect(x(d)-bw/2,Math.min(y(0),y(v)),bw,Math.abs(y(v)-y(0)),c,Math.min(3,Math.abs(y(v)-y(0))/3));
          const txt=number(v,'amount',true);
          if(band>measure(txt,F,700)+5||d===dates.at(-1)){
            const cx=clamp(x(d),left+measure(txt,F,700)/2,width-3-measure(txt,F,700)/2);
            label(cx,y(v)+(v<0?F+4:-5),txt,c,'middle',700);
          }
        }
        continue;
      }
      let run=[];
      function flush(){
        if(!run.length)return;
        linePaths.push(run);
        if(run.length>1){
          if(kind==='price')cmds.push(['area',[[run[0][0],bottom],...run,[run.at(-1)[0],bottom]],color]);
          cmds.push(['path',run,color,kind==='price'?prefs.line:Math.max(1.4,prefs.line*.79),s.dash||'']);
        }else dot(...run[0],3.5,color);
        run=[];
      }
      let before=null;
      for(const [d,v] of s.points){
        if(before&&(time(d)-time(before)>day*(s.maxGap||8)||s.breaks?.has(d)))flush();
        run.push([x(d),y(v)]);before=d;
      }
      flush();
      if(s.points.length<=24&&s.points.length>1)for(const [d,v] of s.points)dot(x(d),y(v),3.4,color);
      const last=s.points.at(-1);
      dot(x(last[0]),y(last[1]),4.6,color,'#fff',1.6);
    }
    if(!bars&&prefs.hilo){
      for(const s of series){
        const ex=extremes(s.points,prefs.hilo);
        for(const {hi,lo} of ex.reverse()){
          if(hi===lo)continue;
          for(const p of [hi,lo]){
            const high=p===hi,px=x(p[0]),py=y(p[1]);
            const color=kind==='vol'?s.color:high?'#166534':'#a83b32';
            const dense=ex.length*40>right-left;
            if(dense)dot(px,py,2.35,color,'#ffffff',.85);
            else dot(px,py,3.2,'#ffffff',color,1.8);
            if(dense&&p[1]!==Math.max(...s.points.map(q=>q[1]))&&p[1]!==Math.min(...s.points.map(q=>q[1])))continue;
            if(hi[1]===lo[1])continue;
            const format=model.formatKind||kind,t=number(p[1],format,true);
            mark(px,py,t===number((high?lo:hi)[1],format,true)?number(p[1],format):t,high,color);
          }
        }
      }
    }
    return {cmds,width,height,x,y,dates,series,left,right};
  }
  function svg(g,title){
    const q=n=>+n.toFixed(2);
    const points=a=>a.map(([x,y])=>q(x)+','+q(y)).join(' ');
    return `<svg viewBox="0 0 ${g.width} ${g.height}" role="img" aria-label="${esc(title)}">`+
      g.cmds.map(([type,x,y,a,b,c,d,e])=>{
        switch(type){
          case 'rect':return `<rect x="${q(x)}" y="${q(y)}" width="${q(a)}" height="${q(b)}" fill="${c}" rx="${d}"/>`;
          case 'line':return `<line x1="${q(x)}" x2="${q(a)}" y1="${q(y)}" y2="${q(b)}" stroke="${c}" stroke-width="${d}" stroke-dasharray="${e||'none'}"/>`;
          case 'circle':return `<circle cx="${q(x)}" cy="${q(y)}" r="${a}" fill="${b}" stroke="${c}" stroke-width="${d}"/>`;
          case 'text':return `<text x="${q(x)}" y="${q(y)}" font-size="${e}" text-anchor="${c}" fill="${b}" font-weight="${d}">${esc(a)}</text>`;
          case 'area':return `<polygon points="${points(x)}" fill="${y}" fill-opacity=".066"/>`;
          case 'path':return `<polyline points="${points(x)}" fill="none" stroke="${y}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${a}" stroke-dasharray="${b||'none'}"/>`;
        }
      }).join('')+'</svg>';
  }
  window.EquityPlots={plot,svg,short,fmt,number,extremes,esc,clamp};
})();

