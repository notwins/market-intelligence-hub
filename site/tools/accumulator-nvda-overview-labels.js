(() => {
  'use strict';
  const namespace = 'http://www.w3.org/2000/svg';

  function element(tag, attributes, value) {
    const node = document.createElementNS(namespace, tag);
    for (const [name, attr] of Object.entries(attributes)) node.setAttribute(name, attr);
    if (value) node.textContent = value;
    return node;
  }

  function pointOnLine(points, x) {
    const index = points.findIndex(point => point[0] >= x);
    if (index <= 0) return points[index === 0 ? 0 : points.length - 1];
    const [x0,y0] = points[index - 1];
    const [x1,y1] = points[index];
    return [x,y0+(y1-y0)*(x-x0)/(x1-x0 || 1)];
  }

  function mount(scroll) {
    let svg, chart, pending;

    function update() {
      if (!svg?.isConnected || !scroll.clientWidth) return;
      const {labels,earnings,top,bottom,startX,historyEnd,simulationEnd,issuer} = chart;
      const left = scroll.scrollLeft+5;
      const right = Math.min(scroll.scrollLeft+scroll.clientWidth-5,Number(svg.getAttribute('width'))-5);
      const layer = svg.querySelector('.overview-line-labels');
      const watermarks = svg.querySelector('.overview-watermarks');
      layer.replaceChildren();
      watermarks.replaceChildren();
      for (const tick of svg.querySelectorAll('[data-overview-tick]')) {
        const {x,width} = tick.getBBox();
        tick.style.visibility = x>=left && x+width<=right ? '' : 'hidden';
      }
      const occupied = [...svg.querySelectorAll('text')].map(text=>text.getBBox())
        .filter(box=>box.x+box.width>=left && box.x<=right);
      const fits = (x,y,w,h) => x>=left && x+w<=right && y>=top && y+h<=bottom &&
        !occupied.some(box=>x<box.x+box.width+6 && x+w+6>box.x && y<box.y+box.height+5 && y+h+5>box.y);

      for (const [value,start,end] of [['NVDA',0,historyEnd],[issuer,startX,simulationEnd]]) {
        const begin = Math.max(left,start), finish = Math.min(right,end);
        if (finish-begin<58) continue;
        const mark = element('text',{x:(begin+finish)/2,y:bottom-12},value);
        watermarks.append(mark);
        occupied.push(mark.getBBox());
      }

      const visibleEarnings = earnings.filter(x=>x>=left && x<=right).sort((a,b)=>a-b);
      const items = visibleEarnings.length
        ? [...labels,{kind:'earnings',title:'Earnings',points:visibleEarnings.map(x=>[x,bottom-45])}]
        : labels;
      for (const {kind,title,short,points} of items) {
        if (!points.length) continue;
        const start = Math.max(left,points[0][0]), end = Math.min(right,points.at(-1)[0]);
        if (start>end) continue;
        const group = element('g',{class:kind,'data-series-label':kind});
        const text = element('text',{class:'overview-line-label'},right-left<450 ? short || title : title);
        group.append(text);
        layer.append(group);
        const {y:fontTop,width,height} = text.getBBox();
        if (width>right-left) {
          group.remove();
          continue;
        }

        const anchors = kind==='earnings' ? points.slice().reverse() :
          [.78,.52,.24,.96,.06].map(fraction=>pointOnLine(points,start+(end-start)*fraction));
        let position;
        for (const dy of [-5,18,-24,38,-44,57,-64]) {
          for (const [anchorX,anchorY] of anchors) {
            const x = Math.max(left,Math.min(right-width,anchorX-width/2));
            const y = anchorY+dy;
            if (fits(x,y+fontTop,width,height)) {
              position = {x,y,anchorX,anchorY};
              break;
            }
          }
          if (position) break;
        }
        if (!position) {
          group.remove();
          continue;
        }
        const {x,y,anchorX,anchorY} = position;
        text.setAttribute('x',x);
        text.setAttribute('y',y);
        const edge = y<anchorY ? y+fontTop+height+2 : y+fontTop-2;
        if (Math.abs(edge-anchorY)>3) {
          group.prepend(element('line',{x1:anchorX,y1:anchorY,x2:Math.max(x,Math.min(x+width,anchorX)),y2:edge}));
        }
        occupied.push({x,y:y+fontTop,width,height});
      }
    }

    scroll.addEventListener('scroll',()=>{
      if (pending) return;
      pending = requestAnimationFrame(()=>{
        pending = null;
        update();
      });
    },{passive:true});
    document.fonts.ready.then(update);

    return {
      update,
      render(plot, geometry) {
        svg = plot;
        chart = geometry;
        svg.append(element('g',{class:'overview-line-labels'}));
        update();
      }
    };
  }

  window.AccumulatorNvdaOverviewLabels = {mount};
})();
