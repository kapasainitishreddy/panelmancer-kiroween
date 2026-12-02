import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

// Bundled genuine historical narrative fixture: Dead Soul (2013) by Ms. Tea,
// https://github.com/mistydemeo/deadsoul , licensed CC BY 3.0 (Leon Arnott's
// timedinsert macro excluded). The bundled bytes must stay byte-identical to
// the recorded edited copy so the credit, source and license claims remain true.
const fixture = new URL('../panelmancer/assets/twine1-dead-soul.html', import.meta.url);
const html = readFileSync(fixture, 'utf8');

test('Dead Soul fixture is the upstream original plus two recorded edits (a contact email removed from a template comment, the excluded timedinsert script passage removed)', () => {
  const digest = createHash('sha256').update(readFileSync(fixture)).digest('hex');
  assert.equal(digest, 'ff2126a9559230d84cf61fefc28c4e91666515689ea0cc2dce3b103ae5241e28',
    'bundled file must stay byte-identical to the recorded edited copy (upstream sha256 7047fcf4db2b11be85631c2639397669cc55dd5311162b41c19b170e326b13ac)');
});

test('Dead Soul fixture stays well-formed for the static importer', () => {
  assert.ok(html.length > 10000 && html.length <= 2_000_000, 'within importer size bound');
  assert.match(html, /id="storeArea"/, 'Twine 1 storeArea present');
  assert.doesNotMatch(html, /obfuscate\s*:\s*rot13/i, 'not ROT13-obfuscated');
});

test('Dead Soul carries its own authorship record', () => {
  const author = html.match(/tiddler="StoryAuthor"[^>]*>([^<]*)</);
  assert.ok(author && author[1].includes('Ms. Tea'), 'StoryAuthor credits Ms. Tea');
  // the CC BY 3.0 grant is recorded in the upstream README and in the app's
  // imported source notes (checked in the wiring test below), not in the story file
});

test('Dead Soul story graph: 17 passages, 20 links, all resolved', () => {
  const records = [...html.matchAll(/tiddler="([^"]+)"(?:[^>]*?)>/g)];
  const names = new Set(records.map(m => m[1]));
  assert.equal(names.size, 21, 'all 21 source records present (the unlicensed timedinsert script passage is removed)');
  assert.ok(!names.has('timedinsert'), 'the excluded timedinsert macro script is not bundled');
  const system = new Set(['StoryTitle','StoryAuthor','StorySubtitle','StorySettings','StoryMenu','StoryInit','CSS','Fire scripts','timedinsert']);
  const story = [...names].filter(n => !system.has(n));
  assert.equal(story.length, 17, '17 story passages');
  assert.ok(names.has('Start'), 'Start passage present');
  const store = html.slice(html.indexOf('id="storeArea"'));
  const links = [...store.matchAll(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g)].map(m => m[1].trim()).filter(t => !t.includes('['));
  assert.equal(links.length, 20, '20 literal links');
  const unresolved = links.filter(t => !names.has(t));
  assert.deepEqual(unresolved, [], 'every static link resolves inside the story');
});

test('app wires the historical-story button to the bundled file', () => {
  const app = readFileSync(new URL('../panelmancer/app.js', import.meta.url), 'utf8');
  assert.match(app, /twineHistorical/, 'button handler present');
  assert.match(app, /assets\/twine1-dead-soul\.html/, 'handler loads the bundled original');
  assert.match(app, /creativecommons\.org\/licenses\/by\/3\.0/, 'handler records the license in source notes');
  const page = readFileSync(new URL('../panelmancer/index.html', import.meta.url), 'utf8');
  assert.match(page, /id="twineHistorical"/, 'button present in the editor');
});

import {cleanPassageText} from '../panelmancer/legacy.js';

test('passage cleaning removes macro markup but keeps enclosed prose and links', () => {
  const {text, removed} = cleanPassageText('He waited. <<timedinsert 5s>>Then she spoke.<<endtimedinsert>> [[gone]]');
  assert.equal(text, 'He waited. Then she spoke. [[gone]]');
  assert.equal(removed.macros, 2, 'both macro tags counted');
});

test('passage cleaning reduces inline HTML to plain text without touching links', () => {
  const {text, removed} = cleanPassageText('<div class="x">Dead Souls</div> <html> </html> [[plan|the plan]]');
  assert.equal(text, 'Dead Souls [[plan|the plan]]');
  assert.equal(removed.tags, 4);
});

test('passage cleaning never leaves macro or tag fragments in displayed text', () => {
  const messy = 'A <<if $door>>choice<</if>> and </div><span>markup</span> and <<print $x>> done.';
  const {text} = cleanPassageText(messy);
  assert.doesNotMatch(text, /<<[\s\S]*?>>/, 'no macro tags remain');
  assert.doesNotMatch(text, /<\/?[a-zA-Z][^>]*>/, 'no HTML tags remain');
  assert.match(text, /choice and markup and  done\.|choice/);
});
