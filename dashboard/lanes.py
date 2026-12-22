"""
Port network for /api/lanes: ports as nodes, POL -> POD lanes as edges,
weighted by TEU. Only lanes with TEU > 0 are returned, largest first; the
page decides how many to draw. Shape: CONTRACT.md.
"""
from .db import query
from .filters import where_clause
from .segments import CROSS_TRADE_CODES, marks

TRADES = ('EXPORT', 'IMPORT')
TOP_CARRIERS = 3            # carriers listed per lane in the tooltip

# The graph has its own trade switch, and TEU only exists on sea jobs,
# so trade and mode are not applied.
GRAPH_FILTERS = ('from', 'to', 'year', 'location', 'carrier')


def indian_ports():
    """Ports that sit on the Indian end of jobs more often than the overseas
    end (POL on exports, POD on imports). Cross-trade jobs are skipped."""
    not_cross = f"segment_code NOT IN ({marks(CROSS_TRADE_CODES)})"
    rows = query(f"""
        SELECT port, SUM(home) AS home, SUM(away) AS away FROM (
            SELECT CASE WHEN trade = 'EXPORT' THEN pol ELSE pod END AS port,
                   1 AS home, 0 AS away
            FROM subjob WHERE trade IN ('EXPORT', 'IMPORT') AND {not_cross}
            UNION ALL
            SELECT CASE WHEN trade = 'EXPORT' THEN pod ELSE pol END, 0, 1
            FROM subjob WHERE trade IN ('EXPORT', 'IMPORT') AND {not_cross})
        WHERE port <> ''
        GROUP BY port""", list(CROSS_TRADE_CODES) * 2)
    return {r['port'] for r in rows if r['home'] > r['away']}


def lane_graph(args):
    trade = (args.get('trade') or 'EXPORT').upper()
    if trade not in TRADES:
        trade = 'EXPORT'
    w, p = where_clause(args, only=GRAPH_FILTERS)
    base = f"{w} AND trade = ? AND teu > 0 AND pol <> '' AND pod <> ''"
    params = p + [trade]

    lanes = query(f"""
        SELECT pol, pod,
               SUM(teu)                            AS teu,
               COUNT(*)                            AS shipments,
               COUNT(DISTINCT NULLIF(carrier, '')) AS n_carriers
        FROM subjob WHERE {base}
        GROUP BY pol, pod
        ORDER BY teu DESC, pol, pod""", params)

    top_carriers = {}
    for r in query(f"""
        SELECT pol, pod, name, teu FROM (
            SELECT pol, pod,
                   CASE WHEN carrier = '' THEN 'Not recorded' ELSE carrier END AS name,
                   SUM(teu) AS teu,
                   ROW_NUMBER() OVER (PARTITION BY pol, pod
                                      ORDER BY SUM(teu) DESC, carrier) AS rk
            FROM subjob WHERE {base}
            GROUP BY pol, pod, name)
        WHERE rk <= {TOP_CARRIERS}
        ORDER BY pol, pod, rk""", params):
        top_carriers.setdefault((r['pol'], r['pod']), []).append(
            dict(name=r['name'], teu=r['teu']))

    indian = indian_ports()
    ports = {}
    for lane in lanes:
        lane['carriers'] = top_carriers.get((lane['pol'], lane['pod']), [])
        for side in ('pol', 'pod'):
            name = lane[side]
            port = ports.setdefault(name, dict(name=name, teu=0, lanes=0,
                                               indian=name in indian,
                                               as_pol=False, as_pod=False))
            port['teu'] += lane['teu']
            port['lanes'] += 1
            port['as_' + side] = True

    return dict(
        trade=trade,
        anchor='pol' if trade == 'EXPORT' else 'pod',
        total_teu=sum(l['teu'] for l in lanes),
        ports=sorted(ports.values(), key=lambda x: (-x['teu'], x['name'])),
        lanes=lanes)
