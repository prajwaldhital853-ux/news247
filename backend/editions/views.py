import hashlib
import html
import logging
import re
from concurrent.futures import ThreadPoolExecutor

import requests
from django.db import IntegrityError
from rest_framework import permissions
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from stories.models import Piece

from .models import PieceTranslation

logger = logging.getLogger(__name__)

SUPPORTED_LANGS = ('en', 'ne', 'hi', 'zh', 'es', 'fr')
TAG_SPLIT = re.compile(r'(<[^>]+>)')
TAG_ONLY = re.compile(r'<[^>]+>')


def _gtx_translate(text, lang):
    target = 'zh-CN' if lang == 'zh' else lang
    resp = requests.get(
        'https://translate.googleapis.com/translate_a/single',
        params={'client': 'gtx', 'sl': 'auto', 'tl': target, 'dt': 't', 'q': text},
        timeout=12,
    )
    resp.raise_for_status()
    data = resp.json()
    if not isinstance(data, list) or not data or not isinstance(data[0], list):
        raise ValueError('Unexpected translation payload')
    return ''.join(seg[0] for seg in data[0] if isinstance(seg, list) and seg and seg[0])


def _translate_html_body(body, lang):
    is_html = bool(TAG_ONLY.search(body))
    if not is_html:
        return _gtx_translate(body, lang) if body.strip() else body
    parts = TAG_SPLIT.split(body)
    texts = []
    seen = {}
    for idx, part in enumerate(parts):
        if part.startswith('<') or not part.strip():
            continue
        key = html.unescape(part)
        texts.append((idx, key))
        seen[key] = None
    unique = list(seen.keys())
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(lambda t: _gtx_translate(t, lang), unique))
    translated_map = dict(zip(unique, results))
    for idx, key in texts:
        parts[idx] = html.escape(translated_map[key], quote=False)
    return ''.join(parts)


@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def translate_piece(request, slug):
    lang = (request.GET.get('lang') or '').strip().lower()
    if lang not in SUPPORTED_LANGS:
        return Response({'detail': 'Unsupported language.', 'translated': False}, status=400)
    piece = Piece.objects.filter(slug=slug, published=True, deleted_at__isnull=True).first()
    if piece is None:
        return Response({'detail': 'Not found.', 'translated': False}, status=404)

    source_lang = (piece.lang or 'en').lower()
    if lang == source_lang:
        return Response({
            'lang': lang, 'title': piece.title, 'dek': piece.dek, 'body': piece.body,
            'translated': False,
        })

    human = piece.translations.filter(lang=lang, published=True, deleted_at__isnull=True).first()
    if human is None and piece.translation_of_id and piece.translation_of.lang == lang:
        cand = piece.translation_of
        if cand.published and cand.deleted_at is None:
            human = cand
    if human is not None:
        return Response({
            'lang': lang, 'title': human.title, 'dek': human.dek, 'body': human.body,
            'translated': False, 'human': True, 'slug': human.slug,
        })

    source_hash = hashlib.md5(
        (piece.title + '\n' + (piece.dek or '') + '\n' + (piece.body or '')).encode('utf-8')
    ).hexdigest()
    cached = PieceTranslation.objects.filter(piece=piece, lang=lang, source_hash=source_hash).first()
    if cached is not None:
        return Response({
            'lang': lang, 'title': cached.title, 'dek': cached.dek, 'body': cached.body,
            'translated': True, 'cached': True,
        })

    try:
        with ThreadPoolExecutor(max_workers=3) as pool:
            f_title = pool.submit(_gtx_translate, piece.title, lang)
            f_dek = pool.submit(_gtx_translate, piece.dek, lang) if (piece.dek or '').strip() else None
            f_body = pool.submit(_translate_html_body, piece.body or '', lang)
            title = f_title.result()
            dek = f_dek.result() if f_dek is not None else ''
            body = f_body.result()
    except Exception as exc:
        logger.warning('translation failed for %s -> %s: %s', slug, lang, exc)
        return Response({
            'detail': 'Translation service is unavailable right now. Showing the original text.',
            'translated': False,
        }, status=502)

    try:
        row, _ = PieceTranslation.objects.update_or_create(
            piece=piece, lang=lang,
            defaults={'title': title, 'dek': dek, 'body': body, 'source_hash': source_hash},
        )
    except IntegrityError:
        row = PieceTranslation.objects.filter(piece=piece, lang=lang).first()

    return Response({
        'lang': lang, 'title': title, 'dek': dek, 'body': body,
        'translated': True, 'cached': False,
    })
