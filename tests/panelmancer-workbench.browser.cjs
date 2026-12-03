/*
 * Restoration workbench acceptance: the Inspect -> Repair -> Verify loop.
 *
 * Prerequisites and server are the same as the other local acceptance scripts:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   npm start
 *
 * Invocation from the repository root:
 *   PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-workbench.browser.cjs
 *
 * Optional: PANELMANCER_BROWSER_HEADLESS=0, PANELMANCER_BROWSER_TIMEOUT=30000.
 * Covers 390x844 and desktop, keyboard focus, no write before Apply,
 * apply/undo with the original source preserved, audit + Twee export + reload,
 * stale selections, the no-provenance empty state and the historical sample.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const BASE = (process.env.PANELMANCER_BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const TIMEOUT = Number(process.env.PANELMANCER_BROWSER_TIMEOUT || 30000);
const HEADLESS = process.env.PANELMANCER_BROWSER_HEADLESS !== '0';
const WIDTH = 390, HEIGHT = 844;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
const liveProject = page => page.evaluate(() => JSON.parse(localStorage.getItem('kiroween.panelmancer.v2') || 'null'));
const storedBytes = page => page.evaluate(() => localStorage.getItem('kiroween.panelmancer.v2'));
const stacksLink = project => project.panels.find(panel => panel.title === 'Stacks').links[0];

async function closeSummary(page) {
  if (await page.locator('#restorationSummary').getAttribute('open') !== null) {
    await page.click('#restorationCloseBtn');
  }
  await page.waitForFunction(() => !document.getElementById('restorationSummary').open);
}

async function openRepair(page) {
  await page.locator('[data-workbench-repair]').first().focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#workbenchRepairForm');
  await page.waitForFunction(() => document.activeElement?.id === 'workbenchRepairTarget');
}

async function applyRepair(page, label) {
  await openRepair(page);
  await page.selectOption('#workbenchRepairTarget', { label });
  await page.locator('#workbenchApplyBtn').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'workbenchVerifyStatus');
}

async function downloadTo(page, selector, name) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click(selector)
  ]);
  const file = path.join(os.tmpdir(), name);
  await download.saveAs(file);
  return { name: download.suggestedFilename(), text: fs.readFileSync(file, 'utf8') };
}

async function run() {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    acceptDownloads: true
  });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('dialog', async dialog => { await dialog.accept(); });

  // No provenance: a clear empty state, not a fake repair workflow.
  await page.goto(BASE + '/panelmancer/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');
  assert(await page.locator('#workbenchStatus').textContent() === 'No source', 'default project has no imported source');
  assert(/No imported source is attached/.test(await page.locator('#workbenchBody').textContent()), 'empty state explains how to start');
  assert(await page.locator('[data-workbench-repair]').count() === 0, 'no fake repair rows');
  assert(await page.locator('#panelTitle').isVisible(), 'the full editor remains available');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal overflow at 390px');
  console.log('PASS workbench empty state: no provenance, no repair rows, editor intact');

  // Ariadne: inspect the source gap, preview without writing, apply, verify.
  await page.click('#twineAriadne');
  await page.waitForSelector('#restorationSummary[open]');
  await closeSummary(page);
  assert(await page.locator('#workbenchStatus').textContent() === '1 source gap', 'one source gap is computed');
  const steps = await page.locator('#workbenchSteps').textContent();
  assert(/Inspect/.test(steps) && /Repair/.test(steps) && /Verify/.test(steps), 'three-step progression is shown');
  const repairRow = await page.locator('.workbench-repair-row').textContent();
  assert(/Stacks/.test(repairRow) && /Follow the loose thread/.test(repairRow) && /Margin/.test(repairRow), 'row names passage, choice and original destination');
  const beforeSelect = await storedBytes(page);
  await openRepair(page);
  const focusState = await page.evaluate(() => {
    const el = document.activeElement;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return { id: el.id, focusVisible: el.matches(':focus-visible'), outline: style.outlineWidth, width: box.width, height: box.height };
  });
  assert(focusState.id === 'workbenchRepairTarget' && focusState.focusVisible && focusState.outline === '3px', 'keyboard focus moves to the native select with a visible outline');
  assert(focusState.width >= 24 && focusState.height >= 24, 'repair control meets the WCAG 2.2 target-size minimum');
  const form = await page.locator('#workbenchRepairForm').textContent();
  assert(/From passage/.test(form) && /Original destination/.test(form) && /Replacement destination/.test(form), 'form labels source, original and replacement');
  assert(/Before:/.test(form) && /After:/.test(form), 'before/after preview is explicitly labeled');
  await page.selectOption('#workbenchRepairTarget', { label: 'Index' });
  assert(/Follow the loose thread → Index/.test(await page.locator('#workbenchAfter').textContent()), 'after preview follows the selected destination');
  assert(await storedBytes(page) === beforeSelect, 'choosing a replacement does not write the project before Apply');
  assert(stacksLink(await liveProject(page)).target === 'missing:Margin', 'in-memory source gap is unchanged before Apply');

  await page.locator('#workbenchApplyBtn').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'workbenchVerifyStatus');
  const applied = await liveProject(page);
  assert(stacksLink(applied).target !== 'missing:Margin', 'Apply repairs the live target');
  assert(stacksLink(applied).repair?.from === 'missing:Margin', 'Apply keeps original provenance on the link');
  const verifyStatus = await page.locator('#workbenchVerifyStatus').textContent();
  assert(/0 broken links/.test(verifyStatus) && /0 unreachable/.test(verifyStatus), 'reachability is recomputed immediately');
  const verifyFacts = await page.locator('.workbench-verify-facts').textContent();
  assert(/1 repaired/.test(verifyFacts) && /matches the edited graph/.test(verifyFacts), 'audit and Twee round-trip update after Apply');
  assert(/Index, Roof/.test(verifyFacts), 'newly reachable passages are named');
  assert(/Before:/.test(await page.locator('.workbench-repair-row').textContent()) && /After:/.test(await page.locator('.workbench-repair-row').textContent()), 'repaired row shows before/after');

  // Open the resulting passage and confirm the original source is untouched.
  await page.locator('.workbench-repair-row [data-workbench-open]').click();
  assert(await page.locator('#panelTitle').inputValue() === 'Stacks', 'Open passage selects the repaired passage');
  assert(await page.locator('#sourceView').getAttribute('open') !== null, 'source view opens for provenance');
  assert(/\[\[Follow the loose thread->Margin\]\]/.test(await page.locator('#sourceViewBody').textContent()), 'original source still records Margin');

  // Existing undo restores the exact prior project.
  const undo = page.locator('.ux-toast button', { hasText: 'Undo' });
  await undo.waitFor();
  await undo.click();
  await page.waitForFunction(() => {
    const project = JSON.parse(localStorage.getItem('kiroween.panelmancer.v2') || 'null');
    const link = project?.panels.find(panel => panel.title === 'Stacks')?.links[0];
    return link?.target === 'missing:Margin' && !link.repair;
  });
  assert(await page.locator('#workbenchStatus').textContent() === '1 source gap', 'undo recomputes the workbench status');
  console.log('PASS workbench at 390px: keyboard repair, no write before Apply, verify, provenance, undo');

  // Reapply, then verify through real downloads and a reload.
  await applyRepair(page, 'Index');
  const audit = await downloadTo(page, '#workbenchDownloadAudit', 'panelmancer-workbench-audit.csv');
  assert(audit.name === 'panelmancer-release-audit-ariadne-s-missing-thread.csv', 'audit filename names the story: ' + audit.name);
  const repairedRow = audit.text.split(/\r?\n/).find(row => row.includes(',choice,repaired,'));
  assert(repairedRow && repairedRow.includes(',missing:Margin,Index,Index,match,newly-reachable,verified-static,Margin,'), 'CSV keeps original, repaired and round-trip targets: ' + repairedRow);
  const twee = await downloadTo(page, '#workbenchExportTwee', 'panelmancer-workbench.twee');
  assert(/\[\[Follow the loose thread->Index\]\]/.test(twee.text), 'Twee source export carries the repaired route');
  assert(/missing "Margin" -> "Index"/.test(twee.text), 'Twee notes preserve the reviewer repair provenance');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');
  assert(stacksLink(await liveProject(page)).repair?.from === 'missing:Margin', 'repair persists across reload');
  assert(/Run Verify/.test(await page.locator('#workbenchVerifyStatus').textContent()), 'a reload asks for a fresh verification');
  await page.click('#workbenchVerifyBtn');
  await page.waitForFunction(() => document.activeElement?.id === 'workbenchVerifyStatus');
  assert(/0 broken links/.test(await page.locator('#workbenchVerifyStatus').textContent()), 'reloaded project verifies');

  // Re-import the exported source: the route is real in the resulting passage.
  await page.setInputFiles('#tweeFile', path.join(os.tmpdir(), 'panelmancer-workbench.twee'));
  await page.waitForFunction(() => document.getElementById('storyTitle').value === 'Ariadne’s Missing Thread');
  const reimported = await liveProject(page);
  const reimportedStacks = reimported.panels.find(panel => panel.title === 'Stacks');
  const destination = reimported.panels.find(panel => panel.id === reimportedStacks.links[0].target);
  assert(destination?.title === 'Index', 'exported/re-imported passage opens the repaired Index route');
  const reach = await page.evaluate(async () => {
    const { auditProject } = await import('./model.js');
    const project = JSON.parse(localStorage.getItem('kiroween.panelmancer.v2'));
    const report = auditProject(project);
    return { broken: report.broken.length, unreachable: report.unreachable.length };
  });
  assert(reach.broken === 0 && reach.unreachable === 0, 're-imported graph has full reachability');
  console.log('PASS workbench export/reload: audit CSV, Twee source, persisted repair and re-import reachability');

  // Invalid and stale selections: field-level error, no silent apply.
  await page.click('#twineAriadne');
  await page.waitForSelector('#restorationSummary[open]');
  await closeSummary(page);
  await openRepair(page);
  await page.locator('#workbenchApplyBtn').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#workbenchRepairError');
  assert(/Choose a replacement destination/.test(await page.locator('#workbenchRepairError').textContent()), 'empty selection shows a field error');
  assert(await page.locator('#workbenchRepairTarget').getAttribute('aria-invalid') === 'true', 'invalid select is programmatically marked');
  assert(stacksLink(await liveProject(page)).target === 'missing:Margin', 'invalid Apply does not mutate');
  await page.selectOption('#workbenchRepairTarget', { label: 'Index' });
  await page.locator('.panel-item', { hasText: 'Index' }).click();
  await page.click('#deleteBtn');
  await page.waitForSelector('#workbenchRepairError');
  assert(/no longer in the imported story/.test(await page.locator('#workbenchRepairError').textContent()), 'deleted destination resets the stale selection with a field message');
  assert(await page.locator('#workbenchRepairTarget').inputValue() === '', 'stale selection resets to the placeholder');
  await page.selectOption('#workbenchRepairTarget', { label: 'Roof' });
  await page.click('#workbenchApplyBtn');
  await page.waitForFunction(() => document.activeElement?.id === 'workbenchVerifyStatus');
  const staleApplied = await liveProject(page);
  assert(staleApplied.panels.find(panel => panel.id === stacksLink(staleApplied).target)?.title === 'Roof', 'a fresh valid selection can be applied after the reset');
  console.log('PASS workbench validation: empty and stale selections are explicit, then recover');

  // Desktop: the existing historical sample keeps attribution, scope and controls.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.click('#twineHistorical');
  await page.waitForSelector('#restorationSummary[open]');
  await closeSummary(page);
  assert(/20/.test(await page.locator('#workbenchSteps').textContent()), 'Dead Soul inspect counts literal links');
  const scope = await page.locator('.workbench-scope').textContent();
  assert(/Start/.test(scope) && /gone/.test(scope) && /You fail\./.test(scope) && /sleep will not come/.test(scope), 'macro scope rows are named in inspect');
  assert(/not executed/.test(scope), 'macro limitation is explicit');
  assert(/No unresolved imported literal links/.test(await page.locator('#workbenchBody').textContent()), 'complete state replaces an empty repair list');
  assert(/Creative Commons Attribution 3\.0 Unported/.test(await page.locator('#sourceNotes').inputValue()), 'historical attribution is preserved');
  for (const id of ['twineHistorical', 'twineAriadne', 'exportHtmlBtn', 'proofBtn', 'twineFile', 'tweeFile']) {
    assert(await page.locator('#' + id).count() === 1, id + ' remains present');
  }
  await page.click('#workbenchPrimaryBtn');
  await page.waitForFunction(() => document.activeElement?.id === 'workbenchVerifyStatus');
  const deadVerify = await page.locator('#workbenchVerifyStatus').textContent();
  assert(/17 passages/.test(deadVerify) && /0 broken links/.test(deadVerify) && /0 unreachable/.test(deadVerify), 'Dead Soul reachability verifies');
  const deadFacts = await page.locator('.workbench-verify-facts').textContent();
  assert(/20 preserved/.test(deadFacts) && /matches the edited graph/.test(deadFacts), 'Dead Soul audit verifies 20 literals and round-trip');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal overflow at desktop');
  console.log('PASS workbench desktop: historical attribution, macro scope, complete state, verification');

  await context.close();
  await browser.close();
  console.log('ALL RESTORATION WORKBENCH BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('RESTORATION WORKBENCH BROWSER FAILED:', error && error.stack || error);
  process.exit(1);
});