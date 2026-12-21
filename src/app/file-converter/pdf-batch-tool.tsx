"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { ProBadge } from "../pro-badge";
import { FileDropZone } from "../file-drop-zone";
import { zipFiles } from "@/lib/zip-files";
import { UploadToBlutoButton } from "./upload-to-bluto-button";
import { convertLocal, type Options } from "./pdf-batch-engine";
import type { PdfTool } from "./pdf-tools";

const inputClass="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
const initial:Options={pages:"",text:"",angle:90,margin:20,password:"",language:"eng"};
const MAX_FILES=20, MAX_TOTAL=100*1024*1024, ENGINE_MAX=20*1024*1024;
const pageRequired=["remove-pages","extract-pages","organize-pdf"];
const textRequired=["watermark-pdf","edit-pdf","pdf-forms","sign-pdf","redact-pdf"];
const pageOptional=["rotate-pdf","page-numbers","watermark-pdf","crop-pdf","edit-pdf","pdf-forms","sign-pdf"];
function download(file:File){
  const url=URL.createObjectURL(file);const a=document.createElement("a");a.href=url;a.download=file.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function convertRemote(tool:PdfTool,file:File,options:Options):Promise<File>{
  const data=new FormData();data.append("file",file);data.append("tool",tool.id);
  data.append("options",JSON.stringify(options));
  const response=await fetch("/api/file-converter",{method:"POST",body:data});
  if(!response.ok){
    const detail=await response.json().catch(()=>null);
    throw new Error(detail?.error??"Document conversion failed.");
  }
  const blob=await response.blob();
  const extension:Record<string,string>={"pdf-to-word":"docx","pdf-to-powerpoint":"pptx","pdf-to-excel":"xlsx"};
  const ext=extension[tool.id]??"pdf";
  return new File([blob],file.name.replace(/\.[^.]+$/,"")+"-"+tool.id+"."+ext,{type:blob.type});
}
export function PdfBatchTool({tool,engineEnabled}:{tool:PdfTool;engineEnabled:boolean}){
  const {data:session}=useSession();
  const isPro=session?.user?.planTier==="PRO";
  const [files,setFiles]=useState<File[]>([]),[options,setOptions]=useState<Options>(initial);
  const [busy,setBusy]=useState(false),[status,setStatus]=useState(""),[errors,setErrors]=useState<string[]>([]);
  const [results,setResults]=useState<File[]>([]),[bundle,setBundle]=useState<File|null>(null);
  const [consent,setConsent]=useState(false);
  const max=tool.max??MAX_FILES;
  const unavailable=tool.remote&&!engineEnabled;
  function reset(){setResults([]);setBundle(null);setErrors([]);setStatus("");}
  function update<K extends keyof Options>(name:K,value:Options[K]){setOptions(p=>({...p,[name]:value}));reset();}
  function add(picked:File[]){
    reset();
    const next=[...files,...picked];
    if(next.length>max){setErrors([`Choose at most ${max} files. No files were added.`]);return;}
    if(next.reduce((n,f)=>n+f.size,0)>MAX_TOTAL){setErrors(["Batch limit is 100 MB. No files were added."]);return;}
    if(tool.remote&&picked.some(f=>f.size>ENGINE_MAX)){setErrors(["Engine limit is 20 MB per file. No files were added."]);return;}
    setFiles(next);
  }
  function move(index:number,offset:number){const next=[...files];[next[index],next[index+offset]]=[next[index+offset],next[index]];setFiles(next);reset();}
  async function run(){
    if(busy||unavailable||files.length<(tool.min??1)||tool.remote&&!consent)return;
    setBusy(true);reset();
    const completed:File[]=[];const failures:string[]=[];
    try{
      if(tool.id==="merge-pdf"||tool.id==="compare-pdf"){
        completed.push(...await convertLocal(tool.id,files,{...options,numberMerged:isPro&&options.numberMerged},setStatus));
      }else{
        // Each file gets an isolated conversion, so one bad file cannot cancel the batch.
        for(const [index,file] of files.entries()){
          setStatus(`File ${index+1} of ${files.length}: ${file.name}`);
          try{
            completed.push(...(tool.remote?[await convertRemote(tool,file,options)]:await convertLocal(tool.id,[file],options,setStatus)));
          }catch(e){failures.push(`${file.name}: ${e instanceof Error?e.message:"Conversion failed"}`);}
        }
      }
      setResults(completed);
      setErrors(failures);
      setStatus(completed.length?`${completed.length} output file(s) ready.`:"No output files were created.");
    }catch(e){setErrors([e instanceof Error?e.message:"Conversion failed"]);setStatus("");}finally{setBusy(false);}
  }
  async function downloadAll(){
    if(!results.length)return;
    try{
      const packed=results.length===1?results[0]:new File([await zipFiles(results)],`${tool.id}-results.zip`,{type:"application/zip"});
      setBundle(packed);download(packed);
    }catch{setErrors(p=>[...p,"Could not package the downloads. Download the individual files instead."]);}
  }
  return <div className="space-y-4 rounded-2xl border border-border bg-surface p-5">
    <h2 className="text-base font-semibold">{tool.label}</h2>
    <p className="text-sm text-muted">{tool.description}</p>
    {unavailable?<p className="rounded-lg border border-border bg-background p-3 text-sm text-muted">The document engine is not connected yet. This tool requires an engine before files can be converted.</p>:<>
      <FileDropZone accept={tool.accept} multiple disabled={busy} title={files.length?`${files.length} file(s) selected — add more`:"Drop files here"} hint={`Choose up to ${max} files · 100 MB total`} onFiles={add}/>
      {files.length>0&&<><ul className="space-y-2 rounded-lg border border-border bg-background p-3">{files.map((file,i)=><li key={i} className="flex items-center gap-2 text-xs"><span className="min-w-0 flex-1 break-all">{i+1}. {file.name} <span className="text-muted">({Math.max(1,Math.round(file.size/1024))} KB)</span></span>{tool.id==="merge-pdf"&&<><button type="button" aria-label={`Move ${file.name} up`} disabled={busy||i===0} onClick={()=>move(i,-1)} className="px-1 disabled:opacity-30">↑</button><button type="button" aria-label={`Move ${file.name} down`} disabled={busy||i===files.length-1} onClick={()=>move(i,1)} className="px-1 disabled:opacity-30">↓</button></>}<button disabled={busy} onClick={()=>{setFiles(p=>p.filter((_,j)=>j!==i));reset();}} className="shrink-0 text-muted hover:text-foreground">Remove</button></li>)}</ul><button disabled={busy} onClick={()=>{setFiles([]);reset();}} className="text-xs underline underline-offset-2">Clear files</button></>}
      <fieldset disabled={busy} className="space-y-3">
        {tool.id==="merge-pdf"&&<label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" disabled={!isPro} checked={Boolean(options.numberMerged)} onChange={e=>update("numberMerged",e.target.checked)}/> Number merged pages <ProBadge/></label>}
        {(pageRequired.includes(tool.id)||pageOptional.includes(tool.id))&&<label className="block space-y-1 text-xs text-muted">Pages {pageOptional.includes(tool.id)?"(optional, blank = all)":""}<input className={inputClass} value={options.pages} onChange={e=>update("pages",e.target.value)} placeholder={tool.id==="organize-pdf"?"3,1,2":"1,3-5"}/></label>}
        {textRequired.includes(tool.id)&&<label className="block space-y-1 text-xs text-muted">{tool.id==="redact-pdf"?"Exact text to remove":tool.id==="pdf-forms"?"Field name":tool.id==="sign-pdf"?"Typed signature":"Text"}<input className={inputClass} value={options.text} onChange={e=>update("text",e.target.value)} maxLength={200} /></label>}
        {tool.id==="rotate-pdf"&&<label className="block space-y-1 text-xs text-muted">Rotation<select className={inputClass} value={options.angle} onChange={e=>update("angle",Number(e.target.value))}><option value={90}>90° right</option><option value={180}>180°</option><option value={270}>90° left</option></select></label>}
        {tool.id==="crop-pdf"&&<label className="block space-y-1 text-xs text-muted">Margin (points)<input type="number" min={0} max={500} className={inputClass} value={options.margin} onChange={e=>update("margin",Number(e.target.value))}/></label>}
        {["unlock-pdf","protect-pdf"].includes(tool.id)&&<label className="block space-y-1 text-xs text-muted">Password<input type="password" value={options.password} onChange={e=>update("password",e.target.value)} className={inputClass} autoComplete="off"/></label>}
        {["ocr-pdf","translate-pdf"].includes(tool.id)&&<label className="block space-y-1 text-xs text-muted">{tool.id==="ocr-pdf"?"Document language":"Translate to"}<select className={inputClass} value={options.language} onChange={e=>update("language",e.target.value)}><option value="eng">English</option><option value="msa">Malay</option><option value="chi_sim">Chinese (Simplified)</option><option value="ara">Arabic</option><option value="spa">Spanish</option><option value="fra">French</option></select></label>}
      </fieldset>
      {tool.id==="crop-pdf"&&<p className="text-xs text-muted">Cropping hides margins but does not permanently remove hidden content.</p>}
      {tool.id==="sign-pdf"&&<p className="text-xs text-muted">This adds your typed name; it is not a certified digital signature.</p>}
      {tool.remote&&<label className="flex items-start gap-2 text-xs text-muted"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> I agree to send my selected files to Blutobox&apos;s document processing engine. 20 MB per file.</label>}
      <button onClick={run} disabled={busy||files.length<(tool.min??1)||Boolean(tool.remote&&!consent)||Boolean(pageRequired.includes(tool.id)&&!options.pages.trim())||Boolean(textRequired.includes(tool.id)&&!options.text.trim())||Boolean(["unlock-pdf","protect-pdf"].includes(tool.id)&&!options.password)} className="w-full rounded-full bg-accent py-2.5 text-sm font-medium text-accent-foreground disabled:opacity-40">{busy?"Processing…":tool.id==="merge-pdf"?"Merge files":"Process files"}</button>
      <div aria-live="polite" className="space-y-1 text-xs text-muted">{status&&<p>{status}</p>}{errors.map((error,i)=><p key={i} className="text-red-500">{error}</p>)}</div>
      {results.length>0&&<div className="space-y-3 border-t border-border pt-4"><ul className="max-h-64 space-y-1 overflow-auto">{results.map((file,i)=><li key={i} className="flex justify-between gap-3 text-xs"><span className="min-w-0 break-all">{file.name}</span><button onClick={()=>download(file)} className="shrink-0 underline">Download</button></li>)}</ul><button onClick={downloadAll} className="w-full rounded-full border border-border py-2.5 text-sm font-medium">{results.length===1?"Download result":"Download all (.zip)"}</button>{bundle&&<UploadToBlutoButton blob={bundle} filename={bundle.name}/>}</div>}
    </>}
    {!tool.remote&&<p className="text-xs text-muted">Processed locally in your browser.</p>}
  </div>;
}
