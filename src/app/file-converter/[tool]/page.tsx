import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileConverterTool } from "../file-converter-tool";
import { getPdfTool, PDF_TOOLS } from "../pdf-tools";
type Props={params:Promise<{tool:string}>};
export function generateStaticParams(){return PDF_TOOLS.filter(t=>!["word-to-pdf","merge-pdf","pdf-to-jpg"].includes(t.id)).map(t=>({tool:t.id}));}
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const item=getPdfTool((await params).tool);
  return item?{title:`${item.label} | Bluto Box`,description:item.description}:{};
}
export default async function ConverterPage({params}:Props){
  const item=getPdfTool((await params).tool);
  if(!item)notFound();
  return <main className="flex flex-1 flex-col items-center gap-10 px-4 py-10"><FileConverterTool initialTool={item.id}/></main>;
}
