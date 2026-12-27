/* Accessible client-side form validation shared by the landing page and the portfolio.
 *
 *   const v = FormValidator.attach(form, {
 *     'cf-name':  { label: 'Name',    type: 'name' },
 *     'cf-email': { label: 'Email',   type: 'email' },
 *     'cf-msg':   { label: 'Message', type: 'message' },
 *   });
 *   if (!v.validate()) return;     // shows errors, focuses the first invalid field
 *   if (v.isBot()) return;         // honeypot filled or submitted implausibly fast
 *   const { 'cf-name': name } = v.values();   // trimmed, control characters removed
 *
 * Types: name, email, phone, message, select, text.
 */
(function () {
  'use strict';

  const DIGITS = {
    '۰': 0,
    '۱': 1,
    '۲': 2,
    '۳': 3,
    '۴': 4,
    '۵': 5,
    '۶': 6,
    '۷': 7,
    '۸': 8,
    '۹': 9,
    '٠': 0,
    '١': 1,
    '٢': 2,
    '٣': 3,
    '٤': 4,
    '٥': 5,
    '٦': 6,
    '٧': 7,
    '٨': 8,
    '٩': 9,
  };
  const latinDigits = (s) => s.replace(/[۰-۹٠-٩]/g, (d) => String(DIGITS[d]));
  // eslint-disable-next-line no-control-regex
  const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200E\u200F\u202A-\u202E]/g;

  const EMAIL =
    /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
  const NAME = /^[\p{L}\p{M}][\p{L}\p{M}'\u2019.\- ]{1,79}$/u;

  function clean(value, multiline) {
    let v = String(value).replace(CONTROL, '').replace(/\r\n?/g, '\n');
    v = multiline
      ? v.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')
      : v.replace(/\s+/g, ' ');
    return v.trim();
  }

  const CHECKS = {
    name(v) {
      if (!v) return 'Please enter your name.';
      if (v.length < 2) return 'Your name needs at least 2 characters.';
      if (v.length > 80) return 'Please keep your name under 80 characters.';
      if (!NAME.test(v))
        return 'Use letters only in your name (spaces, dots and hyphens are fine).';
      return '';
    },
    email(v) {
      if (!v) return 'Please enter your email address.';
      if (v.length > 254) return 'That email address is too long.';
      if (/\.\./.test(v) || !EMAIL.test(v) || !/[A-Za-z]{2,}$/.test(v))
        return 'Enter a valid email, like name@example.com.';
      return '';
    },
    phone(v) {
      if (!v) return 'Please enter your phone number.';
      const n = latinDigits(v).replace(/[\s().-]/g, '');
      if (!/^\+?\d{8,15}$/.test(n))
        return 'Enter a valid phone number with 8 to 15 digits, like +98 912 345 6789.';
      return '';
    },
    message(v) {
      if (!v) return 'Please write a message.';
      if (v.length < 10) return `Tell me a bit more. ${10 - v.length} more characters please.`;
      if (v.length > 2000) return `Please shorten your message by ${v.length - 2000} characters.`;
      if (!/\p{L}/u.test(v) || /(.)\1{9,}/su.test(v))
        return 'Please write a real message so I can understand what you need.';
      if ((v.match(/https?:\/\/|www\./gi) || []).length > 2)
        return 'Please include at most two links.';
      return '';
    },
    select(v) {
      return v ? '' : 'Please choose an option.';
    },
    text(v) {
      return v ? '' : 'This field is required.';
    },
  };

  function attach(form, schema, options) {
    const opts = Object.assign({ honeypot: true, minFillMs: 1200 }, options);
    const startedAt = Date.now();
    form.setAttribute('novalidate', '');

    const fields = [];
    for (const id of Object.keys(schema)) {
      const el = form.querySelector('#' + CSS.escape(id));
      if (!el) continue;
      const def = schema[id];
      const err = document.createElement('p');
      err.id = id + '-err';
      err.className = 'field-err';
      err.hidden = true;
      el.insertAdjacentElement('afterend', err);
      const described = (el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
      described.push(err.id);
      el.setAttribute('aria-describedby', described.join(' '));
      el.setAttribute('aria-invalid', 'false');
      if (el.required) el.setAttribute('aria-required', 'true');
      fields.push({ id, el, err, def, touched: false });
    }

    const summary = document.createElement('p');
    summary.className = 'form-summary';
    summary.setAttribute('role', 'alert');
    summary.hidden = true;
    form.prepend(summary);

    let trap = null;
    if (opts.honeypot) {
      const wrap = document.createElement('div');
      wrap.setAttribute('aria-hidden', 'true');
      wrap.style.cssText =
        'position:absolute;left:-9999px;top:auto;width:1px;height:1px;overflow:hidden';
      wrap.innerHTML =
        '<label>Website<input type="text" name="website" tabindex="-1" autocomplete="off"></label>';
      form.append(wrap);
      trap = wrap.querySelector('input');
    }

    function read(f) {
      return clean(f.el.value, f.el.tagName === 'TEXTAREA');
    }
    function show(f, message) {
      f.err.textContent = message;
      f.err.hidden = !message;
      f.el.setAttribute('aria-invalid', message ? 'true' : 'false');
    }
    function check(f) {
      const message = (CHECKS[f.def.type] || CHECKS.text)(read(f));
      show(f, message);
      if (!summary.hidden && !fields.some((x) => x.el.getAttribute('aria-invalid') === 'true')) {
        summary.hidden = true;
        summary.textContent = '';
      }
      return message;
    }

    for (const f of fields) {
      f.el.addEventListener('blur', () => {
        if (!f.touched && !f.el.value) return;
        f.touched = true;
        check(f);
      });
      f.el.addEventListener('input', () => {
        if (f.touched || f.el.getAttribute('aria-invalid') === 'true') check(f);
      });
      if (f.el.tagName === 'SELECT') f.el.addEventListener('change', () => check(f));
    }

    return {
      validate() {
        let first = null;
        let count = 0;
        for (const f of fields) {
          f.touched = true;
          if (check(f)) {
            count++;
            first = first || f;
          }
        }
        if (first) {
          summary.textContent =
            count === 1
              ? 'Please fix 1 field before sending.'
              : `Please fix ${count} fields before sending.`;
          summary.hidden = false;
          first.el.focus();
          return false;
        }
        summary.hidden = true;
        summary.textContent = '';
        return true;
      },
      values() {
        const out = {};
        for (const f of fields) out[f.id] = read(f);
        return out;
      },
      isBot() {
        return Boolean((trap && trap.value) || Date.now() - startedAt < opts.minFillMs);
      },
      reset() {
        form.reset();
        summary.hidden = true;
        for (const f of fields) {
          f.touched = false;
          show(f, '');
        }
      },
    };
  }

  window.FormValidator = { attach, checks: CHECKS, clean };
})();
