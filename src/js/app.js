document.getElementById('year').textContent = new Date().getFullYear();

const NOTIFY_ENDPOINT = 'https://adotp.awaitbe.workers.dev/';
const NOTIFY_TIMEOUT_MS = 3000;
const CONTACT_EMAIL = 'amin0xa1b@gmail.com';

function readStore(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    // Storage can be blocked (private mode); treat it as empty.
    return null;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Losing the rate limit is better than breaking the form.
  }
}

// Used when Telegram is unreachable (no VPN). The timeout is short on purpose:
// browsers only allow mailto: shortly after a click, so we also show a link
// the user can tap, which counts as a fresh click.
function fallbackToEmail(subject, body, queued = false) {
  const href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const lead = queued
    ? 'Could not send right now. It is saved and will be retried automatically.'
    : 'Could not send directly.';
  showToast(
    `${lead} <a class="underline" href="${href}">Open your email app</a> or write to ${CONTACT_EMAIL}`,
    'info',
  );
  window.location.href = href;
}

async function notifyTelegram(text) {
  if (!NOTIFY_ENDPOINT) return { ok: false };
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), NOTIFY_TIMEOUT_MS);
    const res = await fetch(NOTIFY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: controller.signal,
      keepalive: true,
    });
    clearTimeout(timeout);
    if (!res.ok) return { ok: false };
    const data = await res.json();
    return { ok: !!data.ok, desc: data.desc || '' };
  } catch {
    return { ok: false };
  }
}

// Keeps a message that could not be sent in the service worker outbox (Background Sync retries it).
async function queueForRetry(text) {
  return window.AydopePWA ? window.AydopePWA.queueMessage(text) : false;
}
window.addEventListener('aydope:outbox-flushed', () => {
  showToast('Your earlier message was delivered', 'success');
});

function showToast(message, type = 'success') {
  document.getElementById('app-toast')?.remove();

  const styles = {
    success: { icon: 'bi-check-circle-fill', iconColor: 'text-accent', stripe: 'bg-accent' },
    error: { icon: 'bi-x-circle-fill', iconColor: 'text-red-400', stripe: 'bg-red-500/80' },
    info: { icon: 'bi-info-circle-fill', iconColor: 'text-amber-400', stripe: 'bg-amber-500/80' },
  };
  const s = styles[type] || styles.info;

  const toast = document.createElement('div');
  toast.id = 'app-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.className = `fixed inset-x-4 bottom-4 z-[100]
    sm:left-auto sm:right-4 sm:w-80
    opacity-0 translate-y-3 transition-all duration-300 ease-out`;

  toast.innerHTML = `
    <div class="card relative overflow-hidden p-4 flex items-start gap-3 shadow-2xl shadow-black/40">
      <span class="absolute inset-y-0 left-0 w-1 ${s.stripe}"></span>
      <span class="w-9 h-9 rounded-md bg-muted flex items-center justify-center shrink-0 ${s.iconColor}">
        <i class="bi ${s.icon}"></i>
      </span>
      <div class="flex-1 min-w-0 pt-0.5">
        <p class="text-sm text-foreground leading-relaxed break-words">${message}</p>
      </div>
      <button class="btn-ghost !h-7 !w-7 !p-0 shrink-0" aria-label="Close">
        <i class="bi bi-x-lg text-xs"></i>
      </button>
    </div>
  `;
  document.body.appendChild(toast);

  const dismiss = () => {
    toast.classList.add('opacity-0', 'translate-y-3');
    setTimeout(() => toast.remove(), 300);
  };

  toast.querySelector('button').addEventListener('click', dismiss);
  requestAnimationFrame(() => toast.classList.remove('opacity-0', 'translate-y-3'));

  setTimeout(() => {
    if (document.getElementById('app-toast')) dismiss();
  }, 5000);
}

const RATE_LIMIT_HOURS = 24;

function rateLimitKey(formName) {
  return `aydope-ratelimit-${formName}`;
}

function getRemainingRateLimit(formName) {
  const raw = readStore(rateLimitKey(formName));
  if (!raw) return 0;
  const sentAt = Number(raw);
  if (!sentAt) return 0;
  const elapsedMs = Date.now() - sentAt;
  const limitMs = RATE_LIMIT_HOURS * 60 * 60 * 1000;
  const remainingMs = limitMs - elapsedMs;
  return remainingMs > 0 ? remainingMs : 0;
}

function markRateLimit(formName) {
  writeStore(rateLimitKey(formName), String(Date.now()));
}

function formatRemaining(ms) {
  const totalMin = Math.ceil(ms / 60000);
  const hours = Math.floor(totalMin / 60);
  const minutes = totalMin % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function checkRateLimit(formName) {
  const remaining = getRemainingRateLimit(formName);
  if (remaining <= 0) return true;
  const time = formatRemaining(remaining);
  const label = formName === 'contact' ? 'message' : 'request';
  showToast(`You've already sent a ${label} recently. Please try again in ${time}.`, 'info');
  return false;
}

