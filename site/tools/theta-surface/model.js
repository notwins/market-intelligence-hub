export const focus = {
  TLT: ['iShares 20+ Year Treasury Bond ETF', 88.46, .16, .042],
  SPY: ['SPDR S&P 500 ETF Trust', 689.24, .19, .012],
  QQQ: ['Invesco QQQ Trust', 618.72, .24, .006],
  NVDA: ['NVIDIA', 181.57, .46, .001],
};

export const stocks = [
  ['AAPL','Apple',253],['NVDA','NVIDIA',182],['GOOGL','Alphabet',302],['MSFT','Microsoft',481],
  ['AMZN','Amazon',231],['SPCX','SpaceX',138],['TSLA','Tesla',428],['META','Meta Platforms',644],
  ['AVGO','Broadcom',373],['LLY','Eli Lilly',1069],['WMT','Walmart',112],['JPM','JPMorgan Chase',306],
  ['MU','Micron Technology',245],['V','Visa',348],['AMD','Advanced Micro Devices',217],
  ['XOM','ExxonMobil',116],['JNJ','Johnson & Johnson',182],['MA','Mastercard',550],['ABBV','AbbVie',221],
  ['COST','Costco',950],['PLTR','Palantir',169],['CVX','Chevron',154],['KO','Coca-Cola',71],['CSCO','Cisco',77],
  ['PG','Procter & Gamble',151],['HD','Home Depot',358],['GE','GE Aerospace',301],
  ['MRK','Merck',91],['ORCL','Oracle',218],['BAC','Bank of America',51],
];

export const names = Object.fromEntries(stocks.map(([ticker, name]) => [ticker, name]));
for (const [ticker, [name]] of Object.entries(focus)) names[ticker] = name;
export const day = 86400000;
export const cash = (n, decimals = 2) => Number.isFinite(n) ? '$' + n.toLocaleString('en-US', {minimumFractionDigits:decimals,maximumFractionDigits:decimals}) : '—';
export const strikeLabel = n => Number(n).toLocaleString('en-US', {maximumFractionDigits:3, useGrouping:false});
export const dateLabel = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
export const remainingDays = (expiration, now) => Math.max(0, (Date.parse(expiration + 'T20:00:00Z') - now) / day);

function normal(x) {
  if (x < 0) return 1 - normal(-x);
  const t = 1 / (1 + .2316419 * x);
  const series = t * (.319381530 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))));
  return 1 - .3989422804014327 * Math.exp(-x*x/2) * series;
}

export function theoretical(spot, strike, dte, iv, side, yieldRate = 0) {
  if (dte <= 0) return Math.max(0, side === 'call' ? spot - strike : strike - spot);
  const t = dte / 365;
  const drift = .04 - yieldRate;
  const v = Math.max(.00001, iv * Math.sqrt(t));
  const d1 = (Math.log(spot / strike) + (drift + .5*iv*iv)*t) / v;
  const d2 = d1 - v;
  const s = spot * Math.exp(-yieldRate*t);
  const k = strike * Math.exp(-.04*t);
  return Math.max(0, side === 'call' ? s*normal(d1) - k*normal(d2) : k*normal(-d2) - s*normal(-d1));
}

export function implied(spot, strike, dte, mid, side, yieldRate) {
  if (!Number.isFinite(mid) || mid <= 0 || dte <= 0) return null;
  let low = .001;
  let high = 5;
  if (mid < theoretical(spot,strike,dte,low,side,yieldRate) || mid > theoretical(spot,strike,dte,high,side,yieldRate)) return null;
  for (let i=0; i<31; i++) {
    const guess = (low + high) / 2;
    if (theoretical(spot,strike,dte,guess,side,yieldRate) < mid) low = guess;
    else high = guess;
  }
  return (low + high) / 2;
}

