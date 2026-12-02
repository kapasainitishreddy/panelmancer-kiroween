import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateProject } from '../panelmancer/model.js';
const app = readFileSync(new URL('../panelmancer/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const base = () => ({ title: 'T', panels: [{ id: 'a', title: 'Edited title', sourceTitle: 'Start', text: 'x', links: [] }],
  compatibility: { schema: 'twine1-static-review-v1', sourceView: [{ title: 'Start', raw: '<<set $x to 1>> hi', macros: true, dynamic: 'yes' }] } });
test('source view survives validation; sourceTitle links panel to entry', () => {
  const p = validateProject(base());
  assert.equal(p.panels[0].sourceTitle, 'Start');
  assert.equal(p.compatibility.sourceView[0].raw, '<<set $x to 1>> hi');
  assert.equal(p.compatibility.sourceView[0].macros, true);
  assert.equal(p.compatibility.sourceView[0].dynamic, false, 'only literal true counts');
});
test('source view raw text is capped at 4000 chars', () => {
  const b = base(); b.compatibility.sourceView[0].raw = 'z'.repeat(9000);
  assert.equal(validateProject(b).compatibility.sourceView[0].raw.length, 4000);
});
test('source view renders raw text with textContent only', () => {
  const fn = app.match(/function renderSourceView[\s\S]*?\n\}\n/)[0];
  assert.ok(!/innerHTML/.test(fn));
  assert.match(fn, /missing:/);
});
