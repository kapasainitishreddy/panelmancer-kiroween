/**
 * Multi-chapter books. A long work is split into chapters at explicit
 * "Chapter N" / "Part N" / "Book N" / "Letter N" heading paragraphs. Each chapter is an
 * ordinary, fully validated panelmancer-rebirth-v1 project, so source
 * evidence, review gates and the offline reader work per chapter unchanged.
 * Nothing is inferred: a text with no recognizable headings stays one chapter.
 * Panels in a chapter are spread across that whole chapter instead of
 * clustering at its opening; the audit still reports omitted paragraphs.
 */
import {createProject, validateProject, audit, RIGHTS} from './model.js';
import {exportReader} from './presentation.js';

export const BOOK_SCHEMA = 'panelmancer-book-v1';
const MAX_CHAPTERS = 60;
const MAX_FRONT = 60000;
const fail = message => { throw new Error(message); };
const WORDS = new Set('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' '));

/** Only a short single-line paragraph "Chapter <number|roman|number word> ..." counts as a heading. */
export function isHeading(paragraph) {
  const text = paragraph.trim();
  if (!text || text.includes('\n') || text.length > 90) return false;
  const m = /^(chapter|book|part|letter)\s+(\S+?)([.:]?)(\s.*)?$/i.exec(text);
  if (!m) return false;
  const token = m[2].replace(/[.:]$/, '');
  return /^[IVXLCDM]{1,8}$/.test(token) || /^\d{1,3}$/.test(token) || WORDS.has(token.toLowerCase());
}

export function splitChapters(inputs) {
  const chapters = [];
  let current = null;
  const open = (title, heading = false) => { current = {title, heading, pages: []}; chapters.push(current); };
  for (const item of inputs) {
    const normalized = String(item.text).replace(/\r\n?/g, '\n');
    let buffer = [];
    const flush = () => {
      if (buffer.length) {
        if (!current) open('Opening');
        current.pages.push({page: item.page ?? null, pageKind: item.pageKind || null, text: buffer.join('\n\n')});
      }
      buffer = [];
    };
    for (const paragraph of normalized.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)) {
      if (isHeading(paragraph)) { flush(); open(paragraph.slice(0, 80), true); }
      buffer.push(paragraph);
    }
    flush();
  }
  if (chapters.length === 1 && chapters[0].title === 'Opening') chapters[0].title = 'Whole text';
  if (chapters.length > MAX_CHAPTERS) fail(`Found ${chapters.length} chapters; the limit is ${MAX_CHAPTERS}. Nothing was truncated.`);
  return chapters.filter(c => c.pages.length);
}

export function createBook({title = 'Untitled book', author = '', url = '', mode = 'novel', rights = 'unknown', text, pages, limit = 8, note = ''} = {}) {
  if (!RIGHTS.includes(rights)) fail('Invalid rights declaration.');
  const all = splitChapters(pages ?? [{page: null, text}]);
  if (!all.length) fail('Source must contain readable text.');
  // Text before the first real heading (title page, license, contents list) is front matter:
  // kept verbatim as source, never turned into story panels.
  const hasFront = all.length > 1 && !all[0].heading && all[0].title === 'Opening';
  const front = hasFront ? all[0].pages.map(p => p.text).join('\n\n').slice(0, MAX_FRONT) : '';
  const chapters = hasFront ? all.slice(1) : all;
  const made = chapters.map((c, i) => ({
    id: 'ch' + (i + 1),
    title: c.title,
    project: createProject({title, author, url, mode, rights, pages: c.pages, limit: Math.min(limit, 24), note, spread: true, skipLeading: c.heading}),
  }));
  return validateBook({schema: BOOK_SCHEMA, title, front, active: made[0].id, chapters: made});
}

export function validateBook(raw, {restore = false} = {}) {
  if (!raw || raw.schema !== BOOK_SCHEMA || !Array.isArray(raw.chapters) || !raw.chapters.length || raw.chapters.length > MAX_CHAPTERS) fail('Unsupported Panelmancer book.');
  const seen = new Set();
  const chapters = raw.chapters.map(c => {
    if (!c || !/^ch[1-9]\d{0,2}$/.test(c.id) || seen.has(c.id)) fail('Invalid chapter ID.');
    seen.add(c.id);
    if (typeof c.title !== 'string' || !c.title.trim() || c.title.length > 120) fail('Invalid chapter title.');
    return {id: c.id, title: c.title, project: validateProject(c.project, {restore})};
  });
  const title = typeof raw.title === 'string' && raw.title.length <= 160 ? raw.title : chapters[0].project.source.title;
  const front = typeof raw.front === 'string' ? raw.front.slice(0, MAX_FRONT) : '';
  return {schema: BOOK_SCHEMA, title, front, active: seen.has(raw.active) ? raw.active : chapters[0].id, chapters};
}

export function setChapterProject(book, id, project) {
  if (!book.chapters.some(c => c.id === id)) fail('Unknown chapter.');
  return validateBook({...book, chapters: book.chapters.map(c => c.id === id ? {...c, project} : c)});
}
export function setActive(book, id) {
  if (!book.chapters.some(c => c.id === id)) fail('Unknown chapter.');
  return {...book, active: id};
}
/** Apply a project-wide setting (rights, theme, layout) to every chapter. */
export function updateAll(book, patch) {
  return validateBook({...book, chapters: book.chapters.map(c => ({...c, project: {...c.project, ...patch}}))});
}

