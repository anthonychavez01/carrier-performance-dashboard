"""
Customs clearance jobs: `clearance` (subjobs per code) and `clearance_years`
(per year, monthly averages, import / export table). Clearance moves no
cargo, so everything here is a subjob count. Shapes: CONTRACT.md.
"""
from .db import query
from .segments import marks
from .years import months_in_years, years_in_view

# (segment code, label, direction), in display order.
CLEARANCE_SEGMENTS = (('AC', 'Air Import Clearance', 'import'),
                      ('AEC', 'Air Export Clearance', 'export'),
                      ('IC', 'Sea Import Clearance', 'import'),
                      ('SEC', 'Sea Export Clearance', 'export'))
CODES = [c for c, _, _ in CLEARANCE_SEGMENTS]
DIRECTION = {c: d for c, _, d in CLEARANCE_SEGMENTS}
IN_CODES = f"segment_code IN ({marks(CODES)})"


def average(n, months):
    """n per month to one decimal; None when the year has no months in view."""
    return round(n / months, 1) if months else None


def clearance_data(args, w, p):
    counts = {r['code']: r['shipments'] for r in query(f"""
        SELECT segment_code AS code, COUNT(*) AS shipments
        FROM subjob WHERE {w} AND {IN_CODES}
        GROUP BY segment_code""", p + CODES)}

    # All four codes, 0 where the filters leave none.
    clearance = [dict(code=c, label=label, shipments=counts.get(c, 0))
                 for c, label, _ in CLEARANCE_SEGMENTS]

    # By year: a series only for codes that have any subjobs.
    years = years_in_view(args, w, p)
    months = months_in_years(args, years)
    at = {y: i for i, y in enumerate(years)}
    live = [(c, label) for c, label, _ in CLEARANCE_SEGMENTS if counts.get(c)]
    values = {c: [0] * len(years) for c, _ in live}
    for r in query(f"""
        SELECT strftime('%Y', job_date) AS y, segment_code AS code, COUNT(*) AS n
        FROM subjob WHERE {w} AND job_date IS NOT NULL AND {IN_CODES}
        GROUP BY y, code""", p + CODES):
        if r['code'] in values and r['y'] in at:
            values[r['code']][at[r['y']]] = r['n']

    series = [dict(code=c, label=label, values=values[c],
                   avg_monthly=[average(n, m) for n, m in zip(values[c], months)])
              for c, label in live]

    rows = []
    for i, y in enumerate(years):
        row = {'year': y, 'import': 0, 'export': 0}
        for c in values:
            row[DIRECTION[c]] += values[c][i]
        row['total'] = row['import'] + row['export']
        rows.append(row)
    total = {k: sum(r[k] for r in rows) for k in ('import', 'export', 'total')}

    clearance_years = dict(
        years=years, months=months, series=series,
        avg_monthly=[average(r['total'], m) for r, m in zip(rows, months)],
        table=dict(rows=rows, total=total))
    return clearance, clearance_years
