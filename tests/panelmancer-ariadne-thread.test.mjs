import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { importTwine1 } from '../panelmancer/legacy.js';
import { exportTwee3 } from '../panelmancer/twee.js';
import { auditProject, repairLink, repairedLinks } from '../panelmancer/model.js';
import { endingRouteData, compareEndingRoutes } from '../panelmancer/endings.js';
import { buildStandaloneHtml } from '../panelmancer/standalone.js';
import { twine1FixtureDocument } from './helpers/twine1-fixture-document.mjs';

const fixture = new URL('../panelmancer/assets/twine1-ariadne-thread.html', import.meta.url);
const html = readFileSync(fixture, 'utf8');
const load = () => importTwine1(html, twine1FixtureDocument(html));

test('the Ariadne sample is an original, unmodified Twine 1 source with one intentional gap', () => {
  const digest = createHash('sha256').update(readFileSync(fixture)).digest('hex');
  assert.equal(digest, '1ebe0b5624cb94dd9a752d9b965690d1711db92edcc0005644a8bfbfc2a5e854', 'fixture bytes stay pinned');
  assert.match(html, /\[\[Follow the loose thread->Margin\]\]/);
  assert.doesNotMatch(html, /\[\[Follow the loose thread->Index\]\]/, 'the source is not pre-repaired');
  const project = load();
  assert.equal(project.title, 'Ariadne’s Missing Thread');
  assert.deepEqual(project.panels.map(panel => panel.title), ['Start', 'Returns', 'Dawn', 'Stacks', 'Index', 'Roof']);
  const report = auditProject(project);
  assert.equal(report.broken.length, 1);
  assert.deepEqual(
    [report.broken[0].from, report.broken[0].label, report.broken[0].target],
    ['Stacks', 'Follow the loose thread', 'missing:Margin']
  );
  const preservation = project.compatibility.preservation;
  assert.equal(preservation.sourcePassages, 6);
  assert.equal(preservation.restoredPassages, 6);
  assert.equal(preservation.sourceStaticLinks, 4);
  assert.equal(preservation.preservedLinks, 4);
  assert.equal(preservation.unresolvedSourceLinks.length, 1);
  const sourceView = project.compatibility.sourceView.find(entry => entry.title === 'Stacks');
  assert.match(sourceView.raw, /\[\[Follow the loose thread->Margin\]\]/);
});

test('one route completes before repair; the missing link reaches the second only after repair to Index', () => {
  const project = load();
  const sourceSnapshot = JSON.stringify(project.compatibility.sourceGraph);
  const sourceView = JSON.stringify(project.compatibility.sourceView);
  const dawn = project.panels.find(panel => panel.title === 'Dawn');
  const roof = project.panels.find(panel => panel.title === 'Roof');
  const endings = endingRouteData(project);
  assert.deepEqual(endings.endings.map(ending => [ending.title, ending.unreachable]), [
    ['Dawn', false],
    ['Roof', true]
  ]);
  const before = compareEndingRoutes(project, dawn.id, roof.id);
  assert.equal(before.state, 'unavailable');
  assert.equal(before.a.path.steps.at(-1).toTitle, 'Dawn');

  const gap = auditProject(project).broken[0];
  const index = project.panels.find(panel => panel.title === 'Index');
  repairLink(project, gap.panelId, gap.linkIndex, index.id);
  assert.deepEqual(repairedLinks(project).map(repair => [repair.label, repair.from, repair.to]), [
    ['Follow the loose thread', 'Margin', index.id]
  ]);
  assert.equal(JSON.stringify(project.compatibility.sourceGraph), sourceSnapshot, 'repair does not rewrite the source graph');
  assert.equal(JSON.stringify(project.compatibility.sourceView), sourceView, 'repair does not rewrite the original source text');

  const after = compareEndingRoutes(project, dawn.id, roof.id);
  assert.equal(after.state, 'ready');
  assert.equal(after.shared.title, 'Start');
  assert.equal(after.split.a.label, 'Check the returns desk');
  assert.equal(after.split.b.label, 'Follow the thread into the stacks');
  assert.deepEqual(after.a.path.steps.map(step => step.toTitle), ['Returns', 'Dawn']);
  assert.deepEqual(after.b.path.steps.map(step => step.toTitle), ['Stacks', 'Index', 'Roof']);
  assert.match(exportTwee3(project).twee, /\[\[Follow the loose thread->Index\]\]/);
  assert.match(exportTwee3(project).twee, /missing "Margin" -> "Index"/);
});

test('the sample publishes an offline reader that can receive a postcard', async () => {
  const project = load();
  project.panels.forEach(panel => { panel.image = 'data:image/png;base64,AAAA'; });
  const reader = await buildStandaloneHtml(project);
  assert.match(reader, /Ariadne’s Missing Thread/);
  assert.match(reader, /id="postcardDialog"/);
  assert.match(reader, /Note on this passage/);
  assert.match(reader, /"postcardKey":"panelmancer-text-route-v1:[a-f0-9]{16}"/);
});