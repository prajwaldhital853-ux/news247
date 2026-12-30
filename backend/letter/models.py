from django.db import models


class Subscriber(models.Model):
    """Letter signup (section 6). No account, no password: an address plus the
    granular subject ticks (6.4). Confirmed by one click in the first letter (6.7).
    The letter language is the reader's own pick (18.2); English is the default."""

    LANG_CHOICES = [
        ('en', 'English'), ('ne', 'नेपाली'), ('hi', 'हिन्दी'), ('zh', '中文'),
        ('es', 'Español'), ('fr', 'Français'), ('ru', 'Русский'),
    ]

    email = models.EmailField(unique=True)
    subjects = models.JSONField(default=list)
    lang = models.CharField(max_length=8, choices=LANG_CHOICES, default='en')
    confirmed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=['-created_at'], name='sub_created_idx'),
            models.Index(fields=['confirmed', '-created_at'], name='sub_conf_created_idx'),
        ]

    def __str__(self):
        return self.email


class SubscriberLog(models.Model):
    """The central subscriber record (18.2): every signup, confirmation, language
    change and unsubscribe is kept, including for addresses that have left."""

    EVENT_CHOICES = [
        ('subscribe', 'Subscribed'), ('confirm', 'Confirmed'),
        ('unsubscribe', 'Unsubscribed'), ('update', 'Preferences changed'),
    ]

    email = models.EmailField()
    event = models.CharField(max_length=16, choices=EVENT_CHOICES)
    detail = models.CharField(max_length=200, blank=True, default='')
    at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['-at'], name='sub_log_at_idx')]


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


class LetterRecipient(models.Model):
    """One recipient row per piece per address (6.10). The piece's one email is
    claimed before the batch starts, marked sent only after the provider accepts
    it, and skipped on any later pass or resume. A recipient whose picked letter
    language has no approved translation waits as held until the desk decides
    (18.2): send the English original, or skip this language group."""

    STATUS_CHOICES = [
        ('queued', 'Queued'), ('sent', 'Sent'), ('failed', 'Failed'),
        ('held', 'Held, no approved translation'), ('skipped', 'Skipped by the desk'),
    ]

    delivery = models.ForeignKey(LetterDelivery, on_delete=models.CASCADE, related_name='recipients')
    piece = models.ForeignKey('stories.Piece', on_delete=models.CASCADE, related_name='letter_recipients')
    subscriber = models.ForeignKey(Subscriber, on_delete=models.SET_NULL, null=True, blank=True)
    email = models.EmailField()
    lang = models.CharField(max_length=8, default='en')
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='queued')
    sent_at = models.DateTimeField(null=True, blank=True)
    error = models.CharField(max_length=200, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['piece', 'email'], name='letter_one_per_piece_email'),
        ]
        indexes = [
            models.Index(fields=['delivery', 'status'], name='letter_recip_status_idx'),
        ]
