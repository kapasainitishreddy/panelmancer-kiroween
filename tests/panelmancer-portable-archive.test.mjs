import test from 'node:test';
import assert from 'node:assert/strict';
import { createBagIt } from '../panelmancer/bagit.js';
import { validateProject } from '../panelmancer/model.js';
import { buildStandaloneHtml } from '../panelmancer/standalone.js';
import { createPortableArchive, readPortableArchive, assertSafeArchivePath } from '../panelmancer/archive.js';

const project = () => validateProject({
  title: 'Archive Test',
  sourceNotes: 'Source: test fixture. Rights: permitted for this test.',
  provenance: 'Test provenance',
  panels: [
    { id: 'a', title: 'Start', text: 'A door.', image: 'data:image/png;base64,AAAA', links: [{ label: 'Open', target: 'b' }] },
    { id: 'b', title: 'Hall', text: 'A hall.', image: 'data:image/png;base64,AAAA', links: [] }
  ],
  behaviorRules: [{
    id: 'r1', panelId: 'a', flag: 'hasKey', label: 'Brass key',
    ifTrue: { text: 'The door opens.', target: 'b' },
    ifFalse: { text: 'Locked.', target: '' }
  }]
});

const originalSource = {
  name: '../originals/dead-soul.html',
  mime: 'text/html',
  content: '<!doctype html><title>Inert source</title><p>Never executed.</p>'
};

function patchTarPath(archive, from, to) {
  const bytes = archive.slice();
  const needle = new TextEncoder().encode(from);
  let at = -1;
  for (let i = 0; i <= bytes.length - needle.length; i++) {
    if (needle.every((byte, j) => bytes[i + j] === byte)) { at = i; break; }
  }
  assert.ok(at >= 0, 'payload path exists in the tar header');
  const headerStart = Math.floor(at / 512) * 512;
  const header = bytes.subarray(headerStart, headerStart + 512);
  header.fill(0, 0, 100);
  header.set(new TextEncoder().encode(to), 0);
  header.fill(32, 148, 156);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.set(new TextEncoder().encode(checksum.toString(8).padStart(6, '0') + '\0 '), 148);
  return bytes;
}

test('portable archive round-trips project, inert original, reader, credits and integrity report', async () => {
  const source = project();
  const readerHtml = await buildStandaloneHtml(source);
  const created = await createPortableArchive({
    project: source,
    originalSource,
    readerHtml,
    includeOriginal: true,
    rightsNote: 'Test permission recorded.',
    baggingDate: '2026-12-02'
  });
  assert.ok(created.archive.length > 1536);
  assert.equal(created.includeOriginal, true);
  assert.ok(created.payloadFiles >= 8);
  assert.equal(created.integrity.schema, 'panelmancer-integrity-v1');
  assert.ok(created.integrity.files.some(file => file.path === 'data/panelmancer-offline-reader.html'));

  const reopened = await readPortableArchive(created.archive);
  assert.equal(reopened.project.title, 'Archive Test');
  assert.deepEqual(reopened.project.behaviorRules, source.behaviorRules);
  assert.deepEqual(reopened.project.panels.map(panel => panel.title), ['Start', 'Hall']);
  assert.equal(reopened.originalSource.name, '../originals/dead-soul.html');
  assert.equal(reopened.originalSource.content, originalSource.content);
  assert.match(reopened.readerHtml, /Story flags \(editorial\)/);
  assert.equal(reopened.integrity.files.length, created.integrity.files.length);
  assert.ok(reopened.payloadFiles >= 8);
});

test('archive can omit the original source with an explicit notice', async () => {
  const source = project();
  const created = await createPortableArchive({
    project: source,
    originalSource,
    readerHtml: await buildStandaloneHtml(source),
    includeOriginal: false,
    baggingDate: '2026-12-02'
  });
  const reopened = await readPortableArchive(created.archive);
  assert.equal(reopened.originalSource, null);
  assert.equal(created.includeOriginal, false);
});

test('corrupted archives are rejected atomically', async () => {
  const source = project();
  const created = await createPortableArchive({
    project: source,
    originalSource,
    readerHtml: await buildStandaloneHtml(source),
    includeOriginal: true,
    baggingDate: '2026-12-02'
  });
  const corrupted = created.archive.slice();
  corrupted[Math.floor(corrupted.length / 2)] ^= 1;
  await assert.rejects(readPortableArchive(corrupted), /verification failed|checksum|USTAR|Integrity/i);
});

test('unsafe relative paths and oversized imports are rejected', async () => {
  const source = project();
  const created = await createPortableArchive({
    project: source,
    readerHtml: await buildStandaloneHtml(source),
    includeOriginal: false,
    baggingDate: '2026-12-02'
  });
  const traversal = patchTarPath(created.archive, 'data/panelmancer-project.json', '../evil.json');
  await assert.rejects(readPortableArchive(traversal), /Unsafe archive path/);
  assert.throws(() => assertSafeArchivePath('/absolute'), /Unsafe archive path/);
  assert.throws(() => assertSafeArchivePath('data/../escape'), /Unsafe archive path/);
  assert.throws(() => assertSafeArchivePath('data\\windows'), /Unsafe archive path/);
  await assert.rejects(readPortableArchive(new Uint8Array(200), { maxBytes: 100 }), /import limit/);
});

test('a valid BagIt package missing required portable files is rejected', async () => {
  const bag = await createBagIt({ payload: [{ path: 'data/other.txt', content: 'not a portable archive' }], baggingDate: '2026-12-02' });
  await assert.rejects(readPortableArchive(bag.archive), /missing required file/);
});