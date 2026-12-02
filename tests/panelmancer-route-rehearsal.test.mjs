import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importTwine1, importTwee3 } from '../panelmancer/legacy.js';
import { reimportProject } from '../panelmancer/proof.js';
import { auditProject, repairLink, validateProject, demo } from '../panelmancer/model.js';
import {
  MAX_REHEARSAL_HOPS,
  createRouteRehearsal,
  rehearsalChoices,
  stepRouteRehearsal,
  stepBackRouteRehearsal,
  resetRouteRehearsal,
  rehearsalReport
} from '../panelmancer/rehearsal.js';
import { twine1FixtureDocument } from './helpers/twine1-fixture-document.mjs';

const read = name => readFileSync(new URL('../panelmancer/assets/' + name, import.meta.url), 'utf8');
const importFixture = name => {
  const html = read(name);
  return importTwine1(html, twine1FixtureDocument(html));
};

test('Dead Soul rehearsal keeps a supported source route equivalent and supports step-back/reset', () => {
  const project = importFixture('twine1-dead-soul.html');
  project.compatibility.sourceSha256 = 'b'.repeat(64);
  const reimported = reimportProject(project);
  const snapshot = JSON.stringify(project);
  let state = createRouteRehearsal(project, reimported, { startTitle: 'Start' });
  const choices = rehearsalChoices(project, reimported, state);
  assert.equal(choices.length, 1);
  assert.equal(choices[0].label, 'Dead Souls');
  state = stepRouteRehearsal(project, reimported, state, 0);
  assert.equal(state.hops.length, 1);
  assert.equal(state.hops[0].status, 'preserved');
  assert.equal(state.hops[0].source.target, 'Dead Souls');
  assert.equal(state.hops[0].edited.target, 'Dead Souls');
  assert.equal(state.hops[0].roundTrip.target, 'Dead Souls');
  assert.equal(state.firstDivergence, null);

  const report = rehearsalReport(state);
  assert.equal(report.schema, 'panelmancer-route-rehearsal-v1');
  assert.equal(report.story, 'Dead Soul');
  assert.equal(report.sourceSha256, 'b'.repeat(64));
  assert.equal(report.sourceHashAvailable, true);
  assert.equal(report.hopCount, 1);
  assert.equal(report.hops[0].status, 'preserved');
  assert.match(report.note, /No imported macro, script or HTML was executed/);
  assert.equal(JSON.stringify(project), snapshot, 'rehearsal never mutates the project or source');

  const back = stepBackRouteRehearsal(state);
  assert.equal(back.hops.length, 0);
  assert.equal(back.sourceTitle, 'Start');
  const reset = resetRouteRehearsal(project, reimported, state);
  assert.equal(reset.hops.length, 0);
  assert.equal(reset.startTitle, 'Start');
});

test('practice route goes dark at missing Margin, then a real repair redirects to Harbor without erasing the source hop', () => {
  const project = importFixture('twine1-repair-practice.html');
  let reimported = reimportProject(project);
  let state = createRouteRehearsal(project, reimported, { startTitle: 'Ledger' });
  const choices = rehearsalChoices(project, reimported, state);
  const index = choices.findIndex(choice => choice.label === 'Follow the missing page');
  assert.ok(index >= 0);
  assert.equal(choices[index].missing, true);
  assert.equal(choices[index].target, 'Margin');

  state = stepRouteRehearsal(project, reimported, state, index);
  assert.equal(state.hops[0].status, 'unresolved');
  assert.equal(state.hops[0].source.target, 'Margin');
  assert.equal(state.hops[0].edited.target, 'Margin');
  assert.equal(state.hops[0].roundTrip.target, 'Margin');
  assert.equal(state.status, 'broken');
  assert.equal(state.firstDivergence, null, 'all three states agree the recorded route is broken');

  const sourceSnapshot = JSON.stringify(project.compatibility.sourceGraph);
  const gap = auditProject(project).broken[0];
  const harbor = project.panels.find(panel => panel.title === 'Harbor');
  repairLink(project, gap.panelId, gap.linkIndex, harbor.id);
  reimported = reimportProject(project);
  let repaired = createRouteRehearsal(project, reimported, { startTitle: 'Ledger' });
  repaired = stepRouteRehearsal(project, reimported, repaired, index);
  assert.equal(repaired.hops[0].status, 'edited');
  assert.equal(repaired.hops[0].source.target, 'Margin', 'the original source hop is not erased');
  assert.equal(repaired.hops[0].source.missing, true);
  assert.equal(repaired.hops[0].edited.target, 'Harbor');
  assert.equal(repaired.hops[0].edited.repairedFrom, 'Margin');
  assert.equal(repaired.hops[0].roundTrip.target, 'Harbor');
  assert.equal(repaired.firstDivergence.reason, 'repaired');
  assert.equal(repaired.firstDivergence.choiceIndex, index);
  assert.equal(JSON.stringify(project.compatibility.sourceGraph), sourceSnapshot, 'repair does not rewrite the source snapshot');
});

