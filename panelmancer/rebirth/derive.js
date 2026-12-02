/**
 * Heuristic source analysis: DRAFT scene segmentation and cast suggestions
 * derived from the source blocks of a Rebirth project.
 *
 * What this is: mention tracking and cue matching. A name that appears
 * capitalized mid-sentence in several blocks is suggested as a cast member;
 * a block containing a time/place cue word may start a new scene.
 *
 * What this is not: comprehension. The module does not understand the text,
 * resolve pronouns, or know who anyone is. Every suggestion is a draft the
 * editor confirms or discards; nothing here is auto-approved, and no claim
 * of complete or correct extraction is made anywhere.
 */

const SENTENCE_STARTERS = new Set([
  'The', 'A', 'An', 'It', 'I', 'He', 'She', 'They', 'We', 'You', 'But', 'And',
  'When', 'As', 'If', 'In', 'On', 'At', 'By', 'For', 'With', 'From', 'To',
  'Of', 'This', 'That', 'These', 'Those', 'There', 'Here', 'My', 'His', 'Her',
  'Its', 'Their', 'Our', 'No', 'Not', 'Nor', 'So', 'Yet', 'Then', 'Now',
  'After', 'Before', 'While', 'Though', 'Although', 'Because', 'Since', 'Until',
  'What', 'Which', 'Who', 'Whom', 'How', 'Why', 'Where', 'Was', 'Were', 'Is',
  'Are', 'Had', 'Has', 'Have', 'Do', 'Does', 'Did', 'Will', 'Would', 'Could',
  'Should', 'May', 'Might', 'Must', 'Shall', 'Can', 'One', 'Two', 'All',
  'Some', 'Such', 'Even', 'Still', 'Again', 'Once', 'Soon', 'Often', 'Every',
]);

const MONTHS_DAYS = new Set([
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
]);

/** Time/place cues that may mark a scene boundary. Shown to the editor verbatim. */
import {buildAnalysisRequest, parseInteraction, toDraft, callAnalysisService} from './remote.js';

export const SCENE_CUES = [
  'night', 'morning', 'evening', 'dawn', 'dusk', 'noon', 'midnight', 'sunrise', 'sunset',
  'room', 'chamber', 'laboratory', 'house', 'street', 'road', 'village', 'town', 'city',
  'forest', 'wood', 'mountain', 'river', 'sea', 'ship', 'inn', 'church', 'garden',
];

