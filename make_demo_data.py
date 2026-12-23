"""
Write a fictional SUBJOB export, so the dashboard can be run without real data.

    python make_demo_data.py              # writes data/demo_subjob.xlsx
    python make_demo_data.py out.xlsx     # somewhere else
    python load_data.py                   # then load it as usual

Everything in it is made up: Acme Logistics and its branches, the carriers,
airlines, customers, sales staff, job and container numbers, and every
figure. Only the ports and airports are real places. The file has the same
columns as a real export (load_data.COLUMNS), so load_data.py reads it
unchanged, and the same seed always gives the same file.
"""
import os
import random
import sys
from datetime import date, timedelta

import pandas as pd

SEED = 2024
START, END = date(2024, 1, 1), date(2026, 10, 31)   # the last year is partial on purpose
ROWS = 6000

COMPANY = 'ACME LOGISTICS PVT LTD'
BRANCHES = {                       # weight = share of jobs
    'NORTH HUB': 26, 'WEST HUB': 24, 'SOUTH HUB': 18,
    'EAST HUB': 12, 'CENTRAL HUB': 12, 'COASTAL HUB': 8,
}
CLOSED_BRANCH = 'HILLSIDE DEPOT'   # books a few jobs in 2024, then nothing

# code: (segment name, trade, weight). The dashboard works from the codes
# (dashboard/segments.py); the names are what the export would show beside them.
SEGMENTS = {
    'FE': ('SEA EXPORT FCL', 'EXPORT', 18), 'FI': ('SEA IMPORT FCL', 'IMPORT', 12),
    'LE': ('SEA EXPORT LCL', 'EXPORT', 6), 'LI': ('SEA IMPORT LCL', 'IMPORT', 4),
    'BB': ('BREAK BULK EXPORT', 'EXPORT', 1), 'BI': ('BREAK BULK IMPORT', 'IMPORT', 1),
    'CT': ('SEA CROSS TRADE', 'EXPORT', 2), 'SX': ('SEA CROSS TRADE IMPORT', 'IMPORT', 1),
    'LX': ('SEA CROSS TRADE LCL', 'EXPORT', 0.5),
    'AE': ('AIR EXPORT', 'EXPORT', 12), 'AI': ('AIR IMPORT', 'IMPORT', 9),
    'AX': ('AIR CROSS TRADE', 'EXPORT', 1), 'CE': ('AIR COURIER EXPORT', 'EXPORT', 2),
    'AC': ('AIR IMPORT CLEARANCE', 'IMPORT', 5), 'AEC': ('AIR EXPORT CLEARANCE', 'EXPORT', 5),
    'IC': ('SEA IMPORT CLEARANCE', 'IMPORT', 6), 'SEC': ('SEA EXPORT CLEARANCE', 'EXPORT', 6),
    'TL': ('TRANSPORT LOCAL', None, 3), 'TI': ('TRANSPORT INTERSTATE', None, 2),
    'SER': ('SERVICE JOB', None, 7), 'WH': ('WAREHOUSE', None, 0.5),
}

SEA_CARRIERS = ['BLUEWAVE LINES', 'ORION CONTAINER LINE', 'NORTHSTAR SHIPPING',
                'CORAL SEA LINES', 'ATLAS MARITIME', 'MERIDIAN OCEAN LINE',
                'HARBORLINK FEEDERS', 'KESTREL SHIPPING', 'TIDEWAY CONTAINER CO',
                'SEAGULL LINES', 'PACIFIC ARC SHIPPING', 'RIVERMOUTH FEEDERS']
AIR_CARRIERS = ['SKYBRIDGE CARGO', 'AERONOVA AIRLINES', 'FALCON AIR FREIGHT',
                'CIRRUS AIRWAYS', 'HORIZON AIR CARGO', 'ZEPHYR AIRLINES',
                'MONSOON AIR', 'POLARIS AIRWAYS', 'SWIFTWING CARGO', 'ALTITUDE AIR']
ROAD_CARRIER = 'ROADRUNNER TRANSPORT'   # transport only: no TEU, no air weight

INDIAN_PORTS = {'NHAVA SHEVA': 30, 'MUNDRA': 22, 'CHENNAI': 14, 'KOLKATA': 8,
                'COCHIN': 6, 'VISAKHAPATNAM': 5, 'TUTICORIN': 5, 'HAZIRA': 4}
