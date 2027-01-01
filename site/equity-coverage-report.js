/* Group 1 one-page landscape history matrix. The 18/27-page reports are unchanged. */
(function(root){
  'use strict';
  const PRIORITY=['NVDA','AVGO','TSM','ASML','GOOGL','AAPL','AMZN','MSFT','META'];
  const METRICS=[
    ['price','Price (USD)'],['change','Price change (%)'],['iv30','IV 30D (%)'],
    ['iv60','IV 60D (%)'],['iv90','IV 90D (%)'],['rank','IV rank (%)'],
    ['pe','P/E trailing (x)'],['fpe','Forward P/E (x)']
  ];
  const MONTHS=[3,6,9,12,15,18];
  const ok=v=>typeof v==='number'&&Number.isFinite(v);
  const validDay=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&!Number.isNaN(Date.parse(date+'T00:00:00Z'));
  const diff=(later,earlier)=>(Date.parse(later)-Date.parse(earlier))/86400000;
  const sgt=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const shiftMonth=(date,months)=>{
    const x=new Date(date+'T00:00:00Z');
    // Match the last observed session in the historical calendar month.
    x.setUTCDate(1);x.setUTCMonth(x.getUTCMonth()-months+1);x.setUTCDate(0);
    return x.toISOString().slice(0,10);
  };
  const before=(dates,on)=>dates.findLast(d=>d<=on)||'';
  const valueMap=series=>new Map((series||[]).filter(p=>validDay(p?.[0])&&ok(p?.[1])));
  const ivValue=(row,index)=>ok(row?.iv?.[index]?.value)?row.iv[index].value:null;
  function rank(date,iv){
    const value=iv.get(date);
    if(!ok(value)||value<=0)return null;
    const dates=[...iv.keys()].filter(d=>d<=date&&diff(date,d)<=364).sort();
    // A standard rolling 52-week IV rank must not use a short 63-day lookback.
    if(dates.length<240||diff(date,dates[0])<357||dates.some((d,i)=>i&&diff(d,dates[i-1])>10))return null;
    const values=dates.map(d=>iv.get(d)),min=Math.min(...values),max=Math.max(...values);
    return max>min?(value-min)/(max-min)*100:null;
  }
  function point(map,date,monthly){
    if(map.has(date))return {value:map.get(date)};
    if(monthly){
      const prior=before([...map.keys()].filter(d=>d.slice(0,7)===date.slice(0,7)).sort(),date);
      // A prior dated source value from the same calendar month, never a daily synthetic P/E.
      if(prior)return {value:map.get(prior),reported:prior};
    }
    return {value:null};
  }
  function prepare(datasets,{asOf=sgt(),editionStamp=''}={}){
    if(!validDay(asOf))throw Error('Invalid report cutoff date');
    const map=new Map((datasets||[]).map(d=>[d.ticker,d]));
    const sessions=[...new Set(PRIORITY.flatMap(t=>(map.get(t)?.history?.rows||[])
      .filter(r=>validDay(r.date)&&r.date<=asOf&&ok(r.close)&&r.close>0).map(r=>r.date)))].sort();
    const closeDate=sessions.at(-1);
    if(!closeDate)throw Error('No matched Group 1 closing observations');
    const recent=sessions.slice(-30);
    const columns=recent.map(date=>({date,monthly:false,heading:''}));
    for(const months of MONTHS){
      const target=shiftMonth(closeDate,months),matched=before(sessions,target);
      columns.push({date:matched&&diff(target,matched)<=7?matched:'',target,monthly:true,heading:months+'M'});
    }
    const reports=PRIORITY.map(ticker=>{
      const data=map.get(ticker)||{},raw=data.history?.rows||[];
      const rows=new Map(raw.filter(r=>validDay(r.date)&&r.date<=asOf).map(r=>[r.date,r]));
      const close=d=>{const v=rows.get(d)?.close;return ok(v)&&v>0?v:null;};
      const iv30=new Map([...rows].flatMap(([d,r])=>ok(ivValue(r,0))?[[d,ivValue(r,0)]]:[]));
      const filingPE=valueMap(data.filingPE),pe=valueMap(data.trailing),fpe=valueMap(data.forward),iv60=valueMap(data.iv60);
      return {ticker,currency:'USD',logo:data.logo||null,lastClose:before([...rows].filter(([d,r])=>ok(r.close)&&r.close>0).map(([d])=>d).sort(),asOf),
        metrics:METRICS.map(([key,label])=>({key,label,cells:columns.map(c=>{
          if(!c.date)return {value:null};
          const row=rows.get(c.date),price=close(c.date);
          if(key==='price')return {value:price};
          if(key==='change'){
            const previous=sessions[sessions.indexOf(c.date)-1];
            const start=c.monthly?price:close(previous);
            const end=c.monthly?close(closeDate):price;
            // A missing exact prior close is not silently treated as a one-day return.
            return {value:ok(start)&&ok(end)&&start>0?(end/start-1)*100:null};
          }
          if(key==='iv30')return {value:ivValue(row,0)};
          // Independent 60-day provider sidecar; never relabel 180-day IV.
          if(key==='iv60')return {value:iv60.get(c.date)??null};
          if(key==='iv90')return {value:ivValue(row,1)};
          if(key==='rank')return {value:rank(c.date,iv30)};
          const existing=point(key==='pe'?pe:fpe,c.date,c.monthly);
          if(key!=='pe'||ok(existing.value)||!ok(price)||!filingPE.has(c.date))return existing;
          return {value:filingPE.get(c.date),derived:true};
        })}))};
    });
    return {asOf,editionStamp,closeDate,columns,reports,dailyCount:recent.length};
  }
  function heat(key,v,values){
    if(!ok(v))return '#A1AAA9';
    if(key==='change')return v>0?'#166534':v<0?'#B91C1C':'#475569';
    if((key==='pe'||key==='fpe')&&v<=0)return '#475569';
    const nums=values.filter(x=>(key!=='pe'&&key!=='fpe')||x>0);
    const min=Math.min(...nums),max=Math.max(...nums),t=max>min?(v-min)/(max-min):0.5;
    // Price has neutral/cyan levels; volatility/rank lower cyan to higher amber.
    if(key==='price')return t>=.66?'#0E7490':'#334155';
    if(key==='iv30'||key==='iv60'||key==='iv90'||key==='rank')
      return t<.34?'#0E7490':t>.66?'#92400E':'#334155';
    return t<.34?'#166534':t>.66?'#B91C1C':'#475569';
  }
  const trim=v=>v.includes('.')?v.replace(/0+$/,'').replace(/\.$/,''):v;
  function fmt(key,c){
    if(!ok(c?.value))return '-';
    let v=c.value,s;
    if(key==='price')s=trim(v.toFixed(v>=20?1:v>=1?2:4));
    else if(key==='change'){const n=Number(v.toFixed(1));s=(n>0?'+':'')+String(n);}
    else if(key==='rank')s=v.toFixed(0);
    else s=trim(v.toFixed(1));
    return (c.derived?'~':'')+s+(c.reported?'@'+c.reported.slice(8):'');
  }
  const dayLabel=d=>d?d.slice(8)+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(d.slice(5,7))-1]:'-';
  function render(PDF,snapshot){
    const doc=new PDF({format:'a3',orientation:'landscape',unit:'pt',compress:true,putOnlyUsedFonts:true,precision:2});
    const W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight();
    const edge=20,navy='#17364C',muted='#4E6470',blue='#DCEAF0',line='#CFD8D9',ivory='#FAF9F5';
    function text(value,x,y,size,colour,weight='normal',align='left'){
      doc.setFont('helvetica',weight).setFontSize(size);
      if(Array.isArray(colour))doc.setTextColor(...colour);else doc.setTextColor(colour);
      doc.text(String(value),x,y,{align});
    }
    function rect(x,y,w,h,fill){doc.setFillColor(fill).rect(x,y,w,h,'F');}
    function rule(x,y,x2,y2,color=line,width=.35){doc.setDrawColor(color).setLineWidth(width).line(x,y,x2,y2);}
    rect(0,0,W,H,ivory);
    text('MARKET INTEL  /  PRIORITY SHARES',edge,23,9.5,muted,'bold');
    text('Group 1  |  Share history matrix',edge,47,22,navy,'bold');
    text('US listings (USD) · Latest completed close: '+snapshot.closeDate+'  |  Report cutoff: '+snapshot.asOf+(snapshot.editionStamp?' · '+snapshot.editionStamp:''),edge,65,9.2,muted);
    text('9 shares · 8 metrics · A3 landscape',W-edge,45,11,navy,'bold','right');
    text('Heat fonts compare each row, not absolute investment quality.',W-edge,63,8.4,muted,'normal','right');
    const tickerW=52,metricW=89,tableX=edge,dataX=tableX+tickerW+metricW;
    const totalW=W-2*edge,sep=4,monthlyW=33,daysN=snapshot.dailyCount;
    const dailyW=(totalW-tickerW-metricW-6*monthlyW-sep)/Math.max(1,daysN);
    const top=78,headerH=30,rowH=(H-top-headerH-84)/72;
    const monthlyX=dataX+daysN*dailyW+sep;
    rect(tableX,top,totalW,headerH,navy);
    text('SHARE',tableX+6,top+19,7.3,'#FFFFFF','bold');
    text('METRIC',tableX+tickerW+5,top+19,7.3,'#FFFFFF','bold');
    text('LAST '+daysN+' COMPLETED OBSERVED US SESSIONS',dataX+daysN*dailyW/2,top+9,8,'#FFFFFF','bold','center');
    rect(dataX+(daysN-1)*dailyW,top+11,dailyW,headerH-11,'#0E7490');
    text('TRAILING DATE POINTS',monthlyX+3*monthlyW,top+9,8,'#FFFFFF','bold','center');
    const loc=c=>c<daysN?{x:dataX+c*dailyW,w:dailyW}:{x:monthlyX+(c-daysN)*monthlyW,w:monthlyW};
    snapshot.columns.forEach((c,i)=>{
      const {x,w}=loc(i);
      text(c.monthly?c.heading:dayLabel(c.date),x+w/2,top+19,6.7,'#FFFFFF','bold','center');
      if(c.monthly)text(dayLabel(c.date),x+w/2,top+26,5.9,'#D6EBF2','normal','center');
    });
    let y=top+headerH;
    snapshot.reports.forEach((r,g)=>{
      const groupTop=y,fill=g%2?'#F2F5F4':'#FFFFFF';
      rect(tableX,y,totalW,rowH*8,fill);
      rect(tableX,y,tickerW,rowH*8,g%2?'#DBE9EB':'#E6EEF1');
      rect(dataX+(daysN-1)*dailyW,y,dailyW,rowH*8,'#E7F1F3');
      if(r.logo){try{doc.addImage(r.logo,'PNG',tableX+9,y+4,24,24,'matrix-'+r.ticker,'FAST');}catch{}}
      text(r.ticker,tableX+5,y+rowH*3.7,10,navy,'bold');
      text('USD',tableX+5,y+rowH*4.85,6.7,muted);
      text(r.lastClose?dayLabel(r.lastClose):'No close',tableX+5,y+rowH*5.7,5.8,muted);
      r.metrics.forEach(row=>{
        text(row.label,tableX+tickerW+5,y+rowH*.73,7.0,navy,'bold');
        const values=row.cells.map(x=>x.value).filter(ok);
        row.cells.forEach((cell,i)=>{
          const {x,w}=loc(i),val=fmt(row.key,cell);
          let size=7.0;
          doc.setFont('helvetica','bold').setFontSize(size);
          if(doc.getTextWidth(val)>w-1.7)size=Math.max(5.5,size*(w-1.7)/doc.getTextWidth(val));
          text(val,x+w/2,y+rowH*.73,size,heat(row.key,cell.value,values),ok(cell.value)?'bold':'normal','center');
        });
        rule(tableX+tickerW,y+rowH,W-edge,y+rowH,line,.22);
        y+=rowH;
      });
      rule(tableX,groupTop+8*rowH,W-edge,groupTop+8*rowH,'#91A6AD',.65);
    });
    rule(dataX-1,top+headerH,dataX-1,y,'#91A6AD',.65);
    rule(monthlyX-sep/2,top+headerH,monthlyX-sep/2,y,'#577D8F',1.1);
    const foot=y+13;
    text('Returns: daily = exact prior session close-to-close; 3–18M = latest close versus last observed session in target calendar month. Price levels in USD (not total return).',edge,foot,8,navy);
    text('IV = dated mean options volatility; independent 60D sidecar. IV Rank = 52-week 30D rank only with sufficient full-year coverage.',edge,foot+12,7.5,muted);
    text('P/E uses archived TTM first. ~ = estimate from that close and earlier filed TTM EPS. Forward P/E uses dated BOS estimates. @DD identifies a prior report day that month.',edge,foot+24,7.5,muted);
    text('Sources: Market Intel daily closing archive, AlphaQuery option statistics, NVIDIA Historical, issuer filings via FCN Research, Bank of Singapore reports. Dates above cells are actual observed session dates.',edge,foot+36,7.5,muted);
    text('Font heat: price neutral/cyan; IV/rank cyan low, amber high; positive P/E green low, red high; gains green, losses red. Dashes = missing, not zero.',edge,foot+48,7.5,muted);
    doc.setProperties({title:'Market Intel | Group 1 Share History Matrix',author:'Market Intel',subject:'Cutoff '+snapshot.asOf});
    return doc;
  }
  let libraryPromise;
  function library(){
    if(root.jspdf?.jsPDF)return Promise.resolve(root.jspdf.jsPDF);
    return libraryPromise??=new Promise((resolve,reject)=>{
      const lib=document.createElement('script');
      lib.src=new URL('vendor/jspdf-4.2.0.umd.min.js',document.baseURI);
      lib.onload=()=>root.jspdf?.jsPDF?resolve(root.jspdf.jsPDF):reject(Error('PDF library unavailable'));
      lib.onerror=()=>{lib.remove();reject(Error('PDF library unavailable'));};
      document.head.append(lib);
    }).catch(error=>{libraryPromise=null;throw error;});
  }
  function logo(ticker){
    if(typeof Image==='undefined'||!root.document)return Promise.resolve(null);
    return new Promise(resolve=>{
      const img=new Image();let timer;
      const finish=value=>{clearTimeout(timer);img.onload=img.onerror=null;resolve(value);};
      img.onload=()=>{
        try{
          const canvas=document.createElement('canvas');canvas.width=canvas.height=72;
          const ctx=canvas.getContext('2d'),s=72/Math.max(img.naturalHeight,img.naturalWidth);
          const w=img.naturalWidth*s,h=img.naturalHeight*s;
          ctx.drawImage(img,(72-w)/2,(72-h)/2,w,h);finish(canvas.toDataURL('image/png'));
        }catch{finish(null);}
      };
      img.onerror=()=>finish(null);
      timer=setTimeout(()=>finish(null),3500);
      img.src=new URL('assets/company-logos/'+(ticker==='GOOGL'?'GOOG':ticker)+'.webp',document.baseURI);
    });
  }
  async function generate({asOf=sgt(),editionStamp='',progress=()=>{}}={}){
    const batch=root.EquityBatch;
    if(!batch?.matrix)throw Error('Group 1 matrix data unavailable');
    const results=[];
    for(const [i,ticker] of PRIORITY.entries()){
      progress('Preparing Group 1 cover ('+(i+1)+'/9): '+ticker+'...');
      try{const [data,mark]=await Promise.all([batch.matrix(ticker),logo(ticker)]);results.push({...data,logo:mark});}
      catch{results.push({ticker,history:{rows:[]},trailing:[],forward:[]});}
    }
    const snapshot=prepare(results,{asOf,editionStamp});
    const doc=render(await library(),snapshot);
    if(doc.getNumberOfPages()!==1)throw Error('Unexpected cover page count');
    return {blob:doc.output('blob'),filename:'market-intel-group-1-cover-'+asOf+'.pdf',snapshot};
  }
  const api={prepare,render,generate,priority:PRIORITY};
  root.EquityMatrixReport=api;
  if(typeof module!=='undefined')module.exports=api;
  const button=root.document?.getElementById('vol-batch-cover'),note=root.document?.getElementById('vol-batch-progress');
  if(button&&note){
    button.addEventListener('click',async()=>{
      const batch=root.EquityBatch;
      if(!batch?.matrix)return;
      batch.busy(true);
      try{
        const {blob,filename,snapshot}=await generate({asOf:batch.config().date||sgt(),progress:s=>{note.textContent=s;}});
        const link=document.createElement('a');
        link.href=URL.createObjectURL(blob);link.download=filename;
        document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        const missing=snapshot.reports.filter(r=>!r.lastClose).map(r=>r.ticker);
        note.textContent='Group 1 cover · 1 A3 page · '+Math.ceil(blob.size/1024)+' KB'+(missing.length?' · Missing price history: '+missing.join(', '):'');
      }catch(error){
        console.error(error);
        note.textContent='Group 1 cover unavailable. Please retry after data refresh.';
      }finally{batch.busy(false);}
    });
  }
})(typeof window==='undefined'?globalThis:window);