test('duplicate choices keep their recorded order and a reorder diverges at the exact index', () => {
  const source = ':: StoryTitle\nDuplicates\n\n:: Start\n[[Go->A]] [[Go->B]]\n\n:: A\nEnd A.\n\n:: B\nEnd B.';
  const project = importTwee3(source);
  let reimported = reimportProject(project);
  let state = createRouteRehearsal(project, reimported, { startTitle: 'Start' });
  const choices = rehearsalChoices(project, reimported, state);
  assert.deepEqual(choices.map(choice => [choice.index, choice.target, choice.duplicateIndex, choice.duplicateTotal]), [
    [0, 'A', 0, 2],
    [1, 'B', 1, 2]
  ]);
  state = stepRouteRehearsal(project, reimported, state, 0);
  assert.equal(state.hops[0].source.target, 'A');
  assert.equal(state.hops[0].edited.target, 'A');
  assert.equal(state.status, 'complete');

  const reset = resetRouteRehearsal(project, reimported, state);
  const second = stepRouteRehearsal(project, reimported, reset, 1);
  assert.equal(second.hops[0].source.target, 'B');
  assert.equal(second.hops[0].edited.target, 'B');

  const start = project.panels.find(panel => panel.title === 'Start');
  start.links.reverse();
  reimported = reimportProject(project);
  const reordered = stepRouteRehearsal(project, reimported, createRouteRehearsal(project, reimported, { startTitle: 'Start' }), 0);
  assert.equal(reordered.hops[0].source.target, 'A');
  assert.equal(reordered.hops[0].edited.target, 'B');
  assert.equal(reordered.hops[0].status, 'edited');
  assert.equal(reordered.firstDivergence.choiceIndex, 0);
  assert.equal(reordered.firstDivergence.reason, 'edited');
});

test('rehearsal path length is bounded and refuses to step past the limit', () => {
  const project = importTwee3(':: StoryTitle\nLoop\n\n:: Start\n[[Again->Start]]');
  const reimported = reimportProject(project);
  let state = createRouteRehearsal(project, reimported, { startTitle: 'Start', maxHops: 3 });
  for (let index = 0; index < 3; index++) state = stepRouteRehearsal(project, reimported, state, 0);
  assert.equal(state.hops.length, 3);
  assert.equal(state.status, 'limit');
  assert.throws(() => stepRouteRehearsal(project, reimported, state, 0), /not active/);
  assert.throws(() => createRouteRehearsal(project, reimported, { maxHops: 0 }), /integer from 1 to/);
  assert.throws(() => createRouteRehearsal(project, reimported, { maxHops: MAX_REHEARSAL_HOPS + 1 }), /integer from 1 to/);
});

test('projects without a source graph have a readable empty rehearsal state', () => {
  const project = validateProject(demo);
  const state = createRouteRehearsal(project, reimportProject(project));
  assert.equal(state.hasSource, false);
  assert.equal(state.status, 'empty');
  assert.deepEqual(rehearsalChoices(project, null, state), []);
  assert.equal(rehearsalReport(state).hopCount, 0);
});