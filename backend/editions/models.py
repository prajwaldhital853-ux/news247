from django.conf import settings
from django.db import models

from stories.models import Piece


class PieceTranslation(models.Model):
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('ai_translated', 'AI translated'),
        ('under_review', 'Under review'),
        ('approved', 'Approved'),
        ('published', 'Published'),
    ]
    STATUS_KEYS = tuple(key for key, _ in STATUS_CHOICES)

    piece = models.ForeignKey(Piece, on_delete=models.CASCADE, related_name='auto_texts')
    lang = models.CharField(max_length=8)
    title = models.TextField(blank=True)
    dek = models.TextField(blank=True)
    body = models.TextField(blank=True)
    source_hash = models.CharField(max_length=32)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending', db_index=True)
    needs_review = models.BooleanField(default=False)
    edited = models.BooleanField(default=False)
    error = models.CharField(max_length=250, blank=True, default='')
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True,
        on_delete=models.SET_NULL, related_name='approved_translations',
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    published_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['piece', 'lang'], name='piece_translation_lang_uniq'),
        ]

    def __str__(self):
        return f'{self.piece.slug} [{self.lang}] {self.status}'
