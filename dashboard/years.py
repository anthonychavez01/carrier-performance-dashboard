"""
Year-by-year figures (`by_year`): top carriers per year - sea by TEU, air by
gross weight - and each side's volume split by direction. Also the two
helpers every year-wise block shares. Shapes: CONTRACT.md.
"""
from .db import query
from .filters import selected_years
from .segments import DIRECTIONS, marks

TOP_CARRIERS = 10

# side -> (column summed, unit)
SIDES = {'sea': ('teu', 'TEU'), 'air': ('air_kg', 'kg')}


def years_in_view(args, w, p):
    """The picked years, or every year with data under the other filters."""
    return selected_years(args) or [r['y'] for r in query(f"""
        SELECT DISTINCT strftime('%Y', job_date) AS y
        FROM subjob WHERE {w} AND job_date IS NOT NULL ORDER BY y""", p)]


def months_in_years(args, years):
    """Calendar months of each year inside both the data and the From / To
    dates, e.g. [12, 12, 10]. The data's last month counts as whole."""
    span = query("SELECT strftime('%Y-%m', MIN(job_date)) a, "
                 "strftime('%Y-%m', MAX(job_date)) b FROM subjob")[0]
    lo = max(filter(None, [span['a'], (args.get('from') or '')[:7]]))
    hi = min(filter(None, [span['b'], (args.get('to') or '')[:7]]))
    out = []
    for y in years:
        a, b = max(f'{y}-01', lo), min(f'{y}-12', hi)
        out.append(0 if a > b else
                   (int(b[:4]) - int(a[:4])) * 12 + int(b[5:]) - int(a[5:]) + 1)
    return out


def year_breakdown(args, w, p):
    years = years_in_view(args, w, p)
    at = {y: i for i, y in enumerate(years)}

    def per_year(sql, params):
        """One value per year from rows of (y, v); 0 where missing."""
        out = [0] * len(years)
        for r in query(sql, params):
            if r['y'] in at:
                out[at[r['y']]] = r['v']
        return out

    def side(column, unit):
        # Top carriers over all chosen years together, so every year shows
        # the same carriers.
        top = query(f"""
            SELECT carrier AS label, SUM({column}) AS total
            FROM subjob WHERE {w} AND carrier <> '' AND {column} > 0
            GROUP BY carrier
            ORDER BY total DESC, carrier LIMIT {TOP_CARRIERS}""", p)
        rows = {r['label']: dict(label=r['label'], total=r['total'],
                                 values=[0] * len(years)) for r in top}
        if rows:
            for r in query(f"""
                SELECT carrier, strftime('%Y', job_date) AS y, SUM({column}) AS v
                FROM subjob WHERE {w} AND {column} > 0
                  AND carrier IN ({marks(rows)})
                GROUP BY carrier, y""", p + list(rows)):
                if r['y'] in at:
                    rows[r['carrier']]['values'][at[r['y']]] = r['v']

        totals = per_year(f"""
            SELECT strftime('%Y', job_date) AS y, SUM({column}) AS v
            FROM subjob WHERE {w} AND {column} > 0 GROUP BY y""", p)

        directions = {
            name: per_year(f"""
                SELECT strftime('%Y', job_date) AS y, SUM({column}) AS v
                FROM subjob WHERE {w} AND {column} > 0
                  AND segment_code IN ({marks(codes)})
                GROUP BY y""", p + list(codes))
            for name, codes in DIRECTIONS.items()}

        return dict(unit=unit, carriers=list(rows.values()), year_totals=totals,
                    directions=directions)

    return dict(years=years,
                **{name: side(column, unit) for name, (column, unit) in SIDES.items()})
