/** Evidence review aids for the panel editor.
 * LEXICAL ALIGNMENT ONLY. Shared words say where wording overlaps the cited source; they never prove a claim is true,
 * and a faithful paraphrase can share few words. The exact quotation and the editor's adaptation stay distinct. */
const STOP = new Set('about above after again against also because been before being below between both could does doing down during each from further had has have having here hers herself him himself his how into its itself just more most myself nor not off once only other ours ourselves out over own same she should some such than that their theirs them themselves then there these they this those through too under until very was were what when where which while who whom why will with would you your yours yourself yourselves and but for the are can did our any all her one'.split(' '));
const stem = w => w.replace(/(ing|edly|ed|ly|es|s)$/,'');
const tokens = text => (String(text).toLowerCase().match(/[a-z\u00c0-\u024f']+/g) || []).map(w => w.replace(/^'+|'+$/g,'')).filter(w => w.length >= 4 && !STOP.has(w));
/** The source block split around the exact cited character range. */
export function spanContext(blockText, start, end, pad = 160) {
  const s = Math.max(0, Math.min(start, blockText.length)), e = Math.max(s, Math.min(end, blockText.length));
  return {before: blockText.slice(Math.max(0, s - pad), s), span: blockText.slice(s, e), after: blockText.slice(e, e + pad), cutBefore: s > pad, cutAfter: e + pad < blockText.length};
}
/** How the caption's content words line up with the quotation and the rest of the cited block. */
export function lexicalAlignment(caption, quote, blockText) {
  if (caption === quote) return {kind: 'quotation', total: 0, inQuote: 0, inBlockOnly: 0, notFound: []};
  const q = new Set(tokens(quote).map(stem)), b = new Set(tokens(blockText).map(stem));
  const words = [...new Set(tokens(caption))];
  let inQuote = 0, inBlockOnly = 0; const notFound = [];
  for (const w of words) { const t = stem(w); if (q.has(t)) inQuote++; else if (b.has(t)) inBlockOnly++; else notFound.push(w); }
  return {kind: 'adaptation', total: words.length, inQuote, inBlockOnly, notFound};
}
export function alignmentSummary(a, startChar, endChar) {
  if (a.kind === 'quotation') return `Exact quotation of source characters ${startChar}-${endChar}.`;
  if (!a.total) return 'Editorial adaptation. It has too few content words to compare. You are responsible for its meaning.';
  const nf = a.notFound.length ? ` Words not found in the cited block: ${a.notFound.slice(0, 12).join(', ')}${a.notFound.length > 12 ? ', ...' : ''}.` : '';
  return `Editorial adaptation. Of ${a.total} content words, ${a.inQuote} appear in the quoted span, ${a.inBlockOnly} elsewhere in the cited block, ${a.notFound.length} nowhere in it.${nf} This is a word-overlap aid only: a faithful paraphrase can share few words, and shared words do not prove the claim. You are responsible for the meaning.`;
}

/** Plain-text Markdown appendix: for every panel, what it cites, whether the caption is the exact quotation or an editor's adaptation, and the lexical alignment note. */
export function evidenceAppendix(project) {
  const blocks = new Map(project.source.blocks.map(b => [b.id, b]));
  const lines = [`# Evidence appendix: ${project.source.title}`, '', `Source: ${project.source.title}${project.source.author ? ' by ' + project.source.author : ''}${project.source.url ? ' (' + project.source.url + ')' : ''}`, `Rights declared by the exporter: ${project.rights || 'not declared'}`, '',
    'How to read this: "Exact quotation" means the caption is the cited source text, character for character. "Editorial adaptation" means the editor wrote or changed the caption. The word-overlap note is a lexical aid only. It does not show that an adaptation is true or false, and a faithful paraphrase can share few words.', ''];
  let adapted = 0, exact = 0, reviewed = 0;
  project.panels.forEach((p, i) => {
    const e = p.evidence, block = blocks.get(e.blockId), a = lexicalAlignment(p.caption, e.quote, block ? block.text : '');
    if (a.kind === 'quotation') exact++; else adapted++;
    if (p.reviewed) reviewed++;
    lines.push(`## Panel ${i + 1}: ${p.title}`, '', `- Caption: ${a.kind === 'quotation' ? 'Exact quotation' : 'Editorial adaptation'}`, `- Cites: block ${e.blockId}${block && block.page ? ', page ' + block.page : ''}, characters ${e.start + 1}-${e.end}`, `- Editor review: ${p.reviewed ? 'reviewed' : 'not yet reviewed'}`, '', '> ' + e.quote.replace(/\n/g, '\n> '), '');
    if (a.kind !== 'quotation') lines.push(`Adapted caption: ${p.caption.replace(/\n/g, ' ')}`, '', alignmentSummary(a, e.start + 1, e.end), '');
    if (p.note) lines.push(`Editor's note: ${p.note.replace(/\n/g, ' ')}`, '');
    lines.push(`Art: ${p.artCredit}`, '');
  });
  lines.splice(7, 0, `Panels: ${project.panels.length} (${exact} exact quotations, ${adapted} editorial adaptations, ${reviewed} reviewed by the editor)`, '');
  return lines.join('\n');
}
