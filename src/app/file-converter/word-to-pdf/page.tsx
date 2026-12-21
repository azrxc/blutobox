import type { Metadata } from "next";
import { FileConverterTool } from "../file-converter-tool";

export const metadata: Metadata = {
  title: "Convert Word to PDF Free | Bluto Box",
  description: "Convert Word documents to PDF in batches. Use local DOCX conversion or the optional document engine.",
};

export default function WordToPdfPage() {
  return <main className="flex flex-1 flex-col items-center px-4 py-10"><FileConverterTool initialTool="word-to-pdf" /></main>;
}
