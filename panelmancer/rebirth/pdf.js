/** Optional PDF.js adapter. Release builds prefer a locally bundled, integrity-checked copy. */
export const PDFJS_VERSION = '6.5.438';
async function loadPdfJs() {
  const localBase = new URL('./vendor/', import.meta.url);
  try {
    const local = await import(new URL('pdf.mjs', localBase).href);
    local.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.mjs', localBase).href;
    return {library:local,assetBase:localBase};
  } catch {
    const remoteBase = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/`;
    try {
      const remote = await import(remoteBase + 'pdf.mjs');
      remote.GlobalWorkerOptions.workerSrc = remoteBase + 'pdf.worker.mjs';
      return {library:remote,assetBase:new URL('../',remoteBase)};
    } catch {
      throw new Error('PDF.js could not load from the bundled copy or the consented jsDelivr fallback. Check your connection, or paste the text instead. Your PDF was not uploaded.');
    }
  }
}
export async function extractPdf(buffer, {pdfjs, progress = () => {}} = {}) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > 10 * 1024 * 1024) throw new Error('Choose a PDF under 10 MB.');
  let assetBase;
  if (!pdfjs) { const loaded=await loadPdfJs(); pdfjs=loaded.library; assetBase=loaded.assetBase; }
  const options={data:new Uint8Array(buffer),isEvalSupported:false,disableFontFace:true,useSystemFonts:false};
  if(assetBase){
    options.cMapUrl=new URL('cmaps/',assetBase).href;
    options.cMapPacked=true;
    options.standardFontDataUrl=new URL('standard_fonts/',assetBase).href;
    options.wasmUrl=new URL('wasm/',assetBase).href;
  }
  const task = pdfjs.getDocument(options);
  let document;
  try {
    document = await task.promise;
    if (document.numPages > 60) throw new Error('Choose a PDF excerpt with no more than 60 pages. No pages were silently dropped.');
    const pages = [], missing = [];
    let total = 0;
    for (let number = 1; number <= document.numPages; number++) {
      progress(number, document.numPages);
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (typeof item.str === 'string') text += item.str + (item.hasEOL ? '\n' : ' ');
      }
      text = text.trim(); total += text.length;
      if (total > 250000) throw new Error('PDF text exceeds the baseline limit. Select a shorter excerpt; no source was truncated.');
      if (text) pages.push({page:number,pageKind:'PDF page',text}); else missing.push(number);
      page.cleanup?.();
    }
    if (!pages.length) throw new Error('No readable text layer was found. This may be a scanned PDF. Supply a transcription; OCR is not implemented.');
    return {pages,missing,totalPages:document.numPages};
  } catch (error) {
    if (error?.name === 'PasswordException') throw new Error('Password-protected PDFs are not supported in this baseline.');
    throw error;
  } finally { try { if (document) await document.destroy(); else await task.destroy?.(); } catch { /* cleanup must not mask the real error */ } }
}
