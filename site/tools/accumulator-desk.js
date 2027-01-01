// Selected SN grid cells are identified by charge, quote date and contract terms.
// This reader does not persist selections or import figures from other reports.
(function(root){
  'use strict';
  const dateLabel = iso => iso.slice(8)+'-'+new Date(iso+'T12:00:00Z').toLocaleString('en-GB',{month:'short',timeZone:'UTC'})+'-'+iso.slice(2,4);
  const validDate = iso => typeof iso==='string' && /^\d{4}-\d\d-\d\d$/.test(iso) &&
    Number.isFinite(Date.parse(iso)) && new Date(iso).toISOString().slice(0,10)===iso;
  function pair(quotes, now=new Date()) {
    const selected=[200,300].map(bp=>{
      const matches=quotes.filter(q=>q.product==='SN' && q.upfrontBps===bp &&
        q.months===12 && q.ko===105 && q.minimum===1 && !q.template && !q.traded && !q.originalId);
      if(matches.length!==1)return null;
      const q=matches[0];
      return q.multiple===1 && Number.isInteger(q.days) && q.days>0 && Number.isFinite(q.strike) &&
        q.strike>0 && Number(q.strike.toFixed(2))===q.strike && validDate(q.asOf) &&
        q.asOf<=now.toISOString().slice(0,10) ? q : null;
    });
    const [low,high]=selected;
    return low && high && low.asOf===high.asOf && low.days===high.days ? selected : [];
  }
  function terms(q){
    if(!q)return 'Choose an available setup.';
    if(q.traded)return 'Saved transaction terms';
    const modeled=q.template || q.manualStrike || q.strikePrice!==undefined || !validDate(q.asOf);
    const date=modeled?'Model inputs':('Indicative · '+dateLabel(q.asOf));
    const charge=!modeled && q.upfrontBps?' · '+q.upfrontBps+' bp':'';
    return date+charge+' · '+q.months+'M · GM '+q.minimum+' · '+q.strike.toFixed(2)+'% strike · '+q.ko+'% KO';
  }
  if(typeof module!=='undefined')module.exports={pair,terms};
  if(!root.document)return;
  const panel=document.getElementById('sn-desk-terms');
  if(!panel)return;
  const buttons=panel.querySelector('.desk-buttons'), state=panel.querySelector('output');
  const selection=()=>root.AccumulatorMarket.getClientSelection();
  const records=pair(Accumulator.quotes);
  const label=panel.querySelector('strong');
  label.textContent=records.length?('105% KO · 12M · GM 1 · '+dateLabel(records[0].asOf)):'Matching 200 and 300 bp quotes unavailable';
  let ready=false;
  function sync(){
    const current=selection();
    const q=current?.quote;
    const locked=q?.traded || q?.originalId && !q.template;
    buttons.hidden=Boolean(locked);
    label.hidden=Boolean(locked);
    const matching=records.some(row=>row.id===q?.id && !q.manualStrike);
    const saved=current?.usingDatedSpot && root.AccumulatorMarket.getState().source==='Saved Hub close';
    state.textContent=!ready?'Checking dated NVDA close…':
      'PDF selection · '+terms(q)+(current?' · '+(current.usingDatedSpot?(saved?'Saved close ':'Close '):'Manual reference ')+
        '$'+current.spot.toFixed(2)+(current.usingDatedSpot?' · '+dateLabel(current.startDate):'')+' · Simulated payoff':'')+
      (!locked && records.length && !matching?' · Select a button above for 105% KO.':'');
    for(const b of buttons.children){
      b.disabled=!ready || !q || Boolean(locked);
      b.setAttribute('aria-pressed',String(q?.id===b.dataset.deskQuote && !q.manualStrike));

    }
  }
  for(const q of records){
    const b=document.createElement('button');
    b.type='button';b.dataset.deskQuote=q.id;
    b.textContent=q.upfrontBps+' bp · '+q.strike.toFixed(2)+'%';
    b.addEventListener('click',()=>{
      const exact=pair(Accumulator.quotes).find(row=>row===q);
      if(!exact || b.disabled)return;
      document.getElementById('strikeBasis').value='quote';
      const picker=document.getElementById('quote');
      picker.value=exact.id;
      picker.dispatchEvent(new Event('change',{bubbles:true}));
      sync();
    });
    buttons.append(b);
  }
  new MutationObserver(sync).observe(document.getElementById('sheet-terms'),{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
  sync();
  Promise.resolve(root.AccumulatorMarket.historyReady).then(()=>{ready=true;sync();});
})(typeof window==='undefined'?globalThis:window);
