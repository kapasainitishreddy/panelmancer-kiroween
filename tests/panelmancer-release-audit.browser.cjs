/*
 * Preservation release audit local-browser acceptance.
 *
 * Prerequisites and server are the same as the other local acceptance scripts:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   npm start
 *
 * Invocation from the repository root:
 *   PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-release-audit.browser.cjs
 *
 * Optional: PANELMANCER_BROWSER_HEADLESS=0, PANELMANCER_BROWSER_TIMEOUT=30000.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const BASE = (process.env.PANELMANCER_BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const TIMEOUT = Number(process.env.PANELMANCER_BROWSER_TIMEOUT || 30000);
const HEADLESS = process.env.PANELMANCER_BROWSER_HEADLESS !== '0';
const HEADER = 'row,kind,status,passage,choice,occurrence,source_target,current_target,roundtrip_target,roundtrip,reachability,evidence,repaired_from,note,story,source_format,source_sha256,edition_fingerprint,schema';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function closeSummary(page) {
  if (await page.locator('#restorationSummary').getAttribute('open') !== null) {
    await page.click('#restorationCloseBtn');
  }
  await page.waitForFunction(() => !document.getElementById('restorationSummary').open);
}

async function openAudit(page) {
  await page.click('#proofBtn');
  await page.waitForSelector('#proofDialog[open]');
  await page.waitForSelector('#releaseAuditCounts');
  return page.locator('#releaseAuditCounts').textContent();
}

async function stored(page) {
  return page.evaluate(() => localStorage.getItem('kiroween.panelmancer.v2'));
}

async function downloadCsv(page, name) {
  const download = await Promise.all([
    page.waitForEvent('download'),
    page.click('#releaseAuditDownload')
  ]).then(events => events[0]);
  const file = path.join(os.tmpdir(), name);
  await download.saveAs(file);
  return { name: download.suggestedFilename(), text: fs.readFileSync(file, 'utf8') };
}

// Windows-safe: tolerate either line ending when reading rows, but assert the
// exporter itself wrote CRLF records.
const lines = text => text.split(/\r?\n/).filter(Boolean);

async function run() {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('dialog', async dialog => { await dialog.accept(); });
  await page.goto(BASE + '/panelmancer/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');

  // Dead Soul: every literal link is verified and preserved; macros are scope.
  await page.click('#twineHistorical');
  await page.waitForSelector('#restorationSummary[open]');
  await closeSummary(page);
  const savedBefore = await stored(page);
  const deadCounts = await openAudit(page);
  assert(/Preserved: 20/.test(deadCounts), 'Dead Soul preserves 20 literal links: ' + deadCounts);
  assert(/Macro not executed: 4/.test(deadCounts), 'Dead Soul lists 4 macro passages as scope');
  assert(/Round-trip changes: 0/.test(deadCounts), 'Dead Soul round trip matches');
  const deadList = await page.locator('#releaseAuditList').textContent();
  assert(/Macro not executed/.test(deadList) && !/Broken|Source gap/.test(deadList), 'only scope rows are flagged');
  const dead = await downloadCsv(page, 'panelmancer-release-audit-dead-soul.csv');
  assert(dead.name === 'panelmancer-release-audit-dead-soul.csv', 'CSV filename names the story');
  assert(dead.text.includes('\r\n') && !/[^\r]\n/.test(dead.text), 'CSV records end in CRLF');
  const deadRows = lines(dead.text);
  assert(deadRows[0] === HEADER, 'CSV header is the fixed column list');
  assert(deadRows.length === 1 + 20 + 4 + deadRows.filter(row => /^\d+,passage,/.test(row)).length, 'one row per choice, scope and flagged passage');
  assert(deadRows.slice(1).every(row => /,[a-f0-9]{64},/.test(row) && row.endsWith(',panelmancer-release-audit-v1')), 'every row carries source SHA-256 and schema');
  assert(deadRows.filter(row => row.includes(',choice,preserved,') && row.includes(',verified-static,')).length === 20, '20 preserved verified-static rows');
  assert(await stored(page) === savedBefore, 'opening the audit and downloading CSV does not mutate the saved project');
  console.log('PASS Release audit: Dead Soul preserved literals, macro scope, CRLF CSV, no mutation');
  await page.click('#proofCloseBtn');

  // Ariadne: missing Margin is a source gap; repair to Index is reported as repaired.
  await page.click('#twineAriadne');
  await page.waitForSelector('#restorationSummary[open]');
  await closeSummary(page);
  const gapCounts = await openAudit(page);
  assert(/Preserved: 4/.test(gapCounts) && /Source gap: 1/.test(gapCounts), 'Ariadne: 4 preserved, 1 source gap: ' + gapCounts);
  assert(/Follow the loose thread.*Margin/.test(await page.locator('#releaseAuditList').textContent()), 'gap names the missing Margin');
  await page.click('#proofCloseBtn');

  await page.click('#showRouteIssues');
  await page.click('#storyMapIssues button');
  await page.locator('select[aria-label="Repair target for Follow the loose thread"]').selectOption({ label: 'Index' });
  await page.click('button:has-text("Repair link")');
  await page.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Link repaired'));
  const sourceView = await page.locator('#sourceViewBody').textContent();
  assert(/\[\[Follow the loose thread->Margin\]\]/.test(sourceView), 'original source still records the missing Margin');

  const repairedCounts = await openAudit(page);
  assert(/Repaired: 1/.test(repairedCounts), 'repair is counted: ' + repairedCounts);
  assert(/Newly reachable: 2/.test(repairedCounts), 'Index and Roof are newly reachable');
  assert(!/Source gap/.test(repairedCounts), 'no source gap remains in the edit');
  const repairedItem = page.locator('#releaseAuditList li[data-status="repaired"]');
  const repairedText = await repairedItem.textContent();
  assert(/Stacks/.test(repairedText) && /missing:Margin → Index/.test(repairedText), 'row shows source missing:Margin and current Index');
  assert(/repaired from missing “Margin”/.test(repairedText), 'row names the repaired source target');
  const reachable = await page.locator('#releaseAuditList li[data-status="newly-reachable"]').allTextContents();
  assert(reachable.some(text => /Index/.test(text)) && reachable.some(text => /Roof/.test(text)), 'Index and Roof listed as newly reachable');

  const ariadne = await downloadCsv(page, 'panelmancer-release-audit-ariadne.csv');
  const repairedRow = lines(ariadne.text).find(row => row.includes(',choice,repaired,'));
  assert(repairedRow && repairedRow.includes(',missing:Margin,Index,Index,match,newly-reachable,verified-static,Margin,'), 'CSV keeps source Margin, current and round-trip Index: ' + repairedRow);

  await repairedItem.locator('button:has-text("Rehearse")').click();
  await page.waitForSelector('.rehearsal-status');
  assert(/Follow the loose thread/.test(await page.locator('.rehearsal-choices').textContent()), 'Rehearse starts at Stacks with the flagged choice');
  await page.locator('#releaseAuditList li[data-status="repaired"] button:has-text("Open passage")').click();
  await page.waitForFunction(() => !document.getElementById('proofDialog').open);
  assert(await page.locator('#panelTitle').inputValue() === 'Stacks', 'Open passage selects Stacks in the editor');
  console.log('PASS Release audit: Ariadne source gap, repair to Index, new reachability, rehearse and jump');

  await context.close();
  await browser.close();
  console.log('ALL RELEASE AUDIT BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('RELEASE AUDIT BROWSER FAILED:', error && error.stack || error);
  process.exit(1);
});
