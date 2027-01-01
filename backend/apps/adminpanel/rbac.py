"""Role-based access control for the desk console.

Owner sits above every other seat and holds every key. Administrator (Super Admin)
runs accounts, permissions and site upkeep, with no publishing or featuring. An
editor works every desk but the ad board and the roster; a reporter or a news editor
writes and publishes news, a contributor files opinion, an opinion editor also owns
the sections and the audience desks, and the ad manager holds the ad board alone.

The catalogue is data, not code: it mirrors the desk's own screen table, so the
drawer renders its toggles from `/api/admin/permissions/` and a new screen later
asks for one more key here instead of a new branch in a component.
"""

from functools import wraps

from rest_framework.response import Response

from .models import StaffAccount
from .tokens import ADMIN_COOKIE, read_admin_token

OWNER = StaffAccount.Role.OWNER
SUPERADMIN = StaffAccount.Role.SUPERADMIN
EDITOR = StaffAccount.Role.EDITOR
REPORTER = StaffAccount.Role.REPORTER
CONTRIBUTOR = StaffAccount.Role.CONTRIBUTOR
ADMANAGER = StaffAccount.Role.ADMANAGER
OPINION = StaffAccount.Role.OPINION
NEWS = StaffAccount.Role.NEWS

ROLE_LABELS = {
    OWNER: 'Owner',
    SUPERADMIN: 'Administrator (Super Admin)',
    EDITOR: 'Editor',
    REPORTER: 'Reporter / author',
    CONTRIBUTOR: 'Contributor',
    ADMANAGER: 'Ad manager',
    OPINION: 'Opinion editor',
    NEWS: 'News editor',
}

GROUPS = (
    ('dashboard', 'Dashboard'),
    ('news', 'News desk'),
    ('sections', 'Sections'),
    ('site', 'Site'),
    ('mail', 'Mail'),
    ('ads', 'Advertising'),
    ('audience', 'Audience'),
    ('admin', 'Administration'),
)

# key, label, group, roles holding it by default. One row per desk screen, and
# the role list is the desk's own per-seat screen table read as data.
CATALOG = (
    ('dashboard', 'Dashboard', 'dashboard', (OWNER, SUPERADMIN, EDITOR, ADMANAGER)),
    ('today', 'Today', 'news', (OWNER, EDITOR, REPORTER, CONTRIBUTOR, OPINION, NEWS)),
    ('new', 'Compose', 'news', (OWNER, EDITOR, REPORTER, CONTRIBUTOR, OPINION, NEWS)),
    ('scheduled', 'Schedule', 'news', (OWNER, EDITOR, REPORTER, OPINION, NEWS)),
    ('library', 'Library', 'news', (OWNER, EDITOR, REPORTER, CONTRIBUTOR, OPINION, NEWS)),
    ('history', 'History', 'news', (OWNER, EDITOR, REPORTER, CONTRIBUTOR, OPINION, NEWS)),
    ('sections', 'Sections', 'sections', (OWNER, OPINION, NEWS)),
    ('homepage', 'Front page', 'site', (OWNER,)),
    ('taxonomy', 'Topics and bylines', 'site', (OWNER, OPINION, NEWS)),
    ('ads', 'Ad slots', 'ads', (OWNER,)),
    ('alerts', 'Alerts', 'audience', (OWNER, OPINION)),
    ('readers', 'Readers', 'audience', (OWNER, EDITOR, OPINION)),
    ('inbox', 'Inbox', 'mail', (OWNER, EDITOR, REPORTER, CONTRIBUTOR, OPINION, NEWS)),
    ('editors', 'Seats', 'admin', (OWNER, SUPERADMIN)),
    ('activity', 'Activity', 'admin', (OWNER, EDITOR, SUPERADMIN)),
)

