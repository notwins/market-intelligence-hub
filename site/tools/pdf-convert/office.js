import {library,median,raster} from './read.js';

export async function word(pages) {
  await library('docx.js');
  const {Paragraph,TextRun,Document,Packer,Table,TableRow,TableCell,WidthType,BorderStyle,PageOrientation}=window.docx;
  const line={style:BorderStyle.SINGLE,size:4,color:'D9E2EF'};
  const run=(text,size,bold=false)=>new TextRun({text,size,bold,font:'Calibri',color:bold?'18365C':'232C3B'});
  const sections=pages.map(page=>{
    const children=[], normal=median(page.rows.map(r=>r.h));
    let previous;
    for (const row of page.rows) {
      if (row.group !== undefined) {
        const group=page.groups[row.group];
        if (row===group[0]) {
          const count=row.values.length;
          const widths=Array.from({length:count},(_,i)=>Math.min(42,Math.max(7,...group.map(r=>r.values[i].length))));
          const sum=widths.reduce((a,b)=>a+b,0);
          const totals=widths.map(v=>Math.max(1,Math.round(v/sum*100)));
          children.push(new Table({
            width:{size:100,type:WidthType.PERCENTAGE},
            margins:{top:65,bottom:65,left:95,right:95},
            borders:{top:line,bottom:line,left:line,right:line,insideVertical:line,insideHorizontal:line},
            rows:group.map((r,index)=>new TableRow({tableHeader:!!r.header,children:r.values.map((s,i)=>new TableCell({
              width:{size:totals[i],type:WidthType.PERCENTAGE},
              shading:{fill:r.header?'E2EDFC':index%2?'FFFFFF':'F6F8FC'},
              children:[new Paragraph({alignment:i && (r.header||numeric(s))?'right':'left',children:[run(s,count>6?18:21,!!r.header)]})]
            }))}))
          }));
        }
      } else {
        const large=row.h>normal*1.26;
        const before=previous?Math.max(0,Math.min(320,Math.round((row.y-previous.y-1.3*normal)*12))):0;
        children.push(new Paragraph({spacing:{before,after:large?140:55},children:[run(row.values.join('    '),large?Math.min(42,Math.round(row.h/normal*22)):22,large)]}));
      }
      previous=row;
    }
    if (!children.length || previous?.group!==undefined) children.push(new Paragraph({text:''}));
    return {properties:{page:{
      size:{width:11906,height:16838,orientation:page.width>page.height?PageOrientation.LANDSCAPE:PageOrientation.PORTRAIT},
      margin:{top:880,right:880,bottom:880,left:880}
    }},children};
  });
  const file=new Document({creator:'PDF Tools',title:'Converted document',sections});
  return Packer.toBlob(file);
}

// Write untrusted strings as literal inline values. Long identifiers and leading zeroes stay text.
const xml=s=>String(s).replace(/_x([a-f0-9]{4})_/gi,'_x005F_x$1_')
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export function numeric(text) {
  const m=String(text).trim().match(/^(\()?([+\-−]?)(?:(S\$|US\$|\$|€|£|SGD|USD|CHF)\s*)?((?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*))(?:\.(\d+))?(%)?(\))?$/);
  if(!m || !!m[1]!==!!m[7] || m[1]&&m[2] || m[6]&&m[3]) return null;
  const [,paren,sign,currency,whole,digits='',percent]=m;
  const plain=whole.replaceAll(',','');
  if ((plain+digits).length>15 || digits.length>10 || plain.length>11&&!currency&&!digits&&!whole.includes(',')) return null;
  const neg=paren||sign==='-'||sign==='−';
  const raw=(neg?'-':'')+plain+(digits?'.'+digits:'')+(percent?'E-2':'');
  const fmt=(currency?'"'+currency+' "':'')+(whole.includes(',')?'#,##0':'0')+(digits?'.'+'0'.repeat(digits.length):'')+(percent?'%':'');
  return {raw,format:paren?fmt+';('+fmt+')':fmt};
}
function column(i) {
  let out='';
  for (let n=i+1;n>0;n=Math.floor((n-1)/26)) out=String.fromCharCode(65+(n-1)%26)+out;
  return out;
}
const header='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const mainNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const sheetMIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
function rels(pairs) {
  return header+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
    pairs.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+relNS+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
}

