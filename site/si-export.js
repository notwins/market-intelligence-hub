/* Offline export helpers for SI creator and its published one-pagers. */
(function (root) {
 'use strict';

 // PDFs already contain compressed streams. Store them without another lossy conversion
 // or a second in-memory copy of all the entries.
 const crcTable = Uint32Array.from({length:256}, (_, n) => {
  for (let i=0;i<8;i++) n = (n>>>1) ^ ((n&1) ? 0xedb88320 : 0);
  return n;
 });
 function zip(files) {
  if (!files.length || files.length>65535) throw Error('Select between 1 and 65,535 PDFs.');
  const encoder=new TextEncoder(), names=new Set(), parts=[], directory=[];
  const now=new Date(), time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
  const day=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
  let offset=0, size=0;
  for (const file of files) {
   const bytes=file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes);
   if (!bytes.length) throw Error('A PDF was empty. Please try again.');
   const stem=String(file.name||'SI').normalize('NFC').replace(/\.pdf$/i,'')
    .replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'-').replace(/^[. ]+|[. ]+$/g,'') || 'SI';
   let name=stem+'.pdf', i=1;
   while (names.has(name.toLowerCase())) name=stem+' ('+(++i)+').pdf';
   names.add(name.toLowerCase());
   const label=encoder.encode(name);
   if (label.length>255) throw Error('Please shorten the PDF filename.');
   let crc=-1;
   for (let j=0;j<bytes.length;j++) crc=crcTable[(crc^bytes[j])&255]^(crc>>>8);
   // The local header and central directory share the same 26-byte field layout.
   const header=new DataView(new ArrayBuffer(30));
   header.setUint32(0,0x04034b50,true);
   header.setUint16(4,20,true);
   header.setUint16(6,0x0800,true);
   header.setUint16(10,time,true);
   header.setUint16(12,day,true);
   header.setUint32(14,~crc,true);
   header.setUint32(18,bytes.length,true);
   header.setUint32(22,bytes.length,true);
   header.setUint16(26,label.length,true);
   const entry=new DataView(new ArrayBuffer(46));
   entry.setUint32(0,0x02014b50,true);
   entry.setUint16(4,20,true);
   new Uint8Array(entry.buffer,6,26).set(new Uint8Array(header.buffer,4));
   entry.setUint32(42,offset,true);
   parts.push(header,label,bytes);
   directory.push(entry,label);
   offset+=30+label.length+bytes.length;
   size+=46+label.length;
   if (offset+size+22>0xffffffff) throw Error('This ZIP exceeds 4 GB. Choose fewer PDFs.');
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.length,true);
  end.setUint16(10,files.length,true);
  end.setUint32(12,size,true);
  end.setUint32(16,offset,true);
  return new Blob([...parts,...directory,end],{type:'application/zip'});
 }

 // Convert the SI templates' limited SVG vocabulary directly to PDF. Fail closed
 // for future unsupported layouts so the caller can use the original SVG renderer.
 function vectorRenderer(lib, width, height) {
  const measure=document.createElement('canvas').getContext('2d');
  const colors=new Map(), images=new Map(), fonts=new Map(), fontKeys=new WeakMap();
  function color(value) {
   if (!value || value==='none') return undefined;
   if (!colors.has(value)) {
    if (!/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(value)) throw Error('Unsupported SVG colour');
    const hex=value.length===4 ? value.slice(1).replace(/./g,c=>c+c) : value.slice(1);
    colors.set(value,lib.rgb(...hex.match(/../g).map(h=>parseInt(h,16)/255)));
   }
   return colors.get(value);
  }
  async function drawLabel(doc,page,el,x,y) {
   const value=el.textContent.replace(/\s+/g,' ').trim();
   if (!value) return;
   const size=Number(el.getAttribute('font-size'));
   const bold=el.getAttribute('font-weight')==='700', anchor=el.getAttribute('text-anchor');
   const ink=el.getAttribute('fill')||'#000';
   measure.font=(bold?'bold ':'')+size+'px Arial, sans-serif';
   const metrics=measure.measureText(value), width=Number(el.getAttribute('textLength'))||metrics.width;
   if (!width) return;
   x-=anchor==='end'?width:anchor==='middle'?width/2:0;
   if (!fonts.has(bold)) {
    const font=await doc.embedFont(bold?lib.StandardFonts.HelveticaBold:lib.StandardFonts.Helvetica);
    fonts.set(bold,{font,chars:new Set(font.getCharacterSet()),widths:new Map()});
   }
   const {font,chars,widths}=fonts.get(bold);
   if ([...value].every(c=>chars.has(c.codePointAt(0)))) {
    // The built-in font uses unkerned advances. Match the browser width,
    // including SVG textLength, to preserve fitted numbers and anchors.
    let advance=0;
    for (const c of value) {
     if (!widths.has(c)) widths.set(c,font.widthOfTextAtSize(c,1));
     advance+=widths.get(c);
    }
    // Register each face just once per page, including repeated table cells.
    if (!fontKeys.has(page)) fontKeys.set(page,new Map());
    const keys=fontKeys.get(page);
    if (!keys.has(font)) keys.set(font,page.node.newFontDictionary(font.name,font.ref));
    page.pushOperators(lib.pushGraphicsState(),lib.beginText(),lib.setFillingColor(color(ink)),
     lib.setFontAndSize(keys.get(font),size),lib.setTextMatrix(+(width/(advance*size)).toFixed(6),0,0,1,x,y),
     lib.showText(font.encodeText(value)),lib.endText(),lib.popGraphicsState());
    return;
   }
   // Only an individual label outside WinAnsi (e.g. a Chinese company name)
   // needs a transparent high-resolution canvas in the browser's own font.
   const key=JSON.stringify([measure.font,ink,value]);
   if (!images.has(key)) {
    const canvas=document.createElement('canvas'), scale=4;
    canvas.width=Math.ceil((metrics.width+size)*scale);
    canvas.height=Math.ceil(size*2*scale);
    const context=canvas.getContext('2d');
    context.scale(scale,scale);
    context.font=measure.font;
    context.fillStyle=ink;
    context.fillText(value,size/2,size*1.4);
    images.set(key,await doc.embedPng(canvas.toDataURL()));
   }
   const image=images.get(key), sx=width/metrics.width;
   page.drawImage(image,{x:x-size*sx/2,y:y+size*1.4-image.height/4,width:image.width*sx/4,height:image.height/4});
  }
  return async function draw(doc,page,svg) {
   const xml=new DOMParser().parseFromString(svg,'image/svg+xml');
   if (xml.documentElement.localName!=='svg' || xml.querySelector('[transform],[clip-path],[style],g[opacity]'))
    throw Error('Unsupported SVG layout');
   const paper=page.getSize();
   // SVG's default miter limit is 4. PDF's default of 10 exaggerates sharp price turns.
   page.pushOperators(lib.pushGraphicsState(),lib.PDFOperator.of('M',[lib.PDFNumber.of(4)]),
    lib.concatTransformationMatrix(paper.width/width,0,0,paper.height/height,0,0));
   for (const el of xml.querySelectorAll('*')) {
    const tag=el.localName;
    if (['svg','g','a','title'].includes(tag)) continue;
    const attr=k=>el.getAttribute(k), n=k=>Number(attr(k));
    const x=n('x'), y=height-n('y'), w=n('width'), h=n('height');
    if (tag==='text') { await drawLabel(doc,page,el,x,y); continue; }
    if (tag==='image') {
     const uri=attr('href');
     if (!/^data:image\/png;base64,/i.test(uri)) throw Error('Unsupported embedded image');
     if (!images.has(uri)) images.set(uri,await doc.embedPng(uri));
     const image=images.get(uri), ratio=Math.min(w/image.width,h/image.height);
     const iw=image.width*ratio, ih=image.height*ratio;
     page.drawImage(image,{x:x+(w-iw)/2,y:y-(h+ih)/2,width:iw,height:ih,opacity:Number(attr('opacity')||1)});
     continue;
    }
    const fill=color(attr('fill')), stroke=color(attr('stroke'));
    if (!fill&&!stroke) continue;
    const thickness=stroke?Number(attr('stroke-width')||1):0;
    const dash=attr('stroke-dasharray')?.trim().split(/[ ,]+/).map(Number).filter(Boolean);
    const paint={color:fill,borderColor:stroke,borderWidth:thickness,borderDashArray:dash};
    if (tag==='rect') {
     const r=Math.min(n('rx'),w/2,h/2);
     if (r) {
      const d='M'+r+' 0 H'+(w-r)+' Q'+w+' 0 '+w+' '+r+' V'+(h-r)+' Q'+w+' '+h+' '+(w-r)+' '+h+
       ' H'+r+' Q0 '+h+' 0 '+(h-r)+' V'+r+' Q0 0 '+r+' 0 Z';
      page.drawSvgPath(d,{x,y,...paint});
     } else page.drawRectangle({x,y:y-h,width:w,height:h,...paint});
    } else if (tag==='circle') {
     page.drawCircle({x:n('cx'),y:height-n('cy'),size:n('r'),...paint});
    } else if (tag==='line') {
     page.drawLine({start:{x:n('x1'),y:height-n('y1')},end:{x:n('x2'),y:height-n('y2')},
      color:stroke,thickness,dashArray:dash});
    } else if (tag==='polygon'||tag==='polyline') {
     const points=attr('points').trim().split(/\s+/);
     if (points.length>1) page.drawSvgPath('M'+points.join(' L')+(tag==='polygon'?' Z':''),{x:0,y:height,...paint});
    } else if (tag==='path') {
     page.drawSvgPath(attr('d'),{x:0,y:height,...paint});
    } else throw Error('Unsupported SVG element: '+tag);
   }
   page.pushOperators(lib.popGraphicsState());
  };
 }
 root.SIExport=Object.freeze({zip,vectorRenderer});
})(window);
