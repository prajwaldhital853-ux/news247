import html

from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .delivery import (
    CONFIRM_MAX_AGE, _shell, _unpack, subscriber_for_confirm, trigger_confirm,
)
from .models import Subscriber, SubscriberLog

LANG_CODES = tuple(code for code, _ in Subscriber.LANG_CHOICES)


def _clean_subjects(raw):
    if not isinstance(raw, list):
        return []
    out = []
    for item in raw:
        if not isinstance(item, str):
            continue
        mark = item.strip()[:60]
        if mark and mark not in out:
            out.append(mark)
    return out[:50]


@api_view(['POST'])
def subscribe(request):
    """Subject ticks before the address is accepted (6.4). The tick is matched
    against the granular subject mark on the piece (6.3), never the reader door.
    An already-confirmed address updates its ticks without being sent back to
    the confirmation screen; an unconfirmed one gets a fresh confirm note (at
    most once a minute per address)."""
    email = str(request.data.get('email') or '').strip().lower()
    if not email or len(email) > 254:
        return Response({'detail': 'A valid email address is required.'}, status=400)
    try:
        validate_email(email)
    except ValidationError:
        return Response({'detail': 'A valid email address is required.'}, status=400)
    lang = str(request.data.get('lang') or 'en').strip().lower()
    if lang not in LANG_CODES:
        return Response({'detail': 'Pick a language the letter is published in.'}, status=400)
    picked = _clean_subjects(request.data.get('subjects'))
    if not picked:
        return Response({'detail': 'Choose at least one subject.'}, status=400)
    sub, created = Subscriber.objects.update_or_create(
        email=email,
        defaults={'subjects': picked, 'lang': lang},
    )
    cache.delete('desk:reader_subjects:v1')
    SubscriberLog.objects.create(
        email=email,
        event='subscribe' if created else 'update',
        detail=f'lang {lang}; subjects: {", ".join(picked)}'[:200],
    )
    confirm_sent = False
    if not sub.confirmed and cache.add(f'letter:confirm_sent:{sub.pk}', 1, 60):
        trigger_confirm(sub.pk)
        confirm_sent = True
    return Response({
        'ok': True,
        'email': sub.email,
        'subjects': sub.subjects,
        'lang': sub.lang,
        'confirmed': sub.confirmed,
        'confirmSent': confirm_sent,
    })


def _page(title, inner, status=200):
    from django.conf import settings

    home = html.escape(settings.SITE_URL.rstrip('/') + '/', quote=True)
    body = f"""
<tr><td style="padding:28px 24px;">
<h1 style="margin:0 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#0d0d0f;">{html.escape(title)}</h1>
<div style="font-size:15px;line-height:1.65;color:#22222a;">{inner}</div>
<p style="margin:22px 0 0 0;"><a href="{home}" style="color:#c8102e;font-weight:bold;text-decoration:none;">Back to News247</a></p>
</td></tr>"""
    page = (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<meta name="robots" content="noindex">'
        f'<title>{html.escape(title)} - News247</title></head>'
        f'<body style="margin:0;background:#f7f7f5;font-family:Arial,Helvetica,sans-serif;">'
        f'{_shell(body)}</body></html>'
    )
    return HttpResponse(page, status=status, content_type='text/html; charset=utf-8')


def confirm_sub(request):
    if request.method != 'GET':
        return _page('Open the link from your inbox', '<p>This link confirms a subscription when opened from your email.</p>', status=405)
    token = request.GET.get('token') or ''
    sub = subscriber_for_confirm(token)
    if sub is None:
        found = _unpack(token, confirm=True)
        if found is not None and not Subscriber.objects.filter(pk=found[0]).exists():
            return _page('Subscription removed', '<p>This address is no longer on the list. You can sign up again on News247 with the subjects you want.</p>')
        days = CONFIRM_MAX_AGE // 86400
        return _page(
            'This link cannot confirm the address',
            f'<p>The confirmation link is invalid or older than {days} days. Submit your address in the letter box on News247 to get a fresh link.</p>',
            status=400,
        )
    if not sub.confirmed:
        sub.confirmed = True
        sub.save(update_fields=['confirmed'])
        cache.delete('desk:reader_subjects:v1')
        SubscriberLog.objects.create(email=sub.email, event='confirm', detail=f'lang {sub.lang}')
    marks = ', '.join(html.escape(s) for s in (sub.subjects or []))
    return _page(
        'Your subscription is confirmed',
        f'<p><strong>{html.escape(sub.email)}</strong> now gets new pieces as they publish under: <strong>{marks}</strong>.</p>'
        '<p>You can change subjects any time from the letter box on the site using this same address, or unsubscribe from any letter with one click.</p>',
    )


@csrf_exempt
def unsubscribe(request):
    """One click from a letter, no sign-in (6.7). Mail clients also POST here
    for List-Unsubscribe one-click; both verbs remove the row once and stay
    friendly on a repeat click."""
    if request.method not in ('GET', 'POST'):
        return _page('Unsubscribe', '<p>Open this address from a letter to unsubscribe.</p>', status=405)
    token = request.GET.get('token') or request.POST.get('token') or ''
    found = _unpack(token)
    if found is None:
        return _page('This unsubscribe link is not valid', '<p>The link could not be read. Write to the desk and we will take the address off by hand.</p>', status=400)
    pk, email = found
    row = Subscriber.objects.filter(pk=pk, email=email).first()
    if row is not None:
        row.delete()
    SubscriberLog.objects.create(
        email=email,
        event='unsubscribe',
        detail=f'lang {row.lang}' if row else 'address was already off the list',
    )
    cache.delete('desk:reader_subjects:v1')
    return _page(
        'You are unsubscribed',
        f'<p><strong>{html.escape(email)}</strong> has been taken off the News247 letter list and will get no more letters.</p>'
        '<p>Changed your mind? Sign up again on the site and pick your subjects.</p>',
    )
