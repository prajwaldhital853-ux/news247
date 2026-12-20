from urllib.parse import urlsplit

from .models import Hit

# The addresses readers arrive off, named the way a report names them (14). Anything
# else keeps its own host, so a link from a local paper reads as that paper.
KNOWN = [
    ('news.google.com', 'Google News'),
    ('google.com', 'Google'),
    ('bing.com', 'Bing'),
    ('yahoo.com', 'Yahoo'),
    ('duckduckgo.com', 'DuckDuckGo'),
    ('facebook.com', 'Facebook'),
    ('fb.com', 'Facebook'),
    ('instagram.com', 'Instagram'),
    ('twitter.com', 'X'),
    ('x.com', 'X'),
    ('t.co', 'X'),
    ('linkedin.com', 'LinkedIn'),
    ('reddit.com', 'Reddit'),
    ('youtube.com', 'YouTube'),
    ('youtu.be', 'YouTube'),
    ('whatsapp.com', 'WhatsApp'),
    ('wa.me', 'WhatsApp'),
    ('m.me', 'Messenger'),
    ('telegram.org', 'Telegram'),
    ('quora.com', 'Quora'),
]


def source_of(referrer):
    host = (urlsplit(referrer or '').hostname or '').lower()
    if not host:
        return 'Direct'
    for known, name in KNOWN:
        if host == known or host.endswith('.' + known):
            return name
    return host


def device_of(user_agent):
    ua = (user_agent or '').lower()
    if 'ipad' in ua or 'tablet' in ua or ('android' in ua and 'mobile' not in ua):
        return 'tablet'
    if 'iphone' in ua or 'ipod' in ua or 'mobile' in ua:
        return 'mobile'
    return 'desktop'


def log_hit(piece, request):
    """One row per read, written beside the counter the piece carries (14)."""
    referrer = request.META.get('HTTP_REFERER') or ''
    return Hit.objects.create(
        piece=piece,
        source=source_of(referrer),
        device=device_of(request.META.get('HTTP_USER_AGENT')),
        referrer=referrer[:300],
    )
