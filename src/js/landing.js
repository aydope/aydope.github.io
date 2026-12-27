const NOTIFY_ENDPOINT = 'https://adotp.awaitbe.workers.dev/';
const NOTIFY_TIMEOUT_MS = 3000;
const CONTACT_EMAIL = 'amin0xa1b@gmail.com';
const MOTION_KEY = 'aydope-motion-paused';

const root = document.documentElement;
const reduceMotion =
  matchMedia('(prefers-reduced-motion: reduce)').matches || root.dataset.motion === 'reduce';
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

$('#year').textContent = new Date().getFullYear();

// ---- Motion preference: one switch pauses every looping animation (WCAG 2.2.2) ---------------
function readPref() {
  try {
    return localStorage.getItem(MOTION_KEY) === '1';
  } catch {
    return false;
  }
}
function writePref(paused) {
  try {
    localStorage.setItem(MOTION_KEY, paused ? '1' : '0');
  } catch {
    /* storage can be blocked; the choice then lasts for this visit only */
  }
}
let paused = reduceMotion || readPref();
const motionBtn = $('.motion');
function applyMotion() {
  root.classList.toggle('still', paused);
  if (motionBtn) {
    motionBtn.setAttribute('aria-pressed', String(paused));
    $('.mt', motionBtn).textContent = paused ? motionBtn.dataset.play : motionBtn.dataset.pause;
  }
  window.dispatchEvent(new CustomEvent('aydope:motion', { detail: { paused } }));
}
if (motionBtn && !reduceMotion) {
  motionBtn.hidden = false;
  motionBtn.addEventListener('click', () => {
    paused = !paused;
    writePref(paused);
    applyMotion();
  });
}
window.aydopeMotionPaused = () => paused;
applyMotion();

// ---- Menu (full screen overlay; the page behind is inert while it is open) -----------------------
const header = $('#top');
const menu = $('#menu');
const nav = $('#nav');
const behind = [$('#main'), $('.foot'), $('.progress')].filter(Boolean);

function setMenu(open) {
  if (open) header.classList.remove('dark');
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? menu.dataset.close : menu.dataset.open);
  nav.classList.toggle('open', open);
  root.classList.toggle('menu-open', open);
  behind.forEach((el) => (el.inert = open));
  if (open) setTimeout(() => $('a', nav)?.focus({ preventScroll: true }), 120);
}
menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
nav.addEventListener('click', (e) => {
  if (e.target.closest('a')) setMenu(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('open')) {
    setMenu(false);
    menu.focus();
  }
});

// ---- Word splitting for headings and the scrubbed intro paragraph ------------------------------------
function splitWords(el) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let i = 0;
  const words = [];
  for (const node of nodes) {
    const frag = document.createDocumentFragment();
    for (const part of node.textContent.split(/(\s+)/)) {
      if (!part.trim()) {
        frag.append(part);
        continue;
      }
      const outer = document.createElement('span');
      const inner = document.createElement('span');
      outer.className = 'w';
      inner.textContent = part;
      inner.style.setProperty('--i', String(Math.min(i++, 16)));
      outer.append(inner);
      frag.append(outer);
      words.push(outer);
    }
    node.replaceWith(frag);
  }
  el.classList.add('is-split');
  return words;
}

// ---- Reveal on scroll: staggered fade-up for cards, rows, fields and footer columns -----------------------
const REVEAL = [
  '.intro .eyebrow',
  '.intro-act > *',
  '.head > *',
  '.proj',
  '.more',
  '.about-t > p',
  '.sv-l',
  '.svc li',
  '.world .eyebrow',
  '.chips li',
  '.incl-l',
  '.incl li',
  '.faq details',
  '.cta .eyebrow',
  '.ct-info > *',
  '.quick li',
  '.form .field',
  '.row2',
  '.form .pillb',
  '.foot-g > div',
  '.foot-b p',
  '.stats > div',
  '.faq-tools',
];
const reveals = [];
if (!reduceMotion) {
  for (const sel of REVEAL) {
    $$(sel).forEach((el) => {
      const sibs = [...el.parentElement.children].filter((c) => c.matches(sel));
      el.style.setProperty('--d', `${Math.min(sibs.indexOf(el), 7) * 70}ms`);
      el.setAttribute('data-rv', '');
      reveals.push(el);
    });
  }
}
const seen = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in');
      seen.unobserve(entry.target);
    }
  },
  { threshold: 0.15, rootMargin: '0px 0px -6% 0px' },
);
reveals.forEach((el) => seen.observe(el));
$$('[data-split]').forEach((el) => {
  splitWords(el);
  if (reduceMotion) el.classList.add('in');
  else seen.observe(el);
});

