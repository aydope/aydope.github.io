/* Page side of the service worker (shared by the landing page and the portfolio).
 *
 *   - registers /sw.js (never served from the HTTP cache) and keeps checking for updates
 *   - when an update is waiting it shows a tip (Minor / Major / Update available) next to the refresh
 *     button and a modal that explains what changes and asks whether to update now
 *   - hard reset from the address bar:   /?clear-cache=1   (caches + worker)
 *                                        /?clear-cache=all (also deletes the IndexedDB database)
 *   - any element with data-cache-refresh clears every cache and downloads the latest version
 *     (the refresh button in the menu); the full tools live on the /cache/ page (src/js/cache-page.js)
 *   - window.AydopePWA: queueMessage(), flushOutbox(), cacheStats(), refreshCaches(), ...
 *
 * Push needs a VAPID public key and a subscribe endpoint, fill in the two constants below.
 */
(function () {
  'use strict';

  /* ---- Push configuration (leave empty to keep push switched off) ---- */
  const PUSH_PUBLIC_KEY = '';
  const PUSH_SUBSCRIBE_URL = '';

  const CACHE_PREFIX = 'aydope-';
  const DB_NAME = 'aydope-sw';
  const PERIODIC_TAG = 'aydope-refresh';
  const UPDATE_CHECK_MS = 5 * 60 * 1000;
  const OFF_KEY = 'aydope-sw-off'; // set by a FORCE_RESET (this visit only)
  const USER_OFF_KEY = 'aydope-offline-disabled'; // chosen by the visitor in the cache panel

  const supported = 'serviceWorker' in navigator;
  const api = {};
  window.AydopePWA = api;

  /* ---------------------------------------------------------------------------------------- */
  async function hardReset(everything) {
    try {
      const active = supported && navigator.serviceWorker.controller;
      if (active) await ask({ type: 'CLEAR_CACHES' }, 3000).catch(() => null);
    } catch {
      /* continue with the page side cleanup */
    }
    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith(CACHE_PREFIX)).map((n) => caches.delete(n)),
      );
    }
    if (supported) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if (everything && 'indexedDB' in window) {
      await new Promise((resolve) => {
        const req = indexedDB.deleteDatabase(DB_NAME);
        req.onsuccess = req.onerror = req.onblocked = () => resolve();
      });
    }
  }

  function clearParam() {
    const url = new URL(location.href);
    url.searchParams.delete('clear-cache');
    return url.pathname + url.search + url.hash;
  }

  const resetParam = new URLSearchParams(location.search).get('clear-cache');
  if (resetParam !== null) {
    hardReset(resetParam === 'all').finally(() => location.replace(clearParam()));
    return;
  }
  api.hardReset = (everything = false) => hardReset(everything).then(() => location.reload());

  if (!supported) {
    api.supported = false;
    api.queueMessage = async () => false;
    api.flushOutbox = async () => false;
    return;
  }
  api.supported = true;

  /* ---------------------------------------------------------------------------------------- */
  // Request/response over a MessageChannel with a timeout.
  async function ask(message, timeout = 4000) {
    const existing = await navigator.serviceWorker.getRegistration();
    if (!existing) throw new Error('no registration');
    const registration = existing.active
      ? existing
      : await withTimeout(navigator.serviceWorker.ready, timeout);
    const worker = registration.active;
    if (!worker) throw new Error('no active worker');
    return askWorker(worker, message, timeout);
  }

  // Same, for one specific worker (the one that is waiting to take over, for example)
  function askWorker(worker, message, timeout = 4000) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => reject(new Error('worker did not answer')), timeout);
      channel.port1.onmessage = (event) => {
        clearTimeout(timer);
        resolve(event.data);
      };
      worker.postMessage(message, [channel.port2]);
    });
  }

  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
    ]);
  }

  api.info = () => ask({ type: 'GET_VERSION' }).catch(() => null);
  api.clearCaches = () =>
    ask({ type: 'CLEAR_CACHES' }).then(
      () => true,
      () => false,
    );
  api.queueMessage = (text) =>
    ask({ type: 'QUEUE_MESSAGE', text }).then(
      (r) => Boolean(r && r.queued),
      () => false,
    );
  api.flushOutbox = () =>
    ask({ type: 'FLUSH_OUTBOX' }, 12000).then(
      (r) => Boolean(r && r.ok),
      () => false,
    );

  /* ---------------------------------------------------------------------------------------- */
  const TOAST_CSS = `
.sw-toast{position:fixed;inset:auto 1rem 1rem auto;z-index:2147483000;display:flex;align-items:center;gap:.8rem;max-width:calc(100vw - 2rem);
  padding:.6rem .6rem .6rem 1.2rem;border-radius:999px;background:#0a0a12;color:#fff;font:600 .9375rem/1.3 system-ui,sans-serif;
  box-shadow:0 1rem 2.5rem rgba(10,10,18,.35);border:1px solid rgba(255,255,255,.18)}
.sw-toast.err{background:#7a0f26}
.sw-toast button{min-height:2.5rem;padding:0 1rem;border:0;border-radius:999px;background:#1a2ffb;color:#fff;font:inherit;cursor:pointer}
.sw-toast button:disabled{opacity:.6}
.sw-toast .sw-dismiss{width:2.5rem;padding:0;background:rgba(255,255,255,.16);font-size:1.25rem;line-height:1}
@media (prefers-reduced-motion:no-preference){.sw-toast{animation:sw-rise .5s cubic-bezier(.16,1,.3,1)}}
@keyframes sw-rise{from{opacity:0;transform:translateY(1rem)}}
.upd-tip{border:0;border-radius:999px;padding:.4rem .85rem;background:#1a2ffb;color:#fff;font:600 .8125rem/1.2 system-ui,sans-serif;cursor:pointer;white-space:nowrap;box-shadow:0 .5rem 1.4rem rgba(0,0,0,.28)}
.upd-tip[hidden]{display:none}
.upd-tip[data-kind=major]{background:#c4143a}
.upd-tip[data-kind=release]{background:#0f7a46}
.upd-tip:focus-visible{outline:2px solid #fff;outline-offset:2px;box-shadow:0 0 0 4px #1a2ffb}
.upd-tip.floating{position:absolute;top:calc(100% + .7rem);right:0;z-index:70;animation:upd-pop .6s cubic-bezier(.16,1,.3,1)}
.upd-tip.floating::before{content:'';position:absolute;top:-.3rem;right:1rem;width:.7rem;height:.7rem;background:inherit;transform:rotate(45deg);border-radius:.15rem}
@keyframes upd-pop{from{opacity:0;transform:translateY(-.5rem) scale(.9)}}
.has-update{position:relative}
.has-update::after{content:'';position:absolute;top:.15rem;right:.15rem;width:.6rem;height:.6rem;border-radius:50%;background:#e8324f;box-shadow:0 0 0 2px #07070d}
.aud{--bg:#fff;--fg:#0a0a12;--mut:#5b5e73;--line:rgba(10,10,18,.14);--acc:#1a2ffb;--soft:#eef0f8;box-sizing:border-box;width:min(28rem,calc(100vw - 1.5rem));padding:0;border:0;border-radius:1.5rem;background:var(--bg);color:var(--fg);font:500 .9375rem/1.5 system-ui,sans-serif;box-shadow:0 2rem 5rem rgba(0,0,0,.4)}
.aud[data-theme=dark]{--bg:#16161f;--fg:#f4f5fb;--mut:#a9acc4;--line:rgba(255,255,255,.16);--acc:#9aa5ff;--soft:#242434}
.aud::backdrop{background:rgba(5,5,11,.6);backdrop-filter:blur(4px)}
.aud *{box-sizing:border-box}
.aud-in{padding:1.5rem}
.aud-kind{display:inline-block;margin:0 0 .8rem;padding:.25rem .75rem;border-radius:999px;background:#1a2ffb;color:#fff;font-size:.8125rem;font-weight:700}
.aud[data-kind=major] .aud-kind{background:#c4143a}
.aud[data-kind=release] .aud-kind{background:#0f7a46}
.aud h2{margin:0 0 .5rem;font-size:1.5rem;font-weight:700;letter-spacing:-.03em;line-height:1.15}
.aud p{margin:0}
.aud p.aud-kind{margin-bottom:.8rem}
.aud-text{color:var(--mut)}
.aud-list{margin:1rem 0 0;padding:0;list-style:none;display:grid;gap:.4rem}
.aud-list li{padding:.55rem .8rem;border-radius:.8rem;background:var(--soft);font-size:.875rem;font-variant-numeric:tabular-nums}
.aud-actions{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:1.4rem}
.aud button{min-height:2.75rem;padding:0 1.3rem;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--fg);font:inherit;font-weight:600;cursor:pointer}
.aud button:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.aud .aud-primary{border-color:transparent;background:#1a2ffb;color:#fff}
.aud button:disabled{opacity:.6;cursor:wait}
.aud-status{min-height:1.4rem;margin-top:.8rem!important;color:var(--mut);font-size:.875rem}
@media (prefers-reduced-motion:no-preference){.aud[open]{animation:sw-rise .45s cubic-bezier(.16,1,.3,1)}}`;
  function ensureToastStyle() {
    if (document.getElementById('sw-toast-css')) return;
    const style = document.createElement('style');
    style.id = 'sw-toast-css';
    style.textContent = TOAST_CSS;
    document.head.append(style);
  }

  // One short message at the bottom of the screen (role=status, so screen readers announce it).
  function notify(message, isError) {
    ensureToastStyle();
    let toast = document.querySelector('.sw-toast.sw-note');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'sw-toast sw-note';
      toast.setAttribute('role', 'status');
      document.body.append(toast);
    }
    toast.classList.toggle('err', Boolean(isError));
    toast.textContent = message;
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => toast.remove(), isError ? 9000 : 6000);
  }

  // ---- An update is waiting: tip next to the refresh button, plus a modal that explains it ----------
  const UPDATE_KINDS = {
    major: {
      tip: 'Major update',
      title: 'Major update available',
      text: 'Parts of the site were rebuilt. Updating downloads fresh copies of the changed files and replaces the saved ones.',
    },
    release: {
      tip: 'Update available',
      title: 'A new version is available',
      text: 'A new release of the site is ready, with changes and improvements.',
    },
    minor: {
      tip: 'Minor update',
      title: 'Minor update available',
      text: 'Small fixes and improvements. It only takes a moment.',
    },
  };
  let pending = null; // { worker, info } for the worker that is waiting to take over
  let updateDialog = null;
  const SHOWN_KEY = 'aydope-update-shown';

  function isDarkPage() {
    const m = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g);
    if (!m) return false;
    const [r, g, b] = m.map(Number);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.45;
  }

  async function describeUpdate(worker) {
    try {
      const info = await askWorker(worker, { type: 'GET_UPDATE_INFO' }, 4000);
      return info && info.kind ? info : { kind: 'minor', buckets: [] };
    } catch {
      return { kind: 'minor', buckets: [] };
    }
  }

  function showTips(info) {
    ensureToastStyle();
    const label = UPDATE_KINDS[info.kind].tip;
    document.querySelectorAll('[data-update-tip]').forEach((el) => {
      el.textContent = label;
      el.dataset.kind = info.kind;
      el.setAttribute('aria-label', `${label} is ready. Show details`);
      el.hidden = false;
    });
    document.querySelectorAll('[data-cache-refresh]').forEach((button) => {
      button.classList.add('has-update');
      button.setAttribute('aria-label', `Check for updates. ${label} is ready.`);
      button.title = `${label} is ready`;
    });
  }

  function changeLines(info) {
    const lines = [];
    for (const b of info.buckets || []) lines.push(`${b.label}: v${b.from} \u2192 v${b.to}`);
    if (info.release && info.release.from && info.release.from !== info.release.to)
      lines.push(`Release: ${info.release.from} \u2192 ${info.release.to}`);
    if (info.build && info.build.to && info.build.from !== info.build.to) {
      lines.push(
        info.build.from
          ? `Build: ${info.build.from} \u2192 ${info.build.to}`
          : `Build: ${info.build.to}`,
      );
    }
    return lines;
  }

  function buildUpdateDialog() {
    ensureToastStyle();
    updateDialog = document.createElement('dialog');
    updateDialog.className = 'aud';
    updateDialog.setAttribute('aria-labelledby', 'aud-title');
    updateDialog.setAttribute('aria-describedby', 'aud-text');
    updateDialog.innerHTML =
      '<div class="aud-in">' +
      '<p class="aud-kind" id="aud-kind"></p>' +
      '<h2 id="aud-title"></h2>' +
      '<p class="aud-text" id="aud-text"></p>' +
      '<ul class="aud-list" id="aud-list" aria-label="What changes"></ul>' +
      '<div class="aud-actions"><button type="button" class="aud-primary" data-aud="update">Update now</button>' +
      '<button type="button" data-aud="later">Not now</button></div>' +
      '<p class="aud-status" id="aud-status" role="status" aria-live="polite"></p></div>';
    document.body.append(updateDialog);
    updateDialog.addEventListener('click', (event) => {
      if (event.target === updateDialog) updateDialog.close();
      const action = event.target.closest('[data-aud]');
      if (!action) return;
      if (action.dataset.aud === 'later') updateDialog.close();
      if (action.dataset.aud === 'update' && pending) {
        updateDialog.querySelectorAll('button').forEach((b) => (b.disabled = true));
        document.getElementById('aud-status').textContent = 'Updating\u2026';
        pending.worker.postMessage('SKIP_WAITING');
        setTimeout(() => location.reload(), 6000); // the page normally reloads itself when the new worker takes over
      }
    });
  }

  function openUpdateDialog() {
    if (!pending) return;
    if (!updateDialog) buildUpdateDialog();
    const { info } = pending;
    const kind = UPDATE_KINDS[info.kind];
    updateDialog.dataset.theme = isDarkPage() ? 'dark' : 'light';
    updateDialog.dataset.kind = info.kind;
    document.getElementById('aud-kind').textContent = kind.tip;
    document.getElementById('aud-title').textContent = kind.title;
    document.getElementById('aud-text').textContent = kind.text;
    document.getElementById('aud-list').innerHTML = changeLines(info)
      .map((line) => `<li>${line.replace(/[&<>"]/g, '')}</li>`)
      .join('');
    document.getElementById('aud-status').textContent = '';
    updateDialog.querySelectorAll('button').forEach((b) => (b.disabled = false));
    const note = document.querySelector('.sw-toast.sw-note');
    if (note) note.remove();
    if (!updateDialog.open) updateDialog.showModal();
    updateDialog.querySelector('.aud-primary').focus();
    try {
      sessionStorage.setItem(SHOWN_KEY, info.build ? info.build.to : '1');
    } catch {
      /* ignore */
    }
  }

  async function announceUpdate(worker, { auto } = {}) {
    const info = await describeUpdate(worker);
    if (info.kind === 'none') return false;
    pending = { worker, info };
    showTips(info);
    window.dispatchEvent(new CustomEvent('aydope:update-found', { detail: { kind: info.kind } }));
    if (auto) {
      let seen = null;
      try {
        seen = sessionStorage.getItem(SHOWN_KEY);
      } catch {
        /* ignore */
      }
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
      // once per update and visit, and never while somebody is typing in a form
      if (seen !== (info.build ? info.build.to : '1') && !typing)
        setTimeout(openUpdateDialog, 1800);
    }
    return true;
  }
  api.updatePending = () => Boolean(pending);
  api.showUpdate = openUpdateDialog;

  // Asks the browser to look for a new sw.js and waits briefly for it to finish installing.
  async function findUpdate() {
    if (pending) return true;
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration || !navigator.serviceWorker.controller) return false;
    try {
      await registration.update();
    } catch {
      return false; // offline or the server is unreachable
    }
    let worker = registration.waiting;
    if (!worker && registration.installing) {
      const installing = registration.installing;
      worker = await new Promise((resolve) => {
        const check = () => {
          if (installing.state === 'installed') resolve(registration.waiting || installing);
          else if (installing.state === 'redundant') resolve(null);
        };
        installing.addEventListener('statechange', check);
        setTimeout(() => resolve(null), 15000);
        check();
      });
    }
    return worker ? announceUpdate(worker, { auto: false }) : false;
  }

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-update-tip]')) openUpdateDialog();
  });

  /* ---------------------------------------------------------------------------------------- */
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // First install claims the page without a reload; only a real update replaces the running code.
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'FORCE_RESET_DONE') {
      // The worker wiped itself (FORCE_RESET in sw.js). Stay on the plain network site this session.
      try {
        if (!sessionStorage.getItem(OFF_KEY)) {
          sessionStorage.setItem(OFF_KEY, '1');
          location.reload();
        }
      } catch {
        /* sessionStorage blocked: the next visit simply registers again */
      }
      return;
    }
    if (event.data && event.data.type === 'OUTBOX_FLUSHED') {
      window.dispatchEvent(new CustomEvent('aydope:outbox-flushed', { detail: event.data }));
    }
  });

  // Browsers without Background Sync (Safari, Firefox) retry whenever the connection returns.
  window.addEventListener('online', () => api.flushOutbox());

  async function registerPeriodicSync(registration) {
    try {
      if (!('periodicSync' in registration)) return;
      const status = await navigator.permissions.query({ name: 'periodic-background-sync' });
      if (status.state === 'granted')
        await registration.periodicSync.register(PERIODIC_TAG, {
          minInterval: 12 * 60 * 60 * 1000,
        });
    } catch {
      /* not supported or not allowed: the app still refreshes whenever it is opened */
    }
  }

  function start() {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller)
          announceUpdate(registration.waiting, { auto: true });

        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller)
              announceUpdate(worker, { auto: true });
          });
        });

        registration.update().catch(() => {});
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') registration.update().catch(() => {});
        });
        setInterval(() => registration.update().catch(() => {}), UPDATE_CHECK_MS);

        // A revived or half-emptied cache (another tab kept the worker alive, or the browser evicted
        // part of it) is topped up with the missing files only.
        if (registration.active) registration.active.postMessage({ type: 'ENSURE_CACHES' });

        registerPeriodicSync(registration);
        api.flushOutbox(); // anything left from an earlier visit
      })
      .catch((err) => console.error('[PWA] registration failed:', err));
  }

  const read = (storage, key) => {
    try {
      return storage.getItem(key) === '1';
    } catch {
      return false;
    }
  };
  const userOff = read(localStorage, USER_OFF_KEY);
  const switchedOff = read(sessionStorage, OFF_KEY);
  const disabled = userOff || switchedOff;
  api.offlineMode = disabled ? (userOff ? 'off' : 'paused') : 'on';
  if (disabled) {
    api.queueMessage = async () => false;
    api.flushOutbox = async () => false;
  }

  if (!disabled) {
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
  }

  /* ---------------------------------------------------------------------------------------- */
  // Push notifications
  const pushSupported = 'PushManager' in window && 'Notification' in window;

  function keyToBytes(base64) {
    const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  }

  api.pushState = async () => {
    if (!pushSupported) return 'unsupported';
    if (!PUSH_PUBLIC_KEY || !PUSH_SUBSCRIBE_URL) return 'not-configured';
    if (Notification.permission === 'denied') return 'denied';
    const registration = await navigator.serviceWorker.ready;
    return (await registration.pushManager.getSubscription()) ? 'subscribed' : 'idle';
  };

  // Call from a click handler: browsers only show the permission prompt after a user gesture.
  api.enablePush = async () => {
    const state = await api.pushState();
    if (state === 'unsupported' || state === 'not-configured' || state === 'denied') return state;
    if (state === 'subscribed') return state;
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyToBytes(PUSH_PUBLIC_KEY),
    });
    const response = await fetch(PUSH_SUBSCRIBE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: subscription.toJSON() }),
    });
    if (!response.ok) {
      await subscription.unsubscribe();
      throw new Error('The subscribe endpoint rejected the subscription');
    }
    await ask({
      type: 'SET_PUSH_CONFIG',
      publicKey: PUSH_PUBLIC_KEY,
      subscribeUrl: PUSH_SUBSCRIBE_URL,
    });
    return 'subscribed';
  };

  api.disablePush = async () => {
    if (!pushSupported) return 'unsupported';
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      if (PUSH_SUBSCRIBE_URL) {
        fetch(PUSH_SUBSCRIBE_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ unsubscribe: true, endpoint: subscription.endpoint }),
        }).catch(() => {});
      }
      await subscription.unsubscribe();
    }
    return 'idle';
  };

  /* ---------------------------------------------------------------------------------------- */
  // Cache tools (used by the /cache/ page and by the refresh button in the menu)
  api.cacheStats = () => ask({ type: 'GET_CACHE_STATS' }, 20000).catch(() => null);
  // buckets: optional list such as ['static'] (default: everything)
  api.refreshCaches = (buckets) =>
    ask({ type: 'REFRESH_CACHES', buckets }, 90000).catch(() => ({ ok: false, reason: 'worker' }));

  // Turn offline mode off (removes the worker and caches and keeps it off, also on later visits) or on again.
  api.disableOffline = async () => {
    try {
      localStorage.setItem(USER_OFF_KEY, '1');
    } catch {
      /* storage blocked: the worker is still removed for now */
    }
    await hardReset(false);
    location.reload();
  };
  api.enableOffline = () => {
    try {
      localStorage.removeItem(USER_OFF_KEY);
      sessionStorage.removeItem(OFF_KEY);
    } catch {
      /* ignore */
    }
    location.reload();
  };

  // One click: empty every cache, download the new version, reload so it is used straight away.
  async function quickRefresh(button) {
    if (button.disabled) return;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      if (api.offlineMode !== 'on') {
        notify(
          'Offline mode is off, so there is no saved copy. Reloading to get the latest version.',
        );
        setTimeout(() => location.reload(), 900);
        return;
      }
      notify('Checking for updates\u2026');
      if (await findUpdate()) {
        openUpdateDialog(); // there is a new version: let the visitor decide
        return;
      }
      notify('You have the latest version. Refreshing the saved files\u2026');
      const result = await api.refreshCaches();
      if (result && result.ok) {
        notify(`Done. ${result.files} fresh files saved. Reloading\u2026`);
        setTimeout(() => location.reload(), 1200);
      } else if (result && result.reason === 'download') {
        notify(
          'Could not download the latest files. Check your connection. Your current copy was kept.',
          true,
        );
      } else {
        notify('Offline mode is not ready yet. Reload the page once and try again.', true);
      }
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-cache-refresh]');
    if (!button) return;
    event.preventDefault();
    quickRefresh(button);
  });
  const reveal = () =>
    document.querySelectorAll('[data-cache-refresh]').forEach((el) => el.removeAttribute('hidden'));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reveal);
  else reveal();
})();