export function hydrate(result) {
  const now = Date.parse(result.asOf);
  if (!Number.isFinite(now) || !(result.spot > 0)) throw new Error('The chain requires a positive share price and a valid snapshot time.');
  const yieldRate = focus[result.ticker]?.[3] ?? 0;
  const seen = new Set();
  const contracts = [];
  for (const row of result.contracts) {
    const id = [row.side,row.expiration,row.strike].join(':');
    if (seen.has(id)) continue;
    seen.add(id);
    const days = row.expiresAt ? Math.max(0,(Date.parse(row.expiresAt)-now)/day) : remainingDays(row.expiration, now);
    if (!Number.isFinite(days) || days <= 0) continue;
    const mid = row.bid >= 0 && row.ask >= row.bid && row.bid != null && row.ask != null ? (row.bid + row.ask)/2 : null;
    const iv = row.iv > 0 ? row.iv : implied(result.spot,row.strike,days,mid,row.side,yieldRate);
    const theta = iv == null ? null : theoretical(result.spot,row.strike,Math.max(0,days-1),iv,row.side,yieldRate) - theoretical(result.spot,row.strike,days,iv,row.side,yieldRate);
    contracts.push({...row, id, days, mid, iv, theta});
  }
  if (!contracts.length) throw new Error('No unexpired options were found for this snapshot.');
  return {...result, contracts};
}

function stepSize(spot) {
  if (spot < 50) return .5;
  if (spot < 125) return 1;
  if (spot < 260) return 2.5;
  if (spot < 750) return 5;
  return 10;
}
const cents = x => Math.round(x * 100) / 100;

export function demo(ticker) {
  const equity = stocks.find(row => row[0] === ticker);
  const stock = focus[ticker] ?? (equity && [equity[1],equity[2],.28,0]);
  if (!stock) throw new Error('Choose a watchlist or top-30 ticker for the simulated chain. Import a CSV for other symbols.');
  const [,spot,vol,yieldRate] = stock;
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0,10);
  const step = stepSize(spot);
  const center = Math.round(spot/step)*step;
  const contracts = [];
  for (const offset of [7,14,21,30,45,60,90,120]) {
    const expiration = new Date(Date.parse(today) + offset*day).toISOString().slice(0,10);
    const days = remainingDays(expiration,now);
    for (let i=-8; i<=8; i++) {
      const strike = center + i*step;
      for (const side of ['call','put']) {
        const m = (strike-spot)/spot;
        const iv = vol * (1.01 - .65*m + 2*m*m + .055*Math.exp(-days/40));
        const p = theoretical(spot,strike,days,iv,side,yieldRate);
        const width = Math.max(.025, p * .015 + .018*Math.abs(i));
        contracts.push({side,expiration,strike,iv,bid:cents(Math.max(0,p-width/2)),ask:cents(p+width/2)});
      }
    }
  }
  return hydrate({ticker,spot,asOf:new Date(now).toISOString(),contracts,source:'demo'});
}

export function decayValue(row, units) {
  if (!Number.isFinite(row.theta)) return null;
  if (units === 'percent') return row.mid > 0 ? -row.theta / row.mid * 100 : null;
  return -row.theta;
}

