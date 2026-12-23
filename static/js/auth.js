// Login, password and session plumbing. Owner: frontend & charts.
// The contract is AUTH_API.md - error codes, field rules and the shape of
// every response are fixed there, not here.
//
// Two halves:
//   api()      the fetch helper every call on every page goes through
//   pages      the three auth forms, wired by [data-auth] on the <form>
//
// Nothing in here ever reads a token. The server sets four cookies and keeps
// the two that matter HttpOnly; all this file touches are the two csrf_*
// cookies it is meant to copy into a header.

(function (global) {
  'use strict';

  // Reads a cookie the server left readable (the two csrf_* cookies only).
  function cookie(name) {
    const m = document.cookie.match('(?:^|; )' + name + '=([^;]*)');
    return m ? decodeURIComponent(m[1]) : '';
  }

  // api('/api/admin/users', { method: 'POST', body: {...} })
  // Adds JSON + CSRF, refreshes once on an expired token, sends the user to
  // /login (or /change-password) when the session cannot continue.
  async function api(path, { method = 'GET', body } = {}, retried = false) {
    const headers = { 'Content-Type': 'application/json' };
    if (method !== 'GET') headers['X-CSRF-TOKEN'] =
      cookie(path === '/api/auth/logout' ? 'csrf_refresh_token' : 'csrf_access_token');
    let r;
    try {
      r = await fetch(path, { method, headers, credentials: 'same-origin',
                              body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (e) {
      // The network, not the server: no response to read, and nothing here
      // should be mistaken for a 401 and bounce the user to /login.
      return { status: 0, ok: false,
               error: { code: 'network_error',
                        message: 'Could not reach the server. Check your connection and try again.' } };
    }
    const data = await r.json().catch(() => ({ ok: false, error: { code: 'bad_response' } }));
    const code = data.error && data.error.code;

    if (r.status === 401 && code === 'token_expired' && !retried) {
      const rr = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin',
                             headers: { 'X-CSRF-TOKEN': cookie('csrf_refresh_token') } });
      if (rr.ok) return api(path, { method, body }, true);
    }
    if (r.status === 401 && !path.startsWith('/api/auth/login')) location.href = '/login';
    if (code === 'password_change_required') location.href = '/change-password';
    return { status: r.status, ...data };      // caller checks data.ok
  }

  // ---- form plumbing -----------------------------------------------------
  // One place that knows how a failure is shown, so every form fails the same
  // way: the sentence from the server in the banner, and anything in
  // error.fields against the field it belongs to.

  const $ = (sel, root) => (root || document).querySelector(sel);

  function fieldBox(form, name) {
    return form.querySelector('[data-field="' + name + '"]');
  }

  function clearErrors(form) {
    const banner = $('[data-banner]', form);
    if (banner) { banner.hidden = true; banner.textContent = ''; banner.className = 'banner'; }
    form.querySelectorAll('[data-field]').forEach(box => {
      box.classList.remove('bad');
      const msg = $('.msg', box);
      if (msg) msg.textContent = '';
    });
  }

  function showBanner(form, message, kind) {
    const banner = $('[data-banner]', form);
    if (!banner) return;
    banner.className = 'banner ' + (kind || 'bad');
    banner.textContent = message;
    banner.hidden = false;
  }

  function showFieldErrors(form, fields) {
    let first = null;
    Object.entries(fields || {}).forEach(([name, message]) => {
      const box = fieldBox(form, name);
      if (!box) return;
      box.classList.add('bad');
      const msg = $('.msg', box);
      if (msg) msg.textContent = message;
      if (!first) first = $('input', box);
    });
    if (first) first.focus();
  }

  // A failed call, shown. Returns nothing - the caller has already decided
  // the call failed.
  function showFailure(form, res) {
    const err = res.error || {};
    if (err.fields) showFieldErrors(form, err.fields);
    showBanner(form, err.message || 'Something went wrong. Please try again.');
    // 423 and 429 both say when to come back; the banner counts it down so
    // nobody sits refreshing to find out.
    if (err.retry_after) countdown(form, err.message || '', err.retry_after);
  }

  function countdown(form, message, seconds) {
    const banner = $('[data-banner]', form);
    if (!banner) return;
    const submit = $('[type=submit]', form);
    let left = Math.ceil(seconds);
    const tick = () => {
      if (left <= 0) {
        clearInterval(timer);
        if (submit) submit.disabled = false;
        showBanner(form, 'You can try again now.', 'info');
        return;
      }
      banner.textContent = message + ' (' + clock(left) + ')';
      left -= 1;
    };
    if (submit) submit.disabled = true;
    tick();
    const timer = setInterval(tick, 1000);
    form.addEventListener('submit', () => clearInterval(timer), { once: true });
  }

  function clock(seconds) {
    const m = Math.floor(seconds / 60), s = seconds % 60;
    return m ? m + ' min ' + String(s).padStart(2, '0') + ' s' : s + ' s';
  }

  // Disables the button while the call is in flight, so a double click
  // cannot send a second login or create a second user.
  async function submitting(form, run) {
    const submit = $('[type=submit]', form);
    const label = submit ? submit.textContent : '';
    if (submit) { submit.disabled = true; submit.dataset.busy = '1'; submit.textContent = 'Working…'; }
    try {
      return await run();
    } finally {
      if (submit) {
        delete submit.dataset.busy;
        submit.textContent = label;
        submit.disabled = false;
      }
      // A lockout countdown disables the button again, and it runs after
      // this - showFailure is reached only once the call has returned.
    }
  }

  // ---- field rules (AUTH_API.md section 4) -------------------------------
  // Repeated here only to answer faster than a round trip. The server is
  // what decides; anything it rejects comes back in error.fields and is
  // shown the same way.

  // Must match dashboard/auth/passwords.py - same four classes, same order,
  // same wording, so the checklist below and the sentence the server returns
  // never contradict each other. "Special" is anything that is not a letter
  // or a digit, spaces included, so a passphrase passes.
  const PASSWORD_MIN = 12, PASSWORD_MAX = 128;
  const PASSWORD_CLASSES = [
    { label: 'a lower-case letter', test: /[a-z]/ },
    { label: 'an upper-case letter', test: /[A-Z]/ },
    { label: 'a number', test: /[0-9]/ },
    { label: 'a special character', test: /[^A-Za-z0-9]/ },
  ];

  const listed = parts => (parts.length === 1 ? parts[0]
    : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1]);

  function passwordError(value) {
    if (!value) return 'Enter a password.';
    if (value.length < PASSWORD_MIN) return 'Use at least ' + PASSWORD_MIN + ' characters.';
    if (value.length > PASSWORD_MAX) return 'Use at most ' + PASSWORD_MAX + ' characters.';
    const missing = PASSWORD_CLASSES.filter(c => !c.test.test(value)).map(c => c.label);
    return missing.length ? 'Add ' + listed(missing) + '.' : '';
  }

  const RULES = {
    name: v => (v.trim().length >= 1 && v.trim().length <= 100
      ? '' : 'Enter a name of 1 to 100 characters.'),
    email: v => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) && v.trim().length <= 254
      ? '' : 'Not a valid email address.'),
    password: passwordError,
    otp: v => (/^\d{6}$/.test(v.trim()) ? '' : 'The code is 6 digits.'),
  };

  // A live checklist under a password field: <ul data-strength="new_password">.
  // Four rules are too many to learn from one rejection at a time, so they
  // are on the page and tick off as they are met.
  function wireStrength(form) {
    form.querySelectorAll('[data-strength]').forEach(list => {
      const input = form.querySelector('[name="' + list.dataset.strength + '"]');
      if (!input) return;
      const rules = [{ label: 'at least ' + PASSWORD_MIN + ' characters',
                       test: v => v.length >= PASSWORD_MIN }]
        .concat(PASSWORD_CLASSES.map(c => ({ label: c.label, test: v => c.test.test(v) })));
      const items = rules.map(rule => {
        const li = document.createElement('li');
        const mark = document.createElement('span');
        mark.className = 'mark';
        mark.setAttribute('aria-hidden', 'true');
        li.append(mark, document.createTextNode(rule.label));
        list.appendChild(li);
        return { li, rule };
      });
      const paint = () => items.forEach(({ li, rule }) => {
        // Nothing typed yet is not the same as failing: an untouched form
        // should not open covered in red.
        li.className = !input.value ? '' : (rule.test(input.value) ? 'met' : 'unmet');
      });
      input.addEventListener('input', paint);
      paint();
    });
  }

  // Checks the fields named on the form, shows what fails, returns true when
  // everything passes. `against` is the email a password must differ from.
  function valid(form, checks, against) {
    const bad = {};
    Object.entries(checks).forEach(([name, rule]) => {
      const input = form.querySelector('[name="' + name + '"]');
      if (!input) return;
      let message = RULES[rule](input.value);
      if (!message && rule === 'password' && against &&
          input.value.trim().toLowerCase() === String(against).trim().toLowerCase()) {
        message = 'The password cannot be your email address.';
      }
      if (message) bad[name] = message;
    });
    if (Object.keys(bad).length) { showFieldErrors(form, bad); return false; }
    return true;
  }

  // Typing in a field that was marked wrong clears the mark - the message
  // described what was there a moment ago, not what is there now.
  function forgiveOnInput(form) {
    form.addEventListener('input', e => {
      const box = e.target.closest('[data-field]');
      if (box && box.classList.contains('bad')) {
        box.classList.remove('bad');
        const msg = $('.msg', box);
        if (msg) msg.textContent = '';
      }
    });
  }

  // Show / hide on a password field, so a 12-character minimum can be typed
  // once rather than twice.
  function wirePeek(form) {
    form.querySelectorAll('[data-peek]').forEach(button => {
      button.addEventListener('click', () => {
        const input = form.querySelector('[name="' + button.dataset.peek + '"]');
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        button.textContent = show ? 'Hide' : 'Show';
        button.setAttribute('aria-pressed', show ? 'true' : 'false');
        input.focus();
      });
    });
  }

  // ---- the pages ---------------------------------------------------------

  function login(form) {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      clearErrors(form);
      if (!valid(form, { email: 'email', password: 'password' })) return;
      const loader = global.Loader;
      if (loader) loader.show('Signing in');
      const res = await submitting(form, () => api('/api/auth/login', {
        method: 'POST',
        body: { email: form.email.value.trim(), password: form.password.value },
      }));
      if (res.ok) { location.href = res.redirect || '/'; return; }
      if (loader) loader.hide();
      showFailure(form, res);
    });
  }

  // One page, two steps. The email lives in this closure between them and is
  // never put in the URL - AUTH_API.md section 2 is explicit about that.
  function forgot(form) {
    const steps = {
      ask: $('[data-step="ask"]', form),
      reset: $('[data-step="reset"]', form),
    };
    const sentTo = $('[data-sent-to]', form);
    const resend = $('[data-resend]', form);
    let email = '';

    function step(name) {
      Object.entries(steps).forEach(([k, el]) => { if (el) el.hidden = k !== name; });
      const focus = steps[name] && steps[name].querySelector('input');
      if (focus) focus.focus();
    }

    function holdResend(seconds) {
      if (!resend) return;
      let left = Math.ceil(seconds || 0);
      resend.disabled = true;
      const tick = () => {
        if (left <= 0) {
          clearInterval(timer);
          resend.disabled = false;
          resend.textContent = 'Resend code';
          return;
        }
        resend.textContent = 'Resend code in ' + left + ' s';
        left -= 1;
      };
      tick();
      const timer = setInterval(tick, 1000);
    }

    async function sendCode() {
      const res = await api('/api/auth/forgot', { method: 'POST', body: { email } });
      if (res.ok) {
        // Always 200 for a well-formed address, registered or not, so this
        // says nothing about whether the account exists.
        showBanner(form, res.message || 'If that email is registered, a code is on its way.', 'info');
        if (sentTo) sentTo.textContent = email;
        step('reset');
        holdResend(res.resend_after || 60);
        return;
      }
      showFailure(form, res);
    }

    form.addEventListener('submit', async e => {
      e.preventDefault();
      clearErrors(form);
      if (!steps.reset.hidden) {
        if (!valid(form, { otp: 'otp', new_password: 'password' }, email)) return;
        const res = await submitting(form, () => api('/api/auth/reset', {
          method: 'POST',
          body: { email, otp: form.otp.value.trim(), new_password: form.new_password.value },
        }));
        if (res.ok) { location.href = res.redirect || '/login'; return; }
        // A wrong code is worth saying how many tries are left, which the
        // generic banner would drop.
        const err = res.error || {};
        if (err.code === 'otp_invalid' && typeof err.attempts_left === 'number') {
          showFieldErrors(form, { otp: err.message });
          showBanner(form, err.message + ' ' + err.attempts_left +
                     (err.attempts_left === 1 ? ' try left.' : ' tries left.'));
          return;
        }
        if (err.code === 'otp_expired') {
          showFailure(form, res);
          if (resend) { resend.disabled = false; resend.textContent = 'Send a new code'; }
          return;
        }
        showFailure(form, res);
        return;
      }
      if (!valid(form, { email: 'email' })) return;
      email = form.email.value.trim();
      await submitting(form, sendCode);
    });

    if (resend) resend.addEventListener('click', async () => {
      clearErrors(form);
      resend.disabled = true;
      await sendCode();
    });

    $('[data-back]', form).addEventListener('click', () => {
      clearErrors(form);
      step('ask');
    });
  }

  function change(form) {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      clearErrors(form);
      if (!valid(form, { new_password: 'password' }, form.dataset.email)) return;
      if (form.new_password.value === form.current_password.value) {
        showFieldErrors(form, { new_password: 'Choose a password you have not used here before.' });
        return;
      }
      const res = await submitting(form, () => api('/api/auth/change-password', {
        method: 'POST',
        body: { current_password: form.current_password.value,
                new_password: form.new_password.value },
      }));
      if (res.ok) { location.href = res.redirect || '/'; return; }
      showFailure(form, res);
    });
  }

  // ---- header ------------------------------------------------------------

  function wireLogout() {
    document.querySelectorAll('[data-logout]').forEach(button => {
      button.addEventListener('click', async () => {
        button.disabled = true;
        if (global.Loader) global.Loader.show('Signing out');
        await api('/api/auth/logout', { method: 'POST' });
        // Whatever the server said: the session is over on this screen.
        location.href = '/login';
      });
    });
  }

  const PAGES = { login, forgot, change };

  document.addEventListener('DOMContentLoaded', () => {
    wireLogout();
    document.querySelectorAll('form[data-auth]').forEach(form => {
      forgiveOnInput(form);
      wirePeek(form);
      wireStrength(form);
      const run = PAGES[form.dataset.auth];
      if (run) run(form);
    });
  });

  // admin.js uses the same helper, and the console is the quickest way to
  // check a response shape by hand.
  global.auth = { api, cookie, clearErrors, showBanner, showFailure,
                  showFieldErrors, submitting, valid, forgiveOnInput, wirePeek,
                  wireStrength, clock, passwordError, PASSWORD_CLASSES, PASSWORD_MIN };
})(window);
