from django.db import models

from stories.models import Piece


class PieceTranslation(models.Model):
    piece = models.ForeignKey(Piece, on_delete=models.CASCADE, related_name='auto_texts')
    lang = models.CharField(max_length=8)
    title = models.TextField(blank=True)
    dek = models.TextField(blank=True)
    body = models.TextField(blank=True)
    source_hash = models.CharField(max_length=32)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['piece', 'lang'], name='piece_translation_lang_uniq'),
        ]

    def __str__(self):
        return f'{self.piece.slug} [{self.lang}]'
