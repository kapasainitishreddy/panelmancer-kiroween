import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPassageText, importTwee3 } from '../panelmancer/legacy.js';

// ---------------------------------------------------------------------------
// cleanPassageText
// ---------------------------------------------------------------------------

test('cleanPassageText: macro removal count', () => {
  const { text, removed } = cleanPassageText('Hello <<timedinsert 2>>world<</timedinsert>> end.');
  assert.equal(removed.macros, 2);
  assert.ok(!text.includes('<<'));
});

test('cleanPassageText: tag removal count', () => {
  const { text, removed } = cleanPassageText('<b>Bold</b> and <em>italic</em>.');
  // Opening and closing tags each count: <b>, </b>, <em>, </em> = 4 (assistant correction of Kiro's draft, which expected 2).
  assert.equal(removed.tags, 4);
  assert.equal(text, 'Bold and italic.');
  assert.ok(!text.includes('<b>') && !text.includes('</b>'));
});

test('cleanPassageText: comment/doctype-like <! tags removed and counted as tags', () => {
  const { text, removed } = cleanPassageText('<!doctype html>before<!anything>after');
  assert.equal(removed.tags, 2);
  assert.ok(!text.includes('<!'));
});

test('cleanPassageText: whitespace collapsing', () => {
  const { text } = cleanPassageText('word1  word2\t  word3\n\n\n\nparagraph');
  assert.ok(!/ {2,}/.test(text), 'no run of two or more spaces');
  assert.ok(!/\n{3,}/.test(text), 'no run of three or more newlines');
});

test('cleanPassageText: null input returns empty text with zero counts', () => {
  const { text, removed } = cleanPassageText(null);
  assert.equal(text, '');
  assert.equal(removed.macros, 0);
  assert.equal(removed.tags, 0);
});

test('cleanPassageText: undefined input returns empty text with zero counts', () => {
  const { text, removed } = cleanPassageText(undefined);
  assert.equal(text, '');
  assert.equal(removed.macros, 0);
  assert.equal(removed.tags, 0);
});

test('cleanPassageText: plain text with no markup returns zero removal counts', () => {
  const input = 'Just some plain prose with no markup at all.';
  const { text, removed } = cleanPassageText(input);
  assert.equal(removed.macros, 0);
  assert.equal(removed.tags, 0);
  assert.equal(text, input.trim());
});

// ---------------------------------------------------------------------------
// importTwee3 input guards (all throw before the parser is reached)
// ---------------------------------------------------------------------------

test('importTwee3: non-string input throws', () => {
  assert.throws(() => importTwee3(42), /2 MB/);
});

test('importTwee3: null input throws', () => {
  assert.throws(() => importTwee3(null), /2 MB/);
});

test('importTwee3: string over 2,000,000 chars throws', () => {
  assert.throws(() => importTwee3('x'.repeat(2_000_001)), /2 MB/);
});

test('importTwee3: string with no :: passage header throws', () => {
  assert.throws(() => importTwee3('no headers here\njust text\n'), /No Twee 3 passage header found/);
});

test('importTwee3: header present but Extwee missing throws', () => {
  const saved = globalThis.Extwee;
  try {
    delete globalThis.Extwee;
    assert.throws(
      () => importTwee3(':: Start\nHello world\n'),
      /Extwee Twee 3 parser is unavailable/
    );
  } finally {
    if (saved !== undefined) globalThis.Extwee = saved;
  }
});

// Added by the assistant: mutation checks showed trailing-space stripping was unguarded.
test('cleanPassageText: a single trailing space before a newline is removed', () => {
  assert.equal(cleanPassageText('line one \nline two').text, 'line one\nline two');
});
