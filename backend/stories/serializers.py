from rest_framework import serializers

from .models import Piece


class PieceSerializer(serializers.ModelSerializer):
    when = serializers.SerializerMethodField()
    date_iso = serializers.SerializerMethodField()

    class Meta:
        model = Piece
        fields = [
            'kind', 'slug', 'label', 'subject', 'section', 'tags', 'sponsored',
            'title', 'dek', 'title_ne', 'dek_ne', 'author', 'mins', 'views',
            'img', 'alt', 'credit', 'when', 'date_iso',
        ]

    def get_when(self, obj):
        if not obj.published_at:
            return ''
        # The prototype's data carries zero-padded days ('08 Dec 2026'); %-d is
        # glibc-only and raises on Windows, so keep the padded %d.
        return obj.published_at.strftime('%d %b %Y')

    def get_date_iso(self, obj):
        return obj.published_at.date().isoformat() if obj.published_at else ''


class PieceDetailSerializer(PieceSerializer):
    class Meta(PieceSerializer.Meta):
        fields = PieceSerializer.Meta.fields + ['body']
