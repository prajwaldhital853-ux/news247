"""Typed access to the console's knobs, with the defaults the contract names.

Every door reads its numbers through here instead of hard-coding them, which is
what makes "adjustable thresholds" a click rather than a deploy. A row that
cannot be parsed falls back to its default: a settings screen must never be
able to take the API down with a stray "abc" in a number box.
"""

from decimal import Decimal, InvalidOperation

from django.core.cache import cache

from .models import AdminSetting

# key: (default, type, label, help, group)
DEFAULTS = {
    # How much one person may read. The first two are the doors DRF itself counts
    # -- every API request one signed-in account, or one visitor address, may make
    # in a minute -- and they were hard-coded in settings.py until the desk was
    # given the dials. Zero is the rule switched off: no ceiling rather than no
    # reading.
    'spam_read_per_minute': (600, 'int', 'Requests one account may make in a minute',
                             'Every door the site opens -- article pages, search, sections, anything a '
                             'signed-in account reads -- counts against this ceiling. Past it the API '
                             'answers "too many requests" until the minute is up. Zero puts no ceiling on it.',
                             'safety'),
    'spam_guest_read_per_minute': (120, 'int', 'Requests one visitor may make in a minute',
                                   'The same ceiling for a person with no account, counted by internet address '
                                   'because there is no account to count. Two hundred people on one college '
                                   'wifi share one visitor bucket, so keep this above what one busy address '
                                   'honestly looks like. Zero puts no ceiling on it.', 'safety'),
    'spam_signup_per_hour': (3, 'int', 'Sign-ups one address may start in an hour',
                             'How many new accounts one internet address may create in an hour. Past that the '
                             'sign-up is refused until the hour is up.', 'safety'),
    'spam_login_per_minute': (10, 'int', 'Sign-in tries one account may get in a minute',
                              'How many password tries one email address may make in a minute. Past that the '
                              'sign-in is refused, even with the right password.',
                              'safety'),
    # The wording an enforcement or staff notice ends with. Left empty on purpose:
    # the boxes are the client's to fill in at the desk, and a made-up mailbox is a
    # letter nobody answers. Blank keeps the line out of the email entirely.
    'contact_email': ('', 'str', 'Contact email for enforcement notices',
                      'Printed at the foot of a suspension or warning email.', 'platform'),
    'contact_phone': ('', 'str', 'Contact phone for enforcement notices',
                      'Left out of the email when blank.', 'platform'),
    'contact_form': ('', 'str', 'Support form link',
                     'The link at the bottom of an enforcement email, instead of the site root.', 'platform'),
    # The console lives on its own admin host, so a letter that invites a new seat
    # to sign in cannot guess its address. A domain can move, and a deploy should
    # not be the only way to follow it.
    'console_url': ('https://admin.news-24.today', 'str', 'Console address',
                    'The link a new staff seat is sent to, and the door that letter opens. '
                    'Empty sends staff letters to the main site instead.', 'platform'),
}

GROUPS = {'safety': 'Safety and audit', 'platform': 'Platform settings'}


def _coerce(raw, kind, fallback):
    if raw is None or raw == '':
        return fallback
    try:
        if kind == 'int':
            return max(0, int(float(raw)))
        if kind == 'dec':
            value = Decimal(str(raw))
            return value if value >= 0 else fallback
        if kind == 'bool':
            return str(raw).strip().lower() in ('1', 'true', 'yes', 'on')
    except (TypeError, ValueError, InvalidOperation):
        return fallback
    return str(raw)


def defaults():
    return {key: spec[0] for key, spec in DEFAULTS.items()}


# How long one read of the whole table is reused, and the key it is reused under.
#
# `values()` sits underneath the DRF throttles, and those run on every request the
# API answers, so an uncached read here is a full-table SELECT charged to every door
# before that door's own work starts. The desks clear this key when they save, so a
# number typed at the console stands on the next request rather than the next deploy;
# the TTL is the backstop for a row written by some other door, and for a worker whose
# in-process cache the writer cannot reach, which is what a hosted tier without Redis
# runs on.
PICTURE_KEY = 'adminpanel.settings.picture'
PICTURE_TTL = 10


