"""
The one error shape every auth and admin endpoint answers with
(AUTH_API.md section 1). Owner: data & backend.

    { "ok": false, "error": { "code": ..., "message": ..., [fields], [retry_after], ... } }
"""
from flask import jsonify


class ApiError(Exception):
    """Raise anywhere in a request; the app turns it into the JSON above."""

    def __init__(self, status, code, message, **extra):
        super().__init__(message)
        self.status, self.code, self.message, self.extra = status, code, message, extra

    def response(self):
        body = dict(code=self.code, message=self.message, **self.extra)
        return jsonify(ok=False, error=body), self.status


def fail(status, code, message, **extra):
    raise ApiError(status, code, message, **extra)


def invalid(fields):
    """400 validation_error, with a message per failing field."""
    fail(400, 'validation_error', 'Please correct the highlighted fields.', fields=fields)


def check(**field_errors):
    """invalid() if any of the given field checks returned a message."""
    errors = {k: v for k, v in field_errors.items() if v}
    if errors:
        invalid(errors)


def ok(status=200, **body):
    return jsonify(ok=True, **body), status
