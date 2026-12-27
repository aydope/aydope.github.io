/* Aydope service worker
 *
 * Versions: edit the VERSIONS object right below. Every cache bucket has its own version, so one kind
 * of cache can be refreshed without dropping the rest:
 *   static    own CSS, JS, fonts, images and icons (precached)
 *   dynamic   HTML pages and the offline page
 *   external  Tailwind CDN, Google Fonts, jsDelivr
 *   data      API responses stored in IndexedDB
 * Bump a number, deploy, and every visitor drops that bucket the next time the new worker activates.
 * The VersionManager class (below) does the bookkeeping: cache names, what each browser installed,
 * purging old versions, and a short history that the /cache/ page shows.
 *
 * Emergency: forceReset = true wipes everything on every visitor and unregisters the worker.
 * Visitors can also clear their own cache any time from the /cache/ page (or the refresh button in the
 * menu): it empties every cache and downloads the latest files again, no version bump needed.
 *
 * This file is never cached by itself: pages register it with updateViaCache: 'none', the worker
 * ignores its own URL in the fetch handler, and update checks always go to the network.
 *
 * What it does:
 *   - Pages (navigations): network first with a timeout, cached copy as fallback, /offline.html last.
 *   - Pages are revalidated with the server on every visit (never the 10 minute HTTP cache of GitHub Pages).
 *   - Scripts, styles, JSON: network first (always fresh), cached copy when offline.
 *   - Images, fonts, icons: stale while revalidate.
 *   - Google Fonts / jsDelivr styles and fonts: stale while revalidate in a size-capped cache.
 *   - GET requests to api.github.com: stored in IndexedDB, so the portfolio stats still render when
 *     the API is slow, rate limited or the visitor is offline.
 *   - Background Sync: contact form messages that could not be sent are kept in IndexedDB and sent
 *     later, even after the tab was closed. Falls back to "flush when the page is back online".
 *   - Periodic Background Sync: refreshes the app shell for installed PWAs (where supported).
 *   - Push: shows notifications, opens/focuses the right page on click, re-subscribes if the browser
 *     rotates the subscription. Needs a VAPID key and a subscribe endpoint, see README.
 */
'use strict';

/* ===== BUILD: change this line (to anything) and the whole site updates ======================== */
// Browsers re-check this file on every visit. Any edit to it, even this line alone, makes them install
// the new worker, re-download every file it precaches, and show the "new version" prompt. You do NOT
// have to touch VERSIONS for that. Bump a bucket in VERSIONS only when you also want the old cached
// copies deleted (for example after removing or renaming files).
const BUILD = '2026-12-21.1';
/* ============================================================================================= */

/* ---------------------------------------------------------------------------------------------
 * CONFIG
 * ------------------------------------------------------------------------------------------- */
/* ===== VERSIONS: the one place to edit ====================================================== */
const VERSIONS = {
  release: '2026.12.21', // label shown on the /cache/ page
  forceReset: false, // emergency kill switch: true = wipe every visitor's cache and remove this worker
  buckets: {
    static: {
      version: 2,
      kind: 'cache',
      label: 'Static files',
      about: 'CSS, JS, fonts, images and icons',
    },
    dynamic: {
      version: 4,
      kind: 'cache',
      label: 'Pages',
      about: 'HTML pages and the offline page',
    },
    external: {
      version: 1,
      kind: 'cache',
      label: 'External files',
      about: 'Tailwind CDN, Google Fonts, icons',
    },
    data: {
      version: 1,
      kind: 'idb',
      label: 'API data',
      about: 'GitHub API answers kept in IndexedDB',
    },
  },
};
/* ============================================================================================= */

const FORCE_RESET = Boolean(VERSIONS.forceReset);

const NOTIFY_ENDPOINT = 'https://adotp.awaitbe.workers.dev/';
const API_ORIGINS = ['https://api.github.com'];
const EXTERNAL_HOSTS = [
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'cdn.jsdelivr.net',
  'cdn.tailwindcss.com',
];
const EXTERNAL_DESTINATIONS = ['style', 'font', 'script'];

const NAV_TIMEOUT_MS = 3000;
const ASSET_TIMEOUT_MS = 2500;
const API_TIMEOUT_MS = 4000;
const API_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const API_MAX_ENTRIES = 40;
const API_MAX_BODY_BYTES = 512 * 1024;
const EXTERNAL_MAX_ENTRIES = 80;
const STATIC_MAX_ENTRIES = 300;
const OUTBOX_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const SEND_TIMEOUT_MS = 8000;
const HISTORY_MAX = 20;

