/** Optional EPUB adapter. No third-party code: ZIP central-directory parsing plus
 * browser-native DecompressionStream for deflated entries. Files are read locally;
 * nothing is uploaded. Embedded raster images (JPEG/PNG/WebP/AVIF) are extracted
 * with their archive paths so panels can reuse the book's own artwork with
 * provenance; SVG/GIF and oversized images are skipped and disclosed. Honest
 * limits: no DRM, no fixed-layout, spine item indices are disclosed instead of
 * printed page numbers. */
const MAX_BYTES = 10 * 1024 * 1024, MAX_SPINE = 60, MAX_TEXT = 250000;
const MAX_IMAGES = 4, MAX_IMAGE_BYTES = 1400000; // matches the per-image upload cap; 4 images stay inside the 8 MB project artwork budget
const IMAGE_TYPES = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };

function readZipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End of central directory: search from the tail for its signature.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('This is not a readable EPUB (no ZIP directory found). Export a standard .epub and try again.');
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressed = view.getUint32(offset + 20, true);
    const uncompressed = view.getUint32(offset + 24, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    entries.set(name, { method, compressed, uncompressed, localOffset });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  const data = name => {
    const entry = entries.get(name);
    if (!entry) return null;
    const localNameLen = view.getUint16(entry.localOffset + 26, true);
    const localExtraLen = view.getUint16(entry.localOffset + 28, true);
    const start = entry.localOffset + 30 + localNameLen + localExtraLen;
    return { entry, bytes: bytes.subarray(start, start + entry.compressed) };
  };
  return { entries, data };
}

const MAX_ENTRY = 2 * 1024 * 1024; // any single XML/XHTML member; caps run DURING decompression
async function inflate(entry, raw) {
  if (entry.uncompressed > MAX_ENTRY) throw new Error('An EPUB member exceeds the 2 MB safety limit before decompression. This archive is outside the supported baseline.');
  if (entry.method === 0) { if (raw.length > MAX_ENTRY) throw new Error('An EPUB member exceeds the 2 MB safety limit.'); return raw; }
  if (entry.method !== 8) throw new Error('This EPUB uses an unsupported compression method. Only stored and deflated entries are supported.');
  if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot decompress EPUB files (DecompressionStream is unavailable). Try a current browser or paste the text instead.');
  const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_ENTRY) { await reader.cancel(); throw new Error('An EPUB member expands past the 2 MB safety limit during decompression. The archive was not fully read (zip-bomb guard).'); }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.byteLength; }
  return out;
}

/** Minimal text pull from an XHTML spine document: paragraphs and headings in
 * document order, scripts/styles/navigation skipped. Not a layout engine. */
function spineText(html, parseDocument) {
  const doc = parseDocument(html);
  const chunks = [];
  const imageRefs = [];
  // Single document-order pass: image references are anchored to the index of
  // the nearest preceding text block, so callers can match art to the panel
  // closest to its reference point. -1 means the image precedes all text.
  let paraIndex = -1;
  for (const el of doc.querySelectorAll('p,h1,h2,h3,h4,h5,h6,blockquote,li,pre,img,image')) {
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'IMG' || tag === 'IMAGE') {
      const ref = el.getAttribute('src') || el.getAttribute('xlink:href') || el.getAttribute('href') || '';
      if (ref && !/^[a-z]+:/i.test(ref) && !ref.startsWith('//')) imageRefs.push({ ref, para: paraIndex });
    } else {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) { chunks.push(text); paraIndex++; }
    }
  }
  return { chunks, imageRefs };
}

/** True when an image href referenced from a spine document resolves to the same
 * archive member as the manifest href. Handles './x.png', '../images/x.png' and
 * plain 'x.png' against the manifest's base directory. */
function resolveRef(manifestHref, ref) {
  const clean = ref.split('#')[0].split('?')[0];
  if (!clean) return false;
  const resolve = p => {
    const out = [];
    for (const seg of p.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') out.pop(); else out.push(seg);
    }
    return out.join('/');
  };
  const target = resolve(manifestHref);
  const direct = resolve(clean);
  if (direct === target) return true;
  // Relative refs from spine documents resolve against that document's own
  // directory, which varies per document; accept a filename-anchored match.
  const tail = target.split('/').pop();
  if (direct === tail) return true;
  return target.endsWith(direct) || direct.endsWith(target);
}

