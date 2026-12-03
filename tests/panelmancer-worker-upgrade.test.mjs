// Old-worker -> new-worker upgrade path, run against the real service-worker.js
// inside a simulated ServiceWorkerGlobalScope (CacheStorage, fetch, skipWaiting).
// The two-tab browser version of this is tests/panelmancer-worker-upgrade.browser.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SCOPE = 'https://app.test/';
const OLD_CACHE = 'panelmancer-20261203-release-audit-v1';
const source = readFileSync(new URL('../service-worker.js', import.meta.url), 'utf8');
const NEW_CACHE = source.match(/const CACHE="([^"]+)"/)[1];
const FILES = JSON.parse(source.match(/const FILES=(\[[\s\S]*?\]);/)[1]);

class FakeCache {
  constructor() { this.entries = new Map(); }
  async match(key) { const url = typeof key === 'string' ? key : key.url; return this.entries.get(url)?.clone(); }
  async put(key, response) { this.entries.set(typeof key === 'string' ? key : key.url, response); }
  // Same contract as Cache.addAll: if any response fails, nothing is stored.
  async addAll(requests) {
    const responses = [];
    for (const request of requests) {
      const response = await this.fetch(request);
      if (!response.ok) throw new TypeError('Request failed: ' + request.url);
      responses.push([request.url, response]);
    }
    for (const [url, response] of responses) this.entries.set(url, response);
  }
}

function makeWorker({ network, existing = {} }) {
  const stores = new Map();
  for (const [name, entries] of Object.entries(existing)) {
    const cache = new FakeCache();
    for (const [url, body] of Object.entries(entries)) cache.entries.set(url, new Response(body));
    stores.set(name, cache);
  }
  const requested = [];
  const fetch = async request => {
    const url = typeof request === 'string' ? request : request.url;
    requested.push({ url, cache: typeof request === 'string' ? 'default' : request.cache });
    return network(url);
  };
  for (const cache of stores.values()) cache.fetch = fetch;
  const caches = {
    async open(name) { if (!stores.has(name)) { const cache = new FakeCache(); cache.fetch = fetch; stores.set(name, cache); } return stores.get(name); },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); }
  };
  const handlers = {};
  const events = [];
  const self = {
    registration: { scope: SCOPE },
    addEventListener: (type, handler) => { handlers[type] = handler; },
    skipWaiting: async () => { events.push({ type: 'skipWaiting', cached: stores.get(NEW_CACHE)?.entries.size ?? 0 }); }
  };
  vm.runInNewContext(source, { self, caches, fetch, Request, Response, URL, Promise, Set, Map });
  const lifecycle = type => { let pending; handlers[type]({ waitUntil: promise => { pending = promise; } }); return pending; };
  const navigate = async (href, method = 'GET') => {
    let responded = null;
    const waits = [];
    handlers.fetch({ request: new Request(href, { method }), respondWith: promise => { responded = promise; }, waitUntil: promise => waits.push(promise) });
    if (!responded) return null;
    const response = await responded;
    await Promise.all(waits);
    return response.text();
  };
  return { stores, requested, events, install: () => lifecycle('install'), activate: () => lifecycle('activate'), navigate };
}

const ok = body => () => new Response(body, { status: 200 });
const newRelease = url => new Response(url.endsWith('panelmancer/index.html') ? 'new document' : 'new ' + url, { status: 200 });
const oldCache = { [OLD_CACHE]: { [SCOPE + 'panelmancer/index.html']: 'old document' }, 'unrelated-app-cache': { [SCOPE + 'x']: 'keep' } };

test('cache key is bumped from the deployed release', () => {
  assert.notEqual(NEW_CACHE, OLD_CACHE);
  assert.match(NEW_CACHE, /^panelmancer-/);
});

test('install pre-caches the full allowlist from the network, then skips waiting', async () => {
  const worker = makeWorker({ network: newRelease, existing: oldCache });
  await worker.install();
  assert.equal(worker.requested.length, FILES.length, 'every allowlisted file is fetched once');
  assert.ok(worker.requested.every(request => request.cache === 'reload'), 'pre-cache bypasses the HTTP cache');
  assert.deepEqual(worker.requested.map(request => request.url).sort(), FILES.map(file => new URL(file, SCOPE).href).sort());
  assert.deepEqual(worker.events, [{ type: 'skipWaiting', cached: FILES.length }], 'skipWaiting only after all files are stored');
  assert.equal(await (await worker.stores.get(OLD_CACHE).match(SCOPE + 'panelmancer/index.html')).text(), 'old document', 'old release still intact until activate');
});

