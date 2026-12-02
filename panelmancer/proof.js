/**
 * Restoration Proof: compare three states of a revived story without ever
 * modifying the source or the current project.
 *
 *   source snapshot  -> captured at import in compatibility.sourceGraph
 *   restored project -> the user's current edited panels and links
 *   re-imported      -> a fresh Twee 3 export parsed back by importTwee3
 *
 * The proof is evidence about the supported static graph, not a claim of
 * runtime equivalence or standards certification.
 */
import { textFingerprint } from './model.js';
import { exportTwee3 } from './twee.js';
import { importTwee3 } from './legacy.js';

const keyOf = edge => edge.label + '␟' + edge.target + '␟' + (edge.missing ? '1' : '0');

export function passageEdges(project, panel) {
  return (panel.links || []).map(link => {
    const raw = String(link.target || '');
    const missing = raw.startsWith('missing:');
    const target = missing ? raw.slice(8) : (project.panels.find(item => item.id === raw)?.title || raw);
    return {
      label: String(link.label || 'Continue'),
      target,
      missing,
      repairedFrom: link.repair?.from ? String(link.repair.from).replace(/^missing:/, '') : null
    };
  });
}

/** Compare source edges with restored edges. Exact links are preserved;
 * same-label/different-target links are edited; missing targets are
 * unresolved; new links are added. */
function diffEdges(sourceEdges, currentEdges) {
  const remaining = currentEdges.map(edge => ({ ...edge, used: false }));
  const edges = sourceEdges.map(source => {
    let index = remaining.findIndex(edge => !edge.used && edge.label === source.label && edge.target === source.target && edge.missing === source.missing);
    if (index >= 0) {
      remaining[index].used = true;
      return { ...source, status: source.missing ? 'unresolved' : 'preserved' };
    }
    index = remaining.findIndex(edge => !edge.used && edge.label === source.label);
    if (index >= 0) {
      const current = remaining[index];
      remaining[index].used = true;
      return {
        ...source,
        status: current.missing ? 'unresolved' : 'edited',
        restored: { label: current.label, target: current.target, missing: current.missing, repairedFrom: current.repairedFrom }
      };
    }
    return { ...source, status: source.missing ? 'unresolved' : 'removed' };
  });
  for (const current of remaining.filter(edge => !edge.used)) {
    edges.push({
      label: current.label,
      target: current.target,
      missing: current.missing,
      repairedFrom: current.repairedFrom,
      status: current.missing ? 'unresolved' : 'added'
    });
  }
  return edges;
}

function sameEdges(left, right) {
  if (left.length !== right.length) return false;
  const counts = new Map();
  for (const edge of left) counts.set(keyOf(edge), (counts.get(keyOf(edge)) || 0) + 1);
  for (const edge of right) {
    const key = keyOf(edge);
    if (!counts.get(key)) return false;
    counts.set(key, counts.get(key) - 1);
  }
  return true;
}

/** Re-import the current project through the real Twee 3 exporter/parser. */
export function reimportProject(project) {
  const exported = exportTwee3(project);
  return importTwee3(exported.twee);
}

export function buildRestorationProof(project, reimported = null) {
  const sourcePassages = project?.compatibility?.sourceGraph?.passages;
  const hasSource = Array.isArray(sourcePassages) && sourcePassages.length > 0;
  const sourceView = project?.compatibility?.sourceView || [];
  const sourceText = title => {
    const entry = sourceView.find(item => item.title === title);
    return entry ? { text: entry.raw, truncated: entry.raw.length >= 4000 } : { text: null, truncated: false };
  };
  const restored = Array.isArray(project?.panels) ? project.panels : [];
  const roundPanels = reimported && Array.isArray(reimported.panels) ? reimported.panels : null;
  const roundTripAvailable = roundPanels !== null;
  const roundByTitle = new Map((roundPanels || []).map(panel => [panel.title, panel]));
  const restoredBySourceTitle = new Map();
  for (const panel of restored) {
    const key = panel.sourceTitle || panel.title;
    if (!restoredBySourceTitle.has(key)) restoredBySourceTitle.set(key, panel);
  }
  const matchedRestored = new Set();
  const passages = [];

  for (const source of hasSource ? sourcePassages : []) {
    const panel = restoredBySourceTitle.get(source.title) || null;
    if (panel) matchedRestored.add(panel.id);
    const currentEdges = panel ? passageEdges(project, panel) : [];
    const edges = diffEdges(source.links || [], currentEdges);
    const textEdited = panel ? textFingerprint(panel.text) !== source.textHash : false;
    const unresolved = edges.some(edge => edge.status === 'unresolved');
    const edited = textEdited || edges.some(edge => ['edited', 'added', 'removed'].includes(edge.status));
    const status = !panel ? 'missing' : unresolved ? 'unresolved' : edited ? 'edited' : 'preserved';
    const round = panel ? roundByTitle.get(panel.title) : null;
    const roundEdges = round ? passageEdges(reimported, round) : [];
    const roundTripStatus = !round ? 'unavailable' : (panel.text === round.text && sameEdges(currentEdges, roundEdges) ? 'preserved' : 'changed');
    const stored = sourceText(source.title);
    passages.push({
      sourceTitle: source.title,
      restoredTitle: panel?.title || null,
      status,
      textEdited,
      sourceText: stored.text,
      sourceTextTruncated: stored.truncated,
      restoredText: panel?.text ?? null,
      reimportedText: round?.text ?? null,
      roundTripStatus,
      edges
    });
  }

  for (const panel of hasSource ? restored : []) {
    if (matchedRestored.has(panel.id)) continue;
    const round = roundByTitle.get(panel.title);
    const currentEdges = passageEdges(project, panel);
    const roundEdges = round ? passageEdges(reimported, round) : [];
    passages.push({
      sourceTitle: null,
      restoredTitle: panel.title,
      status: 'added',
      textEdited: false,
      sourceText: null,
      sourceTextTruncated: false,
      restoredText: panel.text,
      reimportedText: round?.text ?? null,
      roundTripStatus: !round ? 'unavailable' : (panel.text === round.text && sameEdges(currentEdges, roundEdges) ? 'preserved' : 'changed'),
      edges: diffEdges([], currentEdges)
    });
  }

  const counts = { preserved: 0, edited: 0, unresolved: 0, added: 0, missing: 0, roundTripChanges: 0, sourceEdges: 0 };
  for (const passage of passages) {
    counts[passage.status]++;
    if (passage.roundTripStatus === 'changed') counts.roundTripChanges++;
  }
  if (hasSource) counts.sourceEdges = sourcePassages.reduce((sum, passage) => sum + (passage.links?.length || 0), 0);
  const exact = hasSource && roundTripAvailable && counts.edited === 0 && counts.unresolved === 0 && counts.added === 0 && counts.missing === 0 && counts.roundTripChanges === 0;
  return {
    hasSource,
    roundTripAvailable,
    exact,
    counts,
    passages,
    attribution: {
      format: project?.compatibility?.format || 'Unknown',
      provenance: project?.provenance || 'Original Panelmancer project',
      sourceSha256: project?.compatibility?.sourceSha256 || null,
      sourceNotes: project?.sourceNotes || '',
      records: project?.compatibility?.records ?? null,
      excludedPassages: project?.compatibility?.excludedPassageMetadata?.length || 0
    }
  };
}