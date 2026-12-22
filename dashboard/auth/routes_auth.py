"""
/api/auth/... - login, refresh, logout, me, change-password, forgot, reset.
Owner: data & backend. Request and response shapes: AUTH_API.md section 3.
"""
from datetime import timedelta

from flask import Blueprint, g, request

from . import mailer, otp, passwords, ratelimit, settings, store, tokens
from .errors import check, fail, ok

bp = Blueprint('auth', __name__, url_prefix='/api/auth')


def body():
    """The JSON object sent, or 400. Form posts and query strings are not read."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        fail(400, 'validation_error', 'Send the fields as a JSON object.', fields={})
    return data


def text(data, key, limit=1024):
    """A string field, or '' - long junk is cut off before it reaches Argon2."""
    v = data.get(key)
    return v[:limit] if isinstance(v, str) else ''


def client():
    return request.remote_addr or 'unknown'


@bp.post('/login')
def login():
    data = body()
    email, password = passwords.clean_email(data.get('email')), text(data, 'password')
    check(email=passwords.email_error(email),
          password=None if password else 'Enter a password.')
    ratelimit.hit(f'login:{client()}', limit=30, window_seconds=600)

    user = store.find_by_email(email)
    if not user:
        passwords.burn_time(password)
        _bad_credentials()

    locked = store.parse(user['locked_until'])
    if locked and locked > store.now():
        _locked(locked)

    if not passwords.verify(user['password_hash'], password):
        failures = user['failed_logins'] + 1
        if failures >= settings.MAX_FAILED_LOGINS:
            until = store.now() + timedelta(minutes=settings.LOCKOUT_MINUTES)
            store.update_user(user['id'], failed_logins=0, locked_until=store.iso(until))
            _locked(until)
        store.update_user(user['id'], failed_logins=failures)
        _bad_credentials()

    if not user['is_active']:
        fail(403, 'account_disabled', 'This account has been deactivated. Contact an administrator.')

    changes = dict(failed_logins=0, locked_until=None, last_login_at=store.iso(store.now()))
    if passwords.needs_rehash(user['password_hash']):
        changes['password_hash'] = passwords.hash_password(password)
    store.update_user(user['id'], **changes)

    pair = tokens.Pair(user)
    response, status = ok(user=store.public(user),
                          redirect='/change-password' if user['must_change_password'] else '/')
    return pair.set_cookies(response), status


def _bad_credentials():
    fail(401, 'invalid_credentials', 'Email or password is incorrect.')


def _locked(until):
    wait = max(1, int((until - store.now()).total_seconds()))
    fail(423, 'account_locked',
         f'Too many failed attempts. Try again in {(wait + 59) // 60} minutes.', retry_after=wait)


@bp.post('/refresh')
def refresh():
    token = request.cookies.get(tokens.REFRESH_COOKIE)
    try:
        if not token:
            raise tokens.TokenError('invalid')
        user, pair = tokens.rotate(token, request.headers.get(tokens.CSRF_HEADER))
    except tokens.TokenError as e:
        if e.kind == 'csrf':
            fail(401, 'csrf_failed', 'Missing or wrong X-CSRF-TOKEN header.')
        g.clear_cookies = True
        fail(401, 'unauthorized', 'Your session has ended. Please log in again.')
    response, status = ok(user=store.public(user))
    return pair.set_cookies(response), status


@bp.post('/logout')
def logout():
    token = request.cookies.get(tokens.REFRESH_COOKIE)
    if token:
        try:
            claims = tokens.decode(token, 'refresh')
            if not tokens.csrf_ok(claims, request.headers.get(tokens.CSRF_HEADER)):
                fail(401, 'csrf_failed', 'Your session could not be verified. Reload the page and try again.')
            tokens.revoke(claims, 'logout')
        except tokens.TokenError:
            pass                      # expired or junk: nothing to revoke, still log out
    response, status = ok()
    return tokens.clear_cookies(response), status


@bp.get('/me')
def me():
    return ok(user=store.public(g.user))


@bp.post('/change-password')
def change_password():
    data = body()
    current, new = text(data, 'current_password'), text(data, 'new_password')
    user = g.user
    check(current_password=None if current else 'Enter your current password.',
          new_password=passwords.password_error(new, user['email']))
    if not passwords.verify(user['password_hash'], current):
        fail(400, 'wrong_password', 'Your current password is not right.',
             fields={'current_password': 'Not right.'})
    if new == current:
        check(new_password='Choose a password different from the current one.')

    store.set_password(user['id'], passwords.hash_password(new), must_change=False, reason='password')
    pair = tokens.Pair(store.get_user(user['id']))      # this session carries on; others end
    response, status = ok(redirect='/')
    return pair.set_cookies(response), status


@bp.post('/forgot')
def forgot():
    data = body()
    email = passwords.clean_email(data.get('email'))
    check(email=passwords.email_error(email))
    ratelimit.hit(f'forgot:{client()}', limit=10, window_seconds=600)
    wait = ratelimit.wait_left(f'otp:{email}', settings.OTP_RESEND_SECONDS)
    if wait:
        fail(429, 'too_many_requests', 'A code was sent a moment ago. Wait before asking again.',
             retry_after=wait)

    user = store.find_by_email(email)
    if user and user['is_active']:
        mailer.send_otp(user, otp.issue(user))
    else:
        otp.issue_decoy(email)
    return ok(message='If that email is registered, a code is on its way.',
              resend_after=settings.OTP_RESEND_SECONDS)


@bp.post('/reset')
def reset():
    data = body()
    email = passwords.clean_email(data.get('email'))
    code, new = text(data, 'otp', 32).strip(), text(data, 'new_password')
    check(email=passwords.email_error(email),
          otp=None if len(code) == 6 and code.isdigit() else 'Enter the 6-digit code.',
          new_password=passwords.password_error(new, email))
    ratelimit.hit(f'reset:{client()}', limit=20, window_seconds=600)

    user = store.find_by_email(email)
    if not user or not user['is_active']:
        otp.consume_decoy(email)              # always fails, like a wrong code
    reset_id = otp.consume(user, code)
    store.set_password(user['id'], passwords.hash_password(new), must_change=False, reason='password')
    otp.mark_used(reset_id)
    return ok(redirect='/login')
