from django.db import models


class SocialPost(models.Model):
    """One automatic social post per piece per channel (18.3). Its existence is the
    exactly-once claim, like the letter's delivery row: a republished piece never
    posts twice. Status is shown on the CMS panel and website publication never
    waits on this row."""

    STATUS_CHOICES = [
        ('queued', 'Queued'), ('sent', 'Sent'), ('failed', 'Failed'),
    ]

    piece = models.ForeignKey(
        'stories.Piece', on_delete=models.CASCADE, related_name='social_posts',
    )
    channel = models.CharField(max_length=16, default='facebook')
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='queued')
    caption = models.TextField(blank=True, default='')
    post_id = models.CharField(max_length=60, blank=True, default='')
    url = models.CharField(max_length=300, blank=True, default='')
    error = models.CharField(max_length=200, blank=True, default='')
    sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['piece', 'channel'], name='social_once_per_piece_channel'),
        ]
        indexes = [models.Index(fields=['-created_at'], name='social_post_created_idx')]

    def __str__(self):
        return f'{self.channel} {self.status}: {self.piece_id}'
