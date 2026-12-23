import {raster,median} from './read.js';

const profiles={
  high:{edge:2850,q:.90}, balanced:{edge:1900,q:.79}, small:{edge:1280,q:.61}
};
const jpeg=async (canvas,q)=>{
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));
  if(!blob||blob.type!=='image/jpeg')throw Error('JPEG compression is unavailable in this browser.');
  return new Uint8Array(await blob.arrayBuffer());
};

// Only replace plain 8-bit opaque DeviceRGB or DeviceGray images. Masked or colour-managed
// objects, unsupported filters and unprofitable conversions keep their original streams.
async function replacement(obj,profile,context) {
  const {PDFName,PDFRawStream,decodePDFRawStream}=PDFLib;
  const key=PDFName.of, dict=obj.dict;
  const val=k=>dict.lookup(key(k))?.toString();
  const w=Number(val('Width')),h=Number(val('Height'));
  const filter=val('Filter'),space=val('ColorSpace');
  const hasExtra=['ImageMask','SMask','Mask','Decode','DecodeParms','Alternates','F','OPI','SMaskInData']
    .some(k=>dict.has(key(k)));
  if(hasExtra || val('BitsPerComponent')!=='8' || !['/DeviceRGB','/DeviceGray'].includes(space) ||
    !['/DCTDecode','/FlateDecode',undefined].includes(filter) ||
    !Number.isInteger(w)||!Number.isInteger(h)||w<=0||h<=0||w*h>30000000||
    w*h<40000||obj.getContentsSize()<14000) return;
  const scale=Math.min(1,profile.edge/Math.max(w,h));
  const target=document.createElement('canvas');
  target.width=Math.max(1,Math.round(w*scale));target.height=Math.max(1,Math.round(h*scale));
  const ctx=target.getContext('2d',{alpha:false});
  ctx.imageSmoothingQuality='high';
  let original;
  try {
    if(filter==='/DCTDecode') {
      original=await createImageBitmap(new Blob([obj.contents],{type:'image/jpeg'}),{imageOrientation:'none',colorSpaceConversion:'none'});
      if(original.width!==w||original.height!==h) return;
    } else {
      const channels=space==='/DeviceGray'?1:3;
      const raw=filter?decodePDFRawStream(obj).getBytes(w*h*channels+1):obj.contents;
      if(raw.length!==w*h*channels) return;
      const pixels=new ImageData(w,h);
      for(let src=0,dst=0;src<raw.length;src+=channels,dst+=4) {
        pixels.data[dst]=raw[src];
        pixels.data[dst+1]=raw[src+(channels===1?0:1)];
        pixels.data[dst+2]=raw[src+channels-1];
        pixels.data[dst+3]=255;
      }
      original=await createImageBitmap(pixels);
    }
    ctx.drawImage(original,0,0,target.width,target.height);
    const bytes=await jpeg(target,profile.q);
    if(bytes.length+128>=obj.getContentsSize()) return;
    const next=dict.clone(context);
    for (const [k,v] of Object.entries({Width:target.width,Height:target.height,ColorSpace:'DeviceRGB',Filter:'DCTDecode',Length:bytes.length}))
      next.set(key(k),context.obj(v));
    return PDFRawStream.of(next,bytes);
  } finally {
    original?.close();target.width=target.height=0;
  }
}

export async function optimise(input,quality,progress,signal) {
  const {PDFDocument,PDFRawStream,PDFName,PDFDict}=PDFLib;
  const pdf=await PDFDocument.load(input,{updateMetadata:false});
  const objects=pdf.context.enumerateIndirectObjects();
  const images=[];
  for(const pair of objects) {
    const obj=pair[1];
    if(obj instanceof PDFDict && obj.has(PDFName.of('ByteRange')))
      throw Error('This PDF has a digital signature. Compression would invalidate it. Keep the signed original and use an unsigned copy.');
    if(obj instanceof PDFRawStream && obj.dict.get(PDFName.of('Subtype'))?.toString()==='/Image') images.push(pair);
  }
  let count=0;
  for(const [i,[ref,obj]] of images.entries()) {
    signal.throwIfAborted();
    progress(.07+.78*i/images.length,'Optimising image '+(i+1)+' of '+images.length);
    let output;
    try { output=await replacement(obj,profiles[quality],pdf.context); }
    catch { continue; } // Preserve the original object when the browser cannot decode it safely.
    if(output) {pdf.context.assign(ref,output);count++;}
  }
  progress(.9,'Packing PDF');
  const bytes=await pdf.save({useObjectStreams:true,updateFieldAppearances:false});
  const unchanged=bytes.length>=input.length;
  return {bytes:unchanged?input:bytes, unchanged,
    message:unchanged?'This copy would be larger or the same size. The original is already smaller or equal.':
      count+' of '+images.length+' embedded images reduced. Original page layout retained.'};
}

