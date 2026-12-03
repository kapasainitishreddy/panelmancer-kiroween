/**
 * Restoration workbench selectors.
 *
 * Read-only projections over the same authoritative records the rest of the
 * studio uses: compatibility.sourceGraph captured at import, the current
 * project graph and auditProject's reachability/broken-route walk. There is no
 * second parser, no repair state and no storage here. Macro/dynamic passages
 * are reported as unverified scope and are never executed.
 */
import { auditProject, textFingerprint } from './model.js';
import { postcardFingerprint } from './postcard.js';

const canonicalOf = panel => String(panel?.sourceTitle || panel?.title || '');
const labelOf = link => String(link?.label || 'Continue');
const targetOf = link => String(link?.target || '');

export function sourcePassages(project) {
  const passages = project?.compatibility?.sourceGraph?.passages;
  return Array.isArray(passages) ? passages : [];
}

export function hasImportedSource(project) {
  return sourcePassages(project).length > 0;
}

export function repairKey(panelId, linkIndex, target) {
  return `${panelId}:${linkIndex}:${target}`;
}

/** Macro or variable/logic-controlled source passages whose behavior is out of scope. */
export function sourceScopeRows(project) {
  const view = Array.isArray(project?.compatibility?.sourceView) ? project.compatibility.sourceView : [];
  return view.filter(entry => entry && (entry.macros || entry.dynamic)).map(entry => ({
    passage: String(entry.title || ''),
    status: entry.dynamic ? 'unknown-dynamic' : 'macro-not-executed',
    limitation: entry.dynamic
      ? 'Variable or logic-controlled link markers were found. Only literal links are verified; the reader does not execute this behavior.'
      : 'Source macros were removed from display and are not executed. Routes they could create are unknown, not verified absent.'
  }));
}

/**
 * Valid destinations that came from the imported source and still exist.
 * Deleted/renamed-away destinations disappear from this list, so a stale
 * selection can be rejected instead of being applied silently.
 */
export function importedDestinations(project) {
  const titles = new Set(sourcePassages(project).map(passage => String(passage.title)));
  const seen = new Set();
  const destinations = [];
  for (const panel of Array.isArray(project?.panels) ? project.panels : []) {
    const sourceTitle = canonicalOf(panel);
    if (!titles.has(sourceTitle) || seen.has(panel.id)) continue;
    seen.add(panel.id);
    destinations.push({ id: panel.id, title: String(panel.title || ''), sourceTitle });
  }
  return destinations;
}

/**
 * Supported unresolved imported literal-link rows. A row is actionable only
 * when auditProject reports a broken `missing:` choice, the current panel maps
 * back to an imported source passage, and that exact source literal was
 * recorded as missing at import. Added editorial links and macro/dynamic
 * scope are deliberately excluded.
 */
export function unresolvedSourceRepairs(project) {
  if (!hasImportedSource(project)) return [];
  const sourceByTitle = new Map(sourcePassages(project).map(passage => [String(passage.title), passage]));
  const panelById = new Map((project.panels || []).map(panel => [panel.id, panel]));
  const rows = [];
  for (const broken of auditProject(project).broken) {
    if (!Number.isInteger(broken.linkIndex)) continue; // hotspots use the full editor
    const panel = panelById.get(broken.panelId);
    if (!panel) continue;
    const raw = targetOf(broken);
    if (!raw.startsWith('missing:')) continue;
    const passage = canonicalOf(panel);
    const source = sourceByTitle.get(passage);
    if (!source) continue;
    const originalTarget = raw.slice(8);
    const choice = labelOf(broken);
    const sourceLink = (source.links || []).find(link => link && link.missing === true
      && labelOf(link) === choice && targetOf(link) === originalTarget);
    if (!sourceLink) continue;
    rows.push({
      key: repairKey(panel.id, broken.linkIndex, raw),
      panelId: panel.id,
      linkIndex: broken.linkIndex,
      passage,
      choice,
      originalTarget,
      original: raw
    });
  }
  return rows;
}