const SYNC_TAG = 'aydope-outbox';
const PERIODIC_TAG = 'aydope-refresh';
const PREFIX = 'aydope-';

const OFFLINE_URL = '/offline.html';
const ICON = '/src/assets/logo/web-app-manifest-192x192.png';
const BADGE = '/src/assets/logo/favicon-96x96.png';

const DYNAMIC_PRECACHE = [
  '/',
  '/index.html',
  OFFLINE_URL,
  '/portfolio/',
  '/portfolio/index.html',
  '/cache/',
  '/cache/index.html',
];
const STATIC_PRECACHE = [
  '/manifest.json',
  '/src/styles/style.css',
  '/src/styles/landing.css',
  '/src/js/pwa.js',
  '/src/js/cache-page.js',
  '/src/js/app.js',
  '/src/js/landing.js',
  '/src/js/ui.js',
  '/src/js/portfolio-ui.js',
  '/src/js/form-validate.js',
  '/src/js/hero3d.js',
  '/src/js/vendor/three.min.js',
  '/src/js/projects-data.js',
  '/src/js/projects.js',
  '/src/js/smooth-scroll.js',
  '/src/assets/fonts/inter-tight-var.woff2',
  '/src/assets/logo/favicon.ico',
  '/src/assets/logo/favicon-96x96.png',
  '/src/assets/logo/apple-touch-icon.png',
  '/src/assets/logo/web-app-manifest-192x192.png',
  '/src/assets/logo/web-app-manifest-512x512.png',
];
// Third party files the portfolio needs. "cors" ones are readable (real sizes), Tailwind is a plain script.
const EXTERNAL_PRECACHE = [
  { url: 'https://cdn.tailwindcss.com/3.4.17', mode: 'no-cors' },
  {
    url: 'https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css',
    mode: 'cors',
  },
  {
    url: 'https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap',
    mode: 'cors',
  },
];
// If one of these cannot be downloaded, "clear and download again" keeps the old copies instead.
const CRITICAL = [
  '/',
  '/portfolio/',
  '/src/styles/landing.css',
  '/src/js/landing.js',
  '/src/js/app.js',
];

const OWN_TOP_LEVEL = new Set([
  'index.html',
  'offline.html',
  'portfolio',
  'cache',
  'manifest.json',
  'src',
]);

/* ---------------------------------------------------------------------------------------------
 * Small helpers
 * ------------------------------------------------------------------------------------------- */
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

// Cache key for same-origin files: the URL without query or hash, so ?v=5 style cache busters
// never create duplicate entries.
function keyFor(url) {
  const u = new URL(url, self.location.origin);
  return u.origin + u.pathname;
}

function isOwnRequest(url) {
  if (url.origin !== self.location.origin) return false;
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length === 0) return true;
  return OWN_TOP_LEVEL.has(segments[0]);
}

function keepAlive(event, promise) {
  try {
    event.waitUntil(promise);
  } catch {
    /* the event is no longer active; the work simply continues best effort */
  }
}

function cacheable(response) {
  return response && response.ok && !response.redirected && response.type !== 'error';
}

async function putIn(cacheName, key, response) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(key, response);
  } catch {
    /* quota or opaque edge cases must never break a page load */
  }
}

async function trimCache(cacheName, max) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
  } catch {
    /* ignore */
  }
}

async function matchOwn(key) {
  return (
    (await caches.match(key, { cacheName: CACHES.dynamic })) ||
    (await caches.match(key, { cacheName: CACHES.static })) ||
    (await caches.match(key))
  );
}

/* ---------------------------------------------------------------------------------------------
 * IndexedDB: GET response store, outbox for background sync, tiny meta store
 * ------------------------------------------------------------------------------------------- */
const DB_NAME = 'aydope-sw';
const DB_VERSION = 1;
let dbPromise = null;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains('responses')) {
        database.createObjectStore('responses', { keyPath: 'key' }).createIndex('ts', 'ts');
      }
      if (!database.objectStoreNames.contains('outbox')) {
        database.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
      }
      if (!database.objectStoreNames.contains('meta')) {
        database.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close();
        dbPromise = null;
      };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

function db() {
  if (!dbPromise) {
    dbPromise = openDb().catch((err) => {
      dbPromise = null; // allow a retry on the next call
      throw err;
    });
  }
  return dbPromise;
}

// Runs one operation in a transaction. `fn` receives the object store and may return an IDBRequest.
// Resolves with the request result once the transaction has completed.
async function idb(store, mode, fn) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, mode);
    let result;
    const request = fn(tx.objectStore(store));
    if (request) request.onsuccess = () => (result = request.result);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

