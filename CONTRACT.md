# Data contract

The one place where backend and frontend meet. The backend
(`dashboard/*.py`) promises to send exactly this; the frontend
(`templates/`, `static/`) promises to read nothing else.

**Shared file.** To add, rename or remove a field:

1. Agree it with the other person and edit this file first. Commit and push it on its own.
2. Backend adds the field to `/api/data`. Adding a field never breaks the page.
3. Frontend starts using it. Until the backend has pushed, build against sample JSON pasted from `/api/data`.
4. Removing or renaming a field: frontend stops using it first, then the backend drops it.

Check what is actually being sent at any time:
`http://localhost:8050/api/data?carrier=BLUEWAVE+LINES&carrier=ORION+CONTAINER+LINE`

---

## 1. Filters: page → backend (query string)

All optional. The filter form sends these; `/api/data` accepts the same.

| Param | Example | Meaning |
|---|---|---|
| `from` | `2026-03-01` | job date on or after (inclusive) |
| `to` | `2026-05-31` | job date on or before (inclusive, whole day) |
| `year` | `year=2024&year=2026` | **repeatable**, one of `options.years`. Keeps job dates in any of the picked years; applies on top of `from` / `to`, so both must hold. Duplicates and anything not a four-digit year are dropped. Also sets the years in `by_year`. |
| `location` | `location=ACME+LOGISTICS+PVT+LTD+(NORTH+HUB)` | **one branch**, from `options.locations`. Keeps jobs booked there. Repeating it is accepted but everything past the first value is dropped, because the filter bar offers branches as radio buttons. The value is the LOCATION NAME exactly as the export writes it - the filter bar shows only the branch in brackets, but nothing is ever matched on the short form. A branch left out of `options.locations` still filters if a URL names it. |
| `carrier` | `carrier=BLUEWAVE+LINES&carrier=ORION+CONTAINER+LINE` | **repeatable**, max 6, kept in the order given. The order sets each carrier's colour (`slot`). Extra values past 6 and duplicates are dropped. |
| `trade` | `EXPORT` | one of `options.trades` |
| `mode` | `SEA` | one of `options.modes`: `AIR`, `SEA`, `TRANSPORT`, `AIR CLEARANCE`, `SEA CLEARANCE`. The two clearance values pick jobs by SEGMENT CODE: `AC` + `AEC` (air import / export clearance), `IC` + `SEC` (sea import / export clearance). `AIR` and `SEA` still include their clearance jobs. Rows with no mode (service job, warehouse) cannot be picked. |

## 2. Template variables: backend → `dashboard.html`

| Variable | Type | Notes |
|---|---|---|
| `data` | object | the payload in section 3; also rendered into `<script id="dashboard-data">` for the JS |
| `selected` | list of str | same as `data.selected` |
| `selected_years` | list of str | the `year` values actually applied, `YYYY`, oldest first; empty when none picked. For re-ticking the year picker. |
| `selected_locations` | list of str | the `location` value actually applied, as a one-item list (or empty). Full LOCATION NAME, never the short branch the bar displays. For re-ticking the location picker and for the chip. |
| `max_compare` | int | 6 |
| `options.carriers` | list of str | every named carrier, A–Z (blank carrier excluded) |
| `options.trades` | list of str | |
| `options.modes` | list of str | the modes in the data A–Z, then `AIR CLEARANCE`, `SEA CLEARANCE` |
| `options.years` | list of str | every year with data, `YYYY`, oldest first (ignores filters) |
| `options.locations` | list of str | branches to OFFER in the Location picker, A-Z: those with a freight row in the most recent year the data covers. A branch that booked nothing all year is closed, and filtering by it returns an empty page - in the demo data, HILLSIDE DEPOT stopped booking in 2024. This list governs the picker only; no figure anywhere excludes a location, and `?location=` accepts any branch. |
| `options.carriers_sea` | list of str | `options.carriers` split for the filter bar's **Carrier** picker: a carrier with a `SEA` row or any TEU. The one carrier belonging to neither side (transport rows only, no volume) is kept here, so it stays filterable from the default view. |
| `options.carriers_air` | list of str | the same split for the **Airline** picker: a carrier with an `AIR` row or any air weight. Does not overlap `carriers_sea`. Both pickers submit the same `carrier` parameter - the split is presentation only. |
| `span.a`, `span.b` | `YYYY-MM-DD` | first / last job date in the whole database (ignores filters) |
| `args` | request args | the raw query string, for re-filling the form |
| `current_user` | object \| None | the logged-in user `{id, name, email, role, must_change_password}`, for the header (name, Log out, Admin link). Every page gets it - see `AUTH_API.md`. |