export async function extractEpub(buffer, { progress = () => {}, parseDocument } = {}) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength > MAX_BYTES) throw new Error('Choose an EPUB under 10 MB.');
  if (!parseDocument) {
    if (typeof DOMParser !== 'function') throw new Error('This environment cannot parse EPUB markup.');
    const dom = new DOMParser();
    parseDocument = html => dom.parseFromString(html, 'application/xhtml+xml');
  }
  const zip = readZipEntries(new Uint8Array(buffer));
  const text = async name => {
    const found = zip.data(name);
    return found ? new TextDecoder().decode(await inflate(found.entry, found.bytes)) : null;
  };
  const container = await text('META-INF/container.xml');
  if (!container) throw new Error('This EPUB has no META-INF/container.xml. It may be a different format renamed to .epub.');
  const opfPath = parseDocument(container).querySelector('rootfile')?.getAttribute('full-path');
  if (!opfPath) throw new Error('This EPUB does not declare a package document (OPF).');
  const opf = await text(opfPath);
  if (!opf) throw new Error('The declared package document is missing from this EPUB.');
  const doc = parseDocument(opf);
  const manifest = new Map();
  for (const item of doc.querySelectorAll('manifest item')) {
    const mediaType = item.getAttribute('media-type') || '';
    const href = item.getAttribute('href');
    manifest.set(item.getAttribute('id'), mediaType === 'application/xhtml+xml' ? href : { href, mediaType });
  }
  const spine = [...doc.querySelectorAll('spine itemref')].map(ref => ref.getAttribute('idref')).filter(Boolean);
  if (!spine.length) throw new Error('This EPUB declares no reading order (spine). Fixed-layout or unusual packaging is not supported.');
  if (spine.length > MAX_SPINE) throw new Error(`Choose an EPUB excerpt with no more than ${MAX_SPINE} spine documents. No chapters were silently dropped.`);
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const meta = selector => doc.querySelector(selector)?.textContent?.trim() || '';
  const pages = [], missing = [], pageImageRefs = [];
  let total = 0;
  for (let i = 0; i < spine.length; i++) {
    progress(i + 1, spine.length);
    const entry = manifest.get(spine[i]);
    const href = typeof entry === 'string' ? entry : null;
    const html = href ? await text(base + href) : null;
    if (!html) { missing.push(i + 1); continue; }
    if (/encryption/.test(html.slice(0, 200))) throw new Error('This EPUB appears to be DRM-protected. Protected books cannot be imported; use a DRM-free excerpt you have rights to adapt.');
    const { chunks, imageRefs } = spineText(html, parseDocument);
    for (const r of imageRefs) pageImageRefs.push({ page: i + 1, ref: r.ref, para: r.para });
    const text2 = chunks.join('\n\n');
    total += text2.length;
    if (total > MAX_TEXT) throw new Error('EPUB text exceeds the baseline limit. Select a shorter excerpt; no source was truncated.');
    if (text2) pages.push({ page: i + 1, pageKind: 'EPUB spine document', text: text2 }); else missing.push(i + 1);
  }
  if (!pages.length) throw new Error('No readable text was found in this EPUB. It may be image-only; supply a transcription instead.');
  // Embedded raster artwork: reuse the book's own images, never generated art.
  const images = [];
  let imagesSkipped = 0;
  for (const value of manifest.values()) {
    if (typeof value === 'string' || !value || !IMAGE_TYPES[value.mediaType]) continue;
    if (images.length >= MAX_IMAGES) { imagesSkipped++; continue; }
    const found = zip.data(base + value.href);
    if (!found || found.entry.uncompressed > MAX_IMAGE_BYTES) { imagesSkipped++; continue; }
    const bytes = await inflate(found.entry, found.bytes);
    if (bytes.length > MAX_IMAGE_BYTES) { imagesSkipped++; continue; }
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    // Association: which spine documents reference this image (by resolved archive path).
    const mine = pageImageRefs.filter(r => resolveRef(value.href, r.ref) === true);
    const referencedBy = [...new Set(mine.map(r => r.page))];
    // Reference anchors: paragraph position of each reference inside its spine
    // document, so a panel can be matched by proximity. Position is a fact
    // from the archive; it never implies the image depicts that passage.
    const anchors = mine.map(r => ({ page: r.page, para: r.para }));
    images.push({ name: value.href, dataUri: `data:${value.mediaType};base64,${btoa(binary)}`, referencedBy, anchors });
  }
  return { pages, missing, totalPages: spine.length, title: meta('title'), author: meta('creator'), images, imagesSkipped };
}
