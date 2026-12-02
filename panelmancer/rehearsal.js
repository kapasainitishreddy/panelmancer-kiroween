/**
 * Route Rehearsal: a bounded, playable comparison of recorded static choices.
 *
 * The rehearsal starts at a real source passage and follows the source graph's
 * recorded choices in order. Each hop shows three states side by side:
 *   source     -> the import-time sourceGraph edge
 *   edited     -> the current restored panel's link at the same index
 *   round-trip -> the same index after exportTwee3 + importTwee3
 *
 * It never mutates the project, executes imported markup/macros, or repairs a
 * route. It is a static comparison, not emulation or runtime restoration.
 */
import { passageEdges } from './proof.js';

export const MAX_REHEARSAL_HOPS = 50;

const sourcePassages = project => {
  const passages = project?.compatibility?.sourceGraph?.passages;
  return Array.isArray(passages) ? passages : [];
};

const restoredBySourceTitle = (project, title) => project.panels.find(panel => (panel.sourceTitle || panel.title) === title) || null;
const roundByTitle = (reimported, title) => reimported?.panels?.find(panel => panel.title === title) || null;

function emptyState(maxHops) {
  return {
    schema: 'panelmancer-route-rehearsal-v1',
    hasSource: false,
    storyTitle: '',
    sourceSha256: null,
    startTitle: null,
    sourceTitle: null,
    restoredId: null,
    roundTitle: null,
    hops: [],
    maxHops,
    status: 'empty',
    firstDivergence: null
  };
}

export function createRouteRehearsal(project, reimported = null, { startTitle, maxHops = MAX_REHEARSAL_HOPS } = {}) {
  const passages = sourcePassages(project);
  if (!passages.length) return emptyState(maxHops);
  if (!Number.isInteger(maxHops) || maxHops < 1 || maxHops > MAX_REHEARSAL_HOPS) {
    throw new Error(`Rehearsal path length must be an integer from 1 to ${MAX_REHEARSAL_HOPS}.`);
  }
  const sourceMap = new Map(passages.map(passage => [passage.title, passage]));
  const start = startTitle || (sourceMap.has('Start') ? 'Start' : passages[0].title);
  if (!sourceMap.has(start)) throw new Error(`Start passage "${start}" is not in the source graph.`);
  const restored = restoredBySourceTitle(project, start);
  const round = roundByTitle(reimported, restored?.title || start);
  const source = sourceMap.get(start);
  return {
    schema: 'panelmancer-route-rehearsal-v1',
    hasSource: true,
    storyTitle: String(project.title || 'Untitled comic'),
    sourceSha256: project.compatibility?.sourceSha256 || null,
    startTitle: start,
    sourceTitle: start,
    restoredId: restored?.id || null,
    roundTitle: round?.title || null,
    hops: [],
    maxHops,
    status: source.links?.length ? 'active' : 'complete',
    firstDivergence: null
  };
}

/** Recorded source choices in source order, with duplicate occurrence data. */
export function rehearsalChoices(project, reimported, state) {
  if (!state?.hasSource || !state.sourceTitle) return [];
  const source = sourcePassages(project).find(passage => passage.title === state.sourceTitle);
  if (!source) return [];
  const totals = new Map();
  for (const link of source.links || []) totals.set(link.label, (totals.get(link.label) || 0) + 1);
  const seen = new Map();
  return (source.links || []).map((link, index) => {
    const occurrence = (seen.get(link.label) || 0) + 1;
    seen.set(link.label, occurrence);
    return {
      index,
      label: link.label,
      target: link.target,
      missing: link.missing === true,
      duplicateIndex: occurrence - 1,
      duplicateTotal: totals.get(link.label)
    };
  });
}

const sameHop = (left, right) => {
  if (left.present !== right.present) return false;
  if (!left.present) return true;
  return left.label === right.label && left.target === right.target && Boolean(left.missing) === Boolean(right.missing);
};

function sideFor(link, passageTitle) {
  if (!link) return { present: false, passage: passageTitle || null, label: null, target: null, missing: true };
  return {
    present: true,
    passage: passageTitle || null,
    label: link.label,
    target: link.target,
    missing: link.missing === true,
    repairedFrom: link.repairedFrom || null
  };
}

function firstDivergenceIn(hops) {
  const hop = hops.find(item => item.diverged);
  if (!hop) return null;
  return {
    hop: hop.index,
    choiceIndex: hop.choiceIndex,
    choiceLabel: hop.choiceLabel,
    source: hop.source,
    edited: hop.edited,
    roundTrip: hop.roundTrip,
    reason: hop.status === 'roundtrip-changed' ? 'roundtrip-changed' : hop.status === 'edited' && hop.source.missing && !hop.edited.missing ? 'repaired' : 'edited'
  };
}