## 3. The payload: `data` and `/api/data`

All figures respect the current filters. Money is in the export's currency, unrounded.

**Every count is subjob rows, `COUNT(*)`** - field name `shipments`. There is
no distinct-job count anywhere in the payload: JOB NO repeats across segments,
so a distinct count of it did not mean anything.

**Non-freight rows are excluded everywhere.** Segment codes `SER` (SERVICE JOB)
and `WH` (WAREHOUSE) are dropped by `filters.where_clause()`, so no figure on the
page includes them — not the KPI tiles, the donuts, the carrier lists, the
comparison panel, the clearance and year breakdowns or the port network.
Neither segment moves a shipment or carries a container or a kilo of air
weight, so TEU and `air_kg` are untouched, while subjob counts, revenue and
net all drop by the service jobs' share. It is not a user filter and
cannot be switched off. The filter bar's option lists skip them too, so a
carrier that only ever appears on a service job is not offered.

### `kpi` (object)

| Field | Type | Meaning |
|---|---|---|
| `shipments` | int | subjob rows |
| `teu` | number | TEU, rounded: sum of `20ft + 2×40ft + 2×40HC` container counts, **sea rows only**, excluding customs clearance (rules in `load_data.py`, `teu_excluded()`) |
| `air_kg` | number \| null | air volume in kg, rounded: sum of `GROSS WEIGHT` on **air freight rows only** (segment codes AE, AI, AX, CE) - air clearance (`AC`, `AEC`) and every non-air row count 0 (rule in `load_data.py`, column `air_kg`). Null when no rows |
| `carriers` | int | distinct named carriers |
| `revenue` | number \| null | sum of `OTHER REVENUE` (null when no rows) |
| `net` | number \| null | sum of `NET` |
| `margin_pct` | number | `100 × net / revenue`, 0 when no revenue |

### Ranked lists

Each item is `{label, shipments, ...}`, sorted as stated.

| Field | Extra fields | Sorted by | Max items |
|---|---|---|---|
| `by_carrier` | `revenue`, `net` | shipments ↓ | 6; blank carrier shows as `"Not recorded"`. Not drawn on the page any more; kept for `/api/data`. |
| `carrier_teu` | `teu` | teu ↓ | 10; named carriers with TEU > 0 only (blank carrier left out). The "Top carriers by TEU" chart and the Top carrier share tile (`carrier_teu[0].teu / kpi.teu`). |
| `carrier_air` | `kg` | kg ↓ | 10; named carriers (airlines) with `air_kg` > 0 only. `kg` uses the `kpi.air_kg` rule; `shipments` counts only the rows carrying that weight. The air counterpart of `carrier_teu`. |
| `by_mode` | – | shipments ↓ | 4 |
| `by_trade` | – | shipments ↓ | 2: `EXPORT` and `IMPORT` by segment code (`segments.TRADE_CODES`, cross trade in Export); clearance and transport left out |
| `by_pol` | `teu` | teu ↓ | 6 (loading port); ports with TEU > 0 only |
| `by_pod` | `teu` | teu ↓ | 6 (discharge port); ports with TEU > 0 only |

### `clearance_years` (object)

Clearance subjobs by year: a series per code for the grouped bar chart, the
monthly averages, and an import / export table. Built in `dashboard/clearance.py`.

