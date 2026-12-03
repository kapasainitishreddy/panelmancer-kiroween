/**
 * Durable same-browser recovery slot for the editable project.
 *
 * Only validated editable project JSON is stored. The separately imported raw
 * archival source is never written here; a boolean records whether a source
 * was attached so the UI can tell the user to reattach it. No network is used.
 */
import { validateProject } from './model.js';

export const RECOVERY_KEY = 'kiroween.panelmancer.recovery.v1';
const SCHEMA = 'panelmancer-recovery-v1';

const storageOrLocal = storage => storage || globalThis.localStorage;

export function readRecoveryBytes(storage = storageOrLocal()) {
  // Exact bytes, not a parsed/reserialized project. A missing slot is null.
  return storage.getItem(RECOVERY_KEY);
}

export function restoreRecoveryBytes(bytes, storage = storageOrLocal()) {
  // Restore the exact prior slot, including a previously missing slot.
  if (bytes === null) storage.removeItem(RECOVERY_KEY);
  else storage.setItem(RECOVERY_KEY, bytes);
}

export function readRecovery(storage = storageOrLocal()) {
  try {
    const raw = storage.getItem(RECOVERY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.schema !== SCHEMA) return null;
    return {
      project: validateProject(parsed.project),
      reason: String(parsed.reason || 'replacement').slice(0, 80),
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
      sourceAttached: parsed.sourceAttached === true
    };
  } catch {
    return null;
  }
}

export function writeRecovery(project, { reason = 'replacement', sourceAttached = false, savedAt = '', storage = storageOrLocal() } = {}) {
  const payload = {
    schema: SCHEMA,
    savedAt: savedAt || new Date().toISOString(),
    reason: String(reason || 'replacement').slice(0, 80),
    sourceAttached: sourceAttached === true,
    project: validateProject(project)
  };
  // Deliberately let quota/security errors propagate: callers must not replace
  // the live draft unless this durable copy was written successfully.
  storage.setItem(RECOVERY_KEY, JSON.stringify(payload));
  return payload;
}

/** Validate the incoming project first, then the current draft, then write the
 * recovery slot. Throws before touching either state when validation fails. */
export function snapshotBeforeReplacement(currentProject, incomingProject, { reason = 'replacement', sourceAttached = false, storage = storageOrLocal() } = {}) {
  const next = validateProject(incomingProject);
  const current = validateProject(currentProject);
  writeRecovery(current, { reason, sourceAttached, storage });
  return next;
}

/** Validate both sides and put the current draft into the recovery slot. The
 * caller saves the returned project to the live key; if that save fails, the
 * caller can restore the previous snapshot. */
export function restoreRecoverySnapshot(currentProject, snapshot, { currentSourceAttached = false, storage = storageOrLocal() } = {}) {
  const current = validateProject(currentProject);
  const restored = validateProject(snapshot?.project ?? snapshot);
  writeRecovery(current, { reason: 'recovery swap', sourceAttached: currentSourceAttached, storage });
  return restored;
}