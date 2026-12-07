const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const tools = path.join(__dirname, '../site/tools');
const read = name => fs.readFileSync(path.join(tools, name), 'utf8');
const model = [...read('nvda-options.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
 .map(match => match[1]).find(source => source.includes('function run(spec,path,p'));
const sandbox = vm.createContext({assert});
for (const source of [read('nvda-paired-strategies.js'), model, read('nvda-strategy-parameters.js')]) {
 vm.runInContext(source, sandbox);
}
vm.runInContext(`
const find = id => specs.find(spec=>spec.id===id);
const flat = (price,days=21) => Array(days+1).fill(price);
const result = (id,prices,overrides={}) => run(find(id),prices,{...defaults(),cashRate:0,...overrides},true);
const kos = report => report.events.filter(event=>event.x.startsWith('KO · '));
assert.equal(pairedPresets.length,10);
assert.equal(new Set(specs.map(spec=>spec.id)).size,40);

const acc = result('accPlain120',flat(180));
assert.equal(acc.snapshot.firstKO,0);
assert.equal(acc.snapshot.purchased,555);
assert.equal(acc.snapshot.active,null);
assert.equal(acc.snapshot.reserve,0);
assert.equal(kos(acc).length,1);
assert.equal(kos(acc)[0].d,0);
assert.match(kos(acc)[0].x,/Daily accrued 0, guaranteed 555/);
const dec = result('dec110',flat(135));
assert.equal(dec.snapshot.firstKO,0);
assert.equal(dec.snapshot.delivered,498);
assert.equal(dec.snapshot.active,null);
assert.equal(kos(dec)[0].d,0);
assert.match(kos(dec)[0].x,/Daily accrued 0, guaranteed 498/);
for(const [id,close] of [['accPlain120',179.99],['dec110',135.01]]){
 assert.equal(result(id,flat(close)).snapshot.firstKO,null);
}
assert.equal(result('accPlain120',flat(180),{monitor:'monthly'}).snapshot.firstKO,21);
assert.equal(result('dec110',flat(135),{monitor:'monthly'}).snapshot.firstKO,21);

const rollover = result('acc110',flat(170));
assert.equal(rollover.snapshot.firstKO,0);
assert.equal(rollover.snapshot.active.start,0);
assert.equal(rollover.snapshot.active.bar,187);
assert.equal(rollover.snapshot.rolls,1);
assert.equal(kos(rollover).length,1);
const scenario = scenarioPath({...defaults(),tradeClose:180},150,1,'steady',{});
assert.equal(scenario[0],180);
assert.equal(scenario.at(-1),150);

assert.equal(result('pair-range',flat(150)).snapshot.pairShortfall,38580);
assert.equal(result('pair-offset',flat(150)).snapshot.pairShortfall,108240);
const matched = result('pair-range',flat(150),{capital:400000});
assert.equal(matched.snapshots[0].committedShares,1188);
assert.equal(matched.snapshots[0].decCommittedShares,1188);
assert.equal(matched.events.filter(event=>event.d===21&&event.x.startsWith('Monthly settlement')).length,2);
const crash = result('pair-range',[150,125,...flat(150)],{capital:400000});
assert.equal(crash.snapshot.firstKO,1);
assert.equal(crash.snapshot.overlay,null);
assert.equal(crash.snapshot.delivered,297);
assert.ok(crash.snapshot.active);
const pairEntry = result('pair-range',flat(180),{capital:400000});
assert.equal(pairEntry.snapshot.firstKO,0);
assert.equal(pairEntry.snapshot.active,null);
assert.ok(pairEntry.snapshot.overlay);
assert.equal(kos(pairEntry)[0].product,'acc');

const p = defaults();
for(const spec of pairedPresets){
 const t=strategyTerms(spec,p),acc=strategyTerms(find(t.accPreset),p),dec=strategyTerms(find(t.decPreset),p);
 assert.ok(pairedAccPresets.includes(t.accPreset)&&pairedDecPresets.includes(t.decPreset));
 assert.deepEqual([t.strike,t.ko,t.gm,t.tenor,t.minimum],[acc.strike,acc.ko,acc.gm,acc.tenor,acc.minimum]);
 assert.deepEqual([t.decStrike,t.decKO,t.decGM,t.decTenor,t.decMinimum],[dec.strike,dec.ko,dec.gm,dec.tenor,dec.minimum]);
}
const oldPairEdits={tenor:3,decTenor:3,decStrike:125,buyBelow:148};
assert.ok(validParameterSettings({}, {'pair-quarter':oldPairEdits}, []));
const migrated=strategyTerms(find('pair-quarter'),{...p,strategyEdits:{'pair-quarter':{
 ...oldPairEdits,accPreset:'acc110',decPreset:'dec105'}}});
assert.deepEqual([migrated.ko,migrated.gm,migrated.tenor,migrated.decStrike,migrated.decTenor,migrated.buyBelow],
 [110,2,12,105,9,148]);
const unaffordableTenor = result('pair-range',flat(150),{capital:450000,strategyEdits:{acc120:{tenor:9}}});
assert.equal(unaffordableTenor.snapshot.pairTenorMismatch,true);
assert.equal(unaffordableTenor.snapshot.active,null);
assert.equal(unaffordableTenor.snapshot.overlay,null);

const openQuarter = result('pair-quarter',[...flat(150,42),...flat(170,20)],{minTicket:0});
assert.equal(openQuarter.snapshot.active.term,12);
assert.equal(openQuarter.snapshot.overlay,null);
const quarterPrices=[...flat(150,41),180,...flat(170,20)];
const cycle = result('pair-quarter',quarterPrices,{minTicket:0});
assert.ok(cycle.events.some(event=>event.product==='dec'&&event.d===63));
assert.equal(cycle.snapshot.overlay.term,9);
const overlap = result('pair-overlay',[150,...flat(160,145)],{});
assert.equal(overlap.snapshot.overlay.start,126);
assert.equal(overlap.snapshot.overlay.term,9);
const earnings = result('pair-earnings',flat(150,55));
assert.equal(earnings.events.find(event=>event.product==='acc')?.d,45);
const volatility = result('pair-volatility',flat(150,30));
assert.equal(volatility.events.find(event=>event.product==='acc')?.d,20);
for(const spec of pairedPresets){
 for(const key of Object.keys(pathShapes)){
  const p={...defaults(),capital:450000};
  const data=run(spec,scenarioPath(p,120,12,key,{}),p,true);
  assert.equal(data.snapshots.length,13);
  for(const row of data.snapshots){
   assert.ok(Number.isFinite(row.nav),spec.id+' '+key);
   assert.ok(row.free>=-EPS&&row.reserve>=-EPS&&row.shares>=row.decCommittedShares,spec.id+' '+key);
  }
 }
}
`, sandbox);
console.log('PASS all paired strategies, cash and share coverage, trade-day KOs, guarantees, rollover and trade-day reference separation');
