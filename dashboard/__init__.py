"""
Carrier performance dashboard - the Flask application.

Who owns what (see README, "Working on this together"):

    Data & backend      db.py  filters.py  metrics.py  compare.py  routes.py
                        auth/ (the login layer - see AUTH_API.md)
    Frontend & charts   view_helpers.py  ../templates/  ../static/

The two halves meet at the data described in CONTRACT.md: routes.py hands
the page (and /api/data) a dict of that shape, and the page reads nothing else.
"""
import os

from flask import Flask

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def create_app():
    app = Flask(__name__,
                template_folder=os.path.join(ROOT, 'templates'),
                static_folder=os.path.join(ROOT, 'static'))

    from . import auth, routes, view_helpers
    auth.register(app)          # before anything else: every route needs a login
    routes.register(app)
    view_helpers.register(app)
    return app
