const vendor = file => new URL('./vendor/' + file, import.meta.url).href;
const shared = file => new URL('../pdf-merge/vendor/' + file, import.meta.url).href;
let reader;
const loadingTasks=new WeakMap();
export async function release(doc) {
  const task=loadingTasks.get(doc);
  if(task){loadingTasks.delete(doc);await task.destroy().catch(()=>{});}
}
const scripts = new Map();

export function library(file) {
  if (!scripts.has(file)) scripts.set(file, new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = vendor(file);
    tag.onload = resolve;
    tag.onerror = () => {
      scripts.delete(file);
      reject(Error('Could not load the conversion software. Check your connection and retry.'));
    };
    document.head.append(tag);
  }));
  return scripts.get(file);
}
export async function openPDF(bytes) {
  reader ??= await import('../pdf-merge/vendor/pdf.min.mjs');
  reader.GlobalWorkerOptions.workerSrc = shared('pdf.worker.min.mjs');
  const task = reader.getDocument({
    data: bytes.slice(), isEvalSupported: false, enableXfa: false,
    cMapUrl: shared('cmaps/'), cMapPacked: true, standardFontDataUrl: shared('standard_fonts/'),
    wasmUrl: shared('wasm/'), useWorkerFetch: true
  });
  try {
    const doc=await task.promise;
    loadingTasks.set(doc,task);
    return doc;
  }
  catch (err) {
    await task.destroy().catch(() => {});
    throw Error(err.name === 'PasswordException' ? 'This PDF is protected. Choose an unlocked copy.' :
      'Cannot open this PDF. Check the file or try saving a fresh copy.');
  }
}

export function pageList(value, count) {
  if (!value.trim()) return Array.from({length:count},(_,i) => i + 1);
  const wanted = new Set();
  for (const token of value.split(',')) {
    const m = token.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    const start = Number(m?.[1]), end = Number(m?.[2] || start);
    if (!m || start < 1 || end > count || end < start)
      throw Error('Choose pages from 1 to ' + count + '. Use a range like 1-3, 5.');
    for (let i=start; i<=end; i++) wanted.add(i);
  }
  return [...wanted].sort((a,b)=>a-b);
}

export async function raster(page, longEdge, pixelLimit=7400000) {
  const {width:w, height:h} = page.getViewport({scale:1});
  const scale = Math.min(longEdge / Math.max(w,h), Math.sqrt(pixelLimit / w / h));
  const viewport = page.getViewport({scale});
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const canvasContext = canvas.getContext('2d', {alpha:false});
  await page.render({canvasContext, viewport, background:'#fff'}).promise;
  return {canvas, scale};
}

const clean = s => s.replace(/[\u0000-\u0008\u000b-\u001f\ufffe\uffff]/g,'').trim();
export function median(items) {
  const copy = [...items].sort((a,b)=>a-b);
  return copy[Math.floor(copy.length/2)] || 10;
}

