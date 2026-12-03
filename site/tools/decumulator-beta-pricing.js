(function (root) {
  'use strict';

  const pricingModel = root.DecumulatorModel ??
    (typeof module === 'object' && module.exports ? require('./decumulator-beta-model.js') : null);
  const historySchema = 'nvda-decumulator-pricing-history-v1';

  function normalizeSheet(data) {
    return {
      schema: 'nvda-decumulator-pricing-v1', underlying: 'NVDA', style: 'Normal', settlement: 'Monthly',
      ...pricingModel.validatePricing(data)
    };
  }

  function identity(sheet) {
    const layouts = sheet.quotes.map(q =>
      [q.months, q.minimum, q.days, +q.ko, q.strike === null ? null : +q.strike].join('/')).sort();
    return JSON.stringify([sheet.issuer, sheet.date, sheet.offset, sheet.ufBp, sheet.koPlusOne, layouts]);
  }

  function readHistory(data) {
    const entries = data?.schema === historySchema ? data.editions : [data];
    if (!Array.isArray(entries) || !entries.length) throw Error('The pricing archive has no editions.');
    const normalized = entries.map(normalizeSheet);
    if (new Set(normalized.map(identity)).size !== normalized.length) throw Error('The archive has duplicate pricing editions.');
    return normalized;
  }

  function addEdition(editions, data) {
    const sheet = normalizeSheet(data);
    const key = identity(sheet);
    const existing = editions.find(entry => identity(entry) === key);
    if (existing) return {editions, sheet: existing};
    return {editions: [...editions, sheet], sheet};
  }

  const historyData = editions => ({schema: historySchema, editions});
  const api = {identity, readHistory, addEdition, historyData};
  root.DecumulatorPricing = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
