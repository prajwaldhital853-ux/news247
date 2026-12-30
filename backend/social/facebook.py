"""Facebook Page publishing over the Graph API (18.3). Credentials live in the
Render environment: FB_PAGE_ID and a long-lived FB_PAGE_ACCESS_TOKEN. A missing
credential records a failed row with the reason on the CMS panel; the website
publication itself never waits on or depends on this call."""
import logging
import os

import requests
from django.utils import timezone

from .models import SocialPost

logger = logging.getLogger(__name__)
GRAPH = 'https://graph.facebook.com'
TIMEOUT = 15


def fb_config():
    page = os.environ.get('FB_PAGE_ID', '').strip()
    token = os.environ.get('FB_PAGE_ACCESS_TOKEN', '').strip()
    version = os.environ.get('FB_GRAPH_VERSION', 'v21.0').strip() or 'v21.0'
    return page, token, version


def fb_configured():
    page, token, _ = fb_config()
    return bool(page and token)


def link_for(piece):
    from seo.views import piece_path, site_base
    return site_base() + piece_path(piece)


def default_caption(piece, link):
    parts = [piece.title or '', (piece.dek or '').strip(), link]
    return '\n\n'.join(p for p in parts if p)


def _record(piece, status, error='', post_id='', url='', caption=''):
    row, _created = SocialPost.objects.get_or_create(
        piece=piece, channel='facebook', defaults={},
    )
    if caption:
        row.caption = caption[:5000]
    row.status = status
    row.error = error[:200]
    row.post_id = post_id or ''
    row.url = url or ''
    if status == 'sent':
        row.sent_at = timezone.now()
    row.save(update_fields=['caption', 'status', 'error', 'post_id', 'url', 'sent_at', 'updated_at'])
    return row


def post_piece(piece):
    """Post one piece to the Facebook Page and record the outcome. The photo post
    carries the headline, the short description, the featured image and the link;
    without an image the feed endpoint carries the link preview instead."""
    link = link_for(piece)
    caption = (piece.fb_caption or '').strip() or default_caption(piece, link)
    if not fb_configured():
        return _record(piece, 'failed', 'Facebook is not configured: set FB_PAGE_ID and FB_PAGE_ACCESS_TOKEN.', caption=caption)
    page, token, version = fb_config()
    img = (piece.img or '').strip()
    try:
        if img.startswith(('http://', 'https://')):
            resp = requests.post(
                f'{GRAPH}/{version}/{page}/photos',
                data={'url': img, 'caption': caption[:5000], 'access_token': token},
                timeout=TIMEOUT,
            )
        else:
            resp = requests.post(
                f'{GRAPH}/{version}/{page}/feed',
                data={'link': link, 'message': caption[:5000], 'access_token': token},
                timeout=TIMEOUT,
            )
        try:
            body = resp.json()
        except ValueError:
            body = {}
        post_id = body.get('post_id') or body.get('id') or ''
        if resp.status_code == 200 and post_id:
            return _record(piece, 'sent', post_id=post_id,
                           url=f'https://www.facebook.com/{post_id.replace("_", "/posts/")}',
                           caption=caption)
        return _record(piece, 'failed', f'Facebook refused the post ({resp.status_code}).', caption=caption)
    except Exception as exc:
        logger.warning('facebook post failed for %s: %s', piece.slug, exc)
        return _record(piece, 'failed', f'Facebook unreachable: {exc}'[:200], caption=caption)