const menuToggle = document.getElementById('menuToggle');
const mobileSidebar = document.getElementById('mobileSidebar');
const sidebarOverlay = document.getElementById('sidebarOverlay');
const sidebarClose = document.getElementById('sidebarClose');

function openSidebar() {
  mobileSidebar.classList.remove('translate-x-full');
  mobileSidebar.setAttribute('aria-hidden', 'false');
  sidebarOverlay.classList.remove('hidden');
  menuToggle.setAttribute('aria-expanded', 'true');
  document.body.style.overflow = 'hidden';
}

function closeSidebar() {
  mobileSidebar.classList.add('translate-x-full');
  mobileSidebar.setAttribute('aria-hidden', 'true');
  sidebarOverlay.classList.add('hidden');
  menuToggle.setAttribute('aria-expanded', 'false');
  document.body.style.overflow = '';
}

menuToggle.addEventListener('click', openSidebar);
sidebarClose.addEventListener('click', closeSidebar);
sidebarOverlay.addEventListener('click', closeSidebar);
document
  .querySelectorAll('#mobileSidebar a')
  .forEach((a) => a.addEventListener('click', closeSidebar));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    menuToggle.blur();
    closeSidebar();
  }
});

const sections = ['about', 'skills', 'work', 'services', 'github', 'now', 'faq', 'contact'].map(
  (id) => document.getElementById(id),
);
const navLinks = document.querySelectorAll('[data-nav]');
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        navLinks.forEach((l) => l.classList.toggle('active', l.dataset.nav === entry.target.id));
      }
    });
  },
  { rootMargin: '-45% 0px -50% 0px' },
);
sections.forEach((s) => s && observer.observe(s));

const contactForm = document.getElementById('contactForm');
const contactValidator = window.FormValidator.attach(contactForm, {
  'cf-name': { type: 'name' },
  'cf-email': { type: 'email' },
  'cf-msg': { type: 'message' },
});

contactForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  if (!contactValidator.validate()) return;
  if (contactValidator.isBot()) {
    // Pretend it worked so bots get nothing to react to.
    showToast('Message sent successfully', 'success');
    contactValidator.reset();
    return;
  }
  if (!checkRateLimit('contact')) return;

  const submitBtn = e.target.querySelector('button[type="submit"]');
  const originalHTML = submitBtn.innerHTML;
  submitBtn.disabled = true;
  submitBtn.innerHTML = `<span class="spinner"></span>Sending…`;

  const { 'cf-name': name, 'cf-email': email, 'cf-msg': msg } = contactValidator.values();

  const text = `📬 New portfolio contact\nName: ${name}\nEmail: ${email}\nMessage: ${msg}`;
  const result = await notifyTelegram(text);

  submitBtn.disabled = false;
  submitBtn.innerHTML = originalHTML;

  if (result.ok) {
    markRateLimit('contact');
    showToast('Message sent successfully', 'success');
    contactValidator.reset();
  } else {
    const queued = await queueForRetry(text);
    fallbackToEmail('Portfolio contact from ' + name, `${msg}\n\nFrom: ${name} (${email})`, queued);
  }
});