export function steepening(rows, axis, units) {
  const values = rows.map(row => decayValue(row,units));
  if (rows.length < 3) return [];
  const peak = values.reduce((best,value,i) => value != null && (best < 0 || value > values[best]) ? i : best,-1);
  if (peak < 0 || values[peak] <= 0) return [];
  const indexes = rows.map((_,i) => i);
  const paths = axis === 'expiries' ? [indexes.reverse()] : [indexes.slice(0,peak+1),indexes.slice(peak).reverse()];
  const coord = axis === 'expiries' ? row => row.days : row => row.strike;
  const floor = Math.max(units === 'percent' ? .1 : .005,values[peak] * .06);
  const zones = [];
  for (const path of paths) {
    const steps = path.slice(1).map((b,i) => {
      const a = path[i], distance = Math.abs(coord(rows[b])-coord(rows[a]));
      if (values[a] == null || values[b] == null || !(distance > 0)) return null;
      return {a,b,slope:(values[b]-values[a])/distance,rise:values[b]-values[a]};
    });
    const strongest = Math.max(0,...steps.filter(step => step && step.rise >= floor).map(step => step.slope));
    if (!strongest) continue;
    const first = steps.findIndex(step => step && step.rise >= floor && step.slope >= strongest*.60);
    if (first < 0) continue;
    const start = first > 0 && steps[first-1] ? steps[first-1].a : steps[first].a;
    const end = steps[first].b;
    const indexesInZone = [Math.min(start,end),Math.max(start,end)];
    const overlaps = zones.find(range => range[0] <= indexesInZone[1] && range[1] >= indexesInZone[0]);
    if (overlaps) {
      overlaps[0] = Math.min(overlaps[0],indexesInZone[0]);
      overlaps[1] = Math.max(overlaps[1],indexesInZone[1]);
    } else zones.push(indexesInZone);
  }
  return zones.sort((a,b) => a[0]-b[0]);
}

export const csvTemplate = 'ticker,spot,as_of,expiration,strike,type,bid,ask,iv\nSPY,689.24,2026-12-02T15:30:00Z,2026-12-18,685,call,8.40,8.60,0.19\nSPY,689.24,2026-12-02T15:30:00Z,2026-12-18,690,call,6.10,6.30,0.20\nSPY,689.24,2026-12-02T15:30:00Z,2026-12-18,695,call,4.20,4.40,0.21\n';
export function readCSV(text) {
  const lines = text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(line=>line.trim());
  const split = line => line.split(',').map(s => s.trim().replace(/^"([^"]*)"$/,'$1'));
  if (lines.length < 2) throw new Error('The CSV needs a header and at least one contract.');
  const header = split(lines.shift()).map(s=>s.toLowerCase());
  const required = ['ticker','spot','as_of','expiration','strike','type','bid','ask'];
  if (!required.every(key=>header.includes(key))) throw new Error('Use the template columns: '+required.join(', ')+'.');
  if (lines.length > 5000) throw new Error('Import up to 5,000 contracts at once.');
  const entries = lines.map(line => Object.fromEntries(split(line).map((value,i)=>[header[i],value])));
  const first = entries[0];
  const ticker = first.ticker?.toUpperCase();
  const spot = Number(first.spot);
  const time = Date.parse(first.as_of);
  if (!/^[A-Z][A-Z0-9.\-]{0,11}$/.test(ticker ?? '') || !Number.isFinite(time) || !(spot > 0)) throw new Error('Provide a valid ticker, share price and as_of timestamp.');
  const contracts = entries.map((row,i) => {
    const side = {call:'call',put:'put',c:'call',p:'put'}[row.type?.toLowerCase()];
    const strike = Number(row.strike), bid = Number(row.bid), ask = Number(row.ask);
    const exp = row.expiration ?? '';
    const expirationMs = Date.parse(exp+'T00:00:00Z');
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(exp) && Number.isFinite(expirationMs) && new Date(expirationMs).toISOString().slice(0,10) === exp;
    if (row.ticker?.toUpperCase() !== ticker || Number(row.spot) !== spot || Date.parse(row.as_of) !== time ||
        !side || !validDate || !(strike > 0) || !row.bid || !row.ask || !Number.isFinite(bid) || !Number.isFinite(ask) || bid < 0 || ask < bid ||
        (row.iv && !(Number(row.iv)>0 && Number(row.iv)<=5))) {
      throw new Error('Check CSV row '+(i+2)+'. Use one ticker, share price and timestamp per file. IV is optional and uses decimals such as 0.20.');
    }
    return {side,expiration:exp,strike,bid,ask,iv:row.iv ? Number(row.iv) : null};
  });
  return hydrate({ticker,spot,asOf:new Date(time).toISOString(),contracts,source:'imported'});
}
