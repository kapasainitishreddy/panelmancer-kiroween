/** Source-linked, extractive storyboard model. No model calls or scientific verification. */
export const MODES = ['novel', 'archive', 'research'];
export const RIGHTS = ['unknown', 'owned', 'permission', 'public-domain'];
export const THEMES = ['nocturne', 'parchment', 'blueprint'];
const MAX_TEXT = 250000;
const clone = value => structuredClone(value);
const fail = message => { throw new Error(message); };
const textField = (value, max, name) => {
  if (typeof value !== 'string' || value.length > max) fail(`Invalid ${name}.`);
  return value;
};
export function safeUrl(value = '') {
  if (!value) return '';
  try { const url = new URL(value); if (url.protocol === 'https:' || url.protocol === 'http:') return url.href; } catch {}
  return fail('Source URL must be an http or https address.');
}
export function safeImage(value = '') {
  if (!value) return '';
  // Limit raised 2026-11-28 (assistant review): the approved cinematic art pack ships
  // byte-identical Firefly PNGs (Content Credentials pointer embedded); the largest is
  // ~1.66 MB binary, ~2.22 MB as a base64 data URI, over the old 2,000,000-char cap.
  if (typeof value === 'string' && value.length <= 3000000 && /^data:image\/(png|jpeg|webp|avif);base64,[A-Za-z0-9+/=\r\n]+$/.test(value)) return value;
  return fail('Use a raster PNG, JPEG, WebP or AVIF under the image limit.');
}
function excerpt(text) {
  if (text.length <= 440) return text;
  const stop = text.lastIndexOf(' ', 440);
  return text.slice(0, stop > 250 ? stop : 440);
}
function titleFor(mode, text, index) {
  if (mode === 'research') {
    if (/\b(limitations?|uncertain|cannot|may not|small sample)\b/i.test(text)) return 'Caution in the source';
    if (/\b(method|examined|experiment|measured|cut|placing)\b/i.test(text)) return 'Method excerpt';
    if (/\b(observed|found|perceive|result)\b/i.test(text)) return 'Observation excerpt';
    return 'Research excerpt ' + (index + 1);
  }
  return (mode === 'archive' ? 'Archive fragment ' : 'Scene ') + String(index + 1).padStart(2, '0');
}
export function createProject({title = 'Untitled resurrection', author = '', url = '', mode = 'novel', rights = 'unknown', text, pages, limit = 8, note = '', spread = false, skipLeading = false} = {}) {
  if (!MODES.includes(mode) || !RIGHTS.includes(rights)) fail('Invalid mode or rights declaration.');
  if (!Number.isInteger(Number(limit)) || limit < 1 || limit > 24) fail('Choose 1–24 panels.');
  const inputs = pages ?? [{page:null, text}];
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 60) fail('Use 1–60 source pages.');
  const blocks = [];
  let total = 0;
  for (const item of inputs) {
    if (!item || typeof item.text !== 'string') fail('Source must contain readable text.');
    if (item.page !== null && (!Number.isInteger(item.page) || item.page < 1)) fail('Invalid source page number.');
    const normalized = item.text.replace(/\r\n?/g, '\n');
    total += normalized.length;
    if (total > MAX_TEXT) fail('Select a passage under 250,000 characters; the source was not truncated.');
    for (const paragraph of normalized.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)) {
      // Preserve long paragraphs as complete blocks; only visible captions are excerpted.
      blocks.push({id:'b' + (blocks.length + 1), page:item.page, pageKind:item.pageKind || null, text:paragraph});
    }
  }
  if (!blocks.length || blocks.length > 2000) fail('Use 1–2,000 nonempty source paragraphs.');
  const pool = skipLeading && blocks.length > 1 ? blocks.slice(1) : blocks;
  const chosen = spread && pool.length > Number(limit) ? Array.from({length: Number(limit)}, (_, i) => pool[Math.floor(i * pool.length / Number(limit))]) : pool.slice(0, Number(limit));
  const panels = chosen.map((block, i) => {
    const quote = excerpt(block.text);
    return {id:'p' + (i + 1), title:titleFor(mode, block.text, i), caption:quote, captionKind:'quotation', note:'', image:'', artCredit:'No illustration added', reviewed:false, evidence:{blockId:block.id,start:0,end:quote.length,quote}};
  });
  return validateProject({schema:'panelmancer-rebirth-v1',mode,theme:mode === 'research' ? 'blueprint' : mode === 'archive' ? 'parchment' : 'nocturne',layout:'comic',rights,source:{title,author,url:safeUrl(url),note,blocks},panels});
}
export function validateProject(raw, {restore = false} = {}) {
  if (!raw || raw.schema !== 'panelmancer-rebirth-v1' || !MODES.includes(raw.mode) || !RIGHTS.includes(raw.rights)) fail('Unsupported Panelmancer project.');
  if (!THEMES.includes(raw.theme) || !['comic','webtoon'].includes(raw.layout)) fail('Invalid reading style.');
  const source = raw.source;
  if (!source || !Array.isArray(source.blocks) || !source.blocks.length || source.blocks.length > 2000) fail('Invalid source blocks.');
  const seen = new Set(); let size = 0;
  const blocks = source.blocks.map(b => {
    if (!b || !/^b[1-9]\d{0,4}$/.test(b.id) || seen.has(b.id)) fail('Invalid source block ID.');
    seen.add(b.id);
    const value = textField(b.text, MAX_TEXT, 'source text'); size += value.length;
    if (!value.trim() || size > MAX_TEXT || (b.page !== null && (!Number.isInteger(b.page) || b.page < 1))) fail('Invalid source size or page.');
    return {id:b.id,page:b.page,pageKind:typeof b.pageKind === 'string' && b.pageKind.length <= 40 ? b.pageKind : null,text:value};
  });
  if (!Array.isArray(raw.panels) || !raw.panels.length || raw.panels.length > 24) fail('Use 1–24 storyboard panels.');
  const ids = new Set();
  let imageBudget = 0;
  const panels = raw.panels.map(p => {
    if (!p || !/^p[1-9]\d{0,4}$/.test(p.id) || ids.has(p.id)) fail('Invalid panel ID.');
    ids.add(p.id);
    const e = p.evidence, block = blocks.find(b => b.id === e?.blockId);
    if (!block || !Number.isInteger(e.start) || !Number.isInteger(e.end) || e.start < 0 || e.end <= e.start || e.end > block.text.length || block.text.slice(e.start,e.end) !== e.quote) fail('Panel evidence does not match the source.');
    imageBudget += typeof p.image === 'string' ? p.image.length : 0;
    // Budget raised 2026-11-28 (assistant review): the approved cinematic art pack is
    // byte-identical Firefly PNGs, ~12.5 MB of base64 across 8 panels; keep the per-image
    // cap in safeImage and the backup restore cap consistent with this total.
    if (imageBudget > 16000000) fail('Total artwork exceeds the 16 MB embedded-image budget.');
    const caption = textField(p.caption, 2000, 'caption');
    if (!caption.trim() || !['quotation','adaptation'].includes(p.captionKind)) fail('Invalid panel caption.');
    if (p.captionKind === 'quotation' && caption !== e.quote) fail('A quotation must exactly match its source evidence.');
    return {id:p.id,title:textField(p.title,140,'panel title'),caption,captionKind:p.captionKind,note:textField(p.note ?? '',1000,'editorial note'),image:safeImage(p.image),artCredit:textField(p.artCredit ?? '',300,'art credit'),reviewed:restore ? false : p.reviewed === true,evidence:clone(e)};
  });
  return {schema:raw.schema,mode:raw.mode,theme:raw.theme,layout:raw.layout,rights:raw.rights,source:{title:textField(source.title,160,'title'),author:textField(source.author ?? '',140,'author'),url:safeUrl(source.url),note:textField(source.note ?? '',1000,'source note'),blocks},panels};
}
export function updatePanel(project, id, patch) {
  const next = clone(project), panel = next.panels.find(p => p.id === id);
  if (!panel) fail('Panel not found.');
  for (const field of ['title','caption','note','image','artCredit']) if (field in patch) panel[field] = patch[field];
  panel.captionKind = panel.caption === panel.evidence.quote ? 'quotation' : 'adaptation';
  panel.reviewed = false;
  return validateProject(next);
}
export function approvePanel(project, id) {
  const next = validateProject(project), panel = next.panels.find(p => p.id === id);
  if (!panel) fail('Panel not found.');
  panel.reviewed = true;
  return next;
}
/**
 * Editorial removal of a derived panel. The source paragraph stays in the
 * record; the audit's existing uncovered-paragraph count and
 * selected-storyboard warning disclose the omission. Other panels, their
 * captions and their review state are untouched; at least one panel remains.
 */
