(function(){
 'use strict';

 const actions=new Map();
 let nextAction=0,pruneScheduled=false,dialog,returnFocus;
 const escape=value=>String(value).replace(/[&<>"']/g,char=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
 })[char]);

 function registerAction(action){
  if(!action)return '';
  const id=String(++nextAction);
  actions.set(id,action);
  if(!pruneScheduled){
   pruneScheduled=true;
   queueMicrotask(()=>{
    const mounted=new Set(Array.from(document.querySelectorAll('[data-figure-math-action]'),node=>node.dataset.figureMathAction));
    for(const key of actions.keys())if(!mounted.has(key))actions.delete(key);
    pruneScheduled=false;
   });
  }
  return ' data-figure-math-action="'+id+'"';
 }

 window.mathButton=function(display,title,formula,steps=[],note='',action=null){
  const details=escape(JSON.stringify({title,formula,steps,note}));
  return '<button type="button" class="figure-math-trigger" data-figure-math="'+details+
   '" aria-haspopup="dialog" aria-label="'+escape(title+': '+display)+'"'+registerAction(action)+'>'+escape(display)+'</button>';
 };

 function getDialog(){
  if(dialog)return dialog;
  dialog=document.createElement('dialog');
  dialog.className='figure-math-dialog';
  dialog.setAttribute('aria-labelledby','figure-math-title');
  dialog.innerHTML='<div class="figure-math-dialog-header"><h2 id="figure-math-title"></h2>'+
   '<button type="button" class="figure-math-close" autofocus>Close</button></div>'+
   '<p class="figure-math-formula"></p><ul></ul><p class="figure-math-note"></p>'+
   '<button type="button" class="figure-math-action" hidden></button>';
  dialog.querySelector('.figure-math-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});});
  document.body.append(dialog);
  return dialog;
 }

 window.showFigureMath=function(title,formula,steps=[],note='',action=null,trigger=document.activeElement){
  const panel=getDialog();
  returnFocus=trigger;
  panel.querySelector('h2').textContent=title;
  panel.querySelector('.figure-math-formula').textContent=formula;
  const items=panel.querySelector('ul');
  items.replaceChildren(...steps.map(step=>{
   const li=document.createElement('li');
   li.textContent=step;
   return li;
  }));
  items.hidden=!steps.length;
  const foot=panel.querySelector('.figure-math-note');
  foot.textContent=note;
  foot.hidden=!note;
  const actionButton=panel.querySelector('.figure-math-action');
  actionButton.hidden=!action;
  actionButton.textContent=action?.label??'';
  actionButton.onclick=action?()=>{
   panel.close();
   action.run();
  }:null;
  if(!panel.open)panel.showModal();
 };

 document.addEventListener('click',event=>{
  const trigger=event.target.closest?.('[data-figure-math]');
  if(!trigger)return;
  const {title,formula,steps,note}=JSON.parse(trigger.dataset.figureMath);
  window.showFigureMath(title,formula,steps,note,actions.get(trigger.dataset.figureMathAction),trigger);
 });

 window.figureMathMoney=function(value,digits=2){
  return (value<0?'−':'')+'US$'+Math.abs(value).toLocaleString('en-US',{
   minimumFractionDigits:digits,maximumFractionDigits:digits
  });
 };

 window.pnlMathButton=function(display,snapshot,capital,asReturn=false){
  const {free,reserve,equity,rawMark=0,entryAdjustment=0,mark,nav,pnl,interest,structureMarks=[],optionMark=0}=snapshot;
  const money=window.figureMathMoney;
  const steps=[
   'Free cash '+money(free)+' + reserved cash '+money(reserve)+' + shares at market '+money(equity),
   'Raw theoretical open mark '+money(rawMark)+' + remaining entry valuation adjustment '+money(entryAdjustment)+' = adjusted mark '+money(mark),
   'Portfolio value '+money(nav)+' − starting capital '+money(capital)+' = '+money(pnl)
  ];
  if(asReturn)steps.push(money(pnl)+' ÷ '+money(capital)+' × 100 = '+(100*pnl/capital).toFixed(4)+'%');
  for(const leg of structureMarks){
   const start=leg.product+' (strike '+money(leg.strike)+', KO '+money(leg.barrier)+', '+leg.markIV+'% IV). ';
   const pv=leg.product==='ACCU'?
    'Discounted value of future shares and refunds '+money(leg.rawMark+leg.reserve)+' − remaining funded principal '+money(leg.reserve):
    'Discounted value of future sales versus modelled market prices '+money(leg.rawMark);
   steps.push(start+pv+' = raw mark '+money(leg.rawMark)+'.');
   steps.push(leg.product+' entry adjustment = −('+money(leg.openingMark)+') × '+leg.remainingShares.toLocaleString('en-US')+
    ' ÷ '+leg.originalShares.toLocaleString('en-US')+' contracted shares = '+money(leg.entryAdjustment)+'.');
  }
  if(optionMark)steps.push('Open option liabilities = '+money(optionMark)+'.');
  const note='The entry adjustment offsets the theoretical mark when an ACCU or DECU opens. It decreases with settled shares and ends at knock-out or maturity.'+
   (Number.isFinite(interest)?' Cash already includes '+money(interest)+' of modelled interest.':'');
  return window.mathButton(display,asReturn?'Cumulative return':'Cumulative P&L',
   asReturn?'Cumulative P&L ÷ starting capital × 100':'Free cash + reserved cash + share value + adjusted open mark − starting capital',
   steps,note);
 };
})();
