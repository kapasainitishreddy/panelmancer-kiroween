import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProject, demo } from '../panelmancer/model.js';
import { endingRouteData, compareEndingRoutes } from '../panelmancer/endings.js';

const twoEndingProject = () => validateProject({
  title: 'The Two Lanterns',
  panels: [
    { id: 'start', title: 'Start', text: 'The keeper lights two lanterns.', links: [{ label: 'Enter the hall', target: 'common' }] },
    { id: 'common', title: 'Common', text: 'The hall splits.', links: [
      { label: 'Take the dawn stair', target: 'dawn' },
      { label: 'Take the dusk stair', target: 'dusk' }
    ] },
    { id: 'dawn', title: 'Dawn', text: 'The dawn stair climbs.', links: [
      { label: 'Open the dawn door', target: 'dawnEnd' },
      { label: 'Loop back', target: 'common' }
    ] },
    { id: 'dusk', title: 'Dusk', text: 'The dusk stair descends.', hotspot: { x: 50, y: 50, label: 'Follow the dusk beam', target: 'duskEnd' } },
    { id: 'dawnEnd', title: 'Dawn End', text: 'Morning arrives.', links: [] },
    { id: 'duskEnd', title: 'Dusk End', text: 'Night arrives.', links: [] },
    { id: 'lost', title: 'Lost', text: 'An unreachable ending.', links: [] }
  ]
});

test('ending data lists real endings and marks unreachable ones', () => {
  const data = endingRouteData(twoEndingProject());
  assert.equal(data.state, 'ready');
  assert.deepEqual(data.endings.map(ending => [ending.title, ending.unreachable]), [
    ['Dawn End', false],
    ['Dusk End', false],
    ['Lost', true]
  ]);
});

test('two endings share a last passage and split at exact authored choices', () => {
  const project = twoEndingProject();
  const snapshot = JSON.stringify(project);
  const result = compareEndingRoutes(project, 'dawnEnd', 'duskEnd');
  assert.equal(result.state, 'ready');
  assert.equal(result.shared.title, 'Common');
  assert.equal(result.split.fromTitle, 'Common');
  assert.equal(result.split.a.label, 'Take the dawn stair');
  assert.equal(result.split.a.toTitle, 'Dawn');
  assert.equal(result.split.b.label, 'Take the dusk stair');
  assert.equal(result.split.b.toTitle, 'Dusk');
  assert.deepEqual(result.a.path.steps.map(step => step.toTitle), ['Common', 'Dawn', 'Dawn End']);
  assert.deepEqual(result.b.path.steps.map(step => step.toTitle), ['Common', 'Dusk', 'Dusk End']);
  assert.equal(result.b.path.steps.at(-1).kind, 'hotspot');
  assert.equal(result.b.path.steps.at(-1).label, 'Follow the dusk beam');
  assert.deepEqual(compareEndingRoutes(project, 'dawnEnd', 'duskEnd'), result, 'comparison is deterministic');
  assert.equal(JSON.stringify(project), snapshot, 'comparison never mutates the project');
});

test('unreachable endings are explicit and keep the available path', () => {
  const result = compareEndingRoutes(twoEndingProject(), 'dawnEnd', 'lost');
  assert.equal(result.state, 'unavailable');
  assert.ok(result.a.path);
  assert.equal(result.b.path, null);
  assert.equal(result.b.title, 'Lost');
});

test('same, one-ending and empty states are clear', () => {
  const project = twoEndingProject();
  assert.equal(compareEndingRoutes(project, 'dawnEnd', 'dawnEnd').state, 'same');
  const one = validateProject({
    title: 'One ending',
    panels: [
      { id: 'start', title: 'Start', text: 'Only route.', links: [{ label: 'Finish', target: 'end' }] },
      { id: 'end', title: 'End', text: 'Done.', links: [] }
    ]
  });
  assert.equal(compareEndingRoutes(one, 'end', 'end').state, 'insufficient');
  assert.equal(endingRouteData({ panels: [] }).state, 'empty');
  assert.equal(compareEndingRoutes({ panels: [] }, '', '').state, 'empty');
  const cycle = validateProject({
    title: 'No endings',
    panels: [
      { id: 'a', title: 'A', text: 'A', links: [{ label: 'B', target: 'b' }] },
      { id: 'b', title: 'B', text: 'B', links: [{ label: 'A', target: 'a' }] }
    ]
  });
  assert.equal(endingRouteData(cycle).state, 'insufficient');
});

test('demo has a single ending and does not pretend to compare', () => {
  const project = validateProject(demo);
  const data = endingRouteData(project);
  assert.equal(data.endings.length, 1);
  assert.equal(compareEndingRoutes(project, data.endings[0].id, data.endings[0].id).state, 'insufficient');
});