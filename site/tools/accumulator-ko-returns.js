(()=>{
'use strict';
const panel=document.getElementById('ko-export');
if(!panel)return;
panel.elements.start.value=window.AccumulatorQuotes?.map(t=>t.asOf).sort().at(-1)||panel.elements.start.value;
const fmt=new Intl.NumberFormat('en-US',{maximumFractionDigits:0}),usd=x=>'$'+fmt.format(x+1e-8),pct=x=>Math.round(x+1e-9)+'%',price=usd;
function build({spots,budgets,rate,start}){
 const quotes=window.AccumulatorQuotes, {jsPDF}=window.jspdf;
 const date=new Date(start+'T00:00:00Z'),at=m=>Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+m,Math.min(date.getUTCDate(),new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+m+1,0)).getUTCDate()));
 const groups=[];
 for(const tab of quotes.filter(t=>['sn','si'].includes(t.id)).sort((a,b)=>b.id.localeCompare(a.id))){
 const sn=tab.id==='sn',name=tab.id.toUpperCase(),budget=budgets[tab.id];
 for(const spot of spots){
 const rows=[];
 for(const r of tab.rows){
 r.strikes.forEach((a,i)=>{
 if(!Number.isFinite(a))return;
 const m=r.months,d=r.days,g=(r.guarantees||tab.guarantees)[i],k=spot*a/100,ko=spot*r.ko/100;
 if(!(d>0&&k>0&&g>0&&m>0))throw Error('Incomplete quote schedule.');
 const end=h=>h===0?0:h===m?d:tab.guaranteeDays?.[m]?.[h-1]??Math.round(d*h/m);
 const daily=Math.ceil(budget/(k*d)-1e-10),cap=Math.floor(budget/(k*d)+1e-10),cost=k*d*daily,min=end(g)*daily;
 const scenarios=[0,3,6,9,12].map(h=>{
 if(h>m)return null;
 let interest=0;
 if(!sn)for(let j=1;j<=h;j++)interest+=(d-end(j-1))*daily*k*(at(j)-at(j-1))/86400000*rate/36000;
 const profit=Math.max(end(h),end(g))*daily*(ko-k)+interest,ret=profit/cost*100;
 return {interest,profit,ret,annual:h?ret*12/h:null};
 });
 rows.push({m,d,g,k,a,ko,bar:r.ko,daily,cap,cost,min,gd:end(g),scenarios});
 });
 }
 if(rows.length)groups.push({tab,sn,name,spot,budget,rows});
 }}
 if(!groups.length)throw Error('Pricing unavailable.');
 const format=window.AccumulatorFormat;
 const footerRows=(g,batch=g.rows)=>batch.map(r=>({
   spot:g.spot,ko:r.ko,strike:r.k,invested:r.cost,daily:r.daily,
   monthlyAverage:true,monthly:r.daily*r.d/r.m,total:r.daily*r.d,days:r.d
 }));
 const pages=[];
 for(const group of groups){
 let batch=[];
 for(const m of [...new Set(group.rows.map(r=>r.m))]){
 const part=group.rows.filter(r=>r.m===m);
 if(batch.length+part.length>20&&batch.length){pages.push({group,batch});batch=[]}
 batch.push(...part);
 }
 if(batch.length)pages.push({group,batch});
 }
 const doc=new jsPDF({unit:'pt',format:[600,850],compress:true});
 const navy='#19354C',green='#086451',blue='#204F81',gray='#465E73',white='#FFFFFF';
 const box=(x,y,w,h,c)=>doc.setFillColor(c).rect(x,y,w,h,'F');
 function txt(x,y,v,size=10,c=navy,b=false,align='left',max=Infinity){
 doc.setFont('helvetica',b?'bold':'normal').setFontSize(size).setTextColor(c);
 const str=String(v),width=doc.getTextWidth(str);
 if(width>max)doc.setFontSize(size*max/width);
 doc.text(str,x,y,{align});
 }
 function line(y,left,right,w=600){txt(22,y,left,9,green,true);txt(w-22,y,right,9,gray,true,'right')}
 const heat=v=>v<5?'#A33F2B':v<10?'#8A5B09':v<20?'#315F91':v<30?'#13755B':'#005831';
 const strike=v=>v<90?'#096451':v<93?'#426326':v<96?'#80530A':v<99?'#A94D11':'#AB3141';
 const dates=quotes.map(t=>t.label+' '+t.asOf).join('   /   ');
 box(0,0,600,5,green);line(26,'NVDA ACCUMULATOR',dates);
 txt(22,56,'SN & SI  |  Strike summary',22,navy,true);
 txt(22,78,'KO = knock-out     /     GM = guaranteed months     /     Strike as % of initial spot',10,gray);
 const terms=[...new Set(quotes.flatMap(t=>t.rows.map(r=>r.months)))].sort((a,b)=>b-a);
 const matrices=terms.map(m=>[m,[...new Set(quotes.flatMap(t=>t.rows.filter(r=>r.months===m).map(r=>r.ko)))].sort((a,b)=>b-a)]);
 const rh=(627-terms.length*18)/matrices.reduce((n,p)=>n+p[1].length,0);
 for(let j=0;j<2;j++){
 const x=80+249*j;box(x,99,249,22,j?blue:green);txt(x+124,114,(j?'SI':'SN')+'   /   USD '+fmt.format(j?budgets.si:budgets.sn),11,white,true,'center');
 for(let g=0;g<3;g++)txt(x+41+83*g,136,'GM '+(g+1),10,navy,true,'center');
 }
 txt(46,136,'KO',10,blue,true,'center');let y=143;
 for(const [m,levels] of matrices){
 box(22,y,556,18,'#DFE9EF');txt(27,y+13,m+'M TENOR',10,blue,true);y+=18;
 for(const ko of levels){
 txt(48,y+rh*.67,ko+'%',10,blue,true,'center');
 for(let j=0;j<6;j++){
 const t=quotes.find(t=>t.id===(j<3?'sn':'si')),r=t?.rows.find(r=>r.months===m&&r.ko===ko),a=r?.strikes[(r.guarantees||t.guarantees).indexOf(j%3+1)];
 box(80+j*83,y,82,rh-.6,a?(a<93?'#E7F3EA':a<97?'#FBF3DE':'#FCECE8'):'#F4F6F8');
 txt(121+j*83,y+rh*.67,a?a.toFixed(2)+'%':'-',10,a?strike(a):gray,true,'center');
 }y+=rh;
 }}
 txt(22,790,'A dash means no quote. Indicative pricing only. Confirm final terms before trading.',9,gray);
 const summaries=[groups.flatMap(g=>footerRows(g))];
 for(const [idx,G] of groups.entries()){
 doc.addPage([600,850],'portrait');box(0,0,600,5,G.sn?green:blue);line(26,'NVDA ACCUMULATOR',G.tab.asOf);
 txt(22,55,G.name+'  |  Shares and investment',21,navy,true);line(83,'NVDA   '+price(G.spot),'Target USD '+fmt.format(G.budget));
 const widths=[31,44,23,40,48,34,36,39,50,42,58,44,67];
 let x=22;box(22,98,556,30,'#E4EDF3');
 'KO/% KO/USD GM/mo Strike/% Strike/USD GM/days Shares/day Min./shares Min.cost/USD Full/shares Full.cost/USD Capped/day Capped.cost/USD'.split(' ').forEach((s,i)=>{x+=widths[i];s.split('/').forEach((v,j)=>txt(x-3,110+j*11,v.replace('.cost',' cost'),8,navy,true,'right',widths[i]-4))});
 let y=128,last=0;const h=Math.min(25,(617-17*new Set(G.rows.map(r=>r.m)).size)/G.rows.length);
 for(const [i,r] of G.rows.entries()){
 if(last!==r.m){last=r.m;box(22,y,556,17,'#DFE9EF');txt(27,y+12,r.m+'M TENOR    /    '+r.d+' trading days',9,blue,true);y+=17}
 if(i%2)box(22,y,556,h,'#F4F7F9');x=22;
 [r.bar+'%',price(r.ko),r.g,r.a.toFixed(2)+'%',price(r.k),r.gd,r.daily,fmt.format(r.min),usd(r.min*r.k),fmt.format(r.daily*r.d),usd(r.cost),r.cap,usd(r.cap*r.k*r.d)].forEach((v,j)=>{x+=widths[j];txt(x-3,y+h/2+3,v,8.5,j===3||j===4?strike(r.a):j>=11||j===6?green:navy,[3,4,6,10,11,12].includes(j),'right',widths[j]-5)});y+=h;
 }
 txt(22,770,'Daily shares round up to the target. Capped shares round down. Full cost assumes no early KO.',9,gray);
 txt(22,786,'Minimum shares use guaranteed days. SN days are estimated pro rata. Costs use unrounded strikes.',9,gray);
 summaries.push(footerRows(G));
 }
 for(const [idx,{group:G,batch}] of pages.entries()){
 const W=1250,H=290+batch.length*(G.sn?37:46)+new Set(batch.map(r=>r.m)).size*21;
 doc.addPage([W,H],'landscape');box(0,0,W,5,G.sn?green:blue);
 line(25,'NVDA ACCUMULATOR     ·     '+G.tab.asOf,'KO RETURNS     /     '+(idx+1)+' OF '+pages.length,W);
 txt(22,53,G.name+'  |  Profit at first knock-out',22,navy,true);
 txt(W-22,53,'NVDA '+price(G.spot)+'    /    Target USD '+fmt.format(G.budget),17,green,true,'right');
 txt(22,74,'Each KO column shows profit, then gain on full cost and simple annualised return (p.a.).'+(G.sn?'':' SI totals include the SOFR interest shown below.'),11,gray);
 const widths=[41,58,29,50,60,42,51,77,53,47,51,116,133,133,133,132];
 let x=22;
 for(const [a,b,title,color] of [[0,5,'Trade terms',navy],[5,8,'Full investment',blue],[8,11,'Gain per share & minimum',green],[11,16,'Estimated gross profit at KO   /   USD',navy]]){
 const w=widths.slice(a,b).reduce((s,v)=>s+v,0);box(x,84,w-.6,20,color);txt(x+w/2,98,title,10,white,true,'center',w-6);x+=w}
 x=22;
 ['KO/%','KO/price','GM/mo','Strike/%','Strike/price','Daily/shares','Full/shares','Full cost/USD','Gain/share','Gain/%','Min./shares','Immediate/KO','3M/KO','6M/KO','9M/KO','12M/KO'].forEach((s,i)=>{
 const w=widths[i];box(x,104,w-.5,29,i===11?'#DCEFE6':'#E9EFF4');s.split('/').forEach((v,j)=>txt(x+(i>=11?w/2:w-4),116+11*j,v,9.5,navy,true,i>=11?'center':'right'));x+=w});
 let y=133,last=0;const h=G.sn?37:46;
 for(const [i,r] of batch.entries()){
 if(last!==r.m){last=r.m;box(22,y,1206,21,'#DDE9F0');txt(28,y+14,r.m+'M TENOR    /    '+r.d+' trading days',10,blue,true);y+=21}
 if(i%2)box(22,y,1206,h,'#F5F8FA');x=22;
 [r.bar+'%',price(r.ko),r.g,r.a.toFixed(2)+'%',price(r.k),r.daily,fmt.format(r.daily*r.d),usd(r.cost),price(r.ko-r.k),pct(100*(r.ko-r.k)/r.k),fmt.format(r.min)].forEach((v,j)=>{x+=widths[j];txt(x-4,y+h/2+3,v,10.5,[3,4].includes(j)?strike(r.a):j>=8?green:navy,j>=3,'right',widths[j]-6)});
 r.scenarios.forEach((s,j)=>{
 const w=widths[11+j],cx=x+w/2;
 if(!j)box(x,y,w,h-.5,'#EFF5F1');
 if(s){
 txt(cx,y+13,usd(s.profit),12,heat(s.ret),true,'center');
 if(!j)txt(cx,y+26,pct(s.ret)+' gain',10,heat(s.ret),true,'center');
 else {
 txt(cx-5,y+26,pct(s.ret),10,heat(s.ret),true,'right');txt(cx,y+26,'/',9,gray,false,'center');txt(cx+5,y+26,pct(s.annual)+' p.a.',10,heat(s.annual),true);
 }
 if(!G.sn)txt(cx,y+39,'SOFR '+usd(s.interest),9.5,blue,false,'center');
 }else txt(cx,y+h/2+3,'-',11,gray,false,'center');
 x+=w});y+=h;
 }
 y+=17;txt(22,y,'Return scale',10,navy,true);
 ['Below 5%','5 to <10%','10 to <20%','20 to <30%','30% or more'].forEach((s,i)=>txt(103+i*90,y,s,10,heat([0,5,10,20,30][i]),true));
 txt(610,y,'Profit colour follows gain on full cost. Thresholds use unrounded returns.',10,gray);
 const notes=[
 'Profit = (KO price - strike) × accumulated shares plus any SI interest. Immediate KO uses guaranteed shares and zero elapsed days. A dash means the tenor has ended.',
 'Gain = profit / full cost. Simple annualised return = gain × 12 / months held. Each scenario assumes the first KO at month-end and all shares valued at KO.',
 G.sn?'SN pays no cash interest in this model. Guaranteed days and interim trading days are estimated pro rata. GM means guaranteed months.':
 'Assumed SOFR '+rate.toFixed(2)+'% p.a. from '+start+' on monthly opening cash, actual calendar days / 360. Settlement reduces cash monthly. Quoted days override pro rata estimates.',
 'Daily shares round up, so full cost can exceed target. Values use unrounded inputs. Fees and taxes excluded. Actual sale prices can differ and losses are possible.'];
 notes.forEach((s,i)=>txt(22,y+16+i*14,s,10,gray,false,'left',1205));
 }
 const footers=summaries.concat(pages.map(({group,batch})=>footerRows(group,batch)));
 footers.forEach((rows,i)=>{
   doc.setPage(i+1);
   format.pdfFooter(doc,{date:start,fields:format.pdfFields(rows)},i+1,footers.length,'',22*25.4/72);
 });
 return doc;
}
panel.addEventListener('submit',e=>{
 e.preventDefault();const f=new FormData(panel),status=panel.querySelector('output');
 try{
 const data={spots:[+f.get('first'),+f.get('second')],budgets:{sn:+f.get('sn'),si:+f.get('si')},rate:+f.get('rate'),start:f.get('start')};
 const doc=build(data);doc.save('nvda '+data.start+' ko returns.pdf');status.textContent=doc.getNumberOfPages()+' pages generated.';
 }catch(err){status.textContent='PDF unavailable. '+err.message}
});
})();
