/*
 * Old-worker -> new-worker upgrade acceptance, two open tabs.
 *
 * Reproduces the judge report: a returning browser kept serving the
 * pre-audit document on an ordinary reload because the deployed worker
 * (90d44f5) serves index.html cache-first and a new worker waited forever
 * while any old tab stayed open.
 *
 * This script runs its own local server (no PANELMANCER_BASE_URL) so it can
 * switch the served release from the exact deployed worker to the current
 * one. Responses use Cache-Control: max-age=600, like GitHub Pages. (The
 * Node test pins that the pre-cache bypasses the HTTP cache.)
 *
 * Prerequisites (git must be on PATH to read the deployed worker):
 *   npm install --no-save playwright
 *   npx playwright install chromium
 *
 * Invocation from the repository root:
 *   node tests/panelmancer-worker-upgrade.browser.cjs
 *
 * Optional: PANELMANCER_BROWSER_HEADLESS=0, PANELMANCER_BROWSER_TIMEOUT=30000.
 */
const { chromium } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const DEPLOYED = '90d44f538a8250ef46858cb426fe57f52745dd7d';
const TIMEOUT = Number(process.env.PANELMANCER_BROWSER_TIMEOUT || 30000);
const HEADLESS = process.env.PANELMANCER_BROWSER_HEADLESS !== '0';
const LIVE_KEY = 'kiroween.panelmancer.v2';
const RECOVERY_KEY = 'kiroween.panelmancer.recovery.v1';
const NOTICE = 'An updated app is installed. Your saved draft is kept; the update loads the next time you open or reload this page.';

const currentWorker = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
const deployedWorker = execFileSync('git', ['show', DEPLOYED + ':service-worker.js'], { cwd: ROOT, encoding: 'utf8' });
const cacheOf = source => source.match(/const CACHE="([^"]+)"/)[1];
const NEW_CACHE = cacheOf(currentWorker);
const OLD_CACHE = cacheOf(deployedWorker);
const NEWER_CACHE = NEW_CACHE + '-next';
// A byte-different follow-up release with the same lifecycle as the current one.
const newerWorker = currentWorker.replace('const CACHE="' + NEW_CACHE + '"', 'const CACHE="' + NEWER_CACHE + '"') + '\n// follow-up release\n';
const FILES = JSON.parse(currentWorker.match(/const FILES=(\[[\s\S]*?\]);/)[1]);

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.ogg': 'audio/ogg', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const server = { release: 'old', fail: null };
const workerFor = { old: deployedWorker, new: currentWorker, newer: newerWorker };

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function serve(port) {
  return new Promise(resolve => {
    const instance = http.createServer((req, res) => {
      let pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      if (pathname.endsWith('/')) pathname += 'index.html';
      const headers = extra => ({ 'Cache-Control': 'max-age=600', 'X-Content-Type-Options': 'nosniff', ...extra });
      if (server.fail && pathname === server.fail) { res.writeHead(500, headers({ 'Content-Type': 'text/plain' })).end('injected failure'); return; }
      if (pathname === '/service-worker.js') { res.writeHead(200, headers({ 'Content-Type': mime['.js'] })).end(workerFor[server.release]); return; }
      const file = path.resolve(ROOT, '.' + pathname);
      if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end('Not found'); return; }
      let body = fs.readFileSync(file);
      if (pathname === '/panelmancer/index.html') body = Buffer.from(String(body).replace('<head>', '<head><meta name="panelmancer-release" content="' + server.release + '">'));
      res.writeHead(200, headers({ 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' })).end(body);
    });
    instance.listen(port, '127.0.0.1', () => resolve(instance));
  });
}

const release = page => page.evaluate(() => document.querySelector('meta[name="panelmancer-release"]')?.content || null);
const storage = page => page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [LIVE_KEY, RECOVERY_KEY]);
const cacheKeys = page => page.evaluate(async () => (await caches.keys()).filter(key => key.startsWith('panelmancer-')).sort());

async function open(context, url) {
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  page.on('dialog', dialog => dialog.accept());
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#reader .comic-panel');
  return page;
}

// Ask the registration to update and wait for the installing worker to settle.
function updateAndSettle(page) {
  return page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    // Listen before updating so a fast install failure cannot be missed.
    const settled = new Promise(resolve => reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      const check = () => { if (worker.state === 'activated' || worker.state === 'redundant') resolve(worker.state); };
      worker.addEventListener('statechange', check);
      check();
    }, { once: true }));
    await reg.update().catch(() => {});
    return Promise.race([settled, new Promise(resolve => setTimeout(() => resolve('no-update'), 20000))]);
  });
}

async function markTab(page, name) {
  await page.evaluate(tab => {
    window.__panelmancerTab = tab;
    window.__controllerChanges = 0;
    navigator.serviceWorker.addEventListener('controllerchange', () => { window.__controllerChanges += 1; });
  }, name);
}

