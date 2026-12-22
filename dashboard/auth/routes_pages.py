"""
The login pages' URLs. Owner: data & backend - the templates they render are
frontend & charts (AUTH_API.md section 2).

Until a template exists the route answers 501 naming the file it is waiting
for, so the backend can be run and tested on its own.
"""
from flask import Blueprint, render_template
from jinja2 import TemplateNotFound

bp = Blueprint('auth_pages', __name__)


def page(template):
    try:
        return render_template(template)
    except TemplateNotFound:
        return (f'{template} is not built yet - see AUTH_API.md, section 2.',
                501, {'Content-Type': 'text/plain; charset=utf-8'})


@bp.get('/login')
def login():
    return page('auth/login.html')


@bp.get('/forgot-password')
def forgot_password():
    return page('auth/forgot.html')


@bp.get('/change-password')
def change_password():
    return page('auth/change.html')


@bp.get('/admin/users')
def admin_users():
    return page('admin/users.html')
