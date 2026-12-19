from django.contrib.auth.models import User
from django.db import models


class Seat(models.Model):
    """A staff seat (8.1). Three roles only; the super admin may create as many
    seats as they wish (8.5)."""

    ROLE_CHOICES = [
        ('owner', 'Owner / super admin'),
        ('opinion', 'Opinion editor'),
        ('news', 'News editor'),
    ]
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='seat')
    role = models.CharField(max_length=10, choices=ROLE_CHOICES)

    def __str__(self):
        return f'{self.user.username} ({self.role})'


class AuditLog(models.Model):
    """Every publish, unpublish and seat change is logged with who did it and
    when (8.10)."""

    actor = models.ForeignKey(User, on_delete=models.SET_NULL, null=True)
    action = models.CharField(max_length=40)
    target = models.CharField(max_length=200)
    at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.action} {self.target}'
