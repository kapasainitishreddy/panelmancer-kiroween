/**
 * Model-backed source analysis: the integration seam between a Rebirth
 * project and an external analysis service.
 *
 * Data boundary: this app never holds a provider key. It POSTs the source
 * blocks to a proxy endpoint the editor configures (their own machine or
 * their own deployment); the proxy (server/analysis-proxy.mjs) is the only
 * place a key exists. Until an endpoint is configured, nothing here makes a
 * network call.
 *
 * The request/response contract below follows the Gemini Developer API
 * Interactions endpoint (POST /v1beta/interactions with a response_format
 * JSON schema), but the app talks only to the configured proxy; the proxy
 * owns the provider details. A mock pipeline (derive.js analyzeWith
 * 'mock-pipeline') exercises this exact build/parse path with a fabricated
 * response envelope and zero network, so the integration is runnable and
 * reviewable before any activation decision.
 *
 * Everything returned here is still a DRAFT for the editor to confirm or
 * discard. Model output is not comprehension either; the warnings say so.
 */

export const ANALYSIS_MODEL = 'gemini-3.5-flash-lite';

/**
 * JSON schema the service is asked to conform to (structured output).
 * Block ids are echoed back so suggestions stay traceable to source blocks;
 * unknown ids are dropped at validation, never silently kept.
 */
export const ANALYSIS_SCHEMA = {
  type: 'object',
  required: ['scenes', 'cast'],
  properties: {
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title', 'blockIds'],
        properties: {
          title: {type: 'string'},
          blockIds: {type: 'array', items: {type: 'string'}},
          note: {type: 'string'},
        },
      },
    },
    cast: {
      type: 'array',
      items: {
        type: 'object',
        required: ['name', 'blockIds'],
        properties: {
          name: {type: 'string'},
          blockIds: {type: 'array', items: {type: 'string'}},
        },
      },
    },
    notes: {type: 'string'},
  },
};

/** Prompt sent with the source blocks. Blocks travel with their ids. */
export function buildAnalysisPrompt(project) {
  const lines = project.source.blocks.map(b => b.id + ': ' + b.text);
  return [
    'You are helping an adaptation editor segment a source text for a comic storyboard.',
    'Read the source blocks below. Propose scene groupings (each with a short descriptive',
    'title and the ids of the blocks it covers, in source order; every block id at most',
    'once) and the recurring named characters (with the ids of the blocks that mention',
    'them). Only use names and boundaries the text supports. If uncertain, say so in notes.',
    '',
    ...lines,
  ].join('\n');
}

/** Request body for the analysis service (sent to the proxy, not a provider). */
export function buildAnalysisRequest(project, {model = ANALYSIS_MODEL} = {}) {
  if (!project || !Array.isArray(project.source?.blocks) || !project.source.blocks.length) {
    throw new Error('Analysis needs a project with source blocks.');
  }
  return {
    model,
    input: buildAnalysisPrompt(project),
    response_format: {type: 'text', mime_type: 'application/json', schema: ANALYSIS_SCHEMA},
  };
}

/** Extract and JSON-parse the text of an Interactions API response. */
export function parseInteraction(payload) {
  const steps = payload && Array.isArray(payload.steps) ? payload.steps : [];
  for (const step of steps) {
    const content = step && Array.isArray(step.content) ? step.content : [];
    for (const part of content) {
      if (part && part.type === 'text' && typeof part.text === 'string') {
        let parsed;
        try { parsed = JSON.parse(part.text); }
        catch { throw new Error('The analysis service returned text that is not valid JSON.'); }
        return parsed;
      }
    }
  }
  throw new Error('The analysis service returned no text content.');
}

/**
 * Validate a parsed service response against the project and shape it into
 * the draft form the storyboard grouping already understands. Anything the
 * service says that does not map to real source blocks is dropped and named
 * in the warnings; nothing unverifiable is kept.
 */
