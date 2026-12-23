"""
Every figure on the page and in /api/data. Shapes are fixed in CONTRACT.md -
change that file in the same commit as any change to the dicts returned here.
"""
from .clearance import clearance_data
from .compare import comparison
from .db import query
from .filters import selected_carriers, where_clause
from .segments import CLEARANCE_MODES, MODE_CODES, NON_FREIGHT_CODES, TRADE_CODES, marks
from .years import year_breakdown

TOP_N = 6
TOP_CARRIERS_TEU = 10
TOP_CARRIERS_AIR = 10


def dashboard_data(args):
    w, p = where_clause(args)

    kpi = query(f"""
        SELECT COUNT(*)                           AS shipments,
               ROUND(SUM(teu))                    AS teu,
               ROUND(SUM(air_kg))                 AS air_kg,
               COUNT(DISTINCT NULLIF(carrier,'')) AS carriers,
               SUM(revenue)                       AS revenue,
               SUM(net)                           AS net
        FROM subjob WHERE {w}""", p)[0]
    kpi['margin_pct'] = (100 * kpi['net'] / kpi['revenue']) if kpi['revenue'] else 0

    by_carrier = query(f"""
        SELECT CASE WHEN carrier = '' THEN 'Not recorded' ELSE carrier END AS label,
               COUNT(*) AS shipments, SUM(revenue) AS revenue, SUM(net) AS net
        FROM subjob WHERE {w}
        GROUP BY label ORDER BY shipments DESC LIMIT {TOP_N}""", p)

    carrier_teu = query(f"""
        SELECT carrier AS label, SUM(teu) AS teu, COUNT(*) AS shipments
        FROM subjob WHERE {w} AND carrier <> ''
        GROUP BY carrier HAVING SUM(teu) > 0
        ORDER BY teu DESC, carrier LIMIT {TOP_CARRIERS_TEU}""", p)

    carrier_air = query(f"""
        SELECT carrier AS label, SUM(air_kg) AS kg, COUNT(*) AS shipments
        FROM subjob WHERE {w} AND carrier <> '' AND air_kg > 0
        GROUP BY carrier
        ORDER BY kg DESC, carrier LIMIT {TOP_CARRIERS_AIR}""", p)

    clearance, clearance_years = clearance_data(args, w, p)

    def top(column, limit=TOP_N):
        """Most frequent values of a column, by subjob count."""
        return query(f"""
            SELECT {column} AS label, COUNT(*) AS shipments
            FROM subjob WHERE {w} AND {column} <> ''
            GROUP BY label ORDER BY shipments DESC LIMIT {limit}""", p)

    def by_trade():
        """Subjobs as Export or Import by segment code (TRADE_CODES), the
        same split the Trade filter uses. Codes in neither list - clearance,
        transport - are left out."""
        exp, imp = TRADE_CODES['EXPORT'], TRADE_CODES['IMPORT']
        return query(f"""
            SELECT CASE WHEN segment_code IN ({marks(exp)}) THEN 'EXPORT'
                        WHEN segment_code IN ({marks(imp)}) THEN 'IMPORT' END AS label,
                   COUNT(*) AS shipments
            FROM subjob WHERE {w}
            GROUP BY label HAVING label IS NOT NULL
            ORDER BY shipments DESC""", list(exp) + list(imp) + p)

    def top_teu(column, limit=TOP_N):
        """Busiest ports by TEU."""
        return query(f"""
            SELECT {column} AS label, SUM(teu) AS teu, COUNT(*) AS shipments
            FROM subjob WHERE {w} AND {column} <> ''
            GROUP BY label HAVING SUM(teu) > 0
            ORDER BY teu DESC, label LIMIT {limit}""", p)

    carriers = selected_carriers(args)
    compare = comparison(carriers, w, p) if len(carriers) >= 2 else None

    return dict(kpi=kpi, by_carrier=by_carrier, carrier_teu=carrier_teu,
                carrier_air=carrier_air, clearance=clearance,
                clearance_years=clearance_years,
                by_mode=top('mode', 4), by_trade=by_trade(),
                by_pol=top_teu('pol'), by_pod=top_teu('pod'),
                selected=carriers, compare=compare,
                by_year=year_breakdown(args, w, p))


# --- Filter bar options (ignore the current filters) -----------------------

FREIGHT = f"segment_code NOT IN ({marks(NON_FREIGHT_CODES)})"


def _distinct(column, extra='', params=()):
    """Distinct values of a column over freight rows, A-Z."""
    return [r['label'] for r in query(
        f"SELECT DISTINCT {column} AS label FROM subjob WHERE {FREIGHT} {extra} ORDER BY 1",
        list(NON_FREIGHT_CODES) + list(params))]


def _locations():
    """Branches with freight in the latest year of data. Closed branches are
    left out of the picker only - a URL naming one still filters by it."""
    latest = f"(SELECT strftime('%Y', MAX(job_date)) FROM subjob WHERE {FREIGHT})"
    return _distinct('location',
                     f"AND location <> '' AND strftime('%Y', job_date) = {latest}",
                     NON_FREIGHT_CODES)


def _carriers_in(mode, volume):
    """Named carriers with a row in this mode's segment codes, or any volume."""
    codes = MODE_CODES[mode]
    return _distinct('carrier',
                     f"AND carrier <> '' AND (segment_code IN ({marks(codes)}) OR {volume} > 0)",
                     codes)


def filter_options():
    """Carriers are also split into shipping lines and airlines for the two
    pickers. A carrier that is neither (transport only) goes with sea."""
    carriers = _distinct('carrier', "AND carrier <> ''")
    sea = _carriers_in('SEA', 'teu')
    air = _carriers_in('AIR', 'air_kg')
    other = set(carriers) - set(sea) - set(air)

    codes_in_data = set(_distinct('segment_code'))
    modes = [m for m in sorted(MODE_CODES) if codes_in_data & set(MODE_CODES[m])]

    return dict(
        carriers=carriers,
        carriers_sea=sorted(set(sea) | other),
        carriers_air=air,
        trades=list(TRADE_CODES),
        modes=modes + list(CLEARANCE_MODES),
        years=_distinct("strftime('%Y', job_date)", 'AND job_date IS NOT NULL'),
        locations=_locations(),
    )


def date_span():
    """First and last job date in the whole database."""
    return query("SELECT date(MIN(job_date)) a, date(MAX(job_date)) b FROM subjob")[0]