// Same, but a storage failure just means "no cache" instead of an error.
async function idbSafe(store, mode, fn, fallback = null) {
  try {
    const result = await idb(store, mode, fn);
    return result === undefined ? fallback : result;
  } catch {
    return fallback;
  }
}

async function metaGet(key) {
  const row = await idbSafe('meta', 'readonly', (s) => s.get(key));
  return row ? row.value : null;
}
const metaSet = (key, value) => idbSafe('meta', 'readwrite', (s) => s.put({ key, value }));

async function storeApiResponse(key, response) {
  try {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > API_MAX_BODY_BYTES) return;
    await idb('responses', 'readwrite', (s) =>
      s.put({
        key,
        ts: Date.now(),
        status: response.status,
        type: response.headers.get('content-type') || 'application/json',
        body: buffer,
      }),
    );
    const total = await idb('responses', 'readonly', (s) => s.count());
    if (total > API_MAX_ENTRIES) {
      const keys = await idb('responses', 'readonly', (s) => s.index('ts').getAllKeys());
      const drop = keys.slice(0, total - API_MAX_ENTRIES);
      await idb('responses', 'readwrite', (s) => {
        drop.forEach((k) => s.delete(k));
      });
    }
  } catch {
    /* storage may be unavailable (private mode, quota): the network response still works */
  }
}

async function readApiResponse(key) {
  const row = await idbSafe('responses', 'readonly', (s) => s.get(key));
  if (!row) return null;
  if (Date.now() - row.ts > API_TTL_MS) {
    idbSafe('responses', 'readwrite', (s) => s.delete(key));
    return null;
  }
  return row;
}

function rowToResponse(row) {
  return new Response(row.body, {
    status: row.status,
    headers: {
      'content-type': row.type,
      'x-aydope-source': 'indexeddb',
      'x-aydope-cached-at': new Date(row.ts).toISOString(),
    },
  });
}

/* ---------------------------------------------------------------------------------------------
 * VersionManager: cache names, what this browser installed, purging, history
 * ------------------------------------------------------------------------------------------- */
class VersionManager {
  constructor(config, { prefix, getMeta, setMeta, clearData }) {
    this.release = config.release;
    this.build = config.build;
    this.forceReset = Boolean(config.forceReset);
    this.buckets = config.buckets;
    this.prefix = prefix;
    this.getMeta = getMeta;
    this.setMeta = setMeta;
    this.clearData = clearData;
  }

  ids() {
    return Object.keys(this.buckets);
  }
  cacheIds() {
    return this.ids().filter((id) => this.buckets[id].kind === 'cache');
  }
  version(id) {
    return this.buckets[id].version;
  }
  // aydope-static-v3: changes whenever you bump the bucket, which makes the old cache obsolete.
  cacheName(id) {
    return `${this.prefix}${id}-v${this.version(id)}`;
  }
  currentCacheNames() {
    return this.cacheIds().map((id) => this.cacheName(id));
  }

  // Empties one bucket. With keepCurrent only OLD versions of a cache bucket are deleted.
  async purge(id, { keepCurrent = false } = {}) {
    if (this.buckets[id].kind === 'idb') {
      if (!keepCurrent) await this.clearData(id);
      return;
    }
    const mine = `${this.prefix}${id}-v`;
    const keep = keepCurrent ? this.cacheName(id) : null;
    const names = await caches.keys();
    await Promise.all(
      names.filter((n) => n.startsWith(mine) && n !== keep).map((n) => caches.delete(n)),
    );
  }

  // Everything this site ever stored in Cache Storage (also leftovers from older schemes) plus the data bucket.
  async purgeAll() {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(this.prefix)).map((n) => caches.delete(n)));
    for (const id of this.ids()) if (this.buckets[id].kind === 'idb') await this.clearData(id);
  }

  // Run when a worker activates: compares the versions this browser installed last time with VERSIONS,
  // purges every bucket whose version changed and removes caches that belong to no bucket anymore.
  async migrate() {
    const stored = (await this.getMeta('versions')) || {};
    const changes = [];
    for (const id of this.ids()) {
      const now = this.version(id);
      if (stored[id] === now) continue;
      changes.push({ id, from: stored[id] === undefined ? null : stored[id], to: now });
      await this.purge(id, { keepCurrent: true });
      if (this.buckets[id].kind === 'idb') await this.clearData(id);
    }
    const keep = new Set(this.currentCacheNames());
    const names = await caches.keys();
    await Promise.all(
      names.filter((n) => n.startsWith(this.prefix) && !keep.has(n)).map((n) => caches.delete(n)),
    );

    const storedRelease = await this.getMeta('release');
    if (storedRelease !== this.release) {
      if (storedRelease !== null && storedRelease !== undefined)
        changes.push({ id: 'release', from: storedRelease, to: this.release });
      await this.setMeta('release', this.release);
    }

    // A different BUILD (any edit to sw.js) is recorded too; its files were already refreshed at install.
    const storedBuild = await this.getMeta('build');
    if (storedBuild !== this.build) {
      changes.push({
        id: 'build',
        from: storedBuild === null || storedBuild === undefined ? null : storedBuild,
        to: this.build,
      });
      await this.setMeta('build', this.build);
    }

    if (changes.length) {
      const versions = {};
      for (const id of this.ids()) versions[id] = this.version(id);
      await this.setMeta('versions', versions);
      const history = (await this.getMeta('history')) || [];
      history.unshift({ at: new Date().toISOString(), release: this.release, changes });
      await this.setMeta('history', history.slice(0, HISTORY_MAX));
    }
    return changes;
  }

  async history() {
    return (await this.getMeta('history')) || [];
  }

  describe() {
    return this.ids().map((id) => ({
      id,
      ...this.buckets[id],
      cache: this.buckets[id].kind === 'cache' ? this.cacheName(id) : null,
    }));
  }
}

