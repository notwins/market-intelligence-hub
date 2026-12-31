/* Tab-local, hypothetical scenarios. Source histories and report/export models are never edited. */
(function(root){
  'use strict';
  const finite=Number.isFinite, positive=v=>finite(v)&&v>0, nonnegative=v=>finite(v)&&v>=0;
  const clean=v=>finite(v)?v:null;
  const result=v=>finite(v)?v:null;
  const priceScenario=(price,shock)=>positive(price)&&finite(shock)&&shock>=-100?result(price*(1+shock/100)):null;
  const multipleScenario=(multiple,priceShock,denominatorShock)=>positive(multiple)&&finite(priceShock)&&priceShock>=-100&&finite(denominatorShock)&&denominatorShock>-100?result(multiple*(1+priceShock/100)/(1+denominatorShock/100)):null;
  const ivSpread=(iv,rv)=>nonnegative(iv)&&nonnegative(rv)?result(iv-rv):null;
  const netIncome=(sales,margin)=>nonnegative(sales)&&finite(margin)?result(sales*margin/100):null;
  const netAssets=(assets,liabilities)=>nonnegative(assets)&&nonnegative(liabilities)?result(assets-liabilities):null;
  const freeCashFlow=(operating,capex)=>finite(operating)&&nonnegative(capex)?result(operating-capex):null;
  const capitalSpend=(operating,free)=>finite(operating)&&finite(free)&&operating>=free?result(operating-free):null;
  const relative=(value,base)=>finite(value)&&positive(base)?result((value/base-1)*100):null;
  const math={priceScenario,multipleScenario,ivSpread,netIncome,netAssets,freeCashFlow,capitalSpend,relative};
  if(typeof module!=='undefined'&&module.exports)module.exports=math;
  if(!root.document)return;

  const doc=root.document,el=id=>doc.getElementById('vol-'+id),store=new Map();
  const fmt=(v,dp=2)=>!finite(v)?'—':new Intl.NumberFormat('en-SG',{maximumFractionDigits:dp}).format(Object.is(v,-0)?0:v);
  const priceFmt=v=>fmt(v,v>=20?1:v>=1?2:4);
  const signed=(v,dp=1)=>!finite(v)?'—':Number(v.toFixed(dp))===0?'0':(v>0?'+':'')+fmt(v,dp);
  const unit=(v,u,formatter=fmt)=>finite(v)?formatter(v)+(u?' '+u:''):'—';
  const node=(tag,cls='',text='')=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
  function keyNode(n){n.setAttribute('data-focus-key','');return n;}
  function action(text,handler){const b=keyNode(node('button','',text));b.type='button';b.setAttribute('data-focus-action','');b.addEventListener('click',handler);return b;}
  function removeCards(){
    doc.querySelectorAll('#vol-app .equity-sim[data-equity-sim]').forEach(n=>n.remove());
    doc.querySelectorAll('#vol-app [data-equity-sim-host]').forEach(n=>n.replaceWith(...n.childNodes));
  }
  function inputValue(n){if(n.value===''||!n.validity.valid)return null;return clean(n.valueAsNumber);}
  function numberField(key,label,value,min){return {key,label,value:finite(value)?String(value):'',min};}
  function row(label,value,tone=''){return {label,value,tone};}
  function positiveMove(v){return !finite(v)||v===0?'':v>0?'positive':'negative';}
  function renderResults(host,rows){
    host.replaceChildren(...rows.map(r=>{
      const box=node('div','equity-sim-result'),label=node('dt','',r.label),value=keyNode(node('dd','',r.value));
      if(r.tone)value.dataset.focusTone=r.tone;
      box.append(label,value);return box;
    }));
  }
  function inputControl(spec){
    const n=node('label','equity-sim-field');n.setAttribute('data-focus-input','');
    const label=node('span','',spec.label);let control;
    if(spec.options){control=node('select');for(const item of spec.options){const opt=node('option','',item.label);opt.value=item.value;control.append(opt);}}
    else {control=node('input');control.type='number';control.step='any';control.inputMode='decimal';if(spec.min!==undefined)control.min=String(spec.min);}
    control.setAttribute('data-focus-input','');n.append(label,control);return {label:n,control,spec};
  }
  // Each scenario's baseline is fingerprinted. Re-rendering settings or filters preserves only
  // assumptions whose source identity and values are unchanged; changing ticker invalidates all.
  function makeCard(host,spec,before=null){
    if(!host)return;
    const fingerprint=JSON.stringify(spec.basis),saved=store.get(spec.id),same=saved?.fingerprint===fingerprint;
    const state=same?saved:{fingerprint,open:false,values:Object.fromEntries(spec.fields.map(x=>[x.key,x.value]))};
    store.set(spec.id,state);
    const card=node('div','equity-sim');card.dataset.equitySim=spec.id;
    const body=node('div','equity-sim-body');body.id='equity-sim-'+spec.id+'-body';
    const trigger=action('Quick Change / Simulate',()=>setOpen(!state.open));
    trigger.className='equity-sim-trigger';trigger.setAttribute('aria-controls',body.id);
    const head=node('div','equity-sim-head'),title=keyNode(node('h3','',spec.title+' · hypothetical'));
    const actions=node('div','equity-sim-actions');
    const reset=action('Reset',()=>{for(const f of fields){f.control.value=f.spec.value;state.values[f.spec.key]=f.spec.value;}refresh();});
    const close=action('Close',()=>{setOpen(false);trigger.focus();});actions.append(reset,close);head.append(title,actions);
    const note=keyNode(node('p','equity-sim-note',spec.note));
    const grid=node('div','equity-sim-grid'),fields=spec.fields.map(inputControl);
    const controls={};for(const f of fields){controls[f.spec.key]=f.control;f.control.value=state.values[f.spec.key]??f.spec.value;grid.append(f.label);}
    const results=node('dl','equity-sim-results');results.setAttribute('aria-live','polite');
    const warning=node('p','equity-sim-warning');warning.setAttribute('role','status');
    const foot=keyNode(node('p','equity-sim-note','Assumptions only; historical data, charts, CSV and PDFs are unchanged.'));
    body.append(head,note,grid);
    if(spec.presets){
      const presets=node('div','equity-sim-presets');
      for(const v of [-10,-5,5,10])presets.append(action(signed(v)+'%',()=>{const field=controls[spec.presets];field.value=String(v);state.values[spec.presets]=field.value;refresh();}));
      body.append(presets);
    }
    body.append(results,warning,foot);card.append(trigger,body);host.insertBefore(card,before);
    for(const f of fields)f.control.addEventListener(f.spec.options?'change':'input',()=>{state.values[f.spec.key]=f.control.value;refresh();});
    function setOpen(open){state.open=open;trigger.setAttribute('aria-expanded',String(open));body.hidden=!open;if(open)refresh();}
    function refresh(){
      const values={};let invalid=false;
      for(const f of fields){const n=f.control;if(f.spec.options){values[f.spec.key]=n.value;continue;}values[f.spec.key]=inputValue(n);if(n.value!==''&&!n.validity.valid)invalid=true;}
      renderResults(results,spec.evaluate(values));
      warning.textContent=invalid?'Enter valid inputs within the stated limits. Invalid values are not calculated.':spec.warning?.(values)||'';
    }
    setOpen(state.open);
  }
  const idBasis=(s,extra)=>[s.ticker,s.currency,s.asOf,...extra];
  function price(s){
    const [date,p]=s.lastClose||[];if(!positive(p))return;
    const host=el('price');if(!host)return;makeCard(host,{
      id:'price',basis:idBasis(s,[date,p]),title:'Price scenario',
      note:`${s.ticker} observed close on ${date}: ${unit(p,s.currency,priceFmt)}. Scenario price = observed close × (1 + price change / 100).`,
      fields:[numberField('shock','Price change (%)',0,-100)],presets:'shock',evaluate:v=>{
        const target=priceScenario(p,v.shock),move=relative(target,p);
        return [row('Observed close',unit(p,s.currency,priceFmt)),row('Hypothetical price',unit(target,s.currency,priceFmt)),row('Hypothetical move',unit(move,'%',signed),positiveMove(move))];
      }
    },host.querySelector('.plot')||host.querySelector('.empty'));
  }
  function valuation(s,k,index,denominator){
    const model=s.charts?.[index];if(model?.kind!=='multiple')return;
    const [date,base]=model?.series?.[0]?.points?.at(-1)||[];if(!positive(base))return;
    const host=el(k);if(!host)return;const title=model.title||k.toUpperCase(),basis=s.fundamentals?.basis||model.source||'dated published ratio';
    makeCard(host,{
      id:k,basis:idBasis(s,[title,date,base,basis]),title:title+' scenario',
      note:`Published ${title}: ${unit(base,'×',x=>fmt(x,1))} on ${date} (${basis}). Price shift is relative to the published ratio's own price basis, not necessarily today's close. Scenario multiple = published multiple × (1 + price change / 100) ÷ (1 + ${denominator} change / 100).`,
      fields:[numberField('price','Price change (%)',0,-100),numberField('denom',denominator+' change (%)',0,-100)],presets:'price',
      evaluate:v=>[row('Published multiple',unit(base,'×',x=>fmt(x,1))),row('Hypothetical multiple',unit(multipleScenario(base,v.price,v.denom),'×',x=>fmt(x,1)))],
      warning:v=>finite(v.denom)&&v.denom<=-100?'A zero or negative denominator makes this multiple not meaningful.':'',
    },host.querySelector('.plot')||host.querySelector('.empty'));
  }
  function volatility(s){
    const actual=s.viewed,host=el('readings');if(!actual||!host||host.hidden)return;
    const horizons=(root.EquityVolatilityData?.horizons||[]).map((h,i)=>({days:h.days,iv:clean(actual.iv?.[i]?.value),rv:clean(actual.rv?.[i])}));
    if(!horizons.length)return;
    makeCard(host,{
      id:'iv',basis:idBasis(s,[actual.date,horizons]),title:'IV vs realised scenario',
      note:`Source readings for ${actual.date}. Enter assumed annualised options IV for each tenor; observed realised volatility stays fixed. Spread = assumed IV − observed realised, expressed in percentage points. A missing observed RV cannot produce a spread.`,
      fields:horizons.map(h=>numberField('d'+h.days,`${h.days}D assumed IV (%)`,h.iv,0)),
      evaluate:v=>horizons.flatMap(h=>{
        const assumed=v['d'+h.days],spread=ivSpread(assumed,h.rv);
        return [row(h.days+'D hypothetical IV',unit(assumed,'%',x=>fmt(x,2))),row(h.days+'D observed realised',unit(h.rv,'%',x=>fmt(x,2))),row(h.days+'D spread',unit(spread,'pp',signed))];
      })
    });
  }
  function extrema(s){
    const host=el('extreme-table'),find=root.EquityPlots?.extremes;if(!host||!s.hilo||typeof find!=='function')return;
    const tables=[...host.querySelectorAll(':scope > table')],list=[];
    for(const model of s.charts||[])for(const series of model.series||[]){
      const ranges=find(series.points,s.hilo).reverse();if(ranges.length)list.push({model,series,ranges});
    }
    tables.forEach((table,i)=>{
      const item=list[i];if(!item)return;const {model,series,ranges}=item;
      const latest=series.points.at(-1)?.[1],currency=model.kind==='price'?s.currency:model.kind==='vol'?'%':'×';
      const formatter=model.kind==='price'?priceFmt:x=>fmt(x,model.kind==='multiple'?1:2);
      const wrapper=node('div','equity-sim-host');wrapper.setAttribute('data-equity-sim-host','');table.replaceWith(wrapper);wrapper.append(table);
      makeCard(wrapper,{
        id:'extreme-'+i,basis:idBasis(s,[model.title,series.name,s.hilo,ranges,latest]),title:'Level comparison',
        note:'Compare an assumed level with the observed high and low of the selected calendar interval. Historical extrema do not change.',
        fields:[numberField('target','Assumed level ('+currency+')',latest,0),{key:'period',label:'Historical interval',value:'0',options:ranges.map((r,j)=>({value:String(j),label:r.label}))}],
        evaluate:v=>{
          const selected=ranges[Number(v.period)],hi=selected?.hi?.[1],lo=selected?.lo?.[1],t=v.target;
          const fromHi=relative(t,hi),fromLo=relative(t,lo),deltaHi=finite(t)&&finite(hi)?result(t-hi):null,deltaLo=finite(t)&&finite(lo)?result(t-lo):null;
          return [row('Observed high',unit(hi,currency,formatter)),row('Observed low',unit(lo,currency,formatter)),row('Hypothetical level',unit(t,currency,formatter)),
            row('Gap to high',model.kind!=='vol'&&finite(fromHi)?unit(fromHi,'%',signed):unit(deltaHi,model.kind==='vol'?'pp':currency,x=>signed(x,2))),row('Gap to low',model.kind!=='vol'&&finite(fromLo)?unit(fromLo,'%',signed):unit(deltaLo,model.kind==='vol'?'pp':currency,x=>signed(x,2)))];
        }
      });
    });
  }
  const statementGroups=[['Income statement',['revenue','netIncome']],['Balance sheet',['assets','liabilities','equity']],['Cash flow',['operatingCashFlow','freeCashFlow']]];
  function statements(s){
    const source=s.fundamentals?.[s.frequency]||[],rootGroup=el('groups');if(!rootGroup)return;
    for(const [group,metrics] of statementGroups){
      const host=[...rootGroup.querySelectorAll('details[data-group]')].find(x=>x.dataset.group===group);
      const a=source.findLast(r=>r.date<=s.asOf&&metrics.some(k=>finite(r[k])));if(!a||!host)continue;
      const max=Math.max(...metrics.map(k=>Math.abs(clean(a[k])??0))),scale=max>=1e9?1e9:1e6,amount=scale===1e9?'USD bn':'USD m';
      const val=k=>finite(a[k])?a[k]/scale:null,field=(key,label,v,min)=>numberField(key,label+' ('+amount+')',v,min);
      const money=v=>unit(v,amount),baseNote=`${s.ticker} · ${a.label||a.date} (period end ${a.date}); USD. `;
      const spec={id:'statement-'+group.split(' ')[0].toLowerCase(),basis:idBasis(s,[s.frequency,a.date,scale,...metrics.map(k=>a[k])]),title:group+' scenario'};
      if(group==='Income statement'){
        const sales=val('revenue'),income=val('netIncome'),margin=positive(sales)&&finite(income)?result(income/sales*100):null;
        Object.assign(spec,{note:baseNote+'Net income = assumed revenue × assumed net margin / 100. Blank inputs are unavailable, not zero.',
          fields:[field('sales','Assumed revenue',sales,0),numberField('margin','Assumed net margin (%)',margin)],
          evaluate:v=>[row('Observed revenue',money(sales)),row('Observed net income',money(income)),row('Hypothetical revenue',money(v.sales)),row('Hypothetical net income',money(netIncome(v.sales,v.margin)))]});
      }else if(group==='Balance sheet'){
        const assets=val('assets'),liab=val('liabilities'),equity=val('equity');
        Object.assign(spec,{note:baseNote+'Implied net assets = assumed total assets − assumed total liabilities. This accounting calculation may differ from a separately reported equity measure.',
          fields:[field('assets','Assumed total assets',assets,0),field('liab','Assumed total liabilities',liab,0)],
          evaluate:v=>[row('Observed total assets',money(assets)),row('Observed total liabilities',money(liab)),row('Reported equity',money(equity)),row('Hypothetical implied net assets',money(netAssets(v.assets,v.liab)))]});
      }else{
        const operating=val('operatingCashFlow'),free=val('freeCashFlow'),capex=capitalSpend(operating,free);
        Object.assign(spec,{note:baseNote+'Where both source values exist, implied capital spending = observed operating cash flow − observed free cash flow. Hypothetical free cash flow = assumed operating cash flow − assumed capital spending.',
          fields:[field('operating','Assumed operating cash flow',operating),field('capex','Assumed capital spending',capex,0)],
          evaluate:v=>[row('Observed operating cash flow',money(operating)),row('Observed free cash flow',money(free)),row('Implied observed capital spending',money(capex)),row('Hypothetical free cash flow',money(freeCashFlow(v.operating,v.capex)))]});
      }
      makeCard(host,spec,host.querySelector('.bars'));
    }
  }
  function update(snapshot){
    removeCards();if(!snapshot){store.clear();return;}
    price(snapshot);valuation(snapshot,'pe',1,'Earnings per share');valuation(snapshot,'pb',2,'Book value per share');
    volatility(snapshot);extrema(snapshot);statements(snapshot);
    // Drop stale scenario state when a panel disappears instead of reviving unshown assumptions later.
    const active=new Set([...doc.querySelectorAll('#vol-app .equity-sim[data-equity-sim]')].map(n=>n.dataset.equitySim));
    for(const k of store.keys())if(!active.has(k))store.delete(k);
  }
  root.EquityQuickSim={update,math};
  if(root.EquityQuickSimSource)update(root.EquityQuickSimSource);
})(typeof window==='undefined'?globalThis:window);
