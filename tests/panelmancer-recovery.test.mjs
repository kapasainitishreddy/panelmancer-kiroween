import test from 'node:test';
import assert from 'node:assert/strict';
import { KEY, demo, validateProject } from '../panelmancer/model.js';
import {
  RECOVERY_KEY,
  readRecovery,
  writeRecovery,
  snapshotBeforeReplacement,
  restoreRecoverySnapshot
} from '../panelmancer/recovery.js';

function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: key => map.has(key) ? map.get(key) : null,
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); },
    _map: map
  };
}

const draftProject = () => validateProject({
  title: 'My Draft',
  sourceNotes: 'Draft notes',
  panels: [{ id: 'a', title: 'Start', text: 'Draft text.', image: 'data:image/png;base64,AAAA', links: [] }]
});

test('draft -> demo -> reload -> recover swaps the draft back and keeps the demo recoverable', () => {
  const draft = draftProject();
  const storage = memoryStorage({ [KEY]: JSON.stringify(draft) });

  // Restore demo: validate incoming, snapshot the draft, then save the demo.
  const next = snapshotBeforeReplacement(draft, validateProject(demo), { reason: 'Restore demo', sourceAttached: true, storage });
  storage.setItem(KEY, JSON.stringify(next));

  // Reload: the demo is live and the draft is in the durable recovery slot.
  const live = validateProject(JSON.parse(storage.getItem(KEY)));
  assert.equal(live.title, demo.title);
  const snapshot = readRecovery(storage);
  assert.equal(snapshot.project.title, 'My Draft');
  assert.equal(snapshot.reason, 'Restore demo');
  assert.equal(snapshot.sourceAttached, true);

  // Recover: the demo moves into the recovery slot and the draft returns.
  const restored = restoreRecoverySnapshot(live, snapshot, { currentSourceAttached: false, storage });
  storage.setItem(KEY, JSON.stringify(restored));
  assert.equal(validateProject(JSON.parse(storage.getItem(KEY))).title, 'My Draft');
  const swapped = readRecovery(storage);
  assert.equal(swapped.project.title, demo.title);
  assert.equal(swapped.reason, 'recovery swap');
});

test('recovery payload never contains separately imported raw source', () => {
  const draft = draftProject();
  const storage = memoryStorage();
  writeRecovery(draft, { reason: 'sample import', sourceAttached: true, storage });
  const payload = JSON.parse(storage.getItem(RECOVERY_KEY));
  assert.deepEqual(Object.keys(payload).sort(), ['project', 'reason', 'savedAt', 'schema', 'sourceAttached']);
  assert.equal(payload.sourceAttached, true);
  assert.ok(!('originalSource' in payload));
  assert.ok(!('sourceBytes' in payload));
});

test('invalid incoming project leaves live and recovery state unchanged', () => {
  const draft = draftProject();
  const storage = memoryStorage({ [KEY]: JSON.stringify(draft) });
  writeRecovery(draft, { reason: 'earlier replacement', storage });
  const beforeLive = storage.getItem(KEY);
  const beforeRecovery = storage.getItem(RECOVERY_KEY);
  assert.throws(
    () => snapshotBeforeReplacement(draft, { title: 'Broken', panels: [] }, { reason: 'JSON import', storage }),
    /1–500|panels/
  );
  assert.equal(storage.getItem(KEY), beforeLive);
  assert.equal(storage.getItem(RECOVERY_KEY), beforeRecovery);
});

test('quota failure keeps the existing draft and recovery slot intact', () => {
  const draft = draftProject();
  const storage = memoryStorage({ [KEY]: JSON.stringify(draft) });
  writeRecovery(draft, { reason: 'earlier replacement', storage });
  const beforeLive = storage.getItem(KEY);
  const beforeRecovery = storage.getItem(RECOVERY_KEY);
  const failing = {
    getItem: storage.getItem,
    removeItem: storage.removeItem,
    setItem: () => { throw new Error('QuotaExceededError'); }
  };
  assert.throws(
    () => snapshotBeforeReplacement(draft, validateProject(demo), { reason: 'Restore demo', storage: failing }),
    /QuotaExceededError/
  );
  assert.equal(failing.getItem(KEY), beforeLive);
  assert.equal(failing.getItem(RECOVERY_KEY), beforeRecovery);
});

test('invalid recovery snapshots are ignored and validated before any write', () => {
  const storage = memoryStorage({ [RECOVERY_KEY]: '{not json' });
  assert.equal(readRecovery(storage), null);
  const before = storage.getItem(RECOVERY_KEY);
  assert.throws(() => writeRecovery({ title: 'Broken', panels: [] }, { storage }), /1–500|panels/);
  assert.equal(storage.getItem(RECOVERY_KEY), before);
  const draft = draftProject();
  assert.throws(() => restoreRecoverySnapshot(draft, { project: { title: 'Broken', panels: [] } }, { storage }), /1–500|panels/);
  assert.equal(storage.getItem(RECOVERY_KEY), before);
});