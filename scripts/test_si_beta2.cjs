const assert=require('node:assert/strict'),fs=require('node:fs'),C=require('../site/si-beta2-core.js');
const p={...C.blank(),shares:[{symbol:'TEST',fixing:100,name:'Example',description:''}],ko:100,ki:69.31,strike:88.06,step:2,months:11,coupon:7};
assert.deepEqual(C.validate(p),[]);assert.equal(C.finalKO(p),80);assert.equal(C.finalKO({...p,firstStep:3}),82);assert.equal(C.finalKO({...p,step:0}),100);assert.equal(C.finalKO({...p,step:null}),null);assert.equal(C.finalKO({...p,tenorUnit:'unconfirmed'}),null);
const l=C.levels(p,431.95);assert(Math.abs(l.strike-380.37517)<1e-9);assert.equal(C.levels(p,null).strike,null);assert(C.validate({...p,step:15}).length);assert(C.validate({...p,shares:[p.shares[0],p.shares[0]]}).length);assert(C.validate({...p,coupon:null}).length);assert(C.validate({...p,date:'2026-02-31'}).length);
assert.deepEqual([151.3408, 124.8208, 268.53, 105, .123456, null].map(C.quotePrice),
 ['151.34','124.82','268.53','105','0.1235','—']);
assert.equal(C.symbol('MSFT UQ'),'MSFT');assert.equal(C.symbol('939 HK'),'0939.HK');assert.equal(C.symbol('6146'),'6146');
const original=JSON.parse(fs.readFileSync('site/data/si-pricing-reference.json','utf8')),before=JSON.stringify(original),imported=C.fromReference(original.rows[0]);assert.equal(imported.couponBasis,'unconfirmed');assert.equal(imported.tenorUnit,'months');assert.equal(imported.step,null);assert.equal(imported.date,'');assert.equal(imported.source.reference,'SI-001');assert.equal(JSON.stringify(original),before);
require('../site/si-reference-table.js');
const dateCell=globalThis.SIReferenceTable.cells({...original.rows[0],settlement_date:'2026-07-01'},null,'',C.displayDate);
assert.match(dateCell,/data-tc-value="2026-07-01">01-Jul-26 <small>Settlement/);
const si006=original.rows.find(row=>row.reference==='SI-006');
const stepped=C.fromReference(si006,original.ko_step_down_pp[si006.reference]);
assert.equal(stepped.step,2);assert.equal(C.finalKO(stepped),80);
assert.equal(C.fromReference(si006).step,null,'A missing source value remains blank.');

assert.equal(C.reference({...p,date:'2026-11-01'},{fixing:null},{daily:[['2026-10-30',20]],quote:{close:30,date:'2026-11-02'}}).value,null);
assert.equal(C.reference(p,{fixing:null},{quote:{close:30,date:'2026-11-02'}}).value,30);
const svg=C.svg({...p,issuer:'<script>alert(1)</script>',notes:'<img onerror=alert(1)>',shares:[{symbol:'TEST',fixing:null,name:'A & B',description:''}]});assert(!svg.includes('<script>'));assert(!svg.includes('<img'));assert(svg.includes('A &amp; B'));assert(svg.includes('Price history unavailable'));assert(svg.includes('88.06%'));assert(C.svg({...p,date:'2026-11-12'}).includes('Reference: 12-Nov-26'));assert(svg.includes('Capital is at risk'));assert(!svg.includes('NaN'));assert(!svg.includes('Bloomberg'));
const quotes=require('../site/si-beta2-indicative-pricing.js').rows;
assert.equal(quotes.length,87);
assert.equal(new Set(quotes.map(row=>row.reference)).size,quotes.length);
assert(quotes.every(row=>C.isIndicativeReference(row.reference)&&row.source_date===null&&
  row.shares.join(',')==='NVDA,AVGO'&&row.coupon_basis==='unconfirmed'&&row.step_down_pp===3));
