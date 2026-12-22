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
from django.core.cache import cache
from django.utils import timezone
from pywebpush import WebPushException, webpush

from stories.models import Piece

from .models import AlertSetting, PushSubscription, QueuedAlert, default_kinds

logger = logging.getLogger(__name__)

CONTACT = os.environ.get('PUSH_CONTACT_EMAIL', 'mailto:desk@news-24.today')


def alert_settings():
    obj = AlertSetting.objects.first()
    if obj is None:
        obj = AlertSetting.objects.create()
    return obj


def ensure_vapid(setting=None):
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
            vapid_claims={'sub': CONTACT},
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
        kinds = sub.kinds or default_kinds()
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


def trigger_piece_push(piece_ids):
    if not piece_ids:
        return
    setting = alert_settings()
    kinds = setting.kinds or default_kinds()
    tz = ZoneInfo('Asia/Kathmandu')
    today_start = datetime.combine(timezone.now().astimezone(tz).date(), time.min, tzinfo=tz)
    base_url = os.environ.get('SITE_BASE_URL', 'https://www.news-24.today').rstrip('/')
    pieces = Piece.objects.filter(pk__in=piece_ids, published=True, deleted_at__isnull=True)
    for piece in pieces:
        if 'breaking' in (piece.tags or []):
            kind = 'breaking'
        elif piece.kind == Piece.KIND_ARTICLE:
            kind = 'lead_opinion'
        else:
            kind = None
        if not kind or kind not in kinds:
            continue
        used = QueuedAlert.objects.filter(actor='publish', created_at__gte=today_start).count()
        if used >= (setting.max_per_day or 3):
            continue
        if not cache.add(f'push:piece:{piece.pk}', 1, 86400):
            continue
        url = f"{base_url}/{'news' if piece.kind == Piece.KIND_NEWS else 'article'}/{piece.slug}"
        alert = QueuedAlert.objects.create(
            title=piece.title[:200],
            body=(piece.dek or '')[:400],
            url=url,
            kind=kind,
            actor='publish',
        )
        dispatch_alert(alert)
