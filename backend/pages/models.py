from django.db import models


class ContactMessage(models.Model):
    """Mail from the contact and complaints page (13.8); a rightsholder writes
    here and is answered quickly (13.4)."""

    name = models.CharField(max_length=120)
    email = models.EmailField()
    subject = models.CharField(max_length=200)
    message = models.TextField()
    # The desk closes a letter once it is answered; a closed letter stays on file.
    handled = models.BooleanField(default=False)
    handled_at = models.DateTimeField(null=True, blank=True)
    # Structured writer pitch fields (9.7); blank on ordinary contact letters.
    kind = models.CharField(max_length=20, blank=True, default='')
    argument = models.TextField(blank=True, default='')
    evidence = models.TextField(blank=True, default='')
    bio = models.CharField(max_length=400, blank=True, default='')
    original_signoff = models.BooleanField(default=False)
    # The writer's approval of the final text before a guest piece publishes.
    writer_final_signoff = models.BooleanField(default=False)
    writer_signoff_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=['handled', '-created_at'], name='msg_handled_created_idx'),
            models.Index(fields=['-created_at'], name='msg_created_idx'),
        ]

    def __str__(self):
        return f'{self.subject} <{self.email}>'
