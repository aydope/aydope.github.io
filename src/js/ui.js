/* Extra UX for the landing page: display settings (theme, text size, motion, contrast), project
 * quick view, section dots, back to top, counters, copy/share, Tehran time, FAQ tools, offline banner,
 * install button, anchor focus, form draft and pointer effects.
 *
 * Everything here is progressive enhancement: the page works without it. */
(function () {
  'use strict';

  const root = document.documentElement;
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const reduce =
    matchMedia('(prefers-reduced-motion: reduce)').matches || root.dataset.motion === 'reduce';
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* One polite live region for short announcements ("Copied", "Theme changed"). */
  const live = document.createElement('div');
  live.className = 'sr';
  live.setAttribute('aria-live', 'polite');
  document.body.append(live);
  function announce(message) {
    live.textContent = '';
    setTimeout(() => (live.textContent = message), 60);
  }

  /* ---------------------------------------------------------------------------------------- */
  /* Display settings                                                                          */
  /* ---------------------------------------------------------------------------------------- */
  const PREF_KEY = 'aydope-prefs';
  const DEFAULTS = { theme: 'auto', text: 'md', motion: 'auto', contrast: 'normal' };
  let prefs = Object.assign({}, DEFAULTS);
  try {
    Object.assign(prefs, JSON.parse(localStorage.getItem(PREF_KEY) || '{}'));
  } catch {
    /* unreadable: defaults */
  }
  const save = () => {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
    } catch {
      /* storage blocked: the choice lasts for this visit only */
    }
  };

  const dark = matchMedia('(prefers-color-scheme: dark)');
  const effectiveTheme = () =>
    prefs.theme === 'dark' || (prefs.theme !== 'light' && dark.matches) ? 'dark' : 'light';
  const themeButton = $('#theme');

  function applyTheme(withTransition) {
    const apply = () => {
      const theme = effectiveTheme();
      root.dataset.theme = theme;
      const meta = $('meta[name="theme-color"]');
      if (meta) meta.content = theme === 'dark' ? '#07070d' : '#eef0f8';
      if (themeButton) {
        themeButton.setAttribute(
          'aria-label',
          theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        );
      }
      window.dispatchEvent(new CustomEvent('aydope:theme', { detail: { theme } }));
    };
    if (withTransition && !reduce && document.startViewTransition)
      document.startViewTransition(apply);
    else apply();
  }

  function applyPrefs() {
    const set = (name, on, value) =>
      on ? (root.dataset[name] = value) : delete root.dataset[name];
    set('text', prefs.text === 'lg' || prefs.text === 'xl', prefs.text);
    set('contrast', prefs.contrast === 'high', 'high');
    set('motion', prefs.motion === 'reduce', 'reduce');
    applyTheme(false);
  }

  dark.addEventListener('change', () => {
    if (prefs.theme === 'auto') applyTheme(false);
  });

  if (themeButton) {
    themeButton.addEventListener('click', () => {
      prefs.theme = effectiveTheme() === 'dark' ? 'light' : 'dark';
      save();
      applyTheme(true);
      syncRadios();
      announce(`${prefs.theme === 'dark' ? 'Dark' : 'Light'} theme on`);
    });
  }

  const prefsDialog = $('#prefs');
  function syncRadios() {
    if (!prefsDialog) return;
    for (const [name, value] of Object.entries(prefs)) {
      const input = $(`input[name="${name}"][value="${value}"]`, prefsDialog);
      if (input) input.checked = true;
    }
  }
  if (prefsDialog) {
    syncRadios();
    prefsDialog.addEventListener('change', (event) => {
      const input = event.target;
      if (!input.name || !(input.name in DEFAULTS)) return;
      const before = prefs.motion;
      prefs[input.name] = input.value;
      save();
      applyPrefs();
      announce('Setting saved');
      // Motion is decided when the page starts, so it needs a fresh load to take effect everywhere.
      if (input.name === 'motion' && before !== prefs.motion)
        setTimeout(() => location.reload(), 350);
    });
    $('#prefs-reset').addEventListener('click', () => {
      const motionChanged = prefs.motion !== 'auto';
      prefs = Object.assign({}, DEFAULTS);
      save();
      applyPrefs();
      syncRadios();
      announce('Settings reset');
      if (motionChanged) setTimeout(() => location.reload(), 350);
    });
    prefsDialog.addEventListener('click', (event) => {
      if (event.target === prefsDialog) prefsDialog.close();
    });
    // Linked from the portfolio footer: /#display-settings
    if (location.hash === '#display-settings') {
      history.replaceState(null, '', location.pathname + location.search);
      setTimeout(() => {
        syncRadios();
        prefsDialog.showModal();
      }, 400);
    }
    document.addEventListener('click', (event) => {
      if (!event.target.closest('[data-open-prefs]')) return;
      const menu = $('#menu');
      if (menu && menu.getAttribute('aria-expanded') === 'true') menu.click(); // close the menu first
      syncRadios();
      prefsDialog.showModal();
    });
  }

  /* ---------------------------------------------------------------------------------------- */
  /* Scroll helpers: back to top with progress ring, section dots, counters                    */
  /* ---------------------------------------------------------------------------------------- */
  const toTop = $('#totop');
  if (toTop) {
    toTop.hidden = false;
    toTop.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      const main = $('#main');
      if (main) setTimeout(() => main.focus({ preventScroll: true }), reduce ? 0 : 600);
    });
  }
  let ticking = false;
  function onScroll() {
    ticking = false;
    const max = Math.max(1, root.scrollHeight - innerHeight);
    if (toTop) {
      toTop.style.setProperty('--tp', (scrollY / max).toFixed(3));
      const show = scrollY > innerHeight * 0.8;
      toTop.classList.toggle('show', show);
      toTop.tabIndex = show ? 0 : -1;
      toTop.setAttribute('aria-hidden', String(!show));
    }
  }
  addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(onScroll);
      }
    },
    { passive: true },
  );
  onScroll();

  // Section dots (desktop) and the current link in the menu
  const spy = $('.spy');
  const spyLinks = $$('.spy a');
  const menuLinks = $$('#nav .nav-links a');
  spyLinks.forEach((a) => a.setAttribute('data-label', $('.sr', a).textContent));
  const targets = spyLinks.map((a) => $(a.getAttribute('href'))).filter(Boolean);
  if (targets.length && 'IntersectionObserver' in window) {
    const visible = new Map();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) =>
          visible.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0),
        );
        let current = null;
        let best = 0;
        for (const [id, ratio] of visible) {
          if (ratio > best) {
            best = ratio;
            current = id;
          }
        }
        if (!current) return;
        spyLinks.forEach((a) =>
          a.setAttribute('aria-current', String(a.getAttribute('href') === `#${current}`)),
        );
        menuLinks.forEach((a) => {
          const hash = (a.getAttribute('href') || '').split('#')[1];
          if (hash) a.setAttribute('aria-current', String(hash === current));
        });
        if (spy) spy.classList.toggle('on-dark', current === 'contact');
      },
      { rootMargin: '-40% 0px -40% 0px', threshold: [0, 0.1, 0.5, 1] },
    );
    targets.forEach((t) => io.observe(t));
  }

  // Counters count up once when they scroll into view
  const counters = $$('[data-count]');
  function countUp(el) {
    const end = Number(el.dataset.count);
    const start = performance.now();
    const duration = 1400;
    const tick = (now) => {
      const t = clamp((now - start) / duration);
      el.textContent = String(Math.round(end * (1 - Math.pow(2, -10 * t))));
      if (t < 1) requestAnimationFrame(tick);
      else el.textContent = String(end);
    };
    requestAnimationFrame(tick);
  }
  if (counters.length && !reduce && 'IntersectionObserver' in window) {
    counters.forEach((el) => (el.textContent = '0'));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          countUp(e.target);
          io.unobserve(e.target);
        }
      },
      { threshold: 0.6 },
    );
    counters.forEach((el) => io.observe(el));
  }

  /* ---------------------------------------------------------------------------------------- */
  /* Project quick view                                                                        */
  /* ---------------------------------------------------------------------------------------- */
  const pd = $('#project-dialog');
  const cards = $$('.proj');
  let current = 0;
  function fillProject(index) {
    current = (index + cards.length) % cards.length;
    const card = cards[current];
    const img = $('.proj-img img', card);
    const name = $('h3', card).textContent.trim();
    $('#pd-img', pd).src = img.currentSrc || img.src;
    $('#pd-img', pd).alt = `Preview of the ${name} project`;
    $('#pd-img', pd).width = img.width || 1200;
    $('#pd-img', pd).height = img.height || 900;
    $('#pd-tags', pd).textContent = $('.tags', card).textContent.trim();
    $('#pd-title', pd).textContent = name;
    $('#pd-desc', pd).textContent = $('.d', card).textContent.trim();
    const tech = $('.tech', card)
      .textContent.split('\u2022')
      .pop()
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    $('#pd-tech', pd).innerHTML = tech.map((t) => `<li>${t.replace(/[&<>"]/g, '')}</li>`).join('');
    const actions = $('#pd-actions', pd);
    actions.textContent = '';
    $$('.acts a', card).forEach((a, i) => {
      const link = document.createElement('a');
      link.href = a.href;
      link.rel = 'noopener';
      link.className = i === 0 ? 'pillb pillb-dark' : 'pillb pillb-line';
      link.textContent = a.textContent.trim();
      actions.append(link);
    });
    $('#pd-count', pd).textContent = `${current + 1} of ${cards.length}`;
  }
  if (pd && cards.length) {
    document.addEventListener('click', (event) => {
      const open = event.target.closest('[data-project-open]');
      if (!open) return;
      fillProject(cards.indexOf(open.closest('.proj')));
      pd.showModal();
    });
    pd.addEventListener('click', (event) => {
      if (event.target === pd) return pd.close();
      const action = event.target.closest('[data-pd]');
      if (!action) return;
      if (action.dataset.pd === 'close') pd.close();
      if (action.dataset.pd === 'next') fillProject(current + 1);
      if (action.dataset.pd === 'prev') fillProject(current - 1);
    });
    pd.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') fillProject(current + 1);
      if (event.key === 'ArrowLeft') fillProject(current - 1);
    });
    pd.addEventListener('close', () => {
      const button = $('[data-project-open]', cards[current]);
      if (button) button.focus();
    });
  }

  /* ---------------------------------------------------------------------------------------- */
  /* Contact helpers: copy, share, Tehran time, draft, counter                                  */
  /* ---------------------------------------------------------------------------------------- */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.cssText = 'position:fixed;left:-9999px';
      document.body.append(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        /* ignore */
      }
      area.remove();
      return ok;
    }
  }
  $$('[data-copy]').forEach((button) => {
    const label = button.textContent;
    button.addEventListener('click', async () => {
      const ok = await copyText(button.dataset.copy);
      button.textContent = ok ? 'Copied' : 'Copy failed';
      announce(
        ok
          ? 'Email address copied to the clipboard'
          : 'Could not copy. Select the address and copy it by hand.',
      );
      setTimeout(() => (button.textContent = label), 2200);
    });
  });

  const share = $('[data-share]');
  if (share && navigator.share) {
    share.hidden = false;
    share.addEventListener('click', () => {
      navigator.share({ title: document.title, url: `${location.origin}/` }).catch(() => {});
    });
  }

  const clock = $('#tehran-time');
  if (clock) {
    const format = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Tehran',
    });
    const tick = () => {
      const now = new Date();
      clock.textContent = format.format(now);
      clock.dateTime = now.toISOString();
    };
    tick();
    setInterval(tick, 20000);
  }

  const form = $('#cf');
  if (form) {
    const DRAFT_KEY = 'aydope-draft';
    const ids = ['cf-name', 'cf-email', 'cf-type', 'cf-when', 'cf-reply', 'cf-msg'];
    const fields = ids.map((id) => $('#' + id)).filter(Boolean);
    const notice = $('#cf-draft');
    const count = $('#cf-count');
    const message = $('#cf-msg');

    const updateCount = () => {
      if (!count) return;
      count.textContent = `${message.value.length} / 2000`;
      count.classList.toggle('warn', message.value.length > 1800);
    };
    if (count) count.hidden = false;

    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (
        draft &&
        Date.now() - draft.t < 14 * 24 * 3600 * 1000 &&
        ids.some((id) => draft.v[id] && !/^cf-(type|when|reply)$/.test(id))
      ) {
        fields.forEach((f) => {
          if (draft.v[f.id] != null) f.value = draft.v[f.id];
        });
        if (notice) notice.hidden = false;
      }
    } catch {
      /* ignore a corrupted draft */
    }
    updateCount();

    let timer = 0;
    form.addEventListener('input', () => {
      updateCount();
      clearTimeout(timer);
      timer = setTimeout(() => {
        const v = {};
        fields.forEach((f) => (v[f.id] = f.value));
        try {
          localStorage.setItem(DRAFT_KEY, JSON.stringify({ t: Date.now(), v }));
        } catch {
          /* storage blocked */
        }
      }, 400);
    });
    const clearDraft = () => {
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
    };
    form.addEventListener('aydope:sent', () => {
      clearDraft();
      if (notice) notice.hidden = true;
      updateCount();
    });
    const clearButton = $('#cf-draft-clear');
    if (clearButton) {
      clearButton.addEventListener('click', () => {
        clearDraft();
        form.reset();
        if (notice) notice.hidden = true;
        updateCount();
        $('#cf-name').focus();
        announce('Draft cleared');
      });
    }
  }

  /* ---------------------------------------------------------------------------------------- */
  /* FAQ: one answer open at a time, opening and closing with a smooth height animation         */
  /* ---------------------------------------------------------------------------------------- */
  const faq = $$('.qa details');
  faq.forEach((d, i) => {
    d.id = `faq-${i + 1}`;
    // wrap the answer so its height can be animated (the markup stays a plain <details>)
    const summary = $('summary', d);
    const body = document.createElement('div');
    body.className = 'ans';
    while (summary.nextSibling) body.append(summary.nextSibling);
    d.append(body);
  });

  const EASE_OPEN = 'cubic-bezier(0.16, 1, 0.3, 1)';
  function setOpen(d, open, instant) {
    const body = $('.ans', d);
    if (d._anim) d._anim.cancel();
    if (instant || reduce) {
      d.open = open;
      delete d.dataset.closing;
      return;
    }
    if (open) {
      delete d.dataset.closing;
      d.open = true;
      const height = body.scrollHeight;
      d._anim = body.animate(
        [
          { height: '0px', opacity: 0 },
          { height: `${height}px`, opacity: 1 },
        ],
        { duration: 520, easing: EASE_OPEN },
      );
    } else if (d.open) {
      d.dataset.closing = '1'; // the +/- icon flips right away, the content follows
      const height = body.offsetHeight;
      d._anim = body.animate(
        [
          { height: `${height}px`, opacity: 1 },
          { height: '0px', opacity: 0 },
        ],
        { duration: 360, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
      );
    } else return;
    const anim = d._anim;
    anim.onfinish = () => {
      if (d._anim !== anim) return;
      d._anim = null;
      if (!open) {
        d.open = false;
        delete d.dataset.closing;
      }
    };
    anim.oncancel = () => {
      if (d._anim === anim) d._anim = null;
    };
  }

  const isOpen = (d) => d.open && !d.dataset.closing;
  function show(target, instant) {
    faq.forEach((d) => {
      if (d !== target && (d.open || d._anim)) setOpen(d, false, instant);
    });
    setOpen(target, true, instant);
  }

  faq.forEach((d) => {
    $('summary', d).addEventListener('click', (event) => {
      event.preventDefault(); // we drive `open` ourselves so it can animate
      if (isOpen(d)) setOpen(d, false);
      else show(d);
    });
  });

  function openFromHash() {
    const target = location.hash.startsWith('#faq-') ? $(location.hash) : null;
    if (!target || target.tagName !== 'DETAILS') return;
    show(target, false);
    setTimeout(
      () => target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }),
      120,
    );
  }
  addEventListener('hashchange', openFromHash);
  openFromHash();

  /* ---------------------------------------------------------------------------------------- */
  /* Network banner and install button                                                         */
  /* ---------------------------------------------------------------------------------------- */
  const net = $('#net');
  let netTimer = 0;
  function showNet(message, good) {
    if (!net) return;
    clearTimeout(netTimer);
    net.textContent = message;
    net.classList.toggle('back', Boolean(good));
    net.hidden = false;
    if (good) netTimer = setTimeout(() => (net.hidden = true), 3500);
  }
  addEventListener('offline', () =>
    showNet(
      'You are offline. Pages you opened before still work, and messages are sent when you are back.',
      false,
    ),
  );
  addEventListener('online', () => showNet('You are back online.', true));
  if (!navigator.onLine)
    showNet(
      'You are offline. Pages you opened before still work, and messages are sent when you are back.',
      false,
    );

  let installEvent = null;
  const installButtons = $$('[data-install]');
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event;
    installButtons.forEach((b) => (b.hidden = false));
  });
  addEventListener('appinstalled', () => {
    installEvent = null;
    installButtons.forEach((b) => (b.hidden = true));
    announce('App installed');
  });
  installButtons.forEach((b) =>
    b.addEventListener('click', async () => {
      if (!installEvent) return;
      installEvent.prompt();
      await installEvent.userChoice.catch(() => null);
      installEvent = null;
      installButtons.forEach((x) => (x.hidden = true));
    }),
  );

  /* ---------------------------------------------------------------------------------------- */
  /* Anchor links: move focus to the target so keyboard and screen reader users land there     */
  /* ---------------------------------------------------------------------------------------- */
  function focusTarget(hash) {
    if (!hash || hash.length < 2 || hash.startsWith('#faq-')) return;
    let el = null;
    try {
      el = $(hash);
    } catch {
      return;
    }
    if (!el) return;
    const heading = $('h1, h2', el) || el;
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }
  document.addEventListener('click', (event) => {
    const a = event.target.closest('a[href*="#"]');
    if (!a) return;
    const url = new URL(a.href, location.href);
    if (url.pathname !== location.pathname || !url.hash) return;
    setTimeout(() => focusTarget(url.hash), reduce ? 50 : 750);
  });

  /* ---------------------------------------------------------------------------------------- */
  /* Pointer effects: spotlight on service cards, tilt on project images                       */
  /* ---------------------------------------------------------------------------------------- */
  if (finePointer && !reduce) {
    document.addEventListener(
      'pointermove',
      (event) => {
        const card = event.target.closest && event.target.closest('.svc li');
        if (card) {
          const r = card.getBoundingClientRect();
          card.style.setProperty('--mx', `${event.clientX - r.left}px`);
          card.style.setProperty('--my', `${event.clientY - r.top}px`);
        }
        const media = event.target.closest && event.target.closest('.proj-img');
        if (media) {
          const r = media.getBoundingClientRect();
          const x = (event.clientX - r.left) / r.width - 0.5;
          const y = (event.clientY - r.top) / r.height - 0.5;
          media.style.setProperty('--ry', `${(x * 7).toFixed(2)}deg`);
          media.style.setProperty('--rx', `${(-y * 5).toFixed(2)}deg`);
        }
      },
      { passive: true },
    );
    document.addEventListener(
      'pointerout',
      (event) => {
        const media = event.target.closest && event.target.closest('.proj-img');
        if (media && !media.contains(event.relatedTarget)) {
          media.style.setProperty('--rx', '0deg');
          media.style.setProperty('--ry', '0deg');
        }
      },
      { passive: true },
    );
  }

  applyPrefs();
})();
