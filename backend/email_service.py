"""Server-only BestSchool SMTP adapter. Preview queues remain previews.

No HTTP send endpoint, background dispatcher, or automatic retry is installed.
Callers must retain their authorization, consent and durable delivery claims.
"""
import os
import smtplib
import ssl
from email.headerregistry import Address
from email.message import EmailMessage
from email.utils import make_msgid
from html import escape


def enabled():
    return os.getenv('ERP_EMAIL_ENABLED', '').lower() == 'true'


def address(value):
    if not value or any(c in value for c in '\r\n'):
        raise ValueError('Invalid email address')
    parsed = Address(addr_spec=value)
    if not parsed.username or not parsed.domain or '.' not in parsed.domain:
        raise ValueError('Invalid email address')
    return str(parsed)


def connection():
    username, password = os.getenv('SES_SMTP_USERNAME'), os.getenv('SES_SMTP_PASSWORD')
    if not username or not password:
        raise RuntimeError('SES SMTP credentials are not configured')
    client = smtplib.SMTP('email-smtp.us-east-1.amazonaws.com', 587, timeout=20)
    try:
        client.ehlo()
        client.starttls(context=ssl.create_default_context())
        client.ehlo()
        client.login(username, password)
        return client
    except Exception:
        client.close()
        raise


def verify_authentication():
    with connection() as client:
        return client.noop()[0] == 250


def render_message(recipient, subject, body, *, relative_link=''):
    message = EmailMessage()
    message['From'] = 'BestSchool <info@bestschool.app>'
    message['To'], message['Subject'] = address(recipient), subject
    message['Message-ID'] = make_msgid(domain='bestschool.app')
    if relative_link and (not relative_link.startswith('/') or relative_link.startswith('//') or any(c in relative_link for c in '\r\n\\')):
        raise ValueError('Only canonical site-relative links are allowed')
    url = 'https://bestschool.app' + relative_link if relative_link else ''
    text = body + ('\n\n' + url if url else '')
    message.set_content(text)
    html = '<html lang="en"><body><h1>BestSchool</h1><p>' + escape(body).replace('\n', '<br>') + '</p>'
    if url:
        html += '<p><a href="' + escape(url, quote=True) + '">View in BestSchool</a></p>'
    message.add_alternative(html + '</body></html>', subtype='html')
    return message


def send_email(recipient, subject, body, *, relative_link=''):
    message = render_message(recipient, subject, body, relative_link=relative_link)
    with connection() as client:
        refused = client.send_message(message, from_addr='info@bestschool.app', to_addrs=[address(recipient)])
    if refused:
        raise RuntimeError('SMTP rejected recipient; reconcile before retry')
    return str(message['Message-ID'])  # Provider acceptance only.
