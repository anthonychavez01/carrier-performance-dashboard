"""
Copy this file to config.py and edit it. config.py is gitignored,
so each of us can point at our own copy of the data.
"""

# Where the SUBJOB export lives. make_demo_data.py writes a fictional one
# here; point it at your own export to use real data.
SUBJOB_XLSX = "data/demo_subjob.xlsx"

# Built by load_data.py. Keep it out of the repo.
DATABASE = "data/subjob.db"

# Port the dashboard serves on. 8050 is the team standard (README, server);
# use another here only if 8050 is taken on your machine.
PORT = 8050

# --- Login (see AUTH_API.md) ---------------------------------------------

# Accounts, sessions and reset codes. Separate from the SUBJOB data, so
# reloading the export can never touch them. Back this file up.
USERS_DATABASE = "data/users.db"

# Signs the login tokens. Leave empty and one is generated into
# data/jwt_secret.key on first run. To set your own (32+ characters):
#   python -c "import secrets; print(secrets.token_urlsafe(64))"
# Changing it logs everybody out.
JWT_SECRET = ""

ACCESS_TOKEN_MINUTES = 15
REFRESH_TOKEN_DAYS = 7          # how long "stay signed in" lasts

# True once the dashboard is served over HTTPS: the login cookies are then
# never sent over plain http. Must stay False while it runs on http://.
COOKIE_SECURE = False

# How the password-reset code is emailed:
#   "console"  printed in the server window - for testing (default)
#   "smtp"     Office 365 SMTP with the mailbox password (SMTP AUTH must be
#              enabled for the mailbox). Microsoft switches this off by
#              default at the end of December 2026 - move to "graph".
#   "graph"    Microsoft Graph sendMail with an Entra app registration
#              (application permission Mail.Send). No mailbox password.
MAIL_BACKEND = "console"
MAIL_FROM = ""                  # e.g. dashboard@example.com

SMTP_HOST = "smtp.office365.com"
SMTP_PORT = 587
SMTP_USER = ""                  # usually the same as MAIL_FROM
SMTP_PASSWORD = ""

GRAPH_TENANT_ID = ""
GRAPH_CLIENT_ID = ""
GRAPH_CLIENT_SECRET = ""
