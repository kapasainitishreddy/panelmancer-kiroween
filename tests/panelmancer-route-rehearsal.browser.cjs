/*
 * Route Rehearsal local-browser acceptance.
 *
 * Prerequisites and server are the same as panelmancer-workflows.browser.cjs:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   npm start
 *
 * Invocation from the repository root:
 *   PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-route-rehearsal.browser.cjs
 *
 * Optional: PANELMANCER_BROWSER_HEADLESS=0, PANELMANCER_BROWSER_TIMEOUT=30000.
 * Exit 0 means every rehearsal check passed. No cloud browser is used.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BASE = (process.env.PANELMANCER_BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const TIMEOUT = Number(process.env.PANELMANCER_BROWSER_TIMEOUT || 30000);
const HEADLESS = process.env.PANELMANCER_BROWSER_HEADLESS !== '0';
const tmp = name => path.join(os.tmpdir(), name);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function openApp(page) {
  await page.goto(BASE + '/panelmancer/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');
}

async function closeSummary(page) {
  if (await page.locator('#restorationSummary').getAttribute('open') !== null) {
    await page.click('#restorationCloseBtn');
  }
  await page.waitForFunction(() => !document.getElementById('restorationSummary').open);
}

async function openProof(page) {
  await page.click('#proofBtn');
  await page.waitForSelector('#proofDialog[open]');
  await page.waitForSelector('#proofDialog .rehearsal');
}

async function startRehearsal(page, passage) {
  await page.selectOption('#rehearsalStart', passage);
  await page.click('button:has-text("Start rehearsal")');
  await page.waitForSelector('.rehearsal-status');
}

async function run() {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('dialog', async dialog => { await dialog.accept(); });

  // Dead Soul: a supported route stays equivalent.
  await openApp(page);
  await page.click('#twineHistorical');
  await page.waitForSelector('#restorationSummary[open]');
  await closeSummary(page);
  await openProof(page);
  await startRehearsal(page, 'Start');
  await page.click('.rehearsal-choices button:has-text("Dead Souls")');
  await page.waitForSelector('.rehearsal-hop');
  const hop = await page.locator('.rehearsal-hop').first().textContent();
  assert(/preserved/.test(hop), 'Dead Soul hop is preserved');
  assert((hop.match(/Dead Souls/g) || []).length >= 3, 'source, edited and round-trip all show Dead Souls');
  assert(/First divergence/.test(await page.locator('.rehearsal').textContent()) === false, 'no divergence on the supported route');

  // Keyboard-operable step-back and reset.
  const back = page.locator('.rehearsal-controls button:has-text("Step back")');
  await back.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.rehearsal-hop'));
  await page.click('.rehearsal-choices button:has-text("Dead Souls")');
  await page.waitForSelector('.rehearsal-hop');
  const reset = page.locator('.rehearsal-controls button:has-text("Reset")');
  await reset.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.rehearsal-hop'));

  await page.click('.rehearsal-choices button:has-text("Dead Souls")');
  await page.waitForSelector('.rehearsal-hop');
  const deadSoulDownload = await Promise.all([
    page.waitForEvent('download'),
    page.click('.rehearsal-controls button:has-text("Download rehearsal")')
  ]).then(events => events[0]);
  const deadSoulPath = tmp('panelmancer-rehearsal-dead-soul.json');
  await deadSoulDownload.saveAs(deadSoulPath);
  const deadSoulReport = JSON.parse(fs.readFileSync(deadSoulPath, 'utf8'));
  assert(deadSoulReport.story === 'Dead Soul', 'download identifies the story');
  assert(deadSoulReport.hopCount === 1 && deadSoulReport.hops[0].status === 'preserved', 'download records the preserved hop');
  assert(deadSoulReport.sourceHashAvailable === true, 'hash availability is explicit');
  assert(/^[a-f0-9]{64}$/.test(deadSoulReport.sourceSha256), 'download identifies the source hash');
  await page.click('#proofCloseBtn');
  console.log('PASS Route Rehearsal: Dead Soul equivalent route, keyboard controls, download');

  // Practice: missing Margin, then a real repair to Harbor without erasing source.
  await page.click('#twinePractice');
  await page.waitForSelector('#restorationSummary[open]');
  await closeSummary(page);
  await openProof(page);
  await startRehearsal(page, 'Ledger');
  await page.click('.rehearsal-choices button:has-text("Follow the missing page")');
  await page.waitForSelector('.rehearsal-hop');
  const broken = await page.locator('.rehearsal-hop').first().textContent();
  assert(/unresolved/.test(broken), 'practice hop is unresolved');
  assert(/missing: Margin/.test(broken), 'source and edited hops point to missing Margin');
  assert(/route goes dark/.test(await page.locator('.rehearsal-message').textContent()), 'broken route is explained');
  await page.click('#proofCloseBtn');

  await page.click('#showRouteIssues');
  await page.click('#storyMapIssues button');
  await page.locator('select[aria-label="Repair target for Follow the missing page"]').selectOption({ label: 'Harbor' });
  await page.click('button:has-text("Repair link")');

  await openProof(page);
  await startRehearsal(page, 'Ledger');
  await page.click('.rehearsal-choices button:has-text("Follow the missing page")');
  await page.waitForSelector('.rehearsal-hop');
  const repairedHop = await page.locator('.rehearsal-hop').first().textContent();
  assert(/edited/.test(repairedHop), 'repair is an edited hop');
  assert(/missing: Margin/.test(repairedHop), 'original source hop remains visible');
  assert(/Harbor/.test(repairedHop), 'edited and round-trip hops redirect to Harbor');
  assert(/Repaired from missing "Margin"/.test(repairedHop), 'repair record names the original target');
  const divergence = await page.locator('.rehearsal-divergence').textContent();
  assert(/First divergence/.test(divergence), 'first divergence card is shown');
  assert(/source Follow the missing page → missing: Margin/.test(divergence), 'divergence names the exact source choice');
  assert(/edited Follow the missing page → Harbor/.test(divergence), 'divergence names the repaired edited choice');
  assert(/Twee round-trip Follow the missing page → Harbor/.test(divergence), 'divergence names the round-trip choice');

  const repairedDownload = await Promise.all([
    page.waitForEvent('download'),
    page.click('.rehearsal-controls button:has-text("Download rehearsal")')
  ]).then(events => events[0]);
  const repairedPath = tmp('panelmancer-rehearsal-repaired.json');
  await repairedDownload.saveAs(repairedPath);
  const repairedReport = JSON.parse(fs.readFileSync(repairedPath, 'utf8'));
  assert(repairedReport.firstDivergence.reason === 'repaired', 'download records the repair divergence');
  assert(repairedReport.hops[0].source.target === 'Margin', 'download keeps the source target');
  assert(repairedReport.hops[0].edited.target === 'Harbor', 'download records the repaired target');
  assert(repairedReport.hops[0].roundTrip.target === 'Harbor', 'download records the round-trip target');
  assert(/No imported macro, script or HTML was executed/.test(repairedReport.note), 'download states the inert boundary');
  console.log('PASS Route Rehearsal: missing Margin, exact divergence, repair to Harbor');

  await context.close();
  await browser.close();
  console.log('ALL ROUTE REHEARSAL BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('ROUTE REHEARSAL BROWSER FAILED:', error && error.stack || error);
  process.exit(1);
});