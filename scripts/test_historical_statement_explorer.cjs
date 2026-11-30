/* The explorer must keep exact calculation inputs and respect reporting boundaries. */
const assert = require('node:assert/strict');

(async () => {
  const { amountText, changeFor, ratioResults } = await import('../site/historical-statement-analysis.js');
  const quarters = ['Q3 2027', 'Q2 2027', 'Q4 2026'];
  const recent = { end: '2026-10-25' };
  const previous = { end: '2026-07-26' };
  const report = (rows, filings = [recent, previous, {end:'2026-01-25'}]) => ({
    rows, filings, periods: quarters, currency: 'USD'
  });
  const income = report([[0,'Revenue',[115_844,96_221,68_127]], [0,'Gross profit',[86_676,72_142,51_093]],
    [0,'Net income',[65_287,59_688,42_960]], [0,'Cost of revenue',[29_168,24_079,17_034]]]);
  const balance = report([[0,'Total assets',[372_188,320_272,206_803]], [0,'Total equity',[266_666,228_984,157_293]],
    [1,'Total current assets',[221_994,197_412,125_605]], [1,'Total current liabilities',[54_361,43_019,32_163]]]);
  const cash = report([[0,'Net cash provided by operating activities',[48_253,74_421,36_188]]],
    [recent, {...previous, basis:'Year-to-date cash flow as filed'}, {end:'2026-01-25'}]);

  assert.equal(amountText(115_844_000_000,'USD'),'116B');
  assert.equal(amountText(115_844_000_000,'USD','millions'),'115,844');
  assert.equal(amountText(0.004,'per share'),'0.004');
  assert.equal(amountText(999_850_000,'USD'),'1B');
  assert.equal(changeFor('income',income,0,0).delta,19_623);
  assert.equal(changeFor('income',income,0,1),null);
  assert.equal(changeFor('income',income,3,0),null);
  assert.equal(changeFor('cash',cash,0,0),null);
  const loss = report([[0,'Net income',[-10,-20,null]]]);
  assert.deepEqual(changeFor('income',loss,0,0), {delta:10,percent:null,prior:-20,period:'Q2 2027'});

  const all = Object.fromEntries(ratioResults({income,balance,cash},{label:quarters[0],filing:recent})
    .map(ratio => [ratio.name,ratio]));
  assert.equal(all['Gross margin'].value, 86_676 / 115_844);
  assert.equal(all['Current ratio'].value, 221_994 / 54_361);
  assert.equal(all['Return on assets'].value, 65_287 / ((372_188 + 320_272) / 2));
  assert.deepEqual(all['Return on assets'].inputs[1].inputs.map(input => input.period),quarters.slice(0,2).reverse());
  assert.equal(all['Operating cash flow margin'].value,48_253 / 115_844);
  const mismatched = {...cash,filings:[{end:'2026-10-31'},previous]};
  assert.equal(ratioResults({income,balance,cash:mismatched},{label:quarters[0],filing:recent})
    .find(ratio => ratio.name === 'Operating cash flow margin').value,null);
  const archived = { ...income, filings: undefined, currency: '', dataCurrency: 'USD' };
  assert.equal(ratioResults({income:archived},{label:quarters[0]}).find(ratio => ratio.name === 'Gross margin').value, 86_676 / 115_844);
  console.log('PASS historical formatting, selective consecutive-quarter change, reporting basis, and ratio inputs');
})().catch(error => { console.error(error); process.exitCode = 1; });
