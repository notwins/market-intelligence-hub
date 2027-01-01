/* SI pricing. All arguments and results use percentage points. */
(function (scope) {
  'use strict';
  const cache = new WeakMap();
  const sorted = a => [...new Set(a)].sort((x,y) => x-y);
  const clamp = (n,lo,hi) => Math.max(lo,Math.min(n,hi));

  // PCHIP derivatives on one uninterrupted run of model points.
  function slopes(x,y) {
    const h = x.slice(1).map((v,i) => v-x[i]);
    const d = h.map((v,i) => (y[i+1]-y[i])/v);
    if (!d.length) return [0];
    if (d.length === 1) return [d[0],d[0]];
    function end(a,b,f,g) {
      const v = ((2*a+b)*f-a*g)/(a+b);
      if (v*f <= 0) return 0;
      return f*g < 0 && Math.abs(v) > 3*Math.abs(f) ? 3*f : v;
    }
    const last=d.length-1;
    return x.map((_,i) => {
      if (!i) return end(h[0],h[1],d[0],d[1]);
      if (i>last) return end(h[last],h[last-1],d[last],d[last-1]);
      if (d[i]*d[i-1] <= 0) return 0;
      const a=2*h[i]+h[i-1], b=h[i]+2*h[i-1];
      return (a+b)/(a/d[i-1]+b/d[i]);
    });
  }

  function grid(group) {
    if (cache.has(group)) return cache.get(group);
    const coupons=sorted(group.points.map(p=>p[0])), kos=sorted(group.points.map(p=>p[1]));
    // On the fine grids an absent whole coupon level is a break too.
    if (coupons.length>=5 && coupons[1]-coupons[0]===1) {
      for (let i=1;i<coupons.length;i++) if(coupons[i]-coupons[i-1]>1) coupons.splice(i,0,coupons[i-1]+1);
    }
    const rows = coupons.map(()=>kos.map(()=>null));
    for (const [c,k,z] of group.points) {
      const r=rows[coupons.indexOf(c)], j=kos.indexOf(k);
      if (r[j]) throw new Error('Duplicate pricing point');
      r[j]={c,k,z,dc:0,dk:0};
    }
    function derive(nodes,key) {
      let run=[];
      for (const p of [...nodes,null]) {
        if (p) { run.push(p); continue; }
        if (run.length) {
          const s=slopes(run.map(n=>n[key]),run.map(n=>n.z));
          run.forEach((n,i)=>{ n['d'+key]=s[i]; });
          run=[];
        }
      }
    }
    rows.forEach(row=>derive(row,'k'));
    kos.forEach((_,i)=>derive(rows.map(row=>row[i]),'c'));
    const cells=[];
    for (let i=1;i<coupons.length;i++) for(let j=1;j<kos.length;j++) {
      const corners=[rows[i-1][j-1],rows[i][j-1],rows[i-1][j],rows[i][j]];
      if (corners.every(Boolean)) cells.push(corners);
    }
    const result={coupons,kos,rows,cells};
    cache.set(group,result);
    return result;
  }

  function bounds(axis,x) {
    if (!Number.isFinite(x) || x<axis[0] || x>axis.at(-1)) return null;
    const i=axis.findIndex(v=>v>=x);
    return axis[i]===x ? [i] : [i-1,i];
  }
  function support(group,c,k) {
    const {coupons,kos,rows}=grid(group);
    const ci=bounds(coupons,c), kj=bounds(kos,k);
    if (!ci || !kj) return [];
    const nodes=kj.flatMap(j=>ci.map(i=>rows[i][j]));
    return nodes.every(Boolean) ? nodes : [];
  }
  function cubic(a,b,c,d,t) {
    const u=1-t;
    return u*u*u*a + 3*u*t*(u*b+t*c) + t*t*t*d;
  }
  // Bicubic Bezier patch. Each edge is its own PCHIP curve, shared by
  // adjacent cells. Bound the interior handles to the four calculated strikes.
  function patch([a,b,d,e],u,v) {
    const x=(b.c-a.c)/3, y=(d.k-a.k)/3;
    const lo=Math.min(a.z,b.z,d.z,e.z), hi=Math.max(a.z,b.z,d.z,e.z);
    const control=(p,i,j)=>clamp(p.z+i*x*p.dc+j*y*p.dk,lo,hi);
    return cubic(
      cubic(a.z,a.z+x*a.dc,b.z-x*b.dc,b.z,u),
      cubic(a.z+y*a.dk,control(a,1,1),control(b,-1,1),b.z+y*b.dk,u),
      cubic(d.z-y*d.dk,control(d,1,-1),control(e,-1,-1),e.z-y*e.dk,u),
      cubic(d.z,d.z+x*d.dc,e.z-x*e.dc,e.z,u),v);
  }
  function price(group,c,k) {
    const nodes=support(group,c,k);
    if (!nodes.length) return null;
    const [a,b,d]=nodes;
    if (nodes.length===1) return a.z;
    if (nodes.length===4) return patch(nodes,(c-a.c)/(b.c-a.c),(k-a.k)/(d.k-a.k));
    const key=a.c===b.c?'k':'c', dx=b[key]-a[key];
    return cubic(a.z,a.z+dx*a['d'+key]/3,b.z-dx*b['d'+key]/3,b.z,((key==='c'?c:k)-a[key])/dx);
  }
  // Unit initial level. A single midpoint call and a final European barrier.
  // Midpoint and terminal standardized log returns have correlation 1/sqrt(2).
  const density=x=>Math.exp(-x*x/2)/Math.sqrt(2*Math.PI);
  function normal(x){
    const a=Math.abs(x), t=1/(1+.2316419*a);
    const tail=density(a)*t*(.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+1.330274429*t))));
    return x<0 ? tail : 1-tail;
  }
  function balance(vol,months,ki,ko) {
    const years=months/12, v=vol/100*Math.sqrt(years), h=v/Math.SQRT2;
    const threshold=(Math.log(ko/100)+h*h/2)/h;
    const couponYears=years*(1+normal(threshold))/2;
    // Integrate the joint mass of terminal levels below KI and no earlier call.
    const upper=(Math.log(ki/100)+v*v/2)/v;
    const dx=(upper+9)/512, mass=[0], value=[0], levels=[];
    for(let i=0;i<512;i++) {
      const z=-9+(i+.5)*dx, s=Math.exp(v*z-v*v/2);
      const weight=dx*density(z)*normal(Math.SQRT2*threshold-z);
      mass.push(mass[i]+weight);
      value.push(value[i]+weight*s);
      levels.push(s);
    }
    function loss(strike) {
      const price=strike/100;
      let lo=0,hi=levels.length;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(levels[mid]<price)lo=mid+1;else hi=mid;
      }
      return mass[lo]-value[lo]/price;
    }
    return coupon=>{
      const target=coupon/100*couponYears;
      let lo=45, hi=110;
      if (loss(lo)>target || loss(hi)<target) return null;
      for(let i=0;i<42;i++){
        const mid=(lo+hi)/2;
        if(loss(mid)<target)lo=mid;else hi=mid;
      }
      return (lo+hi)/2;
    };
  }
  // The public route accepts a fixed configuration only. Never use observations,
  // local saves, dates, identifiers or remote series as inputs.
  function scenarios(settings,ccy){
    if(settings?.schema!=='si-illustration/1'||settings.observations!==null||!settings.currencies.includes(ccy)){
      throw new Error('Invalid illustration settings');
    }
    const groups=[];
    for(const vol of settings.volatilityPct)for(const months of settings.months)for(const ki of settings.barrierPct) {
      const points=[];
      for(const ko of settings.callPct) {
        const strike=balance(vol,months,ki,ko);
        for(const c of settings.couponPct){
          const s=strike(c);
          if(Number.isFinite(s))points.push([c,ko,s]);
        }
      }
      groups.push({vol,months,ki,ccy,points});
    }
    return groups;
  }
  const api={price,grid,support,patch,scenarios};
  if (typeof module==='object') module.exports=api;
  else scope.SISurface=api;
})(globalThis);
