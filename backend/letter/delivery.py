"""The letter, sent for real: confirmation on signup, pieces on publish.

Two rules keep a reader's inbox and the desk's promises aligned:

* Nothing goes to an address until its owner clicked the signed confirm link.
  Until then the row sits in `Subscriber` as unconfirmed and receives the
  confirmation note and nothing else.
* A piece triggers its letter on the move from not live to live. A
  `LetterDelivery` row is claimed for the piece before a single message is
  built; its one-to-one key means an unpublish/publish round trip or a version
  revert can never send the same piece twice.

Matching is against the granular mark on the piece (`subject`, plus a sub-section
label when the piece is filed inside News), never a reader door. With no provider
configured (console, locmem, dummy) work runs inline so the caller and the test
suite see the result in the same breath; on a real provider (Resend) the batch
runs on one background thread with pacing and retries so the publish response
never waits on an inbox provider.
"""

import html
import logging
import threading
import time
from urllib.parse import quote
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core import mail as django_mail
from django.core.signing import BadSignature, Signer, TimestampSigner
from django.db import IntegrityError, close_old_connections, connections, transaction
from django.utils import timezone

from apps.common.email import MailError
from apps.common.outbox import pace, provider_configured
from stories.models import Piece

from .models import LetterDelivery, Subscriber

logger = logging.getLogger(__name__)

CONFIRM_SALT = 'letter-confirm-v1'
UNSUB_SALT = 'letter-unsub-v1'
CONFIRM_MAX_AGE = 7 * 24 * 3600
BACKOFF_SECONDS = (2, 6)
MAX_TRIES = 3
LOCAL_TZ = ZoneInfo('Asia/Kathmandu')

ACCENT = '#c8102e'
INK = '#0d0d0f'
MUTED = '#6a6a70'
LINE = '#e4e4e1'
SURFACE = '#f7f7f5'
BODY = '#22222a'


def site_base():
    return settings.SITE_URL.rstrip('/')


def api_base():
    return (getattr(settings, 'API_PUBLIC_URL', '') or settings.SITE_URL).rstrip('/')


def from_email():
    raw = settings.DEFAULT_FROM_EMAIL
    return raw if '<' in raw else f'News247 <{raw}>'


def _unsub_token_raw(pk, email):
    return Signer(salt=UNSUB_SALT).sign(f'{pk}:{email}')


def confirm_token(sub):
    return TimestampSigner(salt=CONFIRM_SALT).sign(f'{sub.pk}:{sub.email}')


def unsub_token_for(pk, email):
    return _unsub_token_raw(pk, email)


def _unpack(token, *, confirm=False):
    try:
        if confirm:
            raw = TimestampSigner(salt=CONFIRM_SALT).unsign(token, max_age=CONFIRM_MAX_AGE)
        else:
            raw = Signer(salt=UNSUB_SALT).unsign(token)
    except (BadSignature, ValueError, TypeError):
        return None
    pk, sep, email = str(raw).partition(':')
    if not sep or not pk.isdigit() or not email:
        return None
    return int(pk), email


def subscriber_for_confirm(token):
    found = _unpack(token or '', confirm=True)
    if not found:
        return None
    pk, email = found
    return Subscriber.objects.filter(pk=pk, email=email).first()


def confirm_url(sub):
    token = quote(confirm_token(sub), safe='')
    return f'{api_base()}/api/letter/confirm/?token={token}'


def unsub_url_for(pk, email):
    token = quote(unsub_token_for(pk, email), safe='')
    return f'{api_base()}/api/letter/unsubscribe/?token={token}'


def unsub_url(sub):
    return unsub_url_for(sub.pk, sub.email)


def piece_url(piece):
    prefix = '/news/' if piece.kind == Piece.KIND_NEWS else '/article/'
    return f'{site_base()}{prefix}{piece.slug}'


def image_url(piece):
    img = (piece.img or '').strip()
    if not img:
        return ''
    if img.startswith(('http://', 'https://')):
        return img
    if img.startswith('/media/'):
        return f'{api_base()}{img}'
    if img.startswith('/'):
        return f'{site_base()}{img}'
    return f'{site_base()}/img/{img}.jpg'


def _esc(value):
    return html.escape(str(value or ''), quote=True)


def _shell(inner):
    return f"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:{SURFACE};font-family:Arial,Helvetica,sans-serif;color:{INK};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{SURFACE};padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid {LINE};">
