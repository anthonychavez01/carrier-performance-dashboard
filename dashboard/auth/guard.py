"""
Who is asking - checked before every request. Owner: data & backend.

Deny by default: every route needs a logged-in user unless it is listed in
PUBLIC below. That covers the dashboard page, /api/data and /api/lanes, and
anything added later, without each route having to remember.

    valid access token                → g.user is set, request goes ahead
    access expired, GET, refresh ok   → a new pair is issued silently (set on
                                        the response) and the request goes ahead
    access expired, a write           → 401 token_expired (the page's api()
                                        helper refreshes and retries)
    nothing usable                    → page: redirect to /login
                                        API:  401 unauthorized

Then, for a logged-in user: writes must carry the CSRF header; a temporary
password allows only the change-password routes; /admin needs role admin.
"""
from flask import g, redirect, request

from . import store, tokens
from .errors import fail

# Endpoints anyone may reach.
PUBLIC = {'static', 'auth.login', 'auth.refresh', 'auth.logout', 'auth.forgot', 'auth.reset',
          'auth_pages.login', 'auth_pages.forgot_password'}

# What a user still on a temporary password may reach.
TEMPORARY_PASSWORD_OK = {'auth.me', 'auth.change_password', 'auth_pages.change_password'}

ADMIN_ONLY_PAGES = {'auth_pages.admin_users'}

# Never accepted in a URL. A request carrying one is refused outright, so a
# password can never end up in browser history, proxy logs or the server log.
CREDENTIAL_PARAMS = {'email', 'password', 'current_password', 'new_password',
                     'temp_password', 'otp'}

SAFE_METHODS = {'GET', 'HEAD', 'OPTIONS'}


def is_api():
    return request.path.startswith('/api/')


def before_request():
    g.user = None
    g.new_pair = None
    g.clear_cookies = False

    if CREDENTIAL_PARAMS & set(request.args):
        fail(400, 'credentials_in_url',
             'Credentials must be sent in the request body, never in the URL.')

    endpoint = request.endpoint or ''
    if endpoint in PUBLIC or not endpoint:      # not endpoint: a 404, let Flask answer
        if endpoint == 'auth_pages.login' and _identify(quiet=True):
            return redirect('/change-password' if g.user['must_change_password'] else '/')
        return None

    if not _identify(quiet=False):
        if not is_api():
            return redirect('/login')
        # _identify(quiet=False) has already failed with the right code.

    user = g.user
    if request.method not in SAFE_METHODS and not tokens.csrf_ok(
            g.access_claims, request.headers.get(tokens.CSRF_HEADER)):
        fail(401, 'csrf_failed', 'Your session could not be verified. Reload the page and try again.')

    if user['must_change_password'] and endpoint not in TEMPORARY_PASSWORD_OK:
        if not is_api():
            return redirect('/change-password')
        fail(403, 'password_change_required', 'Please set a new password to continue.')

    if (endpoint.startswith('admin.') or endpoint in ADMIN_ONLY_PAGES) and user['role'] != 'admin':
        if not is_api():
            return redirect('/')
        fail(403, 'forbidden', 'Only an administrator can do that.')
    return None


def _identify(quiet):
    """Set g.user / g.access_claims from the cookies. Returns True on success.
    With quiet=False an API request that cannot be identified fails here with
    401 token_expired or 401 unauthorized; a page request just returns False."""
    access = request.cookies.get(tokens.ACCESS_COOKIE)
    refresh = request.cookies.get(tokens.REFRESH_COOKIE)
    expired = False
    if access:
        try:
            claims = tokens.decode(access, 'access')
            user = tokens.live_user(claims)
            if user:
                g.user, g.access_claims = user, claims
                return True
        except tokens.TokenError as e:
            expired = e.kind == 'expired'

    # Renew silently, but only on a read: a write must not change state on the
    # strength of a token it never proved it holds (no CSRF check is possible
    # here), so a write gets token_expired and the page's helper refreshes.
    if refresh and request.method in SAFE_METHODS:
        try:
            user, pair = tokens.rotate(refresh, check_csrf=False)
            g.user, g.access_claims, g.new_pair = user, pair.access_claims, pair
            return True
        except tokens.TokenError:
            g.clear_cookies = True

    if quiet or not is_api():
        return False
    if refresh and (expired or not access) and request.method not in SAFE_METHODS:
        fail(401, 'token_expired', 'Your session needs refreshing.')
    fail(401, 'unauthorized', 'Please log in.')


def after_request(response):
    if g.get('new_pair'):
        g.new_pair.set_cookies(response)
    elif g.get('clear_cookies'):
        tokens.clear_cookies(response)
    return response


def current_user():
    """For templates: the `user` object, or None (AUTH_API.md section 2)."""
    return store.public(g.user) if g.get('user') else None