const versions = new VersionManager(
  { ...VERSIONS, build: BUILD },
  {
    prefix: PREFIX,
    getMeta: metaGet,
    setMeta: metaSet,
    clearData: () => idbSafe('responses', 'readwrite', (s) => s.clear()),
  },
);
const CACHES = {
  static: versions.cacheName('static'),
  dynamic: versions.cacheName('dynamic'),
  external: versions.cacheName('external'),
};

/* ---------------------------------------------------------------------------------------------
 * Install / activate / cleanup
 * ------------------------------------------------------------------------------------------- */
// Downloads the files of one bucket that are not in its cache yet. A bucket whose name did not
// change keeps its files, so a deploy that only touched HTML does not re-download the static files.
async function precacheList(cacheName, paths, force) {
  const cache = await caches.open(cacheName);
  const have = force ? new Set() : new Set((await cache.keys()).map((r) => keyFor(r.url)));
  await Promise.all(
    paths
      .filter((path) => !have.has(keyFor(path)))
      .map(async (path) => {
        try {
          const response = await fetch(new Request(path, { cache: 'reload' }));
          if (cacheable(response)) await cache.put(keyFor(path), response);
        } catch {
          /* a missing file must not block installation */
        }
      }),
  );
}

const precache = (force = false) =>
  Promise.all([
    precacheList(CACHES.dynamic, DYNAMIC_PRECACHE, force),
    precacheList(CACHES.static, STATIC_PRECACHE, force),
  ]);

async function wipeEverything() {
  await versions.purgeAll();
  await idbSafe('meta', 'readwrite', (st) => st.clear());
}

self.addEventListener('install', (event) => {
  if (FORCE_RESET) {
    self.skipWaiting();
    return;
  }
  // This runs only when sw.js itself changed (that is what BUILD is for), so download everything fresh.
  // The page shows an "update available" prompt and sends SKIP_WAITING when the visitor agrees.
  event.waitUntil(precache(true).catch(() => {}));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if (FORCE_RESET) {
        await wipeEverything();
        // Unregister first so the reload that follows is no longer handled by this worker. Open pages
        // reload once and skip registering again for the rest of the session (see pwa.js), so this
        // can never turn into a reload loop.
        await self.registration.unregister();
        await broadcast({ type: 'FORCE_RESET_DONE' });
        return;
      }

      await versions.migrate(); // purges the buckets whose version changed. The outbox is never touched.

      if (self.registration.navigationPreload) {
        // Preload requests go through the HTTP cache (GitHub Pages: max-age=600), which would make
        // "network first" up to 10 minutes stale. Pages are revalidated explicitly instead.
        await self.registration.navigationPreload.disable().catch(() => {});
      }
      await self.clients.claim();
      flushOutbox().catch(() => {}); // anything queued before this update goes out now
    })(),
  );
});

/* ---------------------------------------------------------------------------------------------
 * Fetch strategies
 * ------------------------------------------------------------------------------------------- */
/* Rules that keep "network first" from poisoning the cache:
 *  - revalidate with the server every time (cache: 'no-cache'), never trust GitHub Pages' 10 minute HTTP cache
 *  - only store a response that is a real 200, is not a redirect, and has the right content type
 *    (a captive portal or error page that answers 200 text/html must never be saved as a script or style)
 *  - a script or style that carries a ?v= cache buster is stored and matched under that exact URL, so a new
 *    page can never be paired with an old script because the network was slow
 *  - 404 from the server removes the saved copy, so deleted files do not live on in the cache
 */
