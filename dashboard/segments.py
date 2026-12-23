"""
Segment codes (the export's SEGMENT CODE) and what each one counts as.

This is the one place to change which codes belong to a mode. After editing
MODE_CODES, re-run load_data.py: the stored `mode` column and the TEU rule
are built from it.
"""

MODE_CODES = {
    'AIR': ('AE', 'AI', 'AX'),
    'SEA': ('FE', 'FI', 'LE', 'LI', 'CT', 'SX', 'LX', 'BB', 'BI'),
    'TRANSPORT': ('TL', 'TI'),
}

# Extra Mode filter choices that select clearance jobs only.
CLEARANCE_MODES = {
    'AIR CLEARANCE': ('AC', 'AEC'),
    'SEA CLEARANCE': ('IC', 'SEC'),
}

AIR_CLEARANCE = CLEARANCE_MODES['AIR CLEARANCE']
SEA_CLEARANCE = CLEARANCE_MODES['SEA CLEARANCE']

# Service and warehouse jobs move no cargo; every query leaves them out.
NON_FREIGHT_CODES = ('SER', 'WH')

# Freight by direction. Cross trade is neither import nor export.
DIRECTIONS = {
    'import': ('FI', 'LI', 'BI', 'AI'),
    'export': ('FE', 'LE', 'BB', 'AE', 'CE'),
    'cross_trade': ('CT', 'SX', 'LX', 'AX'),
}
CROSS_TRADE_CODES = DIRECTIONS['cross_trade']

# Trade filter choices. Export takes cross trade too; clearance and
# transport are neither.
TRADE_CODES = {
    'EXPORT': ('FE', 'LE', 'AE', 'BB', 'CE', 'SX', 'CT', 'AX', 'LX'),
    'IMPORT': ('FI', 'LI', 'AI', 'BI'),
}


def mode_of(code):
    """'FE' -> 'SEA'. None for codes outside MODE_CODES (service, warehouse)."""
    for mode, codes in MODE_CODES.items():
        if code in codes:
            return mode
    return None


def codes_for_mode(mode):
    """Segment codes a Mode filter value selects; empty for an unknown value."""
    return CLEARANCE_MODES.get(mode) or MODE_CODES.get(mode, ())


def codes_for_trade(trade):
    """Segment codes a Trade filter value selects; empty for an unknown value."""
    return TRADE_CODES.get(trade, ())


def marks(values):
    """'?,?,?' - SQL placeholders for an IN (...) list."""
    return ','.join('?' * len(values))