export async function excel(pages,opts) {
  const zip=new JSZip();
  const formats=new Map();
  const toStyle=f=>{
    if(!formats.has(f)) formats.set(f,formats.size+2);
    return formats.get(f);
  };
  const sheets=opts.excel==='one'?[{name:'All pages',rows:[
    {header:true,values:['PDF page','Extracted cells']},
    ...pages.flatMap(p=>p.rows.map(r=>({...r,values:[String(p.number),...r.values]})))
  ]}]:pages.map(p=>({name:'Page '+p.number,rows:p.rows}));
  const relationships=[], overrides=[], titles=[];
  sheets.forEach(({name,rows},i)=>{
    const n=i+1,part='worksheets/sheet'+n+'.xml';
    relationships.push(['worksheet',part]);
    titles.push('<sheet name="'+xml(name)+'" sheetId="'+n+'" r:id="rId'+n+'"/>');
    overrides.push('<Override PartName="/xl/'+part+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>');
    const widths=[];
    if(rows.length>1048576) throw Error('Too many rows for Excel. Select fewer pages.');
    const data=rows.map((r,index)=>{
      if(r.values.length>16384) throw Error('Too many columns on this page for Excel.');
      const cells=r.values.map((s,k)=>{
        if (s.length>32767) throw Error('A cell exceeds the Excel text limit. Use Word for long passages.');
        widths[k]=Math.min(78,Math.max(13,widths[k]||0,Array.from(s).reduce((w,c)=>w+(c.charCodeAt(0)>255?2:1),0)+4));
        const key=column(k)+(index+1);
        const val=opts.numbers&&numeric(s);
        if(val) return '<c r="'+key+'" s="'+toStyle(val.format)+'" t="n"><v>'+val.raw+'</v></c>';
        return '<c r="'+key+'" s="'+(r.header?1:0)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(s)+'</t></is></c>';
      }).join('');
      return '<row r="'+(index+1)+'">'+cells+'</row>';
    }).join('');
    const cols=widths.map((w,k)=>'<col min="'+(k+1)+'" max="'+(k+1)+'" width="'+w+'" customWidth="1"/>').join('');
    const views=rows[0]?.header?'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>':'';
    zip.file('xl/'+part, header+'<worksheet xmlns="'+mainNS+'">'+views+(cols?'<cols>'+cols+'</cols>':'')+'<sheetData>'+data+'</sheetData></worksheet>');
  });
  const f=[...formats.keys()];
  const style='<styleSheet xmlns="'+mainNS+'">'+
    (f.length?'<numFmts count="'+f.length+'">'+f.map((fmt,i)=>'<numFmt numFmtId="'+(164+i)+'" formatCode="'+xml(fmt)+'"/>').join('')+'</numFmts>':'')+
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FF17375E"/><sz val="11"/><name val="Calibri"/></font></fonts>'+
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3EEFC"/><bgColor indexed="64"/></patternFill></fill></fills>'+
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="'+(2+f.length)+'"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>'+
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" />'+
    f.map((_,i)=>'<xf numFmtId="'+(164+i)+'" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>').join('')+
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  zip.file('xl/styles.xml',header+style);
  zip.file('xl/workbook.xml',header+'<workbook xmlns="'+mainNS+'" xmlns:r="'+relNS+'"><sheets>'+titles.join('')+'</sheets></workbook>');
  zip.file('_rels/.rels',rels([['officeDocument','xl/workbook.xml']]));
  zip.file('xl/_rels/workbook.xml.rels',rels([...relationships,['styles','styles.xml']]));
  zip.file('[Content_Types].xml',header+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
    '<Override PartName="/xl/workbook.xml" ContentType="'+sheetMIME+'.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+overrides.join('')+'</Types>');
  return zip.generateAsync({type:'blob',mimeType:sheetMIME,compression:'DEFLATE'});
}

export async function powerpoint(doc,list,items,progress,signal) {
  await library('pptxgen.min.js');
  const pres=new PptxGenJS();
  const first=(await doc.getPage(list[0])).getViewport({scale:1});
  const scale=12/Math.max(first.width,first.height);
  const W=Math.max(1,first.width*scale),H=Math.max(1,first.height*scale);
  pres.defineLayout({name:'PDF',width:W,height:H});
  pres.layout='PDF';
  pres.author='PDF Tools';
  pres.title='Converted pages';
  for(const [i,n] of list.entries()) {
    signal.throwIfAborted();
    progress(i/list.length,'Building slide '+(i+1)+' of '+list.length);
    const slide=pres.addSlide();
    const source=await doc.getPage(n);
    const {width,height}=source.getViewport({scale:1});
    const s=Math.min(W/width,H/height),l=(W-s*width)/2,t=(H-s*height)/2;
    const item=items?.[i];
    if(!item?.rows.length) {
      const {canvas}=await raster(source,2100);
      slide.addImage({data:canvas.toDataURL('image/jpeg',.93),x:l,y:t,w:s*width,h:s*height,altText:'Page '+n});
      canvas.width=canvas.height=0;
    } else {
      const normal=median(item.rows.map(r=>r.h));
      for (const row of item.rows) {
        for (const [k,c] of row.cells.entries()) {
          const next=row.cells[k+1]?.x||width;
          const maxW=Math.max(c.w,Math.min(c.w*1.15+6,next-c.x));
          const isHeader=row.header||c.h>normal*1.25;
          const h=c.h*(item.method==='OCR'?1.16:1);
          slide.addText(c.text,{x:l+Math.max(0,c.x)*s,y:t+Math.max(0,c.y-h*1.03)*s,
            w:Math.max(.03,Math.min(maxW,width-c.x)*s),h:Math.max(.04,h*s*1.23),
            fontFace:'Arial',fontSize:Math.min(400,Math.max(1,h*s*68)),bold:isHeader,
            color:isHeader?'18365C':'222C3A',margin:0,wrap:false,fit:'shrink',valign:'middle',
            paraSpaceBefore:0,paraSpaceAfter:0,objectName:'Page '+n+' row '+Math.round(c.y)});
        }
      }
    }
    source.cleanup();
  }
  return pres.write({outputType:'blob',compression:true});
}