| Field | Type | Meaning |
|---|---|---|
| `years` | list of `YYYY` | the same years as `by_year.years`: the picked years, or every year with data under the other filters |
| `months` | list of int | one per entry in `years`: how many months of that year the page covers - calendar months inside both the data and the From / To dates, e.g. `[12, 12, 10]` while the data runs to October 2026. The divisor of every average below. The data's last month counts whole even when it is only part way through. |
| `series` | list of `{code, label, values, avg_monthly}` | one per clearance code that has any subjobs under the filters — so `mode=AIR CLEARANCE` returns the two air codes and nothing else. `values[i]` is that code's subjob count in `years[i]`, 0 when it had none; `avg_monthly[i]` is `values[i] / months[i]` to one decimal. Empty when the filters leave no clearance at all; the page shows a short note instead of an empty chart. |
| `avg_monthly` | list of number \| null | one per entry in `years`: all clearance subjobs that year (the `table` row's `total`) per month, to one decimal. Null for a year with `months` 0 (a picked year with no data). |
| `table` | object | `{rows, total}` - the import / export table, below |

`table.rows` - one per entry in `years`, oldest first:
`{year, import, export, total}`. `import` is `AC` + `IC`, `export` is `AEC` +
`SEC` - split by segment code, not by TRADE CODE - and `total` is the two
added. `table.total` is `{import, export, total}` summed over every row, so
`table.total.total` is the grand total and equals the four `clearance` counts
added up. Under `mode=AIR CLEARANCE` only the air codes count, under
`mode=SEA CLEARANCE` only the sea ones.

### `clearance` (list)

Clearance jobs by segment code. Always these four, in this order, whatever
the filters; a code the filters exclude comes back with 0.

| `code` | `label` |
|---|---|
| `AC` | Air Import Clearance |
| `AEC` | Air Export Clearance |
| `IC` | Sea Import Clearance |
| `SEC` | Sea Export Clearance |

Each item: `{code, label, shipments}` - `shipments` is subjob rows. All filters apply, `mode` included:
`mode=AIR CLEARANCE` zeroes `IC` and `SEC`, and `trade=EXPORT` zeroes the two
import codes.

### `by_year` (object)

Top carriers year by year, for a grouped bar chart: sea by TEU, air by
gross weight. Built in `dashboard/years.py`. Always present.

| Field | Type | Meaning |
|---|---|---|
| `years` | list of `YYYY` | the picked years (`year` filter), oldest first; every year with data under the other filters when none is picked |
| `sea` | object | `{unit: "TEU", carriers, year_totals, directions}` - TEU, same rule as `kpi.teu` |
| `air` | object | `{unit: "kg", carriers, year_totals, directions}` - gross kg, same rule as `kpi.air_kg` |

In `sea` and `air`:

| Field | Type | Meaning |
|---|---|---|
| `carriers` | list of `{label, total, values}` | up to 10 named carriers, `total` ↓ - the top over all of `years` together, so every year shows the same carriers. `values[i]` is the carrier's figure in `years[i]`, 0 when it moved nothing that year. `total` is the sum of `values`. Empty when nothing qualifies (e.g. `sea` under `mode=AIR`). |
| `year_totals` | list of number | one per entry in `years`: the whole year's volume over **every** carrier, blank carrier included - more than the sum of the top 10 |
| `directions` | `{import: [...], export: [...], cross_trade: [...]}` | the same whole-year volume split by segment code, one value per entry in `years`, every carrier included. The three add up to `year_totals`. |

`directions` by segment code - clearance (`AC`, `AEC`, `IC`, `SEC`), `SER` and
`WH` are never counted, and transport (`TL`, `TI`) carries no volume:

| Bucket | Sea codes | Air codes |
|---|---|---|
| `import` | `FI` FCL, `LI` LCL, `BI` break bulk | `AI` |
| `export` | `FE` FCL, `LE` LCL, `BB` break bulk | `AE`, `CE` courier |
| `cross_trade` | `CT`, `SX` | `AX` |

Cross trade moves between two foreign ports, so by segment code it is neither
import nor export (the export's TRADE CODE calls `CT` and `AX` export but `SX`
import). It is about 2% of TEU and 2% of air weight; the page can leave it out
or show it as a third series.

All other filters apply (dates, carrier, trade, mode). The last year in the
data is usually partial; `span.b` is the last job date.

### `selected` (list of str)

The carriers actually applied, after de-duplication and the cap of 6, in pick order.

### `compare` (object \| null)

`null` unless 2 or more carriers are selected.

| Field | Type | Meaning |
|---|---|---|
| `carriers` | list of `{name, slot}` | in pick order; `slot` 1–6 is the colour (`--k1`…`--k6`) |
| `rows` | list | one per selected carrier, sorted by `shipments` ↓ (see below) |
| `best` | object | highest value per column among `rows`: keys from `shipments`, `teu`, `air_kg`, `revenue`, `net`, `margin_pct`. A key is missing when every value is 0 or null. |
| `months` | list of `YYYY-MM` | every month from first to last with data, no gaps |
| `series` | `{carrier name: {shipments: [...], teu: [...], air_kg: [...], net: [...]}}` | one value per entry in `months`, 0 when nothing moved; `teu` uses the `kpi.teu` rule and `air_kg` the `kpi.air_kg` rule |

Each item in `compare.rows`:

| Field | Type | Meaning |
|---|---|---|
| `carrier`, `slot` | str, int | |
| `shipments` | int | subjob rows; 0 if the carrier has no rows under the filters |
| `teu` | number | same TEU rule as `kpi.teu`; 0 if no rows |
| `air_kg` | number | same gross-weight rule as `kpi.air_kg`; 0 if no rows. The page shows TEU for shipping lines and this for airlines - one of the two is always zero, since no carrier has both. |
| `revenue`, `net` | number | 0 if no rows |
| `margin_pct` | number \| null | null when revenue is 0 |
| `export_pct` | number \| null | share of subjobs that are EXPORT; null if no rows |
| `top_mode` | str \| null | most frequent mode |
| `top_mode_pct` | number \| null | that mode's share of the carrier's subjobs |
| `top_lane` | str \| null | most frequent `"POL → POD"` |
| `top_lane_n` | int | subjobs on that lane |

---

## 4. Port network: `/api/lanes`

Fetched by `static/js/network.js`, not rendered into the page, so the graph
can switch trade without a reload. Built in `dashboard/lanes.py`.

**Query string:** `trade` = `EXPORT` (default) or `IMPORT`, plus the page's
`from`, `to`, `year` and `carrier` (both repeatable) exactly as in section 1. The page's
`trade` and `mode` filters do **not** apply - the graph has its own trade
switch, and TEU only exists on sea jobs.

| Field | Type | Meaning |
|---|---|---|
| `trade` | `EXPORT` \| `IMPORT` | the trade actually used (anything else falls back to EXPORT) |
| `anchor` | `pol` \| `pod` | which end of a lane is the SOURCE, and so the side the source picker lists: `pol` for export, `pod` for import. The destination picker lists the other end. The page never hardcodes either - swapping the trade swaps both pickers and their labels off this field alone. |
| `total_teu` | number | TEU over every lane returned |
| `ports` | list | every port on a returned lane, TEU ↓ (see below) |
| `lanes` | list | every lane with TEU > 0, TEU ↓ (see below) |

Each item in `ports`:

| Field | Type | Meaning |
|---|---|---|
| `name` | str | `POL PORT NAME` / `POD PORT NAME` as in the export |
| `teu` | number | TEU on all its lanes in this trade (in + out) - the node size |
| `lanes` | int | how many lanes touch it |
| `indian` | bool | Indian port. Derived from the data, not a country column: a port is Indian if it is more often the Indian end of a job (POL of an export, POD of an import) than the overseas end. Cross-trade jobs are ignored. |
| `as_pol`, `as_pod` | bool | appears as loading / discharge port in this trade |

Each item in `lanes`:

| Field | Type | Meaning |
|---|---|---|
| `pol`, `pod` | str | port names; the edge runs `pol` → `pod` |
| `teu` | number | TEU on the lane, same rule as `kpi.teu` |
| `shipments` | int | subjob rows on the lane |
| `n_carriers` | int | distinct named carriers on the lane |
| `carriers` | list of `{name, teu}` | top 3 carriers by TEU; blank carrier shows as `"Not recorded"` |

---

## 5. Login: `/api/auth`, `/api/admin`

Specified in its own file, **`AUTH_API.md`** - endpoints, cookies, error
codes, the pages and a fetch helper. In short, for everything above:

- Every page and both data endpoints (`/api/data`, `/api/lanes`) need a
  logged-in user. Without one, pages redirect to `/login` and the APIs
  return `401` with `{"ok": false, "error": {...}}` instead of data.
- A user still on a temporary password gets `403 password_change_required`
  and is sent to `/change-password`.
- GET requests (pages, `/api/data`, `/api/lanes`) renew an expired 15-minute
  access token on the server, so existing fetches keep working. Writes go
  through the `api()` helper in `static/js/auth.js`, which refreshes and
  retries.
