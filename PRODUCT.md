# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Staff of a freight forwarder (here the fictional Acme Logistics), in four situations:

- Branch and sales managers at their desks, reading volumes on a laptop or office monitor.
- The sales team taking a quick look at a carrier or lane before a customer call.
- People negotiating with carriers, comparing carriers' volumes for rates and allocations.
- Leadership review meetings, where the page is projected or screen-shared.

## Product Purpose

The Carrier Performance dashboard shows which carriers a forwarder's freight
actually moved on: sea volume in TEU, air volume in gross weight, by carrier,
port, lane, branch, trade direction and year. Every figure comes from the
SUBJOB export, loaded into SQLite by `load_data.py`; nothing is estimated.
Success is a figure someone can quote in a meeting or a negotiation and
reconcile against the export.

## Positioning

It is built on the forwarder's own job file rather than carrier-supplied or
market data, so it shows the forwarder's own allocation across carriers, lanes
and branches.

## Operating Context

- Internal web app (Flask, Waitress) that works without internet access:
  every library, font and image ships in `static/`.
- Pages: dashboard (`/`), sign-in, forgotten password, change password,
  admin users (`/admin/users`).
- Data refreshes when someone runs `load_data.py` on a new export. This
  public version runs on the fictional export from `make_demo_data.py`.

## Capabilities and Constraints

- Filters: From, To, Year, Location (one branch), Carrier (shipping lines) and
  Airline pickers (up to 6 carriers, compared side by side), Trade, Mode.
  Trade and Mode are matched on segment codes (`dashboard/segments.py`).
- Charts, in this order: carrier comparison and monthly trend (2+ carriers),
  top carriers by TEU, Mode split, top airlines by gross weight, trade split,
  clearance panels (clearance modes), sea TEU and air weight by year
  (import/export/total), per-carrier by year (filtered views), top loading and
  discharge ports, port network.
- Behaviour to keep as it is: the filter fields, carrier logos on charts
  (when logo files are provided), the chart set and order, and the port
  network's interactions.
- Data shapes are fixed by CONTRACT.md; auth behaviour by AUTH_API.md.
- Terminology: subjob, TEU, gross weight (kg, with tonnes alongside), POL/POD,
  loading/discharge port, trade (EXPORT/IMPORT), mode (SEA/AIR/TRANSPORT,
  sea and air clearance).

## Brand Commitments

- The company name appears as a plain text wordmark; there is no logo.
- Colour carries meaning (mode, the two ends of a lane, compared carriers),
  as set out in DESIGN.md, not branding.

## Evidence on Hand

- Demo data: `make_demo_data.py` writes a fictional export (about 6,000
  subjobs, Jan 2024 to Oct 2026); `load_data.py` loads it into `data/subjob.db`.
- Carrier logos: none ship with the demo; see `static/img/carriers/README.txt`.

## Product Principles

- Every number is traceable to the export; say when a figure does not apply
  rather than showing a misleading zero.
- One look answers the question; detail is a hover or a filter away.
- Works as well projected in a meeting room as on a desk monitor.
