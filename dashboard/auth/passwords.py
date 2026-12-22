"""
Password hashing and the field rules of AUTH_API.md section 4. Owner: data & backend.

Hashes are Argon2id (argon2-cffi), with RFC 9106's low-memory profile:
3 passes over 64 MiB, 4 lanes. Each hash takes a noticeable fraction of a
second on purpose - it is what makes a stolen users.db slow to attack.
If the parameters are raised later, existing hashes are upgraded the next
time their owner logs in (needs_rehash).
"""
import re

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

_hasher = PasswordHasher(time_cost=3, memory_cost=64 * 1024, parallelism=4,
                         hash_len=32, salt_len=16, type=Type.ID)

# Verified against when the email is unknown, so a wrong email takes as long
# as a wrong password and the timing does not say which accounts exist.
_DUMMY = _hasher.hash('timing-equaliser-not-a-real-password')

PASSWORD_MIN, PASSWORD_MAX = 12, 128
_EMAIL = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')

# The four character classes a password must contain, in the order the
# message lists them. "Special" is anything that is not a letter or a digit,
# punctuation and spaces alike, so a passphrase counts rather than being
# turned away for not looking like line noise.
PASSWORD_CLASSES = (
    ('a lower-case letter', re.compile(r'[a-z]')),
    ('an upper-case letter', re.compile(r'[A-Z]')),
    ('a number', re.compile(r'[0-9]')),
    ('a special character', re.compile(r'[^A-Za-z0-9]')),
)


def hash_password(password):
    return _hasher.hash(password)


def verify(password_hash, password):
    """True if the password matches. Never raises for a bad password."""
    try:
        return _hasher.verify(password_hash or _DUMMY, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def burn_time(password):
    """Spend a verification's worth of time for an account that does not exist."""
    verify(_DUMMY, password or '')


def needs_rehash(password_hash):
    return _hasher.check_needs_rehash(password_hash)


# ---- field rules ------------------------------------------------------------

def clean_email(value):
    return (value or '').strip().lower() if isinstance(value, str) else ''


def email_error(email):
    if not email:
        return 'Enter an email address.'
    if len(email) > 254 or not _EMAIL.match(email):
        return 'Not a valid email address.'
    return None


def name_error(name):
    if not isinstance(name, str) or not name.strip():
        return 'Enter a name.'
    if len(name.strip()) > 100:
        return 'Use at most 100 characters.'
    return None


def _listed(parts):
    """['a number', 'a symbol'] -> 'a number and a symbol'."""
    if len(parts) == 1:
        return parts[0]
    return ', '.join(parts[:-1]) + ' and ' + parts[-1]


def password_error(password, email=''):
    """The one thing wrong with a password, or None. Every place a password is
    SET goes through here - admin create, admin reset, change-password, the
    OTP reset and manage_users.py - so the rules cannot differ between them.

    Deliberately not called when a password is CHECKED. Tightening the rules
    must not lock out an account whose password predates them; that password
    is replaced the next time its owner changes it."""
    if not isinstance(password, str) or not password:
        return 'Enter a password.'
    if len(password) < PASSWORD_MIN:
        return f'Use at least {PASSWORD_MIN} characters.'
    if len(password) > PASSWORD_MAX:
        return f'Use at most {PASSWORD_MAX} characters.'
    # Every missing class at once. One at a time would walk somebody through
    # four rejections to arrive at the same password.
    missing = [name for name, pattern in PASSWORD_CLASSES if not pattern.search(password)]
    if missing:
        return 'Add ' + _listed(missing) + '.'
    if email and password.strip().lower() == email.lower():
        return 'The password cannot be the email address.'
    return None
