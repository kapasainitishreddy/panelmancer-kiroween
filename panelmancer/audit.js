/**
 * Preservation release audit.
 *
 * Compares three graphs of the same story, keyed by canonical source identity:
 *   source     -> compatibility.sourceGraph, captured from the verified import
 *   current    -> the edited project (authored links only; hotspots are a
 *                 presentation feature and are reported in reachability only)
 *   round-trip -> the existing exportTwee3 -> importTwee3 graph
 *
 * Identity rules:
 *   passage: its import-time source title (panel.sourceTitle), so renames and
 *            reordering of panels keep identity; new panels use their title.
 *   choice:  matched within its passage in two passes: exact label + target +
 *            resolved state first, then the same label in recorded order. So
 *            reordered or partly deleted duplicate labels keep identity, and a
 *            changed target of the same label is a retarget or repair.
 *   target:  the destination's canonical passage identity, so renaming the
 *            destination is not a retarget.
 *
 * Evidence: links parsed from literal [[...]] tokens at import are verified
 * static evidence. Passages whose source text contained macros or dynamic link
 * markers get a separate scope row; Panelmancer did not execute that behavior,
 * so routes it might create are unknown, not verified absent.
 *
 * Pure and read-only: never mutates the project, source or round-trip graph.
 */
import { panelEdges } from './model.js';
import { postcardFingerprint } from './postcard.js';

export const AUDIT_SCHEMA = 'panelmancer-release-audit-v1';
export const MAX_AUDIT_ROWS = 10000;
export const AUDIT_COLUMNS = [
  'row', 'kind', 'status', 'passage', 'choice', 'occurrence',
  'source_target', 'current_target', 'roundtrip_target', 'roundtrip',
  'reachability', 'evidence', 'repaired_from', 'note',
  'story', 'source_format', 'source_sha256', 'edition_fingerprint', 'schema'
];

const canonicalOf = panel => String(panel?.sourceTitle || panel?.title || '');

function occurrences(edges) {
  const seen = new Map();
  return edges.map(edge => {
    const occurrence = (seen.get(edge.label) || 0) + 1;
    seen.set(edge.label, occurrence);
    return { ...edge, occurrence };
  });
}

/** Authored choices of a panel with canonical targets. Unresolvable ids and
 * missing: targets are both reported as unresolved. */
function currentChoices(project, panel) {
  const byId = new Map(project.panels.map(item => [item.id, item]));
  return occurrences((panel.links || []).map(link => {
    const raw = String(link.target || '');
    const missing = raw.startsWith('missing:');
    const destination = missing ? null : byId.get(raw);
    return {
      label: String(link.label || 'Continue'),
      target: missing ? raw.slice(8) : destination ? canonicalOf(destination) : raw,
      resolved: Boolean(destination),
      repairedFrom: link.repair?.from ? String(link.repair.from).replace(/^missing:/, '') : ''
    };
  }));
}

function reachable(startId, nodes, edgesOf) {
  const seen = new Set();
  const queue = startId != null ? [startId] : [];
  while (queue.length) {
    const id = queue.shift();
    if (seen.has(id) || !nodes.has(id)) continue;
    seen.add(id);
    for (const next of edgesOf(id)) if (!seen.has(next)) queue.push(next);
  }
  return seen;
}

