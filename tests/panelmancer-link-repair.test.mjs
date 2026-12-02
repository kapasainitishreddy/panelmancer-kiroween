import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateProject,
  repairLink,
  restoreLink,
  repairedLinks,
} from '../panelmancer/model.js';

/** Fresh project used by most tests. Panel 'a' has two links:
 *   index 0 → missing:Nowhere  (candidate for repair)
 *   index 1 → b                (already-resolved link)
 * Panel 'b' has no outgoing links.
 */
function story() {
  return validateProject({
    title: 'T',
    panels: [
      {
        id: 'a',
        title: 'A',
        text: 'x',
        links: [
          { label: 'Go', target: 'missing:Nowhere' },
          { label: 'Ok', target: 'b' },
        ],
      },
      { id: 'b', title: 'B', text: 'y', links: [] },
    ],
  });
}

// ---------------------------------------------------------------------------
// repairLink
// ---------------------------------------------------------------------------

test('repairLink retargets a missing: link and records repair.from as the full original target', () => {
  const project = story();
  const link = repairLink(project, 'a', 0, 'b');
  assert.equal(link.target, 'b', 'target becomes the chosen panel id');
  assert.equal(link.repair.from, 'missing:Nowhere', 'repair.from stores the full original missing: target');
});

test('repairLink refuses a link that does not start with missing:', () => {
  const project = story();
  // index 1 on panel 'a' is 'Ok' → 'b', a fully resolved link
  assert.throws(
    () => repairLink(project, 'a', 1, 'b'),
    /missing passage/,
  );
});

test('repairLink refuses an unknown replacement panel id', () => {
  const project = story();
  assert.throws(
    () => repairLink(project, 'a', 0, 'does-not-exist'),
    /panel that exists/,
  );
});

test('repairLink refuses an out-of-range link index', () => {
  const project = story();
  assert.throws(
    () => repairLink(project, 'a', 99, 'b'),
    /no longer exists/,
  );
});

// ---------------------------------------------------------------------------
// restoreLink
// ---------------------------------------------------------------------------

test('restoreLink returns link to original missing: target and removes the repair record', () => {
  const project = story();
  repairLink(project, 'a', 0, 'b');
  const link = restoreLink(project, 'a', 0);
  assert.equal(link.target, 'missing:Nowhere', 'target is restored to original missing: value');
  assert.equal(link.repair, undefined, 'repair record is removed');
  assert.ok(!Object.prototype.hasOwnProperty.call(link, 'repair'), 'repair key is gone');
});

test('restoreLink on an unrepaired link throws', () => {
  const project = story();
  // index 0 is unrepaired (still missing:Nowhere)
  assert.throws(
    () => restoreLink(project, 'a', 0),
    /not repaired/,
  );
});

// ---------------------------------------------------------------------------
// repairedLinks
// ---------------------------------------------------------------------------

test('repairedLinks lists panel, label, from (without missing: prefix) and to for each repaired link', () => {
  const project = story();
  repairLink(project, 'a', 0, 'b');
  const repairs = repairedLinks(project);
  assert.equal(repairs.length, 1);
  const r = repairs[0];
  assert.equal(r.panel, 'a');
  assert.equal(r.label, 'Go');
  assert.equal(r.from, 'Nowhere', 'from strips the missing: prefix');
  assert.equal(r.to, 'b');
});

test('repairedLinks returns empty array when no repairs are recorded', () => {
  const project = story();
  assert.deepEqual(repairedLinks(project), []);
});

// ---------------------------------------------------------------------------
// validateProject: repair record survives a JSON round trip
// ---------------------------------------------------------------------------

test('validateProject keeps a link repair record through a JSON round trip', () => {
  const project = story();
  repairLink(project, 'a', 0, 'b');
  const roundTrip = validateProject(JSON.parse(JSON.stringify(project)));
  const link = roundTrip.panels[0].links[0];
  assert.equal(link.target, 'b', 'repaired target survives round trip');
  assert.equal(link.repair?.from, 'missing:Nowhere', 'repair.from survives round trip');
  const repairs = repairedLinks(roundTrip);
  assert.equal(repairs.length, 1, 'repairedLinks still finds the repair after round trip');
  assert.equal(repairs[0].from, 'Nowhere');
});

test('validateProject drops a repair whose from does not start with missing:', () => {
  const project = story();
  repairLink(project, 'a', 0, 'b');
  // Corrupt the repair record so its from no longer starts with 'missing:'
  project.panels[0].links[0].repair.from = 'corrupted-without-prefix';
  const roundTrip = validateProject(JSON.parse(JSON.stringify(project)));
  const link = roundTrip.panels[0].links[0];
  assert.equal(link.repair, undefined, 'invalid repair record is stripped');
  assert.equal(repairedLinks(roundTrip).length, 0);
});

// ---------------------------------------------------------------------------
// validateProject: compatibility.sourceSha256 kept only for valid 64-hex strings
// ---------------------------------------------------------------------------

test('validateProject keeps compatibility.sourceSha256 when it is exactly 64 lowercase hex chars', () => {
  const validSha = 'a'.repeat(64);
  const project = validateProject({
    title: 'T',
    panels: [{ id: 'a', title: 'A', text: 'x', links: [] }],
    compatibility: {
      schema: 'twine1-static-review-v1',
      sourceSha256: validSha,
    },
  });
  assert.equal(project.compatibility.sourceSha256, validSha);
});

test('validateProject drops compatibility.sourceSha256 when it is not 64 lowercase hex chars', () => {
  const cases = [
    'a'.repeat(63),               // too short
    'a'.repeat(65),               // too long
    'A'.repeat(64),               // uppercase
    'g'.repeat(64),               // non-hex character
    '',                           // empty
    'a'.repeat(63) + 'Z',        // 64 chars but invalid character
  ];
  for (const bad of cases) {
    const project = validateProject({
      title: 'T',
      panels: [{ id: 'a', title: 'A', text: 'x', links: [] }],
      compatibility: {
        schema: 'twine1-static-review-v1',
        sourceSha256: bad,
      },
    });
    assert.equal(
      project.compatibility?.sourceSha256,
      undefined,
      `expected sourceSha256 to be dropped for input: "${bad}"`,
    );
  }
});

// ---------------------------------------------------------------------------
// repair then restore leaves the project JSON-equal to the original
// ---------------------------------------------------------------------------

test('repair then restore leaves the project JSON-equal to the original', () => {
  const before = story();
  const snapshot = JSON.stringify(before);
  repairLink(before, 'a', 0, 'b');
  restoreLink(before, 'a', 0);
  assert.equal(JSON.stringify(before), snapshot, 'project is identical to original after repair+restore');
});
