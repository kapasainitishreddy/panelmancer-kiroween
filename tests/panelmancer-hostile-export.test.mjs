import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateProject, safeImage } from '../panelmancer/model.js';
const standalone = readFileSync(new URL('../panelmancer/standalone.js', import.meta.url), 'utf8');
const hostileId = 'x"onmouseover="alert(1)';
function project(n) {
  return { title: '</script><script>alert(1)</script>', panels: Array.from({ length: n }, (_, i) => ({
    id: i === 0 ? hostileId : 'p' + i, title: i === 0 ? '<img src=x onerror=alert(1)>' : 'T' + i,
    text: '</script><b>hi</b>', image: i === 0 ? 'https://evil.example/a.png' : 'javascript:alert(1)', links: [{ label: '<i>go</i>', target: 'p1' }] })) };
}
function chapterMarkup(panels) {
  const m = standalone.match(/innerHTML=story\.panels\.map\(function\(p,i\)\{[\s\S]*?\}\)\.join\(''\)/);
  assert.ok(m, 'chapter list builder exists');
  const expr = m[0].replace('innerHTML=', '');
  return new Function('story', 'return ' + expr)({ panels });
}
test('remote and script image URLs are replaced by the bundled placeholder on import', () => {
  const p = validateProject(project(3));
  for (const panel of p.panels) assert.equal(panel.image, 'assets/relay.svg');
  assert.equal(safeImage('assets/../../etc/passwd.png'), 'assets/relay.svg');
});
test('chapter list escapes hostile panel ids and titles (attribute breakout)', () => {
  const p = validateProject(project(14));
  const html = chapterMarkup(p.panels);
  assert.ok(!html.includes('"onmouseover='), 'raw quote from id must not appear');
  assert.ok(!/<img/.test(html));
  assert.equal((html.match(/<a /g) || []).length, 14);
  assert.match(html, /&quot;onmouseover=&quot;/);
});
test('embedded payload cannot close its script element', () => {
  assert.match(standalone, /JSON\.stringify\(\{[^]*?\}\)\.replace\(\/<\/g,'\\\\u003c'\)/);
  const payload = JSON.stringify(project(2)).replace(/</g, '\\u003c');
  assert.ok(!/<\/script/i.test(payload));
  assert.equal(JSON.parse(payload).title, project(2).title);
});
test('reader builds captions with textContent, not innerHTML', () => {
  assert.match(standalone, /h\.textContent=p\.title/);
  assert.match(standalone, /text\.textContent=p\.text/);
  const innerUses = standalone.match(/innerHTML/g) || [];
  assert.equal(innerUses.length, 1, 'only the escaped chapter list uses innerHTML');
});
