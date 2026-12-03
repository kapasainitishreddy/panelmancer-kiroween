/*
 * First-run sample choice acceptance at 390x844, keyboard only for the
 * primary actions.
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
const WIDTH = 390, HEIGHT = 844;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function inFirstScreen(locator, label) {
  assert(await locator.isVisible(), label + ' is visible');
  const box = await locator.boundingBox();
  assert(box && box.y >= 0 && box.y + box.height <= HEIGHT && box.x >= 0 && box.x + box.width <= WIDTH, label + ' fits the first 390x844 screen');
}

const liveProject = page => page.evaluate(() => JSON.parse(localStorage.getItem('kiroween.panelmancer.v2') || 'null'));

async function run() {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT } });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  const prompts = [];
  page.on('dialog', async dialog => { prompts.push(dialog.message()); await dialog.accept(); });

  await page.goto(BASE + '/panelmancer/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');

  // Two-item sample choice is prominent and fits without horizontal scroll.
  await page.waitForSelector('#firstRunSamples');
  assert(/Start with a sample/.test(await page.locator('#firstRunHeading').textContent()), 'sample choice has a heading');
  await inFirstScreen(page.locator('#firstRunRestore'), 'Dead Soul sample button');
  await inFirstScreen(page.locator('#firstRunAriadne'), 'Ariadne sample button');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal overflow at 390px');
  assert(await page.locator('#proofBtn').isHidden(), 'Restoration proof is hidden before a legacy source exists');

  // Dead Soul: keyboard start, existing consent prompt, focus on the proof step.
  await page.locator('#firstRunRestore').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#restorationSummary[open]');
  assert(prompts.some(text => /static adaptation/.test(text)), 'Dead Soul uses the existing static-copy consent prompt');
  const deadStats = await page.locator('#restorationStats').textContent();
  assert(/17\s*of 17 passages/.test(deadStats) && /20\s*of 20 supported links/.test(deadStats), 'Dead Soul restores 17/17 passages and 20/20 links');
  assert(await page.locator('#restorationRouteBtn').isHidden(), 'no missing-passage step for a complete restoration');
  await page.waitForFunction(() => document.activeElement?.id === 'restorationProofBtn');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#proofDialog[open]');
  await page.waitForFunction(() => document.activeElement?.id === 'proofCloseBtn');
  const proofSummary = await page.locator('.proof-summary').textContent();
  assert(/Preserved:\s*17/.test(proofSummary) && /Source links:\s*20/.test(proofSummary), 'proof shows 17 preserved passages and 20 source links');
  assert(/Creative Commons Attribution 3\.0 Unported/.test(await page.locator('.proof-attribution').textContent()), 'proof keeps the curated credit and license');
  assert(await page.locator('#proofDialog .rehearsal').isVisible(), 'Route Rehearsal is available');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.getElementById('proofDialog').open);

  // Ariadne: keyboard start, explicit consent, focus on the missing passage.
  await page.evaluate(() => window.scrollTo(0, 0));
  await inFirstScreen(page.locator('#firstRunAriadne'), 'Ariadne sample button after scroll reset');
  await page.locator('#firstRunAriadne').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#restorationSummary[open]');
  assert(prompts.some(text => /Ariadne’s Missing Thread/.test(text) && /recovery slot/.test(text)), 'Ariadne asks before replacing and names the recovery slot');
  const ariadneStats = await page.locator('#restorationStats').textContent();
  assert(/6\s*of 6 passages/.test(ariadneStats) && /4\s*of 4 supported links/.test(ariadneStats), 'Ariadne restores 6/6 passages and 4/4 supported links');
  assert(/1\s*Source gaps/.test(ariadneStats) && /Needs repair/.test(ariadneStats), 'one source gap is reported separately');
  const recoveryTitle = await page.evaluate(() => JSON.parse(localStorage.getItem('kiroween.panelmancer.recovery.v1')).project.title);
  assert(recoveryTitle === 'Dead Soul', 'previous project is kept in the recovery slot');
  await page.waitForFunction(() => document.activeElement?.id === 'restorationRouteBtn');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.getElementById('restorationSummary').open);
  await page.waitForFunction(() => document.activeElement?.closest('#storyMapIssues') && document.activeElement.textContent === 'Open passage');
  assert(/Follow the loose thread/.test(await page.locator('#storyMapIssues').textContent()), 'focus lands on the missing route');

  // No automatic repair: the live project still points at missing Margin.
  const before = await liveProject(page);
  const stacks = before.panels.find(panel => panel.title === 'Stacks');
  assert(stacks.links[0].target === 'missing:Margin' && !stacks.links[0].repair, 'first-run flow does not repair automatically');

  // The user repairs it with the existing control, then both endings compare.
  await page.keyboard.press('Enter');
  const repairSelect = page.locator('select[aria-label="Repair target for Follow the loose thread"]');
  await repairSelect.waitFor();
  await repairSelect.selectOption({ label: 'Index' });
  await page.click('button:has-text("Repair link")');
  const after = await liveProject(page);
  const repaired = after.panels.find(panel => panel.title === 'Stacks').links[0];
  assert(repaired.repair?.from === 'missing:Margin', 'repair keeps the original missing destination');
  await page.selectOption('#endingA', { label: 'Dawn' });
  await page.selectOption('#endingB', { label: 'Roof' });
  await page.click('#compareEndings');
  assert(/Last shared passage: Start/.test(await page.locator('#endingRouteResult').textContent()), 'both endings compare after the user repair');
  console.log('PASS first-run samples: 390px fit, keyboard start, consent, focus handoff, no auto repair');

  await context.close();
  await browser.close();
  console.log('ALL FIRST-RUN BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('FIRST-RUN BROWSER FAILED:', error && error.stack || error);
  process.exit(1);
});