ALL_KEYS = tuple(key for key, _label, _group, _roles in CATALOG)
LABELS = {key: label for key, label, _group, _roles in CATALOG}
KEY_GROUPS = {key: group for key, _label, group, _roles in CATALOG}
GROUP_LABELS = dict(GROUPS)
ROLE_DEFAULTS = {
    role: frozenset(key for key, _label, _group, roles in CATALOG if role in roles)
    for role in ROLE_LABELS
}
# What a caller is allowed to do to a roster row of each role. Owner reaches every
# row (never its own role or screen list, which is guarded in views_staff). Super
# Admin reaches staff below it and never an Owner or another Administrator seat.
MANAGEABLE = {
    OWNER: {OWNER, SUPERADMIN, EDITOR, REPORTER, CONTRIBUTOR, ADMANAGER, OPINION, NEWS},
    SUPERADMIN: {EDITOR, REPORTER, CONTRIBUTOR, ADMANAGER, OPINION, NEWS},
    EDITOR: set(),
    REPORTER: set(),
    CONTRIBUTOR: set(),
    ADMANAGER: set(),
    OPINION: set(),
    NEWS: set(),
}


def permissions_for(staff):
    """The effective key list: role defaults, plus grants, with denials winning."""
    role = staff.effective_role
    if role == OWNER:
        return list(ALL_KEYS)
    keys = set(ROLE_DEFAULTS.get(role, frozenset()))
    # Deny first, then an explicit grant, then deny again: a revocation written
    # after a grant still means no, which is what a "revoke this person now" click
    # has to mean even if that person was handed the key last week.
    keys -= set(staff.denied_keys or [])
    keys |= {key for key in (staff.granted_keys or []) if key in ALL_KEYS}
    keys -= set(staff.denied_keys or [])
    return sorted(keys)


def can(staff, key):
    return key in permissions_for(staff)


def catalogue():
    return [
        {'key': key, 'label': label, 'group': group, 'roles': list(roles)}
        for key, label, group, roles in CATALOG
    ]


def groups():
    return [{'id': gid, 'label': label} for gid, label in GROUPS]


def row_for(user):
    if not getattr(user, 'is_authenticated', False) or not user.is_staff:
        return None
    return StaffAccount.for_user(user)


def denial(code, detail, **extra):
    return Response({'detail': detail, 'code': code, **extra}, status=403)


def check(request, keys):
    """None when the request may continue, otherwise the 403 to hand back.

    The order is deliberate: an ordinary user, a revoked staff member and a
    half-authenticated session each get their own sentence, because the desk
    has to know whether to send the visitor out, say "access ended", or ask for a
    fresh code without losing the screen they were on.
    """
    user = getattr(request, 'user', None)
    if user is None or not user.is_authenticated:
        return denial('sign_in_required', 'Sign in to reach the desk.')
    if user.seeded:
        return denial('staff_disabled', 'This account cannot access the desk.')
    # The roster row is asked before the is_staff flag, because switching a seat
    # off clears that flag too: "the desk is for staff accounts" would be a
    # misleading answer to someone whose access was ended a minute ago.
    seat = StaffAccount.objects.filter(user=user).first()
    if user.is_suspended or (seat is not None and not seat.is_enabled):
        return denial('staff_disabled', 'Your access to the desk has ended.')
    if not user.is_staff:
        return denial('staff_only', 'The desk is for newsroom staff accounts.')
    staff = seat or StaffAccount.for_user(user)
    if not staff.is_enrolled:
        return denial('two_factor_enrolment', 'Set up an authenticator app to continue.', username=user.username)
    payload = read_admin_token(request.COOKIES.get(ADMIN_COOKIE, ''))
    if payload is None or payload.get('sub') != str(user.pk):
        return denial(
            'two_factor_required', 'Confirm your authenticator code to continue.',
            username=user.username,
            admin_expires_at=payload.get('exp') if payload else None,
        )
    missing = [key for key in keys if key not in permissions_for(staff)]
    if missing:
        key = missing[0]
        return denial(
            'permission_required', f'Your role does not include {LABELS.get(key, key)}.',
            permission=key, label=LABELS.get(key, key),
        )
    return None


def staff_only(*keys):
    """Gate a function view: `@api_view([...])` , `@permission_classes([...])`, then this."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(request, *args, **kwargs):
            denied = check(request, keys)
            if denied is not None:
                return denied
            request.staff_account = StaffAccount.objects.get(user=request.user)
            return fn(request, *args, **kwargs)
        return wrapper
    return decorator
