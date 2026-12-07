'use strict';

const strategyPathAbbreviations = Object.freeze({
 steady:'ST', rally:'ER', selloff:'ES', gap:'GD', doubleBottom:'DB', whipsaw:'WH', lateMove:'RL', lateDrop:'RS'
});

function strategyPathCode(key, stats, endingPrice) {
 const volatility = Number.isFinite(stats.realizedVol) ? Math.round(stats.realizedVol) : 'NA';
 return strategyPathAbbreviations[key]+'/V'+volatility+'/'+endingPrice;
}

function strategyReplaySettingsId(p, months, edits) {
 const setup = JSON.stringify({p,months,edits,specs}, (_key,value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key,value[key]]));
 });
 let hash = 2166136261;
 for (let i=0;i<setup.length;i++) hash = Math.imul(hash^setup.charCodeAt(i),16777619);
 return 'NVDA1-'+(hash>>>0).toString(16).toUpperCase().padStart(8,'0');
}

function parseStrategyPathCode(value) {
 const parts = value.trim().toUpperCase().match(/^([A-Z]{2})\s*\/\s*V(\d+|NA)\s*\/\s*((?:\d+(?:\.\d+)?))$/);
 if (!parts) return null;
 const [,shape,vol,ending] = parts;
 const key = Object.keys(strategyPathAbbreviations).find(key => strategyPathAbbreviations[key]===shape);
 const endingPrice = Number(ending);
 if (!key || !Number.isFinite(endingPrice)) return null;
 return {key, endingPrice, code:shape+'/V'+(vol==='NA'?vol:Number(vol))+'/'+endingPrice};
}

