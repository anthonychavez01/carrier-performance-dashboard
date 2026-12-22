"""
/api/admin/... - registering and managing users. Admin only (guard.py).
Owner: data & backend. Shapes: AUTH_API.md section 3, "Admin".
"""
import sqlite3

from flask import Blueprint, g

from . import passwords, store
from .errors import check, fail, invalid, ok
from .routes_auth import body, text

bp = Blueprint('admin', __name__, url_prefix='/api/admin')

ROLES = ('user', 'admin')


def target(user_id):
    user = store.get_user(user_id)
    if not user:
        fail(404, 'not_found', 'No such user.')
    return user


def not_self(user_id, message):
    if user_id == g.user['id']:
        fail(409, 'cannot_modify_self', message)


@bp.get('/users')
def list_users():
    return ok(users=[store.admin_view(u) for u in store.list_users()])


@bp.post('/users')
def create_user():
    data = body()
    name = text(data, 'name', 200).strip()
    email = passwords.clean_email(data.get('email'))
    role = data.get('role', 'user')
    temp = text(data, 'temp_password')
    check(name=passwords.name_error(name), email=passwords.email_error(email),
          role=None if role in ROLES else 'Choose user or admin.',
          temp_password=passwords.password_error(temp, email))
    try:
        user_id = store.create_user(name, email, passwords.hash_password(temp), role, must_change=True)
    except sqlite3.IntegrityError:
        fail(409, 'email_taken', 'That email is already registered.', fields={'email': 'Already registered.'})
    return ok(201, user=store.public(store.get_user(user_id)))


@bp.patch('/users/<int:user_id>')
def update_user(user_id):
    data = body()
    user = target(user_id)
    changes, errors = {}, {}

    if 'name' in data:
        name = text(data, 'name', 200).strip()
        errors['name'] = passwords.name_error(name)
        changes['name'] = name
    if 'role' in data:
        if data['role'] not in ROLES:
            errors['role'] = 'Choose user or admin.'
        elif data['role'] != 'admin':
            not_self(user_id, 'You cannot remove your own admin role.')
        changes['role'] = data['role']
    if 'is_active' in data:
        if not isinstance(data['is_active'], bool):
            errors['is_active'] = 'Must be true or false.'
        elif not data['is_active']:
            not_self(user_id, 'You cannot deactivate your own account.')
        changes['is_active'] = int(bool(data['is_active']))
    if data.get('unlock') is True:
        changes.update(failed_logins=0, locked_until=None)
    if any(errors.values()):
        invalid({k: v for k, v in errors.items() if v})

    store.update_user(user_id, **changes)
    if changes.get('is_active') == 0 and user['is_active']:
        store.end_sessions(user_id, 'admin')          # deactivated: logged out everywhere
    return ok(user=store.public(store.get_user(user_id)))


@bp.post('/users/<int:user_id>/reset-password')
def reset_password(user_id):
    data = body()
    user = target(user_id)
    temp = text(data, 'temp_password')
    check(temp_password=passwords.password_error(temp, user['email']))
    store.set_password(user_id, passwords.hash_password(temp), must_change=True, reason='admin')
    return ok()


@bp.delete('/users/<int:user_id>')
def delete_user(user_id):
    target(user_id)
    not_self(user_id, 'You cannot delete your own account.')
    store.delete_user(user_id)
    return ok()