// Use standard PDF fonts for ordinary text. Additional characters get a small, searchable
// per-document Type 3 font containing only the glyphs used, with a Unicode mapping.
function extraFonts(doc,characters) {
  const {context:ctx}=doc, lookup=new Map(), fonts=[];
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=112;
  const paint=canvas.getContext('2d',{willReadFrequently:true});
  paint.font='80px sans-serif';
  const hex=(n,len=2)=>n.toString(16).padStart(len,'0').toUpperCase();
  const utf=ch=>ch.split('').map(c=>hex(c.charCodeAt(0),4)).join('');
  for(let pos=0;pos<characters.length;pos+=220) {
    const subset=characters.slice(pos,pos+220);
    const procs={},differences=[1],widths=[],mapping=[];
    const key='U'+fonts.length;
    subset.forEach((ch,i)=>{
      const id=i+1;
      paint.clearRect(0,0,128,112);
      paint.fillStyle='black';paint.fillText(ch,0,88);
      const pixels=paint.getImageData(0,0,128,112).data;
      const packed=new Uint8Array(128*112/8);
      for(let k=0;k<128*112;k++)if(pixels[4*k+3]>95)packed[k>>3]|=(128>>(k&7));
      const width=Math.max(1,Math.round(paint.measureText(ch).width*12.5));
      const mask=ctx.register(ctx.flateStream(packed,{Type:'XObject',Subtype:'Image',Width:128,Height:112,ImageMask:true,BitsPerComponent:1,Decode:[1,0]}));
      const name='g'+id;
      procs[name]=ctx.register(ctx.flateStream(width+' 0 0 -300 1600 1100 d1\nq 1600 0 0 1400 0 -300 cm /I'+id+' Do Q\n'));
      differences.push(name);widths.push(width);
      mapping.push('<'+hex(id)+'> <'+utf(ch)+'>');
      lookup.set(ch,{key,width,code:hex(id),mask,id});
    });
    let cmap='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /SubsetUnicode def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n';
    for(let k=0;k<mapping.length;k+=80) {
      const entries=mapping.slice(k,k+80);
      cmap+=entries.length+' beginbfchar\n'+entries.join('\n')+'\nendbfchar\n';
    }
    cmap+='endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
    const XObject=Object.fromEntries(subset.map(ch=>{const g=lookup.get(ch);return ['I'+g.id,g.mask];}));
    const ref=ctx.register(ctx.obj({Type:'Font',Subtype:'Type3',FontBBox:[0,-300,1600,1100],
      FontMatrix:[.001,0,0,.001,0,0],CharProcs:procs,FirstChar:1,LastChar:subset.length,Widths:widths,
      Encoding:{Type:'Encoding',Differences:differences},Resources:{XObject},ToUnicode:ctx.register(ctx.flateStream(cmap))}));
    fonts.push({key,ref});
  }
  return {fonts,lookup};
}
async function writer(doc,items) {
  const {StandardFonts,PDFName,PDFHexString,beginText,endText,setFontAndSize,showText,setTextMatrix,
    setTextRenderingMode,pushGraphicsState,popGraphicsState,setFillingRgbColor,setGraphicsState}=PDFLib;
  const font=await doc.embedFont(StandardFonts.Helvetica);
  const bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const chars=new Set(font.getCharacterSet());
  const extra=new Set();
  for(const p of items)for(const r of p.rows)for(const c of r.cells)for(const ch of c.text)
    if(!chars.has(ch.codePointAt(0)))extra.add(ch);
  const {lookup,fonts}=extraFonts(doc,[...extra]);
  const invisible=doc.context.register(doc.context.obj({Type:'ExtGState',ca:0,CA:0}));
  return (page,item,hidden)=>{
    page.node.setFontDictionary(PDFName.of('Body'),font.ref);
    page.node.setFontDictionary(PDFName.of('Head'),bold.ref);
    for(const f of fonts)page.node.setFontDictionary(PDFName.of(f.key),f.ref);
    page.node.setExtGState(PDFName.of('Hide'),invisible);
    const typical=median(item.rows.map(r=>r.h));
    for(const row of item.rows) {
      const title=row.header||row.h>typical*1.24;
      if(!hidden && row.group!==undefined) {
        const block=item.groups[row.group];
        const x=Math.max(0,Math.min(...block.map(r=>r.cells[0].x))-3);
        const right=Math.min(item.width,Math.max(...block.map(r=>r.cells.at(-1).x+r.cells.at(-1).w))+3);
        if(row.header || block.indexOf(row)%2===1)
          page.drawRectangle({x,y:item.height-row.y-row.h*.25,width:right-x,height:row.h*1.33,
            color:row.header?PDFLib.rgb(.88,.93,.99):PDFLib.rgb(.95,.97,.99)});
      }
      for(const cell of row.cells) {
        const f=title?bold:font;
        const size=Math.max(1,item.method==='OCR'?row.h*1.2:cell.h);
        const pieces=[];
        let total=0;
        for(const ch of cell.text) {
          const g=lookup.get(ch);
          const width=g?g.width/1000:f.widthOfTextAtSize(ch,1);
          const key=g?g.key:title?'Head':'Body';
          const code=g?g.code:f.encodeText(ch).asString();
          if(pieces.at(-1)?.key===key)pieces.at(-1).code+=code;
          else pieces.push({key,code});
          total+=width;
        }
        if(!total)continue;
        const stretch=cell.w>0?cell.w/total/size:1;
        const ops=[pushGraphicsState(),setFillingRgbColor(.10,.16,.25)];
        if(hidden)ops.push(setGraphicsState('Hide'));
        ops.push(beginText(),setTextRenderingMode(hidden?3:0),setTextMatrix(stretch,0,0,1,cell.x,item.height-cell.y));
        for(const run of pieces)ops.push(setFontAndSize(PDFName.of(run.key),size),showText(PDFHexString.of(run.code)));
        page.pushOperators(...ops,endText(),popGraphicsState());
      }
    }
  };
}