function mountTradeLookup(){
 const host = document.getElementById('trade-lookup');
 if (!host) return;
 host.innerHTML = '<div class="section-head"><div><h2 id="trade-lookup-title">Trade replay</h2>'+
  '<p class="sub">Enter a path code and strategy code. The path code gives the shape, rounded realised volatility and ending NVDA price.</p></div></div>'+
  '<form id="trade-lookup-form" class="trade-lookup-fields">'+
  '<label>Path code<input id="trade-lookup-path" placeholder="ES/V49/150" autocapitalize="characters" spellcheck="false" maxlength="38" required></label>'+
  '<label>Strategy code<input id="trade-lookup-strategy" placeholder="S20" autocapitalize="characters" spellcheck="false" maxlength="96" required></label>'+
  '<label>Setup ID (optional)<input id="trade-lookup-setup" placeholder="From the report" autocapitalize="characters" spellcheck="false" maxlength="24"></label>'+
  '<button type="submit" class="outline primary-action">Replay trade</button></form>'+
  '<p class="sub">Leave Setup ID blank to use the current dashboard settings. To reproduce a saved report, use its model version and exact settings.</p>'+
  '<p id="trade-lookup-status" class="sub" role="status" aria-live="polite"></p>'+
  '<div id="trade-lookup-result" class="trade-lookup-result"></div>';

 const form = $('trade-lookup-form'), pathField = $('trade-lookup-path'), strategyField = $('trade-lookup-strategy');
 const setupField = $('trade-lookup-setup'), status = $('trade-lookup-status'), result = $('trade-lookup-result');
 const units = new Intl.NumberFormat('en-US',{maximumFractionDigits:5});
 const money = value => figureMathMoney(value);
 let lastSetup = null;

 function table(columns,rows,label) {
  const nums = label==='Monthly balances and P&L' ? [1,2,3,4,5,6] : [1,3,4,5,6,7];
  return '<div class="monthly-scroll" role="region" aria-label="'+label+'" tabindex="0"><table class="trade-lookup-table">'+
   '<thead><tr>'+columns.map((column,index)=>'<th scope="col"'+(nums.includes(index)?' class="numeric"':'')+'>'+column+'</th>').join('')+
   '</tr></thead><tbody>'+rows.map(([first,...cells])=>'<tr><th scope="row">'+first+'</th>'+
    cells.map((cell,index)=>'<td'+(nums.includes(index+1)?' class="numeric"':'')+'>'+cell+'</td>').join('')+'</tr>').join('')+
   '</tbody></table></div>';
 }

 function balanceCells(row, previous, openCapital) {
  const startingFree = previous?.free??openCapital, startingReserve = previous?.reserve??0;
  const startingShares = previous?.shares??0;
  const before = startingFree+startingReserve, after = row.free+row.reserve;
  const interest = row.interest-(previous?.interest??0), premium = row.premium-(previous?.premium??0);
  const cashSteps = [
   'Opening cash '+money(before),
   'Cash interest '+money(interest),
   'Option premium received '+money(premium),
   'Other cash flows including settlements '+money(after-before-interest-premium),
   'Closing cash '+money(after)
  ];
  return [
   mathButton(units.format(row.shares),'Share holdings','Opening shares + net share movement = closing shares',[
    units.format(startingShares)+' + ('+units.format(row.shares-startingShares)+') = '+units.format(row.shares)
   ]),
   mathButton(money(row.free),'Free cash','Closing cash − cash reserved = free cash',[
    money(after)+' − '+money(row.reserve)+' = '+money(row.free),...cashSteps
   ]),
   mathButton(money(row.reserve),'Reserved cash','Opening reserve + net reserve movement = closing reserve',[
    money(startingReserve)+' + ('+money(row.reserve-startingReserve)+') = '+money(row.reserve)
   ]),
   pnlMathButton(money(row.pnl),row,openCapital)
  ];
 }

 function closeButton(close,day,prices) {
  const older = prices[day-1];
  const steps = ['Trading day '+day+' model close '+figureMathMoney(close,8)];
  if (day) steps.push('Prior close '+figureMathMoney(older,8),'Change '+figureMathMoney(close-older,8));
  return mathButton(money(close),'NVDA close','Unrounded close used by the trade and valuation models',steps);
 }

 function render(replay,p,path,prices,spec,code,setup) {
  const label = strategyName(spec,p);
  const group = strategyGroup(spec);
  const rules = group==='combination'?strategyRuleLines(spec,p,strategyTerms(spec,p),true):[];
  const stats = dailyMoveStats(prices);
  const {snapshot,snapshots,events} = replay;
  const end = prices.length-1;
  const setupDetails = [...(p.tradeClose!==null&&p.tradeClose!==undefined?['First close '+money(p.tradeClose)]:[]),
   'Entry spot '+money(p.spot),'Starting capital '+money(p.capital), 'Seed '+p.pathSeed,
   'Path volatility '+p.pathVol+'%', 'Entry IV '+p.iv+'%', 'Mark IV '+p.markIV+'%', 'Rollover IV '+p.renewalIV+'%'];
  const monthly = snapshots.map((row,m) => [
   'M'+m+' · Day '+Math.min(m*D,end),closeButton(prices[Math.min(m*D,end)],Math.min(m*D,end),prices),
   ...balanceCells(row,snapshots[m-1],p.capital),
   pnlMathButton((row.pnl/p.capital*100).toFixed(2)+'%',row,p.capital,true)
  ]);
  const trades = events.map((event,i) => {
   const previous = events[i-1];
   const row = {...event,...eventValuation(event,p)};
   return ['Day '+event.d+' · M'+Math.ceil(event.d/D),closeButton(event.s,event.d,prices),
    escapeHtml(event.x),
    mathButton(units.format(event.shareChange),'Net share movement','Shares after the event − shares before the event',[
     units.format(event.shares)+' − '+units.format(previous?.shares??0)+' = '+units.format(event.shareChange)
    ]),
    ...balanceCells(row,previous,p.capital)
   ];
  });
  result.innerHTML = '<h3>'+escapeHtml(pathShapes[path.key].label)+' · '+strategyNameHTML(spec,p,label)+'</h3>'+
   '<p class="trade-lookup-meta"><strong>'+escapeHtml(path.code)+'</strong><strong class="strategy-code '+strategyRowClass(spec)+'">'+escapeHtml(code)+'</strong>'+
   '<span>'+escapeHtml(strategyGroupLabels[group])+'</span>'+
   '<span>Setup '+escapeHtml(setup)+'</span><span>'+((prices.length-1)/D)+' months</span>'+
   '<span>Realised volatility '+(Number.isFinite(stats.realizedVol)?stats.realizedVol.toFixed(2)+'%':'Unavailable')+'</span></p>'+
   '<p class="sub trade-lookup-meta">'+setupDetails.map(value=>'<span>'+escapeHtml(value)+'</span>').join('')+'</p>'+
   (rules.length?strategyRulesList(rules).outerHTML:'<p class="sub">'+escapeHtml(strategyParameterDescription(spec,p,money))+'</p>')+
   '<p>Ending P&amp;L <strong class="'+incomeClass(snapshot.pnl)+'">'+pnlMathButton(money(snapshot.pnl),snapshot,p.capital)+'</strong> · '+
   pnlMathButton((snapshot.pnl/p.capital*100).toFixed(2)+'%',snapshot,p.capital,true)+'</p>'+
   '<div class="trade-lookup-actions"><a class="outline" href="#trade-monthly-results">Monthly P&amp;L</a>'+
   '<a class="outline" href="#trade-event-results">Trade events ('+events.length+')</a></div>'+
   '<h4 id="trade-monthly-results">Monthly balances and P&amp;L</h4>'+
   table(['Model month','NVDA close','Shares','Free cash','Reserved cash','Cumulative P&amp;L','Return'],monthly,'Monthly balances and P&L')+
   '<h4 id="trade-event-results">Trade events</h4>'+
   (trades.length ? table(['Trading day','NVDA close','Event','Net shares','Shares held','Free cash','Reserved cash','Cumulative P&amp;L'],
    trades,'Trade events') : '<p class="sub">No trades occurred during this replay.</p>');
 }

 form.addEventListener('submit',event=>{
  event.preventDefault();
  result.replaceChildren();
  status.textContent = '';
  lastSetup = null;
  if (scheduled) update();
  const path = parseStrategyPathCode(pathField.value);
  const highestFinish = Math.max(Number($('price').max),...fullReportFinishes);
  if (!path || path.endingPrice<0 || path.endingPrice>highestFinish) {
   status.textContent = 'Use a path code such as ES/V49/150. The last number must be a valid ending price.';
   return;
  }
  const {p,months} = state;
  const parameters = structuredClone(p);
  const edits = structuredClone(curveEdits);
  const setup = strategyReplaySettingsId(parameters,months,edits);
  if (setupField.value.trim() && setupField.value.trim().toUpperCase()!==setup) {
   status.textContent='The requested Setup ID differs from the active setup '+setup+'. Load the report settings or clear the Setup ID to replay with the current dashboard.';
   return;
  }
  const requested = strategyField.value.trim().toUpperCase();
  const candidates=specs.filter(spec=>strategyCodeAliases(spec,parameters).some(alias=>alias.toUpperCase()===requested));
  if(candidates.length!==1){
   status.textContent=candidates.length>1?'That code matches multiple strategies. Enter the full strategy code.':'Enter an active strategy code such as S20.';
   return;
  }
  const spec=structuredClone(candidates[0]);
  const code=strategyCode(spec,parameters);
  const prices=scenarioPath(parameters,path.endingPrice,months,path.key,edits[path.key]);
  const actual=strategyPathCode(path.key,dailyMoveStats(prices),path.endingPrice);
  if(actual!==path.code){
   status.textContent='The current settings produce '+actual+'. Load the original report settings or enter that code to replay the current path.';
   return;
  }
  const replay=run(spec,prices,parameters,true);
  render(replay,parameters,path,prices,spec,code,setup);
  lastSetup=setup;
  status.textContent=setupField.value.trim()?'Setup ID matched.':
   'Replayed using the current dashboard settings.';
  if(requested!==code.toUpperCase() && requested!==code.split('-')[0].toUpperCase()) status.textContent+=' The active strategy code is '+code+'.';
 });

 document.addEventListener('nvda:settings-updated',()=>{
  if(!lastSetup || lastSetup===strategyReplaySettingsId(state.p,state.months,curveEdits))return;
  status.textContent='The dashboard settings changed. The figures below use the previous setup. Replay trade to use the current setup.';
 });

 const query=new URLSearchParams(window.location.search);
 pathField.value=query.get('path')?.slice(0,pathField.maxLength)??'';
 strategyField.value=query.get('strategy')?.slice(0,strategyField.maxLength)??'';
 setupField.value=query.get('setup')?.slice(0,setupField.maxLength)??'';
 if(pathField.value && strategyField.value) form.requestSubmit();
}

document.addEventListener('DOMContentLoaded',mountTradeLookup,{once:true});