const highlighted = quotes.filter(row=>row.highlighted);
assert.deepEqual(highlighted.map(row=>row.reference),['SIQ-023','SIQ-042','SIQ-050']);
assert.deepEqual(quotes.slice(0,3),highlighted,'Highlighted pricings lead the default quote order');
const quoted = quotes.find(row=>row.reference==='SIQ-001');
assert.equal(quoted.strike_pct,103.77);
const quoteDraft={...C.fromReference(quoted,3),firstStep:null};
assert.deepEqual(C.validate(quoteDraft),[]);
assert.match(C.svg({...quoteDraft,date:'2026-12-21',source:{...quoteDraft.source,date:'2026-12-22'}}),/22-Dec-26 · Indicative pricing/);
assert.match(C.svg({...quoteDraft,source:{...quoteDraft.source,date:''}}),/date unavailable · Indicative pricing/);
assert.equal(C.finalKO(quoteDraft),null);
assert.match(C.svg(quoteDraft),/First step-down month unconfirmed/);
const html=fs.readFileSync('site/si-beta2.html','utf8'),app=fs.readFileSync('site/si-beta2.js','utf8');for(const id of ['si-form','page-tabs','pdf-one','pdf-all','library-rows','restore-pages'])assert(html.includes('id="'+id+'"'));assert(app.includes("market-si-beta2-v1"));assert(!app.includes('method:\'POST\''));assert(app.includes('structuredClone(selected)'));assert(app.includes('C.validate(p)'));assert(html.includes('si-beta2.css'));assert(fs.existsSync('site/vendor/pdf-lib-LICENSE.md'));
const photo=require('../site/si-beta2-photo-pricing.js');
const verified=new Map(photo.rows.map(row=>[row.reference,row]));
assert.equal(photo.rows.length,267);
assert.equal(verified.size,267);
assert.equal(photo.rows.filter(row=>row.settlement_days===7).length,31);
assert.equal(photo.rows.filter(row=>row.step_down_pp===2).length,137);
assert(photo.rows.filter(row=>row.shares.length===4).every(row=>row.step_down_pp===2));
const edition=JSON.parse(html.match(/id="si-latest-combo-seed">([\s\S]*?)<\/script>/)[1]);
for(const {quotes,...terms} of edition.variants){
 for(const quote of quotes){
  const recorded=verified.get(quote.reference);
  assert(recorded,quote.reference);
  for(const key of ['basket','shares','settlement_days','settlement_date','step_down_pp','coupon_pct','ko_pct','ki_pct','strike_pct']){
   assert.deepEqual(recorded[key],quote[key]??terms[key]??edition[key],`${quote.reference} ${key}`);
  }
 }
}
for(const group of photo.comparisons){
 for(const [a,b] of group.pairs){
  assert.deepEqual([a.coupon_pct,a.ki_pct,a.ko_pct],[b.coupon_pct,b.ki_pct,b.ko_pct]);
 }
}
const description='A complete company description should survive the four-share PDF layout. '.repeat(3)+'ENDINGCHECK';
const four=C.svg({...p,shares:['ONE','TWO','THREE','FOUR'].map(symbol=>({...p.shares[0],symbol,description}))});
assert.equal((four.match(/ENDINGCHECK/g)||[]).length,4,'All four descriptions must retain the ending');assert(!four.includes('…'),'Descriptions must not be silently truncated');
console.log('PASS SI beta 2: precise barriers, step-down schedule, missing dates/terms, preserved references, escaping, complete descriptions and PDF controls');
require('./test_si_beta2_state.cjs');
for(const values of [[62.5,258.2],[.0001,.0004],[100,100],[100000,10000000],[100.04,100.08],[0,70]]){
 const {low,high,ticks}=C.axisScale(values),min=Math.min(...values),max=Math.max(...values);
 assert(low<=min&&high>max&&low>=0);
 assert(ticks.length===5&&ticks[0]>low&&ticks.at(-1)<high,'Rounded grid lines stay strictly inside the plot');
 for(let i=2;i<ticks.length;i++)assert(Math.abs((ticks[i]-ticks[i-1])-(ticks[1]-ticks[0]))<1e-8);
 if(max>min)assert(high-low<=(max-min)*1.071,'The axis uses only tight padding around its plotted range');
}
assert.equal(C.monthLabel(Date.parse('2026-11-13T12:00Z')),'Nov-2026');
const chart=C.svg(p,{TEST:{points:[['2025-11-01',50],['2026-04-30',180],['2026-05-01',100],['2026-11-01',110]]}});assert(chart.includes('Final KO'));
assert.match(chart,/stroke="#497c31"[^>]*stroke-dasharray="2 3"><title>Final KO · 80<\/title>/);
const peChart=C.svg(p,{TEST:{
 points:[['2025-11-01',50],['2026-11-01',110]],
 earnings:[{date:'2026-04-01',pe:42,forward:16},{date:'2026-05-01',pe:21,forward:28}]
}});
assert.match(peChart,/fill="#136149"[^>]*>21×<\/text>/);
assert.match(peChart,/fill="#136149"[^>]*>16×<\/text>/);
assert.match(peChart,/fill="#8f2334"[^>]*>42×<\/text>/);
assert.match(peChart,/fill="#8f2334"[^>]*>28×<\/text>/);
assert.match(chart,/class="si-price-extrema"[^>]*>[\s\S]*?>6M High: 110\.0<\/text>[\s\S]*?>6M Low: 100\.0<\/text>/);
const grid=chart.match(/class="si-price-grid">([^<]*(?:<line[^>]+>[^<]*)*)<\/g>/)?.[1];
assert.equal((grid.match(/<line/g)||[]).length,5);
assert(!chart.includes('si-quarter-flag'),'Only the trailing six-month extremes are annotated');
assert.match(chart,/<title>6M Low · 01-May-26 · 100\.0<\/title>/);
assert.equal((chart.match(/class="si-price-extreme"/g)||[]).length,2);
const flat=C.svg(p,{TEST:{points:[['2025-11-01',.00091],['2026-11-01',.00091]]}});
assert.match(flat,/>6M High \/ Low: 0\.0<\/text>/);
assert.equal((flat.match(/class="si-price-extreme"/g)||[]).length,1);
assert(chart.includes('7%PA'));assert(!chart.includes('2025-11-01</text>'));
for(const positions of [[50,50,50,50],[0,1,2,3],[98,99,100,100],[90,10,50,51]]){const labels=C.barrierLabels(positions,5,95);assert.deepEqual(labels.map(x=>x.target),positions);const sorted=labels.map(x=>x.y).sort((a,b)=>a-b);assert(sorted[0]>=5&&sorted.at(-1)<=95);for(let i=1;i<sorted.length;i++)assert(sorted[i]-sorted[i-1]>=11);}
assert(chart.includes('class="si-inline-barrier-label"'),'Labels should stay within clear sections of their barrier lines');assert(chart.indexOf('class="si-price-line"')>chart.lastIndexOf('class="si-inline-barrier-label"'),'Price is painted above every barrier');
const collisionBox={left:40,right:60,top:40,bottom:60};assert(C.segmentHitsBox([0,0],[100,100],collisionBox),'Check the line between observations, not only its endpoints');assert(!C.segmentHitsBox([0,0],[100,0],collisionBox));
const crossing=[[0,50],[50,50],[100,0],[200,50],[300,100],[400,50]],closeBars=[{label:'KO',y:50},{label:'KI',y:51},{label:'Strike',y:52},{label:'Final KO',y:50}];const placements=C.inlineBarrierLabels(closeBars,crossing,0,400);assert(placements.every(l=>l.inline),'Close barriers should find separate clear gaps along their own lines');for(let i=0;i<placements.length;i++){const l=placements[i];assert.equal(l.y,closeBars[i].y);assert(!C.priceHitsBox(crossing,l.box));for(const other of placements.slice(0,i))assert(!(l.box.left<other.box.right&&l.box.right>other.box.left&&l.box.top<other.box.bottom&&l.box.bottom>other.box.top));}
assert.equal(C.inlineBarrierLabels([{label:'KI',y:50}],[[0,50],[400,50]],0,400)[0].inline,false,'A price path coinciding with the full barrier must never be hidden by forced text');
assert(C.inlineBarrierLabels([{label:'KO',y:50},{label:'Final KO',y:50}],[[0,100],[0,0],[65,0],[65,50],[145,50],[145,0],[200,0]],0,200).every(p=>p.inline),'Small words must leave the only wide gap available for Final KO');
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jc0cAAAAASUVORK5CYII=';
const logoPage={...p,shares:[{...p.shares[0],description:'Company description to read over the logo.'}]};
const marked=C.svg(logoPage,{TEST:{logo:png}});
assert.match(marked,/<image class="si-company-watermark" x="496"[^>]+opacity="0\.12"/);
assert(marked.indexOf('si-company-watermark')<marked.indexOf('Company description to read'),'Artwork must sit behind the company text');
assert(!C.svg(logoPage,{TEST:{logo:png}},1,1,{showWatermarks:false}).includes('si-company-watermark'));
assert(!C.svg(logoPage,{TEST:{logo:'https://example.com/logo.png'}}).includes('si-company-watermark'),'PDF images must be self-contained');
const PDFLib=require('../site/vendor/pdf-lib-1.17.1.min.js');
const report='https://productgroup.bankofsingapore.com/apollo/assets/reports/example.pdf?a=1&b=2';
const bos={rating:'Buy',researchProvider:'Morningstar',fairValueOrTargetKind:'fair_value',currency:'USD',fairValueOrTargetPrice:250,researchReportUrl:report};
const researchLinks=[];
const researchSvg=C.svg(p,{TEST:{metrics:bos}},1,1,{links:researchLinks});
assert.match(researchSvg,/<a class="si-bos-report" href="[^"]+example\.pdf\?a=1&amp;b=2"/);
assert.match(researchSvg,/Morningstar · Fair value USD 250/);
assert.match(researchSvg,/>BUY<\/text>/);
assert.equal(researchLinks.length,1);
assert.equal(researchLinks[0].url,report);
const target=C.svg(p,{TEST:{metrics:{...bos,rating:'Sell',researchProvider:'OCBC',fairValueOrTargetKind:'target_price',currency:'SGD',researchReportUrl:'javascript:alert(1)'}}});
assert.match(target,/OCBC · Target price SGD 250/);
assert.match(target,/>SELL<\/text>/);
assert(!target.includes('si-bos-report'),'An invalid destination leaves the call unlinked');
assert(!C.svg(p,{TEST:{metrics:{...bos,researchReportUrl:'https://example.com/report.pdf'}}}).includes('si-bos-report'));
assert(!C.svg(p).includes('BOS research'),'No research fields are invented for an unmatched listing');