OVERSEAS_PORTS = {'JEBEL ALI': 16, 'SINGAPORE': 12, 'COLOMBO': 8, 'PORT KLANG': 7,
                  'SHANGHAI': 9, 'NINGBO': 6, 'ROTTERDAM': 7, 'HAMBURG': 5,
                  'ANTWERP': 5, 'FELIXSTOWE': 4, 'GENOA': 3, 'NEW YORK': 5,
                  'SAVANNAH': 4, 'LOS ANGELES': 3, 'JEDDAH': 5, 'DAMMAM': 3,
                  'SOHAR': 2, 'DURBAN': 3, 'MOMBASA': 2, 'BUSAN': 3,
                  'LAEM CHABANG': 2, 'HO CHI MINH': 2, 'CHITTAGONG': 3, 'KARACHI': 1}
INDIAN_AIRPORTS = {'MUMBAI (BOM)': 30, 'DELHI (DEL)': 28, 'BENGALURU (BLR)': 16,
                   'CHENNAI (MAA)': 14, 'HYDERABAD (HYD)': 8, 'KOLKATA (CCU)': 4}
OVERSEAS_AIRPORTS = {'DUBAI (DXB)': 18, 'FRANKFURT (FRA)': 12, 'LONDON (LHR)': 10,
                     'SINGAPORE (SIN)': 9, 'HONG KONG (HKG)': 8, 'NEW YORK (JFK)': 8,
                     'DOHA (DOH)': 7, 'PARIS (CDG)': 6, 'AMSTERDAM (AMS)': 5,
                     'CHICAGO (ORD)': 4, 'TOKYO (NRT)': 3, 'NAIROBI (NBO)': 2}

CUSTOMER_A = ['SUNRISE', 'BLUE RIVER', 'EVERGRAND', 'GOLDLEAF', 'SILVERLINE', 'REDSTONE',
              'GREENFIELD', 'NORTHGATE', 'BRIGHTWAY', 'CRESTWOOD', 'LOTUS', 'SAFFRON',
              'MAPLE', 'IRONBRIDGE', 'CLEARWATER', 'STARLIGHT']
CUSTOMER_B = ['TEXTILES', 'AUTO COMPONENTS', 'PHARMA', 'FOODS', 'CHEMICALS', 'ENGINEERING',
              'GARMENTS', 'ELECTRONICS', 'POLYMERS', 'HANDICRAFTS', 'SPICES', 'STEELS']
SALES_STAFF = [f'SALES EXEC {i:02d}' for i in range(1, 11)]


def pick(rng, weights):
    return rng.choices(list(weights), weights=list(weights.values()))[0]


def zipf(rng, items, s=1.1):
    """A few items common, a long tail rare - as carriers and customers are."""
    return rng.choices(items, weights=[1 / (i + 1) ** s for i in range(len(items))])[0]


def job_date(rng):
    """Busier over time and a little seasonal, so the charts have a shape."""
    span = (END - START).days
    while True:
        d = START + timedelta(days=rng.randrange(span + 1))
        growth = 0.6 + 0.4 * (d - START).days / span
        season = 1 + 0.15 * (d.month in (3, 10, 11, 12)) - 0.1 * (d.month in (6, 7))
        if rng.random() < growth * season / 1.15:
            return d


def container_no(rng, carrier):
    owner = ''.join(w[0] for w in carrier.split()[:3]).ljust(3, 'X')[:3] + 'U'
    return owner + f'{rng.randrange(10**6, 10**7):07d}'


