'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {readHistory, addEdition, historyData} = require('../site/tools/decumulator-beta-pricing.js');

// Adds a public edition and retains every prior one. Publish the resulting page through the normal Pages release.
const file = path.resolve(__dirname, '../site/tools/decumulator-beta.html');
const pricingTag = /(<script type="application\/json" id="published-pricing">)([\s\S]*?)(<\/script>)/;
const input = process.argv[2];

function addPricing() {
  if (process.argv.length !== 3) throw Error('Usage: node scripts/add_decumulator_pricing.cjs <pricing.json>');
  const newSheet = JSON.parse(fs.readFileSync(input, 'utf8'));
  const lockPath = file + '.pricing-lock';
  const lock = fs.openSync(lockPath, 'wx');
  const temporary = file + '.' + process.pid + '.tmp';
  try {
    const document = fs.readFileSync(file, 'utf8');
    const match = document.match(pricingTag);
    if (!match) throw Error('The published pricing section is missing from the Decumulator page.');
    const previous = readHistory(JSON.parse(match[2]));
    const {editions, sheet} = addEdition(previous, newSheet);
    if (editions === previous) {
      console.log('This pricing edition is already saved. The current edition stayed in place.');
      return;
    }
    const json = JSON.stringify(historyData(editions), null, 2).replace(/</g, '\\u003C');
    const updated = document.replace(pricingTag, (_, open, __, close) => open + '\n' + json + '\n' + close);
    fs.writeFileSync(temporary, updated, {flag: 'wx'});
    fs.renameSync(temporary, file);
    console.log('Latest pricing: ' + sheet.date + '. Archived ' + (editions.length - 1) + ' previous edition(s).');
  } finally {
    fs.closeSync(lock);
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    fs.unlinkSync(lockPath);
  }
}

try { addPricing(); }
catch (error) { console.error(error.message); process.exitCode = 1; }
