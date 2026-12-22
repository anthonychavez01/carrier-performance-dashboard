"""
The login layer. Owner: data & backend. API: AUTH_API.md.

    settings.py       config.py values and defaults; the JWT secret
    store.py          users.db - users, refresh tokens, reset codes
    passwords.py      Argon2id hashing; field rules
    tokens.py         JWT access / refresh tokens and their cookies
    otp.py            emailed one-time codes
    mailer.py         console / Office 365 SMTP / Microsoft Graph
    ratelimit.py      per-IP and per-email limits
    guard.py          checks every request; deny by default
    routes_auth.py    /api/auth/...
    routes_admin.py   /api/admin/...
    routes_pages.py   /login, /forgot-password, /change-password, /admin/users

register(app) wires it in; dashboard/__init__.py calls it.
"""
from . import guard, routes_admin, routes_auth, routes_pages
from .errors import ApiError


def register(app):
    app.register_blueprint(routes_auth.bp)
    app.register_blueprint(routes_admin.bp)
    app.register_blueprint(routes_pages.bp)
    app.before_request(guard.before_request)
    app.after_request(guard.after_request)
    app.register_error_handler(ApiError, lambda e: e.response())
    app.context_processor(lambda: {'current_user': guard.current_user()})
