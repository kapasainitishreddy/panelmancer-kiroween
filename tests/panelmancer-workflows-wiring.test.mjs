import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('editor exposes proof, behavior and portable archive controls', () => {
  const page = read('panelmancer/index.html');
  for (const id of ['proofBtn', 'proofDialog', 'proofCloseBtn', 'behaviorEditor', 'addBehaviorRuleBtn', 'behaviorRules', 'archiveFile', 'exportBagBtn']) {
    assert.match(page, new RegExp('id="' + id + '"'), id + ' is present');
  }
  assert.match(page, /Export portable archive/);
  assert.match(page, /Import portable archive/);
});

test('app wires proof, behavior runtime and archive modules', () => {
  const app = read('panelmancer/app.js');
  assert.match(app, /buildRestorationProof,reimportProject/);
  assert.match(app, /createPortableArchive,readPortableArchive,MAX_ARCHIVE_BYTES/);
  assert.match(app, /buildStandaloneHtml/);
  assert.match(app, /addBehaviorRule,\s*updateBehaviorRule,\s*removeBehaviorRule/);
  assert.match(app, /showRestorationProof/);
  assert.match(app, /renderBehaviorBlocks/);
  assert.match(app, /createRouteRehearsal,rehearsalChoices,stepRouteRehearsal/);
  assert.match(app, /renderRouteRehearsal/);
  assert.match(app, /Archive import failed/);
});

test('offline cache includes the new modules and a bumped cache version', () => {
  const worker = read('service-worker.js');
  assert.match(worker, /"panelmancer\/proof\.js"/);
  assert.match(worker, /"panelmancer\/archive\.js"/);
  assert.match(worker, /"panelmancer\/standalone\.js"/);
  assert.match(worker, /"panelmancer\/rehearsal\.js"/);
  assert.match(worker, /"panelmancer\/recovery\.js"/);
  assert.match(worker, /"panelmancer\/endings\.js"/);
  assert.match(worker, /"panelmancer\/postcard\.js"/);
  assert.match(worker, /"panelmancer\/audit\.js"/);
  assert.match(worker, /panelmancer-20261203-restoration-workbench-v1/);
});

test('first-run sample choice starts the existing workflows and hands focus to the next real step', () => {
  const page = read('panelmancer/index.html');
  const app = read('panelmancer/app.js');
  assert.match(page, /id="firstRunSamples"/);
  assert.match(page, /aria-labelledby="firstRunHeading"/);
  assert.match(page, /<button class="btn secondary" type="button" id="firstRunRestore">Restore Dead Soul \(2013\)<\/button>/);
  assert.match(page, /<button class="btn secondary" type="button" id="firstRunAriadne">Repair Ariadne’s missing passage<\/button>/);
  assert.match(page, /For educators and preservation users/);
  assert.match(page, /For Twine authors/);
  assert.match(page, /Nothing is repaired automatically/);
  assert.match(page, /id="restorationRouteBtn"/);
  assert.match(page, /id="restorationProofBtn"/);
  assert.match(page, /id="proofBtn"[^>]*hidden/);
  // Existing sample controls remain the single implementation of each workflow.
  assert.match(page, /id="twineHistorical"/);
  assert.match(page, /id="twineAriadne"/);
  assert.match(app, /\$\('#firstRunRestore'\)\?\.addEventListener\('click',\(\)=>\$\('#twineHistorical'\)\?\.click\(\)\)/);
  assert.match(app, /\$\('#firstRunAriadne'\)\?\.addEventListener\('click',\(\)=>\$\('#twineAriadne'\)\?\.click\(\)\)/);
  assert.match(app, /function openRouteIssues/);
  assert.match(app, /routeBtn\.hidden = report\.broken\.length === 0/);
  assert.match(app, /\[routeBtn, proofBtn, reviewBtn\]\.find/);
  assert.match(app, /proofButton\.hidden=!hasSourceGraph/);
  assert.doesNotMatch(app, /firstRunAriadne[^\n]*repairLink/, 'the first-run entry never repairs automatically');
  const browser = read('tests/panelmancer-first-run.browser.cjs');
  assert.match(browser, /const WIDTH = 390, HEIGHT = 844/);
  assert.match(browser, /first-run flow does not repair automatically/);
  assert.match(browser, /firstRunRestore/);
  assert.match(browser, /firstRunAriadne/);
  assert.match(browser, /restorationRouteBtn/);
  assert.match(browser, /proofCloseBtn/);
});

