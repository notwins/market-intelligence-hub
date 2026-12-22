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

  function pdfClock(date) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone:'Asia/Singapore', year:'numeric', month:'2-digit', day:'2-digit',
      hourCycle:'h23', hour:'2-digit', minute:'2-digit'
    }).formatToParts(date).map(({type,value}) => [type,value]));
    return `${p.year}-${p.month}-${p.day}-${p.hour}${p.minute}sgt`;
  }

  // Use the full contract schedule, never the shares from an illustrative early exit.
  function pdfAllocation({quote:q, simulation:s, spot, capital}) {
    const level = (price, pct) => price == null ? pct : price / spot * 100;
    const total = s.dailyShares ? s.dailyShares * s.days : s.maximum * q.months;
    return {
      product:/\bSI\b/i.test(q.product) ? 'si' : 'sn', minimum:q.minimum, months:q.months,
      strike:level(q.strikePrice,q.strike), ko:level(q.koPrice,q.ko),
      ki:level(q.kiPrice,q.ki), coupon:q.coupon, spot, capital,
      invested:q.quantityWithinBudget ? s.committed : s.payment,
      daily:s.dailyShares ?? total / s.days, monthly:total / q.months,
      dailyAverage:!s.dailyShares, monthlyAverage:Boolean(s.dailyShares), total, days:s.days
    };
  }

  function pdfIdentity(selections, generatedAt, edition = 'research') {
    const rows = selections.filter(Boolean).map(pdfAllocation);
    return {filename:pdfName(rows, generatedAt, edition), fields:pdfFields(rows)};
  }

  const dec = n => String(Number(n.toFixed(2)));
  function pdfFields(rows) {
    const pct = n => Number.isFinite(n) ? dec(n)+'%' : 'N/A';
    const amount = n => '$'+n.toLocaleString('en-US',{maximumFractionDigits:2});
    const values = key => rows.map(r => r[key]);
    const unique = key => [...new Set(values(key))];
    const range = (key, format = n => n.toLocaleString('en-US',{maximumFractionDigits:2})) => {
      const a = unique(key);
      if (!a.some(Number.isFinite)) return 'N/A';
      if (a.length === 1) return format(a[0]);
      return a.every(Number.isFinite) ? format(Math.min(...a))+'-'+format(Math.max(...a)) : 'Varies';
    };
    const r = rows[0];
    const fields = [
      ['Coupon',range('coupon',pct),'#1E40AF',.105],
      ['KO',range('ko',pct),'#166534',.105],
      ['KI',range('ki',pct),'#B91C1C',.08],
      ['Invested USD',range('invested',amount),'#854D0E',.19],
      [values('dailyAverage').some(Boolean)?'Avg shares/day':'Shares/day',range('daily'),'#6D28D9',.15],
      [values('monthlyAverage').some(Boolean)?'Avg shares/mo':'Shares/month',range('monthly'),'#0F766E',.16],
      ['Total shares / days',Number.isFinite(r?.total) ? range('total')+' / '+range('days') : 'N/A','#86198F',.21]
    ];
    return fields;
  }

  function pdfName(rows, generatedAt, edition) {
    const r = rows[0];
    let name = 'nvda-accumulator '+edition;
    if (rows.length === 1) {
      const size = Number((r.capital/1000).toFixed(5));
      const daily = Math.round(r.daily) || dec(r.daily);
      name = `nvda-${r.product} ${r.minimum}gm ${r.months}m s${dec(r.strike)} ko${dec(r.ko)} -${size}k ${daily}x`;
    } else if (rows.length) {
      name = 'nvda-'+[...new Set(rows.map(row=>row.product))].sort().join('-')+' '+rows.length+' notes '+edition;
    }
    if (r) name += ' - usd'+dec(r.spot);
    return name+' - '+pdfClock(generatedAt)+'.pdf';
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
    write(identity.filename,margin,14,10,'#172D3E',width-(context?66:22));
    if (context) write(context,right-22,14,8,'#0F766E',41,'right');
    write(page+' / '+pages,right,14,9,'#475569',19,'right');
    doc.restoreGraphicsState();
  }

  const format = {
    pdfIdentity, pdfFooter, pdfClock, pdfFields,
    money, signedMoney, returnMoney, price, rate, quote, signedRate, pdfTimestamp, pdfTerms,
    shares: value => Number.isFinite(value) ? integer.format(value === 0 ? 0 : value) : dash
  };

  root.AccumulatorFormat = Object.freeze(format);
  if (typeof module === 'object' && module.exports) module.exports = format;
})(globalThis);
