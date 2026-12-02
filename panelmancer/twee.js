/**
 * Twee 3 round-trip export.
 *
 * Panelmancer's other exports preserve a restored story (JSON, BagIt) or make
 * it readable (offline HTML). This module returns the story to the living
 * Twine ecosystem as editable Twee 3 source: passages, tags, metadata, links
 * and the opening passage. It is original code written against the public
 * Twee 3 specification; no Twine runtime or parser code is copied.
 *
 * The export is deliberately fail-closed. Twee has a few structural
 * ambiguities (passage headers, link separators, special passage names) that
 * cannot represent every editor state safely. Those states are reported with
 * an exact message instead of being silently rewritten. A private notes
 * passage records provenance, source notes, repairs and compatibility limits
 * so the exported file stays honest when it is opened in Twine.
 */

import { cleanPassageText } from './legacy.js';

const SPECIAL_PASSAGES = new Set([
  'StoryTitle', 'StoryData', 'StorySubtitle', 'StoryMenu', 'StoryInit',
  'StoryBanner', 'StoryCaption', 'StoryDescription', 'StoryInterface',
  'StorySettings', 'StoryShare', 'StoryDisplayTitle', 'StoryURL',
  'StoryIFID', 'PassageHeader', 'PassageFooter', 'PassageReady',
  'PassageDone', 'StoryScript', 'StoryStylesheet'
]);

const NOTES_TITLE = 'Panelmancer Restoration Notes';
const NOTES_TAGS = ['Twine.private', 'panelmancer-meta'];
// Twee link syntax has no safe escape for these in the supported subset.
const LINK_UNSAFE = /[\\\[\]{}|]|->|<-|[\r\n]/;

const escapeName = value => String(value)
  .replace(/\\/g, '\\\\')
  .replace(/([\[\]{}])/g, '\\$1');

function singleLine(value, label) {
  const text = String(value ?? '');
  if (/[\r\n]/.test(text)) throw new Error(`${label} cannot contain a line break. Rename it before exporting Twee 3.`);
  return text;
}

function exportTag(tag, passageTitle) {
  const text = String(tag ?? '');
  if (!text) throw new Error(`Passage "${passageTitle}" has an empty tag. Remove it before exporting Twee 3.`);
  if (/\s/.test(text)) throw new Error(`Tag "${text}" on passage "${passageTitle}" contains whitespace, which Twee 3 tags cannot represent. Rename the tag before export.`);
  return escapeName(text);
}

function targetTitleFor(link, byId, passageTitle) {
  if (byId.has(link.target)) return byId.get(link.target).title;
  if (String(link.target).startsWith('missing:')) {
    const original = String(link.target).slice(8);
    if (!original) throw new Error(`A choice in passage "${passageTitle}" has an empty missing target. Repair it before exporting Twee 3.`);
    return original;
  }
  throw new Error(`A choice in passage "${passageTitle}" points to an unknown panel. Repair it before exporting Twee 3.`);
}

function linkMarkup(label, targetTitle, passageTitle) {
  const text = singleLine(label, `Choice text in passage "${passageTitle}"`);
  const target = singleLine(targetTitle, `Choice destination in passage "${passageTitle}"`);
  if (!text) throw new Error(`A choice in passage "${passageTitle}" has empty text. Name it before exporting Twee 3.`);
  if (LINK_UNSAFE.test(text) || LINK_UNSAFE.test(target)) {
    throw new Error(`Choice "${text}" in passage "${passageTitle}" contains characters that Twee links cannot represent safely ([ ] { } | \\ or link arrows). Rename the choice or passage before export; nothing was changed.`);
  }
  return `[[${text}->${target}]]`;
}

/**
 * Put link markup back where the importer removed it. A label is replaced
 * inline only when it occurs exactly once after the previous link; ambiguous
 * or edited labels are appended as their own link lines instead of risking a
 * link in the wrong sentence. Nothing is dropped.
 */
function placeLinks(text, markups) {
  let cursor = 0;
  let out = '';
  const appended = [];
  for (const { label, markup } of markups) {
    const first = text.indexOf(label, cursor);
    const second = first >= 0 ? text.indexOf(label, first + label.length) : -1;
    if (first >= 0 && second < 0) {
      out += text.slice(cursor, first) + markup;
      cursor = first + label.length;
    } else {
      appended.push(markup);
    }
  }
  out += text.slice(cursor);
  if (appended.length) out += (out.trim() ? '\n\n' : '') + appended.join('\n');
  return out;
}

function passageLinkLabel(raw) {
  let label = raw.trim();
  if (raw.includes('->')) [label] = raw.split('->', 2);
  else if (raw.includes('<-')) [, label] = raw.split('<-', 2);
  else if (raw.includes('|')) [label] = raw.split('|', 2);
  return label.trim();
}

