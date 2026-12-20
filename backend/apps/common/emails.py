"""Queue the platform's branded transactional mail after the business write."""

import logging
from datetime import timedelta
from datetime import timezone as utc_offset
from urllib.parse import urljoin

from django.conf import settings
from django.utils import timezone

from apps.common.mail import send_off_request
from apps.common.tasks import safe_link, send_branded_email, send_welcome_email

logger = logging.getLogger(__name__)


def _queue(task, *args):
    """Post one letter without letting the mail broker fail the business write."""
    try:
        return send_off_request(task, *args)
    except Exception:
        logger.exception('Could not queue an email for %s', args[0])
        return None


def _absolute(value):
    link = safe_link(value)
    if not link.startswith('/'):
        return link
    try:
        return urljoin(settings.SITE_URL.rstrip('/') + '/', link)
    except ValueError:
        return ''


def support_context():
    """Read the contact settings before a mail thread loses the transaction.

    The boxes ship empty: a made-up mailbox is a letter nobody answers, so the
    desk fills them in and the foot of the email leaves the line out until then.
    """
    values = {'email': '', 'phone': '', 'form': ''}
    try:
        from apps.adminpanel.settings_store import get

        values.update({
            'email': str(get('contact_email') or '').strip(),
            'phone': str(get('contact_phone') or '').strip(),
            'form': str(get('contact_form') or '').strip(),
        })
    except Exception:
        # A mailbox must still be renderable while the settings table is unavailable.
        logger.exception('Could not read the email support settings; using defaults')
    values['form'] = _absolute(values['form'])
    return values


def queue_event_email(to, subject, heading, message, details=(), cta_label='', cta_path='',
                      footnote='', support=None):
    """Hand one finished event to the mail queue without putting its provider on the request."""
    if not to:
        return None
    try:
        logo = _absolute(getattr(settings, 'EMAIL_LOGO_URL', '') or '/exposing-icon.png')
        cta = _absolute(cta_path) if cta_label and cta_path else ''
        return send_off_request(
            send_branded_email, to, subject, heading, message, tuple(details),
            cta_label, cta, footnote, logo, support if support is not None else support_context(),
        )
    except Exception:
        logger.exception('Could not queue the %s email for %s', subject, to)
        return None


def queue_welcome_email(user, *, name='', username='', verified=True):
    """The first letter, sent once the account row exists."""
    return _queue(
        send_welcome_email, user.email, 'Welcome to News247', name, username,
        _absolute('/login'), verified, support_context(),
    )


# Said once at the foot of both sign-in letters. It answers the question a person
# always has about an email that names a login: whether the cure is in the letter.
LOGIN_ALERT_FOOTNOTE = (
    'No link in this letter signs anything in, and News247 never asks for your '
    'password by email. You can switch these letters off under Settings, in the '
    'Privacy section.'
)


# Every member of this platform lives on one clock, and the server does not keep it.
# Nepal sits five hours and forty-five minutes ahead of UTC and has never moved its
# watches for summer, so a fixed offset is the whole rule - and it needs no zone
# database on the machine that sends the letter.
NEPAL = utc_offset(timedelta(hours=5, minutes=45))


def _stamp(when):
    # Named, because a sign-in alert whose time is quietly five hours off is a clue
    # nobody trusts, and "5:34" is not when anybody in Nepal signed in.
    return f"{timezone.localtime(when, NEPAL).strftime('%d %b %Y at %H:%M')} (Nepal time)"


def queue_login_alert_email(user, *, attempted, when, ip, device, model, system, browser, device_id):
    """Tell the owner a browser they have never used reached their account.

    It goes to the address on the account row and never to the one in the request, so
    somebody guessing at a login cannot have the platform mail their own invention to
    a stranger's inbox. Nothing here is asked back: the letter only says what the
    server saw, and the door it came to is the password form.
    """
    machine = f'{device} ({model})' if model else device
    details = (
        ('When', _stamp(when)),
        ('Device', machine),
        ('System', system or 'not stated'),
        ('Browser', browser or 'not stated'),
        ('IP address', ip or 'not recorded'),
        ('Browser id', device_id or 'this browser sent none'),
    )
    if attempted:
        return queue_event_email(
            user.email,
            'Someone tried to sign in to your News247 account',
            'A wrong password was tried on your account',
            f'Somebody tried to open @{user.username} from {machine} on {_stamp(when)}. The '
            'password was wrong, so nothing was opened and your account stayed where it is.\n\n'
            'Three wrong passwords from one browser closes that account and that browser for '
            'a few minutes, so a stranger keeps being refused.\n\n'
            'If that was not you, set a new password now. Changing it signs every other '
            'browser out of this account, so an intruder loses their seat with it.',
            details=details,
            cta_label='Change my password',
            cta_path='/forgot',
            footnote=LOGIN_ALERT_FOOTNOTE,
        )
    return queue_event_email(
        user.email,
        'A new device signed in to your News247 account',
        'Your account was opened on a device you have not used before',
        f'@{user.username} was signed in from {machine} on {_stamp(when)}. This browser had '
        'never signed in to this account before, which is why you are reading this.\n\n'
        'If that was you, nothing needs doing and you can close this letter.\n\n'
        'If it was not you, change your password now. Changing it signs every other browser '
        'out of this account, so the stranger loses their seat as soon as the new password '
        'is saved.',
        details=details,
        cta_label='Change my password',
        cta_path='/forgot',
        footnote=LOGIN_ALERT_FOOTNOTE,
    )


def console_link(path):
    """A link into the console, or the main site when no console address is written."""
    try:
        from apps.adminpanel.settings_store import get

        door = str(get('console_url') or '').strip().rstrip('/')
    except Exception:
        logger.exception('Could not read the console address setting')
        door = ''
    return f'{door}{path}' if door else path


def queue_staff_created_email(user, *, password, role, permissions=(), by=''):
    """Hand a new seat what it needs to walk in once: address, password, role, screens, link.

    The password travels in the letter because the console cannot show it again
    after the write closes: the row is flagged so the door refuses that password a
    second time and makes the person choose their own, which makes this letter a
    bridge rather than a place a secret is kept. The screens are spelled out by
    their own names so nobody has to discover their access by finding a locked door.
    """
    from apps.adminpanel.rbac import LABELS, ROLE_LABELS

    names = [LABELS.get(key, key) for key in permissions]
    return queue_event_email(
        user.email,
        'Your News247 staff seat is ready',
        'You have access to the News247 desk',
        f'{by or "The platform"} gave you a {ROLE_LABELS.get(role, role)} seat on the News247 '
        'desk. Sign in with the address and temporary password below. The door makes you '
        'choose your own password first, then set up an authenticator, before any screen opens.',
        details=(
            ('Sign in with', user.email or ''),
            ('Your username', f'@{user.username}'),
            ('Temporary password', password),
            ('Your role', ROLE_LABELS.get(role, role)),
            ('Screens you can open', ', '.join(names) if names else 'None yet'),
        ),
        cta_label='Open the staff sign-in',
        cta_path=console_link('/login'),
        footnote='This password stops working the moment you replace it, and it is not sent out '
                 'again. If this letter reached the wrong person, tell News247 staff rather than '
                 'signing in.',
    )