export function removePanel(project, id) {
  const next = clone(project);
  if (!next.panels.some(p => p.id === id)) fail('Panel not found.');
  if (next.panels.length <= 1) fail('A storyboard keeps at least one panel. Remove its source paragraphs instead.');
  next.panels = next.panels.filter(p => p.id !== id);
  return validateProject(next);
}
export function setMetadata(project, patch) {
  const next = clone(project);
  for (const key of ['title','author','url','note']) if (key in patch) next.source[key] = patch[key];
  next.panels.forEach(p => { p.reviewed = false; });
  return validateProject(next);
}
export function audit(project) {
  const blockers = [], warnings = [];
  let broken = 0;
  for (const panel of project.panels) {
    const e = panel.evidence, b = project.source.blocks.find(b => b.id === e.blockId);
    if (!b || b.text.slice(e.start,e.end) !== e.quote || (panel.captionKind === 'quotation' && panel.caption !== e.quote)) broken++;
  }
  const reviewed = project.panels.filter(p => p.reviewed).length;
  const covered = new Set(project.panels.map(p => p.evidence.blockId)).size;
  const omitted = project.source.blocks.length - covered;
  if (project.rights === 'unknown') blockers.push('Declare your rights to adapt and share this material.');
  if (reviewed !== project.panels.length) blockers.push(`Review ${project.panels.length-reviewed} remaining panels before publishing.`);
  if (broken) blockers.push(`${broken} source references do not match.`);
  warnings.push(`This is a selected storyboard, not a full-document adaptation. ${omitted} source ${omitted === 1 ? 'paragraph has' : 'paragraphs have'} no panel.`);
  if (project.panels.some(p => p.captionKind === 'adaptation')) warnings.push('Editorial adaptations are not verbatim quotations; check meaning against the linked source.');
  if (project.mode === 'research') warnings.push('Human scientific review is required. Historical observations are not current clinical guidance, and no absent methods, findings or limitations have been inferred.');
  if (project.mode === 'archive') warnings.push('Transcription may contain uncertain readings. Images are illustrations, not archival photographs.');
  if (project.panels.some(p => !p.image)) warnings.push('Some panels have no illustration yet; none is generated for you.');
  return {broken,reviewed,covered,omitted,total:project.source.blocks.length,blockers,warnings};
}

/** Restore the original page grouping rather than mistaking paragraphs for PDF pages. */
/** Distance between an image's reference point in a spine document and a
 * panel's own paragraph index within that document. Position-anchored
 * association only: proximity is a fact read from the archive, never a claim
 * that the image depicts the passage. Images without anchors on the page sort
 * last but stay eligible. */
export function referenceDistance(image, page, paraIndex) {
  const anchors = (Array.isArray(image.anchors) ? image.anchors : []).filter(a => a && a.page === page);
  if (!anchors.length) return Number.MAX_SAFE_INTEGER - 1;
  return Math.min(...anchors.map(a => Math.abs((a.para ?? 0) - paraIndex)));
}

export function sourcePages(project) {
  const pages = [];
  for (const block of project.source.blocks) {
    const last = pages[pages.length - 1];
    if (last && last.page === block.page && last.pageKind === (block.pageKind ?? null)) last.text += '\n\n' + block.text;
    else pages.push({page:block.page,pageKind:block.pageKind ?? null,text:block.text});
  }
  return pages;
}
