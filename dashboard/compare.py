"""
Side-by-side carrier comparison, built when two or more carriers are
selected (otherwise `compare` is None). Shape: CONTRACT.md.
"""
from .db import query


def month_range(first, last):
    """Every 'YYYY-MM' from first to last, so empty months still show as 0."""
    y, m = map(int, first.split('-'))
    out = []
    while f'{y:04d}-{m:02d}' <= last:
        out.append(f'{y:04d}-{m:02d}')
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def comparison(carriers, w, p):
    """w/p already restrict rows to these carriers and the other filters."""
    stats = {r['carrier']: r for r in query(f"""
        SELECT carrier,
               COUNT(*)                                 AS shipments,
               ROUND(SUM(teu))                          AS teu,
               ROUND(SUM(air_kg))                       AS air_kg,
               SUM(revenue)                             AS revenue,
               SUM(net)                                 AS net,
               100.0 * SUM(trade = 'EXPORT') / COUNT(*) AS export_pct
        FROM subjob WHERE {w} GROUP BY carrier""", p)}

    def leader(expr, extra=''):
        """Most frequent value of expr for each carrier, with its count."""
        return {r['carrier']: r for r in query(f"""
            SELECT carrier, label, n FROM (
                SELECT carrier, {expr} AS label, COUNT(*) AS n,
                       ROW_NUMBER() OVER (PARTITION BY carrier
                                          ORDER BY COUNT(*) DESC, {expr}) AS rk
                FROM subjob WHERE {w} {extra}
                GROUP BY carrier, label)
            WHERE rk = 1""", p)}

    lanes = leader("pol || ' → ' || pod", "AND pol <> '' AND pod <> ''")
    modes = leader("mode")

    rows = []
    for slot, c in enumerate(carriers, 1):
        s = stats.get(c, {})
        n = s.get('shipments', 0)
        rev, net = s.get('revenue') or 0, s.get('net') or 0
        lane, mode = lanes.get(c), modes.get(c)
        rows.append(dict(
            carrier=c, slot=slot, shipments=n,
            teu=s.get('teu') or 0, air_kg=s.get('air_kg') or 0,
            revenue=rev, net=net,
            margin_pct=(100 * net / rev) if rev else None,
            export_pct=s.get('export_pct'),
            top_mode=mode['label'] if mode else None,
            top_mode_pct=(100 * mode['n'] / n) if mode and n else None,
            top_lane=lane['label'] if lane else None,
            top_lane_n=lane['n'] if lane else 0))
    rows.sort(key=lambda r: r['shipments'], reverse=True)

    # Highest value per column, so the page can mark the leader.
    best = {}
    for k in ('shipments', 'teu', 'air_kg', 'revenue', 'net', 'margin_pct'):
        vals = [r[k] for r in rows if r[k] is not None]
        if vals and max(vals) > 0:
            best[k] = max(vals)

    trend = query(f"""
        SELECT carrier, strftime('%Y-%m', job_date) AS month,
               COUNT(*) AS shipments, ROUND(SUM(teu)) AS teu,
               ROUND(SUM(air_kg)) AS air_kg, SUM(net) AS net
        FROM subjob WHERE {w} AND job_date IS NOT NULL
        GROUP BY carrier, month""", p)
    months = month_range(min(r['month'] for r in trend),
                         max(r['month'] for r in trend)) if trend else []
    at = {m: i for i, m in enumerate(months)}
    keys = ('shipments', 'teu', 'air_kg', 'net')
    series = {c: {k: [0] * len(months) for k in keys} for c in carriers}
    for r in trend:
        for k in keys:
            series[r['carrier']][k][at[r['month']]] = r[k] or 0

    return dict(carriers=[dict(name=c, slot=i) for i, c in enumerate(carriers, 1)],
                rows=rows, best=best, months=months, series=series)