async function checkPDFLinks(){
 const pixel=Buffer.from(png.split(',')[1],'base64');
 const research=require('../site/company-research-pdf.js'),links=[];
 assert.match(html,/company-research-pdf\.js[^>]*>[\s\S]*si-equity-pages\.js[\s\S]*si-beta2\.js/);
 for(const entry of research.pagesFor('NVDA'))research.svg(entry,{number:4,total:6,links});
 assert(links.some(link=>!link.url.startsWith('https://www.sec.gov/')),'Include the registered research sources beyond SEC filings');
 const publicUrl='https://notwins.github.io/market-intelligence-hub/stocks-beta2.html?ticker=AAPL%20US&research=1';
 const annotation={left:255,top:1097,right:406,bottom:1111};
 const bytes=await C.pdfFromImages([pixel,pixel,pixel],PDFLib,[[],[
  ...researchLinks,{...annotation,url:publicUrl},
  {...annotation,url:publicUrl+'&extra=1'},{...annotation,url:publicUrl.replace('stocks-beta2.html','si-beta2.html')}
 ],[...links,{...annotation,url:'https://notwins.github.io/other/report.html'}]]);
 const pdf=await PDFLib.PDFDocument.load(bytes),key=PDFLib.PDFName.of;
 assert.equal(pdf.getPage(0).node.Annots()?.size()??0,0);
 const annotations=pdf.getPage(1).node.Annots();
 assert.equal(annotations.size(),2);
 const link=pdf.context.lookup(annotations.get(0));
 assert.equal(link.get(key('Subtype')).toString(),'/Link');
 const action=link.get(key('A'));
 assert.equal(action.get(key('S')).toString(),'/URI');
 assert.equal(action.get(key('URI')).decodeText(),report);
 const [left,bottom,right,top]=link.get(key('Rect')).asArray().map(v=>v.asNumber());
 assert(left>400&&right>left&&top>bottom&&top<842,'The call has a usable rectangle on its PDF page');
 const statementLink=pdf.context.lookup(annotations.get(1));
 assert.equal(statementLink.get(key('A')).get(key('URI')).decodeText(),publicUrl);
 const sources=pdf.getPage(2).node.Annots().asArray().map(ref=>pdf.context.lookup(ref).get(key('A')).get(key('URI')).decodeText());
 assert.deepEqual(sources,links.map(link=>new URL(link.url).href),'Keep registered links and reject unlisted destinations');
}
checkPDFLinks().catch(error=>{console.error(error);process.exitCode=1;});
const settings=C.chartOptions({years:8,pe:true,pb:true,target:true});
assert.deepEqual(C.chartOptions({years:9,pe:'true'}),{years:2,pe:false,pb:false,target:false,cone:false});
assert.equal(C.yearsBefore('2024-02-29',1),'2023-02-28');
const listing={instrumentId:'TEST US',currency:'USD'};
const observation=(reportDate,date,value)=>({reportDate,date,value,currency:'USD',sourceId:'bos:'+reportDate});
const hist={record:{bbTicker:'TEST US',currency:'USD'},metrics:{
 pe:[observation('2019-01-02','2018-12-31',20),observation('2025-10-01','2025-09-30',35)],
 pb:[observation('2025-10-01','2025-09-30',5),observation('2025-11-01','2025-10-31',0)],
 fairValueOrTarget:[observation('2019-01-02','2018-12-31',240),observation('2025-10-01','2025-09-30',100)],
 sourcePrice:[observation('2019-01-02','2018-12-31',200),observation('2025-10-01','2025-09-30',89)],
}};
const current={...listing,pe:37,pb:7,price:105,researchProvider:'Morningstar',fairValueOrTargetKind:'fair_value',fairValueOrTargetPrice:110,rating:'Hold'};
const data=C.valuationPoints(listing,hist,[{reportDate:'2026-11-19',row:current},{reportDate:'2026-11-20',row:{...current,currency:'EUR'}}]);
assert.equal(data.pe.length,3);
assert.equal(data.pb.length,2,'Nonpositive multiples and wrong currencies are excluded');
assert.equal(data.target[0].date,'2026-11-19','Publication dates, rather than price snapshot dates, place research points');
assert.deepEqual(C.valuationPoints(listing,{...hist,record:{...hist.record,bbTicker:'OTHER US'}},[]).pe,[]);
const sample={points:[['2018-12-31',20],['2025-09-30',90],['2026-06-01',80],['2026-11-18',105]],quote:{close:105,date:'2026-11-18'},currency:'USD',overlays:data};
const windowData=C.chartWindow(sample,settings);
assert.equal(windowData.from,'2018-11-19');
assert.equal(windowData.incompatibleArchive,1,'An older share basis does not enter the price scale');
assert.deepEqual(windowData.series.archive.map(p=>p.value),[100]);
assert.deepEqual(C.chartWindow(sample,C.chartOptions()).prices,[['2025-09-30',90],['2026-06-01',80],['2026-11-18',105]]);
const overlaySvg=C.svg(p,{TEST:sample},1,1,{chart:settings});
assert(overlaySvg.includes('8-year price history'));
assert(overlaySvg.includes('class="si-price-area"'));
assert(overlaySvg.includes('Ratios ×'));
assert(overlaySvg.includes('Morningstar fair value')&&overlaySvg.includes('1 archive off scale'));
const leftAxis=overlaySvg.match(/<g class="si-price-axis">([\s\S]*?)<\/g>/)[1];
assert.equal([...leftAxis.matchAll(/fill="#122b43"[^>]*>[\d,]+<\/text>/g)].length,5,'Price ticks have whole-number navy labels');
const rightAxis=overlaySvg.match(/<g class="si-ratio-axis">([\s\S]*?)<\/g>/)[1];
assert.match(rightAxis,/fill="#14532d"[^>]*>[\d.]+<\/text>/,'P/E tick labels are dark green');
const extrema=overlaySvg.match(/<g class="si-price-extrema"[^>]*>([\s\S]*?)<\/g>/)[1];
assert.match(extrema,/>6M High: \$105\.0<\/text>[\s\S]*>6M Low: \$80\.0<\/text>/);
const guides=[...extrema.matchAll(/<line x1="([^"]+)"[^>]* x2="([^"]+)"[^>]*stroke-dasharray="2 2"/g)];
assert(guides.length>=2&&guides.every(([,start,end])=>Number(end)-Number(start)<=18),'Extrema guides are local to the marker');
assert(!overlaySvg.includes('class="si-overlay si-overlay-pe"'),'Long observation gaps are rendered as separate points');
assert(!C.svg(p,{TEST:sample}).includes('class="si-price-area"'));
assert.match(overlaySvg,/<g class="si-pe-label"[^>]*>[\s\S]*?>P\/E<\/text>/);
const priceY=Array.from(overlaySvg.match(/class="si-price-line"[^>]+points="([^"]+)"/)[1].split(' '),point=>Number(point.split(',')[1]));
const peY=Array.from(overlaySvg.matchAll(/class="si-observation si-observation-pe"[^>]*cy="([^"]+)"/g),match=>Number(match[1]));
assert(peY.length>1&&peY.every(y=>y>=Math.min(...priceY)&&y<=Math.max(...priceY)),'P/E stays in the vertical band of the visible closes');
const flatOverlay=C.svg(p,{TEST:{...sample,points:[['2025-09-30',90],['2026-11-18',90]]}},1,1,{chart:settings});
assert(!flatOverlay.includes('class="si-observation si-observation-pe"'));
assert.match(flatOverlay,/Ratios hidden on flat prices/);
const compactPage={...p,shares:['TEST','TEST2','TEST3'].map(symbol=>({...p.shares[0],symbol}))};
const sourced={...sample,provider:'Yahoo Finance',sourceUrl:'https://finance.yahoo.com/quote/TEST/history/',metricsDate:'2026-11-20'};
const compactSvg=C.svg(compactPage,{TEST:sourced,TEST2:sourced,TEST3:sourced},1,1,{chart:{years:8,pe:true}});
assert.equal((compactSvg.match(/height="18" fill="#122b43" stroke="#122b43"/g)||[]).length,3);
assert(!/Yahoo Finance|finance\.yahoo\.com|Observations · P\/E:/.test(compactSvg));
assert.match(compactSvg,/BOS metrics · 20-Nov-26/);
assert.match(compactSvg,/>105\.0 USD<\/text>/);
assert.match(compactSvg,/>18-Nov-26<\/text>/);