const isHtml = (response) => /text\/html/i.test(response.headers.get('content-type') || '');

function looksRight(response, request) {
  if (!cacheable(response) || response.status !== 200) return false;
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (request.destination === 'script') return /javascript|ecmascript/.test(type);
  if (request.destination === 'style') return /text\/css/.test(type);
  return !type.startsWith('text/html');
}

function exactKey(url) {
  const u = new URL(url, self.location.origin);
  return u.origin + u.pathname + u.search;
}

// /portfolio and /portfolio/ are the same page on GitHub Pages
function pageKeys(url) {
  const key = keyFor(url);
  const path = new URL(url).pathname;
  return !path.endsWith('/') && !/\.[a-z0-9]+$/i.test(path) ? [key, key + '/'] : [key];
}

async function matchPage(url) {
  for (const key of pageKeys(url)) {
    const hit = await matchOwn(key);
    if (hit) return hit;
  }
  return null;
}

// Removes every saved copy of a path (all ?v= variants), used when the server says 404.
async function forget(cacheName, urls) {
  try {
    const paths = new Set(urls.map((u) => new URL(u, self.location.origin).pathname));
    const cache = await caches.open(cacheName);
    for (const request of await cache.keys()) {
      if (paths.has(new URL(request.url).pathname)) await cache.delete(request);
    }
  } catch {
    /* ignore */
  }
}

async function handleNavigation(event) {
  const { request } = event;
  const key = keyFor(request.url);
  let broken = null; // a 5xx answer, only shown when there is nothing better

  const network = (async () => {
    const response = await fetch(request.url, {
      cache: 'no-cache',
      redirect: 'manual',
      credentials: 'same-origin',
    });
    if (response.status >= 500) {
      broken = response;
      throw new Error('server error');
    }
    if (response.status === 404) forget(CACHES.dynamic, pageKeys(request.url));
    else if (cacheable(response) && response.status === 200 && isHtml(response))
      putIn(CACHES.dynamic, key, response.clone());
    return response;
  })();
  network.catch(() => {}); // keeps refreshing the cache even if the timeout wins

  try {
    return await withTimeout(network, NAV_TIMEOUT_MS);
  } catch {
    const cached = await matchPage(request.url);
    if (cached) return cached;
    try {
      return await network;
    } catch {
      return broken || (await matchOwn(OFFLINE_URL)) || (await matchOwn('/')) || Response.error();
    }
  }
}

// Scripts, styles, JSON: always try the network (revalidating, so a deploy shows up immediately).
async function networkFirstAsset(request) {
  const bare = keyFor(request.url);
  const exact = exactKey(request.url);

  const network = fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.status === 404) {
      forget(CACHES.static, [exact, bare]);
    } else if (looksRight(response, request)) {
      putIn(CACHES.static, exact, response.clone());
      if (exact !== bare) putIn(CACHES.static, bare, response.clone()); // newest copy as the offline fallback
      trimCache(CACHES.static, STATIC_MAX_ENTRIES);
    }
    return response;
  });
  network.catch(() => {});

  const sameVersion = await caches.match(exact, { cacheName: CACHES.static });
  try {
    return await withTimeout(network, ASSET_TIMEOUT_MS);
  } catch {
    // Slow network: only a copy of exactly this URL is safe to use. A different ?v= could be old code.
    if (sameVersion) return sameVersion;
    try {
      return await network;
    } catch {
      // Offline: any saved copy of the file beats a broken page.
      return (await matchOwn(bare)) || Response.error();
    }
  }
}

async function staleWhileRevalidate(event, cacheName, key, max) {
  const cache = await caches.open(cacheName);
  const cached =
    (await cache.match(key)) || (cacheName === CACHES.static ? await matchOwn(keyFor(key)) : null);
  const refresh = fetch(event.request)
    .then(async (response) => {
      if (response && (response.type === 'opaque' || looksRight(response, event.request))) {
        await cache.put(key, response.clone());
        if (max) trimCache(cacheName, max);
      }
      return response;
    })
    .catch(() => null);
  if (cached) {
    keepAlive(event, refresh);
    return cached;
  }
  return (await refresh) || Response.error();
}

async function handleApi(event) {
  const { request } = event;
  const key = request.url;
  const stored = await readApiResponse(key);

  const network = fetch(request).then((response) => {
    if (response.ok) {
      keepAlive(event, storeApiResponse(key, response.clone()));
      return response;
    }
    // 403 rate limits, 5xx: prefer the last good copy over an error response
    return stored ? rowToResponse(stored) : response;
  });
  network.catch(() => {});

  try {
    return await withTimeout(network, API_TIMEOUT_MS);
  } catch {
    if (stored) return rowToResponse(stored);
    return network;
  }
}