<tr><td style="background:{INK};color:#ffffff;padding:14px 22px;font-weight:bold;font-size:18px;letter-spacing:.14em;">NEWS247</td></tr>
{inner}
</table>
</td></tr>
</table>
</body>
</html>"""


def _button(href, label):
    return (
        f'<a href="{_esc(href)}" style="display:inline-block;background:{ACCENT};color:#ffffff;'
        f'text-decoration:none;font-weight:bold;font-size:15px;padding:12px 22px;">{_esc(label)}</a>'
    )


def _send_with_retry(conn, msg, paced):
    for attempt in range(MAX_TRIES):
        try:
            if paced:
                pace()
            conn.send_messages([msg])
            return True
        except (MailError, OSError) as err:
            status = getattr(err, 'status', None)
            retryable = isinstance(err, OSError) and not isinstance(err, MailError) or (
                status is None or status == 429 or (isinstance(status, int) and status >= 500)
            )
            if not retryable or attempt >= MAX_TRIES - 1:
                logger.warning('Letter refused for %s: %s', msg.to, err)
                return False
            asked = getattr(err, 'retry_after', None)
            delay = min(asked, 60) if asked else BACKOFF_SECONDS[min(attempt, len(BACKOFF_SECONDS) - 1)]
            if paced:
                time.sleep(delay)
        except Exception:
            logger.exception('Unexpected mail error for %s', msg.to)
            return False
    return False


def send_confirm_now(sub):
    c_url = confirm_url(sub)
    u_url = unsub_url(sub)
    ticks = [str(s) for s in (sub.subjects or [])]
    ticks_text = ', '.join(ticks)
    text = (
        'Confirm your News247 letter\n\n'
        f'You asked for the News247 letter on: {ticks_text}.\n'
        'Open this link once to confirm this address. It works for 7 days:\n\n'
        f'{c_url}\n\n'
        'Until you confirm, no article is sent to you. If you did not ask for this, '
        'ignore this note or use the link below to remove the address now:\n'
        f'{u_url}\n'
    )
    chips = ''.join(
        f'<span style="display:inline-block;border:1px solid {LINE};padding:4px 10px;margin:0 6px 6px 0;'
        f'font-size:13px;color:{INK};">{_esc(t)}</span>'
        for t in ticks
    )
    inner = f"""
<tr><td style="padding:26px 22px 8px 22px;">
<p style="margin:0 0 8px 0;color:{ACCENT};font-size:11px;font-weight:bold;letter-spacing:.14em;text-transform:uppercase;">The News247 letter</p>
<h1 style="margin:0 0 14px 0;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.25;color:{INK};">Confirm your subscription</h1>
<p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:{BODY};">You asked for articles on these subjects. Confirm the address and only pieces marked under them arrive.</p>
<div style="margin:0 0 20px 0;">{chips}</div>
<p style="margin:0 0 20px 0;">{_button(c_url, 'Confirm my subscription')}</p>
<p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:{MUTED};word-break:break-all;">Or open: {_esc(c_url)}</p>
<p style="margin:0 0 18px 0;font-size:13px;line-height:1.6;color:{MUTED};">This link works for 7 days. Until you click it, nothing else is sent to you.</p>
</td></tr>
<tr><td style="padding:14px 22px;border-top:1px solid {LINE};font-size:12px;color:{MUTED};">
Did not ask for this? <a href="{_esc(u_url)}" style="color:{MUTED};">Remove this address</a> or ignore this note.
</td></tr>"""
    msg = django_mail.EmailMultiAlternatives(
        'Confirm your News247 letter', text, from_email(), [sub.email],
        headers={'List-Unsubscribe': f'<{u_url}>'},
    )
    msg.attach_alternative(_shell(inner), 'text/html')
    conn = django_mail.get_connection(fail_silently=False)
    try:
        return _send_with_retry(conn, msg, provider_configured())
    finally:
        conn.close()


def trigger_confirm(sub_pk):
    def work(pk):
        sub = Subscriber.objects.filter(pk=pk).first()
        if not sub or sub.confirmed:
            return
        try:
            send_confirm_now(sub)
        except Exception:
            logger.exception('Could not send the confirm note to %s', sub.email)

    def launch():
        _run_work(work, (sub_pk,), 'letter-confirm')

    transaction.on_commit(launch)


def _sendable(piece):
    now = timezone.now()
    return bool(
        piece
        and piece.published
        and piece.deleted_at is None
        and not piece.archived
        and piece.in_letter
        and (piece.expires_at is None or piece.expires_at > now)
    )


def _piece_message(piece, sub_pk, email):
    link = piece_url(piece)
    u_url = unsub_url_for(sub_pk, email)
    label = piece.subject or 'News247'
    stamp = timezone.localtime(piece.published_at or timezone.now(), LOCAL_TZ).strftime('%d %b %Y, %H:%M') + ' NPT'
    subject_line = f'{label}: {piece.title}'[:180]
    text_lines = [
        'NEWS247 LETTER',
        '',
    ]
    if piece.sponsored:
        text_lines.append('SPONSORED')
    text_lines += [
        f'{label} - {stamp}',
        '',
        piece.title or '',
        '',
        piece.dek or '',
        '',
        f'Read the full piece: {link}',
        '',
        f'You get this because you confirmed a News247 subscription and ticked {label}.',
        f'Unsubscribe in one click: {u_url}',
    ]
    pic = image_url(piece)
    img_html = (
        f'<tr><td style="padding:0 22px 18px 22px;"><img src="{_esc(pic)}" alt="" '
        f'style="display:block;width:100%;max-width:556px;height:auto;border:0;"></td></tr>'
        if pic else ''
    )
    sponsored_html = (
        f'<span style="display:inline-block;background:{SURFACE};border:1px solid {LINE};color:{MUTED};'
        f'font-size:10px;font-weight:bold;letter-spacing:.1em;padding:3px 7px;margin-left:8px;vertical-align:middle;">SPONSORED</span>'
        if piece.sponsored else ''
    )
    inner = f"""
