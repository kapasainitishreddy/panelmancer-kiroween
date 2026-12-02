/**
 * Illustrated-edition model: scene grouping, a cast registry and per-panel
 * artwork provenance layered over the source-linked storyboard. Compiles into
 * the existing panelmancer-rebirth-v1 project shape so validation, audit and
 * the offline reader keep working unchanged.
 *
 * Artwork honesty rules:
 * - 'schematic' art is the existing reusable template; anything else needs an
 *   explicit credit line.
 * - 'authored' art arrives through an authored pack (files prepared outside
 *   the app, e.g. agent-generated illustrations) and is never described as
 *   source evidence.
 * - Live provider generation is declared per adapter; adapters with no safe
 *   authorized setup report themselves unavailable instead of faking a call.
 * - Editions never carry credentials. assertNoSecrets scans serialized output.
 */
import {RIGHTS, safeUrl} from './model.js';

const fail = message => { throw new Error(message); };
const ART_KINDS = ['schematic', 'authored'];
const ART_STATUS = ['missing', 'draft', 'approved'];

export function createEdition({title = '', author = '', url = '', rights = 'unknown', editionNote = ''} = {}) {
  if (!RIGHTS.includes(rights)) fail('Invalid rights declaration.');
  if (typeof title !== 'string' || !title.trim()) fail('An edition needs the source title.');
  return {
    schema: 'panelmancer-illustrated-edition-v1',
    source: {title, author, url: url ? safeUrl(url) : '', rights, editionNote: String(editionNote).slice(0, 500)},
    cast: [],
    scenes: [],
    panels: [],
  };
}

export function registerCast(edition, {name, description = '', referenceArt = ''} = {}) {
  if (edition.schema !== 'panelmancer-illustrated-edition-v1') fail('Not an illustrated edition.');
  if (typeof name !== 'string' || !name.trim() || name.length > 80) fail('Cast entries need a short name.');
  if (edition.cast.some(c => c.name === name)) fail(`Cast member "${name}" already exists.`);
  const member = {id: 'c' + (edition.cast.length + 1), name, description: String(description).slice(0, 500), referenceArt: String(referenceArt), appearances: []};
  edition.cast.push(member);
  return member;
}

export function addScene(edition, {title, note = ''} = {}) {
  if (typeof title !== 'string' || !title.trim()) fail('A scene needs a title.');
  const scene = {id: 's' + (edition.scenes.length + 1), title, note: String(note).slice(0, 300)};
  edition.scenes.push(scene);
  return scene;
}

/**
 * Anchor a panel to a source block of an existing Rebirth project. The quote
 * is taken from the project evidence, so caption fidelity stays checkable
 * against the original text. castIds must name registered cast members; their
 * appearance lists are updated here and nowhere else.
 */
export function addPanel(edition, project, {sceneId, blockId, caption = '', castIds = []} = {}) {
  const scene = edition.scenes.find(s => s.id === sceneId) || fail('Unknown scene.');
  const block = project.source.blocks.find(b => b.id === blockId) || fail('Unknown source block.');
  const projectPanel = project.panels.find(p => p.evidence.blockId === blockId) || fail('No storyboard panel cites that block.');
  for (const id of castIds) {
    const member = edition.cast.find(c => c.id === id) || fail('Unknown cast member ' + id);
    member.appearances.push('e' + (edition.panels.length + 1));
  }
  const panel = {
    id: 'e' + (edition.panels.length + 1),
    sceneId: scene.id,
    blockId: block.id,
    caption: caption || projectPanel.caption,
    captionKind: caption ? 'adaptation' : projectPanel.captionKind,
    castIds: [...castIds],
    art: {kind: 'schematic', status: 'missing', credit: 'Original schematic template, not a factual reconstruction', prompt: '', revision: 0},
  };
  edition.panels.push(panel);
  return panel;
}

/** Attach authored artwork (prepared outside the app) to a panel. */
export function setAuthoredArt(edition, panelId, {credit, prompt = '', status = 'draft'} = {}) {
  const panel = edition.panels.find(p => p.id === panelId) || fail('Unknown edition panel.');
  if (typeof credit !== 'string' || !credit.trim() || credit.length > 300) fail('Authored art needs an honest credit line.');
  if (!ART_STATUS.includes(status) || status === 'missing') fail('Authored art starts as draft or approved.');
  panel.art = {kind: 'authored', status, credit, prompt: String(prompt).slice(0, 1000), revision: panel.art.revision + 1};
  return panel;
}

