/* Two pages for an observed NVDA knock-out. All settlement and scenario
   amounts come from the same review used by the form and the PDF preview. */
(() => {
  'use strict';

  const date = window.AccumulatorFullPackMarket.dateLabel;
  const fixed = (n, places = 2, minimum = places) => n.toLocaleString('en-US', {
    minimumFractionDigits:minimum, maximumFractionDigits:places
  });
  const count = n => fixed(n, 0);
  const format = window.AccumulatorFormat;
  const {money:usd,signedMoney:money,pdfPercent:percent,pdfReturn:change} = format;

  function tradeTotal(plan, shareGain, interest) {
    return shareGain + plan.cost + plan.refund + interest - plan.capital;
  }

  const tone = (C, n) => n > 0 ? C.ko : n < 0 ? C.strike : C.figure;
  const shares = n => count(n) + (n === 1 ? ' share' : ' shares');
  const days = n => count(n) + (n === 1 ? ' day' : ' days');

  function metrics(w, top, items, widths, height = 27) {
    const C = w.colors;
    let left = w.x;
    w.rect(left, top, w.width, height, C.wash, 2);
    items.forEach(([label, value, color = C.figure, detail], i) => {
      const span = w.width * widths[i];
      const max = span - 8;
      if (i) w.line(left, top+4, left, top+height-4, C.line, .4);
      w.text(label, left+4, top+7, {size:12.5, bold:true, color:C.muted, max});
      w.text(value, left+4, top+20, {size:25, bold:true, color, max});
      if (detail) w.text(detail, left+4, top+height-4, {size:13.5, color:C.muted, max});
      left += span;
    });
  }

  // Only actual closes through KO are plotted. An opening or executed
  // fixing is a reference line and is never inserted as the first close.
  function tradeChart(w, report, prices, top) {
    const C = w.colors, v = report.review;
    const {startDate, simulation:sim} = report.selection;
    const rows = v.closes.map((value, i) => [sim.observations[i],value]);
    const initial = prices.daily.find(([d]) => d === startDate);
    if (initial) rows.unshift(initial);
    const left = w.x + 23, right = w.x + w.width - 6;
    const bottom = top + 47;
    const values = [report.spot, report.ko, report.strike, ...rows.map(row => row[1])];
    const hi = Math.max(...values), lo = Math.min(...values);
    const pad = Math.max((hi-lo)*.1, hi*.015, .01);
    const min = Math.max(0,lo-pad), max = hi+pad;
    const y = value => bottom - (value-min)/(max-min) * (bottom-top);
    const x = i => rows.length === 1 ? right : left + i*(right-left)/(rows.length-1);
    const base = 10 ** Math.floor(Math.log10((max-min)/4));
    const step = Math.max(1,[1,2,2.5,5,10].map(n => n*base).find(n => n >= (max-min)/4) ?? 10*base);
    for (let i=Math.ceil(min/step); i<=Math.floor(max/step); i++) {
      const value = i*step;
      w.line(left, y(value), right, y(value), C.line);
      w.text(w.sharePrice(value), left-2, y(value)+1.5, {size:12, color:C.muted, max:21, align:'right'});
    }
    const levels = [
      ['Fixing',report.spot,C.muted,[3,1.3]],
      ['Strike',report.strike,C.strike,[1,1]],
      ['KO',report.ko,C.ko,[2,1]]
    ];
    levels.forEach(([label,price,color,dash],i) => {
      w.line(left, y(price), right, y(price), color, .45, dash);
      const xx = w.x+i*w.width/3;
      w.line(xx, bottom+15, xx+8, bottom+15, color, .7, dash);
      const amount = label === 'Strike' ? w.strikePrice(price) : label === 'KO' ? w.koPrice(price) : w.sharePrice(price);
      w.text(label+' '+amount, xx+10, bottom+16.7, {size:13.5, bold:true, color, max:w.width/3-11});
    });
    const points = rows.map(([,value], i) => [x(i),y(value)]);
    w.trace(points, C.blue, .85);
    if (rows.length <= 14) points.slice(0,-1).forEach(([xx,yy]) => w.dot(xx,yy,C.blue,1.25));
    const last = rows.length-1;
    w.dot(right, y(v.koPrice), C.paper, 2.9);
    w.dot(right, y(v.koPrice), C.ko, 2.1);
    const ticks = Math.min(last,4);
    for (let i=0; i<=ticks; i++) {
      const j = ticks ? Math.round(i*last/ticks) : last;
      w.text(date(rows[j][0]), x(j), bottom+7, {
        size:12.5, color:C.muted, align:j === last ? 'right' : 'center', max:24
      });
    }
  }

  function summary(w, r, prices, target) {
    const C = w.colors, v = r.review, p = v.plan;
    const pct = n => w.reportNumber(n)+'%';
    const {startDate, quote, simulation:sim} = r.selection;
    const over = !p.confirmed && r.aboveTarget > 0;
    const sofr = Number.isFinite(v.interest);
    const total = tradeTotal(p,p.koGain,v.interest ?? 0);
    const end = 319 + (over ? 10 : 0) + (sofr ? 10 : 0);
    const excess = Number((v.koPrice-r.ko).toFixed(6));
    const spread = excess === 0 ? 'at' : (excess < 1 ? 'less than $1' : usd(excess))+' above';
    w.begin(1,'Trade review','Knock-out on '+date(v.koDate),
      'NVDA closed at '+w.sharePrice(v.koPrice)+', '+spread+' the '+w.koPrice(r.ko)+' barrier.', end+69);
    const left = w.x, right = w.x+w.width;
    const funding = quote.fundingMode === 'booked' ? 'Booked amount' : 'Modelled funding';
    const origin = p.confirmed ? 'Issuer settlement' : 'Est. release';
    metrics(w,46,[
      [p.confirmed ? 'PRINCIPAL REFUND' : 'EST. PRINCIPAL REFUND',usd(p.refund), C.figure,
        origin+'  /  '+date(p.settlementDate || v.release)],
      [p.confirmed ? 'ISSUER SHARES' : 'EST. SHARES', count(p.shares), C.figure,
        p.confirmed ? 'Per settlement notice' : count(sim.dailyShares)+' per day x '+days(p.shares/sim.dailyShares)]
    ],[.61,.39],33);
    w.rect(left,46,1.4,33,C.teal);
    let y = 90;
    if (over) {
      w.text('Modelled funding exceeds the target by '+usd(r.aboveTarget)+'. Check the booked amount.',left,y,
        {size:14.5, bold:true, color:C.strike});
      y += 10;
    }
    w.text('NVDA daily closes',left,y,{size:18,bold:true,max:75});
    w.text(date(startDate)+' to '+date(v.koDate),right,y,{size:13.5,color:C.muted,align:'right',max:w.width-78});
    tradeChart(w,r,prices,y+8);
    y += 84;
    w.text('Paper return at knock-out',left,y,{size:18,bold:true,max:106});
    w.text('Observation '+v.checked+'  /  '+days(p.koDays)+' after trade',right,y,{size:13,color:C.muted,align:'right',max:w.width-108});
    metrics(w,y+5,[
      ['SHARE P&L',money(p.koGain),tone(C,p.koGain)],
      ...(sofr ? [['EST. SOFR',usd(v.interest),C.blue]] : []),
      ['TOTAL P&L',money(total),tone(C,total)],
      ['RETURN ON CAPITAL',change(100*total/p.capital),tone(C,total)]
    ],sofr?[.25,.22,.25,.28]:[.32,.32,.36]);
    y += 44;
    const terms = [
      [funding, usd(p.capital), 'Share cost', usd(p.cost)],
      ['Fixing',w.sharePrice(r.spot), 'Value at KO',usd(v.koValue)],
      ['Strike',w.strikePrice(r.strike), 'KO level',w.koPrice(r.ko)],
      ['Tenor',r.months+'M', 'Guarantee', quote.minimum+'M'],
    ];
    terms.forEach((row,i) => {
      const yy = y+10*i;
      row.forEach((cell,j) => {
        const xx = left + (j < 2 ? 0 : w.width/2+4);
        const span = w.width/2-4;
        const label = j%2 === 0;
        w.text(cell,label ? xx : xx+span,yy, {size:14.5, bold:!label, color:label ? C.muted : C.ink,
          max:label ? 41 : span-43, align:label ? 'left' : 'right'});
      });
      w.line(left,yy+3.5,right,yy+3.5);
    });
    y += 41;
    if (sofr) {
      w.text('Estimated SOFR at '+pct(r.rate)+' p.a.  /  '+usd(v.interest)+' separate from the refund.',left,y,{size:14,bold:true});
      y += 10;
    }
    w.rect(left,y-3,w.width,25,C.wash,2);
    if (p.shares) {
      const atKO = v.asOf === v.koDate;
      const result = atKO ? money(p.koGain/p.shares)+' per share' : money(p.currentGain)+' P&L';
      w.text((atKO ? 'Latest close' : 'If held')+' on '+date(v.asOf)+' at '+w.sharePrice(v.mark),left+4,y+5,
        {size:14,bold:true,max:105});
      w.text(result,right-4,y+5,{size:15,bold:true,color:tone(C,p.currentGain),align:'right',max:w.width-116});
      w.text(shares(p.shares)+' worth '+usd(v.value)+'  /  Share returns exclude interest and costs.',left+4,y+15,
        {size:13.5,color:C.muted,max:w.width-8});
    } else {
      w.text('No shares due at knock-out',left+4,y+5,{size:15,bold:true});
      w.text('The latest close of '+w.sharePrice(v.mark)+' on '+date(v.asOf)+' does not affect the refund.',left+4,y+15,
        {size:13.5,color:C.muted,max:w.width-8});
    }
    y += 33;
    w.text(p.confirmed ? 'Shares, refund and date reflect the entered settlement details.' :
      'Check the share count, refund and payment date with the issuer.',left,y,{size:14,bold:true});
    w.text((r.selection.usedOpen ? 'Execution uses the opening price.' : 'Execution uses the entered price.')+
      ' No ordinary purchase on the KO day.',left,y+8,{size:12.5,color:C.muted});
    if (!p.confirmed) w.text(days(v.eligible)+' x '+count(sim.dailyShares)+' per day + '+shares(v.extra)+' under the guarantee = '+shares(p.shares)+'.',
      left,y+16,{size:12.5,color:C.muted});
    const open = window.AccumulatorFullPackMarket.openUrl;
    w.metricStrip(w.marketCards(w,prices.daily,target),end);
    w.text(w.roundNote,left,end+40,{size:13,color:C.muted});
    const links = prices.url === open ? [['Stock Analysis / NVDA opens and closes',open]] :
      [[prices.label,prices.url],['NVDA opening prices',open]];
    if (target?.source) links.push(['Target source',target.source]);
    w.links(links,end+48);
  }

  function ladder(w, rows, y, sofr) {
    const C = w.colors;
    const head = ['Price level','NVDA','Share P&L',...(sofr?['SOFR']:[]),'Total P&L','Return on capital'];
    const widths = sofr ? [.195,.13,.185,.12,.18,.19] : [.25,.145,.2,.2,.205];
    const row = (data,top,header,active,gain,highlight) => {
      let left = w.x;
      data.forEach((label,j) => {
        const span = w.width*widths[j];
        w.text(label, j ? left+span-2 : left+3, top+7, {
          size:header ? 13 : 15.5, color:highlight ? C.white : header ? C.muted : j>1 ? tone(C,gain) : C.figure,
          align:j ? 'right' : 'left', max:span-5, bold:header || active || j===1
        });
        left += span;
      });
    };
    w.rect(w.x,y,w.width,10,C.wash);
    row(head,y,true);
    rows.forEach(({label,price,returnPct,gain,total,interest,highlight},i) => {
      const top = y+(i+1)*10;
      const target = label.includes('Sell target'), close = label.includes('KO close');
      if (highlight) w.rect(w.x,top,w.width,10,C.ko);
      else if (target || close) {
        w.rect(w.x,top,w.width,10,target ? C.positiveWash : C.tealWash);
        w.rect(w.x,top,1.2,10,target ? C.ko : C.teal);
      } else if (!(i%2)) w.rect(w.x,top,w.width,10,C.white);
      row([label,w.sharePrice(price),money(gain),...(sofr?[usd(interest)]:[]),money(total),change(returnPct)],
        top,false,Boolean(label),total,highlight);
      w.line(w.x,top+10,w.x+w.width,top+10);
    });
  }

  function plan(w, r) {
    const C = w.colors, v = r.review, p = v.plan;
    const left = w.x, right = left+w.width;
    const expected = p.confirmed ? 'SETTLEMENT' : 'EST. RELEASE';
    const title = p.confirmed ? 'PRINCIPAL REFUND' : 'EST. PRINCIPAL REFUND';
    const sell = p.shares > 0;
    const interest = v.interest ?? 0;
    const sofr = Number.isFinite(v.interest);
    const rows = sell ? format.priceLevels(r,p.rows.filter(({label})=>
      ['Downside','Upside','Sell target','Rollover'].includes(label)).map(row=>row.price)).map(level=>{
      const gain = (level.price-r.strike)*p.shares;
      const total = tradeTotal(p,gain,interest);
      return {...level,gain,total,interest,returnPct:100*total/p.capital};
    }) : [];
    const salePrice = Math.max(format.aboveKo(r.ko),format.pdfScenarioPrice(p.sale));
    const gainAtSale = (salePrice-r.strike)*p.shares;
    const saleTotal = tradeTotal(p,gainAtSale,interest);
    const rolloverPrice = format.pdfScenarioPrice(p.rollover);
    const koTotal = tradeTotal(p,p.koGain,interest);
    const height = sell ? 305 + rows.length*10 : 224;
    w.begin(2,'Returns and rollover','Your return and rollover plan',
      sell ? 'Total at KO on '+shares(p.shares)+'   /   '+money(koTotal)+' ('+change(100*koTotal/p.capital)+' on capital)' :
        'No shares are due. The next steps depend on the cash available.',height);

    const step = w.width/3;
    const timeline = [
      ['TRADE', date(r.selection.startDate),w.sharePrice(r.spot)+' fixing',C.blue],
      ['KNOCK-OUT', date(v.koDate),w.sharePrice(v.koPrice)+' close',C.ko],
      [expected,date(v.release),p.confirmed ? 'Issuer figures' : 'Confirm with issuer',C.paid]
    ];
    timeline.forEach(([label,when,detail,color],i) => {
      const x = left+i*step;
      if (i<2) w.line(x+4,48,x+step-2,48,C.line,.5);
      w.dot(x+1.6,48,color,1.5);
      w.text(label,x,56,{size:12,bold:true,color,max:step-3});
      w.text(when,x,65,{size:16.5,bold:true,max:step-3});
      w.text(detail,x,72,{size:13,color:C.muted,max:step-3});
    });

    w.rect(left,78,w.width,39,C.wash,2);
    w.rect(left,78,1.4,39,C.teal);
    w.text(title,left+5,86,{size:13,bold:true,color:C.muted,max:93});
    w.text(usd(p.refund),left+5,101,{size:28,bold:true,color:C.figure,max:93});
    w.text(p.refund ? 'Keep the refund in USD' : 'No principal to redeploy',left+102,87,
      {size:16.5,bold:true,color:C.teal,max:w.width-106});
    w.text(p.refund ? 'Once credited, hold it in an' : 'Check available cash before',left+102,94,{size:14,max:w.width-106});
    w.text(p.refund ? 'interest-bearing USD account.' : 'considering a new position.',left+102,101,{size:14,max:w.width-106});
    w.text(p.refund ? 'The cash stays ready to reinvest. Interest depends on the account rate and time held.' :
      'The rollover example would require another source of funding.',
      left+5,111,{size:13,color:C.muted,max:w.width-9});

    const action = (y,label,value,color) => {
      w.text(label,left,y,{size:18,bold:true,max:97});
      w.text(value,right,y,{size:19,bold:true,color,align:'right',max:w.width-100});
    };
    if (sell) {
      action(130,v.mark >= salePrice ? '1   /   Sale level reached' : '1   /   If NVDA rises','Sale at '+w.sharePrice(salePrice),C.teal);
      w.text('Illustrative sale '+percent(100*(salePrice/r.ko-1))+' above the '+w.koPrice(r.ko)+' KO barrier.',left,139,
        {size:14.5});
      w.text('From the '+w.sharePrice(v.koPrice)+' KO close    '+money(salePrice-v.koPrice)+' ('+change(100*(salePrice/v.koPrice-1))+')    /    From strike    '+
        money(salePrice-r.strike)+' ('+change(100*(salePrice/r.strike-1))+')',left,148,{size:14.5,bold:true});
      metrics(w,154,[
        ['SHARE P&L',money(gainAtSale),tone(C,gainAtSale)],
        ...(sofr ? [['EST. SOFR',usd(interest),C.blue]] : []),
        ['TOTAL P&L',money(saleTotal),tone(C,saleTotal)],
        ['RETURN ON CAPITAL',change(100*saleTotal/p.capital),tone(C,saleTotal)]
      ],sofr?[.25,.22,.25,.28]:[.32,.32,.36]);
    } else {
      w.text('No shares to sell or hold',left,131,{size:18,bold:true});
      w.text('Review the settlement details before reinvesting any released cash.',left,140,{size:14.5});
    }
    const y = sell ? 195 : 157;
    action(y,(sell ? '2   /   ' : '')+'Rollover on a dip',rolloverPrice>0 && rolloverPrice<r.ko ?
      'Review near '+w.sharePrice(rolloverPrice) : 'Review on a decline',C.blue);
    w.text(rolloverPrice>0 && rolloverPrice<r.ko ?
      'At '+w.sharePrice(rolloverPrice)+', NVDA would be '+percent(100*(1-rolloverPrice/r.ko))+' below the previous KO level.' :
      'Review the NVDA price and available issuer terms before rolling over.',left,y+9,{size:14.5});
    w.text('Request a new quote. Check the strike, KO and total commitment before reinvesting.',left,y+17,{size:14});
    if (sell) {
      w.text('Allow for any NVDA shares you keep when deciding how much to invest.',left,y+25,{size:14});
      w.line(left,y+31,right,y+31);
      w.text('If you hold '+shares(p.shares),left,y+43,{size:18,bold:true,max:102});
      w.text('$10 move  /  '+usd(10*p.shares)+' change',right,y+43,{size:14,color:C.muted,align:'right',max:w.width-105});
      ladder(w,rows,y+49,sofr);
    }
    w.text(sell ? 'The scenarios are illustrative. Gains and losses remain on paper until you sell.' :
      'The new entry price is an example. A new trade requires a fresh quote.',left,height-33,
      {size:13.5,bold:true,color:C.muted});
    w.text('Total P&L uses share proceeds and principal refund'+(sofr?' plus estimated SOFR':'')+
      ', less '+usd(p.capital)+' invested.',
      left,height-24,{size:13,color:C.muted});
  }

  window.AccumulatorKoPages = {summary,plan};
})();
