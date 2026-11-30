(function valuationBootstrap(){
"use strict";
const root=document.getElementById("g9-valuation");if(!root)return;
const fundamentals={NVDA:{eps:9.31,price:150.49},ARM:{eps:.88,price:171.55},QCOM:{eps:12.70,price:179.27},AAPL:{eps:8.98,price:358.54}};
const palette={NVDA:"#32724f",ARM:"#7355a5",QCOM:"#2f709e",AAPL:"#a26c35"};
const valid=n=>Number.isFinite(n)&&n>0;
const format=(n,unit="")=>valid(n)?n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+unit:"N/M";
const cards=[...root.querySelectorAll("[data-g9-ticker]")].map(node=>({node,t:node.dataset.g9Ticker,input:node.querySelector("[data-g9-input]"),slider:node.querySelector("[data-g9-slider]"),manual:false,quote:fundamentals[node.dataset.g9Ticker].price,date:"2026-11-27"}));
const status=root.querySelector("#g9-price-status");
const getPrice=c=>{const n=c.input.valueAsNumber;return valid(n)?n:null;};
const getPE=c=>{const p=getPrice(c);return valid(p)?p/fundamentals[c.t].eps:null;};
const update=()=>{
const nv=cards.find(c=>c.t==="NVDA"),qc=cards.find(c=>c.t==="QCOM");
const nvPE=getPE(nv),qcPE=getPE(qc);
const chart=root.querySelector("#g9-pe-chart");
const max=Math.max(1,...cards.map(c=>getPE(c)||0));
chart.replaceChildren();
for(const c of cards){
const p=getPrice(c),eps=fundamentals[c.t].eps,pe=getPE(c),base=c.t==="NVDA"?qcPE:nvPE;
c.node.querySelector("[data-g9-pe]").textContent=format(pe,"×");
c.node.querySelector("[data-g9-ey]").textContent=valid(p)?format(eps/p*100,"%"):"N/M";
c.node.querySelector("[data-g9-parity]").textContent=valid(base)?"$"+format(eps*base):"N/M";
const adjusted=c.node.querySelector("[data-g9-adjusted]");if(adjusted)adjusted.textContent=valid(p)?format(p/(7928/1073),"×"):"N/M";
c.node.querySelector("[data-g9-mode]").textContent=!valid(p)?"Enter a positive price":c.manual?"Hypothetical scenario":"Reference close";
if(valid(p)&&valid(c.quote))c.slider.value=String(Math.max(25,Math.min(300,Math.round(p/c.quote*100))));
const row=document.createElement("div");row.className="g9-barrow";
const name=document.createElement("span");name.textContent=c.t;
const track=document.createElement("div");track.className="g9-track";
const fill=document.createElement("span");fill.style.width=(valid(pe)?pe/max*100:0)+"%";fill.style.background=palette[c.t];track.append(fill);
const value=document.createElement("b");value.textContent=format(pe,"×");row.append(name,track,value);chart.append(row);
}
};
const displayQuote=(c,forceReset=false)=>{
let quote=window.MarketPrices?.rawQuote(c.t);const resolved=window.MarketPrices?.resolve(c.t);
let fresh=valid(quote?.close)&&/^\d{4}-\d{2}-\d{2}$/.test(quote?.date||"")&&resolved?.currency==="USD"&&quote.date>="2026-11-27";
if(fresh){c.quote=quote.close;c.date=quote.date;}else{c.quote=fundamentals[c.t].price;c.date="2026-11-27";}
let age=(Date.now()-Date.parse(c.date+"T23:59:59Z"))/864e5;
c.node.querySelector("[data-g9-quote]").textContent=(fresh?"Daily close":"Archived report close")+" · $"+format(c.quote)+" · "+c.date+(age>4?" · stale":"");
const a=c.node.querySelector("[data-g9-source]");if(fresh&&quote.sourceUrl&&/^https:\/\//.test(quote.sourceUrl))a.href=quote.sourceUrl;
if(forceReset||!c.manual){c.input.value=c.quote.toFixed(2);c.manual=false;}
return fresh;
};
const load=async(force=false)=>{
status.textContent="Checking the validated daily-close feed…";
try{await window.MarketPrices?.refresh(force);}catch{}
const count=cards.map(c=>displayQuote(c)).filter(Boolean).length;
status.textContent=count===cards.length?"Four validated dated daily closes loaded. Prices are not real-time; trailing EPS remains the dated 30 November research basis.":"Latest validated closes available for "+count+" of 4 issuers; the remainder use the archived 27 November close. Not real-time. Trailing EPS is the dated research basis.";
update();
};
for(const c of cards){
c.input.addEventListener("input",()=>{c.manual=true;update();});
c.slider.addEventListener("input",()=>{c.manual=true;c.input.value=(c.quote*Number(c.slider.value)/100).toFixed(2);update();});
}
root.querySelector("#g9-refresh").addEventListener("click",()=>load(true));
root.querySelector("#g9-reset").addEventListener("click",()=>{cards.forEach(c=>displayQuote(c,true));update();});
document.addEventListener("market-prices-updated",()=>{cards.forEach(c=>displayQuote(c));update();});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)load();});
window.setInterval(()=>{if(!document.hidden)load();},300000);
update();load(true);
})();
