(function(){
  'use strict';
  const {short,plot,number}=window.EquityPlots;
  const trigger=document.getElementById('vol-pdf'),note=document.getElementById('vol-feedback');
  let loading,hide;
  function library(){
    if(window.jspdf?.jsPDF)return Promise.resolve(window.jspdf.jsPDF);
    return loading??=new Promise((resolve,reject)=>{
      const lib=document.createElement('script');
      lib.src=new URL('vendor/jspdf-4.2.0.umd.min.js',document.baseURI);
      lib.onload=()=>window.jspdf?.jsPDF?resolve(window.jspdf.jsPDF):reject(Error('PDF library unavailable'));
      lib.onerror=()=>{lib.remove();reject(Error('PDF library unavailable'));};
      document.head.append(lib);
    }).catch(error=>{loading=null;throw error;});
  }
  function companyLogo(){
    const img=document.getElementById('vol-logo');
    if(!img?.complete||!img.naturalWidth)return null;
    try{
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=72;
      const ctx=canvas.getContext('2d'),s=72/Math.max(img.naturalHeight,img.naturalWidth);
      const w=img.naturalWidth*s,h=img.naturalHeight*s;
      ctx.drawImage(img,(72-w)/2,(72-h)/2,w,h);
      return canvas.toDataURL('image/png');
    }catch{return null;}
  }
  function report(PDF,data,logo){
    const pdf=new PDF({format:'a4',unit:'pt',compress:true,putOnlyUsedFonts:true,precision:2});
    const W=pdf.internal.pageSize.getWidth(),edge=26,inner=W-edge*2,gap=12,half=(inner-gap)/2;
    const navy='#13334b',muted='#455e70',rule='#cfdee4';
    const clean=s=>String(s).replace(/[–—−]/g,'-').replace(/[^\x20-\xff]/g,' ');
    pdf.setProperties({title:`${data.ticker} | Price, valuation and volatility`,author:'Market Intel'});
    function txt(s,x,y,n,c=navy,bold=false,align='left',max=inner){
      pdf.setFont('helvetica',bold?'bold':'normal').setFontSize(n).setTextColor(c);
      let text=clean(s),w=pdf.getTextWidth(text);
      if(w>max){
        pdf.setFontSize(Math.max(n*.82,n*max/w));
        while(text.length>3&&pdf.getTextWidth(text)>max)text=text.slice(0,-4)+'...';
      }
      pdf.text(text,x,y,{align});
    }
    function line(x,y,a,b,c,width,dash=''){
      pdf.setDrawColor(c).setLineWidth(width).setLineDashPattern(dash?dash.split(' ').map(Number):[],0).line(x,y,a,b);
    }
    function paint(graph,ox,oy){
      pdf.setLineJoin('round').setLineCap('round');
      for(const [type,x,y,a,b,c,d,e] of graph.cmds){
        if(type==='line')line(x+ox,y+oy,a+ox,b+oy,c,d,e);
        if(type==='text')txt(a,x+ox,y+oy,e,b,d>=600,c==='middle'?'center':c==='end'?'right':'left');
        if(type==='rect'&&a>0&&b>0)pdf.setFillColor(c).rect(ox+x,oy+y,a,b,'F');
        if(type==='circle')pdf.setLineDashPattern([],0).setLineWidth(d).setDrawColor(c).setFillColor(b).circle(x+ox,y+oy,a,'FD');
        if(type==='path'||type==='area'){
          const fill=type==='area';
          if(fill)pdf.setFillColor('#eff7f8');
          else pdf.setLineWidth(a).setDrawColor(y).setLineDashPattern(b?b.split(' ').map(Number):[],0);
          const deltas=x.slice(1).map(([px,py],i)=>[px-x[i][0],py-x[i][1]]);
          pdf.lines(deltas,ox+x[0][0],oy+x[0][1],[1,1],fill?'F':'S',fill);
        }
      }
      pdf.setLineDashPattern([],0);
    }
    function header(title,details){
      if(logo)pdf.addImage(logo,'PNG',edge,23,31,31,'issuer','FAST');
      const x=edge+(logo?39:0);
      txt(data.name+'  /  '+data.ticker,x,36,17,navy,true,'left',inner-171);
      txt(title,x,52,10,muted);
      txt('MARKET INTEL',W-edge,34,10,'#0e7490',true,'right');
      txt('As of '+short(data.asOf),W-edge,51,10,muted,false,'right');
      line(edge,65,W-edge,65,rule,.85);
      txt(details,edge,81,9,muted);
      txt(data.ticker+'    /    '+title,edge,818,9,muted);
      txt(pdf.getNumberOfPages()+'  /  '+(data.financial.length?2:1),W-edge,818,9,muted,false,'right');
    }
    function panel(m,x,y,w,h){
      pdf.setDrawColor(rule).setLineWidth(.7).roundedRect(x,y,w,h,7,7);
      const vol=m.kind==='vol',bar=m.bars;
      const title=m.title+(m.kind==='multiple'?'':'  ·  '+m.unit);
      const last=m.series[0]?.points.at(-1);
      txt(title,x+11,y+19,bar?10:12,navy,true,'left',w-(vol?20:101));
      if(!vol&&last)txt([m.value,m.returnText].filter(Boolean).join('    '),x+w-11,y+19,bar?11:13,m.series[0].color,true,'right',w*.42);
      if(!m.range){
        const msg=vol?'No dated '+m.title.toLowerCase()+' readings in this period.':m.empty||'No data for this period.';
        txt(msg,x+11,y+42,9,muted,false,'left',w-22);return;
      }
      const offset=vol?52:28;
      if(vol){
        m.series.forEach((s,i)=>{
          const p=s.points.at(-1),dx=x+12+i*(w-20)/m.series.length;
          line(dx,y+36,dx+16,y+36,s.color,1.9,s.dash);
          txt(s.name+'  '+(p?number(p[1],'vol')+'  ·  '+short(p[0]):'—'),dx+22,y+39,9,s.color,true,'left',(w-20)/m.series.length-26);
        });
      }
      const detail=!!m.detail,mainWidth=detail?(w-34)*.62:w-22;
      const graph=plot(m,mainWidth,h-offset-26,{...data.settings,font:Math.min(10,Math.max(8.5,data.settings.font*.68)),
        line:Math.max(1.1,data.settings.line*.62),weight:data.settings.weight});
      if(graph)paint(graph,x+11,y+offset);
      if(detail){
        const dx=x+mainWidth+25;
        line(dx-7,y+offset,dx-7,y+h-26,rule,.6);
        txt('All three tenors',dx+4,y+offset+9,9,navy,true);
        const close=plot(m.detail,w-mainWidth-38,h-offset-54,{...data.settings,font:8.5,line:1.8,hilo:0,weight:500});
        if(close)paint(close,dx,y+offset+15);
        txt(m.detail.range,dx+4,y+h-25,8,muted);
      }
      const label=m.bars?m.source.replace('Fiscal ','')+'   ·   '+m.range:m.range;
      txt(label,x+11,y+h-10,8.5,muted,false,'left',bar?w-20:w*.57);
      if(!bar)txt(m.source,x+w-11,y+h-10,8.5,muted,false,'right',w*.38);
    }
    const [price,pe,pb,vol]=data.charts;
    header('Price, valuation & volatility',data.period+'   /   '+(data.settings.hilo?data.interval+' highs and lows':'Highs and lows off')+'   /   '+(data.info||'Exchange closing prices'));
    const emptyVol=!vol.range,emptyRatios=!pe.range&&!pb.range;
    const priceHeight=247+(emptyVol?88:0)+(emptyRatios?70:0);
    const ratioHeight=emptyRatios?66:emptyVol?266:185;
    panel(price,edge,94,inner,priceHeight);
    const ratioTop=94+priceHeight+gap;
    panel(pe,edge,ratioTop,half,ratioHeight);
    panel(pb,edge+half+gap,ratioTop,half,ratioHeight);
    const volTop=ratioTop+ratioHeight+gap;
    panel(vol,edge,volTop,inner,797-volTop);
    if(data.financial.length){
      pdf.addPage();
      const freq=data.frequency==='annual'?'Annual':'Quarterly';
      header('Financial statements',freq+'   /   Fiscal period ends   /   Company filings in USD');
      const groups=[...new Set(data.financial.map(m=>m.group))];
      const rows=groups.reduce((sum,g)=>sum+Math.ceil(data.financial.filter(m=>m.group===g).length/2),0);
      const height=Math.min(305,(703-24*groups.length-10*rows)/rows);
      let y=93;
      for(const g of groups){
        txt(g,edge,y+11,11,navy,true);
        y+=21;
        const items=data.financial.filter(m=>m.group===g);
        for(let i=0;i<items.length;i+=2){
          panel(items[i],edge,y,items[i+1]?half:inner,height);
          if(items[i+1])panel(items[i+1],edge+half+gap,y,half,height);
          y+=height+10;
        }
      }
    }
    return pdf.output('blob');
  }
  function feedback(message){
    clearTimeout(hide);note.textContent=message;note.hidden=false;
    hide=setTimeout(()=>note.hidden=true,5000);
  }
  trigger.addEventListener('click',async()=>{
    const view=window.EquityReportData?.();
    if(!view)return;
    const logo=companyLogo();
    trigger.disabled=true;
    try{
      const blob=report(await library(),view,logo);
      const link=document.createElement('a');
      link.download=window.MarketIntelPdfNames?.filename({section:'Shares',subsection:view.ticker,type:'Dashboard',
        title:'Price and volatility',edition:view.asOf,editionType:'As of'})||`${view.ticker}-share-history-${view.asOf}.pdf`;
      link.href=URL.createObjectURL(blob);document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      feedback(`${view.ticker} PDF · ${view.financial.length?'2 pages':'1 page'} · ${Math.ceil(blob.size/1024)} KB`);
    }catch(error){
      feedback('Could not create the PDF. Check your connection and try again.');
      console.error(error);
    }finally{trigger.disabled=!window.EquityReportData;}
  });
})();

