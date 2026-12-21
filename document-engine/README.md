# Self-hosted Blutobox document engine

The Next.js/Cloudflare runtime cannot run LibreOffice, Ghostscript and Tesseract binaries.
This separate service avoids a commercial conversion API. Browser-only tools continue
working without it. Advanced tools show a clear unavailable state until configured.

## Deploy

1. Build this image on a machine or container hosting service you control:
   `docker build -t blutobox-document-engine document-engine`.
2. Generate a long random shared secret (for example `openssl rand -hex 32`).
   Launch as a non-root container behind an HTTPS reverse proxy. Set
   `DOCUMENT_ENGINE_SECRET` in the container environment. Restrict ingress to the
   proxy, disable outbound internet access (including metadata/private network
   addresses) for document processes, and give the container CPU, memory, process
   and request-time limits. Mount a bounded writable /tmp; do not mount other host
   directories or credentials. Example local smoke-test only:
   ```sh
   docker run --rm --read-only --tmpfs /tmp:rw,nosuid,size=512m --memory=2g \
     --cpus=2 --pids-limit=128 --cap-drop=ALL --security-opt=no-new-privileges \
     -e DOCUMENT_ENGINE_SECRET -p 127.0.0.1:8080:8080 blutobox-document-engine
   ```
3. Set `DOCUMENT_ENGINE_URL=https://your-engine.example` and the same
   `DOCUMENT_ENGINE_SECRET` in the Blutobox Cloudflare/Vercel environment.
   Existing Upstash Redis credentials must be set too. Configure HTTPS before
   enabling the public endpoint, and apply a 21 MB request size limit at the
   reverse proxy. Use a reverse proxy/host that permits long-running responses.
4. Test the routes with small documents before making them public. Confirm temp
   directories are cleaned and that requests over the limit are rejected.
5. For translation, pre-install Argos Translate offline EN → target language
   model packages into the container's Argos data directory, using a mounted
   persistent read-only model volume and the documented Argos installer. Only
   installed language pairs will work; the engine never fetches models when
   processing user files.

The web UI processes files sequentially, returns independent results and offers a
ZIP download. The engine has a 20 MB input / 80 MB output / 100-page PDF limit,
one active conversion per instance and no persistent file storage.

## Fidelity and scope

- Word, PowerPoint and Excel to PDF use LibreOffice. Fonts or complex Office
  features can render differently from Microsoft Office. Embed/install required fonts.
- HTML supports local inert markup only, no external URLs, scripts or assets.
- PDF to PowerPoint creates slide images, not editable text or shapes.
- PDF to Excel extracts detected tables, not formulas or arbitrary layouts.
- PDF to Word uses pdf2docx; complex/scanned PDFs may need OCR and manual editing.
- PDF/A uses Ghostscript PDF/A-2 conversion; validate outputs with veraPDF before
  making any formal conformance claim. OCR supports installed Tesseract languages.
- Compression and repair are best effort; original files are not overwritten.
- Redaction removes matching selectable text and underlying content using PDF
  redaction; scanned/image-only documents need OCR and review. It is not a general
  metadata/sensitive-data detector. Signatures in the browser are visible typed names,
  not certificate signatures or a multi-party e-sign workflow.
- Translation is English-source text only, loses original layout, and needs offline
  language packages. Local summary is extractive, not a generative AI service.

## Future desktop app

The conversion service has a small HTTP interface independent of Next.js. A Windows
desktop app can launch the engine on an ephemeral local loopback port with a random
session token and use OS-native file pickers, instead of sending documents to a server.
Bundle only locally installed conversion binaries and models, review their licenses,
and distribute signed installers. No hosted API is required for that future design.
