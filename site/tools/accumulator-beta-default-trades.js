(() => {
  'use strict';

  // SN contract terms for the public calculator presets.
  const trades = [
    ["2026-11-24", 159.13, 288858, 12, 3, 251, 8, 90.4, 120.0, 143.8535, 190.956],
    ["2026-11-25", 144.13, 292706, 12, 3, 251, 9, 89.9, 120.0, 129.57287, 172.956],
    ["2026-11-27", 151.83, 310264, 6, 1, 124, 17, 96.94, 105.0, 147.184002, 159.4215],
    ["2026-11-27", 151.83, 319776, 12, 1, 251, 10, 83.91, 115.0, 127.400553, 174.6045],
    ["2026-12-04", 140.1, 299744, 12, 1, 251, 9, 94.71, 105.0, 132.68871, 147.105],
    ["2026-12-07", 129.72, 305248, 12, 1, 251, 10, 93.75, 105.0, 121.6125, 136.206],
  ];
  const model = window.AccumulatorModel;
  const amount = new Intl.NumberFormat('en-SG', {maximumFractionDigits: 0});
  const level = new Intl.NumberFormat('en-SG', {maximumFractionDigits: 1});
  const dates = new Intl.DateTimeFormat('en-GB', {day:'2-digit', month:'short', year:'numeric', timeZone:'UTC'});
  const preset = model.defaultScenario;

  window.AccumulatorBetaDefaultTrades = trades.map((trade, index) => {
    const [startDate, spot, capital, months, minimum, days, dailyShares, strike, ko, strikePrice, koPrice] = trade;
    const id = 'nvda-default-' + startDate + '-' + (index + 1);
    const quote = {
      id: 'booked-' + id, product:'SN', template:true, precisePrices:true, traded:true,
      sizing:'daily', fundingMode:'booked', months, minimum, days, dailyShares, knownMonthEnds:[],
      strike, ko, strikePrice, koPrice
    };
    const {payment} = model.terms(quote, spot, capital);
    const setup = {quote, startDate, spot, capital, payment, ratios:preset.prices.slice(),
      preset:preset.id, pathLabel:preset.name};
    const description = [
      'SN', minimum + 'M–' + months + 'M', dailyShares + ' shares/day',
      level.format(strike) + '% strike', level.format(ko) + '% KO',
      'USD ' + level.format(spot) + ' spot', dates.format(new Date(startDate)),
      'USD ' + amount.format(payment) + ' nominal'
    ].join(' · ');
    return {
      id, setup, description, registerKey:trade.join('|'),
      register:{dateLabel:index === 0 ? 'Trade date' : 'Order date', inferredSpot:index === 0}
    };
  });
})();
