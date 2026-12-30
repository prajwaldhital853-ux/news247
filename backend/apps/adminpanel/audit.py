"""The log of every action a staff member took, and why (8.10).

The log is this console's own table and it is append-only: the desk and the console
both write through `journal.record()` and read it here, and nothing in either
direction deletes or edits a row. What this module adds is the shape a person needs
when the desk asks "who took that headline off the floor in March": the actions
grouped into the families this platform keeps, the accounts that produced them, and
one sentence per row saying who, when, what and the reason that was typed with it.

`family_of()` is a table rather than a dozen `if` statements because the action
names are already written by a dozen other modules, and a log screen that only knows
about the ones it was written the day of would quietly drop next month's verbs into
a bucket nobody filters by.
"""

from django.core.cache import cache
from django.db.models import Count, Q

from .models import AuditLog

# id, label, the action names or prefixes that belong to it. First match wins, which
# is why the seats come before the pieces: `create_staff` and `create` are two
# different acts, and a screen that files them together cannot be filtered apart.
# Every verb here is one a door in this platform really writes; a family for an act
# the desk has no button for would only put a chip on the screen that answers nothing.
FAMILIES = (
    ('exports', 'Data exports', ('export',)),
    ('seats', 'Seats and access', ('seat_', 'grant_staff', 'revoke_staff', 'create_staff', 'update_staff',
                                   'delete_user', 'reset_staff', 'staff_password', 'staff_recovery',
                                   'admin_login')),
    ('sections', 'Sections', ('section_',)),
    ('home', 'Front page', ('home_',)),
    ('topics', 'Topics and bylines', ('tag_', 'columnist_', 'menu_')),
    ('ads', 'Advert slots', ('ad_slot',)),
    ('alerts', 'Breaking alerts', ('alert_',)),
    ('readers', 'Readers and the inbox', ('reader_', 'message_')),
    ('publishing', 'Publishing decisions', ('publish', 'unpublish', 'approve', 'submit', 'revert', 'restore',
                                           'trash', 'purge', 'bulk_', 'feature', 'unfeature', 'writer_signoff')),
    ('pieces', 'Pieces and their text', ('create', 'edit', 'note', 'unlock')),
)
FAMILY_LABELS = {key: label for key, label, _prefixes in FAMILIES}
# The families this desk promises to keep a record of, so the screen can say which of
# them have never been used rather than leaving a seat to guess from an empty filter
# list. Each one is a door that exists today: a zero here means nobody has pressed it.
CONTRACT_FAMILIES = tuple(key for key, _label, _prefixes in FAMILIES)


def family_of(action):
    name = str(action or '')
    for key, _label, prefixes in FAMILIES:
        if any(name == prefix or name.startswith(prefix) for prefix in prefixes):
            return key
    return 'other'


def line(item):
    return {
        'id': item.pk,
        'actor': item.actor.username if item.actor else None,
        # An entry with no actor was written by the platform itself, an auto-hide,
        # a seeded import, a cron. Naming it `system` is the difference between a
        # gap in the log and a gap the seat can read.
        'by': item.actor.username if item.actor else 'the platform itself',
        'action': item.action,
        'family': family_of(item.action),
        'target': item.target,
        'detail': item.detail,
        'created_at': item.created_at,
    }


def _action_names():
    names = cache.get('audit:action_names:v1')
    if names is None:
        names = [item['action'] for item in AuditLog.objects.values('action').distinct()]
        cache.set('audit:action_names:v1', names, 60)
    return names


def family_actions(family):
    return [name for name in _action_names() if family_of(name) == family]


def queryset(actor='', family='', action='', q='', since=None, until=None):
    rows = AuditLog.objects.select_related('actor').only(
        'id', 'actor__username', 'action', 'target', 'detail', 'created_at')
    if actor:
        rows = rows.filter(actor__username__iexact=actor)
    if action:
        rows = rows.filter(action=action)
    if family:
        rows = rows.filter(action__in=family_actions(family))
    if q:
        rows = rows.filter(Q(target__icontains=q) | Q(detail__icontains=q))
    if since:
        rows = rows.filter(created_at__gte=since)
    if until:
        rows = rows.filter(created_at__lte=until)
    return rows


def actions(limit=200):
    """Every verb the log has ever seen, most used first, the filter list."""
    return list(AuditLog.objects.values('action').annotate(n=Count('pk')).order_by('-n')[:limit])


def families():
    """Counts per family, including the families the log has never carried.

    A seat answering "can you prove every coin approval is logged" needs to see the
    zero as plainly as the two hundred, so an untouched family is a row here instead
    of a filter option that silently offers nothing.
    """
    counted = {}
    for item in AuditLog.objects.values('action').annotate(n=Count('pk')):
        key = family_of(item['action'])
        counted[key] = counted.get(key, 0) + item['n']
    out = [{
        'id': key,
        'label': FAMILY_LABELS.get(key, 'Other'),
        'n': counted.pop(key, 0),
        'contract': key in CONTRACT_FAMILIES,
    } for key, _label, _prefixes in FAMILIES]
    for key, n in counted.items():
        out.append({'id': key, 'label': FAMILY_LABELS.get(key, 'Something else'), 'n': n,
                    'contract': key in CONTRACT_FAMILIES})
    return sorted(out, key=lambda item: -item['n'])


def actors(limit=50):
    return [
        {'actor': item['actor__username'], 'n': item['n']}
        for item in AuditLog.objects.exclude(actor__isnull=True).values('actor__username').annotate(
            n=Count('pk'),
        ).order_by('-n')[:limit]
    ]


def summary(rows=None):
    """The one line above the screen: how much there is, who wrote it, how recent."""
    rows = AuditLog.objects if rows is None else rows
    newest = rows.order_by('-created_at').first()
    people = rows.exclude(actor__isnull=True).values('actor').distinct().count()
    return {
        'entries': rows.count(),
        'people': people,
        'system': rows.filter(actor__isnull=True).count(),
        'newest': newest.created_at if newest else None,
    }
