/*
 * Ending route comparison acceptance at 390x844 with an original synthetic
 * two-ending Twee project.
 *
 * Prerequisites and server are the same as the other local acceptance scripts:
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *   npm start
 *
 * Invocation from the repository root:
 *   PANELMANCER_BASE_URL=http://127.0.0.1:8080 node tests/panelmancer-ending-routes.browser.cjs
 *
 * Optional: PANELMANCER_BROWSER_HEADLESS=0, PANELMANCER_BROWSER_TIMEOUT=30000.
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BASE = (process.env.PANELMANCER_BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const TIMEOUT = Number(process.env.PANELMANCER_BROWSER_TIMEOUT || 30000);
const HEADLESS = process.env.PANELMANCER_BROWSER_HEADLESS !== '0';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const story = `:: StoryTitle
The Two Lanterns

:: Start
The keeper lights two lanterns. [[Enter the hall->Common]]

:: Common
The hall splits around the old lens. [[Take the dawn stair->Dawn]] [[Take the dusk stair->Dusk]]

:: Dawn
The dawn stair climbs. [[Open the dawn door->Dawn End]]

:: Dusk
The dusk stair descends. [[Open the dusk door->Dusk End]]

:: Dawn End
Morning arrives.

:: Dusk End
Night arrives.

:: Lost
An unreachable ending.
`;

async function run() {
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('dialog', async dialog => { await dialog.accept(); });
  await page.goto(BASE + '/panelmancer/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');

  const tweePath = path.join(os.tmpdir(), 'panelmancer-two-lanterns.twee');
  fs.writeFileSync(tweePath, story);
  await page.setInputFiles('#tweeFile', tweePath);
  await page.waitForFunction(() => document.querySelector('.toast')?.textContent.includes('Twee 3 passages restored'));
  assert(await page.locator('#storyTitle').inputValue() === 'The Two Lanterns', 'synthetic story is open');

  await page.click('#mapBtn');
  await page.waitForSelector('#storyMap:not([hidden])');
  await page.waitForSelector('#endingRoutes');
  await page.selectOption('#endingA', { label: 'Dawn End' });
  await page.selectOption('#endingB', { label: 'Dusk End' });
  const before = await page.evaluate(() => ({
    live: localStorage.getItem('kiroween.panelmancer.v2'),
    recovery: localStorage.getItem('kiroween.panelmancer.recovery.v1')
  }));

  const compare = page.locator('#compareEndings');
  await compare.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'endingRouteResult');
  const result = await page.locator('#endingRouteResult').textContent();
  assert(/Last shared passage: Common/.test(result), 'shows the last shared passage');
  assert(/Split at Common/.test(result), 'shows the exact split passage');
  assert(/Take the dawn stair/.test(result) && /Take the dusk stair/.test(result), 'shows both authored split choices');
  assert(/Dawn End/.test(result) && /Dusk End/.test(result), 'shows both endings');
  assert(/Enter the hall/.test(result) && /Open the dawn door/.test(result) && /Open the dusk door/.test(result), 'shows actual path choice labels');

  await page.selectOption('#endingB', { label: 'Lost (unreachable)' });
  await page.click('#compareEndings');
  const unavailable = await page.locator('#endingRouteResult').textContent();
  assert(/No explicit path from the opening to Lost/.test(unavailable), 'unavailable ending is explicit');
  assert(/No shared route to compare/.test(unavailable), 'unavailable comparison is clear');

  const after = await page.evaluate(() => ({
    live: localStorage.getItem('kiroween.panelmancer.v2'),
    recovery: localStorage.getItem('kiroween.panelmancer.recovery.v1')
  }));
  assert(JSON.stringify(after) === JSON.stringify(before), 'comparison never writes editor state or storage');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');
  assert(await page.locator('#storyTitle').inputValue() === 'The Two Lanterns', 'the open draft survives comparison and reload');
  console.log('PASS ending routes: first split, both paths, unavailable ending, no storage mutation');

  await context.close();
  await browser.close();
  console.log('ALL ENDING ROUTE BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('ENDING ROUTE BROWSER FAILED:', error && error.stack || error);
  process.exit(1);
});