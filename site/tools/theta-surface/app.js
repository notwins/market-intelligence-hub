import {cash, dateLabel, strikeLabel, names, stocks, demo, steepening, decayValue, readCSV, csvTemplate} from './model.js';
import {Surface} from './surface.js';

const $ = id => document.getElementById(id);
const plot = new Surface($('surface-canvas'), $('surface-tip'), row => choose(row));
const state = {data:null, source:'demo', side:'call', axis:'strikes', units:'dollars', field:'mid', expiration:null, strike:null};
let lastImport;
const dateShort = iso => dateLabel(iso).replace(/, \d{4}$/,'');
const tickerPattern = /^[A-Z][A-Z0-9.\-]{0,11}$/;
const options = (values, label, selected) => values.map(value => new Option(label(value),value,false,String(value)===String(selected)));
const byStrike = (a,b) => a.strike-b.strike;
const byExpiry = (a,b) => a.expiration.localeCompare(b.expiration);
$('large-caps').append(...stocks.map(([symbol,name],i)=>new Option((i+1)+'. '+symbol+' · '+name,symbol)));
$('universe').append(...Object.keys(names).map(symbol=>new Option(symbol)));

function setPressed(id,value,key='value') {
  $(id).querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset[key]===value)));
}

function notice(message='') {
  $('notice').textContent=message;
  $('notice').hidden=!message;
}

function dateTimeLabel(iso) {
  return new Date(iso).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET';
}

function rowsForSide() {
  return state.data.contracts.filter(row=>row.side===state.side);
}

function choose(row) {
  state.expiration=row.expiration;
  state.strike=row.strike;
  render();
}

function applyData(data) {
  state.data=data;
  state.source=data.source;
  if (!data.contracts.some(row=>row.side===state.side)) state.side=data.contracts[0].side;
  const defaultDate = rowsForSide().reduce((best,row)=>Math.abs(row.days-30)<Math.abs(best.days-30)?row:best);
  state.expiration=defaultDate.expiration;
  state.strike=null;
  $('ticker').value=data.ticker;
  $('quote-symbol').textContent=data.ticker;
  $('quote-name').textContent=names[data.ticker] ?? '';
  $('spot').textContent=cash(data.spot);
  $('chain-time').textContent=data.source==='demo'?'Simulated share price':'Snapshot · '+dateTimeLabel(data.asOf);
  const badge=$('source-badge');
  badge.textContent={demo:'Simulated data',imported:'Imported data'}[data.source];
  badge.className='status '+data.source;
  setPressed('watchlist',data.ticker,'ticker');
  render();
}

function load(symbol, source = state.source) {
  const ticker = symbol.trim().toUpperCase();
  if (!tickerPattern.test(ticker)) {
    notice('Enter a U.S. ticker such as SPY or NVDA.');
    return;
  }
  notice();
  try {
    if (source === 'imported' && lastImport?.ticker !== ticker) {
      throw new Error('This imported snapshot covers ' + lastImport.ticker + '. Import another CSV or use a simulated chain.');
    }
    applyData(source === 'imported' ? lastImport : demo(ticker));
  } catch (error) {
    notice(error.message + ' The displayed chain is unchanged.');
  }
}

function render() {
  const rows=rowsForSide();
  const expiries=[...new Set(rows.map(row=>row.expiration))].sort();
  const strikes=[...new Set(rows.map(row=>row.strike))].sort((a,b)=>a-b);
  if (!expiries.includes(state.expiration)) state.expiration=expiries[0];
  let chain=rows.filter(row=>row.expiration===state.expiration).sort(byStrike);
  if (state.axis==='strikes' && !chain.some(row=>row.strike===state.strike)) {
    state.strike=chain.reduce((best,row)=>Math.abs(row.strike-state.data.spot)<Math.abs(best.strike-state.data.spot)?row:best).strike;
  }
  if (state.axis==='expiries' && !strikes.includes(state.strike)) {
    state.strike=strikes.reduce((best,value)=>Math.abs(value-state.data.spot)<Math.abs(best-state.data.spot)?value:best);
  }
  if (state.axis==='expiries' && !chain.some(row=>row.strike===state.strike)) {
    state.expiration=rows.filter(row=>row.strike===state.strike).sort(byExpiry)[0].expiration;
    chain=rows.filter(row=>row.expiration===state.expiration).sort(byStrike);
  }
  $('expiry-count').textContent=expiries.length;
  $('side').querySelectorAll('button').forEach(button=>{button.disabled=!state.data.contracts.some(row=>row.side===button.dataset.value);});
  setPressed('side',state.side);
  setPressed('comparison',state.axis);
  $('chain-expiry').replaceChildren(...options(expiries,dateLabel,state.expiration));
  $('slice-label').textContent=state.axis==='strikes'?'Expiry':'Strike';
  $('slice').replaceChildren(...(state.axis==='strikes'?options(expiries,dateLabel,state.expiration):options(strikes,v=>cash(v),state.strike)));
  const selected=chain.find(row=>row.strike===state.strike);
  const surfaceRows=rows.length>520 ? rows.filter(row=>Math.abs(row.strike/state.data.spot-1)<=.23) : rows;
  plot.set(surfaceRows,state.field,selected?.id);
  const slice=state.axis==='strikes'?chain:rows.filter(row=>row.strike===state.strike).sort(byExpiry);
  const zones=decayChart(slice,selected?.id);
  renderTable(chain,selected?.id,new Set(slice.filter((_,i)=>inZone(zones,i)).map(r=>r.id)));
}

