"""
Load the prepared SUBJOB export into sqlite (data/subjob.db). Run it after
each new export; the dashboard only ever reads the database.

    python load_data.py            # uses SUBJOB_XLSX from .env
    python load_data.py other.xlsx

Derived columns, all from SEGMENT CODE (see dashboard/segments.py):

    mode          AIR / SEA / TRANSPORT, NULL for service and warehouse
    teu_gross     C20FT + 2 x C40FT + 2 x C40HC
    teu           teu_gross on sea rows that are not clearance, else 0
    teu_excluded  why a row's TEU is not counted ('' if it is)
    air_kg        GROSS WEIGHT on air rows that are not clearance, else 0
"""
import os
import sqlite3
import sys

import pandas as pd

try:
    import config
except ImportError:
    sys.exit("config.py is missing - it is tracked in git, so pull again.")

from dashboard.segments import (AIR_CLEARANCE, MODE_CODES, NON_FREIGHT_CODES,
                                SEA_CLEARANCE, mode_of)

# Export column -> database column. Only what the dashboard uses.
COLUMNS = {
    'JOB NO': 'job_no',
    'SUBJOB NO': 'subjob_no',
    'JOB DATE': 'job_date',
    'LOCATION NAME': 'location',
    'SEGMENT NAME': 'segment',
    'SEGMENT CODE': 'segment_code',
    'TRADE CODE': 'trade',
    'CARRIER NAME': 'carrier',
    'CONTAINER NO': 'container_no',
    'C20FT COUNT': 'c20',
    'C40FT COUNT': 'c40',
    'C40HC COUNT': 'c40hc',
    'GROSS WEIGHT': 'gross_weight',
    'CHARGEABLE WEIGHT': 'chargeable_weight',   # loaded for reference only
    'POL PORT NAME': 'pol',
    'POD PORT NAME': 'pod',
    'CUSTOMER NAME': 'customer',
    'SALESMAN NAME': 'salesman',
    'SUBJOB STATUS': 'status',
    'OTHER REVENUE': 'revenue',
    'OTHER COST': 'cost',
    'NET': 'net',
}
NUMBER_COLUMNS = ('c20', 'c40', 'c40hc', 'gross_weight', 'chargeable_weight',
                  'revenue', 'cost', 'net')
TEXT_COLUMNS = ('carrier', 'customer', 'pol', 'pod', 'segment', 'segment_code',
                'trade', 'location', 'salesman', 'status')


def teu_excluded(code):
    """Why a row's TEU does not count, or '' if it does."""
    if mode_of(code) != 'SEA':
        return 'not sea'
    if code in SEA_CLEARANCE:
        return 'clearance'
    return ''


def main(src=None):
    src = src or config.SUBJOB_XLSX
    print(f'reading  {src}')
    df = pd.read_excel(src, dtype={'JOB NO': str, 'CONTAINER NO': str})

    missing = [c for c in COLUMNS if c not in df.columns]
    if missing:
        sys.exit(f'these columns are not in the export: {missing}\n'
                 f'the source system may have renamed them - check before continuing.')

    df = df[list(COLUMNS)].rename(columns=COLUMNS)
    df['job_date'] = pd.to_datetime(df['job_date'], errors='coerce')
    for col in NUMBER_COLUMNS:
        df[col] = pd.to_numeric(df[col], errors='coerce').fillna(0)
    for col in TEXT_COLUMNS:
        df[col] = df[col].fillna('').astype(str).str.strip()

    df['mode'] = df['segment_code'].map(mode_of)

    df['teu_gross'] = df['c20'] + 2 * df['c40'] + 2 * df['c40hc']
    df['teu_excluded'] = df['segment_code'].map(teu_excluded)
    df['teu'] = df['teu_gross'].where(df['teu_excluded'] == '', 0)

    is_air_freight = (df['mode'] == 'AIR') & ~df['segment_code'].isin(AIR_CLEARANCE)
    df['air_kg'] = df['gross_weight'].where(is_air_freight, 0)

    os.makedirs(os.path.dirname(config.DATABASE) or '.', exist_ok=True)
    with sqlite3.connect(config.DATABASE) as con:
        df.to_sql('subjob', con, if_exists='replace', index=False)
        con.execute('CREATE INDEX IF NOT EXISTS ix_date ON subjob(job_date)')
        con.execute('CREATE INDEX IF NOT EXISTS ix_carrier ON subjob(carrier)')

    report(df, is_air_freight)


def report(df, is_air_freight):
    print(f'loaded   {len(df):,} rows into {config.DATABASE}')
    print(f'period   {df.job_date.min():%d %b %Y} to {df.job_date.max():%d %b %Y}')
    print(f'carriers {df.carrier.replace("", pd.NA).nunique()} named '
          f'({(df.carrier == "").mean():.0%} of rows have none)')
    left_out = df[df.teu_excluded != ''].groupby('teu_excluded').teu_gross.sum()
    print(f'TEU      {df.teu.sum():,.0f} counted of {df.teu_gross.sum():,.0f}; left out: '
          + ', '.join(f'{why} {n:,.0f}' for why, n in left_out.items()))
    print(f'air      {df.air_kg.sum():,.0f} kg gross counted; air clearance left out: '
          f'{df.gross_weight[(df["mode"] == "AIR") & ~is_air_freight].sum():,.0f} kg')

    known = {c for codes in MODE_CODES.values() for c in codes} | set(NON_FREIGHT_CODES)
    unknown = df.loc[~df.segment_code.isin(known), 'segment_code'].value_counts()
    if len(unknown):
        print('WARNING  segment codes not in dashboard/segments.py (no mode, no TEU or air weight): '
              + ', '.join(f'{code or "(blank)"} {n:,}' for code, n in unknown.items()))


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else None)