export function toDraft(project, raw, {sourceLabel} = {}) {
  const known = new Set(project.source.blocks.map(b => b.id));
  const dropped = [];
  const scenes = [];
  const seen = new Set();
  for (const s of Array.isArray(raw?.scenes) ? raw.scenes : []) {
    const ids = (Array.isArray(s?.blockIds) ? s.blockIds : []).filter(id => {
      if (known.has(id) && !seen.has(id)) { seen.add(id); return true; }
      if (!known.has(id)) dropped.push('scene block ' + id);
      return false;
    });
    if (ids.length) scenes.push({title: String(s.title || 'Suggested scene').slice(0, 120), blockIds: ids, cues: []});
  }
  const cast = [];
  for (const c of Array.isArray(raw?.cast) ? raw.cast : []) {
    const name = String(c?.name || '').trim().slice(0, 80);
    const ids = (Array.isArray(c?.blockIds) ? c.blockIds : []).filter(id => {
      if (known.has(id)) return true;
      dropped.push('cast block ' + id);
      return false;
    });
    if (name && ids.length) cast.push({name, mentions: ids.length, blockIds: ids});
  }
  if (!scenes.length) throw new Error('The analysis service returned no usable scenes.');
  const castByBlock = {};
  for (const b of project.source.blocks) castByBlock[b.id] = cast.filter(c => c.blockIds.includes(b.id)).map(c => c.name);
  const uncovered = project.source.blocks.filter(b => !seen.has(b.id)).map(b => b.id);
  return {
    kind: 'model-draft',
    cast,
    scenes,
    castByBlock,
    warnings: [
      'Model-backed draft' + (sourceLabel ? ' from ' + sourceLabel : '') + '. It is not comprehension either; confirm or discard each suggestion before relying on it.',
      dropped.length ? 'Dropped unverifiable references the service returned: ' + [...new Set(dropped)].join(', ') + '.' : '',
      uncovered.length ? 'Blocks no suggested scene claims: ' + uncovered.join(', ') + '. They stay visible in the unassigned group.' : '',
      raw && typeof raw.notes === 'string' && raw.notes.trim() ? 'Service notes: ' + raw.notes.trim().slice(0, 300) : '',
    ].filter(Boolean),
  };
}

/**
 * Call the configured analysis proxy. The endpoint must be an http(s) URL the
 * editor controls. Non-2xx responses surface the proxy's own error message.
 */
export function isLoopbackEndpoint(endpoint) {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(String(endpoint));
}

export async function callAnalysisService({endpoint, project, model, fetchImpl, token} = {}) {
  if (typeof endpoint !== 'string' || !/^https?:\/\//.test(endpoint)) {
    throw new Error('Model-backed analysis needs an http(s) proxy endpoint you control. None is configured; no call was made.');
  }
  if (!isLoopbackEndpoint(endpoint)) {
    throw new Error('Only a proxy on this machine (http://localhost or http://127.0.0.1) is supported. Remote endpoints are disabled; no call was made.');
  }
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('Enter the proxy session token it printed at start. No call was made.');
  }
  const doFetch = fetchImpl || fetch;
  const body = buildAnalysisRequest(project, {model});
  let res;
  try {
    res = await doFetch(endpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Analysis-Token': token.trim()},
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('The analysis proxy could not be reached at ' + endpoint + '. Check that it is running; no analysis was produced.');
  }
  let payload;
  try { payload = await res.json(); }
  catch { throw new Error('The analysis proxy returned a non-JSON response (HTTP ' + res.status + ').'); }
  if (!res.ok) {
    const msg = payload && typeof payload.error === 'string' ? payload.error : 'HTTP ' + res.status;
    throw new Error('The analysis proxy refused the request: ' + msg);
  }
  const host = /^https?:\/\/([^/]+)/.exec(endpoint)?.[1] || endpoint;
  return toDraft(project, parseInteraction(payload), {sourceLabel: 'your proxy at ' + host});
}