async function run() {
  const instance = await serve(0);
  const base = 'http://127.0.0.1:' + instance.address().port;
  const url = base + '/panelmancer/';
  const browser = await chromium.launch({ headless: HEADLESS });
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  try {
    // 1. Returning visitor on the exact deployed release, with a draft and a recovery slot.
    const tabA = await open(context, url);
    await tabA.evaluate(() => navigator.serviceWorker.ready);
    await tabA.reload({ waitUntil: 'domcontentloaded' });
    await tabA.waitForSelector('#reader .comic-panel');
    assert(await tabA.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'deployed worker controls tab A');
    assert(await release(tabA) === 'old', 'tab A shows the deployed document');
    await tabA.fill('#storyTitle', 'Judge gap draft');
    await tabA.waitForFunction(key => JSON.parse(localStorage.getItem(key) || '{}').title === 'Judge gap draft', LIVE_KEY);
    await tabA.click('#twineAriadne');
    await tabA.waitForSelector('#restorationSummary[open]');
    await tabA.click('#restorationCloseBtn');
    const saved = await storage(tabA);
    assert(saved[0] && saved[1] && saved[1].includes('Judge gap draft'), 'live draft and recovery slot are stored');
    const tabB = await open(context, url);
    assert(await release(tabB) === 'old', 'second tab also runs the deployed document');
    await markTab(tabA, 'A');
    await markTab(tabB, 'B');
    assert(JSON.stringify(await cacheKeys(tabA)) === JSON.stringify([OLD_CACHE]), 'only the deployed cache exists');

    // 2. New release, but one allowlisted file fails: install must fail and the deployed release keeps serving.
    server.release = 'new';
    server.fail = '/panelmancer/audit.js';
    assert(await updateAndSettle(tabA) === 'redundant', 'incomplete pre-cache never activates');
    await tabB.reload({ waitUntil: 'domcontentloaded' });
    assert(await release(tabB) === 'old', 'failed install leaves the previous cached release serving');
    assert((await cacheKeys(tabA)).includes(OLD_CACHE), 'previous cache is preserved after a failed install');
    await context.setOffline(true);
    await tabB.reload({ waitUntil: 'domcontentloaded' });
    await tabB.waitForSelector('#reader .comic-panel');
    assert(await release(tabB) === 'old', 'previous release still works offline after a failed install');
    await context.setOffline(false);
    await markTab(tabB, 'B');

    // 3. Full pre-cache succeeds: the new worker activates while both old tabs stay open.
    server.fail = null;
    assert(await updateAndSettle(tabA) === 'activated', 'new worker activates with two old tabs open');
    for (const [tab, name] of [[tabA, 'A'], [tabB, 'B']]) {
      assert(await tab.evaluate(() => window.__panelmancerTab) === name, 'tab ' + name + ' was not reloaded');
      await tab.waitForFunction(() => window.__controllerChanges >= 1);
      assert(await release(tab) === 'old', 'tab ' + name + ' keeps its open document until the next navigation');
    }
    assert(JSON.stringify(await cacheKeys(tabA)) === JSON.stringify([NEW_CACHE]), 'old Panelmancer cache removed after activation');
    assert(JSON.stringify(await storage(tabA)) === JSON.stringify(saved), 'upgrade did not touch the draft or recovery slot');

    // 4. Next ordinary navigation in each tab gets the new document (not the HTTP-cached old one).
    for (const tab of [tabA, tabB]) {
      await tab.reload({ waitUntil: 'domcontentloaded' });
      await tab.waitForSelector('#reader .comic-panel');
      assert(await release(tab) === 'new', 'ordinary reload now serves the new document');
      assert(await tab.inputValue('#storyTitle') === 'Ariadne’s Missing Thread', 'saved draft loads after the upgrade');
      assert(await tab.locator('#recoverBtn').isVisible(), 'recovery slot action is still offered');
    }
    const entries = await tabA.evaluate(async name => (await (await caches.open(name)).keys()).map(request => request.url), NEW_CACHE);
    assert(entries.length === FILES.length, 'new cache holds exactly the public allowlist');
    assert(entries.every(entry => FILES.includes(entry.slice(base.length + 1))), 'no authored or non-public URL entered the cache');
    assert(JSON.stringify(await storage(tabA)) === JSON.stringify(saved), 'draft and recovery slot are byte-identical');

    // 5. Offline after the upgrade: a fresh tab opens the new release with the draft and audit module.
    await context.setOffline(true);
    const tabC = await open(context, url);
    assert(await release(tabC) === 'new', 'offline navigation serves the new release');
    assert(await tabC.inputValue('#storyTitle') === 'Ariadne’s Missing Thread', 'offline tab loads the saved draft');
    assert(await tabC.evaluate(async () => (await fetch('audit.js')).ok), 'release audit module is available offline');
    await tabC.close();
    await context.setOffline(false);

    // 6. A follow-up release from the current code: both tabs get the in-page notice, no reload.
    await markTab(tabA, 'A');
    await markTab(tabB, 'B');
    server.release = 'newer';
    assert(await updateAndSettle(tabA) === 'activated', 'follow-up worker activates with two tabs open');
    for (const [tab, name] of [[tabA, 'A'], [tabB, 'B']]) {
      await tab.waitForFunction(text => [...document.querySelectorAll('[role="status"]')].some(node => node.textContent === text), NOTICE);
      assert(await tab.evaluate(() => window.__panelmancerTab) === name, 'tab ' + name + ' was not reloaded for the notice');
    }
    await tabB.reload({ waitUntil: 'domcontentloaded' });
    assert(await release(tabB) === 'newer', 'follow-up release loads on the next navigation');
    assert(JSON.stringify(await cacheKeys(tabB)) === JSON.stringify([NEWER_CACHE]), 'only the follow-up cache remains');
    assert(JSON.stringify(await storage(tabB)) === JSON.stringify(saved), 'draft and recovery slot survive both upgrades');
    console.log('PASS worker upgrade: failed install keeps old release, full pre-cache activates with two tabs, next navigation upgrades, draft/recovery/offline intact');
  } finally {
    await context.close();
    await browser.close();
    instance.close();
  }
  console.log('ALL WORKER UPGRADE BROWSER CHECKS PASSED');
}

run().catch(error => {
  console.error('WORKER UPGRADE BROWSER FAILED:', error && error.stack || error);
  process.exit(1);
});
