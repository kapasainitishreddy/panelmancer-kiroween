/*
 * Reader postcard round-trip acceptance.
 *
 * Prerequisites and server are the same as the other local acceptance scripts:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   npm start
 *
 * Invocation from the repository root:
 *   PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-postcard.browser.cjs
 *
 * Optional: PANELMANCER_BROWSER_HEADLESS=0, PANELMANCER_BROWSER_TIMEOUT=30000.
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

const storageSnapshot = page => page.evaluate(() => ({
  live: localStorage.getItem('kiroween.panelmancer.v2'),
  recovery: localStorage.getItem('kiroween.panelmancer.recovery.v1')
}));

async function run() {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('dialog', async dialog => { await dialog.accept(); });
  await page.goto(BASE + '/panelmancer/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');

  const readerDownload = await Promise.all([
    page.waitForEvent('download'),
    page.click('#exportHtmlBtn')
  ]).then(events => events[0]);
  const readerPath = tmp('panelmancer-postcard-reader.html');
  await readerDownload.saveAs(readerPath);

  const reader = await context.newPage();
  const externalRequests = [];
  let downloads = 0;
  reader.on('request', request => { if (/^https?:/i.test(request.url())) externalRequests.push(request.url()); });
  reader.on('download', () => { downloads++; });
  await reader.goto(pathToFileURL(readerPath).href, { waitUntil: 'load' });
  await reader.waitForSelector('.postcard-open');
  await reader.waitForTimeout(300);
  assert(downloads === 0, 'reader does not auto-download anything');

  await reader.click('.postcard-open');
  await reader.waitForSelector('#postcardDialog[open]');
  assert(/The signal returned\./.test(await reader.locator('#postcardPassage').textContent()), 'note is attached to the selected passage');
  await reader.fill('#postcardNote', 'The signal felt personal.');
  const cardDownload = await Promise.all([
    reader.waitForEvent('download'),
    reader.click('#postcardDownload')
  ]).then(events => events[0]);
  const cardPath = tmp('panelmancer-reader-postcard.json');
  await cardDownload.saveAs(cardPath);
  const card = JSON.parse(fs.readFileSync(cardPath, 'utf8'));
  const embeddedKey = await reader.evaluate(() => JSON.parse(document.getElementById('payload').textContent).postcardKey);
  assert(card.schema === 'panelmancer-reader-postcard-v1', 'postcard schema is present');
  assert(card.fingerprint === embeddedKey, 'postcard uses the embedded edition fingerprint');
  assert(card.passageId === 'p1', 'postcard is attached to the exact passage id');
  assert(card.note === 'The signal felt personal.', 'postcard carries the private note');
  assert(downloads === 1, 'only the deliberate download occurred');
  assert(externalRequests.length === 0, 'reader makes no external requests');
  const readerStorage = await reader.evaluate(() => { try { return localStorage.length; } catch { return 0; } });
  assert(readerStorage === 0, 'reader does not save feedback in browser storage');
  await reader.close();

  await page.click('#mapBtn');
  await page.waitForSelector('#storyMap:not([hidden])');
  await page.click('#postcardReview summary');
  const beforeImport = await storageSnapshot(page);
  await page.setInputFiles('#postcardFile', cardPath);
  await page.waitForFunction(() => document.getElementById('postcardStatus').textContent.includes('matched this edition'));
  const review = await page.locator('#postcardResult').textContent();
  assert(/The signal returned\./.test(review), 'review shows the exact live passage title');
  assert(/The signal felt personal\./.test(review), 'review shows the note as text');
  await page.click('#postcardResult button:has-text("Open passage")');
  await page.waitForFunction(() => document.getElementById('panelTitle').value === 'The signal returned.');
  const afterImport = await storageSnapshot(page);
  assert(JSON.stringify(afterImport) === JSON.stringify(beforeImport), 'review and jump do not write draft or recovery storage');

  // Change the edition after a match, then use the already displayed jump.
  await page.click('.panel-item[data-select="p2"]');
  await page.waitForFunction(() => document.getElementById('panelTitle').value === 'A door that remembers.');
  await page.fill('#storyTitle', 'Edited edition');
  const beforeStaleClick = await storageSnapshot(page);
  await page.click('#postcardResult button:has-text("Open passage")');
  await page.waitForFunction(() => document.getElementById('postcardStatus').textContent.includes('Stale edition'));
  assert(await page.locator('#postcardResult').textContent() === '', 'stale jump clears the old note and button');
  assert(await page.locator('#panelTitle').inputValue() === 'A door that remembers.', 'stale jump does not change the current selection');
  const afterStaleClick = await storageSnapshot(page);
  assert(JSON.stringify(afterStaleClick) === JSON.stringify(beforeStaleClick), 'stale jump does not write storage');

  await page.fill('#storyTitle', 'Edited edition');
  const beforeStale = await storageSnapshot(page);
  await page.setInputFiles('#postcardFile', cardPath);
  await page.waitForFunction(() => document.getElementById('postcardStatus').textContent.includes('Stale edition'));
  assert(await page.locator('#postcardResult').textContent() === '', 'stale edition shows no passage or note');
  const afterStale = await storageSnapshot(page);
  assert(JSON.stringify(afterStale) === JSON.stringify(beforeStale), 'stale postcard does not write storage');

  const malformedPath = tmp('panelmancer-malformed-postcard.json');
  fs.writeFileSync(malformedPath, '{not json');
  await page.setInputFiles('#postcardFile', malformedPath);
  await page.waitForFunction(() => document.getElementById('postcardStatus').textContent.includes('Malformed postcard'));
  assert(await page.locator('#postcardResult').textContent() === '', 'malformed file shows no passage or note');
  console.log('PASS reader postcard: private note, download, match/jump, stale and malformed errors, no storage writes');

  await context.close();
  await browser.close();
  console.log('ALL POSTCARD BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('POSTCARD BROWSER FAILED:', error && error.stack || error);
  process.exit(1);
});