const WORD = /[A-Za-z][A-Za-z'’-]*/g;
const MAX_SUGGESTIONS = 12;
const MAX_SCENES = 24;

function sentences(text) {
  // Approximate sentence split; good enough for first-token exclusion.
  return text.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
}

function capitalizedRuns(sentence) {
  const matches = [...sentence.matchAll(WORD)];
  const runs = [];
  let run = [];
  for (const m of matches) {
    const w = m[0], idx = m.index;
    if (/^[A-Z]/.test(w)) run.push({w, idx});
    else {
      if (run.length) runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return {first: matches.length ? matches[0][0] : '', runs};
}

/**
 * Suggest cast members by capitalized-name mention tracking.
 * The first token of every sentence is excluded unless the same name also
 * appears mid-sentence somewhere, so ordinary sentence-initial words and
 * month/day names do not become characters.
 */
export function suggestCast(blocks, {minMentions = 2, max = MAX_SUGGESTIONS} = {}) {
  if (!Array.isArray(blocks)) throw new Error('Cast suggestions need source blocks.');
  const counts = new Map(); // name -> {mentions, blockIds:Set, midSentence}
  for (const block of blocks) {
    if (!block || typeof block.text !== 'string' || !block.id) throw new Error('Invalid source block.');
    for (const sentence of sentences(block.text)) {
      const lead = sentence.length - sentence.trimStart().length;
      const {runs} = capitalizedRuns(sentence);
      for (const run of runs) {
        const atStart = run[0].idx === lead;
        const words = run.map(t => t.w);
        if (words.every(w => SENTENCE_STARTERS.has(w) || MONTHS_DAYS.has(w))) continue;
        const filtered = words.filter(w => !SENTENCE_STARTERS.has(w) && !MONTHS_DAYS.has(w));
        if (!filtered.length) continue;
        const label = filtered.join(' ');
        const entry = counts.get(label) || {mentions: 0, blockIds: new Set(), midSentence: false};
        entry.mentions += 1;
        entry.blockIds.add(block.id);
        if (!atStart) entry.midSentence = true;
        counts.set(label, entry);
      }
    }
  }
  return [...counts.entries()]
    .filter(([, v]) => v.mentions >= minMentions && v.midSentence)
    .sort((a, b) => b[1].mentions - a[1].mentions || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([name, v]) => ({name, mentions: v.mentions, blockIds: [...v.blockIds].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))}));
}

/**
 * Suggest scene boundaries by time/place cue words. A block that contains a
 * cue starts a new scene once the current scene has at least one block.
 * Cues are reported verbatim so the editor can see exactly why a break was
 * suggested; cue-free sources produce a single scene and say so.
 */
export function suggestScenes(blocks, {maxScenes = MAX_SCENES} = {}) {
  if (!Array.isArray(blocks) || !blocks.length) throw new Error('Scene suggestions need source blocks.');
  const cueRe = new RegExp(`\\b(${SCENE_CUES.join('|')})\\b`, 'i');
  const scenes = [];
  let current = null;
  for (const block of blocks) {
    const cues = [...new Set((block.text.match(new RegExp(`\\b(${SCENE_CUES.join('|')})\\b`, 'gi')) || []).map(c => c.toLowerCase()))];
    if (current && cues.length && scenes.length + 1 < maxScenes && cueRe.test(block.text)) {
      scenes.push(current);
      current = null;
    }
    if (!current) current = {title: '', blockIds: [], cues: []};
    current.blockIds.push(block.id);
    for (const c of cues) if (!current.cues.includes(c)) current.cues.push(c);
  }
  if (current) scenes.push(current);
  scenes.forEach((scene, i) => {
    scene.title = 'Suggested scene ' + (i + 1) + (scene.cues.length ? ' (' + scene.cues.slice(0, 3).join(', ') + ')' : ' (no cue words)');
  });
  return scenes;
}

/**
 * Analysis adapters. The built-in heuristic analyzer is the only executable
 * one today: it runs locally over the source text and produces drafts.
 * A model-backed analyzer would need an authorized integration with safe
 * secret handling; it is declared here so the integration gate is explicit,
 * and it performs no calls and stores no keys.
 */
export const ANALYZERS = [
  {
    id: 'heuristic-mentions',
    label: 'Built-in heuristic analysis',
    detail: 'Local mention and cue tracking. Fast, private, deterministic; drafts only, limited to what surface text patterns show.',
  },
  {
    id: 'model-backed',
    label: 'Model-backed analysis via your proxy',
    detail: 'Sends source text through a proxy on this machine (server/analysis-proxy.mjs; the provider key stays on that proxy, never in this app). Off and call-free until you set a local endpoint and its session token. Not live-tested against any provider.',
  },
  {
    id: 'mock-pipeline',
    label: 'Mock pipeline run (no network)',
    detail: 'Exercises the full model-backed request and response path with a fabricated local response. Development aid: the content is the local heuristic wrapped in the service envelope, not AI analysis.',
  },
];

/**
 * Fabricate an Interactions-shaped service response from the local heuristic
 * draft. Only used by the mock pipeline so the real request build and
 * response parse/validation path runs end to end with zero network.
 */
function mockEnvelope(requestBody, heuristic) {
  const payload = {
    scenes: heuristic.scenes.map(s => ({title: s.title, blockIds: s.blockIds, note: 'cue words: ' + (s.cues.join(', ') || 'none')})),
    cast: heuristic.cast.map(c => ({name: c.name, blockIds: c.blockIds})),
    notes: 'Mock response fabricated locally to exercise the integration path.',
  };
  return {object: 'interaction', status: 'completed', model: requestBody.model, steps: [{type: 'model_output', content: [{type: 'text', text: JSON.stringify(payload)}]}]};
}

/**
 * Run one analyzer. Async because the model-backed path performs I/O. The
 * heuristic path stays pure and deterministic. 'model-backed' requires an
 * endpoint option (the editor's own proxy); without one it throws before any
 * network attempt. 'mock-pipeline' never touches the network.
 */
export async function analyzeWith(id, project, options = {}) {
  const analyzer = ANALYZERS.find(a => a.id === id);
  if (!analyzer) throw new Error('Unknown analyzer ' + id);
  if (id === 'heuristic-mentions') return deriveDraft(project, options);
  if (id === 'mock-pipeline') {
    const request = buildAnalysisRequest(project, options);
    const draft = toDraft(project, parseInteraction(mockEnvelope(request, deriveDraft(project, options))), {sourceLabel: 'the mock pipeline (no network call was made)'});
    draft.kind = 'mock-draft';
    draft.warnings.unshift('Mock pipeline run: the request build and response validation are the real integration path, but no network call was made and the content is the local heuristic in the service envelope, not AI analysis.');
    return draft;
  }
  if (id === 'model-backed') {
    if (!options.endpoint) throw new Error('Model-backed analysis is unavailable: no analysis proxy endpoint is configured. Set your own proxy endpoint to activate it; until then no call is made and no text leaves this device.');
    return callAnalysisService({endpoint: options.endpoint, project, model: options.model, fetchImpl: options.fetchImpl, token: options.token});
  }
  throw new Error('Unknown analyzer ' + id);
}

/**
 * Group a project's panels under the draft scenes for display. Panels keep
 * their order; a panel joins the scene containing its evidence block, and
 * panels whose block a scene does not claim stay in an "unassigned" group
 * so nothing disappears. Pure view helper: inputs are not mutated.
 */
export function groupByScene(project, draft) {
  if (!project || !Array.isArray(project.panels)) throw new Error('Grouping needs a project with panels.');
  if (!draft || !Array.isArray(draft.scenes)) throw new Error('Grouping needs a draft analysis.');
  const byBlock = new Map();
  for (const scene of draft.scenes) for (const id of scene.blockIds) byBlock.set(id, scene);
  const groups = draft.scenes.map(scene => ({scene, panels: []}));
  const unassigned = {scene: {title: 'Not covered by a suggested scene', blockIds: [], cues: []}, panels: []};
  for (const panel of project.panels) {
    const scene = byBlock.get(panel.evidence?.blockId);
    const entry = {id: panel.id, cast: (draft.castByBlock?.[panel.evidence?.blockId]) || []};
    (scene ? groups[draft.scenes.indexOf(scene)] : unassigned).panels.push(entry);
  }
  const out = groups.filter(g => g.panels.length);
  if (unassigned.panels.length) out.push(unassigned);
  return out;
}

/**
 * Build a draft analysis for a Rebirth project. Pure and deterministic:
 * same project in, same draft out; the project is not mutated.
 */
export function deriveDraft(project, options = {}) {
  if (!project || !Array.isArray(project.source?.blocks)) throw new Error('Deriving a draft needs a project with source blocks.');
  const blocks = project.source.blocks;
  const cast = suggestCast(blocks, options);
  const scenes = suggestScenes(blocks, options);
  const castByBlock = {};
  for (const block of blocks) castByBlock[block.id] = cast.filter(c => c.blockIds.includes(block.id)).map(c => c.name);
  return {
    kind: 'heuristic-draft',
    cast,
    scenes,
    castByBlock,
    warnings: [
      'Heuristic draft from mention and cue tracking, not comprehension. Confirm or discard each suggestion before relying on it.',
      cast.length ? '' : 'No recurring capitalized names found; the source may use pronouns or descriptions instead.',
      scenes.length === 1 && !scenes[0].cues.length ? 'No time/place cue words found; the whole passage is one suggested scene.' : '',
      scenes.length === 1 && scenes[0].cues.length ? 'No scene-break points found; the whole passage stays one suggested scene.' : '',
    ].filter(Boolean),
  };
}
