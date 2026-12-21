"use client";

import { useState } from "react";
import { zipFiles } from "@/lib/zip-files";
import { FileDropZone } from "../file-drop-zone";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { UploadToBlutoButton } from "./upload-to-bluto-button";
import { ProBadge } from "../pro-badge";

const FREE_MAX_DURATION_SECONDS = 10;
const PRO_MAX_DURATION_SECONDS = 60;
const FREE_MAX_FPS = 20;
const PRO_MAX_FPS = 30;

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

function loadVideo(file: File): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const url = URL.createObjectURL(file);
    video.onloadedmetadata = () => resolve(video);
    video.onerror = () => reject(new Error("Couldn't load this video"));
    video.src = url;
  });
}

function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    video.onseeked = () => resolve();
    video.currentTime = time;
  });
}

async function convertToGif(
  file: File,
  fps: number,
  durationSeconds: number,
  maxWidth: number,
  onProgress: (done: number, total: number) => void
): Promise<Blob> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const video = await loadVideo(file);
  const clipLength = Math.min(durationSeconds, video.duration || durationSeconds);
  const scale = Math.min(1, maxWidth / (video.videoWidth || maxWidth));
  const width = Math.round((video.videoWidth || maxWidth) * scale);
  const height = Math.round((video.videoHeight || maxWidth) * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported in this browser");

  const frameCount = Math.max(1, Math.round(clipLength * fps));
  const delay = Math.round(1000 / fps);
  const gif = GIFEncoder();
  let globalPalette: ReturnType<typeof quantize> | null = null;

  for (let i = 0; i < frameCount; i++) {
    await seekTo(video, (i / frameCount) * clipLength);
    ctx.drawImage(video, 0, 0, width, height);
    const { data } = ctx.getImageData(0, 0, width, height);
    if (!globalPalette) globalPalette = quantize(data, 256);
    const index = applyPalette(data, globalPalette);
    gif.writeFrame(index, width, height, { palette: globalPalette, delay });
    onProgress(i + 1, frameCount);
  }

  gif.finish();
  URL.revokeObjectURL(video.src);
  return new Blob([new Uint8Array(gif.bytes())], { type: "image/gif" });
}

function renameExt(filename: string) {
  const dot = filename.lastIndexOf(".");
  const base = dot > 0 ? filename.slice(0, dot) : filename;
  return `${base}.gif`;
}

export function VideoToGifConverter() {
  const { data: session } = useSession();
  const isPro = session?.user?.planTier === "PRO";
  const maxDuration = isPro ? PRO_MAX_DURATION_SECONDS : FREE_MAX_DURATION_SECONDS;
  const maxFps = isPro ? PRO_MAX_FPS : FREE_MAX_FPS;

  const [files, setFiles] = useState<File[]>([]);
  const [fps, setFps] = useState(10);
  const [duration, setDuration] = useState(4);
  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<File | null>(null);

  async function handleConvert() {
    if (!files.length) return;
    setConverting(true);
    setError(null);
    setProgress({ done: 0, total: 0 });
    setResult(null);
    try {
      const outputs:File[]=[];
      for(const file of files){
      const blob = await convertToGif(
        file,
        Math.min(fps, maxFps),
        Math.min(duration, maxDuration),
        480,
        (done, total) => setProgress({ done, total })
      );
      outputs.push(new File([blob],renameExt(file.name),{type:"image/gif"}));
      }
      const packed=outputs.length===1?outputs[0]:new File([await zipFiles(outputs)],"converted-videos.zip",{type:"application/zip"});
      downloadBlob(packed,packed.name);setResult(packed);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Conversion failed");
    } finally {
      setConverting(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-5">
      <FileDropZone accept="video/*"  multiple disabled={converting} title={files.length ? `${files.length} videos selected` : "Drop videos here"} hint="Choose up to 5 small clips" onFiles={picked=>{if(files.length+picked.length>5){setError("Choose up to 5 videos.");return;}setFiles(prev=>[...prev,...picked]);setResult(null);setError(null);}} />

      {files.length>0&&<ul className="space-y-1 text-xs">{files.map((f,i)=><li key={i} className="flex justify-between gap-2"><span className="break-all">{f.name}</span><button disabled={converting} onClick={()=>{setFiles(prev=>prev.filter((_,j)=>j!==i));setResult(null);}}>Remove</button></li>)}</ul>}
      <p className="text-xs text-muted">
        Converts the first {duration}s of the video, entirely in your browser. Longer or higher-FPS conversions
        take more time and memory, keep clips short for the best result.
      </p>

      <div className="space-y-1.5">
        <label className="flex justify-between text-xs text-muted" htmlFor="duration">
          <span>Length to convert</span>
          <span>{duration}s</span>
        </label>
        <input
          id="duration"
          type="range"
          min={1}
          max={maxDuration}
          step={1}
          value={duration}
          onChange={(e) => setDuration(Number(e.target.value))}
          className="w-full"
        />
        {!isPro && (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <ProBadge /> up to {PRO_MAX_DURATION_SECONDS}s at {PRO_MAX_FPS}fps.{" "}
            <Link href="/pricing" className="underline underline-offset-2">
              Upgrade
            </Link>
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <label className="flex justify-between text-xs text-muted" htmlFor="fps">
          <span>Frame rate</span>
          <span>{fps} fps</span>
        </label>
        <input
          id="fps"
          type="range"
          min={5}
          max={maxFps}
          step={1}
          value={fps}
          onChange={(e) => setFps(Number(e.target.value))}
          className="w-full"
        />
      </div>

      {error && <p className="text-xs text-red-500">{error}</p>}

      <button
        onClick={handleConvert}
        disabled={!files.length || converting}
        className="w-full rounded-full bg-accent py-2.5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-85 disabled:opacity-40"
      >
        {converting
          ? progress.total > 0
            ? `Converting… frame ${progress.done}/${progress.total}`
            : "Loading video…"
          : "Convert & download"}
      </button>
      {result && <UploadToBlutoButton blob={result} filename={result.name} />}
    </div>
  );
}