test('a failed install never skips waiting and keeps the previous release serving', async () => {
  const worker = makeWorker({
    network: url => url.endsWith('panelmancer/audit.js') ? new Response('nope', { status: 500 }) : newRelease(url),
    existing: oldCache
  });
  await assert.rejects(worker.install());
  assert.deepEqual(worker.events, [], 'no skipWaiting on failure');
  assert.equal(worker.stores.get(NEW_CACHE).entries.size, 0, 'nothing partial is stored');
  assert.equal(await (await worker.stores.get(OLD_CACHE).match(SCOPE + 'panelmancer/index.html')).text(), 'old document');
  assert.ok(worker.stores.has('unrelated-app-cache'));
});

test('a network outage during install also leaves the previous release in place', async () => {
  const worker = makeWorker({ network: () => { throw new TypeError('offline'); }, existing: oldCache });
  await assert.rejects(worker.install());
  assert.deepEqual(worker.events, []);
  assert.ok(worker.stores.has(OLD_CACHE));
});

test('activate removes only older Panelmancer caches; the next navigation gets the new document, also offline', async () => {
  let online = true;
  const worker = makeWorker({ network: url => { if (!online) throw new TypeError('offline'); return newRelease(url); }, existing: oldCache });
  await worker.install();
  await worker.activate();
  assert.deepEqual([...worker.stores.keys()].sort(), [NEW_CACHE, 'unrelated-app-cache'].sort());
  assert.equal(await worker.navigate(SCOPE + 'panelmancer/'), 'new document');
  online = false;
  assert.equal(await worker.navigate(SCOPE + 'panelmancer/'), 'new document', 'offline navigation is served from the new cache');
  assert.equal(await worker.navigate(SCOPE + 'panelmancer/rebirth/'), 'new ' + SCOPE + 'panelmancer/rebirth/index.html');
});

test('authored or non-public requests never enter the cache', async () => {
  const worker = makeWorker({ network: newRelease });
  await worker.install();
  await worker.activate();
  const size = worker.stores.get(NEW_CACHE).entries.size;
  assert.equal(await worker.navigate(SCOPE + 'panelmancer/index.html?draft=secret'), null, 'query strings bypass the worker');
  assert.equal(await worker.navigate(SCOPE + 'panelmancer/my-draft.json'), null, 'non-allowlisted paths bypass the worker');
  assert.equal(await worker.navigate('https://elsewhere.test/panelmancer/index.html'), null, 'cross-origin bypasses the worker');
  assert.equal(await worker.navigate(SCOPE + 'panelmancer/index.html', 'POST'), null, 'non-GET bypasses the worker');
  assert.equal(worker.stores.get(NEW_CACHE).entries.size, size);
  assert.ok([...worker.stores.get(NEW_CACHE).entries.keys()].every(url => FILES.includes(url.slice(SCOPE.length))));
});

test('the worker and page never reset storage, force a reload or claim tabs', () => {
  const bootstrap = readFileSync(new URL('../shared/product-ui/bootstrap.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /localStorage|indexedDB|clients\.claim|navigate\(|\.reload\(/);
  const workerBlock = bootstrap.slice(bootstrap.indexOf("navigator.serviceWorker.register"));
  assert.doesNotMatch(workerBlock, /location\.reload|localStorage|caches\.delete|unregister/);
  assert.match(workerBlock, /worker\.state==='activated'&&upgrade/);
  assert.match(workerBlock, /Your saved draft is kept; the update loads the next time you open or reload this page\./);
});

test('the two-tab browser acceptance is documented and starts from the deployed worker', () => {
  const browser = readFileSync(new URL('./panelmancer-worker-upgrade.browser.cjs', import.meta.url), 'utf8');
  const doc = readFileSync(new URL('./BROWSER_ACCEPTANCE.md', import.meta.url), 'utf8');
  assert.match(browser, /90d44f538a8250ef46858cb426fe57f52745dd7d/);
  assert.match(browser, /chromium\.launch/);
  assert.match(browser, /const tabB = await open\(context, url\)/);
  assert.match(browser, /server\.fail = '\/panelmancer\/audit\.js'/);
  assert.match(browser, /setOffline\(true\)/);
  assert.match(doc, /node tests\/panelmancer-worker-upgrade\.browser\.cjs/);
});
