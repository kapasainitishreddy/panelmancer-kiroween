import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importTwine1 } from '../panelmancer/legacy.js';
import { buildRestorationProof, reimportProject } from '../panelmancer/proof.js';
import { auditProject, repairLink, validateProject, demo } from '../panelmancer/model.js';
import { twine1FixtureDocument } from './helpers/twine1-fixture-document.mjs';

const read = name => readFileSync(new URL('../panelmancer/assets/' + name, import.meta.url), 'utf8');
const importFixture = name => {
  const html = read(name);
  return importTwine1(html, twine1FixtureDocument(html));
};

test('Dead Soul proof preserves all 17 passages and 20 source links with attribution', () => {
  const project = importFixture('twine1-dead-soul.html');
  project.compatibility.sourceSha256 = 'a'.repeat(64);
  project.sourceNotes += '\n\nSource: Dead Soul (2013) by Ms. Tea. Licensed CC BY 3.0.';
  const snapshot = JSON.stringify(project.compatibility.sourceGraph);
  const proof = buildRestorationProof(project, reimportProject(project));
  assert.equal(proof.hasSource, true);
  assert.equal(proof.roundTripAvailable, true);
  assert.equal(proof.exact, true);
  assert.deepEqual(proof.counts, { preserved: 17, edited: 0, unresolved: 0, added: 0, missing: 0, roundTripChanges: 0, sourceEdges: 20 });
  assert.equal(proof.attribution.sourceSha256, 'a'.repeat(64));
  assert.equal(proof.attribution.format, 'Twine 1 HTML');
  assert.match(proof.attribution.sourceNotes, /Ms\. Tea/);
  assert.match(proof.attribution.sourceNotes, /CC BY 3\.0/);
  assert.equal(JSON.stringify(project.compatibility.sourceGraph), snapshot, 'building the proof never mutates the source snapshot');
  assert.ok(proof.passages.every(passage => passage.status === 'preserved' && passage.roundTripStatus === 'preserved'));
});

test('raw Twine uploads keep source-recorded authorship without inferring a license', () => {
  const project = importFixture('twine1-dead-soul.html');
  assert.match(project.sourceNotes, /Ms\. Tea/);
  assert.doesNotMatch(project.sourceNotes, /Creative Commons Attribution 3\.0 Unported/);
  const proof = buildRestorationProof(project, reimportProject(project));
  assert.equal(proof.attribution.format, 'Twine 1 HTML');
  assert.doesNotMatch(proof.attribution.sourceNotes, /Creative Commons Attribution 3\.0 Unported/);
});

test('editing text and a link is traced as edited with exact source and restored edges', () => {
  const project = importFixture('twine1-dead-soul.html');
  const start = project.panels.find(panel => panel.title === 'Start');
  start.text += ' An editorial addition.';
  const originalTarget = start.links[0].target;
  const other = project.panels.find(panel => panel.id !== start.id && panel.id !== originalTarget);
  start.links[0].target = other.id;
  const proof = buildRestorationProof(project, reimportProject(project));
  assert.equal(proof.exact, false);
  assert.ok(proof.counts.edited >= 1);
  const passage = proof.passages.find(item => item.sourceTitle === 'Start');
  assert.equal(passage.status, 'edited');
  assert.equal(passage.textEdited, true);
  assert.ok(passage.edges.some(edge => edge.status === 'edited'));
  assert.ok(passage.edges.some(edge => edge.status === 'edited' && edge.restored?.target === other.title));
});

test('practice source gap is unresolved, then becomes an edited repair without losing the original target', () => {
  const project = importFixture('twine1-repair-practice.html');
  let proof = buildRestorationProof(project, reimportProject(project));
  assert.equal(proof.counts.unresolved, 1);
  const before = proof.passages.find(passage => passage.status === 'unresolved');
  const sourceGap = before.edges.find(edge => edge.status === 'unresolved');
  assert.equal(sourceGap.label, 'Follow the missing page');
  assert.equal(sourceGap.target, 'Margin');
  assert.equal(sourceGap.missing, true);

  const gap = auditProject(project).broken[0];
  const harbor = project.panels.find(panel => panel.title === 'Harbor');
  repairLink(project, gap.panelId, gap.linkIndex, harbor.id);
  proof = buildRestorationProof(project, reimportProject(project));
  assert.equal(proof.counts.unresolved, 0);
  assert.equal(proof.counts.edited, 1);
  const repaired = proof.passages.find(passage => passage.status === 'edited');
  const edge = repaired.edges.find(item => item.status === 'edited');
  assert.equal(edge.target, 'Margin');
  assert.equal(edge.restored.target, 'Harbor');
  assert.equal(edge.restored.repairedFrom, 'Margin');
});

test('re-import check catches a route that would silently resolve in the exported Twee', () => {
  const project = importFixture('twine1-repair-practice.html');
  project.panels.push({ id: 'new-margin', title: 'Margin', text: 'A new passage.', image: 'assets/echo.svg', effect: 'none', links: [], hotspot: null });
  const proof = buildRestorationProof(project, reimportProject(project));
  assert.equal(proof.counts.added, 1);
  assert.equal(proof.counts.roundTripChanges, 1);
  const changed = proof.passages.find(passage => passage.roundTripStatus === 'changed');
  assert.equal(changed.restoredTitle, 'Ledger');
  assert.equal(proof.exact, false);
});

test('original editor projects show an honest empty proof state', () => {
  const project = validateProject(demo);
  const proof = buildRestorationProof(project, reimportProject(project));
  assert.equal(proof.hasSource, false);
  assert.equal(proof.exact, false);
  assert.equal(proof.passages.length, 0);
});

test('source graph snapshot survives JSON backup validation unchanged', () => {
  const project = importFixture('twine1-dead-soul.html');
  const restored = validateProject(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(restored.compatibility.sourceGraph, project.compatibility.sourceGraph);
});