// Cell boundaries are based on visible gaps, not PDF text-run boundaries.
export function layout(words) {
  const bands = [];
  const sorted = words.filter(w=>w.text && Number.isFinite(w.x+w.y+w.w+w.h))
    .sort((a,b)=>a.y-b.y || a.x-b.x);
  for (const word of sorted) {
    let row = bands.at(-1);
    if (!row || Math.abs(row.y-word.y) > Math.max(1.7,Math.min(row.h,word.h)*.52)) {
      row = {y:word.y,h:word.h,words:[]};
      bands.push(row);
    }
    row.words.push(word);
  }
  const rows = bands.map(band => {
    const cells = [];
    for (const word of band.words.sort((a,b)=>a.x-b.x)) {
      const end = cells.at(-1);
      const gap = end ? word.x - (end.x + end.w) : Infinity;
      const em = end ? Math.min(end.h,word.h) : word.h;
      if (end && gap < Math.max(4,em*1.12)) {
        if (end.text===word.text && Math.abs(word.x-end.x)<1) continue;
        const space = gap > em*.14 && !(/[\u3400-\u9fff]$/.test(end.text) && /^[\u3400-\u9fff]/.test(word.text));
        end.text += (space?' ':'') + word.text;
        end.w = Math.max(end.w,word.x+word.w-end.x);
        end.h = Math.max(word.h,end.h);
      } else cells.push({...word});
    }
    return {cells,y:band.y,h:median(cells.map(c=>c.h)),values:cells.map(c=>c.text)};
  });
  // Find neighbouring tabular rows. Preserve empty cells using the densest row as guides.
  const groups=[];
  for (let i=0;i<rows.length;) {
    if (rows[i].cells.length < 2) { i++; continue; }
    let j=i+1;
    while (j<rows.length && rows[j].cells.length>1 &&
           rows[j].y-rows[j-1].y < Math.max(rows[j].h,rows[j-1].h)*4.5) j++;
    const block=rows.slice(i,j);
    const guide = block.reduce((a,b)=>a.cells.length>=b.cells.length?a:b).cells;
    if (block.length >= 2 && guide.length<=60) {
      const edges = guide.slice(1).map((c,k)=>(guide[k].x+guide[k].w+c.x)/2);
      for (const row of block) {
        row.group=groups.length;
        if (row.cells.length===guide.length) continue;
        const values=Array(guide.length).fill('');
        let last=-1;
        for (let k=0;k<row.cells.length;k++) {
          const c=row.cells[k];
          const next=edges.findIndex(edge=>c.x+c.w/2<edge);
          const col=Math.min(guide.length-row.cells.length+k,Math.max(last+1,next<0?guide.length-1:next));
          values[col]=c.text;
          last=col;
        }
        row.values=values;
      }
      block[0].header=!block[0].values.slice(1).some(v=>/\d/.test(v));
      groups.push(block);
    }
    i=j;
  }
  return {rows,groups};
}

export async function textInfo(page) {
  const vp=page.getViewport({scale:1});
  const data=await page.getTextContent();
  const words=[];
  let rotated=0;
  for(const item of data.items) {
    if(!item.str?.trim()) continue;
    const [a,b,c,d,x,y]=reader.Util.transform(vp.transform,item.transform);
    const h=Math.hypot(c,d) || item.height || 10;
    const w=Math.abs(item.width*vp.scale);
    const text=clean(item.str);
    if(Math.abs(b)>Math.abs(a) || a<0) rotated+=text.length;
    // Some producers put the entire row in one run separated by literal spaces.
    const pieces=[...text.matchAll(/\S(?:.*?\S)?(?=\s{3,}|$)/gu)];
    if(pieces.length>1) {
      for (const p of pieces) words.push({x:x+w*p.index/text.length,y,h,w:w*p[0].length/text.length,text:p[0]});
    } else words.push({x,y,h,w,text});
  }
  const chars=words.reduce((n,c)=>n+c.text.length,0);
  let scan=!chars || rotated>chars*.25;
  if (!scan && chars<100) {
    const ops=await page.getOperatorList();
    const ids=reader.OPS;
    scan=ops.fnArray.some((fn,k)=>{
      if(fn===ids.paintImageXObject) return ops.argsArray[k][1]*ops.argsArray[k][2]>=vp.width*vp.height*.55;
      if(fn===ids.paintInlineImageXObject) return ops.argsArray[k][0].width*ops.argsArray[k][0].height>=vp.width*vp.height*.55;
      return false;
    });
  }
  return {number:page.pageNumber,width:vp.width,height:vp.height,words,chars,scan};
}

