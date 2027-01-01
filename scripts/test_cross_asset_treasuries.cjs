// Run from the Hub checkout. Reads the public bundle, writes nothing.
const {observed,modeled}=require('../site/cross-asset-treasuries.js'),path=require('node:path');
const assert=require('node:assert/strict'), crypto=require('node:crypto');
const site=path.resolve(__dirname,'../site');
const prices=require(site+'/data/Bond Prices - Type JSON - 16-Nov-03.10.json');
const cat=require(site+'/data/treasury-catalogue.json');
const E=require(site+'/cross-asset-engine.js');
const checked=Date.parse(prices.checked_at);
const rows=observed(prices,cat,checked);
const expected=['US912810PT97','US912810QW18','US912810UV88','US912810SZ21'];
const near=(a,b)=>assert.ok(Math.abs(a-b)<2e-12, a+' != '+b);
assert.equal(rows.length,5);
assert.match(rows[0].reason,/five-year/);
assert.deepEqual(rows[0].series,[]);
assert.deepEqual(rows.slice(1).map(r=>r.isin),expected);
// Recompute the existing publisher's observation hash including Python's .0 for integer-valued floats.
// The publisher hashes the upstream WSJ page separately. The page bytes are not in the public bundle.
const idFor = q => {
  const json=Object.keys(q).filter(k=>!['retrieved_at','source_sha256','revision_of','observation_id'].includes(k)).sort()
    .map(k=>JSON.stringify(k)+':'+JSON.stringify(q[k])+(Number.isInteger(q[k])?'.0':'')).join(',');
  return crypto.createHash('sha256').update('{'+json+'}').digest('hex').slice(0,24);
};
const val=(s,d)=>s.find(p=>p.date===d).value;
const ret=(s,a,b)=>val(s,b)/val(s,a)-1;
let marks=0;
for(const row of rows.slice(1)) {
 const records=prices.history[row.isin];
 const dates=records.map(q=>q.date);
 const term=i=>(Date.parse(i.maturity)-Date.parse('2026-11-30'))/31556952000;
 const candidates=prices.instruments.filter(i=>i.source==='WSJ'&&prices.history[i.isin]?.length&&
    ['2026-11-27','2026-12-11','2026-12-17'].every(d=>prices.history[i.isin].some(q=>q.date===d)));
 const dist=i=>Math.abs(term(i)-row.years);
 assert.equal(candidates.sort((i,j)=>dist(i)-dist(j))[0].isin,row.isin);
 assert.equal(row.reason,'');
 assert.ok(row.series.length>=22);
 assert.deepEqual(row.priceSeries.map(p=>p.date),dates);
 assert.deepEqual(row.series.map(p=>p.date),dates);
 assert(!dates.includes('2026-11-30'));
 assert.ok(row.series.at(-1).date>='2026-12-17');
 for(const q of records) {
   assert.equal(idFor(q),q.observation_id);
   near(val(row.priceSeries,q.date),(q.ask+q.bid)/2);
   marks++;
 }
 const mid=d=>val(row.priceSeries,d);
 const c=row.coupon/2;
 // Both dates fall in one coupon period, so the chained index must telescope.
 const seasonal=row.maturity.endsWith('05-15');
 const dirty=(d,elapsed)=>mid(d)+c*elapsed/(seasonal?181:184);
 const a='2026-11-27', b='2026-12-11';
 const ratio=dirty(b,seasonal?26:118)/dirty(a,seasonal?12:104)-1;
 near(ret(row.series,a,b),ratio);
 const engine={basis:'total',values:new Map(row.series.map(p=>[p.date,p.value]))};
 near(E.change(engine,[a,b],'total'),ratio);
 assert.equal(E.change(engine,['2026-11-30','2026-12-17'],'total'),null);
 assert.equal(E.change(engine,[a,b],'price'),null);
 if (seasonal) {
   // The 15 Nov 2026 coupon falls on Sunday, between Friday and Monday quotes.
   const old=mid('2026-11-13')+c*182/184;
   const now=mid('2026-11-16')+c/181;
   near(ret(row.series,'2026-11-13','2026-11-16'),(now+c)/old-1);
 }
 console.log(row.isin,term(row).toFixed(4),'years', '27 Nov to 11 Dec clean %',100*ret(row.priceSeries,a,b),'total %',100*ratio);
}
const isin=expected[0];
for (const breakIt of [
 (p,c)=>{p.instruments.find(x=>x.isin===isin).id=expected[1];},
 (p,c)=>{c.instruments.find(x=>x[0]===isin)[2]=4.5;},
 (p,c)=>{c.instruments.push(c.instruments.find(x=>x[0]===isin));},
 (p,c,q)=>{q.source='not WSJ';},
 (p,c,q)=>{q.bid_raw='99.3200';},
 (p,c,q)=>{q.ask=q.bid-1;},
 (p,c,q)=>{q.observed_at='2026-11-30';},
 (p,c,q)=>{q.source_sha256='';},
 (p,c,q)=>{q.retrieved_at=q.date+'T16:45:00Z';},
 // Always exceed this snapshot's check time, including after year-end.
 (p,c,q)=>{q.retrieved_at=new Date(checked+1000).toISOString().replace('.000Z','Z');},
 (p,c,q)=>{p.history[isin].splice(1,0,q);},
 (p,c,q)=>{p.latest[isin].source_sha256='b'.repeat(64);}
]) {
 const p=structuredClone(prices),c=structuredClone(cat);
 breakIt(p,c,p.history[isin][0]);
 const result=observed(p,c,checked)[1];
 assert(result.reason);
 assert.deepEqual(result.series,[]);
 assert.deepEqual(result.priceSeries,[]);
}
const fix=structuredClone(prices);
const original=fix.history[isin][1];
const revised={...original,revision_of:original.observation_id,bid:original.bid-1,bid_raw:'97.2620'.replace('97.','96.')};
revised.observation_id=idFor(revised);
fix.history[isin].splice(2,0,revised);
const revisedRow=observed(fix,cat,checked)[1];
assert.equal(revisedRow.priceSeries.length,prices.history[isin].length);
near(val(revisedRow.priceSeries,original.date),(revised.bid+revised.ask)/2);
console.log('PASS',marks,'verified observation IDs, four nearest issues, one five-year gap, actual/actual cash, same-ISIN returns, missing dates, mixed bases, 12 malformed inputs, revision handling.');



const curve=require(site+'/data/cross-asset-zero-curve.json');
const shock=(a,b,gap='2026-12-07')=>modeled({...curve,levels:[['2026-12-04',...Array(10).fill(a)],[gap,...Array(10).fill(b)]]});
const moves=rs=>rs.map(r=>r.series[1].value/100-1);
assert.deepEqual(moves(shock(0,0)),[0,0,0,0,0]);
for(const r of moves(shock(4,4)))near(r,Math.exp(.04*3/365.2425)-1);
const rise=moves(shock(4,5));assert.ok(rise[4]<rise[0]&&rise[0]<0);
assert.equal(shock(4,5,'2026-12-11')[0].series.length,1);
assert.deepEqual(modeled({...curve,unit:'yield change'}),[]);
assert.equal(modeled(curve).length,5);
console.log('PASS Fed curve · flat, carry, duration, gap and units');
