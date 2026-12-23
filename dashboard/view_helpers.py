"""
Small helpers the templates call. Owner: frontend & charts.

This is Python, but nothing here touches the data - it only formats and
builds links for the page, so it belongs with the templates.
"""
import os
import re

from flask import current_app, request, url_for

# Carrier logos live in static/img/carriers/, one file per carrier, named
# after the carrier as it appears in the data - see the README.txt there.
LOGO_FOLDER = ('img', 'carriers')
LOGO_EXTS = ('.png', '.svg', '.webp', '.jpg', '.jpeg', '.jfif')


def url_without_carrier(carrier):
    """Current URL with one carrier taken out - for the x on each chip."""
    return _url_without('carrier', carrier)


def url_without_year(year):
    """Current URL with one year taken out - for the x on each year chip."""
    return _url_without('year', year)


def url_without_location(location):
    """Current URL with one branch taken out - for the x on each chip."""
    return _url_without('location', location)


def _url_without(key, value):
    """Every other filter kept exactly as it is, so removing a carrier keeps
    the years and removing a year keeps the carriers."""
    args = request.args.to_dict(flat=False)
    args[key] = [v for v in args.get(key, []) if v != value]
    return url_for('dashboard', **args)


# 'ACME LOGISTICS PVT LTD (NORTH HUB)' -> 'North Hub'. Every branch in the
# data is written this way, so the company part is the same every time and
# the only part that tells one branch from another is in brackets.
_BRANCH = re.compile(r'\(([^()]*)\)\s*$')


def location_label(location):
    """The branch a LOCATION NAME names, for reading.

    Display only. The full name is what the filter submits and what the
    database holds, so this can never be matched against and cannot drift out
    of step with the export. A name with no brackets is shown whole."""
    name = (location or '').strip()
    found = _BRANCH.search(name)
    return (found.group(1) if found else name).title()


def compact(v):
    """1234567 -> 1.2M, 45200 -> 45K. Keeps the comparison table narrow."""
    v = v or 0
    if abs(v) >= 1e6:
        return f'{v / 1e6:,.1f}M'
    if abs(v) >= 1e3:
        return f'{v / 1e3:,.0f}K'
    return f'{v:,.0f}'


def nice_date(iso):
    """'2024-01-01' -> '1 Jan 2024', the way dates are written in India.
    Anything that is not a YYYY-MM-DD date is returned unchanged."""
    try:
        y, m, d = (int(p) for p in str(iso)[:10].split('-'))
        month = ('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec')[m - 1]
        return f'{d} {month} {y}'
    except (ValueError, IndexError):
        return iso


def logo_slug(carrier):
    """'ORION CONTAINER LINE (OCL)' -> 'orion-container-line-ocl'."""
    return re.sub(r'[^a-z0-9]+', '-', carrier.lower()).strip('-')


def carrier_logos(rows):
    """{carrier name: logo URL} for the rows' carriers that have a logo file.
    Carriers without one are simply left out; the chart shows their name."""
    folder = os.path.join(current_app.static_folder, *LOGO_FOLDER)
    try:
        files = {f.lower(): f for f in os.listdir(folder)}
    except FileNotFoundError:
        files = {}
    logos = {}
    for r in rows:
        slug = logo_slug(r['label'])
        for ext in LOGO_EXTS:
            if slug + ext in files:
                logos[r['label']] = url_for(
                    'static', filename='/'.join(LOGO_FOLDER + (files[slug + ext],)))
                break
    return logos


def register(app):
    app.add_template_global(url_without_carrier)
    app.add_template_global(url_without_year)
    app.add_template_global(url_without_location)
    app.add_template_global(location_label)
    app.add_template_global(carrier_logos)
    app.add_template_filter(compact)
    app.add_template_filter(nice_date)
