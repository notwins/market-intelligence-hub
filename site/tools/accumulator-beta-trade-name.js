(() => {
  'use strict';

  const model = window.AccumulatorModel;
  const number = new Intl.NumberFormat('en-SG', {maximumFractionDigits: 1});
  const dollars = new Intl.NumberFormat('en-SG', {maximumFractionDigits: 0});
  const dates = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC'
  });
  const format = (formatter, value, suffix = '') =>
    Number.isFinite(value) ? formatter.format(value) + suffix : '—';

  function terms(setup) {
    const {quote, spot, strikeOverride, startDate, payment} = setup;
    const strike = strikeOverride?.basis === 'percent' ? strikeOverride.value : quote.strike;
    const strikePrice = strikeOverride?.basis === 'usd' ? strikeOverride.value
      : strikeOverride ? undefined : quote.strikePrice;
    const percent = (price, quoted) => price === undefined ? quoted : price / spot * 100;
    let shares;
    try {
      const terms = model.terms({...quote, strike, strikePrice}, spot, setup.capital);
      shares = terms.dailyShares ?? terms.maximum * quote.months / terms.days;
    } catch {
      // Keep an older setup visible even if its share allocation cannot be recovered.
    }
    const date = Date.parse(startDate);
    return {
      product: model.isSI(quote) ? 'SI' : 'SN',
      term: quote.minimum + 'M–' + quote.months + 'M',
      shares: format(number, shares),
      strike: format(number, percent(strikePrice, strike), '%'),
      ko: format(number, percent(quote.koPrice, quote.ko), '%'),
      spot: format(number, spot),
      date: Number.isFinite(date) ? dates.format(date) : '—',
      nominal: format(dollars, payment)
    };
  }

  function segments(terms) {
    return {
      product: terms.product, term: terms.term, shares: terms.shares + ' shares/day',
      strike: terms.strike + ' strike', ko: terms.ko + ' KO', spot: 'USD ' + terms.spot + ' spot',
      date: terms.date, nominal: 'USD ' + terms.nominal + ' nominal'
    };
  }

  const title = terms => Object.values(segments(terms)).join(' · ');
  window.AccumulatorBetaTradeName = {terms, segments, title};
})();
