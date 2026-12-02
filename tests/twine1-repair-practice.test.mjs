import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importTwine1 } from '../panelmancer/legacy.js';
import { auditProject, repairLink, repairedLinks, restoreLink, validateProject } from '../panelmancer/model.js';

const sample = readFileSync(new URL('../panelmancer/assets/twine1-repair-practice.html', import.meta.url), 'utf8');

// Supply the inert passage nodes for this plain-text fixture. Browser acceptance uses the actual HTML parser.
const fixtureDocument = {
  createElement() {
    return {
      set innerHTML(html) {
        const children = Array.from(html.matchAll(/<div tiddler="([^"]+)" tags="([^"]*)"[^>]*>([^<]*)<\/div>/g), ([, tiddler, tags, textContent]) => ({
          hasAttribute(name) { return name === 'tiddler' || name === 'tags'; },
          getAttribute(name) { return { tiddler, tags }[name] ?? null; },
          querySelector() { return null; },
          innerHTML: textContent,
          textContent,
        }));
        this.content = { querySelector() { return { children }; } };
      },
    };
  },
};

test('the practice story has one indexed source gap and keeps that history after repair and reload', () => {
  const project = importTwine1(sample, fixtureDocument);
  assert.equal(project.title, 'The Lighthouse Ledger');
  assert.equal(project.panels.length, 4);
  assert.equal(project.compatibility.preservation.preservedLinks, 4);
  assert.equal(project.compatibility.preservation.unresolvedSourceLinks.length, 1);
  const [gap] = auditProject(project).broken;
  assert.equal(auditProject(project).broken.length, 1);
  assert.deepEqual([gap.from, gap.label, gap.target, gap.linkIndex], ['Ledger', 'Follow the missing page', 'missing:Margin', 1]);

  const harbor = project.panels.find(panel => panel.title === 'Harbor');
  repairLink(project, gap.panelId, gap.linkIndex, harbor.id);
  const saved = validateProject(JSON.parse(JSON.stringify(project)));
  assert.equal(auditProject(saved).broken.length, 0);
  assert.equal(saved.compatibility.preservation.unresolvedSourceLinks.length, 1);
  assert.deepEqual(repairedLinks(saved).map(repair => [repair.label, repair.from, repair.to]), [[gap.label, 'Margin', harbor.id]]);
  restoreLink(saved, gap.panelId, gap.linkIndex);
  assert.deepEqual(auditProject(saved).broken, [gap]);
  assert.deepEqual(repairedLinks(saved), []);
});
