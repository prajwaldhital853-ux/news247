from django.utils import timezone
from rest_framework import serializers

from .models import Piece


class PieceSerializer(serializers.ModelSerializer):
    when = serializers.SerializerMethodField()
    time = serializers.SerializerMethodField()
    date_iso = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()
    ads_enabled = serializers.SerializerMethodField()
    texts = serializers.SerializerMethodField()

    class Meta:
        model = Piece
        fields = [
            'kind', 'slug', 'label', 'subject', 'section', 'tags', 'sponsored',
            'title', 'dek', 'title_card', 'title_ne', 'dek_ne', 'kicker', 'author', 'author_photo',
            'place', 'lang', 'translation_of', 'mins', 'mins_locked', 'views',
            'img', 'alt', 'credit', 'clickable', 'font_family', 'font_size',
            'headline_size', 'headline_weight', 'body_size',
            'ads_every', 'no_ads', 'ads_enabled', 'expires_at',
            'correction', 'correction_at', 'in_letter', 'no_push', 'translate_on_publish',
            'writer_signoff', 'writer_signoff_at',
            'featured', 'trending', 'archived', 'deleted_at', 'submitted_at',
            'when', 'time', 'date_iso', 'status', 'texts',
        ]

    def get_texts(self, obj):
        rows = getattr(obj, '_prefetched_objects_cache', {}).get('auto_texts')
        if rows is None:
            rows = list(obj.auto_texts.filter(status__in=('approved', 'published'), needs_review=False).exclude(title=''))
        from editions.service import source_hash_of
        sync = getattr(obj, 'translation_sync', True)
        cur_hash = source_hash_of(obj) if sync and 'body' in obj.__dict__ else None
        out = {}
        for r in rows:
            if r.status not in ('approved', 'published') or r.needs_review or not r.title:
                continue
            if sync and cur_hash is not None and r.source_hash and r.source_hash != cur_hash:
                continue
            out[r.lang] = {'title': r.title, 'dek': r.dek or ''}
        return out

    def get_ads_enabled(self, obj):
        from alerts.push import piece_ads_enabled
        return piece_ads_enabled(obj)

    def get_when(self, obj):
        if not obj.published_at:
            return ''
        # The prototype's data carries zero-padded days ('08 Dec 2026'); %-d is
        # glibc-only and raises on Windows, so keep the padded %d.
        return timezone.localtime(obj.published_at).strftime('%d %b %Y')

    def get_time(self, obj):
        if not obj.published_at:
            return ''
        return timezone.localtime(obj.published_at).strftime('%H:%M')

    def get_date_iso(self, obj):
        return timezone.localtime(obj.published_at).date().isoformat() if obj.published_at else ''

    def get_status(self, obj):
        return piece_status(obj)


def piece_status(piece):
    """One word for where the piece stands, read everywhere a row is listed (2)."""
    if piece.deleted_at:
        return 'trash'
    if piece.archived:
        return 'archived'
    if piece.published:
        return 'published'
    if piece.published_at:
        return 'scheduled'
    if piece.submitted_at:
        return 'pending'
    return 'draft'


def pair_rows(piece):
    """The other halves of this piece's language pair: its original and its
    translations, one hop each way and never the piece itself (1.1)."""
    seen = {}
    if piece.translation_of_id:
        seen[piece.translation_of_id] = piece.translation_of
    for row in piece.translations.all():
        seen[row.pk] = row
    return [
        {'id': row.pk, 'lang': row.lang, 'slug': row.slug, 'kind': row.kind, 'title': row.title}
        for row in seen.values()
    ]


class PieceDetailSerializer(PieceSerializer):
    pair = serializers.SerializerMethodField()

    class Meta(PieceSerializer.Meta):
        fields = PieceSerializer.Meta.fields + ['body', 'pair']

    def get_pair(self, obj):
        return pair_rows(obj)
