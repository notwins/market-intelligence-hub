/* node scripts/build_cross_asset_sec_periods.cjs [directory-of-public-SEC-JSON]
 * No arguments rebuild the checked-in extract from the reviewed figures below.
 * Optional TICKER-facts.json, TICKER-concepts.json and TICKER-additional.json
 * accept SEC Company Facts or a merged set of Company Concept responses stored as
 * {cik,facts:{'us-gaap':{Tag:{units:{USD:[...]}}}}}. Filings and issuer identity
 * are pinned below. No credentials, network, user portfolios or schedules.
 */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const last='2026-12-18';
const ciks={SPCX:1181412,TSLA:1318605,'BRK-B':1067983,LLY:59478,WMT:104169,JPM:19617,V:1403161,
  XOM:2115436,JNJ:200406,MA:1141391,ABBV:1551152,COST:909832,CVX:93410,XOMold:34088};
const filing=require('../site/data/cross-asset-filings.json');
const valid=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const day=86400000,diff=(a,b)=>(Date.parse(a)-Date.parse(b))/day;
const next=d=>new Date(Date.parse(d)+day).toISOString().slice(0,10);
const finite=Number.isFinite;
const usd=m=>finite(m)?Math.round(m*1e6):null;
const net=(a,l)=>finite(a)&&finite(l)?a-l:null;
const rev='RevenueFromContractWithCustomerExcludingAssessedTax';
const totalEquity='StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest';
const redeem='RedeemableNoncontrollingInterestEquityCarryingAmount';
function add(rows,row) {
  const key=row.kind+row.end;
  if(!valid(row.start)||!valid(row.end)||row.start>row.end||row.end>last)throw Error('Bad period '+row.label);
  if(!finite(row.revenue)||!finite(row.income))return;
  assert(row.sources.length && row.sources.every(s=>/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\//.test(s.url)));
  if(finite(row.liabilities)&&finite(row.equity))assert.equal(row.liabilities+row.equity,row.assets);
  rows.set(key,row);
}
function readFacts(dir,t) {
  const facts={};
  if(!dir)return facts;
  for(const suffix of ['facts','concepts','additional']) {
    const file=path.join(dir,t+'-'+suffix+'.json');
    if(!fs.existsSync(file))continue;
    const doc=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\ufeff/,''));
    if(+doc.cik!==ciks[t])throw Error(t+' CIK mismatch');
    for(const [tag,concept] of Object.entries(doc.facts['us-gaap']))
      (facts[tag]??=[]).push(...(concept.units?.USD||[]));
  }
  return facts;
}
function parse(rows,t,facts) {
  const ticker=t==='XOMold'?'XOM':t;
  const sales={JPM:['RevenuesNetOfInterestExpense'],WMT:['Revenues'],'BRK-B':['Revenues'],
    MA:['Revenues',rev],ABBV:['Revenues',rev],LLY:['Revenues',rev],XOM:[rev,'SalesRevenueNet']}[ticker]||
    [rev,'Revenues','SalesRevenueNet'];
  const flow=[...sales,'ProfitLoss','NetIncomeLoss'];
  const tags=[...flow,'Assets','Liabilities',totalEquity,'StockholdersEquity','LiabilitiesCurrent','LiabilitiesNoncurrent',redeem];
  const filings=new Map();
  for(const tag of tags)for(const f of facts[tag]||[]) {
    // Current fiscal periods only. Prior-year comparatives carry the filing's
    // fiscal labels and cannot by themselves establish new quarter boundaries.
    if(!/^10-[QK]$/.test(f.form)||!valid(f.end)||!valid(f.filed)||f.filed>last||f.end<'2015-01-01'||
       diff(f.filed,f.end)<0||diff(f.filed,f.end)>110||!Number.isSafeInteger(f.val)||
       !/^\d{10}-\d\d-\d{6}$/.test(f.accn)||!/^20\d\d$/.test(f.fy)||
       (f.form==='10-K'?f.fp!=='FY':!/^Q[1-3]$/.test(f.fp)))continue;
    if(t==='XOMold'&&f.end>'2026-03-31'||t==='XOM'&&f.end<'2026-06-30')continue;
    const isFlow=flow.includes(tag),n=diff(f.end,f.start)+1;
    const section=!isFlow&&!f.start?'stock':isFlow&&valid(f.start)?
      f.fp==='FY'&&n>=350&&n<=375?'year':f.fp==='Q3'&&n>=245&&n<=285?'nine':
      f.fp!=='FY'&&n>=75&&n<=105?'quarter':null:null;
    if(!section)continue;
    const key=f.accn+':'+f.end;
    if(!filings.has(key))filings.set(key,{...f,stock:{},quarter:{},year:{},nine:{}});
    const bucket=filings.get(key)[section];
    if(Object.hasOwn(bucket,tag)&&bucket[tag]?.val!==f.val)bucket[tag]=null;else bucket[tag]=f;
  }
  const docs=[...filings.values()].sort((a,b)=>a.filed.localeCompare(b.filed));
  const link=f=>({url:'https://www.sec.gov/Archives/edgar/data/'+ciks[t]+'/'+f.accn.replaceAll('-','')+'/'+f.accn+'-index.htm',label:f.form+' · '+f.filed});
  for(const f of docs) {
    const kind=f.fp==='FY'?'year':'quarter',d=f[kind],bs=f.stock;
    const salesTag=sales.find(k=>d[k]),incomeTag=['ProfitLoss','NetIncomeLoss'].find(k=>d[k]);
    const start=d[salesTag]?.start||d[incomeTag]?.start;
    if(!start||[salesTag,incomeTag].some(k=>k&&d[k].start!==start))continue;
    const assets=bs.Assets?.val??null;
    let liabilities=bs.Liabilities?.val??null;
    const notes=[salesTag||'Revenue unavailable',incomeTag==='ProfitLoss'?'Consolidated net income':
      incomeTag?'Net income attributable to parent':'Net income unavailable'];
    if(!finite(liabilities)&&bs.LiabilitiesCurrent&&bs.LiabilitiesNoncurrent) {
      liabilities=bs.LiabilitiesCurrent.val+bs.LiabilitiesNoncurrent.val;
      notes.push('Current plus noncurrent liabilities.');
    }
    if(!finite(liabilities)&&finite(assets)&&bs[totalEquity]&&
       (ticker==='ABBV'||ticker==='LLY'||ticker==='WMT'&&bs[redeem])) {
      liabilities=assets-bs[totalEquity].val-(bs[redeem]?.val??0);
      notes.push('Liabilities by difference after total equity and any separately reported redeemable interest.');
    }
    if(!finite(liabilities))notes.push('Liability split unavailable.');
    const row={kind,label:f.fp+' '+f.fy,start,end:f.end,currency:'USD',revenue:d[salesTag]?.val??null,
      income:d[incomeTag]?.val??null,assets,liabilities,equity:net(assets,liabilities),sources:[link(f)],note:notes.join(' · ')};
    add(rows,row);
    if(kind!=='year')continue;
    const q3=docs.find(q=>q.fp==='Q3'&&q.fy===f.fy&&diff(f.end,q.end)>=77&&diff(f.end,q.end)<=122&&
      Object.values(q.nine).some(x=>x?.start===start));
    if(!q3)continue;
    const fourth=k=>k&&q3.nine[k]?.start===start ? d[k].val-q3.nine[k].val:null;
    add(rows,{...row,kind:'quarter',label:'Q4 '+f.fy,start:next(q3.end),revenue:fourth(salesTag),income:fourth(incomeTag),
      sources:[link(f),link(q3)],note:'Full year less nine months, matching fiscal start and XBRL tags. '+row.note});
  }
}
// Reviewed SEC statement extracts in USD millions. Rows are [FY sales, FY
// consolidated profit, closing assets, liabilities, first nine months' sales
// and profit]. The two SEC source links are the original annual and subsequent
// comparative interim filings listed in the public dashboard's filing register.
const anchors={
  SPCX:[18674,-4937,92079,50754,13714,-2590],
  TSLA:[94827,3855,137806,54941,69926,2999],
  'BRK-B':[371444,67260,1222176,502473,277212,47993],
  LLY:[65179,20640,112476,85941,45887,14002],
  WMT:[713163,22270,284668,178488,522507,17878],
  JPM:[182447,57048,4424900,4062462,136649,44023],
  V:[45903,23504,94360,58249,33764,17502],
  XOM:[323905,29764,448980,182354,243866,23155],
  JNJ:[94193,26804,199210,117666,69629,21688],
  MA:[32791,14968,54157,46411,23985,10908],
  ABBV:[61160,4233,133960,137188,44542,2418],
  COST:[303154,9226,89045,53242,207431,6228],
  CVX:[184432,12485,324012,131836,138645,9640]
};
function anchor(rows,t) {
  const [start,q4,end]=({WMT:['2025-02-01','2025-11-01','2026-01-31'],JNJ:['2024-12-30','2025-09-29','2025-12-28'],
    V:['2025-10-01','2026-07-01','2026-09-30'],COST:['2025-09-01','2026-05-11','2026-08-30']})[t]||
    ['2025-01-01','2025-10-01','2025-12-31'];
  const [revenue,income,assets,liabilities,nineSales,nineIncome]=anchors[t].map(usd);
  const source=filing[t].sources.find(x=>/10-K|prospectus/.test(x.label));
  const qSource=['V','COST'].includes(t)?sec(interim[t][5][5],'Q3 2026 · SEC 10-Q'):
    filing[t].sources.find(x=>x.label.includes('10-Q'));
  const note='Consolidated profit. Net assets include separately reported interests, where present.'+
    (t==='JPM'?' Revenue after interest expense.':'')+(t==='XOM'?' Predecessor fiscal year.':'')+
    (['CVX','XOM'].includes(t)?' Sales exclude affiliate and other income.':'')+
    (t==='LLY'?' Rounded quarterly revenue and profit each sum to $1 million above the annual figure.':'')+
    (['LLY','ABBV','WMT'].includes(t)?' Liabilities by difference after equity and separately classified interests.':'');
  const annual={kind:'year',label:'FY '+end.slice(0,4),start,end,currency:'USD',revenue,income,assets,liabilities,
    equity:assets-liabilities,sources:[source],note};
  add(rows,annual);
  add(rows,{...annual,kind:'quarter',label:'Q4 '+end.slice(0,4),start:q4,revenue:revenue-nineSales,
    income:income-nineIncome,sources:[source,qSource],note:'Full year less first nine months. '+note});
}
// Comparatives from the same 10-K or prospectus as anchors: preceding FY
// [sales, net income, total assets, liabilities], then one FY earlier [sales, net income].
const priorYears={
  'SPCX':[14015,791,57062,31258,10387,-4628],
  'TSLA':[97690,7153,122070,48390,96773,14974],
  'BRK-B':[371433,89561,1153881,502226,364482,97147],
  'LLY':[45043,10590,78715,64443,34124,5240],
  'WMT':[680985,20157,260823,163131,648125,16270],
  'JPM':[177556,58471,4002814,3658056,158104,49552],
  'V':[40000,20058,99627,61718,35926,19743],
  'XOM':[339247,35063,453475,182869,334697,37354],
  'JNJ':[88821,14066,180104,108614,85159,35153],
  'MA':[28167,12874,48081,41566,25098,11195],
  'ABBV':[56334,4286,135161,131797,54318,4873],
  'COST':[275235,8099,77099,47935,254453,7367],
  'CVX':[193414,17749,256938,103781,196913,21411]
};
// First three quarterly flows of each of two fiscal years, in USD millions.
// [period end, revenue, consolidated profit, assets, liabilities, EDGAR path].
// The pre-IPO SpaceX comparatives come from the prospectus and 2026 10-Qs.
// JPM's consolidated financial supplements identify the relevant quarters.
const interim={
  'SPCX':[
    ["2025-03-31",4067,-528,null,null,"1181412/000162828026042639/spaceexplorationtechnologi.htm"],
    ["2025-06-30",4071,-1008,null,null,"1181412/000162828026052535/spcx-20260630.htm"],
    ["2025-09-30",5576,-1054,null,null,"1181412/000162828026066880/spcx-20260930.htm"],
    ["2026-03-31",4694,-4276,102094,60512,"1181412/000162828026042639/spaceexplorationtechnologi.htm"],
    ["2026-06-30",7814,-541,192770,65546,"1181412/000162828026052535/spcx-20260630.htm"],
    ["2026-09-30",14575,4404,254045,77277,"1181412/000162828026066880/spcx-20260930.htm"]
  ],
  'TSLA':[
    ["2025-03-31",19335,420,125111,49693,"1318605/000162828025018911/tsla-20250331.htm"],
    ["2025-06-30",22496,1190,128567,50495,"1318605/000162828025035806/tsla-20250630.htm"],
    ["2025-09-30",28095,1389,133735,53019,"1318605/000162828025045968/tsla-20250930.htm"],
    ["2026-03-31",22387,491,143724,58922,"1318605/000162828026026673/tsla-20260331.htm"],
    ["2026-06-30",28236,1128,148524,61005,"1318605/000162828026049270/tsla-20260630.htm"],
    ["2026-09-30",28046,804,157517,67628,"1318605/000162828026066775/tsla-20260930.htm"]
  ],
  'BRK-B':[
    ["2025-03-31",89725,4672,1164532,507790,"1067983/000095017025063112/brka-20250331.htm"],
    ["2025-06-30",92515,12457,1163968,493692,"1067983/000095017025101578/brka-20250630.htm"],
    ["2025-09-30",94972,30864,1225963,525522,"1067983/000119312525261548/brka-20250930.htm"],
    ["2026-03-31",93675,10179,1252271,522821,"1067983/000119312526202243/brka-20260331.htm"],
    ["2026-06-30",101808,25772,1263071,512894,"1067983/000119312526341032/brka-20260630.htm"],
    ["2026-09-30",105647,22186,1303907,540279,"1067983/000119312526452412/brka-20260930.htm"]
  ],
  'LLY':[
    ["2025-03-31",12729,2759,89388.8,73542,"59478/000005947825000132/lly-20250331.htm"],
    ["2025-06-30",15558,5661,100922.6,82573.5,"59478/000005947825000204/lly-20250630.htm"],
    ["2025-09-30",17601,5583,114935.4,91084.6,"59478/000005947825000254/lly-20250930.htm"],
    ["2026-03-31",19799,7396,116576,85378,"59478/000005947826000045/lly-20260331.htm"],
    ["2026-06-30",22974,7095,142283,108404,"59478/000005947826000081/lly-20260630.htm"],
    ["2026-09-30",24397,6451,148072,107801,"59478/000005947826000108/lly-20260930.htm"]
  ],
  'WMT':[
    ["2025-04-30",165609,4639,262372,171724,"104169/000010416925000090/wmt-20250430.htm"],
    ["2025-07-31",177402,7151,270837,173980,"104169/000010416925000137/wmt-20250731.htm"],
    ["2025-10-31",179496,6088,288655,186143,"104169/000010416925000191/wmt-20251031.htm"],
    ["2026-04-30",177751,5490,289607,188632,"104169/000010416926000102/wmt-20260430.htm"],
    ["2026-07-31",187937,6529,293914,189115,"104169/000010416926000154/wmt-20260731.htm"],
    ["2026-10-31",188835,5095,311615,204854,"104169/000010416926000174/wmt-20261031.htm"]
  ],
  'JPM':[
    ["2025-03-31",45310,14643,4357856,4006436,"19617/000162828026001902/a4q25erfex992supplement.htm"],
    ["2025-06-30",44912,14987,4552482,4195558,"19617/000162828026001902/a4q25erfex992supplement.htm"],
    ["2025-09-30",46427,14393,4560205,4199993,"19617/000162828026001902/a4q25erfex992supplement.htm"],
    ["2026-03-31",49836,16494,4900475,4536437,"19617/000162828026065582/a3q26erfex992supplement.htm"],
    ["2026-06-30",57347,21155,5015069,4640471,"19617/000162828026065582/a3q26erfex992supplement.htm"],
    ["2026-09-30",50172,15305,5091545,4719177,"19617/000162828026065582/a3q26erfex992supplement.htm"]
  ],
  'V':[
    ["2024-12-31",9510,5119,91888,53592,"1403161/000140316125000017/v-20241231.htm"],
    ["2025-03-31",9594,4577,92853,54823,"1403161/000140316125000037/v-20250331.htm"],
    ["2025-06-30",10172,5272,100024,61360,"1403161/000140316125000052/v-20250630.htm"],
    ["2025-12-31",10901,5853,96814,58037,"1403161/000140316126000045/v-20251231.htm"],
    ["2026-03-31",11230,6021,95049,59388,"1403161/000140316126000079/v-20260331.htm"],
    ["2026-06-30",11633,5628,94590,59412,"1403161/000140316126000104/v-20260630.htm"]
  ],
  'XOM':[
    ["2025-03-31",81058,8033,451908,182102,"34088/000003408825000024/xom-20250331.htm"],
    ["2025-06-30",79477,7354,447597,177635,"34088/000003408825000042/xom-20250630.htm"],
    ["2025-09-30",83331,7768,454340,186117,"34088/000003408825000061/xom-20250930.htm"],
    ["2026-03-31",83161,4472,464410,203414,"34088/000003408826000067/xom-20260331.htm"],
    ["2026-06-30",114529,14881,464482,198371,"2115436/000003408826000093/xom-20260630.htm"],
    ["2026-09-30",110503,16022,470917,198397,"2115436/000211543626000020/xom-20260930.htm"]
  ],
  'JNJ':[
    ["2025-03-30",21893,10999,193671,115562,"200406/000020040625000119/jnj-20250330.htm"],
    ["2025-06-29",23743,5537,193389,114916,"200406/000020040625000178/jnj-20250629.htm"],
    ["2025-09-28",23993,5152,192816,113539,"200406/000020040625000209/jnj-20250928.htm"],
    ["2026-03-29",24062,5235,200894,119708,"200406/000020040626000087/jnj-20260329.htm"],
    ["2026-06-28",25310,5534,201061,116090,"200406/000020040626000153/jnj-20260628.htm"],
    ["2026-09-27",25399,210,197425,115896,"200406/000020040626000197/jnj-20260927.htm"]
  ],
  'MA':[
    ["2025-03-31",7250,3280,48470,41774,"1141391/000114139125000090/ma-20250331.htm"],
    ["2025-06-30",8133,3701,51431,43557,"1141391/000114139125000172/ma-20250630.htm"],
    ["2025-09-30",8602,3927,53289,45370,"1141391/000114139125000193/ma-20250930.htm"],
    ["2026-03-31",8398,3882,52449,45727,"1141391/000114139126000031/ma-20260331.htm"],
    ["2026-06-30",9277,4388,57691,52085,"1141391/000114139126000083/ma-20260630.htm"],
    ["2026-09-30",9807,4628,58149,51409,"1141391/000114139126000124/ma-20260930.htm"]
  ],
  'ABBV':[
    ["2025-03-31",13343,1289,136165,134703,"1551152/000155115225000029/abbv-20250331.htm"],
    ["2025-06-30",15423,941,137182,137320,"1551152/000155115225000040/abbv-20250630.htm"],
    ["2025-09-30",15776,188,133898,136497,"1551152/000155115225000049/abbv-20250930.htm"],
    ["2026-03-31",15002,697,136463,143075,"1551152/000155115226000017/abbv-20260331.htm"],
    ["2026-06-30",16990,3616,135115,141003,"1551152/000155115226000026/abbv-20260630.htm"],
    ["2026-09-30",17404,4220,147680,152218,"1551152/000155115226000037/abbv-20260930.htm"]
  ],
  'COST':[
    ["2024-11-24",62151,1798,73386,48935,"909832/000090983224000079/cost-20241124.htm"],
    ["2025-02-16",63723,1788,73224,47647,"909832/000090983225000015/cost-20250216.htm"],
    ["2025-05-11",63205,1903,75482,48357,"909832/000090983225000033/cost-20250511.htm"],
    ["2025-11-23",67307,2001,82790,52487,"909832/000090983225000169/cost-20251123.htm"],
    ["2026-02-15",69597,2035,83639,51552,"909832/000090983226000029/cost-20260215.htm"],
    ["2026-05-10",70527,2192,86430,52921,"909832/000090983226000051/cost-20260510.htm"]
  ],
  'CVX':[
    ["2025-03-31",46101,3512,256397,106317,"93410/000009341025000019/cvx-20250331.htm"],
    ["2025-06-30",44375,2515,250820,103562,"93410/000009341025000062/cvx-20250630.htm"],
    ["2025-09-30",48169,3613,326501,130901,"93410/000009341025000108/cvx-20250930.htm"],
    ["2026-03-31",47556,2293,329551,140180,"93410/000009341026000113/cvx-20260331.htm"],
    ["2026-06-30",67199,12214,330135,134577,"93410/000009341026000167/cvx-20260630.htm"],
    ["2026-09-30",65237,10048,333786,133809,"93410/000009341026000200/cvx-20260930.htm"]
  ]
};
// Older balance comparatives, prior Q4 revenue and consolidated earnings, then
// the prior Q3 end and SEC sources for the annual / interim period.
const earlier={
  'BRK-B':[1069978,499208,94916,19751,"2024-09-30","1067983/000095017025025210/brka-20241231.htm","1067983/000095017024120241/brka-20240930.htm"],
  'TSLA':[106618,43009,25707,2143,"2024-09-30","1318605/000162828025003063/tsla-20241231.htm","1318605/000162828024043486/tsla-20240930.htm"],
  'LLY':[64006.3,53142.6,13532.8,4409.8,"2024-09-30","59478/000005947825000067/lly-20241231.htm","59478/000005947824000245/lly-20240930.htm"],
  'WMT':[252399,161828,180554,5425,"2024-10-31","104169/000010416925000021/wmt-20250131.htm","104169/000010416924000178/wmt-20241031.htm"],
  'JPM':[3875393,3547515,42768,14005,"2024-09-30","19617/000001961725000270/jpm-20241231.htm","19617/000162828026001902/a4q25erfex992supplement.htm"],
  'V':[94511,55374,10724,5090,"2025-06-30","1403161/000140316125000089/v-20250930.htm","1403161/000140316125000052/v-20250630.htm"],
  'XOM':[376317,163779,81058,7955,"2024-09-30","34088/000003408825000010/xom-20241231.htm","34088/000003408824000068/xom-20240930.htm"],
  'JNJ':[167558,98784,22520,3431,"2024-09-29","200406/000020040625000038/jnj-20241229.htm","200406/000020040624000096/jnj-20240929.htm"],
  'MA':[42448,35451,7489,3342,"2024-09-30","1141391/000114139125000011/ma-20241231.htm","1141391/000114139124000202/ma-20240930.htm"],
  'ABBV':[134711,124314,15102,-23,"2024-09-30","1551152/000155115225000020/abbv-20241231.htm","1551152/000155115224000040/abbv-20240930.htm"],
  'COST':[69831,46209,86156,2610,"2025-05-11","909832/000090983225000101/cost-20250831.htm","909832/000090983225000033/cost-20250511.htm"],
  'CVX':[261632,99703,48334,3259,"2024-09-30","93410/000009341025000009/cvx-20241231.htm","93410/000009341024000059/cvx-20240930.htm"]
};
const sec=(suffix,label)=>({url:'https://www.sec.gov/Archives/edgar/data/'+suffix,label});
function comparisons(rows,t) {
  const [first,second,third]=({WMT:['2023-02-01','2024-02-01','2025-02-01'],
    V:['2023-10-01','2024-10-01','2025-10-01'],COST:['2023-09-04','2024-09-02','2025-09-01'],
    JNJ:['2023-01-02','2024-01-01','2024-12-30']})[t]||['2023-01-01','2024-01-01','2025-01-01'];
  const prior=d=>new Date(Date.parse(d)-day).toISOString().slice(0,10);
  const from=filing[t].sources.find(s=>/10-K|prospectus/.test(s.label));
  const [r1,n1,a1,l1,r0,n0]=priorYears[t].map(usd);
  const [a0,l0,r4,n4,end3,annual,interim3]=earlier[t]||[];
  const note='Consolidated profit. Net assets equal assets less liabilities, including any separately classified interests.'+
    (t==='JPM'?' Revenue is net of interest expense.':'')+
    (['CVX','XOM'].includes(t)?' Sales exclude affiliate and other income.':'')+
    (t==='XOM'?' Predecessor and successor shown for their respective dates.':'')+
    (['LLY','ABBV','WMT'].includes(t)?' Liabilities by difference after total equity and any redeemable interests.':'');
  const year0=prior(second),year1=prior(third);
  add(rows,{kind:'year',label:'FY '+year0.slice(0,4),start:first,end:year0,currency:'USD',revenue:r0,income:n0,
    assets:usd(a0),liabilities:usd(l0),equity:net(usd(a0),usd(l0)),sources:annual?[from,sec(annual,'10-K balance comparative')]:[from],
    note:annual?note:'Consolidated results. No verified balance sheet for this date.'});
  const y1={kind:'year',label:'FY '+year1.slice(0,4),start:second,end:year1,currency:'USD',revenue:r1,income:n1,
    assets:a1,liabilities:l1,equity:a1-l1,sources:[from],note};
  add(rows,y1);
  if(annual)add(rows,{...y1,kind:'quarter',label:'Q4 '+year1.slice(0,4),start:next(end3),revenue:usd(r4),income:usd(n4),
    sources:[sec(annual,'10-K'),sec(interim3,t==='JPM'?'SEC financial supplement':'Q3 10-Q')],
    note:(t==='JPM'?'Reported fourth quarter. ':'Fourth quarter reconciled to the full year less nine months. ')+note});
  const priorQuarter=prior(t==='V'||t==='COST'?second:third);
  interim[t].forEach(([end,sales,profit,assets,liabilities,doc],i)=>{
    const index=i%3;
    const start=index?next(interim[t][i-1][0]):i===0?next(priorQuarter):
      t==='WMT'?'2026-02-01':t==='JNJ'?'2025-12-29':['COST','V'].includes(t)?third:'2026-01-01';
    const fy=(t==='WMT'?2026:2025)+Math.floor(i/3);
    const label='Q'+(index+1)+' '+fy;
    const sources=[sec(doc,t==='JPM'?'SEC supplement':t==='SPCX'&&index===0?'Prospectus':'10-Q')];
    if(t==='LLY'&&i<3)sources.push(sec(interim[t][i+3][5],'10-Q comparative'));
    if(t==='WMT'&&i===0)sources.push(sec(interim[t][3][5],'10-Q comparative'));
    assert(diff(end,start)>=74&&diff(end,start)<110,label+' period length');
    add(rows,{kind:'quarter',label,start,end,currency:'USD',revenue:usd(sales),income:usd(profit),
      assets:usd(assets),liabilities:usd(liabilities),equity:net(usd(assets),usd(liabilities)),sources,
      note:assets===null?'Consolidated profit from the comparative column. No verified balance for this date.':note});
  });
}
function build(dir) {
  const result={};
  for(const t of Object.keys(anchors)){
    const rows=new Map();
    if(t==='XOM')parse(rows,'XOMold',readFacts(dir,'XOMold'));
    parse(rows,t,readFacts(dir,t));
    comparisons(rows,t);
    anchor(rows,t);
    const ordered=[...rows.values()].sort((a,b)=>b.end.localeCompare(a.end));
    const select=(kind,n)=>ordered.filter(x=>x.kind===kind).slice(0,n);
    const years=select('year',10),quarters=select('quarter',40);
    result[t]=[...years,...quarters];
    console.log(t,years.length,quarters.length,'complete',result[t].filter(r=>[r.revenue,r.income,r.assets,r.liabilities,r.equity].every(finite)).length);
  }
  return result;
}
if(require.main===module) {
  const output=build(process.argv[2]);
  fs.writeFileSync(path.join(__dirname,'../site/data/cross-asset-sec-periods.json'),JSON.stringify(output)+'\n');
}
module.exports={parse,build};