export function buildReleaseAudit(project, reimported = null) {
  const sourcePassages = project?.compatibility?.sourceGraph?.passages;
  if (!Array.isArray(sourcePassages) || !sourcePassages.length) {
    return { schema: AUDIT_SCHEMA, hasSource: false, rows: [], counts: {}, identity: null };
  }
  const panels = Array.isArray(project.panels) ? project.panels : [];
  const panelBySource = new Map();
  for (const panel of panels) if (!panelBySource.has(canonicalOf(panel))) panelBySource.set(canonicalOf(panel), panel);
  const sourceTitles = new Set(sourcePassages.map(passage => passage.title));
  const scopeBy = new Map((project.compatibility.sourceView || []).map(entry => [entry.title, entry]));

  // Reachability over verified source literals vs current authored routes
  // (current includes hotspots, matching the existing audit definition).
  const sourceMap = new Map(sourcePassages.map(passage => [passage.title, passage]));
  const sourceReach = reachable(sourcePassages[0].title, sourceMap, title =>
    (sourceMap.get(title)?.links || []).filter(link => !link.missing && sourceMap.has(link.target)).map(link => link.target));
  const panelById = new Map(panels.map(panel => [panel.id, panel]));
  const currentReachIds = reachable(panels[0]?.id, panelById, id =>
    panelEdges(panelById.get(id)).map(edge => edge.link.target).filter(target => panelById.has(target)));
  const currentReach = new Set([...currentReachIds].map(id => canonicalOf(panelById.get(id))));
  const newlyReachable = new Set([...currentReach].filter(title => !sourceReach.has(title)));

  // Round-trip graph is matched by current title, then mapped back to identity.
  const roundAvailable = Boolean(reimported && Array.isArray(reimported.panels));
  const titleToCanonical = new Map(panels.map(panel => [panel.title, canonicalOf(panel)]));
  const roundByTitle = new Map((roundAvailable ? reimported.panels : []).map(panel => [panel.title, panel]));
  const roundChoices = panel => {
    const round = panel ? roundByTitle.get(panel.title) : null;
    if (!round) return null;
    const byId = new Map(reimported.panels.map(item => [item.id, item]));
    return occurrences((round.links || []).map(link => {
      const raw = String(link.target || '');
      const missing = raw.startsWith('missing:');
      const destination = missing ? null : byId.get(raw);
      const title = missing ? raw.slice(8) : destination?.title || raw;
      return { label: String(link.label || 'Continue'), target: missing ? title : (titleToCanonical.get(title) || title), resolved: Boolean(destination) };
    }));
  };
  const roundStatus = (current, round) => {
    if (!roundAvailable) return 'unavailable';
    if (!current) return 'n/a';
    if (!round) return 'changed';
    return round.target === current.target && round.resolved === current.resolved ? 'match' : 'changed';
  };

  const rows = [];
  const push = row => rows.push(row);
  const scopeRow = (title, entry) => {
    if (!entry || !(entry.macros || entry.dynamic)) return;
    push({
      kind: 'scope', status: entry.dynamic ? 'unknown-dynamic' : 'macro-not-executed', passage: title,
      evidence: 'unverified-behavior',
      note: entry.dynamic
        ? 'Source has variable or logic-controlled link markers; only literal links are verified.'
        : 'Source macros were removed from display and not executed; routes they could create are unknown.'
    });
  };

  const accountedPanels = new Set();
  for (const source of sourcePassages) {
    const panel = panelBySource.get(source.title) || null;
    if (panel) accountedPanels.add(panel.id);
    const sourceEdges = occurrences((source.links || []).map(link => ({ label: link.label, target: link.target, missing: link.missing === true })));
    const current = panel ? currentChoices(project, panel) : [];
    const round = panel ? roundChoices(panel) : null;
    // Pass 1: exact label + target (so reordered or partly deleted duplicate
    // choices keep identity). Pass 2: same label in recorded order (a
    // retarget or repair of that choice).
    const used = new Set();
    const matches = new Map();
    sourceEdges.forEach((edge, sourceIndex) => {
      const index = current.findIndex((item, i) => !used.has(i) && item.label === edge.label && item.target === edge.target && item.resolved === !edge.missing);
      if (index >= 0) { used.add(index); matches.set(sourceIndex, current[index]); }
    });
    sourceEdges.forEach((edge, sourceIndex) => {
      if (matches.has(sourceIndex)) return;
      const index = current.findIndex((item, i) => !used.has(i) && item.label === edge.label);
      if (index >= 0) { used.add(index); matches.set(sourceIndex, current[index]); }
    });
    for (const [sourceIndex, edge] of sourceEdges.entries()) {
      const match = matches.get(sourceIndex) || null;
      const roundMatch = match && round ? round.find(item => item.label === match.label && item.occurrence === match.occurrence) : null;
      let status;
      if (!panel) status = 'removed';
      else if (!match) status = 'removed';
      else if (!match.resolved) status = edge.missing && match.target === edge.target ? 'source-gap' : 'broken';
      else if (edge.missing) status = 'repaired';
      else if (match.target !== edge.target) status = 'retargeted';
      else status = 'preserved';
      push({
        kind: 'choice', status, passage: source.title, choice: edge.label, occurrence: edge.occurrence,
        sourceTarget: (edge.missing ? 'missing:' : '') + edge.target,
        currentTarget: match ? (match.resolved ? match.target : 'missing:' + match.target) : '',
        roundTripTarget: roundMatch ? (roundMatch.resolved ? roundMatch.target : 'missing:' + roundMatch.target) : '',
        roundTrip: roundStatus(match, roundMatch),
        reachability: match && match.resolved && newlyReachable.has(match.target) ? 'newly-reachable' : '',
        evidence: 'verified-static',
        repairedFrom: match?.repairedFrom || '',
        panelId: panel?.id || null
      });
    }
    current.forEach((item, index) => {
      if (used.has(index)) return;
      const roundMatch = round ? round.find(candidate => candidate.label === item.label && candidate.occurrence === item.occurrence) : null;
      push({
        kind: 'choice', status: item.resolved ? 'added' : 'broken', passage: source.title, choice: item.label, occurrence: item.occurrence,
        sourceTarget: '', currentTarget: item.resolved ? item.target : 'missing:' + item.target,
        roundTripTarget: roundMatch ? (roundMatch.resolved ? roundMatch.target : 'missing:' + roundMatch.target) : '',
        roundTrip: roundStatus(item, roundMatch),
        reachability: item.resolved && newlyReachable.has(item.target) ? 'newly-reachable' : '',
        evidence: 'editorial', repairedFrom: item.repairedFrom, panelId: panel.id
      });
    });
    if (!panel) push({ kind: 'passage', status: 'removed', passage: source.title, evidence: 'verified-static', note: 'Source passage is no longer in the edited project.' });
    else if (newlyReachable.has(source.title)) push({ kind: 'passage', status: 'newly-reachable', passage: source.title, reachability: 'newly-reachable', evidence: 'verified-static', note: 'Unreachable from the opening in the source; reachable after edits.', panelId: panel.id });
    scopeRow(source.title, scopeBy.get(source.title));
  }
  for (const panel of panels) {
    if (accountedPanels.has(panel.id) || sourceTitles.has(canonicalOf(panel))) continue;
    push({ kind: 'passage', status: 'added', passage: canonicalOf(panel), reachability: currentReach.has(canonicalOf(panel)) ? 'reachable' : 'unreachable', evidence: 'editorial', note: 'Passage added in the editor; not in the source.', panelId: panel.id });
    const round = roundChoices(panel);
    for (const item of currentChoices(project, panel)) {
      const roundMatch = round ? round.find(candidate => candidate.label === item.label && candidate.occurrence === item.occurrence) : null;
      push({
        kind: 'choice', status: item.resolved ? 'added' : 'broken', passage: canonicalOf(panel), choice: item.label, occurrence: item.occurrence,
        sourceTarget: '', currentTarget: item.resolved ? item.target : 'missing:' + item.target,
        roundTripTarget: roundMatch ? (roundMatch.resolved ? roundMatch.target : 'missing:' + roundMatch.target) : '',
        roundTrip: roundStatus(item, roundMatch),
        reachability: item.resolved && newlyReachable.has(item.target) ? 'newly-reachable' : '',
        evidence: 'editorial', repairedFrom: item.repairedFrom, panelId: panel.id
      });
    }
  }
  if (rows.length > MAX_AUDIT_ROWS) throw new Error(`Release audit has ${rows.length} rows; the limit is ${MAX_AUDIT_ROWS}. Nothing was exported.`);
  rows.forEach((row, index) => { row.row = index + 1; });

  const counts = {};
  for (const row of rows) counts[row.status] = (counts[row.status] || 0) + 1;
  counts.roundTripChanged = rows.filter(row => row.roundTrip === 'changed').length;
  counts.sourceLiteralLinks = sourcePassages.reduce((sum, passage) => sum + (passage.links?.length || 0), 0);
  return {
    schema: AUDIT_SCHEMA,
    hasSource: true,
    roundTripAvailable: roundAvailable,
    rows,
    counts,
    newlyReachable: [...newlyReachable],
    identity: {
      story: String(project.title || ''),
      sourceFormat: String(project.compatibility.format || ''),
      sourceSha256: project.compatibility.sourceSha256 || '',
      editionFingerprint: postcardFingerprint(project)
    }
  };
}