const marginPage={...p,shares:[{...p.shares[0],moaPct:0}]};
const localMargin={TEST:{moaPct:37.125,moaSource:'Local snapshot'}};
assert.match(C.svg(marginPage,localMargin),/MOA margin 0%/,'Manual zero overrides the imported margin');
assert.match(C.svg(p,localMargin),/MOA margin 37\.125%/,'Old drafts can use a matched private margin');
assert.match(C.svg(p,localMargin),/MOA margin source · Local snapshot/);
assert.match(C.svg(p),/MOA margin \u2014/,'Absent values stay unset');
assert(C.validate({...marginPage,shares:[{...p.shares[0],moaPct:101}]}).some(error=>error.includes('MOA margin')));
const fourWithOverlays=C.svg({ ...p, shares:['NVDA','TSM','GOOGL','AVGO'].map(symbol=>({...p.shares[0],symbol,moaPct:50})) },{},1,1,{chart:settings});
const fourLegend=fourWithOverlays.match(/<g class="si-compact-legend">([\s\S]*?)<\/g>/)?.[1];
assert(fourLegend,'Four-share pages use the single shared legend');
assert.deepEqual([...new Set([...fourLegend.matchAll(/<text[^>]+ y="(\d+)"/g)].map(match=>match[1]))],['207']);
for(const item of ['Price','Final KO','P/E','P/B','MS fair value','BOS archive'])assert(fourLegend.includes(item));
assert(fourWithOverlays.includes('MOA margin source · manual entry'));
assert(fourWithOverlays.includes('Capital is at risk. Refer to the issuer’s final terms.'));
assert(!overlaySvg.includes('si-compact-legend'),'Single-share pages retain their original legend');
const B=require('../site/si-bos-history.js');
const privateFile={version:1,kind:'si-bos-monthly-history',listings:[['TEST US','USD',[
 ['2024-01-05','S',200,'2024-01-04',250],
 ['2025-09-30','B',null,null,null],
 ['2026-02-01','H',110,'2025-09-30',90],
]]]};
const privateCalls=B.parse(JSON.stringify(privateFile)).listings.get(B.listingKey('TEST US','USD'));
assert.equal(B.listingKey('TEST US','EUR'),'TEST US|EUR');
assert.throws(()=>B.parse(JSON.stringify({...privateFile,listings:[...privateFile.listings,...privateFile.listings]})),/valid private BOS/);
assert.throws(()=>B.parse(JSON.stringify({...privateFile,listings:[['TEST US','USD',[['2024-02-30','S',5,null,null]]]]})));
const assembled=C.chartWindow({...sample,bosCalls:privateCalls},{...settings,years:5});
assert.deepEqual(assembled.calls.map(p=>p.rating),['Sell','Buy','Hold','Hold']);
assert(assembled.series.archive.some(p=>p.value===110));
assert(!assembled.series.archive.some(p=>p.value===200),'Incompatible older targets stay out of the price axis');
const withCalls=C.svg(p,{TEST:{...sample,bosCalls:privateCalls}},1,1,{chart:settings});
assert.equal((withCalls.match(/class="si-bos-call"/g)||[]).length,4);
assert.match(withCalls,/Calls: 4/);
assert(!C.svg(p,{TEST:{...sample,bosCalls:privateCalls}}).includes('si-call-history'));

