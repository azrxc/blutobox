"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { PDF_GROUPS, getPdfTool } from "./pdf-tools";
const ImageFormatConverter=dynamic(()=>import("./image-format-converter").then(m=>m.ImageFormatConverter),{ssr:false});
const ImageCompressor=dynamic(()=>import("./image-compressor").then(m=>m.ImageCompressor),{ssr:false});
const ImagesToPdfConverter=dynamic(()=>import("./images-to-pdf-converter").then(m=>m.ImagesToPdfConverter),{ssr:false});
const DocToPdfConverter=dynamic(()=>import("./doc-to-pdf-converter").then(m=>m.DocToPdfConverter),{ssr:false});
const VideoToGifConverter=dynamic(()=>import("./video-to-gif-converter").then(m=>m.VideoToGifConverter),{ssr:false});
const HashCalculator=dynamic(()=>import("./hash-calculator").then(m=>m.HashCalculator),{ssr:false});
const DuplicateFinder=dynamic(()=>import("./duplicate-finder").then(m=>m.DuplicateFinder),{ssr:false});
const PdfBatchTool=dynamic(()=>import("./pdf-batch-tool").then(m=>m.PdfBatchTool),{ssr:false});
const OTHER=[{id:"image",label:"Image format",description:"PNG, JPG and WebP."},{id:"compress",label:"Compress image",description:"Reduce image size."},{id:"video-to-gif",label:"Video to GIF",description:"Turn clips into GIFs."},{id:"hash",label:"File hash",description:"Check file integrity."},{id:"duplicates",label:"Find duplicates",description:"Find identical files."}];
export function FileConverterTool({initialTool="merge-pdf"}:{initialTool?:string}){
  const [mode,setMode]=useState(initialTool);
  const [search,setSearch]=useState("");
  const panel=useRef<HTMLDivElement>(null);
  function selectTool(id:string){setMode(id);if(window.matchMedia("(max-width: 1023px)").matches)panel.current?.scrollIntoView({behavior:"smooth",block:"start"});}
  const [engineEnabled,setEngineEnabled]=useState(false);
  const [localWord,setLocalWord]=useState(false);
  useEffect(()=>{const controller=new AbortController();fetch("/api/file-converter",{signal:controller.signal,cache:"no-store"}).then(r=>r.json()).then(d=>setEngineEnabled(d.enabled===true)).catch(()=>{});return()=>controller.abort();},[]);
  const tool=getPdfTool(mode);
  const matches=(item:{label:string;description:string})=>(item.label+" "+item.description).toLowerCase().includes(search.trim().toLowerCase());
  return <div className="w-full max-w-5xl space-y-6">
    <header className="space-y-2"><h1 className="text-2xl font-semibold tracking-tight">File converter</h1><p className="text-sm text-muted">Convert, organize and edit your files. Select multiple files or drag them into a tool.</p><label className="sr-only" htmlFor="tool-search">Search tools</label><input id="tool-search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search conversions, e.g. PowerPoint to PDF" className="w-full max-w-xl rounded-lg border border-border bg-background px-4 py-3 text-sm"/></header>
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,400px)]">
      <div className="order-2 space-y-6 lg:order-1">
        {PDF_GROUPS.map(group=>{const visible=group.tools.filter(matches);return visible.length>0&&<section key={group.label} className="space-y-2"><h2 className="text-xs font-semibold text-muted">{group.label}</h2><div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{visible.map(item=><button key={item.id} type="button" aria-pressed={mode===item.id} onClick={()=>selectTool(item.id)} className={"rounded-xl border p-3 text-left transition-colors "+(mode===item.id?"border-accent bg-accent/10":"border-border bg-surface hover:bg-background")}><span className="block text-sm font-medium">{item.label}</span><span className="mt-1 block text-xs text-muted">{item.description}</span>{item.remote&&item.id!=="word-to-pdf"&&<span className="mt-1 block text-xs text-muted">{engineEnabled?"Engine processing":"Engine not connected"}</span>}</button>)}</div></section>})}
        {OTHER.some(matches)&&<section className="space-y-2"><h2 className="text-xs font-semibold text-muted">Other file tools</h2><div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{OTHER.filter(matches).map(item=><button key={item.id} aria-pressed={mode===item.id} onClick={()=>selectTool(item.id)} className={"rounded-xl border p-3 text-left "+(mode===item.id?"border-accent bg-accent/10":"border-border bg-surface hover:bg-background")}><span className="block text-sm font-medium">{item.label}</span><span className="mt-1 block text-xs text-muted">{item.description}</span></button>)}</div></section>}
        {!PDF_GROUPS.some(g=>g.tools.some(matches))&&!OTHER.some(matches)&&<p className="text-sm text-muted">No tools match this search.</p>}
      </div>
      <div ref={panel} className="order-1 scroll-mt-4 lg:order-2">
        <div className="space-y-3 lg:sticky lg:top-6" key={mode}>
          {mode==="word-to-pdf"&&engineEnabled&&<label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={localWord} onChange={e=>setLocalWord(e.target.checked)}/> Use private browser-only DOCX conversion</label>}
          {mode==="jpg-to-pdf"||mode==="scan-pdf"?<><h2 className="font-semibold">{tool?.label}</h2><ImagesToPdfConverter scan={mode==="scan-pdf"}/></>:mode==="word-to-pdf"&&(!engineEnabled||localWord)?<><h2 className="font-semibold">Word to PDF</h2><DocToPdfConverter/></>:mode==="image"?<ImageFormatConverter/>:mode==="compress"?<ImageCompressor/>:mode==="video-to-gif"?<VideoToGifConverter/>:mode==="hash"?<HashCalculator/>:mode==="duplicates"?<DuplicateFinder/>:tool?<PdfBatchTool tool={tool} engineEnabled={engineEnabled}/>:null}
        </div>
      </div>
    </div>
  </div>;
}
