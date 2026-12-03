import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importTwine1, importTwee3 } from '../panelmancer/legacy.js';
import { validateProject, repairLink, restoreLink } from '../panelmancer/model.js';
import {
  hasImportedSource,
  importedDestinations,
  repairedSourceRows,
  sourceScopeRows,
  unresolvedSourceRepairs,
  validateRepair,
  workbenchSignature,
  workbenchStatus
} from '../panelmancer/workbench.js';
import { twine1FixtureDocument } from './helpers/twine1-fixture-document.mjs';

const loadTwine = name => {
  const html = readFileSync(new URL('../panelmancer/assets/' + name, import.meta.url), 'utf8');
  return importTwine1(html, twine1FixtureDocument(html));
};

test('a project with no source snapshot has a clear empty workbench and no repair rows', () => {
  const project = validateProject({ title: 'Plain', panels: [{ id: 'a', title: 'A', text: 'x', links: [] }] });
  assert.equal(hasImportedSource(project), false);
  assert.deepEqual(importedDestinations(project), []);
  assert.deepEqual(sourceScopeRows(project), []);
  assert.deepEqual(unresolvedSourceRepairs(project), []);
  const status = workbenchStatus(project);
  assert.equal(status.state, 'empty');
  assert.equal(status.step, 'inspect');
  assert.equal(status.hasSource, false);
});

test('Ariadne exposes one supported source-gap row with exact identity and no macro scope', () => {
  const project = loadTwine('twine1-ariadne-thread.html');
  const before = JSON.stringify(project);
  const status = workbenchStatus(project);
  assert.equal(status.hasSource, true);
  assert.equal(status.state, 'repair');
  assert.equal(status.step, 'repair');
  assert.equal(status.unresolved.length, 1);
  const row = status.unresolved[0];
  assert.equal(row.passage, 'Stacks');
  assert.equal(row.choice, 'Follow the loose thread');
  assert.equal(row.originalTarget, 'Margin');
  assert.equal(row.original, 'missing:Margin');
  assert.ok(Number.isInteger(row.linkIndex));
  assert.equal(project.panels.find(panel => panel.id === row.panelId).title, 'Stacks');
  assert.deepEqual(sourceScopeRows(project), []);
  assert.ok(importedDestinations(project).some(destination => destination.title === 'Index'));
  assert.ok(importedDestinations(project).some(destination => destination.id === row.panelId), 'the source passage remains a valid destination for other repairs');
  assert.equal(JSON.stringify(project), before, 'selectors never mutate the project');
});

test('repair moves the row from unresolved to repaired and restore returns it', () => {
  const project = loadTwine('twine1-ariadne-thread.html');
  const row = unresolvedSourceRepairs(project)[0];
  const signature = workbenchSignature(project);
  const sourceGraph = JSON.stringify(project.compatibility.sourceGraph);
  const sourceView = JSON.stringify(project.compatibility.sourceView);
  repairLink(project, row.panelId, row.linkIndex, project.panels.find(panel => panel.title === 'Index').id);
  assert.deepEqual(unresolvedSourceRepairs(project), []);
  const repaired = repairedSourceRows(project);
  assert.equal(repaired.length, 1);
  assert.equal(repaired[0].passage, 'Stacks');
  assert.equal(repaired[0].choice, 'Follow the loose thread');
  assert.equal(repaired[0].originalTarget, 'Margin');
  assert.equal(repaired[0].replacementTitle, 'Index');
  assert.notEqual(workbenchSignature(project), signature, 'repair changes the verification signature');
  assert.equal(workbenchStatus(project).step, 'verify');
  assert.equal(workbenchStatus(project).state, 'verify');
  assert.equal(JSON.stringify(project.compatibility.sourceGraph), sourceGraph, 'source graph stays authoritative');
  assert.equal(JSON.stringify(project.compatibility.sourceView), sourceView, 'original source text is preserved');
  restoreLink(project, repaired[0].panelId, repaired[0].linkIndex);
  assert.deepEqual(repairedSourceRows(project), []);
  assert.equal(unresolvedSourceRepairs(project).length, 1);
});

test('Dead Soul is a complete supported graph with four macro scope rows', () => {
  const project = loadTwine('twine1-dead-soul.html');
  const status = workbenchStatus(project);
  assert.equal(status.state, 'verify');
  assert.equal(status.step, 'verify');
  assert.deepEqual(status.unresolved, []);
  assert.deepEqual(status.repaired, []);
  assert.equal(status.scope.length, 4);
  assert.deepEqual(status.scope.map(row => row.passage).sort(), ['Start', 'You fail.', 'gone', 'sleep will not come']);
  assert.ok(status.scope.every(row => row.status === 'macro-not-executed'));
  assert.ok(status.scope.every(row => /not executed/.test(row.limitation)));
  assert.equal(status.sourcePassageCount, 17);
  assert.equal(status.sourceLiteralLinks, 20);
  assert.equal(importedDestinations(project).length, 17);
  assert.equal(status.report.broken.length, 0);
});

