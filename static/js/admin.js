// The admin user list. Owner: frontend & charts.
// Endpoints and error codes: AUTH_API.md section 3. Everything goes through
// auth.api(), so CSRF, the one-shot refresh and the bounce to /login are
// handled in one place rather than per call.

(function () {
  'use strict';
  const A = window.auth;
  if (!A) return;

  const rowsBody = document.getElementById('userRows');
  if (!rowsBody) return;
  const me = Number(rowsBody.dataset.me || 0);

  const pageBanner = document.querySelector('.card [data-banner]');
  const countLine = document.getElementById('userCount');
  const search = document.getElementById('userSearch');

  const userDialog = document.getElementById('userDialog');
  const userForm = document.getElementById('userForm');
  const resetDialog = document.getElementById('resetDialog');
  const resetForm = document.getElementById('resetForm');
  const confirmDialog = document.getElementById('confirmDialog');
  const confirmForm = document.getElementById('confirmForm');

  let users = [];
  let editing = null;        // the user being edited, or null when adding
  let resetting = null;
  let confirming = null;     // { run, title, body, verb }

  // ---- small helpers -----------------------------------------------------

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };

  function when(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d)) return '—';
    return d.toLocaleString(undefined, { day: '2-digit', month: 'short',
      year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  // Readable, 16 characters, from the browser's own CSPRNG. No 0/O/1/l/I, so
  // it survives being read out over the phone or copied off a sticky note.
  //
  // One character is drawn from each required class first and the rest are
  // free, then the lot is shuffled. Drawing all 16 at random would satisfy
  // the four classes nearly always - and hand the admin a password the
  // server refuses the rest of the time, which is the worst kind of rarely.
  const POOLS = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKMNPQRSTUVWXYZ',
                 '23456789', '-+=?!@#$%&*'];
  const ALL = POOLS.join('');

  function pick(pool, n) {
    const bytes = new Uint32Array(n);
    crypto.getRandomValues(bytes);
    return [...bytes].map(b => pool[b % pool.length]);
  }

  function makePassword(length = 16) {
    const chars = POOLS.map(p => pick(p, 1)[0]).concat(pick(ALL, length - POOLS.length));
    // Fisher-Yates, or the first four characters would always be one per
    // class in the same order. Same CSPRNG as the draw above, not Math.random.
    const rolls = new Uint32Array(chars.length);
    crypto.getRandomValues(rolls);
    for (let i = chars.length - 1; i > 0; i--) {
      const j = rolls[i] % (i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }

  function pageMessage(text, kind) {
    if (!pageBanner) return;
    pageBanner.className = 'banner ' + (kind || 'info');
    pageBanner.textContent = text;
    pageBanner.hidden = false;
    clearTimeout(pageMessage.timer);
    if (kind !== 'bad') pageMessage.timer = setTimeout(() => { pageBanner.hidden = true; }, 8000);
  }

  // A dialog that closes on Cancel, on Escape and on a click outside it.
  function wireDialog(dialog) {
    dialog.querySelectorAll('[data-close]').forEach(b =>
      b.addEventListener('click', () => dialog.close()));
    dialog.addEventListener('click', e => {
      if (e.target === dialog) dialog.close();       // the backdrop
    });
  }
  [userDialog, resetDialog, confirmDialog].forEach(wireDialog);

  // ---- the table ---------------------------------------------------------

  function load() {
    return A.api('/api/admin/users').then(res => {
      if (!res.ok) {
        const tr = el('tr', 'loading');
        const td = el('td', null, (res.error && res.error.message) ||
                                  'Could not load the accounts.');
        td.colSpan = 6;
        tr.appendChild(td);
        rowsBody.replaceChildren(tr);
        return;
      }
      users = res.users || [];
      render();
    });
  }

  function render() {
    const q = (search && search.value.trim().toLowerCase()) || '';
    const shown = users.filter(u =>
      !q || (u.name + ' ' + u.email).toLowerCase().includes(q));

    if (!shown.length) {
      const tr = el('tr', 'loading');
      const td = el('td', null, users.length
        ? 'No account matches that search.' : 'No accounts yet.');
      td.colSpan = 6;
      tr.appendChild(td);
      rowsBody.replaceChildren(tr);
    } else {
      rowsBody.replaceChildren(...shown.map(row));
    }

    if (countLine) {
      const admins = users.filter(u => u.role === 'admin').length;
      const off = users.filter(u => !u.is_active).length;
      countLine.textContent = users.length + (users.length === 1 ? ' account' : ' accounts')
        + ' · ' + admins + (admins === 1 ? ' admin' : ' admins')
        + (off ? ' · ' + off + ' deactivated' : '')
        + (q ? ' · showing ' + shown.length : '');
    }
  }

  function row(u) {
    const tr = el('tr');
    if (!u.is_active) tr.className = 'off';

    const name = el('th', null, u.name);
    name.scope = 'row';
    if (u.id === me) name.appendChild(el('em', 'part', 'you'));
    tr.appendChild(name);

    tr.appendChild(el('td', 'text', u.email));
    tr.appendChild(el('td', 'text', u.role === 'admin' ? 'Admin' : 'User'));

    const status = el('td', 'text');
    status.appendChild(badge(u));
    tr.appendChild(status);

    tr.appendChild(el('td', 'text', when(u.last_login_at)));

    const actions = el('td', 'text edge actions');
    actions.appendChild(action('Edit', () => openUser(u)));
    if (u.locked) actions.appendChild(action('Unlock', () => unlock(u)));
    actions.appendChild(action('Reset password', () => openReset(u)));
    // The server refuses all three of these on yourself with 409
    // cannot_modify_self, so they are not offered rather than offered and
    // then refused.
    if (u.id !== me) {
      actions.appendChild(action(u.is_active ? 'Deactivate' : 'Activate',
        () => setActive(u, !u.is_active)));
      actions.appendChild(action('Delete', () => openDelete(u), 'danger'));
    }
    tr.appendChild(actions);
    return tr;
  }

  function badge(u) {
    if (!u.is_active) return el('span', 'tag off', 'Deactivated');
    if (u.locked) return el('span', 'tag locked', 'Locked');
    if (u.must_change_password) return el('span', 'tag temp', 'Temporary password');
    return el('span', 'tag ok', 'Active');
  }

  function action(label, run, cls) {
    const b = el('button', 'link' + (cls ? ' ' + cls : ''), label);
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
  }

  // ---- add and edit ------------------------------------------------------

  function openUser(u) {
    editing = u || null;
    A.clearErrors(userForm);
    userForm.reset();
    document.getElementById('userDialogTitle').textContent = u ? 'Edit user' : 'Add user';
    document.getElementById('userSave').textContent = u ? 'Save changes' : 'Add user';
    userForm.querySelectorAll('[data-only]').forEach(box => {
      box.hidden = box.dataset.only !== (u ? 'edit' : 'create');
    });
    if (u) {
      userForm.name.value = u.name;
      userForm.role.value = u.role;
      userForm.is_active.checked = !!u.is_active;
      // Deactivating yourself is refused by the server; do not offer it.
      userForm.is_active.disabled = u.id === me;
      userForm.role.disabled = u.id === me;
    } else {
      userForm.role.disabled = false;
      userForm.temp_password.value = makePassword();
    }
    userDialog.showModal();
    userForm.name.focus();
  }

  document.getElementById('addUser').addEventListener('click', () => openUser(null));
  document.getElementById('genPassword').addEventListener('click', () => {
    userForm.temp_password.value = makePassword();
    userForm.temp_password.focus();
    userForm.temp_password.select();
  });

  userForm.addEventListener('submit', async e => {
    e.preventDefault();
    A.clearErrors(userForm);

    if (editing) {
      // Only what changed, as the endpoint asks.
      const body = {};
      if (userForm.name.value.trim() !== editing.name) body.name = userForm.name.value.trim();
      if (!userForm.role.disabled && userForm.role.value !== editing.role) body.role = userForm.role.value;
      if (!userForm.is_active.disabled && userForm.is_active.checked !== !!editing.is_active) {
        body.is_active = userForm.is_active.checked;
      }
      if (!Object.keys(body).length) { userDialog.close(); return; }
      if (body.name !== undefined && !A.valid(userForm, { name: 'name' })) return;

      const res = await A.submitting(userForm, () =>
        A.api('/api/admin/users/' + editing.id, { method: 'PATCH', body }));
      if (!res.ok) return A.showFailure(userForm, res);
      userDialog.close();
      pageMessage(editing.name + ' updated.');
      return load();
    }

    if (!A.valid(userForm, { name: 'name', email: 'email', temp_password: 'password' },
                 userForm.email.value)) return;
    const res = await A.submitting(userForm, () => A.api('/api/admin/users', {
      method: 'POST',
      body: { name: userForm.name.value.trim(),
              email: userForm.email.value.trim(),
              role: userForm.role.value,
              temp_password: userForm.temp_password.value },
    }));
    if (!res.ok) return A.showFailure(userForm, res);
    const password = userForm.temp_password.value;
    userDialog.close();
    // Said once, and only here: the server never shows it again and nothing
    // is emailed.
    pageMessage('Added ' + res.user.name + '. Their temporary password is ' +
                password + ' — give it to them now, it is not shown again.');
    return load();
  });

  // ---- the row actions ---------------------------------------------------

  async function patch(u, body, said) {
    const res = await A.api('/api/admin/users/' + u.id, { method: 'PATCH', body });
    if (!res.ok) return pageMessage((res.error && res.error.message) ||
                                    'That did not work.', 'bad');
    pageMessage(said);
    return load();
  }

  const unlock = u => patch(u, { unlock: true }, u.name + ' unlocked.');

  function setActive(u, active) {
    if (active) return patch(u, { is_active: true }, u.name + ' can sign in again.');
    confirm({
      title: 'Deactivate ' + u.name + '?',
      body: 'They are signed out everywhere and cannot sign in until you turn '
          + 'the account back on. Nothing is deleted.',
      verb: 'Deactivate',
      run: () => patch(u, { is_active: false }, u.name + ' deactivated.'),
    });
  }

  function openReset(u) {
    resetting = u;
    A.clearErrors(resetForm);
    resetForm.reset();
    resetDialog.querySelector('[data-who]').textContent = u.name;
    resetForm.temp_password.value = makePassword();
    resetDialog.showModal();
  }

  document.getElementById('genReset').addEventListener('click', () => {
    resetForm.temp_password.value = makePassword();
    resetForm.temp_password.focus();
    resetForm.temp_password.select();
  });

  resetForm.addEventListener('submit', async e => {
    e.preventDefault();
    A.clearErrors(resetForm);
    if (!A.valid(resetForm, { temp_password: 'password' }, resetting.email)) return;
    const password = resetForm.temp_password.value;
    const res = await A.submitting(resetForm, () =>
      A.api('/api/admin/users/' + resetting.id + '/reset-password', {
        method: 'POST', body: { temp_password: password } }));
    if (!res.ok) return A.showFailure(resetForm, res);
    resetDialog.close();
    pageMessage('Password reset for ' + resetting.name + '. The temporary password is '
                + password + ' — give it to them now, it is not shown again.');
    return load();
  });

  function openDelete(u) {
    confirm({
      title: 'Delete ' + u.name + '?',
      body: u.email + ' loses access immediately and the account cannot be '
          + 'brought back. To stop someone signing in for a while, deactivate '
          + 'them instead.',
      verb: 'Delete',
      run: async () => {
        const res = await A.api('/api/admin/users/' + u.id, { method: 'DELETE' });
        if (!res.ok) return pageMessage((res.error && res.error.message) ||
                                        'That did not work.', 'bad');
        pageMessage(u.name + ' deleted.');
        return load();
      },
    });
  }

  function confirm(what) {
    confirming = what;
    A.clearErrors(confirmForm);
    confirmDialog.querySelector('[data-title]').textContent = what.title;
    confirmDialog.querySelector('[data-body]').textContent = what.body;
    confirmDialog.querySelector('[data-go]').textContent = what.verb;
    confirmDialog.showModal();
  }

  confirmForm.addEventListener('submit', async e => {
    e.preventDefault();
    const run = confirming && confirming.run;
    await A.submitting(confirmForm, () => run());
    confirmDialog.close();
  });

  // ---- go ----------------------------------------------------------------

  // These two are not form[data-auth], so the shared wiring is applied here.
  [userForm, resetForm].forEach(f => {
    A.forgiveOnInput(f); A.wirePeek(f); A.wireStrength(f);
  });
  if (search) search.addEventListener('input', render);
  load();
})();