export function bookStatus(book) {
  const rows = book.chapters.map(c => {
    const report = audit(c.project);
    return {id: c.id, title: c.title, panels: c.project.panels.length, reviewed: report.reviewed, blockers: report.blockers.length, omitted: report.omitted, ready: report.blockers.length === 0};
  });
  return {rows, panels: rows.reduce((n, r) => n + r.panels, 0), reviewed: rows.reduce((n, r) => n + r.reviewed, 0), ready: rows.filter(r => r.ready).length};
}

/** Export one chapter as its own offline reader; the same review gate applies. */
export function exportChapter(book, id) {
  const chapter = book.chapters.find(c => c.id === id) || fail('Unknown chapter.');
  const project = structuredClone(chapter.project);
  project.source.title = `${book.title} · ${chapter.title}`.slice(0, 160);
  return exportReader(project);
}

const between = (html, open, close) => {
  const a = html.indexOf(open), b = html.indexOf(close, a);
  if (a < 0 || b < 0) fail('Reader template changed; combined export refused.');
  return html.slice(a + open.length, b);
};
const escText = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

/**
 * Export every chapter into ONE offline reader with a contents list. Every
 * chapter must pass its own review gate; a single blocked chapter refuses the
 * whole export and names the chapter. Each chapter keeps its own source
 * traces, art disclosures and preservation notes (built by exportReader).
 */
export function exportBook(book) {
  const status = bookStatus(book);
  const blocked = status.rows.filter(r => !r.ready);
  if (blocked.length) fail(`Cannot export the whole book. ${blocked.length} chapter${blocked.length === 1 ? ' is' : 's are'} not ready: ${blocked.slice(0, 5).map(r => r.title).join('; ')}${blocked.length > 5 ? '; ...' : ''}.`);
  const parts = book.chapters.map(c => exportChapter(book, c.id));
  const css = between(parts[0], '<style>', '</style>') + '.toc{max-width:1100px;margin:auto;padding:0 30px}.toc ol{columns:2;padding-left:22px}.chapter-head{max-width:1100px;margin:40px auto 0;padding:0 30px;border-top:2px solid #9b3b28}.chapter-head h2{font-size:34px;margin:14px 0 0}@media(max-width:650px){.toc ol{columns:1}}';
  const first = book.chapters[0].project;
  const allPanels = book.chapters.flatMap(c => c.project.panels), adaptedN = allPanels.filter(p => p.captionKind !== 'quotation').length;
  const excerptNote = !adaptedN ? 'Selected excerpts, quoted from the source without adaptation' : adaptedN === allPanels.length ? 'Selected excerpts with editorial adaptations' : `Selected excerpts: ${allPanels.length - adaptedN} quoted from the source, ${adaptedN} with editorial adaptations`;
  const toc = book.chapters.map((c, i) => `<li><a href="#${c.id}">${escText(c.title)}</a> <small>${c.project.panels.length} panels</small></li>`).join('');
  const body = parts.map((html, i) => {
    const c = book.chapters[i];
    let main = between(html, '<main', '</main>');
    main = '<div' + main;
    main = main.replace(/id="comic-/g, `id="${c.id}-comic-`);
    const notes = between(html, '<footer>', '</footer>');
    return `<section id="${c.id}"><div class="chapter-head"><p>Chapter ${i + 1} of ${book.chapters.length}</p><h2>${escText(c.title)}</h2></div>${main}</div><details class="chapter-notes" style="max-width:1100px;margin:0 auto;padding:0 30px"><summary>Preservation notes for this chapter</summary>${notes}</details></section>`;
  }).join('');
  const bookReviewed = status.reviewed;
  const frontHtml = book.front ? `<details class="toc"><summary>Front matter from the source (title page, notices). Source text, not adapted.</summary><pre style="white-space:pre-wrap;font:13px/1.5 system-ui,sans-serif">${escText(book.front)}</pre></details>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escText(book.title)} · Panelmancer</title><style>${css}</style></head><body><header><p>PANELMANCER / KNOWLEDGE, REAWAKENED</p><h1>${escText(book.title)}</h1><p>${escText(first.source.author)} · ${book.chapters.length} chapters · ${status.panels} panels</p><p class="notice">${excerptNote}, up to 24 panels per chapter. This is not the full text. Reviewed by the exporting editor, not independently fact-checked. Review status at export: ${bookReviewed} of ${status.panels} panels reviewed. Authored illustrations remain author-prepared content, not source evidence.</p></header><nav class="toc"><h2>Contents</h2><ol>${toc}</ol></nav>${frontHtml}${body}<footer><p>Rights declaration by exporter: ${escText(first.rights)}. This declaration does not establish copyright status.</p><p>Offline reader from Panelmancer. No scripts, trackers or remote images. Browser Print → Save as PDF creates a printable edition.</p></footer></body></html>`;
}
