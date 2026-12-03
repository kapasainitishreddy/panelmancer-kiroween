import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importTwine1, importTwee3 } from '../panelmancer/legacy.js';
import { reimportProject } from '../panelmancer/proof.js';
import { auditProject, repairLink, validateProject } from '../panelmancer/model.js';
import { postcardFingerprint } from '../panelmancer/postcard.js';
import { AUDIT_COLUMNS, AUDIT_SCHEMA, MAX_AUDIT_ROWS, buildReleaseAudit, flaggedRows, releaseAuditCsv } from '../panelmancer/audit.js';
import { twine1FixtureDocument } from './helpers/twine1-fixture-document.mjs';

const read = name => readFileSync(new URL('../panelmancer/assets/' + name, import.meta.url), 'utf8');
const loadTwine = name => { const html = read(name); return importTwine1(html, twine1FixtureDocument(html)); };
// Mirrors showRestorationProof: a project the exporter refuses (e.g. a dangling
// link id) is still audited, with the round trip marked unavailable.
const audit = project => { let round = null; try { round = reimportProject(project); } catch { round = null; } return buildReleaseAudit(project, round); };
const choice = (result, passage, label, occurrence = 1) =>
  result.rows.find(row => row.kind === 'choice' && row.passage === passage && row.choice === label && row.occurrence === occurrence);
// Windows-safe: split on CRLF or LF so a checkout or editor that changes line
// endings cannot hide a real difference; separately assert CRLF output.
const csvLines = csv => csv.split(/\r?\n/).filter(Boolean);

test('Dead Soul: all 20 literal links preserved, round-trip matches, macro passages are unverified scope', () => {
  const project = loadTwine('twine1-dead-soul.html');
  project.compatibility.sourceSha256 = 'c'.repeat(64);
  const result = audit(project);
  assert.equal(result.schema, AUDIT_SCHEMA);
  assert.equal(result.counts.preserved, 20);
  assert.equal(result.counts.sourceLiteralLinks, 20);
  assert.equal(result.counts.roundTripChanged, 0);
  assert.equal(result.counts['macro-not-executed'], 4);
  assert.deepEqual(result.rows.filter(row => row.kind === 'scope').map(row => row.passage).sort(), ['Start', 'You fail.', 'gone', 'sleep will not come']);
  assert.ok(result.rows.filter(row => row.kind === 'choice').every(row => row.status === 'preserved' && row.evidence === 'verified-static' && row.roundTrip === 'match'));
  assert.ok(result.rows.filter(row => row.kind === 'scope').every(row => row.evidence === 'unverified-behavior'));
  assert.deepEqual(flaggedRows(result).map(row => row.kind), ['scope', 'scope', 'scope', 'scope']);
  assert.deepEqual(result.identity, { story: 'Dead Soul', sourceFormat: 'Twine 1 HTML', sourceSha256: 'c'.repeat(64), editionFingerprint: postcardFingerprint(project) });
});

test('Ariadne: source gap before repair; repair to Index shows new reachability without mutating the original', () => {
  const project = loadTwine('twine1-ariadne-thread.html');
  const before = audit(project);
  const gap = choice(before, 'Stacks', 'Follow the loose thread');
  assert.equal(gap.status, 'source-gap');
  assert.equal(gap.sourceTarget, 'missing:Margin');
  assert.equal(gap.currentTarget, 'missing:Margin');
  assert.equal(gap.roundTrip, 'match');
  assert.deepEqual(before.newlyReachable, []);
  assert.equal(before.counts.preserved, 4);

  const sourceGraph = JSON.stringify(project.compatibility.sourceGraph);
  const sourceView = JSON.stringify(project.compatibility.sourceView);
  const broken = auditProject(project).broken[0];
  repairLink(project, broken.panelId, broken.linkIndex, project.panels.find(panel => panel.title === 'Index').id);
  const snapshot = JSON.stringify(project);
  const after = audit(project);
  assert.equal(JSON.stringify(project), snapshot, 'audit is read-only');
  assert.equal(JSON.stringify(project.compatibility.sourceGraph), sourceGraph, 'original source graph unchanged');
  assert.equal(JSON.stringify(project.compatibility.sourceView), sourceView, 'original source text unchanged');

  const repaired = choice(after, 'Stacks', 'Follow the loose thread');
  assert.equal(repaired.status, 'repaired');
  assert.equal(repaired.sourceTarget, 'missing:Margin');
  assert.equal(repaired.currentTarget, 'Index');
  assert.equal(repaired.roundTripTarget, 'Index');
  assert.equal(repaired.roundTrip, 'match');
  assert.equal(repaired.repairedFrom, 'Margin');
  assert.equal(repaired.reachability, 'newly-reachable');
  assert.deepEqual(after.newlyReachable.sort(), ['Index', 'Roof']);
  assert.deepEqual(after.rows.filter(row => row.kind === 'passage' && row.status === 'newly-reachable').map(row => row.passage), ['Index', 'Roof']);
  assert.equal(choice(after, 'Index', 'Climb the thread to the roof').status, 'preserved', 'the source route inside the new region was already verified');
});