test('an added editorial missing link is not presented as an imported source repair', () => {
  const project = loadTwine('twine1-ariadne-thread.html');
  project.panels.push({ id: 'added', title: 'Added', text: 'New.', image: 'assets/echo.svg', effect: 'none', hotspot: null, links: [{ label: 'Nowhere', target: 'missing:Nowhere' }] });
  assert.equal(unresolvedSourceRepairs(project).length, 1, 'only the imported Margin gap is actionable');
  assert.equal(workbenchStatus(project).report.broken.length, 2, 'the editorial broken route is still in the authoritative audit');
  assert.equal(workbenchStatus(project).state, 'repair');
});

test('validateRepair requires a destination and rejects stale rows and destinations', () => {
  const project = loadTwine('twine1-ariadne-thread.html');
  const row = unresolvedSourceRepairs(project)[0];
  const index = project.panels.find(panel => panel.title === 'Index');
  assert.deepEqual(validateRepair(project, row, ''), { ok: false, stale: false, message: 'Choose a replacement destination.' });
  const valid = validateRepair(project, row, index.id);
  assert.equal(valid.ok, true);
  assert.equal(valid.destination.title, 'Index');
  assert.equal(valid.candidate.key, row.key);
  project.panels = project.panels.filter(panel => panel.id !== index.id);
  const staleDestination = validateRepair(project, row, index.id);
  assert.equal(staleDestination.ok, false);
  assert.equal(staleDestination.stale, true);
  assert.match(staleDestination.message, /no longer in the imported story/);
  repairLink(project, row.panelId, row.linkIndex, project.panels.find(panel => panel.title === 'Roof').id);
  const staleRow = validateRepair(project, row, index.id);
  assert.equal(staleRow.ok, false);
  assert.equal(staleRow.stale, true);
  assert.match(staleRow.message, /no longer unresolved/);
});

test('dynamic Twee scope is unknown and never treated as a verified repair', () => {
  const project = importTwee3(':: StoryTitle\nDynamic\n\n:: Start\n(if: $key)[The door opens.] [[Leave->End]]\n\n:: End\nDone.');
  const scope = sourceScopeRows(project);
  assert.equal(scope.length, 1);
  assert.equal(scope[0].status, 'unknown-dynamic');
  assert.match(scope[0].limitation, /does not execute/);
  assert.deepEqual(unresolvedSourceRepairs(project), []);
  assert.equal(workbenchStatus(project).state, 'verify');
});

test('workbench status becomes complete only after verification of the current signature', () => {
  const project = loadTwine('twine1-ariadne-thread.html');
  const row = unresolvedSourceRepairs(project)[0];
  repairLink(project, row.panelId, row.linkIndex, project.panels.find(panel => panel.title === 'Index').id);
  const signature = workbenchSignature(project);
  const audit = { counts: { preserved: 4, repaired: 1, 'source-gap': 0, broken: 0, roundTripChanged: 0 }, roundTripAvailable: true, newlyReachable: ['Index', 'Roof'] };
  const verified = workbenchStatus(project, { signature, audit });
  assert.equal(verified.fresh, true);
  assert.equal(verified.clean, true);
  assert.equal(verified.state, 'verified');
  assert.equal(workbenchStatus(project, { signature: 'stale', audit }).fresh, false);
  const changed = { counts: { preserved: 4, repaired: 1, roundTripChanged: 1 }, roundTripAvailable: true };
  assert.equal(workbenchStatus(project, { signature, audit: changed }).clean, false);
});
test('duplicate identical source gaps keep distinct repair rows after both are repaired', () => {
  const project = importTwee3(':: StoryTitle\nDuplicates\n\n:: Start\n[[Go->Missing]] [[Go->Missing]]\n\n:: End\nDone.');
  const end = project.panels.find(panel => panel.title === 'End');
  const rows = unresolvedSourceRepairs(project);
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0].key, rows[1].key, 'each source gap has its own link index');
  repairLink(project, rows[0].panelId, rows[0].linkIndex, end.id);
  repairLink(project, rows[1].panelId, rows[1].linkIndex, end.id);
  const repaired = repairedSourceRows(project);
  assert.equal(repaired.length, 2);
  assert.deepEqual(repaired.map(row => row.linkIndex).sort(), [0, 1], 'both repaired rows keep their own index');
  assert.notEqual(repaired[0].key, repaired[1].key);
  assert.ok(repaired.every(row => row.replacementTitle === 'End'));
});