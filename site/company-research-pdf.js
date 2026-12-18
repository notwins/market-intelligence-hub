// One A4 layout for the dashboard, Accumulator and SI Company Details.
// The edition is a dated view of the public Hub charts. Never substitute a
// simulator price or the current quote for a historical observation.
((root) => {
  'use strict';
  const edition = '18 Dec 2026';
  const sec = 'https://www.sec.gov/Archives/edgar/data/1045810/';
  const sources = {
    report: 'https://notwins.github.io/market-intelligence-content/research/standalone-nvda-sales-and-valuation-2026-12-18/index.html',
    annual: sec + '000104581026000021/nvda-20260125.htm#i82ea215a7c1f4862b6518f1348ddc832_3370',
    latest: sec + '000104581026000101/nvda-20261025.htm',
    buyers: sec + '000104581026000101/nvda-20261025.htm#i21abf01582744bba980807a9ae36001b_229',
    partners: sec + '000104581026000088/q3fy27pr.htm',
    taiwan: 'https://blogs.nvidia.com/blog/taiwan-ecosystem-ai-infrastructure/',
    april: sec + '000104581024000124/nvda-20240428.htm',
    october: sec + '000104581024000316/nvda-20241027.htm',
    prices: 'https://api.nasdaq.com/api/quote/NVDA/historical?assetclass=stocks&fromdate=2024-05-01&todate=2026-12-16&limit=1000',
    trailing: 'https://stockanalysis.com/stocks/nvda/financials/?p=trailing',
    forward: 'https://stockanalysis.com/stocks/nvda/financials/ratios/?p=quarterly'
  };

  // USD millions, except per-share amounts and multiples. Periods follow
  // data/historical-statements/nvda.json and the two dated Hub comparisons.
  // Use the edition's trailing figures (annual + current YTD - prior YTD).
  // Adding four separately rounded quarters can change growth by 0.1 pp.
  const july = {
    date:'22 Jul 2024', month:'2024-07', skip:0, quarter:'28 Apr 2024', filing:'april', forecast:'28 Jul 2024',
    revenue:26044, gross:20406, operating:16909, net:14881, assets:77072, liabilities:27930,
    sales12:79774, net12:42598, eps:1.71, forward:38.52
  };
  const december = {
    date:'16 Dec 2024', month:'2024-12', skip:10, quarter:'27 Oct 2024', filing:'october', forecast:'27 Oct 2024',
    revenue:35082, gross:26156, operating:21869, net:19309, assets:96013, liabilities:30114,
    sales12:113269, net12:63074, eps:2.53, forward:41.66
  };
  const latest = {
    date:'16 Dec 2026', quarter:'25 Oct 2026', forecast:'16 Dec 2026',
    revenue:115844, gross:86676, operating:77520, net:65287, assets:372188, liabilities:105522,
    sales12:361808, net12:226257, eps:9.31, forward:8.55
  };

  // Plot data for the site's #history0 and #history1, in trading order.
  // Each value is a close in cents. Months and session counts locate ticks.
  const months = [
    ['2024-07',[12354,12259,11425,11228,11306,11159,10373,11702]],
    ['2024-08',[10921,10727,10045,10425,9891,10497,10475,10902,11614,11808,12286,12458,13000,12725,12850,12374,12937,12646,12830,12561,11759,11937]],
    ['2024-09',[10800,10621,10721,10283,10647,10810,11691,11914,11910,11678,11559,11337,11787,11600,11626,12087,12351,12404,12140,12144]],
    ['2024-10',[11700,11885,12285,12492,12772,13289,13265,13481,13480,13807,13160,13572,13693,13800,14371,14359,13956,14041,14154,14052,14125,13934,13276]],
    ['2024-11',[13540,13605,13991,14561,14888,14763,14526,14829,14627,14676,14198,14015,14701,14589,14667,14195,13602,13692,13534,13825]],
    ['2024-12',[13863,14026,14514,14506,14244,13881,13507,13931,13734,13425,13200,13039,12891,13068,13470,13967,14022,13993,13701,13749,13429]],
    ['2025-01',[13831,14447,14943,14014,14011,13591,13323,13176,13624,13357,13771,14083,14707,14722,14262,11842,12899,12370,12465,12007]],
    ['2025-02',[11666,11865,12483,12868,12984,13357,13280,13114,13529,13885,13940,13923,14011,13443,13028,12663,13128,12015,12492]],
    ['2025-03',[11406,11599,11730,11057,11269,10698,10876,11574,11558,12167,11953,11543,11752,11853,11770,12141,12069,11376,11143,10967,10838]],
    ['2025-04',[11015,11042,10180,9431,9764,9630,11433,10757,11093,11071,11220,10449,10149,9691,9889,10271,10643,11101,10873,10902,10892]],
    ['2025-05',[11161,11450,11382,11354,11706,11737,11665,12300,12993,13534,13483,13540,13557,13438,13180,13283,13129,13550,13481,13919,13513]],
    ['2025-06',[13738,14122,14192,13999,14172,14263,14396,14283,14500,14197,14469,14412,14548,14385,14417,14790,15431,15502,15775,15799]],
    ['2025-07',[15330,15725,15934,15824,16000,16288,16410,16492,16407,17070,17137,17300,17241,17138,16703,17078,17374,17350,17675,17551,17927,17787]],
    ['2025-08',[17372,18000,17826,17942,18077,18270,18206,18316,18159,18202,18045,18201,17564,17540,17498,17799,17981,18177,18160,18017,17418]],
    ['2025-09',[17078,17062,17166,16702,16831,17076,17733,17717,17782,17775,17488,17029,17624,17667,18361,17843,17697,17769,17819,18185,18658]],
    ['2025-10',[18724,18889,18762,18554,18504,18911,19257,18316,18832,18003,17983,18181,18322,18264,18116,18028,18216,18626,19149,20103,20704,20289,20249]],
    ['2025-11',[20688,19869,19521,18808,18815,19905,19316,19380,18686,19017,18660,18136,18652,18064,17888,18255,17782,18026,17700]],
    ['2025-12',[17992,18146,17959,18338,18241,18555,18497,18378,18093,17502,17629,17772,17094,17414,18099,18369,18921,18861,19053,18822,18754,18650]],
    ['2026-01',[18885,18812,18724,18911,18504,18486,18494,18581,18314,18705,18623,17807,18332,18484,18767,18647,18852,19152,19251,19113]],
    ['2026-02',[18561,18034,17419,17188,18541,19004,18854,19005,18694,18281,18497,18798,18790,18982,19155,19285,19556,18489,17719]],
    ['2026-03',[18248,18005,18304,18334,17782,18265,18477,18603,18314,18025,18322,18193,18040,17856,17270,17564,17520,17868,17124,16752,16517,17440]],
    ['2026-04',[17575,17739,17764,17810,18208,18391,18863,18931,19651,19887,19835,20168,20206,19988,20250,19964,20827,21661,21317,20925,19957]],
    ['2026-05',[19845,19848,19650,20783,21150,21520,21944,22078,22583,23574,22532,22232,22061,22347,21951,21533,21486,21260,21425,21114]],
    ['2026-06',[22436,22282,21475,21866,20510,20864,20819,20042,20487,20519,21245,20741,20465,21069,20865,20004,19900,19574,19253,19497,20009]],
    ['2026-07',[19758,19483,19555,19693,20412,20278,21096,20353,21180,21250,20740,20281,20328,20729,21206,20876,20684,19651,19701,19001,19504,20075]],
    ['2026-08',[20664,21194,21922,21899,22396,21755,21750,22409,22530,22516,22501,21974,21756,21685,21472,20848,21305,20966,22798,21755,22078]],
    ['2026-09',[21744,22441,22845,23036,22573,22367,21836,21829,21096,21217,21390,21934,22227,22738,22887,22551,22458,22507,22886,22721,22838]],
    ['2026-10',[23086,23395,23890,23924,23747,23048,22928,22632,22852,22130,21723,21413,21709,21647,22197,21221,21096,21600,21794,21538,21366,20464]],
    ['2026-11',[20206,20669,20013,18160,18664,17867,16889,17373,16619,16285,15614,15546,15096,14598,12553,16505,15538,14930,15049,15255]],
    ['2026-12',[15667,15172,15057,13881,13087,12986,13282,12557,12753,12362,11922,12328]]
  ];

  const forest = '#114B2C', muted = '#37494D', green = '#1A7444', prior = '#47685A';
  const ink = '#1F2224', line = '#DCEAE2', mint = '#F0F6F2', pale = '#F9FBFA';
  const white = '#FFFFFF', red = '#9C3146', pink = '#FAEDEF';
  const money = n => '$' + n.toFixed(2);
  const bn = n => money(n / 1000) + 'B';
  const pct = (n, decimals = 2) => n.toFixed(decimals) + '%';
  const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

  // Use one 800 x 1132 coordinate space. jsPDF emits searchable text and
  // vector paths. SI uses the same drawing commands for SVG preview and PDF.
  function surface(doc, links = []) {
    const out = [];
    const unit = doc ? doc.internal.pageSize.getWidth() / 800 : 1;
    const font = doc?.getFontList().Lato ? 'Lato' : 'helvetica';
    function text(x, y, label, size = 14, color = ink, bold = false, align = 'left') {
      if (doc) {
        doc.setFont(font, bold ? 'bold' : 'normal');
        doc.setFontSize(size * unit * doc.internal.scaleFactor);
        doc.setTextColor(color);
        doc.text(String(label), x * unit, y * unit, {align});
      } else {
        const anchor = {left:'start', right:'end', center:'middle'}[align];
        out.push(`<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${bold?700:400}" text-anchor="${anchor}">${esc(label)}</text>`);
      }
    }
    function rect(x,y,w,h,fill) {
      if (doc) {
        doc.setFillColor(fill);
        doc.rect(x*unit,y*unit,w*unit,h*unit,'F');
      } else out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`);
    }
    function path(points,color,width) {
      if (doc) {
        doc.setDrawColor(color);
        doc.setLineWidth(width*unit);
        const segments = points.slice(1).map(([x,y],i) => [(x-points[i][0])*unit,(y-points[i][1])*unit]);
        doc.lines(segments,points[0][0]*unit,points[0][1]*unit,[1,1],'S',false);
      } else out.push(`<polyline points="${points.map(p => p.join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}"/>`);
    }
    function dot(x,y,r,color) {
      if (doc) {
        doc.setFillColor(color);
        doc.circle(x*unit,y*unit,r*unit,'F');
      } else out.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`);
    }
    function link(x,y,width,label,key) {
      const url = sources[key];
      if (!doc) out.push(`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">`);
      text(x,y,label,12,green,true);
      if (doc) doc.link(x*unit,(y-13)*unit,width*unit,17*unit,{url});
      else {
        out.push('</a>');
        links.push({left:x, top:y-13, right:x+width, bottom:y+4, url});
      }
    }
    return {out, text, rect, path, dot, link};
  }

  function header({rect,text}, section, title, subtitle) {
    rect(0,0,800,1062,white);
    rect(38,28,7,15,green);
    text(56,41,'NVDA   /   NVIDIA CORPORATION',13,forest,true);
    text(762,41,section,12,muted,true,'right');
    rect(38,54,724,1.4,forest);
    text(38,91,title,30,forest,true);
    text(38,117,subtitle,15,muted);
  }

  function references({rect,text,link}, items) {
    rect(38,1002,724,1,line);
    text(38,1025,'SOURCES',11,muted,true);
    let x = 112;
    for (const [label,key,width] of items) {
      link(x,1025,width,label,key);
      x += width + 14;
    }
    link(38,1052,242,'Open the full research and charts', 'report');
    text(762,1052,'MARKET INTELLIGENCE HUB    /    '+edition.toUpperCase(),11.5,muted,true,'right');
  }

  function customers(p) {
    const {rect,text} = p;
    const us = 196742, tw = 69286, china = 23480, other = 4173;
    const total = us + tw + china + other;
    const usFive = us * .79, twFive = tw * .82, top = usFive + twFive;
    const share = n => pct(100 * n / total);
    header(p, 'CUSTOMER REVENUE    /    FY2027', 'Where NVIDIA earns its revenue',
      'Nine months ended 25 Oct 2026   /   Direct customer headquarters   /   USD billions');
    rect(38,139,724,78,pale);
    rect(278,139,250,78,mint);
    for (const [x,label,value,color] of [
      [53,'Worldwide sales',bn(total),forest],
      [293,'U.S. and Taiwan top five each',bn(top)+'  /  '+share(top),green],
      [543,'All other buyers',bn(total-top)+'  /  '+share(total-top),forest]
    ]) {
      text(x,162,label,13.5,muted,true);
      text(x,195,value,21,color,true);
    }
    const groups = [
      ['U.S. top five',usFive,green], ['Taiwan top five',twFive,'#91C7A7'],
      ['Other U.S.',us-usFive,'#C9DADA'], ['Other Taiwan',tw-twFive,'#DD7880'],
      ['China incl. Hong Kong',china,red], ['Other regions',other,'#6D7887']
    ];
    let left = 38;
    groups.forEach(([label,value,color],i) => {
      const w = 724 * value / total;
      rect(left,229,w-1,34,color);
      if (i < 3) text(left+w/2,251,share(value),15,i===0?white:forest,true,'center');
      left += w;
      const x = 38 + (i%3)*246, y = 290 + Math.floor(i/3)*50;
      rect(x,y-11,11,11,color);
      text(x+19,y,label,14,ink,true);
      text(x+19,y+20,bn(value)+'    /    '+share(value),14,muted);
    });
    text(38,389,'The five largest buyers accounted for 79% of U.S. sales and 82% of Taiwan sales. Dollar estimates use',14,ink);
    text(38,408,'those rounded shares. The groups can overlap with the buyers NVIDIA reports separately worldwide.',14,ink);

    rect(38,429,724,1,line);
    text(38,458,'Partners NVIDIA names publicly',20,forest,true);
    text(38,481,'NVIDIA does not identify the top five buyers in either market or assign sales to these partners.',14,muted);
    text(38,510,'Cloud, AI and systems',14,green,true);
    text(220,510,'Amazon (AWS), Anthropic, CoreWeave, Dell, Google Cloud, Meta,',14);
    text(220,529,'Microsoft Azure, OpenAI, Oracle Cloud and Nebius (Netherlands)',14);
    text(38,557,'Taiwan manufacturing',14,green,true);
    text(220,557,'Foxconn, Inventec, Pegatron, Quanta Cloud (QCT) and Wistron',14);

    rect(38,579,724,1,line);
    text(38,610,'How export controls could affect sales',20,forest,true);
    const combined = tw - twFive + china;
    const discussion = [
      'Other Taiwan buyers and China including Hong Kong account for '+bn(combined)+' ('+share(combined)+') by headquarters.',
      'NVIDIA gives no total at risk. It is reviewing Taiwan deliveries of controlled products involving one buyer.',
      'U.S. and European end users accounted for an estimated 76% of FY2026 Data Center sales to Taiwan buyers.',
      'NVIDIA recorded a $400M H200 inventory and purchase obligation charge in the first nine months of FY2027.'
    ];
    discussion.forEach((s,i) => text(38,634+i*18,s,13.6));
    rect(38,699,724,44,mint);
    text(48,716,'Research view',13.7,forest,true);
    text(158,716,'Compliant U.S. projects that use equipment domestically may face less disruption.',13.7,ink);
    text(48,734,'Ownership, destination and end use still matter. Green shows the two groups of five customers.',13.7,ink);
    text(38,763,'Hypothetical decline in regional sales',17,forest,true);
    text(762,763,'NO REPLACEMENT SALES',11.5,red,true,'right');
    rect(38,779,724,35,forest);
    text(50,802,'Affected markets',14,white,true);
    const cuts = [.10,.25,.50];
    cuts.forEach((cut,i) => text(443+i*153,802,pct(cut*100,0)+' decline',14,white,true,'right'));
    [['Taiwan',tw],['China incl. Hong Kong',china],['Taiwan and China incl. HK',tw+china]].forEach(([name,value],i) => {
      const y = 814+i*39;
      rect(38,y,724,39,i===2?pink:i===0?pale:white);
      text(50,y+25,name,14,forest,true);
      cuts.forEach((cut,j) => {
        const loss = cut * value;
        text(443+j*153,y+25,bn(loss)+'  /  '+pct(100*loss/total,1),14,red,true,'right');
      });
    });
    text(38,958,'Each cell shows lost sales and the share of worldwide revenue. These scenarios include every buyer in',13.5,muted);
    text(38,977,'the affected market, including the top five. They do not estimate the probability or the effect on profit.',13.5,muted);
    references(p,[['Q3 FY27 10-Q, p. 25','buyers',122],['FY26 10-K, p. 78','annual',105],
      ['Export controls','latest',91],['Earnings release','partners',101],['Taiwan partners','taiwan',104]]);
  }

  function priceChart(p, start) {
    const {rect,text,path,dot} = p;
    const series = months.slice(months.findIndex(([month])=>month===start.month));
    const values = series.flatMap(([,closes])=>closes).slice(start.skip);
    const peak = Math.max(...values);
    const x = i => 87+657*i/(values.length-1), y = v => 291-(v-8000)*.007;
    const points = values.map((v,i)=>[x(i),y(v)]);
    for (const n of [100,150,200,250]) {
      rect(86,y(n*100),660,1,line);
      text(75,y(n*100)+4,'$'+n,12.5,muted,false,'right');
    }
    let offset = -start.skip;
    for (const [month,closes] of series) {
      if (offset > 0 && /-(01|07)$/.test(month)) {
        text(x(offset),308,(month.endsWith('01')?'Jan ':'Jul ')+month.slice(0,4),12,muted,false,'center');
        rect(x(offset),173,1,117,line);
      }
      offset += closes.length;
    }
    path(points,green,1.85);
    const high = points[values.indexOf(peak)];
    for (const [pt,color] of [[points[0],prior],[points.at(-1),green],[high,green]]) dot(...pt,4.2,color);
    text(38,152,values.length+' Nasdaq closes    /    USD per share',13,muted,true);
    text(high[0],152,'Peak close   '+money(peak/100)+'   /   6 Oct 2026',13,green,true,'right');
    text(108,225,money(values[0]/100),14,prior,true);
    text(752,282,money(values.at(-1)/100),14,green,true,'right');
    return [values[0]/100,values.at(-1)/100];
  }

  function comparison(p, start) {
    const {text,rect} = p;
    const matched = start === december;
    const title = matched ? 'Two years apart, same fiscal quarter' : 'Nearly the same price, higher earnings';
    header(p,'PRICE AND EARNINGS    /    '+(matched?'DEC 2024':'JUL 2024')+' TO DEC 2026',title,
      start.date+' vs '+latest.date+'   /   Results available on each date   /   USD');
    const prices = priceChart(p, start);
    // Keep the periods, units and scales aligned with the two interactive tables.
    const bars = [
      ['Share price', (_,i) => prices[i], money, 140],
      ['Quarterly revenue', d => d.revenue, bn, 120000],
      ['Quarterly net income', d => d.net, bn, 120000],
      ['Gross margin', d => 100*d.gross/d.revenue, pct, 100, ['#FAC5CF','#9E5360']],
      ['Operating margin', d => 100*d.operating/d.revenue, pct, 100, ['#8CD0CC','#00625C']],
      ['Net margin', d => 100*d.net/d.revenue, pct, 100, ['#E9DBB2','#857136']],
      ['Total assets', d => d.assets, bn, 400000],
      ['Total liabilities', d => d.liabilities, bn, 400000],
      ['Revenue, 12 months', d => d.sales12, bn, 400000],
      ['Net income, 12 months', d => d.net12, bn, 400000],
      ['Diluted EPS, 12 months', d => d.eps, money, 10],
      ['Trailing P/E', (d,i) => prices[i]/d.eps, n => n.toFixed(2)+'×', 80],
      ['Forward P/E (estimate)', d => d.forward, n => n.toFixed(2)+'×', 80]
    ];
    rect(38,320,724,40,forest);
    text(49,345,'Measure',14,white,true);
    for (const [x,heading,detail,align] of [
      [228,'Before',start.date,'left'],[354,'After',latest.date,'left'],
      [598,'Difference','After - before','right'],[749,'Multiple','After / before','right']
    ]) {
      text(x,337,heading,14,white,true,align);
      text(x,352,detail,11.8,mint,false,align);
    }
    bars.forEach(([label,get,format,cap,marginColors],i) => {
      const y = 360+i*34;
      const a = get(start,0), b = get(latest,1);
      const colors = marginColors || ['#98C0AB',green];
      const difference = b-a, ratio = b/a, growth = 100*(ratio-1);
      const sign = difference>0 ? '+' : difference<0 ? '-' : '';
      const delta = sign + (marginColors ? Math.abs(difference).toFixed(2)+' pts' : format(Math.abs(difference)));
      const places = Math.abs(ratio-1)<.005 ? 3 : 2;
      rect(38,y,724,34,marginColors?'#FBF9F1':[1,2,8,9,10].includes(i)?mint:white);
      rect(38,y+33.5,724,.5,line);
      if (marginColors) rect(38,y,3,33.5,colors[1]);
      text(49,y+21,label,13.7,marginColors?colors[1]:ink,Boolean(marginColors)||[0,1,2,10,11,12].includes(i));
      for (const [j,value] of [a,b].entries()) {
        const x = 228+j*126;
        text(x,y+16,format(value),14,j ? (marginColors?colors[1]:forest) : muted,true);
        rect(x,y+21,108,6,'#E5ECE7');
        rect(x,y+21,108*value/cap,6,colors[j]);
      }
      text(598,y+22,delta,16.4,ink,true,'right');
      text(749,y+15,ratio.toFixed(places)+'×',15,forest,true,'right');
      text(749,y+28,sign+pct(Math.abs(growth),i===0||marginColors?2:1),11.6,muted,false,'right');
    });
    rect(38,802,724,1,line);
    text(38,823,'Bars start at zero. Compare within each row. Margin differences use unrounded values, in percentage points.',12.8,muted);
    text(38,839,'The last column shows the ratio and the relative change. For example, 4× means four times the earlier value.',12.8,muted);
    text(38,864,matched?'What the matched dates show':'Why the earnings multiple fell',20,forest,true);
    const notes = matched ? [
      'Quarterly net income more than tripled while the share price fell 6.61%. The closing price on 16 Dec 2026',
      'was 48.5% below the October peak. The chart excludes dividends and intraday moves.',
      'The first nine months of FY2027 included $25.47B of net gains on equity securities before tax. These gains',
      'can reverse. Fewer orders from large buyers or tighter export rules could also weigh on earnings.'
    ] : [
      'NVIDIA cited strong Blackwell Ultra demand and new Rubin systems. Data Center sales were $107.61B,',
      '93% of quarterly revenue. Operating expenses fell from 13.4% to 7.9% of sales, lifting operating margin.',
      'Trailing EPS rose to 5.44 times its 2024 level while the stock fell $0.26. Buyers paid $13.24 per dollar of',
      'trailing profit, down from $72.25. The lower multiple depends on how much profit NVIDIA can sustain.'
    ];
    notes.forEach((s,i)=>text(38,885+i*18+(i>1?6:0),s,14));
    text(38,968,'Quarter ends and balance sheet dates    /    '+start.quarter+' and '+latest.quarter+'.    B = billion.    EPS = earnings per share.',12.7,muted);
    text(38,987,'Forward P/E uses '+start.forecast+' and '+latest.forecast+' estimates. The 2024 observation differs from the closing date.',12.7,muted);
    references(p,[['Nasdaq closes','prices',96],['Trailing results','trailing',92],['Forward P/E','forward',82],
      [matched?'Q3 FY25 10-Q':'Q1 FY25 10-Q',start.filing,94],['Q3 FY27 10-Q','latest',100]]);
  }

  // The order here controls every host's page plan, outline and total.
  const pages = [
    {id:'buyers', title:'Customer revenue and export controls', render:customers},
    {id:'july-2024', title:'Price and earnings / '+july.date+' vs '+latest.date, render:p => comparison(p,july)},
    {id:'december-2024', title:'Two-year comparison / '+december.date+' vs '+latest.date, render:p => comparison(p,december)}
  ];
  function pagesFor(symbol) {
    return symbol === 'NVDA' ? pages.map(({id,title})=>({id,title})) : [];
  }
  function paint(p,entry) {
    const page = pages.find(page=>page.id===entry.id);
    if (!page) throw Error('Unknown NVIDIA company research page.');
    page.render(p);
  }
  function draw(doc,entry) {
    doc.saveGraphicsState();
    try { paint(surface(doc),entry); }
    finally { doc.restoreGraphicsState(); }
  }
  function svg(entry,{number,total,links} = {}) {
    const p = surface(null,links);
    p.out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1132" viewBox="0 0 800 1132" font-family="Arial, sans-serif" role="img" aria-label="${esc(entry.title)}">`);
    p.rect(0,0,800,1132,white);
    paint(p,entry);
    if (number && total) {
      p.rect(38,1080,724,1,line);
      p.text(38,1104,'FOR REFERENCE ONLY',12,muted,true);
      p.text(762,1104,`MARKET INTEL   /   ${number} OF ${total}`,12,muted,true,'right');
    }
    p.out.push('</svg>');
    return p.out.join('');
  }
  const api = {edition,pagesFor,draw,svg,isSource:url=>Object.values(sources).includes(url)};
  root.CompanyResearchPdf = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
