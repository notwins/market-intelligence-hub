
/* Public indicative pricing transcribed from the supplied quote photos.
 * These are display references. Preserve the IDs when adding future batches. */
(function(root){
 'use strict';
 const basket=Object.freeze(['NVDA','AVGO']);
 const highlightedIds=new Set([23,42,50]);
 const terms={
  shares:basket,
  source_date:null,
  settlement_date:'2026-12-18',
  currency:'USD',
  tenor_source_value:11,
  coupon_basis:'unconfirmed',
  step_down_pp:3,
  issuer:'OCBC',
  terms_note:'FCI quote. Monthly coupon frequency. Monthly KO with memory. Settlement 18 Dec 2026. Expiry 18 Nov 2027. Maturity 26 Nov 2027.',
 };
 // Each row is [public sequence, quoted coupon %, initial KO %, strike %].
 const byKI=[
  [65,[
   [1,24,107,103.77],[2,24,105,105.82],[3,24,103,109.61],
   [4,22,107,93.44],[5,22,105,94.85],[6,22,103,97.30],[7,22,101,100.26],
   [8,20,107,85.19],[9,20,105,86.35],[10,20,103,88.28],[11,20,101,90.40],
   [40,18,105,79.18],[41,18,107,78.21],[42,18,103,80.66],[43,18,101,82.31],
   [44,16,107,72.14],[45,16,105,72.95],[46,16,103,74.13],[47,16,101,75.45],
   [48,14,107,66.88],[49,14,105,67.53],[50,14,103,68.46],[51,14,101,69.56],
   [52,12,107,62.83],[53,12,105,63.64],[54,12,103,64.64],[55,12,101,65.66],
  ]],
  [70,[
   [12,26,107,106.76],[13,26,105,109.44],
   [14,24,107,96.80],[15,24,105,98.64],[16,24,103,101.93],[17,24,101,105.99],
   [18,22,107,89.02],[19,22,105,90.42],[20,22,103,92.75],[21,22,101,95.44],
   [22,20,107,82.30],[23,20,105,83.49],[24,20,103,85.30],[25,20,101,87.38],
   [56,18,107,76.48],[57,18,105,77.44],[58,18,103,78.84],[59,18,101,80.44],
   [60,16,107,71.36],[61,16,105,72.10],[62,16,103,73.18],[63,16,101,74.44],
   [64,14,107,67.84],[65,14,105,68.80],[66,14,103,69.86],[67,14,101,70.95],
   [68,12,107,62.83],[69,12,105,63.65],[70,12,103,64.65],[71,12,101,65.67],
  ]],
  [75,[
   [26,26,107,101.58],[27,26,105,104.39],
   [28,24,107,93.65],[29,24,105,95.60],[30,24,103,99.55],[31,24,101,104.99],
   [32,22,107,86.96],[33,22,105,88.51],[34,22,103,91.32],[35,22,101,94.85],
   [36,20,107,81.10],[37,20,105,82.30],[38,20,103,84.38],[39,20,101,87.00],
   [72,18,107,75.93],[73,18,105,76.85],[74,18,103,78.32],[75,18,101,80.20],
   [76,16,107,72.94],[77,16,105,74.19],[78,16,103,75.29],[79,16,101,76.88],
   [80,14,107,67.84],[81,14,105,68.82],[82,14,103,69.90],[83,14,101,71.02],
   [84,12,107,62.83],[85,12,105,63.64],[86,12,103,64.65],[87,12,101,65.67],
  ]],
 ];
 const rows=byKI.flatMap(([ki,quotes])=>quotes.map(([id,coupon,ko,strike])=>Object.freeze({
  ...terms,reference:'SIQ-'+String(id).padStart(3,'0'),
  coupon_pct:coupon,ko_pct:ko,ki_pct:ki,strike_pct:strike,highlighted:highlightedIds.has(id),
 }))).sort((a,b)=>Number(b.highlighted)-Number(a.highlighted)||a.reference.localeCompare(b.reference));
 const catalogue=Object.freeze({rows:Object.freeze(rows)});
 root.SIBetaIndicativePricing=catalogue;
 if(typeof module!=='undefined')module.exports=catalogue;
})(typeof window==='undefined'?globalThis:window);