function stripLinkTokens(text) {
  return String(text).replace(/\[\[([^\]]+)\]\]/g, (_, raw) => passageLinkLabel(raw));
}

/**
 * Exact placement for unedited imports. The import keeps the raw passage text
 * in compatibility.sourceView; cleaning it the same way as the importer gives
 * back the current panel text with its original [[link]] tokens in place.
 * Returns null when the panel was edited, the raw text was capped, or the
 * link sequence no longer matches, so the caller can use the safe heuristic.
 */
function placeImportedLinks(project, panel, markups) {
  const entries = project.compatibility?.sourceView;
  if (!Array.isArray(entries) || !panel.sourceTitle) return null;
  const entry = entries.find(item => item.title === panel.sourceTitle);
  if (!entry) return null;
  // Twine 1 sourceView holds the raw tiddler text, which the importer cleans
  // of macros/HTML before building the panel. Twee and Twine 2 sourceView is
  // already the plain passage text fromPassages consumed, so cleaning it again
  // would remove macro tokens the panel still contains and force the lossy
  // fallback for exactly the passages that carry behavior.
  const raw = String(entry.raw ?? '');
  const sourceText = project.compatibility?.schema === 'twine1-static-review-v1'
    ? cleanPassageText(raw).text
    : raw;
  const onlyLinks = !/[\p{L}\p{N}]/u.test(sourceText.replace(/\[\[([^\]]+)\]\]/g, ''));
  const expected = onlyLinks ? '' : stripLinkTokens(sourceText).trim();
  if (expected !== String(panel.text ?? '')) return null;
  let index = 0;
  let valid = true;
  const result = sourceText.replace(/\[\[([^\]]+)\]\]/g, (token, raw) => {
    const next = markups[index++];
    if (!next || passageLinkLabel(raw) !== next.label) { valid = false; return token; }
    return next.markup;
  });
  return valid && index === markups.length ? result : null;
}

function contentIfid(project) {
  const sourceHash = project.compatibility?.sourceSha256;
  if (/^[a-f0-9]{64}$/.test(String(sourceHash || ''))) {
    return 'PANELMANCER-' + sourceHash.slice(0, 32).toUpperCase();
  }
  // Deterministic, non-cryptographic identity for projects without a source
  // hash. It is based on the story and passage names so ordinary edits do not
  // change the IFID. It is not a security or authenticity claim.
  const basis = JSON.stringify([project.title, project.panels.map(panel => panel.title)]);
  const hash = seed => {
    let value = seed >>> 0;
    for (let index = 0; index < basis.length; index++) {
      value ^= basis.charCodeAt(index);
      value = Math.imul(value, 16777619);
    }
    return (value >>> 0).toString(16).padStart(8, '0');
  };
  return ('PANELMANCER-' + hash(0x811c9dc5) + hash(0x01000193)).toUpperCase();
}

function safeNotesBody(text) {
  // The generated notes are metadata, not story prose. Indent any line that
  // would otherwise be parsed as a new Twee passage header.
  return String(text).replace(/^::/gm, ' ::');
}

function notesPassage(project, { unresolved, dynamic }) {
  const repairs = project.panels.flatMap(panel => (panel.links || [])
    .filter(link => link.repair?.from)
    .map(link => ({ panel: panel.title, label: link.label, from: link.repair.from.replace(/^missing:/, ''), to: project.panels.find(item => item.id === link.target)?.title || link.target })));
  const behaviorCount = Array.isArray(project.behaviorRules) ? project.behaviorRules.length : 0;
  const lines = [
    'Panelmancer restoration notes (metadata, not a story passage).',
    'This Twee 3 source was exported from a reviewed static restoration. It is not a claim of original runtime equivalence.',
    '',
    'Project provenance: ' + (project.provenance || 'Original Panelmancer project'),
    ...(project.compatibility?.sourceSha256 ? ['Source SHA-256 (imported text, UTF-8): ' + project.compatibility.sourceSha256] : []),
    '',
    'Source notes:',
    project.sourceNotes?.trim() || 'No source notes were recorded.',
    '',
    repairs.length ? 'Reviewer repairs (the exported links use the repaired destinations):' : 'Reviewer repairs: none recorded.',
    ...repairs.map(repair => `- "${repair.label}" in "${repair.panel}": missing "${repair.from}" -> "${repair.to}"`),
    '',
    `Unresolved source routes: ${unresolved}. Their original target names are kept in the exported links so they remain visible in Twine.`,
    'Panelmancer touch hotspot positions and panel artwork are not represented in Twee. Hotspot-only navigation is exported as an ordinary link when possible.',
    behaviorCount ? `Editorial behavior rules: ${behaviorCount}. These are Panelmancer-authored declarative rules and are not represented as executable Twee/Twine code.` : 'Editorial behavior rules: none.',
    dynamic ? 'This project contains macro or variable text that Panelmancer did not execute. Twine may execute that text when the story runs; review it before publishing.' : 'Panelmancer did not execute source macros, scripts, styles or embedded media. This static text is the reviewed adaptation.'
  ];
  return `:: ${escapeName(NOTES_TITLE)} [${NOTES_TAGS.map(escapeName).join(' ')}]\n${safeNotesBody(lines.join('\n'))}`;
}

