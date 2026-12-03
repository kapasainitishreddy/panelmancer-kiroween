/*
 * First-run usability acceptance at 390x844.
 *
 * Prerequisites and server are the same as the other local acceptance scripts:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   npm start
 *
 * Invocation from the repository root:
 *   PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-first-run.browser.cjs
 *
 * Optional: PANELMANCER_BROWSER_HEADLESS=0, PANELMANCER_BROWSER_TIMEOUT=30000.
 */
const { chromium } = require('playwright');

const BASE = (process.env.PANELMANCER_BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const TIMEOUT = Number(process.env.PANELMANCER_BROWSER_TIMEOUT || 30000);
const HEADLESS = process.env.PANELMANCER_BROWSER_HEADLESS !== '0';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function run() {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('dialog', async dialog => { await dialog.accept(); });

  await page.goto(BASE + '/panelmancer/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');

  // The first-screen shortcut is visible and the proof is not offered for a
  // default project with no legacy source graph.
  const shortcut = page.locator('#firstRunRestore');
  assert(await shortcut.isVisible(), 'first-run restore shortcut is visible');
  const box = await shortcut.boundingBox();
  assert(box && box.y >= 0 && box.y + box.height <= 844, 'shortcut is inside the 390x844 first screen');
  assert(await page.locator('#proofBtn').isHidden(), 'Restoration proof is hidden without a legacy source');

  // Navigation/focus handoff must not replace the open project.
  await page.fill('#storyTitle', 'Keep Me');
  await shortcut.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'twineHistorical');
  assert(await page.locator('#storyTitle').inputValue() === 'Keep Me', 'shortcut leaves the in-memory project untouched');
  assert(await page.locator('#restorationSummary').getAttribute('open') === null, 'shortcut does not open the import summary');
  assert(await page.locator('#proofDialog').getAttribute('open') === null, 'shortcut does not open proof');
  assert(await page.evaluate(() => window.scrollY) > 0, 'shortcut moves to the existing credited sample control');

  // The explicit sample button remains the deliberate import, by keyboard.
  await page.keyboard.press('Enter');
  await page.waitForSelector('#restorationSummary[open]');
  const stats = await page.locator('#restorationStats').textContent();
  assert(/17/.test(stats) && /20/.test(stats), 'credited sample restores 17 passages and 20 links');
  assert(await page.locator('#proofBtn').isVisible(), 'proof becomes available after a supported import');

  // The summary hands off directly to proof and Route Rehearsal with focus.
  const proofButton = page.locator('#restorationProofBtn');
  assert(await proofButton.isVisible(), 'summary offers the proof handoff');
  await proofButton.focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#proofDialog[open]');
  await page.waitForFunction(() => !document.getElementById('restorationSummary').open);
  await page.waitForFunction(() => document.activeElement?.id === 'proofCloseBtn');
  assert(await page.locator('#proofDialog .rehearsal').isVisible(), 'Route Rehearsal is available in the opened proof');
  const proofSummary = await page.locator('.proof-summary').textContent();
  assert(/Preserved:\s*17/.test(proofSummary), 'proof shows 17 preserved passages');
  assert(/Source links:\s*20/.test(proofSummary), 'proof shows 20 source links');
  assert(await page.locator('.proof-passage').count() === 17, 'proof lists all 17 passages');
  console.log('PASS first-run shortcut, safe handoff, summary-to-proof focus, 17/20 proof');

  await context.close();
  await browser.close();
  console.log('ALL FIRST-RUN BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('FIRST-RUN BROWSER FAILED:', error && error.stack || error);
  process.exit(1);
});