
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
const url='https://notwins.github.io/market-intelligence-hub/tools/gld-strategy.html?mode=historical&quote=Q04&date=2020-04-14#path-rebound';
const appium=process.env.Q04_APPIUM==='1';
const renderOnly=process.env.Q04_IOS_RENDER_ONLY==='1';
const base=process.env.SAFARI_WEBDRIVER_URL||'http://127.0.0.1:4444';
let session;
async function request(method,path,body){
  const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(path==='/session'?210000:105000)});
  const {value}=await response.json();
  if(!response.ok || value?.error)throw new Error(method+' '+path+' '+JSON.stringify(value));
  return value;
}
const cmd=(method,path,body)=>request(method,'/session/'+session+path,body);
const js=(script,...args)=>cmd('POST','/execute/sync',{script,args});
async function until(label,probe,time=15000) {
  const end=Date.now()+time;
  do{
    const value=await probe();
    if(value)return value;
    await delay(200);
  }while(Date.now()<end);
  throw Error('Timed out: '+label);
}
async function tap(selector){
  await until(selector,()=>js('const e=document.querySelector(arguments[0]);return !!e && !e.disabled && !!e.getClientRects().length',selector));
  if(renderOnly){
    await js('document.querySelector(arguments[0]).click()',selector);
    return;
  }
  const before=await js('return window.gldSafariQA.clicks.length');
  const touchPoint=()=>js('const b=document.querySelector(arguments[0]).getBoundingClientRect();'+
    'const x=Math.round(b.x+b.width/2),y=Math.round(b.y+b.height/2);return {x,y,hit:document.elementFromPoint(x,y)?.outerHTML.slice(0,160),'+
    'scroll:scrollY,offset:visualViewport?.offsetTop};',selector);
  function sent(){return js('return window.gldSafariQA.clicks.slice(arguments[0]).some(event=>event.trusted &&'+
    '(arguments[1].startsWith("#") ? event.buttonId===arguments[1].slice(1) : event.button?.split(" ").includes(arguments[1].slice(1))))',before,selector);}
  async function click(){
    const element=await cmd('POST','/element',{using:'css selector',value:selector});
    await cmd('POST','/element/'+element['element-6066-11e4-a52e-4f735466cecf']+'/click',{});
  }
  let point=await touchPoint();
  await click().catch(error=>console.log('Element click '+selector+' '+error.message));
  if(await until('click',sent,550).catch(()=>false))return;
  if(appium)throw Error('Appium sent no trusted tap to '+selector+' '+JSON.stringify(await touchPoint()));
  point=await touchPoint();
  console.log('AppleDriver fallback '+selector+' '+JSON.stringify(point));
  const {x,y}=point;
  for(const pointerType of ['touch','mouse']) {
    try {
      await cmd('POST','/actions',{actions:[{type:'pointer',id:'finger',parameters:{pointerType},actions:[
        {type:'pointerMove',origin:'viewport',x,y,duration:100},
        {type:'pointerDown',button:0},{type:'pause',duration:100},{type:'pointerUp',button:0}
      ]}]});
      if(await until('pointer click',sent,750).catch(()=>false))return;
    } catch(error) { console.log('Pointer '+pointerType+' '+error.message); }
  }
  console.log('Clicks '+JSON.stringify(await js('return window.gldSafariQA.clicks'))+' pointers '+JSON.stringify(await js('return window.gldSafariQA.pointers')));
  throw new Error('Apple WebDriver sent no Safari click to '+selector);
}
const sample=()=>js('return window.gldSafariQA');
const visualFaults=[];
const guide='#play-walkthrough', voice='.gld-guide-voice', yes='.gld-guide-confirm', no='.gld-guide-cancel', next='.gld-guide-next', prev='.gld-guide-prev', replay='.gld-guide-repeat', stop='.gld-guide-close';
async function staySilent(label) {
  await delay(750);
  assert.equal((await sample()).utterances.length,0,label);
  console.log('PASS silent '+label);
}
async function fixing(day,date,choice,balance) {
  const read=()=>js('return ('+function(){
    const get=selector=>document.querySelector(selector);
    const rect=e=>e?.getBoundingClientRect().toJSON();
    const node=get('.gld-guide-active-target'),spot=get('.gld-guide-spotlight'),chart=get('#path-rebound .play-chart svg'),dock=get('.gld-guide-dock');
    const a=rect(node),b=rect(spot);
    const lit=!!(a&&b&&!spot.hidden&&Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top));
    return {day:get('#path-rebound input[type=range]')?.value,chart:chart?.getAttribute('aria-label'),
      mark:chart?.querySelector('line')?.getAttribute('x1'),caption:get('.gld-guide-caption')?.innerText,
      choice:node?.dataset.guidePost??null,amount:node?.innerText,lit,target:a,dock:rect(dock),spot:b,
      hidden:spot?.hidden,cell:node?.outerHTML.slice(0,240),scroll:scrollY,viewport:[innerWidth,innerHeight,visualViewport?.height],
      ready:get('#play-walkthrough')?.getBoundingClientRect().toJSON(),taps:window.gldSafariQA.clicks.slice(-2)};
  }+')()');
  await delay(420);
  let state=await read();
  if(!state.lit){
    state=await until('visible highlight',async()=>{const current=await read();return current.lit?current:false;},3800).catch(read);
    if(!state.lit)visualFaults.push(date);
  }
  console.log('View '+date+' '+JSON.stringify(state));
  assert.equal(state.day,day);
  assert(state.chart.endsWith('Selected '+date),state.chart);
  assert(state.caption.includes(date),state.caption);
  assert.equal(state.choice,choice);
  assert(state.amount.includes(balance),state.amount);
  console.log('PASS '+date+' · '+(choice??'KO')+' · '+balance+' · marker '+state.mark);
  return state;
}
const normalizedDate=date=>date.replace('Apr','April');
const voiceResults=[];
async function read(index,date){
  if(renderOnly){
    const calls=(await sample()).utterances;
    const item=calls[index];
    if(item)assert(item.text.includes(normalizedDate(date)),JSON.stringify(item));
    console.log('iOS rendering check · '+date+' · '+(item?'speech requested by handler':'speech unavailable after simulated click'));
    return;
  }
  const item=await until('speech dispatch '+date,async()=> (await sample()).utterances[index],5000);
  assert(item.text.includes(normalizedDate(date)),JSON.stringify(item));
  const finished=await until('native speech event '+date,async()=>{
    const curr=(await sample()).utterances[index];
    return curr.events.length ? curr : false;
  },6500).catch(async()=> (await sample()).utterances[index]);
  voiceResults.push(finished);
  console.log('Safari speech '+date+' · gesture '+item.active+' · '+(finished.events.join(', ')||'no start event'));
}
try {
  const result=await request('POST','/session',{capabilities:{alwaysMatch:{
    browserName:'Safari',platformName:'iOS',...(appium ? {
      'appium:automationName':'XCUITest','appium:udid':process.env.SAFARI_UDID,
      'appium:nativeWebTap':true,'appium:nativeWebTapStrict':true,
      'appium:webviewConnectTimeout':20000,'appium:wdaLaunchTimeout':180000
    } : {'safari:useSimulator':true,'safari:deviceUDID':process.env.SAFARI_UDID})
  }}});
  console.log('iOS Safari session',JSON.stringify(result.capabilities));
  session=result.sessionId;
  assert.match(result.capabilities.platformName,/ios/i);
  await cmd('POST','/url',{url});
  console.log('Browser',await js('return navigator.userAgent'));
  await until('GLD load',()=>js('return !!document.querySelector("html.hub-primary-ready #play-walkthrough:not([disabled])")'));
  await js('const synth=speechSynthesis,calls=window.gldSafariQA={utterances:[],clicks:[],pointers:[]};'+
    'const speak=synth.speak.bind(synth); synth.speak=utterance=>{ const record={text:utterance.text,active:navigator.userActivation?.isActive??null,events:[]};'+
    'calls.utterances.push(record);for(const event of ["start","end","error"])utterance.addEventListener(event,e=>record.events.push(e.error||event));'+
    'speak(utterance);};document.addEventListener("click",e=>{const button=e.target.closest("button");calls.clicks.push({buttonId:button?.id,button:button?.className,trusted:e.isTrusted,x:e.clientX,y:e.clientY})},true);'+
    'for(const event of ["pointerdown","touchstart","touchend"])document.addEventListener(event,e=>calls.pointers.push({event,target:e.target.id,x:e.clientX??e.changedTouches?.[0]?.clientX,y:e.clientY??e.changedTouches?.[0]?.clientY}),true);');
  await delay(1250);
  await tap(guide);
  const ko=await fixing('18','14 Apr 2020',null,'1,888.11');
  await staySilent('on Guide open');
  await tap(voice);
  await staySilent('with the confirmation open');
  await tap(no);
  await tap(replay);
  await staySilent('after cancelling and replaying');
  await tap(next);
  await fixing('21','17 Apr 2020','decu','225.24');
  await staySilent('after Next before confirmation');
  await tap(prev);
  await tap(voice);
  await tap(yes);
  await read(0,'14 Apr 2020');
  await tap(replay);
  assert.equal((await fixing('18','14 Apr 2020',null,'1,888.11')).mark,ko.mark);
  await read(1,'14 Apr 2020');
  await tap(next);
  const sale=await fixing('21','17 Apr 2020','decu','225.24');
  assert.notEqual(sale.mark,ko.mark);
  await read(2,'17 Apr 2020');
  await tap(replay);
  assert.equal((await fixing('21','17 Apr 2020','decu','225.24')).mark,sale.mark);
  await read(3,'17 Apr 2020');
  await tap(next);
  assert.notEqual((await fixing('25','23 Apr 2020','hold','964.16')).mark,sale.mark);
  await read(4,'23 Apr 2020');
  await tap(stop);
  assert.equal(await js('return document.querySelector("#path-rebound input[type=range]").value'),'25');
  if(renderOnly){
    assert.deepEqual(visualFaults,[],'P&L highlight did not reach the viewport');
    console.log('PASS Q04 Safari on iOS rendering and control handlers. Native touch and audio are out of scope for this run.');
  }else{
  assert((await sample()).clicks.filter(c=>c.button?.includes('gld-guide-')).every(c=>c.trusted),'Guide requires trusted browser interactions');
  assert(voiceResults.every(item=>item.events.includes('start')),'Native simulator speech did not report a start for every confirmed action. '+JSON.stringify(voiceResults));
  assert.deepEqual(visualFaults,[],'P&L highlight did not reach the viewport');
  console.log('PASS all Q04 checks on iOS Safari');
  }
} finally {
  if(session)await cmd('DELETE','').catch(e=>console.error(e.message));
}

