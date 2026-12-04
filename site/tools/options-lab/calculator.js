/* Options Lab math. Rates and volatility in UI percentage units; ACT/365.
   CRR implementation adapted from the existing Options Lab workbook.
   No market-data requests, account access or order execution. */
(function(root){
'use strict';
const DAY=86400000;
const defaults=Object.freeze({symbol:'SPY',spot:755.72,asof:'2026-11-01',expiry:'2027-01-15',strike:700,premium:7.5,qty:1,mult:100,side:-1,type:'put',iv:20,rate:4,q:1,entryFee:0,exitFee:0,style:'american',steps:120});
function dateMs(x){if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x))return NaN;const n=Date.parse(x+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===x?n:NaN;}
const days=(a,b)=>(dateMs(b)-dateMs(a))/DAY;
function validate(s){const e=[];if(!s||typeof s!=='object')return['Missing scenario.'];
for(const k of ['spot','strike','premium','qty','mult','side','iv','rate','q','entryFee','exitFee','steps'])if(typeof s[k]!=='number'||!Number.isFinite(s[k]))e.push(k+' must be a finite number.');
if(typeof s.symbol!=='string'||! /^[A-Za-z0-9.^/-]{1,20}$/.test(s.symbol))e.push('Symbol must be 1–20 letters, digits or . ^ / - .');
if(!(s.spot>0&&s.spot<=1e8&&s.strike>0&&s.strike<=1e8))e.push('Spot and strike must be positive and at most 100 million.');
if(s.side===-1&&s.type==='put'&&s.premium>s.strike)e.push('Short-put entry premium exceeds strike: verify the quote and units before using this collateral-risk calculator.');
if(!(s.premium>=0&&s.premium<=1e8))e.push('Premium must be nonnegative and at most 100 million.');
if(!Number.isInteger(s.qty)||s.qty<1||s.qty>500)e.push('Contracts must be an integer from 1 to 500.');
if(!Number.isInteger(s.mult)||s.mult<1||s.mult>100000)e.push('Multiplier must be a positive integer, at most 100,000.');
if(![-1,1].includes(s.side)||!['put','call'].includes(s.type))e.push('Choose buy/write and call/put.');
if(!(s.iv>=0&&s.iv<=250))e.push('IV must be 0–250%.');
if(!(s.rate>=-20&&s.rate<=100&&s.q>=0&&s.q<=100))e.push('Rate must be −20–100%; dividend yield 0–100%.');
if(!(s.entryFee>=0&&s.exitFee>=0&&s.entryFee<=1e9&&s.exitFee<=1e9))e.push('Total dollar fees must be nonnegative.');
if(!['american','european'].includes(s.style)||![60,120,240,480].includes(s.steps))e.push('Choose a supported pricing model and tree resolution.');
const d=days(s.asof,s.expiry);if(!Number.isFinite(d)||d<0||d>7305)e.push('Use valid dates, with expiry on/after valuation and within 20 years.');return e;}
function tree(S,K,T,r,q,sigma,type='put',american=true,N=120){
if(![S,K,T,r,q,sigma,N].every(Number.isFinite)||S<0||K<=0||T<0||sigma<0||!Number.isInteger(N)||N<1||N>2000||!['call','put'].includes(type))throw Error('Invalid pricing domain.');
const payoff=x=>Math.max(type==='call'?x-K:K-x,0);if(T<=1e-10)return payoff(S);
if(S===0)return type==='call'?0:(american?Math.max(K,K*Math.exp(-r*T)):K*Math.exp(-r*T));
let dt=T/N;
if(sigma<1e-7){let best=payoff(S*Math.exp((r-q)*T))*Math.exp(-r*T);if(american)for(let i=0;i<=N;i++)best=Math.max(best,Math.exp(-r*i*dt)*payoff(S*Math.exp((r-q)*i*dt)));return best;}
let u=Math.exp(sigma*Math.sqrt(dt)),d=1/u,p=(Math.exp((r-q)*dt)-d)/(u-d),disc=Math.exp(-r*dt);
if(p<0||p>1){const needed=Math.ceil(T*Math.pow((r-q)/sigma,2))+1;if(needed<=2000&&needed>N)return tree(S,K,T,r,q,sigma,type,american,needed);throw Error('IV too low for stable tree at this rate/yield. Use 0% deterministic mode or revise assumptions.');}
const a=new Float64Array(N+1);let v=S*Math.pow(d,N),ratio=u*u;
for(let j=0;j<=N;j++,v*=ratio)a[j]=payoff(v);
for(let i=N-1;i>=0;i--){v=S*Math.pow(d,i);for(let j=0;j<=i;j++,v*=ratio){const cont=disc*(p*a[j+1]+(1-p)*a[j]);a[j]=american?Math.max(cont,payoff(v)):cont;}}
if(!Number.isFinite(a[0]))throw Error('Pricing overflow. Reduce the scenario horizon or inputs.');return a[0];}
function price(s,S=s.spot,date=s.asof,ivShift=0){const errors=validate(s);if(errors.length)throw Error(errors.join(' '));const dt=days(date,s.expiry);if(!Number.isFinite(dt)||date<s.asof||date>s.expiry)throw Error('Scenario date must be between valuation and expiry.');if(!Number.isFinite(S)||S<0||S>1e8)throw Error('Scenario spot must be nonnegative.');const vol=s.iv+ivShift;if(!Number.isFinite(vol)||vol<0||vol>250)throw Error('Scenario IV must be 0–250%.');return tree(S,s.strike,dt/365,s.rate/100,s.q/100,vol/100,s.type,s.style==='american',s.steps);}
function pnl(s,S=s.spot,date=s.asof,ivShift=0){return (s.side*s.qty*s.mult*(price(s,S,date,ivShift)-s.premium)-s.entryFee-s.exitFee)||0;}
function stats(s){const errors=validate(s);if(errors.length)throw Error(errors.join(' '));const units=s.qty*s.mult,fees=s.entryFee+s.exitFee,cash=s.strike*units,credit=-s.side*s.premium*units,netPremium=s.premium*units;
let maxProfit,maxLoss,breakeven;if(s.type==='put'){maxProfit=s.side===-1?netPremium-fees:cash-netPremium-fees;maxLoss=s.side===-1?cash-netPremium+fees:netPremium+fees;breakeven=s.strike-s.premium+(s.side===-1?fees:-fees)/units;}else{maxProfit=s.side===-1?netPremium-fees:Infinity;maxLoss=s.side===-1?Infinity:netPremium+fees;breakeven=s.strike+s.premium+(s.side===-1?-fees:fees)/units;}
maxLoss=Math.max(0,maxLoss);if(breakeven<0||(s.side===-1&&netPremium<fees))breakeven=null;const d=days(s.asof,s.expiry),roiCash=maxProfit/cash,roiRisk=maxLoss>0?maxProfit/maxLoss:null;
return{cash,credit,entryCashflow:credit-s.entryFee,fees,maxProfit,maxLoss,breakeven,days:d,roiCash,roiRisk,annualCash:d>0?roiCash*365/d:null,annualRisk:d>0&&roiRisk!==null?roiRisk*365/d:null,units};}
function greeks(s){const value=price(s),T=days(s.asof,s.expiry)/365,units=s.side*s.qty*s.mult;if(!T)return{price:value,delta:null,gamma:null,theta:null,vega:null,thetaPerShare:null,note:'Expiry Greeks are undefined at the strike; no remaining time decay.'};const h=Math.max(.01,s.spot*.005),lo=Math.max(0,s.spot-h),hi=s.spot+h;const f=x=>price(s,x);const delta=(f(hi)-f(lo))/(hi-lo);const gamma=lo===s.spot-h?(f(hi)-2*value+f(lo))/(h*h):null;const later=tree(s.spot,s.strike,Math.max(0,T-1/365),s.rate/100,s.q/100,s.iv/100,s.type,s.style==='american',s.steps);const thetaPerShare=later-value;const vh=Math.min(1,250-s.iv),vl=Math.min(1,s.iv);const vega=vh+vl>0?(price(s,s.spot,s.asof,vh)-price(s,s.spot,s.asof,-vl))/(vh+vl):0;return{price:value,delta:delta*units,gamma:gamma===null?null:gamma*units,theta:thetaPerShare*units,vega:vega*units,thetaPerShare,deltaPerShare:delta,thetaPremiumPct:s.premium>0?thetaPerShare*100/s.premium:null};}
function encode(s){const e=validate(s);if(e.length)throw Error(e.join(' '));const clean={};for(const k of Object.keys(defaults))clean[k]=s[k];return new URLSearchParams({scenario:JSON.stringify(clean)}).toString();}
function decode(query){const p=new URLSearchParams(query.startsWith('?')?query.slice(1):query);if([...p.keys()].some(k=>p.getAll(k).length!==1))throw Error('Duplicate query parameters are not supported.');let s={...defaults};if(p.has('scenario')){if(p.get('scenario').length>10000)throw Error('Scenario link too large.');const x=JSON.parse(p.get('scenario'));if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Invalid scenario link.');for(const k of Object.keys(defaults)){if(!Object.hasOwn(x,k))throw Error('Scenario link is missing '+k);s[k]=x[k];}}else if(p.has('symbol')){for(const k of ['leg1_dir','leg1_qty','leg1_exp','leg1_typ','leg1_strike'])if(!p.has(k)||!p.get(k).trim())throw Error('OPC link is missing '+k);if([...p.keys()].some(k=>/^leg(?!1_)[0-9]+_/.test(k)))throw Error('Multi-leg links must be opened in the portfolio workbook; this calculator accepts one leg.');s.symbol=p.get('symbol');const map={provr:'spot',leg1_qty:'qty',leg1_strike:'strike',leg1_optovr:'premium'};for(const [k,v] of Object.entries(map))if(p.has(k)){if(p.get(k).trim()==='')throw Error('Empty numeric parameter.');s[v]=Number(p.get(k));}if(p.has('leg1_dir')){if(!['buy','write'].includes(p.get('leg1_dir')))throw Error('Invalid direction.');s.side=p.get('leg1_dir')==='buy'?1:-1;}if(p.has('leg1_typ')){if(!['c','p'].includes(p.get('leg1_typ')))throw Error('Invalid option type.');s.type=p.get('leg1_typ')==='c'?'call':'put';}if(p.has('leg1_exp')){const d=p.get('leg1_exp');if(!/^\d{6}$/.test(d))throw Error('Expiry must use YYMMDD.');s.expiry='20'+d.slice(0,2)+'-'+d.slice(2,4)+'-'+d.slice(4,6);}s._manualReview=true;}else if([...p.keys()].length){throw Error('Unrecognized trade link.');}const errors=validate(s);if(errors.length)throw Error(errors.join(' '));return s;}
function opcLink(s){const e=validate(s);if(e.length)throw Error(e.join(' '));if(s.mult!==100)throw Error('OPC link does not encode a nonstandard contract multiplier.');const p=new URLSearchParams({symbol:s.symbol,provr:String(s.spot),leg1_dir:s.side===-1?'write':'buy',leg1_qty:String(s.qty),leg1_exp:s.expiry.slice(2).replaceAll('-',''),leg1_typ:s.type==='put'?'p':'c',leg1_strike:String(s.strike),leg1_optovr:String(s.premium)});return'https://www.optionsprofitcalculator.com/calculator.html?'+p;}
const api={defaults,validate,dateMs,days,tree,price,pnl,stats,greeks,encode,decode,opcLink};root.OptionsMath=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
