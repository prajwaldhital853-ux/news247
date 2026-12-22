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
