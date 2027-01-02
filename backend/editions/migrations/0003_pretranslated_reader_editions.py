import hashlib
import json
from pathlib import Path

from django.db import migrations
from django.utils import timezone


def seed_translations(apps, schema_editor):
    Piece = apps.get_model('stories', 'Piece')
    PieceTranslation = apps.get_model('editions', 'PieceTranslation')
    data_file = Path(__file__).resolve().parent.parent / 'data' / 'pretranslated.json'
    entries = json.loads(data_file.read_text(encoding='utf-8'))
    now = timezone.now()
    for entry in entries.values():
        piece = Piece.objects.filter(
            slug=entry['slug'], published=True, deleted_at__isnull=True,
        ).first()
        if piece is None:
            continue
        if (piece.lang or 'en').lower() != entry['src_lang']:
            continue
        if (piece.title or '') != entry['src_title']:
            continue
        if hashlib.md5((piece.body or '').encode('utf-8')).hexdigest() != entry['src_body_md5']:
            continue
        existing = PieceTranslation.objects.filter(piece_id=piece.pk, lang=entry['target']).first()
        if existing is not None and existing.edited:
            continue
        raw = '\n'.join([
            (piece.lang or 'en').lower(),
            piece.title or '',
            piece.dek or '',
            piece.body or '',
        ])
        PieceTranslation.objects.update_or_create(
            piece_id=piece.pk,
            lang=entry['target'],
            defaults={
                'title': entry['title'],
                'dek': entry['dek'],
                'body': entry['body'],
                'source_hash': hashlib.md5(raw.encode('utf-8')).hexdigest(),
                'status': 'approved',
                'needs_review': False,
                'error': '',
                'approved_at': now,
                'published_at': now,
            },
        )


class Migration(migrations.Migration):
    dependencies = [
        ('editions', '0002_translation_review_status'),
        ('stories', '0022_reader_audit_fixes'),
    ]

    operations = [
        migrations.RunPython(seed_translations, migrations.RunPython.noop),
    ]
