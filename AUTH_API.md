# Auth API

How the frontend talks to the login layer. Backend: `dashboard/auth/` (data &
backend). Pages and scripts: `templates/auth/`, `templates/admin/`,
`static/js/auth.js`, `static/js/admin.js` (frontend & charts).

**Shared file** - same rule as `CONTRACT.md`: agree a change here first.

---

## 1. Ground rules

- **Everything that carries a credential is a `POST` with a JSON body.**
  Email, password, OTP never go in the URL. The server rejects any request
  that has them in the query string (`400 credentials_in_url`).
  Send with `fetch` - no `<form action=...>` submits.
- **Tokens live in cookies the server sets. JavaScript never sees them.**

  | Cookie | Readable by JS | Token valid | Purpose |
  |---|---|---|---|
  | `access_token_cookie` | no (HttpOnly) | 15 min | proves who you are |
  | `refresh_token_cookie` | no (HttpOnly) | 7 days | gets a new access token |
  | `csrf_access_token` | **yes** | 15 min | copy into `X-CSRF-TOKEN` on writes |
  | `csrf_refresh_token` | **yes** | 7 days | copy into `X-CSRF-TOKEN` on `/api/auth/refresh` and `/api/auth/logout` |

  All four: path `/`, `SameSite=Lax`, kept by the browser for 7 days (the
  token inside may have expired sooner - the server decides), `Secure` once
  the site runs on HTTPS.
- **GET requests renew themselves.** A `GET` (page or API) that arrives with
  an expired access token but a good refresh token is answered normally and
  the server sets fresh cookies on the response. So plain `fetch` GETs - like
  the existing ones in `network.js` - need no change. Only writes
  (`POST`/`PATCH`/`DELETE`) get `401 token_expired`, which the helper in
  section 5 handles.

- **CSRF header:** every `POST` / `PATCH` / `DELETE` made while logged in
  sends `X-CSRF-TOKEN: <value of csrf_access_token>` - except `refresh` and
  `logout`, which send `csrf_refresh_token` (they must work after the
  15-minute access token has expired). Not needed for `login`, `forgot`,
  `reset` (no one is logged in yet). The helper in section 5 does all this.
- Always send `credentials: 'same-origin'` and `Content-Type: application/json`.

### Responses

Success - HTTP 2xx:

    { "ok": true, ...fields }

Failure - HTTP 4xx, always this shape:

    { "ok": false,
      "error": { "code": "validation_error",
                 "message": "Readable sentence, safe to show the user.",
                 "fields": { "email": "Not a valid email address." },   // only on 400 validation_error
                 "retry_after": 840 } }                                  // seconds, only on 423 / 429

Show `error.message` as is; branch on `error.code`, never on the message.

| HTTP | `code` | When |
|---|---|---|
| 400 | `validation_error` | a field failed the rules in section 4 - see `fields` |
| 400 | `credentials_in_url` | email / password / otp was put in the query string |
| 400 | `wrong_password` | change-password: the current password is wrong |
| 400 | `otp_invalid` | reset: code wrong; `attempts_left` tells how many tries remain |
| 400 | `otp_expired` | reset: code older than 10 min, or 5 wrong tries - request a new one |
| 401 | `invalid_credentials` | login: email or password wrong (deliberately not saying which) |
| 401 | `token_expired` | access token expired - call refresh, then retry (helper below does it) |
| 401 | `unauthorized` | no / bad token, or refresh failed - go to `/login` |
| 401 | `csrf_failed` | missing or wrong `X-CSRF-TOKEN` (the session is kept - a bug in the caller, not a logout) |
| 403 | `account_disabled` | an admin deactivated the account |
| 403 | `password_change_required` | logged in with a temporary password - go to `/change-password` |
| 403 | `forbidden` | not an admin |
| 404 | `not_found` | admin: no such user |
| 409 | `email_taken` | admin: email already registered |
| 409 | `cannot_modify_self` | admin: tried to deactivate, demote or delete themselves |
| 423 | `account_locked` | 5 failed logins - locked 15 min, see `retry_after` |
| 429 | `too_many_requests` | OTP asked for again within 60 s, or too many login / forgot / reset calls from one address (30 / 10 / 20 per 10 min) - see `retry_after` |

### The `user` object

    { "id": 3, "name": "Jane Doe", "email": "jane.doe@example.com",
      "role": "user",                       // "user" | "admin"
      "must_change_password": false }

---

## 2. Pages (served by the backend, built by the frontend)

| Route | Template | Who | Notes |
|---|---|---|---|
| `GET /login` | `auth/login.html` | anyone | already logged in → redirected to `/` |
| `GET /forgot-password` | `auth/forgot.html` | anyone | **one page, two steps**: (1) email → `forgot`; (2) OTP + new password → `reset`. Keep the email in a JS variable between steps - never in the URL. |
| `GET /change-password` | `auth/change.html` | logged in | forced after a temporary password; also reachable from the header |
| `GET /admin/users` | `admin/users.html` | admin | the user list and its actions; a non-admin is redirected to `/` |
| `GET /` and the dashboard APIs | (existing) | logged in | not logged in → `/login`; temporary password → `/change-password` |

Until a template exists its route answers `501` with a plain-text line naming
the file it is waiting for.

Every page gets `current_user` (the `user` object, or `None` on public
pages) for the header: show the name, a **Log out** button, and an **Admin**
link when `current_user.role == 'admin'`.

---

## 3. Endpoints

### Auth - `/api/auth/...`

