import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exportTwee3 } from '../panelmancer/twee.js';
import { importTwee3, importTwine1, importTwine2HTML } from '../panelmancer/legacy.js';
import { validateProject, auditProject, repairLink, demo } from '../panelmancer/model.js';
import { twine1FixtureDocument } from './helpers/twine1-fixture-document.mjs';

const read = name => readFileSync(new URL('../panelmancer/assets/' + name, import.meta.url), 'utf8');
const linkMap = project => new Map(project.panels.map(panel => [
  panel.title,
  (panel.links || []).map(link => link.label + '>' + (project.panels.find(item => item.id === link.target)?.title || link.target)).sort()
]));
const textMap = project => new Map(project.panels.map(panel => [panel.title, panel.text]));

function assertSameStory(actual, expected, label) {
  assert.equal(actual.title, expected.title, label + ': title');
  assert.deepEqual(actual.panels.map(panel => panel.title), expected.panels.map(panel => panel.title), label + ': passage order');
  assert.deepEqual(textMap(actual), textMap(expected), label + ': passage text');
  assert.deepEqual(linkMap(actual), linkMap(expected), label + ': links');
}

test('Twee 3 export writes StoryTitle, StoryData and the opening passage', () => {
  const project = importTwee3(read('twee3-demo.twee'));
  const result = exportTwee3(project);
  assert.match(result.twee, /^:: StoryTitle\nThe Vanishing Archive\n/);
  assert.match(result.twee, /:: StoryData\n\{[\s\S]*?"ifid": "PANELMANCER-[A-Z0-9-]+"/);
  assert.match(result.twee, /"start": "Start"/);
  assert.match(result.twee, /:: Start \[start intro\] \{"position":"100,100"\}/);
  assert.equal(result.passageCount, 3);
  assert.equal(result.linkCount, 3);
});

test('Twee 3 demo round-trips passages, tags, metadata, text and links', () => {
  const project = importTwee3(read('twee3-demo.twee'));
  const round = importTwee3(exportTwee3(project).twee);
  assertSameStory(round, project, 'Twee 3 demo');
  const start = round.panels.find(panel => panel.title === 'Start');
  assert.deepEqual(start.tags, ['start', 'intro']);
  assert.equal(start.metadata.position, '100,100');
  assert.equal(round.compatibility.preservation.exactStaticGraph, true);
});

test('Twee 3 macro text keeps exact link placement instead of appending a duplicate', () => {
  const source = ':: StoryTitle\nMacro Links\n\n:: Start\n<<if $x>>fire<<endif>> You see fire. [[fire->Next]]\n\n:: Next\nThe end.';
  const project = importTwee3(source);
  const result = exportTwee3(project);
  const block = result.twee.slice(result.twee.indexOf(':: Start'), result.twee.indexOf(':: Next'));
  assert.match(block, /<<if \$x>>fire<<endif>> You see fire\. \[\[fire->Next\]\]/);
  assert.doesNotMatch(block, /fire\n\n\[\[fire->Next\]\]/, 'no duplicate link line is appended');
  assertSameStory(importTwee3(result.twee), project, 'Twee 3 macro link placement');
});

test('Twine 2 macro/HTML passages keep exact link placement', () => {
  const html = read('twine2-demo.html').replace(
    'The clock &amp; bell has stopped. Caf&#233; lights flicker. [[Find the key->Key]]',
    'The clock &amp; bell. <<if $x>>fire<<else>>ice<</if>> You see fire. [[fire->Key]]'
  );
  const project = importTwine2HTML(html);
  const result = exportTwee3(project);
  const block = result.twee.slice(result.twee.indexOf(':: Start'), result.twee.indexOf(':: Key'));
  assert.match(block, /<<if \$x>>fire<<else>>ice<<\/if>> You see fire\. \[\[fire->Key\]\]/);
  assert.doesNotMatch(block, /fire\n\n\[\[fire->Key\]\]/, 'no duplicate link line is appended');
  assertSameStory(importTwee3(result.twee), project, 'Twine 2 macro link placement');
});

test('Twine 2 static graph round-trips and the export reports dynamic text', () => {
  const project = importTwine2HTML(read('twine2-demo.html'));
  const result = exportTwee3(project);
  assert.ok(result.dynamic > 0, 'macro/variable text is reported for the UI warning');
  const round = importTwee3(result.twee);
  assertSameStory(round, project, 'Twine 2 demo');
  assert.match(result.twee, /Panelmancer did not execute|may execute that text/);
});

test('Dead Soul 2013 round-trips all 17 passages and 20 literal links', () => {
  const html = read('twine1-dead-soul.html');
  const project = importTwine1(html, twine1FixtureDocument(html));
  assert.equal(project.panels.length, 17);
  project.compatibility.sourceSha256 = 'a'.repeat(64);
  const result = exportTwee3(project);
  assert.equal(result.passageCount, 17);
  assert.equal(result.linkCount, 20);
  assert.equal(result.unresolved, 0);
  const round = importTwee3(result.twee);
  assertSameStory(round, project, 'Dead Soul');
  assert.equal(auditProject(round).broken.length, 0);
  assert.equal(round.compatibility.preservation.exactStaticGraph, true);
  assert.match(result.twee, /Source SHA-256/);
});

test('the 200-passage, 500-link synthetic story round-trips without loss', () => {
  const html = read('twine1-scale-synthetic.html');
  const project = importTwine1(html, twine1FixtureDocument(html));
  assert.equal(project.panels.length, 200);
  const result = exportTwee3(project);
  assert.equal(result.linkCount, 500);
  const round = importTwee3(result.twee);
  assertSameStory(round, project, 'scale fixture');
  assert.equal(auditProject(round).broken.length, 0);
});

test('a repaired route exports as a working link and the notes keep the original target', () => {
  const html = read('twine1-repair-practice.html');
  const project = importTwine1(html, twine1FixtureDocument(html));
  const gap = auditProject(project).broken[0];
  assert.equal(gap.target, 'missing:Margin');
  const harbor = project.panels.find(panel => panel.title === 'Harbor');
  repairLink(project, gap.panelId, gap.linkIndex, harbor.id);

  const result = exportTwee3(project);
  assert.equal(result.unresolved, 0);
  assert.match(result.twee, /\[\[Follow the missing page->Harbor\]\]/);
  assert.match(result.twee, /Reviewer repairs \(the exported links use the repaired destinations\)/);
  assert.match(result.twee, /missing "Margin" -> "Harbor"/);
  const round = importTwee3(result.twee);
  assert.equal(auditProject(round).broken.length, 0);
  assert.equal(round.panels.some(panel => panel.title === 'Panelmancer Restoration Notes'), false, 'private notes stay out of the story graph');
});

test('an unrepaired source gap stays visible and broken after the round-trip', () => {
  const project = validateProject({
    title: 'Gap',
    panels: [
      { id: 'a', title: 'Start', text: 'A path ends here.', links: [{ label: 'Open the cellar', target: 'missing:Cellar' }] },
      { id: 'b', title: 'Room', text: 'A room.', links: [] }
    ]
  });
  const result = exportTwee3(project);
  assert.equal(result.unresolved, 1);
  assert.match(result.twee, /\[\[Open the cellar->Cellar\]\]/);
  assert.match(result.twee, /Unresolved source routes: 1/);
  const round = importTwee3(result.twee);
  const broken = auditProject(round).broken;
  assert.equal(broken.length, 1);
  assert.equal(broken[0].target, 'missing:Cellar');
});

test('hotspot-only navigation becomes one ordinary Twee link', () => {
  const project = validateProject(demo);
  const result = exportTwee3(project);
  assert.equal(result.linkCount, 3, 'one link per hotspot, no duplicate choice markup');
  assert.match(result.twee, /\[\[Follow the signal->A door that remembers\.\]\]/);
  const round = importTwee3(result.twee);
  assert.equal(auditProject(round).broken.length, 0);
  assert.equal(round.panels.find(panel => panel.title === 'The signal returned.').links.length, 1);
});

test('passage names and tags with Twee metacharacters round-trip through escaping', () => {
  const project = validateProject({
    title: 'A [draft] {v2} \\ path',
    panels: [
      { id: 'a', title: 'Start [here]', text: 'An unlinked note.', tags: ['draft', 'x[y]', 'back\\slash'], metadata: { position: '1,2' }, links: [] },
      { id: 'b', title: 'End {now}', text: 'The end.', tags: [], links: [] }
    ]
  });
  const result = exportTwee3(project);
  assert.match(result.twee, /:: Start \\\[here\\\] \[draft x\\\[y\\\] back\\\\slash\] \{"position":"1,2"\}/);
  const round = importTwee3(result.twee);
  assert.deepEqual(round.panels.map(panel => panel.title), ['Start [here]', 'End {now}']);
  assert.deepEqual(round.panels[0].tags, ['draft', 'x[y]', 'back\\slash']);
  assert.equal(round.panels[0].metadata.position, '1,2');
});

test('IFID is deterministic and stable across ordinary edits', () => {
  const project = validateProject(demo);
  const first = exportTwee3(project).twee.match(/"ifid": "([^"]+)"/)[1];
  project.panels[0].text += ' Edited narration.';
  const second = exportTwee3(project).twee.match(/"ifid": "([^"]+)"/)[1];
  assert.equal(first, second);
  assert.match(first, /^PANELMANCER-[A-Z0-9]+$/);
  project.panels.push({ id: 'new', title: 'A new passage', text: 'New.', links: [] });
  const third = exportTwee3(project).twee.match(/"ifid": "([^"]+)"/)[1];
  assert.notEqual(first, third);
});