// Resume dialog - track (backend/frontend) then language (en/fa), handled from one object
const resumeLinks = {
  backend: {
    en: '/src/assets/resume/backend-en.pdf',
    fa: '/src/assets/resume/backend-fa.pdf',
  },
  frontend: {
    en: '/src/assets/resume/frontend-en.pdf',
    fa: '/src/assets/resume/frontend-fa.pdf',
  },
};

const resumeOverlay = document.getElementById('resumeOverlay');
const resumeStep1 = document.getElementById('resumeStep1');
const resumeStep2 = document.getElementById('resumeStep2');
const resumeStep2Sub = document.getElementById('resumeStep2Sub');
let selectedTrack = null;

function openResumeDialog() {
  selectedTrack = null;
  resumeStep1.classList.remove('hidden');
  resumeStep2.classList.add('hidden');
  resumeOverlay.classList.remove('hidden');
  resumeOverlay.classList.add('flex');
  document.body.style.overflow = 'hidden';
}
function closeResumeDialog() {
  resumeOverlay.classList.add('hidden');
  resumeOverlay.classList.remove('flex');
  document.body.style.overflow = '';
}

['resumeBtnHeader', 'resumeBtnHero', 'resumeBtnMobile'].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', openResumeDialog);
});
document.getElementById('resumeClose').addEventListener('click', closeResumeDialog);
resumeOverlay.addEventListener('click', (e) => {
  if (e.target === resumeOverlay) closeResumeDialog();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.getElementById('resumeBtnHeader').blur();
    closeResumeDialog();
  }
});

document.querySelectorAll('.resume-track').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedTrack = btn.dataset.track;
    const label = selectedTrack === 'backend' ? 'Backend' : 'Frontend';
    resumeStep2Sub.textContent = `${label} resume - pick a language.`;
    resumeStep1.classList.add('hidden');
    resumeStep2.classList.remove('hidden');
  });
});

document.getElementById('resumeBack').addEventListener('click', () => {
  resumeStep2.classList.add('hidden');
  resumeStep1.classList.remove('hidden');
});

document.querySelectorAll('.resume-lang').forEach((btn) => {
  btn.addEventListener('click', () => {
    const lang = btn.dataset.lang;
    const url = resumeLinks[selectedTrack] && resumeLinks[selectedTrack][lang];
    closeResumeDialog();
    if (url) window.open(url, '_blank');
  });
});

document.querySelectorAll('.faq-trigger').forEach((trigger) => {
  trigger.addEventListener('click', () => {
    const panel = trigger.nextElementSibling;
    const open = trigger.getAttribute('aria-expanded') === 'true';
    trigger.setAttribute('aria-expanded', String(!open));
    panel.classList.toggle('hidden', open);
    trigger.querySelector('.faq-icon').className =
      'faq-icon bi text-muted-foreground ' + (open ? 'bi-plus' : 'bi-dash');
  });
});

// fetch("https://api.github.com/users/aydope")
//   .then((r) => {
//     if (!r.ok) throw new Error("bad response");
//     return r.json();
//   })
//   .then((data) => {
//     document.getElementById("gh-repos").textContent = data.public_repos ?? "-";
//     document.getElementById("gh-followers").textContent = data.followers ?? "-";
//     document.getElementById("gh-following").textContent = data.following ?? "-";
//     if (data.created_at) {
//       document.getElementById("gh-since").textContent = new Date(data.created_at).getFullYear();
//     }
//   })
//   .catch(() => {
//     document.getElementById("github")?.classList.add("hidden");
//     document.querySelectorAll('[data-nav="github"]').forEach((l) => l.classList.add("hidden"));
//   });

const GITHUB_API_URL = 'https://api.github.com/users/aydope';

const githubSection = document.getElementById('github');
const githubError = document.getElementById('gh-error');

const showGithubError = (message) => {
  if (!githubError) return;

  githubError.textContent = message;
  githubError.classList.remove('hidden');
};
const githubFields = {
  repos: document.getElementById('gh-repos'),
  followers: document.getElementById('gh-followers'),
  following: document.getElementById('gh-following'),
  since: document.getElementById('gh-since'),

  name: document.getElementById('gh-name'),
  bio: document.getElementById('gh-bio'),
  hireable: document.getElementById('gh-hireable'),
  location: document.getElementById('gh-location'),
  twitter: document.getElementById('gh-twitter'),

  profileLink: document.getElementById('gh-profile-link'),
  avatar: document.getElementById('gh-avatar'),
};

