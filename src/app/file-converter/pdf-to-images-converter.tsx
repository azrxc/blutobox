"use client";
import { PdfBatchTool } from "./pdf-batch-tool";
import { getPdfTool } from "./pdf-tools";
export function PdfToImagesConverter() {
  return <PdfBatchTool tool={getPdfTool("pdf-to-jpg")!} engineEnabled={false}/>;
}
