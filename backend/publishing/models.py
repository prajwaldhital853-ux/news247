from django.db import models

from stories.models import Piece


class Version(models.Model):
    """Edit history and undo (9.2): every version is kept with what changed, when
    and by whom. Restoring an earlier version does not delete the newer one."""

    piece = models.ForeignKey(Piece, on_delete=models.CASCADE, related_name='versions')
    actor = models.CharField(max_length=80, blank=True)
    at = models.DateTimeField(auto_now_add=True)
    snapshot = models.JSONField()

    class Meta:
        ordering = ['-at']
        indexes = [models.Index(fields=['piece', '-at'], name='version_piece_at_idx')]

    def __str__(self):
        return f'v{self.pk} of {self.piece.slug}'


class Note(models.Model):
    """An internal note on a piece — what the desk said to itself (5). A reader
    never sees one."""

    piece = models.ForeignKey(Piece, on_delete=models.CASCADE, related_name='notes')
    actor = models.CharField(max_length=80, blank=True)
    body = models.TextField()
    at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-at']

    def __str__(self):
        return f'note on {self.piece.slug} by {self.actor}'


class EditLock(models.Model):
    """One hand on the piece at a time (1.1). The lock names the seat at the desk and
    carries the moment it was last touched, so an abandoned tab ages out instead of
    holding a piece hostage — and the desk can always take over (1.1)."""

    piece = models.OneToOneField(Piece, on_delete=models.CASCADE, related_name='edit_lock')
    actor = models.CharField(max_length=80)
    at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'{self.actor} on {self.piece.slug}'