const setText = (element, value) => {
  if (element) {
    element.textContent = value ?? '—';
  }
};

const setLink = (element, url) => {
  if (!element) return;

  if (url) {
    element.href = url;
    element.hidden = false;
  } else {
    element.removeAttribute('href');
    element.hidden = true;
  }
};

const updateGithubProfile = (user) => {
  // Repository statistics
  setText(githubFields.repos, user.public_repos);
  setText(githubFields.followers, user.followers);
  setText(githubFields.following, user.following);

  setText(githubFields.since, user.created_at ? new Date(user.created_at).getFullYear() : '—');

  // Profile information
  setText(githubFields.name, user.name);
  setText(githubFields.bio, user.bio);
  setText(githubFields.location, user.location);

  setText(
    githubFields.hireable,
    user.hireable === true
      ? 'Open to work'
      : user.hireable === false
        ? 'Not looking for work'
        : 'Availability not specified',
  );

  // Twitter / X
  const twitterUsername = user.twitter_username;

  if (twitterUsername) {
    setText(githubFields.twitter, `@${twitterUsername}`);

    setLink(githubFields.twitter, `https://x.com/${encodeURIComponent(twitterUsername)}`);

    githubFields.twitter?.setAttribute('target', '_blank');
    githubFields.twitter?.setAttribute('rel', 'noopener noreferrer');
  } else {
    setText(githubFields.twitter, '—');
    setLink(githubFields.twitter, null);
  }

  // GitHub profile URL
  setLink(githubFields.profileLink, user.html_url);

  // Avatar
  if (githubFields.avatar && user.avatar_url) {
    githubFields.avatar.src = user.avatar_url;
    githubFields.avatar.alt = `${user.login}'s GitHub avatar`;
    githubFields.avatar.hidden = false;
  }
};

const loadGithubProfile = async () => {
  if (!githubSection) return;

  try {
    const response = await fetch(GITHUB_API_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error(`GitHub API error: ${response.status} ${response.statusText}`);
    }

    const user = await response.json();

    if (!user || typeof user.login !== 'string') {
      throw new Error('Invalid GitHub API response.');
    }

    updateGithubProfile(user);
  } catch (error) {
    console.error('[GitHub] Failed to load profile:', error);

    showGithubError('Failed to load GitHub profile. Please try again later.');
  }
};

loadGithubProfile();

const lines = [
  { text: '$ whoami', pause: 350 },
  { text: 'amin@aydope - MERN developer', pause: 500, muted: false },
  { text: '', pause: 150 },
  { text: '$ cat stack.json', pause: 350 },
  { text: '  frontend  react · typescript · tailwind', pause: 250 },
  { text: '  backend   node · express · fastify · mongodb', pause: 250 },
  { text: '  learning  nest.js and next.js', pause: 500 },
  { text: '', pause: 150 },
  { text: '$ status', pause: 350 },
  { text: 'open to new opportunities ●', pause: 0 },
];

const termEl = document.getElementById('terminal');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

async function typeTerminal() {
  if (reduceMotion) {
    termEl.textContent = lines.map((l) => l.text).join('\n');
    return;
  }
  let output = '';
  for (const line of lines) {
    for (const ch of line.text) {
      output += ch;
      termEl.textContent = output;
      await new Promise((r) => setTimeout(r, 12));
    }
    output += '\n';
    termEl.textContent = output;
    await new Promise((r) => setTimeout(r, line.pause));
  }
  termEl.classList.add('terminal-caret');
}
typeTerminal();

// The service worker is registered in src/js/pwa.js (shared with the landing page). When an update is
// waiting, pwa.js shows the tip next to the refresh button and the "update now?" modal; this page only
// needs to know so the install banner stays out of the way.
let updateAvailable = false;
window.addEventListener('aydope:update-found', () => {
  updateAvailable = true;
  hideInstallBanner();
});