/** Rows that need a reviewer's attention: everything not preserved, plus any
 * row whose round-trip target differs from the edit. */
export function flaggedRows(audit) {
  return (audit?.rows || []).filter(row => row.status !== 'preserved' || row.roundTrip === 'changed');
}

function csvCell(value) {
  let text = value == null ? '' : String(value);
  // Spreadsheet formula guard for cells that begin with a formula trigger.
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

/** Deterministic RFC 4180 CSV (CRLF row separators, no timestamp). */
export function releaseAuditCsv(audit) {
  if (!audit?.hasSource) throw new Error('No source graph is stored, so there is no release audit to export.');
  if (audit.rows.length > MAX_AUDIT_ROWS) throw new Error(`Release audit exceeds ${MAX_AUDIT_ROWS} rows.`);
  const identity = audit.identity;
  const lines = [AUDIT_COLUMNS.join(',')];
  for (const row of audit.rows) {
    lines.push([
      row.row, row.kind, row.status, row.passage, row.choice ?? '', row.occurrence ?? '',
      row.sourceTarget ?? '', row.currentTarget ?? '', row.roundTripTarget ?? '', row.roundTrip ?? '',
      row.reachability ?? '', row.evidence ?? '', row.repairedFrom ?? '', row.note ?? '',
      identity.story, identity.sourceFormat, identity.sourceSha256, identity.editionFingerprint, audit.schema
    ].map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}