export async function readPages(doc,pages,opts,progress,signal) {
  let worker;
  const items=[];
  const destroy=()=>{if(worker){worker.terminate();worker=null;}};
  signal.addEventListener('abort',destroy);
  try {
    for(const [index,n] of pages.entries()) {
      signal.throwIfAborted();
      const step=(f,msg)=>progress((index+f)/pages.length,msg+' · page '+n);
      step(0,'Reading');
      const page=await doc.getPage(n);
      const info=await textInfo(page);
      let words=info.words, method='PDF text', confidence;
      if(opts.ocr==='force'||(opts.ocr==='auto'&&info.scan)) {
        if(!worker) {
          step(.06,'Loading text recognition');
          await library('tesseract.min.js');
          signal.throwIfAborted();
          worker=await Tesseract.createWorker(opts.lang,1,{
            workerPath:vendor('worker.min.js'),workerBlobURL:false,
            corePath:vendor('tesseract-core-lstm.wasm.js'),langPath:vendor(''),
            gzip:false,cacheMethod:'none',errorHandler:()=>{}
          });
          signal.throwIfAborted();
          await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
        }
        step(.2,'Recognising text');
        const {canvas,scale}=await raster(page,opts.lang.includes('chi_sim')?2000:2650);
        try {
          const {data}=await worker.recognize(canvas,{}, {blocks:true,text:true});
          const recognized=[];
          for (const block of data.blocks||[]) for (const para of block.paragraphs||[])
            for (const line of para.lines||[]) for (const word of line.words||[]) {
              const {x0,x1,y0,y1}=word.bbox;
              recognized.push({x:x0/scale,y:line.bbox.y1/scale,w:(x1-x0)/scale,
                h:Math.max((y1-y0)/scale,2),text:clean(word.text)});
            }
          if (recognized.length || !info.chars || opts.ocr==='force') {
            words=recognized;
            method='OCR';
            confidence=Math.round(data.confidence);
          }
        } finally {canvas.width=canvas.height=0;}
      }
      const {rows,groups}=layout(words);
      items.push({number:n,width:info.width,height:info.height,rows,groups,method,confidence});
      page.cleanup();
      step(1,'Read');
    }
  } finally {signal.removeEventListener('abort',destroy);destroy();}
  return items;
}

export async function samplePDF(){
  const doc=await PDFLib.PDFDocument.create();
  const font=await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const p=doc.addPage([595,530]);
  const navy=PDFLib.rgb(.11,.2,.36);
  const text=(s,x,y,size=14,strong=false)=>p.drawText(s,{x,y:530-y,size,font:strong?bold:font,color:navy});
  text('EXAMPLE   /   DIGITAL PDF',42,56,11,true);
  text('Project costs',42,108,32,true);
  text('Illustrative amounts in SGD',42,140);
  const rows=[['Project','Budget','Spent'],['Design','12,500.00','8,750.00'],['Research','8,000.00','4,500.00'],['Testing','6,000.00','3,000.00']];
  rows.forEach((r,i)=>{
    p.drawRectangle({x:42,y:530-215-i*40,width:511,height:40,color:i%2?PDFLib.rgb(.97,.98,.99):PDFLib.rgb(.91,.94,.99)});
    r.forEach((s,k)=>text(s,[55,270,425][k],200+i*40,14,!i));
  });
  text('Page 2 contains the same figures as a scan.',42,415,13);
  const c=document.createElement('canvas');
  c.width=1785;c.height=1590;
  const ctx=c.getContext('2d');
  ctx.scale(3,3);ctx.fillStyle='#fff';ctx.fillRect(0,0,595,530);ctx.fillStyle='#162d47';
  ctx.font='bold 28px Arial';ctx.fillText('Project costs',45,93);
  ctx.font='17px Arial';ctx.fillText('Sample scan in SGD',45,136);
  rows.forEach((r,i)=>r.forEach((s,k)=>ctx.fillText(s,[45,260,417][k],214+i*45)));
  ctx.fillText('Illustrative figures only',45,445);
  const jpg=await doc.embedJpg(c.toDataURL('image/jpeg',.99));
  doc.addPage([595,530]).drawImage(jpg,{x:0,y:0,width:595,height:530});
  return new File([await doc.save()],'Sample project costs.pdf',{type:'application/pdf'});
}
