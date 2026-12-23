"""
The filter bar, read from the query string, and the WHERE clause it builds.

    from, to       YYYY-MM-DD, inclusive
    year           repeatable: ?year=2024&year=2026
    location       one branch (full LOCATION NAME)
    carrier        repeatable, up to MAX_COMPARE, order kept (sets colours)
    trade          EXPORT | IMPORT
    mode           AIR | SEA | TRANSPORT | AIR CLEARANCE | SEA CLEARANCE

Every filter is matched on stored columns; mode and trade are matched on
segment codes (see segments.py). Values are always bound as ? parameters.
"""
from .segments import NON_FREIGHT_CODES, codes_for_mode, codes_for_trade, marks

MAX_COMPARE = 6

ALL_FILTERS = ('from', 'to', 'year', 'location', 'carrier', 'trade', 'mode')


def selected_carriers(args):
    picked = [v.strip() for v in args.getlist('carrier') if v.strip()]
    return list(dict.fromkeys(picked))[:MAX_COMPARE]


def selected_years(args):
    picked = {v.strip() for v in args.getlist('year')}
    return sorted(y for y in picked if len(y) == 4 and y.isdigit())


def selected_locations(args):
    """At most one branch: the filter bar offers them as radio buttons."""
    picked = [v.strip() for v in args.getlist('location') if v.strip()]
    return list(dict.fromkeys(picked))[:1]


def where_clause(args, only=ALL_FILTERS):
    """WHERE text and its parameters. `only` limits which filters apply;
    non-freight segments are always excluded."""
    where = [f"segment_code NOT IN ({marks(NON_FREIGHT_CODES)})"]
    params = list(NON_FREIGHT_CODES)

    def add(sql, *values):
        where.append(sql)
        params.extend(values)

    if 'from' in only and (v := args.get('from')):
        add("job_date >= ?", v)
    if 'to' in only and (v := args.get('to')):
        add("job_date <= ?", v + ' 23:59:59')
    if 'year' in only and (years := selected_years(args)):
        add(f"strftime('%Y', job_date) IN ({marks(years)})", *years)
    if 'location' in only and (places := selected_locations(args)):
        add(f"location IN ({marks(places)})", *places)
    if 'carrier' in only and (carriers := selected_carriers(args)):
        add(f"carrier IN ({marks(carriers)})", *carriers)
    if 'trade' in only and (v := args.get('trade')):
        codes = codes_for_trade(v)
        add(f"segment_code IN ({marks(codes)})", *codes)
    if 'mode' in only and (v := args.get('mode')):
        codes = codes_for_mode(v)
        add(f"segment_code IN ({marks(codes)})", *codes)

    return " AND ".join(where), params
