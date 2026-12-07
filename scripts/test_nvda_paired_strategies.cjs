const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const tools = path.join(__dirname, '../site/tools');
const read = name => fs.readFileSync(path.join(tools, name), 'utf8');
const model = read('nvda-strategy-model.js');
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
assert.equal(new Set(specs.map(spec=>spec.id)).size,43);
const closeTo = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-8,actual+' != '+expected);
for(const spec of specs){
 const opened=result(spec.id,flat(150,0)).snapshot;
 closeTo(opened.pnl,0);
 closeTo(opened.mark,opened.rawMark+opened.entryAdjustment);
 closeTo(opened.nav,opened.free+opened.reserve+opened.equity+opened.mark);
}
const newPresets=[
 ['accPlain115','plain','S41-Accu-115'],
 ['accComplex115','overlay','S42-Accu-115-Ovl'],
 ['accRetrace115','retrace','S43-Accu-115-Dip']
];
for(const [id,mode,code] of newPresets){
 const spec=find(id),settings=defaults(),t=strategyTerms(spec,settings);
 assert.deepEqual([t.mode,t.strike,t.ko,t.gm,t.tenor,t.rollStrike],[mode,85,115,1,12,85]);
 assert.equal(strategyCode(spec,settings),code);
 const opening=result(id,[150]).snapshot;
 assert.deepEqual([opening.active.k,opening.active.bar,opening.active.q,opening.reserve,opening.free],
  [127.5,172.5,196,299880,120]);
 const knockout=result(id,[150,172.5]);
 assert.equal(knockout.snapshot.firstKO,1);
 assert.equal(knockout.snapshot.shares,196);
 assert.match(kos(knockout)[0].x,/guaranteed 196,/);
}
assert.equal(result('accPlain115',[150,172.499]).snapshot.firstKO,null);
const plain115=result('accPlain115',[150,172.5,155.25]).snapshot;
assert.equal(plain115.active,null);
assert.equal(plain115.rolls,0);
const complex115=result('accComplex115',[150,172.5]).snapshot;
assert.equal(complex115.active.start,1);
closeTo(complex115.active.k,146.625);
assert.equal(result('accComplex115',[150,...Array(126).fill(161)]).snapshot.overlay.start,126);
assert.equal(result('accRetrace115',[150,172.5,156]).snapshot.active,null);
const retrace115=result('accRetrace115',[150,172.5,155.25]).snapshot;
assert.equal(retrace115.active.start,2);
closeTo(retrace115.active.k,131.9625);
assert.equal(result('accComplex115',[150,172.5],{rollEnabled:false}).snapshot.active,null);
assert.equal(strategyTerms(find('accComplex115'),{...defaults(),strategyEdits:{accComplex115:{rollStrike:86}}}).rollStrike,86);
const accumulatorLedger=result('accPlain120',flat(150,252));
assert.ok(accumulatorLedger.snapshots[0].rawMark<0);
closeTo(accumulatorLedger.snapshots[1].entryAdjustment,accumulatorLedger.snapshots[0].entryAdjustment*11/12);
assert.equal(accumulatorLedger.snapshots[1].reserve,274725);
assert.equal(accumulatorLedger.snapshots[1].shares,185);
assert.equal(accumulatorLedger.snapshot.entryAdjustment,0);
assert.equal(accumulatorLedger.snapshot.shares,2220);
assert.equal(accumulatorLedger.snapshot.free,300);
assert.equal(accumulatorLedger.snapshot.pnl,33300);
const decumulatorLedger=result('dec110',flat(150,252));
assert.ok(decumulatorLedger.snapshots[0].rawMark<0);
assert.equal(decumulatorLedger.snapshot.entryAdjustment,0);
assert.equal(decumulatorLedger.snapshot.delivered,1992);
assert.equal(decumulatorLedger.snapshot.stockProceeds,328680);
assert.equal(decumulatorLedger.snapshot.pnl,29880);
const positiveOpening=result('accPlain120',flat(150,0),{accKO120:250}).snapshot;
assert.ok(positiveOpening.rawMark>0);
closeTo(positiveOpening.mark,0);
const laterRoll=result('acc110',[150,165]);
assert.equal(laterRoll.snapshot.active.start,1);
assert.ok(laterRoll.snapshot.rawMark<0);
closeTo(laterRoll.snapshot.mark,0);
assert.equal(laterRoll.snapshot.shares,370);
assert.equal(laterRoll.snapshot.pnl,11100);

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
assert.equal(matched.snapshots[0].structureMarks.length,2);
for(const leg of matched.snapshots[0].structureMarks)closeTo(leg.rawMark+leg.entryAdjustment,0);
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
