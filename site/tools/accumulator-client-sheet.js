// Client export for the single contract plotted in the simulator.
(() => {
  'use strict';
  const profile = window.AccumulatorBetaProfile;
  const symbol = profile?.symbol ?? 'NVDA';
  const fmt = window.AccumulatorFormat;
  const figures = window.FinancialDisplay;
  const navy = '#122B43', ink = '#25374B', muted = '#526477', teal = '#276976';
  const ai = '#6D28D9', lavender = '#F5F3FF', strike = '#7652A3', ko = '#497C31';
  const loss = '#A03543', line = '#D3DFE6', pale = '#F2F6FA';
  const pricingChartTop = 85, nvdaPricingShift = 6, nvdaTableHeaderHeight = 9;
  const nvdaTableBottom = 273, nvdaChartWidth = 113, nvdaExitTableOffset = 11;
  const nvdaTableTitleSpace = 14 + nvdaExitTableOffset;
  const nvdaRowHeight = row => row[0].lines.length>1 ? 6.4 : 4.05;
  const nvdaExitOmittedColumns = [1, 5];
  const cents = value => Math.round((value + Number.EPSILON * Math.abs(value)) * 100);
  function number(value,digits) {
    const result=figures.number(value,digits);
    if (result==='—') return 'n/a';
    return result==='≈0' ? (value<0?'>-':'<')+(10**-digits).toFixed(digits) : result;
  }
  const price = value => '$'+number(value,Math.abs(value)<1?4:2);
  const money = value => (value<0?'-':'')+'$'+number(Math.abs(value),Math.abs(value)>=1000?0:2);
  const signed = value => (value>0?'+':'')+money(value);
  const [tenths, hundredths] = [1, 2].map(maximumFractionDigits =>
    new Intl.NumberFormat('en-US', {maximumFractionDigits}));
  function scenarioCash(value, showGain = false) {
    const amount = Math.abs(value);
    const scale = amount >= 999950 ? 1e6 : amount >= 1000 ? 1e3 : 1;
    const digits = scale === 1 || amount < 10 * scale ? hundredths : tenths;
    const sign = value < 0 ? '-' : value > 0 && showGain ? '+' : '';
    const suffix = scale === 1e6 ? 'M' : scale === 1e3 ? 'K' : '';
    return sign + '$' + digits.format(amount / scale) + suffix;
  }
  const multiple = value => Number.isFinite(value)?number(value,1)+'×':'n/a';
  const pct = value => number(value,Math.abs(value)<1?2:1)+'%';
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
  async function scenarioFonts() {
    // Static TrueType subsets of the site's DM Sans font for PDF embedding.
    return Promise.all(['Regular', 'Bold'].map(async style => {
      const name = 'dm-sans-table-' + style.toLowerCase() + '.ttf';
      const response = await asset('assets/desk/' + name);
      const bytes = new Uint8Array(await response.arrayBuffer());
      return {name, family:'DMSans-'+style, data:btoa(String.fromCharCode(...bytes))};
    }));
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
    3: [['Total shares', 'bought'], 14], 'shares-sold': [symbol==='NVDA'?['Shares', '@ price']:['Shares', 'sold'], 12],
    'sale-cash': [['Cash from', 'sales'], 20], 'shares-held': [['Shares', 'held'], 12],
    4: [['Cash for', 'shares'], 18], 5: [['Cash', 'refunded'], 17], 6: [['Total', 'value'], 18], 7: [['P&L'], 16]
  };
  const sensitivityColumns = {
    0: [[symbol+' sale', 'price'], symbol==='NVDA'?42:22], 1: [symbol==='NVDA'?['Shares', 'sold', 'at exit']:['Shares sold', 'at exit'], 22],
    2: [symbol==='NVDA'?['Market', 'value', 'at exit']:['Market value', 'at exit'], 23],
    3: [symbol==='NVDA'?['Earlier', 'sale', 'proceeds']:['Earlier sale', 'proceeds'], 23],
    4: [symbol==='NVDA'?['Share', 'profit', '/ loss']:['Share profit', '/ loss'], 22], 5: [['Cash', 'refunded'], 23],
    6: [symbol==='NVDA'?['Total', 'value']:['Total value'], 23], 7: [symbol==='NVDA'?['Total', 'P&L']:['Total P&L'], 22],
    'share-return': [['Return', 'on shares'], 20], 'investment-return': [['Return on', 'total', 'invested'], 23],
    'market-cap': [['Implied', 'market cap'], 21], pe: [['Trailing', 'P/E'], 15], pb: [['P/B'], 14]
  };
  const valuationColors = {
    'market-cap': ['#095C62', '#E9F6F5'],
    pe: ['#5A3877', '#F4EDFA'],
    pb: ['#744B1C', '#FDF3E3']
  };

  function captureTable(body, definitions, omittedColumns = []) {
    const shown = cell => !cell.hidden && !cell.classList.contains('beta-column-hidden') &&
      !omittedColumns.includes(cell.cellIndex);
    const table = body.closest('table');
    const columns = Array.from(table.tHead.rows[0].cells).flatMap((cell, index) => {
      if (!shown(cell)) return [];
      const [label, width] = definitions[cell.dataset.betaSlot || cell.dataset.betaColumn || index];
      return [{label,width,numeric:index>0,valuation:valuationColors[cell.dataset.exitValuation]}];
    });
    const rows = Array.from(body.rows, row => Array.from(row.cells).filter(shown).map((cell, index) => {
      const amount = Number(cell.dataset.usdAmount);
      const heat = cell.dataset.betaHeat;
      const value = Number.isFinite(amount) ? scenarioCash(amount, heat?.startsWith('gain'))
        : (cell.dataset.pdfValue ?? cell.textContent).trim().replace(/[\u2010-\u2015\u2212]/g,'-');
      return {
        lines:index===0 && !omittedColumns.length && row.hasAttribute('data-exit-reference')
          ? value.split(' · ') : [value],
        refund:cell.classList.contains('refund-cell'),
        heat
      };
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
    const ledger = captureTable(document.getElementById('overviewRows'),ledgerColumns);
    const sensitivity = captureTable(document.getElementById('saleRange'),sensitivityColumns,
      symbol==='NVDA' ? nvdaExitOmittedColumns : []);
    const exitShares = symbol==='NVDA' ? window.AccumulatorMonthlyCash.getOverview().salePlan.remainingShares : null;
    const layout = symbol==='NVDA' ? fitNvdaScenarioChart(ledger,sensitivity) : null;
    const chart = captureScenarioChart(frame, svg, layout);
    const legend = symbol==='NVDA' ? [] : Array.from(document.querySelectorAll('#overview .legend span:not([hidden])'), item => {
      const style = getComputedStyle(item, '::before');
      return {
        label: item.classList.contains('path') ? 'Simulated '+symbol : item.textContent.trim(),
        color: style.borderTopColor.match(/\d+/g).slice(0,3).map(Number),
        stroke: style.borderTopStyle
      };
    });
    const contents = id => document.getElementById(id).textContent.trim();
    return {
      chart, layout, legend, historyNote:symbol==='NVDA' ? '' : contents('overviewHistoryNote'),
      ledger, sensitivity, exitShares,
      outcome:['overview-total-shares','overview-cash-refunded','overview-exit-value','overview-pnl'].map(contents)
    };
  }

  function fitNvdaScenarioChart(ledger, sensitivity) {
    const rows = [...ledger.rows,...sensitivity.rows];
    const tableHeight = 2*nvdaTableHeaderHeight +
      rows.reduce((sum,row)=>sum+nvdaRowHeight(row),0);
    const available = nvdaTableBottom-(pricingChartTop-nvdaPricingShift)-nvdaTableTitleSpace-tableHeight;
    const minimum = 48;
    return {chartHeight:Math.min(80,Math.max(minimum,available)),
      rowReduction:Math.max(0,minimum-available)/rows.length};
  }

  function fitChartLabels(svg) {
    const labels = [...svg.querySelectorAll('text')];
    for (const label of labels) {
      label.setAttribute('font-size',Math.ceil(Number(label.getAttribute('font-size') || 13)*1.23));
    }
    const width = Number(svg.getAttribute('width')), height = Number(svg.getAttribute('height'));
    const occupied = [];
    labels.sort((a,b)=>(Number(b.dataset.pdfPriority)||0)-(Number(a.dataset.pdfPriority)||0));
    for (const label of labels) {
      const {x,y,width:w,height:h} = label.getBBox();
      if (x<0 || y<0 || x+w>width || y+h>height ||
          occupied.some(b=>x<b.x+b.w+3 && x+w+3>b.x && y<b.y+b.h+2 && y+h+2>b.y)) {
        label.remove();
      } else {
        occupied.push({x,y,w,h});
      }
    }
  }

  function captureScenarioChart(frame, plot, layout) {
    const {snapshotSvg} = window.AccumulatorBetaPdfGraphics;
    let axis = frame.querySelector('.axis svg');
    let stagedChart;
    if (layout) {
      // Resolve the active chart theme before the SVG leaves the document.
      stagedChart = document.createElement('div');
      stagedChart.inert = true;
      stagedChart.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;overflow:hidden;visibility:hidden';
      stagedChart.innerHTML = window.AccumulatorMarket.getClientScenarioChart(layout.chartHeight,nvdaChartWidth);
      [axis, plot] = stagedChart.children;
      frame.append(stagedChart);
    }
    try {
      if (layout) {
        fitChartLabels(axis);
        fitChartLabels(plot);
      }
      const left = snapshotSvg(axis);
      const chart = snapshotSvg(plot);
      chart.copy.setAttribute('x', left.width);
      return '<svg xmlns="http://www.w3.org/2000/svg" width="'+(left.width+chart.width)+'" height="'+chart.height+'">'+
        left.copy.outerHTML+chart.copy.outerHTML+'</svg>';
    } finally {
      stagedChart?.remove();
    }
  }

  function generate(selection, market, withResearch, logos, valuation, scenario, tableFonts) {
    if (!selection) throw Error('Enter a valid starting price and budget to prepare the sheet.');
    if (!window.jspdf?.jsPDF) throw Error('The PDF library is loading. Please try again.');
    const {quote:q, spot, capital, simulation:sim, path, usingDatedSpot} = selection;
    const nvdaScenario = Boolean(scenario) && symbol==='NVDA';
    const doc = new window.jspdf.jsPDF({format:'a4',unit:'mm',compress:true,putOnlyUsedFonts:true});
    doc.setProperties({title:symbol + ' accumulator | Client pricing and payoffs',author:'Market Intelligence Hub'});
    for (const {name, family, data} of tableFonts) {
      doc.addFileToVFS(name,data);
      doc.addFont(name,family,'normal');
    }
    const sheetCount = withResearch ? 2 : 1;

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
    function header(title,page,pricingDate) {
      text('MARKET INTELLIGENCE HUB',15,15,9,teal,true);
      text(pricingDate ? 'Indicative pricing as of '+pricingDate : symbol + '  /  '+(page===1?'PRICING':'RESEARCH'),
        195,15,9,muted,true,'right');
      rule(15,19,195,19);
      doc.setFont('times','bold'); doc.setFontSize(27); doc.setTextColor(navy);
      doc.text(title,15,33);
      mark(symbol,181,23,14,12);
      rule(15,279,195,279);
      if (nvdaScenario && page===1) {
        paragraph('Capital is at risk. Purchases continue through a fall until maturity or knock-out. Worthless shares or issuer default can cause a total loss. Final issuer terms apply.',284,180,8.7);
      } else {
        text(symbol + ' accumulator   /   USD',15,285,8.5,muted);
        text(page+' / '+sheetCount,195,285,8.5,muted,false,'right');
      }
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
      text(label,x+3.5,y+5.5,8.7,muted,true,'left',w-7);
      text(value,x+3.5,y+13.5,16,color,true,'left',w-7);
      const lines=Array.isArray(detail)?detail:[detail];
      lines.forEach((part,i)=>text(part,x+3.5,y+(lines.length===1?19:17.2+i*3),lines.length===1?8.1:7.5,ink,false,'left',w-7));
    }
    function table(y,widths,head,rows,numericFrom,rowH=7.3,emphasis=widths.length-1) {
      [head,...rows].forEach((row,i)=>{
        if (i===0) fill(15,y,180,rowH,navy);
        else if (i%2===1) fill(15,y,180,rowH,'#F2F6FA');
        let x=15;
        row.forEach((v,j)=>{
          const align=j>=numericFrom?'right':'left';
          const negative=typeof v==='string' && v.startsWith('-$');
          text(v,align==='right'?x+widths[j]-2.4:x+2.4,y+rowH/2+1.1,i===0?8.7:9.5,
            i===0?'#FFFFFF':negative?loss:ink,i===0||j===emphasis,align,widths[j]-4.8);
          x+=widths[j];
        });
        y+=rowH;
      });
      return y;
    }

    const headerHeight=nvdaScenario?nvdaTableHeaderHeight:7.3;
    const tableHeadingSize = 7.8, tableBodySize = 8.4, cellPadding = nvdaScenario?1.8:3;
    const rowHeight = nvdaScenario?row=>nvdaRowHeight(row)-scenario.layout.rowReduction:()=>3.65;
    const tableHeight = table => headerHeight + table.rows.reduce((sum,row) => sum+rowHeight(row),0);
    function scenarioTableType(size, bold, color) {
      if (tableFonts.length) doc.setFont(bold?'DMSans-Bold':'DMSans-Regular','normal');
      else doc.setFont('helvetica',bold?'bold':'normal');
      doc.setFontSize(size);
      doc.setTextColor(color);
    }
    function scenarioColumnWidths({columns,rows}) {
      return columns.map(({label,numeric,valuation}, index) => {
        scenarioTableType(tableHeadingSize,true,ink);
        let width = Math.max(...label.map(part => doc.getTextWidth(part)));
        for (const row of rows) {
          const {lines,heat} = row[index];
          scenarioTableType(tableBodySize,!numeric||Boolean(heat||valuation),ink);
          width = Math.max(width,...lines.map(value => doc.getTextWidth(value)));
        }
        return width;
      });
    }
    function scenarioTable(y, {columns,rows}, widths, scale=1) {
      const span=columns.reduce((sum,{width})=>sum+width,0);
      const extra=widths ? 180 - columns.length*cellPadding - scale*widths.reduce((sum,width)=>sum+width,0) : 0;
      function cellText(value,cx,baseline,size,color,bold,align,width) {
        if (widths) {
          scenarioTableType(size*scale,bold,color);
          doc.text(value,cx,baseline,{align});
        } else {
          text(value,cx,baseline,size,color,bold,align,width);
        }
      }
      let x=15;
      const layout=columns.map(({label,width,numeric,valuation}, index)=>{
        const w=widths ? widths[index]*scale+cellPadding+extra*width/span : 180*width/span;
        const cx=numeric?x+w-cellPadding/2:x+cellPadding/2;
        const column={label,numeric,x,w,cx,align:numeric?'right':'left',valuation};
        x+=w;
        return column;
      });
      fill(15,y,180,headerHeight,navy);
      layout.forEach(({label,cx,align,x,w,valuation})=>{
        if (valuation) fill(x,y,w,headerHeight,valuation[0]);
        label.forEach((part,i)=>{
          const center=y+headerHeight/2+1;
          const baseline=widths?center+(i-(label.length-1)/2)*2.55:y+(label.length===1?4.8:3+i*2.9);
          cellText(part,cx,baseline,widths?tableHeadingSize:7.9,'#FFFFFF',true,align,w-cellPadding);
        });
      });
      let top=y+headerHeight;
      rows.forEach((row,i)=>{
        const height=rowHeight(row);
        if(i%2===0) fill(15,top,180,height,pale);
        row.forEach(({lines,refund,heat},index)=>{
          const {x,w,cx,align,numeric,valuation}=layout[index];
          const tone=valuation?.[0] ?? (heat?.startsWith('loss')?loss:heat?.startsWith('gain')?ko:ink);
          const shade=valuation?.[1] ?? (refund?'#EEEAF8':heat?.startsWith('loss')?'#FAEEF0':heat?.startsWith('gain')?'#EDF4EE':null);
          if(shade) fill(x,top,w,height,shade);
          const baseline=widths?top+height/2+.95:top+height-.95;
          lines.forEach((value,j) => {
            const lineY=baseline+(j-(lines.length-1)/2)*2.65;
            cellText(value,cx,lineY,widths?tableBodySize:9,tone,!numeric||Boolean(heat||valuation),align,w-cellPadding);
          });
        });
        top+=height;
      });
      return top;
    }

    const scheduledShares=sim.maximum*(sim.dailyShares ? sim.days : q.months);
    function shareSchedule() {
      const days=sim.monthEnds.map((end,i)=>end-(sim.monthEnds[i-1] ?? 0));
      const range=(low,high)=>fmt.shares(low)+(low===high?'':'–'+fmt.shares(high));
      const daily=sim.dailyShares ? fmt.shares(sim.dailyShares)
        : range(Math.floor(sim.maximum/Math.max(...days)),Math.ceil(sim.maximum/Math.min(...days)));
      const monthly=sim.dailyShares ? range(sim.dailyShares*Math.min(...days),sim.dailyShares*Math.max(...days))
        : fmt.shares(sim.maximum);
      return {daily,monthly,guaranteed:fmt.shares(sim.dailyShares ? sim.dailyShares*sim.guaranteeDay : sim.maximum*q.minimum)};
    }

    function accumulationGuide(x,y,w,h,shares) {
      fill(x,y,w,h,pale);
      fill(x,y,w,.8,teal);
      const xText=x+3.1, width=w-6.2;
      const strikePrice=fmt.price(sim.strike), koPrice=fmt.price(sim.ko);
      const months=q.minimum+' '+(q.minimum===1?'month':'months');
      const tradingDays=sim.guaranteeDay+' '+(q.guaranteedDays===sim.guaranteeDay?'':'model ')+'trading days';
      const guarantee=q.minimum
        ? 'Within '+months+' ('+tradingDays+'), receive at least '+shares.guaranteed+' shares at '+strikePrice+'.'
        : 'This quote has no guaranteed minimum.';
      const copy=[
        ['While NVDA closes below '+koPrice,'Buy '+shares.daily+' shares per trading day. Each full month, receive '+
          shares.monthly+' shares at '+strikePrice+' in your wealth account. You can sell some or all delivered shares while the '+(q.product==='OCBC SI'?'structured investment':'structured note')+' continues.'],
        ['If NVDA closes at or above '+koPrice,guarantee+' '+(q.minimum?'After the guarantee, shares':'Shares')+
          ' in the KO month are prorated for trading days before knock-out. Unused capital is refunded.']
      ];
      text('How the accumulator works',xText,y+5.4,9.3,navy,true,'left',width);
      const lineSpacing=1.1;
      let fontSize, blocks, lineHeight;
      // Fit the guide to the chart even when a larger position wraps onto extra lines.
      for (const size of [8,7.8,7.6,7.4,7.2,7]) {
        fontSize=size;
        type(fontSize,false,ink);
        lineHeight=fontSize*25.4/72*lineSpacing;
        blocks=copy.map(([title,body])=>[title,doc.splitTextToSize(body,width)]);
        if (16+blocks.reduce((sum,[,lines])=>sum+lines.length,0)*lineHeight<=h) break;
      }
      let cursor=y+10;
      for (const [title,lines] of blocks) {
        text(title,xText,cursor,8.1,teal,true,'left',width);
        type(fontSize,false,ink);
        doc.text(lines,xText,cursor+3.1,{lineHeightFactor:lineSpacing});
        cursor+=4.6+lines.length*lineHeight;
      }
    }

    function nvdaExitHeading(y, exitShares) {
      const fittingLabel = (value,x,baseline,size,color,width) => {
        scenarioTableType(size,true,color);
        const measured=doc.getTextWidth(value);
        if (measured>width) doc.setFontSize(size*width/measured);
        doc.text(value,x,baseline);
      };
      const shares=fmt.shares(exitShares)+' '+(exitShares===1?'share':'shares');
      const question=exitShares>0 ? 'What if you sell your '+shares+' at a different price at exit?'
        : 'You have 0 shares left to sell at exit';
      const cost=fmt.shares(sim.exit.shares)+' shares bought × '+fmt.price(sim.strike)+' strike = USD '+scenarioCash(sim.exit.spent).slice(1);
      const refund='USD '+scenarioCash(sim.exit.refunded).slice(1);
      fill(15,y-4.4,1.1,5.1,ai);
      fittingLabel(question,18.1,y,13.4,ai,176.9);
      fill(15,y+2,180,7.6,lavender);
      fittingLabel('COST',18,y+7,8.2,strike,13);
      fittingLabel(cost,31,y+7,8.7,navy,84);
      rule(117,y+3.5,117,y+8,'#D8CAEB');
      fittingLabel('REFUNDED',120,y+7,8.2,strike,19);
      fittingLabel(refund,139,y+7,8.7,navy,23);
      text('K = thousands · M = millions',192,y+7,6.9,muted,false,'right',29);
    }

    function scenarioPricing() {
      const scenarioPrice=nvdaScenario?fmt.money:price;
      const {image,legend,historyNote,ledger,sensitivity,outcome:[shares,refund,value,pnl]}=scenario;
      const pricingDate=Accumulator.indicationDates([q]);
      header(symbol+' pricing & payoffs',1,nvdaScenario ? pricingDate : undefined);
      text(q.product+'  /  '+q.months+' months  /  '+q.minimum+'-month guarantee  /  Normal accumulator  /  Monthly settlement',15,40,10,ink,true);
      if (!nvdaScenario) {
        text('Indicative pricing as of '+pricingDate+'  /  '+fmt.shares(sim.maximum)+
          (sim.dailyShares?' shares per trading day  /  ':' shares per month  /  ')+fmt.shares(scheduledShares)+' scheduled shares',15,45,9,muted);
      }
      const shift=nvdaScenario?nvdaPricingShift:0;
      const settlement=nvdaScenario?shareSchedule():null;
      if (settlement) {
        let x=15;
        const cards=[
          [30,'Reference price',fmt.price(spot),usingDatedSpot?'Close '+asDate(market.latest[0]):'Manual starting price',teal],
          [30,'Purchase strike',fmt.price(sim.strike),fmt.quote(q.strike)+' of reference',strike],
          [30,'Daily knock-out',fmt.price(sim.ko),fmt.quote(q.ko)+' of reference',ko],
          [38,'Daily shares to buy',settlement.daily,[fmt.shares(scheduledShares)+' total shares','if no knock-out'],teal],
          [44,'Your capital',money(sim.payment),[fmt.price(sim.strike)+' × '+fmt.shares(scheduledShares)+' shares',
            '= USD '+fmt.price(sim.committed).slice(1)+(sim.roundingCash?' before rounding':'')],navy]
        ];
        for (const [width,label,value,detail,color] of cards) {
          metric(x,49-shift,width,label,value,detail,color);
          x+=width+2;
        }
      } else {
        metric(15,49,43,'Reference price',scenarioPrice(spot),usingDatedSpot?'Close '+asDate(market.latest[0]):'Manual starting price');
        metric(60.7,49,43,'Purchase strike',scenarioPrice(sim.strike),fmt.quote(q.strike)+' of reference',strike);
        metric(106.4,49,43,'Daily knock-out',scenarioPrice(sim.ko),fmt.quote(q.ko)+' of reference',ko);
        metric(152,49,43,'Modeled payment',money(sim.payment),'Target '+money(capital),navy);
      }
      const exit=sim.koDay?'Knock-out on day '+sim.koDay+' (M'+sim.koMonth+')':'Maturity';
      text(path+'  /  '+exit+' at '+scenarioPrice(sim.exit.price),15,77-shift,11,navy,true);
      text(shares+' shares bought  /  '+refund+' refunded  /  '+value+' exit value  /  '+pnl+' gross P&L',
        15,82-shift,9.5,ink,true);

      const chartTop=pricingChartTop-shift;
      let keyX=15, keyOffset=0;
      const keys=legend.map(({label,color,stroke})=>{
        type(8,false,muted);
        const keyWidth=doc.getTextWidth(label)+10;
        if (keyX+keyWidth>198) { keyX=15; keyOffset+=4; }
        const key={label,color,stroke,x:keyX,offset:keyOffset};
        keyX+=keyWidth;
        return key;
      });
      const tablesHeight=tableHeight(ledger)+tableHeight(sensitivity);
      const maxChartHeight=262-keyOffset-29-chartTop-tablesHeight;
      const chartHeight=nvdaScenario?scenario.layout.chartHeight:Math.min(60,180/image.ratio,maxChartHeight);
      const chartWidth=nvdaScenario?nvdaChartWidth:chartHeight*image.ratio;
      fill(15,chartTop,180,chartHeight,pale);
      doc.addImage(image.data,'PNG',nvdaScenario?15:15+(180-chartWidth)/2,chartTop,chartWidth,chartHeight);
      if (settlement) accumulationGuide(15+chartWidth+4,chartTop,176-chartWidth,chartHeight,settlement);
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
      if (historyNote) text(historyNote,15,keyY+4,8,muted);
      const widths=nvdaScenario?[ledger,sensitivity].map(scenarioColumnWidths):[];
      const scale=Math.min(1,...widths.map(tableWidths =>
        (180-tableWidths.length*cellPadding)/tableWidths.reduce((sum,width)=>sum+width,0)));
      let y=nvdaScenario?chartTop+chartHeight+6:keyY+10;
      text('Monthly share ledger (USD)',15,y,11,navy,true);
      y=scenarioTable(y+2,ledger,widths[0],scale)+6;
      if (nvdaScenario) nvdaExitHeading(y,scenario.exitShares);
      else text('What if you sell at a different price at exit? (USD)',15,y,11,navy,true);
      y=scenarioTable(y+(nvdaScenario?nvdaExitTableOffset:2),sensitivity,widths[1],scale);
      if (!nvdaScenario) {
        const early=window.AccumulatorModel.simulateDaily(q,spot,capital,Array(sim.days).fill(sim.ko)).exit;
        const atReference=(cents(spot)-cents(sim.strike))*scheduledShares/100;
        text('If all shares are bought and sold at the reference price: '+signed(atReference)+' gross P&L. '+
          'First-day KO at the barrier: '+money(early.refunded)+' refunded, '+signed(early.profit)+' gross P&L.',
          15,y+5,8.5,muted);
      }
    }

    function legacyPricing() {
      const qty = scheduledShares;
      header(symbol + ' pricing & payoffs',1);
      text(q.product+'   /   '+q.months+' months   /   Monthly settlement   /   Normal accumulator',15,41,11,ink,true);
      text('Indicative pricing as of '+Accumulator.indicationDates([q]),15,48,10,muted);
      const perShare=(cents(spot)-cents(sim.strike))/100;
      const flatProfit=qty*(cents(spot)-cents(sim.strike))/100;
      fill(15,53,180,25,lavender);
      fill(15,53,1,25,ai);
      const position=profile?'Build a '+symbol+' position':'Build an NVIDIA position';
      text(perShare>0?position+' at a '+pct(100*perShare/spot)+' discount':position+' at a fixed strike',19,60,13,navy,true);
      text((perShare===0?'Strike equals the reference.':price(Math.abs(perShare))+' '+(perShare>0?'below':'above')+' reference per share.')+
        ' If ' + symbol + ' stays flat through maturity, gross P&L is '+signed(flatProfit)+'.',
        19,67,10,ink,true,'left',172);
      text('A sale below strike incurs a loss. A rally can end purchases early and limit participation.',
        19,73,9.5,muted,false,'left',172);
      metric(15,83,43,'Reference price',price(spot),
        usingDatedSpot?'Close '+asDate(market.latest[0]):'Manual starting price');
      metric(60.7,83,43,'Purchase strike',price(sim.strike),fmt.quote(q.strike)+' of reference',strike);
      metric(106.4,83,43,'Daily knock-out',price(sim.ko),fmt.quote(q.ko)+' of reference',ko);
      metric(152,83,43,'Modeled payment',money(sim.payment),'Target '+money(capital),navy);
      text('Share commitment',15,114,13,navy,true);
      text(fmt.shares(sim.maximum)+' shares per ' + (sim.dailyShares ? 'trading day' : 'month') + '   /   '+fmt.shares(qty)+' shares over the full tenor',15,120,10.5,ink,true);
      text(q.minimum+'-month guarantee: '+fmt.shares(sim.maximum*(sim.dailyShares ? sim.guaranteeDay : q.minimum))+' shares. '+sim.days+' trading days in the model.',15,126,9.5,muted);
      rule(15,131,195,131);
      text('If ' + symbol + ' knocks out during the guarantee',15,138,13,navy,true);
      const early = window.AccumulatorModel.simulateDaily(q,spot,capital,Array(sim.days).fill(sim.ko)).exit;
      text('Assume the first daily close reaches '+price(sim.ko)+' and the '+fmt.shares(early.shares)+' guaranteed shares sell at that price.',15,144,9.5);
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
      const payouts=values.map(([label,saleCents])=>[label,price(saleCents/100),money(qty*saleCents/100),
        signed(qty*(saleCents-cents(sim.strike))/100)]);
      table(183,[62,34,43,41],['At sale',symbol + ' price','Share proceeds','Gross P&L'],payouts,1);
      text('Your selected path',15,237,12,navy,true);
      const current=sim.exit;
      text(path+'  /  '+(sim.koDay?'Knock-out on day '+sim.koDay:'Maturity')+' at '+price(current.price),15,243,10);
      text(fmt.shares(current.shares)+' shares   /   '+money(current.refunded)+' refunded   /   '+signed(current.profit)+' gross P&L',15,249,10,ink,true);
      paragraph('Display precision varies by size. Figures use the simulator values before display rounding.',256,180,9);
    }
    if (scenario) scenarioPricing();
    else legacyPricing();
    if (!nvdaScenario) paragraph('Capital is at risk. Buying continues through a fall until maturity or knock-out. Worthless shares or issuer default can cause a total loss. Scenarios exclude fees, taxes, dividends and interest. Final issuer terms govern.',scenario?268:265,180,9.2);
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
    chart(15,'NVDA share price (USD)',prices,price,ai);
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
    return doc;
  }

  let downloading=false;
  async function download(withResearch) {
    if (downloading) return;
    downloading=true;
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
      const [images,valuation,chart,tableFonts]=await Promise.all([
        Promise.all(tickers.map(logo)),
        withResearch&&!profile?valuations().catch(()=>null):null,
        scenario?window.AccumulatorBetaPdfGraphics.rasterize({svg:scenario.chart},3000):null,
        scenario&&symbol==='NVDA'?scenarioFonts().catch(()=>[]):[]
      ]);
      const logos=Object.fromEntries(tickers.map((ticker,index)=>[ticker,images[index]]));
      const pdf=generate(selection,market,withResearch,logos,valuation,scenario && {...scenario,image:chart},tableFonts);
      pdf.save(symbol+(withResearch?'_Pricing_Payoffs_and_Research.pdf':'_Pricing_and_Payoffs.pdf'));
      status.textContent=withResearch?'Two-page client PDF downloaded.':'One-page client PDF downloaded.';
    } catch(error) {
      status.textContent=error.message;
    } finally {
      downloading=false;
      panel.removeAttribute('aria-busy');
    }
  }
  document.getElementById('sheet-pricing').addEventListener('click',()=>download(false));
  document.getElementById('sheet-research').addEventListener('click',()=>download(true));
})();
