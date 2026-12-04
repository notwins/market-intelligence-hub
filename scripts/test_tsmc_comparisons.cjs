// Keep price dates, currencies and annual/interim accounting bases aligned.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const site = path.resolve(__dirname, "../site");
const html = fs.readFileSync(path.join(site, "tsmc-history.html"), "utf8");
const publicData = JSON.parse(html.match(/<script id="tsmc-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const context = {window: {}};
vm.runInNewContext(fs.readFileSync(path.join(site, "tsmc-comparison-data.js"), "utf8"), context);
const {peers, markets, issuer, holdings} = context.window.TsmcComparisonData;
const near = (a, b, epsilon) => assert(Math.abs(a - b) <= epsilon, a+" versus "+b);
assert.equal(publicData.edition, "public");
for (const key of ["bos", "morningstar", "coverageIssues", "latestCoverage"]) assert(!Object.hasOwn(publicData, key));
assert.equal(new Set(peers.rows.map(row => row.ticker)).size, 31);
for (const row of peers.rows) {
  const raw = row.raw;
  assert(row.end && row.listing && row.role && row.url.startsWith("https://"));
  near(row.growth, (raw.revenue / raw.priorRevenue - 1) * 100, 1e-6);
  near(row.grossMargin, raw.grossProfit / raw.revenue * 100, 1e-6);
  near(row.operatingMargin, raw.operatingIncome / raw.revenue * 100, 1e-6);
  if (raw.capex === null) {
    assert.equal(row.capexIntensity, null); assert.equal(row.fcfMargin, null);
  } else {
    near(row.capexIntensity, raw.capex / raw.revenue * 100, 1e-6);
    near(row.fcfMargin, (raw.operatingCashFlow - raw.capex) / raw.revenue * 100, 1e-6);
  }
}
assert.equal(markets.prices.rows.length, 121);
for (const record of markets.overlays.rows) {
  const released = markets.overlays.sources.filter(q => q.releaseDate <= record.date).slice(-4);
  assert.equal(released.length, 4);
  assert.equal(record.releaseDate, released.at(-1).releaseDate);
  assert.equal(record.period, released.at(-1).period);
  near(record.pe, record.price / released.reduce((s,q)=>s+q.epsUsd,0), .00006);
}
for (const q of issuer.periods) {
  near(Object.values(q.nodes).reduce((s,n)=>s+(n??0),0),100,0);
  near(Object.values(q.platforms).reduce((s,n)=>s+n,0),100,0);
  near(Object.values(q.nodeNTDThousands).reduce((s,n)=>s+(n??0),0),q.waferRevenueNTDThousands,0);
}
assert.equal(holdings.holdings.length, 2);
assert.equal(holdings.managersSampled, 3);
const getValue = (p, name) => p.rows.find(row => row[1] === name)?.[2];
const quarterly = publicData.statements.quarterly.income;
for (const annual of publicData.statements.annual.income) {
  const quarters = quarterly.filter(q => q.end.slice(0,4) === annual.end.slice(0,4));
  if(quarters.length === 4){
    for (const key of ["Revenue","Operating income","Net income to parent"]) {
      const values=quarters.map(q => getValue(q,key)); assert(values.every(Number.isFinite));
      near(values.reduce((a,b)=>a+b,0),getValue(annual,key),1);
    }
  }
}
for (const annual of publicData.statements.annual.cash) {
  const quarters=publicData.statements.quarterly.cash.filter(q=>q.end.slice(0,4)===annual.end.slice(0,4));
  if(quarters.length!==4)continue;
  for(const key of ["Operating cash flow","Capital expenditures"]){
    near(quarters.reduce((sum,q)=>sum+getValue(q,key),0),getValue(annual,key),1);
  }
}
assert.equal(getValue(quarterly.find(q => q.end==="2022-12-31"),"Net income to parent"),295904177000);
console.log("PASS TSMC peer operands, missing capex, release-dated overlays, issuer mix and same-basis four-quarter reconciliations");
