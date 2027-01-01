/* The dated issuer reports and simulators retain their own cutoffs. This view reads exact registered sessions. */
function mountListingSessions(){
  'use strict';
  const D=window.MarketData, P=window.MarketPrices;
  const tickers={aapl:['AAPL'],amzn:['AMZN'],alphabet:['GOOGL','GOOG'],tsmc:['TSM'],baba:['BABA']}[document.body.dataset.sharePage];
  const market=document.querySelector('section#market');
  if(!market||!D||!P||!tickers||market.querySelector('.listing-sessions'))return;
  const panel=document.createElement('details'), title=document.createElement('summary');
  panel.className='listing-sessions';
  title.textContent=tickers.join(' / ')+' · Daily USD closes';
  panel.append(title);
  const host=market.firstElementChild?.matches('.shell,.amzn-shell,.ah-shell,.nv-shell')?market.firstElementChild:market;
  host.firstElementChild.after(panel);
  const controls=document.createElement('div'), display=document.createElement('output'), select=document.createElement('select'), dates=document.createElement('select');
  const note=document.createElement('small'), link=document.createElement('a');
  select.setAttribute('aria-label','USD listing');dates.setAttribute('aria-label','Closing session');
  tickers.forEach(t=>select.add(new Option(t,t)));
  controls.append(select,dates,display,link);panel.append(controls,note);
  let rev=0,loaded=false;
  async function show(){
    const ticker=select.value,turn=++rev;
    const query={ticker,currency:'USD',exchange:['TSM','BABA'].includes(ticker)?'NYSE':'NasdaqGS',basis:'source_close_not_total_return'};
    dates.replaceChildren();note.textContent='';display.textContent='Checking daily closes…';link.hidden=true;
    try{
      const obs=await P.series(ticker,{allowSaved:true});
      if(turn!==rev)return;
      if(!D.listing([obs.item],query)||!obs.daily.length)throw Error('No matching daily series');
      const data=new Map(obs.daily);
      const options=document.createDocumentFragment();
      for(const [date] of [...obs.daily].reverse())options.append(new Option(date,date));
      dates.append(options);
      function render(){
        const v=data.get(dates.value);
        display.textContent=Number.isFinite(v)?'USD '+v.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:v>=10?2:4}):'Unavailable';
        display.title=String(v??'Unmatched session');
      }
      dates.onchange=render;render();loaded=true;
      link.href=P.sourceUrl(obs.item.history_url);link.textContent='Source ↗';link.target='_blank';link.rel='noreferrer';link.hidden=!P.sourceUrl(obs.item.history_url);
      note.textContent=[query.exchange,obs.daily.length.toLocaleString('en-SG')+' sessions',obs.saved?'Retained history':P.quoteStatus(obs.quote),'Issuer charts and simulations keep their original dates.'].join(' · ');
    }catch{
      if(turn===rev){display.textContent='Daily history unavailable. Reopen to retry.';loaded=false;}
    }
  }
  select.onchange=show;
  panel.ontoggle=()=>{if(panel.open&&!loaded)show();};
}
// TSMC restores section HTML on activation and whenever a local reference is cleared.
document.addEventListener('DOMContentLoaded',mountListingSessions,{once:true});
document.addEventListener('history-sections-ready',mountListingSessions);
