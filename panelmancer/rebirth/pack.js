/**
 * Authored art packs: illustration sets prepared outside the app (including
 * agent-generated sets) and bundled as files with honest credits. This loader
 * is the only executable art adapter - it performs no generation and no
 * provider calls. Images load as data URIs and compile through the
 * illustrated-edition model into the ordinary Rebirth project shape.
 */
import {createEdition, registerCast, addScene, addPanel, setAuthoredArt, validateEdition, compileEdition} from './edition.js';

const readAsDataUri = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

export async function applyArtPack(project, sample) {
  if (!sample.pack || !sample.pack.manifest) throw new Error('This sample has no art pack.');
  const manifestUrl = sample.pack.manifest;
  const packDir = manifestUrl.slice(0, manifestUrl.lastIndexOf('/') + 1);
  const response = await fetch(manifestUrl);
  if (!response.ok) throw new Error('The art pack could not be loaded (' + response.status + ').');
  const manifest = await response.json();
  if (!manifest || manifest.schema !== 'panelmancer-art-pack-v1' || !Array.isArray(manifest.panels)) throw new Error('Unrecognized art pack.');

  const edition = createEdition(manifest.edition);
  const scene = addScene(edition, {title: manifest.sceneTitle || 'Illustrated excerpts'});
  const castIds = {};
  for (const member of manifest.cast || []) {
    castIds[member.id] = registerCast(edition, {
      name: member.name,
      description: member.description || '',
      referenceArt: member.referenceArt ? packDir + member.referenceArt : '',
    }).id;
  }
  const images = {};
  for (const entry of manifest.panels) {
    const panel = addPanel(edition, project, {
      sceneId: scene.id,
      blockId: entry.blockId,
      castIds: (entry.cast || []).map(id => castIds[id] || (() => { throw new Error('Art pack cites unknown cast member ' + id); })()),
    });
    setAuthoredArt(edition, panel.id, {credit: entry.credit, prompt: entry.prompt || '', status: 'draft'});
    const art = await fetch(packDir + entry.file);
    if (!art.ok) throw new Error('Missing packed artwork ' + entry.file + ' (' + art.status + ').');
    images[panel.id] = await readAsDataUri(await art.blob());
  }
  validateEdition(edition, project);
  // Draft art never marks panels reviewed: the editor reviews in the app.
  return {project: compileEdition(edition, project, {images}), edition, manifest};
}