const inZone=(zones,i)=>zones.some(([a,b])=>i>=a&&i<=b);
function formatDecay(value) {
  if (value==null) return '—';
  return (value<0?'−':'')+(state.units==='percent' ? Math.abs(value).toFixed(Math.abs(value)<1?2:1)+'%' : cash(Math.abs(value),Math.abs(value)<.01?3:2));
}

function decayChart(rows,selected) {
  const chart=$('decay-chart');
  chart.replaceChildren();
  const zones=steepening(rows,state.axis,state.units);
  const values=rows.map(row=>decayValue(row,state.units));
  const finite=values.filter(Number.isFinite);
  const acrossStrike=state.axis==='strikes';
  if (!finite.length) {
    const empty=document.createElement('p');
    empty.className='chart-empty';
    empty.textContent='No usable theta estimates for this slice.';
    chart.append(empty);
  } else {
    const top=Math.max(.001,...finite);
    const unit=10**Math.floor(Math.log10(top));
    const upper=Math.ceil(top/unit)*unit;
    const bottom=Math.min(0,...finite);
    const lower=bottom<0?Math.floor(bottom/(10**Math.floor(Math.log10(-bottom))))*(10**Math.floor(Math.log10(-bottom))):0;
    const span=upper-lower;
    const y=n=>100*(n-lower)/span;
    const scale=document.createElement('div');
    scale.className='bar-scale';
    scale.setAttribute('aria-hidden','true');
    for (const tick of [upper,(upper+lower)/2,lower]) {
      const span=document.createElement('span');
      span.textContent=state.units==='percent' ? Number(tick.toFixed(1))+'%' : Number(tick.toFixed(3));
      scale.append(span);
    }
    const area=document.createElement('div');
    area.className='bar-area';
    const stride=Math.max(1,Math.ceil(rows.length/(acrossStrike?7:8)));
    rows.forEach((row,i)=>{
      const b=document.createElement('button');
      b.type='button';
      b.className='bar-button'+(inZone(zones,i)?' highlight':'');
      b.setAttribute('aria-pressed',String(row.id===selected));
      const name=acrossStrike?'$'+strikeLabel(row.strike)+' strike':dateLabel(row.expiration);
      b.title=name+' · '+formatDecay(values[i])+' estimated daily decay'+(inZone(zones,i)?' · steepening zone':'');
      b.setAttribute('aria-label',b.title);
      const mark=document.createElement('i');
      mark.className='bar-mark';
      if (values[i]!=null) {
        mark.style.bottom=Math.min(y(values[i]),y(0))+'%';
        mark.style.height=Math.abs(y(values[i])-y(0))+'%';
        b.append(mark);
      }
      if (i%stride===0 || i===rows.length-1 && (i-1)%stride!==0) {
        const label=document.createElement('span');
        label.className='bar-label';
        label.textContent=acrossStrike?strikeLabel(row.strike):Math.ceil(row.days)+'d';
        b.append(label);
      }
      b.addEventListener('click',()=>choose(row));
      area.append(b);
    });
    if (lower<0) {
      const zero=document.createElement('div');
      zero.style.cssText='position:absolute;left:0;right:0;pointer-events:none;border-top:1px dashed #94a9bd;bottom:'+y(0)+'%';
      area.append(zero);
    }
    chart.append(scale,area);
  }
  $('zone-value').textContent=zones.length ? zones.map(([a,b])=>acrossStrike?cash(rows[a].strike)+'–'+cash(rows[b].strike):Math.ceil(rows[a].days)+'–'+Math.ceil(rows[b].days)+' DTE').join(' / ') : 'No clear steepening';
  $('zone-description').textContent=zones.length
    ? (acrossStrike?'Adjacent strikes where daily decay begins to rise faster.':'Expiries where daily decay begins to accelerate as expiration gets closer.')
    : 'The available contracts show no meaningful rise under this rule.';
  return zones;
}

