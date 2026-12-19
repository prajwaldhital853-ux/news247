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

    def __str__(self):
        return f'v{self.pk} of {self.piece.slug}'