**`POST /api/auth/login`** - no CSRF header

    → { "email": "...", "password": "..." }
    ← 200 { "ok": true, "user": {...}, "redirect": "/" }        // or "/change-password"
      sets all four cookies
    ✗ 401 invalid_credentials · 403 account_disabled · 423 account_locked · 400 validation_error · 429

Go to `redirect`.

**`POST /api/auth/refresh`** - header `X-CSRF-TOKEN: <csrf_refresh_token>`, no body

    ← 200 { "ok": true, "user": {...} }       new cookies (the old refresh token stops working)
    ✗ 401 csrf_failed                          header missing / wrong - cookies kept
    ✗ 401 unauthorized                         session over, cookies cleared → go to /login

A refresh token is single-use. If an already-used one is presented again
(after a 20 s grace for two tabs refreshing at once), the server treats it as
stolen and logs that user out everywhere.

**`POST /api/auth/logout`** - header `X-CSRF-TOKEN: <csrf_refresh_token>`, no body

    ← 200 { "ok": true }                      cookies cleared → go to /login

Works even with an expired access token.

**`GET /api/auth/me`**

    ← 200 { "ok": true, "user": {...} }
    ✗ 401

**`POST /api/auth/change-password`** - CSRF header

    → { "current_password": "...", "new_password": "..." }
    ← 200 { "ok": true, "redirect": "/" }     new cookies; every OTHER session of this user is logged out
    ✗ 400 wrong_password · 400 validation_error (fields.new_password - also when it equals the current one)

**`POST /api/auth/forgot`** - no CSRF header

    → { "email": "..." }
    ← 200 { "ok": true, "message": "If that email is registered, a code is on its way.",
            "resend_after": 60 }
    ✗ 429 too_many_requests · 400 validation_error

Always 200 for a well-formed email, registered or not - show `message`, move
to step 2. The email holds a 6-digit code valid 10 minutes. Disable the
"Resend code" button for `resend_after` seconds.

**`POST /api/auth/reset`** - no CSRF header

    → { "email": "...", "otp": "482913", "new_password": "..." }
    ← 200 { "ok": true, "redirect": "/login" }   every session of this user is logged out
    ✗ 400 otp_invalid { attempts_left } · 400 otp_expired · 400 validation_error · 429

An unregistered email gets the same `otp_invalid` / `otp_expired` answers, so
the page cannot tell whether an account exists.

### Admin - `/api/admin/...` (admin only; CSRF header on all writes)

**`GET /api/admin/users`**

    ← 200 { "ok": true, "users": [ { ...user,
            "is_active": true, "locked": false,
            "last_login_at": "2026-10-21T09:14:03Z" | null,
            "created_at": "2026-10-20T11:02:41Z" } ] }        // sorted by name

**`POST /api/admin/users`** - register a user

    → { "name": "...", "email": "...", "role": "user", "temp_password": "..." }
    ← 201 { "ok": true, "user": {...} }       must_change_password is true
    ✗ 409 email_taken · 400 validation_error

The admin gives the temporary password to the user. Nothing is emailed.

**`PATCH /api/admin/users/<id>`** - send only what changes

    → { "name": "...", "role": "admin", "is_active": false, "unlock": true }
    ← 200 { "ok": true, "user": {...} }
    ✗ 404 · 409 cannot_modify_self · 400 validation_error

`is_active: false` logs the user out everywhere. `unlock: true` clears a
login lockout.

**`POST /api/admin/users/<id>/reset-password`**

    → { "temp_password": "..." }
    ← 200 { "ok": true }      user must change it at next login; logged out everywhere; unlocked

**`DELETE /api/admin/users/<id>`**

    ← 200 { "ok": true }
    ✗ 404 · 409 cannot_modify_self

### Existing endpoints

`/api/data` and `/api/lanes` now need a login. They are GETs, so an expired
access token is renewed on the fly (section 1) and `network.js` keeps working
as is. Only when the session is really over (refresh token expired, logged
out, deactivated) do they return `401 unauthorized` in the shape above; send
the user to `/login` then - or use the helper below, which does.

---

## 4. Field rules (server enforces; repeat them in the form for quick feedback)

| Field | Rule |
|---|---|
| `name` | 1-100 characters |
| `email` | valid address, max 254; case does not matter (stored lower-case) |
| `password`, `new_password`, `temp_password` | 12-128 characters, and all four of: a lower-case letter, an upper-case letter, a number, a special character. "Special" is anything that is not a letter or a digit, spaces included, so a passphrase qualifies. Not the same as the email. Every missing class is named in one message (`Add an upper-case letter and a number.`) rather than one per attempt. |

The complexity rules apply wherever a password is **set** - admin create, admin reset, change-password, OTP reset, `manage_users.py`. They are **not** applied when a password is checked, so tightening them never locks out an account whose password predates the change; that password is replaced the next time its owner changes it.
| `otp` | exactly 6 digits |
| `role` | `"user"` or `"admin"` |

---

## 5. Fetch helper (put in `static/js/auth.js`, use it for every call)

```js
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
  const r = await fetch(path, { method, headers, credentials: 'same-origin',
                                body: body === undefined ? undefined : JSON.stringify(body) });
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
```

---

## 6. Running it locally

The backend is in. To try the pages against it:

    pip install -r requirements.txt
    copy .env.example .env                    # once; edit SUBJOB_XLSX etc.
    python manage_users.py create-admin       # your first admin, password typed at a prompt
    python app.py

With `MAIL_BACKEND=console` in `.env` (the default) the OTP email is printed in the
server's console instead of being sent - use that code on the forgot page.
`python manage_users.py list` / `unlock EMAIL` / `set-password EMAIL` help
while testing.
