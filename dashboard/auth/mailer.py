"""
Sending the password-reset code. Owner: data & backend.

config.MAIL_BACKEND picks how:

    console   print the email to the server console. For development and
              for testing before the mailbox is set up. The default.
    smtp      Office 365 SMTP AUTH: smtp.office365.com:587, STARTTLS, the
              mailbox's address and password (an app password if the mailbox
              uses MFA). SMTP AUTH must be enabled for that mailbox in the
              Microsoft 365 admin centre.
    graph     Microsoft Graph sendMail with an app registration (client id +
              secret, application permission Mail.Send). No mailbox password
              involved.

Microsoft is retiring password sign-in for SMTP AUTH: per its January 2026
update it is switched off by default for existing tenants at the end of
December 2026 (an admin can re-enable it for a while; final removal is to be
announced for the second half of 2027). `smtp` works today; `graph` is the
setting to move to.

Sending happens on a background thread, so a slow mail server does not hold
up the request - and does not make "forgot password" for a registered email
measurably slower than for an unknown one.
"""
import json
import logging
import smtplib
import ssl
import threading
import time
import urllib.parse
import urllib.request
from email.message import EmailMessage

from . import settings

log = logging.getLogger('dashboard.auth.mail')

SUBJECT = 'Your Carrier Performance verification code'


def otp_body(name, code):
    return (f"Hello {name},\n\n"
            f"Your verification code is: {code}\n\n"
            f"Enter it on the Reset password page within {settings.OTP_MINUTES} minutes. "
            f"It works once.\n\n"
            f"If you did not ask to reset your password, ignore this email - your "
            f"password has not changed.\n\n"
            f"Carrier Performance dashboard, Acme Logistics\n")


def send_otp(user, code):
    """Fire and forget: email the code to the user on a background thread."""
    threading.Thread(target=_send_safely, daemon=True,
                     args=(user['email'], SUBJECT, otp_body(user['name'], code))).start()


def _send_safely(to, subject, text):
    try:
        send(to, subject, text)
    except Exception:
        # Never surfaces to the person asking: the reply to /forgot is the same
        # whether or not mail went out. The server log is where to look.
        log.exception('could not send mail to %s via %s', to, settings.MAIL_BACKEND)


def send(to, subject, text):
    backend = settings.MAIL_BACKEND
    if backend == 'console':
        return _console(to, subject, text)
    if backend == 'smtp':
        return _smtp(to, subject, text)
    if backend == 'graph':
        return _graph(to, subject, text)
    raise ValueError(f'MAIL_BACKEND must be console, smtp or graph - not {backend!r}')


def _console(to, subject, text):
    print(f'\n----- email (MAIL_BACKEND=console) -----\nTo: {to}\nSubject: {subject}\n\n{text}'
          f'----------------------------------------\n', flush=True)


def _smtp(to, subject, text):
    msg = EmailMessage()
    msg['From'] = settings.MAIL_FROM or settings.SMTP_USER
    msg['To'] = to
    msg['Subject'] = subject
    msg.set_content(text)
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=30) as s:
        s.starttls(context=ssl.create_default_context())
        s.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        s.send_message(msg)


_graph_token = {'value': None, 'expires': 0.0}
_graph_lock = threading.Lock()


def _graph_access_token():
    """App-only token for Graph, cached until a minute before it expires."""
    with _graph_lock:
        if _graph_token['value'] and time.time() < _graph_token['expires'] - 60:
            return _graph_token['value']
        url = (f'https://login.microsoftonline.com/{settings.GRAPH_TENANT_ID}'
               f'/oauth2/v2.0/token')
        form = urllib.parse.urlencode({
            'client_id': settings.GRAPH_CLIENT_ID,
            'client_secret': settings.GRAPH_CLIENT_SECRET,
            'scope': 'https://graph.microsoft.com/.default',
            'grant_type': 'client_credentials'}).encode()
        with urllib.request.urlopen(urllib.request.Request(url, data=form), timeout=30) as r:
            body = json.load(r)
        _graph_token.update(value=body['access_token'],
                            expires=time.time() + int(body.get('expires_in', 3600)))
        return _graph_token['value']


def _graph(to, subject, text):
    sender = urllib.parse.quote(settings.MAIL_FROM)
    payload = {'message': {'subject': subject,
                           'body': {'contentType': 'Text', 'content': text},
                           'toRecipients': [{'emailAddress': {'address': to}}]},
               'saveToSentItems': False}
    req = urllib.request.Request(
        f'https://graph.microsoft.com/v1.0/users/{sender}/sendMail',
        data=json.dumps(payload).encode(), method='POST',
        headers={'Authorization': f'Bearer {_graph_access_token()}',
                 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=30) as r:
        if r.status != 202:
            raise RuntimeError(f'Graph sendMail answered {r.status}')
