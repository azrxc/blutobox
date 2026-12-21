import { NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getClientIp } from "@/lib/request-ip";
import { getPdfTool } from "../../file-converter/pdf-tools";

const limit=20*1024*1024;
let limiter:Ratelimit|undefined;
function enabled(){return Boolean(process.env.DOCUMENT_ENGINE_URL&&process.env.DOCUMENT_ENGINE_SECRET&&process.env.UPSTASH_REDIS_REST_URL&&process.env.UPSTASH_REDIS_REST_TOKEN);}
function fail(error:string,status:number){return NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});}
export async function GET(){return NextResponse.json({enabled:enabled()},{headers:{"Cache-Control":"no-store"}});}
export async function POST(req:Request){
  if(!enabled())return fail("Document engine is not connected yet.",503);
  if(req.headers.get("sec-fetch-site")==="cross-site")return fail("Invalid request origin.",403);
  if(!req.headers.get("content-type")?.startsWith("multipart/form-data;"))return fail("Expected a file upload.",415);
  // Bound actual body bytes instead of trusting Content-Length.
  if(Number(req.headers.get("content-length"))>limit+65536)return fail("File exceeds the 20 MB limit.",413);
  try{
    limiter??=new Ratelimit({redis:Redis.fromEnv(),limiter:Ratelimit.slidingWindow(40,"1 h"),prefix:"document-engine",timeout:0});
    const quota=await limiter.limit(req.headers.get("cf-connecting-ip")||getClientIp(req));
    if(!quota.success)return fail("Hourly engine limit reached. Try again later.",429);
    const reader=req.body?.getReader();
    if(!reader)return fail("Missing upload.",400);
    const parts:Uint8Array[]=[];let length=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>limit+65536){await reader.cancel();return fail("File exceeds the 20 MB limit.",413);}parts.push(value);}}finally{reader.releaseLock();}
    const body=new Uint8Array(length);let offset=0;for(const part of parts){body.set(part,offset);offset+=part.length;}
    const form=await new Response(body,{headers:{"Content-Type":req.headers.get("content-type")!}}).formData();
    const file=form.get("file"),tool=form.get("tool"),options=form.get("options");
    if(!(file instanceof File)||file.size===0||file.size>limit||typeof tool!=="string"||!getPdfTool(tool)?.remote||typeof options!=="string"||options.length>3000)return fail("Invalid file or tool.",400);
    const target=new URL("/convert",process.env.DOCUMENT_ENGINE_URL!);
    if(target.protocol!=="https:" && !(process.env.NODE_ENV==="development"&&target.protocol==="http:"))return fail("The document engine must use HTTPS.",503);
    const payload=new FormData();payload.append("file",file);payload.append("tool",tool);payload.append("options",options);
    const upstream=await fetch(target,{method:"POST",headers:{Authorization:`Bearer ${process.env.DOCUMENT_ENGINE_SECRET}`},body:payload,signal:AbortSignal.timeout(110000),redirect:"error",cache:"no-store"});
    if(!upstream.ok){
      const detail=await upstream.json().catch(()=>null);return fail(typeof detail?.detail==="string"?detail.detail:"Document engine could not process this file.",upstream.status===422?422:502);
    }
    return new Response(upstream.body,{headers:{"Content-Type":upstream.headers.get("content-type")||"application/octet-stream","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  }catch{return fail("Document engine temporarily unavailable.",503);}
}
