# Aydope - Web Design and MERN Stack Development

[![Website](https://img.shields.io/badge/Portfolio-aydope.github.io-0ea5e9?style=for-the-badge&logo=google-chrome&logoColor=white)](https://aydope.github.io/)
[![GitHub](https://img.shields.io/badge/GitHub-aydope-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/aydope)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Amin_Sadeghi-0a66c2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/mohammad-amin-sadeghi)

---

## About Me

I'm a MERN Stack Developer focused on building modern web applications using JavaScript, TypeScript, Node.js, Express.js, React, and MongoDB.

My main focus is backend development, especially building REST APIs, authentication systems, database-driven applications, and real-time features. I also work with React and enjoy building complete products from the backend to the frontend.

I’ve built several projects to develop my practical experience, including REST APIs, authentication systems, management platforms, and web applications. I care about clean code, good architecture, problem-solving, and building things that are actually useful.

I’m currently looking for an opportunity where I can contribute to real-world projects, work with a development team, and continue growing as a developer.

---

## Featured Projects

- peek - Node.js static file server
- mokat - A professional logging and timeout utility for Node.js. Built with TypeScript, and - full type support.
- farmaan - Persian task mastery, beautifully simple
- snakid - Snakid, a modern classic Snake game

---

## Iranian Platforms

Due to internet restrictions in Iran, you can also find me on:

- **Bale:** [ble.ir/Aydope](https://ble.ir/Aydope)
- **Eitaa:** [eitaa.com/aydope](https://eitaa.com/aydope)

---

## License

This project is open source and available under the [MIT License](LICENSE).

---

<p align="center">Made with ❤️ by  (Mohammad Amin Sadeghi) Aydope</p>

## Site structure

- `/` is the web design services landing page (`index.html`), English only.
- `/portfolio/` is the developer portfolio (`portfolio/index.html`, `src/js/app.js`, `src/styles/style.css`).
- `/cache/` lets visitors see and clear what the site stores on their device. `/offline.html` and `/404.html` are the fallback pages.
- `/robots.txt` and `/sitemap.xml` cover crawling.
- `sw.js` and `manifest.json` stay at the root so the service worker scope is the whole site.

Everything is plain static HTML, CSS and JS. There is **no build step and no generator**: edit the files, commit, and GitHub Pages serves them as they are.

## Editing

- **Landing page text:** edit `index.html` directly (sections are in this order: header, hero, intro, band, work, services, process, FAQ, contact, footer). The JSON-LD block in `<head>` holds the structured data (services, FAQ); keep it in step with the visible text.
- **New page or changed assets:** bump the `?v=` query on the changed file in the HTML (it only matters for the browser's HTTP cache) and bump `static` / `dynamic` in `sw.js` if you need every visitor to drop the old cache (see Service worker below).
- **Styles:** `src/styles/landing.css` uses design tokens (`--bg`, `--ink`, `--card`, `--link`, ...) defined at the top, with dark, high-contrast and text-size variants. Change a token there instead of hard-coding colors.
- **Behaviour:** `landing.js` (scroll engine, reveals, menu, form), `ui.js` (display settings, project quick view, section dots, back to top, counters, copy/share, FAQ tools, offline banner, install button, form draft), `hero3d.js` (3D scene), `pwa.js` + `sw.js` (offline), `form-validate.js` (forms).
- The portfolio uses Tailwind from the CDN (`https://cdn.tailwindcss.com/3.4.17`, config inline in `portfolio/index.html`). The service worker keeps a copy, so it also works offline after the first visit.

## Features on the landing page

- **Display settings** (menu, footer, or the sun/moon button in the header): theme (auto, light, dark), text size, reduce motion, high contrast. Saved on the device and applied before the first paint, so there is no flash.
- **Accessibility:** two skip links, focus moves to the target of in-page links, native `<dialog>` for modals (focus trap, Esc), `aria-current` on the section dots and menu, live regions for copy/theme/offline messages, validated forms with per-field errors, `prefers-reduced-motion`, `prefers-contrast` and `forced-colors` support, a pause button for the 3D animation.
- **Motion:** staggered reveals, word-by-word headings, scroll-scrubbed intro text, parallax images, stacked process cards, count-up numbers, card spotlight and tilt, magnetic buttons, and smooth cross-page transitions (View Transitions API, ignored where unsupported).
- **Practical bits:** project quick view with next/previous, copy email, share (where the browser has it), Tehran local time, contact form with timeline and reply channel, auto-saved draft and character counter, an accordion FAQ (one answer open at a time) with deep links (`#faq-3`), back to top with progress ring, offline banner, install button when the browser offers it.

## Landing page 3D hero

The landing hero uses `src/js/hero3d.js` with a vendored Three.js r128 build in `src/js/vendor/`. It loads after first paint and is skipped when WebGL is unavailable (CSS orbs are shown instead).

## Forms

`src/js/form-validate.js` is the shared accessible validator used by the landing contact form and both portfolio forms (contact and consultation). It adds per-field messages with `aria-invalid` and `aria-describedby`, an error summary, a honeypot and a minimum fill time.

## Logo

The logo is the chrome "A" mark in `src/assets/logo/` (favicons, app icons, social image `aydope-og-image-1200x630.png`). Change the files and bump the `?v=` on the icon links in the HTML so browsers fetch the new ones.

## Service worker

`sw.js` is a hand written worker (no build step). Both the landing page and the portfolio register it through `src/js/pwa.js`.

### Shipping an update: the BUILD line

Near the top of `sw.js` there is one line:

```js
const BUILD = '2026-12-16.1';
```

Change it to anything (even edit a comment anywhere in `sw.js`) and deploy. Browsers re-check `sw.js` on every visit, so each visitor installs the new worker, re-downloads every file it precaches, and sees the "new version" prompt (the portfolio shows a modal, the landing page a toast). You do **not** have to touch `VERSIONS` for that. The build is shown on the `/cache/` page and recorded in its history.

Use the bucket versions below only when you also want the old cached copies **deleted** (for example after removing or renaming files).

### Version manager

At the top of `sw.js` there is one object to edit, and a `VersionManager` class below it does the bookkeeping:

```js
const VERSIONS = {
  release: '2026.12.13',   // label shown on the /cache/ page
  forceReset: false,       // emergency kill switch
  buckets: {
    static:   { version: 1, kind: 'cache', ... },  // own CSS, JS, fonts, images, icons
    dynamic:  { version: 1, kind: 'cache', ... },  // HTML pages and the offline page
    external: { version: 1, kind: 'cache', ... },  // Tailwind CDN, Google Fonts, icons
    data:     { version: 1, kind: 'idb',   ... },  // API answers in IndexedDB
  },
};
```

Each bucket has its own version, so one kind of cache can be refreshed without dropping the others. Cache names are `aydope-<bucket>-v<number>`. Bump a number and deploy: on the next activation every visitor's browser deletes that bucket (and only that bucket) and downloads the new files. `VersionManager` also remembers what each browser installed and keeps a short history that the `/cache/` page shows.

| Situation                                     | Do this                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Static files are stale or broken for everyone | `static: { version: 2 ...`                                                                             |
| Pages / HTML                                  | bump `dynamic`                                                                                         |
| Tailwind CDN, fonts, icons                    | bump `external`                                                                                        |
| Stored API answers                            | bump `data`                                                                                            |
| Everything is broken                          | bump all four, or set `forceReset: true`, deploy, fix, set it back to `false`                          |
| One browser (yours, a customer's)             | open the site with `?clear-cache=1` (caches and worker) or `?clear-cache=all` (also deletes IndexedDB) |

### Visitors can clear the cache themselves

- **Menu button:** the landing menu and the portfolio header have a refresh button. It first checks for a new version: if there is one it shows the update modal, otherwise it downloads fresh copies of everything and reloads.
- **/cache/ page:** shows the release, what is stored per bucket (files, size, version), the browser's storage estimate, unsent messages and the version history. It can refresh everything or a single bucket, check for updates, and turn offline mode off and on again (the choice is remembered).
- The old copies are only deleted after the new ones were downloaded, so offline or a failed download never leaves the visitor without a cache. Unsent messages are never deleted.

`sw.js` itself is never cached: pages register it with `updateViaCache: 'none'` (GitHub Pages sends `max-age=600` for everything), and the worker ignores `/sw.js` and `/sw-*` in its fetch handler. Cache keys ignore `?v=` query strings. If a cache is emptied behind the worker's back, the page asks the worker to top up the missing files on the next visit.

### How network first stays safe

- Pages are revalidated with the server on every visit (`cache: 'no-cache'`, so GitHub Pages' 10 minute `max-age` is never trusted), then saved. If the network is slow (3 s) or down, the saved copy is shown. `/portfolio` and `/portfolio/` are treated as the same page.
- Scripts and styles that carry a `?v=` cache buster are saved and matched under that exact URL. A slow network can never pair a new page with old code: if the exact version is not saved, the worker waits for the network. Only when fully offline is any saved copy of the file used.
- Only real answers are saved: status 200, no redirect, and the right content type (a captive portal or error page that answers `200 text/html` is never stored as a script or style; 5xx answers fall back to the saved copy).
- A 404 from the server removes every saved copy of that path, so deleted files do not live on in the cache. The static bucket is capped at 300 entries.
- Navigation preload is off on purpose: preload requests use the HTTP cache and would be up to 10 minutes stale.

### What it does

- Pages: network first (3 s timeout), cached copy when slow or offline, `/offline.html` as the last resort.
- Scripts, styles, JSON: network first; images and fonts: stale while revalidate; Tailwind, Google Fonts and jsDelivr: stale while revalidate in the `external` bucket (max 80 entries).
- `api.github.com` GET requests are stored in IndexedDB (7 day TTL, 40 entries). When the API is slow, rate limited (403) or you are offline, the last good response is served with the header `x-aydope-source: indexeddb`.
- Background Sync: if a contact or consultation message cannot be sent, it is stored in the IndexedDB outbox and sent later (even with the tab closed). Browsers without Background Sync retry when the connection returns or on the next visit. Messages older than 3 days are dropped; permanent 4xx errors are dropped immediately.
- Periodic Background Sync refreshes the app shell for installed PWAs (Chrome, where the permission is granted).

### Push notifications

The worker already handles `push`, `notificationclick` (same-origin targets only) and `pushsubscriptionchange`. Push stays off until you add a server side:

1. Generate keys: `npx web-push generate-vapid-keys`.
2. Put the **public** key in `PUSH_PUBLIC_KEY` and an endpoint that stores subscriptions in `PUSH_SUBSCRIBE_URL` (top of `src/js/pwa.js`). The endpoint receives `POST {"subscription": {...}}` (and `{"unsubscribe": true, "endpoint": "..."}`).
3. Add a button that calls `AydopePWA.enablePush()` (it must run from a click so the browser may show the permission prompt).
4. Send with the private key, for example with the `web-push` package, using a JSON payload: `{"title": "...", "body": "...", "url": "/portfolio/#work", "tag": "optional"}`.

### Page API (`window.AydopePWA`)

`info()`, `cacheStats()`, `refreshCaches(buckets?)`, `queueMessage(text)`, `flushOutbox()`, `clearCaches()`, `hardReset(all)`, `disableOffline()`, `enableOffline()`, `pushState()`, `enablePush()`, `disablePush()`. Update prompts: when a new worker is waiting, both pages show a tip (Minor / Major / Update available) next to the refresh button and a modal that lists what changes and asks whether to update now.
