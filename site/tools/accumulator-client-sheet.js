// Client export for the single contract plotted in the simulator.
(() => {
  'use strict';
  const profile = window.AccumulatorBetaProfile;
  const symbol = profile?.symbol ?? 'NVDA';
  const companyPages = profile ? null : window.AccumulatorCompanyPages;
  const researchCount = 2 + (companyPages?.count ?? 0);
  const fmt = window.AccumulatorFormat;
  const figures = window.FinancialDisplay;
  const navy = '#122B43', ink = '#25374B', muted = '#526477', teal = '#276976';
  const ai = '#6D28D9', lavender = '#F5F3FF', strike = '#7652A3', ko = '#497C31';
  const loss = '#A03543', line = '#D3DFE6', pale = '#F2F6FA';
  const cents = value => Math.round((value + Number.EPSILON * Math.abs(value)) * 100);
  function number(value,digits) {
    const result=figures.number(value,digits);
    if (result==='—') return 'n/a';
    return result==='≈0' ? (value<0?'>-':'<')+(10**-digits).toFixed(digits) : result;
  }
  const price = value => '$'+number(value,Math.abs(value)<1?4:2);
  const money = value => symbol==='NVDA' ? fmt.pdfAmount(value) :
    (value<0?'-':'')+'$'+number(Math.abs(value),Math.abs(value)>=1000?0:2);
  const signed = value => symbol==='NVDA' ? fmt.pdfPnl(value) : (value>0?'+':'')+money(value);
  const multiple = value => Number.isFinite(value)?number(value,1)+'×':'n/a';
  const pct = value => symbol==='NVDA' ? fmt.pdfPercent(value) : number(value,Math.abs(value)<1?2:1)+'%';
  const billion = value => number(value/1000,value<100000?2:1);
  const asDate = iso => new Intl.DateTimeFormat('en-GB', {
    day:'numeric', month:'short', year:'numeric', timeZone:'UTC'
  }).format(new Date(iso+'T00:00:00Z'));
  const asMonth = iso => asDate(iso).split(' ').slice(1).join(' ');

  // Consolidated GAAP USD millions and diluted EPS from the linked quarterly filings.
  const peers = [
    {ticker:'AMD',name:'AMD',end:'2026-09-26',revenue:13377,grossProfit:7210,operatingIncome:2832,netIncome:2428,dilutedEps:1.46,
      filing:'https://www.sec.gov/Archives/edgar/data/2488/000000248826000191/0000002488-26-000191-index.htm'},
    {ticker:'AVGO',name:'Broadcom',end:'2026-08-02',revenue:29591,grossProfit:20456,operatingIncome:15955,netIncome:13088,dilutedEps:2.68,
      filing:'https://www.sec.gov/Archives/edgar/data/1730168/000173016826000080/0001730168-26-000080-index.htm'}
  ];
  const beta2Url = new URL('../stocks-beta2.html',location.href).href;

  async function asset(path) {
    const response=await fetch('../'+path,{signal:AbortSignal.timeout(12000)});
    if (!response.ok) throw Error('Could not load '+path);
    return response;
  }
  async function logo(ticker) {
    try {
      if (profile && ticker===symbol) return await window.AccumulatorBetaPdfGraphics.rasterize({url:profile.mark});
      const path='assets/company-logos/'+ticker+'.webp';
      const image=await createImageBitmap(await (await asset(path)).blob());
      const canvas=document.createElement('canvas');
      canvas.width=image.width;
      canvas.height=image.height;
      canvas.getContext('2d').drawImage(image,0,0);
      image.close();
      return {data:canvas.toDataURL('image/png'),ratio:canvas.width/canvas.height};
    } catch {
      return null;
    }
  }
  async function valuations() {
    const [history,adjustments]=await Promise.all([
      asset('data/stocks-beta2-monthly-history.json?v=20261121').then(r=>r.json()),
      asset('data/stocks-beta2-history-adjustments.json').then(r=>r.json())
    ]);
    const charts=window.StocksBeta2Charts;
    return Object.fromEntries(['NVDA','AMD','AVGO'].map(ticker=>{
      const security=history.securities.find(company=>company.ticker===ticker+' US');
      const {data,company}=charts.chartHistory(history,security,adjustments);
      return [ticker,Object.fromEntries(['forward_pe','forward_pb'].map(metric=>[
        metric,charts.historyPoints(data,company,metric,0,data.months.length-1).map(p=>[p.quote,p.value])
      ]))];
    }));
  }

  const ledgerColumns = {
    0: [['Month / event'], 27], 1: [[symbol, 'price'], 13], 2: [['Shares', 'bought'], 13],
    3: [['Total shares', 'bought'], 14], 'shares-sold': [['Shares', 'sold'], 12],
    'sale-cash': [['Cash from', 'sales'], 20], 'shares-held': [['Shares', 'held'], 12],
    4: [['Cash for', 'shares'], 18], 5: [['Cash', 'refunded'], 17], sofr: [['SOFR', 'earned'], 17],
    6: [['Total', 'value'], 18], 7: [['P&L'], 16]
  };
  const sensitivityColumns = {
    0: [[symbol+' sale', 'price'], symbol==='NVDA'?42:22], 1: [['Shares sold', 'at exit'], 22], 2: [['Market value', 'at exit'], 23],
    3: [['Earlier sale', 'proceeds'], 23], 4: [['Share profit', '/ loss'], 22], 5: [['Cash', 'refunded'], 23],
    6: [['Total value'], 23], 7: [['Total P&L'], 22],
    'share-return': [['Return on', 'shares'], 20], 'investment-return': [['Return on', 'total invested'], 23],
    'market-cap': [['Implied', 'market cap'], 21], pe: [['Trailing', 'P/E'], 15], pb: [['P/B'], 14]
  };
  const valuationColors = {
    'market-cap': ['#095C62', '#E9F6F5'],
    pe: ['#5A3877', '#F4EDFA'],
    pb: ['#744B1C', '#FDF3E3']
  };
  const ledgerAmountColumns = new Set(['sale-cash','4','5','6','sofr','7']);
  function capturedAmount(value, isPnl = false) {
    const match = /^([+-]?)\$([\d,]+(?:\.\d+)?)$/.exec(value);
    if (!match) return value;
    const amount = Number(match[2].replaceAll(',','')) * (match[1]==='-' ? -1 : 1);
    return isPnl ? signed(amount) : money(amount);
  }

  function captureTable(body, definitions) {
    const shown = cell => !cell.hidden && !cell.classList.contains('beta-column-hidden');
    const table = body.closest('table');
    const columns = Array.from(table.tHead.rows[0].cells).flatMap((cell, index) => {
      if (!shown(cell)) return [];
      const slot = cell.dataset.betaSlot || cell.dataset.betaColumn || String(index);
      const [label, width] = definitions[slot];
      // Users can reorder the displayed columns. Keep each number under its original heading.
      const figure = body.rows[0]?.cells[index]?.querySelector('[data-exit-figure]')?.dataset.exitFigure;
      return [{label,width,index:figure ?? index,slot,numeric:index>0,valuation:valuationColors[cell.dataset.exitValuation]}];
    });
    if (symbol==='NVDA' && definitions===sensitivityColumns) {
      const levels=window.AccumulatorBetaExitSensitivity.pdfRows(body);
      if (levels) {
        const firstTotal=columns.findIndex(({slot})=>slot==='7');
        const interest=levels[0]?.sofr;
        if (interest !== null && interest !== undefined) {
          columns.splice(firstTotal < 0 ? columns.length : firstTotal,0,{label:['SOFR','interest'],width:16,numeric:true});
        }
        return {columns,rows:levels.map(({figures,highlight,sofr})=>
          columns.map(({index})=>({...((index===undefined) ? {value:sofr} : figures[index]),highlight})))};
      }
    }
    const rows = Array.from(body.rows, row => Array.from(row.cells).filter(shown).map((cell,index) => {
      let value=cell.textContent.trim().replace(/[\u2010-\u2015\u2212]/g,'-');
      const slot=columns[index].slot;
      if (symbol==='NVDA' && definitions===ledgerColumns) {
        if (ledgerAmountColumns.has(slot)) value=capturedAmount(value,slot==='7');
        if (slot==='1' && /^\$[\d,.]+$/.test(value)) {
          value=fmt.money(fmt.pdfScenarioPrice(Number(value.slice(1).replaceAll(',',''))));
        }
      }
      return {value,refund:cell.classList.contains('refund-cell'),heat:cell.dataset.betaHeat};
    }));
    return {columns,rows};
  }

  function captureScenario() {
    if (document.getElementById('beta-sale-sensitivity').hidden) {
      throw Error('Enter valid delivery sale prices to include the scenario tables.');
    }
    const frame = document.querySelector('#overview .chartFrame');
    const svg = frame.querySelector('#overviewPlot svg');
    if (!svg) throw Error('The scenario chart is loading. Please try again.');
    const {snapshotSvg} = window.AccumulatorBetaPdfGraphics;
    const axis = snapshotSvg(frame.querySelector('.axis svg'));
    const plot = snapshotSvg(svg);
    plot.copy.setAttribute('x', axis.width);
    const chart = '<svg xmlns="http://www.w3.org/2000/svg" width="'+(axis.width+plot.width)+'" height="'+plot.height+'">'+
      axis.copy.outerHTML+plot.copy.outerHTML+'</svg>';
    const legend = Array.from(document.querySelectorAll('#overview .legend span:not([hidden])'), item => {
      const style = getComputedStyle(item, '::before');
      return {
        label: item.classList.contains('path') ? 'Simulated '+symbol : item.textContent.trim(),
        color: style.borderTopColor.match(/\d+/g).slice(0,3).map(Number),
        stroke: style.borderTopStyle
      };
    });
    const contents = id => document.getElementById(id).textContent.trim();
    return {
      chart, legend, historyNote:contents('overviewHistoryNote'),
      ledger:captureTable(document.getElementById('overviewRows'),ledgerColumns),
      sensitivity:captureTable(document.getElementById('saleRange'),sensitivityColumns),
      outcome:['overview-total-shares','overview-cash-refunded','overview-exit-value','overview-pnl'].map(contents)
    };
  }

  function generate(selection, market, withResearch, logos, valuation, scenario, stamp, terms, identity) {
    if (!selection) throw Error('Enter a valid starting price and budget to prepare the sheet.');
    if (!window.jspdf?.jsPDF) throw Error('The PDF library is loading. Please try again.');
    const {quote:q, spot, capital, startDate, simulation:sim, path, usingDatedSpot} = selection;
    const sharePrice=symbol==='NVDA'?fmt.money:price;
    const pathPrice=value=>sharePrice(identity && value!==spot && value!==sim.ko ? fmt.pdfScenarioPrice(value) : value);
    const quoteBasis = q.manualStrike ? 'Manual strike · modeled terms' :
      q.template ? 'Trade template · modeled terms' :
      'Indicative pricing as of '+Accumulator.indicationDates([q])+
        (q.upfrontBps ? ' / '+q.upfrontBps+' bp upfront' : '');
    const referenceNote = usingDatedSpot ? 'Close '+asDate(startDate || market.latest[0]) :
      startDate ? 'Start '+asDate(startDate)+' · manual' : 'Manual starting price';
    const strikeNote = q.strikePrice !== undefined ? (q.manualStrike?'Manual':'Template')+' USD per share' :
      fmt.quote(q.strike)+(q.manualStrike ? ' of reference · manual' : ' of reference');
    const koNote = q.koPrice === undefined ? fmt.quote(q.ko)+' of reference' : 'Template USD per share';
    const doc = new window.jspdf.jsPDF({format:'a4',unit:'mm',compress:true,putOnlyUsedFonts:true});
    doc.setProperties({title:symbol + ' accumulator | Client pricing and payoffs',author:identity?'':'Market Intelligence Hub'});
    const sheetCount = withResearch ? researchCount : 1;

    function type(size, bold, color) {
      doc.setFont('helvetica',bold?'bold':'normal'); doc.setFontSize(size); doc.setTextColor(color);
    }
    function text(value,x,y,size=10,color=ink,bold=false,align='left',maxWidth=180) {
      type(size,bold,color);
      const str=String(value);
      if (doc.getTextWidth(str)>maxWidth) doc.setFontSize(size*maxWidth/doc.getTextWidth(str));
      doc.text(str,x,y,{align});
    }
    function paragraph(str,y,w=180,size=10,color=muted) {
      type(size,false,color);
      doc.text(doc.splitTextToSize(str,w),15,y,{lineHeightFactor:1.25});
    }
    function rule(x1,y1,x2,y2,color=line,weight=.25) {
      doc.setDrawColor(color); doc.setLineWidth(weight); doc.line(x1,y1,x2,y2);
    }
    function fill(x,y,w,h,color) {
      doc.setFillColor(color); doc.rect(x,y,w,h,'F');
    }
    function header(title,page) {
      text(identity?'NVDA ACCUMULATOR':'MARKET INTELLIGENCE HUB',15,15,9,teal,true);
      const edition = page === 1 ? 'PRICING' : 'RESEARCH';
      text([symbol, edition, identity ? identity.date : terms].filter(Boolean).join('  /  '),195,15,9,muted,true,'right',115);
      rule(15,19,195,19);
      doc.setFont('times','bold'); doc.setFontSize(27); doc.setTextColor(navy);
      doc.text(title,15,33);
      mark(symbol,181,23,14,12);
      footer(page);
    }
    function footer(page) {
      if (identity) return fmt.pdfFooter(doc,identity,page,sheetCount,'',15);
      rule(15,279,195,279);
      text(symbol + ' accumulator   /   USD',15,285,8.5,muted);
      text('Generated ' + stamp + ' SGT',105,285,8.5,muted,false,'center');
      text(page+' / '+sheetCount,195,285,8.5,muted,false,'right');
    }
    function mark(ticker,x,y,w,h) {
      const img=logos[ticker];
      if (!img) return;
      const width=Math.min(w,h*img.ratio);
      const height=width/img.ratio;
      doc.addImage(img.data,'PNG',x+(w-width)/2,y+(h-height)/2,width,height,ticker);
    }
    function metric(x,y,w,label,value,detail,color=teal) {
      fill(x,y,w,22,pale);
      fill(x,y,w,.8,color);
      text(label,x+3.5,y+5.5,8.7,muted,true);
      text(value,x+3.5,y+13.5,16,color,true,'left',w-7);
      text(detail,x+3.5,y+19,8.1,ink,false,'left',w-7);
    }
    function table(y,widths,head,rows,numericFrom,rowH=7.3,emphasis=widths.length-1) {
      [head,...rows].forEach((row,i)=>{
        const highlight=identity&&String(row[0]).includes('Next > KO');
        if (highlight) fill(15,y,180,rowH,'#166534');
        else if (i===0) fill(15,y,180,rowH,navy);
        else if (i%2===1) fill(15,y,180,rowH,'#F2F6FA');
        let x=15;
        row.forEach((v,j)=>{
          const align=j>=numericFrom?'right':'left';
          const negative=typeof v==='string' && v.startsWith('-$');
          text(v,align==='right'?x+widths[j]-2.4:x+2.4,y+rowH/2+1.1,i===0?8.7:9.5,
            i===0||highlight?'#FFFFFF':negative?loss:ink,i===0||highlight||j===emphasis,align,widths[j]-4.8);
          x+=widths[j];
        });
        y+=rowH;
      });
      return y;
    }

    const headerHeight=7.3, rowHeight=3.65;
    function scenarioTable(y, {columns,rows}, height=rowHeight) {
      const span=columns.reduce((sum,{width})=>sum+width,0);
      let x=15;
      const layout=columns.map(({label,width,numeric,valuation})=>{
        const w=180*width/span;
        const column={label,numeric,x,w,cx:numeric?x+w-1.5:x+1.5,align:numeric?'right':'left',valuation};
        x+=w;
        return column;
      });
      fill(15,y,180,headerHeight,navy);
      layout.forEach(({label,cx,align,x,w,valuation})=>{
        if (valuation) fill(x,y,w,headerHeight,valuation[0]);
        label.forEach((part,i)=>{
          text(part,cx,y+(label.length===1?4.8:3+i*2.9),7.9,'#FFFFFF',true,align,w-3);
        });
      });
      rows.forEach((row,i)=>{
        const top=y+headerHeight+i*height;
        const highlight=row[0].highlight;
        if(highlight) fill(15,top,180,height,'#166534');
        else if(i%2===0) fill(15,top,180,height,pale);
        row.forEach(({value,refund,heat},index)=>{
          const {x,w,cx,align,numeric,valuation}=layout[index];
          const tone=valuation?.[0] ?? (heat?.startsWith('loss')?loss:heat?.startsWith('gain')?ko:ink);
          const shade=valuation?.[1] ?? (refund?'#EEEAF8':heat?.startsWith('loss')?'#FAEEF0':heat?.startsWith('gain')?'#EDF4EE':null);
          if(shade&&!highlight) fill(x,top,w,height,shade);
          text(value,cx,top+height-.95,height<rowHeight?8.2:9,highlight?'#FFFFFF':tone,highlight||!numeric||Boolean(heat||valuation),align,w-3);
        });
      });
      return y+headerHeight+rows.length*height;
    }

    const scheduledShares=sim.maximum*(sim.dailyShares ? sim.days : q.months);
    function scenarioPricing() {
      const scenarioPrice=sharePrice;
      const {image,legend,historyNote,ledger,sensitivity,outcome:[shares,refund,value,pnl]}=scenario;
      header(symbol+' pricing & payoffs',1);
      text(q.product+'  /  '+q.months+' months  /  '+q.minimum+'-month guarantee  /  Normal accumulator  /  Monthly settlement',15,40,10,ink,true);
      text(quoteBasis+'  /  '+fmt.shares(sim.maximum)+
        (sim.dailyShares?' shares per trading day  /  ':' shares per month  /  ')+fmt.shares(scheduledShares)+' scheduled shares',15,45,9,muted);
      metric(15,49,43,'Reference price',scenarioPrice(spot),referenceNote);
      metric(60.7,49,43,'Purchase strike',scenarioPrice(sim.strike),strikeNote,strike);
      metric(106.4,49,43,'Daily knock-out',scenarioPrice(sim.ko),koNote,ko);
      metric(152,49,43,'Modeled payment',money(sim.payment),'Target '+money(capital),navy);
      const exit=sim.koDay?'Knock-out on day '+sim.koDay+' (M'+sim.koMonth+')':'Maturity';
      text(path+'  /  '+exit+' at '+(identity?'approx. ':'')+pathPrice(sim.exit.price),15,77,11,navy,true);
      const summary=identity
        ? shares+' shares  /  '+capturedAmount(refund)+' refunded  /  '+capturedAmount(value)+' exit value  /  '+capturedAmount(pnl,true)+' total P&L'
        : shares+' shares bought  /  '+refund+' refunded  /  '+value+' exit value  /  '+pnl+' gross P&L';
      text(summary,15,82,9.5,ink,true);

      const chartTop=85;
      let keyX=15, keyOffset=0;
      const keys=legend.map(({label,color,stroke})=>{
        if (identity) label=fmt.pdfPriceText(label);
        type(8,false,muted);
        const keyWidth=doc.getTextWidth(label)+10;
        if (keyX+keyWidth>198) { keyX=15; keyOffset+=4; }
        const key={label,color,stroke,x:keyX,offset:keyOffset};
        keyX+=keyWidth;
        return key;
      });
      // Reserve space through the payoff examples above the risk disclosure.
      const sensitivityHeight=symbol==='NVDA'?3.25:rowHeight;
      const tablesHeight=2*headerHeight+ledger.rows.length*rowHeight+sensitivity.rows.length*sensitivityHeight;
      const maxChartHeight=262-chartTop-keyOffset-tablesHeight-29-(symbol==='NVDA'?4.4:0);
      const chartHeight=Math.min(60,180/image.ratio,maxChartHeight);
      const chartWidth=chartHeight*image.ratio;
      fill(15,chartTop,180,chartHeight,pale);
      doc.addImage(image.data,'PNG',15+(180-chartWidth)/2,chartTop,chartWidth,chartHeight);
      const legendTop=chartTop+chartHeight+4;
      keys.forEach(({label,color,stroke,x,offset})=>{
        const y=legendTop+offset;
        doc.setDrawColor(...color);
        doc.setLineWidth(.5);
        doc.setLineDashPattern(stroke==='dashed'?[1.3,.8]:stroke==='dotted'?[.35,.65]:[],0);
        doc.line(x,y-1,x+4,y-1);
        doc.setLineDashPattern([],0);
        text(label,x+5,y,8,muted);
      });
      const keyY=legendTop+keyOffset;
      text(identity?fmt.pdfPriceText(historyNote):historyNote,15,keyY+4,8,muted);
      let y=keyY+10;
      text('Monthly share ledger (USD)',15,y,11,navy,true);
      if (identity) text('Approximate prices. Ledger uses original path.',195,y,8,muted,false,'right');
      y=scenarioTable(y+2,ledger)+6;
      text('What if you sell at a different price at exit? (USD)',15,y,11,navy,true);
      if(identity) text('Simulated sale prices in $10 or $25 steps',195,y,8,muted,false,'right');
      y=scenarioTable(y+2,sensitivity,sensitivityHeight);
      const early=window.AccumulatorModel.simulateDaily(q,spot,capital,Array(sim.days).fill(sim.ko)).exit;
      const atReference=(cents(spot)-cents(sim.strike))*scheduledShares/100;
      text(sim.sofr
        ? 'Exit refund includes '+money(sim.sofr.total)+' SOFR at '+fmt.quote(sim.sofr.rate)+' p.a. on funded cash, simple ACT/360.'
        : 'If all shares are bought and sold at the reference price: '+signed(atReference)+' gross P&L. '+
          'First-day KO at the barrier: '+money(early.refunded)+' refunded, '+signed(early.profit)+' gross P&L.',
        15,y+5,8.5,muted);
      if(symbol==='NVDA') {
        const {quarter,periodEnd,balance,income}=window.AccumulatorNvdaFinancialData;
        text('Valuations hold '+(balance.sharesOutstanding/1000)+'B shares, '+price(income.trailingDilutedEps)+
          ' trailing EPS and '+price(balance.equity/balance.sharesOutstanding)+' book value per share fixed. '+quarter+' ended '+asDate(periodEnd)+'.',
          15,y+9.4,8.2,muted);
      }
    }

    function legacyPricing() {
      const qty = scheduledShares;
      header(symbol + ' pricing & payoffs',1);
      text(q.product+'   /   '+q.months+' months   /   Monthly settlement   /   Normal accumulator',15,41,11,ink,true);
      text(quoteBasis,15,48,10,muted);
      const perShare=(cents(spot)-cents(sim.strike))/100;
      const flatProfit=qty*(cents(spot)-cents(sim.strike))/100;
      fill(15,53,180,25,lavender);
      fill(15,53,1,25,ai);
      const position=profile?'Build a '+symbol+' position':'Build an NVIDIA position';
      text(perShare>0?position+' at a '+pct(100*perShare/spot)+' discount':position+' at a fixed strike',19,60,13,navy,true);
      text((perShare===0?'Strike equals the reference.':sharePrice(Math.abs(perShare))+' '+(perShare>0?'below':'above')+' reference per share.')+
        ' If ' + symbol + ' stays flat through maturity, gross P&L is '+signed(flatProfit)+'.',
        19,67,10,ink,true,'left',172);
      text('A sale below strike incurs a loss. A rally can end purchases early and limit participation.',
        19,73,9.5,muted,false,'left',172);
      metric(15,83,43,'Reference price',sharePrice(spot),
        referenceNote);
      metric(60.7,83,43,'Purchase strike',sharePrice(sim.strike),strikeNote,strike);
      metric(106.4,83,43,'Daily knock-out',sharePrice(sim.ko),fmt.quote(q.ko)+' of reference',ko);
      metric(152,83,43,'Modeled payment',money(sim.payment),'Target '+money(capital),navy);
      text('Share commitment',15,114,13,navy,true);
      text(fmt.shares(sim.maximum)+' shares per ' + (sim.dailyShares ? 'trading day' : 'month') + '   /   '+fmt.shares(qty)+' shares over the full tenor',15,120,10.5,ink,true);
      text(q.minimum+'-month guarantee: '+fmt.shares(sim.maximum*(sim.dailyShares ? sim.guaranteeDay : q.minimum))+' shares. '+sim.days+' trading days in the model.',15,126,9.5,muted);
      rule(15,131,195,131);
      text('If ' + symbol + ' knocks out during the guarantee',15,138,13,navy,true);
      const early = window.AccumulatorModel.simulateDaily(q,spot,capital,Array(sim.days).fill(sim.ko)).exit;
      text('Assume the first daily close reaches '+sharePrice(sim.ko)+' and the '+fmt.shares(early.shares)+' guaranteed shares sell at that price.',15,144,9.5);
      text('Unused capital refunded',15,152,9,muted); text('Gross profit on the shares',108,152,9,muted);
      text(money(early.refunded),15,159,14,ink,true); text(signed(early.profit),108,159,14,early.profit<0?loss:teal,true);
      text('If all shares are purchased',15,173,13,navy,true);
      text('Assume no knock-out before maturity. Sell all '+fmt.shares(qty)+' shares at the price shown.',15,179,9.5);
      const values=[['35% below reference',Math.round(cents(spot)*.65)],
        ['15% below reference',Math.round(cents(spot)*.85)],['Break-even',cents(sim.strike)],
        ['Flat at reference',cents(spot)]];
      if (cents(sim.ko)-cents(spot)>1) {
        values.push(['Halfway to knock-out', Math.floor((cents(spot)+cents(sim.ko))/2)]);
      }
      values.sort((a,b)=>a[1]-b[1]);
      if (identity) {
        const payouts=fmt.priceLevels({spot,ko:sim.ko,strike:sim.strike},[.65*spot,.85*spot])
          .map(({price:p,label})=>{
            const pnl = qty*(p-sim.strike);
            return [label||'Downside',sharePrice(p),money(qty*p),signed(pnl),fmt.pdfReturn(100*pnl/sim.payment)];
          });
        table(183,[47,28,34,34,37],['At sale','NVDA price','Share proceeds','Share P&L','Return on capital'],payouts,1,6.2);
      } else {
        const payouts=values.map(([label,saleCents])=>[label,price(saleCents/100),money(qty*saleCents/100),
          signed(qty*(saleCents-cents(sim.strike))/100)]);
        table(183,[62,34,43,41],['At sale',symbol + ' price','Share proceeds','Gross P&L'],payouts,1);
      }
      text('Your selected path',15,237,12,navy,true);
      const current=sim.exit;
      text(path+'  /  '+(sim.koDay?'Knock-out on day '+sim.koDay:'Maturity')+' at '+(identity?'approx. ':'')+pathPrice(current.price),15,243,10);
      const interest=identity && sim.sofr ? money(sim.sofr.total)+' SOFR   /   ' : '';
      text(fmt.shares(current.shares)+' shares   /   '+money(current.refunded)+' refunded   /   '+interest+
        signed(current.profit)+(identity?' total P&L   /   '+fmt.pdfReturn(current.rate)+' on capital':' gross P&L'),15,249,10,ink,true);
      paragraph(identity?'Sale rows use the price shown and the unrounded strike. The selected path uses its original prices.':'Display precision varies by size. Figures use the simulator values before display rounding.',256,180,9);
    }
    if (scenario) scenarioPricing();
    else legacyPricing();
    paragraph('Capital is at risk. Buying continues through a fall until maturity or knock-out. Worthless shares or issuer default can cause a total loss. Scenarios exclude fees, taxes and dividends. Final issuer terms govern.',scenario?268:265,180,9.2);
    if (!withResearch) return doc;

    doc.addPage();
    if (profile) {
      header(symbol + ' price history',2);
      const cutoff=new Date(market.latest[0]+'T00:00:00Z');
      cutoff.setUTCFullYear(cutoff.getUTCFullYear()-5);
      const history=market.ordered.filter(([day])=>Date.parse(day+'T00:00:00Z')>=cutoff.getTime());
      paragraph('SPDR Gold Shares. Recorded GLD exchange closes in USD per ETF share.',45,180,10.3,ink);
      chart(18,'GLD closes / five years',history,price,ai,173);
      text('Latest GLD close '+price(market.latest[1])+' on '+asDate(market.latest[0]),18,136,10.3,ink,true);
      paragraph('The probability cone uses trailing GLD daily log returns and a flat median. The model range can be exceeded.',146,175,9.6);
      const risk=window.AccumulatorHistoryRisk?.analyze(market.ordered,market.latest[0],market.latest[1],sim.strike);
      if (risk) {
        text('Historical declines from the latest close to the test strike',18,169,12,navy,true);
        table(176,[48,52,80],['Window','At the final close','At any month-end'],risk.rows.map(row=>
          [row.months+' months',row.endHits+' / '+row.total,row.touchHits+' / '+row.total]),1);
        paragraph('GLD completed monthly closes '+risk.startMonth+' to '+risk.endMonth+'. Windows overlap.',226,175,9);
      }
      text('Open Gold History',18,250,9,teal,true);
      doc.link(18,245,38,7,{url:new URL(profile.history,location.href).href});
      return doc;
    }
    doc.outline.add(null,'1 | Pricing and payoffs',{pageNumber:1});
    doc.outline.add(null,'2 | NVIDIA investment profile',{pageNumber:2});
    header('NVIDIA investment profile',2);
    const f=window.AccumulatorNvdaFinancialData;
    if (!f) throw Error('Financial statements are unavailable. The one-page pricing sheet is available.');
    const companies=[{ticker:'NVDA',name:'NVIDIA',end:f.periodEnd,...f.income,filing:f.sources[0].url},...peers];
    paragraph('NVIDIA combines AI accelerators, networking and CUDA software. The integrated platform supports demand for full data-centre systems. AMD competes with Instinct accelerators. Broadcom serves custom-chip and networking demand.',43,180,10.3,ink);
    paragraph('What to watch: spending by large cloud customers, custom chips, export limits and changing valuations.',61,180,9.5);

    function chart(x,title,points,valueLabel,color,width=56) {
      const top=84,bottom=118,left=x+13,right=x+width;
      text(title,x,77,10.5,navy,true,'left',width+1);
      if (points.length<2) {
        text('History unavailable',x,98,9,muted);
        return;
      }
      const [first,last]=[points[0],points.at(-1)];
      const range=points.map(p=>p[1]);
      const low=Math.min(...range),high=Math.max(...range);
      const pad=Math.max((high-low)*.10,high*.025,.01);
      const min=Math.max(0,low-pad),max=high+pad;
      const start=Date.parse(first[0]),end=Date.parse(last[0]);
      const px=date=>left+(right-left)*(Date.parse(date)-start)/(end-start);
      const py=value=>bottom-(bottom-top)*(value-min)/(max-min);
      for (const level of [min,(min+max)/2,max]) {
        rule(left,py(level),right,py(level));
        text(valueLabel(level),left-1.3,py(level)+1,7.2,muted,false,'right',11.7);
      }
      points.slice(1).forEach(([date,value],i)=>{
        const prior=points[i];
        rule(px(prior[0]),py(prior[1]),px(date),py(value),color,.55);
      });
      doc.setFillColor(color); doc.circle(px(last[0]),py(last[1]),.95,'F');
      text(asMonth(first[0]),left,123,7.7,muted);
      text(asMonth(last[0]),right,123,7.7,muted,false,'right');
      text(valueLabel(last[1])+' on '+asDate(last[0]),x,130,9,ink,true,'left',57);
    }

    const latest=market.latest;
    const cutoff=new Date(latest[0]+'T00:00:00Z');
    cutoff.setUTCDate(1); cutoff.setUTCFullYear(cutoff.getUTCFullYear()-1);
    const from=cutoff.toISOString().slice(0,10), month=latest[0].slice(0,7);
    const prices=market.ordered.filter(([date,value])=>date>=from && date.slice(0,7)<month && Number.isFinite(value));
    prices.push(latest);
    const pe=valuation?.NVDA?.forward_pe.slice(-13) ?? [];
    const pb=valuation?.NVDA?.forward_pb.slice(-13) ?? [];
    chart(15,'NVDA share price (USD)',prices,sharePrice,ai);
    chart(77,'Forward P/E (×)',pe,multiple,'#326D9F');
    chart(139,'Forward P/B (×)',pb,multiple,'#8554A1');
    paragraph('Left shows split-adjusted closes. P/E and P/B show price per dollar of estimated earnings and book value. The valuation charts use dated Beta 2 monthly observations and their own scales.',137,180,9);
    if (pe.length>=2 && pb.length>=2) {
      text('Over the periods shown, P/E moved from '+multiple(pe[0][1])+' to '+multiple(pe.at(-1)[1])+
        ' and P/B from '+multiple(pb[0][1])+' to '+multiple(pb.at(-1)[1])+'.',15,147,9,navy,true);
    }

    text('NVIDIA, AMD and Broadcom',15,159,14,navy,true);
    text('Latest available quarterly filings. USD billions except EPS and margins.',15,165,9.3,muted);
    companies.forEach((c,i)=>mark(c.ticker,62+i*45,167,40,9));
    const datedPeers=companies.map(({ticker})=>{
      const series=valuation?.[ticker];
      const pe=series?.forward_pe.at(-1), pb=series?.forward_pb.at(-1);
      return pe && pb && pe[0]===pb[0] ? {date:pe[0],pe:pe[1],pb:pb[1]} : null;
    });
    const ratioDate=datedPeers[0]?.date;
    const commonValuations=datedPeers.map(row=>row?.date===ratioDate?row:null);
    const metricRow=(label,get)=>[label,...companies.map(get)];
    table(178,[45,45,45,45],['Company','NVIDIA','AMD','Broadcom'],[
      metricRow('Quarter ended',c=>asDate(c.end)),
      metricRow('Revenue',c=>billion(c.revenue)),
      metricRow('Gross margin',c=>pct(c.grossProfit/c.revenue*100)),
      metricRow('Operating income',c=>billion(c.operatingIncome)),
      metricRow('Operating margin',c=>pct(c.operatingIncome/c.revenue*100)),
      metricRow('Net income',c=>billion(c.netIncome)),
      metricRow('Diluted EPS',c=>price(c.dilutedEps)),
      ['Forward P/E',...commonValuations.map(r=>multiple(r?.pe))],
      ['Forward P/B',...commonValuations.map(r=>multiple(r?.pb))]
    ],1,6.45,1);
    text(ratioDate?'Forward multiples as of '+asDate(ratioDate)+'. Differences in business mix and quarter-ends affect comparisons.':
      'Forward multiples unavailable. Differences in business mix and quarter-ends affect comparisons.',15,248,9,muted);
    paragraph('NVIDIA leads this group on operating margin in the reported quarters. Forward estimates can change.',255,180,9.3,navy);
    const sources=[['NVDA closes','https://finance.yahoo.com/quote/NVDA/history/'],
      ['Stocks Beta 2',beta2Url],...companies.map(c=>[c.name+' filing',c.filing])];
    let sourceX=15;
    text('Sources',sourceX,269,9,navy,true);
    sourceX+=15;
    for (const [label,url] of sources) {
      type(9,false,teal);
      doc.textWithLink(label,sourceX,269,{url});
      sourceX+=doc.getTextWidth(label)+6;
    }
    companyPages.append(doc,footer);
    return doc;
  }

  let downloading=false;
  async function download(withResearch) {
    if (downloading) return;
    downloading=true;
    const generatedAt = new Date();
    const stamp = fmt.pdfTimestamp(generatedAt);
    const status=document.getElementById('sheet-status');
    const panel=document.getElementById('client-sheet');
    panel.setAttribute('aria-busy','true');
    status.textContent='Preparing client PDF…';
    try {
      await window.AccumulatorMarket.getBosTarget?.();
      const selection=window.AccumulatorMarket.getClientSelection();
      if (!selection) throw Error('Enter a valid starting price and budget to prepare the sheet.');
      const market=window.AccumulatorMarket.getState();
      const scenario=panel.hasAttribute('data-scenario-export')?captureScenario():null;
      const tickers=withResearch&&!profile?['NVDA','AMD','AVGO']:[symbol];
      const [images,valuation,chart]=await Promise.all([
        Promise.all(tickers.map(logo)),
        withResearch&&!profile?valuations().catch(()=>null):null,
        scenario?window.AccumulatorBetaPdfGraphics.rasterize({svg:scenario.chart},3000):null
      ]);
      const logos=Object.fromEntries(tickers.map((ticker,index)=>[ticker,images[index]]));
      const terms = withResearch ? null : fmt.pdfTerms(selection);
      const identity = symbol === 'NVDA' ? fmt.pdfIdentity([selection],generatedAt) : null;
      const pdf=generate(selection,market,withResearch,logos,valuation,scenario && {...scenario,image:chart},stamp,terms,identity);
      const fallback = withResearch ? symbol + '_Pricing_Payoffs_and_Research.pdf' : symbol + '_Pricing_and_Payoffs_' + terms + '.pdf';
      const filename = window.MarketIntelPdfNames?.filename({
        section: 'Tools', subsection: 'Accumulators', type: withResearch ? 'Simulator' : 'One-Pager',
        title: symbol + (withResearch ? ' Pricing and Research' : ' Pricing and Payoffs'),
        detail: terms, edition: selection.quote.asOf, editionType: 'Quote'
      }, generatedAt) ?? fallback;
      pdf.save(identity?.filename ?? filename);
      status.textContent=pdf.getNumberOfPages()+'-page client PDF downloaded.';
    } catch(error) {
      status.textContent=error.message;
    } finally {
      downloading=false;
      panel.removeAttribute('aria-busy');
    }
  }
  document.getElementById('sheet-pricing').addEventListener('click',()=>download(false));
  const researchButton=document.getElementById('sheet-research');
  if (companyPages?.count) {
    const label='Download '+researchCount+'-page PDF with research';
    researchButton.setAttribute('aria-label',label);
    researchButton.textContent=document.getElementById('client-sheet').hasAttribute('data-scenario-export')?
      researchCount+'-page PDF' : label;
  }
  researchButton.addEventListener('click',()=>download(true));
})();
