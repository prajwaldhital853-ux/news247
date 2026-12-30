import base64
import json
import logging
import os
from datetime import datetime, time
from zoneinfo import ZoneInfo

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import (
    Encoding, NoEncryption, PrivateFormat, PublicFormat,
)
from django.conf import settings
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils import timezone
from pywebpush import WebPushException, webpush

from stories.models import HomeSlot, Piece, Section

from .models import AlertSetting, PushSubscription, QueuedAlert, default_kinds

logger = logging.getLogger(__name__)

LOCAL_TZ = ZoneInfo('Asia/Kathmandu')
MAX_PUSH_PER_DAY = 3


def contact_claim():
    raw = os.environ.get('PUSH_CONTACT_EMAIL', '').strip()
    if raw:
        return raw if raw.startswith('mailto:') else f'mailto:{raw}'
    sender = settings.DEFAULT_FROM_EMAIL
    addr = sender.split('<')[-1].rstrip('>') if '<' in sender else sender
    return f'mailto:{addr}'


def alert_settings():
    obj = AlertSetting.objects.order_by('pk').first()
    if obj is None:
        obj = AlertSetting.objects.create()
    return obj


def ensure_vapid(setting=None):
    env_pub = os.environ.get('VAPID_PUBLIC_KEY', '').strip()
    env_priv = os.environ.get('VAPID_PRIVATE_KEY', '').strip()
    if env_pub and env_priv:
        return env_pub, env_priv
    setting = setting or alert_settings()
    if setting.vapid_public and setting.vapid_private:
        return setting.vapid_public, setting.vapid_private
    key = ec.generate_private_key(ec.SECP256R1())
    pub = base64.urlsafe_b64encode(
        key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    ).rstrip(b'=').decode('ascii')
    priv = key.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption()).decode('ascii')
    setting.vapid_public = pub
    setting.vapid_private = priv
    setting.save(update_fields=['vapid_public', 'vapid_private'])
    return pub, priv


def send_one(sub, payload, priv_pem):
    try:
        webpush(
            subscription_info={
                'endpoint': sub.endpoint,
                'keys': {'p256dh': sub.p256dh, 'auth': sub.auth},
            },
            data=json.dumps(payload),
            vapid_private_key=priv_pem,
            vapid_claims={'sub': contact_claim()},
            timeout=8,
        )
        return True
    except WebPushException as exc:
        code = exc.response.status_code if exc.response is not None else None
        if code in (404, 410):
            sub.active = False
            sub.save(update_fields=['active', 'updated_at'])
        else:
            logger.warning('push failed (%s): %s', code, exc)
    except Exception as exc:
        logger.warning('push error: %s', exc)
    return False


def dispatch_alert(alert):
    setting = alert_settings()
    _, priv_pem = ensure_vapid(setting)
    subs = list(PushSubscription.objects.filter(active=True)[:5000])
    sent = 0
    for sub in subs:
        kinds = sub.kinds if sub.kinds is not None else default_kinds()
        if alert.kind in kinds and send_one(sub, {
            'title': alert.title,
            'body': alert.body,
            'url': alert.url or '/',
            'tag': f'news247-{alert.kind}',
        }, priv_pem):
            sent += 1
    alert.sent = True
    alert.sent_to = sent
    alert.save(update_fields=['sent', 'sent_to'])
    return sent


def normalize_kinds(raw):
    """The desk mode is a binary choice (7.6): breaking only, or breaking plus lead opinion."""
    return ['breaking', 'lead_opinion'] if isinstance(raw, list) and 'lead_opinion' in raw else ['breaking']


SEC_FLAGS_CACHE = 'stories:section_flags:v1'


def bust_section_flags_cache():
    cache.delete(SEC_FLAGS_CACHE)


def _section_flags():
    flags = cache.get(SEC_FLAGS_CACHE)
    if flags is None:
        flags = [
            (r.key, r.group, r.label.lower(), r.ads_on, r.alerts_on, r.auto_translate)
            for r in Section.objects.all()
        ]
        cache.set(SEC_FLAGS_CACHE, flags, 30)
    return flags


def section_switch(piece, field):
    """Read a section feature switch (8.7) for the section or beat this piece sits in."""
    idx = {'ads_on': 3, 'alerts_on': 4, 'auto_translate': 5}[field]
    want_key = f"{'sub' if piece.kind == Piece.KIND_NEWS else 'osub'}:{piece.section}".lower() if piece.section else ''
    beat_key = f'cat:{piece.subject}'.lower() if piece.subject else ''
    sec_label = piece.section.lower() if piece.section else ''
    for key, group, label, *_rest in _section_flags():
        val = _rest[idx - 3]
        if not val:
            if want_key and key.lower() == want_key:
                return False
            if beat_key and key.lower() == beat_key:
                return False
            if sec_label and group in ('sub', 'osub') and label == sec_label:
                return False
    return True


def piece_ads_enabled(piece):
    if piece.no_ads:
        return False
    return section_switch(piece, 'ads_on')


def piece_alerts_enabled(piece):
    if piece.no_push:
        return False
    return section_switch(piece, 'alerts_on')


def piece_auto_translate_enabled(piece):
    if not piece.translate_on_publish:
        return False
    return section_switch(piece, 'auto_translate')


def is_lead_opinion(piece):
    """The day's lead opinion is the piece leading the front page's opinion line
    (or pinned into the lead band), not every opinion column (7.2)."""
    if piece.kind != Piece.KIND_ARTICLE:
        return False
    from stories.views import front_lead
    qs = Piece.objects.filter(kind=Piece.KIND_ARTICLE, published=True, deleted_at__isnull=True)
    lead = front_lead(qs)
    if lead is not None and lead.pk == piece.pk:
        return True
    # A desk pin into the lead band or the top beat slot also names the lead.
    return HomeSlot.objects.filter(band__in=('lead', 'top'), piece_id=piece.pk).exists()


def trigger_piece_push(piece_ids):
    if not piece_ids:
        return
    setting = alert_settings()
    kinds = setting.kinds if setting.kinds is not None else default_kinds()
    max_day = min(MAX_PUSH_PER_DAY, max(1, int(setting.max_per_day or MAX_PUSH_PER_DAY)))
    today_start = datetime.combine(timezone.now().astimezone(LOCAL_TZ).date(), time.min, tzinfo=LOCAL_TZ)
    base_url = (os.environ.get('SITE_URL') or os.environ.get('SITE_BASE_URL') or settings.SITE_URL).rstrip('/')
    pieces = Piece.objects.filter(pk__in=piece_ids, published=True, deleted_at__isnull=True)
    for piece in pieces:
        tags = [str(t).strip().lower() for t in (piece.tags or [])]
        if 'breaking' in tags:
            kind = 'breaking'
        elif is_lead_opinion(piece):
            kind = 'lead_opinion'
        else:
            kind = None
        if not kind or kind not in kinds or not piece_alerts_enabled(piece):
            continue
        url = f"{base_url}/{'news' if piece.kind == Piece.KIND_NEWS else 'article'}/{piece.slug}"
        try:
            with transaction.atomic():
                AlertSetting.objects.select_for_update().filter(pk=setting.pk).first()
                used = QueuedAlert.objects.filter(created_at__gte=today_start, sent=True).count()
                if used >= max_day:
                    continue
                alert = QueuedAlert.objects.create(
                    title=piece.title[:200],
                    body=(piece.dek or '')[:400],
                    url=url,
                    kind=kind,
                    actor='publish',
                    piece=piece,
                )
        except IntegrityError:
            # Another worker already queued this piece's one automatic alert.
            continue
        dispatch_alert(alert)