<tr><td style="padding:24px 22px 6px 22px;">
<span style="color:{ACCENT};font-size:11px;font-weight:bold;letter-spacing:.14em;text-transform:uppercase;">{_esc(label)}</span>{sponsored_html}
<span style="color:{MUTED};font-size:12px;"> &nbsp; {_esc(stamp)}</span>
</td></tr>
<tr><td style="padding:8px 22px 10px 22px;">
<h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.25;color:{INK};font-weight:normal;">{_esc(piece.title)}</h1>
</td></tr>
<tr><td style="padding:0 22px 18px 22px;">
<p style="margin:0;font-size:15px;line-height:1.65;color:{BODY};">{_esc(piece.dek)}</p>
</td></tr>
{img_html}
<tr><td style="padding:0 22px 26px 22px;">
{_button(link, 'Read the full piece')}
<p style="margin:14px 0 0 0;font-size:12px;color:{MUTED};word-break:break-all;">{_esc(link)}</p>
</td></tr>
<tr><td style="padding:14px 22px;border-top:1px solid {LINE};font-size:12px;line-height:1.6;color:{MUTED};">
You are receiving this because you confirmed a News247 letter and ticked {_esc(label)}. Published on <a href="{_esc(site_base())}" style="color:{MUTED};">News247</a>.<br>
<a href="{_esc(u_url)}" style="color:{INK};text-decoration:underline;">Unsubscribe with one click</a>
</td></tr>"""
    msg = django_mail.EmailMultiAlternatives(
        subject_line, '\n'.join(text_lines), from_email(), [email],
        headers={
            'List-Unsubscribe': f'<{u_url}>',
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
    )
    msg.attach_alternative(_shell(inner), 'text/html')
    return msg


def _deliver_one(pk):
    try:
        with transaction.atomic():
            piece = Piece.objects.select_for_update().filter(pk=pk).first()
            if not _sendable(piece):
                return
            delivery = LetterDelivery.objects.create(
                piece_id=piece.pk,
                title=(piece.title or '')[:250],
                subject=(piece.subject or '')[:40],
            )
    except IntegrityError:
        # Another trigger already claimed this piece's one letter.
        return

    marks = {m for m in (piece.subject, piece.section) if m}
    recipients = []
    if marks:
        stream = Subscriber.objects.filter(confirmed=True).values_list('id', 'email', 'subjects').iterator(chunk_size=1000)
        for sub_pk, email, picked in stream:
            if marks.intersection(picked or []):
                recipients.append((sub_pk, email))

    LetterDelivery.objects.filter(pk=delivery.pk).update(matched=len(recipients))
    sent = 0
    failed = 0
    paced = provider_configured()
    conn = django_mail.get_connection(fail_silently=False)
    try:
        for sub_pk, email in recipients:
            msg = _piece_message(piece, sub_pk, email)
            if _send_with_retry(conn, msg, paced):
                sent += 1
            else:
                failed += 1
            if (sent + failed) % 20 == 0:
                LetterDelivery.objects.filter(pk=delivery.pk).update(sent=sent, failed=failed)
                close_old_connections()
    finally:
        try:
            conn.close()
        finally:
            LetterDelivery.objects.filter(pk=delivery.pk).update(sent=sent, failed=failed)


def _run_work(fn, args, name):
    if not provider_configured():
        fn(*args)
        return
    connections.close_all()
    try:
        fn(*args)
    except Exception:
        logger.exception('The %s worker failed', name)
    finally:
        connections.close_all()


def _batch(ids):
    for pk in ids:
        try:
            _deliver_one(pk)
        except Exception:
            logger.exception('Could not deliver the letter for piece %s', pk)
        close_old_connections()


def trigger_letters(piece_ids):
    ids = list(dict.fromkeys(int(pk) for pk in (piece_ids or []) if pk))
    if not ids:
        return

    def launch():
        if not provider_configured():
            _batch(ids)
            return
        thread = threading.Thread(target=_run_work, args=(_batch, (ids,), 'letter-batch'), daemon=True)
        thread.start()

    transaction.on_commit(launch)
