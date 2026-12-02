/**
 * A loaded sample fills the form with its own title, author and source link.
 * When the user replaces the source text with something else, that sample
 * provenance must not silently ride along onto the new work.
 */
const norm = s => String(s).replace(/\s+/g, ' ').trim();

/** True when newText no longer carries the sample's opening words (pasted over, cleared or replaced). Light edits keep the source. */
export function isReplacement(sampleText, newText) {
  const b = norm(newText);
  if (!b) return true;
  const words = [...new Set(norm(sampleText).toLowerCase().split(' ').slice(0, 20))];
  const theirs = b.toLowerCase().split(' ');
  const have = new Set(theirs);
  const kept = words.filter(w => have.has(w)).length;
  return kept < Math.ceil(Math.min(words.length, theirs.length) * 0.6);
}

/** Form fields that still hold exactly the sample's own metadata. */
export function staleFields(sample, current) {
  return ['title', 'author', 'url'].filter(k => sample[k] && norm(current[k] ?? '') === norm(sample[k]));
}
