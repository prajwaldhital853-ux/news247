import html
import json
import logging
import os
import re
import threading
from concurrent.futures import ThreadPoolExecutor

import requests
from django.db import close_old_connections
from django.utils import timezone

from stories.models import Piece

from .models import PieceTranslation

logger = logging.getLogger(__name__)

from django.conf import settings as django_settings

# The seven editions ship on by default; adding Arabic, Indonesian, German,
# Portuguese or Japanese later is a setting row, never a schema rewrite (5.4).
SUPPORTED_LANGS = tuple(getattr(
    django_settings, 'EDITION_LANGUAGES', ('en', 'ne', 'hi', 'zh', 'es', 'ru', 'fr'),
))
LANG_NAMES = {
    'en': 'English',
    'ne': 'Nepali',
    'hi': 'Hindi',
    'zh': 'Simplified Chinese',
    'es': 'Spanish',
    'ru': 'Russian',
    'fr': 'French',
    'ar': 'Arabic',
    'id': 'Indonesian',
    'de': 'German',
    'pt': 'Portuguese',
    'ja': 'Japanese',
}
TAG_SPLIT = re.compile(r'(<[^>]+>)')
TAG_ONLY = re.compile(r'<[^>]+>')


def source_hash_of(piece):
    import hashlib
    raw = '\n'.join([
        (piece.lang or 'en').lower(),
        piece.title or '',
        piece.dek or '',
        piece.body or '',
    ])
    return hashlib.md5(raw.encode('utf-8')).hexdigest()


def target_langs(piece):
    src = (piece.lang or 'en').lower()
    return [code for code in SUPPORTED_LANGS if code != src]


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


def _gtx_html(body, lang):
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


def _gemini_article(title, dek, body, target, source):
    key = os.environ.get('GEMINI_API_KEY', '').strip()
    model = os.environ.get('GEMINI_MODEL', '').strip() or 'gemini-2.5-flash-lite'
    target_name = LANG_NAMES.get(target, target)
    source_name = LANG_NAMES.get(source, source) if source in LANG_NAMES else (source or 'the original language')
    instruction = (
        f'You are a careful news and opinion translator for News247. Translate the article JSON from '
        f'{source_name} into {target_name}. Keep the meaning, tone, proper names and numbers faithful; '
        f'do not summarize, omit paragraphs or add commentary. In "body", preserve every HTML tag and '
        f'attribute unchanged and translate only the text between tags. Return only valid JSON with '
        f'the string keys "title", "dek" and "body".'
    )
    resp = requests.post(
        f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
        headers={'x-goog-api-key': key, 'Content-Type': 'application/json'},
        json={
            'systemInstruction': {'parts': [{'text': instruction}]},
            'contents': [{
                'role': 'user',
                'parts': [{'text': json.dumps({'title': title, 'dek': dek or '', 'body': body or ''}, ensure_ascii=False)}],
            }],
            'generationConfig': {'temperature': 0.2, 'responseMimeType': 'application/json'},
        },
        timeout=90,
    )
    resp.raise_for_status()
    data = resp.json()
    parts = data['candidates'][0]['content']['parts']
    raw = ''.join(p.get('text', '') for p in parts).strip()
    if raw.startswith('```'):
        raw = re.sub(r'^```(?:json)?\s*|\s*```$', '', raw).strip()
    out = json.loads(raw)
    t_out = str(out.get('title') or '').strip()
    b_out = str(out.get('body') or '').strip()
    if not t_out or (body.strip() and not b_out):
        raise ValueError('Translation service returned an incomplete article')
    return t_out, str(out.get('dek') or '').strip(), b_out


def _gcloud_article(title, dek, body, target, source):
    key = os.environ.get('GOOGLE_TRANSLATE_API_KEY', '').strip()
    payload = {'q': [title or '', dek or '', body or ''], 'target': target, 'format': 'html'}
    if source in SUPPORTED_LANGS:
        payload['source'] = source
    resp = requests.post(
        'https://translation.googleapis.com/language/translate/v2',
        params={'key': key},
        json=payload,
        timeout=45,
    )
    resp.raise_for_status()
    rows = resp.json()['data']['translations']
    t_out = (rows[0].get('translatedText') or '').strip()
    d_out = html.unescape(rows[1].get('translatedText') or '').strip() if len(rows) > 1 else ''
    b_out = rows[2].get('translatedText') or '' if len(rows) > 2 else ''
    if not t_out or (body.strip() and not b_out):
        raise ValueError('Translation API returned an incomplete article')
    return html.unescape(t_out), d_out, b_out


