/*
 * Panelmancer local-browser acceptance for the three restoration workflows.
 *
 * This is intentionally a plain Node script, not a cloud/Kiro browser task.
 * Codex runs it against the exact committed checkout in a local Chromium.
 *
 * Prerequisites:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   npm start                       # serves http://127.0.0.1:8080
 *
 * Invocation (from the repository root):
 *   PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-workflows.browser.cjs
 *
 * Optional environment:
 *   PANELMANCER_BROWSER_HEADLESS=0  # watch the run
 *   PANELMANCER_BROWSER_TIMEOUT=30000
 *
 * Exit code 0 means every browser check passed. Any failure prints the step
 * and exits 1. No network beyond the local base URL is used.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const BASE = (process.env.PANELMANCER_BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const TIMEOUT = Number(process.env.PANELMANCER_BROWSER_TIMEOUT || 30000);
const HEADLESS = process.env.PANELMANCER_BROWSER_HEADLESS !== '0';
const tmp = name => path.join(os.tmpdir(), name);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function change(locator, value) {
  await locator.fill(value);
  await locator.dispatchEvent('change');
}

async function toast(page, pattern) {
  await page.waitForFunction(
    expected => {
      const el = document.querySelector('.toast');
      return el && el.classList.contains('show') && new RegExp(expected, 'i').test(el.textContent || '');
    },
    pattern,
    { timeout: TIMEOUT }
  );
  return page.locator('.toast').textContent();
}

async function openApp(page) {
  await page.goto(BASE + '/panelmancer/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');
}

async function closeRestorationSummary(page) {
  const dialog = page.locator('#restorationSummary');
  if (await dialog.getAttribute('open') !== null) await page.click('#restorationCloseBtn');
  await page.waitForFunction(() => !document.getElementById('restorationSummary').open);
}

async function run() {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('dialog', async dialog => { await dialog.accept(); });

  // ---------------------------------------------------------------------
  // 1. Restoration Proof: real permitted Dead Soul fixture, then a repair.
  // ---------------------------------------------------------------------
  await openApp(page);
  await page.click('#twineHistorical');
  await page.waitForSelector('#restorationSummary[open]');
  const summary = await page.locator('#restorationStats').textContent();
  assert(/17/.test(summary) && /20/.test(summary), 'Dead Soul summary shows 17 passages and 20 links');
  await closeRestorationSummary(page);

  await page.click('#proofBtn');
  await page.waitForSelector('#proofDialog[open]');
  await page.waitForSelector('.proof-summary');
  const proofSummary = await page.locator('.proof-summary').textContent();
  assert(/Preserved:\s*17/.test(proofSummary), 'proof shows 17 preserved passages');
  assert(/Unresolved:\s*0/.test(proofSummary), 'proof shows no unresolved routes');
  assert(/Source links:\s*20/.test(proofSummary), 'proof shows 20 source links');
  assert(/Round-trip changes:\s*0/.test(proofSummary), 'Twee round-trip has no changes');
  const attribution = await page.locator('.proof-attribution').textContent();
  assert(/Ms\. Tea/.test(attribution), 'proof carries the Dead Soul author attribution');
  assert(/Creative Commons Attribution 3\.0 Unported/.test(attribution), 'proof carries the curated source license');
  assert(await page.locator('.proof-passage').count() === 17, 'proof lists every source passage');
  await page.click('#proofCloseBtn');

  // Practice a broken route and verify the proof records the repair.
  await page.click('#twinePractice');
  await page.waitForSelector('#restorationSummary[open]');
  await closeRestorationSummary(page);
  await page.click('#proofBtn');
  await page.waitForSelector('.proof-summary');
  assert(/Unresolved:\s*1/.test(await page.locator('.proof-summary').textContent()), 'practice proof starts with one unresolved route');
  await page.click('#proofCloseBtn');

  await page.click('#showRouteIssues');
  await page.click('#storyMapIssues button');
  const repairSelect = page.locator('select[aria-label="Repair target for Follow the missing page"]');
  await repairSelect.selectOption({ label: 'Harbor' });
  await page.click('button:has-text("Repair link")');
  await page.click('#proofBtn');
  await page.waitForSelector('.proof-summary');
  const repairedSummary = await page.locator('.proof-summary').textContent();
  assert(/Unresolved:\s*0/.test(repairedSummary), 'repair clears the unresolved route');
  assert(/Edited:\s*1/.test(repairedSummary), 'repair is recorded as an editorial edit');
  const repairedEdge = await page.locator('.proof-passage').allTextContents();
  assert(repairedEdge.some(text => /repaired from missing "Margin"/.test(text)), 'proof keeps the original missing target');
  await page.click('#proofCloseBtn');
  console.log('PASS 1/3 Restoration Proof (Dead Soul, diff, repair)');

  // ---------------------------------------------------------------------
  // 2. Editorial boolean behavior: preview both paths, then run offline.
  // ---------------------------------------------------------------------
  await page.click('#behaviorEditor summary');
  await page.click('#addBehaviorRuleBtn');
  await change(page.locator('[data-rule-flag]'), 'hasKey');
  await change(page.locator('[data-rule-label]'), 'Brass key');
  await change(page.locator('[data-rule-true-text]'), 'The gate opens.');
  await page.locator('[data-rule-true-target]').selectOption({ label: 'Harbor' });
  await page.locator('[data-rule-true-target]').dispatchEvent('change');
  await change(page.locator('[data-rule-false-text]'), 'The gate stays shut.');
  await page.locator('[data-rule-false-target]').selectOption({ label: 'Ledger' });
  await page.locator('[data-rule-false-target]').dispatchEvent('change');

  const preview = page.locator('#reader .behavior-preview').first();
  await preview.waitFor();
  const previewText = await preview.textContent();
  assert(/The gate opens\./.test(previewText) && /The gate stays shut\./.test(previewText), 'editor previews both authored paths');
  const flagToggle = preview.locator('.behavior-flag-toggle input');
  await flagToggle.check();
  assert(await preview.locator('[data-branch="true"]').getAttribute('data-active') === 'true', 'true path activates');
  await flagToggle.uncheck();
  assert(await preview.locator('[data-branch="false"]').getAttribute('data-active') === 'true', 'false path activates');

  const readerDownload = await Promise.all([
    page.waitForEvent('download'),
    page.click('#exportHtmlBtn')
  ]).then(events => events[0]);
  const readerPath = tmp('panelmancer-offline-reader.html');
  await readerDownload.saveAs(readerPath);
  const readerSource = fs.readFileSync(readerPath, 'utf8');
  assert(!/\beval\s*\(/.test(readerSource), 'offline reader contains no eval');
  assert(!/new Function\s*\(/.test(readerSource), 'offline reader contains no Function constructor');

  const offline = await context.newPage();
  await offline.goto(pathToFileURL(readerPath).href, { waitUntil: 'load' });
  await offline.waitForSelector('.behavior-panel');
  const offlineRule = offline.locator('.behavior-rule').first();
  const offlineText = await offlineRule.textContent();
  assert(/The gate opens\./.test(offlineText) && /The gate stays shut\./.test(offlineText), 'offline reader shows both paths');
  const offlineFlag = offline.locator('.flag-toggle input').first();
  await offlineFlag.check();
  assert(await offlineRule.locator('.behavior-branch[data-branch="true"]').getAttribute('data-active') === 'true', 'offline true branch is active');
  await offlineFlag.uncheck();
  assert(await offlineRule.locator('.behavior-branch[data-branch="false"]').getAttribute('data-active') === 'true', 'offline false branch is active');
  const targetId = await offline.evaluate(() => {
    const story = JSON.parse(document.getElementById('payload').textContent);
    return story.behaviorRules[0].ifTrue.target;
  });
  await offlineFlag.check();
  await offlineRule.locator('.behavior-branch[data-branch="true"] button').click();
  await offline.waitForFunction(id => {
    const el = document.getElementById('panel-' + id);
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.top >= -4 && rect.top < 160;
  }, targetId);
  await offline.close();
  console.log('PASS 2/3 Editorial boolean behavior (preview + offline runtime)');

  // ---------------------------------------------------------------------
  // 3. Portable archive: fresh-context reopen, then atomic corruption.
  // ---------------------------------------------------------------------
  await change(page.locator('#storyTitle'), 'QA Archive Story');
  const archiveDownload = await Promise.all([
    page.waitForEvent('download'),
    page.click('#exportBagBtn')
  ]).then(events => events[0]);
  const archivePath = tmp('panelmancer-portable.tar');
  await archiveDownload.saveAs(archivePath);
  assert(fs.statSync(archivePath).size > 1536, 'archive is a non-trivial USTAR file');

  const freshContext = await browser.newContext({ acceptDownloads: true });
  const fresh = await freshContext.newPage();
  fresh.setDefaultTimeout(TIMEOUT);
  fresh.on('dialog', async dialog => { await dialog.accept(); });
  await openApp(fresh);
  const storageBeforePreview = await fresh.evaluate(() => ({
    live: localStorage.getItem('kiroween.panelmancer.v2'),
    recovery: localStorage.getItem('kiroween.panelmancer.recovery.v1')
  }));

  // Preview, then Cancel: no live or recovery change.
  await fresh.setInputFiles('#archiveFile', archivePath);
  await fresh.waitForSelector('#archivePreview[open]');
  const archivePreviewText = await fresh.locator('#archivePreview').textContent();
  assert(/QA Archive Story/.test(archivePreviewText), 'preview shows the real archived title');
  assert(/Passages:\s*\d+/.test(archivePreviewText), 'preview shows the real passage count');
  assert(/Payload files:\s*\d+/.test(archivePreviewText), 'preview shows the payload count');
  assert(/Inert original source:\s*included/.test(archivePreviewText), 'preview says the inert original is included');
  await fresh.click('#archiveCancelBtn');
  await fresh.waitForFunction(() => !document.getElementById('archivePreview').open);
  assert(JSON.stringify(await fresh.evaluate(() => ({
    live: localStorage.getItem('kiroween.panelmancer.v2'),
    recovery: localStorage.getItem('kiroween.panelmancer.recovery.v1')
  }))) === JSON.stringify(storageBeforePreview), 'Cancel leaves live and recovery untouched');

  // Preview, then Escape: same guarantee.
  await fresh.setInputFiles('#archiveFile', archivePath);
  await fresh.waitForSelector('#archivePreview[open]');
  await fresh.keyboard.press('Escape');
  await fresh.waitForFunction(() => !document.getElementById('archivePreview').open);
  assert(JSON.stringify(await fresh.evaluate(() => ({
    live: localStorage.getItem('kiroween.panelmancer.v2'),
    recovery: localStorage.getItem('kiroween.panelmancer.recovery.v1')
  }))) === JSON.stringify(storageBeforePreview), 'Escape leaves live and recovery untouched');

  // Preview, then explicit Open archive.
  await fresh.setInputFiles('#archiveFile', archivePath);
  await fresh.waitForSelector('#archivePreview[open]');
  await fresh.click('#archiveOpenBtn');
  const reopenedToast = await toast(fresh, 'Portable archive reopened');
  assert(/inert original source reattached/.test(reopenedToast), 'fresh session reattaches the inert original source');
  assert(await fresh.locator('#storyTitle').inputValue() === 'QA Archive Story', 'fresh session restores the archived title');
  const freshCount = await fresh.locator('#panelCount').textContent();
  assert(Number(freshCount) > 0, 'fresh session restores panels');
  await fresh.click('#proofBtn');
  await fresh.waitForSelector('.proof-summary');
  assert(/Source links:\s*5/.test(await fresh.locator('.proof-summary').textContent()), 'archive preserves the source graph snapshot');
  await fresh.click('#proofCloseBtn');

  // Two valid archives selected back-to-back: the latest selection must win.
  await page.fill('#storyTitle', 'Second Archive Story');
  const secondDownload = await Promise.all([
    page.waitForEvent('download'),
    page.click('#exportBagBtn')
  ]).then(events => events[0]);
  const secondArchivePath = tmp('panelmancer-portable-second.tar');
  await secondDownload.saveAs(secondArchivePath);

  await fresh.setInputFiles('#archiveFile', archivePath);
  await fresh.waitForSelector('#archivePreview[open]');
  await fresh.setInputFiles('#archiveFile', secondArchivePath);
  await fresh.waitForFunction(() => document.getElementById('archivePreviewSummary').textContent === 'Second Archive Story');
  assert(await fresh.locator('#archiveOpenBtn').isEnabled(), 'latest selection enables Open');
  await fresh.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await fresh.click('#archiveOpenBtn');
  await toast(fresh, 'Portable archive reopened');
  assert(await fresh.locator('#storyTitle').inputValue() === 'Second Archive Story', 'latest archive selection is the one applied');

  const titleBeforeCorrupt = await fresh.locator('#storyTitle').inputValue();
  const corruptedPath = tmp('panelmancer-corrupt.tar');
  const corrupted = fs.readFileSync(archivePath);
  corrupted[Math.floor(corrupted.length / 2)] ^= 1;
  fs.writeFileSync(corruptedPath, corrupted);
  await fresh.setInputFiles('#archiveFile', corruptedPath);
  const failureToast = await toast(fresh, 'Archive import failed');
  assert(/unchanged/i.test(failureToast), 'failure message promises atomic state');
  assert(await fresh.locator('#archivePreview').getAttribute('open') === null, 'invalid archive does not open a preview');
  assert(await fresh.locator('#storyTitle').inputValue() === titleBeforeCorrupt, 'corrupt archive leaves title untouched');
  assert(await fresh.locator('#panelCount').textContent() === freshCount, 'corrupt archive leaves panels untouched');
  console.log('PASS 3/3 Portable archive (preview/cancel/escape/confirm + atomic corruption rejection)');

  await freshContext.close();
  await context.close();
  await browser.close();
  console.log('ALL BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('BROWSER ACCEPTANCE FAILED:', error && error.stack || error);
  process.exit(1);
});