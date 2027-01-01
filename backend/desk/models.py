from django.conf import settings
from django.db import models


class Seat(models.Model):
    """A staff seat (8.1). The ladder is owner, editor, reporter, contributor and the
    ad manager; the two line editors of the first desk keep their words so the seats
    already on file keep working (5)."""

    ROLE_CHOICES = [
        ('owner', 'Owner'),
        ('superadmin', 'Administrator (Super Admin)'),
        ('editor', 'Editor'),
        ('reporter', 'Reporter / author'),
        ('contributor', 'Contributor'),
        ('admanager', 'Ad manager'),
        ('opinion', 'Opinion editor'),
        ('news', 'News editor'),
    ]
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='seat')
    role = models.CharField(max_length=12, choices=ROLE_CHOICES)

    def __str__(self):
        return f'{self.user.username} ({self.role})'


class AuditLog(models.Model):
    """Every publish, unpublish and seat change is logged with who did it and
    when (8.10)."""

    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    action = models.CharField(max_length=40)
    target = models.CharField(max_length=200)
    at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.action} {self.target}'


class Notice(models.Model):
    """One line on the desk's notification bell (5). The key ties the line to the row it
    watches, so a piece opened on its own screen clears here too and the same wait is
    never filed twice. Read is per seat: an editor looking at a letter is not the same
    as the owner having read it."""

    KIND_CHOICES = [
        ('review', 'Waiting on an editor'),
        ('scheduled', 'On the clock'),
        ('inbox', 'A reader letter'),
        ('alerts', 'Alert on the bench'),
    ]
    kind = models.CharField(max_length=12, choices=KIND_CHOICES)
    key = models.CharField(max_length=40, unique=True)
    text = models.CharField(max_length=200)
    route = models.CharField(max_length=20)
    at = models.DateTimeField()
    read_by = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name='seen_notices')

    class Meta:
        ordering = ['-at']
        indexes = [models.Index(fields=['-at'], name='notice_at_idx')]

    def __str__(self):
        return f'{self.kind}: {self.text}'
