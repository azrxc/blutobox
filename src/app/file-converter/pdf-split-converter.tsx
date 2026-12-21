"use client";
import { PdfBatchTool } from "./pdf-batch-tool";
import { getPdfTool } from "./pdf-tools";
export function PdfSplitConverter() {
  return <PdfBatchTool tool={getPdfTool("split-pdf")!} engineEnabled={false}/>;
}
