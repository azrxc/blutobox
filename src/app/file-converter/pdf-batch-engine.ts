import type { PdfToolId } from "./pdf-tools";
import { diffLines } from "diff";

export type Options = { pages:string; text:string; angle:number; margin:number; password:string; language:string; numberMerged?:boolean };
export function parsePages(input:string, total:number):number[] {
  if (!input.trim()) throw new Error("Enter page numbers or ranges, e.g. 1,3-5.");
  const pages:number[]=[];
  for(const item of input.split(",")){
    const m=item.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if(!m) throw new Error("Invalid page range: "+item);
    const start=Number(m[1]), end=m[2]?Number(m[2]):start;
    if(start<1||end<start||end>total) throw new Error("Page range must be between 1 and "+total+".");
    for(let i=start;i<=end;i++) if(!pages.includes(i-1)) pages.push(i-1);
  }
  return pages;
}
export function baseName(file:File){return file.name.replace(/\.[^.]+$/,"");}
function output(bytes:Uint8Array,name:string,type="application/pdf"){return new File([new Uint8Array(bytes)],name,{type});}
async function loadPdfJs(file:File) {
  const pdfjs=await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/build/pdf.worker.min.mjs",import.meta.url).toString();
  const task=pdfjs.getDocument({data:await file.arrayBuffer()});
  try {return {pdf:await task.promise,task};}
  catch(error){await task.destroy();throw error;}
}
async function extractText(file:File) {
  const {pdf,task}=await loadPdfJs(file);
  try {
    const parts:string[]=[];
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i), content=await page.getTextContent();
      parts.push(content.items.map(item=>"str" in item?item.str+(item.hasEOL?"\n":" "):"").join("").trim());
    }
    return parts;
  } finally {await task.destroy();}
}
function summarize(pages:string[]) {
  const sentences=pages.flatMap((page,i)=>(page.replace(/\s+/g," ").match(/[^.!?]+[.!?]+|[^.!?]+$/g)??[]).map(text=>({text:text.trim(),page:i+1}))).filter(s=>s.text.length>10);
  if(!sentences.length)return pages.join("\n\n");
  const words=(text:string)=>text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)??[];
  const stop=new Set(["this","that","with","from","have","will","were","they","their","which","there","been","would","about","should","could"]);
  const counts=new Map<string,number>();
  for(const s of sentences)for(const w of words(s.text))if(!stop.has(w))counts.set(w,(counts.get(w)??0)+1);
  const selected=sentences.map((s,i)=>({s,i,score:words(s.text).reduce((n,w)=>n+(counts.get(w)??0),0)/Math.max(1,words(s.text).length)})).sort((a,b)=>b.score-a.score).slice(0,Math.min(8,Math.max(2,Math.ceil(sentences.length*.20)))).sort((a,b)=>a.i-b.i);
  return "# Extractive summary\n\n"+selected.map(({s})=>`- ${s.text} (page ${s.page})`).join("\n");
}
export async function convertLocal(id:PdfToolId, files:File[], options:Options, progress:(text:string)=>void):Promise<File[]>{
  const {PDFDocument,StandardFonts,rgb,degrees}=await import("pdf-lib");
  if(id==="merge-pdf"){
    const doc=await PDFDocument.create();
    for(const file of files){
      progress("Adding "+file.name);
      const src=await PDFDocument.load(await file.arrayBuffer());
      const pages=await doc.copyPages(src,src.getPageIndices());pages.forEach(page=>doc.addPage(page));
    }
    if(options.numberMerged){
      const font=await doc.embedFont(StandardFonts.Helvetica);
      doc.getPages().forEach((page,index)=>{
        const label=`${index+1} / ${doc.getPageCount()}`;
        page.drawText(label,{x:(page.getWidth()-font.widthOfTextAtSize(label,10))/2,y:16,font,size:10,color:rgb(.3,.3,.3)});
      });
    }
    return [output(await doc.save(),"merged.pdf")];
  }
  if(id==="compare-pdf"){
    const a=(await extractText(files[0])).join("\n"), b=(await extractText(files[1])).join("\n");
    if(!a.trim()&&!b.trim())throw new Error("No selectable text found. Run OCR first.");
    const diff=diffLines(a,b).map(p=>p.value.split("\n").map(line=>(p.added?"+ ":p.removed?"- ":"  ")+line).join("\n")).join("\n");
    return [new File(["Text comparison\n- "+files[0].name+"\n+ "+files[1].name+"\n\n"+diff],"comparison.txt",{type:"text/plain"})];
  }
  const results:File[]=[];
  for(const [index,file] of files.entries()){
    progress(`Processing ${index+1} of ${files.length}: ${file.name}`);
    const name=baseName(file);
    if(id==="pdf-to-jpg"){
      const {pdf,task}=await loadPdfJs(file);
      try{
        if(pdf.numPages>150)throw new Error("Choose a PDF with at most 150 pages for image export.");
        for(let i=1;i<=pdf.numPages;i++){
          progress(`${file.name}: page ${i}/${pdf.numPages}`);
          const page=await pdf.getPage(i);
          const viewport=page.getViewport({scale:Math.min(2,4096/Math.max(page.getViewport({scale:1}).width,page.getViewport({scale:1}).height))});
          const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
          const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas unavailable.");
          await page.render({canvasContext:ctx,canvas,viewport}).promise;
          const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("JPG export failed.")),"image/jpeg",.92));
          if(blob.type!=="image/jpeg")throw new Error("This browser cannot export JPG.");
          results.push(new File([blob],`${name}-page-${i}.jpg`,{type:"image/jpeg"}));canvas.width=0;canvas.height=0;page.cleanup();
        }
      }finally{await task.destroy();}
      continue;
    }
    if(id==="pdf-to-markdown"||id==="pdf-summary"){
      const pages=await extractText(file);
      if(!pages.some(p=>p.trim()))throw new Error("No selectable text found. Run OCR first.");
      const text=id==="pdf-to-markdown"?pages.map((p,i)=>`## Page ${i+1}\n\n${p}`).join("\n\n"):summarize(pages);
      results.push(new File([text],`${name}${id==="pdf-summary"?"-summary":""}.md`,{type:"text/markdown"}));continue;
    }
    const src=await PDFDocument.load(await file.arrayBuffer());
    const total=src.getPageCount();
    if(id==="split-pdf"){
      for(let i=0;i<total;i++){
        const dest=await PDFDocument.create(); const [page]=await dest.copyPages(src,[i]);dest.addPage(page);
        results.push(output(await dest.save(),`${name}-page-${i+1}.pdf`));
      }continue;
    }
    if(["remove-pages","extract-pages","organize-pdf"].includes(id)){
      const selection=parsePages(options.pages,total);
      let keep=selection;
      if(id==="remove-pages")keep=src.getPageIndices().filter(i=>!selection.includes(i));
      if(id==="organize-pdf"&&keep.length!==total)throw new Error("List every page exactly once to reorder.");
      if(!keep.length)throw new Error("At least one page must remain.");
      const dest=await PDFDocument.create();const pages=await dest.copyPages(src,keep);pages.forEach(p=>dest.addPage(p));
      results.push(output(await dest.save(),`${name}-${id}.pdf`));continue;
    }
    const font=await src.embedFont(StandardFonts.Helvetica);
    const selected=options.pages.trim()?parsePages(options.pages,total):src.getPageIndices();
    for(const [i,page] of src.getPages().entries()){
      if(!selected.includes(i))continue;
      const {width,height}=page.getSize();
      switch(id){
        case "rotate-pdf":page.setRotation(degrees((page.getRotation().angle+options.angle)%360));break;
        case "page-numbers":{
          const label=`${i+1} / ${total}`;page.drawText(label,{x:(width-font.widthOfTextAtSize(label,10))/2,y:16,size:10,font,color:rgb(.3,.3,.3)});break;
        }
        case "watermark-pdf":{
          const size=Math.min(34,(width-20)/font.widthOfTextAtSize(options.text,1));
          if(size<=0)throw new Error("Page too small for watermark.");
          page.drawText(options.text,{x:(width-font.widthOfTextAtSize(options.text,size))/2,y:height/2,size,font,opacity:.25,color:rgb(.35,.35,.35)});break;
        }
        case "crop-pdf":{
          const box=page.getCropBox(), m=options.margin;
          if(m<0||box.width<=2*m||box.height<=2*m)throw new Error("Crop margin is too large.");
          page.setCropBox(box.x+m,box.y+m,box.width-2*m,box.height-2*m);break;
        }
        case "edit-pdf":case "sign-pdf":{
          const size=Math.min(id==="sign-pdf"?18:12,(width-32)/font.widthOfTextAtSize(options.text,1));
          if(size<=0)throw new Error("Page too small.");
          page.drawText(options.text,{x:16,y:30,size,font,color:rgb(.1,.2,.4)});break;
        }
        case "pdf-forms":{
          const field=src.getForm().createTextField(`${options.text} [${i+1}] ${src.getForm().getFields().length}`);
          field.addToPage(page,{x:16,y:48,width:Math.min(200,width-32),height:26,font});break;
        }
        default:throw new Error("This tool requires the document engine.");
      }
    }
    results.push(output(await src.save(),`${name}-${id}.pdf`));
  }
  return results;
}
