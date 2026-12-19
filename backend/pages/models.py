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
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.subject} <{self.email}>'