const scrubEl = $('[data-scrub]');
const scrubWords = scrubEl && !reduceMotion ? splitWords(scrubEl) : [];

// ---- One scroll loop drives every scroll-linked effect ----------------------------------------------------
const hero = $('[data-hero]');
const progress = $('.progress');
const darkSections = $$('.world, .cta, .foot');
const parallax = $$('[data-par]');
const progressive = $$('[data-prog]');
const reelBtn = $('.reel');
const steps = $$('.steps li');
const cta = $('.cta');
const wide = matchMedia('(min-width: 961px)');
const live = new Set([
  ...parallax,
  ...progressive,
  ...steps,
  ...(scrubEl ? [scrubEl] : []),
  ...(cta ? [cta] : []),
]);
const inView = new Set();

if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => (e.isIntersecting ? inView.add(e.target) : inView.delete(e.target))),
    { rootMargin: '25% 0px' },
  );
  live.forEach((el) => io.observe(el));
} else {
  live.forEach((el) => inView.add(el));
}

function update() {
  const vh = innerHeight;
  const y = scrollY;
  const max = Math.max(1, root.scrollHeight - vh);

  progress.style.setProperty('--sp', (y / max).toFixed(4));
  header.classList.toggle('scrolled', y > 40);

  // header colour follows the section behind it
  const tone = darkSections.some((el) => {
    const r = el.getBoundingClientRect();
    return r.top <= 44 && r.bottom >= 44;
  });
  header.classList.toggle('dark', tone && !nav.classList.contains('open'));

  if (hero && y < vh * 1.3) {
    const hp = clamp(y / (hero.offsetHeight * 0.85));
    hero.style.setProperty('--hp', hp.toFixed(3));
    window.aydopeHeroP = hp;
  }

  if (reduceMotion) return;

  // read first, write after: avoids layout thrash
  const reads = [];
  for (const el of inView) reads.push([el, el.getBoundingClientRect()]);
  for (const [el, r] of reads) {
    const center = (r.top + r.height / 2 - vh / 2) / vh;
    if (el.hasAttribute('data-par')) {
      el.style.setProperty('--py', `${(-center * parseFloat(el.dataset.par) * 100).toFixed(1)}px`);
    }
    if (el.hasAttribute('data-prog')) {
      el.style.setProperty('--p', clamp((vh - r.top) / (vh + r.height)).toFixed(4));
    }
    if (el === scrubEl) {
      const p = clamp((vh * 0.85 - r.top) / (vh * 0.55 + r.height * 0.6));
      const n = scrubWords.length;
      scrubWords.forEach((w, i) =>
        w.style.setProperty('--o', (0.5 + 0.5 * clamp((p * (n + 4) - i) / 3)).toFixed(3)),
      );
    }
    if (el === cta) el.style.setProperty('--cp', `${(-center * 90).toFixed(0)}px`);
  }
  if (reelBtn) reelBtn.style.setProperty('--rot', String(Math.round(y * 0.12)));

  // stacked process cards: the ones underneath shrink slightly as the next card slides over them
  if (wide.matches) {
    steps.forEach((li, i) => {
      const next = steps[i + 1];
      if (!next) return;
      const h = li.offsetHeight;
      const t = clamp(
        1 - (next.getBoundingClientRect().top - li.getBoundingClientRect().top - 16) / h,
      );
      li.style.setProperty('--sc', (1 - 0.06 * t).toFixed(4));
    });
  } else {
    steps.forEach((li) => li.style.removeProperty('--sc'));
  }
}

let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    update();
  });
}
addEventListener('scroll', schedule, { passive: true });
addEventListener('resize', schedule);
addEventListener('load', schedule);
update();

