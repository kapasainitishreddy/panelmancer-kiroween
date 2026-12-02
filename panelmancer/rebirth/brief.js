/**
 * Storyboard and art brief export.
 *
 * Turns a Rebirth project plus a draft analysis into a plain Markdown brief:
 * scene plan, suggested cast, and one entry per panel with its caption, its
 * exact source span and an art slot. It is a hand-off document for an
 * illustrator or an image tool the editor chooses. It does not create
 * artwork, does not read pictures and does no OCR. Cast and scene lines are
 * heuristic drafts, and character looks are left blank on purpose: the
 * editor fills them in.
 */
import {deriveDraft, groupByScene} from './derive.js';

const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();

export function storyboardBrief(project, draft = deriveDraft(project)) {
  if (!project || !Array.isArray(project.panels) || !project.source) throw new Error('A brief needs a project with panels.');
  const blockById = new Map(project.source.blocks.map(b => [b.id, b]));
  const groups = groupByScene(project, draft);
  const byId = new Map(project.panels.map(p => [p.id, p]));
  const out = [];
  out.push(`# Art brief: ${clean(project.source.title) || 'Untitled'}`);
  out.push('');
  out.push('This is a hand-off sheet, not finished art. Nothing here was illustrated or read from images. Scenes and cast are heuristic drafts from mention and cue tracking; confirm or correct them. Fill in each look line before commissioning art.');
  out.push(`Rights declared for the source: ${project.rights}.`);
  out.push('');
  out.push('## Cast (draft)');
  if (draft.cast.length) for (const c of draft.cast) out.push(`- ${c.name} (${c.mentions} mentions). Look: ____`);
  else out.push('- No recurring capitalized names found. Add cast by hand.');
  out.push('');
  out.push('## Scenes and panels');
  let n = 0;
  for (const g of groups) {
    out.push('');
    out.push(`### ${clean(g.scene.title)}${g.scene.cues.length ? ` (cues: ${g.scene.cues.join(', ')})` : ''}`);
    for (const entry of g.panels) {
      const p = byId.get(entry.id); n++;
      const block = blockById.get(p.evidence.blockId);
      out.push('');
      out.push(`#### Panel ${n}: ${clean(p.title)}`);
      out.push(`- Caption (${p.captionKind}): ${clean(p.caption)}`);
      out.push(`- Source: block ${p.evidence.blockId}${block && block.page ? `, page ${block.page}` : ''}, characters ${p.evidence.start}-${p.evidence.end}`);
      out.push(`- Characters named in the block (draft): ${entry.cast.length ? entry.cast.join(', ') : 'none found'}`);
      out.push(`- Shot, setting, mood: ____`);
      out.push(`- Art slot: ${p.image ? `filled (${clean(p.artCredit)})` : 'EMPTY - attach art in the editor, with its credit and rights'}`);
    }
  }
  out.push('');
  return out.join('\n');
}