self.addEventListener('fetch', (event) => {
  if (FORCE_RESET) return; // kill switch: never answer or cache anything
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1')
    return;
  if (url.searchParams.has('nosw')) return;

  if (url.origin === self.location.origin) {
    // The worker itself must always come straight from the network.
    if (url.pathname === '/sw.js' || url.pathname.startsWith('/sw-')) return;
    if (!isOwnRequest(url)) return;

    if (request.mode === 'navigate' || request.destination === 'document') {
      event.respondWith(handleNavigation(event));
      return;
    }
    if (['image', 'font'].includes(request.destination)) {
      event.respondWith(
        staleWhileRevalidate(event, CACHES.static, exactKey(request.url), STATIC_MAX_ENTRIES),
      );
      return;
    }
    event.respondWith(networkFirstAsset(request));
    return;
  }

  if (API_ORIGINS.includes(url.origin)) {
    event.respondWith(handleApi(event));
    return;
  }

  if (
    EXTERNAL_HOSTS.includes(url.hostname) &&
    EXTERNAL_DESTINATIONS.includes(request.destination)
  ) {
    event.respondWith(
      staleWhileRevalidate(event, CACHES.external, request.url, EXTERNAL_MAX_ENTRIES),
    );
  }
});

/* ---------------------------------------------------------------------------------------------
 * Outbox + Background Sync
 * ------------------------------------------------------------------------------------------- */
async function broadcast(message) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  windows.forEach((client) => client.postMessage(message));
}

async function registerSync() {
  try {
    await self.registration.sync.register(SYNC_TAG);
    return true;
  } catch {
    return false; // no Background Sync (Safari, Firefox): pages flush when they are back online
  }
}

async function queueMessage(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 6000) return { queued: false };
  const added = await idbSafe(
    'outbox',
    'readwrite',
    (s) => s.add({ text, ts: Date.now(), tries: 0 }),
    null,
  );
  if (added === null) return { queued: false };
  const sync = await registerSync();
  return { queued: true, sync };
}

async function sendToEndpoint(text) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const response = await fetch(NOTIFY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    });
    if (response.ok) {
      const data = await response.json().catch(() => null);
      return data && data.ok ? 'sent' : 'retry';
    }
    // A client error will never succeed on retry (except timeouts and rate limits)
    return response.status >= 400 &&
      response.status < 500 &&
      ![408, 425, 429].includes(response.status)
      ? 'drop'
      : 'retry';
  } catch {
    return 'retry';
  } finally {
    clearTimeout(timer);
  }
}

let flushing = null;
function flushOutbox() {
  if (!flushing) {
    flushing = doFlush().finally(() => {
      flushing = null;
    });
  }
  return flushing;
}

async function doFlush() {
  const items = (await idbSafe('outbox', 'readonly', (s) => s.getAll(), [])) || [];
  let sent = 0;
  let pending = 0;

  for (const item of items) {
    if (Date.now() - item.ts > OUTBOX_MAX_AGE_MS) {
      await idbSafe('outbox', 'readwrite', (s) => s.delete(item.id));
      continue;
    }
    const result = await sendToEndpoint(item.text);
    if (result === 'sent' || result === 'drop') {
      await idbSafe('outbox', 'readwrite', (s) => s.delete(item.id));
      if (result === 'sent') sent++;
    } else {
      pending++;
      await idbSafe('outbox', 'readwrite', (s) => s.put({ ...item, tries: (item.tries || 0) + 1 }));
    }
  }

  if (sent) {
    broadcast({ type: 'OUTBOX_FLUSHED', sent });
    if (self.Notification && Notification.permission === 'granted') {
      await self.registration
        .showNotification('Message delivered', {
          body: sent === 1 ? 'Your message was sent.' : `${sent} messages were sent.`,
          icon: ICON,
          badge: BADGE,
          tag: 'aydope-outbox',
        })
        .catch(() => {});
    }
  }
  // Throwing tells the browser the sync failed, so it retries later with backoff.
  if (pending) throw new Error(`${pending} message(s) still waiting`);
  return sent;
}

self.addEventListener('sync', (event) => {
  if (event.tag === SYNC_TAG) event.waitUntil(flushOutbox());
});

/* ---------------------------------------------------------------------------------------------
 * Periodic Background Sync: keep the installed app fresh
 * ------------------------------------------------------------------------------------------- */
const refreshShell = () => precache(true);

self.addEventListener('periodicsync', (event) => {
  if (event.tag === PERIODIC_TAG)
    event.waitUntil(Promise.all([refreshShell(), flushOutbox().catch(() => {})]));
});