/**
 * Serialize a validated Panelmancer project as Twee 3 source.
 * Returns the text plus counts for the UI. Throws before returning anything
 * when a title, tag, note or link cannot be represented safely.
 */
export function exportTwee3(project) {
  if (!project || !Array.isArray(project.panels) || project.panels.length === 0) {
    throw new Error('Add at least one passage before exporting Twee 3.');
  }
  const storyTitle = singleLine(project.title || 'Untitled comic', 'Story title');
  if (/^::/.test(storyTitle)) throw new Error('Story title cannot begin with "::", which Twee would read as a passage header. Rename it before export.');
  const byId = new Map();
  const titles = new Map();
  for (const panel of project.panels) {
    const title = singleLine(panel.title, 'Passage title');
    if (!title) throw new Error('Every passage needs a name before exporting Twee 3.');
    if (SPECIAL_PASSAGES.has(title)) throw new Error(`Passage title "${title}" is reserved by Twee 3 for story metadata. Rename it before export.`);
    if (title === NOTES_TITLE) throw new Error(`Passage title "${title}" is reserved for Panelmancer's export notes. Rename it before export.`);
    if (titles.has(title)) throw new Error(`Twee 3 needs unique passage names; "${title}" is used more than once. Rename the duplicates before export.`);
    titles.set(title, panel);
    byId.set(panel.id, panel);
  }

  const passageBlocks = [];
  let linkCount = 0;
  let unresolved = 0;
  for (const panel of project.panels) {
    const tags = (panel.tags || []).map(tag => exportTag(tag, panel.title));
    let metadata = '';
    if (panel.metadata && Object.keys(panel.metadata).length) {
      try {
        metadata = JSON.stringify(panel.metadata);
      } catch {
        throw new Error(`Metadata for passage "${panel.title}" is not JSON-serializable. Remove it before exporting Twee 3.`);
      }
      if (metadata === '{}') metadata = '';
    }
    const text = String(panel.text ?? '');
    if (/^::/m.test(text)) {
      throw new Error(`Passage "${panel.title}" contains a line beginning with "::", which Twee would read as a new passage. Edit that line before export; nothing was changed.`);
    }

    const markups = [];
    for (const link of panel.links || []) {
      const targetTitle = targetTitleFor(link, byId, panel.title);
      if (String(link.target).startsWith('missing:')) unresolved++;
      const markup = linkMarkup(link.label, targetTitle, panel.title);
      markups.push({ label: String(link.label), markup });
      linkCount++;
    }
    // A hotspot is a Panelmancer presentation feature, not Twee. Keep its
    // navigation only when it adds a route the ordinary links do not have.
    if (panel.hotspot && byId.has(panel.hotspot.target) && !(panel.links || []).some(link => link.target === panel.hotspot.target)) {
      const targetTitle = byId.get(panel.hotspot.target).title;
      const markup = linkMarkup(panel.hotspot.label, targetTitle, panel.title);
      markups.push({ label: String(panel.hotspot.label), markup });
      linkCount++;
    }

    const header = ':: ' + escapeName(panel.title)
      + (tags.length ? ' [' + tags.join(' ') + ']' : '')
      + (metadata ? ' ' + metadata : '');
    const body = placeImportedLinks(project, panel, markups) ?? placeLinks(text, markups);
    passageBlocks.push(header + '\n' + body.trimEnd());
  }

  const storyData = {
    ifid: contentIfid(project),
    format: 'Harlowe',
    'format-version': '3.3.9',
    start: project.panels[0].title
  };
  const dynamic = Math.max(0, Number(project.compatibility?.dynamicPassages) || 0);
  const blocks = [
    ':: StoryTitle\n' + storyTitle,
    ':: StoryData\n' + JSON.stringify(storyData, null, 2),
    ...passageBlocks,
    notesPassage(project, { unresolved, dynamic })
  ];
  return {
    twee: blocks.join('\n\n') + '\n',
    passageCount: project.panels.length,
    linkCount,
    unresolved,
    dynamic
  };
}