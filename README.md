# Carrier Performance Dashboard

A web dashboard for a freight forwarder's shipment export: carrier volumes in
TEU and air weight, carrier-by-carrier comparison, customs-clearance trends,
year-on-year import / export splits and an interactive port-to-port network
graph. Flask + pandas + SQLite on the back, Chart.js and vis-network on the
front, with its own JWT login.

> **Demo data only.** Everything you see is fictional - "Acme Logistics", its
> branches, the carriers, airlines, customers and every figure come from
> `make_demo_data.py`. Only the port and airport names are real places.

![Dashboard overview](docs/dashboard.png)

![Port network graph](docs/port-network.png)

## Features

- **KPI tiles** - subjobs, TEU, air gross weight, named carriers, top carrier share.
- **Top carriers by TEU and top airlines by weight**, with optional carrier logos.
- **Carrier comparison** - pick up to six carriers for a side-by-side table and
  monthly trend, each carrier keeping its own colour.
- **Year-on-year breakdowns** - sea TEU and air weight by import / export / cross trade,
  and customs clearance by year with monthly averages.
- **Port network** - ports as nodes sized by TEU, lanes as arrows labelled with
  TEU. Pick source ports to compare them, filter destinations, double-click a port
  to expand its lanes. Built on vis-network; lanes that run both ways get their
  labels split along the arrow with the `labelPosition` edge option.
- **Filters** - dates, years, branch, carrier / airline, trade and mode, all in the URL.
  Trade and mode are matched on segment codes, set in one place
  ([dashboard/segments.py](dashboard/segments.py)): Export covers sea and air export
  freight plus cross trade, Import covers import freight; clearance and transport are neither.
- **Login and admin** - Argon2 password hashing, short-lived JWT access tokens with
  refresh, email OTP password reset, account lockout and rate limiting, and an
  admin page for users.
- **JSON API** - `/api/data` and `/api/lanes` return exactly what the page draws
  (shape documented in [CONTRACT.md](CONTRACT.md)).

## Tech stack

Python 3.10+, Flask, pandas, SQLite, Waitress · Chart.js, vis-network · PyJWT,
argon2-cffi · Docker. No CDN: libraries and the Archivo font ship in `static/`,
so it runs on a server with no internet. The design system is in [DESIGN.md](DESIGN.md).

## Quick start

```bash
git clone https://github.com/anthonychavez01/<this-repo>.git
cd <this-repo>

python -m venv venv
venv\Scripts\activate            # Windows
# source venv/bin/activate       # macOS / Linux
pip install -r requirements.txt

python make_demo_data.py         # writes data/demo_subjob.xlsx (fictional)
python load_data.py              # loads it into data/subjob.db
python manage_users.py create-admin
python app.py                    # http://localhost:8050
```

Sign in with the admin account you just created.

Settings live in `.env` (copy `.env.example`); every one has a working default,
so the demo runs without it. Email for password resets prints to the console
unless you configure SMTP or Microsoft Graph there.

## Docker

```bash
copy .env.example .env         # cp on macOS / Linux; defaults are fine for the demo
docker build -t carrier-performance-dashboard .
docker run -d -p 8080:8050 --env-file .env -v dashboard-data:/app/data carrier-performance-dashboard
```

The `data` volume holds the database and user accounts. Create the demo data and
the first admin inside it with `docker exec -it <container> python make_demo_data.py`
(then `load_data.py` and `manage_users.py create-admin` the same way).

## Using your own data

`load_data.py` reads an Excel export with one row per subjob and these columns:

`JOB NO`, `SUBJOB NO`, `JOB DATE`, `LOCATION NAME`, `SEGMENT NAME`, `SEGMENT CODE`,
`TRADE CODE`, `CARRIER NAME`, `CONTAINER NO`, `C20FT COUNT`, `C40FT COUNT`,
`C40HC COUNT`, `GROSS WEIGHT`, `CHARGEABLE WEIGHT`, `POL PORT NAME`, `POD PORT NAME`,
`CUSTOMER NAME`, `SALESMAN NAME`, `SUBJOB STATUS`, `OTHER REVENUE`, `OTHER COST`, `NET`.

Point `SUBJOB_XLSX` in `.env` at the file and run `python load_data.py`. TEU is
computed as 20ft + 2 x 40ft + 2 x 40ft HC on sea rows that are not customs
clearance; air volume is gross weight on air rows that are not clearance. Which
segment codes count as air, sea, transport, clearance or cross trade is set in one
place, [dashboard/segments.py](dashboard/segments.py).
Keep real exports out of git - `data/` and `*.xlsx` are already ignored.

## Project layout

```
app.py                entry point
load_data.py          Excel export -> SQLite (data/subjob.db)
make_demo_data.py     fictional export for the demo
manage_users.py       create admins, reset passwords from the command line
dashboard/            Flask app: filters, metrics, comparison, lanes, years
dashboard/auth/       login, tokens, OTP, rate limiting, admin API
templates/, static/   pages, charts (Chart.js) and the port network (vis-network)
CONTRACT.md           the data the backend sends and the page reads
AUTH_API.md           login endpoints, cookies and error codes
```