const matches = C.parseMoa({version:1,source:'Test rates',records:[
 {ticker:'0005 HK EQUITY',currency:'HKD',isin:'GB0005405286',moaPct:0},
 {ticker:'TEST US',currency:'USD',isin:'US0378331005',moaPct:65},
 {ticker:'LEGACY US',currency:'USD',moaPct:50},
]});
assert.equal(C.matchMoa(matches,'5 HK','HKD','GB0005405286'),0);
assert.equal(C.matchMoa(matches,undefined,'HKD','GB0005405286'),0);
assert.equal(C.matchMoa(matches,'TEST US','USD','US5949181045'),undefined);
assert.equal(C.matchMoa(matches,'OTHER US','USD','US0378331005'),undefined);
assert.equal(C.matchMoa(matches,'TEST US','EUR','US0378331005'),undefined);
assert.equal(C.matchMoa(matches,'LEGACY US','USD'),50);
assert.throws(()=>C.parseMoa({version:1,source:'Test rates',records:[
 {ticker:'TEST US',currency:'USD',isin:'BAD',moaPct:65},
]}),/invalid or duplicate listing/);
const bands=[5.99,6,7.99,8,9.99,10,12,12.01].map(C.couponBand);
assert.deepEqual(bands,['','6-8','6-8','8-10','8-10','10-12','10-12','above-12']);

require("./test_si_equity_pages.cjs");

require("./test_si_cone_sources.cjs");
