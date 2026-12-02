import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../panelmancer/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(new URL('../panelmancer/polish.css', import.meta.url), 'utf8');
function load() {
  const m = src.match(/function warningsHtml\(list\)\{[\s\S]*?\n\}\n/);
  assert.ok(m, 'warningsHtml exists');
  return new Function('escapeHtml', m[0] + 'return warningsHtml;')(s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'));
}
test('three or fewer warnings stay visible, not collapsed', () => {
  const f = load();
  const h = f(['a', 'b', 'c']);
  assert.equal((h.match(/class="warning"/g) || []).length, 3);
  assert.ok(!h.includes('<details'));
  assert.equal(f([]), '');
});
test('more than three warnings collapse into one counted details block', () => {
  const h = load()(['a', 'b', 'c', 'd', 'e']);
  assert.ok(h.startsWith('<details class="audit-notes"><summary>5 source compatibility notes</summary>'));
  assert.equal((h.match(/class="warning"/g) || []).length, 5);
  assert.ok(!/<details[^>]*open/.test(h));
});
test('warning text is escaped inside the collapsed block', () => {
  const h = load()(['<img>', 'b', 'c', 'd']);
  assert.ok(h.includes('&lt;img>') && !h.includes('<img>'));
});
test('the report uses the helper and the style exists', () => {
  assert.ok(src.includes('${warningsHtml(project.warnings || [])}'));
  assert.ok(css.includes('.audit-notes'));
});
