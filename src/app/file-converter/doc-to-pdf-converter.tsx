"use client";

import { useState } from "react";
import { zipFiles } from "@/lib/zip-files";
import { FileDropZone } from "../file-drop-zone";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { UploadToBlutoButton } from "./upload-to-bluto-button";
import { ProBadge } from "../pro-badge";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function DocToPdfConverter() {
  const { data: session } = useSession();
  const isPro = session?.user?.planTier === "PRO";

  const [files, setFiles] = useState<File[]>([]);
  const [converting, setConverting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<File | null>(null);
  const [margin, setMargin] = useState(10);

  async function handleConvert() {
    if (!files.length) return;
    setConverting(true);
    setError(null);
    setResult(null);
    let container: HTMLDivElement | null = null;
    try {
      // Import the browser-specific bundle explicitly rather than the package's default
      // entry point - this project got burned once already by a bundler not respecting a
      // package's "browser" field remap (see the qrcode package history), so we avoid
      // relying on that resolution path here too.
      const mammothMod = await import("mammoth/mammoth.browser.js");
      const mammoth = mammothMod.default ?? mammothMod;

      const outputs: File[] = [];
      for (const file of files) {
      const arrayBuffer = await file.arrayBuffer();
      const { value: html } = await mammoth.convertToHtml(
        { arrayBuffer },
        {
          convertImage: mammoth.images.imgElement((image) =>
            image.readAsBase64String().then((src) => ({ src: `data:${image.contentType};base64,${src}` }))
          ),
        }
      );

      container = document.createElement("div");
      container.style.padding = "24px";
      container.style.fontFamily = "Arial, sans-serif";
      container.style.fontSize = "12px";
      container.style.lineHeight = "1.5";
      const parsed = new DOMParser().parseFromString(html, "text/html");
      parsed.querySelectorAll("script,style,iframe,object,embed,link,meta,form,svg,math").forEach(node => node.remove());
      parsed.querySelectorAll("*").forEach(node => {
        for (const attr of Array.from(node.attributes)) {
          if (!["colspan", "rowspan", "alt", "src"].includes(attr.name) || (attr.name === "src" && !(node.tagName === "IMG" && /^data:image\/(png|jpeg|gif|webp);base64,/i.test(attr.value)))) node.removeAttribute(attr.name);
        }
      });
      container.replaceChildren(...Array.from(parsed.body.childNodes));
      document.body.appendChild(container);

      const html2pdf = (await import("html2pdf.js")).default;
      const blob: Blob = await html2pdf()
        .set({ margin: isPro ? margin : 10, jsPDF: { unit: "pt", format: "a4" } })
        .from(container)
        .outputPdf("blob");

      outputs.push(new File([blob], file.name.replace(/\.docx?$/i, ".pdf"), {type:"application/pdf"}));
      container.remove(); container = null;
      }
      const packed=outputs.length===1?outputs[0]:new File([await zipFiles(outputs)],"word-to-pdf.zip",{type:"application/zip"});
      downloadBlob(packed,packed.name);setResult(packed);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Conversion failed");
    } finally {
      if (container) container.remove();
      setConverting(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-5">
      <FileDropZone accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"  multiple disabled={converting} title={files.length ? `${files.length} documents selected` : "Drop Word documents here"} hint="DOCX files only; add multiple files" onFiles={picked=>{if(files.length+picked.length>20||[...files,...picked].reduce((n,f)=>n+f.size,0)>100*1024*1024){setError("Choose up to 20 documents and 100 MB total.");return;}setFiles(prev=>[...prev,...picked]);setResult(null);setError(null);}} />

      {files.length>0&&<ul className="space-y-1 text-xs">{files.map((f,i)=><li key={i} className="flex justify-between gap-2"><span className="break-all">{f.name}</span><button disabled={converting} onClick={()=>{setFiles(prev=>prev.filter((_,j)=>j!==i));setResult(null);}}>Remove</button></li>)}</ul>}
      <p className="rounded-lg bg-yellow-500/10 px-3 py-2 text-xs text-yellow-800 dark:text-yellow-300">
        Works best for simple documents (text, headings, basic images). Complex tables, columns, or heavy
        formatting may not convert perfectly, since this runs entirely in your browser instead of a full Word
        engine. Only modern .docx files are supported, not the older .doc format.
      </p>

      <div className="space-y-1.5">
        <label className="flex items-center justify-between text-xs text-muted" htmlFor="margin">
          <span className="flex items-center gap-1.5">
            Page margin
            <ProBadge />
          </span>
          <span>{margin}mm</span>
        </label>
        <input
          id="margin"
          type="range"
          min={0}
          max={40}
          step={2}
          value={margin}
          onChange={(e) => setMargin(Number(e.target.value))}
          disabled={!isPro}
          className="w-full disabled:opacity-50"
        />
      </div>
      {!isPro && (
        <p className="text-xs text-muted">
          <Link href="/pricing" className="underline underline-offset-2">
            Upgrade to Pro
          </Link>{" "}
          to set a custom page margin.
        </p>
      )}

      {error && <p className="text-xs text-red-500">{error}</p>}

      <button
        onClick={handleConvert}
        disabled={!files.length || converting}
        className="w-full rounded-full bg-accent py-2.5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-85 disabled:opacity-40"
      >
        {converting ? "Converting…" : "Convert & download"}
      </button>
      {result && <UploadToBlutoButton blob={result} filename={result.name} />}
    </div>
  );
}

