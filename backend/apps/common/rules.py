"""The rate questions a write asks before it saves anything: the console's rules.

The numbers themselves belong to the console's settings desk, which owns the table
that edits them. What lives here is the door's side of the asking, so a write past
the hour's ceiling is refused on the way in. The imports are deliberately inside
the functions: the API asks the console a question, but must not need the console
to load in order to answer a request.
"""


def desk():
    """Every rule the console's settings desk holds, read once per request.

    A desk that cannot be read answers with nothing, which leaves each rule at the
    number the platform shipped with: a settings table that will not load must not
    be able to stop a person writing.
    """
    try:
        from apps.adminpanel import settings_store
        return settings_store.values()
    except Exception:  # noqa: BLE001 - the door answers for itself before the console
        return {}


def whole(values, key, fallback=0):
    """One ceiling as a whole number. Zero means the rule is switched off."""
    try:
        return max(0, int(values.get(key, fallback)))
    except (TypeError, ValueError):
        return fallback


def on(values, key, fallback=False):
    return bool(values.get(key, fallback))


def rate(bucket, key, window, fallback=0, values=None):
    """Count this request against the ceiling the desk holds for `key`.

    The bucket is the thing being measured (an address, an account) and the window is
    how long the count stands, so a seat changes only how much of it is allowed.
    """
    from apps.common.ratelimit import enforce

    enforce(bucket, whole(values if values is not None else desk(), key, fallback), window)


def room(bucket, key, window, fallback=0, values=None):
    """Whether this bucket still stands inside its ceiling, without using any of it.

    This is the question a button asks before it presses. The write itself is still
    refused by `rate`, so a client that skips the asking changes nothing about what
    the door allows.
    """
    from apps.common.ratelimit import left

    room_left = left(bucket, whole(values if values is not None else desk(), key, fallback), window)
    return room_left is None or room_left > 0