export async function remake(source,items,opts,progress,signal,originalBytes) {
  const doc=await PDFLib.PDFDocument.create();
  const search=opts.strategy==='search', profile=profiles[opts.quality];
  const keepNative=item=>search && item.method==='PDF text' && item.rows.length;
  const textPages=items.filter(keepNative);
  const draw=await writer(doc,items.filter(item=>!keepNative(item)));
  // Keep born-digital pages as vectors in mixed documents. Copying all selected
  // pages in one pass also preserves their shared fonts and images.
  const nativePages=[];
  if(textPages.length) {
    const original=await PDFLib.PDFDocument.load(originalBytes,{updateMetadata:false});
    nativePages.push(...await doc.copyPages(original,textPages.map(p=>p.number-1)));
  }
  let copied=0;
  for(const [i,item] of items.entries()) {
    signal.throwIfAborted();
    progress(i/items.length,'Rebuilding page '+item.number);
    if(keepNative(item)){doc.addPage(nativePages[copied++]);continue;}
    const {width,height}=item;
    const page=doc.addPage([width,height]);
    if(search) {
      const original=await source.getPage(item.number);
      const {canvas}=await raster(original,profile.edge);
      const img=await doc.embedJpg(await jpeg(canvas,profile.q));
      canvas.width=canvas.height=0;
      page.drawImage(img,{x:0,y:0,width,height});
      original.cleanup();
    }
    draw(page,item,search);
  }
  return {bytes:await doc.save(),message:search?'Scans are compressed. Pages with existing text keep their layout.':'Text and table values only. Graphics and signatures are excluded.'};
}
