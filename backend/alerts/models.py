from django.db import models


def default_kinds():
    return ['breaking', 'lead_opinion']


class AlertSetting(models.Model):
    """Alerts are switchable from the desk (7.6): how many a day and who gets
    them - breaking only, or breaking plus the lead opinion."""

    max_per_day = models.PositiveSmallIntegerField(default=3)
    kinds = models.JSONField(default=default_kinds)

    def __str__(self):
        return f'Alerts: {self.max_per_day}/day, {", ".join(self.kinds)}'


class QueuedAlert(models.Model):
    """An alert the desk has written and parked (7.6). The row is the record that it
    was queued; the transport that pushes it to devices reads the same queue."""

    title = models.CharField(max_length=200)
    body = models.CharField(max_length=400, blank=True)
    url = models.CharField(max_length=300, blank=True)
    kind = models.CharField(max_length=20, default='breaking')
    sent = models.BooleanField(default=False)
    actor = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.kind}: {self.title}'
