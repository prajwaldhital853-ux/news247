"""The desk's notification bell (5). The live tables are the notices: a piece waiting on
an editor, a piece on the clock, a reader's letter still open, an alert parked for
sending. They fold into rows here the first time the bell is read, so the tray carries
the backlog as well as what came in since, and a wait that has been answered drops off
the tray again. Read is per seat: what one editor has looked at stays unread for the
next."""
from django.core.cache import cache
from django.utils import timezone

from alerts.models import QueuedAlert
from pages.models import ContactMessage
from stories.models import Piece

from .models import Notice

SYNC_KEY = 'desk:sync_notices'

# Kinds a seat can answer on a screen it holds the door to (PERMS on the desk).
ROLE_KINDS = {
    'owner': None,
    'editor': None,
    'news': ('review', 'scheduled', 'inbox'),
    'opinion': ('review', 'scheduled', 'inbox', 'alerts'),
    'reporter': ('inbox',),
    'contributor': ('inbox',),
    'admanager': (),
}


def _seat_role(user):
    if user.is_superuser:
        return 'owner'
    seat = getattr(user, 'seat', None)
    return seat.role if seat else None


def sync_notices():
    """Fold the live tables into the tray and sweep the rows that no longer wait.

    Throttled to once every 15 seconds per process and written in three batched
    statements (delete gone, create missing, update changed) instead of a SELECT and
    a write per key on every bell poll."""
    if not cache.add(SYNC_KEY, 1, 15):
        return
    live = {}

    def add(key, kind, text, route, at):
        live[key] = (kind, text[:200], route, at)

    review_cols = ('pk', 'title', 'submitted_at')
    review_qs = Piece.objects.filter(
        deleted_at__isnull=True, archived=False, published=False,
        published_at__isnull=True, submitted_at__isnull=False,
    ).only(*review_cols)
    for p in review_qs:
        add(f'review:{p.pk}', 'review', f'{p.title} is filed for review.', 'library', p.submitted_at)
    sched_cols = ('pk', 'title', 'published_at')
    for p in Piece.objects.filter(deleted_at__isnull=True, published=False, published_at__isnull=False, archived=False).only(*sched_cols):
        # The notice is filed now; the text carries when the piece goes out.
        due = p.published_at.strftime('%d %b %H:%M') if p.published_at else ''
        add(f'scheduled:{p.pk}', 'scheduled', f'{p.title} is on the clock for {due}.', 'scheduled', None)
    for m in ContactMessage.objects.filter(handled=False).only('pk', 'name', 'subject', 'created_at').iterator(chunk_size=500):
        subject = m.subject or 'no subject'
        add(f'inbox:{m.pk}', 'inbox', f'{m.name}: {subject}', 'inbox', m.created_at)
    for a in QueuedAlert.objects.filter(sent=False).only('pk', 'title', 'created_at').iterator(chunk_size=500):
        add(f'alert:{a.pk}', 'alerts', f'Alert on the bench: {a.title}', 'alerts', a.created_at)

    keys = list(live)
    now = timezone.now()
    existing = {n.key: n for n in Notice.objects.filter(key__in=keys)}
    Notice.objects.exclude(key__in=keys).delete() if keys else Notice.objects.all().delete()

    to_create = []
    to_update = []
    refiled = []
    for key, (kind, text, route, at) in live.items():
        row = existing.get(key)
        if row is None:
            to_create.append(Notice(kind=kind, key=key, text=text, route=route, at=at or now))
        elif row.text != text or row.route != route or (kind == 'review' and at and row.at != at):
            row.text = text
            row.route = route
            if kind == 'review' and at and row.at != at:
                row.at = at
                refiled.append(row.pk)
            to_update.append(row)
    if to_create:
        Notice.objects.bulk_create(to_create, batch_size=500, ignore_conflicts=True)
    if to_update:
        Notice.objects.bulk_update(to_update, ['text', 'route', 'at'], batch_size=500)
    if refiled:
        # A piece filed again is new work for every editor, even one who read the last filing.
        through = Notice.read_by.through
        rels = [f for f in through._meta.fields if f.many_to_one]
        src = next(f.name for f in rels if f.related_model is Notice)
        through.objects.filter(**{f'{src}_id__in': refiled}).delete()


def tray(user):
    """What the bell and the drawer badges both read (5). The list is the unread rows
    alone, and the per-screen counts come off the same pass, so opening the tray and
    painting the drawer cannot disagree about what is waiting."""
    sync_notices()
    kinds = ROLE_KINDS.get(_seat_role(user), ('inbox',))
    qs = Notice.objects.exclude(read_by=user)
    if kinds is not None:
        qs = qs.filter(kind__in=kinds) if kinds else qs.none()
    rows = list(qs.order_by('-at', '-pk')[:60])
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
    through = Notice.read_by.through
    rels = [f for f in through._meta.fields if f.many_to_one]
    src = next(f.name for f in rels if f.related_model is Notice)
    dst = next(f.name for f in rels if f.related_model is user.__class__)
    links = [
        through(**{f'{src}_id': pk, f'{dst}_id': user.pk})
        for pk in qs.values_list('pk', flat=True)[:5000]
    ]
    if links:
        through.objects.bulk_create(links, batch_size=1000, ignore_conflicts=True)