export function setArtStatus(edition, panelId, status) {
  const panel = edition.panels.find(p => p.id === panelId) || fail('Unknown edition panel.');
  if (!ART_STATUS.includes(status)) fail('Invalid art status.');
  if (status === 'approved' && panel.art.kind !== 'authored') fail('Only authored art is approved; schematic art is the stated fallback.');
  if (status === 'missing' && panel.art.kind === 'authored') fail('Authored art cannot become missing; reset to schematic first.');
  panel.art.status = status;
  return panel;
}

export function validateEdition(edition, project) {
  if (!edition || edition.schema !== 'panelmancer-illustrated-edition-v1') fail('Unsupported edition.');
  if (!edition.panels.length) fail('An edition needs at least one panel.');
  const blockIds = new Set(project.source.blocks.map(b => b.id));
  const panelIds = new Set(edition.panels.map(p => p.id));
  for (const panel of edition.panels) {
    if (!blockIds.has(panel.blockId)) fail(`Edition panel ${panel.id} cites a missing source block.`);
    if (!edition.scenes.some(s => s.id === panel.sceneId)) fail(`Edition panel ${panel.id} cites a missing scene.`);
    for (const id of panel.castIds) if (!edition.cast.some(c => c.id === id)) fail(`Edition panel ${panel.id} cites unknown cast ${id}.`);
    if (!ART_KINDS.includes(panel.art.kind) || !ART_STATUS.includes(panel.art.status)) fail(`Edition panel ${panel.id} has invalid art state.`);
    if (panel.art.kind === 'authored' && !panel.art.credit.trim()) fail(`Edition panel ${panel.id} needs an art credit.`);
  }
  for (const member of edition.cast) {
    for (const pid of member.appearances) if (!panelIds.has(pid)) fail(`Cast ${member.id} lists unknown panel ${pid}.`);
  }
  return true;
}

/**
 * Compile into a fresh panelmancer-rebirth-v1 project. Panels gain authored
 * artwork from the pack (data URIs) and an approved-by-editor flag only when
 * the edition marks the art approved. The input project is not mutated.
 */
export function compileEdition(edition, project, pack = {images: {}}) {
  validateEdition(edition, project);
  const byBlock = new Map(edition.panels.map(p => [p.blockId, p]));
  const compiled = structuredClone(project);
  compiled.panels = project.panels.map(panel => {
    const ep = byBlock.get(panel.evidence.blockId);
    if (!ep) return panel;
    const next = {...panel, caption: ep.caption, captionKind: ep.captionKind};
    if (ep.art.kind === 'authored') {
      const image = pack.images[ep.id];
      if (typeof image !== 'string' || !image.startsWith('data:image/')) fail(`Edition panel ${ep.id} has no packed artwork.`);
      next.image = image;
      next.artCredit = ep.art.credit;
      next.reviewed = ep.art.status === 'approved';
    }
    return next;
  });
  return compiled;
}

/** Serialize-proofing: editions and compiled readers must never carry credentials. */
export function assertNoSecrets(serialized) {
  const text = typeof serialized === 'string' ? serialized : JSON.stringify(serialized);
  const hit = /("(?:api[_-]?key|secret|password|token|authorization|bearer)"\s*:|sk-[a-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,})/i.exec(text);
  if (hit) fail('Refusing to serialize: credential-like material detected (' + hit[1].slice(0, 24) + '...).');
  return true;
}

/**
 * Art-generation adapters. Only the authored pack is executable inside the
 * app today: artwork prepared outside (including agent-generated sets) is
 * bundled as files. Provider entries are descriptive and honestly
 * unavailable; nothing here performs network calls or stores keys.
 */
export const ART_ADAPTERS = [
  {
    id: 'authored-pack',
    label: 'Authored art pack',
    available: true,
    detail: 'Artwork prepared outside the app and bundled as files with credits. Character consistency is established by whoever authored the pack and is inspected panel by panel.',
  },
  {
    id: 'provider-keyed',
    label: 'Keyed image-generation provider (none selected)',
    available: false,
    detail: 'No provider is verified or selected yet. Any keyed provider would require the owner\'s explicit choice, per-call cost approval and a safe secret setup (server-side proxy or local run); keys never live in project data, exports or localStorage. assertNoSecrets is a defense-in-depth scan, not secure credential handling.',
  },
  {
    id: 'keyless-public',
    label: 'Keyless public image endpoints',
    available: false,
    detail: 'Source text would leave the device and rate limits/terms are unsettled, so these stay off until explicitly authorized.',
  },
];

export function resolveAdapter(id) {
  const adapter = ART_ADAPTERS.find(a => a.id === id) || fail('Unknown art adapter ' + id);
  return adapter;
}

export function generatePanelArt(adapterId) {
  const adapter = resolveAdapter(adapterId);
  if (!adapter.available) fail(`${adapter.label} is unavailable: ${adapter.detail}`);
  fail('Authored packs are loaded from files, not generated inside the app.');
}
