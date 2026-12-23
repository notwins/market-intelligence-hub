import {openPDF,release,pageList,raster,textInfo,readPages,samplePDF} from './read.js';
import {word,excel,powerpoint,numeric} from './office.js';
import {optimise,remake} from './reduce.js';

const $=id=>document.getElementById(id);
const formats={
  word:['Word document','docx','Convert to Word'],
  excel:['Excel workbook','xlsx','Convert to Excel'],
  powerpoint:['PowerPoint deck','pptx','Convert to PowerPoint'],
  compress:['Smaller PDF','pdf','Reduce PDF size']
};
const state={doc:null,bytes:null,name:'',type:'word',view:'source',page:1,items:[],output:null,url:null};
let job, sequence=0;
const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
const status=(s,cls='')=>{$('status').className=cls;$('status').textContent=s;};
const progress=(part,msg)=>{if(job&&!job.signal.aborted){$('progress').value=Math.min(100,Math.max(0,100*part));status(msg+'…');}};
const options=()=>({
  type:state.type, ppt:$('ppt').value,excel:$('excel').value,numbers:$('numbers').checked,
  ocr:$('ocr').value,lang:$('lang').value, strategy:$('strategy').value,quality:$('quality').value
});
const hasText=o=>o.type==='compress'?o.strategy!=='keep':o.type!=='powerpoint'||o.ppt==='text';
function downloadName() {
  const name=($('name').value.trim()||'Converted').replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').replace(/\.(docx|xlsx|pptx|pdf)$/i,'');
  $('download').download=name+'.'+formats[state.type][1];
}
function dispose() {
  if(state.url) URL.revokeObjectURL(state.url);
  void release(state.output);
  state.output=null;state.url=null;state.items=[];
  $('download').removeAttribute('href');
  $('ready').hidden=$('result').hidden=$('data').hidden=true;
  $('grid').replaceChildren();
  if(state.view!=='source') {
    state.view='source';
    if(state.doc)show('source',state.page);
  }
}
function configure(newName=false) {
  dispose();
  state.type=Object.hasOwn(formats,location.hash.slice(1))?location.hash.slice(1):'word';
  const o=options(), shrink=o.type==='compress',method=o.strategy;
  for(const a of $('choices').children) {
    if(a.hash==='#'+o.type)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  const [title,ext,action]=formats[o.type];
  $('title').textContent=shrink?'Reduce PDF size':'Convert a PDF';
  $('lead').textContent=shrink?'Keep the page layout or rebuild a scan using just its text and tables.':'Turn a PDF into an Office file, or make a smaller copy for sharing.';
  $('output').textContent=title;
  $('suffix').textContent=$('format').textContent='.'+ext;
  $('action').textContent=shrink&&method==='search'?'Create searchable PDF':shrink&&method==='rebuild'?'Rebuild text PDF':action;
  $('pptSettings').hidden=o.type!=='powerpoint';
  $('excelSettings').hidden=o.type!=='excel';
  $('compressSettings').hidden=!shrink;
  $('qualityField').hidden=method==='rebuild';
  $('readSettings').hidden=!hasText(o);
  $('languageField').hidden=o.ocr==='off';
  $('rangeField').hidden=shrink;
  $('nameField').hidden=!state.doc;
  $('run').disabled=!state.doc||!!job;
  if(newName&&state.doc)$('name').value=state.name+(shrink?{keep:' - smaller',search:' - searchable',rebuild:' - text'}[method]:'');
  downloadName();
  $('note').classList.toggle('warn',shrink && method!=='keep');
  $('note').textContent={
    word:'Recreates paragraphs and simple tables. Pictures and complex layouts are omitted.',
    excel:'Columns are inferred from spacing. Check decimal points, totals and column alignment.',
    powerpoint:o.ppt==='picture'?'Preserves the page appearance as an image. Text on the slide cannot be edited.':'Moves text into editable boxes. Artwork is omitted. Pages without readable text stay as pictures.',
    compress:{
      keep:'Reduces eligible photos and scans while keeping existing text and vector graphics. Image detail may soften.',
      search:'Compresses scans and adds a searchable text layer. Existing text pages keep their layout. Links, forms and signatures may be lost. Size may increase.',
      rebuild:'Keeps recognised text and table values only. Removes images, charts, signatures and links. Verify every amount against the original.'
    }[method]
  }[o.type];
  status(state.doc?'':'Add a PDF to start. Unlock protected files first.');
}
function lock(active) {
  for(const id of ['controls','clear','pick','sample','input'])$(id).disabled=active;
  $('run').disabled=active||!state.doc;
  $('busy').hidden=!active;
  $('cancel').disabled=false;
  $('choices').inert=active;
}
async function process(fn) {
  if(job)return;
  const controller=job=new AbortController();
  const signal=controller.signal;
  lock(true);
  $('progress').removeAttribute('value');
  try {
    await Promise.race([fn(signal),new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))]);
  } catch(error) {
    status(signal.aborted?'Cancelled. The original file is unchanged.':
      (error.message||'Could not create this file. Try a smaller page range.'),signal.aborted?'':'error');
  } finally {
    job=null;lock(false);
    const route=Object.hasOwn(formats,location.hash.slice(1))?location.hash.slice(1):'word';
    if(route!==state.type)configure(true);
  }
}
function clearFile() {
  sequence++;
  void release(state.doc);
  state.doc=null;state.bytes=null;state.name='';state.page=1;
  dispose();
  $('file').textContent=$('name').value=$('range').value=$('input').value='';
  $('viewer').hidden=true;$('drop').hidden=false;
  $('canvas').width=$('canvas').height=0;
  $('paper').classList.remove('large');$('zoom').textContent='Enlarge';$('zoom').setAttribute('aria-pressed','false');
  configure(true);
}
async function loadFile(file,signal) {
  if(!file)return;
  status('Opening PDF…');
  if(file.size===0)throw Error('This file is empty.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  if(!new TextDecoder().decode(bytes.subarray(0,1024)).includes('%PDF-'))throw Error('Choose a valid PDF file.');
  const doc=await openPDF(bytes);
  if(signal.aborted){await release(doc);return;}
  clearFile();
  state.doc=doc;state.bytes=bytes;state.name=file.name.replace(/\.pdf$/i,'');
  $('file').textContent=file.name;
  $('meta').textContent=size(bytes.length)+'  ·  '+doc.numPages+(doc.numPages===1?' page':' pages');
  $('viewer').hidden=false;$('drop').hidden=true;
  $('range').placeholder='All '+doc.numPages+(doc.numPages===1?' page':' pages')+'  ·  e.g. '+(doc.numPages>3?'1-3, '+doc.numPages:'1');
  configure(true);
  await show('source',1);
}
function table(item) {
  const grid=$('grid');
  grid.replaceChildren();
  if(!item.rows.length){grid.textContent='No text detected on this page.';return;}
  const t=document.createElement('table');
  t.setAttribute('aria-label','Recognised values for page '+item.number);
  for(const row of item.rows) {
    const tr=t.insertRow();
    if(row.header)tr.classList.add('header');
    for(const v of row.values){
      const td=tr.insertCell();
      td.textContent=v;
      if(numeric(v))td.className='num';
    }
  }
  grid.append(t);
}
async function show(view='source',number=state.page) {
  const ticket=++sequence;
  const doc=view==='result'?state.output:state.doc;
  if(!doc)return;
  const n=Math.max(1,Math.min(doc.numPages,Math.trunc(number)||1));
  state.page=n;state.view=view;
  for(const id of ['source','data','result'])$(id).setAttribute('aria-pressed',String(id===view));
  $('page').max=doc.numPages;$('page').value=n;
  $('total').textContent='/ '+doc.numPages;
  $('prev').disabled=n===1;$('next').disabled=n===doc.numPages;
  $('paper').scrollTo(0,0);
  $('grid').hidden=view!=='data';$('canvas').hidden=view==='data';$('zoom').hidden=view==='data';
  if(view==='data') {
    const item=state.items.find(p=>p.number===n);
    if(item)table(item);else $('grid').textContent='Page '+n+' was outside the selected range.';
    $('kind').textContent=item?item.method+(item.method==='OCR'?' · '+item.confidence+'% reported confidence':'')+' · '+item.rows.length+' rows':'';
    return;
  }
  $('kind').textContent='Loading preview…';
  const canvas=$('canvas');
  canvas.width=canvas.height=0;
  try {
    const page=await doc.getPage(n);
    const {canvas:img}=await raster(page,1550,2600000);
    if(ticket!==sequence)return;
    canvas.width=img.width;canvas.height=img.height;
    canvas.getContext('2d').drawImage(img,0,0);
    img.width=img.height=0;
    const info=await textInfo(page);
    if(ticket!==sequence)return;
    $('kind').textContent=info.chars&&!info.scan?'Selectable text · '+info.chars.toLocaleString('en-SG')+' characters':info.chars?'Mixed content · check the text layer':'Image or outline page · OCR recommended';
  } catch { if(ticket===sequence)$('kind').textContent='Preview unavailable on this page.'; }
}

async function convert(signal) {
  dispose();
  const o=options(),{doc,bytes}=state;
  const list=pageList(o.type==='compress'?'':$('range').value,doc.numPages);
  let items=[],blob,output,report='',unchanged=false;
  const read=hasText(o);
  const second=(f,m)=>progress(read ? .72+.27*f : f,m);
  if(read) {
    items=await readPages(doc,list,o,(f,m)=>progress(f*.72,m),signal);
    signal.throwIfAborted();
    const blank=items.filter(i=>!i.rows.length).map(i=>i.number);
    if(blank.length && (o.type==='compress'&&o.strategy==='rebuild'||blank.length===list.length&&['word','excel'].includes(o.type)))
      throw Error('No readable text on page '+blank.slice(0,6).join(', ')+'. Try reading every page as an image, check the language or keep the layout.');
    if(blank.length)report='No text detected on page '+blank.slice(0,6).join(', ')+'. ';
    const scans=items.filter(i=>i.method==='OCR');
    if(scans.length)report+='OCR used on '+scans.length+(scans.length===1?' page. ':' pages. ')+'Check names, amounts and signs. ';
    if(o.type==='excel'&&!items.some(p=>p.rows.some(r=>r.values.length>1)))
      report+='No clear column spacing found. Review the single-column output. ';
  }
  signal.throwIfAborted();
  second(.02,'Creating file');
  if(o.type==='word')blob=await word(items);
  if(o.type==='excel')blob=await excel(items,o);
  if(o.type==='powerpoint')blob=await powerpoint(doc,list,read?items:null,second,signal);
  if(o.type==='compress') {
    const made=o.strategy==='keep'?await optimise(bytes,o.quality,second,signal):await remake(doc,items,o,second,signal,bytes);
    signal.throwIfAborted();
    unchanged=!!made.unchanged;
    report=made.message+' '+report;
    blob=new Blob([made.bytes],{type:'application/pdf'});
    output=await openPDF(made.bytes);
    if(output.numPages!==doc.numPages || signal.aborted) {
      await release(output);
      throw Error('Page count changed. Keep the original and try another method.');
    }
  }
  signal.throwIfAborted();
  if(!blob?.size)throw Error('No output was created. Try a different option.');
  state.url=URL.createObjectURL(blob);
  state.output=output;state.items=items;
  $('download').href=state.url;
  $('downloadLabel').textContent=unchanged?'Download original PDF':'Download '+formats[o.type][1].toUpperCase();
  if(unchanged)$('name').value=state.name;
  downloadName();
  $('before').textContent=size(bytes.length);$('after').textContent=size(blob.size);
  $('before').title=bytes.length+' bytes';$('after').title=blob.size+' bytes';
  $('afterLabel').textContent=unchanged?'Unchanged':formats[o.type][1].toUpperCase();
  const diff=bytes.length-blob.size;
  $('saving').textContent=o.type!=='compress'?list.length+(list.length===1?' page converted':' pages converted'):
    diff>0?size(diff)+' saved · '+(100*diff/bytes.length<.1?'<0.1':(100*diff/bytes.length).toFixed(1))+'% smaller':
    !diff?'No size saving':'Larger by '+size(-diff)+' · keep the original if size matters.';
  $('ready').hidden=false;
  $('data').hidden=!items.length;
  $('result').hidden=!output||unchanged;
  $('result').textContent=diff>0?'Smaller PDF':'New PDF';
  status(report.trim()||'Ready to download.',(items.some(i=>i.method==='OCR'||!i.rows.length)||diff<0&&output)?'warn':'');
  const current=list.includes(state.page)?state.page:list[0];
  await show(output&&!unchanged?'result':items.length?'data':'source',current);
  if(!signal.aborted)$('ready').scrollIntoView({block:'nearest'});
}
$('pick').onclick=()=>$('input').click();
$('input').onchange=()=>{const file=$('input').files[0];$('input').value='';process(signal=>loadFile(file,signal));};
$('sample').onclick=()=>process(async signal=>loadFile(await samplePDF(),signal));
$('clear').onclick=clearFile;
$('run').onclick=()=>process(convert);
$('cancel').onclick=()=>job?.abort();
$('name').oninput=downloadName;
$('range').oninput=()=>configure();
$('controls').onchange=e=>{if(e.target.tagName==='SELECT'||e.target.type==='checkbox')configure(e.target.id==='strategy');};
window.addEventListener('hashchange',()=>{if(!job)configure(true);});
for(const id of ['source','result','data'])$(id).onclick=()=>show(id);
$('prev').onclick=()=>show(state.view,state.page-1);
$('next').onclick=()=>show(state.view,state.page+1);
$('page').onchange=()=>show(state.view,Number($('page').value));
$('page').onkeydown=e=>{if(e.key==='Enter')$('page').blur();};
$('zoom').onclick=()=>{
  const on=$('paper').classList.toggle('large');
  $('zoom').textContent=on?'Fit page':'Enlarge';$('zoom').setAttribute('aria-pressed',String(on));
};
for(const event of ['dragover','drop'])window.addEventListener(event,e=>e.preventDefault());
$('drop').ondragover=()=>{if(!job)$('drop').classList.add('dragging');};
$('drop').ondragleave=()=>$('drop').classList.remove('dragging');
$('drop').ondrop=e=>{
  $('drop').classList.remove('dragging');
  if(e.dataTransfer.files.length!==1)return status('Drop one PDF at a time.','error');
  process(signal=>loadFile(e.dataTransfer.files[0],signal));
};
configure();