/* ---------------------------------------------------------------------------------------------
 * Cache manager: what is stored, and "clear and download the latest files again"
 * ------------------------------------------------------------------------------------------- */
async function cacheStats() {
  const rows = [];
  for (const bucket of versions.describe()) {
    let entries = 0;
    let bytes = 0;
    let opaque = 0;
    if (bucket.kind === 'idb') {
      const stored = await idbSafe('responses', 'readonly', (s) => s.getAll(), []);
      entries = stored.length;
      bytes = stored.reduce((n, row) => n + (row.body ? row.body.byteLength : 0), 0);
    } else if (await caches.has(bucket.cache)) {
      const cache = await caches.open(bucket.cache);
      const requests = await cache.keys();
      entries = requests.length;
      for (const request of requests.slice(0, 400)) {
        const response = await cache.match(request);
        if (!response) continue;
        if (response.type === 'opaque') {
          opaque++; // the browser hides the size of cross-origin responses made without CORS
          continue;
        }
        try {
          bytes += (await response.blob()).size;
        } catch {
          /* unreadable entry: counted but without a size */
        }
      }
    }
    rows.push({
      id: bucket.id,
      label: bucket.label,
      about: bucket.about,
      kind: bucket.kind,
      v: bucket.version,
      name: bucket.cache || 'IndexedDB: aydope-sw',
      entries,
      bytes,
      opaque,
    });
  }
  const outbox = await idbSafe('outbox', 'readonly', (s) => s.count(), 0);
  return {
    release: VERSIONS.release,
    build: BUILD,
    forceReset: FORCE_RESET,
    buckets: rows,
    outbox,
    history: await versions.history(),
  };
}

// Asked of a WAITING worker: what would change if the visitor switched to it? The stored versions still
// describe the active install because the waiting worker has not run its activation yet.
//   major    a bucket version was bumped: those caches are rebuilt
//   release  a new release label: new features or content
//   minor    only BUILD changed: small fixes, files refreshed
async function describeUpdate() {
  const stored = (await metaGet('versions')) || {};
  const storedBuild = await metaGet('build');
  const storedRelease = await metaGet('release');
  const buckets = versions
    .describe()
    .filter((b) => stored[b.id] !== undefined && stored[b.id] !== b.version)
    .map((b) => ({ id: b.id, label: b.label, from: stored[b.id], to: b.version }));
  let kind = 'minor';
  if (buckets.length) kind = 'major';
  else if (storedRelease && storedRelease !== VERSIONS.release) kind = 'release';
  else if (storedBuild === BUILD) kind = 'none';
  return {
    kind,
    buckets,
    build: { from: storedBuild || null, to: BUILD },
    release: { from: storedRelease || null, to: VERSIONS.release },
  };
}

function jobsFor(id) {
  if (id === 'dynamic') return DYNAMIC_PRECACHE.map((path) => ({ id, path }));
  if (id === 'static') return STATIC_PRECACHE.map((path) => ({ id, path }));
  if (id === 'external')
    return EXTERNAL_PRECACHE.map((item) => ({ id, path: item.url, mode: item.mode }));
  return [];
}

// 1) download fresh copies, 2) only if that worked empty the chosen buckets, 3) write the fresh copies.
// Offline or half-broken downloads leave the old cache alone. `only` is a list of bucket ids (default: all).
async function refreshCaches(only) {
  const ids = only && only.length ? only.filter((id) => versions.buckets[id]) : versions.ids();
  const jobs = ids.flatMap(jobsFor);
  const fresh = [];
  const failed = [];
  await Promise.all(
    jobs.map(async ({ id, path, mode }) => {
      try {
        const isExternal = id === 'external';
        const response = await fetch(
          isExternal
            ? new Request(path, { mode: mode || 'cors', credentials: 'omit', cache: 'reload' })
            : new Request(path, { cache: 'reload' }),
        );
        if (isExternal && response.type === 'opaque') {
          fresh.push({ id, key: path, response }); // cannot be read, stored as is
          return;
        }
        if (!cacheable(response)) throw new Error(String(response.status));
        const body = await response.blob();
        fresh.push({
          id,
          key: isExternal ? path : keyFor(path),
          response: new Response(body, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
          }),
        });
      } catch {
        failed.push(path);
      }
    }),
  );
  const needsFiles = ids.some((id) => jobsFor(id).length);
  if (needsFiles && (!fresh.length || failed.some((path) => CRITICAL.includes(path)))) {
    return { ok: false, reason: 'download', failed };
  }

  const before = await cacheStats();
  const touched = before.buckets.filter((b) => ids.includes(b.id));
  for (const id of ids) await versions.purge(id);
  for (const { id, key, response } of fresh) await putIn(CACHES[id], key, response);
  return {
    ok: true,
    files: fresh.length,
    failed,
    clearedBytes: touched.reduce((n, b) => n + b.bytes, 0),
    clearedEntries: touched.reduce((n, b) => n + b.entries, 0),
  };
}

