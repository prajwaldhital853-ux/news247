from django.db import models


class AdSlot(models.Model):
    """Three positions only (10.1): under the lead, inside a piece, side column.
    Each has three states (10.2): our banner, an AdSense unit, or closed."""

    POSITION_CHOICES = [
        ('under_lead', 'Under the lead'),
        ('in_piece', 'Inside a piece'),
        ('side', 'Side column'),
        ('side_list', 'Side column, list pages'),
        ('in_river', 'Native unit in the river'),
    ]
    STATE_CHOICES = [
        ('banner', 'Our own banner'),
        ('adsense', 'AdSense unit'),
        ('closed', 'Closed'),
    ]

    slot = models.PositiveSmallIntegerField(unique=True)
    position = models.CharField(max_length=12, choices=POSITION_CHOICES)
    state = models.CharField(max_length=8, choices=STATE_CHOICES, default='banner')
    brand = models.CharField(max_length=60, blank=True)
    head = models.CharField(max_length=200, blank=True)
    sub = models.CharField(max_length=300, blank=True)
    cta = models.CharField(max_length=60, blank=True)
    fine = models.CharField(max_length=200, blank=True)
    ad_note = models.CharField(max_length=300, blank=True)
    img = models.CharField(max_length=300, blank=True)
    url = models.CharField(max_length=300, blank=True, default='')
    adsense_code = models.TextField(blank=True)
    alt_text = models.CharField(max_length=200, blank=True)

    def __str__(self):
        return f'Slot {self.slot} ({self.position}, {self.state})'