/** Repaired source gaps that still carry their original missing target. */
export function repairedSourceRows(project) {
  if (!hasImportedSource(project)) return [];
  const sourceByTitle = new Map(sourcePassages(project).map(passage => [String(passage.title), passage]));
  const panelById = new Map((project.panels || []).map(panel => [panel.id, panel]));
  const rows = [];
  for (const panel of project.panels || []) {
    const passage = canonicalOf(panel);
    const source = sourceByTitle.get(passage);
    if (!source) continue;
    (panel.links || []).forEach((link, linkIndex) => {
      const from = typeof link?.repair?.from === 'string' ? link.repair.from : '';
      if (!from.startsWith('missing:')) return;
      const originalTarget = from.slice(8);
      const label = labelOf(link);
      const sourceLink = (source.links || []).find(item => item && item.missing === true
        && labelOf(item) === label && targetOf(item) === originalTarget);
      if (!sourceLink) return;
      const target = String(link.target || '');
      rows.push({
        key: repairKey(panel.id, linkIndex, from),
        panelId: panel.id,
        linkIndex,
        passage,
        choice: label,
        originalTarget,
        replacementId: target,
        replacementTitle: panelById.get(target)?.title || target
      });
    });
  }
  return rows;
}

/** Identity of the state a verification result applies to. */
export function workbenchSignature(project) {
  const source = project?.compatibility?.sourceGraph;
  return [
    postcardFingerprint(project),
    textFingerprint(JSON.stringify(source?.passages || [])),
    String(project?.compatibility?.sourceSha256 || '')
  ].join('|');
}

/**
 * Computed Inspect -> Repair -> Verify state. `verification` is the last
 * explicit check (or the check run after Apply) and is only fresh while the
 * project's text, routes and source snapshot still match.
 */
export function workbenchStatus(project, verification = null) {
  const hasSource = hasImportedSource(project);
  const report = auditProject(project);
  const unresolved = unresolvedSourceRepairs(project);
  const repaired = repairedSourceRows(project);
  const scope = sourceScopeRows(project);
  const fresh = Boolean(verification && verification.audit && verification.signature === workbenchSignature(project));
  const counts = fresh ? verification.audit?.counts || {} : {};
  const checked = fresh;
  const clean = checked && report.broken.length === 0 && (counts.roundTripChanged || 0) === 0
    && !counts['source-gap'] && !counts.broken;
  let step = 'inspect';
  let state = 'empty';
  if (hasSource) {
    if (unresolved.length) { step = 'repair'; state = 'repair'; }
    else if (report.broken.length) { step = 'repair'; state = 'routes'; }
    else if (!checked) { step = 'verify'; state = 'verify'; }
    else { step = 'verify'; state = clean ? 'verified' : 'review'; }
  }
  return {
    hasSource,
    report,
    unresolved,
    repaired,
    scope,
    fresh,
    clean,
    step,
    state,
    sourcePassageCount: sourcePassages(project).length,
    sourceLiteralLinks: sourcePassages(project).reduce((sum, passage) => sum + (passage.links?.length || 0), 0)
  };
}

/**
 * Validate an Apply against the live project. A missing source gap means the
 * row went stale; a missing destination means the selection is stale. The
 * caller shows a field-level message or resets the workbench.
 */
export function validateRepair(project, candidate, destinationId) {
  const current = unresolvedSourceRepairs(project).find(row => row.key === candidate?.key);
  if (!current) {
    return { ok: false, stale: true, message: 'This source gap is no longer unresolved. The workbench has been refreshed.' };
  }
  if (!destinationId) {
    return { ok: false, stale: false, message: 'Choose a replacement destination.' };
  }
  const destination = importedDestinations(project).find(item => item.id === destinationId);
  if (!destination) {
    return { ok: false, stale: true, message: 'That destination is no longer in the imported story. Choose another passage.' };
  }
  return { ok: true, candidate: current, destination };
}