def translate_article(title, dek, body, target, source):
    if os.environ.get('GEMINI_API_KEY', '').strip():
        return _gemini_article(title, dek, body, target, source)
    if os.environ.get('GOOGLE_TRANSLATE_API_KEY', '').strip():
        return _gcloud_article(title, dek, body, target, source)
    return (
        _gtx_translate(title, target),
        _gtx_translate(dek, target) if (dek or '').strip() else '',
        _gtx_html(body or '', target),
    )


def generate_translation(piece, lang, force=False):
    lang = (lang or '').strip().lower()
    if lang not in SUPPORTED_LANGS:
        raise ValueError('Unsupported language.')
    if lang == (piece.lang or 'en').lower():
        raise ValueError('The piece is already written in that language.')
    row, _ = PieceTranslation.objects.get_or_create(
        piece=piece, lang=lang, defaults={'source_hash': ''},
    )
    cur_hash = source_hash_of(piece)
    has_text = bool(row.title and (row.body or not (piece.body or '').strip()))
    if not force and row.status == 'published' and not row.needs_review and row.source_hash == cur_hash and has_text:
        return row

    prev_status = row.status
    row.status = 'pending'
    row.error = ''
    row.save(update_fields=['status', 'error', 'updated_at'])
    try:
        title, dek, body = translate_article(piece.title, piece.dek or '', piece.body or '', lang, (piece.lang or 'en').lower())
    except Exception as exc:
        logger.warning('translation generation failed for %s -> %s: %s', piece.slug, lang, exc)
        row.status = prev_status
        row.needs_review = True
        row.error = str(exc)[:240] or 'Translation failed. Try again.'
        row.save(update_fields=['status', 'needs_review', 'error', 'updated_at'])
        raise

    row.title = title
    row.dek = dek
    row.body = body
    row.source_hash = cur_hash
    row.status = 'ai_translated'
    row.needs_review = False
    row.edited = False
    row.error = ''
    row.save()
    return row


def mark_source_updated(piece):
    cur_hash = source_hash_of(piece)
    piece.auto_texts.exclude(source_hash=cur_hash).update(needs_review=True)


def auto_generate_piece(piece):
    """Publish trigger: pre-approved clean translations go live at once; any missing
    or stale target language is translated once and saved for the editor to review."""
    from alerts.push import piece_auto_translate_enabled
    if not piece_auto_translate_enabled(piece):
        return
    cur_hash = source_hash_of(piece)
    for row in piece.auto_texts.filter(status='approved', needs_review=False):
        if row.source_hash == cur_hash and row.title:
            row.status = 'published'
            row.published_at = timezone.now()
            row.save(update_fields=['status', 'published_at', 'updated_at'])

    todo = []
    for lang in target_langs(piece):
        row = piece.auto_texts.filter(lang=lang).first()
        if row is not None and not row.needs_review and row.source_hash == cur_hash and row.title:
            if row.status in ('ai_translated', 'under_review', 'approved', 'published'):
                continue
        todo.append(lang)

    if todo:
        def _one(code):
            try:
                generate_translation(piece, code, force=False)
            except Exception:
                pass
        with ThreadPoolExecutor(max_workers=min(5, len(todo))) as pool:
            list(pool.map(_one, todo))


def run_auto_translations(piece_ids):
    close_old_connections()
    try:
        for piece in Piece.objects.filter(pk__in=list(piece_ids), published=True, deleted_at__isnull=True):
            try:
                auto_generate_piece(piece)
            except Exception as exc:
                logger.warning('auto translation skipped for %s: %s', piece.slug, exc)
    finally:
        close_old_connections()


def schedule_auto_translations(piece_ids):
    ids = list(piece_ids or [])
    if not ids:
        return
    threading.Thread(target=run_auto_translations, args=(ids,), daemon=True).start()