// ---- Magnetic pills and the "View" bubble (fine pointers only) -------------------------------------------------
if (finePointer && !reduceMotion) {
  $$('.pillb-lg, .reel, .top-cta, .orb').forEach((el) => {
    el.setAttribute('data-mag', '');
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
      const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
      el.style.transform = `translate3d(${(dx * 14).toFixed(1)}px, ${(dy * 14).toFixed(1)}px, 0)`;
    });
    el.addEventListener('pointerleave', () => (el.style.transform = ''));
  });

  const cursor = $('.cursor');
  if (cursor) {
    const label = cursor.firstElementChild;
    let x = 0,
      y = 0,
      cx = 0,
      cy = 0,
      running = false;
    const loop = () => {
      cx += (x - cx) * 0.2;
      cy += (y - cy) * 0.2;
      cursor.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      running = Math.abs(x - cx) + Math.abs(y - cy) > 0.5;
      if (running) requestAnimationFrame(loop);
    };
    addEventListener(
      'pointermove',
      (e) => {
        x = e.clientX;
        y = e.clientY;
        const t = e.target.closest && e.target.closest('[data-cursor]');
        cursor.classList.toggle('on', Boolean(t));
        if (t) label.textContent = t.dataset.cursor;
        if (!running) {
          running = true;
          requestAnimationFrame(loop);
        }
      },
      { passive: true },
    );
  }
}

// ---- 3D hero: loaded when the browser is idle, skipped without WebGL ------------------------------------------
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
}
function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}
if (hasWebGL()) {
  const go = () =>
    loadScript('/src/js/vendor/three.min.js?v=128')
      .then(() => loadScript('/src/js/hero3d.js?v=2'))
      .catch(() => {});
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1500 });
  else setTimeout(go, 300);
}

// ---- Contact form --------------------------------------------------------------------------------------------------
// Same Telegram relay as the portfolio form. If it is unreachable (for example
// without a VPN in Iran) the visitor gets a mailto link instead of a dead end.
async function send(text) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NOTIFY_TIMEOUT_MS);
  try {
    const res = await fetch(NOTIFY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    });
    const data = res.ok ? await res.json() : null;
    return Boolean(data && data.ok);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

const form = $('#cf');
const statusEl = $('#cf-status');
const validator = window.FormValidator.attach(form, {
  'cf-name': { type: 'name' },
  'cf-email': { type: 'email' },
  'cf-type': { type: 'select' },
  'cf-when': { type: 'select' },
  'cf-reply': { type: 'select' },
  'cf-msg': { type: 'message' },
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  statusEl.textContent = '';
  if (!validator.validate()) return;
  const t = form.dataset;

  if (validator.isBot()) {
    // pretend it worked: gives bots nothing to react to
    validator.reset();
    statusEl.textContent = t.sent;
    return;
  }

  const v = validator.values();
  const name = v['cf-name'],
    email = v['cf-email'],
    type = v['cf-type'],
    message = v['cf-msg'];
  const when = v['cf-when'],
    reply = v['cf-reply'];
  const button = $('button[type="submit"]', form);
  button.disabled = true;
  form.setAttribute('aria-busy', 'true');
  statusEl.textContent = t.sending;

  const text = `${t.title} (${type})\n${name} (${email})\nTimeline: ${when}\nReply via: ${reply}\n\n${message}`;
  if (await send(text)) {
    validator.reset();
    statusEl.textContent = t.sent;
    form.dispatchEvent(new CustomEvent('aydope:sent', { bubbles: true }));
  } else {
    const subject = encodeURIComponent(`${t.title}: ${name}`);
    const body = encodeURIComponent(
      `${message}\n\n${type}, ${when}\nReply via: ${reply}\n${name} (${email})`,
    );
    const queued = window.AydopePWA ? await window.AydopePWA.queueMessage(text) : false;
    const link = document.createElement('a');
    link.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
    link.textContent = t.mail;
    link.className = 'link';
    statusEl.textContent = '';
    statusEl.append(`${queued ? t.queued : t.fail} `, link, ` ${t.or} ${CONTACT_EMAIL}`);
  }
  button.disabled = false;
  form.removeAttribute('aria-busy');
});

// A message that was stuck in the service worker outbox has now been delivered.
window.addEventListener('aydope:outbox-flushed', () => {
  statusEl.textContent = form.dataset.delivered;
});
