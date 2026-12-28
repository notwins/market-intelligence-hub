/* Shared SVG projection for the NVDA accumulator workspace and pricing page.
   Bind the scale to the complete source grid, not the hovered or filtered row. */
(function(root) {
 'use strict';
 root.AccumulatorQuotePlot=function(allQuotes,tenorColours,quoteKey,alpha=false) {
  const attribute=alpha?'data-surface-key':'data-quote';
  const strikeFloor = Math.floor(Math.min(85, ...allQuotes.map(q => q.cents / 100)) / 5) * 5;
  const strikeCeiling = Math.ceil(Math.max(100, ...allQuotes.map(q => q.cents / 100)) / 5) * 5;
  const strikeMidpoint = (strikeFloor + strikeCeiling) / 2;
  const strikeTicks = Array.from({length: (strikeCeiling - strikeFloor) / 5 + 1}, (_, i) => strikeFloor + i * 5);
  function projectPoint(ko, guarantee, strike, camera) {
    const a = camera.turn * Math.PI / 180, e = camera.tilt * Math.PI / 180;
    const x = (ko - 117.5) / 12.5 * 112;
    const y = (guarantee - 2) * 87;
    const z = (strike - strikeMidpoint) / (strikeCeiling - strikeMidpoint) * 79;
    const depth = x * Math.sin(a) - y * Math.cos(a);
    return {x:228 + x*Math.cos(a) + y*Math.sin(a),
            y:167 + depth*Math.sin(e) - z*Math.cos(e), depth:depth*Math.cos(e)+z*Math.sin(e)};
  }
  return function makePlot(quotes, camera, selection) {
    const a = camera.turn*Math.PI/180;
    const nearX = Math.sin(a)>=0?130:105, farX = 235-nearX;
    const nearY = Math.cos(a)>=0?1:3, farY = 4-nearY;
    const leftX = Math.cos(a)>=0?105:130, leftY=Math.sin(a)>=0?1:3;
    const pt = (x,y,z) => projectPoint(x,y,z,camera);
    const xy = p => p.x.toFixed(2)+','+p.y.toFixed(2);
    const line = (u,v,stroke,w=1,extra='')=>'<line x1="'+u.x+'" y1="'+u.y+'" x2="'+v.x+'" y2="'+v.y+'" stroke="'+stroke+'" stroke-width="'+w+'" '+extra+'/>';
    const face = (points,fill)=>'<polygon points="'+points.map(xy).join(' ')+'" fill="'+fill+'"/>';
    const txt = (p,t,anchor='middle',size=12,weight=500,fill='#4c6068')=>'<text x="'+p.x+'" y="'+p.y+'" text-anchor="'+anchor+'" font-family="Arial, sans-serif" font-size="'+size+'" font-weight="'+weight+'" fill="'+fill+'">'+t+'</text>';
    const grid='#cfd8cf', axis='#a8b7ab';
    const koTicks = [105, 110, 115, 120, 125, 130];
    const guaranteeTicks = [1, 2, 3];
    const parts = ['<g aria-hidden="true" pointer-events="none">'];
    if (camera.axis) {
      const byKnockOut = camera.axis === 'ko';
      const ticks = byKnockOut ? koTicks : guaranteeTicks;
      const axisPoint = (tick, strike) => byKnockOut ? pt(tick, 2, strike) : pt(117.5, tick, strike);
      const left = ticks[0], right = ticks.at(-1);
      parts.push(face([axisPoint(left,strikeFloor),axisPoint(right,strikeFloor),axisPoint(right,strikeCeiling),axisPoint(left,strikeCeiling)],'#f2f3ee'));
      for (const z of strikeTicks) {
        const p = axisPoint(left,z);
        parts.push(line(p,axisPoint(right,z),grid),txt({x:p.x-8,y:p.y+3},z+'%','end',12));
      }
      for (const tick of ticks) {
        const p = axisPoint(tick,strikeFloor);
        parts.push(line(p,axisPoint(tick,strikeCeiling),grid),txt({x:p.x,y:p.y+19},tick+(byKnockOut?'%':'m'),'middle',12));
      }
      const base = axisPoint(left,strikeFloor), top = axisPoint(left,strikeCeiling);
      parts.push(line(base,top,axis,1.5),line(base,axisPoint(right,strikeFloor),axis,1.5));
      parts.push(txt({x:top.x,y:top.y-14},'Strike','end',13,700));
      parts.push(txt({x:228,y:base.y+41},byKnockOut?'Knock-out':'Guarantee','middle',13,700));
    } else {
      parts.push(face([pt(105,1,strikeFloor),pt(130,1,strikeFloor),pt(130,3,strikeFloor),pt(105,3,strikeFloor)],'#edf0e9'),
                 face([pt(105,farY,strikeFloor),pt(130,farY,strikeFloor),pt(130,farY,strikeCeiling),pt(105,farY,strikeCeiling)],'#f2f3ee'),
                 face([pt(farX,1,strikeFloor),pt(farX,3,strikeFloor),pt(farX,3,strikeCeiling),pt(farX,1,strikeCeiling)],'#f5f5ef'));
      for (const x of koTicks) {
        parts.push(line(pt(x,1,strikeFloor),pt(x,3,strikeFloor),grid),line(pt(x,farY,strikeFloor),pt(x,farY,strikeCeiling),grid,.8));
      }
      for (const y of guaranteeTicks) {
        parts.push(line(pt(105,y,strikeFloor),pt(130,y,strikeFloor),grid),line(pt(farX,y,strikeFloor),pt(farX,y,strikeCeiling),grid,.8));
      }
      for (const z of strikeTicks) {
        parts.push(line(pt(farX,1,z),pt(farX,3,z),grid,.8),line(pt(105,farY,z),pt(130,farY,z),grid,.8));
      }
      parts.push(line(pt(leftX,leftY,strikeFloor),pt(leftX,leftY,strikeCeiling),axis,1.5),line(pt(105,nearY,strikeFloor),pt(130,nearY,strikeFloor),axis,1.2),line(pt(nearX,1,strikeFloor),pt(nearX,3,strikeFloor),axis,1.2));
      for(const z of strikeTicks){
        const p=pt(leftX,leftY,z);parts.push(txt({x:p.x-8,y:p.y+3},z+'%','end',11));
      }
      const ztop=pt(leftX,leftY,strikeCeiling);
      parts.push(txt({x:ztop.x-5,y:ztop.y-10},'Strike','end',12,700));
      for(const x of koTicks) {
        const p=pt(x,nearY,strikeFloor);parts.push(txt({x:p.x,y:p.y+15},x+'%','middle',11));
      }
      const xmid=pt(117.5,nearY,strikeFloor);
      parts.push(txt({x:xmid.x,y:xmid.y+37},'Knock-out','middle',13,700));
      const frontMid=pt(nearX,2,strikeFloor);
      const way=frontMid.x>228?1:-1;
      for(const y of guaranteeTicks) {
        const p=pt(nearX,y,strikeFloor);parts.push(txt({x:p.x+way*15,y:p.y-1},y+'m',way>0?'start':'end',11));
      }
      parts.push(txt({x:frontMid.x+way*26,y:frontMid.y+23},'Guarantee',way>0?'start':'end',12,700));
    }
    parts.push('</g>');
    const edges=[];
    function addEdges(fixed, varying, dash) {
      const groups=new Map();
      for (const quote of quotes) {
        const key = quote.tenor + '-' + quote[fixed];
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(quote);
      }
      for(const entries of groups.values()){
        entries.sort((u,v)=>u[varying]-v[varying]);
        for(let i=1;i<entries.length;i++){
          const q=entries[i-1],r=entries[i];
          const u=pt(q.ko,q.g,q.cents/100),v=pt(r.ko,r.g,r.cents/100);
          const style = 'data-tenor-line="'+q.tenor+'" pointer-events="none"'+(dash?' stroke-dasharray="5 4"':'');
          edges.push({d:(u.depth+v.depth)/2,html:line(u,v,tenorColours.get(q.tenor),2.15,style)});
        }
      }
    }
    addEdges('g','ko',true);addEdges('ko','g',false);
    const marks = quotes.map(q => ({q, p:pt(q.ko,q.g,q.cents/100), selected:quoteKey(q) === selection}))
      .sort((a,b) => Number(a.selected)-Number(b.selected) || a.p.depth-b.p.depth);
    const selected = marks.find(mark => mark.selected);
    if (selected) {
      const {q,p} = selected;
      parts.push(line(pt(q.ko,q.g,strikeFloor),p,'#94634c',1.5,'stroke-dasharray="3 3" pointer-events="none"'));
    }
    parts.push(...edges.sort((a,b)=>a.d-b.d).map(e=>e.html));
    for (const {q,p,selected} of marks) {
      const title = q.tenor+'-month contract, '+q.ko+'% knock-out, '+q.g+'-month guarantee, '+(q.cents/100).toFixed(2)+'% strike';
      parts.push('<g '+attribute+'="'+quoteKey(q)+'" role="button" aria-label="'+title+'" aria-pressed="'+selected+'" tabindex="'+(alpha&&!selected?'-1':'0')+'"><title>'+title+'</title><circle cx="'+p.x+'" cy="'+p.y+'" r="13" fill="transparent" pointer-events="all"/>');
      if (selected) parts.push('<circle cx="'+p.x+'" cy="'+p.y+'" r="8.2" fill="none" stroke="#a26647" stroke-width="2.2"/>');
      parts.push('<circle cx="'+p.x+'" cy="'+p.y+'" r="5.6" fill="'+tenorColours.get(q.tenor)+'" stroke="#fffefa" stroke-width="1.6"/></g>');
    }
    return parts.join('');
  };
 };
})(window);
