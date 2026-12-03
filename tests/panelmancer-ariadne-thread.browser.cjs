/*
 * Ariadne's Missing Thread local-browser acceptance.
 *
 * Prerequisites and server are the same as the other local acceptance scripts:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   npm start
 *
 * Invocation from the repository root:
 *   PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-ariadne-thread.browser.cjs
 *
 * Optional: PANELMANCER_BROWSER_HEADLESS=0, PANELMANCER_BROWSER_TIMEOUT=30000.
 */
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const os = require('node:os');

const BASE = (process.env.PANELMANCER_BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const TIMEOUT = Number(process.env.PANELMANCER_BROWSER_TIMEOUT || 30000);
const HEADLESS = process.env.PANELMANCER_BROWSER_HEADLESS !== '0';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function run() {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('dialog', async dialog => { await dialog.accept(); });
  await page.goto(BASE + '/panelmancer/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');

  await page.click('#twineAriadne');
  await page.waitForSelector('#restorationSummary[open]');
  const stats = await page.locator('#restorationStats').textContent();
  assert(/6\s*of 6 passages/.test(stats), 'six of six passages restored');
  assert(/4\s*of 4 supported links/.test(stats), 'four supported static links preserved, separate from the source gap');
  assert(/1\s*Source gaps/.test(stats), 'one source gap is reported separately');
  assert(/Needs repair/.test(stats), 'route status is needs repair before the fix');
  await page.click('#restorationCloseBtn');
  assert(await page.locator('#storyTitle').inputValue() === 'Ariadne’s Missing Thread', 'sample title is loaded');

  await page.click('#mapBtn');
  await page.waitForSelector('#storyMap:not([hidden])');
  await page.selectOption('#endingA', { label: 'Dawn' });
  await page.selectOption('#endingB', { label: 'Roof (unreachable)' });
  await page.click('#compareEndings');
  const before = await page.locator('#endingRouteResult').textContent();
  assert(/No explicit path from the opening to Roof/.test(before), 'second ending is unavailable before repair');

  await page.click('#showRouteIssues');
  await page.click('#storyMapIssues button');
  await page.locator('select[aria-label="Repair target for Follow the loose thread"]').selectOption({ label: 'Index' });
  await page.click('button:has-text("Repair link")');
  await page.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Link repaired'));

  await page.selectOption('#endingA', { label: 'Dawn' });
  await page.selectOption('#endingB', { label: 'Roof' });
  await page.click('#compareEndings');
  const after = await page.locator('#endingRouteResult').textContent();
  assert(/Last shared passage: Start/.test(after), 'split starts at Start');
  assert(/Check the returns desk/.test(after) && /Follow the thread into the stacks/.test(after), 'both fork labels are shown');
  assert(/Index/.test(after) && /Roof/.test(after), 'repaired route reaches the second ending');
  assert(/Follow the loose thread/.test(after), 'original route label is preserved');

  const sourceView = await page.locator('#sourceViewBody').textContent();
  assert(/\[\[Follow the loose thread->Margin\]\]/.test(sourceView), 'source view keeps the exact missing destination');

  const download = await Promise.all([
    page.waitForEvent('download'),
    page.click('#exportHtmlBtn')
  ]).then(events => events[0]);
  const readerPath = path.join(os.tmpdir(), 'panelmancer-ariadne-reader.html');
  await download.saveAs(readerPath);
  const reader = await context.newPage();
  await reader.goto(pathToFileURL(readerPath).href, { waitUntil: 'load' });
  await reader.waitForSelector('.postcard-open');
  assert(await reader.locator('#postcardDialog').count() === 1, 'offline reader can receive a postcard');
  await reader.click('.postcard-open');
  await reader.waitForSelector('#postcardDialog[open]');
  assert(/Start/.test(await reader.locator('#postcardPassage').textContent()), 'postcard dialog opens on a real passage');
  console.log('PASS Ariadne: broken route, repair to Index, ending comparison, postcard-capable offline reader');

  await context.close();
  await browser.close();
  console.log('ALL ARIADNE BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('ARIADNE BROWSER FAILED:', error && error.stack || error);
  process.exit(1);
});