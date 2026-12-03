/*
 * Beta reset regression: repeated Restore demo must not destroy the recovery
 * slot, and a genuine edit must still be replaceable/recoverable.
 *
 * Prerequisites and server are the same as the other local acceptance scripts:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   npm start
 *
 * Invocation from the repository root:
 *   PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-beta-reset.browser.cjs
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

const storageSnapshot = page => page.evaluate(() => ({
  live: localStorage.getItem('kiroween.panelmancer.v2'),
  recovery: localStorage.getItem('kiroween.panelmancer.recovery.v1')
}));

async function run() {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('dialog', async dialog => { await dialog.accept(); });
  await page.goto(BASE + '/panelmancer/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');

  // Genuine edit, then the first Restore demo is a real replacement.
  await page.fill('#storyTitle', 'Edited Draft');
  await page.click('#resetBtn');
  await page.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Demo restored'));
  const closeUndo = page.locator('.ux-toast-close');
  if (await closeUndo.isVisible()) await closeUndo.click();

  // A second Restore demo on the unmodified demo must be a true no-op:
  // no disk write, no undo entry, and the recovery slot stays byte-identical.
  const before = await storageSnapshot(page);
  await page.click('#resetBtn');
  await page.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Already showing the demo'));
  const after = await storageSnapshot(page);
  assert(after.live === before.live, 'second reset leaves the live key byte-identical');
  assert(after.recovery === before.recovery, 'second reset leaves the recovery slot byte-identical');
  assert(await page.evaluate(() => {
    const toast = document.querySelector('.ux-toast');
    return !toast || toast.hidden;
  }), 'second reset creates no undo entry');

  // Reload: the edited draft is still the recoverable project.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');
  assert(await page.locator('#storyTitle').inputValue() === 'THE LAST BROADCAST', 'demo is live after reload');
  await page.click('#recoverBtn');
  await page.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Previous project recovered'));
  assert(await page.locator('#storyTitle').inputValue() === 'Edited Draft', 'reload + recover restores the edited draft');

  // A genuine edit still replaces and is recoverable.
  await page.fill('#storyTitle', 'Second Draft');
  await page.click('#resetBtn');
  await page.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Demo restored'));
  const recoveryTitle = await page.evaluate(() => JSON.parse(localStorage.getItem('kiroween.panelmancer.recovery.v1')).project.title);
  assert(recoveryTitle === 'Second Draft', 'a genuine edit is written to the recovery slot');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');
  await page.click('#recoverBtn');
  await page.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Previous project recovered'));
  assert(await page.locator('#storyTitle').inputValue() === 'Second Draft', 'the genuine edit is recoverable after reload');
  console.log('PASS beta reset: no-op repeat, reload recovery, genuine edit replacement');

  await context.close();
  await browser.close();
  console.log('ALL BETA RESET BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('BETA RESET BROWSER FAILED:', error && error.stack || error);
  process.exit(1);
});