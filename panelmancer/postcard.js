/**
 * Reader postcards: a private, point-specific feedback file.
 *
 * The fingerprint is a deterministic, non-cryptographic change detector over
 * a documented text-and-route projection of the authoring project:
 *   { version, title, panels: [{ id, title, text, links: [[label,target]],
 *     hotspot: [label,target] | null }] }
 * Images, effects, source notes, compatibility metadata and behavior rules
 * are intentionally excluded. It is not a security or authenticity claim.
 *
 * The same pure helper runs in the studio and inside the exported file://
 * reader, so no Web Crypto, network or browser storage is required.
 */
import { textFingerprint } from './model.js';

export const POSTCARD_SCHEMA = 'panelmancer-reader-postcard-v1';
export const POSTCARD_FINGERPRINT_VERSION = 'panelmancer-text-route-v1';
export const MAX_POSTCARD_NOTE = 500;
export const MAX_POSTCARD_BYTES = 16 * 1024;

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

export class PostcardError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function postcardProjection(project) {
  const panels = Array.isArray(project?.panels) ? project.panels : [];
  return JSON.stringify({
    version: POSTCARD_FINGERPRINT_VERSION,
    title: String(project?.title ?? ''),
    panels: panels.map(panel => ({
      id: String(panel.id ?? ''),
      title: String(panel.title ?? ''),
      text: String(panel.text ?? ''),
      links: (Array.isArray(panel.links) ? panel.links : []).map(link => [String(link.label ?? ''), String(link.target ?? '')]),
      hotspot: panel.hotspot ? [String(panel.hotspot.label ?? ''), String(panel.hotspot.target ?? '')] : null
    }))
  });
}

export function postcardFingerprint(project) {
  return POSTCARD_FINGERPRINT_VERSION + ':' + textFingerprint(postcardProjection(project));
}

export function makePostcard(project, passageId, note) {
  const clean = String(note ?? '').trim();
  if (!clean) throw new PostcardError('malformed', 'Write a note before downloading the postcard.');
  if (clean.length > MAX_POSTCARD_NOTE) throw new PostcardError('malformed', `Notes are limited to ${MAX_POSTCARD_NOTE} characters.`);
  if (CONTROL_CHARS.test(clean)) throw new PostcardError('malformed', 'Notes must be plain text.');
  if (!project?.panels?.some(panel => panel.id === passageId)) throw new PostcardError('malformed', 'Choose a passage that exists in this comic.');
  return {
    schema: POSTCARD_SCHEMA,
    fingerprintVersion: POSTCARD_FINGERPRINT_VERSION,
    fingerprint: postcardFingerprint(project),
    passageId,
    note: clean
  };
}

export function parsePostcard(text, project) {
  let card;
  try {
    card = JSON.parse(text);
  } catch {
    throw new PostcardError('malformed', 'This is not valid JSON. Choose a postcard file downloaded from a Panelmancer reader.');
  }
  if (!card || typeof card !== 'object' || Array.isArray(card)) throw new PostcardError('malformed', 'Expected a JSON object.');
  if (card.schema !== POSTCARD_SCHEMA) throw new PostcardError('malformed', 'Unsupported postcard schema.');
  if (card.fingerprintVersion !== POSTCARD_FINGERPRINT_VERSION) throw new PostcardError('malformed', 'Unsupported fingerprint version.');
  if (typeof card.fingerprint !== 'string' || !card.fingerprint || card.fingerprint.length > 200) throw new PostcardError('malformed', 'Missing or oversized fingerprint.');
  if (typeof card.passageId !== 'string' || !card.passageId || card.passageId.length > 80) throw new PostcardError('malformed', 'Missing or oversized passage id.');
  if (typeof card.note !== 'string') throw new PostcardError('malformed', 'The note must be text.');
  const note = card.note.trim();
  if (!note) throw new PostcardError('malformed', 'The note is blank.');
  if (note.length > MAX_POSTCARD_NOTE) throw new PostcardError('malformed', `The note exceeds ${MAX_POSTCARD_NOTE} characters.`);
  if (CONTROL_CHARS.test(note)) throw new PostcardError('malformed', 'The note must be plain text.');
  if (card.fingerprint !== postcardFingerprint(project)) {
    throw new PostcardError('stale-edition', 'This postcard was written for a different edition. Its passage text or routes have changed, so it cannot be matched safely.');
  }
  const panel = project.panels.find(item => item.id === card.passageId);
  if (!panel) throw new PostcardError('missing-passage', 'This postcard points to a passage that is not in the live project.');
  return { passageId: panel.id, passageTitle: panel.title, note, fingerprint: card.fingerprint };
}