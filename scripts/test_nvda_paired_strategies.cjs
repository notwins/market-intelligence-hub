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
assert.equal(pairedPresets.length,14);
assert.equal(new Set(specs.map(spec=>spec.id)).size,specs.length);
assert.equal(strategyNumbers.size,specs.length);
const closeTo = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-8,actual+' != '+expected);
for(const spec of specs){
 const opened=result(spec.id,flat(150,0)).snapshot;
 closeTo(opened.pnl,0);
 closeTo(opened.mark,opened.rawMark+opened.entryAdjustment);
 closeTo(opened.nav,opened.free+opened.reserve+opened.equity+opened.mark);
}
const accu105=result('accPlain105',[150,157.5]);
assert.equal(accu105.snapshot.firstKO,1);
assert.equal(accu105.snapshot.shares,196);
assert.equal(strategyName(find('accPlain105'),defaults()),'ACCU 105ko 85s');

const lowerCostPath=flat(150,7*D);
lowerCostPath[4*D]=140;
const coreCall=result('callPlain110',lowerCostPath,{globalRollBelow:100});
assert.equal(coreCall.legs[0].exp,4*D);
assert.equal(coreCall.snapshots[4].nextOption.exp,7*D);
closeTo(coreCall.snapshots[4].nextOption.k,154);
assert.equal(coreCall.snapshot.callWrites,2);
assert.equal(coreCall.snapshot.assigned,0);
const threeMonthCall=result('callCore3115',flat(150,5*D));
assert.equal(threeMonthCall.legs[0].exp,3*D);
assert.equal(threeMonthCall.snapshots[3].nextOption.exp,5*D);
const assignedCallPath=flat(150,7*D);
assignedCallPath[4*D]=180;
const assignedCall=result('callPlain110',assignedCallPath).snapshot;
assert.equal(assignedCall.assigned,1);
assert.equal(assignedCall.callWrites,1);
assert.equal(assignedCall.shares,0);

for(const [plain,rolling,strike] of [['put90','putRollLadder90',135],['put85','putRollLadder85',127.5]]){
 const stopped=result(plain,flat(150,Y));
 assert.equal(stopped.legs.length,12);
 assert.equal(stopped.snapshot.rolls,0);
 const ladder=result(rolling,flat(150,Y),{globalRollBelow:100});
 assert.deepEqual(ladder.legs.map(o=>o.exp),Array.from({length:12},(_,i)=>(i+1)*D));
 assert.ok(ladder.legs.every(o=>o.k===strike));
 assert.match(ladder.events.find(e=>e.d===D&&e.x.startsWith('Roll put sleeve 1.')).x,/4M to M5/);
 assert.match(ladder.events.find(e=>e.d===10*D&&e.x.startsWith('Roll put sleeve 10.')).x,/2M to M12/);
 assert.equal(ladder.snapshot.open,0);
 assert.ok(ladder.snapshots.every(row=>row.free>=-EPS&&row.reserve>=-EPS));
 const assignmentPath=flat(150,Y);
 assignmentPath[D]=100;
 const assignment=result(rolling,assignmentPath);
 assert.equal(assignment.snapshots[1].assigned,1);
 assert.equal(assignment.events.some(e=>e.d===D&&e.x.startsWith('Roll put sleeve 1.')),false);
}
const singlePut=result('putSingle85',flat(150,7*D),{globalRollBelow:100});
assert.equal(singlePut.legs.length,1);
assert.equal(singlePut.legs[0].k,127.5);
assert.equal(singlePut.legs[0].exp,4*D);
assert.equal(singlePut.snapshots[4].nextOption.exp,7*D);
assert.equal(singlePut.snapshot.rolls,1);
const assignedPutPath=flat(150,7*D);
assignedPutPath[4*D]=100;
const assignedPut=result('putSingle85',assignedPutPath).snapshot;
assert.equal(assignedPut.assigned,1);
assert.equal(assignedPut.rolls,0);
const selectedSinglePut=result('put90',flat(150,5*D),{strategyEdits:{put90:{optionQuote:{
 type:'put',strike:135,months:3,basis:'theoretical',premium:null
}}}});
assert.equal(selectedSinglePut.legs.length,1);
assert.equal(selectedSinglePut.legs[0].exp,3*D);
assert.equal(selectedSinglePut.snapshots[3].nextOption.exp,5*D);
const sale=result('sellShares',[165,175]).snapshot;
assert.equal(sale.shares,0);
assert.equal(sale.stockProceeds,330000);
assert.equal(sale.delivered,0);
assert.equal(sale.pnl,30000);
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
 if(t.lookbackDays)assert.deepEqual([t.accPreset,t.decPreset],['accPlain115','dec105']);
 else assert.ok(pairedAccPresets.includes(t.accPreset)&&pairedDecPresets.includes(t.decPreset));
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

