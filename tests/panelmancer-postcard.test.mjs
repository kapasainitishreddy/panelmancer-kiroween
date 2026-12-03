import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POSTCARD_SCHEMA,
  POSTCARD_FINGERPRINT_VERSION,
  MAX_POSTCARD_NOTE,
  MAX_POSTCARD_BYTES,
  PostcardError,
  postcardProjection,
  postcardFingerprint,
  makePostcard,
  parsePostcard
} from '../panelmancer/postcard.js';
import { validateProject } from '../panelmancer/model.js';
import { buildStandaloneHtml } from '../panelmancer/standalone.js';

const project = () => validateProject({
  title: 'Postcard Test',
  panels: [
    { id: 'p1', title: 'The signal', text: 'A signal returns.', image: 'data:image/png;base64,AAAA', links: [{ label: 'Follow it', target: 'p2' }] },
    { id: 'p2', title: 'The answer', text: 'An answer waits.', image: 'data:image/png;base64,AAAA', links: [], hotspot: { x: 50, y: 50, label: 'Touch the answer', target: 'p1' } }
  ]
});

test('fingerprint is versioned, deterministic and covers text and routes only', () => {
  const base = project();
  const first = postcardFingerprint(base);
  assert.match(first, /^panelmancer-text-route-v1:[a-f0-9]{16}$/);
  assert.equal(postcardFingerprint(base), first);
  assert.equal(postcardFingerprint(JSON.parse(JSON.stringify(base))), first);

  const textChange = project();
  textChange.panels[0].text = 'A different signal.';
  assert.notEqual(postcardFingerprint(textChange), first);

  const titleChange = project();
  titleChange.panels[0].title = 'A different title';
  assert.notEqual(postcardFingerprint(titleChange), first);

  const linkChange = project();
  linkChange.panels[0].links[0].label = 'Chase it';
  assert.notEqual(postcardFingerprint(linkChange), first);

  const hotspotChange = project();
  hotspotChange.panels[1].hotspot.target = 'p2';
  assert.notEqual(postcardFingerprint(hotspotChange), first);

  const artOnly = project();
  artOnly.panels[0].image = 'data:image/png;base64,BBBB';
  artOnly.panels[0].effect = 'pulse';
  artOnly.sourceNotes = 'Different notes';
  assert.equal(postcardFingerprint(artOnly), first, 'artwork, effects and notes are outside the projection');
  assert.match(postcardProjection(base), /"version":"panelmancer-text-route-v1"/);
});

test('makePostcard stamps schema, fingerprint, passage id and bounded note', () => {
  const base = project();
  const card = makePostcard(base, 'p1', '  The signal felt personal.  ');
  assert.equal(card.schema, POSTCARD_SCHEMA);
  assert.equal(card.fingerprintVersion, POSTCARD_FINGERPRINT_VERSION);
  assert.equal(card.fingerprint, postcardFingerprint(base));
  assert.equal(card.passageId, 'p1');
  assert.equal(card.note, 'The signal felt personal.');
  assert.throws(() => makePostcard(base, 'p1', '   '), /Write a note/);
  assert.throws(() => makePostcard(base, 'p1', 'x'.repeat(MAX_POSTCARD_NOTE + 1)), /limited/);
  assert.throws(() => makePostcard(base, 'p1', 'bad\u0000note'), /plain text/);
  assert.throws(() => makePostcard(base, 'missing', 'Hello'), /passage/);
});

test('parsePostcard accepts a matching card and rejects malformed, stale and missing-passage cards', () => {
  const base = project();
  const card = makePostcard(base, 'p2', 'Please keep this ending.');
  const parsed = parsePostcard(JSON.stringify(card), base);
  assert.deepEqual(parsed, { passageId: 'p2', passageTitle: 'The answer', note: 'Please keep this ending.', fingerprint: card.fingerprint });

  assert.throws(() => parsePostcard('{not json', base), error => error instanceof PostcardError && error.code === 'malformed');
  assert.throws(() => parsePostcard(JSON.stringify({ ...card, schema: 'other' }), base), error => error.code === 'malformed');
  assert.throws(() => parsePostcard(JSON.stringify({ ...card, fingerprintVersion: 'other' }), base), error => error.code === 'malformed');
  assert.throws(() => parsePostcard(JSON.stringify({ ...card, note: '   ' }), base), error => error.code === 'malformed');
  assert.throws(() => parsePostcard(JSON.stringify({ ...card, note: 'x'.repeat(MAX_POSTCARD_NOTE + 1) }), base), error => error.code === 'malformed');
  assert.throws(() => parsePostcard(JSON.stringify({ ...card, passageId: 'missing' }), base), error => error.code === 'missing-passage');

  const edited = project();
  edited.panels[0].text = 'Changed after the postcard was written.';
  assert.throws(() => parsePostcard(JSON.stringify(card), edited), error => error instanceof PostcardError && error.code === 'stale-edition');
  const retitled = project();
  retitled.title = 'Edited edition';
  assert.throws(() => parsePostcard(JSON.stringify(card), retitled), error => error instanceof PostcardError && error.code === 'stale-edition');
});

test('offline reader embeds the fingerprint and a private per-passage note form without storage or network', async () => {
  const base = project();
  base.title = '</title><script>alert(1)</script>';
  const html = await buildStandaloneHtml(base);
  assert.ok(html.includes('"postcardKey":"' + postcardFingerprint(base) + '"'));
  assert.ok(html.includes('"postcardSchema":"' + POSTCARD_SCHEMA + '"'));
  assert.ok(html.includes('"postcardFingerprintVersion":"' + POSTCARD_FINGERPRINT_VERSION + '"'));
  assert.match(html, /id="postcardDialog"/);
  assert.match(html, /id="postcardNote"[^>]*maxlength="500"/);
  assert.match(html, /Note on this passage/);
  assert.match(html, /postcardDownload/);
  assert.match(html, /Private: nothing is saved or sent/);
  assert.doesNotMatch(html, /localStorage/);
  assert.doesNotMatch(html, /\bfetch\s*\(/);
  assert.ok(!html.includes('<script>alert(1)</script>'), 'hostile title is not emitted as live HTML');
  assert.ok(html.includes('\\u003c/title>'), 'payload escapes angle brackets');
  for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    assert.doesNotThrow(() => new Function(match[1]), 'offline runtime is syntactically valid');
  }
});

test('postcard limits are small and explicit', () => {
  assert.equal(MAX_POSTCARD_NOTE, 500);
  assert.equal(MAX_POSTCARD_BYTES, 16 * 1024);
});