test('export fails closed for states Twee cannot represent safely', () => {
  assert.throws(() => exportTwee3({ title: 'Empty', panels: [] }), /at least one passage/);
  assert.throws(() => exportTwee3(validateProject({
    title: 'Duplicate',
    panels: [
      { id: 'a', title: 'Same', text: 'One.', links: [] },
      { id: 'b', title: 'Same', text: 'Two.', links: [] }
    ]
  })), /unique passage names/);
  assert.throws(() => exportTwee3(validateProject({
    title: 'Reserved',
    panels: [{ id: 'a', title: 'StoryData', text: 'Metadata.', links: [] }]
  })), /reserved by Twee 3/);
  assert.throws(() => exportTwee3(validateProject({
    title: 'Newline',
    panels: [{ id: 'a', title: 'Bad\nTitle', text: 'Text.', links: [] }]
  })), /line break/);
  assert.throws(() => exportTwee3(validateProject({
    title: 'Tag',
    panels: [{ id: 'a', title: 'Start', text: 'Text.', tags: ['two words'], links: [] }]
  })), /whitespace/);
  assert.throws(() => exportTwee3(validateProject({
    title: 'Header',
    panels: [{ id: 'a', title: 'Start', text: 'Text.\n:: Not a passage', links: [] }]
  })), /line beginning with "::"/);
  assert.throws(() => exportTwee3(validateProject({
    title: 'Link',
    panels: [
      { id: 'a', title: 'Start', text: 'Go.', links: [{ label: 'a->b', target: 'b' }] },
      { id: 'b', title: 'End', text: 'End.', links: [] }
    ]
  })), /cannot represent safely/);
  assert.throws(() => exportTwee3(validateProject({
    title: 'Unknown',
    panels: [{ id: 'a', title: 'Start', text: 'Go.', links: [{ label: 'Go', target: 'nowhere' }] }]
  })), /unknown panel/);
  assert.throws(() => exportTwee3(validateProject({
    title: ':: Story title as a header',
    panels: [{ id: 'a', title: 'Start', text: 'Text.', links: [] }]
  })), /cannot begin with/);
  assert.throws(() => exportTwee3(validateProject({
    title: 'Empty missing target',
    panels: [{ id: 'a', title: 'Start', text: 'Go.', links: [{ label: 'Go', target: 'missing:' }] }]
  })), /empty missing target/);
});

test('the editor wires the Twee 3 export button, command and offline cache', () => {
  const page = readFileSync(new URL('../panelmancer/index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../panelmancer/app.js', import.meta.url), 'utf8');
  const bootstrap = readFileSync(new URL('../shared/product-ui/bootstrap.js', import.meta.url), 'utf8');
  const worker = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
  assert.match(page, /id="exportTweeBtn"/);
  assert.match(page, /Export Twee 3/);
  assert.match(app, /import \{exportTwee3\} from '\.\/twee\.js'/);
  assert.match(app, /exportTwee3\(project\)/);
  assert.match(app, /result\.dynamic/);
  assert.match(bootstrap, /Export Twee 3 source/);
  assert.match(bootstrap, /exportTweeBtn/);
  assert.match(worker, /"panelmancer\/twee\.js"/);
});