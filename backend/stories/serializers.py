from django.utils import timezone
from rest_framework import serializers

from .models import Piece


class PieceSerializer(serializers.ModelSerializer):
    when = serializers.SerializerMethodField()
    date_iso = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()

    class Meta:
        model = Piece
        fields = [
            'kind', 'slug', 'label', 'subject', 'section', 'tags', 'sponsored',
            'title', 'dek', 'title_card', 'title_ne', 'dek_ne', 'kicker', 'author',
            'place', 'lang', 'translation_of', 'mins', 'mins_locked', 'views',
            'img', 'alt', 'credit', 'clickable', 'font_family', 'font_size', 'ads_every', 'no_ads', 'expires_at',
            'featured', 'trending', 'archived', 'deleted_at', 'submitted_at',
            'when', 'date_iso', 'status',
        ]

    def get_when(self, obj):
        if not obj.published_at:
            return ''
        # The prototype's data carries zero-padded days ('08 Dec 2026'); %-d is
        # glibc-only and raises on Windows, so keep the padded %d.
        return timezone.localtime(obj.published_at).strftime('%d %b %Y')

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
