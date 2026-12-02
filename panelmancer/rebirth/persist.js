/**
 * Autosave persistence for bundled art packs. Served pack files stay
 * byte-identical; the localStorage checkpoint strips panel images that exactly
 * match bundled pack art (localStorage quotas sit far below the ~12.5 MB pack)
 * and rehydrates them from the pack on load. An image the user added or edited
 * never matches the bundled bytes, so it always stays inline. Captions, notes,
 * review flags, order and removals are never stripped. A bundled image the user
 * removed rehydrates from the pack: stripped and removed are indistinguishable
 * in the checkpoint, and the pack is the canonical copy.
 */
export const PACK_MARKER = 'frankensteinIllustrated';

// Returns a slim copy with bundled-matching images removed, or null when
// nothing matched (caller persists the full project instead).
export function stripBundledImages(project, bundledArt) {
  if (!bundledArt) return null;
  let stripped = 0;
  const panels = project.panels.map(p => {
    if (p.image && bundledArt[p.evidence.blockId] === p.image) { stripped++; return {...p, image: ''}; }
    return p;
  });
  return stripped ? {...project, panels} : null;
}

// Fills empty panel images from fetched pack data. Panels keep their own order;
// block ids with no fetched bytes are reported in `missing`, never invented.
export function mergePackImages(project, imagesByBlockId) {
  const missing = [];
  const panels = project.panels.map(p => {
    if (p.image) return p;
    const dataUri = imagesByBlockId[p.evidence.blockId];
    if (!dataUri) { missing.push(p.evidence.blockId); return p; }
    return {...p, image: dataUri};
  });
  return {project: {...project, panels}, missing};
}
