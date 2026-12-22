"""
URLs. Owner: data & backend.

    /           the dashboard page   (templates/dashboard.html)
    /api/data   the same figures as JSON, honouring the same filters
    /api/lanes  the port network (ports and lanes) - fetched by the page

Template variables passed to the page are listed in CONTRACT.md.
"""
from flask import jsonify, render_template, request

from .filters import MAX_COMPARE, selected_locations, selected_years
from .lanes import lane_graph
from .metrics import dashboard_data, date_span, filter_options


def dashboard():
    data = dashboard_data(request.args)
    return render_template('dashboard.html', data=data, selected=data['selected'],
                           selected_years=selected_years(request.args),
                           selected_locations=selected_locations(request.args),
                           max_compare=MAX_COMPARE, options=filter_options(),
                           span=date_span(), args=request.args)


def api_data():
    """Same numbers as the page, for anyone who wants them as JSON."""
    return jsonify(dashboard_data(request.args))


def api_lanes():
    """Ports and lanes for the network graph. See dashboard/lanes.py."""
    return jsonify(lane_graph(request.args))


def register(app):
    # Endpoint names are used by url_for() in the templates - keep them.
    app.add_url_rule('/', 'dashboard', dashboard)
    app.add_url_rule('/api/data', 'api_data', api_data)
    app.add_url_rule('/api/lanes', 'api_lanes', api_lanes)