def row(rng, code, d, location, job_no, sub):
    name, trade, _ = SEGMENTS[code]
    trade = trade or rng.choice(['EXPORT', 'IMPORT'])
    r = {'JOB NO': job_no, 'SUBJOB NO': f'{job_no}/{sub}', 'JOB DATE': d,
         'LOCATION NAME': f'{COMPANY} ({location})', 'SEGMENT NAME': name,
         'SEGMENT CODE': code, 'TRADE CODE': trade, 'CARRIER NAME': '',
         'CONTAINER NO': '', 'C20FT COUNT': 0, 'C40FT COUNT': 0, 'C40HC COUNT': 0,
         'GROSS WEIGHT': 0.0, 'CHARGEABLE WEIGHT': 0.0, 'POL PORT NAME': '',
         'POD PORT NAME': '', 'CUSTOMER NAME': '', 'SALESMAN NAME': zipf(rng, SALES_STAFF, 0.6),
         'SUBJOB STATUS': 'CLOSE', 'OTHER REVENUE': 0.0, 'OTHER COST': 0.0, 'NET': 0.0}
    r['CUSTOMER NAME'] = (zipf(rng, CUSTOMER_A, 0.8) + ' ' + zipf(rng, CUSTOMER_B, 0.5)
                          + rng.choice([' PVT LTD', ' LTD', ' EXPORTS', ' INDUSTRIES']))
    sea = name.startswith('SEA') or name.startswith('BREAK BULK')
    air = name.startswith('AIR')
    cross = 'CROSS TRADE' in name
    if sea:
        home, away = pick(rng, INDIAN_PORTS), pick(rng, OVERSEAS_PORTS)
        if cross:
            home = pick(rng, OVERSEAS_PORTS)
            while home == away:
                away = pick(rng, OVERSEAS_PORTS)
        r['POL PORT NAME'], r['POD PORT NAME'] = (home, away) if trade == 'EXPORT' else (away, home)
        if rng.random() < 0.02:                     # a feeder leg between two Indian ports
            a, b = rng.sample(list(INDIAN_PORTS)[:3], 2)
            r['POL PORT NAME'], r['POD PORT NAME'] = a, b
        carrier = zipf(rng, SEA_CARRIERS)
        r['CARRIER NAME'] = '' if rng.random() < 0.04 else carrier
        if code in ('FE', 'FI', 'CT', 'SX', 'IC', 'SEC'):    # full containers
            r['C20FT COUNT'] = rng.choice([0, 0, 1, 1, 2, 3])
            r['C40FT COUNT'] = rng.choice([0, 0, 0, 1, 2])
            r['C40HC COUNT'] = rng.choice([0, 1, 1, 2, 4])
            if r['C20FT COUNT'] + r['C40FT COUNT'] + r['C40HC COUNT'] == 0:
                r['C40HC COUNT'] = 1
            n = r['C20FT COUNT'] + r['C40FT COUNT'] + r['C40HC COUNT']
            r['CONTAINER NO'] = ','.join(container_no(rng, carrier) for _ in range(n))
        r['GROSS WEIGHT'] = round(rng.lognormvariate(9.3, 0.7), 1)
    elif air:
        home, away = pick(rng, INDIAN_AIRPORTS), pick(rng, OVERSEAS_AIRPORTS)
        if cross:
            home = pick(rng, OVERSEAS_AIRPORTS)
            while home == away:
                away = pick(rng, OVERSEAS_AIRPORTS)
        r['POL PORT NAME'], r['POD PORT NAME'] = (home, away) if trade == 'EXPORT' else (away, home)
        r['CARRIER NAME'] = '' if rng.random() < 0.03 else zipf(rng, AIR_CARRIERS)
        kg = rng.lognormvariate(4.0, 0.6) if code == 'CE' else rng.lognormvariate(6.2, 1.0)
        r['GROSS WEIGHT'] = round(kg, 1)
        r['CHARGEABLE WEIGHT'] = round(kg * rng.uniform(1.0, 1.6), 1)
    elif name.startswith('TRANSPORT'):
        r['CARRIER NAME'] = ROAD_CARRIER
    # money: fictional, in no particular currency
    base = {'SER': 4000, 'WH': 9000}.get(code, 30000 if sea else 22000 if air else 8000)
    revenue = round(base * rng.lognormvariate(0, 0.8), 2)
    cost = round(revenue * rng.uniform(0.72, 0.97), 2)
    r['OTHER REVENUE'], r['OTHER COST'], r['NET'] = revenue, cost, round(revenue - cost, 2)
    if (END - d).days < 45 and rng.random() < 0.5:
        r['SUBJOB STATUS'] = 'GENERATED'
    return r


def main(out='data/demo_subjob.xlsx'):
    rng = random.Random(SEED)
    rows, job = [], 0
    while len(rows) < ROWS:
        job += 1
        d = job_date(rng)
        location = pick(rng, BRANCHES)
        job_no = f'ACM/{location.split()[0][:3]}/{d:%y}/{job:05d}'
        code = pick(rng, {k: v[2] for k, v in SEGMENTS.items()})
        rows.append(row(rng, code, d, location, job_no, 1))
        # Some freight jobs carry their own customs clearance as a second subjob.
        follow = {'FE': 'SEC', 'FI': 'IC', 'AE': 'AEC', 'AI': 'AC'}.get(code)
        if follow and rng.random() < 0.25:
            rows.append(row(rng, follow, d, location, job_no, 2))
    for i in range(17):                               # the branch that closed
        d = date(2024, 1, 1) + timedelta(days=rng.randrange(330 if i < 16 else 120))
        rows.append(row(rng, rng.choice(['FE', 'AE', 'SER']), d, CLOSED_BRANCH,
                        f'ACM/HIL/{d:%y}/{90000 + i:05d}', 1))

    df = pd.DataFrame(rows).sort_values('JOB DATE', kind='stable')
    df['JOB DATE'] = pd.to_datetime(df['JOB DATE'])
    os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
    df.to_excel(out, index=False)
    print(f'wrote    {len(df):,} fictional subjobs to {out} '
          f'({df["JOB DATE"].min():%d %b %Y} to {df["JOB DATE"].max():%d %b %Y})')


if __name__ == '__main__':
    main(*sys.argv[1:2])
