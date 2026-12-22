"""
Database access. Owner: data & backend.

The app only ever reads the SQLite file that load_data.py builds; it never
opens the Excel export.
"""
import sqlite3

try:
    import config
except ImportError:
    raise SystemExit("config.py is missing - it is tracked in git, so pull again.")

if not hasattr(config, 'DATABASE'):
    # Happens when `pip install config` put an unrelated package called
    # "config" on the path and there is no local config.py to win over it.
    raise SystemExit(f"'config' was loaded from {getattr(config, '__file__', '?')}, "
                     "not this project's config.py. Run the app from the project folder, "
                     "and `pip uninstall config` if that package is installed.")


def query(sql, params=()):
    """Run a read query and return a list of plain dicts."""
    with sqlite3.connect(config.DATABASE) as con:
        con.row_factory = sqlite3.Row
        return [dict(r) for r in con.execute(sql, params)]
