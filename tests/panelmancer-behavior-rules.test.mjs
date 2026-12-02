import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateProject,
  validateBehaviorRules,
  addBehaviorRule,
  updateBehaviorRule,
  removeBehaviorRule,
  demo
} from '../panelmancer/model.js';
import { exportTwee3 } from '../panelmancer/twee.js';
import { buildStandaloneHtml } from '../panelmancer/standalone.js';

const projectWith = rules => validateProject({
  title: 'Behavior test',
  panels: [
    { id: 'a', title: 'Start', text: 'A door.', image: 'data:image/png;base64,AAAA', links: [] },
    { id: 'b', title: 'Hall', text: 'A hall.', image: 'data:image/png;base64,AAAA', links: [] }
  ],
  behaviorRules: rules
});

const validRule = overrides => ({
  id: 'r1',
  panelId: 'a',
  flag: 'hasKey',
  label: 'The brass key',
  ifTrue: { text: 'The door opens.', target: 'b' },
  ifFalse: { text: 'The door stays locked.', target: '' },
  ...overrides
});

test('behavior rules validate as bounded editorial data and survive JSON round-trip', () => {
  const project = projectWith([validRule()]);
  assert.equal(project.behaviorRules.length, 1);
  assert.equal(project.behaviorRules[0].editorial, true);
  const round = validateProject(JSON.parse(JSON.stringify(project)));
  assert.deepEqual(round.behaviorRules, project.behaviorRules);
  const sourceGraph = JSON.stringify(project.compatibility?.sourceGraph || null);
  addBehaviorRule(project, 'a', validRule({ id: 'r2', flag: 'lampLit', label: 'The lamp' }));
  updateBehaviorRule(project, 'r2', { ifFalse: { text: 'It is dark.', target: '' } });
  assert.equal(project.behaviorRules.length, 2);
  assert.equal(project.behaviorRules[1].ifFalse.text, 'It is dark.');
  removeBehaviorRule(project, 'r2');
  assert.equal(project.behaviorRules.length, 1);
  assert.equal(JSON.stringify(project.compatibility?.sourceGraph || null), sourceGraph, 'rule edits do not touch source snapshots');
});

test('invalid flags, unknown targets, duplicates and bounds fail closed', () => {
  const project = projectWith([]);
  assert.throws(() => validateBehaviorRules([validRule({ flag: '1bad' })], project.panels), /boolean flag name/);
  assert.throws(() => validateBehaviorRules([validRule({ ifTrue: { text: 'x', target: 'missing' } })], project.panels), /unknown panel/);
  assert.throws(() => validateBehaviorRules([validRule(), validRule()], project.panels), /ids must be unique/);
  assert.throws(() => validateBehaviorRules(Array.from({ length: 33 }, (_, i) => validRule({ id: 'r' + i })), project.panels), /at most 32/);
  assert.throws(() => validateBehaviorRules(Array.from({ length: 5 }, (_, i) => validRule({ id: 'r' + i })), project.panels), /at most 4/);
  assert.throws(() => validateBehaviorRules([validRule({ ifTrue: { text: 'x'.repeat(2001), target: '' } })], project.panels), /2,000 characters/);
  assert.throws(() => validateBehaviorRules([validRule({ panelId: 'nope' })], project.panels), /unknown panel/);
  const before = JSON.stringify(project);
  assert.throws(() => validateProject({ ...project, behaviorRules: [validRule({ flag: 'bad flag' })] }));
  assert.equal(JSON.stringify(project), before, 'failed validation leaves the existing project untouched');
});

test('Twee export discloses editorial rules without turning them into executable code', () => {
  const project = projectWith([validRule()]);
  const result = exportTwee3(project);
  assert.match(result.twee, /Editorial behavior rules: 1/);
  assert.match(result.twee, /not represented as executable Twee\/Twine code/);
  assert.doesNotMatch(result.twee, /<<if|\(if:/);
});

test('offline reader carries a declarative runtime with both paths and no eval', async () => {
  const project = projectWith([validRule({
    ifTrue: { text: '<script>alert(1)</script> opens', target: 'b' },
    ifFalse: { text: 'Locked <b>shut</b>', target: '' }
  })]);
  const html = await buildStandaloneHtml(project);
  assert.match(html, /Story flags \(editorial\)/);
  assert.match(html, /Follow true path/);
  assert.match(html, /Follow false path/);
  assert.match(html, /behaviorRules/);
  assert.match(html, /textContent/);
  assert.doesNotMatch(html, /\beval\s*\(/);
  assert.doesNotMatch(html, /new Function\s*\(/);
  assert.ok(!html.includes('<script>alert(1)</script>'), 'authored markup is not emitted as live HTML');
  assert.ok(html.includes('\\u003cscript>'), 'payload escapes angle brackets');
  assert.match(html, /Original macros and scripts are never run/);
  for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    assert.doesNotThrow(() => new Function(match[1]), 'offline runtime is syntactically valid');
  }
});

test('demo project has no behavior rules by default', () => {
  const project = validateProject(demo);
  assert.deepEqual(project.behaviorRules, []);
});