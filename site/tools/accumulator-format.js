// Only presentation is rounded here. Valuation and ranking use the model's numeric values.
(function (root) {
  'use strict';

  const wholeUSD = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', maximumFractionDigits: 0
  });
  const unitUSD = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2
  });
  const integer = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});
  const quoteLevel = new Intl.NumberFormat('en-US', {maximumFractionDigits: 2});
  const oneDecimal = new Intl.NumberFormat('en-US', {minimumFractionDigits: 1, maximumFractionDigits: 1});
  const dash = '—';
  const singaporeClock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Singapore', hour12: true, hour: 'numeric', minute: '2-digit',
    day: '2-digit', month: 'short', year: '2-digit'
  });

  function money(value) {
    if (!Number.isFinite(value)) return dash;
    return wholeUSD.format(Math.abs(value) < 0.5 ? 0 : value);
  }

  function signedMoney(value) {
    return (Number.isFinite(value) && value >= 0.5 ? '+' : '') + money(value);
  }

  function rate(value) {
    return Number.isFinite(value) ? integer.format(Math.abs(value) < 0.5 ? 0 : value) + '%' : dash;
  }

  function returnMoney(value) {
    return Number.isFinite(value) ? signedMoney(Math.floor(value)) : dash;
  }

  function signedRate(value) {
    if (!Number.isFinite(value)) return dash;
    const rounded = Math.floor(value);
    return (rounded > 0 ? '+' : '') + rate(rounded);
  }

  function quote(value) {
    return Number.isFinite(value) ? quoteLevel.format(value) + '%' : dash;
  }

  function price(value) {
    return Number.isFinite(value) ? unitUSD.format(Math.abs(value) < 0.005 ? 0 : value) : dash;
  }

  function pdfTimestamp(date) {
    const {hour, minute, dayPeriod, day, month, year} = Object.fromEntries(
      singaporeClock.formatToParts(date).map(({type, value}) => [type, value])
    );
    return `${hour}.${minute} ${dayPeriod.toLowerCase()} ${day}-${month}-${year}`;
  }

  function pdfTerms({quote: {minimum, months, ko, strike, strikePrice}, spot}) {
    const strikeTerm = strikePrice === undefined ? strike : 'fixed-usd-' + strikePrice;
    return `${minimum}gm-${months}m-${ko}-${strikeTerm}-usd ${spot}`;
  }

  // Fixed BOS reference requested for these PDFs. Keep the live valuation feed separate.
  const bosTarget = 250;
  const pdfDate = date => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Singapore'}).format(date);

  function pdfAmount(value) {
    if (!Number.isFinite(value)) return dash;
    const magnitude = Math.abs(value);
    const rounded = magnitude > 10000 ? Math.round(magnitude / 100) * 100 : magnitude;
    return money(value < 0 ? -rounded : rounded);
  }

  function pdfPnl(value) {
    return (Number.isFinite(value) && value >= .5 ? '+' : '') + pdfAmount(value);
  }

  function pdfPercent(value) {
    if (!Number.isFinite(value)) return dash;
    const printed = Math.abs(value) >= 9.95 ? integer.format(value) :
      oneDecimal.format(Math.abs(value) < .05 ? 0 : value);
    return printed + '%';
  }

  const pdfReturn = value => (Number.isFinite(value) && value >= .05 ? '+' : '') + pdfPercent(value);

  function pdfScenarioPrice(price) {
    const tens = Math.round(price / 10) * 10;
    const twentyFives = Math.round(price / 25) * 25;
    return Math.abs(price - tens) <= Math.abs(price - twentyFives) ? tens : twentyFives;
  }

  // The next $10 increment must clear the actual barrier, including on-grid KOs.
  const aboveKo = ko => (Math.floor(ko / 10) + 1) * 10;
  const pdfStrikePrice = value => '$' + oneDecimal.format(Math.ceil(value * 10 - 1e-9) / 10);
  const pdfKoPrice = value => money(Math.ceil(value - 1e-9));

  function priceLevels({spot, strike, ko}, examples = []) {
    const levels = new Map(examples.filter(Number.isFinite).map(price => [pdfScenarioPrice(price), []]));
    const next = aboveKo(ko);
    for (const [value,label] of [[strike,'Strike'],[spot,'Spot'],[ko,'KO'],[next,'Next > KO'],[bosTarget,'BOS target']]) {
      const price = Math.round(value);
      if (!levels.has(price)) levels.set(price,[]);
      levels.get(price).push(label);
    }
    return [...levels].sort(([a],[b]) => a-b).map(([price,labels]) =>
      ({price, label:labels.join(' / '), highlight:price===next}));
  }

  // Only pass narrative fragments about share prices, never accounting metrics.
  function pdfPriceText(value) {
    return value.replace(/\$([\d,]+\.\d+)(?![\dBTMK])/gi,(_,n)=>money(Number(n.replaceAll(',',''))));
  }

  function pdfAllocation({quote:q, simulation:s, spot}) {
    const total = s.dailyShares ? s.dailyShares * s.days : s.maximum * q.months;
    return {
      product:/\bSI\b/i.test(q.product) ? 'si' : 'sn', spot,
      strike:s.strike ?? q.strikePrice ?? spot*q.strike/100,
      ko:s.ko ?? q.koPrice ?? spot*q.ko/100,
      invested:q.quantityWithinBudget ? s.committed : s.payment,
      daily:s.dailyShares ?? total / s.days, monthly:total / q.months,
      dailyAverage:!s.dailyShares, monthlyAverage:Boolean(s.dailyShares), total, days:s.days
    };
  }

  function pdfIdentity(selections, generatedAt, edition = 'research') {
    const rows = selections.filter(Boolean).map(pdfAllocation);
    const date = pdfDate(generatedAt);
    const [r] = rows;
    const name = rows.length === 1
      ? `nvda-${r.product} ${date} ko${Math.round(r.ko)} strike${Math.round(r.strike)}`
      : `nvda ${date} ${edition}`;
    return {filename:name+'.pdf', date, fields:pdfFields(rows, edition === 'full-page')};
  }

  function pdfFields(rows, fullPage = false) {
    const values = key => rows.map(r => r[key]);
    const range = (key, format = n => n.toLocaleString('en-US',{maximumFractionDigits:2})) => {
      const a = values(key).filter(Number.isFinite);
      if (!a.length) return '-';
      const low = format(Math.min(...a)), high = format(Math.max(...a));
      return low === high ? low : low+'-'+high;
    };
    const prices = [
      ['Spot',range('spot',fullPage ? price : money),'#6D28D9',.092],
      ['KO',range('ko',fullPage ? pdfKoPrice : money),'#166534',.112],
      ['Strike',range('strike',fullPage ? pdfStrikePrice : money),'#B91C1C',.112],
      [fullPage ? 'BOS Price Target' : 'BOS target',money(bosTarget),'#155E75',.106]
    ];
    if (!rows.some(r=>Number.isFinite(r.total))) return prices.map(([label,v,c])=>[label,v,c,.25]);
    return [...prices,
      ['Invested USD',range('invested',fullPage ? money : pdfAmount),'#854D0E',.148],
      [values('dailyAverage').some(Boolean)?'Avg / day':'Shares/day',range('daily'),'#4338CA',.106],
      [values('monthlyAverage').some(Boolean)?'Avg / month':'Shares/month',range('monthly'),'#0F766E',.128],
      ['Total shares / days',range('total')+' / '+range('days'),'#86198F',.196]
    ];
  }

  // Lay out in mm, including pricing grids created in PDF points.
  function pdfFooter(doc, identity, page, pages, context = '', margin = 13) {
    const unit = 72 / 25.4 / doc.internal.scaleFactor;
    const width = doc.internal.pageSize.getWidth() / unit - 2*margin;
    const y = doc.internal.pageSize.getHeight() / unit - 18;
    doc.saveGraphicsState();
    const write = (value,x,dy,size,color,max,align='left') => {
      doc.setFont('helvetica','bold').setFontSize(size).setTextColor(color);
      const length = doc.getTextWidth(value);
      if (length > max*unit) doc.setFontSize(size*max*unit/length);
      doc.text(value,x*unit,(y+dy)*unit,{align});
    };
    const right = margin+width;
    doc.setDrawColor('#CBD5E1').setLineWidth(.25*unit).line(margin*unit,y*unit,right*unit,y*unit);
    let x = margin;
    for (const [label,value,color,portion] of identity.fields) {
      const span = width*portion;
      write(label,x,3.7,8,'#475569',span-2.3);
      write(value,x,8.1,11,color,span-2.3);
      x += span;
    }
    write(identity.date,margin,14,10,'#172D3E',35);
    if (context) write(context,right-22,14,8,'#0F766E',41,'right');
    write(page+' / '+pages,right,14,9,'#475569',19,'right');
    doc.restoreGraphicsState();
  }

  const format = {
    pdfIdentity, pdfFooter, pdfDate, pdfFields, pdfPriceText, pdfAmount, pdfPnl, pdfPercent, pdfReturn,
    pdfScenarioPrice, pdfStrikePrice, pdfKoPrice, bosTarget, priceLevels, aboveKo,
    money, signedMoney, returnMoney, price, rate, quote, signedRate, pdfTimestamp, pdfTerms,
    shares: value => Number.isFinite(value) ? integer.format(value === 0 ? 0 : value) : dash
  };

  root.AccumulatorFormat = Object.freeze(format);
  if (typeof module === 'object' && module.exports) module.exports = format;
})(globalThis);
