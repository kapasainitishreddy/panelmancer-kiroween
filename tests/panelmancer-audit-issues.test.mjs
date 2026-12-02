import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateProject, auditProject, repairLink } from '../panelmancer/model.js';
// Assistant-written tests for the unresolved-choices list in the route map.
const make = () => validateProject({ title: 'T', panels: [
  { id: 'a', title: 'A', text: 'x', links: [{ label: 'Go', target: 'missing:Nowhere' }, { label: 'Ok', target: 'b' }] },
  { id: 'b', title: 'B', text: 'y', links: [{ label: 'Lost', target: 'missing:Gone' }] }] });
test('audit entries carry the id of the panel that owns the broken choice', () => {
  const broken = auditProject(make()).broken;
  assert.deepEqual(broken.map(b => [b.panelId, b.label]), [['a', 'Go'], ['b', 'Lost']]);
});
test('repairing a choice removes it from the unresolved list', () => {
  const p = make(); repairLink(p, 'a', 0, 'b');
  assert.deepEqual(auditProject(p).broken.map(b => b.panelId), ['b']);
});
test('the list is built with DOM text, not innerHTML, so hostile labels stay inert', () => {
  const app = readFileSync(new URL('../panelmancer/app.js', import.meta.url), 'utf8');
  const start = app.indexOf("const issues=$('#storyMapIssues')"), end = app.indexOf('const W=Math.max', start);
  const block = app.slice(start, end);
  assert.ok(block.includes('textContent') && !block.includes('innerHTML'));
});
test('the page has the list container and the click handler opens the passage', () => {
  const html = readFileSync(new URL('../panelmancer/index.html', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../panelmancer/app.js', import.meta.url), 'utf8');
  assert.match(html, /id="storyMapIssues"/);
  assert.match(app, /data-open-panel/);
});
