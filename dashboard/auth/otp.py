"""
Emailed one-time codes for "forgot password". Owner: data & backend.

A code is 6 random digits, valid OTP_MINUTES, OTP_ATTEMPTS wrong tries,
single use. Only a keyed hash (HMAC-SHA256 with the JWT secret) is stored,
so users.db alone does not reveal a live code.

The answers never say whether an email is registered. An unknown email
gets a decoy that is never emailed and never matches but otherwise behaves
like a real code: same replies, same attempt count, same expiry - so trying
to reset an unregistered address looks exactly like getting the code wrong.
"""
import hashlib
import hmac
import secrets
import threading
import time

from . import settings, store
from .errors import fail


def _hash(user_id, code):
    return hmac.new(settings.JWT_SECRET.encode(), f'{user_id}:{code}'.encode(),
                    hashlib.sha256).hexdigest()


def issue(user):
    """A new code for the user; any earlier unused code stops working."""
    code = f'{secrets.randbelow(10 ** 6):06d}'
    t = store.now()
    with store.db() as con:
        con.execute('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
                    (store.iso(t), user['id']))
        con.execute('INSERT INTO password_resets (user_id, otp_hash, created_at, expires_at)'
                    ' VALUES (?,?,?,?)',
                    (user['id'], _hash(user['id'], code), store.iso(t),
                     store.later(minutes=settings.OTP_MINUTES)))
    return code


def consume(user, code):
    """Check the user's latest code. Returns the row id to mark used once the
    new password is saved, or fails 400 otp_invalid / otp_expired."""
    with store.db() as con:
        row = con.execute('SELECT * FROM password_resets WHERE user_id = ? AND used_at IS NULL'
                          ' ORDER BY id DESC LIMIT 1', (user['id'],)).fetchone()
        if (not row or store.parse(row['expires_at']) < store.now()
                or row['attempts'] >= settings.OTP_ATTEMPTS):
            _expired()
        if hmac.compare_digest(row['otp_hash'], _hash(user['id'], code)):
            return row['id']
        attempts = row['attempts'] + 1
        con.execute('UPDATE password_resets SET attempts = ? WHERE id = ?', (attempts, row['id']))
    _invalid(settings.OTP_ATTEMPTS - attempts)


def mark_used(reset_id):
    with store.db() as con:
        con.execute('UPDATE password_resets SET used_at = ? WHERE id = ?',
                    (store.iso(store.now()), reset_id))


# ---- decoys for unknown emails ------------------------------------------

_decoys = {}
_decoy_lock = threading.Lock()


def issue_decoy(email):
    with _decoy_lock:
        now = time.monotonic()
        for k in [k for k, d in _decoys.items() if d['expires'] < now]:
            del _decoys[k]
        _decoys[email] = {'expires': now + settings.OTP_MINUTES * 60, 'attempts': 0}


def consume_decoy(email):
    with _decoy_lock:
        d = _decoys.get(email)
        if not d or d['expires'] < time.monotonic() or d['attempts'] >= settings.OTP_ATTEMPTS:
            _expired()
        d['attempts'] += 1
        left = settings.OTP_ATTEMPTS - d['attempts']
    _invalid(left)


def _expired():
    fail(400, 'otp_expired', 'That code has expired or was used up. Ask for a new one.')


def _invalid(left):
    fail(400, 'otp_invalid',
         'That code is not right.' + (f' {left} tries left.' if left else ' Ask for a new one.'),
         attempts_left=left)
