"""
Settings for the whole app. Shared file, tracked in git - it holds no values.

The values live in .env next to this file: one per machine, gitignored,
because it carries paths and passwords. Start one with

    copy .env.example .env

Anything missing or empty in .env falls back to the default below. A
variable already set in the real environment (e.g. by the Windows service
on the server) wins over .env.

Code keeps using `config.PORT`, `config.DATABASE`, ... as before.
"""
import os
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:
    raise SystemExit('python-dotenv is not installed: pip install -r requirements.txt')

load_dotenv(Path(__file__).resolve().parent / '.env')


def _str(name, default=''):
    value = os.environ.get(name, '').strip()
    return value or default


def _int(name, default):
    value = _str(name)
    if not value:
        return default
    try:
        return int(value)
    except ValueError:
        raise SystemExit(f'.env: {name} must be a whole number, not {value!r}.')


def _bool(name, default):
    value = _str(name).lower()
    if not value:
        return default
    if value in ('1', 'true', 'yes', 'on'):
        return True
    if value in ('0', 'false', 'no', 'off'):
        return False
    raise SystemExit(f'.env: {name} must be true or false, not {value!r}.')


# --- Data ------------------------------------------------------------------
SUBJOB_XLSX = _str('SUBJOB_XLSX', 'data/demo_subjob.xlsx')
DATABASE = _str('DATABASE', 'data/subjob.db')
PORT = _int('PORT', 8050)

# --- Login (see AUTH_API.md) -------------------------------------------------
USERS_DATABASE = _str('USERS_DATABASE', 'data/users.db')
JWT_SECRET = _str('JWT_SECRET')                # empty: generated into data/jwt_secret.key
ACCESS_TOKEN_MINUTES = _int('ACCESS_TOKEN_MINUTES', 15)
REFRESH_TOKEN_DAYS = _int('REFRESH_TOKEN_DAYS', 7)
COOKIE_SECURE = _bool('COOKIE_SECURE', False)

# --- Password-reset email ----------------------------------------------------
MAIL_BACKEND = _str('MAIL_BACKEND', 'console').lower()
MAIL_FROM = _str('MAIL_FROM')

SMTP_HOST = _str('SMTP_HOST', 'smtp.office365.com')
SMTP_PORT = _int('SMTP_PORT', 587)
SMTP_USER = _str('SMTP_USER')
SMTP_PASSWORD = _str('SMTP_PASSWORD')

GRAPH_TENANT_ID = _str('GRAPH_TENANT_ID')
GRAPH_CLIENT_ID = _str('GRAPH_CLIENT_ID')
GRAPH_CLIENT_SECRET = _str('GRAPH_CLIENT_SECRET')
