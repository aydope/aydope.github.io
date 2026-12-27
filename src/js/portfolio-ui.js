/* Portfolio extras that mirror the landing page: scroll progress bar, staggered reveals on scroll,
 * and a little parallax on the hero spheres. Progressive enhancement: the page works without it. */
(function () {
  'use strict';
  const root = document.documentElement;
  const reduce =
    matchMedia('(prefers-reduced-motion: reduce)').matches || root.dataset.motion === 'reduce';
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  const bar = document.querySelector('.p-progress');
  const hero = document.querySelector('.p-hero');
  let queued = false;
  function update() {
    queued = false;
    const max = Math.max(1, root.scrollHeight - innerHeight);
    if (bar) bar.style.setProperty('--sp', (scrollY / max).toFixed(4));
    if (hero && !reduce && scrollY < innerHeight * 1.2) {
      hero.style.setProperty('--hp', clamp(scrollY / (hero.offsetHeight * 0.9)).toFixed(3));
    }
  }
  addEventListener(
    'scroll',
    () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  update();

  if (reduce || !('IntersectionObserver' in window)) return;

  // Section headings and cards fade up one after another. The hero keeps its own entrance animation.
  const SELECTOR =
    'main > section:not(:first-of-type) h2, main > section:not(:first-of-type) .card';
  const items = [...document.querySelectorAll(SELECTOR)].filter(
    (el) => !el.closest('.fade-up') && !el.closest('dialog, [role="dialog"]'),
  );
  items.forEach((el) => {
    const siblings = [...el.parentElement.children].filter((c) => items.includes(c));
    el.style.setProperty('--d', `${Math.min(siblings.indexOf(el), 6) * 70}ms`);
    el.setAttribute('data-rv', '');
  });
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in');
        io.unobserve(entry.target);
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -6% 0px' },
  );
  items.forEach((el) => io.observe(el));
})();
