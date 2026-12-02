/**
 * Local OCR for printed scans. Runs the open-source Tesseract engine
 * (WebAssembly) from files shipped in ./vendor/, so the image never leaves
 * the device and no CDN is needed. Printed Latin text only: handwriting is
 * not supported, and every result is an uncorrected draft for review.
 */
export const MAX_IMAGES = 20;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_TEXT = 250000;
export const LOW_CONFIDENCE = 70;
export const VENDOR = new URL('./vendor/', import.meta.url).href;
const IMAGE_TYPE = /\.(png|jpe?g|webp|bmp|gif)$/i;
export const isImageFile = file => IMAGE_TYPE.test(file?.name || '');

let loading;
function loadLibrary() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  loading ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = VENDOR + 'tesseract.min.js';
    script.onload = () => resolve(globalThis.Tesseract);
    script.onerror = () => { loading = null; reject(new Error('The local OCR engine files could not be loaded. Paste the text instead; your image was not sent anywhere.')); };
    document.head.append(script);
  });
  return loading;
}

/** Default engine: one worker, reused. recognize(file) -> {text, confidence}. */
export async function localEngine({progress = () => {}} = {}) {
  const T = await loadLibrary();
  const worker = await T.createWorker('eng', 1, {
    workerPath: VENDOR + 'worker.min.js',
    corePath: VENDOR + 'tesseract-core-simd-lstm.js',
    langPath: VENDOR,
    gzip: false,
    workerBlobURL: false,
    cacheMethod: 'none',
    logger: m => { if (m.status === 'recognizing text') progress(m.progress); },
  });
  return {
    async recognize(file) { const r = await worker.recognize(file); return {text: r.data.text, confidence: r.data.confidence}; },
    async close() { await worker.terminate(); },
  };
}

/** OCR each image as one page, in the order given. Never drops a page silently. */
export async function ocrImages(files, {engine, progress = () => {}} = {}) {
  if (!files?.length) throw new Error('Choose at least one image.');
  if (files.length > MAX_IMAGES) throw new Error(`Choose ${MAX_IMAGES} images or fewer. Nothing was truncated.`);
  for (const f of files) {
    if (!isImageFile(f)) throw new Error(`${f.name || 'A file'} is not a PNG, JPEG, WebP, BMP or GIF image.`);
    if (f.size > MAX_IMAGE_BYTES) throw new Error(`${f.name} is over 8 MB. Resize or crop it first.`);
  }
  const own = !engine;
  engine ||= await localEngine({progress: p => progress(null, files.length, p)});
  const pages = [], missing = [], lowConfidence = [];
  let total = 0;
  try {
    for (let i = 0; i < files.length; i++) {
      progress(i + 1, files.length, 0);
      const {text, confidence} = await engine.recognize(files[i]);
      const clean = String(text || '').replace(/\r\n?/g, '\n').replace(/([^\n])\n(?!\n)/g, '$1 ').trim();
      total += clean.length;
      if (total > MAX_TEXT) throw new Error('Recognized text exceeds the limit. Use fewer pages; nothing was truncated.');
      if (!clean) { missing.push(i + 1); continue; }
      if (confidence < LOW_CONFIDENCE) lowConfidence.push({page: i + 1, confidence: Math.round(confidence)});
      pages.push({page: i + 1, pageKind: 'Scan image', text: clean});
    }
  } finally { if (own) await engine.close?.(); }
  if (!pages.length) throw new Error('No text was recognized. The scan may be handwriting, too small or too faint. Supply a transcription.');
  return {pages, missing, lowConfidence, totalPages: files.length};
}