const consultOverlay = document.getElementById('consultOverlay');
const consultClose = document.getElementById('consultClose');
const consultForm = document.getElementById('consultForm');
const consultValidator = window.FormValidator.attach(consultForm, {
  'consult-name': { type: 'name' },
  'consult-phone': { type: 'phone' },
  'consult-area': { type: 'select' },
});

function openConsultDialog() {
  consultOverlay.classList.remove('hidden');
  consultOverlay.classList.add('flex');
  document.body.style.overflow = 'hidden';
}
function closeConsultDialog() {
  consultOverlay.classList.add('hidden');
  consultOverlay.classList.remove('flex');
  document.body.style.overflow = '';
}
['consultBtnHero', 'consultBtnContact'].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', openConsultDialog);
});
consultClose.addEventListener('click', closeConsultDialog);
consultOverlay.addEventListener('click', (e) => {
  if (e.target === consultOverlay) closeConsultDialog();
});

consultForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  if (!consultValidator.validate()) return;
  if (consultValidator.isBot()) {
    closeConsultDialog();
    showToast('Request sent successfully', 'success');
    consultValidator.reset();
    return;
  }
  if (!checkRateLimit('consult')) return;

  const submitBtn = e.target.querySelector('button[type="submit"]');
  const originalHTML = submitBtn.innerHTML;
  submitBtn.disabled = true;
  submitBtn.innerHTML = `<span class="spinner"></span>Sending…`;

  const {
    'consult-name': name,
    'consult-phone': phone,
    'consult-area': area,
  } = consultValidator.values();

  const text = `💬 New consultation request\nName: ${name}\nPhone: ${phone}\nWork area: ${area}`;
  const result = await notifyTelegram(text);

  submitBtn.disabled = false;
  submitBtn.innerHTML = originalHTML;

  closeConsultDialog();

  if (result.ok) {
    markRateLimit('consult');
    showToast('Request sent successfully', 'success');
    consultValidator.reset();
  } else {
    const queued = await queueForRetry(text);
    fallbackToEmail(
      'Consultation request from ' + name,
      `Name: ${name}\nPhone: ${phone}\nWork area: ${area}`,
      queued,
    );
  }
});

const installBanner = document.getElementById('installBanner');
const installBtn = document.getElementById('installBtn');
const installDismiss = document.getElementById('installDismiss');
const installClose = document.getElementById('installClose');
const INSTALL_SNOOZE_KEY = 'aydope-install-snoozed-until';
let deferredInstallPrompt = null;

const forceInstallBanner = new URLSearchParams(window.location.search).get('action') === 'install';

function showInstallBanner() {
  if (updateAvailable) return;

  // Avoid showing the install banner for an installed PWA.
  if (window.matchMedia('(display-mode: standalone)').matches) return;

  installBanner.classList.remove('hidden');

  // Enable installation only when the browser supports it.
  installBtn.disabled = !deferredInstallPrompt;
}

function hideInstallBanner() {
  installBanner.classList.add('hidden');
}

function installBannerSnoozed() {
  const until = Number(readStore(INSTALL_SNOOZE_KEY) || 0);
  return Date.now() < until;
}
function snoozeInstallBanner(days) {
  const until = Date.now() + days * 24 * 60 * 60 * 1000;
  writeStore(INSTALL_SNOOZE_KEY, String(until));
}
function hideInstallBanner() {
  installBanner.classList.add('hidden');
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (!updateAvailable && forceInstallBanner && !installBannerSnoozed()) {
    showInstallBanner();
  }
});

installBtn.addEventListener('click', async () => {
  if (!deferredInstallPrompt) {
    showToast('Use your browser menu to install this app.', 'info');
    return;
  }

  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;

  hideInstallBanner();

  await promptEvent.prompt();

  const { outcome } = await promptEvent.userChoice;

  if (outcome === 'dismissed') {
    snoozeInstallBanner(7);
  }
});
function dismissInstallBanner() {
  hideInstallBanner();
  snoozeInstallBanner(7);
}
installDismiss.addEventListener('click', dismissInstallBanner);
installClose.addEventListener('click', dismissInstallBanner);
window.addEventListener('appinstalled', () => {
  hideInstallBanner();
  deferredInstallPrompt = null;
});