/* ---------------------------------------------------------------------------------------------
 * Push notifications
 *
 * Payload (JSON): { "title": "...", "body": "...", "url": "/portfolio/#work", "tag": "optional" }
 * ------------------------------------------------------------------------------------------- */
function safeTarget(raw) {
  try {
    const url = new URL(raw || '/', self.location.origin);
    return url.origin === self.location.origin ? url.href : self.location.origin + '/';
  } catch {
    return self.location.origin + '/';
  }
}

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { body: event.data.text() };
    }
  }
  const title = String(data.title || 'Aydope').slice(0, 80);
  const options = {
    body: String(data.body || '').slice(0, 300),
    icon: ICON,
    badge: BADGE,
    tag: data.tag ? String(data.tag).slice(0, 60) : undefined,
    renotify: Boolean(data.tag),
    data: { url: safeTarget(data.url) },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = safeTarget(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const same = windows.find((c) => c.url.split('#')[0] === target.split('#')[0]);
      if (same) {
        await same.focus();
        if (same.url !== target && 'navigate' in same) await same.navigate(target).catch(() => {});
        return;
      }
      if (windows.length) {
        const focused = await windows[0].focus().catch(() => null);
        if (focused && 'navigate' in focused) {
          await focused.navigate(target).catch(() => {});
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});

function urlBase64ToUint8Array(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

// Browsers can expire or rotate a push subscription: subscribe again and tell the server.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const config = await metaGet('push');
      if (!config || !config.publicKey || !config.subscribeUrl) return;
      const subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.publicKey),
      });
      await fetch(config.subscribeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: subscription.toJSON(), renewed: true }),
      });
    })().catch(() => {}),
  );
});

/* ---------------------------------------------------------------------------------------------
 * Messages from pages (see src/js/pwa.js)
 * ------------------------------------------------------------------------------------------- */
self.addEventListener('message', (event) => {
  const message = typeof event.data === 'string' ? { type: event.data } : event.data || {};
  const port = event.ports && event.ports[0];
  const reply = (payload) => {
    if (port) port.postMessage(payload);
  };

  switch (message.type) {
    case 'SKIP_WAITING':
      self.skipWaiting();
      break;

    case 'GET_VERSION':
      event.waitUntil(
        (async () => {
          const pending = await idbSafe('outbox', 'readonly', (st) => st.count(), 0);
          const cached = await idbSafe('responses', 'readonly', (st) => st.count(), 0);
          reply({
            release: VERSIONS.release,
            build: BUILD,
            forceReset: FORCE_RESET,
            buckets: versions.describe(),
            outbox: pending,
            apiResponses: cached,
          });
        })(),
      );
      break;

    case 'ENSURE_CACHES':
      // Self heal: downloads only the files that are missing (cheap when everything is there).
      event.waitUntil(
        precache(false).then(
          () => reply({ ok: true }),
          () => reply({ ok: false }),
        ),
      );
      break;

    case 'GET_UPDATE_INFO':
      event.waitUntil(describeUpdate().then(reply, () => reply({ kind: 'minor', buckets: [] })));
      break;

    case 'GET_CACHE_STATS':
      event.waitUntil(cacheStats().then(reply, () => reply(null)));
      break;

    case 'REFRESH_CACHES':
      event.waitUntil(
        refreshCaches(message.buckets).then(reply, (err) =>
          reply({ ok: false, reason: String(err && err.message) }),
        ),
      );
      break;

    case 'CLEAR_CACHES':
      event.waitUntil(versions.purgeAll().then(() => reply({ cleared: true })));
      break;

    case 'QUEUE_MESSAGE':
      event.waitUntil(queueMessage(message.text).then(reply));
      break;

    case 'FLUSH_OUTBOX':
      event.waitUntil(
        flushOutbox().then(
          (sent) => reply({ ok: true, sent }),
          (err) => reply({ ok: false, error: String(err && err.message) }),
        ),
      );
      break;

    case 'SET_PUSH_CONFIG':
      event.waitUntil(
        metaSet('push', { publicKey: message.publicKey, subscribeUrl: message.subscribeUrl }).then(
          () => reply({ ok: true }),
        ),
      );
      break;

    default:
      break;
  }
});
