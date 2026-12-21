"""Private, bounded document converter. Files are processed in temporary directories."""
import hmac
import io
import os
import re
import subprocess
import tempfile
import threading
from html.parser import HTMLParser
from html import escape
from pathlib import Path

import fitz
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field, ValidationError
from pypdf import PdfReader, PdfWriter

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
MAX_SIZE = 20 * 1024 * 1024
MAX_OUTPUT = 80 * 1024 * 1024
MAX_PAGES = 100
SLOTS = threading.BoundedSemaphore(1)
OFFICE = {"word-to-pdf": {".doc", ".docx"}, "powerpoint-to-pdf": {".ppt", ".pptx"}, "excel-to-pdf": {".xls", ".xlsx", ".ods"}, "html-to-pdf": {".html", ".htm"}}
PDF_TOOLS = {"pdf-to-word", "pdf-to-powerpoint", "pdf-to-excel", "pdf-to-pdfa", "compress-pdf", "repair-pdf", "ocr-pdf", "unlock-pdf", "protect-pdf", "redact-pdf", "translate-pdf"}
MIME = {"pdf":"application/pdf","docx":"application/vnd.openxmlformats-officedocument.wordprocessingml.document","pptx":"application/vnd.openxmlformats-officedocument.presentationml.presentation","xlsx":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
LANG = {"eng":"en","msa":"ms","chi_sim":"zh","ara":"ar","spa":"es","fra":"fr"}
class Options(BaseModel):
    text: str = Field(default="", max_length=200)
    password: str = Field(default="", max_length=128)
    language: str = "eng"

def run(command, timeout=85, cwd=None):
    subprocess.run(command, cwd=cwd, check=True, timeout=timeout, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

class SafeHTML(HTMLParser):
    """Convert only local, inert HTML markup. Never fetch links or remote resources."""
    allowed = {"html","body","main","section","article","div","p","h1","h2","h3","h4","h5","h6","br","hr","strong","b","em","i","u","ul","ol","li","table","tbody","thead","tr","td","th","caption","pre","code","blockquote"}
    dropped = {"script","style","iframe","object","embed","svg","math","head"}
    def __init__(self):
        super().__init__(convert_charrefs=True); self.output=[]; self.skip=0
    def handle_starttag(self,tag,attrs):
        if tag in self.dropped: self.skip+=1
        elif not self.skip and tag in self.allowed:self.output.append("<"+tag+">")
    def handle_endtag(self,tag):
        if tag in self.dropped: self.skip=max(0,self.skip-1)
        elif not self.skip and tag in self.allowed and tag not in {"br","hr"}:self.output.append("</"+tag+">")
    def handle_data(self,text):
        if not self.skip:self.output.append(escape(text))

def office_to_pdf(src, dest, root, tool):
    if tool=="html-to-pdf":
        safe=SafeHTML();safe.feed(src.read_text(encoding="utf-8",errors="replace"));src.write_text("<html><body>"+"".join(safe.output)+"</body></html>",encoding="utf-8")
    profile=(root/"profile").as_uri()
    run(["libreoffice","-env:UserInstallation="+profile,"--headless","--invisible","--norestore","--nodefault","--nolockcheck","--convert-to","pdf","--outdir",str(root),str(src)],cwd=root)
    out=src.with_suffix(".pdf")
    if not out.is_file(): raise ValueError("Office document could not be converted.")
    out.rename(dest)

def read_pdf(src):
    doc=fitz.open(src)
    if doc.needs_pass:doc.close();raise ValueError("This PDF is password protected. Unlock it first.")
    if not 0<len(doc)<=MAX_PAGES:doc.close();raise ValueError("Engine supports up to 100 pages per PDF.")
    return doc

def save_pdf(doc,dest):
    doc.save(dest,garbage=4,deflate=True,deflate_images=True,deflate_fonts=True)

def process(tool,src,root,opts):
    ext={"pdf-to-word":"docx","pdf-to-powerpoint":"pptx","pdf-to-excel":"xlsx"}.get(tool,"pdf")
    dest=root/("output."+ext)
    if tool in OFFICE:
        office_to_pdf(src,dest,root,tool);return dest
    if tool in {"protect-pdf","unlock-pdf"}:
        if not opts.password:raise ValueError("Enter a password.")
        reader=PdfReader(src)
        if reader.is_encrypted and not reader.decrypt(opts.password):raise ValueError("Incorrect PDF password.")
        if not 0<len(reader.pages)<=MAX_PAGES:raise ValueError("Engine supports up to 100 pages per PDF.")
        writer=PdfWriter(clone_from=reader)
        if tool=="protect-pdf":writer.encrypt(opts.password,algorithm="AES-256")
        writer.write(dest);return dest
    with read_pdf(src) as doc:
        if tool=="compress-pdf":
            # Optimize duplicate objects and compression without rasterizing pages.
            save_pdf(doc,dest)
        elif tool=="repair-pdf":
            save_pdf(doc,dest)
        elif tool=="redact-pdf":
            if not opts.text.strip():raise ValueError("Enter exact text to redact.")
            hits=0
            for page in doc:
                for rect in page.search_for(opts.text):
                    page.add_redact_annot(rect,fill=(0,0,0));hits+=1
                page.apply_redactions()
            if not hits:raise ValueError("No matching selectable text. OCR scanned PDFs first.")
            # Remove embedded files, XML metadata and ordinary metadata, too.
            doc.set_metadata({});doc.del_xml_metadata()
            for name in doc.embfile_names():doc.embfile_del(name)
            save_pdf(doc,dest)
        elif tool=="ocr-pdf":
            if opts.language not in LANG:raise ValueError("Unsupported OCR language.")
            with fitz.open() as output:
                for page in doc:
                    if page.get_text().strip():
                        output.insert_pdf(doc,from_page=page.number,to_page=page.number)
                    else:
                        scale=min(2.5,3000/max(page.rect.width,page.rect.height))
                        pix=page.get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False)
                        with fitz.open("pdf",pix.pdfocr_tobytes(language=opts.language)) as recognized:output.insert_pdf(recognized)
                save_pdf(output,dest)
        elif tool=="pdf-to-word":
            from pdf2docx import Converter
            converter=Converter(str(src))
            try:converter.convert(str(dest),start=0,end=len(doc))
            finally:converter.close()
        elif tool=="pdf-to-powerpoint":
            from pptx import Presentation
            from pptx.util import Inches
            prs=Presentation();prs.slide_width=Inches(13.333);prs.slide_height=Inches(7.5)
            for page in doc:
                scale=min(2,2500/max(page.rect.width,page.rect.height));pix=page.get_pixmap(matrix=fitz.Matrix(scale,scale),alpha=False)
                slide=prs.slides.add_slide(prs.slide_layouts[6])
                ratio=min(prs.slide_width/pix.width,prs.slide_height/pix.height)
                w,h=int(pix.width*ratio),int(pix.height*ratio)
                slide.shapes.add_picture(io.BytesIO(pix.tobytes("png")),(prs.slide_width-w)//2,(prs.slide_height-h)//2,width=w,height=h)
            prs.save(dest)
        elif tool=="pdf-to-excel":
            from openpyxl import Workbook
            from openpyxl.cell import WriteOnlyCell
            wb=Workbook(write_only=True);count=0
            for page in doc:
                for table in page.find_tables().tables:
                    count+=1;ws=wb.create_sheet("Table "+str(count))
                    for row in table.extract():
                        cells=[]
                        for value in row:
                            cell=WriteOnlyCell(ws,value=value or "");cell.data_type="s";cells.append(cell)
                        ws.append(cells)
            if not count:raise ValueError("No tables detected. Try a PDF with clearly defined tables.")
            wb.save(dest)
        elif tool=="pdf-to-pdfa":
            # Ghostscript with an explicit sRGB output intent.
            icc=Path("/usr/share/color/icc/ghostscript/srgb.icc")
            if not icc.exists():raise ValueError("PDF/A color profile is unavailable on this engine.")
            templates=list(Path("/usr/share/ghostscript").glob("*/lib/PDFA_def.ps"))
            if not templates:raise ValueError("PDF/A definition is unavailable.")
            text=templates[0].read_text();text=re.sub(r"/ICCProfile\s+\([^)]*\)",f"/ICCProfile ({icc})",text)
            ps=root/"PDFA_def.ps";ps.write_text(text)
            run(["gs","-dSAFER","--permit-file-read="+str(icc),"-dBATCH","-dNOPAUSE","-dPDFA=2","-dPDFACompatibilityPolicy=2","-sColorConversionStrategy=RGB","-sDEVICE=pdfwrite","-sOutputFile="+str(dest),str(ps),str(src)],cwd=root)
        elif tool=="translate-pdf":
            if opts.language not in LANG:raise ValueError("Unsupported target language.")
            # Offline English-source model, installed by the operator. Never downloads models at request time.
            from argostranslate import translate
            target=LANG[opts.language]
            from docx import Document
            word=Document()
            for page in doc:
                original=page.get_text().strip()
                if not original:continue
                if target=="en":translated=original
                else:
                    languages=translate.get_installed_languages()
                    source=next((l for l in languages if l.code=="en"),None)
                    target_language=next((l for l in languages if l.code==target),None)
                    if not source or not target_language:raise ValueError("The selected offline translation model is not installed.")
                    translated=source.get_translation(target_language).translate(original)
                word.add_heading("Page "+str(page.number+1),level=2);word.add_paragraph(translated)
            if not word.paragraphs:raise ValueError("No selectable text found. Run OCR first.")
            translated_doc=root/"translation.docx";word.save(translated_doc)
            office_to_pdf(translated_doc,dest,root,"translate-pdf")
        else:raise ValueError("Unsupported tool.")
    return dest

@app.get("/health")
def health():return {"ok":True}

@app.post("/convert")
def convert(tool: str=Form(...),options: str=Form(...),file:UploadFile=File(...),authorization:str=Header(default="")):
    secret=os.environ.get("DOCUMENT_ENGINE_SECRET","")
    if not secret or not hmac.compare_digest(authorization,"Bearer "+secret):raise HTTPException(401,"Unauthorized")
    suffix=Path(file.filename or "").suffix.lower()
    if tool in OFFICE:
        if suffix not in OFFICE[tool]:raise HTTPException(422,"Unsupported Office file type.")
    elif tool not in PDF_TOOLS or suffix!=".pdf":raise HTTPException(422,"Unsupported tool or file type.")
    try:opts=Options.model_validate_json(options)
    except ValidationError:raise HTTPException(422,"Invalid conversion options.")
    if not SLOTS.acquire(blocking=False):raise HTTPException(503,"Document engine is busy. Try again shortly.")
    try:
        with tempfile.TemporaryDirectory(prefix="bluto-") as folder:
            root=Path(folder);src=root/("input"+suffix)
            size=0
            with src.open("wb") as out:
                while chunk:=file.file.read(1024*1024):
                    size+=len(chunk)
                    if size>MAX_SIZE:raise HTTPException(413,"File exceeds the 20 MB engine limit.")
                    out.write(chunk)
            if not size:raise ValueError("Empty input file.")
            dest=process(tool,src,root,opts)
            if not dest.exists() or dest.stat().st_size>MAX_OUTPUT:raise ValueError("Output missing or exceeds the 80 MB limit.")
            return Response(dest.read_bytes(),media_type=MIME[dest.suffix[1:]],headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"})
    except HTTPException:raise
    except ValueError as exc:raise HTTPException(422,str(exc))
    except (subprocess.TimeoutExpired,subprocess.CalledProcessError):raise HTTPException(422,"Document engine could not convert the file within its limits.")
    except Exception:raise HTTPException(422,"Invalid document, unsupported formatting, or conversion failed.")
    finally:
        SLOTS.release();file.file.close()
