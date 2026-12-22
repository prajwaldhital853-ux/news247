from django.db import models


class Subscriber(models.Model):
    """Letter signup (section 6). No account, no password: an address plus the
    granular subject ticks (6.4). Confirmed by one click in the first letter (6.7)."""

    email = models.EmailField(unique=True)
    subjects = models.JSONField(default=list)
    confirmed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=['-created_at'], name='sub_created_idx'),
            models.Index(fields=['confirmed', '-created_at'], name='sub_conf_created_idx'),
        ]

    def __str__(self):
        return self.email


class LetterDelivery(models.Model):
    """One row per piece that went to the letter. Its existence is the
    exactly-once claim: a piece that unpublishes and publishes again, or comes
    back through a version revert, never writes to the same inboxes twice."""

    piece = models.OneToOneField(
        'stories.Piece', null=True, blank=True, on_delete=models.SET_NULL,
        related_name='letter_delivery',
    )
    title = models.CharField(max_length=250, default='')
    subject = models.CharField(max_length=40, blank=True, default='')
    matched = models.PositiveIntegerField(default=0)
    sent = models.PositiveIntegerField(default=0)
    failed = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=['-created_at'], name='letter_deliv_created_idx'),
        ]