/** Advance one recorded choice. Returns a new state; never mutates inputs. */
export function stepRouteRehearsal(project, reimported, state, choiceIndex) {
  if (!state?.hasSource) throw new Error('No source graph is available to rehearse.');
  if (state.status !== 'active') throw new Error('This rehearsal is not active. Reset or step back before choosing again.');
  const choices = rehearsalChoices(project, reimported, state);
  if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= choices.length) {
    throw new Error('Choose one of the recorded source choices.');
  }
  const sourceMap = new Map(sourcePassages(project).map(passage => [passage.title, passage]));
  const source = sourceMap.get(state.sourceTitle);
  const sourceLink = source.links[choiceIndex];
  const editedPanel = project.panels.find(panel => panel.id === state.restoredId) || null;
  const editedEdges = editedPanel ? passageEdges(project, editedPanel) : [];
  const editedLink = editedEdges[choiceIndex] || null;
  const roundPanel = roundByTitle(reimported, state.roundTitle);
  const roundEdges = roundPanel ? passageEdges(reimported, roundPanel) : [];
  const roundLink = roundEdges[choiceIndex] || null;

  const sourceSide = sideFor(sourceLink, state.sourceTitle);
  const editedSide = sideFor(editedLink, editedPanel?.title || null);
  if (!editedLink) editedSide.removed = Boolean(editedPanel);
  const roundSide = sideFor(roundLink, roundPanel?.title || null);
  if (!roundLink) roundSide.removed = Boolean(roundPanel);

  const sourceEdited = sameHop(sourceSide, editedSide);
  const editedRound = sameHop(editedSide, roundSide);
  const diverged = !sourceEdited || !editedRound;
  let status;
  if (!editedRound) status = 'roundtrip-changed';
  else if (!editedSide.present || editedSide.missing) status = 'unresolved';
  else if (!sourceEdited) status = 'edited';
  else status = 'preserved';

  const rawEdited = editedPanel?.links?.[choiceIndex];
  const editedTargetId = rawEdited && !String(rawEdited.target).startsWith('missing:') ? rawEdited.target : null;
  const nextRestoredId = editedTargetId && project.panels.some(panel => panel.id === editedTargetId) ? editedTargetId : null;
  const rawRound = roundPanel?.links?.[choiceIndex];
  const roundTargetId = rawRound && !String(rawRound.target).startsWith('missing:') ? rawRound.target : null;
  const nextRoundTitle = roundTargetId ? (reimported.panels.find(panel => panel.id === roundTargetId)?.title || null) : null;

  let nextSourceTitle = null;
  if (!sourceSide.missing && sourceMap.has(sourceSide.target)) nextSourceTitle = sourceSide.target;
  else if (editedSide.present && !editedSide.missing && sourceMap.has(editedSide.target)) nextSourceTitle = editedSide.target;
  else if (roundSide.present && !roundSide.missing && sourceMap.has(roundSide.target)) nextSourceTitle = roundSide.target;

  const hop = {
    index: state.hops.length,
    choiceIndex,
    choiceLabel: sourceLink.label,
    from: { sourceTitle: state.sourceTitle, restoredId: state.restoredId, roundTitle: state.roundTitle },
    source: sourceSide,
    edited: editedSide,
    roundTrip: roundSide,
    status,
    diverged,
    to: { sourceTitle: nextSourceTitle, restoredId: nextRestoredId, roundTitle: nextRoundTitle }
  };
  const hops = [...state.hops, hop];
  let nextStatus = 'active';
  if (!nextSourceTitle) nextStatus = 'broken';
  else if (hops.length >= state.maxHops) nextStatus = 'limit';
  else if (!(sourceMap.get(nextSourceTitle)?.links?.length)) nextStatus = 'complete';
  return {
    ...state,
    sourceTitle: nextSourceTitle,
    restoredId: nextRestoredId,
    roundTitle: nextRoundTitle,
    hops,
    status: nextStatus,
    firstDivergence: state.firstDivergence || (diverged ? firstDivergenceIn(hops) : null)
  };
}

export function stepBackRouteRehearsal(state) {
  if (!state?.hops?.length) return state;
  const last = state.hops[state.hops.length - 1];
  const hops = state.hops.slice(0, -1);
  return {
    ...state,
    sourceTitle: last.from.sourceTitle,
    restoredId: last.from.restoredId,
    roundTitle: last.from.roundTitle,
    hops,
    status: 'active',
    firstDivergence: firstDivergenceIn(hops)
  };
}

export function resetRouteRehearsal(project, reimported, state) {
  return createRouteRehearsal(project, reimported, { startTitle: state.startTitle, maxHops: state.maxHops });
}

/** Deterministic, small download: no timestamp, no project payload. */
export function rehearsalReport(state) {
  return {
    schema: 'panelmancer-route-rehearsal-v1',
    story: state.storyTitle,
    sourceSha256: state.sourceSha256,
    sourceHashAvailable: Boolean(state.sourceSha256),
    start: state.startTitle,
    status: state.status,
    hopCount: state.hops.length,
    maxHops: state.maxHops,
    firstDivergence: state.firstDivergence,
    hops: state.hops.map(hop => ({
      hop: hop.index + 1,
      choiceIndex: hop.choiceIndex,
      choice: hop.choiceLabel,
      from: hop.from,
      source: hop.source,
      edited: hop.edited,
      roundTrip: hop.roundTrip,
      status: hop.status,
      diverged: hop.diverged,
      to: hop.to
    })),
    note: 'Static recorded choices only. No imported macro, script or HTML was executed; no repair was made.'
  };
}