def _picture(stored):
    out = {}
    for key, (fallback, kind, label, help_text, group) in DEFAULTS.items():
        out[key] = {
            'key': key,
            'value': _coerce(stored.get(key), kind, fallback),
            'default': fallback,
            'set': key in stored and str(stored[key]).strip() != '',
            'type': kind,
            'label': label,
            'help': help_text,
            'group': group,
        }
    return out


def cached(rows=None):
    """Every known key at its current value, overridden rows winning.

    Pass `rows` to build the picture from rows already in hand; that path reads the
    table for itself and is deliberately not cached, because the caller is asking
    about those rows and not about the platform's current state.
    """
    if rows is not None:
        return _picture(rows)
    try:
        picture = cache.get(PICTURE_KEY)
    except Exception:  # noqa: BLE001 - a cache that cannot be read is a cache miss
        picture = None
    if picture is not None:
        return picture
    stored = {row.key: row.value for row in AdminSetting.objects.all()}
    picture = _picture(stored)
    try:
        cache.set(PICTURE_KEY, picture, PICTURE_TTL)
    except Exception:  # noqa: BLE001 - the read is correct without the reuse
        pass
    return picture


def forget_picture():
    """Drop the reused picture so the next read goes back to the table."""
    try:
        cache.delete(PICTURE_KEY)
    except Exception:  # noqa: BLE001 - the window is short enough to expire on its own
        pass


def _row_touched(*args, **kwargs):
    forget_picture()


def connect():
    """Every save of a knob ends the reused picture, whoever wrote it.

    The desks all go through `write()`, and a plain save covers it; these two are for
    the rows written by anything else: a management command, a fixture, a later
    section that saves an instance directly. A picture that outlives those is a
    console that says it saved and a server that carries on with the old number.
    `AdminSettingQuerySet.update` handles the one write that fires no signal.
    """
    from django.db.models.signals import post_delete, post_save

    post_save.connect(_row_touched, sender=AdminSetting, dispatch_uid='settings_picture_save')
    post_delete.connect(_row_touched, sender=AdminSetting, dispatch_uid='settings_picture_delete')


def lines(keys=None, group=None):
    """The knobs a desk shows, with who last turned each one and when.

    Pass the keys a screen is built from, or a group name for everything in it.
    A desk needs the provenance printed beside the box: a number a stranger could
    not tell apart from a number the Owner set yesterday is a number nobody trusts.
    """
    current, rows = _cached_rows()
    out = []
    for key, item in current.items():
        if keys is not None and key not in keys:
            continue
        if group is not None and item['group'] != group:
            continue
        row = rows.get(key)
        out.append({
            **item,
            'by': row.updated_by.username if row is not None and row.updated_by else None,
            'at': row.updated_at.isoformat() if row is not None else None,
        })
    return out


def lines_group(group):
    """Every knob in one group, the shape the safety desk was written against."""
    return lines(group=group)


def _cached_rows():
    """(every knob at its typed value, the rows that override them), read once per desk."""
    current = cached()
    return current, {row.key: row for row in AdminSetting.objects.filter(key__in=current)}


def values():
    return {key: item['value'] for key, item in cached().items()}


def get(key):
    item = cached().get(key)
    return item['value'] if item else None


def written(key, fallback=None):
    """What a seat actually typed, or the value the platform started with.

    `cached()` answers with the shipped default for a key nobody has opened, which
    is right for a desk and wrong for a knob the server was also booted with: the
    fallback here is that environment value, so a deploy's decision stands until a
    person at the desk says otherwise.
    """
    spec = DEFAULTS.get(key)
    if spec is None:
        return None
    row = AdminSetting.objects.filter(key=key).first()
    if row is None or str(row.value).strip() == '':
        return spec[0] if fallback is None else fallback
    return _coerce(row.value, spec[1], spec[0])


def write(actor, updates):
    """Apply {key: value} and hand back the full, typed picture.

    Each save ends the reused picture on its own (`connect`), so a number typed at a
    desk stands on the next request rather than the next deploy.
    """
    for key, value in updates.items():
        if key not in DEFAULTS:
            raise ValueError(f'Unknown setting: {key}')
        row, _ = AdminSetting.objects.get_or_create(key=key)
        row.value = '' if value is None else str(value)
        row.updated_by = actor if getattr(actor, 'pk', None) else None
        row.save(update_fields=['value', 'updated_by'])
    return cached()
