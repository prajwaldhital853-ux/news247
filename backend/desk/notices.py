"""The desk's notification bell (5). The live tables are the notices: a piece waiting on
an editor, a piece on the clock, a reader's letter still open, an alert parked for
sending. They fold into rows here the first time the bell is read, so the tray carries
the backlog as well as what came in since, and a wait that has been answered drops off
the tray again. Read is per seat: what one editor has looked at stays unread for the
next."""
from django.utils import timezone

from alerts.models import QueuedAlert
from pages.models import ContactMessage
from stories.models import Piece
from stories.serializers import piece_status

from .models import Notice


def sync_notices():
    """Fold the live tables into the tray and sweep the rows that no longer wait."""
    live = {}

    def add(key, kind, text, route, at):
        live[key] = (kind, text[:200], route, at)

    for p in Piece.objects.filter(deleted_at__isnull=True, submitted_at__isnull=False):
        status = piece_status(p)
        if status == 'pending':
            add(f'review:{p.pk}', 'review', f'{p.title} is filed for review.', 'dashboard', p.submitted_at)
        elif status == 'scheduled':
            # The notice is filed now; the text carries when the piece goes out.
            due = p.published_at.strftime('%d %b %H:%M') if p.published_at else ''
            add(f'scheduled:{p.pk}', 'scheduled', f'{p.title} is on the clock for {due}.', 'scheduled', None)
    for m in ContactMessage.objects.filter(handled=False):
        subject = m.subject or 'no subject'
        add(f'inbox:{m.pk}', 'inbox', f'{m.name}: {subject}', 'inbox', m.created_at)
    for a in QueuedAlert.objects.filter(sent=False):
        add(f'alert:{a.pk}', 'alerts', f'Alert on the bench: {a.title}', 'alerts', a.created_at)

    Notice.objects.exclude(key__in=list(live)).delete()
    for key, (kind, text, route, at) in live.items():
        row = Notice.objects.filter(key=key).first()
        if row is None:
            Notice.objects.create(
                kind=kind, key=key, text=text, route=route, at=at or timezone.now())
        elif row.text != text:
            row.text = text
            row.save(update_fields=['text'])


def tray(user):
    """What the bell and the drawer badges both read (5). The list is the unread rows
    alone, and the per-screen counts come off the same pass, so opening the tray and
    painting the drawer cannot disagree about what is waiting."""
    sync_notices()
    rows = list(Notice.objects.exclude(read_by=user)[:60])
    routes = {}
    for r in rows:
        routes[r.route] = routes.get(r.route, 0) + 1
    items = [
        {'id': r.pk, 'kind': r.kind, 'text': r.text, 'route': r.route, 'at': r.at.isoformat()}
        for r in rows
    ]
    return {'unread': len(items), 'items': items, 'routes': routes}


def mark(user, data):
    """One notice, one screen, or the whole tray (5)."""
    qs = Notice.objects.all()
    if data.get('all'):
        pass
    elif data.get('id'):
        qs = qs.filter(pk=data['id'])
    elif data.get('route'):
        qs = qs.filter(route=data['route'])
    else:
        return
    for row in qs:
        row.read_by.add(user)
