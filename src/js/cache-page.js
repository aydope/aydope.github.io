/* The /cache/ page: shows what the site stores on this device and lets the visitor empty it and
 * download the latest version, per bucket or everything at once. Talks to the service worker
 * through window.AydopePWA (src/js/pwa.js). */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const api = window.AydopePWA;

  const fmt = (n) => {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
  };
  const esc = (v) =>
    String(v).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    );

  const status = $('cp-status');
  const say = (message, isError) => {
    status.textContent = message;
    status.classList.toggle('err', Boolean(isError));
  };

  let busy = false;
  function setBusy(on) {
    busy = on;
    document
      .querySelectorAll('#cp-refresh, #cp-check, #cp-offline, [data-bucket]')
      .forEach((b) => (b.disabled = on));
  }

  function when(iso) {
    try {
      return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return iso;
    }
  }

  async function render() {
    const mode = api.offlineMode;
    $('cp-mode').textContent =
      mode === 'off' ? 'Off (your choice)' : mode === 'paused' ? 'Paused for this visit' : 'On';
    $('cp-offline').textContent = mode === 'off' ? 'Turn on offline mode' : 'Turn off offline mode';
    $('cp-refresh').disabled = mode !== 'on';
    $('cp-check').disabled = mode !== 'on';

    let estimate = null;
    try {
      estimate =
        navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    } catch {
      /* ignore */
    }
    $('cp-quota').textContent = estimate
      ? `Your browser reports ${fmt(estimate.usage || 0)} used by this site in total (all storage types) out of about ${fmt(estimate.quota || 0)} allowed.`
      : '';

    const stats = mode === 'on' ? await api.cacheStats() : null;
    if (!stats) {
      $('cp-release').textContent = '\u2014';
      $('cp-build').textContent = '\u2014';
      $('cp-total').textContent = '\u2014';
      $('cp-outbox').textContent = '\u2014';
      $('cp-rows').innerHTML = `<tr><td colspan="5">${
        mode === 'off'
          ? 'Offline mode is off, so nothing is saved on this device.'
          : 'Nothing is saved yet. Reload the page once so the site can save its files.'
      }</td></tr>`;
      $('cp-history').innerHTML = '<li>Nothing yet.</li>';
      return;
    }

    $('cp-release').textContent = stats.release;
    $('cp-build').textContent = stats.build || '\u2014';
    $('cp-outbox').textContent = String(stats.outbox);
    let total = 0;
    $('cp-rows').innerHTML = stats.buckets
      .map((b) => {
        total += b.bytes;
        const size = b.opaque && !b.bytes ? 'unknown' : fmt(b.bytes);
        const extra = b.opaque
          ? ` <small>+${b.opaque} external, size hidden by the browser</small>`
          : '';
        const action = b.id === 'external' || b.kind === 'idb' ? 'Clear' : 'Refresh';
        return (
          `<tr><th scope="row">${esc(b.label)}<small>${esc(b.about)}</small></th>` +
          `<td>v${b.v}</td><td class="n">${b.entries}</td><td class="n">${size}${extra}</td>` +
          `<td><button type="button" class="pillb pillb-line" data-bucket="${esc(b.id)}" aria-label="${action} ${esc(b.label)}">${action}</button></td></tr>`
        );
      })
      .join('');
    $('cp-total').textContent = fmt(total);

    $('cp-history').innerHTML = stats.history.length
      ? stats.history
          .map((h) => {
            const text = h.changes
              .map((c) => {
                if (c.id === 'build')
                  return c.from === null
                    ? `build ${c.to} installed`
                    : `build ${c.from} \u2192 ${c.to}`;
                if (c.id === 'release') return `release ${c.from} \u2192 ${c.to}`;
                return c.from === null
                  ? `${c.id} v${c.to} installed`
                  : `${c.id} v${c.from} \u2192 v${c.to}`;
              })
              .join(', ');
            return `<li><time datetime="${esc(h.at)}">${esc(when(h.at))}, release ${esc(h.release)}</time>${esc(text)}</li>`;
          })
          .join('')
      : '<li>Nothing yet.</li>';
  }

  async function refresh(buckets, label) {
    if (busy) return;
    setBusy(true);
    say(`Downloading the latest ${label}\u2026`);
    try {
      const result = await api.refreshCaches(buckets);
      if (result && result.ok) {
        say(
          `Done. Removed ${result.clearedEntries} saved files (${fmt(result.clearedBytes)}) and saved ${result.files} fresh files.`,
        );
        navigator.serviceWorker.getRegistration().then((r) => r && r.update().catch(() => {}));
      } else if (result && result.reason === 'download') {
        say(
          'Could not download the latest files. Check your connection. Your current saved files were kept.',
          true,
        );
      } else {
        say('Offline mode is not ready yet. Reload the page once and try again.', true);
      }
    } finally {
      setBusy(false);
      await render();
    }
  }

  if (!api || !api.supported) {
    $('cp-unsupported').hidden = false;
    $('cp-mode').textContent = 'Not supported';
    $('cp-offline').hidden = true;
    $('cp-check').hidden = true;
    return;
  }

  $('cp-refresh').addEventListener('click', () => refresh(undefined, 'version of everything'));
  $('cp-rows').addEventListener('click', (event) => {
    const button = event.target.closest('[data-bucket]');
    if (button) refresh([button.dataset.bucket], 'files');
  });

  $('cp-check').addEventListener('click', async () => {
    if (busy) return;
    setBusy(true);
    say('Checking\u2026');
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) {
        say('Offline mode is not active yet. Reload the page once.', true);
        return;
      }
      await registration.update().catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 600));
      say(
        registration.installing || registration.waiting
          ? 'A new version was found. Use the prompt to switch to it.'
          : 'You already have the latest version.',
      );
    } finally {
      setBusy(false);
      await render();
    }
  });

  let confirming = 0;
  $('cp-offline').addEventListener('click', () => {
    if (api.offlineMode === 'off') return api.enableOffline();
    const button = $('cp-offline');
    if (!button.dataset.confirm) {
      button.dataset.confirm = '1';
      button.textContent = 'Click again to confirm';
      say(
        'This deletes the saved copies and stops saving new ones. The site keeps working online. You can turn it on again here.',
      );
      clearTimeout(confirming);
      confirming = setTimeout(() => {
        delete button.dataset.confirm;
        button.textContent = 'Turn off offline mode';
        say('');
      }, 6000);
      return;
    }
    setBusy(true);
    say('Turning off\u2026');
    api.disableOffline();
  });

  window.addEventListener('aydope:outbox-flushed', render);
  render();
})();
