from django.db import models


def default_kinds():
    return ['breaking', 'lead_opinion']


class AlertSetting(models.Model):
    """Alerts are switchable from the desk (7.6): how many a day and who gets
    them - breaking only, or breaking plus the lead opinion."""

    max_per_day = models.PositiveSmallIntegerField(default=3)
    kinds = models.JSONField(default=default_kinds)
    vapid_public = models.CharField(max_length=200, blank=True, default='')
    vapid_private = models.TextField(blank=True, default='')

    def __str__(self):
        return f'Alerts: {self.max_per_day}/day, {", ".join(self.kinds)}'


class QueuedAlert(models.Model):
    """An alert the desk has written and sent (7.6)."""

    title = models.CharField(max_length=200)
    body = models.CharField(max_length=400, blank=True)
    url = models.CharField(max_length=300, blank=True)
    kind = models.CharField(max_length=20, default='breaking')
    sent = models.BooleanField(default=False)
    sent_to = models.PositiveIntegerField(default=0)
    actor = models.CharField(max_length=80, blank=True)
    piece = models.ForeignKey('stories.Piece', null=True, blank=True,
                              on_delete=models.SET_NULL, related_name='push_alerts')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            # One automatic push per piece ever, across every worker and restart (7.2).
            models.UniqueConstraint(fields=['piece'], condition=models.Q(actor='publish'),
                                    name='alerts_one_auto_per_piece'),
        ]

    def __str__(self):
        return f'{self.kind}: {self.title}'


class PushSubscription(models.Model):
    endpoint = models.URLField(max_length=600, unique=True)
    p256dh = models.CharField(max_length=250)
    auth = models.CharField(max_length=120)
    kinds = models.JSONField(default=default_kinds)
    active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return self.endpoint[:80]
