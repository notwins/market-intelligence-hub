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
    forward: 'https://stockanalysis.com/stocks/nvda/financials/ratios/?p=quarterly',
    bos: 'https://notwins.github.io/market-intelligence-hub/stocks-beta2.html',
    hub: 'https://notwins.github.io/market-intelligence-hub/nvda-history.html',
    hubPrices: 'https://finance.yahoo.com/quote/NVDA/history/',
    sigma: 'https://notwins.github.io/market-intelligence-hub/tools/nvda-two-year-chart.html'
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

  const forest = '#114B2C', muted = '#37494D', green = '#1A7444';
  const ink = '#1F2224', line = '#DCEAE2', mint = '#F0F6F2', pale = '#F9FBFA';
  const white = '#FFFFFF', red = '#9C3146', pink = '#FAEDEF';
  const money = n => '$' + n.toFixed(2);
  const companyBillions = n => money(n / 1000) + 'B';
  const pct = (n, decimals = 2) => n.toFixed(decimals) + '%';
  const times = n => n.toFixed(2)+'×';
  const signedPoints = n => (n >= 0 ? '+' : '-') + Math.abs(n).toFixed(2) + ' pp';
  const wholeDollars = n => '$'+Math.round(n).toLocaleString('en-US');
  const snapshotDateLabel = date => date ? new Intl.DateTimeFormat('en-GB', {
    day:'numeric',month:'short',year:'numeric',timeZone:'UTC'
  }).format(new Date(date+'T12:00:00Z')) : 'Unavailable';
  const formats = {
    standard: {
      price:money, eps:money, date:snapshotDateLabel, pct, times, signedPoints,
      range:(low,high)=>money(low)+' to '+money(high),
      book:n=>'$'+n.toFixed(4),
      deviation:n=>n.toFixed(2)
    },
    accumulator: (number, date) => ({
      price:wholeDollars, eps:money, date,
      pct:n=>number(n)+'%',
      times:n=>n > 0 && number(n) === '0' ? '<1×' : number(n)+'×',
      signedPoints:n=>(n >= 0 ? '+' : '-') + number(Math.abs(n)) + ' pp',
      range:(low,high)=>wholeDollars(Math.round(low/10)*10)+' to '+wholeDollars(Math.round(high/10)*10),
      book:wholeDollars,
      deviation:number
    })
  };
  const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

  // Use one 800 x 1132 coordinate space. jsPDF emits searchable text and
  // vector paths. SI uses the same drawing commands for SVG preview and PDF.
  function surface(doc, links = [], format = formats.standard, comparisonData = null, number = null) {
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
    function path(points,color,width,fill) {
      if (doc) {
        doc.setDrawColor(color);
        doc.setLineWidth(width*unit);
        const segments = points.slice(1).map(([x,y],i) => [(x-points[i][0])*unit,(y-points[i][1])*unit]);
        if (fill) doc.setFillColor(fill);
        doc.lines(segments,points[0][0]*unit,points[0][1]*unit,[1,1],fill?'F':'S',Boolean(fill));
      } else {
        const tag = fill?'polygon':'polyline';
        out.push(`<${tag} points="${points.map(p => p.join(',')).join(' ')}" fill="${fill||'none'}" stroke="${color}" stroke-width="${width}"/>`);
      }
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
    function logo(x,y,[w,h,b64]) {
      const ratio = Math.min(74/w,34/h);
      const width = w*ratio, height = h*ratio;
      const left = x-width/2, top = y-height/2;
      const uri = 'data:image/png;base64,'+b64;
      if (doc) doc.addImage(uri,'PNG',left*unit,top*unit,width*unit,height*unit);
      else out.push(`<image x="${left}" y="${top}" width="${width}" height="${height}" href="${uri}"/>`);
    }
    const billions = n => !Number.isFinite(n) ? 'Unavailable' : number ? '$'+number(n/1000)+'B' : companyBillions(n);
    return {out, text, rect, path, dot, link, logo, format, comparisonData, billions};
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

  function references({rect,text,link,format,hideBrand}, items) {
    rect(38,1002,724,1,line);
    text(38,1025,'SOURCES',11,muted,true);
    let x = 112;
    for (const [label,key,width] of items) {
      link(x,1025,width,label,key);
      x += width + 14;
    }
    link(38,1052,242,'Open the full research and charts', 'report');
    text(762,1052,(hideBrand ? '' : 'MARKET INTELLIGENCE HUB    /    ')+format.date('2026-12-18').toUpperCase(),11.5,muted,true,'right');
  }

  function customers(p) {
    const {rect,text} = p;
    const us = 196742, tw = 69286, china = 23480, other = 4173;
    const total = us + tw + china + other;
    const usFive = us * .79, twFive = tw * .82, top = usFive + twFive;
    const {pct} = p.format;
    const bn = p.billions;
    const share = n => pct(100 * n / total);
    header(p, 'CUSTOMER REVENUE    /    FY2027', 'Where NVIDIA earns its revenue',
      'Nine months ended '+p.format.date('2026-10-25')+'   /   Direct customer headquarters   /   USD billions');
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
    text(38,391,'Top five buyers account for '+pct(79,0)+' of U.S. sales and '+pct(82,0)+' of Taiwan sales.',17,ink,true);
    text(38,413,'NVIDIA reports rounded shares. The groups can overlap with its worldwide buyer disclosures.',14,muted);

    rect(38,429,724,1,line);
    text(38,454,'Partners NVIDIA names publicly',20,forest,true);
    text(762,453,'NVIDIA keeps the top-five buyer identities private.',13,muted,false,'right');
    const cloudPartners = ['Amazon (AWS)','Anthropic','CoreWeave','Dell','Google Cloud',
      'Meta','Microsoft Azure','OpenAI','Oracle Cloud','Nebius (Netherlands)'];
    const taiwanPartners = ['Foxconn','Inventec','Pegatron','Quanta Cloud (QCT)','Wistron'];
    const grid = (names,y,offset) => names.forEach((name,i)=>{
      const x = 110+(i%5)*145, cy = y+Math.floor(i/5)*57;
      if (name === 'Foxconn') rect(x-44,cy-12,88,24,'#172941');
      p.logo(x,cy,partnerLogos[offset+i]);
      text(x,cy+32,name,13.4,ink,true,'center');
    });
    text(38,477,'Cloud, AI and systems',14,green,true);
    grid(cloudPartners,501,0);
    text(38,613,'Taiwan manufacturing',14,green,true);
    grid(taiwanPartners,636,10);
    rect(38,680,724,1,line);
    text(38,705,'Export controls',20,forest,true);
    const combined = tw - twFive + china;
    const discussion = [
      bn(combined)+' ('+share(combined)+') came from other Taiwan buyers and China incl. Hong Kong.',
      'U.S. and European end users drove an estimated '+pct(76,0)+' of FY2026 Data Center sales to Taiwan buyers.'
    ];
    discussion.forEach((s,i) => text(38,727+i*17,s,14));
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
    text(38,971,'Estimated sales loss and share of worldwide revenue. NVIDIA gives no total sales at risk.',14,muted);
    references(p,[['Q3 FY27 10-Q, p. 25','buyers',122],['FY26 10-K, p. 78','annual',105],
      ['Export controls','latest',91],['Earnings release','partners',101],['Taiwan partners','taiwan',104]]);
  }

  const violet = '#643C97', violetPale = '#F1EBF7';
  const stackColors = {
    profit: '#08796C', sales: '#A7DACE',
    liability: '#7050A2', equity: '#D9CAEC'
  };
  const datedCloses = start => months.slice(months.findIndex(([month])=>month===start.month))
    .flatMap(([,closes])=>closes).slice(start.skip);

  function legend(p, x, y, label, color) {
    p.rect(x,y-13,16,13,color);
    p.text(x+24,y,label,15,ink);
  }

  // The darker segment is part of the total above each stack.
  function stack(p, {x,y,width,total,part,scale,colors}) {
    const h = total * scale;
    const ph = part * scale;
    p.rect(x,y-h,width,h,colors[0]);
    p.rect(x,y-ph,width,ph,colors[1]);
  }

  function table(p, {y, headers, rows, columns, height=44, tone=forest}) {
    const {rect,text} = p;
    rect(38,y,724,height,tone);
    headers.forEach((label,i)=>text(columns[i],y+height*.63,label,15,white,true,i?'right':'left'));
    rows.forEach((row,i)=>{
      const top = y+(i+1)*height;
      rect(38,top,724,height,i%2?white:tone===violet?violetPale:pale);
      row.forEach((label,j)=>text(columns[j],top+height*.65,label,j===row.length-1?17:16,
        tone===violet?violet:ink,j===0||j===row.length-1,j?'right':'left'));
    });
    return y+height*(rows.length+1);
  }

  function comparisonStacks(p, records, years, left, title, totalTitle, partTitle, totalKey, partKey, colors) {
    const {rect,text,billions} = p;
    const top = 252, bottom = 433;
    const chartScale = 102 / (Math.max(...records.map(row=>row?.[totalKey] || 0)) || 1);
    rect(left,top,354,181,pale);
    text(left+14,top-12,title,20,forest,true);
    text(left+14,top+22,totalTitle,13,muted,true);
    legend(p,left+153,top+23,partTitle,colors[1]);
    rect(left+18,bottom-20,317,1,line);
    records.forEach((record,i)=>{
      const x = left+64+157*i, base = bottom-20;
      const total = record?.[totalKey], part = record?.[partKey];
      if (Number.isFinite(total) && Number.isFinite(part)) {
        stack(p,{x:x-30,y:base,width:60,total,part,scale:chartScale,colors});
        text(x,base-total*chartScale-8,billions(total),15,forest,true,'center');
        text(x+38,base-5,billions(part),13,ink,true);
      } else {
        text(x,base-17,'Unavailable',14,muted,false,'center');
      }
      text(x,base+18,years[i],14,muted,true,'center');
    });
  }

  function comparison(p, start) {
    const {price, eps, date:dateLabel, pct, times, signedPoints} = p.format;
    const {text,rect,billions,comparisonData} = p;
    const matched = start === december;
    const update = Boolean(comparisonData);
    function inMillions(snapshot) {
      if (!snapshot) return {};
      const result = {...snapshot};
      for (const key of ['revenue','net','gross','operating','assets','liabilities','sales12','net12']) {
        result[key] = Number.isFinite(snapshot[key]) ? snapshot[key]/1e6 : null;
      }
      return result;
    }
    const earlier = update ? inMillions(comparisonData[matched ? 'twoYearsAgo' : 'july']) : start;
    const current = update ? inMillions(comparisonData.latest) : latest;
    const prices = update ? [earlier.price,current.price] : [datedCloses(start)[0]/100,months.at(-1)[1].at(-1)/100];
    const when = update ? [earlier.date?dateLabel(earlier.date):'Unavailable',dateLabel(current.date)] : [earlier.date,current.date];
    const years = update ? [earlier.date?.slice(0,4) || 'Earlier',current.date.slice(0,4)] : ['2024','2026'];
    const ratio = (n,d) => Number.isFinite(n) && d > 0 ? n/d : null;
    const share = n => Number.isFinite(n) ? price(n) : 'Unavailable';
    const multiple = n => Number.isFinite(n) ? times(n) : 'Unavailable';
    const delta = ratio(prices[1],prices[0]);
    const change = delta === null ? null : 100*(delta-1);
    const status = !update ? (matched ? '6.6% lower' : 'Nearly unchanged') :
      change === null ? 'Earlier close unavailable' :
      Math.abs(change)<.3 ? 'Nearly unchanged' : pct(Math.abs(change))+(change>0?' higher':' lower');
    const factor = key => multiple(ratio(current[key],earlier[key]));
    const title = update ? (matched ? 'NVDA two years apart' : 'July 2024 vs latest NVDA close') :
      (matched ? 'Two years apart, same fiscal quarter' : 'Nearly the same price, higher earnings');
    header(p,'PRICE AND EARNINGS',title,when.join(' vs ')+'  /  USD');
    rect(38,139,724,64,mint);
    text(54,163,update?'Regular-session close':'Share price',15,green,true);
    text(54,188,share(prices[0])+(update?' vs ':' to ')+share(prices[1]),23,forest,true);
    text(746,183,status,24,forest,true,'right');

    const records = [earlier,current];
    comparisonStacks(p,records,years,38,'Quarterly earnings','Total revenue','Net income','revenue','net',[stackColors.sales,stackColors.profit]);
    comparisonStacks(p,records,years,408,'Balance sheet','Total assets','Liabilities','assets','liabilities',[stackColors.equity,stackColors.liability]);

    const columns = [52,416,569,747];
    const pe = [ratio(prices[0],earlier.eps),ratio(prices[1],current.eps)];
    table(p,{y:453,headers:['USD unless noted',...years,years[1]+' / '+years[0]],columns,height:41,
      rows:[
        ...[['Quarterly revenue','revenue'],['Quarterly net income','net'],['Total assets','assets'],
          ['Total liabilities','liabilities'],['Revenue, 12 months','sales12'],['Net income, 12 months','net12']]
          .map(([label,key])=>[label,billions(earlier[key]),billions(current[key]),factor(key)]),
        ['Diluted EPS, 12 months',...records.map(row=>Number.isFinite(row.eps)?eps(row.eps):'Unavailable'),factor('eps')],
        ['Trailing P/E',multiple(pe[0]),multiple(pe[1]),multiple(ratio(pe[1],pe[0]))],
        [update?'Forward P/E (BOS estimate)':'Forward P/E (estimate)',multiple(earlier.forward),multiple(current.forward),factor('forward')]
      ]});
    table(p,{y:873,headers:['Quarterly margins',...years,'Difference'],columns,height:26,tone:violet,
      rows:[['Gross margin','gross'],['Operating margin','operating'],['Net margin','net']].map(([label,key])=>{
        const a=ratio(earlier[key],earlier.revenue), b=ratio(current[key],current.revenue);
        return [label,a===null?'Unavailable':pct(100*a),b===null?'Unavailable':pct(100*b),
          a===null || b===null?'Unavailable':signedPoints(100*(b-a))];
      })});
    if (update) {
      const period = key => records.map(row => row[key]?dateLabel(row[key]):'Unavailable').join(' / ');
      text(38,983,'Quarter ends '+period('quarter')+'  |  BOS forecast editions '+period('forecast'),12,muted);
      text(38,995,'Trailing amounts use four filed quarters. P/E uses the selected closing prices.',12,muted);
      references(p,[['NVDA close feed','hubPrices',115],['Hub financials','hub',106],['BOS estimates','bos',95]]);
    } else {
      text(38,992,'Quarter ends '+start.quarter+' and '+latest.quarter+'  /  Forward P/E estimates '+start.forecast+' and '+latest.forecast,12,muted);
      references(p,[['Nasdaq closes','prices',96],['Trailing results','trailing',92],['Forward P/E','forward',82],
        [matched?'Q3 FY25 10-Q':'Q1 FY25 10-Q',start.filing,94],['Q3 FY27 10-Q','latest',100]]);
    }
  }

  // Dated 17 Dec close. Series and bands use the same valuation and volatility
  // calculations as the Accumulator, with the latest data available by each session.
  const finance = {
    marks:[[9,"2025-01"],[69,"2025-04"],[131,"2025-07"],[195,"2025-10"],[259,"2026-01"],[320,"2026-04"],[382,"2026-07"],[446,"2026-10"]],
    quarters:[["Q4 FY25",111601,32274,39331,22091],["Q1 FY26",125254,41411,44062,18775],["Q2 FY26",140740,40609,46743,26422],["Q3 FY26",161148,42251,57006,31910],["Q4 FY26",206803,49510,68127,42960],["Q1 FY27",259474,64000,81615,58321],["Q2 FY27",320272,91288,96221,59688],["Q3 FY27",372188,105522,115844,65287]],
    pe:[
      0,-114,22,331,712,754,732,508,545,299,607,1080,1460,748,745,423,218,105,449,244,561,801,1279,1291,938,
      -918,-107,-513,-440,-791,-1053,-900,-426,-131,-42,244,185,58,376,649,691,678,745,310,-8,-288,68,-2030,-1714,-2434,
      -2306,-2220,-2666,-2525,-2904,-2786,-2323,-2334,-1930,-2072,-2344,-2205,-2138,-2193,-1947,-1995,-2454,-2609,-2726,-2811,-2694,-2676,-3248,-3744,-3524,
      -3612,-2417,-2865,-2642,-2657,-2558,-3069,-3268,-3572,-3441,-3187,-2941,-2637,-2788,-2769,-2775,-2597,-2405,-2450,-2469,-2235,-2215,-2263,-1841,-1382,
      -1023,-1057,-1019,-1008,-1087,-1258,-1189,-1292,-1012,-1058,-1250,-1505,-1364,-1122,-1078,-1200,-1091,-1034,-950,-1021,-885,-1075,-904,-940,-855,
      -957,-937,-702,-300,-255,-83,-68,-363,-115,17,-52,58,239,316,367,314,731,773,875,838,774,500,736,922,907,
      1111,1033,1270,1182,921,1315,1206,1279,1364,1485,1445,1514,1415,1442,1344,1442,1041,1026,1000,1189,1303,1427,1416,3,-329,
      -518,-527,-469,-727,-655,-519,-155,-163,-127,-131,-291,-545,-215,-191,194,-93,-175,-135,-107,96,359,396,487,417,301,
      274,499,692,169,456,-5,-16,94,172,140,58,9,114,341,632,1161,1495,1265,1242,1486,1031,838,442,446,1051,
      724,760,375,558,360,69,356,-1265,-1350,-1173,-1401,-1283,-1441,-1300,-1225,-1316,-1132,-1179,-1027,-1055,-1113,-1251,-1537,-1475,-1406,
      -1734,-1579,-1248,-1117,-850,-879,-787,-898,-931,-982,-868,-903,-946,-855,-1052,-1061,-1057,-1015,-1144,-955,-995,-1389,-1135,-1062,-925,
      -983,-884,-739,-691,-758,-1025,-1279,-1577,-1688,-1034,-810,-883,-810,-960,-1160,-1055,-910,-914,-821,-737,-674,-543,-2647,-2953,-2743,
      -2839,-2720,-2708,-2928,-2736,-2652,-2601,-2716,-2831,-2713,-2764,-2825,-2899,-3132,-3015,-3032,-2894,-3190,-3338,-3431,-3064,-3010,-2945,-2935,-2917,
      -2759,-2686,-2498,-2471,-2185,-2091,-2111,-1979,-1964,-2051,-1946,-2060,-1717,-1385,-1522,-1678,-2063,-2107,-2106,-2185,-1734,-1588,-1441,-1273,-1219,
      -1019,-624,-1039,-1158,-1226,-1112,-3449,-3574,-3588,-3655,-3606,-3699,-3304,-3350,-3591,-3474,-3879,-3773,-3787,-4019,-3886,-3876,-3660,-3810,-3893,
      -3712,-3773,-4030,-4061,-4158,-4254,-4181,-4029,-4104,-4186,-4164,-4123,-3908,-3948,-3704,-3926,-3679,-3658,-3810,-3947,-3933,-3814,-3671,-3770,-3827,
      -4135,-4121,-4329,-4179,-4009,-3833,-3675,-3458,-3465,-3316,-3508,-3509,-3312,-3276,-3280,-3285,-3442,-3507,-3528,-3592,-3778,-3642,-3743,-4383,-4640,
      -4561,-4643,-4471,-4372,-4325,-4439,-4489,-4620,-4622,-4803,-4773,-4730,-4596,-4524,-4398,-4361,-4444,-4467,-4455,-4362,-4402,-4373,-4312,-4236,-4114,
      -4106,-4150,-4322,-4351,-4424,-4370,-4548,-4648,-4725,-4652,-4667,-4531,-4772,-4803,-4678,-4631,-4694,-4736,-4958,-5022,-4908,-5069,-5526,-5402,-5598,
      -5839,-5720,-5906,-5988,-6153,-6170,-6840,-6944,-7372,-6545,-6748,-6875,-6850,-6807,-6721,-6824,-6848,-7094,-7261,-7282,-7220,-7372,-7331,-7412,-7504,
      -7420,-7116
    ],
    pb:[
      0,-114,22,331,712,754,732,508,545,299,607,1080,1460,748,745,423,218,105,449,244,561,801,1279,1291,938,
      -918,-107,-513,-440,-791,-1053,-900,-426,-131,-42,244,185,58,376,649,691,678,745,310,-8,-288,68,-2355,-2051,-2742,
      -2620,-2536,-2964,-2830,-3193,-3080,-2635,-2646,-2258,-2394,-2655,-2522,-2458,-2511,-2275,-2320,-2761,-2910,-3022,-3104,-2991,-2974,-3522,-3999,-3787,
      -3872,-2725,-3155,-2941,-2955,-2861,-3351,-3542,-3834,-3708,-3465,-3228,-2936,-3081,-3063,-3069,-2898,-2714,-2758,-2775,-2551,-2532,-2578,-2173,-1733,
      -1388,-1421,-1384,-1374,-1449,-1614,-1548,-1646,-1378,-1422,-1651,-1894,-1759,-1529,-1487,-1603,-1499,-1444,-1365,-1432,-1302,-1484,-1321,-1355,-1274,
      -1371,-1352,-1128,-744,-701,-538,-523,-804,-568,-442,-508,-403,-230,-157,-107,-158,239,279,377,342,280,19,244,422,407,
      602,528,753,669,420,797,693,762,843,959,921,987,893,918,824,918,536,521,496,677,786,903,893,-966,-1266,
      -1437,-1445,-1393,-1625,-1561,-1438,-1108,-1116,-1084,-1087,-1231,-1461,-1163,-1141,-793,-1053,-1126,-1090,-1065,-882,-644,-611,-529,-592,-697,
      -722,-518,-344,-816,-557,-973,-983,-884,-813,-842,-916,-960,-866,-661,-398,80,381,173,153,373,-37,-212,-569,-566,-19,
      -315,-282,-630,-464,-643,-906,-647,-2385,-2459,-2305,-2504,-2401,-2539,-2415,-2351,-2429,-2270,-2310,-2178,-2203,-2253,-2373,-2622,-2568,-2508,
      -2794,-2659,-2370,-2257,-2024,-2049,-1968,-2066,-2094,-2138,-2039,-2070,-2107,-2028,-2200,-2207,-2204,-2167,-2280,-2115,-2149,-2493,-2272,-2208,-2089,
      -2139,-2053,-1926,-1885,-1943,-2176,-2398,-2657,-2754,-2184,-1989,-2052,-1988,-2120,-2294,-2203,-2076,-2079,-1998,-1925,-1870,-1756,-4109,-4354,-4186,
      -4263,-4168,-4158,-4334,-4180,-4113,-4072,-4164,-4257,-4162,-4203,-4252,-4310,-4497,-4403,-4417,-4307,-4544,-4662,-4737,-4443,-4400,-4348,-4340,-4325,
      -4198,-4140,-3990,-3968,-3738,-3663,-3680,-3574,-3562,-3631,-3548,-3639,-3364,-3098,-3208,-3333,-3641,-3677,-3676,-3739,-3378,-3261,-3143,-3008,-2965,
      -2804,-2488,-2820,-2916,-2971,-2879,-4391,-4498,-4510,-4568,-4525,-4605,-4267,-4306,-4513,-4413,-4759,-4669,-4680,-4879,-4765,-4757,-4571,-4700,-4771,
      -4616,-4669,-4889,-4915,-4998,-5080,-5018,-4887,-4951,-5022,-5003,-4968,-4784,-4819,-4609,-4799,-4588,-4570,-4700,-4818,-4806,-4703,-4581,-4666,-4715,
      -4979,-4966,-5145,-5016,-4870,-4720,-4584,-4398,-4404,-4277,-4441,-4442,-4274,-4243,-4247,-4250,-4385,-4441,-4459,-4513,-4673,-4556,-4643,-5042,-5269,
      -5199,-5271,-5120,-5032,-4991,-5091,-5136,-5251,-5253,-5412,-5386,-5348,-5230,-5166,-5055,-5023,-5096,-5116,-5106,-5023,-5059,-5034,-4980,-4912,-4805,
      -4797,-4836,-4988,-5014,-5078,-5031,-5188,-5276,-5343,-5279,-5293,-5173,-5385,-5412,-5303,-5261,-5316,-5354,-5550,-5606,-5505,-5648,-6051,-5941,-6115,
      -6327,-6222,-6386,-6459,-6605,-6619,-6717,-6825,-7270,-6411,-6621,-6753,-6727,-6683,-6593,-6701,-6726,-6981,-7154,-7176,-7112,-7663,-7627,-7700,-7782,
      -7706,-7436
    ],
    bands:[[-62.400231,-41.016232,-19.632234,1.751765,23.135763],[-70.238601,-48.602417,-26.966233,-5.330049,16.306135]],
    va:[51.31444313,14.7980666,-2.40973417,48.49236134,12.43187924,-2.19063529,9.31,11.0819931],
    stats:[500,0,15,0.03240706,0.51444609],
    cone:[[0,137.77,137.77,137.77,137.77],[7,126.4497,150.1037,116.0596,163.5416],[14,122.0376,155.5305,108.1018,175.5805],[21,118.7568,159.8272,102.3676,185.4159],[28,116.0596,163.5416,97.7704,194.1342],[35,113.7341,166.8856,93.8915,202.1543],[42,111.6718,169.9675,90.5174,209.6898],[49,109.8083,172.8519,87.5217,216.867],[56,108.1018,175.5805,84.8225,223.7681],[63,106.5232,178.1826,82.3633,230.4495],[70,105.0513,180.6791,80.1029,236.9524],[77,103.6702,183.0861,78.0106,243.3078],[84,102.3676,185.4159,76.0624,249.5394],[91,101.1336,187.6783,74.2397,255.6662],[98,99.9602,189.8813,72.527,261.7036],[105,98.841,192.0314,70.9119,267.6641],[112,97.7704,194.1342,69.3841,273.558],[119,96.7438,196.1942,67.9347,279.3943],[126,95.7573,198.2153,66.5564,285.1805],[133,94.8076,200.201,65.2426,290.923],[140,93.8915,202.1543,63.9879,296.6273],[147,93.0066,204.0776,62.7875,302.2985],[154,92.1506,205.9733,61.6371,307.9408],[161,91.3215,207.8434,60.5329,313.5581],[168,90.5174,209.6898,59.4716,319.1536],[175,89.7368,211.5139,58.4502,324.7306],[182,88.9781,213.3173,57.4661,330.2916],[189,88.2402,215.1013,56.5169,335.8392],[196,87.5217,216.867,55.6003,341.3756],[203,86.8217,218.6156,54.7144,346.9028],[210,86.139,220.3481,53.8574,352.4227],[217,85.4729,222.0653,53.0277,357.9371],[224,84.8225,223.7681,52.2237,363.4474],[231,84.187,225.4572,51.4441,368.9551],[238,83.5658,227.1334,50.6876,374.4615],[245,82.958,228.7973,49.9531,379.968],[252,82.3633,230.4495,49.2394,385.4756]],
    endpoints:[[21,118.7568,159.8272,102.3676,185.4159],[63,106.5232,178.1826,82.3633,230.4495],[126,95.7573,198.2153,66.5564,285.1805],[252,82.3633,230.4495,49.2394,385.4756]],
  };

  const snapshotClose = 137.77;
  const snapshotDate = '2026-12-17';
  const history = [...datedCloses(december).slice(2), snapshotClose*100];
  const labelMonth = new Intl.DateTimeFormat('en',{timeZone:'UTC',month:'short',year:'2-digit'});
  const monthTick = month => labelMonth.format(new Date(month+'-01T00:00:00Z'));

  function metric(p, x, width, label, value, color = forest) {
    p.rect(x,154,width,84,pale);
    p.text(x+14,180,label,15,muted,true);
    p.text(x+14,214,value,26,color,true);
  }

  function plot(p, {top,bottom,left=96,right=754, lo,hi,ticks,format}) {
    const y = v => bottom-(v-lo)/(hi-lo)*(bottom-top);
    ticks.forEach(value=>{
      p.rect(left,y(value),right-left,1,line);
      p.text(left-9,y(value)+5,format(value),14,muted,false,'right');
    });
    return y;
  }

  function earningsBook(p) {
    const {price, book, pct, times, deviation, eps:earningsPrice} = p.format;
    const {rect,text,path} = p;
    const [peFirst,peLast,peZ,pbFirst,pbLast,pbZ,eps,bvps] = finance.va;
    header(p,'EARNINGS AND VALUATION','NVIDIA earnings, book and valuation',
      'Quarterly filings and daily closes through '+p.format.date(snapshotDate));
    metric(p,38,222,'Regular close',price(snapshotClose),green);
    metric(p,278,222,'Trailing diluted EPS',earningsPrice(eps));
    metric(p,518,244,'Book value per share',book(bvps),violet);

    text(38,279,'Quarterly results / USD billions',22,forest,true);
    const y = plot(p,{top:309,bottom:492,lo:0,hi:400,ticks:[0,100,200,300,400],format:String});
    finance.quarters.forEach(([label,assets,liabilities,revenue,profit],i)=>{
      const x = 104+82*i;
      stack(p,{x,y:y(0),width:28,total:assets/1000,part:liabilities/1000,scale:(y(0)-y(400))/400,
        colors:[stackColors.equity,stackColors.liability]});
      stack(p,{x:x+31,y:y(0),width:28,total:revenue/1000,part:profit/1000,scale:(y(0)-y(400))/400,
        colors:[stackColors.sales,stackColors.profit]});
      text(x+29,513,label,13,muted,true,'center');
    });
    [
      [38,'Book equity',stackColors.equity],
      [188,'Liabilities',stackColors.liability],
      [334,'Net income',stackColors.profit],
      [496,'Revenue less net income',stackColors.sales]
    ].forEach(([x,label,color])=>legend(p,x,544,label,color));
    const [,assets,liabilities,revenue,profit] = finance.quarters.at(-1);
    table(p,{y:566,headers:['Q3 FY27','Assets','Liabilities','Book equity','Revenue','Net income'],
      columns:[52,222,348,479,605,746],height:32,rows:[['Reported',...[
        assets,liabilities,assets-liabilities,revenue,profit
      ].map(p.billions)]]});

    [[finance.pe,peFirst,peLast,peZ,'Trailing P/E',green,646],[finance.pb,pbFirst,pbLast,pbZ,'P/B',violet,814]].forEach(
      ([values,first,last,z,label,color,top],k)=>{
        text(38,top+16,label+'  '+times(first)+' to '+times(last),20,color,true);
        text(762,top+16,deviation(z)+' SD vs mean',15,muted,true,'right');
        const valuesPct = values.map(v=>v/100);
        const bands = finance.bands[k];
        const rMin = Math.floor(Math.min(-50,...valuesPct,...bands)/25)*25;
        const rMax = Math.ceil(Math.max(0,...valuesPct,...bands)/25)*25;
        const yy=plot(p,{top:top+37,bottom:top+135,lo:rMin,hi:rMax,ticks:[-50,0],format:v=>pct(v,0)});
        const xx=i=>96+658*i/(values.length-1);
        bands.forEach((n,i)=>{
          const bandColor = i===2 ? '#859990' : '#DDE6E2';
          for(let x=96;x<754;x+=12) rect(x,yy(n),7,i===2?1.4:1,bandColor);
        });
        path(valuesPct.map((v,i)=>[xx(i),yy(v)]),color,2);
        for(const [idx,month] of finance.marks.filter(([,m])=>/-(01|07)$/.test(m))) {
          text(xx(idx+1),top+150,monthTick(month),13,muted,false,'center');
        }
      });
    text(38,979,'Charts show change from first close. Dashed lines mark the mean and ±1 and ±2 SD.',12,muted);
    text(38,993,'FY26 revenue '+p.billions(215938)+'  /  Net income '+p.billions(120067)+'.',12,muted);
    references(p,[['Hub statements','hub',118],['NVIDIA 10-Q','latest',104],['Close history','hubPrices',109]]);
  }

  function volatility(p) {
    const {pct, range} = p.format;
    const {text,rect,path,dot} = p;
    const [returns,missing,two,dailySigma,annual] = finance.stats;
    header(p,'VOLATILITY','Two-year NVIDIA volatility',
      'Daily closes from '+p.format.date('2024-12-18')+' to '+p.format.date(snapshotDate)+'  /  USD per share');
    metric(p,38,172,'Daily closes',String(history.length));
    metric(p,223,172,'Annualised vol.',pct(annual*100),violet);
    metric(p,408,172,'Moves of 2 SD+',String(two),violet);
    metric(p,593,169,'Missing sessions',String(missing));
    text(38,269,returns+' daily returns  /  Daily log-return SD '+pct(dailySigma*100)+'  /  Last close '+p.format.price(snapshotClose),15,ink);
    legend(p,38,310,'Daily close',green);
    legend(p,240,310,'1 SD range','#C5ABD9');
    legend(p,456,310,'2 SD range','#E9DFF2');
    const y = plot(p,{top:340,bottom:665,lo:0,hi:400,ticks:[0,100,200,300,400],format:v=>'$'+v});
    const x=i=>96+658*i/(history.length-1+252);
    const anchor = history.length-1;
    for (const [lo,hi,fill] of [[3,4,'#E9DFF2'],[1,2,'#C5ABD9']]) {
      const upper=finance.cone.map(row=>[x(anchor+row[0]),y(row[hi])]);
      const lower=finance.cone.toReversed().map(row=>[x(anchor+row[0]),y(row[lo])]);
      path(upper.concat(lower),fill,0,fill);
    }
    rect(x(anchor),340,1,325,'#859990');
    path(history.map((v,i)=>[x(i),y(v/100)]),green,2.1);
    dot(x(anchor),y(snapshotClose),4,green);
    const pastTicks = finance.marks.filter(([,m])=>/-(01|07)$/.test(m));
    [...pastTicks, [anchor+10,'2027-01'], [anchor+132,'2027-07']].forEach(([i,m])=>text(x(i),684,monthTick(m),14,muted,false,'center'));
    text(38,733,'Forward price ranges',22,forest,true);
    table(p,{y:750,headers:['Trading sessions','1 SD range','2 SD range'],columns:[52,458,746],height:41,
      rows:finance.endpoints.map(([n,a,b,c,d])=>[String(n),range(a,b),range(c,d)])});
    text(38,986,'Endpoint ranges use daily log returns, zero drift and constant volatility.',14,muted);
    references(p,[['Hub close history','hubPrices',130],['Volatility methodology','sigma',150]]);
  }

  // The order here controls every host's page plan, outline and total.
  const pages = [
    {id:'buyers', title:'Customer revenue and export controls', render:customers},
    {id:'july-2024', title:'Price and earnings / '+july.date+' vs '+latest.date, render:p => comparison(p,july)},
    {id:'december-2024', title:'Two-year comparison / '+december.date+' vs '+latest.date, render:p => comparison(p,december)},
    {id:'earnings-book', title:'NVIDIA earnings, book and valuation', render:earningsBook},
    {id:'volatility', title:'Two-year NVIDIA volatility', render:volatility}
  ];
  function pagesFor(symbol, {comparison = false} = {}) {
    if (symbol !== 'NVDA') return [];
    return pages.map(({id,title})=>({id,title:comparison && id==='july-2024' ? 'July 2024 vs latest NVDA close' :
      comparison && id==='december-2024' ? 'NVDA two years apart' : title}));
  }
  function paint(p,entry) {
    const page = pages.find(page=>page.id===entry.id);
    if (!page) throw Error('Unknown NVIDIA company research page.');
    page.render(p);
  }
  function draw(doc,entry,{accumulator = false, hideBrand = false, comparison, number = n=>n.toFixed(1), date = snapshotDateLabel} = {}) {
    doc.saveGraphicsState();
    try { paint({...surface(doc,[],accumulator ? formats.accumulator(number,date) : hideBrand ? {...formats.standard,price:wholeDollars,range:(a,b)=>wholeDollars(a)+' to '+wholeDollars(b)} : formats.standard,
      comparison,accumulator ? number : null),hideBrand},entry); }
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
  // Logo assets from the linked public NVIDIA buyer research. Embed small PNGs
  // so the standalone export and SI canvas can render them without a network request.
  const partnerLogos = [
    [77,46,"iVBORw0KGgoAAAANSUhEUgAAAE0AAAAuCAMAAABat2R2AAAAwFBMVEX+/v7/lwEZJTMqNUIiLTslMD7/t03m6OnU1tk6RFH/qSpyeYJQWWSwtLn/683Gycymq7D/xXCOk5tsc33/05Nja3URHSxcZG9DTFiEi5N7gor/oRaWnKL/4ra5vMFJUl3/3Kn/zYS+wcWcoaj/jQD/sDv/8dzd3uDf4eP/v2AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACu6CR1AAAAQHRSTlP///////////////////////////////////////////////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAA4mF9dgAAA65JREFUeNrtVdd22zAMlcAhUXtLtuVtN+3//2ABDlFOnDRNe05figfbHLgELi7gIDAW5dtMMTaNTWw2yjw/BMFymufRssKj0vzK24kJdmwrf4gWpwyAcyE4gEj1VgYcNu6cFplb5LiYNGqGToKRE2s8WMQQCrQJxgfttwVmfOgxeofboIMeT1r8PnBgAgbyQu/Yh4aviandbNIMf7Bhi3sXYJzZKxUIwaCytxWi5ToEBmJs5nkzMhhKj8ay2dE1geCMaFBcO5GlhAxb97S5QMEr6xVV/Yq5lxWFwqK0eNtQGBwxYAZHs5hxf9SbPtz3bcRbG52eA4gwsi3n7PtC2xU3Kfb4l2gbGxNiWOaxiCpGwk3eihs+J7w3/xKtGUzJdJCVwcfUjmAEU+JuZmPk7P1Uo++aydmhzY44lFWDlTAgtKvFdQGSZ3Z9lm2ZTowxNfWzkxOpTCsOU4YL0mhKPWJJDcB2QOWicLPmFWDUw6JffNKgUSnJ8aJxYtwuDbQtLmoET3ANPDuswVBk2FpsUvTYgrYxxDWgFTFxyrC0FTcJ9UwDotPWo/XUIm2JiUTxYclUe6aUm/ZH4nqCZlCu4qhaRe3IhsY3llg9WC1oJAZFn3DQ+7TI9OeD4fvc9o/WBNX6QSGp76iX2NIf69ZGmtI3Jaxg1capk1DghkfrZg8b8spKg2KsKPnDW0Vk4FN9RFO2D6020tRR3OKPBnxKwQPx0Phe8ndSqum09CxXGJJpqSsusCPaJ2pdzRtKSFg2Xloap8KV7QrUrHbM0SjiCz+xSl1to3EdDjWwgGNzbXDswUizrF/G0ypSRb3kvC6oczVum3mDomNi8B2LJzi/jKVBikVVnt6lwsTOQilGCsx2D77uBUaScViqosk1ZK7zZhr7jpErLnwM+WT+Ebh1W/fWtc+yLM3t/91qGpQXL/3ycCjXk6LpM6WUc/tv/9aKU9d1++JvQHVyFxpL9oGU3/4Eqw5vt9CZDLowrL8Odg4TKWs0adCCfXjbnf8CdwYtKJIw3NV/zCGimKBMmPuv4pxkh59YCxtRZ2py/kKARZ0gVTrTZNmTtirdbwEW57uVxqtqdotq6k+mvMeorDAMW8WjdJztZH36UIXfTvVas2QWdBW3DFeWyPpJtxT7rpbJ6la3MP/27gOeiTO5S2v3JHl16LCC4H7rnuVQJ+FnTZ58GLf6Xfl8BupRTqf6Qz1+GOFO/q4yi+5HsnsWkzzvvzwGz7WUibY7zoqu+Hh8/QTlLy+a+bEkagAAAABJRU5ErkJggg=="],
    [67,46,"iVBORw0KGgoAAAANSUhEUgAAAEMAAAAuCAMAAABEflTFAAAAwFBMVEX+/v4XFxcKCgq5ubklJSU2NjZXV1fY2NiGhoapqann5+d3d3dGRkbHx8dmZmaWlpYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABCCsKGAAAAQHRSTlP/////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA++n6ggAAAWZJREFUeNqd1lmCwyAIAFDXJDYa73/bTmemgCson9aAvBqjUk14/Q33+o5Z8z9kDiUImP7zQMDEMHoKcjwkR4TRCxZy8ylemkZqhx2f4zIkBSkKyyMNjsLTHHuqtkhRqGqp6lPl2FAtRQvVE4b8PEc2VQpS9BCq+jrHuiqKuu29iqLBzVSviSh58GiLilRB1GQVzJ4qNPyB9O0LIlBNMOUpul/Zq/haWdo9Kcqqoqgvu19QzVWRHdVY1YV1yVVT8/O9rFqK/mZdVcWV+2F3nGruCOapqp2IJjU7zCeqvd77h/lYFWffyUJcZkEVRUfBqzbnqJacq3YgOgrPqSbNBqv6GD4Ho8qL8qrZCFKQoj1VFDVtyFRR1Ns2omiv3tNTMkj2KhE9Z8fsTDUzX43eMmvVyJyzqaNaNZjYG1/s/JWl6s3ekTKnSsgSf8FqVT8fNCwS+WtJVzWoqN1f6PF9wMIcrBNg7HkDGs0OYtegYs4AAAAASUVORK5CYII="],
    [77,46,"iVBORw0KGgoAAAANSUhEUgAAAE0AAAAuCAMAAABat2R2AAAAwFBMVEX+/v4AAAAmQeYZNuQhPeXn5+tDWukYGBg3NzdGRkalpaW3t7ertfXHx8fX19dXV1cmJiZoaGh4eHjEy/iWlpaIiIhRZ+rQ1vl2h++HlvFoe+2ZpfM7U+hccey7xPfd4vsRLuShrfQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACheIH3AAAAQHRSTlP/////////////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAATYn98QAAAqNJREFUeNqNVlli6jAMtLJAFsgGYSlQ2vtf8mW3NJLpmz8HVZpaM7Kc80hvESK5DN+P+7MDdLk8tzVGuEussz2H7zntUxl5JBIFSqICkt11sij+da4golaG5iQLZMNZRrwjI9lu+KEZslEFVESBsR51ItvNonZw7jyGkriXjGSBhrDgNTGSjT3YT6FUAhWirRFzPVHwy6L27Vw/h1LmgMpWIF3q0XGLOFnJXizUN+28fmnm81qPFTTUESXXQVhr6NY0n39WCTuvBQ8WtS/nKvLoF+H6L9PNtf6cGdTiZEL8fItQoklhKcm/5vUag9rjNGORqUcLVKYu1gRcnXt6ecQPrqyCoDSnMjb1yM/zvT1iqX4lVP+PIZVcUUujRKhfmciXFlQq+fOiN2b3Sf0BchlQaYF6vVCT6g+RK4FKBddaod1H9SNydiucSsc85mcKt/uofsTR3wqnMs63s1Ijt/uofo16u5VGOoN5ah1vJz6Jrla2ar2VHrTXAVXpqfjmTLRzaUGlkB5bnwne0KudLZ1LdyDkVjtUZDvZ2YZ/sQcqJXis0NPDbsLUV6CSg8e2Ocm7ECSHdj+Cx0rrQdC+Qp14D2m7K/VqY6GGP9hdPaRhcn/bfRXAh4FkDaZRLYbdjQUEh6U1NNHuHagzCg1y9YQu1HrtKQ82yacVS6GRHhIe61X0jpG7W174YHcdzl/A5HZgSN3/2T24VsYMPzvQWgYNbqyL+TY2h60rnFsJXAtTAq9AuqkrZ/BQr+0uYS2DvisNeKixPPXXojqRi5j0a9BfHTLiOwqRu3kvVOCNKjhy7qFGjG9PCR4qifTeH/KX2gqnGcI9lPsn1MbjJ8AtOc2a62Hede4TXstWCZj3iRqEWmu749Vddhaeo0iqTAo1zQzh/gNv0yAESec/gwAAAABJRU5ErkJggg=="],
    [46,46,"iVBORw0KGgoAAAANSUhEUgAAAC4AAAAuCAMAAABgZ9sFAAAAwFBMVEX9/v4AfMcGhMotmNKu1+1PqNrP5/SQyOd0uuFls94ckM89odZdsN2e0Ot+wOS/4PHf8Png7/gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABtIqvFAAAAQHRSTlP///////////////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcxEqeAAAAd5JREFUeNqVVQmWwyAIDauadJm5/2UH0CStWYf32iTyQT4gDkMvmoqQiZSkw4VwIYRFkAqfgQOLONI0EWF8UDoAvynUL24xKOcwp90dsqmwdOFq8dW8RQsgyA43DUW/aoHgAS02ErRB02Ha1LXfkWz367x96DP0u23wCPkjOLyqn0F42Qr5stwL3QRQhkuxgNPsfLghzT0D5DvwFwDXcg7DPfey/N+Q8GuUk3efyVLWXEnZUntoTYklMANq0LU+r63KVNmwrfFHSdVLJUHY4IYPMtaymFTyCp/DHe1J8W5wEu88iw0nZbfUzvswmWdscNOk2ALJWtzs2E/fF9y5YpSUombYxE9Vdstv+CPgj7r0DO8YP+HKHXQLn2OniN1JB20s9rR58548QMo1GIJpyUxsntsGlrgwZGnfkcQ5kbCMCD9ro71pTCbgmCcOd8+1TF1Vy1xVL2zoTKmeFa70b4iV7ek291tM/93AaT5VF5K8NGE13oFTg71unb41iDE4nIuuc9IyRNehrPl+wFUyraUfX7ank6l0Q5RO/Ztv/NmMcD0Z77pZQ8z7dxbujXPxPt3cvGmEA161sWW10CTHF2W7K/1qFZdpjK/xrKGS4Oclb3tdnoIs5IeUJPNvr/wDESwJy9AEPs4AAAAASUVORK5CYII="],
    [57,46,"iVBORw0KGgoAAAANSUhEUgAAADkAAAAuCAMAAAClFUGUAAAAwFBMVEVBrlqGhcWGry2owVr4wbxgbcSX0aQaoEr+/v5DhfT7uwToQjQzqFI8gvXnOi02ffP7wQ10pfb96Kzy6/CryPn7yDNEr2DrWEz+9Nb61tP812tXk/U9jchkmvXI2/vymJHsZFmHsDFodcfX5fztZCaOtvi50fr945j80VX8zUX2t7LreHBPs2n3pw3wi4P96cL0oJmGy5f1qaPwg3lKlcyBrff4xsP0jhbvbBnrUi7qTkHtMh/nLinV7t+24MG01p0c7xtqAAAAQHRSTlP/////////////////////////////////////////////////////////////////////////////////////73leyQAAAiZJREFUeNqV1ulymzAQAGC16QGSJQGCcBVDS+zEduxcTe827/9WFQh0YMkm+yfjGX3ejXYlGXjWyO93zS+EUNo8Peb2JcDG6hQRQjjs/hDUPLJZMt8hoWTwjzU7Lw/IZINNt2dknlqcsIeTcosckMfv3Qm5dTse70unfHcSfsG0csj8+H8jOvR9GtplQyYqbWRfe8hpbJM1MbpQ510L2be6320BebBjyfSEevdYjYiEWr1SHsgwbASRnTkx+ZsR+j5up5L1Q/bzigd6Opq0SlL6PJX3f9DV9z2EQQBhUkQTyXyVlU1k82MfdGqI5NqkayqTxqa822tM2Myg4UhxZcgITlwXRslLWS4umZLX0BpGxaXaJL8dZQQdoWd9pqoz5SiDOTJWUswDlzdzoBervogNBvNqNXPy7nbSSLkpisQKvWVYUqwnBZnmbvoeZhsL7NOqSeJdBVpHinFJYYWe16rW+C1QxW7UkiSy3+utShqDRMo773zIIaQroAZ1BlSTj0NgK9Ydcnx1mbxWytEL5shYqzaxHw1HyGuF71ABX5FUjSDvSuS8Biw7q40uA/oZC17+ntqdEOvnDHiqXPh2sQCXKsBXXw+sn9A1l2rkPy8m8cnHKowvqfqTXbggl47AS3GbJA7olHQ13ENZYIcuKZ6l/tbk1AYdcnjPxE2dXXycK3FfqvaufJgnMS3XR2/2w+0ZiTHFVWz9bfLv4dbU5iSU4Wqprf4PyKBzInohtkIAAAAASUVORK5CYII="],
    [69,46,"iVBORw0KGgoAAAANSUhEUgAAAEUAAAAuCAMAAABJYCSCAAAAwFBMVEX9/v4CgfoBZ+QBePYAZN7S5/wAW92Sxvuz1/wtlfpRpvpvtvpLmO9rp++Ht/EwhusAXuEleuWkyvbk7/y/4P5Gjemf0P4+oPwekPsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB8UgySAAAAQHRSTlP/////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY9FabgAAAqhJREFUeNqNl9mSayEIRY8SZ8/Yd/r/L70axRHT7UMqVZolbBDItvVLeXi9OJy73oilrWGMGUdulnXcUr4ChV+Sn2rcVQYAGAsfYNSSoe+IeFN4BJ2i3RUmIvIKHLEwRGZIonAueXOjZpXx5jDSrR0ZhRI4O+7+yYYAoEUA6meQitHpt+HTGFY4ananQGRYAyZBAHz0QihUCAandIFI8IfzUDjyCL97awKs3K2SSMB6CmSK5Ee2jSNHPpuBUc6sNVhCFC7vEj9xFnN8gnShRczTpALPltztwd8FQ2mgJp88ZlufSWeDATfGw0IfJ4HCPsPB+8qUkKpTaqDkgyrSTwdLwBmR764z5ouT/sT1oE8nle3JGNMlXM32LniJch3b0hjdiUg9UlV8InZForjG+cvTRvMP26a6pHIgHuJYiCbHx/ksXYpm+hxMqmzFyoYu3fR+jtKZ03wZBPTJrQ7YmhPHwmBg91rgIsyT/OF6Ze/fknt+dU/4wmMR5PBFXxTT4bhWAiuU1ybKuQpArCD3SmCNF8UeEyjzG8qVPoqh0aedfpFqY4myL/xJgfHXQuBEcRskits+FaGlwANFUabWGlQEVnTCJMrYWnIhq7UJBQYqYRYUNfWbIrDtbWENZWhzgugTHjGaolCNJfvTlckiMMzp4LZ/bFCg+tPHzWVI65PGdLC5dYthi01l/0SMGvNB5URvLs6iTG0MBQ5vTvSpGSz4hWONGCBzOdlHjKr5kHlw6mYaYEQbyz69K8BT32u6z5XZyFhbJxyqI4hMiTXAG9YdLQNbnbYY0DOkQgo0k5lpA9uNfm4xhroGMgxUdsT0OTgoPFDqhR5+CnkHqqW0UbCNIgDq83wOvECgv1BbhltWbJ+XsID2TIO8UM56a9V3jHR298bY+qfiPwIvF3vYdTmHAAAAAElFTkSuQmCC"],
    [49,46,"iVBORw0KGgoAAAANSUhEUgAAADEAAAAuCAMAAAC2wgFgAAAAwFBMVEX9/v4up+Y0t+wHY7M5xvIJWqYqmeEAdtINU5oKSo0rlNsKN2spidMAbcqy1/EORnqvxdzQ6vgsfsMch9Jzxe8Xc66Tut1LpOSJ1/QIK1hairlNjMNzuuoidbLk7fW84/eTxudHt+tRx/FkjrooXphvptU90vwvpdJIldYjZqdkmcnN8PwckN6sx+Ca4/l22vdmreVtkLimvtZX0PVNnuAjgK0iYJ8hTYEjT38elOAbY48BPYEKMV4GL2AAAAAAAABQJNeCAAAAQHRSTlP//////////////////////////////////////////////////////////////////////////////////wAAUV9MNgAAAeVJREFUeNqNlGl3oyAYRkGKUQSjNWmSjmmW7vssXWb9/39rWKzwItLcjxxunstJThACVO/F7yPIM4pyURSr1yuoPMWEqsiL1dQb+REzvv3Jp8Xfa2/kPhaV53Jk7RnLSFSuDT9rP26cK2NaFNdHh2apKJ0FhWQZjVIjXlayH4/KzIifldTRKDmymtvLktGsqpuQI9Oku9yxH41S6Jcw974knPVmDKX8m3vGciQq+1BkFmQfidLGYVm3WeaMHJBlo4JZu6Fx6hhKYclnWSRzyX9uoYCXsShlnCLP2A2jKDC+oxmGSj2IoopeOUNlb2BJgmd+FHWRUQgluLtt2A2igFHJM5mFXTaucEaAQIk6LDEEZFVQyO/0KZyAWV+gkT3q05k3shmPujXHm/GsE/sABeWlZusZi0CUmFiEoBwa6WYYRSYuZO4ZMxsVVghh0MA2yr7cVQRtvJGyjzIPHihuVpqmOG37KAdXETIrdcF9FFBOuDUaaJismkBhjWruZAHhVzuMIlT+pmou+iy4kYai9DDrFNJA4aEMRWlujEImntEOoy67L+lFhLKYzOIkEKVYiC7LcRhjJYICWdvf51dhspi5amhaxGkwStFKRdinMy5pSlTfHHN+/MEl+L/Yyiv9p3O2kGzRfz11LYYRuDqRAAAAAElFTkSuQmCC"],
    [46,46,"iVBORw0KGgoAAAANSUhEUgAAAC4AAAAuCAMAAABgZ9sFAAAAwFBMVEX9/f0BAQHn5+cVFRVHR0fGxsbY2Ng2NjYnJye2trampqZnZ2dWVlZ2dnaXl5eHh4cAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC6L+rvAAAAQHRSTlP/////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA++n6ggAAAjlJREFUeNqVVumahCAMk0soh7z/2y49uNT9ZsY/zmIsaRLLHsftijkopUKOxxfXhVi+/McXtFXrlT+gsbQpoLWGZNpvC/G6QP8D9w2R+kOdxi72lVZpT67x15kXWt490GdbrsdeO+SUPf26Xor7IRAyV4lrnrit2gjp6ucSUEE7CZyowTnRlaopPUmHeNfM3+X2vWFl6o2pa4sgaNw7tN6srKt0do+HtWm4hrUL4hAOk3RcW2iPDXG9WEDo8CDbtxYMC0Swxt7JPfHrDPdD96JZfnOx5Ug+yi4bHHXP1IAjGTwgZYRnJL7DWfcs/UbKNH4FwFxggwckfRUis7lCRnV3pjLcHLUqSTmpBdLgCc9uZsGLNy5IRnoa3E1IyWhvAb1ESYIkCzYhBW7SaEEb0qS726oHeMApcBw3Vhw6m0paux2upzHCwzML7t/YB7yxYHgh+90cEWRhuMOXcFlJuF0s7OK1EbXBI8NJrzExqsSFdnqDR7Z4s7BgH2mHM3e82Z47fsHydnqHe3Yo4RThWcoWYgP4Ee2tgtwLR5hzV7Tz3ZgdLp/RUUVIzp2Zc2CD524n7rLoPjRahOR2RAszR1r0dokvldGKk8YfHZM39/nKowyGLeu4NT02fYFGmSSXbVkmJq3YeUjI/JVcYIITPE4CU+m5jvv8RS7u7eRottrszW3++mX2zgvCcrYs8ze/FSfG85SsvQ90WNX/DkoXo3NyWp6n4wLlp7O4/nLSZ/fNvwYxeWOCrQ/wHwmKEWkOcX1EAAAAAElFTkSuQmCC"],
    [100,13,"iVBORw0KGgoAAAANSUhEUgAAAGQAAAANCAMAAABoxzv0AAAAwFBMVEX+/f3nBg3wZGjzg4frMzn3trjqJizoExr0lJjuVVv2p6r85+jxdnrpHCP61df5xsjtRkzsO0HyfIH1naDvXWH4vcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAkqj+EAAAAQHRSTlP/////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAj5HdbAAAAbZJREFUeNp9U1mW4CAIFDUi7ln6/ldtNJpo+s3wkwhCQRUKIUQORQ8jxw6xmcehixXDfEH1HtSTZTaxx1MsZumJ1hwVYTIkzyAw++RIvNi99f9NvxeKEAbsDJH3N7pzwYM/duvmLgTtGcQMl5MI7s50EA3qXgXBBNfveOFXkGQgyjcqNkQ59+Aid84g/vEUoJsfA7QhhHbQoNOctoIUMD9zlECvZAYwFeQtcVQ62CTExFHMbShcqqwgGdF9omoFSRFynkC8vkVxWG/yaW+dFPFvEAuR5DDi0SN81oJZ2TI3nWRophHy7W51mbCjTkX/AVHL3rhKblivs6SpTWL7pWhvshpP/ef4kvydRFllmynXciaN7yJDk2ww7kqlPoByhdhKxJ0v/GF9Akm4LnSVoMx7clTqu/BpB3MOYbTwnYR6g/fHrSDn0mhcURyAkapb4EdE4t0u6k8xtG3K9mQCTmLFWCKkY2Q5YZDUU8RyT1hG9Kib5fT84mOViNno0wWEPddGwrIaWiTCNynzJIvU/sJFeU5yz77JW4FMcghlLwr+eM9teCKeawtjSc/qekpc7U1kNaJK/ALsWRFgOTK//AAAAABJRU5ErkJggg=="],
    [46,46,"iVBORw0KGgoAAAANSUhEUgAAAC4AAAAuCAMAAABgZ9sFAAAAwFBMVEX+/v4AAABYWFjV1dUVFRXo6OhnZ2e3t7eYmJgpKSlISEh3d3c5OTmGhobIyMipqakAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB3Qi2xAAAAQHRSTlP/////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA++n6ggAAASVJREFUeNrN1Uu2wyAIAFDFv8Zk/7vteS+KmIB1WIbx1lCCqNSvhjPGbeMTrNY2B24t+jvIE90CGJ7bGj4IGiO/OTz5MbguX7nRNM5v/LKUw5KbmrwzlfzCLHht+7ksZk+4H69Hb0UeSbYO84kCb6L9udr5IfA61WJsH3h+zKXzfC2R23nV8LVE/twss7UUObaadTtcJa6WMse+T1ucraXMVWGOyYIbpu0XHNe03+JMLVd8nNu6xd+1XHKFtbxmnnhenm0PXbH8VUvoH44fFfD4VNDfxfNTz9lDPwLCIMJa2rNz+9dDAr/GiIo3h//jJY25NHwqscR2FiVepxmLvSzeAWR70jwiJ/cDaU35hokjebfBVWj5ZDITzB38BXkVAB9+9V7/AHWXB4YA7Q7sAAAAAElFTkSuQmCC"],
    [100,20,"iVBORw0KGgoAAAANSUhEUgAAAGQAAAAUCAMAAABMHminAAAAwFBMVEUAAAD+/v7+/v7+/v7+/v7+/v7+/v7+/v7uNTX+/v7sKirnNjbpNjbtV1ftSkq/Pz/0oqLznZ3/AADlMjLnMjL1srLoLCzSODjnLS3/VVX72trubGzuR0fxjY3/f3/qQEDoPj7XTk74w8PiODiqVVX84eHr6+t/f39/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADbKFuAAAAAQHRSTlMACPtyLc6PTvqz+GVT/v4E+/sBK9r7DgnYBf/7EP8Eb5wN/wkD/w0CAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA+14FwwAAAoZJREFUeNqtVet62yAMlUCAsR1nuSyXtlt3397/CXfEzeRL+u3HqtpFlkBHB4RCdC+HaT7t6T1lznIg+lHVeZoO9K4owzBChon25yHLdJjn0/+CcJKsEo3Lbrd7TiDHAvLncE7TKE/jpFFeUhXmGqZ6q7VMLFB5HDfGmA/jtN9/ryAV/z675ujivMGk55RBdiMiXxvIeU+/KUSn4oltUmIgwSeTRBeZfXJHafOYvMsTLVXVWeZgQ2Py+fq1ngltkYiYLJF80UxgqF4cNIrFJnUeJrqq2l4NwVYmw+Vy0QJoIBYBMl0EBmUE81QAQzViJ6JxvzACFK/jpLpeFZHCZCkyjB2IDZAcnVNYSsGQXYFU0TikWBmkWPB2zgzS5Ol5XEHKHnVMUjAlIpXJmvNbTBTlFsSYzQoScpicdMIq0EI3TPJQmHBlUtV7JrnQbs/EGRch6RCNcXAgPRi9CsOUvY66yO4RyM+PkG8mF1oDyUcrpZK8bpJLnshS6kdq8TmhfzB5Sr1l/NSBoCqSn3jtESxph0Vd1F15vrnvvLaUOpZ78mWaXselgawXl9vl5Yc3em0ij1tBDzJ3HSaBtC7ENaGWZetVraeVFkZrl+OyDdz3rnm7felAsPMUxPpgdW8sWfYigWDwVvAGGHHoYm1A54BZvGqWYcFjdWlAR4HWzmSnTF5aG1MQb70PhPqxwtF6ibiaaGOs8TBqZVngsNfGQYoYAjoZkgrqQEF4WJGEggzDsmyWASAnVZd6473k/MQJewTFXwMRNL2AVAEsWsU2MYKPCKP3iWqhxO1Ha0ggR1WPUK8AQc/V1fiHhxILMA9sdT1syY4vPMAUHVhvr35ip7F3gnzSZtFfK/YcjWVW3EoAAAAASUVORK5CYII="],
    [100,16,"iVBORw0KGgoAAAANSUhEUgAAAGQAAAAQCAMAAADXjyqxAAAAwFBMVEX+/f3jAgz86OruaHP4xsrmFSXrRlH61tntWmXnKDb3trvzlJr1qa7xh47pOkb3vcH0mqHweoPvcnvsUlzoMTzlExvlDyD73+EAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADkZoWNAAAAQHRSTlP///////////////////////////////8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAikUvCwAAAgxJREFUeNqdVNl27SAIRaNoHGKG0/b//7QMak7P7bDW5SFRBPYGETAkDv5fIvkvfxndIKElZ3lhSea5rqzrZ12mrYIMh1czVpBMkLzyyl8OnPHe5B7MmwSwb+NMpa73nkGMeTcIkNDzGsuAKKowAwTpt+I7fTNwiE3NDuPB6hnbn6LUPTvuA4RCy8ojO0clKNRWROwgbHAAfDx4t98lXEnLbkTOjurzv1IM1rdZLqFShRcjArg3PgnzTkJgSN4ltrBmkKZtiJIdyybc3bAtkz9D15lBVO91Zt5B8rCQ+MLZqz2GsYZCbm/1jia2A8RyNYV2QtHs02+AnKMP1ZbzkQp5U3bN3nJjPDijZdoKob5NPb9C6a6VOuyamQ2Q5QuIA/5ewGwkZoSdCryV5FKx34Ps0iyNmKy5tVbk1pdfQJpENpYuIcIpIMlcScuczm9BimQSiEm/lPgHiJPLNZmipO4NYRz+kElQWmE0SKr3O/gBRDjjIVX2s5+1JPEryNlrj7MJnVy5oKZfQbK+sKN36sPq6x9P6gmEj73VnZd8H9o1nIpvLyDnM4jVeSDZM+Bay+GV2m2rFqxel7Nwf/mjyMjJ0F+lwVpKec3EyMUrf0mEpG1jdITnsWt1MOj04AJhN9s6/zYUUEmsy3vudc85yxxNF9Y5TNtxYaxq0f6xdZli7LyoEa+j3UOYFYj4CaqnEmlb6Fb8AAAAAElFTkSuQmCC"],
    [100,15,"iVBORw0KGgoAAAANSUhEUgAAAGQAAAAPCAMAAAAlD5r/AAAAwFBMVEX9/f0CAgIWFhZnZ2d3d3cnJydGRkY3Nze4uLiHh4fo6OhXV1eoqKjHx8fY2NiWlpYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADGrQJJAAAAQHRSTlP/////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA++n6ggAAAfNJREFUeNp1lNuWwyAIRUFUvETz/387XNRm0lUe2sQAWzgopJRCCEwDAMieQ+igVjqK8QA3SvoU9bu7daiPWLGRxT/V5d1XHMQEkqZWSojyMWMgoki3uSH266pc3LUFJCVX8ZYv8ndBRIwWawHyVsudkBtoKqx7dyiQCL445Yc3HqSMAQ+7EcN6HIhOjr4ksZK3Ypj6xpZEixpviOS4npBrbe+YdEY8vI+4ngTSPLbAXIlWZA6MqX1DyhPCZ99794Uw/4QMbdbYfc0KkXr7C9LV/wOZ2wM+jS3a0TfEY7Pp2VbNuppR2fVAqM1BXqMJTzItZRe/TZiyxfgFGVOGMDdNnU4TRKIcjqwGMcvF1WK1oo3VhDXKFDVrdFHv9IZgWKEQDiRvSEsmi0H6GKOtz7tdkkcGtrGobT3i4IvlS5O+lHpWEhwCLstHkxfkaOJCTHdKvvhfk7Xoc+xeDA6RsRZZfkLOdF0GiS559ET/p2u4vnUfHp9lh9jxiz8h+5w4JKQdX7+nK1r6Zg122jwQGRbuPyF6q5TdrrKvCD/N7xE2EfykmQ66uwVRX7QRfkAwqfW1I6ZuA5J3uz3Rc7qswGD3lQTk2FcHGPf1qBCi63M/EXU1r21WFt6lQ7jvumbek9a9W2gdHOq6MCMnjn5g79OfSPQHPkQPjia5BvgAAAAASUVORK5CYII="],
    [100,28,"iVBORw0KGgoAAAANSUhEUgAAAGQAAAAcCAMAAACgTerKAAAAwFBMVEX9/v4FdK8AaqmTw9y21ufS5/EriLp3s9NImcRpq8+Eutdao8qkzOKeyeAFpeT5oxfC3euGwzUbgLY7ksDQ57HC4Zvh7vVbxO2Px0P16MP5nQf6uEoAneJFves5kL/m8tH80Yrc7ch8viX5pyD6sz/8z4XW3cr926N9z+B/wCn/6L88uu0gfbQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADi9izmAAAAQHRSTlP///////////////////////////////////////////////////////////8AAAAAAAAAAAAAAAAAAAAAAAAAFPfcwQAAAnlJREFUeNq1Vul62jAQ9EqyLsvGYKBJoKRpm/R8/+erdnVYUGP4Gnd/gLwIjTQ7s3JV3RWPq9Xq6VP1f2NJkN6axvB6EuTLahEQJxkF6P7yp59P/iSvC2A0fnlg4UMV+drH2+Fw+Prt/RgaVwc5SMCBGX/ouu74cZlyGOYXt1iO2oBHUcJHAun+GURw0bf5wWPIVHEBxBtj/btB6l5YVZI1qkoEBTDKdMfu+GsJsmokqHhWDQV3zrUffHzf+ngepwsn/hJ678akaGP4BUTBFkzYAzUNOHher9efdxHBEJdw4iWCDknJQ4HL0GPZNxMHHDw2gbysHx7WAcSi+oCqlotYKTYm91UFZ8ECBGDZ50AeM4hhSRWo+DpZLOai+k0ch2SDx5f0CNUMXS8/Il2c1vb65riBuDNLQyuExT+gxVD/aAodjVDjMfysKbpa60MpP2233e6w8LidyDEtbYNqcpJLnbsUG8Xkd8ROYn9deSX5tuRV+YdN/J4gm48giNfMypu4jDo8+dltAQ9MIKnA3CwIunDeQ9jMUsVQLPuipQLjIVnNgly4cCr2Jk1Hzxa1U5S/SF4Bae/p0ET6Pm/a/fZ1QhBLdb99En67l6aGsEkDFGSvQzE20+2iAJFZffeA4LImOCgavw5JNQuCDha3QFRSh8OVk7uSPdCg+SjOTYAQozdQxGg26g48j8JlQMeixWvNyJ8XIFQ90JZfD7op4z56upxl0+jQ+0xik2FyQLUPEyBFd7sW5Z0vIE4HakZBNS0rkq4AGV8VVGre1+Ls7QUZiU29YRDJETInyzsqU0fXkJwF0ec1Ew1O1xzvliH3UuRvo0s7NBAL+QfggBbw3A9ZuAAAAABJRU5ErkJggg=="],
    [100,19,"iVBORw0KGgoAAAANSUhEUgAAAGQAAAATCAMAAABRG1gfAAAAwFBMVEX9/f4AaY8IcpaN00vT5uwthqW41uGHusxMmbJvrcGy093O7LKXxNJnp72ly9gAXYdbobl5ssbi7vLC2+Q8kKwef6BAjquDzjrB554nhngnf6C85Zbd8scykIPp+M+M1T6Gz0QfgKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADYTNW+AAAAQHRSTlP/////////////////////////////////////////////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAATYn98QAAAmtJREFUeNq9VYmuGyEMBHY5A3sleffR/v9P1h4D2bd5lVpVKpESGIzHNmOi1G/HpI3R/gCORt+D/zD+C0metZ7XA7gxSf5bVy7RR4JMzqWxg2N6fn9/hr+zX5aYacu5rImkuESGMFLKLwHn3VqNeNBWIiguBQ6spoGtwJEH0BE054/PYRhOtHrQMgrVqo3ZK1rMC0Oc7mQFNwWEcLoI4vaVNzwzPPOaJ28/QMJu2LkhZxYzsuMjP2kRrBwvABnXhjNmB1YgAFzkS2PXmrJUFz6uTgNIFnZsLH15pQ+ZtLmf+wJxupshAVFREEK2whkjUNDUSAwY1Ri4KJNnm5AzFf8KH8Fn70FBaISLUklsziiipVvVohfLGQPJEs5XkjZu6uIDGuqLfHKtCieUfcKTUrJmY/bC29FCBAHRNBLcgwneHfvE6nqFmNmqe+Y7j7pZhWq04pcEoMeIPfbjOomXDLV+yfckoWdXarOy+0m+ec2XoTseOa3E5841rkpCQejK4/+ABOWEy7QngZguVKmAEpog199J1OiDaNhsR5LlWK7E4aRvSHLtgywlbN3ZSdBegWEnJOuBBCpPHdQipq8kTfEjWrMLo5G4F6fqjqvyGdW2kYQbiYM21vM4QXGBJXxHIvFbef+6MCoJuw1FCra1gK5VH0LSC4DDFOx3JByl3AObm/qW7fpETs9x58/vMulNhndlQmqVhFvIqFu9Unvf8coQyeMwPJ5U6UEiis3uH8jepaUZWdeeKMmE/dX/pxKj3OYWYyzSdx+vT0+vbySu1V6NtbG+4spbY+yDU54sp9u/WWQ4THVBe2PzHH8BhkcWSaeaIqwAAAAASUVORK5CYII="],
  ];
  const api = {edition,pagesFor,draw,svg,isSource:url=>Object.values(sources).includes(url)};
  root.CompanyResearchPdf = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
