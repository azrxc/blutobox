export type PdfToolId =
  | "merge-pdf" | "split-pdf" | "remove-pages" | "extract-pages" | "organize-pdf" | "scan-pdf"
  | "compress-pdf" | "repair-pdf" | "ocr-pdf"
  | "jpg-to-pdf" | "word-to-pdf" | "powerpoint-to-pdf" | "excel-to-pdf" | "html-to-pdf"
  | "pdf-to-jpg" | "pdf-to-word" | "pdf-to-powerpoint" | "pdf-to-excel" | "pdf-to-pdfa"
  | "rotate-pdf" | "page-numbers" | "watermark-pdf" | "crop-pdf" | "edit-pdf" | "pdf-forms"
  | "unlock-pdf" | "protect-pdf" | "sign-pdf" | "redact-pdf" | "compare-pdf"
  | "pdf-summary" | "translate-pdf" | "pdf-to-markdown";

export type PdfTool = { id: PdfToolId; label: string; description: string; accept: string; remote?: boolean; min?: number; max?: number };
const pdf = ".pdf,application/pdf";
export const PDF_GROUPS: { label: string; tools: PdfTool[] }[] = [
  { label: "Convert to PDF", tools: [
    {id:"jpg-to-pdf",label:"Images to PDF",description:"Combine photos into a PDF.",accept:"image/*"},
    {id:"word-to-pdf",label:"Word to PDF",description:"Convert Word documents to PDFs.",accept:".doc,.docx",remote:true},
    {id:"powerpoint-to-pdf",label:"PowerPoint to PDF",description:"Convert PPT and PPTX slides to PDFs.",accept:".ppt,.pptx",remote:true},
    {id:"excel-to-pdf",label:"Excel to PDF",description:"Convert XLS and XLSX worksheets to PDFs.",accept:".xls,.xlsx,.ods",remote:true},
    {id:"html-to-pdf",label:"HTML to PDF",description:"Convert local HTML files to PDFs.",accept:".html,.htm",remote:true},
  ]},
  { label:"Convert from PDF", tools:[
    {id:"pdf-to-jpg",label:"PDF to JPG",description:"Export each page as a JPG image.",accept:pdf},
    {id:"pdf-to-word",label:"PDF to Word",description:"Convert PDFs to editable DOCX documents.",accept:pdf,remote:true},
    {id:"pdf-to-powerpoint",label:"PDF to PowerPoint",description:"Convert pages into slide images in a PPTX.",accept:pdf,remote:true},
    {id:"pdf-to-excel",label:"PDF to Excel",description:"Extract detected tables into XLSX worksheets.",accept:pdf,remote:true},
    {id:"pdf-to-pdfa",label:"PDF to PDF/A",description:"Produce an archival PDF/A-2b document.",accept:pdf,remote:true},
    {id:"pdf-to-markdown",label:"PDF to Markdown",description:"Extract selectable text into Markdown files.",accept:pdf},
  ]},
  { label:"Organize", tools:[
    {id:"merge-pdf",label:"Merge PDFs",description:"Join multiple PDFs in your chosen order.",accept:pdf,min:2},
    {id:"split-pdf",label:"Split PDF",description:"Save every page as a separate PDF.",accept:pdf},
    {id:"remove-pages",label:"Remove pages",description:"Delete selected page ranges.",accept:pdf},
    {id:"extract-pages",label:"Extract pages",description:"Save selected page ranges.",accept:pdf},
    {id:"organize-pdf",label:"Organize PDF",description:"Reorder pages using a page sequence.",accept:pdf},
    {id:"scan-pdf",label:"Scan to PDF",description:"Turn photographed documents into a PDF.",accept:"image/*"},
  ]},
  { label:"Optimize", tools:[
    {id:"compress-pdf",label:"Compress PDF",description:"Reduce PDF size by optimizing streams and images.",accept:pdf,remote:true},
    {id:"repair-pdf",label:"Repair PDF",description:"Attempt to recover and rebuild damaged PDFs.",accept:pdf,remote:true},
    {id:"ocr-pdf",label:"OCR PDF",description:"Make scanned documents searchable.",accept:pdf,remote:true},
  ]},
  { label:"Edit", tools:[
    {id:"rotate-pdf",label:"Rotate PDF",description:"Rotate all pages by a selected angle.",accept:pdf},
    {id:"page-numbers",label:"Page numbers",description:"Add page numbers to the footer.",accept:pdf},
    {id:"watermark-pdf",label:"Watermark PDF",description:"Stamp a text watermark on each page.",accept:pdf},
    {id:"crop-pdf",label:"Crop PDF",description:"Trim visible margins on all pages.",accept:pdf},
    {id:"edit-pdf",label:"Edit PDF",description:"Add a text annotation on selected pages.",accept:pdf},
    {id:"pdf-forms",label:"PDF forms",description:"Add a fillable text field to selected pages.",accept:pdf},
  ]},
  { label:"Security", tools:[
    {id:"unlock-pdf",label:"Unlock PDF",description:"Remove encryption using the correct password.",accept:pdf,remote:true},
    {id:"protect-pdf",label:"Protect PDF",description:"Encrypt documents with a password.",accept:pdf,remote:true},
    {id:"sign-pdf",label:"Sign PDF",description:"Add a visible typed signature (not a digital certificate).",accept:pdf},
    {id:"redact-pdf",label:"Redact PDF",description:"Permanently remove matching text, not just hide it.",accept:pdf,remote:true},
    {id:"compare-pdf",label:"Compare PDFs",description:"Compare the extracted text of two versions.",accept:pdf,min:2,max:2},
  ]},
  { label:"PDF intelligence", tools:[
    {id:"pdf-summary",label:"PDF summary",description:"Create an extractive text summary.",accept:pdf},
    {id:"translate-pdf",label:"Translate PDF",description:"Translate selectable English text with an installed offline model.",accept:pdf,remote:true},
  ]},
];
export const PDF_TOOLS = PDF_GROUPS.flatMap(group=>group.tools);
export function getPdfTool(id:string) { return PDF_TOOLS.find(tool=>tool.id===id); }