function renderTable(chain,selected,zone) {
  $('chain-caption').textContent=(state.side==='call'?'Calls':'Puts')+' · '+dateLabel(state.expiration)+' · Prices per share';
  const rows=chain.map(row=>{
    const tr=document.createElement('tr');
    if (row.id===selected) tr.classList.add('selected');
    if (zone.has(row.id)) tr.classList.add('in-zone');
    const strike=document.createElement('td');
    const button=document.createElement('button');
    button.type='button';button.className='strike-button';button.textContent=cash(row.strike);
    button.setAttribute('aria-pressed',String(row.id===selected));
    if (zone.has(row.id)) button.setAttribute('aria-label',cash(row.strike)+' strike, steepening zone');
    button.addEventListener('click',()=>choose(row));
    strike.append(button);tr.append(strike);
    const theta=row.theta==null?'—':(row.theta<0?'−':row.theta>0?'+':'')+cash(Math.abs(row.theta),3);
    for (const value of [cash(row.bid),cash(row.ask),cash(row.mid),cash(row.mid==null?null:row.ask-row.bid),row.iv==null?'—':(row.iv*100).toFixed(1)+'%',theta]) {
      const cell=document.createElement('td');cell.textContent=value;tr.append(cell);
    }
    return tr;
  });
  $('chain-body').replaceChildren(...rows);
}

$('ticker-form').addEventListener('submit',event=>{event.preventDefault();load($('ticker').value);});
$('watchlist').addEventListener('click',event=>{const button=event.target.closest('button[data-ticker]');if(button)load(button.dataset.ticker);});
$('large-caps').addEventListener('change',event=>{const value=event.target.value;if(value)load(value);event.target.value='';});
$('side').addEventListener('click',event=>{const b=event.target.closest('button');if(b){state.side=b.dataset.value;render();}});
$('comparison').addEventListener('click',event=>{const b=event.target.closest('button');if(b){state.axis=b.dataset.value;render();}});
$('quote-field').addEventListener('change',event=>{state.field=event.target.value;render();});
$('reset-view').addEventListener('click',()=>plot.reset());
$('units').addEventListener('change',event=>{state.units=event.target.value;render();});
$('slice').addEventListener('change',event=>{
  if(state.axis==='strikes') state.expiration=event.target.value;
  else state.strike=Number(event.target.value);
  render();
});
$('chain-expiry').addEventListener('change',event=>{
  state.expiration=event.target.value;
  if (state.axis==='expiries') {
    const chain=rowsForSide().filter(row=>row.expiration===state.expiration);
    if (!chain.some(row=>row.strike===state.strike)) {
      state.strike=chain.reduce((best,row)=>Math.abs(row.strike-state.strike)<Math.abs(best.strike-state.strike)?row:best).strike;
    }
  }
  render();
});
$('method-open').addEventListener('click',()=>$('method-dialog').showModal());
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click',()=>b.closest('dialog').close());

$('data-open').addEventListener('click', () => {
  $('data-error').hidden = true;
  $('data-dialog').showModal();
});
$('use-demo').addEventListener('click',()=>{
  $('data-dialog').close();
  load(names[state.data.ticker]?state.data.ticker:'SPY','demo');
});
$('csv-file').addEventListener('change',async event=>{
  const file=event.target.files[0];
  if (!file) return;
  try {
    if (file.size>1500000) throw new Error('Choose a CSV under 1.5 MB.');
    lastImport=readCSV(await file.text());
    notice();
    applyData(lastImport);
    $('data-dialog').close();
  } catch (error) {
    $('data-error').textContent=error.message;
    $('data-error').hidden=false;
  } finally { event.target.value=''; }
});
$('csv-template').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([csvTemplate],{type:'text/csv'}));
  const a=document.createElement('a');a.href=url;a.download='theta-surface-chain.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
});
applyData(demo('SPY'));
