import logging
from concurrent.futures import ThreadPoolExecutor

from django.utils import timezone
from rest_framework import permissions
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from stories.models import Piece
from desk.clean import clean_body

from .models import PieceTranslation
from .service import (
    SUPPORTED_LANGS,
    generate_translation,
    source_hash_of,
    target_langs,
)

logger = logging.getLogger(__name__)


@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def translate_piece(request, slug):
    """Readers are only ever served a translation an editor has published (or a
    human-written edition). Nothing is translated at read time, so a reader's click
    never spends an API call."""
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

    row = piece.auto_texts.filter(lang=lang, status='published').first()
    if row is None or not row.title:
        return Response({'lang': lang, 'translated': False})
    return Response({
        'lang': lang, 'title': row.title, 'dek': row.dek, 'body': row.body,
        'translated': True, 'published': True, 'edited': row.edited,
    })


def _desk_guard(request, piece_id):
    from desk.views import can_touch, may_publish, role_of

    if not request.user.is_authenticated:
        return None, None, Response({'detail': 'Sign in to the desk first.'}, status=401)
    role = role_of(request.user)
    piece = Piece.objects.filter(pk=piece_id, deleted_at__isnull=True).first()
    if piece is None:
        return None, None, Response({'detail': 'Not found.'}, status=404)
    if not may_publish(role) or not can_touch(role, piece.kind):
        return None, None, Response({'detail': 'Only a publishing editor can manage translations on this piece.'}, status=403)
    return role, piece, None


def _row_dict(row, cur_hash):
    stale = bool(row.needs_review or (row.source_hash and row.source_hash != cur_hash))
    return {
        'lang': row.lang,
        'generated': True,
        'status': row.status,
        'title': row.title,
        'dek': row.dek,
        'body': row.body,
        'needs_review': stale,
        'edited': row.edited,
        'error': row.error or '',
        'approved_at': row.approved_at.isoformat() if row.approved_at else None,
        'published_at': row.published_at.isoformat() if row.published_at else None,
        'updated_at': row.updated_at.isoformat() if row.updated_at else None,
    }


def _pack_rows(piece):
    cur_hash = source_hash_of(piece)
    by_lang = {r.lang: r for r in piece.auto_texts.all()}
    rows = []
    for code in target_langs(piece):
        row = by_lang.get(code)
        if row is None:
            rows.append({
                'lang': code, 'generated': False, 'status': 'none',
                'title': '', 'dek': '', 'body': '', 'needs_review': False,
                'edited': False, 'error': '',
                'approved_at': None, 'published_at': None, 'updated_at': None,
            })
        else:
            rows.append(_row_dict(row, cur_hash))
    return {
        'source_lang': (piece.lang or 'en').lower(),
        'piece_published': piece.published,
        'rows': rows,
    }


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def desk_translations(request, piece_id):
    _, piece, err = _desk_guard(request, piece_id)
    if err is not None:
        return err
    return Response(_pack_rows(piece))


@api_view(['POST'])
@permission_classes([permissions.IsAuthenticated])
def desk_translations_generate(request, piece_id):
    """Editor pressed translate: translate the chosen target languages once and store
    them as AI translated, ready for review. Nothing goes live from this call."""
    _, piece, err = _desk_guard(request, piece_id)
    if err is not None:
        return err
    allowed = target_langs(piece)
    requested = request.data.get('langs') or allowed
    if not isinstance(requested, list):
        return Response({'detail': 'langs must be a list.'}, status=400)
    langs = []
    for code in requested:
        code = str(code).strip().lower()
        if code not in SUPPORTED_LANGS:
            return Response({'detail': f'Unsupported language: {code}.'}, status=400)
        if code in allowed and code not in langs:
            langs.append(code)
    force = bool(request.data.get('force'))
    if not langs:
        return Response(_pack_rows(piece))

    failures = {}

    def _one(code):
        try:
            generate_translation(piece, code, force=force)
        except Exception as exc:
            failures[code] = str(exc)[:200]

    with ThreadPoolExecutor(max_workers=min(5, len(langs))) as pool:
        list(pool.map(_one, langs))

    pack = _pack_rows(piece)
    pack['errors'] = failures
    return Response(pack)


@api_view(['PATCH'])
@permission_classes([permissions.IsAuthenticated])
def desk_translation_detail(request, piece_id, lang):
    _, piece, err = _desk_guard(request, piece_id)
    if err is not None:
        return err
    lang = (lang or '').strip().lower()
    if lang not in SUPPORTED_LANGS:
        return Response({'detail': 'Unsupported language.'}, status=400)
    if lang == (piece.lang or 'en').lower():
        return Response({'detail': 'Edit the original article to change its source language text.'}, status=400)

    row = PieceTranslation.objects.filter(piece=piece, lang=lang).first()
    if row is None:
        return Response({'detail': 'No translation row for that language yet.'}, status=404)

    cur_hash = source_hash_of(piece)
    next_status = request.data.get('status')
    if next_status is not None and next_status not in PieceTranslation.STATUS_KEYS:
        return Response({'detail': 'Status must be pending, ai_translated, under_review, approved or published.'}, status=400)

    text_touched = any(k in request.data for k in ('title', 'dek', 'body'))
    if text_touched and row.status == 'pending' and not row.title:
        return Response({'detail': 'Generate or write the translation before saving it.'}, status=400)
    if text_touched:
        for k in ('title', 'dek', 'body'):
            if k in request.data:
                val = request.data[k]
                if not isinstance(val, str):
                    return Response({'detail': f'{k} must be text.'}, status=400)
                setattr(row, k, clean_body(val) if k == 'body' else val)
        if not row.title.strip() or ((piece.body or '').strip() and not row.body.strip()):
            return Response({'detail': 'A translation needs a headline and body text.'}, status=400)
        row.edited = True
        row.needs_review = False
        row.source_hash = cur_hash
        row.error = ''
        if next_status is None and row.status in ('pending', 'ai_translated'):
            row.status = 'under_review'

    now = timezone.now()
    if next_status is not None:
        row.status = next_status
        if next_status in ('approved', 'published'):
            if row.approved_by_id is None:
                row.approved_by = request.user
                row.approved_at = now
            elif next_status == 'approved':
                row.approved_by = request.user
                row.approved_at = now
        if next_status == 'published':
            row.published_at = now
            row.needs_review = False
            row.source_hash = cur_hash

    row.save()
    return Response(_row_dict(row, cur_hash))
