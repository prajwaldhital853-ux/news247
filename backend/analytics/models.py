from django.db import models

from stories.models import Piece


class Hit(models.Model):
    """One read of one piece (14). The counter on the piece answers how many; this
    table answers from where, on what, and when — which is what a report needs."""

    piece = models.ForeignKey(Piece, on_delete=models.CASCADE, related_name='hits')
    at = models.DateTimeField(auto_now_add=True, db_index=True)
    # Google, Facebook, Direct — the address the reader came off, named.
    source = models.CharField(max_length=60, default='Direct')
    device = models.CharField(max_length=10, default='desktop')
    referrer = models.CharField(max_length=300, blank=True, default='')

    class Meta:
        ordering = ['-at']
        indexes = [models.Index(fields=['piece', '-at'], name='hit_piece_at_idx')]

    def __str__(self):
        return f'{self.source} / {self.device} / piece {self.piece_id}'
