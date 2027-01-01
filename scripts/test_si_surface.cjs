'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const read=name=>fs.readFileSync(require.resolve('../site/'+name),'utf8');
const {grid,price,support,patch,scenarios}=require('../site/si-surface-model.js');
const raw=read('si-surface-data.json'), book=JSON.parse(raw);
const hash=enc=>createHash('sha256').update(raw).digest(enc);
assert.equal(hash('hex'),'ccec534fe57082fd95236c534af1695172b32ceb2424f29c5c8d1d8e91b0b4b0');
assert.ok(read('si-surface.js').includes("integrity:'sha256-"+hash('base64')+"'"));
assert.ok(!read('morning-desk.js').includes('si-surface-data'));
assert.equal(book.observations,null);
assert.equal(book.asOf,null);
assert.throws(()=>scenarios({...book,observations:[]},'USD'));
assert.throws(()=>scenarios(book,'unknown'));
const groups=scenarios(book,'USD'),other=scenarios(book,'SGD');
assert.equal(groups.length,book.months.length*book.volatilityPct.length*book.barrierPct.length);
const close=(a,b,tol=1e-9)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<tol);
const main=groups[0];
assert.equal(price(main,8.1,100),null);
assert.equal(price(main,5,NaN),null);
assert.equal(price(main,null,95),null);
const sparse={points:[[2,90,50],[3,90,60],[3,100,65]]};
assert.equal(price(sparse,2.5,95),null);
assert.equal(price(sparse,2,100),null);
close(price(sparse,2.5,90),55);
// Independent integration over two independent half-period shocks. Check
// expected coupon vs loss without the conditional distribution used by the UI.
function independent(group,annual,call) {
  const s=group.vol/100*Math.sqrt(group.months/24), strike=price(group,annual,call)/100;
  const weight=z=>Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);
  const end=(Math.log(call/100)+s*s/2)/s;
  let surviving=0,loss=0;
  const dx=(end+9)/600;
  for(let i=0;i<600;i++){
    const x=-9+(i+.5)*dx, first=Math.exp(s*x-s*s/2), p=weight(x)*dx;
    surviving+=p;
    const ymax=(Math.log(Math.min(strike,group.ki/100)/first)+s*s/2)/s;
    const dy=(Math.min(9,ymax)+9)/600;
    for(let j=0;j<600;j++){
      const y=-9+(j+.5)*dy;
      loss+=p*weight(y)*dy*(1-first*Math.exp(s*y-s*s/2)/strike);
    }
  }
  close(loss,annual/100*(group.months/24)*(1+surviving),0.00001);
}
let points=0,patches=0,interior=0,seams=0;
for(const [index,g] of groups.entries()) {
  assert.deepEqual(g.points,other[index].points);
  assert.equal(g.points.length,book.callPct.length*book.couponPct.length);
  independent(g,6,100);
  const {coupons,kos,cells,rows}=grid(g);
  for(const [c,k,z] of g.points){
    assert.ok(z>=45&&z<=110);
    assert.equal(price(g,c,k),z);
    assert.equal(support(g,c,k).length,1);points++;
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
console.log('PASS illustrative surface',{points,patches,interior,seams});
