'use strict';

const assert = require('node:assert/strict');
const schedule = require('../site/tools/accumulator-saved-pricing-schedule.js');
const clock = iso => schedule.clock(new Date(iso));
const trade = {
  tradeDate: '2026-11-24', tradingDays: 5, dailyShares: 8, belowShares: 16,
  purchases: [{date: '2026-11-25', shares: 7, price: 143.85}], status: 'active'
};
const closes = new Map([
  ['2026-11-24', 155], ['2026-11-25', 142], ['2026-11-26', 210],
  ['2026-11-27', 190.956], ['2026-11-30', 175]
]);
const now = clock('2026-12-02T02:00:00Z');
const build = (record, known = closes, at = now) => schedule.build(record, known, at, 143.8535, 190.956);
const {rows, firstCandidate, plannedToDate} = build(trade);
assert.deepEqual(rows.map(row => row.date), ['2026-11-25', '2026-11-27', '2026-11-30', '2026-12-01', '2026-12-02']);
assert.deepEqual(rows.map(row => row.result), ['below', 'candidate', 'below', 'missing', 'scheduled']);
assert.equal(firstCandidate.date, '2026-11-27');
assert.equal(plannedToDate, 16);
assert.equal(rows[0].planned, 16);
assert.equal(rows[0].purchase.shares, 7);
assert.equal(rows[1].purchase, undefined);
assert.equal(rows[1].planned, 8);
assert.equal(build(trade, closes, clock('2026-11-27T17:59:59Z')).rows[1].result, 'scheduled');
assert.equal(build(trade, closes, clock('2026-11-27T18:00:00Z')).rows[1].result, 'candidate');
assert.deepEqual(build({...trade, status: 'ko', eventDate: '2026-11-27'}).rows.map(row => row.result), ['below', 'confirmed']);
assert.equal(build({...trade, firstObservation: '2026-11-24'}).rows[0].date, '2026-11-24');
assert.equal(build({...trade, tradingDays: 1, lastObservation: '2026-11-27'}).rows.at(-1).date, '2026-11-27');
assert.equal(build({...trade, firstObservation: '2025-12-01', lastObservation: '2028-01-01'}).uncovered, true);
assert.equal(schedule.session('2027-06-18'), false);
assert.equal(schedule.session('2027-11-26'), true);
assert.equal(build(trade, new Map()).rows[0].result, 'missing');
console.log('PASS calendar cutoffs, missing closes, KO equality and reversal, issuer confirmation and recorded shares');