test('recovery slot is wired to validated replacement entry points', () => {
  const page = read('panelmancer/index.html');
  const app = read('panelmancer/app.js');
  assert.match(page, /id="recoverBtn"/);
  assert.match(page, /Recover previous project/);
  assert.match(app, /snapshotBeforeReplacement,restoreRecoverySnapshot/);
  assert.match(app, /function replaceProject/);
  assert.match(app, /function refreshRecoveryAction/);
  assert.match(app, /RECOVERY_KEY|readRecovery/);
  assert.match(app, /readRecoveryBytes,restoreRecoveryBytes/);
  assert.match(app, /previousRecoveryBytes/);
  assert.match(app, /previous recovery slot could not be restored/);
  assert.match(app, /isCanonicalDemo\(project\)/);
  assert.match(app, /Already showing the demo/);
  const betaBrowser = read('tests/panelmancer-beta-reset.browser.cjs');
  assert.match(betaBrowser, /second reset leaves the recovery slot byte-identical/);
  assert.match(betaBrowser, /Edited Draft/);
});

test('archive import previews verified metadata before explicit open', () => {
  const page = read('panelmancer/index.html');
  const app = read('panelmancer/app.js');
  assert.match(page, /id="archivePreview"/);
  assert.match(page, /id="archivePreviewTitle"/);
  assert.match(page, /id="archivePreviewFacts"/);
  assert.match(page, /id="archiveOpenBtn"/);
  assert.match(page, /id="archiveCancelBtn"/);
  assert.match(page, /id="archivePreviewError"/);
  assert.match(page, /id="archivePreviewStatus"/);
  assert.match(app, /function showArchivePreview/);
  assert.match(app, /readPortableArchive\(new Uint8Array\(await file\.arrayBuffer\(\)\)\)/);
  assert.match(app, /Checking archive/);
  assert.match(app, /openButton\.disabled=true/);
  assert.match(app, /archiveSelection\+\+/);
  assert.match(app, /function discardArchivePreview/);
  assert.match(app, /event\.preventDefault\(\);discardArchivePreview\(\)/);
  assert.match(app, /addEventListener\('close',\(\)=>\{\s*const dialog=\$\('#archivePreview'\);\s*if\(dialog&&!dialog\.open\)/);
  assert.doesNotMatch(app, /addEventListener\('close',\(\)=>\{\s*archiveSelection\+\+/);
  assert.match(app, /replaceProject\(pending\.project/);
  assert.match(app, /archivePreview.*addEventListener\('cancel'/);
});
test('ending route comparison is wired into the story map', () => {
  const page = read('panelmancer/index.html');
  const app = read('panelmancer/app.js');
  assert.match(page, /id="endingRoutes"/);
  assert.match(page, /id="endingA"/);
  assert.match(page, /id="endingB"/);
  assert.match(page, /id="compareEndings"/);
  assert.match(page, /id="endingRouteResult"/);
  assert.match(page, /Editorial conditional rules and imported macros are not executed/);
  assert.match(app, /endingRouteData,compareEndingRoutes/);
  assert.match(app, /function renderEndingRoutes/);
  assert.match(app, /function renderEndingComparison/);
  assert.match(app, /result\.focus\(\)/);
  const browser = read('tests/panelmancer-ending-routes.browser.cjs');
  assert.match(browser, /The Two Lanterns/);
  assert.match(browser, /Last shared passage: Common/);
  assert.match(browser, /Lost \(unreachable\)/);
});
test('reader postcards are wired through offline reader and author review', () => {
  const page = read('panelmancer/index.html');
  const app = read('panelmancer/app.js');
  const standalone = read('panelmancer/standalone.js');
  assert.match(page, /id="postcardReview"/);
  assert.match(page, /id="postcardFile"/);
  assert.match(page, /Review reader postcard/);
  assert.match(app, /parsePostcard,PostcardError,MAX_POSTCARD_BYTES/);
  assert.match(app, /Open passage/);
  assert.match(app, /parsePostcard\(raw,project\)/);
  assert.match(app, /postcardSelection/);
  assert.match(app, /Stale edition/);
  assert.match(standalone, /postcardKey/);
  assert.match(standalone, /id="postcardDialog"/);
  assert.match(standalone, /id="postcardNote"/);
  assert.match(standalone, /postcardDownload/);
  assert.match(standalone, /Private: nothing is saved or sent/);
  const browser = read('tests/panelmancer-postcard.browser.cjs');
  assert.match(browser, /postcardPassage/);
  assert.match(browser, /stale jump does not change the current selection/);
  assert.match(browser, /Stale edition/);
  assert.match(browser, /localStorage/);
});

test('Ariadne sample is opt-in, wired and cached', () => {
  const page = read('panelmancer/index.html');
  const app = read('panelmancer/app.js');
  const worker = read('service-worker.js');
  assert.match(page, /id="twineAriadne"/);
  assert.match(page, /Restore Ariadne’s thread/);
  assert.match(page, /repair it to Index/);
  assert.match(app, /twine1-ariadne-thread\.html/);
  assert.match(app, /ARIADNE_NOTE/);
  assert.match(app, /Your current draft will be saved to the recovery slot/);
  assert.match(worker, /"panelmancer\/assets\/twine1-ariadne-thread\.html"/);
  const browser = read('tests/panelmancer-ariadne-thread.browser.cjs');
  assert.match(browser, /twineAriadne/);
  assert.match(browser, /Follow the loose thread/);
  assert.match(browser, /postcardDialog/);
});

test('local browser acceptance is documented and runnable without cloud Kiro', () => {
  const script = read('tests/panelmancer-workflows.browser.cjs');
  const doc = read('tests/BROWSER_ACCEPTANCE.md');
  assert.match(script, /PANELMANCER_BASE_URL/);
  assert.match(script, /chromium\.launch/);
  assert.match(script, /Dead Soul|twine1-dead-soul/);
  assert.match(script, /#twineHistorical/);
  assert.match(script, /Creative Commons Attribution/);
  assert.match(script, /pathToFileURL\(readerPath\)\.href/);
  assert.match(script, /corrupted/);
  assert.match(doc, /PANELMANCER_BASE_URL=http:\/\/127\.0\.0\.1:8080/);
  assert.match(doc, /npx playwright install chromium/);
  const rehearsal = read('tests/panelmancer-route-rehearsal.browser.cjs');
  assert.match(rehearsal, /Follow the missing page/);
  assert.match(rehearsal, /First divergence/);
  assert.match(rehearsal, /Step back/);
  assert.match(doc, /panelmancer-route-rehearsal\.browser\.cjs/);
});

test('release audit is wired into Restoration Proof with a runnable browser acceptance', () => {
  const app = read('panelmancer/app.js');
  const doc = read('tests/BROWSER_ACCEPTANCE.md');
  assert.match(app, /import \{buildReleaseAudit,flaggedRows,releaseAuditCsv\} from '\.\/audit\.js'/);
  for (const id of ['releaseAuditHeading', 'releaseAuditCounts', 'releaseAuditList', 'releaseAuditDownload']) assert.match(app, new RegExp("id='" + id + "'|\\.id='" + id + "'"));
  assert.match(app, /renderReleaseAudit\(auditHost,project,reimported,rehearsal\)/);
  const browser = read('tests/panelmancer-release-audit.browser.cjs');
  assert.match(browser, /PANELMANCER_BASE_URL/);
  assert.match(browser, /#twineHistorical/);
  assert.match(browser, /#twineAriadne/);
  assert.match(browser, /#releaseAuditDownload/);
  assert.match(browser, /kiroween\.panelmancer\.v2/);
  assert.match(doc, /panelmancer-release-audit\.browser\.cjs/);
});
