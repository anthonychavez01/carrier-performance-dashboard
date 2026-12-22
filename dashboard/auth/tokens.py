"""
JWT access and refresh tokens, and the cookies that carry them. Owner: data & backend.

    access token    15 min. Proves who is asking on every request.
    refresh token   7 days. Only ever used to get a new pair (rotate()).

Both are HS256 JWTs signed with settings.JWT_SECRET and travel in HttpOnly
cookies, so page scripts can never read them. Each carries a random `csrf`
value that is ALSO set in a readable cookie; a write request must echo it in
the X-CSRF-TOKEN header (double-submit), which a page on another site cannot
do. Each also carries `ver`, the user's token_version: bumping that number
(password change, reset, deactivation) makes every older token fail at once.

Cookie names and the header are the ones AUTH_API.md documents.
"""
import hmac
import secrets
from datetime import timedelta

import jwt

from . import settings, store

ACCESS_COOKIE = 'access_token_cookie'
REFRESH_COOKIE = 'refresh_token_cookie'
CSRF_ACCESS_COOKIE = 'csrf_access_token'
CSRF_REFRESH_COOKIE = 'csrf_refresh_token'
CSRF_HEADER = 'X-CSRF-TOKEN'

ALGORITHM = 'HS256'
ISSUER = 'carrier-performance-dashboard'
LEEWAY = 10                        # seconds of clock skew tolerated


class TokenError(Exception):
    """`kind` is 'expired', 'invalid', or 'csrf' (header missing or wrong)."""

    def __init__(self, kind):
        super().__init__(kind)
        self.kind = kind


class Pair:
    """A freshly issued access + refresh token and their CSRF values."""

    def __init__(self, user):
        self.access, self.access_claims = _encode(user, 'access', timedelta(minutes=settings.ACCESS_TOKEN_MINUTES))
        self.refresh, self.refresh_claims = _encode(user, 'refresh', timedelta(days=settings.REFRESH_TOKEN_DAYS))
        with store.db() as con:
            con.execute('INSERT INTO refresh_tokens (jti, user_id, issued_at, expires_at)'
                        ' VALUES (?,?,?,?)',
                        (self.refresh_claims['jti'], user['id'],
                         store.iso(store.now()),
                         store.iso(store.now() + timedelta(days=settings.REFRESH_TOKEN_DAYS))))

    def set_cookies(self, response):
        # Cookies outlive the access token on purpose: an expired access token
        # still arriving lets the server answer `token_expired` (refresh and
        # retry) rather than `unauthorized` (go and log in).
        age = settings.REFRESH_TOKEN_DAYS * 86400
        _cookie(response, ACCESS_COOKIE, self.access, age, http_only=True)
        _cookie(response, REFRESH_COOKIE, self.refresh, age, http_only=True)
        _cookie(response, CSRF_ACCESS_COOKIE, self.access_claims['csrf'], age, http_only=False)
        _cookie(response, CSRF_REFRESH_COOKIE, self.refresh_claims['csrf'], age, http_only=False)
        return response


def _encode(user, kind, lifetime):
    t = store.now()
    claims = dict(sub=str(user['id']), type=kind, iss=ISSUER, iat=t, nbf=t, exp=t + lifetime,
                  jti=secrets.token_urlsafe(24), csrf=secrets.token_urlsafe(24),
                  ver=user['token_version'])
    if kind == 'access':
        claims['role'] = user['role']
    return jwt.encode(claims, settings.JWT_SECRET, algorithm=ALGORITHM), claims


def decode(token, kind):
    """Verified claims of a token of the given kind, or TokenError."""
    try:
        claims = jwt.decode(token, settings.JWT_SECRET, algorithms=[ALGORITHM], issuer=ISSUER,
                            leeway=LEEWAY,
                            options={'require': ['exp', 'iat', 'sub', 'jti', 'type', 'csrf', 'ver']})
    except jwt.ExpiredSignatureError:
        raise TokenError('expired')
    except jwt.PyJWTError:
        raise TokenError('invalid')
    if claims.get('type') != kind:
        raise TokenError('invalid')
    return claims


def csrf_ok(claims, header_value):
    return bool(header_value) and hmac.compare_digest(str(claims['csrf']), str(header_value))


def live_user(claims):
    """The token's user if the account still exists, is active and the token
    is from its current token_version; otherwise None."""
    user = store.get_user(int(claims['sub']))
    if not user or not user['is_active'] or user['token_version'] != claims['ver']:
        return None
    return user


def rotate(refresh_token, csrf_header=None, check_csrf=True):
    """Spend a refresh token on a new pair: (user, Pair) or TokenError('invalid').

    Every refresh token works ONCE. Using it revokes it ('rotated'). If a
    token that was already rotated comes back, someone may be holding a
    stolen copy, so every session of that user is ended ('reuse').

    One exception: a page load and the requests it fires (the port network's
    /api/lanes, say) can all arrive holding the same just-expired access token
    and the same refresh token. The first rotates it; the others arrive a
    moment later with a token that is already spent. Within
    ROTATION_GRACE_SECONDS of the rotation that is a race, not a theft, and
    they get a pair of their own."""
    claims = decode(refresh_token, 'refresh')
    if check_csrf and not csrf_ok(claims, csrf_header):
        raise TokenError('csrf')          # caller's mistake: the session itself stays
    user = live_user(claims)
    with store.db() as con:
        row = con.execute('SELECT * FROM refresh_tokens WHERE jti = ?', (claims['jti'],)).fetchone()
    if not user or not row:
        raise TokenError('invalid')
    if row['revoked_at']:
        age = (store.now() - store.parse(row['revoked_at'])).total_seconds()
        if row['revoked_reason'] != 'rotated' or age > settings.ROTATION_GRACE_SECONDS:
            store.end_sessions(user['id'], 'reuse')
            raise TokenError('invalid')
    pair = Pair(user)
    if not row['revoked_at']:
        with store.db() as con:
            con.execute("UPDATE refresh_tokens SET revoked_at = ?, revoked_reason = 'rotated',"
                        " replaced_by = ? WHERE jti = ?",
                        (store.iso(store.now()), pair.refresh_claims['jti'], claims['jti']))
    return user, pair


def revoke(refresh_claims, reason):
    with store.db() as con:
        con.execute('UPDATE refresh_tokens SET revoked_at = ?, revoked_reason = ?'
                    ' WHERE jti = ? AND revoked_at IS NULL',
                    (store.iso(store.now()), reason, refresh_claims['jti']))


def clear_cookies(response):
    for name in (ACCESS_COOKIE, REFRESH_COOKIE, CSRF_ACCESS_COOKIE, CSRF_REFRESH_COOKIE):
        response.delete_cookie(name, path='/', secure=settings.COOKIE_SECURE, samesite='Lax')
    return response


def _cookie(response, name, value, max_age, http_only):
    # SameSite=Lax rather than Strict: Strict drops the cookies when someone
    # opens the dashboard from a link in Outlook, landing them on /login while
    # logged in. Cross-site writes are stopped by the CSRF header either way.
    response.set_cookie(name, value, max_age=max_age, path='/', httponly=http_only,
                        secure=settings.COOKIE_SECURE, samesite='Lax')
