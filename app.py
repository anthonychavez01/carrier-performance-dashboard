"""
Carrier performance dashboard - entry point. Shared file: agree changes.

    python load_data.py     # once, after each new SUBJOB export
    python app.py           # development, auto-reloads
    waitress-serve --port=8050 app:app      # on the server

The code lives in dashboard/ (data & backend) and templates/ + static/
(frontend). This file only starts it.

Every figure comes from the SUBJOB export. Nothing is estimated, and
where a column is too sparse to use the tile says so rather than
showing a number built from a tenth of the data.
"""
import config
from dashboard import create_app

app = create_app()

if __name__ == '__main__':
    app.run(debug=True, port=config.PORT)
