'use strict';
const assert=require('node:assert/strict');
const {grid,price,support,patch}=require('../site/si-surface-model.js');
const book=require('../site/si-surface-data.json');
const {groups}=book;
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-9, a+' ≠ '+b);
const main=groups[0];
assert.equal(book.date,'2026-12-31');
assert.deepEqual([main.time,main.ccy,main.days,main.ki],['14:18','USD',14,60]);
assert.deepEqual(main.basket,['NVDA','TSM','BABA','GOOGL']);
assert.equal(groups.length,27);
assert.equal(groups.reduce((n,g)=>n+g.rfqs,0),1016);
assert.equal(groups.reduce((n,g)=>n+g.koCurves.length+g.couponCurves.length,0),72);
close(price(main,12.5,98),73.97282826912306);
close(price(main,12,98),72.44);
close(price(main,13,98),75.55);
assert.equal(price(main,16,92),null);
assert.equal(price(main,8.1,87.5),null);
assert.equal(price(main,11,NaN),null);
assert.equal(price(main,null,95),null);
const two=groups.find(g=>g.time==='13:19'&&g.ki===70);
assert.equal(price(two,12,100),null);
assert.equal(price(two,11.5,100),null);
const detached=groups.find(g=>g.time==='13:39'&&g.basket.length===3&&g.ki===70);
assert.equal(price(detached,10,99),null);
assert.equal(price(detached,10.25,98),null);
assert.equal(price(groups[2],6,100),47.99);
assert.equal(price(groups[2],6,99),null);
assert.equal(price(groups[1],16,92),110);
const allowed='time basket ccy ki step upfront days settlement expiry maturity rfqs points couponCurves koCurves'.split(' ').sort();
let observed=0,patches=0,interior=0,seams=0;
for(const g of groups) {
  assert.deepEqual(Object.keys(g).sort(),allowed);
  assert.ok(g.basket.every(s=>['NVDA','TSM','BABA','GOOGL','MSFT','AMZN'].includes(s)));
  assert.match(g.time,/^\d\d:\d\d$/);
  assert.ok(['SGD','USD'].includes(g.ccy));
  const {coupons,kos,cells,rows}=grid(g);
  for(const point of g.points){
    assert.ok(point.length===3&&point.every(Number.isFinite));
    const [c,k,z]=point;
    assert.equal(price(g,c,k),z);
    assert.equal(support(g,c,k).length,1);observed++;
  }
  for(const [c,k] of [[coupons[0]-0.01,kos[0]],[coupons.at(-1)+0.01,kos.at(-1)],[coupons[0],kos[0]-0.01],[coupons.at(-1),kos.at(-1)+0.01]]) {
    assert.equal(price(g,c,k),null);
  }
  rows.forEach((row,i)=>row.forEach((node,j)=>{
    if(!node)assert.equal(price(g,coupons[i],kos[j]),null);
    if(i&&j&&!(node&&row[j-1]&&rows[i-1][j]&&rows[i-1][j-1])) {
      assert.equal(price(g,(coupons[i]+coupons[i-1])/2,(kos[j]+kos[j-1])/2),null);
    }
  }));
  for(const cell of cells){
    const [a,b,d]=cell, strikes=cell.map(p=>p.z);
    patches++;
    for(let i=0;i<=10;i++) for(let j=0;j<=10;j++) {
      const x=i/10,y=j/10,c=a.c+x*(b.c-a.c),k=a.k+y*(d.k-a.k);
      const z=price(g,c,k);
      close(z,patch(cell,x,y));
      assert.ok(z>=Math.min(...strikes)-1e-9 && z<=Math.max(...strikes)+1e-9);
      if(i*j*(10-i)*(10-j))interior++;else seams++;
    }
  }
}
assert.equal(observed,924);
console.log('PASS SI 3D pricing',{observed,patches,interior,seams});