const combinationIds=['pair-ko-170-180','pair-ko-160-185','pair-ko-175-175','pair-ko-165-175'];
const combinationSettings=[[170,180,45,null],[160,185,55,null],[175,175,55,null],[165,175,30,200]];
for(const [i,id] of combinationIds.entries()){
 const spec=find(id),t=strategyTerms(spec,p);
 assert.deepEqual([t.buyBelow,t.sellAbove,t.sellGain,t.exitAbove],combinationSettings[i]);
 assert.deepEqual([t.strike,t.ko,t.gm,t.tenor,t.decStrike,t.decKO,t.decGM,t.decTenor,t.lookbackDays,t.decGain],
  [85,115,1,12,105,90,3,9,10,10]);
 assert.equal(strategyCode(spec,p),'S'+(53+i)+'-Accu115-Decu105');
 assert.ok(strategyCodeAliases(spec,p).every(code=>!code.includes('undefined')));
 const opening=result(id,[150]).snapshot;
 assert.equal(opening.pnl,0);
 assert.equal(opening.reserve,299880);
 assert.equal(opening.active.k,127.5);
 assert.equal(opening.active.bar,172.5);
 assert.ok(pairedRule(spec,t).includes('(IF) ACCU Knocked Out (&) Later Eligible Close (&) Price Below'));
 assert.ok(pairedRule(spec,t).includes('(THEN) Run DECU 105'));
 assert.ok(pairedRule(spec,t).includes('(THEN) Sell All Shares'));
}
const rollId=combinationIds[0];
assert.equal(result(rollId,[150,172.5,...Array(6).fill(171),149]).snapshot.accOpened,1);
assert.equal(result(rollId,[150,172.5,...Array(7).fill(171),149]).snapshot.active.start,9);
const atCap=[150,172.5,...Array(8).fill(177),170];
assert.equal(result(rollId,atCap).snapshot.active,null);
const underCap=[...atCap,169.99];
const newComboRoll=result(rollId,underCap).snapshot;
assert.equal(newComboRoll.active.start,11);
assert.equal(newComboRoll.rolls,1);
closeTo(newComboRoll.active.k,169.99*.85);
assert.equal(result(rollId,underCap,{lag:11}).snapshot.active,null);
assert.equal(result(rollId,underCap,{rollEnabled:false}).snapshot.active,null);

const fullExitId=combinationIds[3];
const simultaneousExit=result(fullExitId,[...flat(150,105),200.5]).snapshot;
assert.ok(simultaneousExit.marketSold>0);
assert.equal(simultaneousExit.decOpened,0);
const toExactDecFloor=[...flat(150,105),175];
assert.equal(result(fullExitId,toExactDecFloor).snapshot.overlay,null);
const beforeExit=[...toExactDecFloor,174,175.5,195,200];
const unsettled=result(fullExitId,beforeExit).snapshot;
assert.equal(unsettled.overlay.start,108);
assert.ok(unsettled.decCommittedShares>0);
assert.equal(unsettled.marketSold,0);
const modelCloseout=structureMark(unsettled.overlay,200.5,beforeExit.length,{...p,cashRate:0});
const sold=result(fullExitId,[...beforeExit,200.5,201]);
assert.equal(sold.snapshot.shares,0);
assert.equal(sold.snapshot.overlay,null);
assert.equal(sold.snapshot.delivered,0);
assert.equal(sold.snapshot.marketSold,unsettled.shares);
closeTo(sold.snapshot.closeoutCash,modelCloseout);
closeTo(sold.snapshot.free,unsettled.free+unsettled.shares*200.5+modelCloseout);
assert.equal(sold.events.filter(event=>event.x.includes('Sell Shares')).length,1);
assert.match(sold.events.find(event=>event.x.includes('Sell Shares')).x,/Synthetic DECU closeout.*Net cash.*Sell Shares/);

const adjustedExit={strategyEdits:{accPlain115:{ko:170},[fullExitId]:{exitAbove:null,sellAbove:300}}};
const liveTicketExit=result(fullExitId,[...flat(150,105),175,175],adjustedExit);
assert.equal(liveTicketExit.snapshot.shares,0);
assert.equal(liveTicketExit.snapshot.marketSold,980);
assert.equal(liveTicketExit.snapshot.active.start,0);
assert.equal(liveTicketExit.snapshot.reserve,174930);
assert.ok(liveTicketExit.events.every(event=>event.free>=0));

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
