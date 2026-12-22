"""
users.db: accounts, refresh tokens, password-reset codes. Owner: data & backend.

A database of its own, separate from subjob.db, so reloading the SUBJOB
export (load_data.py replaces subjob.db's table) can never touch an account.
The tables are created on first use.
"""
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

from . import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id                   INTEGER PRIMARY KEY,
    name                 TEXT NOT NULL,
    email                TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash        TEXT NOT NULL,              -- Argon2id, see passwords.py
    role                 TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    is_active            INTEGER NOT NULL DEFAULT 1,
    must_change_password INTEGER NOT NULL DEFAULT 1,
    token_version        INTEGER NOT NULL DEFAULT 1, -- bumped to log a user out everywhere
    failed_logins        INTEGER NOT NULL DEFAULT 0,
    locked_until         TEXT,
    last_login_at        TEXT,
    password_changed_at  TEXT,
    created_at           TEXT NOT NULL,
    updated_at           TEXT NOT NULL
);

-- One row per refresh token ever issued, so a token can be revoked and a
-- revoked one recognised if it is presented again (see tokens.rotate()).
CREATE TABLE IF NOT EXISTS refresh_tokens (
    jti            TEXT PRIMARY KEY,
    user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    issued_at      TEXT NOT NULL,
    expires_at     TEXT NOT NULL,
    revoked_at     TEXT,
    revoked_reason TEXT,                 -- rotated | logout | reuse | password | admin
    replaced_by    TEXT
);
CREATE INDEX IF NOT EXISTS ix_refresh_user ON refresh_tokens(user_id);

-- Emailed one-time codes. Only a keyed hash of the code is stored.
CREATE TABLE IF NOT EXISTS password_resets (
    id          INTEGER PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    otp_hash    TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    expires_at  TEXT NOT NULL,
    attempts    INTEGER NOT NULL DEFAULT 0,
    used_at     TEXT
);
CREATE INDEX IF NOT EXISTS ix_reset_user ON password_resets(user_id);
"""

_ready = False


def now():
    return datetime.now(timezone.utc).replace(microsecond=0)


def iso(dt):
    """2026-10-21T09:14:03Z - the form every time is stored and sent in."""
    return dt.strftime('%Y-%m-%dT%H:%M:%SZ') if dt else None


def parse(text):
    return datetime.strptime(text, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc) if text else None


def later(**delta):
    return iso(now() + timedelta(**delta))


@contextmanager
def db():
    """A connection that commits on success and always closes."""
    global _ready
    path = settings.USERS_DATABASE
    if not _ready:
        os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    con = sqlite3.connect(path, timeout=10)
    con.row_factory = sqlite3.Row
    con.execute('PRAGMA foreign_keys = ON')
    try:
        if not _ready:
            con.executescript(SCHEMA)
            _ready = True
        yield con
        con.commit()
    finally:
        con.close()


# ---- users ----------------------------------------------------------------

def public(u):
    """The `user` object of AUTH_API.md - never the hash or counters."""
    return dict(id=u['id'], name=u['name'], email=u['email'], role=u['role'],
                must_change_password=bool(u['must_change_password']))


def admin_view(u):
    """What the admin user list shows for one account."""
    locked = u['locked_until'] and parse(u['locked_until']) > now()
    return dict(public(u), is_active=bool(u['is_active']), locked=bool(locked),
                last_login_at=u['last_login_at'], created_at=u['created_at'])


def get_user(user_id):
    with db() as con:
        return con.execute('SELECT * FROM users WHERE id = ?', (user_id,)).fetchone()


def find_by_email(email):
    with db() as con:
        return con.execute('SELECT * FROM users WHERE email = ?', (email,)).fetchone()


def list_users():
    with db() as con:
        return con.execute('SELECT * FROM users ORDER BY name COLLATE NOCASE, id').fetchall()


def create_user(name, email, password_hash, role='user', must_change=True):
    t = iso(now())
    with db() as con:
        cur = con.execute(
            'INSERT INTO users (name, email, password_hash, role, must_change_password,'
            ' password_changed_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
            (name, email, password_hash, role, int(must_change), t, t, t))
        return cur.lastrowid


def update_user(user_id, **fields):
    if not fields:
        return
    fields['updated_at'] = iso(now())
    cols = ', '.join(f'{k} = ?' for k in fields)
    with db() as con:
        con.execute(f'UPDATE users SET {cols} WHERE id = ?', (*fields.values(), user_id))


def delete_user(user_id):
    with db() as con:
        con.execute('DELETE FROM users WHERE id = ?', (user_id,))


def set_password(user_id, password_hash, must_change, reason):
    """New hash, and every existing session of the user ends: the token
    version moves on (access tokens stop verifying) and refresh tokens are
    revoked. Clears a lockout too."""
    t = iso(now())
    with db() as con:
        con.execute('UPDATE users SET password_hash = ?, must_change_password = ?,'
                    ' token_version = token_version + 1, failed_logins = 0,'
                    ' locked_until = NULL, password_changed_at = ?, updated_at = ?'
                    ' WHERE id = ?', (password_hash, int(must_change), t, t, user_id))
        revoke_all(con, user_id, reason)


def end_sessions(user_id, reason):
    """Log a user out everywhere without touching the password."""
    with db() as con:
        con.execute('UPDATE users SET token_version = token_version + 1, updated_at = ?'
                    ' WHERE id = ?', (iso(now()), user_id))
        revoke_all(con, user_id, reason)


def revoke_all(con, user_id, reason):
    con.execute('UPDATE refresh_tokens SET revoked_at = ?, revoked_reason = ?'
                ' WHERE user_id = ? AND revoked_at IS NULL', (iso(now()), reason, user_id))
