import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('editor exposes the Restoration workbench progression and apply controls', () => {
  const page = read('panelmancer/index.html');
  for (const id of ['restorationWorkbench', 'workbenchHeading', 'workbenchStatus', 'workbenchSummary']) {
    assert.match(page, new RegExp('id="' + id + '"'), id + ' is present');
  }
  assert.match(page, /Inspect → Repair → Verify/);
  assert.match(page, /Nothing changes until you choose Apply/);
  const app = read('panelmancer/app.js');
  assert.match(app, /from '\.\/workbench\.js'/);
  assert.match(app, /function renderRestorationWorkbench\(\)/);
  assert.match(app, /renderRestorationWorkbench\(\);/);
  assert.match(app, /repairLink\(project,result\.candidate\.panelId,result\.candidate\.linkIndex,result\.destination\.id\)/);
  assert.match(app, /restoreLink\(project,row\.panelId,row\.linkIndex\)/);
  assert.match(app, /validateRepair\(project,candidate,draft\?\.selected\)/);
  assert.match(app, /id="workbenchApplyBtn"/);
  assert.match(app, /Replacement destination/);
  assert.match(app, /Before:<\/strong>/);
  assert.match(app, /After:<\/strong>/);
  assert.match(app, /function verifyWorkbench/);
  assert.match(app, /buildReleaseAudit\(project,reimported\)/);
});

test('workbench is read-only until Apply and reuses existing export and proof paths', () => {
  const app = read('panelmancer/app.js');
  const module = read('panelmancer/workbench.js');
  assert.doesNotMatch(module, /localStorage|persist\(|repairLink\(|restoreLink\(/, 'selectors are pure and do not save or repair');
  assert.match(module, /auditProject\(project\)\.broken/);
  assert.match(module, /sourceGraph/);
  assert.match(app, /function downloadReleaseAudit\(audit\)/);
  assert.match(app, /save\.addEventListener\('click',\(\)=>downloadReleaseAudit\(audit\)\)/);
  assert.match(app, /#workbenchExportTwee.*exportTweeBtn/);
});

test('offline cache includes the workbench module and the new release key', () => {
  const worker = read('service-worker.js');
  assert.match(worker, /"panelmancer\/workbench\.js"/);
  assert.match(worker, /panelmancer-20261203-restoration-workbench-v1/);
});

test('local browser acceptance is documented and runnable without cloud Kiro', () => {
  const browser = read('tests/panelmancer-workbench.browser.cjs');
  const doc = read('tests/BROWSER_ACCEPTANCE.md');
  assert.match(browser, /PANELMANCER_BASE_URL/);
  assert.match(browser, /chromium\.launch/);
  assert.match(browser, /no write before Apply/);
  assert.match(browser, /stale selections/);
  assert.match(browser, /panelmancer-workbench\.browser\.cjs/);
  assert.match(doc, /panelmancer-workbench\.browser\.cjs/);
});