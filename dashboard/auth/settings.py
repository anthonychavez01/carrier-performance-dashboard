"""
Login settings, read from config.py with safe defaults. Owner: data & backend.

config.py takes them from .env - see .env.example for the list; each one is
optional. The one secret that must exist, the JWT signing key, is generated
on first run and kept in data/ (gitignored) when .env does not set one, so a
fresh clone starts working without a step anyone can forget.
"""
import os
import secrets

import config


def _get(name, default):
    return getattr(config, name, default)


USERS_DATABASE = _get('USERS_DATABASE', 'data/users.db')

ACCESS_TOKEN_MINUTES = int(_get('ACCESS_TOKEN_MINUTES', 15))
REFRESH_TOKEN_DAYS = int(_get('REFRESH_TOKEN_DAYS', 7))

# Cookies marked Secure are only sent over HTTPS. Leave False while the
# dashboard is served over plain http on the LAN; set True once it has HTTPS.
COOKIE_SECURE = bool(_get('COOKIE_SECURE', False))

# Login protection.
MAX_FAILED_LOGINS = 5            # then the account is locked ...
LOCKOUT_MINUTES = 15             # ... for this long
OTP_MINUTES = 10                 # an emailed code is valid this long
OTP_ATTEMPTS = 5                 # wrong codes allowed before it is void
OTP_RESEND_SECONDS = 60          # a new code at most this often
ROTATION_GRACE_SECONDS = 20      # see tokens.rotate()

# Email - see mailer.py.
MAIL_BACKEND = _get('MAIL_BACKEND', 'console')     # console | smtp | graph
MAIL_FROM = _get('MAIL_FROM', '')
SMTP_HOST = _get('SMTP_HOST', 'smtp.office365.com')
SMTP_PORT = int(_get('SMTP_PORT', 587))
SMTP_USER = _get('SMTP_USER', '')
SMTP_PASSWORD = _get('SMTP_PASSWORD', '')
GRAPH_TENANT_ID = _get('GRAPH_TENANT_ID', '')
GRAPH_CLIENT_ID = _get('GRAPH_CLIENT_ID', '')
GRAPH_CLIENT_SECRET = _get('GRAPH_CLIENT_SECRET', '')


def _jwt_secret():
    """config.JWT_SECRET, or a key generated once into data/jwt_secret.key.

    Changing the key logs everybody out (every token stops verifying), which
    is also the way to do that on purpose."""
    configured = _get('JWT_SECRET', '')
    if configured:
        if len(configured) < 32:
            raise SystemExit('config.JWT_SECRET is too short - use at least 32 characters, e.g.\n'
                             '  python -c "import secrets; print(secrets.token_urlsafe(64))"')
        return configured
    path = os.path.join(os.path.dirname(USERS_DATABASE) or '.', 'jwt_secret.key')
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
        with open(path, 'w') as f:
            f.write(secrets.token_urlsafe(64))
    with open(path) as f:
        return f.read().strip()


JWT_SECRET = _jwt_secret()