test('duplicate choices keep identity when reordered or partly deleted; label order catches a real retarget', () => {
  const source = ':: StoryTitle\nDuplicates\n\n:: Start\n[[Go->A]] [[Go->B]] [[Wait->A]]\n\n:: A\nEnd A.\n\n:: B\nEnd B.';
  const project = importTwee3(source);
  const start = project.panels.find(panel => panel.title === 'Start');
  start.links.reverse();
  let result = audit(project);
  assert.deepEqual(result.rows.filter(row => row.passage === 'Start').map(row => [row.choice, row.occurrence, row.status]), [
    ['Go', 1, 'preserved'], ['Go', 2, 'preserved'], ['Wait', 1, 'preserved']
  ]);
  start.links = start.links.filter(link => !(link.label === 'Go' && link.target === project.panels.find(panel => panel.title === 'A').id));
  result = audit(project);
  assert.equal(choice(result, 'Start', 'Go', 1).status, 'removed');
  assert.equal(choice(result, 'Start', 'Go', 2).status, 'preserved');
  start.links.find(link => link.label === 'Wait').target = project.panels.find(panel => panel.title === 'B').id;
  result = audit(project);
  const wait = choice(result, 'Start', 'Wait');
  assert.deepEqual([wait.status, wait.sourceTarget, wait.currentTarget], ['retargeted', 'A', 'B']);
});

test('renames keep identity, deletions are removals, dangling ids are broken, additions are editorial', () => {
  const project = loadTwine('twine1-ariadne-thread.html');
  project.panels.find(panel => panel.title === 'Dawn').title = 'Morning';
  let result = audit(project);
  assert.equal(choice(result, 'Returns', 'Take the dawn exit').status, 'preserved', 'renamed destination keeps canonical identity');
  const returns = project.panels.find(panel => panel.title === 'Returns');
  project.panels = project.panels.filter(panel => panel.id !== returns.id);
  project.panels.push({ id: 'new', title: 'Archive Annex', text: 'New.', image: 'assets/echo.svg', effect: 'none', links: [{ label: 'Back', target: project.panels[0].id }], hotspot: null });
  result = audit(project);
  assert.equal(result.roundTripAvailable, false, 'the exporter refuses dangling ids, so the round trip is unavailable');
  assert.equal(choice(result, 'Start', 'Check the returns desk').status, 'broken');
  assert.equal(choice(result, 'Start', 'Check the returns desk').roundTrip, 'unavailable');
  assert.equal(choice(result, 'Returns', 'Take the dawn exit').status, 'removed');
  assert.ok(result.rows.some(row => row.kind === 'passage' && row.passage === 'Returns' && row.status === 'removed'));
  const added = result.rows.find(row => row.kind === 'passage' && row.passage === 'Archive Annex');
  assert.deepEqual([added.status, added.evidence, added.reachability], ['added', 'editorial', 'unreachable']);
  assert.equal(choice(result, 'Archive Annex', 'Back').status, 'added');
});

test('a Twee round-trip discrepancy is flagged separately from the edit status', () => {
  const project = loadTwine('twine1-ariadne-thread.html');
  project.panels.push({ id: 'margin-new', title: 'Margin', text: 'A new page.', image: 'assets/echo.svg', effect: 'none', links: [], hotspot: null });
  const result = audit(project);
  const gap = choice(result, 'Stacks', 'Follow the loose thread');
  assert.equal(gap.status, 'source-gap', 'the edited link itself is still the unresolved source gap');
  assert.equal(gap.roundTrip, 'changed', 'but the exported Twee would silently resolve it to the new Margin passage');
  assert.equal(gap.roundTripTarget, 'Margin');
  assert.ok(flaggedRows(result).includes(gap));
  assert.equal(buildReleaseAudit(project, null).roundTripAvailable, false);
  assert.ok(buildReleaseAudit(project, null).rows.filter(row => row.kind === 'choice').every(row => row.roundTrip === 'unavailable'));
});

test('dynamic Twee passages are unknown scope, never verified evidence', () => {
  const project = importTwee3(':: StoryTitle\nDynamic\n\n:: Start\n(if: $key)[The door opens.] [[Leave->End]]\n\n:: End\nDone.');
  const result = audit(project);
  const scope = result.rows.find(row => row.kind === 'scope');
  assert.deepEqual([scope.passage, scope.status, scope.evidence], ['Start', 'unknown-dynamic', 'unverified-behavior']);
  assert.equal(choice(result, 'Start', 'Leave').evidence, 'verified-static');
});

test('CSV is deterministic RFC 4180 with CRLF rows, escaping, formula guard and source identity', () => {
  const project = importTwee3(':: StoryTitle\nCSV, "quoted"\n\n:: Start\n[[=SUM(1)->End]] [[a, b->End]]\n\n:: End\nDone.');
  project.compatibility.sourceSha256 = 'd'.repeat(64);
  const csv = releaseAuditCsv(audit(project));
  assert.equal(csv, releaseAuditCsv(audit(project)), 'two exports are byte-identical');
  assert.ok(csv.endsWith('\r\n'));
  assert.equal(csv.replace(/\r\n/g, '').includes('\n'), false, 'no bare LF row separators');
  const lines = csvLines(csv);
  assert.equal(lines[0], AUDIT_COLUMNS.join(','));
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^1,choice,preserved,Start,'=SUM\(1\),1,End,End,End,match,,verified-static,,,"CSV, ""quoted""",Twee 3,d{64},panelmancer-text-route-v1:[a-f0-9]{16},panelmancer-release-audit-v1$/);
  assert.match(lines[2], /^2,choice,preserved,Start,"a, b",1,/);
  assert.doesNotMatch(csv, /\d{4}-\d{2}-\d{2}T/, 'no timestamp, so the archive copy is reproducible');
});

test('exports refuse missing sources and over-limit audits', () => {
  const plain = validateProject({ title: 'Plain', panels: [{ id: 'a', title: 'A', text: 'x', links: [] }] });
  assert.equal(buildReleaseAudit(plain, null).hasSource, false);
  assert.throws(() => releaseAuditCsv(buildReleaseAudit(plain, null)), /No source graph/);
  const fake = { hasSource: true, schema: AUDIT_SCHEMA, identity: {}, rows: new Array(MAX_AUDIT_ROWS + 1).fill({}) };
  assert.throws(() => releaseAuditCsv(fake), /exceeds/);
});